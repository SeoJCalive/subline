const {readFileSync} = require('node:fs');
const {join} = require('node:path');
const {createRequire} = require('node:module');
const {parseArgs} = require('node:util');
const {parse} = createRequire(require.resolve('../experiments/skeleton/package.json'))('csv-parse/sync');
const {analyze, indexExpressions, lookup} = require('./analysis.js');

const {values, positionals} = parseArgs({allowPositionals: true, options: {
  expressions: {type: 'string', default: join(__dirname, 'data/expressions.json')},
  meanings: {type: 'string', default: join(__dirname, 'data/meanings.json')},
  language: {type: 'string', default: 'ko'},
  count: {type: 'string', default: '2'},
}});
if (positionals.length !== 1 || !/^[123]$/.test(values.count) || !/^[a-z]{2,3}(?:-[A-Za-z0-9]{2,8})*$/.test(values.language)) {
  throw Error('Usage: node probe/meanings.cjs cues.csv [--expressions FILE] [--meanings FILE] [--count 1|2|3] [--language TAG]');
}
const expressions = indexExpressions(JSON.parse(readFileSync(values.expressions, 'utf8')));
const meanings = JSON.parse(readFileSync(values.meanings, 'utf8'));
const lexical = JSON.parse(readFileSync(join(__dirname, 'locales', values.language+'.json'), 'utf8'));
const seen = new Set();
const output = ['episode_id,cue_id,ranges,surface,lemma,pos,kind,meaning1,meaning2,meaning3'];
for (const {episode_id = '', cue_id, text} of parse(readFileSync(positionals[0]), {
  bom: true, columns: true, skip_empty_lines: true,
})) {
  const key = JSON.stringify([episode_id, cue_id]);
  if (!cue_id || text === undefined || seen.has(key)) throw Error('Missing cue_id/text or duplicate cue: ' + key);
  seen.add(key);
  const {targets} = analyze(text, expressions);
  const {hits} = lookup(targets, expressions, meanings, text, Number(values.count), lexical);
  for (const hit of hits) {
    const ranges = hit.ranges.map(range => range.join(':')).join('+');
    const [first, second = '', third = ''] = hit.meanings;
    output.push([episode_id, cue_id, ranges, hit.surface, hit.word, hit.pos, hit.expression ? 'grouped' : 'single',
      first, second, third].map(value => '"' + value.replaceAll('"', '""') + '"').join(','));
  }
}
if (!seen.size) throw Error('Expected at least one cue with cue_id,text');
process.stdout.write(output.join('\n') + '\n');
