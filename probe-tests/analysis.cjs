const assert = require('node:assert/strict');
const {analyze, indexExpressions, lookup, prepareUtterances} = require('../probe/analysis.js');

const dictionary = indexExpressions({schemaVersion: 1, entries: [
  ['wake up', 'verb', '깨우다'], ['heavy rain', 'noun'], ['under the weather', 'phrase'],
  ["change one's mind", 'verb'], ['call off', 'verb'], ['look up', 'verb'],
  ['sort something out', 'verb'], ['i collect', 'phrase'],
], forms: [['wake', 'woke', 'woken'], ['change', 'changed'], ['call', 'called'],
  ['look', 'looked'], ['sort', 'sorted']]});
const check = (text, kind, expected, index) => {
  const actual = analyze(text, index).items.filter(item => item.kind === kind)
    .map(({label, ranges}) => [label, ...ranges.map(([start, end]) => text.slice(start, end))]);
  assert.deepEqual(actual, expected, text);
};
const forms = (text, ...expected) => check(text, 'form', expected);
forms('Have the bakers finished?', ['present-perfect', 'Have', 'finished']);
forms('Did the ranger quietly close it?', ['simple-past', 'Did', 'close']);
forms('Are the robots polishing it?', ['present-progressive', 'Are', 'polishing']);
forms('Where’d the geese go?', ['simple-past', '’d', 'go']);
forms('I’m still measuring the door.', ['present-progressive', '’m', 'measuring']);
forms("He's nearby.", ['simple-present', "'s"]);
forms('The machine is going to stop.', ['simple-future', 'is going to stop']);
forms('Are they going to fold it?', ['simple-future', 'Are', 'going to fold']);
forms('The machine is going to the depot.', ['present-progressive', 'is going']);
forms("They could've missed the ferry.", ['modal-perfect', "could've missed"]);
forms('The stamps will be collected.', ['passive-future', 'will be collected']);
forms('The blue flags were being folded.', ['past-progressive-passive', 'were being folded']);
forms('The artist used to draw owls.', ['habitual-past', 'used to draw']);
forms('They tried to repair it.', ['simple-past', 'tried'], ['to-infinitive', 'to repair']);
forms('The ranger kept walking.', ['simple-past', 'kept'], ['gerund-phrase', 'walking']);
forms("Let's fold the map.", ['imperative', "Let's fold"]);
forms('[singing softly]\n- Hold the door.', ['imperative', 'Hold']);
forms('We woke the baby up.', ['simple-past', 'woke']);
forms('We woke up early.', ['simple-past', 'woke up']);
forms('Dina keeps getting back up.', ['simple-present', 'keeps'], ['gerund-phrase', 'getting back up']);
forms('I didn’t hear you leave.', ['simple-past', 'didn’t hear'], ['bare-infinitive', 'leave']);
forms('Will is upstairs.', ['simple-present', 'is']);
forms('Hold on.', ['imperative', 'Hold on']);
const expressions = (text, ...expected) => check(text, 'expression', expected, dictionary);
expressions('We woke up early.', ['wake up', 'woke', 'up']);
expressions('We woke the baby up.', ['wake up', 'woke', 'up']);
expressions('We woke the very sleepy baby up.', ['wake up', 'woke', 'up']);
expressions('We woke, the baby up ahead.');
expressions('They called it. Off went the timer.');
expressions('Mira changed her mind.', ["change one's mind", 'changed', 'her mind']);
expressions('Heavy\nrain left Mira under the weather.', ['heavy rain', 'Heavy\nrain'], ['under the weather', 'under the weather']);
check('We woke up early.', 'expression', []);
assert.deepEqual(lookup(analyze('We woke him up.', dictionary).targets, dictionary).hits,
  [{word: 'wake up', pos: 'verb', gloss: '깨우다'}]);
async function integration() {
  const {mapDependencies} = await import('../experiments/skeleton/map.mjs');
  function parse(text, rows) {
    let cursor = 0;
    return [{tokens: rows.map(([form, upos, head, deprel], i) => {
      const start = text.indexOf(form, cursor);
      assert.ok(start >= cursor, form);
      cursor = start + form.length;
      return {id: i + 1, form, upos, head, deprel, start, end: cursor};
    })}];
  }
  const labels = ({items}, kind) => items.filter(item => item.kind === kind).map(({label, ranges}) => [label, ranges]);
  function only(text, tree, kind) {
    return labels(analyze(text, dictionary, {parse: [parse(text, tree)], mapDependencies}), kind);
  }
  assert.deepEqual(only('Mira looked up the chimney.', [
    ['Mira', 'PROPN', 2, 'nsubj'], ['looked', 'VERB', 0, 'root'], ['up', 'ADP', 5, 'case'],
    ['the', 'DET', 5, 'det'], ['chimney', 'NOUN', 2, 'obl'],
  ], 'expression'), []);
  assert.deepEqual(only('Mira looked up the schedule.', [
    ['Mira', 'PROPN', 2, 'nsubj'], ['looked', 'VERB', 0, 'root'], ['up', 'ADP', 2, 'compound:prt'],
    ['the', 'DET', 5, 'det'], ['schedule', 'NOUN', 2, 'obj'],
  ], 'expression'), [['look up', [[5, 11], [12, 14]]]]);
  assert.deepEqual(only('We sorted the whole pile of receipts out.', [
    ['We', 'PRON', 2, 'nsubj'], ['sorted', 'VERB', 0, 'root'], ['the', 'DET', 5, 'det'],
    ['whole', 'ADJ', 5, 'amod'], ['pile', 'NOUN', 2, 'obj'], ['of', 'ADP', 7, 'case'],
    ['receipts', 'NOUN', 5, 'nmod'], ['out', 'ADP', 2, 'compound:prt'],
  ], 'expression'), [['sort something out', [[3, 9], [37, 40]]]]);
  assert.deepEqual(only('I collect badges.', [
    ['I', 'PRON', 2, 'nsubj'], ['collect', 'VERB', 0, 'root'], ['badges', 'NOUN', 2, 'obj'],
  ], 'expression'), []);
  assert.deepEqual(only('They sorted prints; then the lamps went out.', [
    ['They', 'PRON', 2, 'nsubj'], ['sorted', 'VERB', 0, 'root'], ['prints', 'NOUN', 2, 'obj'],
    ['then', 'ADV', 7, 'advmod'], ['the', 'DET', 6, 'det'], ['lamps', 'NOUN', 7, 'nsubj'],
    ['went', 'VERB', 2, 'parataxis'], ['out', 'ADP', 7, 'compound:prt'],
  ], 'expression'), []);
  assert.deepEqual(only('She felt under the weather.', [
    ['She', 'PRON', 2, 'nsubj'], ['felt', 'VERB', 0, 'root'], ['under', 'ADP', 5, 'case'],
    ['the', 'DET', 5, 'det'], ['weather', 'NOUN', 2, 'obl'],
  ], 'expression'), [['under the weather', [[9, 26]]]]);

  const text = '[🔔] the green parcels.\r\n– Wait!';
  const previousCue = 'Hurry! Nora carried';
  const turns = prepareUtterances(text, previousCue);
  assert.deepEqual(turns, [
    {text: 'Nora carried      the green parcels.', start: 0, prefix: 13},
    {text: '  Wait!', start: 25, prefix: 0},
  ]);
  const parsed = [parse(turns[0].text, [
    ['Nora', 'PROPN', 2, 'nsubj'], ['carried', 'VERB', 0, 'root'], ['the', 'DET', 5, 'det'],
    ['green', 'ADJ', 5, 'amod'], ['parcels', 'NOUN', 2, 'obj'],
  ]), parse(turns[1].text, [['Wait', 'VERB', 0, 'root']])];
  const joined = analyze(text, dictionary, {previousCue, parse: parsed, mapDependencies});
  assert.deepEqual(labels(joined, 'role'), [['object', [[5, 22]]]]);
  assert.deepEqual(labels(joined, 'verb'), [['verb', [[27, 31]]]]);
  assert.deepEqual(labels(joined, 'boundary'), [['/', [[5, 5]]]]);
  assert.ok(!joined.targets.some(({surface}) => surface === 'Nora' || surface === 'carried'));
  assert.equal(prepareUtterances('the parcels.', 'Nora stopped.”')[0].prefix, 0);
  assert.equal(prepareUtterances('- The parcels.', 'Nora carried')[0].prefix, 0);
  assert.equal(prepareUtterances('the parcels.', '♪ Nora sang')[0].prefix, 0);
  assert.equal(prepareUtterances('the parcels.', '– I waited.\n– Nora carried')[0].prefix, 13);
  assert.deepEqual(labels(analyze('repaired the clock.', dictionary, {previousCue: 'Nora has'}), 'form'),
    [['present-perfect', [[0, 8]]]]);

  const fragment = [['Yes', 'INTJ', 3, 'discourse'], ['blue', 'ADJ', 3, 'amod'], ['ribbons', 'NOUN', 0, 'root']];
  assert.deepEqual(only('Yes, blue ribbons.', fragment, 'boundary'), []);
  assert.deepEqual(only('Yes, blue ribbons.', fragment, 'chunk'),
    [['discourse-marker', [[0, 3]]], ['noun-phrase', [[5, 17]]]]);
  assert.deepEqual(only('Yes, long blue ribbons.', [
    ['Yes', 'INTJ', 4, 'discourse'], ['long', 'ADJ', 4, 'amod'],
    ['blue', 'ADJ', 4, 'amod'], ['ribbons', 'NOUN', 0, 'root'],
  ], 'boundary'), []);
  assert.deepEqual(only('Yes, four long blue ribbons.', [
    ['Yes', 'INTJ', 5, 'discourse'], ['four', 'NUM', 5, 'nummod'], ['long', 'ADJ', 5, 'amod'],
    ['blue', 'ADJ', 5, 'amod'], ['ribbons', 'NOUN', 0, 'root'],
  ], 'boundary'), [['/', [[5, 5]]]]);
}

integration().then(() => console.log('Verb, expression, and dependency integration rules passed.')).catch(error => {
  console.error(error);
  process.exitCode = 1;
});
