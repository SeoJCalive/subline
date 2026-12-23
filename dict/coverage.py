"""Download Kaikki, build a local English-to-meaning index, and measure original-data gaps."""
import argparse
from collections import Counter, defaultdict
from contextlib import closing
import csv
import gzip
import hashlib
import json
import lzma
from pathlib import Path
import re
from shutil import copy2, copyfileobj
import sqlite3
from tempfile import TemporaryDirectory
from urllib.request import Request, urlopen
import unicodedata
import zlib

from language import DEFAULT_LANGUAGE, ROOT, load_language, translations

DATA = ROOT / "data"
SOURCE = "https://kaikki.org/dictionary/raw-wiktextract-data.jsonl.gz"
CREDITS = {"author": "English Wiktionary contributors", "extractor": "Kaikki / Wiktextract",
           "license": "CC BY-SA 4.0", "license_url": "https://creativecommons.org/licenses/by-sa/4.0/",
           "notice": "DATA-LICENSE.md"}
SCHEMA = """
CREATE TABLE entry (lemma TEXT, pos TEXT, PRIMARY KEY (lemma, pos)) WITHOUT ROWID;
CREATE TABLE gloss (lemma TEXT, pos TEXT, position INTEGER, {gloss_column} TEXT, sense INTEGER, tags TEXT,
                    PRIMARY KEY (lemma, pos, position)) WITHOUT ROWID;
CREATE TABLE form (surface TEXT, pos TEXT, lemma TEXT, PRIMARY KEY (surface, pos, lemma)) WITHOUT ROWID;
CREATE TABLE unrelated (surface TEXT, pos TEXT, lemma TEXT, PRIMARY KEY (surface, pos, lemma)) WITHOUT ROWID;
CREATE TABLE metadata (key TEXT PRIMARY KEY, value TEXT) WITHOUT ROWID;
"""


def normal(text):
    return " ".join(unicodedata.normalize("NFC", text).replace("’", "'").casefold().split())


# Translation tables write a sense's register in parentheses or before a colon.
SENSE_LABELS = {'archaic', 'auxiliary', 'dated', 'derogatory', 'historical', 'obsolete', 'offensive',
                'pejorative', 'rare', 'slang', 'slur', 'vulgar'}


def sense_labels(sense):
    labels = {'slur'} if re.search(r'\bslur\b', sense) else set()
    for match in re.finditer(r'\(([^)]*)\)|^([^:]{1,40}):', sense):
        labels |= SENSE_LABELS.intersection(re.findall('[a-z]+', (match[1] or match[2]).lower()))
    return labels


# A noun has no gerund: the page of sinking means the verb sink, not a kitchen sink.
VERBAL, GRADED = {"past", "participle", "present", "third-person", "gerund"}, {"comparative", "superlative"}
INFLECTIONS = {"verb": VERBAL, "noun": {"plural"}, "name": {"plural"}, "adj": GRADED, "adv": GRADED}
ANY = VERBAL | GRADED | {"plural"}
# Nobody expects these forms today, so a living word with the same spelling is not one of them.
UNUSUAL = {"archaic", "dated", "dialectal", "historical", "humorous", "hypercorrect", "misspelling", "nonstandard",
           "obsolete", "poetic", "proscribed", "rare", "uncommon"}
ENDINGS = {"noun": "s", "adj": ("er", "st"), "adv": ("er", "st")}


def inflects(word, pos, root, tags):
    """A page also calls a euphemism, a diminutive and an agent noun a form of its root (loving / fucking,
    townie / town, wager / wage). Only an inflection, the number of a noun or another notation is the same word."""
    letters, base = (re.sub(r"[\W_]", "", unicodedata.normalize("NFKD", text)) for text in (word, root))
    return bool(INFLECTIONS.get(pos, ANY) & tags) or "singular" in tags or base in (letters, letters + "s", letters + "es")


def same_word(link, usual, confirmed, headwords):
    """Whether a listed inflection may stand for its root although another word can have the same spelling.

    An unusual form may not (paste, once a plural of pasta). Nor may a cell in the table of the root that the
    word's own page does not confirm, unless it looks like that form (dubious, listed as most automatic).
    """
    surface, pos, root = link
    roots = headwords.get((surface, pos))
    return roots is None or root in roots or usual and (confirmed or surface.endswith(ENDINGS.get(pos, "")))


def sidecar(path):
    return path.with_name(path.name + ".source.json")


def download(path, sample_bytes=None):
    if sample_bytes is not None and not 1 <= sample_bytes <= 16 * 1024 * 1024:
        raise ValueError("sample bytes must be between 1 and 16777216")
    path.parent.mkdir(parents=True, exist_ok=True)
    temp = path.with_name(path.name + ".partial")
    headers = {"Range": f"bytes=0-{sample_bytes - 1}"} if sample_bytes else {}
    digest = hashlib.sha256()
    size = 0
    try:
        with urlopen(Request(SOURCE, headers=headers), timeout=60) as response, temp.open("wb") as output:
            if sample_bytes and (response.status != 206 or not response.headers.get("Content-Range", "").startswith(f"bytes 0-{sample_bytes - 1}/")):
                raise ValueError("upstream did not honor the bounded range request")
            while chunk := response.read(1024 * 1024):
                size += len(chunk)
                if sample_bytes and size > sample_bytes:
                    raise ValueError("sample exceeded requested size")
                digest.update(chunk)
                output.write(chunk)
            if size != int(response.headers.get("Content-Length", size)) or (sample_bytes and size != sample_bytes):
                raise ValueError("incomplete download")
            metadata = dict(CREDITS, url=response.url, bytes=size, sha256=digest.hexdigest(),
                            last_modified=response.headers.get("Last-Modified"), partial_sample=bool(sample_bytes))
        temp.replace(path)
        sidecar(path).write_text(json.dumps(metadata, ensure_ascii=False, indent=2) + "\n", encoding="utf-8")
        return metadata
    finally:
        temp.unlink(missing_ok=True)


def records(path, partial):
    if not partial:
        opener = gzip.open if path.suffix == ".gz" else open
        with opener(path, "rb") as file:
            yield from file
        return
    # A downloaded prefix is not a complete gzip member. Only emit complete JSONL records.
    decoder = zlib.decompressobj(16 + zlib.MAX_WBITS)
    tail = b""
    with path.open("rb") as file:
        while chunk := file.read(65536):
            *lines, tail = (tail + decoder.decompress(chunk)).split(b"\n")
            yield from lines


def build(source, index, language=None):
    if language is None:
        language = load_language()
    tag = language["tag"]
    metadata = json.loads(sidecar(source).read_text(encoding="utf-8")) if sidecar(source).exists() else dict(
        CREDITS, partial_sample=False, input_kind="caller-supplied", bytes=source.stat().st_size)
    index.parent.mkdir(parents=True, exist_ok=True)
    temp = index.with_name(index.name + ".building")
    # Open exclusively so another build cannot overwrite this build's temporary DB.
    with temp.open("xb"):
        pass
    rows = 0
    try:
        with closing(sqlite3.connect(temp)) as db, db:
            db.executescript(SCHEMA.format(gloss_column=language["glossColumn"]))
            entries, links, unrelated, headwords, glosses = [], {}, set(), {}, defaultdict(list)

            def insert_batch():
                db.executemany("INSERT OR IGNORE INTO entry VALUES (?, ?)", entries)
                entries.clear()

            def link(surface, pos, root, tags, confirmed=False):
                if surface != root:
                    usual, page = links.get((surface, pos, root), (False, False))
                    links[surface, pos, root] = usual or not tags & UNUSUAL, page or confirmed

            for line in records(source, metadata["partial_sample"]):
                if not line.strip():
                    continue
                item = json.loads(line)
                if item.get("lang_code") != "en" or not item.get("word") or not item.get("pos"):
                    continue
                word, pos = normal(item["word"]), item["pos"]
                senses = item.get("senses", [])
                roots = set()
                for sense in senses:
                    for base in sense.get("form_of", []):
                        if base.get("word"):
                            roots.add(root := normal(base["word"]))
                            if inflects(word, pos, root, tags := set(sense.get("tags", []))):
                                link(word, pos, root, tags, True)
                            else:
                                unrelated.add((word, pos, root))
                if any(not sense.get("form_of") and not sense.get("alt_of") for sense in senses):
                    headwords[word, pos] = headwords.get((word, pos), frozenset()) | roots
                if roots and all(sense.get("form_of") for sense in senses):
                    continue
                entries.append((word, pos))
                # Common-word pages precede capitalized homographs (ram / RAM).
                capital = item["word"].casefold() != item["word"]
                for translation in item.get("translations", []):
                    if translation.get("code") == tag or translation.get("lang_code") == tag:
                        if gloss := translation.get("word", "").strip():
                            sense = translation.get("sense", "")
                            glosses[word, pos].append((capital, gloss, (rows, sense),
                                                       {*translation.get("tags", []), *sense_labels(sense)}))
                for form in item.get("forms", []):
                    if form.get("form") and INFLECTIONS.get(pos, ANY) & (tags := set(form.get("tags", []))):
                        link(normal(form["form"]), pos, word, tags)
                rows += 1
                if rows % 2000 == 0:
                    insert_batch()
            insert_batch()
            if not rows:
                raise ValueError("no English headword entries in input")
            forms = {link for link, evidence in links.items() if same_word(link, *evidence, headwords)}
            db.executemany("INSERT INTO form VALUES (?, ?, ?)", sorted(forms))
            # Earlier versions filed these under the root. Their saved words need to find the way back.
            db.executemany("INSERT INTO unrelated VALUES (?, ?, ?)", sorted((unrelated | links.keys()) - forms))
            for (word, pos), found in glosses.items():
                senses = {}
                db.executemany("INSERT INTO gloss VALUES (?, ?, ?, ?, ?, ?)", [
                    (word, pos, i, gloss, senses.setdefault(sense, len(senses)), " ".join(sorted(tags)))
                    for i, (_, gloss, sense, tags) in enumerate(sorted(found, key=lambda row: row[0]))])
            db.execute("INSERT INTO metadata VALUES ('source', ?)", (json.dumps(metadata, ensure_ascii=False),))
            totals = {table: db.execute(f"SELECT count(*) FROM {table}").fetchone()[0] for table in ("entry", "gloss", "form")}
        temp.replace(index)
        return totals
    finally:
        temp.unlink(missing_ok=True)


def release(index, output):
    """Pack the part of the index that the display build reads."""
    with TemporaryDirectory() as directory:
        subset = Path(directory) / index.name
        copy2(index, subset)
        with closing(sqlite3.connect(subset)) as db:
            for table in ("form", "unrelated"):
                db.execute(f"DELETE FROM {table} WHERE instr(surface, ' ') > 0 OR instr(lemma, ' ') > 0")
            db.execute("""DELETE FROM entry WHERE pos <> 'name' AND (instr(lemma, ' ') = 0
                OR pos NOT IN ('noun', 'verb', 'adj', 'adv', 'phrase', 'prep_phrase'))""")
            db.commit()
            db.execute("VACUUM")
            totals = {table: db.execute(f"SELECT count(*) FROM {table}").fetchone()[0] for table in ("entry", "gloss", "form")}
        with subset.open("rb") as source, lzma.open(output, "wb", preset=9 | lzma.PRESET_EXTREME) as packed:
            copyfileobj(source, packed)
    return totals


# These can introduce an oblique. Directional particles such as 'up' and 'off'
# are not licensed as prepositions by a phrasal-verb category alone.
PREPOSITIONS = set('about across after against around as at by for from into of on onto round through to upon with without'.split())
PARTICLES = set('along apart around aside away back by down in off on out over round through together up'.split())
SLOTS = {'someone', 'somebody', 'something'}
GRAMMAR = {'used to', 'use to', 'have to', 'need to', 'going to', 'be going to', 'be allowed to'}
FIXED = {'English collocations', 'English idioms', 'English light verb constructions',
         'English terms with placeholder "it"'}
SPEECH = {'English discourse markers', 'English filled pauses', 'English greetings', 'English farewells',
          'English speech-act adverbs', 'English terms of address', 'English quotatives'}
IDIOM_TAGS = {'idiomatic', 'figuratively', 'euphemistic'}
FORMULA = re.compile(r'^(?:used (?:as|to) |(?:an? )?(?:expression|exclamation|greeting)\b|indicates?\b|expresses?\b)'
                     r'|^an? [^.;]*\b(?:response|reply|filler|discourse marker)\b', re.I)
COMPLEMENT = re.compile(r"\bwith ['‘’\u201c\u201d\"]([a-z]+)['‘’\u201c\u201d\"]|\(([a-z]+) [a-z ]+\)", re.I)


def example_tails(item, parts):
    """Extend verb–noun idioms with recurring lexical prepositional complements."""
    if len(parts) != 2:
        return ()
    head, noun = parts
    prefix = ' '.join(parts)
    surfaces = {head}
    for form in item.get('forms', []):
        words = normal(form.get('form', '')).split()
        if len(words) == 2 and words[1] == noun:
            surfaces.add(words[0])
    pattern = re.compile(rf"\b(?:{'|'.join(map(re.escape, sorted(surfaces)))}) {re.escape(noun)} "
                         rf"({'|'.join(sorted(PREPOSITIONS))}) (the )?([a-z]+)\b")
    counts, bare = Counter(), set()
    for sense in item.get('senses', []):
        if not set(sense.get('tags', [])) & IDIOM_TAGS:
            continue
        for text in {normal(ex.get('text', '')) for ex in sense.get('examples', [])}:
            for prep, det, tail in set(pattern.findall(text)):
                if tail in {'i', 'you', 'he', 'she', 'we', 'they', 'it', 'what', 'who', 'the', 'a', 'an', 'his', 'her', 'my', 'their', 'our', 'your', 'this', 'that'}:
                    continue
                counts[prep, tail] += 1
                if not det:
                    bare.add((prep, tail))
    return (f'{prefix} {prep} {tail}' for prep, tail in sorted(bare) if counts[prep, tail] >= 2)


def expression_frame(item, parts):
    pos = item['pos']
    if pos == 'verb' and parts[0] in {'am', 'is', 'are', 'was', 'were', 'been', 'being'}:
        parts[0] = 'be'
    if pos not in {'verb', 'noun', 'adj', 'adv', 'prep', 'prep_phrase', 'phrase'} or ' '.join(parts) in GRAMMAR:
        return None

    def categories(obj):
        return {cat if isinstance(cat, str) else cat['name'] for cat in obj.get('categories', [])}

    entry_categories = categories(item)
    literal = False
    senses = []
    for sense in item.get('senses', []):
        tags = set(sense.get('tags', []))
        glosses = sense.get('glosses', [])
        if not glosses or sense.get('alt_of') or sense.get('form_of') or tags & {'archaic', 'obsolete'}:
            continue
        if 'literally' in tags or any(gloss.lower().startswith('used other than figuratively or idiomatically') for gloss in glosses):
            literal = True
            continue
        cats = categories(sense) | entry_categories
        raw = sense.get('raw_glosses', [])
        if (cats & (SPEECH | {'English modal verbs', 'English phrasebook'})
                or tags & {'discourse', 'quotative', 'vocative'}
                or any(FORMULA.search(gloss) for gloss in glosses)
                or '(with a clause)' in raw and any(re.match(r'To (?:say|quote)\b', gloss) for gloss in glosses)):
            continue
        mixed = any('(literally or figuratively)' in gloss.lower() for gloss in glosses)
        literal |= mixed
        senses.append((tags, cats, glosses, mixed))
    if not senses:
        if pos == 'noun' and len(parts) == 2 and not entry_categories & SPEECH and any(
                normal(link['word']) == ''.join(parts) for sense in item.get('senses', [])
                for link in sense.get('alt_of', []) if link.get('word')):
            return ['fixed', 'both', False]
        return None

    # Entry-level categories are shared by homographs; phrasal evidence applies only to verbs.
    fixed = any(tags & IDIOM_TAGS or cats & (FIXED - {'English terms with placeholder "it"'}) or mixed
                or len(parts) > 2 and 'English terms with placeholder "it"' in cats
                for tags, cats, _, mixed in senses)
    phrasal = any('English phrasal verbs' in cats for _, cats, _, _ in senses)
    prepositional = any('English prepositional verbs' in cats for _, cats, _, _ in senses)
    transitive = any('intransitive' not in tags or 'transitive' in tags for tags, _, _, _ in senses)
    intransitive = any('transitive' not in tags or 'intransitive' in tags for tags, _, _, _ in senses)
    valency = 'both' if transitive and intransitive else 'object' if transitive else 'no-object'
    while len(parts) > 1 and parts[-1] in SLOTS:
        parts.pop()
    if len(parts) < 2:
        return None

    if pos == 'prep':
        if len(parts) >= 3 and fixed and parts[-1] in PREPOSITIONS:
            return ['linking-complement', valency, False]
        return None
    if pos == 'verb':
        last = parts[-1]
        if last in PREPOSITIONS:
            slot = next(('something' if 'something' in match[1].lower() else 'someone'
                         for _, _, glosses, _ in senses for gloss in glosses
                         if (match := re.search(rf'\(((?:someone|somebody|something)(?: or (?:someone|somebody|something))?)\)\s+{last}\b', gloss, re.I))), None)
            gap = any(part in SLOTS for part in parts[1:-1]) or phrasal and len(parts) == 2 and slot
            if gap and (fixed or phrasal or prepositional):
                if len(parts) == 2:
                    parts.insert(1, slot)
                return ['preposition-object', valency, literal]
            if fixed or prepositional or phrasal and (len(parts) > 2 or last in PARTICLES):
                if phrasal and last in PARTICLES:
                    return ['particle-or-preposition' if fixed or prepositional else 'particle', valency, literal]
                # An independently listed particle+preposition sense need not take the
                # direct object of its shorter homograph (source/direction adjunct).
                if len(parts) == 3 and parts[1] in PARTICLES and all(
                        'transitive' not in tags for tags, _, _, _ in senses):
                    valency = 'no-object'
                return ['preposition', valency, literal]
        if last in PARTICLES and (phrasal or fixed):
            # Some literal continuations are ordinary definitions rather than tagged literal senses.
            literal |= any(re.match(rf'To (?:\w+ ){{0,3}}{re.escape(parts[0])}(?:e[rd]|ed|ing|er)?\b', gloss, re.I)
                           for tags, _, glosses, _ in senses if not tags & IDIOM_TAGS for gloss in glosses)
            return ['particle', valency, literal]
        return ['verb', valency, False] if fixed and not literal else None
    # A listed adverbial can have a lexical rather than idiomatic gloss: a single-word
    # equivalent for a PP, or a conditional paraphrase for an invariant adverb.
    adverbial = any(
        pos == 'prep_phrase' and 'English prepositional phrases' in cats
        and 'English modal adverbs' not in cats and 'modal' not in tags
        and any(re.fullmatch(r'[a-z]+[.]?', gloss.split(',')[0], re.I) for gloss in glosses)
        or pos == 'adv' and 'not-comparable' in tags and any(gloss.startswith('If ') for gloss in glosses)
        for tags, cats, glosses, _ in senses)
    if pos in {'noun', 'adj', 'prep_phrase'} and len(parts) == 2 and not literal:
        def collapse(text):
            return re.sub(r'(.)\1+', r'\1', text)

        joined = collapse(''.join(parts))
        closed_spelling = any(collapse(normal(form['form'])) == joined and 'alternative' in form.get('tags', [])
                              and 'misspelling' not in form.get('tags', [])
                              for form in item.get('forms', []) if form.get('form'))
        if closed_spelling or pos == 'noun' and any(
                'English compound terms' in cats or any(c.startswith('English terms calqued from ') for c in cats)
                for _, cats, _, _ in senses):
            return ['predicative' if pos == 'adj' and 'English interjections' in entry_categories else 'fixed', valency, False]
    if not literal and (fixed or adverbial):
        return ['fixed', valency, False]
    # A listed longer nominal can incorporate another fixed nominal as its complement.
    if pos == 'noun' and not literal and len(parts) >= 3 and parts[1] in PREPOSITIONS:
        return ['nominal-complement', valency, False]
    return None


def particle_complements(item, parts, frame):
    """Keep explicitly labeled complements when a Wiktionary example realizes the frame."""
    if item['pos'] != 'verb' or len(parts) != 2 or frame[0] not in {'particle', 'particle-or-preposition'}:
        return set()
    head, particle = map(re.escape, parts)
    forms = {normal(f['form']).split()[0] for f in item.get('forms', [])
             if f.get('form') and len(normal(f['form']).split()) == 2
             and normal(f['form']).endswith(' ' + parts[1])}
    verbs = '|'.join([head, *map(re.escape, sorted(forms))])
    senses = [sense for sense in item.get('senses', [])
              if not set(sense.get('tags', [])) & {'archaic', 'obsolete', 'literally'}]

    def realizes(sense, prep):
        pattern = re.compile(rf'\b(?:{verbs}) {particle} {prep}\b', re.I)
        return any(pattern.search(ex.get('text', '')) for ex in sense.get('examples', []))

    complements = set()
    for sense in senses:
        labels = ' '.join(sense.get('raw_glosses', []) + sense.get('glosses', []))
        for quoted, parenthetical in COMPLEMENT.findall(labels):
            prep = (quoted or parenthetical).lower()
            if prep in PREPOSITIONS and realizes(sense, prep):
                complements.add(prep)
    if any('reciprocal' in sense.get('tags', []) and any('with each other' in g.lower() for g in sense.get('glosses', []))
           for sense in senses) and any(realizes(sense, 'with') for sense in senses):
        complements.add('with')
    return complements


def build_expressions(index, output, source, language=None):
    """Join translations and inflections to sense-derived expression frames."""
    if language is None:
        language = load_language()
    token = r"[a-z]+(?:['-][a-z]+)*"
    phrase = re.compile(rf"{token}(?: {token})+")
    word = re.compile(token)
    frames, heads, forms, noun_tails = {}, set(), {}, {}
    source_metadata = json.loads(sidecar(source).read_text(encoding='utf-8')) if sidecar(source).exists() else {}
    # Prefilter JSONL before decoding; the authoritative word and language are checked below.
    multiword = re.compile(rb'"word"\s*:\s*"[^"\\]* [^"\\]*"')
    english = b'", "lang": "English", "lang_code": "en"'
    for line in records(source, source_metadata.get('partial_sample', False)):
        marker = line.find(english)
        if marker >= 0:  # Kaikki writes the headword immediately before the language fields.
            start = line.rfind(b'"word": "', 0, marker)
            if start >= 0 and b' ' not in line[start + len(b'"word": "'):marker]:
                continue
        elif not (b'"lang_code": "en"' in line or b'"lang_code":"en"' in line) or not multiword.search(line):
            continue
        item = json.loads(line)
        if not item.get('word') or not item.get('pos'):
            continue
        label, pos = item['word'], item['pos']
        lemma = normal(label)
        if item.get('lang_code') != 'en' or not phrase.fullmatch(lemma):
            continue
        parts = lemma.split(' ')
        frame = expression_frame(item, parts)
        if frame:
            label = ' '.join('someone' if part == 'somebody' else part for part in parts)
            key = (label, pos, frame[0])
            display = item['word'] if normal(item['word']) == label else label
            previous = frames.get(key)
            if previous:
                frame[1] = frame[1] if frame[1] == previous[1][1] else 'both'
                frame[2] |= previous[1][2]
            frames[key] = lemma, frame, display
            if pos == 'noun':
                stem = ' '.join(parts[:-1]) + ' '
                for form in item.get('forms', []):
                    if 'plural' in form.get('tags', []) and form.get('form'):
                        surface = normal(form['form'])
                        if surface.startswith(stem) and word.fullmatch(surface[len(stem):]):
                            noun_tails.setdefault(key, set()).add(surface[len(stem):])
            if pos == 'verb':
                heads.add(parts[0])
                for prep in particle_complements(item, parts, frame):
                    extended = f'{label} {prep}'
                    frames.setdefault((extended, pos, 'preposition'),
                                      (lemma, ['preposition', 'both', False], extended))
                if frame[0] == 'verb':
                    for extended in example_tails(item, parts):
                        frames.setdefault((extended, pos, 'verb'), (lemma, frame, extended))
    for key in list(frames):
        label, pos, kind = key
        if kind == 'linking-complement':
            frames.pop(key)
            # A lexical preposition can be the predicate of a continuative copula.
            # Only extend an existing verbal prefix, not arbitrary verbs before PPs.
            first = label.split()[0]
            for verb in ('keep', 'remain', 'stay'):
                if any((f'{verb} {first}', 'verb', f) in frames for f in ('particle', 'particle-or-preposition', 'preposition')):
                    extended = f'{verb} {label}'
                    frames.setdefault((extended, 'verb', 'preposition'),
                                      (extended, ['preposition', 'no-object', False], extended))
        elif kind == 'nominal-complement':
            lemma, (_, valency, literal), display = frames.pop(key)
            _, pp = label.split(' ', 1)
            _, complement = pp.split(' ', 1)
            if (complement, 'noun', 'fixed') in frames or (pp, 'prep_phrase', 'fixed') in frames:
                frames.setdefault((label, pos, 'fixed'), (lemma, ['fixed', valency, literal], display))
    entries = []
    with closing(sqlite3.connect(index.resolve().as_uri() + "?mode=ro", uri=True)) as db:
        metadata = json.loads(db.execute("SELECT value FROM metadata WHERE key='source'").fetchone()[0])
        if source_metadata.get('sha256') and metadata.get('sha256') and source_metadata['sha256'] != metadata['sha256']:
            raise ValueError('expression source and translation index are from different dumps')
        glosses = {key: '; '.join(gloss for gloss, _ in senses) for key, senses in translations(db, language).items()}
        for key, (lemma, frame, display) in sorted(frames.items()):
            _, pos, _ = key
            row = [display, pos, glosses.get((lemma, pos)), *frame]
            if tails := noun_tails.get(key):
                row.append(sorted(tails))
            entries.append(row)
        for lemma, surface in db.execute("SELECT lemma, surface FROM form WHERE pos='verb' ORDER BY lemma, surface"):
            if lemma in heads and word.fullmatch(surface):
                forms.setdefault(lemma, []).append(surface)
    credits = dict(metadata, **CREDITS, changes=language['expressionChanges'])
    data = dict(schemaVersion=3, source=credits, entries=entries, forms=[[head, *surfaces] for head, surfaces in forms.items()])
    output.parent.mkdir(parents=True, exist_ok=True)
    output.write_text(json.dumps(data, ensure_ascii=False, separators=(',', ':')) + '\n', encoding='utf-8')
    return {'entries': len(entries), language['translatedExpressions']: sum(bool(row[2]) for row in entries),
            'inflected_heads': len(forms)}


def read_cues(paths):
    cues = {}
    for path in paths:
        data = json.loads(path.read_text(encoding="utf-8-sig"))
        if data.get("schemaVersion") != 1 or not data.get("episode", {}).get("id") or not isinstance(data.get("events"), list):
            raise ValueError(f"not a SubLine v1 export: {path}")
        for event in data["events"]:
            if event["type"] == "cue-start":
                cues[event["cueId"]] = event
    return cues


def targets(cues, labels):
    if labels is None:
        return (target for cue in cues.values() for target in cue["analysis"]["targets"])

    def labeled():
        with labels.open(encoding="utf-8-sig", newline="") as file:
            reader = csv.DictReader(file)
            if not {"cue_id", "surface", "pos"} <= set(reader.fieldnames or []):
                raise ValueError("labels require cue_id,surface,pos; optional lemma")
            for row in reader:
                if row["cue_id"] not in cues:
                    raise ValueError(f"unknown cue: {row['cue_id']}")
                yield row
    return labeled()


def resolve(db, surface, pos, hint):
    def exists(lemma):
        return db.execute("SELECT 1 FROM entry WHERE lemma=? AND pos=?", (lemma, pos)).fetchone() is not None

    if hint:
        return hint, False
    if exists(surface):
        return surface, False
    roots = [row[0] for row in db.execute("SELECT form.lemma FROM form JOIN entry USING (lemma, pos) WHERE surface=? AND pos=? LIMIT 2", (surface, pos))]
    return (roots[0], False) if len(roots) == 1 else (surface, len(roots) > 1)


def measure(index, inputs, labels=None, language=None):
    if language is None:
        language = load_language()
    missing_gloss = language["missingGloss"]
    cues = read_cues(inputs)
    counts = Counter()
    ambiguous = 0
    rows = Counter((normal(row["surface"]), normal(row["pos"]), normal(row.get("lemma") or ""))
                   for row in targets(cues, labels))
    with closing(sqlite3.connect(index.resolve().as_uri() + "?mode=ro", uri=True)) as db:
        metadata = json.loads(db.execute("SELECT value FROM metadata WHERE key='source'").fetchone()[0])
        for (surface, pos, hint), count in rows.items():
            if not surface or not re.fullmatch(r"[a-z_]+", pos):
                raise ValueError(f"invalid surface or Kaikki POS: {surface!r}, {pos!r}")
            if labels is None and hint and not db.execute("SELECT 1 FROM entry WHERE lemma=? AND pos=?", (hint, pos)).fetchone():
                candidate, unclear = resolve(db, surface, pos, "")
                lemma = candidate if db.execute("SELECT 1 FROM entry WHERE lemma=? AND pos=?", (candidate, pos)).fetchone() else hint
            else:
                lemma, unclear = resolve(db, surface, pos, hint)
            ambiguous += count if unclear else 0
            counts[(lemma, pos)] += count
        outcomes = []
        for (lemma, pos), count in sorted(counts.items()):
            gloss = db.execute("SELECT 1 FROM gloss WHERE lemma=? AND pos=?", (lemma, pos)).fetchone()
            entry = db.execute("SELECT 1 FROM entry WHERE lemma=? AND pos=?", (lemma, pos)).fetchone()
            any_pos = entry or db.execute("SELECT 1 FROM entry WHERE lemma=? LIMIT 1", (lemma,)).fetchone()
            status = "hit" if gloss else "missing_headword" if not any_pos else "missing_pos" if not entry else missing_gloss
            outcomes.append(dict(lemma=lemma, pos=pos, occurrences=count, status=status))

    def summarize(by_occurrence):
        buckets = dict.fromkeys(("hit", "missing_headword", "missing_pos", missing_gloss), 0)
        for row in outcomes:
            buckets[row["status"]] += row["occurrences"] if by_occurrence else 1
        total = sum(buckets.values())
        return dict(buckets, total=total, missing_rate=(total - buckets["hit"]) / total if total else None)

    return dict(source=metadata, selection="human" if labels else "auto", cues=len(cues),
                ambiguous_occurrences=ambiguous, types=summarize(False), tokens=summarize(True), items=outcomes)


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    commands = parser.add_subparsers(dest="command", required=True)
    fetch = commands.add_parser("download")
    fetch.add_argument("--output", type=Path, default=DATA / "kaikki.jsonl.gz")
    fetch.add_argument("--sample-bytes", type=int)
    make = commands.add_parser("build")
    make.add_argument("--source", type=Path, default=DATA / "kaikki.jsonl.gz")
    make.add_argument("--index", type=Path)
    expressions = commands.add_parser("build-expressions")
    expressions.add_argument("--source", type=Path, default=DATA / "kaikki.jsonl.gz")
    expressions.add_argument("--index", type=Path)
    expressions.add_argument("--output", type=Path)
    pack = commands.add_parser("release")
    pack.add_argument("--index", type=Path)
    pack.add_argument("--output", type=Path)
    check = commands.add_parser("measure")
    check.add_argument("exports", type=Path, nargs="+")
    check.add_argument("--index", type=Path)
    check.add_argument("--labels", type=Path)
    for command in (make, expressions, pack, check):
        command.add_argument("--language", default=DEFAULT_LANGUAGE)
    args = parser.parse_args()
    if args.command != "download":
        language = load_language(args.language)
        index = args.index or ROOT / language["index"]
    if args.command == "download":
        result = download(args.output, args.sample_bytes)
    elif args.command == "build":
        result = build(args.source, index, language)
    elif args.command == "build-expressions":
        output = args.output or (ROOT / language["index"]).with_name("expressions.json")
        result = build_expressions(index, output, args.source, language)
    elif args.command == "release":
        result = release(index, args.output or ROOT / language["releaseIndex"])
    else:
        result = measure(index, args.exports, args.labels, language)
    print(json.dumps(result, ensure_ascii=False, indent=2))


if __name__ == "__main__":
    main()
