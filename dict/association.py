"""Count candidate phrases in the Tatoeba English TSV, and materialize the expression dictionary."""
import argparse
import bz2
from collections import Counter, defaultdict
from contextlib import closing
import hashlib
import json
import math
from pathlib import Path
import re
import sqlite3
import sys


def write(path, data):
    path.write_text(json.dumps(data, ensure_ascii=False, separators=(',', ':')) + '\n', encoding='utf-8')


def key(text):
    return text.lower().replace('’', "'")


def candidates(index):
    with closing(sqlite3.connect(index.resolve().as_uri() + '?mode=ro', uri=True)) as db:
        tails = defaultdict(set)
        for lemma, surface in db.execute("SELECT lemma, surface FROM form WHERE pos='noun' AND instr(lemma, ' ')>0"):
            first, _, tail = surface.partition(' ')
            if first == lemma.split(' ', 1)[0] and tail and ' ' not in tail:
                tails[lemma].add(tail)
        nominal = {lemma for lemma, in db.execute("SELECT lemma FROM entry WHERE pos='noun' AND instr(lemma, ' ')=0")}
        modifier = {lemma for lemma, in db.execute("SELECT lemma FROM entry WHERE pos='adj' AND instr(lemma, ' ')=0")}
        pattern = re.compile(r"[a-z]+(?:['-][a-z]+)*\Z")
        for lemma, gloss in db.execute("""
            WITH translations(lemma, pos, meaning) AS (SELECT * FROM gloss)
            SELECT e.lemma,
                (SELECT group_concat(meaning, '; ') FROM translations WHERE lemma=e.lemma AND pos='noun')
            FROM entry e WHERE pos='noun' AND instr(lemma, ' ')>0 ORDER BY lemma
        """):
            parts = lemma.split()
            if len(parts) == 2 and parts[-1] in nominal and (parts[0] in nominal or parts[0] in modifier):
                frame = 'corpus-compound'
            elif len(parts) == 3 and parts[1] in {'in', 'of', 'for', 'with', 'on', 'at'} and parts[0] in nominal and parts[2] in nominal:
                frame = 'corpus-nominal'
            else:
                continue
            if all(pattern.fullmatch(part) for part in parts):
                yield [lemma, 'noun', gloss, frame, 'both', False, sorted(tails.get(lemma, ()))]


def surfaces(row):
    phrase = key(row[0])
    yield phrase
    if len(row) > 6:
        for tail in row[6]:
            yield phrase.rsplit(' ', 1)[0] + ' ' + tail


def count(corpus, index, dictionaries, output):
    candidates_list = list(candidates(index))
    phrases = {p for row in candidates_list for p in surfaces(row)}
    for dictionary in dictionaries:
        phrases.update(p for row in json.loads(dictionary.read_text())['entries'] for p in surfaces(row))
    trie = {}
    for phrase in sorted(phrases):
        node = trie
        for part in phrase.split():
            node = node.setdefault(part, {})
        node[None] = phrase
    tokenize = re.compile(r"[^\W\d_]+(?:['-][^\W\d_]+)*|[^\s]").findall
    unigrams, ngrams, total, rows, parsed_bytes = Counter(), Counter(), 0, 0, 0
    with bz2.open(corpus, 'rb') as source:
        for line in source:
            parsed_bytes += len(line)
            sentence = line.decode('utf-8').split('\t', 2)[2]
            tokens = tokenize(key(sentence))
            rows += 1
            for i, t in enumerate(tokens):
                if not t[0].isalpha():
                    continue
                total += 1
                unigrams[t] += 1
                node = trie.get(t)
                j = i + 1
                while node and j < len(tokens) and (node := node.get(tokens[j])):
                    if None in node:
                        ngrams[node[None]] += 1
                    j += 1
            if rows % 250000 == 0:
                print(f'{rows:,} sentences, {total:,} tokens', file=sys.stderr, flush=True)
    digest = hashlib.sha256()
    with corpus.open('rb') as f:
        for chunk in iter(lambda: f.read(1024 * 1024), b''):
            digest.update(chunk)
    source = dict(url='https://downloads.tatoeba.org/exports/per_language/eng/eng_sentences.tsv.bz2',
                  bytes=corpus.stat().st_size, sha256=digest.hexdigest(), extracted_bytes=parsed_bytes, sentences=rows,
                  author='Tatoeba contributors', license='CC BY 2.0 FR; portions CC0 1.0',
                  attribution='https://tatoeba.org/en/downloads')
    necessary = {t for p in phrases for t in p.split()}
    write(output, dict(source=source, tokens=total, candidate_count=len(candidates_list),
                      unigrams={t: unigrams[t] for t in sorted(necessary) if unigrams[t]}, ngrams=dict(sorted(ngrams.items()))))


MIN_COUNT, MIN_PMI = 2, 12


def features(row, counts):
    best = None
    for surface in surfaces(row):
        observed = counts['ngrams'].get(surface, 0)
        if not observed:
            continue
        total = counts['tokens']
        expected = total * math.prod(counts['unigrams'][t] / total for t in surface.split())
        result = observed, math.log2(observed / expected)
        if best is None or result > best:
            best = result
    return best


def build(index, dictionary, counts_path, output):
    counts = json.loads(counts_path.read_text(encoding='utf-8'))
    data = json.loads(dictionary.read_text(encoding='utf-8'))
    scores = {key(row[0]): score for row in data['entries'] if (score := features(row, counts)) is not None}
    base = {(key(row[0]), row[1]) for row in data['entries']}
    for row in candidates(index):
        lemma = row[0]
        if (lemma, 'noun') in base:
            continue
        score = features(row, counts)
        if score and score[0] >= MIN_COUNT and score[1] >= MIN_PMI:
            data['entries'].append(row)
            scores[lemma] = score
    data['association'] = dict(source=counts['source'], measure='pmi', minCount=MIN_COUNT, minimum=MIN_PMI,
                               scores={p: [freq, round(pmi, 4)] for p, (freq, pmi) in sorted(scores.items())})
    write(output, data)


if __name__ == '__main__':
    parser = argparse.ArgumentParser(description=__doc__)
    cmds = parser.add_subparsers(dest='command', required=True)
    p = cmds.add_parser('count')
    p.add_argument('corpus', type=Path)
    p.add_argument('index', type=Path)
    p.add_argument('output', type=Path)
    p.add_argument('dictionaries', type=Path, nargs='+')
    p = cmds.add_parser('build')
    for arg in ('index', 'dictionary', 'counts_path', 'output'):
        p.add_argument(arg, type=Path)
    options = vars(parser.parse_args())
    {'count': count, 'build': build}[options.pop('command')](**options)
