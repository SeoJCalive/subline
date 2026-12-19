import assert from 'node:assert/strict';
import {automatic, markMeanings} from '../meanings.mjs';
import {settings} from '../preferences.mjs';

const names = new Set(['grant']);
function single(text, surface, upos, deprel, sense, store={}) {
  const start = text.indexOf(surface), ranges = [[start,start+surface.length]];
  const item = {ranges, pos:upos === 'VERB' ? 'verb' : 'noun', word:surface.toLowerCase(), senses:[sense]};
  markMeanings(text,[{surface,upos,deprel,ranges}],[item],{},names);
  const shown = [...automatic([item],new Map(),settings(store),store)];
  assert.deepEqual(item.senses,[sense]); // Full lookup is independent of auto display.
  return shown.flatMap(w => w.senses);
}
const name = ['Hey, Grant!', 'Grant', 'PROPN', 'vocative', '보조금'];
assert.deepEqual(single(...name),[]);
assert.deepEqual(single(...name,{'rule:grant':'show'}),['보조금']);
assert.deepEqual(single('The Grant is ready.', 'Grant','PROPN','nsubj','보조금'),['보조금']);
assert.deepEqual(single('Grant me a wish.', 'Grant','VERB','root','허락하다'),['허락하다']);
assert.deepEqual(single('Why the hell not?', 'hell','NOUN','obj','지옥'),['도대체']);
assert.deepEqual(single('So damn cold!', 'damn','ADV','advmod','저주하다'),['엄청']);
assert.deepEqual(single('They damn the deal.', 'damn','VERB','root','저주하다'),['저주하다']);
assert.deepEqual(single('Your Honor, please.', 'Honor','NOUN','vocative','명예'),['재판장님']);
assert.deepEqual(single('Well, enough.', 'Well','ADV','discourse','잘'),[]);

assert.deepEqual(single('Hello, sweetheart!', 'sweetheart','NOUN','vocative','연인'),['자기야','얘야']);
assert.deepEqual(single('My sweetheart came.', 'sweetheart','NOUN','nsubj','연인'),['연인']);
assert.deepEqual(single('Absolutely!', 'Absolutely','ADV','root','전적으로'),['물론이지']);
assert.deepEqual(single('Absolutely silent.', 'Absolutely','ADV','advmod','전적으로'),['전적으로']);
assert.deepEqual(single('A freaking mess!', 'freaking','VERB','acl','기겁하다'),['빌어먹을']);
assert.deepEqual(single('I am freaking out.', 'freaking','VERB','root','기겁하다'),['기겁하다']);

function charge(text, object) {
  const ranges = [[0,6]], word = 'charge', pos = 'verb';
  const token = {surface:word,ranges,pos,object};
  const item = {word,pos,ranges,senses:['청구하다']};
  markMeanings(text,[token],[item],{},names);
  return item.display?.[0];
}
assert.equal(charge('Charge her with fraud.', 'her'),'기소하다');
assert.equal(charge('Charge her $10.', 'her'),'청구하다');
assert.equal(charge('Charge the phone.', 'phone'),'충전하다');

function idiom(text, parts, key, store={}) {
  let end = 0;
  const tokens = parts.map(surface => {
    const start = text.indexOf(surface,end);
    end = start+surface.length;
    return {surface,ranges:[[start,end]]};
  });
  const words = tokens.map(({surface,ranges}) => ({ranges,word:surface === 'changed' ? 'change' : surface,
    pos:surface === 'changed' ? 'verb' : 'noun', senses:['단어']}));
  markMeanings(text,tokens,words,{[key+'|phrase']:['표현']},names,{[key]:'phrase'});
  return [...automatic(words,new Map(),settings(store),store)].filter(w=>w.word === key).map(w=>w.ranges[0]);
}
const mind = [['changed','her','mind'],"change one's mind"];
assert.deepEqual(idiom('She changed her mind.',...mind),[[4,20]]);
assert.deepEqual(idiom('She changed her mind.',...mind,{'rule:mind':'show'}),[]);
assert.deepEqual(idiom('She changed, her mind.',...mind),[]);
assert.deepEqual(idiom('She changed her\nmind.',...mind),[]);
assert.deepEqual(idiom('She changed the mind.', ['changed','the','mind'],mind[1]),[]);
assert.deepEqual(idiom('don’t mention it', ['do','n’t','mention','it'],"don't mention it"),[[0,16]]);
assert.deepEqual(idiom("for God's sake!", ['for','God',"'s",'sake'],"for god's sake"),[[0,14]]);
assert.deepEqual(idiom('as a matter of fact', ['as','a','matter','of','fact'],'as a matter of fact'),[[0,19]]);

function compound(text, store={}, ranks=new Map(), skip=false) {
  const tokens = [...text.matchAll(/\w+/g)].map(({0:surface,index}) => ({surface,ranges:[[index,index+surface.length]]}));
  const words = tokens.map(({surface,ranges}) => ({word:surface.replace(/s$/,''),pos:'noun',ranges,senses:['단어']}));
  const fixed = {'ice cream':'noun','ice cream cone':'noun'};
  markMeanings(text,tokens,words,{'ice cream|noun':['아이스크림'],'ice cream cone|noun':['아이스크림 콘']},names,fixed);
  if (skip) words.splice(1,1); // Already consumed by an enabled group.
  return [...automatic(words,ranks,settings(store),store)].map(w => w.word);
}
assert.deepEqual(compound('ice cream cones'),['ice cream cone']);
assert.deepEqual(compound('ice cream cones',{'rule:cream':'hide'}),['ice','cone']);
assert.deepEqual(compound('ice cream cones',{},new Map(),true),['ice','cone']);
assert.deepEqual(compound('ice cream cones',{},new Map([['ice',1],['cream',2],['cone',3]])),[]);
assert.deepEqual(compound('ice, cream cones'),['ice','cream','cone']);
assert.deepEqual(compound('ice\ncream cones'),['ice','cream','cone']);

function cards(text, linked, store={}, ranks=new Map()) {
  const tokens = [{surface:'credit', modifiesNext:linked, ranges:[[0,6]]},
    {surface:'cards', ranges:[[text.length-5,text.length]]}];
  const words = tokens.map(({ranges},i) => ({ranges,pos:'noun',word:i?'card':'credit',senses:[i?'카드':'신용']}));
  markMeanings(text,tokens,words,{'credit card|noun':['신용카드']},names);
  return [...automatic(words,ranks,settings(store),store)].map(w => [w.word,w.ranges]);
}
assert.deepEqual(cards('credit cards',true),[['credit card',[[0,12]]]]);
const separate = [['credit',[[0,6]]],['card',[[7,12]]]];
assert.deepEqual(cards('credit cards',false),separate);
assert.deepEqual(cards('credit\ncards',true),separate);
assert.deepEqual(cards('credit, cards',true),[['credit',[[0,6]]],['card',[[8,13]]]]);
assert.deepEqual(cards('credit cards',true,{'rule:credit':'hide'}),separate.slice(1));
assert.deepEqual(cards('credit cards',true,{'rule:credit card':'hide'}),[]);
assert.deepEqual(cards('credit cards',true,{'option:noun':false}),[]);
assert.deepEqual(cards('credit cards',true,{},new Map([['credit',500],['card',900]])),[]);
assert.deepEqual(cards('credit cards',true,{'option:auto':false,'rule:credit card':'show'}),[]);

function display(text, tags, units={}, groups=[], store={}) {
  const tokens = [...text.matchAll(/\w+/g)].map(({0:surface,index},i) =>
    ({surface,upos:tags[i],ranges:[[index,index+surface.length]]}));
  const singles = tokens.map(({surface,ranges,upos}) => ({word:surface === 'pulled' ? 'pull' : surface.toLowerCase(),
    pos:upos === 'VERB' ? 'verb' : 'noun',ranges,senses:['낱뜻']}));
  markMeanings(text,tokens,singles,{"pull someone's leg|verb":['놀리다']},names,{},units,groups);
  return [...automatic(singles,new Map(),settings(store),store)].map(w=>w.word);
}
const leg = {"pull someone's leg":'verb'};
assert.deepEqual(display('pulled my leg',['VERB','DET','NOUN'],leg),["pull someone's leg"]);
assert.deepEqual(display('pulled, my leg',['VERB','DET','NOUN'],leg),['pull','my','leg']);
assert.deepEqual(display('shaving cream',['VERB','NOUN'],{'shaving cream':'noun'}),[]);
assert.deepEqual(display('glue stick',['NOUN','NOUN'],{},[{word:'glue stick',family:'pair',pos:'noun',ranges:[[0,10]]}]),[]);
for (const [word,family] of [['chronic disease','pair'],['secondary education','idiom']]) {
  assert.deepEqual(display(word,['ADJ','NOUN'],{},[{word,family,pos:'noun',ranges:[[0,word.length]]}]),word.split(' '));
}
assert.deepEqual(display('Good Morning',['PROPN','PROPN']),['good','morning']);
assert.deepEqual(display('blue bottle',['ADJ','NOUN'],{'blue bottle':'noun'}),['blue','bottle']);
assert.deepEqual(display('Old Faithful',['ADJ','PROPN'],{'old faithful':'name'}),['old','faithful']);
assert.deepEqual(display('Old Faithful',['PROPN','PROPN'],{'old faithful':'name'}),[]);
assert.deepEqual(display('walk the dog',['VERB','DET','NOUN'],{'walk the dog':'verb'}),['walk','the','dog']);
const split = [{family:'idiom',pos:'verb',ranges:[[0,4],[13,19]]}];
assert.deepEqual(display('give someone credit',['VERB','PRON','NOUN'],{},split),['someone']);
assert.deepEqual(display('give someone credit',['VERB','PRON','NOUN'],{},split,{'rule:credit':'show'}),['someone','credit']);
assert.deepEqual(display('ice melts',['NOUN','VERB']),['ice','melts']);
assert.deepEqual(display('ICE arrived',['PROPN','VERB']),['arrived']);
assert.deepEqual(display('Cherry Lane',['PROPN','NOUN']),[]);
assert.deepEqual(display('River of Light',['PROPN','ADP','PROPN'],{'river of light':'name'}),[]);
assert.deepEqual(display('river of light',['NOUN','ADP','NOUN'],{'river of light':'name'}),['river','of','light']);

// A slot may change at the same time as tense, number or spelling.
const fixed = {"give someone a piece of one's mind":'phrase',"break one's heart":'phrase',
  'take a chance':'phrase','scare the hell out of':'phrase','run out of steam':'phrase',
  'cell phone':'noun','drive through':'noun'};
const entries = Object.fromEntries(Object.entries(fixed).map(([word,pos])=>[word+'|'+pos,['표현']]));
function variants(text, tags, groups=[], store={}) {
  const tokens = [...text.matchAll(/[a-z]+|'s/g)].map(({0:surface,index},i) =>
    ({surface,upos:tags[i],ranges:[[index,index+surface.length]]}));
  const words = tokens.map(({ranges,upos,surface})=>({ranges,word:surface,
    pos:upos === 'VERB' ? 'verb' : 'noun',senses:['낱뜻']}));
  markMeanings(text,tokens,words,entries,names,fixed,{'give someone grief':'verb'},groups,
    {verbs:{gave:'give',broke:'break',took:'take',ran:'run',scared:'scare'},joined:{cellphone:'cell phone'}});
  return [...automatic(words,new Map(),settings(store),store)].map(w=>[w.word,w.ranges]);
}
assert.deepEqual(variants('gave her a piece of my mind',['VERB']),[["give someone a piece of one's mind",[[0,27]]]]);
assert.deepEqual(variants("broke sam's heart",['VERB']),[["break one's heart",[[0,17]]]]);
assert.deepEqual(variants('broke our hearts',['VERB']),[["break one's heart",[[0,16]]]]);
assert.deepEqual(variants('gave him grief',['VERB']),[]);
assert.deepEqual(variants('gave me advice',['VERB']).map(w=>w[0]),['gave','me','advice']);
assert.deepEqual(variants('took another chance',['VERB']),[['take a chance',[[0,19]]]]);
assert.deepEqual(variants('scared the crap out of',['VERB']),[['scare the hell out of',[[0,22]]]]);
const prefix = {family:'phrasal',pos:'verb',word:'run out of',ranges:[[0,10]]};
assert.deepEqual(variants('ran out of steam',['VERB'],[prefix]),[['run out of steam',[[0,16]]]]);
assert.equal(prefix.insideUnit,true);
assert.deepEqual(variants('ran completely out of steam',['VERB','ADV']),
  [['run out of steam',[[0,3],[15,27]]]]);
assert.deepEqual(variants('ran completely out of steam',['VERB','ADV'],[],{'option:extraMeanings':true}),
  [['run out of steam',[[0,3],[15,27]]],['completely',[[4,14]]]]);
assert.deepEqual(variants('ran, completely out of steam',['VERB','ADV']).map(w=>w[0]),['ran','completely','out','of','steam']);
assert.deepEqual(variants('cell-phones',[]),[['cell phone',[[0,11]]]]);
assert.deepEqual(variants('cellphones',[]),[['cellphones',[[0,10]]]]);
assert.deepEqual(variants('cellphones',[],[],{'rule:cell phone':'hide'}),[]);
assert.deepEqual(variants('cell phones',[],[],{'rule:cell phone':'hide'}),[]);
assert.deepEqual(variants('drive through',['VERB','ADP']).map(w=>w[0]),['drive','through']);
assert.deepEqual(variants('cell — phones',[]).map(w=>w[0]),['cell','phones']);
// An empty outer entry must not consume the shorter unit, even at the same start.
function nested(text, outer, inner, firstReviewed=false) {
  const tokens = [...text.matchAll(/\w+/g)].map(({0:surface,index}) =>
    ({surface,upos:'NOUN',ranges:[[index,index+surface.length]]}));
  const words = tokens.map(({surface,ranges},i) =>
    ({word:surface,ranges,pos:'noun',senses:['낱뜻'],reviewed:firstReviewed && !i}));
  markMeanings(text,tokens,words,{[inner+'|noun']:['풀이']},names,{[inner]:'noun'},{[outer]:'noun'});
  return [...automatic(words,new Map(),settings({}),{})].map(w=>w.word);
}
assert.deepEqual(nested('ice cream cake','ice cream cake','ice cream'),['ice cream','cake']);
assert.deepEqual(nested('mint ice cream','mint ice cream','ice cream',true),['mint','ice cream']);
const particle = {family:'phrasal',pos:'verb',word:'run out',ranges:[[0,7]],senses:['떨어지다']};
const empty = 'run out of ink';
const ink = [...empty.matchAll(/\w+/g)].map(({0:surface,index}) => ({surface,ranges:[[index,index+surface.length]]}));
markMeanings(empty,ink,ink.map(({surface,ranges}) => ({word:surface,pos:'noun',ranges,senses:[]})),
  {},names,{'run out of ink':'phrase'},{},[particle]);
assert.ok(!particle.insideUnit);
const common = ink.map(({surface,ranges}) => ({word:surface,pos:'noun',ranges,senses:[]}));
const easy = new Map(common.map(w => [w.word,1]));
markMeanings(empty,ink,common,{[empty+'|phrase']:['잉크가 떨어지다']},names,{[empty]:'phrase'},{},[particle]);
const visible = store => [...automatic(common,easy,settings(store),store)].map(w => w.word);
assert.deepEqual(visible({}),[empty]);
assert.deepEqual(visible({'option:phrasal':false}),[]);
assert.deepEqual(visible({'rule:run out of ink':'hide'}),[]);
assert.deepEqual(visible({'option:auto':false}),[]);

// The whole adverbial, not its familiar components, is the learning target.
function adverbial(text, store={}, senses=['조금씩'], units={'bit by bit':'adv'}) {
  const tokens = [...text.matchAll(/\w+/g)].map(({0:surface,index}) => ({surface,ranges:[[index,index+surface.length]]}));
  const words = tokens.map(({surface,ranges}) => ({word:surface,pos:'noun',ranges,senses:['낱뜻']}));
  markMeanings(text,tokens,words,{'bit by bit|phrase':senses},names,{'bit by bit':'phrase'},units);
  return [...automatic(words,new Map(words.map(w=>[w.word,1])),settings(store),store)].map(w=>w.word);
}
assert.deepEqual(adverbial('Bit by bit.'),['bit by bit']);
assert.deepEqual(adverbial('bit by bit',{'option:adv':false}),[]);
assert.deepEqual(adverbial('bit by bit',{'option:auto':false}),[]);
assert.deepEqual(adverbial('bit by bit',{'rule:bit by bit':'hide'}),[]);
assert.deepEqual(adverbial('bit by bit',{'rule:by':'show'}),['by']);
assert.deepEqual(adverbial('bit by bit',{},['조금씩','차츰']),[]);
assert.deepEqual(adverbial('bit by bit',{},['조금씩'],{}),[]);
assert.deepEqual(adverbial('bit by bits'),[]);
assert.deepEqual(adverbial('bit by\nbit'),[]);
assert.deepEqual(single('Hey, Grant!', 'Grant','NOUN','vocative','보조금'),[]);
assert.deepEqual(single('Hey, Grant!', 'Grant','NOUN','vocative','보조금',{'rule:grant':'show'}),['보조금']);
assert.deepEqual(single('Um!', 'Um','NOUN','root','단위'),[]);
const cry = {surface:'Boom',upos:'NOUN',ranges:[[0,4]]};
const noun = {word:'boom',pos:'noun',ranges:cry.ranges,senses:['호황'],interjection:true};
function boom(text) {
  const w = {...noun};
  markMeanings(text,[cry],[w],{},names);
  return [...automatic([w],new Map(),settings({}),{})].flatMap(item=>item.senses);
}
assert.deepEqual(boom('Boom!'),[]);
assert.deepEqual(boom('Boom years are over.'),['호황']);
assert.deepEqual(single('A new CAT appeared.', 'CAT','NOUN','nsubj','고양이'),['고양이']);
assert.deepEqual(single('Tut, tut!', 'Tut','NOUN','root','낱뜻'),[]);
assert.deepEqual(single('Tut, tut!', 'tut','NOUN','root','낱뜻'),[]);
assert.deepEqual(single('Professor Clay arrived.', 'Clay','NOUN','nsubj','점토'),[]);
assert.deepEqual(single('We used Clay.', 'Clay','NOUN','obj','점토'),['점토']);

// Non-speech spans must not suppress the adjacent dialogue or manual lookup.
assert.deepEqual(display('RADIO HOST: Welcome!',[]),['welcome']);
assert.deepEqual(display('Wait.\n– PILOT 2: Ready?',[]),['wait','ready']);
assert.deepEqual(display('My answer: never.',[]),['my','answer','never']);
assert.deepEqual(display('(bells ringing) Hurry!',[]),['hurry']);
assert.deepEqual(display('(I disagree.)',[]),['i','disagree']);
assert.deepEqual(single('(rustling) Stop.', 'rustling','NOUN','root','바스락거림',{'rule:rustling':'show'}),['바스락거림']);
const sound = {word:'ring out',family:'phrasal',ranges:[[1,9]],pos:'verb',senses:['울리다']};
markMeanings('(ring out)',[],[],{},names,{}, {},[sound]);
assert.deepEqual([...automatic([sound],new Map(),settings({}),{})],[]);
assert.deepEqual(display('Visit Silver Cloud Labs today',['VERB','ADJ','NOUN','NOUN','ADV']),['visit','today']);
assert.deepEqual(display('Visit Silver Cloud',[],{},[],{'rule:cloud':'show'}),['visit','cloud']);
assert.deepEqual(display('Visit Doctor Stone',[]),['visit','doctor']);
assert.deepEqual(compound('our Ice Cream'),['our','ice cream']);
console.log('Meaning spans, discourse, names and manual overrides passed');
