"""Build the local display dictionary independently of expression and grammar data."""
import argparse
from bisect import bisect_left
from collections import defaultdict
from contextlib import closing
import csv
from functools import lru_cache
import hashlib
from io import StringIO
import json
import lzma
from pathlib import Path
import re
from shutil import copy2, copyfileobj
import sqlite3
from tempfile import TemporaryDirectory

from language import DEFAULT_LANGUAGE, ROOT, load_language, translations

POSITIONS = {'noun', 'verb', 'adj', 'adv', 'prep_phrase', 'phrase', 'prep',
             'pron', 'conj', 'intj', 'num', 'det', 'particle'}
# "~행" or "~씨" attaches to another word, so it does not explain a content word on its own.
CONTENT = {'noun', 'adj', 'adv'}
# The names that the analysis gives a verb group (verbForm in probe/analysis.js).
FORMS = {'simple-present', 'simple-past', 'simple-future', 'habitual-past', 'imperative', 'participle',
         'gerund-phrase', 'to-infinitive', 'bare-infinitive', 'modal-infinitive'} | {
    voice + tense + aspect for voice in ('', 'passive-') for tense in ('present', 'past', 'future', 'modal')
    for aspect in ('', '-perfect', '-progressive', '-perfect-progressive') if voice or aspect}
# These verbs do not inflect: "willed" and "canned" belong to other entries.
MODALS = {'can', 'may', 'must', 'shall', 'will'}


# One word written short, the word itself, and the parts of speech it is short for. The word owns the
# meanings, the name and the level. What joins two words (gonna, gotta) is an entry of its own. A spelling
# without its apostrophe has a line only where people write it that way: stead and fore are other words.
SHORTENED = [line.split() for line in """
'cause because conj prep
cause because conj prep
cuz because conj prep
'cuz because conj prep
coz because conj prep
cos because conj prep
'til until prep conj
til until prep conj
'bout about prep adv
bout about prep adv
'round around prep adv
round around prep adv
'fore before conj prep
'neath beneath prep
'gainst against prep
'cross across prep
'cept except prep
'stead instead adv
'nother another det adj
'nuff enough adv adj det
'specially especially adv
'scuse excuse verb
s'pose suppose verb
'kay okay intj adj
'em them pron
em them pron
o' of prep
an' and conj
'n' and conj
'n and conj
ol' old adj
ol old adj
lil' little adj
lil little adj
li'l little adj
jus' just adv
thru through prep
fridge refrigerator noun
tho though adv conj
gon' gonna verb
coulda could've verb
shoulda should've verb
woulda would've verb
musta must've verb
mighta might've verb
""".strip().split('\n')]


# Compounds whose right spelling is open. The others that the source also lists as one word (laptop) are one.
OPEN = {name.strip() for name in """
air conditioner, air conditioning, air force, air fryer, back door, belly button, black eye, black market, blood test,
body bag, body spray, body wash, book club, break room, cab driver, car park, car wash, cash flow, cling film,
coffee shop, cotton ball, day job, dining room, dish soap, dog food, down payment, dress code, dressing room,
drive through, dry cleaner, face mask, face wash, fairy tale, field trip, fire truck, floor plan, food chain, gift card,
gift shop, ground floor, half brother, half sister, hand soap, heart attack, high school, home run, hot dog, hot sauce,
hot spring, ice cream, ice cube, ice pack, junk food, life jacket, light bulb, lip balm, lip gloss, living room,
locker room, lunch break, middle class, middle school, movie star, nail polish, night shift, peanut butter, phone call,
post office, power bank, power plant, road trip, school bus, school year, seat belt, soda water, soft drink,
stock market, sun cream, taxi driver, teddy bear, time zone, toilet paper, tow truck, trash bag, trash can, video game,
wine glass, zip code""".split(',')}

# Of two roots with a meaning, the everyday one: came belongs to come rather than to cum.
EVERYDAY_ROOTS = {'came|verb': 'come', 'dying|verb': 'die', 'flown|verb': 'fly', 'laid|verb': 'lay', 'ridden|verb': 'ride',
                  'singing|verb': 'sing', 'leaves|noun': 'leaf', 'stories|noun': 'story', 'corpses|noun': 'corpse',
                  'pens|noun': 'pen', 'whiskies|noun': 'whiskey', 'sunk|verb': 'sink', 'rated|verb': 'rate', 'rating|verb': 'rate',
                  'fulfilled|verb': 'fulfill', 'fulfilling|verb': 'fulfill', 'nosier|adj': 'nosy', 'nosiest|adj': 'nosy'}


def lookup_forms(db, entries):
    # Multiple possible roots are unsafe without a contextual lemmatizer.
    forms = {}
    # The plural of a pronoun is another word: "them" is listed under "it".
    roots = [(k,) for k in entries if ' ' not in k and not k.endswith('|pron')
             and not (k.endswith('|verb') and k[:-5] in MODALS)]
    db.execute('CREATE TEMP TABLE lookup_root (key TEXT PRIMARY KEY) WITHOUT ROWID')
    db.executemany('INSERT INTO lookup_root VALUES (?)', roots)
    for surface, pos, lemma in db.execute("""
            SELECT surface,pos,lemma FROM form JOIN lookup_root ON key = lemma || '|' || pos
            WHERE instr(surface,' ')=0 ORDER BY surface,pos,lemma"""):
        key = surface + '|' + pos
        if key not in entries:
            forms[key] = None if key in forms else lemma
    db.execute('DROP TABLE temp.lookup_root')
    return {k: v for k, v in forms.items() if v}


def noun_contexts(glosses):
    # Other headwords are independent evidence: a compound gloss can support the reading of its head.
    contexts = defaultdict(set)
    for (lemma, _), senses in glosses.items():
        if ' ' in lemma:
            parts = lemma.split()
            for word in (parts[0], parts[-1]):
                contexts[word].update(gloss for gloss, _ in senses)
    return contexts


def votes(gloss, siblings, evidence):
    # A short gloss inside a longer sibling (텔레비 / 텔레비전) does not count that sibling's compounds.
    longer = [other for other in siblings if gloss in other and gloss != other]
    return sum(gloss in text and not any(other in text for other in longer) for text in evidence)


def synonym_preference(glosses, familiar, language):
    """Prefer a verb or modifier whose stem recurs in derived headwords (kidnap / kidnapper), then a
    rendering that a reviewer already chose. Short nouns have too many Korean homographs for either."""
    stem = re.compile(language['stemPattern'])
    derived = defaultdict(set)
    for (lemma, pos), senses in glosses.items():
        if ' ' not in lemma and pos != 'name':
            derived[lemma].update(gloss for gloss, _ in senses)
    words = sorted(derived)

    @lru_cache(maxsize=None)
    def family(lemma):
        root = lemma[:-1] if lemma[-1] in 'ey' else lemma
        found = []
        for word in words[bisect_left(words, root):] if len(lemma) > 3 else ():
            if not word.startswith(root):
                break
            if word != lemma and len(word) <= len(lemma) + 5:
                found += derived[word]
        return found

    def preference(lemma, pos, gloss):
        if pos not in ('verb', 'adj', 'adv'):
            return 0
        match = stem.fullmatch(gloss)
        return (-sum(match[1] in text for text in family(lemma)) if match else 0, (pos, gloss) not in familiar)
    return preference


PARTICLES = set('about against as at away by down for from in into of off on out over through to up with'.split())
# A longer expression that only adds these is the same one (complement in extension/meanings.mjs).
COMPLEMENTS = set('about against as at be by for from in into of off on onto over to with'.split())


# Display boundaries only. Keep lexicalized product/service heads, not arbitrary
# noun pairs. A missing translation must not turn a component into a gloss.
PRODUCTS = set('''cream lotion gel soap spray shampoo conditioner polish remover cleaner detergent bleach
powder oil balm mask brush paste wash perfume tissue towel paper bag case box bottle can cup glass
juice milk tea coffee butter sauce bread cheese cake pie soup salad sandwich bar candy gum drink water
pill medicine shot test machine dryer iron pump filter battery cable charger screen phone camera clock
card ticket pass permit license licence plan policy insurance service care treatment surgery therapy
support delivery rental loan account fee tax bill rate fund check transfer order report record form'''.split())


def unit_index(db):
    units = {}
    for lemma, pos in db.execute("""SELECT lemma,pos FROM entry WHERE instr(lemma,' ')>0
            AND pos IN ('verb','noun','name') ORDER BY lemma,pos"""):
        if not re.fullmatch(r"[a-z']+(?: [a-z']+){1,5}", lemma):
            continue
        parts = lemma.split()
        if pos == 'verb' and set(parts[1:-1]).intersection({
                "one's", "someone's", 'someone', 'something', 'oneself', 'the', 'a', 'an'}):
            units[lemma] = pos
        elif pos == 'noun' and parts[-1] in PRODUCTS:
            units[lemma] = pos
        elif pos == 'name' and parts[0] not in ('a', 'the'):
            units[lemma] = pos
    return units


def joined_spellings(db, fixed):
    # Only collapse reviewed compounds with evidence for the joined spelling.
    nouns = {w for w, in db.execute("SELECT DISTINCT lemma FROM form WHERE pos='noun'")}
    return {key.replace(' ', ''): key for key, pos in fixed.items()
            if pos == 'noun' and ' ' in key and key.replace(' ', '') in nouns}


def unit_variants(db, fixed, units, joined):
    # Some verb heads have no translated entry of their own. Resolve their forms
    # independently so a new idiom never changes single-word lookup or level.
    heads = {key.split()[0] for index in (fixed, units) for key, pos in index.items()
             if pos in ('phrase', 'verb')}
    roots = {}
    for surface, lemma in db.execute("SELECT surface,lemma FROM form WHERE pos='verb' ORDER BY surface,lemma"):
        if lemma in heads and surface not in heads:
            roots[surface] = None if surface in roots else lemma

    # Retain product nouns indexed only with a hyphen or as one word.
    nouns = {w for w, in db.execute("SELECT DISTINCT lemma FROM form WHERE pos='noun'")}
    for word in sorted(w for w in nouns if w.count('-') == 1):
        left, right = word.split('-')
        if left.isalpha() and right in PRODUCTS:
            units.setdefault(left + ' ' + right, 'noun')
    # Do not infer boundaries just from a suffix (e.g. com + pass).
    translated = {w for w, in db.execute("SELECT DISTINCT lemma FROM gloss WHERE pos='noun' AND instr(lemma,' ')=0")}
    heads = sorted(PRODUCTS & translated)
    for word in sorted(translated & nouns):
        for head in heads:
            if word.endswith(head) and len(word) >= len(head) + 3 and word[:-len(head)] in translated:
                units.setdefault(word[:-len(head)] + ' ' + head, 'noun')
    return dict(verbs={s: v for s, v in roots.items() if v}, joined={c: o for c, o in joined.items() if o in OPEN},
                closed={o: c for c, o in joined.items() if o not in OPEN})


def titles(entries):
    """Your Majesty and Her Majesty say no more than majesty does, so all of them are that word."""
    named = {}
    for key, senses in entries.items():
        lemma, pos = key.split('|')
        owner, *rest = lemma.split()
        if owner in {'my', 'your', 'his', 'her', 'our', 'their'} and pos in ('noun', 'phrase'):
            tails = [tail for tail in (' '.join(rest[i:]) for i in range(len(rest)))
                     if set(senses) <= set(entries.get(tail + '|noun', ()))]
            named.update({name: tails[-1] for name in (lemma, *tails[:-1]) if tails})
    return named


def table(path, *header):
    """The rows of a CSV, each with what rejects it by naming the file, the line and what is wrong there."""
    data = path.read_bytes()
    try:
        rows = csv.reader(StringIO(data.decode(), newline=''))
    except UnicodeDecodeError as error:
        raise ValueError(f'{path.name} line {data.count(10, 0, error.start) + 1}: save the file as UTF-8') from None
    if (found := next(rows, [])) != list(header):
        raise ValueError(f'{path.name} line 1: the header is {",".join(header)}, not {",".join(found)!r}')
    for row in rows:
        def reject(reason):
            raise ValueError(f'{path.name} line {rows.line_num} ({",".join(row)}): {reason}')
        if len(row) < len(header):
            reject('a row is ' + ','.join(header) + ', and an empty column keeps its comma')
        yield row, reject


def build_meanings(db, corrections, general=None, language=None):
    if language is None:
        language = load_language()
    short = re.compile(language['shortGlossPattern'])
    source = json.loads(db.execute("SELECT value FROM metadata WHERE key='source'").fetchone()[0])
    source['changes'] = language['meaningChanges']
    source['corrections'] = {}
    entries = {}
    tables = ([general] if general else []) + list(corrections)
    familiar = set()
    spelled = {}
    for path in tables:
        seen = set()
        for row, reject in table(path, 'pos', 'lemma', 'first', 'second', 'third'):
            pos, lemma, *columns = row
            senses = [s for s in columns if s]
            if pos not in POSITIONS or not lemma:
                reject(f'a row begins with a part of speech ({", ".join(sorted(POSITIONS))}) and a word')
            if (pos, lemma) in seen:
                reject(f'{path.name} already has a row for {pos} {lemma}')
            seen.add((pos, lemma))
            if len(senses) != len(set(senses)):
                reject('the same meaning stands twice')
            if columns[:len(senses)] != senses or len(columns) > 3 and not columns[-1]:
                reject('an empty column stands before a meaning, or behind the third one')
            familiar.update((pos, sense) for sense in senses)
            # One meaning is spelled one way across the tables, or both spellings show side by side.
            for sense in senses:
                if (other := spelled.setdefault((pos, lemma, sense.replace(' ', '')), sense)) != sense:
                    reject(f'Spelled two ways: {lemma}|{pos} {sense}, but {other} in another row')
    glosses = translations(db, language)
    contexts = noun_contexts(glosses)
    glosses = translations(db, language, synonym_preference(glosses, familiar, language))
    for (lemma, pos), senses in glosses.items():
        senses = [sense for sense in senses if short.fullmatch(sense[0])
                  and not (pos in CONTENT and sense[0].startswith('~'))]
        if pos not in POSITIONS or not senses:
            continue
        if pos == 'noun' and len(senses) > 1:
            evidence, siblings = contexts.get(lemma, ()), [gloss for gloss, _ in senses]
            # Marked uses stay last however often their spelling occurs.
            senses.sort(key=lambda sense: (sense[1], -votes(sense[0], siblings, evidence)))
        # The gloss stands alone below a subtitle, so the mark for "attaches to another word" goes.
        entries[lemma + '|' + pos] = [gloss.lstrip('~') for gloss, _ in senses[:3]]
    # Add the general review before local corrections. A new homograph must not
    # steal an inflection from an established entry, or change its level.
    established = set(entries) if general else None
    reviewed = {}
    corrected, emptied, unordered = set(), set(), language.get('unordered', ())
    fixed = {}
    for path in tables:
        source['corrections'][path.name] = hashlib.sha256(path.read_bytes()).hexdigest()
        with path.open(encoding='utf-8', newline='') as f:
            rows = csv.reader(f)
            next(rows)
            for pos, lemma, first, second, third, *more in rows:
                key = lemma + '|' + pos
                # Reviewed entries can keep more senses than the source fallback's first three.
                senses = [s for s in (first, second, third, *more) if s]
                if not senses:
                    # A reviewer found no use of this part of speech worth showing.
                    entries.pop(key, None)
                    emptied.add(key)
                    if general:
                        established.discard(key)
                    continue
                # Filling in a minor part of speech (to air) does not make it the main one.
                if path.name not in unordered:
                    corrected.add(key)
                if path == general:
                    reviewed[key] = senses
                    if pos in ('noun', 'phrase') and ' ' in lemma:
                        fixed[lemma] = pos
                    # Black sheep is reviewed as an expression, but it takes a determiner like any noun.
                    # What people also say on its own (Good job!) does not.
                    if pos == 'phrase' and lemma + '|intj' not in entries and db.execute(
                            "SELECT 1 FROM entry WHERE lemma=? AND pos='noun'", (lemma,)).fetchone():
                        entries.setdefault(lemma + '|noun', senses)
                elif general:
                    established.add(key)
                    # A single local reading is evidence for one use, not an exhaustive list.
                    if len(senses) == 1 and key in reviewed:
                        alternative = next((s for s in reviewed[key] if s != first), None)
                        if alternative:
                            senses.append(alternative)
                entries[key] = senses
    # Lap top is reviewed as an expression, but laptop is the word. It takes the meaning and leaves the other spelling as a form.
    joined = joined_spellings(db, fixed) if general else {}
    for closed, spaced in joined.items():
        if spaced not in OPEN:
            key = closed + '|noun'
            entries[key] = reviewed[key] = entries.pop(spaced + '|noun')
            corrected.add(key)
            established.add(key)
            established.discard(spaced + '|noun')
    forms = lookup_forms(db, entries)
    if not general:
        return dict(schemaVersion=1, source=source, entries=entries, forms=forms)
    forms.update(lookup_forms(db, {key: entries[key] for key in established}))
    forms.update({key: root for key, root in EVERYDAY_ROOTS.items() if key not in entries and root + key[key.index('|'):] in entries})
    # The plural of bee is long gone.
    forms.pop('been|noun', None)
    forms.update({spaced + '|noun': closed for closed, spaced in joined.items() if spaced not in OPEN})
    for short, word, *parts in SHORTENED:
        forms.update({f'{short}|{pos}': word for pos in parts if f'{word}|{pos}' in entries})
    nouns = {key[:-5] for key in entries.keys() | forms.keys() if key.endswith('|noun')}
    # Manning looks like a form of a verb.
    acting = {surface for surface, in db.execute("SELECT surface FROM form WHERE pos='verb' AND instr(lemma,' ')=0")}
    names = [lemma for lemma, in db.execute("SELECT lemma FROM entry WHERE pos='name' ORDER BY lemma")
             if lemma in nouns or lemma in acting]
    # Christmas means the same with its capital, while Chase is no chase.
    proper = [lemma for lemma in names if ' ' not in lemma and any(gloss == entries.get(lemma + '|noun', [None])[0] for gloss, _ in glosses.get((lemma, 'name'), ()))]
    # A saved word that an earlier version filed under another word (artistic under autistic) has a way back.
    renamed = defaultdict(list)
    for surface, pos, lemma in db.execute("SELECT * FROM unrelated ORDER BY surface,pos,lemma"):
        if ' ' not in surface and lemma + '|' + pos in entries and lemma not in renamed[surface]:
            renamed[surface].append(lemma)
    # Nor does an inflection lead to it: born bears nothing.
    for key in sorted(emptied - entries.keys() & forms.keys()):
        renamed[key.split('|')[0]].append(forms.pop(key))
    renamed = {surface: lemmas for surface, lemmas in renamed.items() if lemmas}
    source['changes'] += ' General dialogue and verb review; proper-name collisions (see DATA-LICENSE.md).'
    source['changes'] += ' Indexed multiword names, idiomatic verb frames and product/service compounds.'
    source['changes'] += ' Added pronoun frames, compound spelling variants and unit-only verb roots.'
    units = unit_index(db)
    # Hide and seek and put on weight have one meaning of their own as a whole. Take out of is a verb and its particles.
    for key in entries:
        lemma, pos = key.split('|')
        if pos == 'noun' and lemma.count(' ') > 1:
            fixed.setdefault(lemma, pos)
        elif pos == 'verb' and lemma.count(' ') > 1 and lemma.split()[-1] not in PARTICLES:
            units.setdefault(lemma, pos)
    variants = dict(unit_variants(db, fixed, units, joined), titles=titles(entries))
    # Display evidence only; keep sense order, level and the lookup index independent.
    reviewed_words = [key for key in reviewed if ' ' not in key]
    interjections = [w for w, in db.execute("""SELECT DISTINCT lemma FROM gloss
        WHERE pos='intj' AND instr(lemma,' ')=0 ORDER BY lemma""")]
    source['changes'] += ' Marked general word reviews and interjection homographs.'
    # Inflections of a verb without a meaning still share one headword, unless it is one itself (grovelling).
    verbs = [w for w, in db.execute("""SELECT DISTINCT lemma FROM form AS own WHERE pos='verb'
                 AND NOT ((lemma GLOB '*ing' OR lemma GLOB '*ed') AND EXISTS (SELECT 1 FROM form
                     WHERE surface=own.lemma AND pos='verb' AND lemma<>own.lemma)) ORDER BY lemma""")
             if w.isalpha() and w + '|verb' not in entries]
    source['changes'] += ' Listed verbs without a translation.'
    tenses, choices = ROOT / language['tenses'], ROOT / language['choices']
    for path in (tenses, choices):
        source['corrections'][path.name] = hashlib.sha256(path.read_bytes()).hexdigest()
    return dict(schemaVersion=1, source=source, entries=entries, forms=forms, names=names, proper=proper, fixed=fixed,
                units=units, variants=variants, reviewed=reviewed_words, corrected=sorted(corrected),
                interjections=interjections, verbs=' '.join(verbs), renamed=renamed, adverbEndings=language['adverbEndings'],
                tenses=read_tenses(tenses))


def read_tenses(path):
    """One meaning for each tense name, and one for each expression whose own meaning replaces it.
    An expression without a meaning gets none, as no single one holds for it."""
    tenses = dict(form={}, expression={})
    for row, reject in table(path, 'kind', 'name', 'meaning'):
        if len(row) != 3 or row[0] not in tenses:
            reject('a row is form or expression, the name, and one meaning')
        kind, name, meaning = row[0], row[1], row[2].strip()
        if kind == 'expression' and name != 'used to' and not re.fullmatch(r"(?:be|have)(?: [a-z]+)+", name):
            reject('an expression starts with the base auxiliary be or have, or is used to')
        if kind == 'form' and name not in FORMS:
            reject(f'the analysis has no tense {name}')
        if name in tenses[kind]:
            reject(f'{name} already has a row')
        if kind == 'form' and not meaning:
            reject('only an expression may go without a meaning')
        tenses[kind][name] = meaning
    return tenses


def read_families(path, words):
    """Which setting each expression of the dictionary follows: every one has a row, and none leads elsewhere with
    a preposition after it (pay attention to)."""
    families = {}
    with path.open(encoding='utf-8', newline='') as f:
        rows = csv.reader(f)
        if next(rows) != ['kind', 'lemma']:
            raise ValueError(f'Invalid expression header: {path}')
        for row in rows:
            def reject(reason):
                raise ValueError(f'{path.name} line {rows.line_num} ({",".join(row)}): {reason}')
            if len(row) != 2 or row[0] not in ('phrasal', 'pair', 'idiom'):
                reject('a row is phrasal, pair or idiom, and the expression')
            if row[1] not in words:
                reject('the dictionary has no such expression')
            if row[1] in families:
                reject('already has a row')
            families[row[1]] = row[0]
    if missing := sorted(words - families.keys()):
        raise ValueError(f'{path.name} needs a row (phrasal, pair or idiom) for: ' + ', '.join(missing))
    kinds = defaultdict(list)
    for word, kind in sorted(families.items()):
        kinds[kind].append(word)
        parts = word.split(' ')
        while len(parts) > 2 and parts[-1] in COMPLEMENTS:
            parts.pop()
            shorter = ' '.join(parts)
            if families.get(shorter, kind) != kind:
                raise ValueError(f'{path.name}: {word} is {kind}, but {shorter} is {families[shorter]}')
    return kinds


def read_choices(path, entries, forms, kinds):
    """Which sense in the dictionary the words beside a word pick, written around its place: "~ of"."""
    nouns = {name: {key[:-5] for key, senses in entries.items() if key.endswith('|noun')
                    and any(re.search(pattern, sense) for sense in senses[:count])}
             for name, (pattern, count) in kinds.items()}
    headwords = {key.split('|')[0] for key in entries}
    chosen, lines = defaultdict(dict), {}
    with path.open(encoding='utf-8', newline='') as f:
        rows = csv.reader(f)
        if next(rows) != ['pos', 'lemma', 'with', 'meaning']:
            raise ValueError(f'Invalid choice header: {path}')
        for row in rows:
            def reject(reason):
                raise ValueError(f'{path.name} line {rows.line_num} ({",".join(row)}): {reason}')
            if len(row) != 4:
                reject('a row is pos,lemma,with,meaning')
            pos, lemma, beside, meaning = row
            key, parts = lemma + '|' + pos, beside.split(' ')
            if key not in entries:
                reject(f'the dictionary has no {pos} {lemma}')
            senses = meaning.split('|')
            if len(senses) != len(set(senses)) or any(sense not in entries[key] for sense in senses):
                reject(f'not distinct senses of {lemma}; the dictionary has {", ".join(entries[key])}')
            if parts.count('~') != 1 or len(parts) < 2:
                reject('write ~ once, where the word stands, with other words beside it')
            if '.' in parts[1:-1]:
                reject('. stands first or last, where the sentence begins or the clause ends')
            for part in parts:
                if part.startswith('['):
                    if part[1:-1] not in {'person', 'thing', 'number', 'object', 'none', 'state', *kinds} or part[-1] != ']':
                        reject(f'unknown kind {part}')
                    # Any object at all, and no object: She cheered him up, but She cheered up.
                    if part in ('[object]', '[none]', '[state]') and (pos != 'verb' or parts[-2:] != ['~', part]):
                        reject(f'{part} stands last, right after ~')
                    if part == '[thing]' and (pos != 'verb' or parts[:2] != ['~', '[thing]']):
                        reject('[thing] is only the object immediately after the verb')
                elif part not in ('~', '$', '.', "one's") and part not in headwords:
                    root = next((forms[k] for k in (part + '|noun', part + '|verb') if k in forms), None)
                    reject(f'write {root}, not {part}' if root else f'unknown word {part}')
            if beside in chosen[key]:
                reject(f'line {lines[key, beside]} already has these words')
            # Rows that differ only in one noun can claim the same noun.
            for other, sense in chosen[key].items():
                pairs = [pair for pair in zip(parts, other.split(' ')) if pair[0] != pair[1]]
                if len(parts) != len(other.split(' ')) or len(pairs) != 1:
                    continue
                sets = [nouns.get(name[1:-1]) if name.startswith('[') else {name} for name in pairs[0]]
                shared = None not in sets and sets[0] & sets[1]
                named = any(not name.startswith('[') for name in pairs[0])
                if shared and named == (sense == meaning):
                    reject(f'line {lines[key, other]} already picks {"this sense" if named else sense} for '
                           + ', '.join(sorted(shared)[:3]))
            chosen[key][beside] = meaning
            lines[key, beside] = rows.line_num
    return {key: list(rows.items()) for key, rows in chosen.items()}


def unpack(source, destination):
    with lzma.open(source) as packed, destination.open('wb') as output:
        copyfileobj(packed, output)


if __name__ == '__main__':
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument('--language', default=DEFAULT_LANGUAGE)
    parser.add_argument('--index', type=Path, help='Override the pinned release index for experiments')
    output = parser.add_mutually_exclusive_group()
    output.add_argument('--output', type=Path)
    output.add_argument('--bundle', type=Path, help='Write meanings, expressions and data license into this directory')
    parser.add_argument('--corrections', nargs='*', type=Path)
    args = parser.parse_args()
    language = load_language(args.language)
    corrections = args.corrections if args.corrections is not None else [ROOT / p for p in language['corrections']]
    with TemporaryDirectory() as temp:
        index = args.index or Path(temp) / 'index.sqlite'
        if not args.index:
            unpack(ROOT / language['releaseIndex'], index)
        with closing(sqlite3.connect(index.resolve().as_uri() + '?mode=ro', uri=True)) as db:
            db.execute('PRAGMA mmap_size=134217728')
            data = build_meanings(db, corrections, ROOT / language['general'], language)
    data.update(kinds=language['kinds'],
                choices=read_choices(ROOT / language['choices'], data['entries'], data['forms'], language['kinds']))
    families = read_families(ROOT / language['expressions'], {key.split('|')[0] for key in data['entries'] if ' ' in key}
                             | set(data['variants']['closed'].values()))
    path = (args.bundle / 'meanings.json' if args.bundle else args.output) or (ROOT / language['index']).with_name('meanings.json')
    path.parent.mkdir(parents=True, exist_ok=True)
    path.write_text(json.dumps(data, ensure_ascii=False, separators=(',', ':')), encoding='utf-8')
    if args.bundle:
        with lzma.open(ROOT / language['releaseExpressions']) as packed:
            expressions = dict(json.load(packed), families=families)
        path.with_name('expressions.json').write_text(json.dumps(expressions, ensure_ascii=False, separators=(',', ':')), encoding='utf-8')
        copy2(ROOT / language['notice'], args.bundle / 'DATA-LICENSE.md')
    print(json.dumps({key: len(data[key]) for key in ('entries', 'forms')}))
