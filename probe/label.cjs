const {readFileSync, writeFileSync} = require('node:fs');
const {createRequire} = require('node:module');
const {basename} = require('node:path');
const {pathToFileURL} = require('node:url');
const {parseArgs} = require('node:util');
const {analyze, categories, indexExpressions, parseTurn, prepareUtterances} = require('./analysis.js');
const csv = values => values.map(value => '"' + String(value).replaceAll('"', '""') + '"').join(',');
const predicted = (items, category) => items.filter(item => item.kind === category)
  .map(item => item.label + '@' + item.ranges.map(range => range.join(':')).join('+')).join(';') || '-';
const experiment = createRequire(require.resolve('../experiments/skeleton/package.json'));

async function loadSlopSift() {
  // run.mjs returns mapped labels; use its parser package/options for the raw UD sentences.
  const {OnnxParser, bundledModelDirectory} = await import(pathToFileURL(experiment.resolve('writinglint-parser-node/onnx')));
  const {mapDependencies} = await import('../experiments/skeleton/map.mjs');
  const parser = await OnnxParser.load({modelDir: bundledModelDirectory(), intraOpNumThreads: 1});
  return {parser, mapDependencies};
}

function stats(samples) {
  const sorted = samples.sort((a, b) => a - b), middle = sorted.length / 2;
  return {n: sorted.length, median: sorted.length % 2 ? sorted[Math.floor(middle)] : (sorted[middle - 1] + sorted[middle]) / 2,
    p95: sorted[Math.ceil(sorted.length * 0.95) - 1]};
}

function captureRows(paths) {
  const rows = [];
  const seen = new Set();
  for (const path of paths) {
    const data = JSON.parse(readFileSync(path, 'utf8'));
    if (data.schemaVersion !== 1 || !data.episode?.id || !Array.isArray(data.events)) throw Error('Invalid export: ' + path);
    for (const cue of data.events) {
      const key = JSON.stringify([data.episode.id, cue.cueId]);
      if (cue.type !== 'cue-start' || seen.has(key)) continue;
      seen.add(key);
      for (const category of categories) rows.push({episode_id: data.episode.id, cue_id: cue.cueId,
        text: cue.visibleText, category, gold: ''});
    }
  }
  return rows;
}

async function main() {
  const {values, positionals} = parseArgs({allowPositionals: true, options: {
    expressions: {type: 'string'}, slopsift: {type: 'boolean'}, labels: {type: 'string'}, output: {type: 'string'},
    'all-chunks': {type: 'boolean'},
  }});
  if (values.labels ? positionals.length || !values.output : !positionals.length) {
    console.error('Usage: node probe/label.cjs [--expressions DICTIONARY.json] [--slopsift [--all-chunks]]\n' +
      '  CAPTURE.json [...] | --labels INPUT.csv --output NEW_OUTPUT.csv');
    process.exitCode = 2;
    return;
  }
  if (values.output && basename(values.output).toLowerCase() === 'labels.csv') throw Error('Use a new output file, not labels.csv');
  const dictionary = values.expressions && indexExpressions(JSON.parse(readFileSync(values.expressions, 'utf8')));
  let columns = ['episode_id', 'cue_id', 'text', 'category', 'predicted', 'gold'];
  const rows = values.labels ? experiment('csv-parse/sync').parse(readFileSync(values.labels), {
    bom: true, columns: names => (columns = names),
  }) : captureRows(positionals);
  const cues = new Map();
  for (const row of rows) {
    const key = JSON.stringify([row.episode_id, row.cue_id]);
    if (!cues.has(key)) cues.set(key, []);
    cues.get(key).push(row);
  }
  const {parser, mapDependencies: map} = values.slopsift ? await loadSlopSift() : {};
  const mapDependencies = values['all-chunks'] ? (sentences, text) => map(sentences, text, {allChunks: true}) : map;
  const parseCue = async (text, previousCue) => {
    const parse = [];
    for (const turn of prepareUtterances(text, previousCue)) parse.push(await parseTurn(parser, turn));
    return parse;
  };
  if (parser) {
    for (const text of ['The courier left the parcels near the gate.', 'Did you fold it?\n– I folded the corner.',
      'A very narrow bridge.', 'Our neighbor will turn the lights off before noon.']) {
      analyze(text, dictionary, {parse: await parseCue(text), mapDependencies});
    }
  }
  const included = [], excluded = [], previous = new Map();
  const expressions = {detected: 0, withKorean: 0};
  const expressionTypes = new Map();
  for (const cueRows of cues.values()) {
    const {text, episode_id} = cueRows[0];
    const previousCue = previous.get(episode_id);
    previous.set(episode_id, text);
    if (values.labels && !cueRows.some(row => row.gold.trim())) continue;
    const start = performance.now();
    const parse = parser ? await parseCue(text, previousCue) : undefined;
    const ready = performance.now();
    const {items, targets} = analyze(text, dictionary, {previousCue, parse, mapDependencies});
    const end = performance.now();
    included.push(end - start);
    excluded.push(end - ready);
    for (const row of cueRows) row.predicted = predicted(items, row.category);
    if (values.labels && cueRows.some(row => row.category === 'expression' && row.gold.trim())) {
      for (const {expression, lemma, pos, gloss} of targets) if (expression) {
        expressions.detected++;
        if (gloss) expressions.withKorean++;
        expressionTypes.set(JSON.stringify([lemma, pos]), Boolean(gloss));
      }
    }
  }
  for (const row of rows) if (values.labels && !row.gold.trim()) row.predicted = '-';
  const output = [csv(columns), ...rows.map(row => csv(columns.map(column => row[column])))].join('\n') + '\n';
  if (values.output) writeFileSync(values.output, output, {flag: 'wx'});
  else process.stdout.write(output);
  if (included.length && values.labels) console.error(JSON.stringify({runtime: process.version,
    parseIncludedMs: stats(included), parseExcludedMs: stats(excluded), expressions: {...expressions,
      types: expressionTypes.size, typesWithKorean: [...expressionTypes.values()].filter(Boolean).length}}));
}

main().catch(error => {
  console.error(error);
  process.exitCode = 1;
});
