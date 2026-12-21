"""Compile learner constructions into a schema-3 expression dictionary."""
import argparse
import json
from pathlib import Path
from contextlib import closing
import sqlite3

from association import key, write


# Authored constructions. A final preposition selects a complement; it is not
# interchangeable with a particle. Leave open objects out of the label.
PREPOSITIONAL = """
account for|apply for|belong to|count on|cope with|deal with|depend on|focus on|
insist on|look after|look for|object to|rely on|resort to|result in|suffer from|
take after|stand for|fall for|stick to|come across|come down with|come up against|
come up with|cut down on|catch up with|do away with|end up with|fall behind on|
follow up on|get along with|get away with|get back to|get on with|get out of|
get rid of|get used to|go along with|go back on|go out with|keep up with|
live up to|look down on|look forward to|look out for|look up to|make up for|
miss out on|put up with|reach out to|run out of|stand up for|wake up to|
fall in love with|take advantage of|take care of|take part in|make use of|
make fun of|pay attention to|have trouble with|have a problem with|keep track of|
lose sight of|lose track of|put an end to|make room for|be supposed to
"""
PREDICATES = """
afraid of|aware of|ashamed of|capable of|fond of|full of|guilty of|proud of|
scared of|short of|sick of|sure of|tired of|terrified of|in charge of|in need of|
in favor of|angry with|familiar with|happy with|satisfied with|fed up with|
interested in|involved in|good at|bad at|responsible for|known for|meant for|
famous for|allergic to|addicted to|married to|related to|similar to|opposed to
"""
VERBAL = """
make sure|make sense|make progress|make a difference|make a mistake|make an effort|
make up one's mind|make ends meet|take a break|take a chance|take a look|take a seat|
take action|take place|take turns|take one's time|take it easy|get in touch|
get ready|get married|get lost|get into trouble|get back on one's feet|
give someone a hand|give someone a break|do someone a favor|do someone good|
set something on fire|set something in motion|put something in place|
keep an eye on|keep in mind|lose one's temper|lose one's way|change one's mind|
have fun|have a good time|have a hard time|have no idea|have no choice
"""


def phrases(block):
    return block.strip().replace('\n', '').split('|')


def compile_frames(data, index):
    if data['schemaVersion'] != 3:
        raise ValueError('Expected a schema-3 expression dictionary')
    entries = []
    verbs = set()
    for row in data['entries']:
        lemma, pos, _, frame = row[:4]
        # PMI alone also promotes partitives and inner fragments of longer PPs.
        if frame == 'corpus-nominal':
            continue
        if pos == 'phrase' and key(lemma).split()[0] in {"i'm", "you're", "we're", "i've", "you've"}:
            continue
        if pos == 'verb':
            verbs.add(key(lemma))
        entries.append(row)
    prep = phrases(PREPOSITIONAL) + ['be ' + tail for tail in phrases(PREDICATES)]
    heads = set()
    for frame, lemmas in [('preposition', prep), ('verb', phrases(VERBAL))]:
        for lemma in lemmas:
            if lemma not in verbs:
                entries.append([lemma, 'verb', None, frame, 'both', False])
                verbs.add(lemma)
                heads.add(lemma.split()[0])
    data['forms'].extend(verb_head_forms(index, heads - {row[0] for row in data['forms']}))
    data['entries'] = entries
    data['source']['changes'] += ' SubLine: filtered nominal/formula candidates; added authored English learner frames.'
    return data


def verb_head_forms(index, heads):
    """Only inflect new expression heads. The shared lookup index stays read-only."""
    forms = {head: [] for head in sorted(heads)}
    with closing(sqlite3.connect(index.resolve().as_uri() + '?mode=ro', uri=True)) as db:
        for lemma, surface in db.execute("SELECT lemma, surface FROM form WHERE pos='verb'"):
            if lemma in forms:
                forms[lemma].append(surface)
    return [[head, *sorted(tails)] for head, tails in forms.items() if tails]


if __name__ == '__main__':
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument('base', type=Path)
    parser.add_argument('index', type=Path)
    parser.add_argument('output', type=Path)
    args = parser.parse_args()
    write(args.output, compile_frames(json.loads(args.base.read_text(encoding='utf-8')), args.index))
