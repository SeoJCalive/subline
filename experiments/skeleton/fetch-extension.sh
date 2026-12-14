#!/usr/bin/env bash
set -euo pipefail
cd -- "$(dirname -- "$0")"
work=$(mktemp -d)
trap 'rm -rf -- "$work"' EXIT
out="$work/assets"
mkdir -p "$out"
pack() { npm pack --ignore-scripts --silent --pack-destination "$work" "$1"; }
parser="$work/$(pack writinglint-parser-node@0.3.3)"
core="$work/$(pack writinglint-core@0.6.0)"
ort="$work/$(pack onnxruntime-web@1.27.0)"

tar -xf "$parser" -C "$out" --strip-components=1 package/model
# Use the pinned upstream tokenizer, tree decoder and ONNX execution logic.
# Remove Node-only loading; engine.mjs opens the same graphs with ORT Web.
tar -xOf "$parser" package/dist/onnx-parser.js | sed \
  -e '/^import .* from '\''node:/d' \
  -e '/^\/\*\* Absolute path/d' \
  -e '/^export function bundledModelDirectory/,/^}/d' \
  -e '/^    static async load(/,/^    }/d' \
  -e "s|'onnxruntime-node'|'./ort.wasm.min.mjs'|; s|'writinglint-core'|'./decode.js'|" \
  > "$out/parser.mjs"
tar -xOf "$parser" package/dist/tokenizer.js > "$out/tokenizer.js"
tar -xOf "$core" package/dist/decode.js > "$out/decode.js"
tar -xOf "$parser" package/LICENSE > "$out/WritingLint.LICENSE"
tar -xf "$ort" -C "$out" --strip-components=2 \
  package/dist/ort.wasm.min.mjs \
  package/dist/ort-wasm-simd-threaded.mjs \
  package/dist/ort-wasm-simd-threaded.wasm
cp map.mjs mask.mjs "$out/"
mkdir -p extension/assets
cp -R "$out/." extension/assets/
