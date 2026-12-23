import assert from 'node:assert/strict';
import {findPhrasals} from '../phrasal.mjs';

const dictionary = {heads:new Map(), roots:new Map([['gave',['give']],['broke',['break']]])};
function detect(text, tail, turn = {start:0,prefix:0}) {
  const tokens = [...text.matchAll(/[a-z]+/gi)].map(({0:form,index:start}, i) => {
    const [upos,deprel] = i ? tail[i-1] : ['VERB','root'];
    return {id:i+1, head:i ? 1 : 0, form, start, end:start+form.length, upos, deprel};
  });
  return findPhrasals(tokens,dictionary,turn,text).map(({registeredOnly, ...match}) => registeredOnly ? {...match,candidate:true} : match);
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
const tokens = [
  {id:1, form:'Deal', upos:'VERB', start:0, end:4},
  {id:2, form:'with', upos:'ADP', head:3, deprel:'case', start:5, end:9},
  {id:3, form:'it', upos:'PRON', head:1, deprel:'obl', start:10, end:12},
];
const match = () => findPhrasals(tokens,dictionary,{start:0,prefix:0},'Deal with it');
assert.deepEqual(match(), [{word:'deal with',ranges:[[0,9]],registeredOnly:false}]);
tokens[2].head = 0;
assert.deepEqual(match(), []);
