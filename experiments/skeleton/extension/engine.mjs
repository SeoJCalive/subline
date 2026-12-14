import * as ort from './assets/ort.wasm.min.mjs';
import { OnnxParser } from './assets/parser.mjs';
import { mask } from './assets/mask.mjs';
import { mapDependencies } from './assets/map.mjs';

const asset = name => new URL('./assets/' + name, import.meta.url).href;
const model = name => asset('model/' + name);
const json = async url => {
  const response = await fetch(url);
  if (!response.ok) throw Error('Model metadata: HTTP ' + response.status);
  return response.json();
};

ort.env.wasm.numThreads = 1;
ort.env.wasm.proxy = false;
ort.env.wasm.wasmPaths = {
  mjs: asset('ort-wasm-simd-threaded.mjs'),
  wasm: asset('ort-wasm-simd-threaded.wasm'),
};

let loading;
export function preload() {
  return loading ??= (async () => {
    const start = performance.now();
    const options = { executionProviders: ['wasm'], graphOptimizationLevel: 'all' };
    const [manifest, tokenizer, parser, relations] = await Promise.all([
      json(model('manifest.json')),
      json(model('tokenizer/tokenizer.json')),
      ort.InferenceSession.create(model('parser.onnx'), options),
      ort.InferenceSession.create(model('relations.onnx'), options),
    ]);
    return {
      parser: new OnnxParser(parser, relations, manifest, tokenizer.model.vocab, 16),
      loadMs: performance.now() - start,
    };
  })();
}

// Do not interleave the two WASM sessions of successive cues.
let queue = Promise.resolve();
export function analyze(text) {
  const run = queue.then(async () => {
    const { parser } = await preload();
    const start = performance.now();
    const { role, boundary } = mapDependencies(await parser.parse(mask(text)), text);
    return { role, boundary, analysisMs: performance.now() - start };
  });
  queue = run.catch(() => {});
  return run;
}
