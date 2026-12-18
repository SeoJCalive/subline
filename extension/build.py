"""Prepare local assets once with bash experiments/skeleton/fetch-extension.sh."""
import argparse
import hashlib
import json
import lzma
from pathlib import Path
from shutil import copy2
import subprocess
import sys
from tempfile import TemporaryDirectory
from zipfile import ZIP_DEFLATED, ZipFile, ZipInfo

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
    # fetch-extension also serves experiments. Never ship leftover files from that cache.
    assets = out / 'assets'
    runtime = ['WritingLint.LICENSE', 'decode.js', 'parser.mjs', 'tokenizer.js', 'ort.wasm.min.mjs',
               'ort-wasm-simd-threaded.mjs', 'ort-wasm-simd-threaded.wasm', 'model/manifest.json',
               'model/parser.onnx', 'model/relations.onnx', 'model/tokenizer/tokenizer.json',
               'model/tokenizer/tokenizer_config.json']
    license = Path('/usr/share/common-licenses/Apache-2.0')
    copy2(license, out)
    digest = hashlib.sha256(license.read_bytes())
    for name in sorted(runtime):
        dest = assets / name
        dest.parent.mkdir(parents=True, exist_ok=True)
        data = (ENGINE / 'assets' / name).read_bytes()
        digest.update(data)
        dest.write_bytes(data)
    if digest.hexdigest() != '591e41b77587b5ef957d3173184b4adf184522cc98a4960e41e394383f273c18':
        raise ValueError('Unexpected runtime or license; check fetch-extension.sh inputs')
    for name in ('map.mjs', 'mask.mjs'):
        copy2(ENGINE.parent / name, assets)
    copy2(PROBE / 'analysis.js', assets)
    for name in ('compromise.js', 'compromise.LICENSE'):
        copy2(PROBE / 'vendor' / name, assets)
    (assets / 'mode.mjs').write_text('export const fullAnalysis = true;\n')
    copy2(HERE / 'ngsl.json', assets)
    copy2(dictionary / 'DATA-LICENSE.md', assets)
    packed = dictionary / 'release/expressions-v6.json.xz'
    (assets / 'expressions.json').write_bytes(lzma.decompress(packed.read_bytes()))
    subprocess.run([sys.executable, dictionary / 'meanings.py', '--output', assets / 'meanings.json'], check=True)
    for name, version in [('expressions.json', 3), ('meanings.json', 1)]:
        obj = json.loads((assets / name).read_bytes())
        if obj['schemaVersion'] != version or not obj['entries'] or not obj['source']:
            raise ValueError(f'Incompatible or unattributed dictionary: {name}')


if __name__ == '__main__':
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument('dictionary', type=Path)
    parser.add_argument('output', type=Path)
    args = parser.parse_args()
    with TemporaryDirectory() as temp:
        build(Path(temp), args.dictionary)
        args.output.mkdir(exist_ok=True, parents=True)
        archive = args.output / 'subline-extension-0.1.0.zip'
        with ZipFile(archive, 'w') as z:
            for path in sorted(Path(temp).rglob('*')):
                if path.is_file():
                    info = ZipInfo(path.relative_to(temp).as_posix())  # fixed 1980 timestamp
                    info.create_system = 3
                    info.external_attr = 0o100644 << 16
                    z.writestr(info, path.read_bytes(), compress_type=ZIP_DEFLATED)
        print(archive)
