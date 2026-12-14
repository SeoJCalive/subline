"""Prepare local assets once with bash experiments/skeleton/fetch-extension.sh."""
import argparse
import json
from pathlib import Path
from shutil import copy2, copytree, make_archive
from tempfile import TemporaryDirectory

HERE = Path(__file__).resolve().parent
PROBE = HERE.parent / 'probe'
ENGINE = HERE.parent / 'experiments/skeleton/extension'


def build(out, dictionary):
    for pattern in ('*.js', '*.mjs', '*.css', '*.html', '*LICENSE', 'manifest.json'):
        for source in HERE.glob(pattern):
            copy2(source, out)
    copy2(PROBE / 'capture.js', out)
    for name in ('engine.mjs', 'MODEL_LICENSE.md', 'ONNXRuntime.LICENSE'):
        copy2(ENGINE / name, out)
    copy2('/usr/share/common-licenses/Apache-2.0', out)
    assets = out / 'assets'
    copytree(ENGINE / 'assets', assets)
    for name in ('map.mjs', 'mask.mjs'):
        copy2(ENGINE.parent / name, assets)
    copy2(PROBE / 'analysis.js', assets)
    for name in ('compromise.js', 'compromise.LICENSE'):
        copy2(PROBE / 'vendor' / name, assets)
    (assets / 'mode.mjs').write_text('export const fullAnalysis = true;\n')
    copy2(HERE / 'ngsl.json', assets)
    copy2(dictionary / 'DATA-LICENSE.md', assets)
    for source, name, version in [('expressions-v6.json', 'expressions.json', 3), ('meanings.json', 'meanings.json', 1)]:
        dest = assets / name
        copy2(dictionary / 'data' / source, dest)
        obj = json.loads(dest.read_text())
        if obj['schemaVersion'] != version or not obj['entries'] or not obj['source']:
            raise ValueError(f'Incompatible or unattributed dictionary: {source}')


if __name__ == '__main__':
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument('dictionary', type=Path)
    parser.add_argument('output', type=Path)
    args = parser.parse_args()
    with TemporaryDirectory() as temp:
        build(Path(temp), args.dictionary)
        args.output.mkdir(exist_ok=True, parents=True)
        print(make_archive(str(args.output / 'subline-extension-0.1.0'), 'zip', temp))
