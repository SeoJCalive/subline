import assert from 'node:assert/strict';
import {findPhrasals} from '../phrasal.mjs';

const dictionary = {heads:new Map(), roots:new Map([['gave',['give']],['broke',['break']]])};
function detect(text, tail, turn = {start:0,prefix:0}, entries) {
  const tokens = [...text.matchAll(/[a-z]+/gi)].map(({0:form,index:start}, i) => {
    const [upos,deprel] = i ? tail[i-1] : ['VERB','root'];
    return {id:i+1, head:i ? 1 : 0, form, start, end:start+form.length, upos, deprel};
  });
  return findPhrasals(tokens,dictionary,turn,text,entries).map(({registeredOnly, loose, ...match}) => registeredOnly ? {...match,candidate:true} : match);
}
const particle = ['ADP','compound:prt'];
assert.deepEqual(detect('Gave it up', [['PRON','obj'],particle]),
  [{word:'give up',ranges:[[0,4],[8,10]]}]);
assert.deepEqual(detect('broke up with', [particle,['ADP','case']]),
  [{word:'break up with',ranges:[[0,13]]}]);
assert.deepEqual(detect('come on', [particle]), []);
assert.deepEqual(detect('go back', [['ADV','advmod']]), []);
assert.deepEqual(detect('give, up', [particle]), []);
assert.deepEqual(detect('give up', [particle], {start:0,prefix:5}), []);
assert.deepEqual(detect('give up', [particle], {start:4,prefix:0}),
  [{word:'give up',ranges:[[4,11]]}]);
// An ambiguous pair is never marked by itself, but the user can still list it.
dictionary.heads.set('put',new Map([['away',[{words:['put','away'],frame:'particle'}]]]));
assert.deepEqual(detect('put away', [particle]), [{word:'put away',ranges:[[0,8]],candidate:true}]);
assert.deepEqual(detect('put it away', [['PRON','obj'],particle]), [{word:'put away',ranges:[[0,3],[7,11]],candidate:true}]);
// With a single sense and no literal use there is nothing to doubt, unless the verb still moves whoever does it.
const sole = (verb, valency, literal = false) => {
  dictionary.heads.set(verb,new Map([['back',[{words:[verb,'back'],frame:'particle',valency,literal}]]]));
  return !detect(verb+' it back', [['PRON','obj'],particle], undefined, {[verb+' back|verb']:['sense']})[0].candidate;
};
assert.deepEqual([sole('hand','both'),sole('hand','both',true),sole('come','no-object'),sole('send','object')], [true,false,false,true]);
// She looked up at the sky and looked nothing up.
assert.deepEqual(detect('look up', [['ADV','advmod']]), [{word:'look up',ranges:[[0,7]],candidate:true}]);
assert.deepEqual(detect('look it up', [['PRON','obj'],particle]), [{word:'look up',ranges:[[0,4],[8,10]]}]);
// So can any other pair in the dictionary, whatever the parser calls its last word.
const listed = {'think over|verb':[],'give back|verb':[],'let go|verb':[]};
const candidate = (word, ...ranges) => [{word,ranges,candidate:true}];
assert.deepEqual(detect('Think it over', [['PRON','obj'],['ADP','ccomp']], undefined, listed),candidate('think over',[0,5],[9,13]));
assert.deepEqual(detect('gave me back it', [['PRON','iobj'],particle,['PRON','obj']], undefined, listed),candidate('give back',[0,4],[8,12]));
assert.deepEqual(detect('let me go', [['PRON','obj'],['VERB','xcomp']], undefined, listed),candidate('let go',[0,3],[7,9]));
assert.deepEqual(detect('let me go', [['PRON','obj'],['VERB','conj']], undefined, listed),[]);
// Come on over is still come over. A pair around an object is found once.
dictionary.heads.set('come',new Map([['on',[{words:['come','on'],frame:'particle'}]]]));
const on = {'come over|verb':[],'put on|verb':[]};
assert.deepEqual(detect('come on over', [['ADV','advmod'],['ADV','advmod']], undefined, on),
  [...candidate('come on',[0,7]),...candidate('come over',[0,4],[8,12])]);
assert.deepEqual(detect('put it on', [['PRON','obj'],particle], undefined, on),[{word:'put on',ranges:[[0,3],[7,9]]}]);
// Let's hand it off lets nobody off.
dictionary.heads.set('let',new Map([['off',[{words:['let','off'],frame:'particle'}]]]));
const lets = [['let'],["'s",'PRON','obj'],['hand','NOUN','obj'],['off',...particle]].map(([form,upos = 'VERB',deprel = 'root'],i) =>
  ({id:i+1,head:i ? 1 : 0,form,upos,deprel,start:[0,3,6,11][i],end:[3,5,10,14][i]}));
assert.deepEqual(findPhrasals(lets,dictionary,{start:0,prefix:0},"let's hand off"),[]);
assert.deepEqual(detect('let him off', [['PRON','obj'],particle])[0].word,'let off');
const tokens = [
  {id:1, form:'Deal', upos:'VERB', start:0, end:4},
  {id:2, form:'with', upos:'ADP', head:3, deprel:'case', start:5, end:9},
  {id:3, form:'it', upos:'PRON', head:1, deprel:'obl', start:10, end:12},
];
const match = () => findPhrasals(tokens,dictionary,{start:0,prefix:0},'Deal with it');
assert.deepEqual(match(), [{word:'deal with',ranges:[[0,9]],registeredOnly:false}]);
tokens[2].head = 0;
assert.deepEqual(match(), []);
// With its noun gone ahead, a preposition hangs from the verb. Through is an adverb as well, so there the noun has to be found.
dictionary.heads.set('go',new Map([['through',[{words:['go','through'],frame:'particle'}]]]));
assert.deepEqual(detect('deal with', [['ADP','obl']]), [{word:'deal with',ranges:[[0,9]]}]);
const through = ahead => {
  const rows = [['what','PRON',ahead,2],['go','VERB','root',0],['through','ADV','advmod',2]];
  return findPhrasals(rows.map(([form,upos,deprel,head],i) => ({id:i+1,form,upos,deprel,head,start:[0,5,8][i],end:[4,7,15][i]})),
    dictionary,{start:0,prefix:0},'what go through')[0].registeredOnly;
};
assert.deepEqual([through('obl'),through('nsubj')], [false,true]);
