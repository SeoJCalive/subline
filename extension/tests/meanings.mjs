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
console.log('Meaning spans, discourse, names and manual overrides passed');
