"""Prepare local assets once with bash experiments/skeleton/fetch-extension.sh."""
import argparse
import hashlib
import json
from html import escape
from pathlib import Path
import re
from shutil import copy2
import subprocess
import sys
from string import Template
from tempfile import TemporaryDirectory
from zipfile import ZIP_DEFLATED, ZipFile, ZipInfo

HERE = Path(__file__).resolve().parent
PROBE = HERE.parent / 'probe'
ENGINE = HERE.parent / 'experiments/skeleton/extension'
LOGO = HERE.parent / 'docs/images/subline.svg'


def bundle_languages(out, dictionary):
    locales = out / 'locales'
    locales.mkdir()
    html = Template((HERE / 'settings-body.html').read_text(encoding='utf-8'))
    logo = LOGO.read_text(encoding='utf-8').strip()
    languages = {}
    for source in sorted((HERE / 'locales').glob('*.page.json')):
        tag = source.name.removesuffix('.page.json')
        if not re.fullmatch(r'[a-z]{2,3}(?:-[A-Za-z0-9]{2,8})*', tag) or tag.lower() in languages:
            raise ValueError(f'Invalid or duplicate language tag: {tag}')
        page = json.loads(source.read_bytes())
        languages[tag.lower()] = dict(tag=tag, name=page['languageName'], title=page['title'])
        pack = locales / tag
        pack.mkdir()
        copy2(source.with_name(tag + '.mjs'), locales)
        copy2(PROBE / 'locales' / f'{tag}.json', pack / 'lexical.json')
        (pack / 'settings.html').write_text(html.substitute({
            key: escape(value) for key, value in page.items()
        }, logo=logo), encoding='utf-8')
        subprocess.run([sys.executable, dictionary / 'meanings.py', '--language', tag, '--bundle', pack],
                       check=True, stdout=sys.stderr)
        for name, version in [('expressions.json', 3), ('meanings.json', 1)]:
            obj = json.loads((pack / name).read_bytes())
            if obj['schemaVersion'] != version or not obj['entries'] or not obj['source']:
                raise ValueError(f'Incompatible or unattributed dictionary: {tag}/{name}')
    if 'ko' not in languages:
        raise ValueError('Missing Korean fallback pack')
    (locales / 'index.json').write_text(json.dumps(languages, ensure_ascii=False), encoding='utf-8')


def build(out):
    for pattern in ('*.js', '*.mjs', '*.css', '*LICENSE', 'settings.html', 'report.html'):
        for source in HERE.glob(pattern):
            copy2(source, out)
    page = json.loads((HERE / 'locales' / 'ko.page.json').read_bytes())
    manifest = json.loads((HERE / 'manifest.json').read_bytes())
    manifest['description'] = page['description']
    manifest['action']['default_title'] = page['actionTitle']
    manifest['action']['default_icon'] = manifest['icons']
    (out / 'icons').mkdir()
    for icon in manifest['icons'].values():
        copy2(HERE / icon, out / icon)
    (out / 'manifest.json').write_text(json.dumps(manifest, ensure_ascii=False, indent=2)+'\n', encoding='utf-8')
    copy2(PROBE / 'capture.js', out)
    for name in ('engine.mjs', 'MODEL_LICENSE.md', 'ONNXRuntime.LICENSE', 'ONNXRuntime.ThirdPartyNotices.txt'):
        copy2(ENGINE / name, out)
    # fetch-extension also serves experiments. Never ship leftover files from that cache.
    assets = out / 'assets'
    runtime = ['WritingLint.LICENSE', 'decode.js', 'parser.mjs', 'tokenizer.js', 'ort.wasm.min.mjs',
               'ort-wasm-simd-threaded.mjs', 'ort-wasm-simd-threaded.wasm', 'model/manifest.json',
               'model/parser.onnx', 'model/relations.onnx', 'model/tokenizer/tokenizer.json',
               'model/tokenizer/tokenizer_config.json']
    license = HERE / 'Apache-2.0'
    copy2(license, out)
    digest = hashlib.sha256(license.read_bytes())
    for name in sorted(runtime):
        dest = assets / name
        dest.parent.mkdir(parents=True, exist_ok=True)
        data = (ENGINE / 'assets' / name).read_bytes()
        digest.update(data)
        dest.write_bytes(data)
    if digest.hexdigest() != 'e24b6c55f4427f8e59a0160648bc97721b42313c20c50b120ec36baedb27195c':
        raise ValueError('Unexpected runtime or license; check fetch-extension.sh inputs')
    for name in ('map.mjs', 'mask.mjs'):
        copy2(ENGINE.parent / name, assets)
    copy2(PROBE / 'analysis.js', assets)
    for name in ('compromise.js', 'compromise.LICENSE'):
        copy2(PROBE / 'vendor' / name, assets)
    (assets / 'mode.mjs').write_text('export const fullAnalysis = true;\n')
    copy2(HERE / 'ngsl.json', assets)
    bundle_languages(out, HERE.parent / 'dict')
    return manifest['version']


if __name__ == '__main__':
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument('output', type=Path)
    args = parser.parse_args()
    with TemporaryDirectory() as temp:
        version = build(Path(temp))
        args.output.mkdir(exist_ok=True, parents=True)
        archive = args.output / f'subline-extension-{version}.zip'
        with ZipFile(archive, 'w') as z:
            for path in sorted(Path(temp).rglob('*')):
                if path.is_file():
                    info = ZipInfo(path.relative_to(temp).as_posix())  # fixed 1980 timestamp
                    info.create_system = 3
                    info.external_attr = 0o100644 << 16
                    z.writestr(info, path.read_bytes(), compress_type=ZIP_DEFLATED)
        print(archive)
