import assert from 'node:assert/strict';
import test from 'node:test';
import { load } from './run.mjs';

const text = '🔔 Inez lent Maya a map near the pier.';
const tag = (name, phrase, source = text) => {
  const start = source.indexOf(phrase);
  assert.notEqual(start, -1);
  return name + '@' + start + ':' + (start + phrase.length);
};

for (const candidate of ['slopsift', 'wink']) {
  test(candidate + ': UTF-16 subject and prepositional chunk on invented dialogue', async () => {
    const { analyze } = await load(candidate);
    const skeleton = await analyze(text);
    assert.ok(skeleton.role.includes(tag('subject', 'Inez')), JSON.stringify(skeleton));
    assert.ok(skeleton.chunk.includes(tag('prepositional-phrase', 'near the pier')), JSON.stringify(skeleton));
    assert.ok(skeleton.boundary.includes('/@' + text.indexOf('near') + ':' + text.indexOf('near')));
    if (candidate === 'slopsift') assert.ok(skeleton.role.includes(tag('indirect-object', 'Maya')), JSON.stringify(skeleton));
    const contracted = "- I'm ready.\n- No lanterns!";
    const signs = await analyze(contracted);
    assert.ok(!signs.boundary.includes('/@3:3')); // no slash before 'm
    assert.ok(!signs.boundary.includes('/@15:15')); // no slash before the next speaker
    assert.ok((await analyze('[🔔 distant bells]')).chunk.length === 0);
    const copular = 'The atlas is near the window.';
    assert.ok((await analyze(copular)).role.includes(tag('complement', 'near the window', copular)));
    const discourse = 'Well, I saw her.';
    const unlabelled = await analyze(discourse);
    assert.ok(unlabelled.role.includes(tag('subject', 'I', discourse)));
    assert.ok(unlabelled.boundary.includes('/@6:6'));
    assert.ok(!unlabelled.chunk.some(chunk => chunk.endsWith('@0:4')));
  });
}
