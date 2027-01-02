const lexical = require('../probe/locales/ko.json');
const assert = require('node:assert/strict');
const {analyze, indexExpressions, lookup, prepareUtterances} = require('../probe/analysis.js');

const dictionary = indexExpressions({schemaVersion: 3, entries: [
  ['wake up', 'verb', '깨우다', 'particle', 'both', false],
  ['heavy rain', 'noun', null, 'fixed', 'both', false],
  ['under the weather', 'phrase', null, 'fixed', 'both', false],
  ["change one's mind", 'verb', null, 'verb', 'object', false],
  ['call off', 'verb', null, 'particle', 'object', false],
  ['look up', 'verb', null, 'particle', 'both', true],
  ['sort something out', 'verb', null, 'particle', 'object', false],
  ['run into', 'verb', null, 'preposition', 'both', true],
  ['keep something from', 'verb', null, 'preposition-object', 'both', false],
  ['count on', 'verb', null, 'preposition', 'object', false],
  ['be in trouble', 'verb', null, 'verb', 'no-object', false],
  ['be linked to', 'verb', null, 'preposition', 'no-object', false],
  ['pair off', 'verb', null, 'particle', 'both', false],
  ['pair off with', 'verb', null, 'preposition', 'both', false],
  ['wolf spider', 'noun', null, 'fixed', 'both', false, ['spiders']],
  ['Roman numeral', 'noun', null, 'fixed', 'both', false],
  ['all right', 'adj', null, 'predicative', 'both', false],
  ['in the bag', 'prep_phrase', null, 'fixed', 'both', false],
  ['speak to', 'verb', null, 'preposition', 'both', false],
  ['lose track', 'verb', null, 'verb', 'both', false],
  ['lose track of time', 'verb', null, 'verb', 'both', false],
  ['silver lantern', 'noun', null, 'corpus-compound', 'both', false, ['lanterns']],
  ['now and then', 'adv', null, 'fixed', 'both', false],
  ['go under', 'verb', null, 'verb', 'both', false],
], forms: [['wake', 'woke', 'woken'], ['change', 'changed'], ['call', 'called'],
  ['look', 'looked'], ['sort', 'sorted'], ['keep', 'kept'], ['run', 'ran'], ['be', 'was', 'were'], ['wind', 'wound']]});
const check = (text, kind, expected, index) => {
  const actual = analyze(text, index).items.filter(item => item.kind === kind)
    .map(({label, ranges}) => [label, ...ranges.map(([start, end]) => text.slice(start, end))]);
  assert.deepEqual(actual, expected, text);
};
const forms = (text, ...expected) => check(text, 'form', expected);
forms('Have the bakers finished?', ['present-perfect', 'Have', 'finished']);
forms('Did the ranger quietly close it?', ['simple-past', 'Did', 'quietly close']);
forms('Are the robots polishing it?', ['present-progressive', 'Are', 'polishing']);
forms('Where’d the geese go?', ['simple-past', '’d', 'go']);
forms('I’m still measuring the door.', ['present-progressive', '’m still measuring']);
forms("I'm gonna fix it.", ['simple-future', "'m gonna fix"]);
forms('The lights have been replaced.', ['passive-present-perfect', 'have been replaced']);
forms("He's nearby.", ['simple-present', "'s"]);
forms('The machine is going to stop.', ['simple-future', 'is going to stop']);
forms('Are they going to fold it?', ['simple-future', 'Are', 'going to fold']);
forms('The machine is going to the depot.', ['present-progressive', 'is going']);
forms("They could've missed the ferry.", ['modal-perfect', "could've missed"]);
forms('The stamps will be collected.', ['passive-future', 'will be collected']);
forms('The blue flags were being folded.', ['passive-past-progressive', 'were being folded']);
forms('It must have been sold.', ['passive-modal-perfect', 'must have been sold']);
forms('It should be sold.', ['passive-modal', 'should be sold']);
forms('He might have been waiting.', ['modal-perfect-progressive', 'might have been waiting']);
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
expressions('We woke up early.', ['wake up', 'woke up']);
expressions('We woke [sound] up early.');
expressions('♪ We woke up early. ♪');
expressions('We woke the baby up.', ['wake up', 'woke', 'up']);
expressions('We woke the very sleepy baby up.', ['wake up', 'woke', 'up']);
expressions('We woke, the baby up ahead.');
expressions('They called it. Off went the timer.');
expressions('All right, move the crate.');
expressions('The driver is all right.', ['all right', 'all right']);
expressions('Mira changed her mind.', ["change one's mind", 'changed', 'mind']);
expressions('Heavy\nrain left Mira under the weather.', ['heavy rain', 'Heavy\nrain'], ['under the weather', 'under the weather']);
check('We woke up early.', 'expression', []);
assert.deepEqual(lookup(analyze('We woke him up.', dictionary).targets, dictionary).hits,
  [{word: 'wake up', pos: 'verb', gloss: '깨우다'}]);
const display = {schemaVersion: 1, entries: {'take|verb': ['가져가다', '데려가다', '걸리다'],
  'minute|noun': ['분', '잠깐'], 'wake up|verb': ['잠이 깨다', '깨우다']}, forms: {'minutes|noun': 'minute'}};
const shown = (text, count) => lookup(analyze(text, dictionary).targets, dictionary, display, text, count, lexical).hits;
assert.deepEqual(shown('It takes minutes.')[1].meanings, ['분', '잠깐']);
assert.deepEqual(shown('We woke him up.', 1)[0].ranges, [[3, 7], [12, 14]]);
assert.deepEqual(shown('We woke him up.', 1)[0].meanings, ['잠이 깨다']);
assert.deepEqual(shown('They take notes.', 3)[0].meanings, ['가져가다', '데려가다', '걸리다']);
assert.throws(() => shown('They take notes.', 4), RangeError);
const local = {schemaVersion: 1, forms: {}, entries: {'get|verb': ['받다', '되다', '가지고 있다'],
  'know|verb': ['알다'], 'just|adv': ['그냥', '방금']}};
const meaningsFor = text => lookup(analyze(text, dictionary).targets, dictionary, local, text, 2, lexical).hits.map(h => h.meanings);
assert.deepEqual(meaningsFor("I've got an umbrella."), [['가지고 있다', '받다']]);
assert.deepEqual(meaningsFor('You know, I know.'), [['알다']]);
assert.deepEqual(meaningsFor("It's just a joke."), [['그냥', '방금']]);
const conversation = {schemaVersion:1, forms:{'guys|noun':'guy'}, entries:{'will|noun':['의지','유언'],
  'right|adj':['오른쪽의'], 'guy|noun':['남자'], 'minutes|noun':['회의록'], 'minute|noun':['분'],
  'chief|noun':['장'], 'hell|noun':['지옥'], 'shut|verb':['닫다'], 'mean|verb':['뜻하다'],
  'have|verb':['가지고 있다'], 'there|adv':['거기'], 'use|verb':['쓰다'], 'so|adv':['너무'],
  'barely|adv':['간신히'], 'know|verb':['알다'], 'little|adj':['작은','어린'],
}, kinds:require('../dict/locales/ko.json').kinds};
function sense(text, surface, pos, extra = {}) {
  const a = text.indexOf(surface);
  const target = {surface, pos, ranges:[[a,a+surface.length]], ...extra};
  return lookup([target], dictionary, conversation, text, 1, lexical).hits[0]?.meanings[0];
}
assert.equal(sense('Right, let’s start.', 'Right', 'adj'), '자');
assert.equal(sense('Ready, right?', 'right', 'adj'), '맞지');
assert.equal(sense('The right door.', 'right', 'adj'), '오른쪽의');
assert.equal(sense('Guys, listen.', 'Guys', 'noun'), '얘들아');
assert.equal(sense('Two guys walked in.', 'guys', 'noun'), '남자');
assert.equal(sense('So, where next?', 'So', 'adv'), '그럼');
assert.equal(sense('So cold!', 'So', 'adv'), '너무');
assert.equal(sense("There's a queue.", 'There', 'other', {upos:'PRON',deprel:'expl'}), undefined);
assert.equal(sense('He left a will.', 'will', 'noun', {upos:'NOUN',deprel:'obj'}), '의지');
assert.equal(sense('No, not my Will.', 'Will', 'noun', {upos:'NOUN',deprel:'root'}), undefined);
assert.equal(sense('I will.', 'will', 'noun', {upos:'AUX',deprel:'aux'}), undefined);
assert.equal(sense('I have to leave.', 'have', 'verb', {beforeInfinitive:true}), '해야 한다');
assert.equal(sense('All I have to my name.', 'have', 'verb'), '가지고 있다');
assert.equal(sense('I used to dance.', 'used', 'verb', {lemma:'use',beforeInfinitive:true}), '하곤 했다');
assert.equal(sense('It was used to cut paper.', 'used', 'verb', {lemma:'use',beforeInfinitive:true}), '쓰다');
assert.equal(sense('Wait a few minutes.', 'minutes', 'noun'), '분');
assert.equal(sense('Read the minutes.', 'minutes', 'noun'), '회의록');
assert.equal(sense('Barely awake.', 'Barely', 'adv'), '간신히');
assert.equal(sense('It was known as home.', 'known', 'verb', {lemma:'know'}), '알려진');
assert.equal(sense('I have known you.', 'known', 'verb', {lemma:'know'}), '알다');
assert.equal(sense('A little girl.', 'little', 'adj'), '작은');
assert.equal(sense('Yes, Chief.', 'Chief', 'noun', {deprel:'vocative'}), undefined);
assert.equal(sense('Our chief arrived.', 'chief', 'noun'), '장');
Object.assign(conversation.entries, {'patient|noun':['환자'], 'patient|adj':['참을성 있는'], 'man|noun':['남자'], 'record|noun':['기록'], 'break|verb':['깨뜨리다'], 'broke|adj':['돈이 없는'],
  'bear|verb':['견디다'], 'born|adj':['태어난'], 'worn|adj':['낡은'], 'wear|verb':['입다']});
Object.assign(conversation.forms, {'worn|verb':'wear', 'broke|verb':'break'});
// The dictionary knows born as no form of bear, and worn as one of wear.
assert.equal(sense('She was born.', 'born', 'verb', {lemma:'bear'}), '태어난');
assert.equal(sense('It was worn.', 'worn', 'verb', {lemma:'wear'}), '입다');
assert.equal(sense('A patient man.', 'patient', 'noun', {deprel:'compound',parent:{surface:'man'}}), '참을성 있는');
assert.equal(sense('A patient record.', 'patient', 'noun', {deprel:'compound',parent:{surface:'record'}}), '환자');
assert.equal(sense("I'm broke.", 'broke', 'verb', {lemma:'break',passive:true}), '돈이 없는');
assert.equal(sense('It broke.', 'broke', 'verb', {lemma:'break'}), '깨뜨리다');
// What a word is follows from its place: a command, what do stands before, and what stands behind a preposition.
{
  const {settleParticles} = require('../probe/analysis.js');
  const index = {schemaVersion:1, forms:{}, kinds:conversation.kinds, entries:{'head|verb':['향하다'],'head|noun':['머리'],'matter|verb':['중요하다'],'leave|noun':['휴가'],'leave|verb':['떠나다'],
    'put on|verb':['입다'],'coat|noun':['외투'],'table|noun':['테이블'],'weight|noun':['무게'],'come on|verb':['시작되다'],'come on|intj':['어서'],'hold on|verb':['기다리다'],
    'minute|noun':['분'],'rope|noun':['밧줄'],'end up|verb':['결국 되다'],'turn out|verb':['판명되다'],'move in|verb':['이사 오다'],'back off|verb':['물러서다'],
    'back|verb':['후진하다'],'line up|verb':['줄을 서다'],'dance|verb':['춤추다'],'war|verb':['전쟁하다'],'war|noun':['전쟁'],'go to war|verb':['참전하다']},
    choices:{'lost|adj':[['be ~','잃어버린']],'paid|adj':[['~ leave','유급']],'used|adj':[['~ to','익숙한']]}};
  const settle = (...rows) => {
    const tokens = rows.map(([form,upos,deprel,head], i) => ({id:i+1,form,upos,deprel,head}));
    settleParticles(tokens, {roots:new Map(), heads:new Map()}, index);
    return tokens;
  };
  assert.equal(settle(['Head','NOUN','root',0],['home','ADV','advmod',1])[0].upos, 'VERB');
  assert.equal(settle(['Head','NOUN','root',0],['home','ADV','advmod',1],['?','PUNCT','punct',1])[0].upos, 'NOUN');
  // Back off! is what the dictionary lists, and the dictionary tells what be makes a state of.
  assert.deepEqual([['off','compound:prt'],['home','advmod']].map(([form,deprel]) => settle(['Back','ADV','root',0],[form,'ADV',deprel,1])[0].upos), ['VERB','ADV']);
  assert.deepEqual(settle(['lost','VERB','root',0],['paid','VERB','conj',1]).map(t => !!t.state), [true,false]);
  assert.deepEqual(['minute','morning','rope'].map(noun => !!settle(['Back','ADV','root',0],['in','ADP','case',4],['the','DET','det',4],[noun,'NOUN','obl',1])[3].time), [true,true,false]);
  // Line up! begins with a verb, whatever the parser calls it.
  assert.deepEqual(settle(['Line','NOUN','compound',2],['up','NOUN','root',0]).map(t => t.upos + t.deprel), ['VERBroot','ADPcompound:prt']);
  // She did nothing but dance: she did, and it only did that to somebody.
  const but = who => settle([who,'PRON','nsubj',2],['did','VERB','root',0],['nothing','PRON','obj',2],['but','ADP','case',5],['dance','NOUN','nmod',3])[4];
  assert.deepEqual(['She','It'].map(who => [but(who).upos, !!but(who).plain]), [['VERB',true],['NOUN',false]]);
  assert.equal(settle(['It','PRON','nsubj',4],['does','AUX','aux',4],["n't",'PART','advmod',4],['matter','NOUN','root',0])[3].upos, 'VERB');
  assert.equal(settle(['It','PRON','nsubj',4],['will','AUX','aux',4],['be','AUX','cop',4],['matter','NOUN','root',0])[3].upos, 'NOUN');
  const placed = (noun, det) => settle(['Put','VERB','root',0],['on','ADP','case',det ? 4 : 3],...det ? [['the','DET','det',4]] : [],[noun,'NOUN','obl',1])[1].deprel;
  assert.deepEqual([placed('table',true),placed('coat',true),placed('weight',false)], ['case','compound:prt','compound:prt']);
  // Come on Marvin calls him, and hold on a minute tells how long.
  const behind = (verb, noun, upos) => settle([verb,'VERB','root',0],['on','ADP','case',3],[noun,upos,'obl',1])[2].deprel;
  assert.deepEqual([behind('Come','Marvin','PROPN'),behind('Come','Monday','PROPN'),behind('Hold','minute','NOUN'),behind('Hold','rope','NOUN')], ['vocative','obl','obl:unmarked','obl']);
  // He ended up a hero is one. They turned out the lights are none.
  const after = (verb, part, det, noun) => settle(['They','PRON','nsubj',2],[verb,'VERB','root',0],[part,'ADP','compound:prt',2],[det,'DET','det',5],[noun,'NOUN','obj',2])[4].deprel;
  assert.deepEqual([after('end','up','a','hero'),after('turn','out','the','lights')], ['xcomp','obj']);
  // Whoever hangs from the verb before for is looked for.
  assert.equal(settle(['Look','VERB','root',0],['for','SCONJ','mark',5],['someone','PRON','obl',1],['to','PART','mark',5],['help','VERB','acl',3])[1].head, 3);
  // He is used to noise, and a rope is used to open crates.
  const usedTo = (...rows) => settle(['It','PRON','nsubj',3],['is','AUX','aux',3],['used','VERB','root',0],['to','PART','mark',5],...rows)[2].upos;
  assert.deepEqual([usedTo(['noise','NOUN','obl',3]),usedTo(['waiting','VERB','xcomp',3]),usedTo(['open','VERB','xcomp',3])], ['ADJ','ADJ','VERB']);
  assert.equal(settle(['I','PRON','nsubj',2],['used','VERB','root',0],['to','PART','xcomp',2],['.','PUNCT','punct',2])[1].upos, 'VERB');
  // Go around annoying people, but He danced around burning trees.
  const around = (verb, doing, noun) => settle([verb,'VERB','root',0],['around','ADP','case',4],[doing,'ADJ','amod',4],[noun,'NOUN','obl',1]).slice(1).map(t => t.upos + t.head);
  assert.deepEqual([around('go','diagnosing','strangers'),around('danced','burning','trees')], [['ADV1','VERB1','NOUN3'],['ADP4','ADJ4','NOUN1']]);
  // Will this head forged? has no other verb for will, and Will this head stop? has one.
  const asked = (...rows) => settle(['Will','AUX','aux',3],['this','DET','det',3],['head','NOUN','root',0],...rows)[2].upos;
  assert.deepEqual([asked(['forged','VERB','acl',3],['?','PUNCT','punct',3]),asked(['stop','VERB','acl',3],['?','PUNCT','punct',3])], ['VERB','NOUN']);
  // The rope he used to open crates may be a tool. The rope he used to hold, the man he used to help and the bar where he sold drinks are none.
  const employed = (front, more, object) => !!settle([front,'NOUN','root',0],...more ? [[more,'ADV','advmod',4]] : [],['he','PRON','nsubj',more ? 4 : 3],['used','VERB','acl:relcl',1],
    ['to','PART','mark',more ? 6 : 5],['open','VERB','xcomp',more ? 4 : 3],...object ? [['crates','NOUN','obj',more ? 6 : 5]] : []).find(t => t.form === 'used').employed;
  assert.deepEqual([employed('rope','',true),employed('rope','',false),employed('man','',true),employed('bar','where',true)], [true,false,false,false]);
  // Next door is one place behind a noun and behind a particle.
  const nextDoor = (...rows) => settle(...rows,['next','ADJ','amod',rows.length === 2 ? 2 : 5],['door','NOUN',rows.length === 2 ? 'nmod' : 'obl',2]).map(t => t.deprel).slice(-3);
  assert.deepEqual(nextDoor(['The','DET','det',2],['man','NOUN','root',0]), ['root','amod','flat']);
  assert.deepEqual(nextDoor(['They','PRON','nsubj',2],['move','VERB','root',0],['in','ADV','case',5]), ['compound:prt','amod','obl:unmarked']);
  // Snore a minute, but Take a minute. Kiss her a second time, but Give her a minute.
  const lasting = (verb, det, noun, ...more) => settle([verb,'VERB','root',0],...more,[det,'DET','det',more.length+3],[noun,'NOUN','obj',1]).at(-1).deprel, her = ['her','PRON','obj',1];
  assert.deepEqual([lasting('Snore','a','minute'),lasting('Take','a','minute'),lasting('Snore','the','minute'),lasting('Kiss','another','time',her),lasting('Give','a','minute',her)],
    ['obl:unmarked','obj','obj','obl:unmarked','obj']);
}
Object.assign(conversation.entries, {'king|noun':['국왕'], 'duke|noun':['공작'], 'cabinet|noun':['내각'],
  'rose|noun':['장미'], 'minister|noun':['장관'], 'patient|adj':['참을성 있는'], 'urgent|adj':['긴급한'],
  'god|noun':['신'], 'darling|noun':['얘야', '자기야']});
const proper = {upos:'PROPN', deprel:'nsubj'};
assert.equal(sense('Rose arrived.', 'Rose', 'noun', proper), undefined);
assert.equal(sense('A rose bloomed.', 'rose', 'noun'), '장미');
assert.equal(sense('King Arthur arrived.', 'King', 'noun', proper), '국왕');
assert.equal(sense('Duke of York', 'Duke', 'noun', proper), '공작');
assert.equal(sense('Cabinet meets today.', 'Cabinet', 'noun', proper), '내각');
assert.equal(sense('Oh my God!', 'God', 'noun', proper), '맙소사');
assert.equal(sense('I believe in God.', 'God', 'noun', proper), '신');
assert.deepEqual(lookup([{surface:'Darling',pos:'noun',ranges:[[0,7]]}], dictionary, conversation, 'Darling!', 2, lexical).hits[0].meanings,
  ['자기야','얘야']);
assert.equal(sense('What the hell?', 'hell', 'noun'), '도대체');
assert.equal(sense('Why in the hell would I?', 'hell', 'noun'), '도대체');
assert.equal(sense('Twelve minutes.', 'minutes', 'noun'), '분');
assert.equal(sense('Read the county minutes.', 'minutes', 'noun'), '회의록');
Object.assign(conversation.entries, {'afraid|adj':['두려워하는','걱정되는','유감이지만'],
  'better|adv':['더 잘'], 'count|verb':['세다','중요하다','인정되다'], 'ex|noun':['전 애인']});
assert.equal(sense("I'm afraid not.", 'afraid', 'adj'), '유감이지만');
assert.equal(sense("I'm afraid of dogs.", 'afraid', 'adj'), '두려워하는');
assert.equal(sense('Does this count?', 'count', 'verb'), '인정되다');
assert.equal(sense('Every second counts.', 'counts', 'verb', {lemma:'count'}), '중요하다');
assert.equal(sense('We count votes.', 'count', 'verb', {object:'votes'}), '세다');
assert.equal(sense('I can count.', 'count', 'verb'), '세다');
assert.equal(sense('We better leave.', 'better', 'adv', {beforeVerb:true}), '하는 게 좋다');
assert.equal(sense('We sing better now.', 'better', 'adv'), '더 잘');
assert.equal(sense('An ex-president.', 'ex', 'noun'), '이전의');
assert.equal(sense('I mean, why?', 'mean', 'verb'), '그러니까');
assert.equal(sense('Do you know what I mean, though?', 'mean', 'verb'), '뜻하다');
assert.equal(sense('Shut it tight.', 'Shut', 'verb'), '닫다');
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
  assert.deepEqual(only('Are there seats?', [
    ['Are', 'VERB', 0, 'root'], ['there', 'PRON', 1, 'expl'], ['seats', 'NOUN', 1, 'nsubj'],
  ], 'role'), [['subject', [[10, 15]]]]);
  assert.deepEqual(only("There's a bug in my soup.", [
    ['There', 'PRON', 2, 'expl'], ["'s", 'VERB', 0, 'root'], ['a', 'DET', 4, 'det'], ['bug', 'NOUN', 2, 'nsubj'],
    ['in', 'ADP', 7, 'case'], ['my', 'PRON', 7, 'nmod:poss'], ['soup', 'NOUN', 2, 'obl'],
  ], 'role'), [['subject', [[8, 13]]]]);
  const party = [
    ['Is', 'VERB', 0, 'root'], ['there', 'PRON', 1, 'expl'], ['going', 'VERB', 1, 'nsubj'], ['to', 'PART', 5, 'mark'],
    ['be', 'VERB', 3, 'xcomp'], ['a', 'DET', 7, 'det'], ['party', 'NOUN', 5, 'nsubj'],
  ];
  assert.deepEqual(only('Is there going to be a party?', party, 'role'), [['subject', [[21, 28]]]]);
  assert.deepEqual(only('Is there going to be a party?', party, 'form'), [['simple-future', [[0, 2], [9, 20]]]]);
  assert.deepEqual(only("There's got to be a way.", [
    ['There', 'PRON', 3, 'expl'], ["'s", 'VERB', 3, 'nsubj'], ['got', 'VERB', 0, 'root'], ['to', 'PART', 7, 'mark'],
    ['be', 'VERB', 7, 'cop'], ['a', 'DET', 7, 'det'], ['way', 'NOUN', 3, 'xcomp'],
  ], 'role'), [['subject', [[18, 23]]]]);
  assert.deepEqual(only('There were only three left.', [
    ['There', 'PRON', 2, 'expl'], ['were', 'VERB', 0, 'root'], ['only', 'ADV', 4, 'advmod'],
    ['three', 'NUM', 5, 'nsubj:pass'], ['left', 'VERB', 2, 'nsubj'],
  ], 'role'), [['subject', [[11, 21]]]]);
  assert.deepEqual(only("There's always tomorrow.", [
    ['There', 'PRON', 2, 'expl'], ["'s", 'VERB', 0, 'root'], ['always', 'ADV', 2, 'advmod'], ['tomorrow', 'NOUN', 2, 'obl:unmarked'],
  ], 'role'), [['subject', [[15, 23]]]]);
  assert.deepEqual(only('There she was.', [
    ['There', 'PRON', 3, 'expl'], ['she', 'PRON', 3, 'nsubj'], ['was', 'VERB', 0, 'root'],
  ], 'role'), [['subject', [[6, 9]]]]);
  assert.deepEqual(only('Who is there?', [
    ['Who', 'PRON', 2, 'nsubj'], ['is', 'VERB', 0, 'root'], ['there', 'PRON', 2, 'expl'],
  ], 'role'), [['subject', [[0, 3]]], ['complement', [[7, 12]]]]);
  assert.deepEqual(only("Who's she?", [
    ['Who', 'PRON', 2, 'nsubj'], ["'s", 'VERB', 0, 'root'], ['she', 'PRON', 2, 'nsubj'],
  ], 'role'), [['complement', [[0, 3]]], ['subject', [[6, 9]]]]);
  assert.deepEqual(only('Who the heck is she?', [
    ['Who', 'PRON', 0, 'root'], ['the', 'DET', 3, 'det'], ['heck', 'NOUN', 1, 'nsubj'],
    ['is', 'AUX', 1, 'cop'], ['she', 'PRON', 1, 'nsubj'],
  ], 'role'), [['complement', [[0, 12]]], ['subject', [[16, 19]]]]);
  assert.deepEqual(only('You are who you are.', [
    ['You', 'PRON', 3, 'nsubj:outer'], ['are', 'AUX', 3, 'cop'], ['who', 'PRON', 0, 'root'],
    ['you', 'PRON', 3, 'nsubj'], ['are', 'AUX', 3, 'cop'],
  ], 'role').filter(([name]) => name === 'subject'), [['subject', [[0, 3]]], ['subject', [[12, 15]]]]);
  assert.deepEqual(only('Where the heck is he?', [
    ['Where', 'ADV', 0, 'root'], ['the', 'DET', 3, 'det'], ['heck', 'NOUN', 1, 'nsubj'],
    ['is', 'AUX', 1, 'cop'], ['he', 'PRON', 1, 'nsubj'],
  ], 'role'), [['complement', [[0, 14]]], ['subject', [[18, 20]]]]);
  assert.deepEqual(only('There seems to be a leak.', [
    ['There', 'PRON', 2, 'expl'], ['seems', 'VERB', 0, 'root'], ['to', 'PART', 4, 'mark'],
    ['be', 'VERB', 2, 'xcomp'], ['a', 'DET', 6, 'det'], ['leak', 'NOUN', 4, 'nsubj'],
  ], 'role'), [['subject', [[18, 24]]]]);
  assert.deepEqual(only('There goes the ferry.', [
    ['There', 'PRON', 2, 'expl'], ['goes', 'VERB', 0, 'root'], ['the', 'DET', 4, 'det'], ['ferry', 'NOUN', 2, 'nsubj'],
  ], 'role'), [['subject', [[11, 20]]]]);
  // Who, whom, which and that of a clause that tells of the noun before them are relative pronouns. A question, a pointer, a
  // that that only joins, and a which that takes up a whole sentence are not.
  const relatives = (text, tree) => only(text, tree, 'also').map(([name, [[a, b]]]) => [name, text.slice(a, b)]);
  assert.deepEqual(relatives("It's the only one that cares.", [
    ['It', 'PRON', 5, 'nsubj'], ["'s", 'AUX', 5, 'cop'], ['the', 'DET', 5, 'det'], ['only', 'ADJ', 5, 'amod'], ['one', 'NOUN', 0, 'root'],
    ['that', 'PRON', 7, 'nsubj'], ['cares', 'VERB', 5, 'acl:relcl'],
  ]), [['relative-pronoun', 'that']]);
  assert.deepEqual(relatives('The house which he built is old.', [
    ['The', 'DET', 2, 'det'], ['house', 'NOUN', 7, 'nsubj'], ['which', 'PRON', 5, 'obj'], ['he', 'PRON', 5, 'nsubj'],
    ['built', 'VERB', 2, 'acl:relcl'], ['is', 'AUX', 7, 'cop'], ['old', 'ADJ', 0, 'root'],
  ]), [['relative-pronoun', 'which']]);
  assert.deepEqual(relatives('The man who lives here left.', [
    ['The', 'DET', 2, 'det'], ['man', 'NOUN', 6, 'nsubj'], ['who', 'PRON', 4, 'nsubj'], ['lives', 'VERB', 2, 'acl:relcl'],
    ['here', 'ADV', 4, 'advmod'], ['left', 'VERB', 0, 'root'],
  ]), [['relative-pronoun', 'who']]);
  assert.deepEqual(relatives('I know that he left.', [
    ['I', 'PRON', 2, 'nsubj'], ['know', 'VERB', 0, 'root'], ['that', 'SCONJ', 5, 'mark'], ['he', 'PRON', 5, 'nsubj'], ['left', 'VERB', 2, 'ccomp'],
  ]), []);
  assert.deepEqual(relatives('Who is that?', [
    ['Who', 'PRON', 0, 'root'], ['is', 'AUX', 1, 'cop'], ['that', 'PRON', 1, 'nsubj'],
  ]), []);
  assert.deepEqual(relatives('I know who did it.', [
    ['I', 'PRON', 2, 'nsubj'], ['know', 'VERB', 0, 'root'], ['who', 'PRON', 4, 'nsubj'], ['did', 'VERB', 2, 'ccomp'], ['it', 'PRON', 4, 'obj'],
  ]), []);
  assert.deepEqual(relatives("That's all that matters.", [
    ['That', 'PRON', 3, 'nsubj'], ["'s", 'AUX', 3, 'cop'], ['all', 'DET', 0, 'root'], ['that', 'PRON', 5, 'nsubj'], ['matters', 'VERB', 3, 'acl:relcl'],
  ]), [['relative-pronoun', 'that']]);
  assert.deepEqual(relatives('That which separates us is thin.', [
    ['That', 'PRON', 6, 'nsubj'], ['which', 'PRON', 3, 'nsubj'], ['separates', 'VERB', 1, 'acl:relcl'], ['us', 'PRON', 3, 'obj'], ['is', 'AUX', 6, 'cop'], ['thin', 'ADJ', 0, 'root'],
  ]), [['relative-pronoun', 'which']]);
  assert.deepEqual(relatives("All three girls That's right.", [
    ['All', 'DET', 3, 'det'], ['three', 'NUM', 3, 'nummod'], ['girls', 'NOUN', 0, 'root'], ['That', 'PRON', 6, 'nsubj'], ["'s", 'AUX', 6, 'cop'], ['right', 'ADJ', 3, 'acl:relcl'],
  ]), []);
  assert.deepEqual(relatives('You never tasted it, which is brave.', [
    ['You', 'PRON', 3, 'nsubj'], ['never', 'ADV', 3, 'advmod'], ['tasted', 'VERB', 0, 'root'], ['it', 'PRON', 3, 'obj'], ['which', 'PRON', 7, 'nsubj'], ['is', 'AUX', 7, 'cop'], ['brave', 'ADJ', 4, 'acl:relcl'],
  ]), []);
  assert.deepEqual(relatives('They won, which is great.', [
    ['They', 'PRON', 2, 'nsubj'], ['won', 'VERB', 0, 'root'], ['which', 'PRON', 5, 'nsubj'], ['is', 'AUX', 5, 'cop'], ['great', 'ADJ', 2, 'advcl:relcl'],
  ]), []);
  // What the verb before it wants is the object: I'd like to go. Not so where that verb has an object of its own, where it is
  // passive, or where it only seems, gets or has to.
  const wanted = (text, tree) => {
    const {items} = analyze(text, dictionary, {parse: [parse(text, tree)], mapDependencies});
    return ['role', 'also'].map(kind => items.filter(i => i.kind === kind && /^(?:object|to-infinitive)$/.test(i.label) && /^(?:not )?to /.test(text.slice(...i.ranges[0])))
      .map(({label, ranges: [[a, b]]}) => [label, text.slice(a, b)]));
  };
  assert.deepEqual(wanted("I'd like to go.", [
    ['I', 'PRON', 3, 'nsubj'], ["'d", 'AUX', 3, 'aux'], ['like', 'VERB', 0, 'root'], ['to', 'PART', 5, 'mark'], ['go', 'VERB', 3, 'xcomp'],
  ]), [[['object', 'to go']], [['to-infinitive', 'to go']]]);
  assert.deepEqual(wanted('He decided not to go.', [
    ['He', 'PRON', 2, 'nsubj'], ['decided', 'VERB', 0, 'root'], ['not', 'PART', 5, 'advmod'], ['to', 'PART', 5, 'mark'], ['go', 'VERB', 2, 'xcomp'],
  ]), [[['object', 'not to go']], [['to-infinitive', 'not to go']]]);
  assert.deepEqual(wanted('I refuse to be a slave.', [
    ['I', 'PRON', 2, 'nsubj'], ['refuse', 'VERB', 0, 'root'], ['to', 'PART', 6, 'mark'], ['be', 'AUX', 6, 'cop'], ['a', 'DET', 6, 'det'], ['slave', 'NOUN', 2, 'xcomp'],
  ]), [[['object', 'to be']], [['to-infinitive', 'to be']]]);
  for (const [text, tree] of [
    ['I am to be his heir.', [['I', 'PRON', 2, 'nsubj'], ['am', 'VERB', 0, 'root'], ['to', 'PART', 6, 'mark'], ['be', 'AUX', 6, 'cop'], ['his', 'PRON', 6, 'nmod:poss'], ['heir', 'NOUN', 2, 'xcomp']]],
    ['You supposed to go.', [['You', 'PRON', 2, 'nsubj'], ['supposed', 'VERB', 0, 'root'], ['to', 'PART', 4, 'mark'], ['go', 'VERB', 2, 'xcomp']]],
    ['I want him to go.', [['I', 'PRON', 2, 'nsubj'], ['want', 'VERB', 0, 'root'], ['him', 'PRON', 2, 'obj'], ['to', 'PART', 5, 'mark'], ['go', 'VERB', 2, 'xcomp']]],
    ['He was told to go.', [['He', 'PRON', 3, 'nsubj:pass'], ['was', 'AUX', 3, 'aux:pass'], ['told', 'VERB', 0, 'root'], ['to', 'PART', 5, 'mark'], ['go', 'VERB', 3, 'xcomp']]],
    ['It seems to work.', [['It', 'PRON', 2, 'nsubj'], ['seems', 'VERB', 0, 'root'], ['to', 'PART', 4, 'mark'], ['work', 'VERB', 2, 'xcomp']]],
    ['She stopped to rest.', [['She', 'PRON', 2, 'nsubj'], ['stopped', 'VERB', 0, 'root'], ['to', 'PART', 4, 'mark'], ['rest', 'VERB', 2, 'xcomp']]],
    ['They fought to live.', [['They', 'PRON', 2, 'nsubj'], ['fought', 'VERB', 0, 'root'], ['to', 'PART', 4, 'mark'], ['live', 'VERB', 2, 'xcomp']]],
    ['They went to see him.', [['They', 'PRON', 2, 'nsubj'], ['went', 'VERB', 0, 'root'], ['to', 'PART', 4, 'mark'], ['see', 'VERB', 2, 'advcl'], ['him', 'PRON', 4, 'obj']]],
  ]) assert.deepEqual(wanted(text, tree), [[], []], text);
  const guests = parse('I invited Nora, Omar.', [
    ['I', 'PRON', 2, 'nsubj'], ['invited', 'VERB', 0, 'root'], ['Nora', 'PROPN', 2, 'obj'],
    [',', 'PUNCT', 4, 'punct'], ['Omar', 'PROPN', 3, 'conj'],
  ]);
  assert.deepEqual(labels(analyze('Nora, Omar.', dictionary, {previousCue: 'I invited', parse: [guests], mapDependencies}), 'role'),
    [['object', [[0, 4]]]]);
  const address = parse('I said Coach, we won.', [
    ['I', 'PRON', 2, 'nsubj'], ['said', 'VERB', 0, 'root'], ['Coach', 'NOUN', 2, 'obj'],
    [',', 'PUNCT', 3, 'punct'], ['we', 'PRON', 6, 'nsubj'], ['won', 'VERB', 2, 'parataxis'],
  ]);
  assert.deepEqual(labels(analyze('Coach, we won.', dictionary, {previousCue: 'I said', parse: [address], mapDependencies}), 'role'),
    [['subject', [[7, 9]]]]);
  assert.deepEqual(only('I called Dad.', [
    ['I', 'PRON', 2, 'nsubj'], ['called', 'VERB', 0, 'root'], ['Dad', 'NOUN', 2, 'obj'],
  ], 'role'), [['subject', [[0, 1]]], ['object', [[9, 12]]]]);
  assert.equal(prepareUtterances('(door closes) We won.')[0].text, '              We won.');
  const question = [['Can', 'AUX', 3, 'aux'], ['we', 'PRON', 3, 'nsubj'], ['swim', 'VERB', 0, 'root']];
  assert.deepEqual(only('Can we swim?', question, 'chunk').filter(([label]) => label === 'verb'),
    [['verb', [[0, 3]]], ['verb', [[7, 11]]]]);
  assert.deepEqual(only('Can we swim?', question, 'form'), [['modal-infinitive', [[0, 3], [7, 11]]]]);
  assert.deepEqual(only('We gave it away.', [
    ['We', 'PRON', 2, 'nsubj'], ['gave', 'VERB', 0, 'root'], ['it', 'PRON', 2, 'obj'], ['away', 'ADP', 2, 'compound:prt'],
  ], 'form'), [['simple-past', [[3, 7]]]]);
  // The same spelling serves present, past and participle: only syntax tells them apart.
  const split = (subject, upos, more = []) => [[subject, upos, 2, 'nsubj'], ['split', 'VERB', 0, 'root'], ['it', 'PRON', 2, 'obj'], ...more];
  assert.deepEqual(only('She split it.', split('She', 'PRON'), 'form'), [['simple-past', [[4, 9]]]]);
  assert.deepEqual(only('They split it.', split('They', 'PRON'), 'form'), []);
  assert.deepEqual(only('They split it.', split('They', 'PRON'), 'chunk').filter(([label]) => label === 'verb'), [['verb', [[5, 10]]]]);
  assert.deepEqual(only('They split it yesterday.', split('They', 'PRON', [['yesterday', 'NOUN', 2, 'obl:unmarked']]), 'form'),
    [['simple-past', [[5, 10]]]]);
  assert.deepEqual(only('They took it and split it.', [
    ['They', 'PRON', 2, 'nsubj'], ['took', 'VERB', 0, 'root'], ['it', 'PRON', 2, 'obj'],
    ['and', 'CCONJ', 5, 'cc'], ['split', 'VERB', 2, 'conj'], ['it', 'PRON', 5, 'obj'],
  ], 'form'), [['simple-past', [[5, 9]]], ['simple-past', [[17, 22]]]]);
  const wound = subject => [[subject, 'PRON', 2, 'nsubj'], ['wound', 'VERB', 0, 'root'], ['it', 'PRON', 2, 'obj']];
  assert.deepEqual(only('She wound it.', wound('She'), 'form'), [['simple-past', [[4, 9]]]]);
  assert.deepEqual(only('They wound it.', wound('They'), 'form'), []);
  for (const verb of ['overcome', 'split', 'outrun']) assert.deepEqual(only(`He has ${verb} them.`, [
    ['He', 'PRON', 3, 'nsubj'], ['has', 'AUX', 3, 'aux'], [verb, 'VERB', 0, 'root'], ['them', 'PRON', 3, 'obj'],
  ], 'form'), [['present-perfect', [[3, 7 + verb.length]]]]);
  assert.deepEqual(only('It was split.', [
    ['It', 'PRON', 3, 'nsubj:pass'], ['was', 'AUX', 3, 'aux:pass'], ['split', 'VERB', 0, 'root'],
  ], 'form'), [['passive-past', [[3, 12]]]]);
  assert.deepEqual(only("Mum's shed it.", [
    ['Mum', 'NOUN', 3, 'nsubj'], ["'s", 'PART', 3, 'aux'], ['shed', 'VERB', 0, 'root'], ['it', 'PRON', 3, 'obj'],
  ], 'form'), [['present-perfect', [[3, 10]]]]);
  // A clitic the parser left as punctuation is still the verb that Compromise reads.
  assert.deepEqual(only("What's happened?", [
    ['What', 'PRON', 3, 'nsubj'], ["'s", 'PUNCT', 3, 'punct'], ['happened', 'VERB', 0, 'root'], ['?', 'PUNCT', 3, 'punct'],
  ], 'form'), [['present-perfect', [[4, 15]]]]);
  const loose = [['Here', 'ADV', 0, 'root'], ["'s", 'PUNCT', 1, 'punct'], ['your', 'PRON', 4, 'nmod:poss'], ['coat', 'NOUN', 1, 'nsubj']];
  assert.deepEqual(only("Here's your coat.", loose, 'chunk').filter(([label]) => label === 'verb'), [['verb', [[4, 6]]]]);
  assert.deepEqual(only("Here's your coat.", loose, 'form'), [['simple-present', [[4, 6]]]]);
  assert.deepEqual(only("This is Mum's coat.", [
    ['This', 'PRON', 5, 'nsubj'], ['is', 'AUX', 5, 'cop'], ['Mum', 'NOUN', 5, 'nmod:poss'], ["'s", 'PUNCT', 3, 'punct'], ['coat', 'NOUN', 0, 'root'],
  ], 'form'), [['simple-present', [[5, 7]]]]);
  // 's is has or is, 'd would or had, and the subject decides what a bare past form is.
  assert.deepEqual(only("She's quit.", [['She', 'PRON', 3, 'nsubj'], ["'s", 'AUX', 3, 'aux'], ['quit', 'VERB', 0, 'root']], 'form'),
    [['present-perfect', [[3, 10]]]]);
  assert.deepEqual(only("The shop's shut.", [['The', 'DET', 2, 'det'], ['shop', 'NOUN', 4, 'nsubj'], ["'s", 'AUX', 4, 'aux'], ['shut', 'VERB', 0, 'root']], 'form'),
    [['passive-present', [[8, 15]]]]);
  assert.deepEqual(only("It's made of wood.", [['It', 'PRON', 3, 'nsubj:pass'], ["'s", 'AUX', 3, 'aux:pass'], ['made', 'VERB', 0, 'root'],
    ['of', 'ADP', 5, 'case'], ['wood', 'NOUN', 3, 'obl']], 'form'), [['passive-present', [[2, 9]]]]);
  assert.deepEqual(only("You'd love this place.", [['You', 'PRON', 3, 'nsubj'], ["'d", 'AUX', 3, 'aux'], ['love', 'VERB', 0, 'root'],
    ['this', 'DET', 5, 'det'], ['place', 'NOUN', 3, 'obj']], 'form'), [['modal-infinitive', [[3, 10]]]]);
  assert.deepEqual(only("He'd seen it.", [['He', 'PRON', 3, 'nsubj'], ["'d", 'AUX', 3, 'aux'], ['seen', 'VERB', 0, 'root'], ['it', 'PRON', 3, 'obj']], 'form'),
    [['past-perfect', [[2, 9]]]]);
  assert.deepEqual(only('Someone cut the wire.', [['Someone', 'PRON', 2, 'nsubj'], ['cut', 'VERB', 0, 'root'], ['the', 'DET', 4, 'det'], ['wire', 'NOUN', 2, 'obj']], 'form'),
    [['simple-past', [[8, 11]]]]);
  assert.deepEqual(only('A pirate buried treasure.', [['A', 'DET', 2, 'det'], ['pirate', 'NOUN', 0, 'root'], ['buried', 'VERB', 2, 'acl'], ['treasure', 'NOUN', 3, 'obj']], 'form'),
    [['simple-past', [[9, 15]]]]);
  // Quit takes no passive and hurt does; put before a phrase can be either.
  const clipped = (verb, more = []) => [['He', 'PRON', 3, 'nsubj'], ["'s", 'AUX', 3, 'aux'], [verb, 'VERB', 0, 'root'], ...more];
  assert.deepEqual(only("He's hurt.", clipped('hurt'), 'form'), [['passive-present', [[2, 9]]]]);
  assert.deepEqual(only("He's put on weight.", clipped('put', [['on', 'ADP', 5, 'case'], ['weight', 'NOUN', 3, 'obl']]), 'form'), []);
  assert.deepEqual(only("I'd been waiting.", [['I', 'PRON', 4, 'nsubj'], ["'d", 'AUX', 4, 'aux'], ['been', 'AUX', 4, 'aux'], ['waiting', 'VERB', 0, 'root']], 'form'),
    [['past-perfect-progressive', [[1, 16]]]]);
  assert.deepEqual(only("That's been leaking.", [['That', 'PRON', 4, 'nsubj'], ["'s", 'AUX', 4, 'aux'], ['been', 'AUX', 4, 'aux'], ['leaking', 'VERB', 0, 'root']], 'form'),
    [['present-perfect-progressive', [[4, 19]]]]);
  // Paid is what others do to a debt, eaten what somebody does, and nobody has born anybody.
  const been = (text, noun, verb) => only(text, [['The', 'DET', 2, 'det'], [noun, 'NOUN', 4, 'nsubj'], ["'s", 'AUX', 4, 'aux'], [verb, 'VERB', 0, 'root']], 'form');
  assert.deepEqual(been("The debt's paid.", 'debt', 'paid'), []);
  assert.deepEqual(been("The queen's arrested.", 'queen', 'arrested'), []);
  assert.deepEqual(been("The heir's born.", 'heir', 'born'), [['passive-present', [[8, 15]]]]);
  assert.deepEqual(been("The queen's eaten.", 'queen', 'eaten'), [['present-perfect', [[9, 17]]]]);
  assert.deepEqual(been("The price's changed.", 'price', 'changed'), [['present-perfect', [[9, 19]]]]);
  // A 'd without a verb behind it is had if it has an object, and stays open where the sentence breaks off.
  assert.deepEqual(only("They'd no choice.", [['They', 'PRON', 2, 'nsubj'], ["'d", 'VERB', 0, 'root'], ['no', 'DET', 4, 'det'], ['choice', 'NOUN', 2, 'obj']], 'form'), [['simple-past', [[4, 6]]]]);
  assert.deepEqual(only("They'd! No!", [['They', 'PRON', 2, 'nsubj'], ["'d", 'AUX', 0, 'root'], ['!', 'PUNCT', 2, 'punct'], ['No', 'INTJ', 2, 'discourse'], ['!', 'PUNCT', 2, 'punct']], 'form'), []);
  assert.deepEqual(only("How'd she like it?", [['How', 'ADV', 4, 'advmod'], ["'d", 'AUX', 4, 'aux'], ['she', 'PRON', 4, 'nsubj'], ['like', 'VERB', 0, 'root'], ['it', 'PRON', 4, 'obj'], ['?', 'PUNCT', 4, 'punct']], 'form'), []);
  // An adverb opens a command unless the verb is a wish, and a command goes on behind and and or.
  const order = (text, rows) => only(text, rows, 'form').map(([name]) => name);
  assert.deepEqual(order('Just need a nap.', [['Just', 'ADV', 2, 'advmod'], ['need', 'VERB', 0, 'root'], ['a', 'DET', 4, 'det'], ['nap', 'NOUN', 2, 'obj'], ['.', 'PUNCT', 2, 'punct']]), ['simple-present']);
  assert.deepEqual(order('Just lift the lid.', [['Just', 'ADV', 2, 'advmod'], ['lift', 'VERB', 0, 'root'], ['the', 'DET', 4, 'det'], ['lid', 'NOUN', 2, 'obj'], ['.', 'PUNCT', 2, 'punct']]), ['imperative']);
  assert.deepEqual(order('Just be patient.', [['Just', 'ADV', 3, 'advmod'], ['be', 'AUX', 3, 'cop'], ['patient', 'ADJ', 0, 'root'], ['.', 'PUNCT', 3, 'punct']]), ['imperative']);
  assert.deepEqual(order("Just don't spill it.", [['Just', 'ADV', 4, 'advmod'], ['do', 'AUX', 4, 'aux'], ["n't", 'PART', 4, 'advmod'], ['spill', 'VERB', 0, 'root'], ['it', 'PRON', 4, 'obj'], ['.', 'PUNCT', 4, 'punct']]), ['imperative']);
  assert.deepEqual(order('Fold it or drop it.', [['Fold', 'VERB', 0, 'root'], ['it', 'PRON', 1, 'obj'], ['or', 'CCONJ', 4, 'cc'], ['drop', 'VERB', 1, 'conj'], ['it', 'PRON', 4, 'obj']]), ['imperative', 'imperative']);
  assert.deepEqual(order('We cook and wash.', [['We', 'PRON', 2, 'nsubj'], ['cook', 'VERB', 0, 'root'], ['and', 'CCONJ', 4, 'cc'], ['wash', 'VERB', 2, 'conj']]), ['simple-present', 'simple-present']);
  const everybody = (verb, more) => [['Everybody', 'PRON', 2, 'nsubj'], [verb, 'VERB', 0, 'root'], ...more];
  assert.deepEqual(only('Everybody put your hands up!', everybody('put', [['your', 'PRON', 4, 'nmod:poss'], ['hands', 'NOUN', 2, 'obj'], ['up', 'ADP', 2, 'compound:prt'], ['!', 'PUNCT', 2, 'punct']]), 'form'), []);
  assert.deepEqual(only('Everybody get down!', everybody('get', [['down', 'ADV', 2, 'advmod'], ['!', 'PUNCT', 2, 'punct']]), 'form'), [['imperative', [[10, 18]]]]);
  assert.deepEqual(only('Everybody quit.', everybody('quit', [['.', 'PUNCT', 2, 'punct']]), 'form'), [['simple-past', [[10, 14]]]]);
  assert.deepEqual(only("We'd better be going.", [['We', 'PRON', 5, 'nsubj'], ["'d", 'AUX', 5, 'aux'], ['better', 'ADV', 5, 'advmod'], ['be', 'AUX', 5, 'aux'], ['going', 'VERB', 0, 'root']], 'form'),
    [['modal-progressive', [[2, 20]]]]);
  assert.deepEqual(only('When was the last time you heard it?', [['When', 'ADV', 0, 'root'], ['was', 'AUX', 1, 'cop'], ['the', 'DET', 5, 'det'], ['last', 'ADJ', 5, 'amod'],
    ['time', 'NOUN', 1, 'nsubj'], ['you', 'PRON', 7, 'nsubj'], ['heard', 'VERB', 5, 'acl:relcl'], ['it', 'PRON', 7, 'obj']], 'form'), [['simple-past', [[5, 8]]], ['simple-past', [[27, 32]]]]);
  // The name, the phrase and the slashes agree on where a verb begins and ends. An adverb right before a word of it belongs to it.
  const agree = (text, tree, ...expected) => {
    const {items} = analyze(text, dictionary, {parse: [parse(text, tree)], mapDependencies});
    const pick = kind => items.filter(item => item.kind === kind).flatMap(({label, ranges}) => ranges.map(([a, b]) => [label, text.slice(a, b)]));
    const cuts = items.filter(item => item.kind === 'boundary').map(({ranges: [[at]]}) => at).sort((a, b) => b - a);
    const [slashed, ...names] = expected;
    assert.equal(cuts.reduce((s, at) => s.slice(0, at) + '/ ' + s.slice(at), text), slashed);
    assert.deepEqual([...pick('form'), ...pick('role')], names, text);
  };
  agree("I'm not selling it.", [['I', 'PRON', 4, 'nsubj'], ["'m", 'AUX', 4, 'aux'], ['not', 'PART', 4, 'advmod'], ['selling', 'VERB', 0, 'root'], ['it', 'PRON', 4, 'obj']],
    "I'm not selling / it.", ['present-progressive', "'m not selling"], ['subject', 'I'], ['object', 'it']);
  agree('You might just win.', [['You', 'PRON', 4, 'nsubj'], ['might', 'AUX', 4, 'aux'], ['just', 'ADV', 4, 'advmod'], ['win', 'VERB', 0, 'root']],
    'You / might just win.', ['modal-infinitive', 'might just win'], ['subject', 'You']);
  agree('It rarely snows.', [['It', 'PRON', 3, 'nsubj'], ['rarely', 'ADV', 3, 'advmod'], ['snows', 'VERB', 0, 'root']],
    'It / rarely snows.', ['simple-present', 'rarely snows'], ['subject', 'It']);
  agree('How long is it?', [['How', 'ADV', 2, 'advmod'], ['long', 'ADV', 3, 'advmod'], ['is', 'VERB', 0, 'root'], ['it', 'PRON', 3, 'nsubj'], ['?', 'PUNCT', 3, 'punct']],
    'How long / is / it?', ['simple-present', 'is'], ['subject', 'it']);
  // A verb by its place has a tense, although Compromise knows a noun. What somebody is made to do has none.
  agree('The villagers fear the king.', [['The', 'DET', 2, 'det'], ['villagers', 'NOUN', 3, 'nsubj'], ['fear', 'VERB', 0, 'root'], ['the', 'DET', 5, 'det'], ['king', 'NOUN', 3, 'obj'], ['.', 'PUNCT', 3, 'punct']],
    'The villagers / fear / the king.', ['simple-present', 'fear'], ['subject', 'The villagers'], ['object', 'the king']);
  agree('They made her wait outside.', [['They', 'PRON', 2, 'nsubj'], ['made', 'VERB', 0, 'root'], ['her', 'PRON', 2, 'obj'], ['wait', 'VERB', 2, 'xcomp'], ['outside', 'ADV', 4, 'advmod'], ['.', 'PUNCT', 2, 'punct']],
    'They / made / her / wait / outside.', ['simple-past', 'made'], ['bare-infinitive', 'wait'], ['subject', 'They'], ['object', 'her']);
  agree("He vanished before they'd even cut the rope.", [['He', 'PRON', 2, 'nsubj'], ['vanished', 'VERB', 0, 'root'], ['before', 'SCONJ', 7, 'mark'], ['they', 'PRON', 7, 'nsubj'], ["'d", 'AUX', 7, 'aux'], ['even', 'ADV', 7, 'advmod'], ['cut', 'VERB', 2, 'advcl'], ['the', 'DET', 9, 'det'], ['rope', 'NOUN', 7, 'obj'], ['.', 'PUNCT', 2, 'punct']],
    "He / vanished / before / they'd even cut / the rope.", ['simple-past', 'vanished'], ['past-perfect', "'d even cut"], ['subject', 'He'], ['subject', 'they'], ['object', 'the rope']);
  agree("He'd let me go.", [['He', 'PRON', 3, 'nsubj'], ["'d", 'AUX', 3, 'aux'], ['let', 'VERB', 0, 'root'], ['me', 'PRON', 3, 'obj'], ['go', 'VERB', 3, 'xcomp'], ['.', 'PUNCT', 3, 'punct']],
    "He'd let / me / go.", ['bare-infinitive', 'go'], ['subject', 'He'], ['object', 'me']);
  // A question has one verb, however long its subject is. Its subject can have a verb of its own.
  agree('Has the lock on the back gate been changed?', [['Has', 'AUX', 9, 'aux'], ['the', 'DET', 3, 'det'], ['lock', 'NOUN', 9, 'nsubj:pass'], ['on', 'ADP', 7, 'case'], ['the', 'DET', 7, 'det'], ['back', 'NOUN', 7, 'compound'], ['gate', 'NOUN', 3, 'nmod'], ['been', 'AUX', 9, 'aux:pass'], ['changed', 'VERB', 0, 'root'], ['?', 'PUNCT', 9, 'punct']],
    'Has / the lock / on the back gate / been changed?', ['passive-present-perfect', 'Has'], ['passive-present-perfect', 'been changed'], ['subject', 'the lock']);
  agree('Does the woman who runs this place know your name?', [['Does', 'AUX', 8, 'aux'], ['the', 'DET', 3, 'det'], ['woman', 'NOUN', 8, 'nsubj'], ['who', 'PRON', 5, 'nsubj'], ['runs', 'VERB', 3, 'acl:relcl'], ['this', 'DET', 7, 'det'], ['place', 'NOUN', 5, 'obj'], ['know', 'VERB', 0, 'root'], ['your', 'PRON', 10, 'nmod:poss'], ['name', 'NOUN', 8, 'obj'], ['?', 'PUNCT', 8, 'punct']],
    'Does / the woman / who / runs / this place / know / your name?', ['simple-present', 'Does'], ['simple-present', 'know'], ['simple-present', 'runs'], ['subject', 'the woman'], ['subject', 'who'], ['object', 'this place'], ['object', 'your name']);
  agree("Isn't the man with the beard following us?", [['Is', 'AUX', 8, 'aux'], ["n't", 'PART', 8, 'advmod'], ['the', 'DET', 4, 'det'], ['man', 'NOUN', 8, 'nsubj'], ['with', 'ADP', 7, 'case'], ['the', 'DET', 7, 'det'], ['beard', 'NOUN', 4, 'nmod'], ['following', 'VERB', 0, 'root'], ['us', 'PRON', 8, 'obj'], ['?', 'PUNCT', 8, 'punct']],
    "Isn't / the man / with the beard / following / us?", ['present-progressive', "Isn't"], ['present-progressive', 'following'], ['subject', 'the man'], ['object', 'us']);
  agree('Are you sure he left?', [['Are', 'AUX', 3, 'cop'], ['you', 'PRON', 3, 'nsubj'], ['sure', 'ADJ', 0, 'root'], ['he', 'PRON', 5, 'nsubj'], ['left', 'VERB', 3, 'ccomp'], ['?', 'PUNCT', 3, 'punct']],
    'Are / you / sure / he / left?', ['simple-present', 'Are'], ['simple-past', 'left'], ['subject', 'you'], ['complement', 'sure'], ['subject', 'he']);
  agree('Does the car you bought run well?', [['Does', 'AUX', 6, 'aux'], ['the', 'DET', 3, 'det'], ['car', 'NOUN', 6, 'nsubj'], ['you', 'PRON', 5, 'nsubj'], ['bought', 'VERB', 3, 'acl:relcl'], ['run', 'VERB', 0, 'root'], ['well', 'ADV', 6, 'advmod'], ['?', 'PUNCT', 6, 'punct']],
    'Does / the car / you / bought / run / well?', ['simple-present', 'Does'], ['simple-present', 'run'], ['simple-past', 'bought'], ['subject', 'the car'], ['subject', 'you']);
  agree('Have any of you met the king?', [['Have', 'AUX', 5, 'aux'], ['any', 'DET', 5, 'nsubj'], ['of', 'ADP', 4, 'case'], ['you', 'PRON', 2, 'nmod'], ['met', 'VERB', 0, 'root'], ['the', 'DET', 7, 'det'], ['king', 'NOUN', 5, 'obj'], ['?', 'PUNCT', 5, 'punct']],
    'Have / any of you / met / the king?', ['present-perfect', 'Have'], ['present-perfect', 'met'], ['subject', 'any of you'], ['object', 'the king']);
  // Have to and be going to leave the passive as it is. Tired is no passive there either.
  agree('The roof has to be fixed before winter.', [['The', 'DET', 2, 'det'], ['roof', 'NOUN', 3, 'nsubj'], ['has', 'VERB', 0, 'root'], ['to', 'PART', 6, 'mark'], ['be', 'AUX', 6, 'aux:pass'], ['fixed', 'VERB', 3, 'xcomp'], ['before', 'ADP', 8, 'case'], ['winter', 'NOUN', 6, 'obl'], ['.', 'PUNCT', 3, 'punct']],
    'The roof / has to be fixed / before winter.', ['passive-modal', 'has to be fixed'], ['subject', 'The roof']);
  agree('Are the guests going to be fed?', [['Are', 'AUX', 4, 'aux'], ['the', 'DET', 3, 'det'], ['guests', 'NOUN', 4, 'nsubj'], ['going', 'VERB', 0, 'root'], ['to', 'PART', 7, 'mark'], ['be', 'AUX', 7, 'aux:pass'], ['fed', 'VERB', 4, 'xcomp'], ['?', 'PUNCT', 4, 'punct']],
    'Are / the guests / going to be fed?', ['passive-future', 'Are'], ['passive-future', 'going to be fed'], ['subject', 'the guests']);
  agree("She's going to be tired tomorrow.", [['She', 'PRON', 3, 'nsubj'], ["'s", 'AUX', 3, 'aux'], ['going', 'VERB', 0, 'root'], ['to', 'PART', 6, 'mark'], ['be', 'AUX', 6, 'cop'], ['tired', 'ADJ', 3, 'xcomp'], ['tomorrow', 'NOUN', 6, 'obl:unmarked'], ['.', 'PUNCT', 3, 'punct']],
    "She's going to be / tired / tomorrow.", ['simple-future', "'s going to be"], ['subject', 'She'], ['complement', 'tired']);
  // A participle behind an object or a noun says what is done to it, wherever its own clause ends.
  agree('Get this man arrested.', [['Get', 'VERB', 0, 'root'], ['this', 'DET', 3, 'det'], ['man', 'NOUN', 1, 'obj'], ['arrested', 'VERB', 1, 'xcomp'], ['.', 'PUNCT', 1, 'punct']],
    'Get / this man / arrested.', ['imperative', 'Get'], ['participle', 'arrested'], ['object', 'this man']);
  agree('There was a ring locked away in the safe.', [['There', 'PRON', 2, 'expl'], ['was', 'VERB', 0, 'root'], ['a', 'DET', 4, 'det'], ['ring', 'NOUN', 2, 'nsubj'], ['locked', 'VERB', 4, 'acl'], ['away', 'ADV', 5, 'advmod'], ['in', 'ADP', 9, 'case'], ['the', 'DET', 9, 'det'], ['safe', 'ADJ', 5, 'obl'], ['.', 'PUNCT', 2, 'punct']],
    'There / was / a ring / locked away / in the safe.', ['simple-past', 'was'], ['participle', 'locked away'], ['subject', 'a ring']);
  agree('I had the letter you wrote translated.', [['I', 'PRON', 2, 'nsubj'], ['had', 'VERB', 0, 'root'], ['the', 'DET', 4, 'det'], ['letter', 'NOUN', 2, 'obj'], ['you', 'PRON', 6, 'nsubj'], ['wrote', 'VERB', 4, 'acl:relcl'], ['translated', 'VERB', 6, 'advcl'], ['.', 'PUNCT', 2, 'punct']],
    'I / had / the letter / you / wrote / translated.', ['simple-past', 'had'], ['simple-past', 'wrote'], ['participle', 'translated'], ['subject', 'I'], ['object', 'the letter'], ['subject', 'you']);
  agree('He made me cut the grass.', [['He', 'PRON', 2, 'nsubj'], ['made', 'VERB', 0, 'root'], ['me', 'PRON', 2, 'obj'], ['cut', 'VERB', 2, 'xcomp'], ['the', 'DET', 6, 'det'], ['grass', 'NOUN', 4, 'obj'], ['.', 'PUNCT', 2, 'punct']],
    'He / made / me / cut / the grass.', ['simple-past', 'made'], ['bare-infinitive', 'cut'], ['subject', 'He'], ['object', 'me'], ['object', 'the grass']);
  // An -ing in the place of the subject names what is done. Set apart from a subject it tells how.
  agree('Crossing the river at night is dangerous.', [['Crossing', 'VERB', 7, 'csubj'], ['the', 'DET', 3, 'det'], ['river', 'NOUN', 1, 'obj'], ['at', 'ADP', 5, 'case'], ['night', 'NOUN', 1, 'obl'], ['is', 'AUX', 7, 'cop'], ['dangerous', 'ADJ', 0, 'root'], ['.', 'PUNCT', 7, 'punct']],
    'Crossing / the river / at night / is / dangerous.', ['gerund-phrase', 'Crossing'], ['simple-present', 'is'], ['object', 'the river'], ['complement', 'dangerous']);
  agree('Climbing the hill, he fell.', [['Climbing', 'VERB', 6, 'advcl'], ['the', 'DET', 3, 'det'], ['hill', 'NOUN', 1, 'obj'], [',', 'PUNCT', 1, 'punct'], ['he', 'PRON', 6, 'nsubj'], ['fell', 'VERB', 0, 'root'], ['.', 'PUNCT', 6, 'punct']],
    'Climbing / the hill, / he / fell.', ['participle', 'Climbing'], ['simple-past', 'fell'], ['object', 'the hill'], ['subject', 'he']);
  // What is the object of the clause that it opens, or its subject.
  agree('What I want is peace.', [['What', 'PRON', 5, 'nsubj'], ['I', 'PRON', 3, 'nsubj'], ['want', 'VERB', 1, 'acl:relcl'], ['is', 'AUX', 5, 'cop'], ['peace', 'NOUN', 0, 'root'], ['.', 'PUNCT', 5, 'punct']],
    'What / I / want / is / peace.', ['simple-present', 'want'], ['simple-present', 'is'], ['object', 'What'], ['subject', 'I'], ['complement', 'peace']);
  agree('What happened was awful.', [['What', 'PRON', 4, 'nsubj'], ['happened', 'VERB', 1, 'acl:relcl'], ['was', 'AUX', 4, 'cop'], ['awful', 'ADJ', 0, 'root'], ['.', 'PUNCT', 4, 'punct']],
    'What / happened / was / awful.', ['simple-past', 'happened'], ['simple-past', 'was'], ['subject', 'What'], ['complement', 'awful']);
  // Gotta and have got to are have to. Got to see is not.
  agree('You gotta be kidding me.', [['You', 'PRON', 4, 'nsubj'], ['gotta', 'AUX', 4, 'aux'], ['be', 'AUX', 4, 'aux'], ['kidding', 'VERB', 0, 'root'], ['me', 'PRON', 4, 'obj'], ['.', 'PUNCT', 4, 'punct']],
    'You / gotta be kidding / me.', ['modal-progressive', 'gotta be kidding'], ['subject', 'You'], ['object', 'me']);
  agree("He's got to tell her the truth.", [['He', 'PRON', 3, 'nsubj'], ["'s", 'AUX', 3, 'aux'], ['got', 'VERB', 0, 'root'], ['to', 'PART', 5, 'mark'], ['tell', 'VERB', 3, 'xcomp'], ['her', 'PRON', 5, 'iobj'], ['the', 'DET', 8, 'det'], ['truth', 'NOUN', 5, 'obj'], ['.', 'PUNCT', 3, 'punct']],
    "He's got to tell / her / the truth.", ['modal-infinitive', "'s got to tell"], ['subject', 'He'], ['indirect-object', 'her'], ['object', 'the truth']);
  agree('She got to see the king.', [['She', 'PRON', 2, 'nsubj'], ['got', 'VERB', 0, 'root'], ['to', 'PART', 4, 'mark'], ['see', 'VERB', 2, 'xcomp'], ['the', 'DET', 6, 'det'], ['king', 'NOUN', 4, 'obj'], ['.', 'PUNCT', 2, 'punct']],
    'She / got / to see / the king.', ['simple-past', 'got'], ['to-infinitive', 'to see'], ['subject', 'She'], ['object', 'the king']);
  // Wanna is want to, and what one wants is a verb of its own.
  agree('I wanna see the ocean.', [['I', 'PRON', 3, 'nsubj'], ['wanna', 'AUX', 3, 'aux'], ['see', 'VERB', 0, 'root'], ['the', 'DET', 5, 'det'], ['ocean', 'NOUN', 3, 'obj'], ['.', 'PUNCT', 3, 'punct']],
    'I / wanna / see / the ocean.', ['simple-present', 'wanna'], ['bare-infinitive', 'see'], ['subject', 'I'], ['object', 'the ocean']);
  agree('What do you wanna cook?', [['What', 'PRON', 5, 'obj'], ['do', 'AUX', 5, 'aux'], ['you', 'PRON', 5, 'nsubj'], ['wanna', 'AUX', 5, 'aux'], ['cook', 'VERB', 0, 'root'], ['?', 'PUNCT', 5, 'punct']],
    'What / do / you / wanna / cook?', ['simple-present', 'do'], ['simple-present', 'wanna'], ['bare-infinitive', 'cook'], ['object', 'What'], ['subject', 'you']);
  agree('Just wanna sleep.', [['Just', 'ADV', 3, 'advmod'], ['wanna', 'AUX', 3, 'discourse'], ['sleep', 'VERB', 0, 'root'], ['.', 'PUNCT', 3, 'punct']],
    'Just wanna / sleep.', ['simple-present', 'Just wanna'], ['bare-infinitive', 'sleep']);
  agree('It makes me wanna sing.', [['It', 'PRON', 2, 'expl'], ['makes', 'VERB', 0, 'root'], ['me', 'PRON', 2, 'obj'], ['wanna', 'AUX', 5, 'aux'], ['sing', 'VERB', 2, 'xcomp'], ['.', 'PUNCT', 2, 'punct']],
    'It / makes / me / wanna / sing.', ['simple-present', 'makes'], ['bare-infinitive', 'wanna'], ['bare-infinitive', 'sing'], ['subject', 'It'], ['object', 'me']);
  // How many they are belongs to the pronoun, and leaves the verb whole.
  agree('Are you two leaving?', [['Are', 'AUX', 4, 'aux'], ['you', 'PRON', 4, 'nsubj'], ['two', 'NUM', 4, 'nsubj'], ['leaving', 'VERB', 0, 'root'], ['?', 'PUNCT', 4, 'punct']],
    'Are / you two / leaving?', ['present-progressive', 'Are'], ['present-progressive', 'leaving'], ['subject', 'you two']);
  agree('You two snore.', [['You', 'PRON', 3, 'nsubj'], ['two', 'NUM', 1, 'nmod:unmarked'], ['snore', 'VERB', 0, 'root'], ['.', 'PUNCT', 3, 'punct']],
    'You two / snore.', ['simple-present', 'snore'], ['subject', 'You two']);
  // With nobody else to do it or to be there, what is asked for is the subject.
  agree("What's chewing the rope?", [['What', 'PRON', 3, 'obj'], ["'s", 'AUX', 3, 'aux'], ['chewing', 'VERB', 0, 'root'], ['the', 'DET', 5, 'det'], ['rope', 'NOUN', 3, 'obj'], ['?', 'PUNCT', 3, 'punct']],
    "What's chewing / the rope?", ['present-progressive', "'s chewing"], ['subject', 'What'], ['object', 'the rope']);
  agree("What's in the crate?", [['What', 'PRON', 0, 'root'], ["'s", 'AUX', 1, 'cop'], ['in', 'ADP', 5, 'case'], ['the', 'DET', 5, 'det'], ['crate', 'NOUN', 2, 'obl'], ['?', 'PUNCT', 1, 'punct']],
    "What's / in the crate?", ['simple-present', "'s"], ['subject', 'What']);
  agree('What is Nora carving?', [['What', 'PRON', 0, 'root'], ['is', 'AUX', 1, 'cop'], ['Nora', 'PROPN', 4, 'compound'], ['carving', 'NOUN', 1, 'nsubj'], ['?', 'PUNCT', 1, 'punct']],
    'What / is / Nora / carving?', ['present-progressive', 'is'], ['present-progressive', 'carving'], ['object', 'What'], ['subject', 'Nora']);
  // With be left out, whoever does it and the -ing make a sentence. What goes on from the last line may be anything.
  agree('You baking again?', [['You', 'PRON', 2, 'nsubj'], ['baking', 'VERB', 0, 'root'], ['again', 'ADV', 2, 'advmod'], ['?', 'PUNCT', 2, 'punct']],
    'You / baking / again?', ['participle', 'baking'], ['subject', 'You']);
  agree('no trouble sleeping.', [['no', 'DET', 2, 'det'], ['trouble', 'NOUN', 3, 'nsubj'], ['sleeping', 'VERB', 0, 'root'], ['.', 'PUNCT', 3, 'punct']], 'no trouble sleeping.', ['participle', 'sleeping']);
  // Whatever is left out, a verb makes a sentence, and the tree tells which word is one. Compromise knows trouble as a verb.
  agree('Hiding from the landlord?', [['Hiding', 'VERB', 0, 'root'], ['from', 'ADP', 4, 'case'], ['the', 'DET', 4, 'det'], ['landlord', 'NOUN', 1, 'obl'], ['?', 'PUNCT', 1, 'punct']],
    'Hiding / from the landlord?', ['participle', 'Hiding']);
  agree('Ready to sail?', [['Ready', 'ADJ', 0, 'root'], ['to', 'PART', 3, 'mark'], ['sail', 'VERB', 1, 'xcomp'], ['?', 'PUNCT', 1, 'punct']],
    'Ready / to sail?', ['to-infinitive', 'to sail'], ['complement', 'Ready']);
  agree('Nobody guarding the bridge?', [['Nobody', 'PRON', 0, 'root'], ['guarding', 'VERB', 1, 'acl'], ['the', 'DET', 4, 'det'], ['bridge', 'NOUN', 2, 'obj'], ['?', 'PUNCT', 2, 'punct']],
    'Nobody / guarding / the bridge?', ['participle', 'guarding'], ['subject', 'Nobody'], ['object', 'the bridge']);
  agree('Trouble at the quarry, Constable?', [['Trouble', 'NOUN', 0, 'root'], ['at', 'ADP', 4, 'case'], ['the', 'DET', 4, 'det'], ['quarry', 'NOUN', 1, 'nmod'], [',', 'PUNCT', 6, 'punct'], ['Constable', 'NOUN', 1, 'vocative'], ['?', 'PUNCT', 1, 'punct']],
    'Trouble at the quarry, Constable?');
  for (const [text, tree] of [
    ['Well rowed, Captain.', [['Well', 'INTJ', 2, 'discourse'], ['rowed', 'VERB', 0, 'root'], [',', 'PUNCT', 4, 'punct'], ['Captain', 'NOUN', 2, 'conj'], ['.', 'PUNCT', 2, 'punct']]],
    ['Nice going.', [['Nice', 'ADJ', 2, 'compound'], ['going', 'VERB', 0, 'root'], ['.', 'PUNCT', 2, 'punct']]],
    ['Leaping lizards!', [['Leaping', 'VERB', 0, 'root'], ['lizards', 'NOUN', 1, 'obj'], ['!', 'PUNCT', 1, 'punct']]],
  ]) assert.deepEqual(labels(analyze(text, dictionary, {parse: [parse(text, tree)], mapDependencies}), 'chunk'), [], text);
  // We gathered the + Ropes.: a capital begins anew, unless it is that of a name.
  const next = (previousCue, text, ...last) => labels(analyze(text, dictionary, {previousCue, mapDependencies, parse: [parse(previousCue + ' ' + text,
    [['We', 'PRON', 2, 'nsubj'], ['thanked', 'VERB', 0, 'root'], last, ['.', 'PUNCT', 2, 'punct']])]}), 'role');
  assert.deepEqual(next('We thanked', 'Soldiers.', 'Soldiers', 'NOUN', 2, 'obj'), []);
  assert.deepEqual(next('We thanked', 'Olga.', 'Olga', 'PROPN', 2, 'obj'), [['object', [[0, 4]]]]);
  // The clerk OK'd it: letters read one by one take 'd as an ending, unless they name who would do it.
  for (const [text, read] of [["The clerk OK'd the permit.", 'The clerk OKed the permit.'], ["She's been cc'd", "She's been cced"], ["They 86'd the stew.", 'They bbed the stew.'],
    ["TJ'd never agree.", "TJ'd never agree."], ["The DA'd better hurry.", "The DA'd better hurry."], ["I'd OK it.", "I'd OK it."]]) assert.equal(prepareUtterances(text)[0].text, read);
  agree('She was DMed twice.', [['She', 'PRON', 3, 'nsubj:pass'], ['was', 'AUX', 3, 'aux:pass'], ['DMed', 'VERB', 0, 'root'], ['twice', 'ADV', 3, 'advmod'], ['.', 'PUNCT', 3, 'punct']],
    'She / was DMed / twice.', ['passive-past', 'was DMed'], ['subject', 'She']);
  // Nothing is told behind a comma that only asks for consent, and who she is stands in whoever.
  agree('Tell them to wait, all right?', [['Tell', 'VERB', 0, 'root'], ['them', 'PRON', 1, 'iobj'], ['to', 'PART', 4, 'mark'], ['wait', 'VERB', 1, 'xcomp'], [',', 'PUNCT', 7, 'punct'], ['all', 'ADV', 7, 'advmod'], ['right', 'ADV', 1, 'parataxis'], ['?', 'PUNCT', 1, 'punct']],
    'Tell / them / to wait, / all right?', ['imperative', 'Tell'], ['to-infinitive', 'to wait'], ['object', 'them']);
  agree('Whoever she is, I like her.', [['Whoever', 'PRON', 6, 'advcl'], ['she', 'PRON', 1, 'nsubj'], ['is', 'AUX', 1, 'acl:relcl'], [',', 'PUNCT', 1, 'punct'], ['I', 'PRON', 6, 'nsubj'], ['like', 'VERB', 0, 'root'], ['her', 'PRON', 6, 'obj'], ['.', 'PUNCT', 6, 'punct']],
    'Whoever / she / is, / I / like / her.', ['simple-present', 'is'], ['simple-present', 'like'], ['complement', 'Whoever'], ['subject', 'she'], ['subject', 'I'], ['object', 'her']);
  agree('It is haunted, so they tell me.', [['It', 'PRON', 3, 'nsubj'], ['is', 'AUX', 3, 'cop'], ['haunted', 'ADJ', 0, 'root'], [',', 'PUNCT', 7, 'punct'], ['so', 'ADV', 7, 'advmod'], ['they', 'PRON', 7, 'nsubj'], ['tell', 'VERB', 3, 'parataxis'], ['me', 'PRON', 7, 'iobj'], ['.', 'PUNCT', 3, 'punct']],
    'It / is / haunted, / so / they / tell / me.', ['simple-present', 'is'], ['simple-present', 'tell'], ['subject', 'It'], ['complement', 'haunted'], ['subject', 'they'], ['object', 'me']);
  // The slash stands before the stammer, and the way can hang from the word behind it.
  agree('But h-he waved.', [['But', 'CCONJ', 3, 'cc'], ['he', 'PRON', 3, 'nsubj'], ['waved', 'VERB', 0, 'root'], ['.', 'PUNCT', 3, 'punct']],
    'But / h-he / waved.', ['simple-past', 'waved'], ['subject', 'he']);
  agree('He turned the lamp all the way down.', [['He', 'PRON', 2, 'nsubj'], ['turned', 'VERB', 0, 'root'], ['the', 'DET', 4, 'det'], ['lamp', 'NOUN', 2, 'obj'], ['all', 'DET', 7, 'det:predet'], ['the', 'DET', 7, 'det'], ['way', 'NOUN', 8, 'obl:unmarked'], ['down', 'ADV', 2, 'advmod'], ['.', 'PUNCT', 2, 'punct']],
    'He / turned / the lamp / all the way down.', ['simple-past', 'turned'], ['subject', 'He'], ['object', 'the lamp']);
  agree('Are they not staying?', [['Are', 'AUX', 4, 'aux'], ['they', 'PRON', 4, 'nsubj'], ['not', 'PART', 4, 'advmod'], ['staying', 'VERB', 0, 'root'], ['?', 'PUNCT', 4, 'punct']],
    'Are / they / not staying?', ['present-progressive', 'Are'], ['present-progressive', 'not staying'], ['subject', 'they']);
  agree("I'm here asking you.", [['I', 'PRON', 3, 'nsubj'], ["'m", 'AUX', 3, 'cop'], ['here', 'ADV', 0, 'root'], ['asking', 'VERB', 3, 'advcl'], ['you', 'PRON', 4, 'obj']],
    "I'm / here / asking / you.", ['simple-present', "'m"], ['participle', 'asking'], ['subject', 'I'], ['complement', 'here'], ['object', 'you']);
  agree('It has seeped in.', [['It', 'PRON', 3, 'nsubj'], ['has', 'AUX', 3, 'aux'], ['seeped', 'VERB', 0, 'root'], ['in', 'ADV', 3, 'advmod']],
    'It / has seeped in.', ['present-perfect', 'has seeped in'], ['subject', 'It']);
  agree('We sleep in tents.', [['We', 'PRON', 2, 'nsubj'], ['sleep', 'VERB', 0, 'root'], ['in', 'ADP', 4, 'case'], ['tents', 'NOUN', 2, 'obl']],
    'We / sleep / in tents.', ['simple-present', 'sleep'], ['subject', 'We']);
  // No slash falls inside a phrase, and its name covers all of it. What stands before a word and measures or limits it is inside.
  agree('We need far more bread.', [['We', 'PRON', 2, 'nsubj'], ['need', 'VERB', 0, 'root'], ['far', 'ADV', 4, 'advmod'], ['more', 'ADJ', 5, 'amod'], ['bread', 'NOUN', 2, 'obj']],
    'We / need / far more bread.', ['simple-present', 'need'], ['subject', 'We'], ['object', 'far more bread']);
  agree('It rained two weeks ago.', [['It', 'PRON', 2, 'nsubj'], ['rained', 'VERB', 0, 'root'], ['two', 'NUM', 4, 'nummod'], ['weeks', 'NOUN', 5, 'obl:unmarked'], ['ago', 'ADV', 2, 'advmod']],
    'It / rained / two weeks ago.', ['simple-past', 'rained'], ['subject', 'It']);
  agree('Captain Ortiz lives almost across the river.', [['Captain', 'PROPN', 2, 'nmod:desc'], ['Ortiz', 'PROPN', 3, 'nsubj'], ['lives', 'VERB', 0, 'root'], ['almost', 'ADV', 7, 'advmod'],
    ['across', 'ADP', 7, 'case'], ['the', 'DET', 7, 'det'], ['river', 'NOUN', 3, 'obl']],
    'Captain Ortiz / lives / almost across the river.', ['simple-present', 'lives'], ['subject', 'Captain Ortiz']);
  agree('A dull, grey morning came.', [['A', 'DET', 5, 'det'], ['dull', 'ADJ', 5, 'amod'], [',', 'PUNCT', 4, 'punct'], ['grey', 'ADJ', 5, 'amod'], ['morning', 'NOUN', 6, 'nsubj'], ['came', 'VERB', 0, 'root']],
    'A dull, grey morning / came.', ['simple-past', 'came'], ['subject', 'A dull, grey morning']);
  // Behind its head an adverb is a phrase of its own.
  agree('We are safe today.', [['We', 'PRON', 3, 'nsubj'], ['are', 'AUX', 3, 'cop'], ['safe', 'ADJ', 0, 'root'], ['today', 'ADV', 3, 'advmod']],
    'We / are / safe / today.', ['simple-present', 'are'], ['subject', 'We'], ['complement', 'safe']);
  agree('It is not a trap.', [['It', 'PRON', 5, 'nsubj'], ['is', 'AUX', 5, 'cop'], ['not', 'PART', 5, 'advmod'], ['a', 'DET', 5, 'det'], ['trap', 'NOUN', 0, 'root']],
    'It / is not / a trap.', ['simple-present', 'is not'], ['subject', 'It'], ['complement', 'a trap']);
  // An adverb that limits a noun is inside, one that speaks of the whole sentence is not, and neither is the all of we.
  const trap = adverb => [['It', 'PRON', 5, 'nsubj'], ["'s", 'AUX', 5, 'cop'], [adverb, 'ADV', 5, 'advmod'], ['a', 'DET', 5, 'det'], ['trap', 'NOUN', 0, 'root']];
  agree("It's just a trap.", trap('just'), "It's / just a trap.", ['simple-present', "'s"], ['subject', 'It'], ['complement', 'just a trap']);
  agree("It's surely a trap.", trap('surely'), "It's / surely / a trap.", ['simple-present', "'s"], ['subject', 'It'], ['complement', 'a trap']);
  const cold = subject => [[subject, 'PRON', 4, 'nsubj'], ['are', 'AUX', 4, 'cop'], ['all', 'ADV', 4, 'advmod'], ['cold', 'ADJ', 0, 'root']];
  agree('We are all cold.', cold('We'), 'We / are / all / cold.', ['simple-present', 'are'], ['subject', 'We'], ['complement', 'cold']);
  // One conjunction, one exclamation, one question word.
  agree('Sing even if it hurts.', [['Sing', 'VERB', 0, 'root'], ['even', 'ADV', 5, 'advmod'], ['if', 'SCONJ', 5, 'mark'], ['it', 'PRON', 5, 'nsubj'], ['hurts', 'VERB', 1, 'advcl']],
    'Sing / even if / it / hurts.', ['imperative', 'Sing'], ['simple-present', 'hurts'], ['subject', 'it']);
  agree('Rest as long as you need.', [['Rest', 'VERB', 0, 'root'], ['as', 'ADV', 3, 'advmod'], ['long', 'ADV', 1, 'advmod'], ['as', 'SCONJ', 6, 'mark'], ['you', 'PRON', 6, 'nsubj'], ['need', 'VERB', 3, 'advcl']],
    'Rest / as long as / you / need.', ['imperative', 'Rest'], ['simple-present', 'need'], ['subject', 'you']);
  agree('Oh, my word, it works.', [['Oh', 'INTJ', 7, 'discourse'], [',', 'PUNCT', 1, 'punct'], ['my', 'PRON', 4, 'nmod:poss'], ['word', 'INTJ', 7, 'discourse'], [',', 'PUNCT', 4, 'punct'], ['it', 'PRON', 7, 'nsubj'], ['works', 'VERB', 0, 'root']],
    'Oh, my word, / it / works.', ['simple-present', 'works'], ['subject', 'it']);
  assert.deepEqual(only('Uh, no, Mira, stop.', [['Uh', 'INTJ', 7, 'discourse'], [',', 'PUNCT', 1, 'punct'], ['no', 'INTJ', 7, 'discourse'], [',', 'PUNCT', 3, 'punct'],
    ['Mira', 'INTJ', 7, 'discourse'], [',', 'PUNCT', 5, 'punct'], ['stop', 'VERB', 0, 'root']], 'boundary'), [['/', [[4, 4]]], ['/', [[8, 8]]], ['/', [[14, 14]]]]);
  agree('How the heck did she win?', [['How', 'ADV', 6, 'advmod'], ['the', 'DET', 3, 'det'], ['heck', 'NOUN', 6, 'obl:unmarked'], ['did', 'AUX', 6, 'aux'], ['she', 'PRON', 6, 'nsubj'], ['win', 'VERB', 0, 'root'], ['?', 'PUNCT', 6, 'punct']],
    'How the heck / did / she / win?', ['simple-past', 'did'], ['simple-past', 'win'], ['subject', 'she']);
  // Joined nouns share a place in the sentence. A comma or a second verb parts them.
  agree('Boys and girls waited.', [['Boys', 'NOUN', 4, 'nsubj'], ['and', 'CCONJ', 3, 'cc'], ['girls', 'NOUN', 1, 'conj'], ['waited', 'VERB', 0, 'root']],
    'Boys and girls / waited.', ['simple-past', 'waited'], ['subject', 'Boys and girls']);
  agree('They sell tea and she drinks it.', [['They', 'PRON', 2, 'nsubj'], ['sell', 'VERB', 0, 'root'], ['tea', 'NOUN', 2, 'obj'], ['and', 'CCONJ', 6, 'cc'], ['she', 'PRON', 6, 'nsubj'], ['drinks', 'VERB', 2, 'conj'], ['it', 'PRON', 6, 'obj']],
    'They / sell / tea / and / she / drinks / it.', ['simple-present', 'sell'], ['simple-present', 'drinks'], ['subject', 'They'], ['object', 'tea'], ['subject', 'she'], ['object', 'it']);
  // A verb and its object stay apart, even in a set phrase, and a name behind a noun is no second subject.
  const named = [['Does', 'AUX', 5, 'aux'], ['your', 'PRON', 3, 'nmod:poss'], ['cousin', 'NOUN', 5, 'nsubj'], ['Lena', 'PROPN', 5, 'nsubj'], ['mean', 'VERB', 0, 'root'], ['it', 'PRON', 5, 'obj'], ['?', 'PUNCT', 5, 'punct']];
  agree('Does your cousin Lena mean it?', named,
    'Does / your cousin Lena / mean / it?', ['simple-present', 'Does'], ['simple-present', 'mean'], ['subject', 'your cousin Lena'], ['object', 'it']);
  assert.deepEqual(only('Does your cousin Lena mean it?', named, 'form'),
    [['simple-present', [[0, 4], [22, 26]]]]);
  // Whatever the parser calls the word behind be, a verb takes its object and an adjective is what is said of the subject.
  const said = (word, upos, more = []) => [['She', 'PRON', 3, 'nsubj'], ['is', 'AUX', 3, 'cop'], [word, upos, 0, 'root'], ...more];
  agree('She is fibbing.', said('fibbing', 'ADJ'), 'She / is fibbing.', ['present-progressive', 'is fibbing'], ['subject', 'She']);
  agree('She is charming.', said('charming', 'ADJ'), 'She / is / charming.', ['simple-present', 'is'], ['subject', 'She'], ['complement', 'charming']);
  agree('She is gone.', said('gone', 'VERB'), 'She / is / gone.', ['simple-present', 'is'], ['subject', 'She'], ['complement', 'gone']);
  // He's gone is short for He has gone only where he went somewhere.
  const gone = (...more) => [['Nora', 'PROPN', 3, 'nsubj'], ["'s", 'AUX', 3, 'aux'], ['gone', 'VERB', 0, 'root'], ...more];
  agree("Nora's gone.", gone(), "Nora's / gone.", ['simple-present', "'s"], ['subject', 'Nora'], ['complement', 'gone']);
  agree("Nora's gone home.", gone(['home', 'ADV', 3, 'advmod']), "Nora's gone / home.", ['present-perfect', "'s gone"], ['subject', 'Nora']);
  agree("Nora's gone but I waited.", gone(['but', 'CCONJ', 6, 'cc'], ['I', 'PRON', 6, 'nsubj'], ['waited', 'VERB', 3, 'conj']), "Nora's / gone / but / I / waited.",
    ['simple-present', "'s"], ['simple-past', 'waited'], ['subject', 'Nora'], ['complement', 'gone'], ['subject', 'I']);
  agree("Nora's gone and quit.", gone(['and', 'CCONJ', 5, 'cc'], ['quit', 'VERB', 3, 'conj']), "Nora's gone / and / quit.", ['present-perfect', "'s gone"], ['present-perfect', 'quit'], ['subject', 'Nora']);
  agree('She is outnumbered.', said('outnumbered', 'VERB'), 'She / is outnumbered.', ['passive-present', 'is outnumbered'], ['subject', 'She']);
  // To play is an infinitive wherever the tree marks it, even if compromise reads a noun between two places.
  agree('They come in from Rockford to play.', [['They', 'PRON', 2, 'nsubj'], ['come', 'VERB', 0, 'root'], ['in', 'ADV', 2, 'advmod'], ['from', 'ADP', 5, 'case'], ['Rockford', 'PROPN', 2, 'obl'], ['to', 'PART', 7, 'mark'], ['play', 'VERB', 2, 'advcl']],
    'They / come in / from Rockford / to play.', ['simple-present', 'come in'], ['to-infinitive', 'to play'], ['subject', 'They']);
  agree('Send me an e-mail.', [['Send', 'VERB', 0, 'root'], ['me', 'PRON', 1, 'iobj'], ['an', 'DET', 6, 'det'], ['e', 'NOUN', 1, 'obj'], ['-', 'PUNCT', 4, 'punct'], ['mail', 'NOUN', 1, 'obj']],
    'Send / me / an e-mail.', ['imperative', 'Send'], ['indirect-object', 'me'], ['object', 'an e-mail']);
  // A preposition stays with what is done, and that has the name of a gerund.
  const sold = parse('He left by selling cars.', [['He', 'PRON', 2, 'nsubj'], ['left', 'VERB', 0, 'root'], ['by', 'SCONJ', 4, 'mark'], ['selling', 'VERB', 2, 'advcl'], ['cars', 'NOUN', 4, 'obj']]);
  require('../probe/analysis.js').settleParticles(sold[0].tokens, dictionary, {entries:{}, forms:{}, kinds:conversation.kinds});
  assert.deepEqual(analyze('He left by selling cars.', dictionary, {parse: [sold], mapDependencies}).items.filter(i => i.kind === 'form').map(i => [i.label, i.ranges]),
    [['simple-past', [[3, 7]]], ['gerund-phrase', [[8, 18]]]]);
  // What stands behind this is has no tense of its own.
  agree('Her job is guard them.', [['Her', 'PRON', 2, 'nmod:poss'], ['job', 'NOUN', 4, 'nsubj'], ['is', 'AUX', 4, 'aux'], ['guard', 'VERB', 0, 'root'], ['them', 'PRON', 4, 'obj']],
    'Her job / is / guard / them.', ['simple-present', 'is'], ['bare-infinitive', 'guard'], ['subject', 'Her job'], ['object', 'them']);
  const goods = (subject, noun, verb) => [[subject, 'PRON', 4, 'nsubj'], ['are', 'AUX', 4, 'cop'], [verb, 'NOUN', 4, 'compound'], [noun, 'NOUN', 0, 'root']];
  agree('We are painting fences.', goods('We', 'fences', 'painting'), 'We / are painting / fences.', ['present-progressive', 'are painting'], ['subject', 'We'], ['object', 'fences']);
  agree('These are sleeping pills.', goods('These', 'pills', 'sleeping'), 'These / are / sleeping pills.', ['simple-present', 'are'], ['subject', 'These'], ['complement', 'sleeping pills']);
  // Nothing but its object tells what somebody does from what he is like.
  agree('She is exhausting.', said('exhausting', 'VERB'), 'She / is / exhausting.', ['simple-present', 'is'], ['subject', 'She'], ['complement', 'exhausting']);
  // Nobody is told to do something to you.
  const toYou = (verb, more = []) => [[verb, 'VERB', 0, 'root'], ['you', 'PRON', 1, 'obj'], ...more];
  assert.deepEqual(only('Love you.', toYou('Love'), 'form'), [['simple-present', [[0, 4]]]]);
  // What is said to greet or thank somebody is one piece without a name, as hello is. The rest of the line keeps its own.
  agree('Oh, thank you so much.', [['Oh', 'INTJ', 3, 'discourse'], [',', 'PUNCT', 1, 'punct'], ['thank', 'VERB', 0, 'root'], ['you', 'PRON', 3, 'obj'], ['so', 'ADV', 6, 'advmod'], ['much', 'ADV', 3, 'advmod']],
    'Oh, / thank you / so much.');
  agree('Excuse me, who left?', [['Excuse', 'VERB', 0, 'root'], ['me', 'PRON', 1, 'obj'], [',', 'PUNCT', 5, 'punct'], ['who', 'PRON', 5, 'nsubj'], ['left', 'VERB', 1, 'parataxis']],
    'Excuse me, / who / left?', ['simple-past', 'left'], ['subject', 'who']);
  agree("Nice to meet you, I'm Ana.", [['Nice', 'ADJ', 0, 'root'], ['to', 'PART', 3, 'mark'], ['meet', 'VERB', 1, 'xcomp'], ['you', 'PRON', 3, 'obj'], [',', 'PUNCT', 1, 'punct'], ['I', 'PRON', 8, 'nsubj'], ["'m", 'AUX', 8, 'cop'], ['Ana', 'PROPN', 1, 'parataxis']],
    "Nice to meet you, / I'm / Ana.", ['simple-present', "'m"], ['subject', 'I'], ['complement', 'Ana']);
  agree('Tell her thank you.', [['Tell', 'VERB', 0, 'root'], ['her', 'PRON', 1, 'iobj'], ['thank', 'VERB', 1, 'ccomp'], ['you', 'PRON', 3, 'obj']],
    'Tell / her / thank you.', ['imperative', 'Tell'], ['indirect-object', 'her']);
  // A sentence that only has the same words does not greet.
  agree('We thank you.', [['We', 'PRON', 2, 'nsubj'], ['thank', 'VERB', 0, 'root'], ['you', 'PRON', 2, 'obj']],
    'We / thank / you.', ['simple-present', 'thank'], ['subject', 'We'], ['object', 'you']);
  agree('I want to thank you.', [['I', 'PRON', 2, 'nsubj'], ['want', 'VERB', 0, 'root'], ['to', 'PART', 4, 'mark'], ['thank', 'VERB', 2, 'xcomp'], ['you', 'PRON', 4, 'obj']],
    'I / want / to thank / you.', ['simple-present', 'want'], ['to-infinitive', 'to thank'], ['subject', 'I'], ['object', 'to thank'], ['object', 'you']);
  // Thank God is said whole as well, and a clause behind it keeps its own names. Somebody who does thank God does not greet.
  agree('Thank God.', [['Thank', 'VERB', 0, 'root'], ['God', 'PROPN', 1, 'iobj'], ['.', 'PUNCT', 1, 'punct']], 'Thank God.');
  agree('Thank God for the school district.', [['Thank', 'VERB', 0, 'root'], ['God', 'PROPN', 1, 'obj'], ['for', 'ADP', 6, 'case'], ['the', 'DET', 6, 'det'], ['school', 'NOUN', 6, 'compound'], ['district', 'NOUN', 1, 'obl'], ['.', 'PUNCT', 1, 'punct']],
    'Thank God / for the school district.');
  agree("Thank God we didn't have kids.", [['Thank', 'VERB', 0, 'root'], ['God', 'PROPN', 1, 'iobj'], ['we', 'PRON', 6, 'nsubj'], ['did', 'AUX', 6, 'aux'], ["n't", 'PART', 6, 'advmod'], ['have', 'VERB', 1, 'ccomp'], ['kids', 'NOUN', 6, 'obj'], ['.', 'PUNCT', 1, 'punct']],
    "Thank God / we / didn't have / kids.", ['simple-past', "didn't have"], ['subject', 'we'], ['object', 'kids']);
  agree('I thank God every day.', [['I', 'PRON', 2, 'nsubj'], ['thank', 'VERB', 0, 'root'], ['God', 'PROPN', 2, 'iobj'], ['every', 'DET', 5, 'det'], ['day', 'NOUN', 2, 'obl:unmarked'], ['.', 'PUNCT', 2, 'punct']],
    'I / thank / God / every day.', ['simple-present', 'thank'], ['subject', 'I'], ['object', 'God']);
  // What the first of two speakers trails off with dots is shown as a line alone would be. What the other one cuts off with a dash is not.
  const twoSpeakers = (text, ...trees) => {
    const {items} = analyze(text, dictionary, {parse: prepareUtterances(text).map(({text: turn}, i) => parse(turn, trees[i])), mapDependencies});
    return items.filter(item => item.kind === 'chunk').map(({label, ranges}) => [label, ...ranges.map(([a, b]) => text.slice(a, b))]);
  };
  const thinking = [['I', 'PRON', 3, 'nsubj'], ['was', 'AUX', 3, 'aux'], ['thinking', 'VERB', 0, 'root']], no = [['No', 'INTJ', 0, 'root']];
  for (const dots of ['...', '…']) assert.deepEqual(twoSpeakers(`-I was thinking${dots}\n-No.`, thinking, no), [['subject', 'I'], ['verb', 'was thinking']]);
  assert.deepEqual(twoSpeakers('-I was thinking--\n-No.', thinking, no), []);
  assert.deepEqual(twoSpeakers('-Uh...\n-No.', [['Uh', 'INTJ', 0, 'root']], no), []);
  // A bare noun behind the verb leaves it a command, and who needs something is told nothing.
  const bare = (verb, noun) => only(`${verb} ${noun}.`, [[verb, 'VERB', 0, 'root'], [noun, 'NOUN', 1, 'obj']], 'form').map(([name]) => name);
  assert.deepEqual([bare('Answer', 'letters'), bare('Play', 'chess'), bare('Need', 'money'), bare('Found', 'letters')], [['imperative'], ['imperative'], ['simple-present'], ['simple-past']]);
  assert.deepEqual(only('See you tomorrow.', toYou('See', [['tomorrow', 'NOUN', 1, 'obl:tmod']]), 'form'), []);
  assert.deepEqual(only('Thank him.', [['Thank', 'VERB', 0, 'root'], ['him', 'PRON', 1, 'obj']], 'form'), [['imperative', [[0, 5]]]]);
  const near = (verb, case_, who) => only(`${verb} ${case_} ${who}.`, [[verb, 'VERB', 0, 'root'], [case_, 'ADP', 3, 'case'], [who, 'PRON', 1, 'obl']], 'form').map(([name]) => name);
  assert.deepEqual([near('Talk', 'to', 'you'), near('Talk', 'to', 'him'), near('Look', 'behind', 'you')], [[], ['imperative'], ['imperative']]);
  assert.deepEqual(only('Hope to win.', [['Hope', 'VERB', 0, 'root'], ['to', 'PART', 3, 'mark'], ['win', 'VERB', 1, 'xcomp']], 'form')[0], ['simple-present', [[0, 4]]]);
  // And goes on to tell somebody, while Or can say what happens otherwise and And pray. what else one can do.
  const onward = cc => only(`${cc} lock doors.`, [[cc, 'CCONJ', 2, 'cc'], ['lock', 'VERB', 0, 'root'], ['doors', 'NOUN', 2, 'obj']], 'form').map(([name]) => name);
  assert.deepEqual([onward('And'), onward('Or').includes('imperative')], [['imperative'], false]);
  assert.deepEqual(only('And pray.', [['And', 'CCONJ', 2, 'cc'], ['pray', 'VERB', 0, 'root'], ['.', 'PUNCT', 2, 'punct']], 'form').map(([name]) => name), ['simple-present']);
  // Somebody relaxes, and a thing is relaxing.
  agree('She is relaxing.', said('relaxing', 'VERB'), 'She / is relaxing.', ['present-progressive', 'is relaxing'], ['subject', 'She']);
  agree('It is worrying me.', [['It', 'PRON', 3, 'nsubj'], ['is', 'AUX', 3, 'cop'], ['worrying', 'ADJ', 0, 'root'], ['me', 'PRON', 3, 'iobj']],
    'It / is worrying / me.', ['present-progressive', 'is worrying'], ['subject', 'It'], ['object', 'me']);
  agree('The kitten is relaxing.', [['The', 'DET', 2, 'det'], ['kitten', 'NOUN', 4, 'nsubj'], ['is', 'AUX', 4, 'aux'], ['relaxing', 'VERB', 0, 'root']],
    'The kitten / is relaxing.', ['present-progressive', 'is relaxing'], ['subject', 'The kitten']);
  agree('It is relaxing.', [['It', 'PRON', 3, 'nsubj'], ['is', 'AUX', 3, 'cop'], ['relaxing', 'VERB', 0, 'root']], 'It / is / relaxing.', ['simple-present', 'is'], ['subject', 'It'], ['complement', 'relaxing']);
  agree('She is annoying him.', said('annoying', 'ADJ', [['him', 'PRON', 3, 'obj']]), 'She / is annoying / him.', ['present-progressive', 'is annoying'], ['subject', 'She'], ['object', 'him']);
  agree("Nora's driving.", [['Nora', 'PROPN', 3, 'nmod:poss'], ["'s", 'PART', 1, 'case'], ['driving', 'VERB', 0, 'root']], "Nora's driving.", ['present-progressive', "'s driving"], ['subject', 'Nora']);
  // One place and one adverb, however their words hang from the verb. But wound up is a verb.
  const placed = (verb, how) => [['We', 'PRON', 2, 'nsubj'], [verb, 'VERB', 0, 'root'], [how, 'ADV', 2, 'advmod'], ['here', 'ADV', 2, 'advmod']];
  agree('We ran in here.', placed('ran', 'in'), 'We / ran / in here.', ['simple-past', 'ran'], ['subject', 'We']);
  agree('We wound up here.', placed('wound', 'up'), 'We / wound up / here.', ['simple-past', 'wound up'], ['subject', 'We']);
  agree('Now and then she sings.', [['Now', 'ADV', 5, 'advmod'], ['and', 'CCONJ', 5, 'cc'], ['then', 'ADV', 5, 'advmod'], ['she', 'PRON', 5, 'nsubj'], ['sings', 'VERB', 0, 'root']],
    'Now and then / she / sings.', ['simple-present', 'sings'], ['subject', 'she']);
  // Will is a name unless a plain verb follows it.
  assert.deepEqual(only('Will?', [['Will', 'AUX', 0, 'root']], 'chunk'), []);
  assert.deepEqual(only('Will is missing.', [['Will', 'AUX', 3, 'aux'], ['is', 'AUX', 3, 'aux'], ['missing', 'VERB', 0, 'root']], 'chunk'), [['subject', [[0, 4]]], ['verb', [[5, 7]]], ['complement', [[8, 15]]]]);
  assert.deepEqual(only('Will call you.', [['Will', 'AUX', 2, 'aux'], ['call', 'VERB', 0, 'root'], ['you', 'PRON', 2, 'obj']], 'form'), [['simple-future', [[0, 9]]]]);
  // An 's behind the subject is the verb, however the parser labels it.
  assert.deepEqual(only("Part of it's broken.", [['Part', 'NOUN', 5, 'nsubj'], ['of', 'ADP', 3, 'case'], ['it', 'PRON', 1, 'nmod'], ["'s", 'AUX', 3, 'case'], ['broken', 'ADJ', 0, 'root']], 'chunk'),
    [['subject', [[0, 10]]], ['verb', [[10, 12]]], ['complement', [[13, 19]]]]);
  assert.deepEqual(only("My son-in-law's a cop.", [['My', 'PRON', 2, 'nmod:poss'], ['son', 'NOUN', 6, 'nsubj'], ['-', 'PUNCT', 6, 'punct'], ['in', 'ADP', 6, 'case'], ['-', 'PUNCT', 4, 'punct'],
    ['law', 'NOUN', 9, 'nmod'], ["'s", 'PUNCT', 6, 'punct'], ['a', 'DET', 9, 'det'], ['cop', 'NOUN', 0, 'root']], 'role'), [['subject', [[0, 13]]], ['complement', [[16, 21]]]]);
  // Joining every word of a longer name leaves no two words hanging from each other, which would never finish.
  assert.deepEqual(only('This is state-of-the-art.', [['This', 'PRON', 3, 'nsubj'], ['is', 'AUX', 3, 'cop'], ['state', 'NOUN', 0, 'root'], ['-', 'PUNCT', 9, 'punct'], ['of', 'ADP', 9, 'case'], ['-', 'PUNCT', 9, 'punct'],
    ['the', 'DET', 9, 'det'], ['-', 'PUNCT', 9, 'punct'], ['art', 'NOUN', 3, 'nmod']], 'role'), [['subject', [[0, 4]]], ['complement', [[8, 24]]]]);
  // Nor does any other rule that hangs a word elsewhere, whatever hung below it: the two change places.
  assert.deepEqual(only("She's a therapist.", [['She', 'PRON', 4, 'nsubj'], ["'s", 'PART', 0, 'case'], ['a', 'DET', 4, 'det'], ['therapist', 'NOUN', 2, 'nmod']], 'role'), [['subject', [[0, 3]]], ['complement', [[6, 17]]]]);
  assert.deepEqual(only('He is painting houses.', [['He', 'PRON', 0, 'root'], ['is', 'AUX', 4, 'cop'], ['painting', 'NOUN', 4, 'compound'], ['houses', 'NOUN', 1, 'acl']], 'role'), [['subject', [[0, 2]]], ['object', [[15, 21]]]]);
  assert.deepEqual(only('Will Byers is here.', [['Will', 'PROPN', 4, 'nsubj'], ['Byers', 'PROPN', 4, 'nsubj'], ['is', 'AUX', 4, 'cop'], ['here', 'ADV', 0, 'root']], 'role'), [['subject', [[0, 10]]], ['complement', [[14, 18]]]]);
  // Nobody is a bare verb.
  assert.deepEqual(only("I'm Bear.", [['I', 'PRON', 3, 'nsubj'], ["'m", 'AUX', 3, 'aux'], ['Bear', 'VERB', 0, 'root']], 'role'), [['subject', [[0, 1]]], ['complement', [[4, 8]]]]);
  assert.deepEqual(only('He seems to be afloat.', [['He', 'PRON', 2, 'nsubj'], ['seems', 'VERB', 0, 'root'], ['to', 'PART', 5, 'mark'], ['be', 'AUX', 5, 'cop'], ['afloat', 'VERB', 2, 'xcomp']], 'role'),
    [['subject', [[0, 2]]], ['complement', [[15, 21]]]]);
  // A question has one subject; the rest is what is said of it.
  assert.deepEqual(only("No, it's no problem.", [['No', 'INTJ', 4, 'discourse'], [',', 'PUNCT', 1, 'punct'], ['it', 'PRON', 4, 'nsubj'], ["'s", 'VERB', 0, 'root'], ['no', 'DET', 6, 'det'], ['problem', 'NOUN', 4, 'nsubj']], 'role'),
    [['subject', [[4, 6]]], ['complement', [[9, 19]]]]);
  assert.deepEqual(only('Is that why you ran?', [['Is', 'AUX', 5, 'cop'], ['that', 'PRON', 5, 'mark'], ['why', 'ADV', 5, 'advmod'], ['you', 'PRON', 5, 'nsubj'], ['ran', 'VERB', 0, 'root']], 'role').filter(([name]) => name === 'subject'),
    [['subject', [[3, 7]]], ['subject', [[12, 15]]]]);
  // One comma parts a call from its command, and nothing after a comma is an object.
  assert.deepEqual(only('Boys, come here.', [['Boys', 'NOUN', 3, 'nsubj'], [',', 'PUNCT', 1, 'punct'], ['come', 'VERB', 0, 'root'], ['here', 'ADV', 3, 'advmod']], 'role'), []);
  assert.deepEqual(only('The boys, however, ran.', [['The', 'DET', 2, 'det'], ['boys', 'NOUN', 6, 'nsubj'], [',', 'PUNCT', 2, 'punct'], ['however', 'ADV', 6, 'advmod'], [',', 'PUNCT', 4, 'punct'], ['ran', 'VERB', 0, 'root']], 'role'),
    [['subject', [[0, 8]]]]);
  assert.deepEqual(only('I told her, Frank.', [['I', 'PRON', 2, 'nsubj'], ['told', 'VERB', 0, 'root'], ['her', 'PRON', 2, 'iobj'], [',', 'PUNCT', 5, 'punct'], ['Frank', 'PROPN', 2, 'iobj']], 'role'),
    [['subject', [[0, 1]]], ['object', [[7, 10]]]]);
  // An indirect object stands beside another one, or beside the sentence that is told.
  const told = (verb, more = []) => [['We', 'PRON', 2, 'nsubj'], [verb, 'VERB', 0, 'root'], ['him', 'PRON', 2, 'iobj'], ...more];
  agree('We trusted him.', told('trusted'), 'We / trusted / him.', ['simple-past', 'trusted'], ['subject', 'We'], ['object', 'him']);
  agree('We told him this twice.', told('told', [['this', 'PRON', 2, 'iobj'], ['twice', 'ADV', 2, 'advmod']]), 'We / told / him / this / twice.',
    ['simple-past', 'told'], ['subject', 'We'], ['indirect-object', 'him'], ['object', 'this']);
  agree('We told him to go.', told('told', [['to', 'PART', 5, 'mark'], ['go', 'VERB', 2, 'xcomp']]), 'We / told / him / to go.',
    ['simple-past', 'told'], ['to-infinitive', 'to go'], ['subject', 'We'], ['object', 'him']);
  const late = [[',', 'PUNCT', 6, 'punct'], ['it', 'PRON', 6, 'nsubj'], ['works', 'VERB', 2, 'parataxis']];
  agree('We told him, it works.', told('told', late), 'We / told / him, / it / works.',
    ['simple-past', 'told'], ['simple-present', 'works'], ['subject', 'We'], ['indirect-object', 'him'], ['subject', 'it']);
  agree('We believed him, it works.', told('believed', late), 'We / believed / him, / it / works.',
    ['simple-past', 'believed'], ['simple-present', 'works'], ['subject', 'We'], ['object', 'him'], ['subject', 'it']);
  const gap = (who, upos, whose) => [['The', 'DET', 2, 'det'], ['news', 'NOUN', 7, 'nsubj'], [who, upos, 4, 'nsubj'], [whose, 'VERB', 2, 'acl:relcl'], ['us', 'PRON', 4, 'iobj'], ['was', 'AUX', 7, 'cop'], ['bad', 'ADJ', 0, 'root']];
  assert.deepEqual(only('The news they told us was bad.', gap('they', 'PRON', 'told'), 'role')[2], ['indirect-object', [[19, 21]]]);
  assert.deepEqual(only('Show her why the lock failed.', [['Show','VERB',0,'root'], ['her','PRON',1,'iobj'], ['why','ADV',6,'advmod'],
    ['the','DET',5,'det'], ['lock','NOUN',6,'nsubj'], ['failed','VERB',1,'advcl']], 'role'),
    [['indirect-object', [[5,8]]], ['subject', [[13,21]]]]);
  assert.deepEqual(only('The news that reached us was bad.', gap('that', 'PRON', 'reached'), 'role')[2], ['object', [[22, 24]]]);
  // A slash stands before the mark that opens a word, and the mark of a left-out sound is no word.
  agree('She said, "We won."', [['She', 'PRON', 2, 'nsubj'], ['said', 'VERB', 0, 'root'], [',', 'PUNCT', 6, 'punct'], ['"', 'PUNCT', 6, 'punct'], ['We', 'PRON', 6, 'nsubj'], ['won', 'VERB', 2, 'ccomp']],
    'She / said, / "We / won."', ['simple-past', 'said'], ['simple-past', 'won'], ['subject', 'She'], ['subject', 'We']);
  agree("Send 'em home.", [['Send', 'VERB', 0, 'root'], ["'", 'PRON', 1, 'obj'], ['em', 'PRON', 1, 'obj'], ['home', 'ADV', 1, 'advmod']],
    "Send / 'em / home.", ['imperative', 'Send'], ['object', 'em']);
  // All right set apart by its commas is said as okay is.
  const right = [['All', 'ADV', 2, 'advmod'], ['right', 'ADV', 4, 'advmod'], [',', 'PUNCT', 2, 'punct'], ['close', 'VERB', 0, 'root'], ['it', 'PRON', 4, 'obj']];
  assert.deepEqual(only('All right, close it.', right, 'chunk').map(([name]) => name), ['verb', 'object']);
  assert.deepEqual(only('We did all right, Tom.', [['We', 'PRON', 2, 'nsubj'], ['did', 'VERB', 0, 'root'], ['all', 'ADV', 4, 'advmod'], ['right', 'ADV', 2, 'advmod'], [',', 'PUNCT', 2, 'punct'], ['Tom', 'PROPN', 2, 'vocative']], 'chunk').at(-1),
    ['adverbial', [[7, 16]]]);
  assert.deepEqual(only('Are you there?', [['Are', 'AUX', 3, 'cop'], ['you', 'PRON', 3, 'nsubj'], ['there', 'ADV', 0, 'root']], 'role'), [['subject', [[4, 7]]], ['complement', [[8, 13]]]]);
  assert.deepEqual(only('Is that your car?', [['Is', 'AUX', 0, 'root'], ['that', 'PRON', 4, 'nsubj'], ['your', 'PRON', 4, 'nmod:poss'], ['car', 'NOUN', 1, 'nsubj']], 'role'),
    [['subject', [[3, 7]]], ['complement', [[8, 16]]]]);
  assert.deepEqual(only('Is that you, Dad?', [['Is', 'AUX', 3, 'cop'], ['that', 'PRON', 3, 'mark'], ['you', 'PRON', 0, 'root']], 'role'),
    [['subject', [[3, 7]]], ['complement', [[8, 11]]]]);
  assert.deepEqual(only('What the hell happened?', [['What', 'PRON', 4, 'obj'], ['the', 'DET', 3, 'det'], ['hell', 'NOUN', 1, 'nmod:unmarked'], ['happened', 'VERB', 0, 'root']], 'role'),
    [['subject', [[0, 13]]]]);
  for (const text of ['(Nurse) Breathe slowly.', '(NURSE KELLY) Breathe slowly.', '(in Spanish) Breathe slowly.', '(Dr. Lee) Breathe slowly.']) {
    assert.equal(prepareUtterances(text)[0].text.trimStart(), 'Breathe slowly.');
  }
  assert.equal(prepareUtterances('(I disagree.)')[0].text, '(I disagree.)');
  // Whatever a second speaker's line opens with, it is a line of its own.
  assert.deepEqual(prepareUtterances('-Is it...\n-[Ada] It is.\n-"No."').map(({text}) => text.trim()), ['Is it...', 'It is.', '"No."']);
  // The dot of a shortened word is a mark on it, unless the next word begins a sentence.
  assert.equal(prepareUtterances('Is Dr. Osei in? We open at 9 a.m. on Sundays.')[0].text, 'Is Dr\u0307 Osei in? We open at 9 a\u0307m\u0307 on Sundays.');
  assert.equal(prepareUtterances('Call Al. He left at 7 p.m. Nobody saw him.')[0].text, 'Call Al. He left at 7 p\u0307m. Nobody saw him.');
  assert.equal(prepareUtterances('The U.S. Army left the U.S. My plan B. Trust me.')[0].text, 'The U\u0307S\u0307 Army left the U\u0307S. My plan B. Trust me.');
  assert.equal(prepareUtterances('Yes, Sir. Dinner is ready. I met Mrs.')[0].text, 'Yes, Sir. Dinner is ready. I met Mrs\u0307');
  const marked = parse('We asked Mrs\u0307 Osei.', [['We', 'PRON', 2, 'nsubj'], ['asked', 'VERB', 0, 'root'], ['Mrs\u0307', 'PROPN', 4, 'nmod:desc'], ['Osei', 'PROPN', 2, 'obj']]);
  assert.deepEqual(labels(analyze('We asked Mrs. Osei.', dictionary, {parse: [marked], mapDependencies}), 'role'), [['subject', [[0, 2]]], ['object', [[9, 18]]]]);
  // A sentence goes on behind its dots in small letters. A capital leaves the words before unsaid.
  assert.equal(prepareUtterances("The whales are... singing. She can't just... Where is it?")[0].text, "The whales are    singing. She can't just...\u2029Where is it?");
  assert.equal(prepareUtterances("But... I can't. The winner is... Sofia. If the rope-- What now?")[0].text, "But    I can't. The winner is    Sofia. If the rope--\u2029What now?");
  const broken = [['She', 'PRON', 2, 'nsubj'], ['is', 'VERB', 0, 'root'], ['not', 'PART', 2, 'advmod'], ['Is', 'AUX', 6, 'cop'], ['it', 'PRON', 6, 'nsubj'], ['over', 'ADJ', 0, 'root'], ['?', 'PUNCT', 6, 'punct']];
  assert.deepEqual(only('She is not... Is it over?', broken, 'role'), [['subject', [[17, 19]]], ['complement', [[20, 24]]]]);
  assert.deepEqual(only('Is it over...?', [['Is', 'AUX', 3, 'cop'], ['it', 'PRON', 3, 'nsubj'], ['over', 'ADJ', 0, 'root']], 'chunk'), []);
  assert.deepEqual(only('She is...? We won.', [['She', 'PRON', 2, 'nsubj'], ['is', 'VERB', 0, 'root'], ['We', 'PRON', 4, 'nsubj'], ['won', 'VERB', 0, 'root']], 'chunk').map(([, [[at]]]) => at), [11, 14]);
  assert.equal(prepareUtterances('Dad... can I come?')[0].text, 'Dad,   can I come?');
  // What is said twice, or taken back, is not heard the first time.
  const heard = text => prepareUtterances(text)[0].text.replace(/\u2028+/g, '_');
  assert.deepEqual(["I was... I was asleep.", 'Who, who did it?', 'My cat is... is ill.', 'The thing-- the thing moved.', 'Ten-- I mean, twenty.', 'Two... no, three men.', "It's, it's new."].map(heard),
    ['_    I was asleep.', '_who did it?', 'My cat _    is ill.', '_ the thing moved.', '_twenty.', '_three men.', "_it's new."]);
  assert.deepEqual(['I love it... it is new.', 'I know you, you know me.', 'If it snows, it snows.', 'There, there, sir.', 'Four cats, no dogs.'].map(heard),
    ['I love it    it is new.', 'I know you, you know me.', 'If it snows, it snows.', 'There, there, sir.', 'Four cats, no dogs.']);
  // A name before a colon says who speaks, and belongs to no sentence.
  assert.deepEqual(['MAN 1: Get down!', 'Clara: Is it over?', 'Remember: it is locked.', "I'll never--\nNURSE KELLY: Sir!"].map(text => prepareUtterances(text)[0].text.replace(/\u2028+/g, '_')),
    ['_ Get down!', '_ Is it over?', 'Remember: it is locked.', "I'll never--\u2029_ Sir!"]);
  assert.equal(prepareUtterances('Clara: the boat sank.', 'She left because')[0].prefix, 0);
  // So joins the clause behind it to what was said before, but So am I stands for something said and so many measures.
  const soIs = (text, tree) => only(text, tree, 'chunk').filter(([, [[a, b]]]) => /^so\b/i.test(text.slice(a, b))).map(([label]) => label);
  assert.deepEqual(soIs('So the crew rowed.', [['So', 'ADV', 4, 'advmod'], ['the', 'DET', 3, 'det'], ['crew', 'NOUN', 4, 'nsubj'], ['rowed', 'VERB', 0, 'root']]), ['conjunction']);
  assert.deepEqual(soIs('So who are you?', [['So', 'ADV', 2, 'advmod'], ['who', 'PRON', 0, 'root'], ['are', 'AUX', 2, 'cop'], ['you', 'PRON', 2, 'nsubj'], ['?', 'PUNCT', 2, 'punct']]), ['conjunction']);
  assert.deepEqual(soIs('So am I.', [['So', 'ADV', 0, 'root'], ['am', 'AUX', 1, 'cop'], ['I', 'PRON', 1, 'nsubj']]), ['adverbial']);
  assert.deepEqual(soIs('He is ill, but so are we.', [['He', 'PRON', 3, 'nsubj'], ['is', 'AUX', 3, 'cop'], ['ill', 'ADJ', 0, 'root'], [',', 'PUNCT', 6, 'punct'], ['but', 'CCONJ', 6, 'cc'], ['so', 'ADV', 3, 'conj'], ['are', 'AUX', 6, 'cop'], ['we', 'PRON', 6, 'nsubj']]), ['adverbial']);
  assert.deepEqual(soIs('So they say.', [['So', 'ADV', 3, 'advmod'], ['they', 'PRON', 3, 'nsubj'], ['say', 'VERB', 0, 'root']]), ['adverbial']);
  assert.deepEqual(soIs('So many rowed.', [['So', 'ADV', 2, 'advmod'], ['many', 'ADJ', 3, 'nsubj'], ['rowed', 'VERB', 0, 'root']]), ['subject']);
  // Set apart in front of a clause, Now, Why, See and Wait only ask to be heard. Now we rest and Why, sir, did you go? do not.
  const crew = (first, upos, comma = true) => [[first, upos, comma ? 4 : 3, 'advmod'], ...comma ? [[',', 'PUNCT', 1, 'punct']] : [], ['we', 'PRON', comma ? 4 : 3, 'nsubj'], ['row', 'VERB', 0, 'root']];
  const chunks = (text, tree) => only(text, tree, 'chunk').map(([label]) => label);
  for (const [first, upos] of [['Now', 'ADV'], ['Why', 'ADV'], ['Wait', 'VERB'], ['Listen', 'VERB'], ['See', 'VERB']])
    assert.deepEqual(chunks(first + ', we row.', crew(first, upos)), ['subject', 'verb'], first);
  assert.deepEqual(chunks('Now we row.', crew('Now', 'ADV', false)), ['adverbial', 'subject', 'verb']);
  assert.equal(chunks('Why, sir, did you row?', [['Why', 'ADV', 7, 'advmod'], [',', 'PUNCT', 1, 'punct'], ['sir', 'NOUN', 7, 'vocative'], [',', 'PUNCT', 3, 'punct'], ['did', 'AUX', 7, 'aux'], ['you', 'PRON', 7, 'nsubj'], ['row', 'VERB', 0, 'root'], ['?', 'PUNCT', 7, 'punct']])[0], 'adverbial');
  assert.deepEqual(only('Wait, Tom.', [['Wait', 'VERB', 0, 'root'], [',', 'PUNCT', 1, 'punct'], ['Tom', 'PROPN', 1, 'vocative']], 'form'), [['imperative', [[0, 4]]]]);
  // There, there comforts and is one piece. Asked again, there still only holds the place of what there is.
  assert.deepEqual(only('There, there, we won.', [['There', 'ADV', 6, 'advmod'], [',', 'PUNCT', 1, 'punct'], ['there', 'ADV', 6, 'advmod'], [',', 'PUNCT', 6, 'punct'], ['we', 'PRON', 6, 'nsubj'], ['won', 'VERB', 0, 'root']], 'boundary'),
    [['/', [[14, 14]]], ['/', [[17, 17]]]]);
  assert.deepEqual(only("There was a leak, wasn't there?", [['There', 'PRON', 2, 'expl'], ['was', 'VERB', 0, 'root'], ['a', 'DET', 4, 'det'], ['leak', 'NOUN', 2, 'nsubj'], [',', 'PUNCT', 6, 'punct'],
    ['was', 'AUX', 8, 'cop'], ["n't", 'PART', 8, 'advmod'], ['there', 'ADV', 2, 'advmod'], ['?', 'PUNCT', 2, 'punct']], 'chunk').map(([label]) => label), ['verb', 'subject', 'verb']);
  // A command goes on behind so, behind a clause with its own subject and behind somebody called, whatever adverb stands before it.
  const tenseOf = (text, tree) => only(text, tree, 'form').at(-1)[0];
  assert.equal(tenseOf('It broke, so go.', [['It', 'PRON', 2, 'nsubj'], ['broke', 'VERB', 0, 'root'], [',', 'PUNCT', 5, 'punct'], ['so', 'ADV', 5, 'advmod'], ['go', 'VERB', 2, 'parataxis'], ['.', 'PUNCT', 2, 'punct']]), 'imperative');
  assert.equal(tenseOf('If he calls, slowly go.', [['If', 'SCONJ', 3, 'mark'], ['he', 'PRON', 3, 'nsubj'], ['calls', 'VERB', 6, 'advcl'], [',', 'PUNCT', 3, 'punct'], ['slowly', 'ADV', 6, 'advmod'], ['go', 'VERB', 0, 'root'], ['.', 'PUNCT', 6, 'punct']]), 'imperative');
  assert.equal(tenseOf('My son, never go.', [['My', 'PRON', 2, 'nmod:poss'], ['son', 'NOUN', 5, 'nsubj'], [',', 'PUNCT', 2, 'punct'], ['never', 'ADV', 5, 'advmod'], ['go', 'VERB', 0, 'root'], ['.', 'PUNCT', 5, 'punct']]), 'imperative');
  assert.equal(tenseOf('Everybody, just go.', [['Everybody', 'PRON', 4, 'nsubj'], [',', 'PUNCT', 1, 'punct'], ['just', 'ADV', 4, 'advmod'], ['go', 'VERB', 0, 'root'], ['.', 'PUNCT', 4, 'punct']]), 'imperative');
  assert.equal(tenseOf('If he calls, they just go.', [['If', 'SCONJ', 3, 'mark'], ['he', 'PRON', 3, 'nsubj'], ['calls', 'VERB', 7, 'advcl'], [',', 'PUNCT', 3, 'punct'], ['they', 'PRON', 7, 'nsubj'], ['just', 'ADV', 7, 'advmod'], ['go', 'VERB', 0, 'root'], ['.', 'PUNCT', 7, 'punct']]), 'simple-present');
  // Be right before there says what there is, asked for in front or named behind. He'll be there tells where he is.
  const goats = (...more) => [['How', 'ADV', 2, 'advmod'], ['many', 'ADJ', 3, 'amod'], ['goats', 'NOUN', 5, 'nsubj'], ['were', 'AUX', 5, 'cop'], ['there', 'ADV', 0, 'root'], ...more, ['?', 'PUNCT', 5, 'punct']];
  assert.deepEqual(only('How many goats were there on the hill?', goats(['on', 'ADP', 8, 'case'], ['the', 'DET', 8, 'det'], ['hill', 'NOUN', 5, 'obl']), 'chunk').map(([label]) => label), ['subject', 'verb', 'prepositional-phrase']);
  agree("He'll be there tonight.", [['He', 'PRON', 4, 'nsubj'], ["'ll", 'AUX', 4, 'aux'], ['be', 'AUX', 4, 'cop'], ['there', 'ADV', 0, 'root'], ['tonight', 'NOUN', 4, 'obl:unmarked'], ['.', 'PUNCT', 4, 'punct']],
    "He'll be / there / tonight.", ['simple-future', "'ll be"], ['subject', 'He'], ['complement', 'there']);
  agree("There's not much left.", [['There', 'PRON', 2, 'expl'], ["'s", 'VERB', 0, 'root'], ['not', 'PART', 5, 'advmod'], ['much', 'ADV', 2, 'nsubj'], ['left', 'VERB', 2, 'advmod'], ['.', 'PUNCT', 2, 'punct']],
    "There's not / much / left.", ['simple-present', "'s not"], ['participle', 'left'], ['subject', 'much']);
  // A verb joined to another one shares its auxiliary, unless it is spelled like nothing but a past.
  const rugs = (verb, more = []) => [['The', 'DET', 2, 'det'], ['rugs', 'NOUN', 4, 'nsubj:pass'], ['were', 'AUX', 4, 'aux:pass'], ['beaten', 'VERB', 0, 'root'], ['and', 'CCONJ', 6, 'cc'], [verb, 'VERB', 4, 'conj'], ...more];
  assert.equal(tenseOf('The rugs were beaten and swept.', rugs('swept')), 'passive-past');
  assert.equal(tenseOf('The rugs were beaten and went.', rugs('went')), 'simple-past');
  agree('She was elected queen.', [['She', 'PRON', 3, 'nsubj:pass'], ['was', 'AUX', 3, 'aux:pass'], ['elected', 'VERB', 0, 'root'], ['queen', 'NOUN', 3, 'obj']],
    'She / was elected / queen.', ['passive-past', 'was elected'], ['subject', 'She'], ['complement', 'queen']);
  agree('Left behind, the pup howled.', [['Left', 'VERB', 6, 'advcl'], ['behind', 'ADV', 1, 'advmod'], [',', 'PUNCT', 1, 'punct'], ['the', 'DET', 5, 'det'], ['pup', 'NOUN', 6, 'nsubj'], ['howled', 'VERB', 0, 'root'], ['.', 'PUNCT', 6, 'punct']],
    'Left / behind, / the pup / howled.', ['participle', 'Left'], ['simple-past', 'howled'], ['subject', 'the pup']);
  // What to and did open goes on behind and.
  assert.equal(tenseOf('Did he stop and ask?', [['Did', 'AUX', 3, 'aux'], ['he', 'PRON', 3, 'nsubj'], ['stop', 'VERB', 0, 'root'], ['and', 'CCONJ', 5, 'cc'], ['ask', 'VERB', 3, 'conj'], ['?', 'PUNCT', 3, 'punct']]), 'simple-past');
  assert.equal(tenseOf('We hoped to sit and watch.', [['We', 'PRON', 2, 'nsubj'], ['hoped', 'VERB', 0, 'root'], ['to', 'PART', 4, 'mark'], ['sit', 'VERB', 2, 'xcomp'], ['and', 'CCONJ', 6, 'cc'], ['watch', 'VERB', 4, 'conj'], ['.', 'PUNCT', 2, 'punct']]), 'to-infinitive');
  // Somebody is told not to do it behind another command and with you, but I eat and don't pay and Don't you eat? tell and ask.
  const tears = (...lead) => [...lead, ['and', 'CCONJ', lead.length + 4, 'cc'], ['do', 'AUX', lead.length + 4, 'aux'], ["n't", 'PART', lead.length + 4, 'advmod'], ['tear', 'VERB', lead.length, 'conj'], ['.', 'PUNCT', lead.length, 'punct']];
  assert.equal(tenseOf("Fold and don't tear.", tears(['Fold', 'VERB', 0, 'root'])), 'imperative');
  assert.equal(tenseOf("I fold and don't tear.", tears(['I', 'PRON', 2, 'nsubj'], ['fold', 'VERB', 0, 'root'])), 'simple-present');
  const dont = (end, verb) => [['Do', 'AUX', 4, 'aux'], ["n't", 'PART', 4, 'advmod'], ['you', 'PRON', 4, 'nsubj'], [verb, 'VERB', 0, 'root'], [end, 'PUNCT', 4, 'punct']];
  assert.equal(tenseOf("Don't you eat!", dont('!', 'eat')), 'imperative');
  assert.equal(tenseOf("Don't you eat?", dont('?', 'eat')), 'simple-present');
  // Don't know why. leaves out I.
  const why = verb => [['Do', 'AUX', 3, 'aux'], ["n't", 'PART', 3, 'advmod'], [verb, 'VERB', 0, 'root'], ['why', 'ADV', 3, 'ccomp'], ['.', 'PUNCT', 3, 'punct']];
  assert.equal(tenseOf("Don't know why.", why('know')), 'simple-present');
  assert.equal(tenseOf("Don't ask why.", why('ask')), 'imperative');
  // What's she bought? has a buyer, and nobody calls in What's it called?
  const what = (who, verb) => [['What', 'PRON', 4, 'obj'], ["'s", 'AUX', 4, 'punct'], [who, 'PRON', 4, 'nsubj'], [verb, 'VERB', 0, 'root'], ['?', 'PUNCT', 4, 'punct']];
  assert.equal(tenseOf("What's she bought?", what('she', 'bought')), 'present-perfect');
  assert.equal(tenseOf("What's it called?", what('it', 'called')), 'passive-present');
  // Rather asks what one would do.
  assert.equal(tenseOf("What'd you rather eat?", [['What', 'PRON', 5, 'obj'], ["'d", 'AUX', 5, 'aux'], ['you', 'PRON', 5, 'nsubj'], ['rather', 'ADV', 5, 'advmod'], ['eat', 'VERB', 0, 'root'], ['?', 'PUNCT', 5, 'punct']]), 'modal-infinitive');
  // You see, he lied. only asks to be heard, and As you see, he lied. says who sees.
  const lied = (...lead) => [...lead, [',', 'PUNCT', lead.length, 'punct'], ['he', 'PRON', lead.length + 3, 'nsubj'], ['lied', 'VERB', 0, 'root'], ['.', 'PUNCT', lead.length + 3, 'punct']];
  agree('You see, he lied.', lied(['You', 'PRON', 2, 'nsubj'], ['see', 'VERB', 5, 'parataxis']), 'You see, / he / lied.', ['simple-past', 'lied'], ['subject', 'he']);
  agree('As you see, he lied.', lied(['As', 'SCONJ', 3, 'mark'], ['you', 'PRON', 3, 'nsubj'], ['see', 'VERB', 6, 'advcl']), 'As / you / see, / he / lied.', ['simple-present', 'see'], ['simple-past', 'lied'], ['subject', 'you'], ['subject', 'he']);
  // Now stands apart in front of a command, and not behind who does it.
  agree('Now fold it.', [['Now', 'ADV', 2, 'advmod'], ['fold', 'VERB', 0, 'root'], ['it', 'PRON', 2, 'obj'], ['.', 'PUNCT', 2, 'punct']], 'Now / fold / it.', ['imperative', 'fold'], ['object', 'it']);
  agree('I now fold it.', [['I', 'PRON', 3, 'nsubj'], ['now', 'ADV', 3, 'advmod'], ['fold', 'VERB', 0, 'root'], ['it', 'PRON', 3, 'obj'], ['.', 'PUNCT', 3, 'punct']], 'I / now fold / it.', ['simple-present', 'now fold'], ['subject', 'I'], ['object', 'it']);
  // Be goes on with will, however long the subject is.
  assert.equal(tenseOf('Will the end of it be sad?', [['Will', 'AUX', 7, 'aux'], ['the', 'DET', 3, 'det'], ['end', 'NOUN', 7, 'nsubj'], ['of', 'ADP', 5, 'case'], ['it', 'PRON', 3, 'nmod'], ['be', 'AUX', 7, 'cop'], ['sad', 'ADJ', 0, 'root'], ['?', 'PUNCT', 7, 'punct']]), 'simple-future');
  // Have to is whole without its verb, and Where are they going to? asks for a place.
  agree("We don't have to.", [['We', 'PRON', 4, 'nsubj'], ['do', 'AUX', 4, 'aux'], ["n't", 'PART', 4, 'advmod'], ['have', 'VERB', 0, 'root'], ['to', 'PART', 4, 'xcomp'], ['.', 'PUNCT', 4, 'punct']], "We / don't have to.", ['modal-infinitive', "don't have to"], ['subject', 'We']);
  assert.equal(tenseOf('Where are they going to?', [['Where', 'ADV', 4, 'advmod'], ['are', 'AUX', 4, 'aux'], ['they', 'PRON', 4, 'nsubj'], ['going', 'VERB', 0, 'root'], ['to', 'ADP', 4, 'obl'], ['?', 'PUNCT', 4, 'punct']]), 'present-progressive');
  // Why bother? names no time, and Why did you ask? does.
  const bother = (...rest) => [['Why', 'ADV', 2 + rest.length, 'advmod'], ...rest, ['bother', 'VERB', 0, 'root'], ['?', 'PUNCT', 2 + rest.length, 'punct']];
  assert.equal(tenseOf('Why bother?', bother()), 'bare-infinitive');
  assert.equal(tenseOf('Why not bother?', bother(['not', 'PART', 3, 'advmod'])), 'bare-infinitive');
  assert.equal(tenseOf('Why did he bother?', bother(['did', 'AUX', 4, 'aux'], ['he', 'PRON', 4, 'nsubj'])), 'simple-past');
  // An auxiliary without its verb has a tense of its own, and somebody behind it.
  agree("Why can't any of them?", [['Why', 'ADV', 2, 'advmod'], ['ca', 'AUX', 0, 'root'], ["n't", 'PART', 2, 'advmod'], ['any', 'DET', 2, 'nsubj'], ['of', 'ADP', 6, 'case'], ['them', 'PRON', 4, 'nmod'], ['?', 'PUNCT', 2, 'punct']],
    "Why / can't / any of them?", ['modal-infinitive', "can't"], ['subject', 'any of them']);
  // What hangs from the mark at the end is no subject.
  agree('With a handful of coins to buy bread.', [['With', 'ADP', 3, 'case'], ['a', 'DET', 3, 'det'], ['handful', 'NOUN', 9, 'nsubj'], ['of', 'ADP', 5, 'case'], ['coins', 'NOUN', 3, 'nmod'], ['to', 'PART', 7, 'mark'], ['buy', 'VERB', 5, 'acl'], ['bread', 'NOUN', 7, 'obj'], ['.', 'PUNCT', 0, 'root']],
    'With a handful of coins / to buy / bread.', ['to-infinitive', 'to buy'], ['object', 'bread']);
  // Can goes on in a row that is not over yet, or done to the same one. But You can stay, sit down, tells somebody to.
  const pair = (lead, whom, verb, deprel, ...rest) => [['You', 'PRON', 3, 'nsubj'], ['can', 'AUX', 3, 'aux'], [lead, 'VERB', 0, 'root'], ...whom ? [[whom, 'PRON', 3, 'obj']] : [], [',', 'PUNCT', whom ? 6 : 5, 'punct'], [verb, 'VERB', 3, deprel], ...rest, [',', 'PUNCT', 3, 'punct']];
  assert.equal(tenseOf('You can boil them, roast them,', pair('boil', 'them', 'roast', 'parataxis', ['them', 'PRON', 6, 'obj'])), 'modal-infinitive');
  assert.equal(tenseOf('You can stay, sit down,', pair('stay', '', 'sit', 'conj', ['down', 'ADV', 5, 'advmod'])), 'imperative');
  // A modal goes on behind a comma, but a command does not. And fillers keep a verb with its modal.
  const names = (text, tree) => only(text, tree, 'form').map(([label]) => label);
  assert.deepEqual(names("We'll go home, rest, eat.", [['We', 'PRON', 3, 'nsubj'], ["'ll", 'AUX', 3, 'aux'], ['go', 'VERB', 0, 'root'], ['home', 'ADV', 3, 'advmod'], [',', 'PUNCT', 6, 'punct'], ['rest', 'VERB', 3, 'parataxis'], [',', 'PUNCT', 8, 'punct'], ['eat', 'VERB', 3, 'parataxis']]), ['simple-future', 'simple-future', 'simple-future']);
  // One verb behind the comma goes on with a thing of its own to do, tells whoever hears when it is theirs, and is left without a tense otherwise.
  assert.deepEqual(names("I'll go upstairs, take a shower.", [['I', 'PRON', 3, 'nsubj'], ["'ll", 'AUX', 3, 'aux'], ['go', 'VERB', 0, 'root'], ['upstairs', 'ADV', 3, 'advmod'], [',', 'PUNCT', 6, 'punct'], ['take', 'VERB', 3, 'parataxis'], ['a', 'DET', 8, 'det'], ['shower', 'NOUN', 6, 'obj']]), ['simple-future', 'simple-future']);
  assert.deepEqual(names("I'll call the police, get out.", [['I', 'PRON', 3, 'nsubj'], ["'ll", 'AUX', 3, 'aux'], ['call', 'VERB', 0, 'root'], ['the', 'DET', 5, 'det'], ['police', 'NOUN', 3, 'obj'], [',', 'PUNCT', 7, 'punct'], ['get', 'VERB', 3, 'parataxis'], ['out', 'ADP', 7, 'compound:prt']]), ['simple-future', 'imperative']);
  assert.deepEqual(names("I'll tell your father, stop that.", [['I', 'PRON', 3, 'nsubj'], ["'ll", 'AUX', 3, 'aux'], ['tell', 'VERB', 0, 'root'], ['your', 'PRON', 5, 'nmod:poss'], ['father', 'NOUN', 3, 'iobj'], [',', 'PUNCT', 7, 'punct'], ['stop', 'VERB', 3, 'parataxis'], ['that', 'PRON', 7, 'obj']]), ['simple-future', 'imperative']);
  assert.deepEqual(names("We'll see about that, go home.", [['We', 'PRON', 3, 'nsubj'], ["'ll", 'AUX', 3, 'aux'], ['see', 'VERB', 0, 'root'], ['about', 'ADP', 5, 'case'], ['that', 'PRON', 3, 'obl'], [',', 'PUNCT', 7, 'punct'], ['go', 'VERB', 3, 'parataxis'], ['home', 'ADV', 7, 'advmod']]), ['simple-future']);
  assert.deepEqual(names('Sit down, shut up.', [['Sit', 'VERB', 0, 'root'], ['down', 'ADV', 1, 'advmod'], [',', 'PUNCT', 4, 'punct'], ['shut', 'VERB', 1, 'conj'], ['up', 'ADP', 4, 'compound:prt']]), ['imperative', 'imperative']);
  assert.deepEqual(names('We could, like, leave.', [['We', 'PRON', 4, 'nsubj'], ['could', 'AUX', 6, 'aux'], [',', 'PUNCT', 4, 'punct'], ['like', 'INTJ', 6, 'discourse'], [',', 'PUNCT', 4, 'punct'], ['leave', 'VERB', 0, 'root']]), ['modal-infinitive', 'modal-infinitive']);
  // Pass me the salt? asks somebody to, and Want some salt? only leaves out Do you.
  assert.equal(tenseOf('Pass me the salt?', [['Pass', 'VERB', 0, 'root'], ['me', 'PRON', 1, 'iobj'], ['the', 'DET', 4, 'det'], ['salt', 'NOUN', 1, 'obj'], ['?', 'PUNCT', 1, 'punct']]), 'imperative');
  assert.equal(tenseOf('Run those prints again?', [['Run', 'VERB', 0, 'root'], ['those', 'DET', 3, 'det'], ['prints', 'NOUN', 1, 'obj'], ['again', 'ADV', 1, 'advmod'], ['?', 'PUNCT', 1, 'punct']]), 'imperative');
  assert.equal(tenseOf('Want some salt?', [['Want', 'VERB', 0, 'root'], ['some', 'DET', 3, 'det'], ['salt', 'NOUN', 1, 'obj'], ['?', 'PUNCT', 1, 'punct']]), 'simple-present');
  assert.equal(tenseOf('See the salt?', [['See', 'VERB', 0, 'root'], ['the', 'DET', 3, 'det'], ['salt', 'NOUN', 1, 'obj'], ['?', 'PUNCT', 1, 'punct']]), 'simple-present');
  // Bet has no past of its own in front of a clause. Slacken is no participle of slack. Behind than what is left is plain.
  assert.deepEqual(names('I bet she knew.', [['I', 'PRON', 2, 'nsubj'], ['bet', 'VERB', 0, 'root'], ['she', 'PRON', 4, 'nsubj'], ['knew', 'VERB', 2, 'ccomp']]), ['simple-present', 'simple-past']);
  assert.deepEqual(names("I'd rather die than surrender.", [['I', 'PRON', 4, 'nsubj'], ["'d", 'AUX', 4, 'aux'], ['rather', 'ADV', 4, 'advmod'], ['die', 'VERB', 0, 'root'], ['than', 'ADP', 6, 'mark'], ['surrender', 'VERB', 4, 'advcl']]), ['modal-infinitive', 'bare-infinitive']);
  assert.deepEqual(names('The winds slacken.', [['The', 'DET', 2, 'det'], ['winds', 'NOUN', 3, 'nsubj'], ['slacken', 'VERB', 0, 'root']]), ['simple-present']);
  assert.deepEqual(names('The sky has taken it.', [['The', 'DET', 2, 'det'], ['sky', 'NOUN', 4, 'nsubj'], ['has', 'AUX', 4, 'aux'], ['taken', 'VERB', 0, 'root'], ['it', 'PRON', 4, 'obj']]), ['present-perfect']);
  // Ain't is a verb wherever the parser hears a cry, and has done something with an object behind it.
  agree("Ain't no ghost.", [['Ai', 'INTJ', 4, 'discourse'], ["n't", 'PART', 1, 'advmod'], ['no', 'DET', 4, 'det'], ['ghost', 'NOUN', 0, 'root'], ['.', 'PUNCT', 4, 'punct']], "Ain't / no ghost.", ['simple-present', "Ain't"], ['complement', 'no ghost']);
  const aint = (...rest) => [['I', 'PRON', 4, 'nsubj'], ['ai', 'AUX', 4, 'aux'], ["n't", 'PART', 4, 'advmod'], ['invited', 'VERB', 0, 'root'], ...rest, ['.', 'PUNCT', 4, 'punct']];
  assert.equal(tenseOf("I ain't invited him.", aint(['him', 'PRON', 4, 'obj'])), 'present-perfect');
  assert.equal(tenseOf("I ain't invited.", aint()), 'passive-present');
  // Who has somebody called? But What is he called?, and What is he expected to say?
  assert.equal(tenseOf("Who's he called?", [['Who', 'PRON', 4, 'nsubj'], ...what('he', 'called').slice(1)]), 'present-perfect');
  agree("Who's she told?", [['Who', 'PRON', 4, 'obj'], ["'s", 'AUX', 4, 'aux:pass'], ['she', 'PRON', 4, 'nsubj:pass'], ...what('she', 'told').slice(3)], "Who's / she / told?", ['present-perfect', "'s"], ['present-perfect', 'told'], ['object', 'Who'], ['subject', 'she']);
  assert.equal(tenseOf("Whose car's he borrowed?", [['Whose', 'PRON', 2, 'nmod:poss'], ['car', 'NOUN', 5, 'obj'], ["'s", 'AUX', 5, 'aux'], ['he', 'PRON', 5, 'nsubj'], ['borrowed', 'VERB', 0, 'root'], ['?', 'PUNCT', 5, 'punct']]), 'present-perfect');
  assert.equal(only("What's he expected to say?", [['What', 'PRON', 6, 'obj'], ["'s", 'AUX', 4, 'punct'], ['he', 'PRON', 4, 'nsubj'], ['expected', 'VERB', 0, 'root'], ['to', 'PART', 6, 'mark'], ['say', 'VERB', 4, 'xcomp'], ['?', 'PUNCT', 4, 'punct']], 'form')[0][0], 'passive-present');
  // Whoever knows can be the one who feels bad, and only that one can forgive you.
  const knows = (who, verb, last) => [['I', 'PRON', 2, 'nsubj'], ['know', 'VERB', 0, 'root'], [who, 'PRON', 6, 'nsubj'], ['did', 'AUX', 6, 'aux'], ["n't", 'PART', 6, 'advmod'], ['steal', 'VERB', 2, 'ccomp'], ['it', 'PRON', 6, 'obj'], ['and', 'CCONJ', 9, 'cc'], [verb, 'VERB', 6, 'conj'], last, ['.', 'PUNCT', 2, 'punct']];
  assert.deepEqual(only("I know he didn't steal it and feel bad.", knows('he', 'feel', ['bad', 'ADJ', 9, 'xcomp']), 'form').map(([label]) => label), ['simple-present', 'simple-past']);
  assert.equal(tenseOf("I know you didn't steal it and forgive you.", knows('you', 'forgive', ['you', 'PRON', 9, 'obj'])), 'simple-present');
  assert.equal(tenseOf("I know he didn't steal it and leave us.", knows('he', 'leave', ['us', 'PRON', 9, 'obj'])), 'simple-past');
  // Messed-up tells how it is, and not what somebody did.
  assert.deepEqual(only('I know how messed-up it is.', [['I', 'PRON', 2, 'nsubj'], ['know', 'VERB', 0, 'root'], ['how', 'ADV', 4, 'advmod'], ['messed', 'VERB', 8, 'nsubj'], ['-', 'PUNCT', 6, 'punct'], ['up', 'ADP', 4, 'compound:prt'], ['it', 'PRON', 8, 'nsubj'], ['is', 'AUX', 2, 'ccomp'], ['.', 'PUNCT', 2, 'punct']], 'form').map(([label]) => label), ['simple-present', 'simple-present']);
  // What and why have a place in their own clause, however the parser hangs them.
  agree("That's what a ladder's for, isn't it?", [['That', 'PRON', 3, 'nsubj'], ["'s", 'AUX', 0, 'root'], ['what', 'PRON', 5, 'nsubj'], ['a', 'DET', 5, 'det'], ['ladder', 'NOUN', 2, 'nsubj'], ["'s", 'PUNCT', 5, 'punct'], ['for', 'ADP', 3, 'case'],
    [',', 'PUNCT', 7, 'punct'], ['is', 'AUX', 3, 'cop'], ["n't", 'PART', 11, 'advmod'], ['it', 'PRON', 3, 'obj'], ['?', 'PUNCT', 2, 'punct']], "That's / what / a ladder's for, / isn't / it?",
    ['simple-present', "'s"], ['simple-present', "'s"], ['simple-present', "isn't"], ['subject', 'That'], ['complement', 'what'], ['subject', 'a ladder'], ['subject', 'it']);
  agree('He asked what bells are for.', [['He', 'PRON', 2, 'nsubj'], ['asked', 'VERB', 0, 'root'], ['what', 'DET', 4, 'det'], ['bells', 'NOUN', 6, 'nsubj'], ['are', 'AUX', 6, 'cop'], ['for', 'ADP', 2, 'ccomp'], ['.', 'PUNCT', 2, 'punct']],
    'He / asked / what / bells / are for.', ['simple-past', 'asked'], ['simple-present', 'are'], ['subject', 'He'], ['complement', 'what'], ['subject', 'bells']);
  agree('What a coat you have!', [['What', 'PRON', 5, 'obj'], ['a', 'DET', 3, 'det'], ['coat', 'NOUN', 1, 'nsubj'], ['you', 'PRON', 5, 'nsubj'], ['have', 'VERB', 0, 'root'], ['!', 'PUNCT', 5, 'punct']],
    'What a coat / you / have!', ['simple-present', 'have'], ['object', 'What a coat'], ['subject', 'you']);
  assert.deepEqual(chunks('This is why we row.', [['This', 'PRON', 3, 'nsubj'], ['is', 'AUX', 3, 'cop'], ['why', 'ADV', 0, 'root'], ['we', 'PRON', 5, 'nsubj'], ['row', 'VERB', 3, 'advcl:relcl'], ['.', 'PUNCT', 3, 'punct']]), ['subject', 'verb', 'adverbial', 'subject', 'verb']);
  // Still speaks of the time and not of how wet, and an adverb is no part of a be that stands by itself.
  agree('The gate is still wet.', [['The', 'DET', 2, 'det'], ['gate', 'NOUN', 5, 'nsubj'], ['is', 'AUX', 5, 'cop'], ['still', 'ADV', 5, 'advmod'], ['wet', 'ADJ', 0, 'root'], ['.', 'PUNCT', 5, 'punct']],
    'The gate / is / still / wet.', ['simple-present', 'is'], ['subject', 'The gate'], ['complement', 'wet']);
  agree('They gave us both a map.', [['They', 'PRON', 2, 'nsubj'], ['gave', 'VERB', 0, 'root'], ['us', 'PRON', 2, 'iobj'], ['both', 'DET', 3, 'nmod:unmarked'], ['a', 'DET', 6, 'det'], ['map', 'NOUN', 2, 'obj'], ['.', 'PUNCT', 2, 'punct']],
    'They / gave / us both / a map.', ['simple-past', 'gave'], ['subject', 'They'], ['indirect-object', 'us both'], ['object', 'a map']);
  // A line can stop at be, with nothing behind it, and still names what it has.
  assert.deepEqual(only('That is', [['That', 'PRON', 2, 'nsubj'], ['is', 'AUX', 0, 'root']], 'role'), [['subject', [[0, 4]]]]);
  for (const [verb, whole, slashed] of [['go', 'go under', 'They / go under.'], ['row', 'row', 'They / row / under.']])
    agree(`They ${verb} under.`, [['They', 'PRON', 2, 'nsubj'], [verb, 'VERB', 0, 'root'], ['under', 'ADV', 2, 'advmod'], ['.', 'PUNCT', 2, 'punct']], slashed, ['simple-present', whole], ['subject', 'They']);
  // Guess what is a cry, and still a sentence: whoever is called behind it stands apart.
  assert.deepEqual(only('Guess what, boys?', [['Guess', 'VERB', 0, 'root'], ['what', 'PRON', 1, 'obj'], [',', 'PUNCT', 4, 'punct'], ['boys', 'NOUN', 1, 'vocative'], ['?', 'PUNCT', 1, 'punct']], 'boundary'), [['/', [[12, 12]]]]);
  // Words that hang from themselves or from each other end as well.
  assert.ok(only('She has thinks broken.', [['She', 'PRON', 2, 'nsubj'], ['has', 'VERB', 0, 'root'], ['thinks', 'VERB', 3, 'obj'], ['broken', 'VERB', 3, 'xcomp']], 'chunk').length);
  assert.ok(only('Ducks swim and dive.', [['Ducks', 'NOUN', 2, 'nsubj'], ['swim', 'VERB', 4, 'conj'], ['and', 'CCONJ', 4, 'cc'], ['dive', 'VERB', 2, 'conj']], 'chunk').length);
  const drop = [['Drop', 'VERB', 0, 'root'], ['the', 'DET', 3, 'det'], ['kids', 'NOUN', 1, 'obj'], ['off', 'ADP', 1, 'compound:prt']];
  assert.deepEqual(only('Drop the kids off.', drop, 'form'), [['imperative', [[0, 4]]]]);
  assert.deepEqual(only('Drop the kids off.', drop, 'chunk').filter(([label]) => label === 'verb'), [['verb', [[0, 4]]]]);
  assert.deepEqual(only('Will?', [['Will', 'PROPN', 0, 'root']], 'form'), []);
  assert.deepEqual(only('Mira looked up the chimney.', [
    ['Mira', 'PROPN', 2, 'nsubj'], ['looked', 'VERB', 0, 'root'], ['up', 'ADP', 5, 'case'],
    ['the', 'DET', 5, 'det'], ['chimney', 'NOUN', 2, 'obl'],
  ], 'expression'), []);
  assert.deepEqual(only('Mira looked up the schedule.', [
    ['Mira', 'PROPN', 2, 'nsubj'], ['looked', 'VERB', 0, 'root'], ['up', 'ADP', 2, 'compound:prt'],
    ['the', 'DET', 5, 'det'], ['schedule', 'NOUN', 2, 'obj'],
  ], 'expression'), [['look up', [[5, 14]]]]);
  assert.deepEqual(only('The bakers woke right up.', [
    ['The', 'DET', 2, 'det'], ['bakers', 'NOUN', 3, 'nsubj'], ['woke', 'VERB', 0, 'root'],
    ['right', 'ADV', 5, 'advmod'], ['up', 'ADV', 3, 'compound:prt'],
  ], 'expression'), [['wake up', [[11, 15], [22, 24]]]]);
  assert.deepEqual(only('We sorted the whole pile of receipts out.', [
    ['We', 'PRON', 2, 'nsubj'], ['sorted', 'VERB', 0, 'root'], ['the', 'DET', 5, 'det'],
    ['whole', 'ADJ', 5, 'amod'], ['pile', 'NOUN', 2, 'obj'], ['of', 'ADP', 7, 'case'],
    ['receipts', 'NOUN', 5, 'nmod'], ['out', 'ADP', 2, 'compound:prt'],
  ], 'expression'), [['sort something out', [[3, 9], [37, 40]]]]);
  assert.deepEqual(only('Mira ran into Leon.', [
    ['Mira', 'PROPN', 2, 'nsubj'], ['ran', 'VERB', 0, 'root'], ['into', 'ADP', 4, 'case'],
    ['Leon', 'PROPN', 2, 'obl'],
  ], 'expression'), [['run into', [[5, 13]]]]);
  assert.deepEqual(only('Mira ran into a neighbor.', [
    ['Mira', 'PROPN', 2, 'nsubj'], ['ran', 'VERB', 0, 'root'], ['into', 'ADP', 5, 'case'],
    ['a', 'DET', 5, 'det'], ['neighbor', 'NOUN', 2, 'obl'],
  ], 'expression'), [['run into', [[5, 13]]]]);
  assert.deepEqual(only('Mira ran into the tunnel.', [
    ['Mira', 'PROPN', 2, 'nsubj'], ['ran', 'VERB', 0, 'root'], ['into', 'ADP', 5, 'case'],
    ['the', 'DET', 5, 'det'], ['tunnel', 'NOUN', 2, 'obl'],
  ], 'expression'), []);
  assert.deepEqual(only('They kept the plans from Mira.', [
    ['They', 'PRON', 2, 'nsubj'], ['kept', 'VERB', 0, 'root'], ['the', 'DET', 4, 'det'],
    ['plans', 'NOUN', 2, 'obj'], ['from', 'ADP', 6, 'case'], ['Mira', 'PROPN', 2, 'obl'],
  ], 'expression'), [['keep something from', [[5, 9], [20, 24]]]]);
  assert.deepEqual(only('They kept her from Mira.', [
    ['They', 'PRON', 2, 'nsubj'], ['kept', 'VERB', 0, 'root'], ['her', 'PRON', 2, 'obj'],
    ['from', 'ADP', 5, 'case'], ['Mira', 'PROPN', 2, 'obl'],
  ], 'expression'), []);
  assert.deepEqual(only('We pair off with strangers.', [
    ['We', 'PRON', 2, 'nsubj'], ['pair', 'VERB', 0, 'root'], ['off', 'ADP', 2, 'compound:prt'],
    ['with', 'ADP', 5, 'case'], ['strangers', 'NOUN', 2, 'obl'],
  ], 'expression'), [['pair off with', [[3, 16]]]]);
  assert.deepEqual(only('We pair them off with strangers.', [
    ['We', 'PRON', 2, 'nsubj'], ['pair', 'VERB', 0, 'root'], ['them', 'PRON', 2, 'obj'],
    ['off', 'ADP', 2, 'compound:prt'], ['with', 'ADP', 6, 'case'], ['strangers', 'NOUN', 2, 'obl'],
  ], 'expression'), [['pair off with', [[3, 7], [13, 21]]]]);
  assert.deepEqual(only('We saw wolf spiders.', [
    ['We', 'PRON', 2, 'nsubj'], ['saw', 'VERB', 0, 'root'], ['wolf', 'NOUN', 4, 'compound'],
    ['spiders', 'NOUN', 2, 'obj'],
  ], 'expression'), [['wolf spider', [[7, 19]]]]);
  assert.deepEqual(only('We called it right off.', [
    ['We', 'PRON', 2, 'nsubj'], ['called', 'VERB', 0, 'root'], ['it', 'PRON', 2, 'obj'],
    ['right', 'ADV', 5, 'advmod'], ['off', 'ADV', 2, 'advmod'],
  ], 'expression'), [['call off', [[3, 9], [19, 22]]]]);
  assert.deepEqual(only('They count on the helper.', [
    ['They', 'PRON', 2, 'nsubj'], ['count', 'VERB', 0, 'root'], ['on', 'ADP', 5, 'case'],
    ['the', 'DET', 5, 'det'], ['helper', 'NOUN', 2, 'obl'],
  ], 'expression'), [['count on', [[5, 13]]]]);
  assert.deepEqual(only('They count on the platform.', [
    ['They', 'PRON', 2, 'nsubj'], ['count', 'VERB', 0, 'root'], ['on', 'ADP', 5, 'case'],
    ['the', 'DET', 5, 'det'], ['platform', 'NOUN', 2, 'nmod'],
  ], 'expression'), []);
  assert.deepEqual(only('They count ballots on Mondays.', [
    ['They', 'PRON', 2, 'nsubj'], ['count', 'VERB', 0, 'root'], ['ballots', 'NOUN', 2, 'obj'],
    ['on', 'ADP', 5, 'case'], ['Mondays', 'NOUN', 2, 'obl'],
  ], 'expression'), []);
  assert.deepEqual(only('We have to leave.', [
    ['We', 'PRON', 2, 'nsubj'], ['have', 'VERB', 0, 'root'], ['to', 'PART', 4, 'mark'],
    ['leave', 'VERB', 2, 'xcomp'],
  ], 'expression'), []);
  assert.deepEqual(only('They were in trouble.', [
    ['They', 'PRON', 4, 'nsubj'], ['were', 'AUX', 4, 'cop'], ['in', 'ADP', 4, 'case'],
    ['trouble', 'NOUN', 0, 'root'],
  ], 'expression'), [['be in trouble', [[5, 20]]]]);
  assert.deepEqual(only("We're in trouble.", [
    ['We', 'PRON', 4, 'nsubj'], ["'re", 'AUX', 4, 'cop'], ['in', 'ADP', 4, 'case'],
    ['trouble', 'NOUN', 0, 'root'],
  ], 'expression'), [['be in trouble', [[2, 16]]]]);
  assert.deepEqual(only('The leak was linked to rust.', [
    ['The', 'DET', 2, 'det'], ['leak', 'NOUN', 4, 'nsubj:pass'], ['was', 'AUX', 4, 'aux:pass'],
    ['linked', 'VERB', 0, 'root'], ['to', 'ADP', 6, 'case'], ['rust', 'NOUN', 4, 'obl'],
  ], 'expression'), [['be linked to', [[9, 22]]]]);
  assert.deepEqual(only('They sorted prints and out went the lights.', [
    ['They', 'PRON', 2, 'nsubj'], ['sorted', 'VERB', 0, 'root'], ['prints', 'NOUN', 2, 'obj'],
    ['and', 'CCONJ', 6, 'cc'], ['out', 'ADP', 2, 'compound:prt'], ['went', 'VERB', 2, 'conj'],
    ['the', 'DET', 8, 'det'], ['lights', 'NOUN', 6, 'nsubj'],
  ], 'expression'), []);
  assert.deepEqual(only('I collect badges.', [
    ['I', 'PRON', 2, 'nsubj'], ['collect', 'VERB', 0, 'root'], ['badges', 'NOUN', 2, 'obj'],
  ], 'expression'), []);
  assert.deepEqual(only('They sorted prints; then the lamps went out.', [
    ['They', 'PRON', 2, 'nsubj'], ['sorted', 'VERB', 0, 'root'], ['prints', 'NOUN', 2, 'obj'],
    ['then', 'ADV', 7, 'advmod'], ['the', 'DET', 6, 'det'], ['lamps', 'NOUN', 7, 'nsubj'],
    ['went', 'VERB', 2, 'parataxis'], ['out', 'ADP', 7, 'compound:prt'],
  ], 'expression'), []);
  assert.deepEqual(only('We wrote a roman numeral.', [
    ['We', 'PRON', 2, 'nsubj'], ['wrote', 'VERB', 0, 'root'], ['a', 'DET', 5, 'det'],
    ['roman', 'ADJ', 5, 'amod'], ['numeral', 'NOUN', 2, 'obj'],
  ], 'expression'), [['Roman numeral', [[11, 24]]]]);
  assert.deepEqual(only('All right, move the crate.', [
    ['All', 'ADV', 2, 'advmod'], ['right', 'ADJ', 3, 'parataxis'], ['move', 'VERB', 0, 'root'],
    ['the', 'DET', 5, 'det'], ['crate', 'NOUN', 3, 'obj'],
  ], 'expression'), []);
  assert.deepEqual(only('The driver is all right.', [
    ['The', 'DET', 2, 'det'], ['driver', 'NOUN', 5, 'nsubj'], ['is', 'AUX', 5, 'cop'],
    ['all', 'ADV', 5, 'advmod'], ['right', 'ADJ', 0, 'root'],
  ], 'expression'), [['all right', [[14, 23]]]]);
  assert.deepEqual(only('What is in the bag now?', [
    ['What', 'PRON', 5, 'nsubj'], ['is', 'AUX', 5, 'cop'], ['in', 'ADP', 5, 'case'],
    ['the', 'DET', 5, 'det'], ['bag', 'NOUN', 0, 'root'], ['now', 'ADV', 5, 'advmod'],
  ], 'expression'), []);
  assert.deepEqual(only('The contract is in the bag.', [
    ['The', 'DET', 2, 'det'], ['contract', 'NOUN', 6, 'nsubj'], ['is', 'AUX', 6, 'cop'],
    ['in', 'ADP', 6, 'case'], ['the', 'DET', 6, 'det'], ['bag', 'NOUN', 0, 'root'],
  ], 'expression'), [['in the bag', [[16, 26]]]]);
  assert.deepEqual(only('Please speak to Ezra.', [
    ['Please', 'ADV', 2, 'advmod'], ['speak', 'VERB', 0, 'root'],
    ['to', 'ADP', 4, 'case'], ['Ezra', 'PROPN', 2, 'obl'],
  ], 'expression'), []);
  assert.deepEqual(only('The invoice can speak to the discrepancy.', [
    ['The', 'DET', 2, 'det'], ['invoice', 'NOUN', 4, 'nsubj'], ['can', 'AUX', 4, 'aux'],
    ['speak', 'VERB', 0, 'root'], ['to', 'ADP', 7, 'case'], ['the', 'DET', 7, 'det'],
    ['discrepancy', 'NOUN', 4, 'obl'],
  ], 'expression'), [['speak to', [[16, 24]]]]);
  assert.deepEqual(only('I always lose track of time in the workshop.', [
    ['I', 'PRON', 3, 'nsubj'], ['always', 'ADV', 3, 'advmod'], ['lose', 'VERB', 0, 'root'],
    ['track', 'NOUN', 3, 'obj'], ['of', 'ADP', 6, 'case'], ['time', 'NOUN', 4, 'nmod'],
    ['in', 'ADP', 9, 'case'], ['the', 'DET', 9, 'det'], ['workshop', 'NOUN', 3, 'obl'],
  ], 'expression'), [['lose track of time', [[9, 27]]]]);
  assert.deepEqual(only('Mira collected silver lanterns.', [
    ['Mira', 'PROPN', 2, 'nsubj'], ['collected', 'VERB', 0, 'root'], ['silver', 'ADJ', 4, 'amod'],
    ['lanterns', 'NOUN', 2, 'obj'],
  ], 'expression'), [['silver lantern', [[15, 30]]]]);
  assert.deepEqual(only('Call Silver Lanterns tomorrow.', [
    ['Call', 'VERB', 0, 'root'], ['Silver', 'PROPN', 3, 'compound'], ['Lanterns', 'PROPN', 1, 'obj'],
    ['tomorrow', 'ADV', 1, 'advmod'],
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
  // No slash stands behind who speaks or what sounds.
  assert.deepEqual(labels(joined, 'boundary'), []);
  assert.ok(!joined.targets.some(({surface}) => surface === 'Nora' || surface === 'carried'));
  assert.equal(prepareUtterances('the parcels.', 'Nora stopped.”')[0].prefix, 0);
  assert.equal(prepareUtterances('- The parcels.', 'Nora carried')[0].prefix, 0);
  assert.equal(prepareUtterances('the parcels.', '♪ Nora sang')[0].prefix, 0);
  assert.equal(prepareUtterances('the parcels.', '– I waited.\n– Nora carried')[0].prefix, 13);
  // A subject pronoun starts its own clause instead of becoming an object of the open verb.
  assert.equal(prepareUtterances('You look beautiful.', 'They opened the door and found')[0].prefix, 0);
  assert.equal(prepareUtterances("I'm sure.", 'They opened the door and found')[0].prefix, 0);
  assert.equal(prepareUtterances('You, sir.', 'They opened the door and found')[0].prefix, 31);
  // So does a verb with a capital, unless the last line waits for one.
  assert.equal(prepareUtterances('Hide the map!', 'They rowed back to the pier')[0].prefix, 0);
  assert.equal(prepareUtterances('hide the map!', 'They rowed back and')[0].prefix, 20);
  assert.equal(prepareUtterances('Hide the map!', 'They wanted to')[0].prefix, 15);
  assert.deepEqual(labels(analyze('repaired the clock.', dictionary, {previousCue: 'Nora has'}), 'form'),
    [['present-perfect', [[0, 8]]]]);

  const structure = result => result.items.filter(item => ['role', 'boundary', 'chunk'].includes(item.kind));
  const shown = (text, options) => structure(analyze(text, dictionary, options));
  for (const [text, previousCue] of [
    ["He's upstairs with the doctors."], ['over an hour, Hopper.', 'I have been waiting here'],
    ['of me to say how happy I am?', 'Would it be terribly unconstitutional'],
    ['Slow down.'], ["Let's get him back on his feet."], ['He is... close.'],
    ['[door closes] He is nearby.”'], ['upstairs with the doctors.', 'He is...'],
    ['♪ I need a sex education right away ♪ He is upstairs.'],
    ["As I'm sure you all know,"], ['I guess that...'], ['I was there—'], ['I was there…'],
  ]) assert.ok(shown(text, {previousCue}).length, text);
  for (const text of [
    'Very good.', 'No vulnerability.', 'A malignant tumor.', '-How often?\n-All the time.',
    'lawfully begotten,\nthe dignities of Baron Greenwich,', '♪ I need a sex education right away ♪', '[crowd cheering outside]',
    'Painting the wall.', 'To leave now.', 'Gone home.',
  ]) assert.deepEqual(shown(text), [], text);

  const lyrics = '♪ I need a sex education right away ♪';
  assert.ok(shown(`${lyrics} He is upstairs.`).every(({ranges}) => ranges[0][0] > lyrics.length));
  for (const [first, second, showSecond] of [
    ['The party needs me.', 'The country needs me.', true],
    ["-It's a beautiful morning for duck.", '-What?'],
    ['Thanks for everything, Mum.', 'Uh, Jean. Jean. Definitely Jean.'],
    ["I'll let you off.", 'This time.'],
  ]) {
    const both = shown(`${first}\n${second}`);
    assert.ok(both.some(({ranges}) => ranges[0][0] < first.length), first);
    assert.equal(both.some(({ranges}) => ranges[0][0] > first.length), Boolean(showSecond), second);
  }

  const previous = "I'm happy to say the procedure went well,";
  const current = "and that His Majesty's immediate\npost-operative condition is satisfactory.";
  const subject = "His Majesty's immediate\npost-operative condition";
  assert.ok(shown(previous).length);
  const carried = prepareUtterances(current, previous)[0].text;
  const carriedParse = parse(carried, [
    ['I', 'PRON', 3, 'nsubj'], ["'m", 'AUX', 3, 'cop'], ['happy', 'ADJ', 0, 'root'],
    ['to', 'PART', 5, 'mark'], ['say', 'VERB', 3, 'xcomp'], ['the', 'DET', 7, 'det'],
    ['procedure', 'NOUN', 8, 'nsubj'], ['went', 'VERB', 5, 'ccomp'], ['well', 'ADV', 8, 'advmod'],
    ['and', 'CCONJ', 20, 'cc'], ['that', 'SCONJ', 20, 'mark'], ['His', 'PRON', 13, 'nmod:poss'],
    ['Majesty', 'PROPN', 18, 'nmod:poss'], ["'s", 'PART', 13, 'punct'], ['immediate', 'ADJ', 18, 'amod'],
    ['post', 'ADJ', 17, 'amod'], ['operative', 'ADJ', 18, 'amod'], ['condition', 'NOUN', 20, 'nsubj'],
    ['is', 'AUX', 20, 'cop'], ['satisfactory', 'ADJ', 8, 'conj'],
  ]);
  for (const options of [{previousCue: previous}, {previousCue: previous, parse: [carriedParse], mapDependencies}]) {
    assert.deepEqual(shown(current, options).filter(item => item.kind === 'role' && item.label === 'subject')
      .map(({ranges}) => ranges.map(([a, b]) => current.slice(a, b)).join(' ')), [subject]);
  }

  const fragment = [['Yes', 'INTJ', 3, 'discourse'], ['blue', 'ADJ', 3, 'amod'], ['ribbons', 'NOUN', 0, 'root']];
  const command = [['Slow', 'VERB', 0, 'root'], ['down', 'ADP', 1, 'compound:prt']];
  const noPredicate = 'Yes, blue ribbons.';
  const mixed = `${noPredicate} Slow down.`;
  const tree = parse(mixed, [...fragment, ...command]).map(({tokens}) => ({tokens}));
  assert.deepEqual(shown(noPredicate, {parse: [parse(noPredicate, fragment)], mapDependencies}), []);
  assert.ok(shown('Slow down...', {parse: [parse('Slow down...', command)], mapDependencies}).length);
  assert.ok(shown(mixed, {parse: [tree], mapDependencies}).every(({ranges}) => ranges[0][0] > noPredicate.length));
  assert.ok(shown(mixed, {parse: [tree], mapDependencies}).some(({kind}) => kind === 'chunk'));
  // Survive and have take a stretch of time, give in one morning says when, and a ship flies itself.
  const spoken = (text, tree) => only(text, tree, 'role').map(([name, [[a, b]]]) => [name, text.slice(a, b)]);
  const timed = (text, tree, at) => {
    const parsed = parse(text, tree);
    parsed[0].tokens[at].time = true;
    return labels(analyze(text, dictionary, {parse: [parsed], mapDependencies}), 'role').map(([name, [[a, b]]]) => [name, text.slice(a, b)]);
  };
  assert.deepEqual(timed('Has it survived the morning?', [['Has', 'AUX', 3, 'aux'], ['it', 'PRON', 3, 'nsubj'], ['survived', 'VERB', 0, 'root'], ['the', 'DET', 5, 'det'], ['morning', 'NOUN', 3, 'obl:unmarked'], ['?', 'PUNCT', 3, 'punct']], 4),
    [['subject', 'it'], ['object', 'the morning']]);
  assert.deepEqual(timed("She'll give in one morning.", [['She', 'PRON', 4, 'nsubj'], ["'ll", 'AUX', 4, 'aux'], ['give', 'VERB', 0, 'root'], ['in', 'ADP', 3, 'compound:prt'], ['one', 'NUM', 6, 'nummod'], ['morning', 'NOUN', 3, 'obj'], ['.', 'PUNCT', 3, 'punct']], 5),
    [['subject', 'She']]);
  assert.deepEqual(spoken('The ship flies itself.', [['The', 'DET', 2, 'det'], ['ship', 'NOUN', 3, 'nsubj'], ['flies', 'VERB', 0, 'root'], ['itself', 'PRON', 3, 'obj'], ['.', 'PUNCT', 3, 'punct']]),
    [['subject', 'The ship'], ['object', 'itself']]);
  // I'll go myself: a person's self behind a verb that the parse gives no object stays as the parser has it.
  assert.deepEqual(spoken('He came himself.', [['He', 'PRON', 2, 'nsubj'], ['came', 'VERB', 0, 'root'], ['himself', 'PRON', 2, 'obl:unmarked'], ['.', 'PUNCT', 2, 'punct']]),
    [['subject', 'He']]);
  // Got back Monday: a day by name says when, and a verb that has its place already takes no span of time.
  assert.deepEqual(spoken('We got back Monday.', [['We', 'PRON', 2, 'nsubj'], ['got', 'VERB', 0, 'root'], ['back', 'ADV', 2, 'advmod'], ['Monday', 'PROPN', 2, 'obl:unmarked'], ['.', 'PUNCT', 2, 'punct']]),
    [['subject', 'We']]);
  // Call us a taxi asks for one; He called me a liar names me.
  assert.deepEqual(spoken('Call us a taxi.', [['Call', 'VERB', 0, 'root'], ['us', 'PRON', 1, 'obj'], ['a', 'DET', 4, 'det'], ['taxi', 'NOUN', 1, 'obj'], ['.', 'PUNCT', 1, 'punct']]),
    [['indirect-object', 'us'], ['object', 'a taxi']]);
  assert.deepEqual(spoken('He called me a liar.', [['He', 'PRON', 2, 'nsubj'], ['called', 'VERB', 0, 'root'], ['me', 'PRON', 2, 'obj'], ['a', 'DET', 5, 'det'], ['liar', 'NOUN', 2, 'obj'], ['.', 'PUNCT', 2, 'punct']]),
    [['subject', 'He'], ['object', 'me'], ['complement', 'a liar']]);
  // Two objects side by side are who gets and what is given, but call him Bob makes the second of the first.
  assert.deepEqual(spoken('She baked the neighbors a pie.', [['She', 'PRON', 2, 'nsubj'], ['baked', 'VERB', 0, 'root'], ['the', 'DET', 4, 'det'], ['neighbors', 'NOUN', 2, 'obj'], ['a', 'DET', 6, 'det'], ['pie', 'NOUN', 2, 'obj'], ['.', 'PUNCT', 2, 'punct']]),
    [['subject', 'She'], ['indirect-object', 'the neighbors'], ['object', 'a pie']]);
  assert.deepEqual(spoken('They call him Bob.', [['They', 'PRON', 2, 'nsubj'], ['call', 'VERB', 0, 'root'], ['him', 'PRON', 2, 'obj'], ['Bob', 'PROPN', 2, 'obj'], ['.', 'PUNCT', 2, 'punct']]),
    [['subject', 'They'], ['object', 'him'], ['complement', 'Bob']]);
  // For him to say takes the one who says it as a preposition does.
  assert.deepEqual(only('It is hard for him to say no.', [['It', 'PRON', 3, 'expl'], ['is', 'AUX', 3, 'cop'], ['hard', 'ADJ', 0, 'root'], ['for', 'SCONJ', 7, 'mark'], ['him', 'PRON', 7, 'nsubj'],
    ['to', 'PART', 7, 'mark'], ['say', 'VERB', 3, 'csubj'], ['no', 'INTJ', 7, 'obj']], 'chunk').filter(([name]) => name === 'prepositional-phrase'), [['prepositional-phrase', [[11, 18]]]]);
  // Live here rent-free: free in a hyphenated word tells how it is done.
  assert.deepEqual(only('He lived there rent-free.', [['He', 'PRON', 2, 'nsubj'], ['lived', 'VERB', 0, 'root'], ['there', 'ADV', 2, 'advmod'], ['rent', 'NOUN', 6, 'obl:unmarked'], ['-', 'PUNCT', 4, 'punct'],
    ['free', 'ADJ', 2, 'advmod'], ['.', 'PUNCT', 2, 'punct']], 'chunk').filter(([name]) => name === 'adverbial'), [['adverbial', [[9, 14]]], ['adverbial', [[15, 24]]]]);
  // Get that down, okay?: the particle behind the object has no name, although the parser calls it a complement.
  assert.deepEqual(only('Get that down, okay?', [['Get', 'VERB', 0, 'root'], ['that', 'PRON', 1, 'obj'], ['down', 'ADV', 1, 'xcomp'], [',', 'PUNCT', 5, 'punct'], ['okay', 'INTJ', 1, 'discourse'], ['?', 'PUNCT', 1, 'punct']], 'chunk'),
    [['verb', [[0, 3]]], ['object', [[4, 8]]]]);
  // Say "over" when you are done: when opens a clause of its own behind what is said.
  assert.deepEqual(only('Say "over" when you are done.', [['Say', 'VERB', 0, 'root'], ['"', 'PUNCT', 3, 'punct'], ['over', 'ADV', 1, 'ccomp'], ['"', 'PUNCT', 3, 'punct'], ['when', 'ADV', 7, 'advmod'], ['you', 'PRON', 7, 'nsubj'],
    ['are', 'AUX', 7, 'cop'], ['done', 'ADJ', 1, 'ccomp'], ['.', 'PUNCT', 1, 'punct']], 'chunk').filter(([name]) => name === 'conjunction'), [['conjunction', [[11, 15]]]]);
  // Both opens the two clauses that and joins.
  assert.deepEqual(only('She knows both where he went and why.', [['She', 'PRON', 2, 'nsubj'], ['knows', 'VERB', 0, 'root'], ['both', 'CCONJ', 4, 'cc:preconj'], ['where', 'ADV', 6, 'advmod'],
    ['he', 'PRON', 6, 'nsubj'], ['went', 'VERB', 2, 'ccomp'], ['and', 'CCONJ', 8, 'cc'], ['why', 'ADV', 4, 'conj']], 'chunk').filter(([name]) => name === 'conjunction'), [['conjunction', [[10, 14]]], ['conjunction', [[29, 32]]]]);
}

integration().then(() => console.log('Verb, expression, and dependency integration rules passed.')).catch(error => {
  console.error(error);
  process.exitCode = 1;
});
