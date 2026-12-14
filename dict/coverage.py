"""Download Kaikki, build a local English→Korean index, and measure original-data gaps."""
import argparse
from collections import Counter
from contextlib import closing
import csv
import gzip
import hashlib
import json
from pathlib import Path
import re
import sqlite3
from urllib.request import Request, urlopen
import unicodedata
import zlib

ROOT = Path(__file__).resolve().parent
DATA = ROOT / "data"
SOURCE = "https://kaikki.org/dictionary/raw-wiktextract-data.jsonl.gz"
CREDITS = {"author": "English Wiktionary contributors", "extractor": "Kaikki / Wiktextract",
           "license": "CC BY-SA 4.0", "license_url": "https://creativecommons.org/licenses/by-sa/4.0/",
           "notice": "DATA-LICENSE.md"}
SCHEMA = """
CREATE TABLE entry (lemma TEXT, pos TEXT, PRIMARY KEY (lemma, pos)) WITHOUT ROWID;
CREATE TABLE gloss (lemma TEXT, pos TEXT, korean TEXT, PRIMARY KEY (lemma, pos, korean)) WITHOUT ROWID;
CREATE TABLE form (surface TEXT, pos TEXT, lemma TEXT, PRIMARY KEY (surface, pos, lemma)) WITHOUT ROWID;
CREATE TABLE metadata (key TEXT PRIMARY KEY, value TEXT) WITHOUT ROWID;
"""


def normal(text):
    return " ".join(unicodedata.normalize("NFC", text).replace("’", "'").casefold().split())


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


def build(source, index):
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
            db.executescript(SCHEMA)
            entries, glosses, forms = [], [], []

            def insert_batch():
                db.executemany("INSERT OR IGNORE INTO entry VALUES (?, ?)", entries)
                db.executemany("INSERT OR IGNORE INTO gloss VALUES (?, ?, ?)", glosses)
                db.executemany("INSERT OR IGNORE INTO form VALUES (?, ?, ?)", forms)
                entries.clear()
                glosses.clear()
                forms.clear()

            for line in records(source, metadata["partial_sample"]):
                if not line.strip():
                    continue
                item = json.loads(line)
                if item.get("lang_code") != "en" or not item.get("word") or not item.get("pos"):
                    continue
                word, pos = normal(item["word"]), item["pos"]
                senses = item.get("senses", [])
                roots = {normal(link["word"]) for sense in senses for link in sense.get("form_of", []) if link.get("word")}
                forms.extend((word, pos, root) for root in roots if root != word)
                if roots and all(sense.get("form_of") for sense in senses):
                    continue
                entries.append((word, pos))
                for translation in item.get("translations", []):
                    if translation.get("code") == "ko" or translation.get("lang_code") == "ko":
                        if korean := translation.get("word", "").strip():
                            glosses.append((word, pos, korean))
                for form in item.get("forms", []):
                    if form.get("form") and set(form.get("tags", [])) & {"plural", "past", "participle", "present", "comparative", "superlative", "third-person", "gerund"}:
                        surface = normal(form["form"])
                        if surface != word:
                            forms.append((surface, pos, word))
                rows += 1
                if rows % 2000 == 0:
                    insert_batch()
            insert_batch()
            if not rows:
                raise ValueError("no English headword entries in input")
            db.execute("INSERT INTO metadata VALUES ('source', ?)", (json.dumps(metadata, ensure_ascii=False),))
            totals = {table: db.execute(f"SELECT count(*) FROM {table}").fetchone()[0] for table in ("entry", "gloss", "form")}
        temp.replace(index)
        return totals
    finally:
        temp.unlink(missing_ok=True)


# These can introduce an oblique. Directional particles such as 'up' and 'off'
# are not licensed as prepositions by a phrasal-verb category alone.
PREPOSITIONS = set('about against as at by for from into of on onto to upon with without'.split())
SLOTS = {'someone', 'somebody', 'something'}


def expression_frame(item, parts):
    pos = item['pos']
    senses = [sense for sense in item.get('senses', []) if sense.get('glosses')
              and not sense.get('alt_of') and not sense.get('form_of')
              and not set(sense.get('tags', [])) & {'archaic', 'obsolete'}]
    if not senses:
        return None
    literal = any('literally' in sense.get('tags', []) or any(
        gloss.lower().startswith('used other than figuratively or idiomatically') for gloss in sense['glosses'])
        for sense in senses)
    senses = [sense for sense in senses if 'literally' not in sense.get('tags', []) and not any(
        gloss.lower().startswith('used other than figuratively or idiomatically') for gloss in sense['glosses'])]
    if not senses:
        return None
    tags = [set(sense.get('tags', [])) for sense in senses]
    categories = {cat if isinstance(cat, str) else cat['name'] for obj in (item, *senses)
                  for cat in obj.get('categories', [])}
    idiom = any('idiomatic' in tag for tag in tags) or 'English idioms' in categories
    phrasal = 'English phrasal verbs' in categories
    prepositional = 'English prepositional verbs' in categories
    glosses = [gloss for sense in senses for gloss in sense['glosses']]
    transitive = any('transitive' in tag or 'intransitive' not in tag for tag in tags)
    intransitive = any('intransitive' in tag or 'transitive' not in tag for tag in tags)
    valency = 'both' if transitive and intransitive else 'object' if transitive else 'no-object'
    tail = [part for part in parts[1:] if part not in SLOTS]
    if pos == 'verb':
        if len(tail) == 1 and tail[0] == 'to' and phrasal:
            return ['infinitive', valency, literal, 3]
        if tail and tail[-1] in PREPOSITIONS:
            prep = tail[-1]
            recognized = idiom or phrasal or prepositional
            # Untagged verb entries with a preposition-borne object are weaker evidence.
            if recognized or len(tail) == 1 and valency == 'object' and not literal:
                gap = any(re.search(rf'\([^)]*\b(?:someone|somebody|something)\b[^)]*\)\s+{prep}\b', gloss, re.I)
                          for gloss in glosses) or any(part in SLOTS for part in parts[1:-1])
                kind = 'preposition-object' if gap else 'particle-or-preposition' if phrasal and prep in {'on', 'by'} else 'preposition'
                return [kind, valency, literal, 3 if recognized else 2]
        if tail and (phrasal or idiom and len(tail) == 1 and tail[0] in {'in', 'out', 'up', 'down', 'off', 'away', 'over', 'back'}):
            return ['particle', valency, literal, 3]
        if (idiom and not literal) or (len(parts) >= 3 and (not literal or len(parts) >= 4)):
            return ['verb', valency, literal, 3 if idiom else 1]
    if pos == 'intj' or pos in {'phrase', 'adv'} and (idiom or any(
            re.search(r'^(?:used to |an? (?:expression|greeting|exclamation)|indicates |expresses )|\b(?:a call to|an? expression of)\b|[!]', gloss, re.I)
            for gloss in glosses)):
        return ['formula', valency, literal, 2]
    if not literal and (idiom or pos == 'prep_phrase' or pos == 'adv' and parts[0] in PREPOSITIONS
                        or pos == 'noun' and 'English collocations' in categories):
        return ['fixed', valency, literal, 3 if idiom else 1]
    return None


def build_expressions(index, output, source):
    """Join Korean translations and inflections to sense-derived expression frames."""
    token = r"[a-z]+(?:['-][a-z]+)*"
    phrase = re.compile(rf"{token}(?: {token})+")
    word = re.compile(token)
    frames, heads, forms = {}, set(), {}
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
            key = (lemma, pos, frame[0])
            previous = frames.get(key)
            if not previous or frame[-1] > previous[1][-1]:
                frames[key] = label, frame
            if pos == 'verb' or parts[0] == 'be':
                heads.add(parts[0])
    entries = []
    with closing(sqlite3.connect(index.resolve().as_uri() + "?mode=ro", uri=True)) as db:
        metadata = json.loads(db.execute("SELECT value FROM metadata WHERE key='source'").fetchone()[0])
        if source_metadata.get('sha256') and metadata.get('sha256') and source_metadata['sha256'] != metadata['sha256']:
            raise ValueError('expression source and Korean index are from different dumps')
        glosses = {(lemma, pos): gloss for lemma, pos, gloss in db.execute("""
            SELECT lemma, pos, group_concat(korean, '; ') FROM gloss WHERE instr(lemma, ' ') > 0 GROUP BY lemma, pos
        """)}
        for (lemma, pos, _), (label, frame) in sorted(frames.items()):
            entries.append([label.replace('’', "'"), pos, glosses.get((lemma, pos)), *frame])
        for lemma, surface in db.execute("SELECT lemma, surface FROM form WHERE pos='verb' ORDER BY lemma, surface"):
            if lemma in heads and word.fullmatch(surface):
                forms.setdefault(lemma, []).append(surface)
    credits = dict(metadata, **CREDITS, changes="Selected sense-derived English expression frames, Korean translations, and verb-head forms.")
    data = dict(schemaVersion=2, source=credits, entries=entries, forms=[[head, *surfaces] for head, surfaces in forms.items()])
    output.parent.mkdir(parents=True, exist_ok=True)
    output.write_text(json.dumps(data, ensure_ascii=False, separators=(',', ':')) + '\n', encoding='utf-8')
    return dict(entries=len(entries), with_korean=sum(bool(row[2]) for row in entries), inflected_heads=len(forms))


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


def measure(index, inputs, labels=None):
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
            status = "hit" if gloss else "missing_headword" if not any_pos else "missing_pos" if not entry else "missing_korean"
            outcomes.append(dict(lemma=lemma, pos=pos, occurrences=count, status=status))

    def summarize(by_occurrence):
        buckets = dict.fromkeys(("hit", "missing_headword", "missing_pos", "missing_korean"), 0)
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
    make.add_argument("--index", type=Path, default=DATA / "ko.sqlite")
    expressions = commands.add_parser("build-expressions")
    expressions.add_argument("--source", type=Path, default=DATA / "kaikki.jsonl.gz")
    expressions.add_argument("--index", type=Path, default=DATA / "ko.sqlite")
    expressions.add_argument("--output", type=Path, default=DATA / "expressions.json")
    check = commands.add_parser("measure")
    check.add_argument("exports", type=Path, nargs="+")
    check.add_argument("--index", type=Path, default=DATA / "ko.sqlite")
    check.add_argument("--labels", type=Path)
    args = parser.parse_args()
    if args.command == "download":
        result = download(args.output, args.sample_bytes)
    elif args.command == "build":
        result = build(args.source, args.index)
    elif args.command == "build-expressions":
        result = build_expressions(args.index, args.output, args.source)
    else:
        result = measure(args.index, args.exports, args.labels)
    print(json.dumps(result, ensure_ascii=False, indent=2))


if __name__ == "__main__":
    main()
