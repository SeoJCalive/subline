"""Build the local display dictionary independently of expression and grammar data."""
import argparse
from collections import defaultdict
from contextlib import closing
import csv
import hashlib
import json
from pathlib import Path
import re
import sqlite3

ROOT = Path(__file__).resolve().parent
POSITIONS = {'noun', 'verb', 'adj', 'adv', 'prep_phrase', 'phrase', 'prep'}


def lookup_forms(db, entries):
    # Multiple possible roots are unsafe without a contextual lemmatizer.
    forms = {}
    roots = [(k,) for k in entries if ' ' not in k]
    db.execute('CREATE TEMP TABLE lookup_root (key TEXT PRIMARY KEY) WITHOUT ROWID')
    db.executemany('INSERT INTO lookup_root VALUES (?)', roots)
    for surface, pos, lemma in db.execute("""
            SELECT surface,pos,lemma FROM form JOIN lookup_root ON key = lemma || '|' || pos
            WHERE instr(surface,' ')=0"""):
        key = surface + '|' + pos
        if key not in entries:
            forms[key] = None if key in forms else lemma
    db.execute('DROP TABLE temp.lookup_root')
    return {k: v for k, v in forms.items() if v}


def noun_contexts(db):
    # Other headwords are independent evidence: hind leg → 뒷다리 supports leg → 다리.
    contexts = defaultdict(set)
    for lemma, gloss in db.execute("SELECT lemma,korean FROM gloss WHERE instr(lemma, ' ') > 0"):
        parts = lemma.split()
        for word in (parts[0], parts[-1]):
            contexts[word].add(gloss)
    return contexts


def build_meanings(db, corrections, general=None):
    source = json.loads(db.execute("SELECT value FROM metadata WHERE key='source'").fetchone()[0])
    source['changes'] = 'Short Korean senses, noun ranking by multiword translations, conversational edits and unambiguous inflections.'
    source['corrections'] = {}
    entries = {}
    for lemma, pos, gloss in db.execute('SELECT lemma,pos,korean FROM gloss ORDER BY lemma,pos,korean'):
        gloss = re.sub(r'\([一-鿿]+\)', '', gloss)
        if pos in POSITIONS and re.fullmatch(r'[가-힣][가-힣 ]{0,13}', gloss):
            senses = entries.setdefault(lemma + '|' + pos, [])
            if gloss not in senses:
                senses.append(gloss)
    contexts = noun_contexts(db)
    for key, senses in entries.items():
        if len(senses) > 1 and key.endswith('|noun'):
            evidence = contexts.get(key[:-5])
            if evidence:
                senses.sort(key=lambda sense: -sum(sense in other for other in evidence))
        del senses[3:]
    # Add the general review before local corrections. A new homograph must not
    # steal an inflection from an established entry, or change its level.
    established = set(entries) if general else None
    reviewed = {}
    fixed = {}
    for path in ([general] if general else []) + list(corrections):
        seen = set()
        source['corrections'][path.name] = hashlib.sha256(path.read_bytes()).hexdigest()
        with path.open(encoding='utf-8', newline='') as f:
            rows = csv.reader(f)
            if next(rows) != ['pos', 'lemma', 'first', 'second', 'third']:
                raise ValueError(f'Invalid correction header: {path}')
            for pos, lemma, first, second, third in rows:
                key = lemma + '|' + pos
                senses = [s for s in (first, second, third) if s]
                if (pos not in POSITIONS or not lemma or not first or key in seen
                        or len(senses) != len(set(senses)) or (third and not second)):
                    raise ValueError(f'Invalid or duplicate correction: {key}')
                seen.add(key)
                if path == general:
                    reviewed[key] = senses
                    if pos in ('noun', 'phrase') and ' ' in lemma:
                        fixed[lemma] = pos
                elif general:
                    established.add(key)
                    # A single local reading is evidence for one use, not an exhaustive list.
                    if len(senses) == 1 and key in reviewed:
                        alternative = next((s for s in reviewed[key] if s != first), None)
                        if alternative:
                            senses.append(alternative)
                entries[key] = senses
    forms = lookup_forms(db, entries)
    if not general:
        return dict(schemaVersion=1, source=source, entries=entries, forms=forms)
    forms.update(lookup_forms(db, established))
    nouns = {key[:-5] for key in entries.keys() | forms.keys() if key.endswith('|noun')}
    names = [lemma for lemma, in db.execute("SELECT lemma FROM entry WHERE pos='name' ORDER BY lemma")
             if lemma in nouns]
    source['changes'] += ' General dialogue and verb review; proper-name collisions (see DATA-LICENSE.md).'
    return dict(schemaVersion=1, source=source, entries=entries, forms=forms, names=names, fixed=fixed)


if __name__ == '__main__':
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument('--index', type=Path, default=ROOT / 'data/ko.sqlite')
    parser.add_argument('--output', type=Path, default=ROOT / 'data/meanings.json')
    parser.add_argument('--corrections', nargs='*', type=Path, default=[ROOT / 'meanings.csv', ROOT / 'supplement.csv'])
    args = parser.parse_args()
    with closing(sqlite3.connect(args.index.resolve().as_uri() + '?mode=ro', uri=True)) as db:
        db.execute('PRAGMA mmap_size=134217728')
        data = build_meanings(db, args.corrections, ROOT / 'general.csv')
    args.output.parent.mkdir(parents=True, exist_ok=True)
    args.output.write_text(json.dumps(data, ensure_ascii=False, separators=(',', ':')), encoding='utf-8')
    print(json.dumps({key: len(data[key]) for key in ('entries', 'forms')}))
