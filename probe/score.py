"""Exact label and range matching; expression names compare case-insensitively."""
import argparse
from collections import defaultdict
import csv
import json


def annotations(cell, expression_text=None):
    if cell == "-":
        return set()
    items = set()
    for item in cell.split(";"):
        label, sep, ranges = item.strip().rpartition("@")
        if not sep or not label.strip():
            raise ValueError(f"invalid annotation: {item}")
        pairs = [tuple(map(int, part.split(":"))) for part in ranges.split("+")]
        if any(len(pair) != 2 or not 0 <= pair[0] <= pair[1] for pair in pairs):
            raise ValueError(f"invalid range: {item}")
        ranges = []
        for start, end in sorted(pairs):
            if (expression_text is not None and ranges and ranges[-1][1] <= start
                    and not expression_text[2 * ranges[-1][1]:2 * start].decode('utf-16-le', 'surrogatepass').strip()):
                ranges[-1] = (ranges[-1][0], end)
            else:
                ranges.append((start, end))
        label = label.strip()
        items.add((label.casefold() if expression_text is not None else label, tuple(ranges)))
    return items


def score(path, expression_range_only=False):
    counts = defaultdict(lambda: dict(reviewed=0, unreviewed=0, correct=0, predicted=0, gold=0))
    seen = set()
    with open(path, encoding="utf-8-sig", newline="") as file:
        for row in csv.DictReader(file):
            key = (row["episode_id"], row["cue_id"], row["category"])
            if key in seen:
                raise ValueError(f"duplicate row: {key}")
            seen.add(key)
            bucket = counts[key[-1]]
            gold = row["gold"].strip()
            if not gold:
                bucket["unreviewed"] += 1
                continue
            expression_text = row['text'].encode('utf-16-le') if key[-1] == 'expression' else None
            predicted = annotations(row['predicted'].strip(), expression_text)
            expected = annotations(gold, expression_text)
            if expression_range_only and key[-1] == "expression":
                predicted, expected = ({ranges for _, ranges in items} for items in (predicted, expected))
            bucket["reviewed"] += 1
            bucket["correct"] += len(predicted & expected)
            bucket["predicted"] += len(predicted)
            bucket["gold"] += len(expected)
    for bucket in counts.values():
        correct, predicted, gold = (bucket[field] for field in ("correct", "predicted", "gold"))
        bucket["precision"] = correct / predicted if predicted else None
        bucket["recall"] = correct / gold if gold else None
    return dict(counts)


if __name__ == "__main__":
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("labels")
    parser.add_argument("--expression-range-only", action="store_true")
    args = parser.parse_args()
    print(json.dumps(score(args.labels, args.expression_range_only), ensure_ascii=False, indent=2))
