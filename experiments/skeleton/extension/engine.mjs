import * as ort from './assets/ort.wasm.min.mjs';
import { OnnxParser } from './assets/parser.mjs';
import { mask } from './assets/mask.mjs';
import { mapDependencies } from './assets/map.mjs';
import { fullAnalysis } from './assets/mode.mjs';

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

let parserLoading, loading;
export function loadParser() {
  return parserLoading ??= (async () => {
    const options = { executionProviders: ['wasm'], graphOptimizationLevel: 'all' };
    const [manifest, tokenizer, parser, relations] = await Promise.all([
      json(model('manifest.json')),
      json(model('tokenizer/tokenizer.json')),
      ort.InferenceSession.create(model('parser.onnx'), options),
      ort.InferenceSession.create(model('relations.onnx'), options),
    ]);
    const onnx = new OnnxParser(parser, relations, manifest, tokenizer.model.vocab, 16);
    // ORT leaves the arguments of a run on the shared WASM stack while it awaits. A run that
    // overlaps another loses them, so every caller of the parser waits for the one before.
    let queue = Promise.resolve();
    return { parse(text) {
      const run = queue.then(() => onnx.parse(text));
      queue = run.catch(() => {});
      return run;
    } };
  })();
}

export function preload() {
  return loading ??= (async () => {
    const start = performance.now();
    const [parser, dictionary] = await Promise.all([loadParser(), fullAnalysis && loadExpressions()]);
    return {parser, dictionary, loadMs: performance.now() - start};
  })();
}

export async function loadExpressions(url = asset('expressions.json')) {
  await import('./assets/compromise.js');
  await import('./assets/analysis.js');
  return globalThis.SubLineAnalysis.indexExpressions(await json(url));
}

export async function analyze(text, previousCue) {
  const { parser, dictionary } = await preload();
  const start = performance.now();
  if (fullAnalysis) {
    const api = globalThis.SubLineAnalysis;
    const parse = [];
    for (const turn of api.prepareUtterances(text, previousCue)) parse.push(await api.parseTurn(parser, turn));
    const { items } = api.analyze(text, dictionary, { previousCue, parse, mapDependencies });
    return { items, analysisMs: performance.now() - start };
  }
  const { role, boundary } = mapDependencies(await parser.parse(mask(text)), text);
  return { role, boundary, analysisMs: performance.now() - start };
}
