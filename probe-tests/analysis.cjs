const assert = require('node:assert/strict');
const {analyze, indexExpressions, lookup} = require('../probe/analysis.js');

const dictionary = indexExpressions({schemaVersion: 1, entries: [
  ['wake up', 'verb', '깨우다'], ['heavy rain', 'noun'], ['under the weather', 'phrase'],
  ["change one's mind", 'verb'], ['call off', 'verb'],
], forms: [['wake', 'woke', 'woken'], ['change', 'changed'], ['call', 'called']]});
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
console.log('Verb and expression rules passed.');
