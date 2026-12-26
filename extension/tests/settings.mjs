import assert from 'node:assert/strict';
import {appearance, forget, formerLevel, settings, setSaved, showMeaning, serialize, sortRows} from '../preferences.mjs';
import {chooseLanguage} from '../locale.mjs';
const noun = {pos:'noun'};
const preset = settings({level:0});
assert.deepEqual([preset.topSize,preset.mainSize,preset.belowSize],[15,32,16]);
assert.deepEqual([preset.position,preset.background,preset.pauseOnLookup],['original',false,false]);
const custom = {'option:position':'up','option:background':true,'option:pauseOnLookup':true,level:'none',
  'option:topColor':'#123456','option:mainSize':48,'option:belowFont':'serif'};
const opts = settings(custom);
assert.deepEqual([opts.position,opts.background,opts.pauseOnLookup],['up',true,true]);
assert.deepEqual([preset.topColor,preset.verbColor],['#8ed6ff','#ffaac1']);
assert.equal(settings({'option:topColor':'#135790'}).verbColor,'#135790');
assert.deepEqual([opts.topColor,opts.verbColor,opts.mainSize,opts.belowFont],['#123456','#123456',48,'serif']);
// Arial was once offered for the Korean lines, where it draws nothing of its own.
assert.deepEqual((o => [o.topFont,o.belowFont,o.mainFont])(settings({'option:topFont':'Arial','option:belowFont':'Arial','option:mainFont':'Arial'})),['sans-serif','sans-serif','Arial']);
custom['option:verbColor'] = '#abcdef';
assert.equal(settings(custom).verbColor,'#abcdef');
assert.equal(settings(custom).topColor,'#123456');
for (const key of Object.keys(appearance)) delete custom['option:'+key];
assert.deepEqual(settings(custom),{...settings({level:'none'}),pauseOnLookup:true});
// The screen theme follows the system until chosen, and "기본 모양으로" must not reset it.
assert.equal(preset.theme,'auto');
assert.equal(settings({'option:theme':'dark'}).theme,'dark');
assert.ok(!('theme' in appearance));
for (const key of ['roles','slash','chunks','verbs','tense']) assert.ok(preset[key]);
for (const lines of [false,true]) for (const brackets of [false,true]) {
  const old = {'option:secondName':'side','option:slash':false};
  const o = settings({...old,...lines && {'option:lines':true},...brackets && {'option:brackets':true}});
  assert.deepEqual([o.lines,o.brackets,o.secondName,o.slash],[lines,brackets,'side',false]);
}
// The second name of a word stands above the first until the reader chooses beside it or none. Settings saved earlier have no such choice.
assert.deepEqual([preset.secondName,opts.secondName,settings({'option:topSize':20}).secondName],['above','above','above']);
assert.deepEqual(['side','off'].map(choice => settings({'option:secondName':choice,'option:topSize':20})).map(o => [o.secondName,o.topSize]),[['side',20],['off',20]]);
assert.equal(preset.phrasal,true);
assert.equal(preset.pair,true);
assert.equal(settings({'option:pair':false}).pair,false);
// The meaning of a tense needs its name, and a stored choice survives while the name is off.
assert.deepEqual([{},{'option:tense':false},{'option:feeling':false}].map(store => settings(store).feeling),[true,false,false]);
const changed = settings({level:3, 'option:noun':false});
assert.ok(showMeaning(noun,400,preset));
assert.ok(!showMeaning(noun,400,settings({level:1})));
// The two ends of the scale: every meaning of the kinds that are on, and none. A rule for the word comes first.
const all = settings({level:'all'}), none = settings({level:'none'});
assert.ok(showMeaning(noun,1,all));
assert.ok(!showMeaning(noun,1,all,'hide'));
assert.ok(!showMeaning(noun,1,{...all,noun:false}));
for (const item of [noun,{pos:'other',senses:['우리']},{family:'idiom'}]) {
  assert.ok(!showMeaning(item,undefined,{...none,other:true}));
  assert.ok(showMeaning(item,1,none,'show'));
}
// What the two former switches showed. Without a rule for the word, meanings switched off stayed off.
assert.deepEqual([{},{level:3},{'option:auto':true},{'option:extraMeanings':false},{'option:extraMeanings':true,level:3},
  {'option:auto':false},{'option:auto':false,'option:extraMeanings':true,level:0}].map(formerLevel),
  [undefined,undefined,undefined,undefined,'all','none','none']);
assert.ok(!showMeaning(noun,400,preset,'hide'));
assert.ok(showMeaning(noun,1,changed,'show'));
assert.ok(!showMeaning(noun,9999,changed));
// Prepositions and the other small words are among the most common, so once chosen they show at every level but none.
for (const pos of ['other','prep']) {
  const small = {pos,senses:['우리']}, chosen = {['option:'+pos]:true};
  assert.ok(!showMeaning(small,1,settings({level:'all'})));
  for (const level of ['all',0,1,2,3]) assert.ok(showMeaning(small,1,settings({level,...chosen})),pos+' '+level);
  assert.ok(!showMeaning(small,1,settings({level:'none',...chosen})));
  assert.ok(!showMeaning(small,1,settings(chosen),'hide'));
}
assert.ok(!showMeaning({pos:'other',senses:[]},1,settings({'option:other':true})));
const idiom = {family:'idiom'};
assert.ok(showMeaning(idiom,0,settings({})));
assert.ok(showMeaning(idiom,0,settings({configured:true})));
assert.ok(!showMeaning(idiom,0,settings({configured:true,'option:idiom':false})));
const rows = [{word:'give up',meaning:'포기하다',sentence:'"Yes, I\ngave it up."',title:'한국어'},
  {word:'zz',meaning:'',sentence:'=123',title:'A\tB'}];
assert.ok(serialize(rows,false).includes(`"zz","","'=123","A\tB"`));
// A spreadsheet would take a line of dialogue for a formula. Anki shows it as it is.
for (const sentence of ['- Are you there?','-Are you there?','+1','@home']) {
  const row = {word:'w',meaning:'',sentence,title:''};
  assert.ok(serialize([row],false).endsWith(`"w","","'${sentence}",""`));
  assert.ok(serialize([row],true).endsWith(`"w"\t"${sentence}"`));
}
// Anki matches `#columns:` names to the note's fields and sends the unmatched column to the tags.
assert.ok(serialize(rows,true).startsWith('#separator:tab\n#html:false\n"give up"'));
assert.ok(serialize(rows,true).endsWith('"give up"\t"포기하다\n""Yes, I\ngave it up.""\n한국어"\r\n"zz"\t"=123\nA\tB"'));
// Lists put the newest first, push undated legacy rows last, and never mutate the stored rows.
const dated = [{word:'b',addedAt:2},{word:'old'},{word:'a',addedAt:2},{word:'c',addedAt:9},{word:'Zed'}];
assert.deepEqual(sortRows(dated,'new').map(row => row.word),['c','a','b','old','Zed']);
assert.deepEqual(sortRows(dated,'old').map(row => row.word),['a','b','c','old','Zed']);
assert.deepEqual(sortRows(dated,'word').map(row => row.word),['a','b','c','old','Zed']);
assert.deepEqual(dated.map(row => row.word),['b','old','a','c','Zed']);
assert.deepEqual(sortRows([],'new'),[]);
// A title that arrives after a word was saved is there once the word is put back, from any sentence.
const stored = {}, episode = {title:''};
globalThis.chrome = {storage:{local:{set:async rows => { Object.assign(stored,rows); }, remove:async key => { delete stored[key]; }}}};
const line = text => ({text, language:'ko', sensesOf:() => ['금고','안전한','무사한'], get title() { return episode.title; }});
const saves = ['castle','lantern'].map(word => ({item:{word,senses:['뜻']},cue:line(`The ${word} fell.`)}));
for (const {item,cue} of saves) await setSaved(stored,item,cue,true);
episode.title = '달빛 항구';
for (const [i,{item,cue}] of saves.entries()) {
  const place = i ? {text:'Another line.',title:'다른 작품'} : cue;
  await setSaved(stored,item,place,false);
  await setSaved(stored,item,place,true);
  assert.deepEqual([stored['saved:'+item.word].sentence,stored['saved:'+item.word].title],[cue.text,'달빛 항구']);
}
// Once the row is off the screen, the word starts anew.
await setSaved(stored,saves[0].item,{language:'ko'},false);
forget();
await setSaved(stored,saves[0].item,{language:'ko',sensesOf:() => []},true);
assert.equal(stored['saved:castle'].sentence,'');
// The sense read in the sentence leads, and no other is lost, not even one of another part of speech.
const safe = {word:'safe',senses:['안전한','무사한']};
await setSaved(stored,safe,line('He opened the safe.'),true);
await setSaved(stored,{...safe,word:'vault'},{language:'ko',sensesOf:() => []},true);
assert.deepEqual([stored['saved:safe'].meaning,stored['saved:vault'].meaning],['안전한 · 무사한 · 금고','안전한 · 무사한']);
// Reserved test tags; no additional language pack is shipped.
const languages = {ko:{tag:'ko'}, qaa:{tag:'qaa'}, 'qaa-za':{tag:'qaa-ZA'}};
assert.equal(chooseLanguage(languages,undefined,'qaa-ZA').tag,'qaa-ZA');
assert.equal(chooseLanguage(languages,undefined,'qaa-XA').tag,'qaa');
assert.equal(chooseLanguage(languages,undefined,'en-US').tag,'ko');
assert.equal(chooseLanguage(languages,'ko','qaa-ZA').tag,'ko');
assert.equal(chooseLanguage(languages,'QAA-za','en-US').tag,'qaa-ZA');
assert.equal(chooseLanguage(languages,'constructor','qaa-XA').tag,'qaa');
console.log('settings, exceptions, multiline exports and language selection passed');
