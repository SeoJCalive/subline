"""Exercise the CLI with deliberately different token/type denominators."""
import csv
import gzip
import json
from pathlib import Path
import subprocess
import sys
from tempfile import TemporaryDirectory


def call(*args):
    return json.loads(subprocess.check_output([sys.executable, Path(__file__).with_name('coverage.py'), *args]))


with TemporaryDirectory() as directory:
    root = Path(directory)
    source, index, capture, labels = [root / name for name in ('tiny.gz', 'ko.db', 'capture.json', 'labels.csv')]
    entries = [
        {'word': 'letter', 'pos': 'noun', 'lang_code': 'en', 'translations': [{'code': 'ko', 'word': '편지'}]},
        {'word': 'letters', 'pos': 'noun', 'lang_code': 'en', 'senses': [{'form_of': [{'word': 'letter'}]}]},
        {'word': 'letter', 'pos': 'verb', 'lang_code': 'en'},
        {'word': 'give up', 'pos': 'verb', 'lang_code': 'en', 'translations': [{'lang_code': 'ko', 'word': '포기하다'}],
         'categories': [{'name': 'English phrasal verbs'}],
         'senses': [{'glosses': ['To yield.'], 'tags': ['intransitive']},
                    {'glosses': ['To abandon.'], 'tags': ['transitive']}]},
        {'word': 'give', 'pos': 'verb', 'lang_code': 'en', 'forms': [{'form': 'gave', 'tags': ['past']}]},
        {'word': 'sudden brake', 'pos': 'noun', 'lang_code': 'en', 'senses': [{'glosses': ['An unexpected stop.']}]},
        {'word': 'bump into', 'pos': 'verb', 'lang_code': 'en', 'categories': ['English phrasal verbs'],
         'senses': [{'glosses': ['To collide with.'], 'tags': ['literally']},
                    {'glosses': ['To meet by chance.'], 'tags': ['idiomatic', 'transitive']}]},
        {'word': 'go across', 'pos': 'verb', 'lang_code': 'en', 'categories': ['English phrasal verbs'],
         'senses': [{'glosses': ['To move to the opposite side.'], 'tags': ['literally']}]},
        {'word': 'spare my blushes', 'pos': 'intj', 'lang_code': 'en',
         'senses': [{'glosses': ['An expression of embarrassment.'], 'tags': ['idiomatic']}]},
        {'word': 'be allowed to', 'pos': 'verb', 'lang_code': 'en',
         'senses': [{'glosses': ['To have permission.'], 'tags': ['idiomatic']}]},
        {'word': 'fall back on somebody', 'pos': 'verb', 'lang_code': 'en',
         'senses': [{'glosses': ['To rely on someone as a last resort.'], 'tags': ['idiomatic']}]},
        {'word': 'shield from', 'pos': 'verb', 'lang_code': 'en', 'categories': ['English phrasal verbs'],
         'senses': [{'glosses': ['To protect (someone or something) from harm.'], 'tags': ['transitive']}]},
        {'word': 'wolf spider', 'pos': 'noun', 'lang_code': 'en', 'categories': ['English compound terms'],
         'forms': [{'form': 'wolf spiders', 'tags': ['plural']}], 'senses': [{'glosses': ['A hunting spider.']}]},
        {'word': 'brown bear', 'pos': 'noun', 'lang_code': 'en', 'categories': ['English collocations'],
         'senses': [{'glosses': ['A large bear species.']}]},
        {'word': 'linger for', 'pos': 'verb', 'lang_code': 'en', 'categories': ['English phrasal verbs'],
         'senses': [{'glosses': ['To linger for a specified interval.'], 'tags': ['transitive']}]},
        {'word': 'gather round now', 'pos': 'phrase', 'lang_code': 'en', 'categories': ['English discourse markers'],
         'senses': [{'glosses': ['Pay attention.'], 'tags': ['idiomatic']}]},
        {'word': 'be all like', 'pos': 'verb', 'lang_code': 'en',
         'senses': [{'glosses': ['To say.'], 'tags': ['idiomatic'], 'raw_glosses': ['(with a clause)']}]},
        {'word': 'pair off', 'pos': 'verb', 'lang_code': 'en', 'categories': ['English phrasal verbs'],
         'senses': [{'glosses': ['To form a couple.'], 'examples': [{'text': 'They pair off with strangers.'}]},
                    {'glosses': ['To form a couple with each other.'], 'tags': ['reciprocal', 'intransitive']}]},
        {'word': 'Blue Moon', 'pos': 'name', 'lang_code': 'en'},
        {'word': 'light', 'pos': 'noun', 'lang_code': 'en', 'translations': [{'code': 'ko', 'word': '빛'}]},
        {'word': 'light', 'pos': 'adj', 'lang_code': 'fr', 'translations': [{'code': 'ko', 'word': '가볍다'}]},
    ]
    with gzip.open(source, 'wt', encoding='utf-8') as file:
        for entry in entries:
            file.write(json.dumps(entry) + '\n')
    assert call('build', '--source', source, '--index', index) == dict(entry=19, gloss=3, form=3)
    expressions = root / 'expressions.json'
    call('build-expressions', '--source', source, '--index', index, '--output', expressions)
    data = json.loads(expressions.read_text(encoding='utf-8'))
    assert data['entries'] == [['brown bear', 'noun', None, 'fixed', 'both', False],
                               ['bump into', 'verb', None, 'preposition', 'object', True],
                               ['fall back on', 'verb', None, 'preposition', 'both', False],
                               ['give up', 'verb', '포기하다', 'particle', 'both', False],
                               ['pair off', 'verb', None, 'particle', 'both', False],
                               ['pair off with', 'verb', None, 'preposition', 'both', False],
                               ['shield something from', 'verb', None, 'preposition-object', 'object', False],
                               ['wolf spider', 'noun', None, 'fixed', 'both', False, ['spiders']]], data
    assert data['forms'] == [['give', 'gave']] and data['source']['license'] == 'CC BY-SA 4.0', data
    rows = [("letters", "noun", ""), ("letter", "noun", ""), ("letter", "noun", ""),
            ("letter", "verb", ""), ("light", "adj", ""), ("unlisted", "noun", ""), ("gave up", "verb", "give up")]
    cues = [{'type': 'cue-start', 'cueId': 'test:1', 'analysis': {'targets': [dict(surface=s, pos=p, lemma=l) for s,p,l in rows]}}]
    capture.write_text(json.dumps(dict(schemaVersion=1, episode={'id': 'test'}, events=cues)), encoding='utf-8')
    with labels.open('w', newline='', encoding='utf-8') as file:
        writer = csv.writer(file)
        writer.writerow(['cue_id', 'surface', 'pos', 'lemma'])
        writer.writerows(('test:1', *row) for row in rows if row[0] != 'unlisted')
    auto = call('measure', '--index', index, capture, capture)
    assert auto['types'] == dict(hit=2, missing_headword=1, missing_pos=1, missing_korean=1, total=5, missing_rate=3/5), auto
    assert auto['tokens'] == dict(hit=4, missing_headword=1, missing_pos=1, missing_korean=1, total=7, missing_rate=3/7), auto
    human = call('measure', '--index', index, '--labels', labels, capture)
    assert human['selection'] == 'human' and human['tokens']['total'] == 6 and human['tokens']['missing_rate'] == 2/6, human
    labels.write_text('cue_id,surface,pos,lemma\n', encoding='utf-8')
    empty = call('measure', '--index', index, '--labels', labels, capture)
    assert empty['types']['missing_rate'] is None and empty['tokens']['total'] == 0, empty
print('SQLite and coverage: form_of, phrase, POS filtering, distinct type/token gaps, empty and human CSV passed.')
