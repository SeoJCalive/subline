import assert from 'node:assert/strict';
import {respell} from '../spelling.mjs';

const index = {entries:{'burn|verb':['태우다'],'morning|noun':['아침'],'cause|noun':['원인'],'cause|verb':['일으키다'],'because|conj':['왜냐하면'],'them|pron':['그들을'],'so|adv':['너무'],'good|adj':['좋은'],
  'oh|intj':['오'],'lemme|verb':['하게 해 줘'],'kinda|adv':['좀'],'guard|noun':['경비원'],'watch|verb':['지켜보다'],'takin|noun':['타킨'],'take|verb':['가져가다'],'the|det':['그'],'be|verb':['이다'],'cold|adj':['추운'],'at|prep':['에'],'dawn|noun':['새벽'],'i|pron':['나'],'not|adv':['아니다'],'get|verb':['받다'],'up|adv':['위로']},
  forms:{'burning|verb':'burn',"'cause|conj":'because',"'em|pron":'them','em|pron':'them','coulda|verb':"could've",'guards|noun':'guard','taking|verb':'take','is|verb':'be'},verbs:new Set(['burn','watch','take','be'])};
const plain = (text, previous) => respell(text,index,previous).text;
for (const [written,usual] of [["The barn is burnin'.",'The barn is burning.'],["Good mornin', Ada.",'Good morning, Ada.'],["We're takin' it.","We're taking it."],
  ["Leave 'em, 'cause I said so.",'Leave them, because I said so.'],['’Cause it’s cold.',"Because it's cold."],["'Cause, you watch.",'Because, you watch.'],['He coulda burned it.',"He could've burned it."],
  ['Lemme watch.','Let me watch.'],['I dunno.',"I don't know."],['Dunno, Ada.',"I don't know, Ada."],["Whatcha burnin'?",'What are you burning?'],['Whatcha want?','What do you want?'],["'Tis cold.",'It is cold.'],
  ['Get outta here!','Get out of here!'],['You hafta watch.','You have to watch.'],['Soooo cold.','So cold.'],['A goood guard.','A good guard.'],['Ohhh, Ada!','Oh, Ada!'],
  ['The 1st guard.','The first guard.'],['On June 1st at dawn.','On June 1st at dawn.'],['She said, “No.”','She said, "No."'],['He is "cold" at dawn.','He is cold at dawn.'],['Wait…','Wait...'],
  ['Get rid\nof it.','Get rid of it.'],['Watch it.\nBurn it.','Watch it.\nBurn it.'],
  ['THE GUARDS WATCH HESTER.','The guards watch Hester.'],["DON'T WATCH\nTHE DAWN.","Don't watch the dawn."],['HESTER: GET UP! I\'M COLD.','HESTER: Get up! I\'m cold.'],['NASA!','NASA!'],['watch it. burn it.','Watch it. Burn it.'],['and burn it.','and burn it.']])
  assert.equal(plain(written),usual,written);
// Another word, a quotation, a name and a word of its own stay as they are.
for (const text of ['The cause is cold.',"The guards' dawn.","He said, 'Burn it.'",'World War III.','Mmm, good.','She said "cold" twice.','She yelled "cold" twice.','A lemme-watch guard.',"Will-o'-the-wisp."]) assert.equal(plain(text),text,text);
// A line in small letters goes on with the last one, unless that has no capitals either.
assert.equal(plain('watch it.','The guards'),'watch it.');
assert.equal(plain('watch it.','it is cold.'),'Watch it.');

// What is found in the usual spelling lies on the words that the subtitle has.
function restored(written, items, words = []) {
  const {text,restore} = respell(written,index), at = part => {
    const from = text.indexOf(part);
    return [from,from+part.length];
  };
  const cue = restore({text,items:items.map(([kind,label,...parts]) => ({kind,label,ranges:kind === 'boundary' ? [[at(parts[0])[0],at(parts[0])[0]]] : parts.map(at)})),
    words:words.map(([word,part,extra]) => ({word,pos:'other',senses:[],ranges:[at(part)],...extra}))});
  return {items:cue.items.map(({kind,label,ranges}) => [kind,label,...ranges.map(([a,b]) => a === b ? a : written.slice(a,b))]),words:cue.words.map(({word,ranges}) => [word,...ranges.map(r => written.slice(...r))])};
}
assert.deepEqual(restored("Burn 'em at dawn.",[['chunk','object','them'],['boundary','/','them'],['boundary','/','at']],[['them','them'],['dawn','dawn']]),
  {items:[['chunk','object',"'em"],['boundary','/',5],['boundary','/',9]],words:[['them',"'em"],['dawn','dawn']]});
// Lemme is one verb and one word, and an expression around it keeps the rest.
assert.deepEqual(restored('Lemme watch.',[['chunk','verb','Let'],['form','imperative','Let'],['chunk','object','me'],['role','object','me'],['boundary','/','me'],['chunk','verb','watch'],['boundary','/','watch']],[['let','Let'],['me','me'],['watch','watch']]),
  {items:[['chunk','verb','Lemme'],['form','imperative','Lemme'],['chunk','verb','watch'],['boundary','/',6]],words:[['lemme','Lemme'],['watch','watch']]});
assert.deepEqual(restored('Get outta here!',[],[['get out of here','Get out of here',{family:'idiom'}],['out','out']]).words,[['get out of here','Get outta here'],['outta','outta']]);
assert.deepEqual(respell('She is sorta cold.',index).adverbs,[{word:'sort of',ranges:[[7,12]]}]);
console.log('Spellings and the ranges behind them passed');
