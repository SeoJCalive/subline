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
    assert.ok((await analyze(copular)).chunk.includes(tag('prepositional-phrase', 'near the window', copular)));
    const discourse = 'Well, I saw her.';
    const unlabelled = await analyze(discourse);
    assert.ok(unlabelled.role.includes(tag('subject', 'I', discourse)));
    assert.ok(unlabelled.boundary.includes('/@6:6'));
    assert.ok(!unlabelled.chunk.some(chunk => chunk.endsWith('@0:4')));
  });
}

test('slopsift: a fixed unit has one name without erasing a syntactic boundary', async () => {
  const { analyze } = await load('slopsift');
  for (const [source, name, phrase] of [
    ['First of all, secure the hatch.', 'adverbial', 'First of all'],
    ['The painter hung the portrait upside down.', 'adverbial', 'upside down'],
    ['I brought bread in case they were hungry.', 'conjunction', 'in case'],
    ['I will wait for you no matter how long it takes.', 'adverbial', 'no matter how long'],
    ['We keep going no matter what they say.', 'object', 'no matter what'],
    ['The envoy worked remotely yesterday.', 'adverbial', 'yesterday'],
    ['We met my family there.', 'adverbial', 'there'],
    ['Now that the gate is open, we can leave.', 'conjunction', 'Now that'],
    ['The lantern stood next to the atlas.', 'prepositional-phrase', 'next to the atlas'],
    ['Mira found a way out of attending the banquet.', 'prepositional-phrase', 'out of'],
    ['The gardener over here is waving.', 'adverbial', 'over here'],
    ['Please step in here before we start.', 'prepositional-phrase', 'in here'],
    ['Is she up to it?', 'prepositional-phrase', 'up to it'],
    ["He's at home.", 'prepositional-phrase', 'at home'],
    ['Has he been to Paris?', 'prepositional-phrase', 'to Paris'],
    ['The reed is kind of bending in the wind.', 'adverbial', 'kind of'],
    ['They filed the cards one by one.', 'adverbial', 'one by one'],
    ['We asked Miss Vale to wait.', null, 'Miss Vale'],
    ['I packed a working radio.', 'object', 'a working radio'],
    ['I turned on the radio.', 'object', 'the radio'],
    ['He put on a hat.', 'object', 'a hat'],
    ['You are barking up the wrong tree.', 'object', 'the wrong tree'],
    ['He turned on his friends.', 'prepositional-phrase', 'on his friends'],
    ['Keep the motor under control.', 'prepositional-phrase', 'under control'],
    ['The bridge looks old enough to replace.', 'complement', 'old enough'],
    ['They sent the letters day after day.', 'adverbial', 'day after day'],
    ['Once upon a time, a miller lived here.', 'prepositional-phrase', 'Once upon a time'],
    ['What the hell is this gadget?', 'subject', 'this gadget'],
    ['Sit the hell down!', 'verb', 'Sit the hell down'],
    ['The cure is, laughter.', 'complement', 'laughter'],
    ['Remind them why he is here.', 'indirect-object', 'them'],
    ['The tide carried it all to the reef.', 'object', 'it all'],
    ['They all vanished.', 'subject', 'They all'],
    ['Nobody raised cattle that size.', 'object', 'cattle that size'],
    ['Is a sailor half his age stronger?', 'subject', 'a sailor half his age'],
    ['The oxygen in cabin two is low.', 'prepositional-phrase', 'in cabin two'],
    ['In which red barn did you hide?', 'prepositional-phrase', 'In which red barn'],
    ['Out of the boats, which one did the captain choose?', 'object', 'which one'],
    ['There are caves in which bats sleep.', 'subject', 'bats'],
    ['The fox has a thin, but warm, coat.', 'object', 'a thin, but warm, coat'],
    ['A tall, thin, angry nurse shouted.', 'subject', 'A tall, thin, angry nurse'],
    ['They slept in small, yet comfortable, tents.', 'prepositional-phrase', 'in small, yet comfortable, tents'],
    ['The submarine dived far below the ice.', 'prepositional-phrase', 'far below the ice'],
    ['They marched all the way down to the harbor.', 'prepositional-phrase', 'all the way down to the harbor'],
    ['There is a nest up on the roof.', 'prepositional-phrase', 'up on the roof'],
    ['Is it up to her?', 'prepositional-phrase', 'up to her'],
    ['When he is up, the dog barks.', 'complement', 'up'],
    ['Why is the ladder here?', 'complement', 'here'],
    ['What is the pilot worried about?', 'object', 'What'],
    ['Who did the bishop dance with?', 'object', 'Who'],
    ['Shortly after midnight, the bell rang.', 'prepositional-phrase', 'Shortly after midnight'],
    ['It was an old, but not useless, trick.', 'complement', 'an old, but not useless, trick'],
    ['She told us all about the wreck.', 'prepositional-phrase', 'all about the wreck'],
    ['How come nobody told the pilot?', 'adverbial', 'How come'],
    ['How come the gate is still open?', 'subject', 'the gate'],
    ['Why not just paint the fence?', 'adverbial', 'Why not'],
    ['By the time the ferry left, it was dark.', 'conjunction', 'By the time'],
    ['She sneezes every time the cat walks in.', 'conjunction', 'every time'],
    ['She remembers the moment her son left.', 'object', 'the moment'],
    ['According to the baker, the oven is broken.', 'prepositional-phrase', 'According to the baker'],
    ['Eat the soup or something bad will happen.', 'object', 'the soup'],
    ['Read chapters 3 through 8.', 'object', 'chapters 3 through 8'],
    ['The museum is open Monday through Friday.', 'adverbial', 'Monday through Friday'],
    ['The trip takes two to three weeks.', 'object', 'two to three weeks'],
    ['The storm will pass, one way or another.', 'adverbial', 'one way or another'],
    ['The bakery ran out of flour.', 'verb', 'ran out'],
    ['The thief ran out of the bakery.', 'prepositional-phrase', 'out of the bakery'],
    ['See those two over there?', 'adverbial', 'over there'],
    ['The clerk strolled right in.', 'verb', 'strolled right in'],
    ['He signed it right away.', 'adverbial', 'right away'],
    ['However salty it tastes, eat it.', 'complement', 'However salty'],
    ['The tunnel is seldom safe.', 'complement', 'safe'],
    ['We sold the boat, the nets and the oars.', 'object', 'the nets and the oars'],
    ['The sailor, the cook and the priest prayed.', 'subject', 'the cook and the priest'],
    ['Last winter, I sold a boat.', 'adverbial', 'Last winter'],
    ['Who else might it be?', 'complement', 'Who else'],
    ['What does the boy hope to be?', 'complement', 'What'],
    ['Who would be there?', 'subject', 'Who'],
    ['The clerk said "tomorrow."', 'object', 'tomorrow'],
    ["Isn't that lamp broken?", 'subject', 'that lamp'],
    ["Isn't that a lamp?", 'subject', 'that'],
    ['Then where did the fog come from?', 'adverbial', 'where'],
    ['They sold like nine boats.', 'object', 'like nine boats'],
    ['He swims like a fish.', 'prepositional-phrase', 'like a fish'],
    ['Are you in or out?', 'complement', 'in or out'],
    ['This door locks itself.', 'object', 'itself'],
    ['She baked the neighbors a pie.', 'indirect-object', 'the neighbors'],
    ['They call him Bob.', 'complement', 'Bob'],
    ['They live in Paris, London, and Rome.', 'prepositional-phrase', 'London'],
    ['It is time for us to leave.', 'prepositional-phrase', 'for us'],
    ['He is standing directly behind you.', 'prepositional-phrase', 'directly behind you'],
    ['We saw him like an hour ago.', 'adverbial', 'like an hour ago'],
    ['She knows both where he went and why he left.', 'conjunction', 'both'],
  ]) {
    const { chunk, boundary } = await analyze(source), start = source.indexOf(phrase);
    const annotation = tag(name ?? '', phrase, source);
    assert.ok(name ? chunk.includes(annotation) : chunk.some(c => c.endsWith(annotation)), JSON.stringify({source, chunk}));
    const cuts = boundary.map(b => Number(b.split('@')[1].split(':')[0]));
    assert.ok(!cuts.some(at => start < at && at < start + phrase.length), source);
  }
  for (const [source, after] of [
    ['Now that is an expensive atlas.', 'that'],
    ['Mira was the next to arrive.', 'to arrive'],
    ['I want so to speak to the curator.', 'to speak'],
    ['She ended up here by mistake.', 'here'],
    ['Turns out there is no difference.', 'there'],
    ['The blinds are up to let the light in.', 'to let'],
    ['I have a package I need delivered.', 'delivered'],
    ['Pull together the last six pounds.', 'the last'],
    ['He told the tailor her size.', 'her size'],
    ['The tea is weak, but hot, Father.', 'but'],
    ['He grew up in the attic.', 'in the attic'],
    ['The war is over in Europe.', 'in Europe'],
    ['How did the guests come here?', 'come'],
    ['The boxer counted ten through the window.', 'through'],
    ['Did the choir sing or something?', 'or something'],
    ['The rope is strong, but what about the ladder?', 'what about'],
  ]) {
    const { boundary } = await analyze(source), at = source.indexOf(after);
    assert.ok(boundary.includes(`/@${at}:${at}`), JSON.stringify({source, boundary}));
  }
  // What only trails off or asks along has no name, and no slash inside.
  for (const [source, phrase] of [
    ['Did the choir sing or something?', 'or something'],
    ['The rope is strong, but what about the ladder?', 'what about the ladder'],
    ['The clock is our compass, so to speak.', 'so to speak'],
    ['Did the cook add salt or not?', 'or not'],
    ['She was like, "Get out."', 'like'],
  ]) {
    const { chunk, boundary } = await analyze(source), start = source.indexOf(phrase), end = start + phrase.length;
    assert.ok(![...chunk, ...boundary].some(c => c.split('@')[1].split('+').some(r => r.split(':').some(at => start < at && at <= end))), JSON.stringify({source, chunk, boundary}));
  }
  // What stands apart from the verb, behind its object or ahead of a comma, has no name of its own.
  for (const [source, phrase] of [
    ['The duke wants his sword back.', 'back'],
    ['She begged for the letter back.', 'back'],
    ['The oars, we left in the boat.', 'The oars'],
    ['Everything he wrote, she burned.', 'Everything'],
  ]) {
    const { chunk } = await analyze(source), start = source.indexOf(phrase);
    assert.ok(!chunk.some(c => c.endsWith(`@${start}:${start + phrase.length}`)), JSON.stringify({source, chunk}));
  }
});
