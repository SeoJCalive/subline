import { readFileSync, writeFileSync, statSync, readdirSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { basename, join, resolve } from 'node:path';
import { parse } from 'csv-parse/sync';
import { mapDependencies, mapPos } from './map.mjs';

function bytes(dir) {
  return readdirSync(dir, { withFileTypes: true }).reduce((sum, entry) => {
    const path = join(dir, entry.name);
    return sum + (entry.isDirectory() ? bytes(path) : statSync(path).size);
  }, 0);
}

export async function load(candidate) {
  if (candidate === 'slopsift') {
    const { OnnxParser, bundledModelDirectory } = await import('writinglint-parser-node/onnx');
    const dir = bundledModelDirectory();
    const parser = await OnnxParser.load({ modelDir: dir, intraOpNumThreads: 1 });
    return { modelBytes: bytes(dir), analyze: async text => mapDependencies(await parser.parse(mask(text)), text) };
  }
  if (candidate === 'wink') {
    const { default: winkNlp } = await import('wink-nlp');
    const { default: model } = await import('wink-eng-lite-web-model');
    const nlp = winkNlp(model, ['sbd', 'pos']);
    return {
      modelBytes: bytes(join(fileURLToPath(import.meta.resolve('wink-eng-lite-web-model')), '..')),
      analyze(text) {
        const sentences = [];
        for (const { text: line, start } of turns(mask(text))) {
          let cursor = 0;
          nlp.readDoc(line).sentences().each(sentence => {
            const tokens = [];
            sentence.tokens().each(token => {
              const form = token.out();
              const local = line.indexOf(form, cursor);
              if (local < 0) throw Error('Wink token does not match the original UTF-16 input');
              cursor = local + form.length;
              tokens.push({ form, start: start + local, end: start + cursor, upos: token.out(nlp.its.pos) });
            });
            sentences.push({ tokens });
          });
        }
        return mapPos(sentences, text);
      },
    };
  }
  throw Error('Model must be slopsift or wink');
}

function mask(text) {
  // Blank captions for non-speech without moving the original UTF-16 offsets.
  return text.replace(/\[[^\]\r\n]*\]|[♩♪♫♬]/g, match => ' '.repeat(match.length))
    .replace(/(^|\r?\n)([ \t]*)[-–—](?=\s|\p{L})/gu,
      (_, line, indent) => (line ? ' '.repeat(line.length - 1) + '\u2029' : '') + indent + ' ');
}

function* turns(text) {
  let start = 0;
  for (const line of text.split('\u2029')) {
    if (line.trim()) yield { text: line, start };
    start += line.length + 1;
  }
}

const quote = value => '"' + value.replaceAll('"', '""') + '"';
const csvLine = values => values.map(quote).join(',');
const categories = new Set(['role', 'boundary', 'chunk']);
const cueKey = row => JSON.stringify([row.episode_id, row.cue_id]);

function summarize(times) {
  const sorted = [...times].sort((a, b) => a - b);
  const nearestRank = fraction => sorted[Math.ceil(fraction * sorted.length) - 1];
  const middle = sorted.length / 2;
  return { n: sorted.length, median: sorted.length % 2 ? sorted[Math.floor(middle)] : (sorted[middle - 1] + sorted[middle]) / 2, p95: nearestRank(0.95) };
}

async function main() {
  const [candidate, input, output] = process.argv.slice(2);
  if (!candidate || (!output && input !== '--cold')) {
    throw Error('Usage: node run.mjs slopsift|wink INPUT.csv NEW_OUTPUT.csv (or --cold)');
  }
  if (output && (resolve(input) === resolve(output) || basename(output).toLowerCase() === 'labels.csv')) {
    throw Error('Output must be a new file, not labels.csv');
  }
  const start = performance.now();
  const { analyze, modelBytes } = await load(candidate);
  const loadMs = performance.now() - start;
  const first = performance.now();
  await analyze('The archivist lent Maya a map near the station.');
  const firstMs = performance.now() - first;
  if (input === '--cold') {
    console.log(JSON.stringify({ modelBytes, loadMs, firstMs, readyMs: loadMs + firstMs, rssBytes: process.memoryUsage().rss }));
    return;
  }
  let columns;
  const rows = parse(readFileSync(input), { bom: true, columns: names => (columns = names) });
  const predictions = new Map();
  const times = [];
  for (const row of rows) {
    if (!categories.has(row.category) || !row.gold.trim()) continue;
    const key = cueKey(row);
    if (predictions.has(key)) continue;
    const started = performance.now();
    predictions.set(key, await analyze(row.text));
    times.push(performance.now() - started);
  }
  if (!times.length) throw Error('No reviewed skeleton cues');
  for (const row of rows) {
    if (categories.has(row.category)) row.predicted = predictions.get(cueKey(row))?.[row.category].join(';') || '-';
  }
  writeFileSync(output, [csvLine(columns), ...rows.map(row => csvLine(columns.map(column => row[column])))].join('\n') + '\n', { flag: 'wx' });
  console.log(JSON.stringify({ modelBytes, loadMs, firstMs, warmMs: summarize(times), rssBytes: process.memoryUsage().rss }));
}

if (process.argv[1] && resolve(process.argv[1]) === fileURLToPath(import.meta.url)) await main();
