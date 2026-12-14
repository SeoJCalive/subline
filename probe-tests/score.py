"""Only expression scores merge whitespace-separated UTF-16 ranges."""
import csv
from pathlib import Path
import sys
from tempfile import TemporaryDirectory

sys.path.insert(0, str(Path(__file__).resolve().parents[1] / 'probe'))
from score import score

with TemporaryDirectory() as directory:
    path = Path(directory) / 'test.csv'
    with path.open('w', newline='', encoding='utf-8') as file:
        writer = csv.writer(file)
        writer.writerow(['episode_id', 'cue_id', 'category', 'text', 'predicted', 'gold'])
        writer.writerows([
            ['test', 1, 'expression', 'fold up', 'fold up@0:4+5:7', 'fold up@0:7'],
            ['test', 2, 'expression', '📦 fold\t up', 'fold up@3:11', 'fold up@3:7+9:11'],
            ['test', 3, 'expression', 'fold it up', 'fold up@0:10', 'fold up@0:4+8:10'],
            ['test', 4, 'expression', 'fold, up', 'fold up@0:8', 'fold up@0:4+6:8'],
            ['test', 5, 'expression', 'fold up', 'wrap up@0:4+5:7', 'fold up@0:7'],
            ['test', 6, 'expression', 'Roman numeral', 'Roman numeral@0:13', 'roman numeral@0:13'],
            ['test', 1, 'form', 'fold up', 'Imperative@0:7', 'imperative@0:7'],
        ])
    exact, ranges = score(path), score(path, expression_range_only=True)
    assert exact['expression']['correct'] == 3, exact
    assert ranges['expression']['correct'] == 4, ranges
    assert exact['form']['correct'] == 0 and ranges['form']['correct'] == 0
