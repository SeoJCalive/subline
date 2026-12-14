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


def build_expressions(index, output):
    """Export tokenizable multiword entries and the inflections of their verbal heads."""
    token = r"[a-z]+(?:['-][a-z]+)*"
    phrase = re.compile(rf"{token}(?: {token})+")
    word = re.compile(token)
    entries, heads, forms = [], set(), {}
    with closing(sqlite3.connect(index.resolve().as_uri() + "?mode=ro", uri=True)) as db:
        metadata = json.loads(db.execute("SELECT value FROM metadata WHERE key='source'").fetchone()[0])
        rows = db.execute("""
            SELECT lemma, pos, (SELECT group_concat(korean, '; ') FROM gloss WHERE lemma=e.lemma AND pos=e.pos)
            FROM entry e WHERE instr(lemma, ' ') > 0 AND pos NOT IN ('name', 'punct', 'symbol', 'suffix', 'circumfix')
            ORDER BY lemma, pos
        """)
        for lemma, pos, gloss in rows:
            if not phrase.fullmatch(lemma):
                continue
            entries.append([lemma, pos, gloss] if gloss else [lemma, pos])
            head = lemma.split(' ', 1)[0]
            if pos == 'verb' or (head == 'be' and pos == 'phrase'):
                heads.add(head)
        for lemma, surface in db.execute("SELECT lemma, surface FROM form WHERE pos='verb' ORDER BY lemma, surface"):
            if lemma in heads and word.fullmatch(surface):
                forms.setdefault(lemma, []).append(surface)
    source = dict(metadata, **CREDITS, changes="Selected tokenizable multiword English entries, Korean translations, and verb-head forms.")
    data = dict(schemaVersion=1, source=source, entries=entries, forms=[[head, *surfaces] for head, surfaces in forms.items()])
    output.parent.mkdir(parents=True, exist_ok=True)
    output.write_text(json.dumps(data, ensure_ascii=False, separators=(',', ':')) + '\n', encoding='utf-8')
    return dict(entries=len(entries), with_korean=sum(len(row) == 3 for row in entries), inflected_heads=len(forms))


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
        result = build_expressions(args.index, args.output)
    else:
        result = measure(args.index, args.exports, args.labels)
    print(json.dumps(result, ensure_ascii=False, indent=2))


if __name__ == "__main__":
    main()
