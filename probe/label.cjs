const {readFileSync} = require('node:fs');
const {parseArgs} = require('node:util');
const {analyze, categories, indexExpressions} = require('./analysis.js');
const csv = values => values.map(value => '"' + String(value).replaceAll('"', '""') + '"').join(',');
const {values, positionals} = parseArgs({allowPositionals: true, options: {expressions: {type: 'string'}}});
if (!positionals.length) {
  console.error('Usage: node probe/label.cjs [--expressions DICTIONARY.json] CAPTURE.json [...] > labels.csv');
  process.exit(2);
}
const dictionary = values.expressions && indexExpressions(JSON.parse(readFileSync(values.expressions, 'utf8')));
console.log(csv(['episode_id', 'cue_id', 'text', 'category', 'predicted', 'gold']));
const seen = new Set();
for (const path of positionals) {
  const data = JSON.parse(readFileSync(path, 'utf8'));
  if (data.schemaVersion !== 1 || !data.episode?.id || !Array.isArray(data.events)) throw Error('Invalid export: ' + path);
  for (const cue of data.events) {
    if (cue.type !== 'cue-start' || seen.has(cue.cueId)) continue;
    seen.add(cue.cueId);
    const {items} = analyze(cue.visibleText, dictionary);
    for (const category of categories) {
      const predicted = items.filter(item => item.kind === category)
        .map(item => item.label + '@' + item.ranges.map(range => range.join(':')).join('+'));
      console.log(csv([data.episode.id, cue.cueId, cue.visibleText, category, predicted.join(';') || '-', '']));
    }
  }
}
