"""Exercise the CLI with deliberately different token/type denominators."""
import bz2
import csv
import gzip
import json
from pathlib import Path
import sqlite3
import subprocess
import sys
from tempfile import TemporaryDirectory

from association import build as build_association, count
from meanings import build_meanings, read_choices, read_families, read_tenses
from frames import compile_frames


def call(*args):
    return json.loads(subprocess.check_output([sys.executable, Path(__file__).with_name('coverage.py'), *args]))


def add_glosses(db, rows):
    for i, (lemma, pos, gloss) in enumerate(rows):
        db.execute("INSERT INTO gloss VALUES (?,?,?,?,?,'')", (lemma, pos, 100 + i, gloss, i))


def korean(*senses):
    return [dict(code='ko', sense=sense, word=word, tags=tags) for sense, word, *tags in senses]


with TemporaryDirectory() as directory:
    root = Path(directory)
    source, index, capture, labels = [root / name for name in ('tiny.gz', 'ko.db', 'capture.json', 'labels.csv')]
    with sqlite3.connect(root / 'forms.db') as db:
        db.execute('CREATE TABLE form(lemma, surface, pos)')
        db.execute("INSERT INTO form VALUES ('rely', 'relies', 'verb')")
    original = ['take place', 'verb', None, 'verb', 'both', False]
    frames = compile_frames({'schemaVersion': 3, 'entries': [original], 'forms': [], 'source': {'changes': ''}},
                            root / 'forms.db')
    assert ['rely', 'relies'] in frames['forms']
    assert [row for row in frames['entries'] if row[0] == 'take place'] == [original]
    assert ['reach out to', 'verb', None, 'preposition', 'both', False] in frames['entries']
    entries = [
        {'word': 'letter', 'pos': 'noun', 'lang_code': 'en', 'translations': [{'code': 'ko', 'word': '편지'}]},
        {'word': 'letters', 'pos': 'noun', 'lang_code': 'en', 'senses': [{'form_of': [{'word': 'letter'}], 'tags': ['plural']}]},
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
        {'word': 'Roman numeral', 'pos': 'noun', 'lang_code': 'en', 'categories': ['English compound terms'],
         'senses': [{'glosses': ['A symbol in the ancient numeral system.']}]},
        {'word': 'make sense', 'pos': 'verb', 'lang_code': 'en',
         'forms': [{'form': 'made sense', 'tags': ['past']}],
         'senses': [{'glosses': ['To understand.'], 'tags': ['idiomatic'], 'examples': [
             {'text': 'We made sense of the chaos that followed.'},
             {'text': 'Mira tried to make sense of chaos before noon.'},
             {'text': 'They made sense of rituals.'}]}]},
        {'word': 'in truth', 'pos': 'prep_phrase', 'lang_code': 'en',
         'categories': ['English modal adverbs', 'English prepositional phrases'],
         'senses': [{'glosses': ['Actually; as is the case.'], 'tags': ['modal']}]},
        {'word': 'Blue Moon', 'pos': 'name', 'lang_code': 'en'},
        {'word': 'light', 'pos': 'noun', 'lang_code': 'en', 'translations': [{'code': 'ko', 'word': '빛'}]},
        {'word': 'light', 'pos': 'adj', 'lang_code': 'fr', 'translations': [{'code': 'ko', 'word': '가볍다'}]},
    ]
    # Source order, marks and notation decide the short list, never the Korean alphabet.
    entries += [{'word': word, 'pos': pos, 'lang_code': 'en', 'translations': korean(*senses)} for word, pos, *senses in [
        ('blaze', 'noun', ('fire', '화염'), ('fire', '불길'), ('fire', '불'), ('fire', '련기', 'North-Korea'), ('mark', '표지')),
        ('spade', 'noun', ('tool', '삽'), ('ethnic slur for a person', '가짜욕')),
        ('gay', 'adj', ('(dated) happy', '명랑한'), ('homosexual', '동성애의')),
        ('courser', 'noun', ('horse', '준마', 'obsolete')),
        ('PIN', 'noun', ('number', '비밀번호')), ('pin', 'noun', ('needle', '핀')),
        ('from', 'prep', ('source', '-에서'), ('origin', '에서'), ('origin', '부터')),
        ('neither', 'conj', ('not one', '...도 ...도 아니다')),
        ('hurrah', 'intj', ('cheer', '(기쁨의) 만세!')),
        ('snatch', 'verb', ('take', '채가다'), ('take', '납치하다')), ('snatcher', 'noun', ('person', '납치범')),
        ('telly', 'noun', ('set', '티브이'), ('set', '텔레비'), ('set', '텔레비전')), ('telly show', 'noun', ('show', '텔레비전 쇼')),
        ('hand', 'adj', ('part', '손으로 하는'), ('part', '-손')), ('eleventh', 'adj', ('ordinal', '11번째')), ('oled', 'noun', ('display', 'OLED (olledeu)')),
        # The source marks only some regional spellings. The standard one beside them settles the rest, not a loanword.
        ('coop', 'noun', ('work', '노동'), ('work', '로동'), ('work', '협동')), ('lobby', 'noun', ('hall', '로비')),
        ('german', 'noun', ('person', '독일인'), ('person', '독일 사람'), ('tongue', '독일어')),
        ('shall', 'verb', ('future', '-을/ㄹ 것이다')), ('mope', 'verb'), ('stray', 'verb', ('wander', '길을 잃다')),
    ]]
    # A link to a root is for the same word only. Each page is [word, pos, own sense, root and tags, forms].
    def page(word, pos, own=None, form_of=None, forms=()):
        senses = [{'glosses': [own]}] if own else []
        if form_of:
            senses.append({'form_of': [{'word': form_of[0]}], 'tags': form_of[1:]})
        return {'word': word, 'pos': pos, 'lang_code': 'en', 'senses': senses,
                'forms': [{'form': form, 'tags': tags} for form, *tags in forms]}
    tiny = len(entries)
    entries += [
        # Another relation than an inflection, an unusual form of another word, a slip in a table, a noun's gerund.
        page('darling', 'adj', 'Dear.', ('damned', 'euphemistic')), page('damned', 'adj', 'Cursed.'),
        page('paste', 'noun', 'Glue.'), page('paste', 'noun', form_of=('pasta', 'plural', 'rare')),
        page('pasta', 'noun', 'Dough.', forms=[('paste', 'plural', 'rare')]),
        page('dubious', 'adj', 'Doubtful.'), page('automatic', 'adj', 'By itself.', forms=[('dubious', 'superlative')]),
        page('sinking', 'noun', form_of=('sink', 'gerund')), page('sink', 'noun', 'A basin.'),
        # A usual form keeps its root beside another word, an unusual one where there is none, and so does a spelling.
        page('glasses', 'noun', 'Spectacles.'), page('glasses', 'noun', form_of=('glass', 'plural')),
        page('least', 'adj', 'Smallest.'), page('little', 'adj', 'Small.', forms=[('least', 'superlative')]),
        page('brethren', 'noun', 'Members.', ('brother', 'plural', 'archaic')),
        page('hath', 'verb', form_of=('have', 'archaic', 'present')), page('sunglass', 'noun', form_of=('sunglasses', 'attributive')),
        page('guest-house', 'noun', form_of=('guesthouse', 'rare')),
    ]
    with gzip.open(source, 'wt', encoding='utf-8') as file:
        for entry in entries:
            file.write(json.dumps(entry) + '\n')
    assert call('build', '--source', source, '--index', index) == dict(entry=54, gloss=40, form=10)
    with sqlite3.connect(index) as db:
        words = [entry['word'] for entry in entries[tiny:]]
        linked = {table: sorted(row for row in db.execute(f'SELECT surface,lemma FROM {table}') if row[0] in words)
                  for table in ('form', 'unrelated')}
        assert linked['unrelated'] == [('darling', 'damned'), ('dubious', 'automatic'), ('paste', 'pasta'), ('sinking', 'sink')]
        assert linked['form'] == [('brethren', 'brother'), ('glasses', 'glass'), ('guest-house', 'guesthouse'),
                                  ('hath', 'have'), ('least', 'little'), ('sunglass', 'sunglasses')], linked
        add_glosses(db, [('pasta', 'noun', '파스타')])
        renamed = build_meanings(db, [], Path(__file__).with_name('general.csv'))['renamed']
        assert renamed == {'darling': ['damned'], 'paste': ['pasta'], 'sinking': ['sink']}, renamed
        db.rollback()
        display = build_meanings(db, [])
        assert display['forms']['letters|noun'] == 'letter'
        for key, senses in {
                'blaze|noun': ['화염', '불길', '표지'], 'spade|noun': ['삽'], 'gay|adj': ['동성애의', '명랑한'],
                'courser|noun': ['준마'], 'pin|noun': ['핀', '비밀번호'], 'from|prep': ['에서', '부터'],
                'coop|noun': ['노동', '협동'], 'lobby|noun': ['로비'], 'german|noun': ['독일인', '독일어'],
                'hurrah|intj': ['만세'], 'eleventh|adj': ['11번째'],
                'snatch|verb': ['납치하다', '채가다'], 'telly|noun': ['텔레비전', '티브이', '텔레비'],
                'hand|adj': ['손으로 하는']}.items():
            assert display['entries'][key] == senses, (key, display['entries'][key])
        # A gloss stands alone below a subtitle: no slots, slashes or loose letters.
        assert not {'oled|noun', 'neither|conj', 'shall|verb'} & display['entries'].keys()
        db.execute('SAVEPOINT test_review')
        db.execute("INSERT INTO entry VALUES ('light','name')")
        db.execute("INSERT INTO form VALUES ('letters','noun','aunt')")
        db.executemany('INSERT INTO form VALUES (?,?,?)', [('them', 'pron', 'it'), ('willed', 'verb', 'will'),
                                                           ('moping', 'verb', 'mope'), ('strayed', 'verb', 'stray')])
        db.executemany('INSERT INTO entry VALUES (?,?)', [
            ('spill the beans', 'verb'), ('shaving cream', 'noun'), ('wooden chair', 'noun')])
        db.execute("INSERT INTO entry VALUES ('cut someone loose','verb')")
        db.executemany('INSERT INTO form VALUES (?,?,?)', [
            ('twisted', 'verb', 'twist'), ('cellphones', 'noun', 'cellphone'),
            ('tea-cups', 'noun', 'tea-cup')])
        add_glosses(db, [('cheers', 'intj', '건배'), ('we', 'pron', '우리'), ('it', 'pron', '그것'), ('will', 'verb', '-을 것이다'),
                         ('three', 'num', '셋'),
                         ('my', 'det', '나의'), ('yes', 'particle', '네'), ('for', 'prep', '-위해서'), ('for', 'prep', '를/을 위해서'),
                         ('of', 'prep', '...의'), ('of', 'prep', '...')])
        reviewed = build_meanings(db, [], Path(__file__).with_name('general.csv'))
        assert 'light' in reviewed['names'] and 'blue moon' not in reviewed['names']
        assert reviewed['forms']['letters|noun'] == 'letter'
        assert not {'them|pron', 'willed|verb'} & reviewed['forms'].keys()
        # A short form answers for a part of speech that its whole word has here, and without its apostrophe only if written so.
        assert reviewed['forms']["o'|prep"] == 'of' and not {'o|prep', "'til|prep", "'em|pron"} & reviewed['forms'].keys()
        assert reviewed['fixed']['good grief'] == 'phrase'
        assert 'absent|adj' in reviewed['reviewed'] and 'good grief|phrase' not in reviewed['reviewed']
        assert reviewed['interjections'] == ['cheers', 'hurrah']
        for key, sense in [('cheers|intj', '건배'), ('we|pron', '우리'), ('three|num', '셋'), ('my|det', '나의'),
                           ('yes|particle', '네'), ('for|prep', '위해서'), ('of|prep', '의')]:
            assert reviewed['entries'][key] == [sense]
        # Inflections of a verb without a meaning need its headword.
        assert 'mope' in reviewed['verbs'].split() and 'stray' not in reviewed['verbs'].split()
        assert reviewed['units']['blue moon'] == 'name'
        assert reviewed['units']['shaving cream'] == 'noun' and 'wooden chair' not in reviewed['units']
        assert reviewed['units']['spill the beans'] == 'verb'
        assert reviewed['units']['cut someone loose'] == 'verb'
        assert reviewed['variants']['verbs']['twisted'] == 'twist'
        # One word is the name of a compound that is written as one, and takes the reviewed meaning.
        assert reviewed['variants']['closed']['cell phone'] == reviewed['forms']['cell phone|noun'] == 'cellphone'
        assert reviewed['entries']['cellphone|noun'] and 'cell phone|noun' not in reviewed['entries']
        # Whose majesty it is changes nothing, while your honor says what honor does not.
        assert reviewed['variants']['titles']['your majesty'] == 'majesty' and 'your honor' not in reviewed['variants']['titles']
        assert reviewed['units']['tea cup'] == 'noun'
        assert reviewed['tenses']['form']['present-perfect'] and reviewed['tenses']['expression']['used to']
        # An emptied part of speech has no meaning, no inflection leads to one, and what was saved under the root has a way back.
        db.execute('SAVEPOINT emptied')
        db.execute("INSERT INTO form VALUES ('lit','verb','light')")
        add_glosses(db, [('light', 'verb', '켜다'), ('lit', 'adj', '켜진')])
        emptied = index.with_name('emptied.csv')
        for row, leads in [('noun,pin,핀', 'light'), ('verb,lit,', None)]:
            emptied.write_text(f'pos,lemma,first,second,third\n{row},,\n', encoding='utf-8')
            lit = build_meanings(db, [emptied], Path(__file__).with_name('general.csv'))
            assert (lit['forms'].get('lit|verb'), 'lit' in lit['renamed']) == (leads, leads is None)
        db.execute('ROLLBACK TO emptied')
        # A row that no verb group can use stops the build.
        tenses = index.with_name('tenses.csv')
        for row, valid in [('form,past-perfect,뜻', True), ('expression,have been to,뜻', True), ('form,past-prefect,뜻', False),
                           ('form,used to,뜻', False), ('tense,past-perfect,뜻', False), ('expression,used to,', True),
                           ('expression,be about to,뜻', True), ('expression,am done,뜻', False),
                           ('form,past-perfect, ', False), ('expression,used to,뜻\nexpression,used to,말', False)]:
            tenses.write_text(f'kind,name,meaning\n{row}\n', encoding='utf-8')
            try:
                read_tenses(tenses)
                assert valid, row
            except ValueError as error:
                assert not valid and f'tenses.csv line {row.count(chr(10)) + 2} (' in str(error), (row, error)
        # A row only picks among the senses of its word, and no two rows claim one place.
        entries = {'catch|verb': ['잡다', '타다'], 'bus|noun': ['버스'], 'ferry|noun': ['배'], 'cold|noun': ['감기'],
                   'the|det': ['그'], 'of|prep': ['의']}
        choices, good = index.with_name('choices.csv'), 'verb,catch,~ [ride],타다'
        for rows, reason in [(good, None), (good + '\nverb,catch,~ cold,잡다', None), (good + '\nverb,catch,~ ferry,잡다', None),
                             ('verb,catch,~ [ride]', 'pos,lemma,with,meaning'), ('verb,ketch,~ [ride],타다', 'no verb ketch'),
                             ('noun,catch,~ [ride],타다', 'no noun catch'), ('verb,catch,~ [ride],탑승하다', '잡다, 타다'),
                             ('verb,catch,,타다', 'write ~ once'), ('verb,catch,~,타다', 'write ~ once'), ('verb,catch,[ride],타다', 'write ~ once'),
                             ('verb,catch,~ [boat],타다', 'unknown kind [boat]'), ('verb,catch,~ of [thing],타다', '[thing] is only'),
                             ('verb,catch,~ [object],잡다\nverb,catch,~ [none],타다', None), ('verb,catch,~ cold [none],타다', '[none] stands last'),
                             ('verb,catch,~ [state],타다', None), ('verb,catch,[state] ~,타다', '[state] stands last'),
                             ('verb,catch,~ buses,타다', 'write bus, not buses'), ('verb,catch,~ bsu,타다', 'unknown word bsu'),
                             ('verb,catch,~ cold .,타다', None), ('verb,catch,. ~ cold,타다', None), ('verb,catch,~ . cold,타다', '. stands first or last'),
                             (good + '\n' + good, 'line 2 already has'), (good + '\nverb,catch,~ [ride],잡다', 'line 2 already has'),
                             (good + '\nverb,catch,~ bus,타다', 'line 2 already picks this sense for bus'),
                             (good + '\nverb,catch,~ [large],잡다', 'line 2 already picks 타다 for bus')]:
            choices.write_text(f'pos,lemma,with,meaning\n{rows}\n', encoding='utf-8')
            try:
                read_choices(choices, entries, {'buses|noun': 'bus'}, {'ride': ['^(?:버스|배)$', 1], 'large': ['^버스$', 1]})
                assert reason is None, rows
            except ValueError as error:
                assert reason and reason in str(error) and f'line {rows.count(chr(10)) + 2} ' in str(error), (rows, error)
        # Every expression follows one setting, the same one with a preposition after it.
        table, good = index.with_name('expressions.csv'), 'pair,take care\npair,take care of\nidiom,of course'
        for rows, reason in [(good, None), (good.replace('pair,take care of\n', ''), 'needs a row (phrasal, pair or idiom) for: take care of'),
                             (good.replace('idiom', 'idoim'), 'a row is phrasal, pair or idiom'), (good.replace('idiom', ''), 'a row is'),
                             (good + '\npair,take cares', 'no such expression'), (good + '\npair,of course', 'already has a row'),
                             (good.replace('pair,take care of', 'idiom,take care of'), 'take care of is idiom, but take care is pair')]:
            table.write_text(f'kind,lemma\n{rows}\n', encoding='utf-8')
            try:
                assert read_families(table, {'take care', 'take care of', 'of course'})['pair'] == ['take care', 'take care of']
                assert reason is None, rows
            except ValueError as error:
                assert reason and reason in str(error), (rows, error)
        db.execute('PRAGMA reverse_unordered_selects=ON')
        assert json.dumps(build_meanings(db, [], Path(__file__).with_name('general.csv'))) == json.dumps(reviewed)
        db.execute('PRAGMA reverse_unordered_selects=OFF')
        correction = index.with_name('local.csv')
        # An empty row takes a misleading part of speech out.
        correction.write_text('pos,lemma,first,second,third\nnoun,charge,요금,,\nnoun,pin,,,\n', encoding='utf-8')
        local = build_meanings(db, [correction], Path(__file__).with_name('general.csv'))
        assert local['entries']['charge|noun'] == ['요금', '혐의'] and 'pin|noun' not in local['entries']
        # One meaning is spelled one way in every table, and whoever broke a row reads where and how.
        for row, reason in [('verb,try on,입어보다,,', 'Spelled two ways: try on|verb'), ('noun,charge,요금,', 'an empty column keeps its comma'),
                            ('nuon,charge,요금,,', 'begins with a part of speech'), ('noun,pin,핀,,', 'already has a row'),
                            ('noun,charge,요금,요금,', 'stands twice'), ('noun,charge,요금,,혐의', 'an empty column stands before')]:
            correction.write_text(f'pos,lemma,first,second,third\nnoun,pin,,,\n{row}\n', encoding='utf-8')
            try:
                build_meanings(db, [correction], Path(__file__).with_name('general.csv'))
                assert False, row
            except ValueError as error:
                assert f'local.csv line 3 ({row}): ' in str(error) and reason in str(error), (row, error)
        # The release corrections must override source order for an inflected
        # verb without changing the lookup of its noun homograph.
        add_glosses(db, [('boil', 'verb', '비등하다'), ('boil', 'noun', '종기')])
        db.execute("INSERT INTO form VALUES ('boiled', 'verb', 'boil')")
        local = build_meanings(db, [Path(__file__).with_name('supplement.csv')],
                               Path(__file__).with_name('general.csv'))
        root_word = local['forms']['boiled|verb']
        assert local['entries'][root_word + '|verb'][:2] == ['끓다', '끓이다']
        assert local['entries']['boil|noun'] == ['종기']
        db.execute('ROLLBACK TO test_review')
        db.execute('RELEASE test_review')
        assert display['entries']['letter|noun'] == ['편지'] and 'letter|verb' not in display['entries']
        db.execute("INSERT INTO form VALUES ('letters', 'noun', 'light')")
        assert 'letters|noun' not in build_meanings(db, [])['forms']
        add_glosses(db, [('leg', 'noun', word) for word in ('구간', '각', '경기', '다리')] + [('hind leg', 'noun', '뒷다리')])
        assert build_meanings(db, [])['entries']['leg|noun'] == ['다리', '구간', '각']
        db.rollback()
    expressions = root / 'expressions.json'
    call('build-expressions', '--source', source, '--index', index, '--output', expressions)
    data = json.loads(expressions.read_text(encoding='utf-8'))
    assert data['entries'] == [['brown bear', 'noun', None, 'fixed', 'both', False],
                               ['bump into', 'verb', None, 'preposition', 'object', True],
                               ['fall back on', 'verb', None, 'preposition', 'no-object', False],
                               ['give up', 'verb', '포기하다', 'particle', 'both', False],
                               ['make sense', 'verb', None, 'verb', 'both', False],
                               ['make sense of chaos', 'verb', None, 'verb', 'both', False],
                               ['pair off', 'verb', None, 'particle', 'both', False],
                               ['pair off with', 'verb', None, 'preposition', 'both', False],
                               ['Roman numeral', 'noun', None, 'fixed', 'both', False],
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

    # Punctuation breaks a candidate, and a lone occurrence is insufficient.
    with sqlite3.connect(index) as db:
        db.executemany('INSERT INTO entry VALUES (?, ?)', [
            ('silver', 'adj'), ('bronze', 'adj'), ('lantern', 'noun'), ('silver lantern', 'noun'),
            ('bronze lantern', 'noun'),
        ])
    corpus, counts, enriched = (root / name for name in ('sentences.tsv.bz2', 'counts.json', 'enriched.json'))
    with bz2.open(corpus, 'wt', encoding='utf-8') as file:
        sentences = ['A silver lantern shone.', 'Mira purchased a silver lantern.',
                     'Silver, lantern, candle.', 'A bronze lantern fell.']
        for i, sentence in enumerate(sentences + ['The boats floated past the old gate at dawn.'] * 3000):
            file.write(f'{i}\teng\t{sentence}\n')
    count(corpus, index, [expressions], counts)
    build_association(index, expressions, counts, enriched)
    association = json.loads(enriched.read_text(encoding='utf-8'))
    assert [r[:2] for r in association['entries'] if r[3].startswith('corpus-')] == [['silver lantern', 'noun']]
    assert association['association']['scores']['silver lantern'][0] == 2
    # The tables of this directory build as well. What is wrong with a row stands in the last line of the error.
    if subprocess.run([sys.executable, Path(__file__).with_name('meanings.py'), '--bundle', root / 'bundle']).returncode:
        sys.exit(1)
print('SQLite and coverage: form_of, phrase, POS filtering, coverage metrics, corpus admission and the tables passed.')
