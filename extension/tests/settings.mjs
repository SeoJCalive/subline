import assert from 'node:assert/strict';
import {settings, showMeaning, serialize} from '../preferences.mjs';
const noun = {pos:'noun'};
const preset = settings({level:0});
for (const key of ['roles','slash','chunks','verbs','tense']) assert.ok(preset[key]);
for (const key of ['phrasal','pair','idiom']) assert.equal(preset[key],false);
const changed = settings({level:3, 'option:noun':false});
assert.ok(showMeaning(noun,400,preset));
assert.ok(!showMeaning(noun,400,settings({level:1})));
assert.ok(!showMeaning(noun,400,preset,'hide'));
assert.ok(showMeaning(noun,1,changed,'show'));
assert.ok(!showMeaning(noun,1,{...changed,auto:false},'show'));
assert.ok(!showMeaning(noun,9999,changed));
assert.ok(!showMeaning({family:'idiom'},0,{...preset,idiom:false}));
const rows = [{word:'give up',meaning:'포기하다',sentence:'"Yes, I\ngave it up."',title:'한국어'},
  {word:'zz',meaning:'',sentence:'=123',title:'A\tB'}];
assert.ok(serialize(rows,false).includes(`"zz","","'=123","A\tB"`));
assert.ok(serialize(rows,true).includes('"give up"\t"포기하다"\t"""Yes, I\ngave it up."""\t"한국어"'));
console.log('settings, exceptions and multiline exports passed');
