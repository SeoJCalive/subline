import assert from 'node:assert/strict';
import {addAdverb, automatic as glosses, currentName, family, fullWord, headwordSenses, joinWords, markMeanings as mark, marked, resolve, verbRoot} from '../meanings.mjs';
import {settings} from '../preferences.mjs';
import {tenseMeaning} from '../tenses.mjs';
import analysis from '../../probe/analysis.js';
import {readFileSync} from 'node:fs';
const language = JSON.parse(readFileSync(new URL('../../probe/locales/ko.json',import.meta.url)));
const {kinds} = JSON.parse(readFileSync(new URL('../../dict/locales/ko.json',import.meta.url))), choices = {};
for (const row of readFileSync(new URL('../../dict/choices.csv',import.meta.url),'utf8').trim().split('\n').slice(1)) {
  const [pos,lemma,beside,sense] = row.split(',');
  (choices[lemma+'|'+pos] ??= []).push([beside,sense]);
}
// Kinds of nouns come from their own senses, never from a list of nouns.
const objects = {'fee|noun':['요금'],'customer|noun':['손님'],'ferry|noun':['나룻배'],'tram|noun':['전차'],'thief|noun':['도둑'],'invoice|noun':['계좌'],
  'gala|noun':['행사'],'dispute|noun':['불만','소송'],'gossip|noun':['화제'],'cello|noun':['첼로'],'navy|noun':['해군'],'brunch|noun':['브런치'],'arson|noun':['방화'],'knee|noun':['무릎'],'uncle|noun':['삼촌'],'mezcal|noun':['위스키'],'old|adj':['오래된'],
  'hour|noun':['시간'],'minutes|noun':['회의록'],'minute|noun':['분'],'dark|adj':['어두운']};
function interpret(text,token,item,entries=objects) {
  const index = {schemaVersion:1,forms:{'smoked|verb':'smoke','hours|noun':'hour','took|verb':'take','hauled|verb':'haul'},kinds,choices,
    entries:{[item.word+'|'+item.pos]:item.senses,...entries}};
  const hit = analysis.lookup([{...token,pos:item.pos}],null,index,text,3,language).hits[0];
  if (hit) Object.assign(item,{senses:hit.senses,focus:hit.focus});
}

const names = new Set(['grant']);
function markMeanings(text,tokens,words,entries,names,fixed,units,groups=[],variants,dictionary) {
  for (const g of groups) g.senses ||= [];
  // Unless a case gives its own parse, hang each word on the previous one.
  tokens.forEach((t,i) => { if (!t.deprel) Object.assign(t,{deprel:'dep',parent:tokens[i-1]}); });
  mark(text,tokens,words,entries,names,fixed,units,groups,variants,dictionary,language);
  words.push(...groups);
}
function automatic(words,ranks,options,store) {
  return glosses(resolve(words,options,store),ranks,options,store);
}
function single(text, surface, upos, deprel, sense, store={}) {
  const start = text.indexOf(surface), ranges = [[start,start+surface.length]];
  const item = {ranges, pos:upos === 'VERB' ? 'verb' : 'noun', word:surface.toLowerCase(), senses:[sense]};
  const token = {surface,upos,deprel,ranges};
  interpret(text,token,item);
  markMeanings(text,[token],[item],{},names);
  const shown = [...automatic([item],new Map(),settings(store),store)];
  assert.ok(item.senses.includes(sense));
  return shown.flatMap(w => w.senses.slice(0,w.focus));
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
assert.deepEqual(single('Well, enough.', 'Well','ADV','discourse','잘'),['음']);

assert.deepEqual(single('Hello, sweetheart!', 'sweetheart','NOUN','vocative','연인'),['자기야','얘야']);
assert.deepEqual(single('My sweetheart came.', 'sweetheart','NOUN','nsubj','연인'),['연인']);
assert.deepEqual(single('Absolutely!', 'Absolutely','ADV','root','전적으로'),['물론이지']);
assert.deepEqual(single('Absolutely silent.', 'Absolutely','ADV','advmod','전적으로'),['전적으로']);
assert.deepEqual(single('A freaking mess!', 'freaking','VERB','acl','기겁하다'),['빌어먹을']);
assert.deepEqual(single('I am freaking out.', 'freaking','VERB','root','기겁하다'),['기겁하다']);

function verb(text, object, sense, objectPos = 'NOUN') {
  const objectDet = /\b(?:my|our|her) \w+\W*$/.test(text) ? 'nmod:poss' : /\b(?:the|an?) \w+\W*$/.test(text) ? 'det' : undefined;
  const word = text.match(/\w+/)[0].toLowerCase(), ranges = [[0,word.length]], pos = 'verb';
  const item = {word,pos,ranges,senses:[sense]};
  interpret(text,{surface:text.slice(0,word.length),ranges,pos,object,objectPos,objectDet,indefinite:/\ban? \w+\W*$/.test(text)},item);
  assert.ok(item.senses.includes(sense));
  return item.senses.slice(0,item.focus);
}
assert.equal(verb('Charge her with fraud.','her','청구하다','PRON')[0],'기소하다');
assert.deepEqual(verb('Charge her $10.','her','청구하다','PRON'),['청구하다']);
assert.deepEqual(verb('Charge the phone.','phone','청구하다'),['충전하다']);
assert.deepEqual(verb('Charge my speaker.','speaker','청구하다'),['충전하다']);
assert.deepEqual(verb('Charge the customer.','customer','청구하다'),['청구하다']);
assert.deepEqual(verb('Charge the fee.','fee','청구하다'),['청구하다']);
assert.deepEqual(verb('Catch the ferry.','ferry','잡다'),['타다']);
assert.deepEqual(verb('Catch a tram.','tram','잡다'),['타다']);
assert.deepEqual(verb('Catch the thief.','thief','잡다'),['잡다']);
assert.deepEqual(verb('Miss the ferry.','ferry','그리워하다'),['놓치다','그리워하다']);
assert.deepEqual(verb('Miss her.','her','그리워하다','PRON'),['그리워하다']);
// The default for an object with no evidence comes first; kinds of objects are its exceptions.
assert.deepEqual(verb('Charge a gizmo.','gizmo','청구하다'),['충전하다']);
assert.deepEqual(verb('Charge gizmos.','gizmos','청구하다'),['충전하다']);
assert.deepEqual(verb('Charge extra.','extra','청구하다'),['청구하다']);
assert.deepEqual(verb('Charge my invoice.','invoice','청구하다'),['청구하다']);
assert.deepEqual(verb('Miss my gizmo.','gizmo','그리워하다'),['그리워하다']);
assert.deepEqual(verb('Miss a gizmo.','gizmo','그리워하다'),['놓치다','그리워하다']);
assert.deepEqual(verb('Miss our gala.','gala','그리워하다'),['놓치다','그리워하다']);
assert.deepEqual(verb('Drop the gizmo.','gizmo','떨어뜨리다'),['떨어뜨리다']);
assert.deepEqual(verb('Drop the dispute.','dispute','떨어뜨리다'),['취하하다']);
assert.deepEqual(verb('Drop the gossip.','gossip','떨어뜨리다'),['그만두다']);
assert.deepEqual(single('Ninety grand.', 'grand','NOUN','obj','천'),['천 달러']);
assert.deepEqual(single('A shot of old mezcal.', 'shot','NOUN','obj','한 발'),['한 잔']);
// The words beside a word choose among its senses: next to it, or as the subject, object or verb it goes with.
function beside(text, surface, pos, word, senses, parts = {}) {
  const at = text.indexOf(surface), item = {word,pos,senses};
  interpret(text,{surface,lemma:word,ranges:[[at,at+surface.length]],...parts},item);
  return item.senses.slice(0,item.focus ?? 0);
}
// Caption words outside a parse choose by the same rows: [rock music plays].
const rock = {schemaVersion:1,forms:{},kinds,choices,entries:{'rock|noun':['바위','록']}};
const heard = text => analysis.beside({surface:'rock',pos:'noun',ranges:[[text.indexOf('rock'),text.indexOf('rock')+4]]},'rock',rock,text)?.senses;
assert.deepEqual([heard('[tense rock music plays]'),heard('[rock falls]')],[['록','바위'],undefined]);
const joint = ['관절','대마초 담배'], take = ['가져가다','걸리다'], serve = ['제공하다','복역하다'], late = ['늦은','작고한'];
assert.deepEqual(beside('He smoked an old joint.','joint','noun','joint',joint,{verb:'smoked'}),['대마초 담배']);
assert.deepEqual(beside('He smoked. My joint aches.','joint','noun','joint',joint),[]);
assert.deepEqual(beside("It's going to take an hour.",'take','verb','take',take,{subject:'It',object:'hour',objectPos:'NOUN'}),['걸리다']);
assert.deepEqual(beside('It takes ten minutes.','takes','verb','take',take,{subject:'It',object:'minutes',objectPos:'NOUN'}),['걸리다']);
assert.deepEqual(beside('I take an hour.','take','verb','take',take,{subject:'I',object:'hour',objectPos:'NOUN'}),[]);
assert.deepEqual(beside('They serve two hours in jail.','serve','verb','serve',serve,{object:'hours',objectPos:'NOUN'}),['복역하다']);
// Without the words that tell the longer rows apart, it is one of their senses.
assert.deepEqual(beside('They serve two hours, in jail.','serve','verb','serve',serve,{object:'hours',objectPos:'NOUN'}),['복역하다','복무하다']);
assert.deepEqual(beside("Ann's late old uncle.",'late','adj','late',late),['작고한']);
// What a word stands for when it is the stuff that is done or goes on, not the thing it also names: this shit, some weird shit.
const shit = ['똥','헛소리','잡동사니','짓거리','일','것들'];
for (const text of ["I'm sick of this shit.",'Same shit, different night.','Same old shit.','Stop that shit.','Lot of shit happened.',"Lot of shit's happened.",'A lot of old shit happened.','I want some old shit.','They did some dark shit.','You know how this shit goes.'])
  assert.deepEqual(beside(text,'shit','noun','shit',shit),['짓거리','일'],text);
for (const [text,verb] of [['Take all of that shit home.'],['Bring this old shit home.'],['I took my shit home.','took'],['Pack your old shit up.','Pack'],['They hauled the shit away.','hauled']])
  assert.deepEqual(beside(text,'shit','noun','shit',shit,{verb}),['것들','잡동사니'],text);
for (const text of ['You can take all that shit.',"I can't take all of this shit."])
  assert.deepEqual(beside(text,'shit','noun','shit',shit,{verb:'take'}),['것들','짓거리'],text);
for (const text of ['Your advice was shit.',"It's shit, by the way.","That's shit.","That's just shit.",'It smells like shit.','He took a shit.','An old shit.'])
  assert.deepEqual(beside(text,'shit','noun','shit',shit),[],text);
assert.deepEqual(beside("It's late, uncle.",'late','adj','late',late),[]);
// Whether somebody longs for a place does not depend on the tense. What was missed once went by.
for (const [text,sense] of [['I miss this place.','그리워하다'],["I'll miss this place.",'그리워하다'],["I'm gonna miss this place.",'그리워하다'],
  ["I've missed this place.",'그리워하다'],['Have you missed this place?','그리워하다'],['I missed this place.','놓치다'],["Don't miss this place.",'놓치다'],
  ["I'm missing the place.",'놓치다'],["I'll miss the ferry.",'놓치다']]) {
  const [surface] = text.match(/miss(?:ed|ing)?/), object = text.match(/(\w+)\W*$/)[1];
  assert.deepEqual(beside(text,surface,'verb','miss',['그리워하다','놓치다'],{object,objectPos:'NOUN',objectDet:'det'}).slice(0,1),sense === '놓치다' ? [sense] : [],text);
}
// A train or a show is longed for only by who misses it now.
for (const [text,passed] of [['I miss our gala.',false],["I'll miss our gala.",true],['If we miss our ferry.',true],['I miss the ferry.',false]])
  assert.equal(beside(text,'miss','verb','miss',['그리워하다','놓치다'],{object:text.match(/(\w+)\W*$/)[1],objectPos:'NOUN',objectDet:'nmod:poss'})[0] === '놓치다',passed,text);
// A row asks for the object itself, a kind of noun or the end of the clause, and the other senses follow the chosen one.
const play = ['놀다','연주하다'], have = ['가지고 있다','먹다'], service = ['제공하다','복무하다'];
assert.deepEqual(beside('She plays an old cello.','plays','verb','play',play,{object:'cello',objectPos:'NOUN'}),['연주하다']);
assert.deepEqual(beside('He served in the navy.','served','verb','serve',service),['복무하다']);
assert.deepEqual(beside('He served in prison.','served','verb','serve',[...service,'복역하다'],{subject:'He'}),['복역하다']);
assert.deepEqual(beside('She served in Canada.','served','verb','serve',service,{subject:'She'}),['복무하다']);
{
  const entries = {'work out|verb':['운동하다','잘 풀리다','해결하다'],
    'take back|verb':['취소하다','돌려받다','반품하다','받아 주다','데려다주다']};
  const index = {entries,kinds,choices,forms:{}};
  const workout = {pos:'verb',ranges:[[5,15]]};
  assert.equal(analysis.beside(workout,'work out',index,'They worked out this afternoon.'),undefined);
  const take = {pos:'verb',ranges:[[0,4],[8,12]],object:'it',objectPos:'PRON'};
  assert.equal(analysis.beside(take,'take back',index,'Take it back to the store.').senses[0],'반품하다');
  const person = analysis.beside({...take,ranges:[[0,4],[9,13]],object:'him'},'take back',index,'Take him back.');
  assert.deepEqual(person.senses.slice(0,person.focus),['데려다주다','받아 주다']);
  // An object by itself, or none, picks a sense too, but a subtitle that breaks off leaves open whether one follows.
  Object.assign(entries,{'hang up|verb':['전화를 끊다','걸어 두다'],'clear up|verb':['해결하다','개다','맑아지다']});
  const particle = (text, word, parts) => analysis.beside({pos:'verb',ranges:[[0,text.indexOf(' up')+3]],...parts},word,index,text)?.senses[0];
  assert.deepEqual([particle('Hang up the towel.','hang up',{object:'towel',objectPos:'NOUN'}),particle('Hang up the phone.','hang up',{object:'phone',objectPos:'NOUN'}),
    particle('Cleared up.','clear up',{objectless:true}),particle('Cleared up','clear up',{objectless:true}),particle('Cleared up.','clear up',{})],['걸어 두다','전화를 끊다','개다',undefined,undefined]);
  entries['pass|verb'] = ['지나가다','건네다','통과하다'];
  assert.equal(analysis.beside({pos:'verb',ranges:[[0,4]],object:'envelopes',objectPos:'NOUN',objectDet:'det'},
    'pass',index,'Pass these envelopes to Alice.').senses[0],'건네다');
  assert.equal(analysis.beside({pos:'verb',ranges:[[2,8]],object:'test',objectPos:'NOUN',objectDet:'det'},
    'pass',index,'I passed the test.').senses[0],'통과하다');
  entries['crash|verb'] = ['충돌하다','추락하다','고장 나다','자고 가다'];
  assert.equal(analysis.beside({pos:'verb',ranges:[[0,5]]},'crash',index,'Crash on the couch.').senses[0],'자고 가다');
}
assert.deepEqual(beside('We had a late brunch.','had','verb','have',have,{object:'brunch',objectPos:'NOUN'}),['먹다']);
assert.deepEqual(beside('I have brunch plans.','have','verb','have',have,{object:'plans',objectPos:'NOUN'}),[]);
assert.deepEqual(beside('The band played poker.','played','verb','play',play,{subject:'band',object:'poker',objectPos:'NOUN'}),[]);
assert.deepEqual(beside('He hurt his knee.','hurt','verb','hurt',['아프다','다치다'],{object:'knee',objectPos:'NOUN'}),['다치다']);
assert.deepEqual(beside('They charged me for arson.','charged','verb','charge',['청구하다','기소하다'],{object:'me',objectPos:'PRON'}),['기소하다']);
assert.deepEqual(beside('Tell me straight.','straight','adv','straight',['곧장','솔직히']),['솔직히']);
assert.deepEqual(beside('Tell me straight away.','straight','adv','straight',['곧장','솔직히']),[]);
{
  const text = 'I am sick of it.', target = {surface:'sick',lemma:'sick',pos:'adj',ranges:[[5,9]]};
  const [hit] = analysis.lookup([target],null,{schemaVersion:1,forms:{},kinds,choices,entries:{'sick|adj':['아픈','질린']}},text,3,language).hits;
  assert.deepEqual([hit.senses,hit.focus,hit.open],[['질린','아픈'],1,true]);
}
// Who is called and what the capital names inside a sentence, with the word a reader would look for.
const kin = {schemaVersion:1,forms:{},kinds,choices,entries:{'pop|noun':['대중음악','아빠','펑 소리']}};
const called = (text,surface,extra) => analysis.lookup([{surface,lemma:surface,pos:'noun',ranges:[[text.indexOf(surface),text.indexOf(surface)+surface.length]],...extra}],null,kin,text,3,language).hits[0].senses[0];
assert.deepEqual([called('Be right back, Pop.','Pop'),called('Pop, wait!','Pop'),called('I told Pop.','Pop'),called('I like pop.','pop'),called('Pop is loud.','Pop')],
  ['아빠','아빠','아빠','대중음악','대중음악']);
// An object asks for the sense that makes somebody do it, and only for the causative of the first one.
assert.deepEqual(analysis.withObject(['진정하다','진정시키다'],language.context.causative),['진정시키다','진정하다']);
assert.deepEqual(analysis.withObject(['미루다','정떨어지게 하다'],language.context.causative),['미루다','정떨어지게 하다']);
// What hides something puts it there, while what is stacked is only the passive of a verb that has an object already.
assert.deepEqual(analysis.withObject(['숨다','숨기다'],language.context.causative),['숨기다','숨다']);
assert.deepEqual(analysis.withObject(['쌓다','쌓이다'],language.context.causative),['쌓다','쌓이다']);
// The longer row wins: charging an invoice is billing, charging it with something is not.
assert.deepEqual(beside('Charge the invoice with fraud.','Charge','verb','charge',['청구하다','기소하다'],{object:'invoice',objectPos:'NOUN',objectDet:'det'}),['기소하다']);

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
for (const level of [0,1,2,3]) assert.deepEqual(idiom('She changed her mind.',...mind,{level}),[[4,20]]);
assert.deepEqual(idiom('She changed her mind.',...mind,{'rule:mind':'hide'}),[[4,20]]);
assert.deepEqual(idiom('She changed, her mind.',...mind),[]);
assert.deepEqual(idiom('She changed her\nmind.',...mind),[]);
assert.deepEqual(idiom('She changed the mind.', ['changed','the','mind'],mind[1]),[]);
assert.deepEqual(idiom('don’t mention it', ['do','n’t','mention','it'],"don't mention it"),[[0,16]]);
const phrases = [{word:'turn out',family:'phrasal',ranges:[[0,8]],senses:['드러나다'],registeredOnly:true},
  {word:'turn out to be',family:'idiom',ranges:[[0,14]],senses:['판명되다']}];
// A complement marker does not make another expression, so the listed one wins.
const taken = [{word:'take part',family:'idiom',ranges:[[0,9]],senses:['참가하다'],registeredOnly:true},
  {word:'take part in',family:'pair',ranges:[[0,12]],senses:['참여하다']}];
assert.deepEqual(resolve(taken,settings({}),{}).map(w=>w.word),['take part in']);
assert.deepEqual(resolve(taken,settings({'option:pair':false}),{}),[]);
assert.deepEqual(resolve(taken,settings({'option:pair':false}),{'rule:take part':'show'}).map(w=>w.word),['take part']);
// Listing run out must not break up an idiom with words of its own.
const steam = [{word:'run out',family:'phrasal',ranges:[[0,7]],senses:['떨어지다']},
  {word:'run out of steam',family:'idiom',ranges:[[0,16]],senses:['기운이 다하다']}];
assert.deepEqual(resolve(steam,settings({}),{'rule:run out':'hide'}).map(w=>w.word),['run out of steam']);
// A verb without a meaning yields to the expression for lookup, without marking it.
const whole = {word:'step down',family:'phrasal',ranges:[[0,12]],senses:['물러나다'],registeredOnly:true};
const step = [{word:'step',pos:'verb',ranges:[[0,7]],senses:[],bare:true,covered:true,whole},whole];
const [down] = resolve(step,settings({}),{});
assert.equal(down.word,'step down');
assert.equal(marked(down,{}),false);
assert.deepEqual([...glosses([down],new Map(),settings({}),{})],[]);
// Turning an idiom off does not hand its words to a shorter expression, unless that one is listed.
const cat = [{word:'let out of',family:'phrasal',ranges:[[0,3],[12,18]],senses:['나가게 하다']},
  {word:'let the cat out of the bag',family:'idiom',ranges:[[0,26]],senses:['비밀을 누설하다']}];
assert.deepEqual(resolve(cat,settings({'option:idiom':false}),{}),[]);
assert.deepEqual(resolve(cat,settings({'option:idiom':false}),{'rule:let out of':'show'}).map(w => w.word),['let out of']);
for (const store of [{'saved:turn out':true},{'rule:turn out':'show'},{'rule:turn out':'hide'}]) {
  const chosen = resolve(phrases,settings(store),store);
  assert.deepEqual(chosen.map(w=>w.word),['turn out']);
  assert.deepEqual([...glosses(chosen,new Map(),settings(store),store)].flatMap(w=>w.senses),
    store['rule:turn out'] === 'hide' ? [] : ['드러나다']);
}
assert.deepEqual(idiom("for God's sake!", ['for','God',"'s",'sake'],"for god's sake"),[[0,14]]);
assert.deepEqual(idiom('as a matter of fact', ['as','a','matter','of','fact'],'as a matter of fact'),[[0,19]]);

function compound(text, store={}, ranks=new Map()) {
  const tokens = [...text.matchAll(/\w+/g)].map(({0:surface,index}) => ({surface,ranges:[[index,index+surface.length]]}));
  const words = tokens.map(({surface,ranges}) => ({word:surface.replace(/s$/,''),pos:'noun',ranges,senses:['단어']}));
  const fixed = {'ice cream':'noun','ice cream cone':'noun'};
  markMeanings(text,tokens,words,{'ice cream|noun':['아이스크림'],'ice cream cone|noun':['아이스크림 콘']},names,fixed);
  return [...automatic(words,ranks,settings(store),store)].map(w => w.word);
}
assert.deepEqual(compound('ice cream cones'),['ice cream cone']);
assert.deepEqual(compound('ice cream cones',{'rule:cream':'hide'}),['ice cream cone']);
// A compound is one entry: neither its parts' levels nor their rules change it.
assert.deepEqual(compound('ice cream cones',{},new Map([['ice',1],['cream',2],['cone',3]])),['ice cream cone']);
assert.deepEqual(compound('ice cream cones',{'option:idiom':false}),[]);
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
assert.deepEqual(cards('credit cards',true,{'rule:credit':'hide'}),[['credit card',[[0,12]]]]);
assert.deepEqual(cards('credit cards',true,{'rule:credit card':'hide'}),[]);
// 신용카드 still says 신용 and 카드, so the words speak for themselves once compounds are off.
assert.deepEqual(cards('credit cards',true,{'option:idiom':false}),separate);
assert.deepEqual(cards('credit cards',true,{},new Map([['credit',500],['card',900]])),[['credit card',[[0,12]]]]);
assert.deepEqual(cards('credit cards',true,{level:'none','rule:credit card':'show'}),cards('credit cards',true));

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
assert.deepEqual(display('glue stick',['NOUN','NOUN'],{},[{word:'glue stick',family:'pair',frame:'open',pos:'noun',ranges:[[0,10]]}]),[]);
for (const [word,frame] of [['chronic disease','open'],['secondary education','fixed']]) {
  assert.deepEqual(display(word,['ADJ','NOUN'],{},[{word,family:'pair',frame,pos:'noun',ranges:[[0,word.length]]}]),word.split(' '));
}
assert.deepEqual(display('Good Morning',['PROPN','PROPN']),['good','morning']);
// After a hyphen, proof is a suffix of the word before it.
assert.deepEqual(display('Nut-proof',['NOUN','NOUN']),['nut']);
assert.deepEqual(display('She is idiot-proof, not proof',['PRON','AUX','NOUN','NOUN','PART','NOUN']),['she','is','idiot','not','proof']);
// An idiom the dictionary lists without a literal sense leaves no reading of its nouns to show.
const lick = {heads:new Map([['hit',new Map([['a',[{lemma:'hit a lick',frame:'verb',literal:false}]]])]])};
function idiomNouns(units, dictionary) {
  const text = 'He did not hit a lick', tokens = [...text.matchAll(/\w+/g)].map(({0:surface,index},i) =>
    ({surface,upos:['PRON','AUX','PART','VERB','DET','NOUN'][i],ranges:[[index,index+surface.length]]}));
  const singles = tokens.map(({surface,ranges,upos}) => ({word:surface,pos:upos === 'VERB' ? 'verb' : 'noun',ranges,senses:surface === 'lick' ? ['핥음'] : []}));
  markMeanings(text,tokens,singles,{},names,{},units,[],undefined,dictionary);
  return [...automatic(singles,new Map(),settings({}),{})].map(w => w.word);
}
assert.deepEqual(idiomNouns({'hit a lick':'verb'},lick),[]);
// An expression without a meaning is not underlined, and it hides no easy word once easy words are asked for.
{
  const text = 'She closed the door', tokens = [...text.matchAll(/\w+/g)].map(({0:surface,index},i) =>
    ({surface,upos:['PRON','VERB','DET','NOUN'][i],ranges:[[index,index+surface.length]]}));
  const singles = tokens.map(({surface,ranges,upos}) => ({word:surface,pos:upos === 'VERB' ? 'verb' : 'noun',ranges,senses:upos === 'NOUN' ? ['문'] : []}));
  const group = [{word:'close the door',family:'pair',frame:'fixed',pos:'verb',ranges:[[4,19]],senses:[]}];
  markMeanings(text,tokens,singles,{},names,{},{},group);
  const words = [...singles,...group];
  const ranks = new Map([['door',900]]);
  for (const [store,expected] of [[{},[]],[{level:'all'},['door']]]) {
    const o = settings(store);
    assert.deepEqual([...glosses(resolve(words,o,store),ranks,o,store)].map(w => w.word),expected);
  }
  assert.equal(marked(group[0],{}),false);
}
// Where every word is asked for, two nouns without a meaning of their own as a pair speak for themselves, and a verb
// that its particle hides leaves its place to the meaning of the two. Nobody leaves on what is only named after on.
function everyWord(text, tags, group) {
  const tokens = [...text.matchAll(/\w+/g)].map(({0:surface,index},i) => ({surface,upos:tags[i][0],deprel:tags[i][1],ranges:[[index,index+surface.length]]}));
  const singles = tokens.map(({surface,ranges,upos}) => ({word:surface,pos:upos === 'VERB' ? 'verb' : 'noun',ranges,senses:/^(?:NOUN|VERB)$/.test(upos) ? ['낱뜻'] : []}));
  const groups = [{senses:[],registeredOnly:true,...group}], store = {level:'all'}, o = settings(store);
  markMeanings(text,tokens,singles,{},names,{},{},groups);
  return [store,{}].map(s => [...glosses(resolve([...singles,...groups],settings(s),s),new Map(),settings(s),s)].map(w => w.word));
}
assert.deepEqual(everyWord('peer pressure',[['NOUN','compound'],['NOUN','root']],{word:'peer pressure',family:'pair',frame:'fixed',pos:'noun',ranges:[[0,13]]})[0],['peer','pressure']);
const pulled = {word:'pull up',family:'phrasal',frame:'particle',pos:'verb',ranges:[[4,13]],senses:['차를 세우다']};
assert.deepEqual(everyWord('car pulled up',[['NOUN','nsubj'],['VERB','root'],['ADP','compound:prt']],pulled),[['car','pull up'],['car']]);
assert.deepEqual(everyWord('car pulled up',[['NOUN','nsubj'],['VERB','root'],['ADP','case']],pulled)[0],['car']);
assert.deepEqual(idiomNouns({'hit a lick':'verb'},{heads:new Map([['hit',new Map([['a',[{lemma:'hit a lick',frame:'verb',literal:true}]]])]])}),['lick']);
assert.deepEqual(idiomNouns({},lick),['lick']);
assert.deepEqual(display('blue bottle',['ADJ','NOUN'],{'blue bottle':'noun'}),['blue','bottle']);
assert.deepEqual(display('Old Faithful',['ADJ','PROPN'],{'old faithful':'name'}),['old','faithful']);
assert.deepEqual(display('Old Faithful',['PROPN','PROPN'],{'old faithful':'name'}),[]);
assert.deepEqual(display('walk the dog',['VERB','DET','NOUN'],{'walk the dog':'verb'}),['walk','the','dog']);
const split = [{word:'give someone credit',family:'idiom',frame:'fixed',pos:'verb',ranges:[[0,4],[13,19]]}];
assert.deepEqual(display('give someone credit',['VERB','PRON','NOUN'],{},split),['someone']);
assert.deepEqual(display('give someone credit',['VERB','PRON','NOUN'],{},split,{'rule:credit':'show','option:idiom':false}),['someone','credit']);
assert.deepEqual(display('ice melts',['NOUN','VERB']),['ice','melts']);
assert.deepEqual(display('ICE arrived',['PROPN','VERB']),['arrived']);
assert.deepEqual(display('Cherry Lane',['PROPN','NOUN']),[]);
assert.deepEqual(display('River of Light',['PROPN','ADP','PROPN'],{'river of light':'name'}),[]);
assert.deepEqual(display('river of light',['NOUN','ADP','NOUN'],{'river of light':'name'}),['river','of','light']);

// A slot may change at the same time as tense, number or spelling.
const fixed = {"give someone a piece of one's mind":'phrase',"break one's heart":'phrase',
  'take a chance':'phrase','scare the hell out of':'phrase','run out of steam':'phrase',
  'cell phone':'noun','dining room':'noun','drive through':'noun'};
const entries = Object.fromEntries(Object.entries(fixed).map(([word,pos])=>[(word === 'cell phone' ? 'cellphone' : word)+'|'+pos,['표현하다']]));
function variants(text, tags, groups=[], store={}) {
  const tokens = [...text.matchAll(/[a-z]+|'s/g)].map(({0:surface,index},i) =>
    ({surface,upos:tags[i],ranges:[[index,index+surface.length]]}));
  const words = tokens.map(({ranges,upos,surface})=>({ranges,word:surface,
    pos:upos === 'VERB' ? 'verb' : 'noun',senses:['낱뜻']}));
  markMeanings(text,tokens,words,entries,names,fixed,{'give someone grief':'verb'},groups,
    {verbs:{gave:'give',broke:'break',took:'take',ran:'run',scared:'scare'},joined:{diningroom:'dining room'},closed:{'cell phone':'cellphone'}});
  return [...automatic(words,new Map(),settings(store),store)].map(w=>[w.word,w.ranges]);
}
assert.deepEqual(variants('gave her a piece of my mind',['VERB']),[["give someone a piece of one's mind",[[0,27]]]]);
assert.deepEqual(variants("broke sam's heart",['VERB']),[["break one's heart",[[0,17]]]]);
assert.deepEqual(variants('broke our hearts',['VERB']),[["break one's heart",[[0,16]]]]);
assert.deepEqual(variants('gave him grief',['VERB']),[]);
assert.deepEqual(variants('gave me advice',['VERB']).map(w=>w[0]),['gave','me','advice']);
assert.deepEqual(variants('took another chance',['VERB']),[['take a chance',[[0,19]]]]);
assert.deepEqual(variants('scared the crap out of',['VERB']),[['scare the hell out of',[[0,22]]]]);
const prefix = {family:'phrasal',frame:'particle',pos:'verb',word:'run out of',ranges:[[0,10]]};
assert.deepEqual(variants('ran out of steam',['VERB'],[prefix]),[['run out of steam',[[0,16]]]]);
assert.deepEqual(variants('ran out of steam',['VERB'],[],{'option:idiom':false}),[]);
assert.deepEqual(variants('ran completely out of steam',['VERB','ADV']),
  [['run out of steam',[[0,3],[15,27]]]]);
assert.deepEqual(variants('ran completely out of steam',['VERB','ADV'],[],{level:'all'}),
  [['run out of steam',[[0,3],[15,27]]],['completely',[[4,14]]]]);
assert.deepEqual(variants('ran, completely out of steam',['VERB','ADV']).map(w=>w[0]),['ran','completely','out','of','steam']);
// A compound has one name however it is spelled: one word unless its right spelling is open.
assert.deepEqual(variants('cell-phones',[]),[['cellphone',[[0,11]]]]);
assert.deepEqual(variants('cell phones',[]),[['cellphone',[[0,11]]]]);
assert.deepEqual(variants('diningrooms',[]),[['dining room',[[0,11]]]]);
assert.deepEqual(variants('cell phones',[],[],{'rule:cellphone':'hide'}),[]);
assert.deepEqual(variants('diningrooms',[],[],{'rule:dining room':'hide'}),[]);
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
assert.deepEqual(nested('mint ice cream','mint ice cream','ice cream',true),['ice cream','mint']);
const particle = {family:'phrasal',pos:'verb',word:'run out',ranges:[[0,7]],senses:['떨어지다']};
const empty = 'run out of ink';
const ink = [...empty.matchAll(/\w+/g)].map(({0:surface,index}) => ({surface,ranges:[[index,index+surface.length]]}));
const common = ink.map(({surface,ranges}) => ({word:surface,pos:'noun',ranges,senses:[]}));
const easy = new Map(common.map(w => [w.word,1]));
markMeanings(empty,ink,common,{[empty+'|phrase']:['잉크가 떨어지다']},names,{[empty]:'phrase'},{},[particle]);
const visible = store => [...automatic(common,easy,settings(store),store)].map(w => w.word);
assert.deepEqual(visible({}),[empty]);
assert.deepEqual(visible({'option:idiom':false}),[]);
assert.deepEqual(visible({'rule:run out of ink':'hide'}),[]);
assert.deepEqual(visible({level:'none'}),[]);
assert.deepEqual(visible({level:'none','rule:run out of ink':'show'}),[empty]);
// The whole idiom, not its familiar components, is the learning target.
for (const level of [0,1,2,3]) {
  assert.deepEqual(idiom('bit by bit',['bit','by','bit'],'bit by bit',{level}),[[0,10]]);
  assert.deepEqual(idiom('bit by bit',['bit','by','bit'],'bit by bit',{level,'option:idiom':false}),[]);
}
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
for (const [text,shown] of [['Ask Grant.',false],['We told Grant, too.',false],['Dr. Grant is in.',false],['He said, "Grant is gone."',true],['The Grant is ready.',true]])
  assert.deepEqual(single(text,'Grant','NOUN','obj','보조금'),shown ? ['보조금'] : [],text);
assert.deepEqual(single('Listen, Colonel. Grant me time.','Grant','VERB','root','허락하다'),['허락하다']);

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
assert.deepEqual(compound('our Ice Cream'),['ice cream','our']);
// An expression that is off keeps the parts whose sense its gloss still says. The others open the whole.
function off(text, key, sense, parts) {
  const tokens = [...text.matchAll(/\w+/g)].map(({0:surface,index}) => ({surface,upos:'NOUN',ranges:[[index,index+surface.length]]}));
  const words = tokens.map(({surface,ranges}) => ({word:surface,pos:'noun',ranges,senses:parts[surface] || []}));
  markMeanings(text,tokens,words,{},names,{},{},[{word:key,family:'pair',pos:'verb',ranges:[[0,text.length]],senses:sense}]);
  const store = {level:'all','option:pair':false}, o = settings(store), chosen = resolve(words,o,store);
  return [[...glosses(chosen,new Map(tokens.map(t => [t.surface,1])),o,store)].map(w => w.word),chosen.map(w => w.word)];
}
assert.deepEqual(off('poke fun','poke fun',['놀리다'],{poke:['찌르다'],fun:['재미']}),[[],['poke fun','poke fun']]);
assert.deepEqual(off('pay heed','pay heed',['주의를 기울이다'],{pay:['지불하다'],heed:['주의']}),[['heed'],['pay heed','heed']]);
// One syllable is no evidence inside another word (문 / 문제).
assert.deepEqual(off('door case','door case',['문제를 풀다'],{door:['문'],case:['풀다']})[0],['case']);
// The parse decides whether the words are the phrase or parts of a larger clause.
function glossed(text, key, rows, sense = '표현', senses = {}) {
  let end = 0;
  const tokens = rows.map(([surface,upos,,deprel]) => {
    const start = text.indexOf(surface,end);
    end = start+surface.length;
    return {surface,upos,deprel,ranges:[[start,end]]};
  });
  tokens.forEach((t,i) => { t.parent = tokens[rows[i][2]-1]; });
  const words = tokens.map(({surface,ranges,upos}) => ({word:surface.toLowerCase(),pos:upos === 'NOUN' ? 'noun' : 'other',ranges,senses:senses[surface] || []}));
  markMeanings(text,tokens,words,{[key+'|phrase']:[sense]},names,{[key]:'phrase'});
  return [...automatic(words,new Map(),settings({}),{})];
}
const clause = (...args) => glossed(...args).map(w => w.word);
// All right and well done mean different things by where they stand, whatever the dictionary lists first.
const used = (...args) => glossed(...args).filter(w => w.focus).map(w => w.senses.slice(0,w.focus).join(' · '));
const allRight = (text, rows) => used(text,'all right',rows,'괜찮은');
const pairOf = (id, head, deprel, upos = 'ADV') => [['all','ADV',id+1,'advmod'],['right',upos,head,deprel]];
const she = [['She','PRON',2,'nsubj'],['left','VERB',0,'root']];
assert.deepEqual(allRight('She left, all right.',[...she,...pairOf(3,2,'parataxis')]),['정말로']);
assert.deepEqual(allRight('She left, all right?',[...she,...pairOf(3,2,'parataxis')]),['알겠지']);
assert.deepEqual(allRight('- She left.\n- all right.',[...she,...pairOf(3,2,'parataxis')]),['좋아 · 알았어']);
assert.deepEqual(allRight('We left, all right!',[['We','PRON',2,'nsubj'],['left','VERB',0,'root'],...pairOf(3,2,'parataxis')]),['좋아 · 알았어']);
assert.deepEqual(allRight('Leave, all right.',[['Leave','VERB',0,'root'],...pairOf(2,1,'parataxis')]),['좋아 · 알았어']);
assert.deepEqual(allRight('Leave, all right, Ruth?',[['Leave','VERB',0,'root'],...pairOf(2,1,'parataxis'),['Ruth','PROPN',1,'vocative']]),['알겠지']);
assert.deepEqual(allRight('Oh, all right, who left?',[['Oh','INTJ',5,'discourse'],...pairOf(2,5,'advmod'),['who','PRON',5,'nsubj'],['left','VERB',0,'root']]),['좋아 · 알았어']);
assert.deepEqual(allRight('Is she all right?',[['Is','AUX',4,'cop'],['she','PRON',4,'nsubj'],...pairOf(3,0,'root','ADJ')]),['괜찮은']);
const wellDone = (text, rows, senses) => used(text,'well done',rows,'잘했어',senses);
const done = (id, head, deprel) => [['well','ADV',id+1,'advmod'],['done','VERB',head,deprel]];
assert.deepEqual(wellDone('Ruth, well done!',[['Ruth','PROPN',3,'nsubj'],...done(2,0,'root')]),['잘했어']);
const cut = [['The','DET',2,'det'],['cut','NOUN',5,'nsubj:pass'],['is','AUX',5,'aux:pass'],...done(4,0,'root')];
assert.deepEqual(wellDone('The cut is well done.',cut),['잘된']);
assert.deepEqual(wellDone('The cut is well done.',cut,{cut:['돼지고기']}).at(-1),'완전히 익힌');
assert.deepEqual(wellDone('They like it well done.',[['They','PRON',2,'nsubj'],['like','VERB',0,'root'],['it','PRON',2,'obj'],...done(4,2,'xcomp')]),['완전히 익힌']);
// Something to say is only said: with a subject the same words are literal.
const leg3 = (...rows) => [...rows,['a','DET',rows.length+2,'det'],['leg','NOUN',rows.length,'obj']];
assert.deepEqual(clause('Break a leg!','break a leg',leg3(['Break','VERB',0,'root']),'행운을 빌어'),['break a leg']);
assert.deepEqual(clause('They break a leg.','break a leg',leg3(['They','PRON',2,'nsubj'],['break','VERB',0,'root']),'행운을 빌어'),[]);
assert.deepEqual(clause('They break a leg.','break a leg',leg3(['They','PRON',2,'nsubj'],['break','VERB',0,'root']),'고생하다'),['break a leg']);
// Any more before an adjective is two degree words; at the end of a clause it is one adverb.
assert.deepEqual(clause('It gets any more exciting.','any more',[['It','PRON',2,'nsubj'],['gets','VERB',0,'root'],
  ['any','ADV',4,'advmod'],['more','ADV',5,'advmod'],['exciting','ADJ',2,'xcomp']]),[]);
assert.deepEqual(clause('He does not care any more.','any more',[['He','PRON',4,'nsubj'],['does','AUX',4,'aux'],
  ['not','PART',4,'advmod'],['care','VERB',0,'root'],['any','ADV',6,'advmod'],['more','ADV',4,'advmod']]),['any more']);
const knows = [['You','PRON',2,'nsubj'],['know','VERB',0,'root']];
assert.deepEqual(clause('You know, it works.','you know',[['You','PRON',2,'nsubj'],['know','VERB',4,'parataxis'],
  ['it','PRON',4,'nsubj'],['works','VERB',0,'root']]),['you know']);
assert.deepEqual(clause('You know why.','you know',[...knows,['why','ADV',2,'ccomp']]),[]);
assert.deepEqual(clause('Did you know?','you know',[['Did','AUX',3,'aux'],['you','PRON',3,'nsubj'],['know','VERB',0,'root']]),[]);
assert.deepEqual(clause('some kind of tool',"kind of",[['some','DET',2,'det'],['kind','NOUN',0,'root'],
  ['of','ADP',4,'case'],['tool','NOUN',2,'nmod']]),[]);
assert.deepEqual(clause("Oh, dear.",'oh dear',[['Oh','INTJ',2,'discourse'],['dear','NOUN',0,'root']]),['oh dear']);
assert.deepEqual(clause('Oh, well done.','oh well',[['Oh','INTJ',3,'discourse'],['well','ADV',3,'advmod'],['done','VERB',0,'root']]),[]);

// Inside a sentence the same words need the gloss of a verb.
function told(text, rows) {
  let end = 0;
  const tokens = rows.map(([surface,upos,,deprel]) => ({surface,upos,deprel,ranges:[[text.indexOf(surface,end),end = text.indexOf(surface,end)+surface.length]]}));
  tokens.forEach((t,i) => { t.parent = tokens[rows[i][2]-1]; });
  const words = tokens.map(({surface,ranges,upos}) => ({word:surface.toLowerCase(),pos:upos === 'VERB' ? 'verb' : 'other',ranges,senses:[]}));
  markMeanings(text,tokens,words,{'calm it down|phrase':['진정해','조용히 하다'],'calm it down|verb':['진정하다']},names,{'calm it down':'phrase'});
  return [...automatic(words,new Map(),settings({}),{})].map(w => w.senses.join(' · '));
}
const calm = (id, head = 0, deprel = 'root') => [['calm','VERB',head,deprel],['it','PRON',id,'obj'],['down','ADP',id,'compound:prt']];
assert.deepEqual(told('calm it down!',calm(1)),['진정해 · 조용히 하다']);
assert.deepEqual(told('We calm it down.',[['We','PRON',2,'nsubj'],...calm(2)]),['진정하다 · 조용히 하다']);
// The kind of question that the parser gives a second subject.
assert.deepEqual(clause('Where the heck have you been?','where the heck',[['Where','ADV',0,'root'],['the','DET',3,'det'],['heck','NOUN',1,'nsubj'],
  ['have','AUX',1,'aux'],['you','PRON',1,'nsubj'],['been','AUX',1,'cop']]),['where the heck']);

// A noun that begins with -ing is looked up as it is written. After who does something, it is a verb.
function board(text) {
  const tokens = [...text.matchAll(/\w+/g)].map(({0:surface,index}) => ({surface,upos:surface.endsWith('ing') ? 'VERB' : 'NOUN',ranges:[[index,index+surface.length]],
    modifiesNext:surface.endsWith('ing')}));
  const words = tokens.map(({surface,ranges,upos}) => ({word:surface.replace(/^cutting$/,'cut').replace(/s$/,''),pos:upos.toLowerCase(),ranges,senses:[]}));
  markMeanings(text,tokens,words,{'cutting board|noun':['도마']},names,{});
  return [...automatic(words,new Map(),settings({}),{})].map(w => text.slice(...w.ranges[0]));
}
assert.deepEqual(board('Those are cutting boards'),['cutting boards']);
for (const text of ['She was cutting boards','Were you cutting boards','They are still cutting boards']) assert.deepEqual(board(text),[],text);

// Inside a sentence a capital marks a name, but not how one addresses people.
function capitals(text, surface, upos, deprel, extra = {}) {
  const at = text.indexOf(surface), token = {surface,upos,deprel,ranges:[[at,at+surface.length]],...extra};
  const item = {word:extra.word || surface.toLowerCase(),pos:upos === 'VERB' ? 'verb' : 'noun',ranges:token.ranges,senses:['낱뜻']};
  markMeanings(text,[token],[item],{},names);
  return [item.word,...[...automatic([item],new Map(),settings({}),{})].flatMap(w => w.senses)];
}
assert.deepEqual(capitals('my son, Grant.','Grant','NOUN','conj'),['grant']);
assert.deepEqual(capitals('Thanks, Skip!','Skip','VERB','parataxis'),['skip']);
assert.deepEqual(capitals('Thanks, Grant!','Grant','NOUN','parataxis',{actor:true}),['grant','낱뜻']);
assert.deepEqual(capitals('Ask Mr. Burns.','Burns','PROPN','flat',{word:'burn'}),['burns']);
assert.deepEqual(capitals('the Snares penguins','Snares','NOUN','compound',{word:'snare'}),['snares']);
assert.deepEqual(capitals('Lord of the Rings book','Rings','NOUN','compound',{word:'ring'}),['ring','낱뜻']);

// The table names the setting of an expression, and a preposition after it changes nothing.
const {families} = analysis.indexExpressions({schemaVersion:3,entries:[],forms:[],families:{pair:['pay attention'],idiom:['of course'],phrasal:['keep out']}});
for (const [word,shape,kind] of [['pay attention','fixed','pair'],['pay attention to','open','pair'],['of course','open','idiom'],['keep out of','open','phrasal'],['wear out','particle','phrasal']])
  assert.equal(family({families},word,shape),kind);

// The lookup of a word that moves also tells what the pair can mean.
const stepped = [{surface:'stepped',upos:'VERB',ranges:[[0,7]]},{surface:'down',upos:'ADV',ranges:[[8,12]]}];
const steps = stepped.map(({surface,ranges},i) => ({word:surface,pos:i ? 'adv' : 'verb',ranges,senses:['낱뜻']}));
const stepDown = {word:'step down',family:'phrasal',pos:'verb',ranges:[[0,12]],senses:['물러나다'],registeredOnly:true};
markMeanings('stepped down',stepped,steps,{},names,{},{},[stepDown]);
assert.deepEqual(resolve(steps,settings({}),{}).map(w => [w.word,w.also?.word]),[['stepped','step down'],['down','step down']]);

// One visible word is one entry, whatever the parser split it into.
const lexicon = {entries:{'father-in-law|noun':['장인'],'coffee|noun':['커피'],'coffee-maker|noun':['커피 메이커']},
  forms:{'coffee-makers|noun':'coffee-maker'}};
function joined(text, rows) {
  let end = 0;
  const tokens = rows.map(([surface,upos,deprel]) => {
    const start = text.indexOf(surface,end);
    end = start+surface.length;
    return {surface,upos,deprel,ranges:[[start,end]]};
  });
  const words = tokens.map(({surface,ranges,upos}) => ({word:surface.toLowerCase(),pos:upos === 'NOUN' ? 'noun' : 'other',ranges,senses:[]}));
  return joinWords(text,tokens,words,lexicon).map(w => [w.word,text.slice(...w.ranges[0])]);
}
assert.deepEqual(joined("She wouldn’t go",[['She','PRON'],['would','AUX'],['n’t','PART'],['go','VERB']]),
  [['she','She'],["wouldn't",'wouldn’t'],['go','go']]);
assert.deepEqual(joined("They'd stay",[['They','PRON'],["'d",'AUX'],['stay','VERB']]),[["they'd","They'd"],['stay','stay']]);
assert.deepEqual(joined("Let's go",[['Let','VERB'],["'s",'PRON'],['go','VERB']]),[["let's","Let's"],['go','go']]);
// However the parser reads the 's.
assert.deepEqual(joined("Let's go!",[['Let','VERB'],["'s",'PART','case'],['go','VERB']]),[["let's","Let's"],['go','go']]);
assert.deepEqual(joined("The coffee's hot",[['The','DET'],['coffee','NOUN'],["'s",'AUX'],['hot','ADJ']]),
  [['the','The'],['coffee',"coffee's"],['hot','hot']]);
assert.deepEqual(joined("nobody's fault",[['nobody','PRON','nmod:poss'],["'s",'PART','case'],['fault','NOUN']]),
  [['nobody',"nobody's"],['fault','fault']]);
assert.deepEqual(joined("father-in-law's",[['father','NOUN'],['in','ADP'],['law','NOUN'],["'s",'PART','case']]),
  [['father-in-law',"father-in-law's"]]);
assert.deepEqual(joined('coffee-makers',[['coffee','NOUN'],['makers','NOUN']]),[['coffee-maker','coffee-makers']]);
assert.deepEqual(joined('coffee-lover',[['coffee','NOUN'],['lover','NOUN']]),[['coffee','coffee'],['lover','lover']]);
// Without an entry of its own, a hyphenated expression is its spaced spelling, unless that one is a verb.
Object.assign(lexicon.entries,{'coffee to go|phrase':['가져가는 커피'],'coffee up|verb':['커피를 마시다']});
assert.deepEqual(joined('coffee-to-go',[['coffee','NOUN'],['to','ADP'],['go','NOUN']]),[['coffee to go','coffee-to-go']]);
assert.deepEqual(joined('coffee-up',[['coffee','NOUN'],['up','ADP']]),[['coffee','coffee'],['up','up']]);
// An e-mail is an email, but to re-sign is not to resign, and nobody stammers about a dodo.
Object.assign(lexicon.entries,{'email|noun':['이메일'],'resign|verb':['사임하다'],'dodo|noun':['도도']});
lexicon.forms['emails|noun'] = 'email';
assert.deepEqual(joined('e-mails',[['e','NOUN'],['mails','NOUN']]),[['email','e-mails']]);
assert.deepEqual(joined('re-sign',[['re','VERB'],['sign','VERB']]),[['re','re'],['sign','sign']]);
assert.deepEqual(joined('do-do',[['do','AUX'],['do','VERB']]),[['do','do'],['do','do']]);
assert.deepEqual(joined('C-coffee?',[['coffee','NOUN']]),[['coffee','C-coffee']]);
const masked = text => analysis.prepareUtterances(text).map(turn => turn.text);
assert.deepEqual(masked('W-w-water! Th-that'),['    water!    that']);
assert.deepEqual(masked('Bye-bye, co-conspirator on D-Day'),['Bye-bye, co-conspirator on D-Day']);
// What is left of and is one, whichever marks it keeps. Vitamin N is a letter.
assert.deepEqual(["Rock 'n' roll",'Rock n’ roll','Rock n roll','Vitamin N is'].map(text => masked(text)[0]),['Rock  &  roll','Rock &  roll','Rock & roll','Vitamin N is']);
// A bare n joins two words of a kind, and is the letter beside the words of grammar.
assert.deepEqual(['We went up n down','You n me','Say the n word','If n is ten','Repeat it n times'].map(text => masked(text)[0]),['We went up & down','You & me','Say the n word','If n is ten','Repeat it n times']);
assert.deepEqual(masked("Well, I-I know. We-we'll see the-the door. A so-so no-no"),["Well,   I know.    we'll see     the door. A so-so no-no"]);
// Inflections that the dictionary doesn't list still meet at one headword.
for (const form of ['squelch','squelches','squelched','squelching']) assert.equal(analysis.headword(form,'verb'),'squelch');
assert.equal(analysis.headword('doohickeys','noun'),'doohickey');
assert.equal(analysis.headword('chaos','noun'),'chaos');
// A list has no sentence, so the dialogue review leads, then local corrections, then the rest.
const please = {entries:{'please|verb':['기쁘게 하다'],'please|adv':['제발'],'bore|noun':['구멍']},forms:{}};
assert.equal(headwordSenses(please,'please',new Set(['please|verb']),new Set())[0],'기쁘게 하다');
assert.equal(headwordSenses(please,'please',new Set(['please|verb','please|adv']),new Set(['please|adv']))[0],'제발');

// A list answers for the same names as a subtitle: derived adverbs and words saved with a clitic.
const lookupIndex = () => ({entries:{'urgent|adj':['긴급한'],'patient|adj':['참을성 있는'],'they|pron':['그들'],
  'stop|verb':['멈추다'],'gang up|verb':['떼 지어 괴롭히다'],'fall in love|verb':['사랑에 빠지다'],'moped|noun':['모페드'],"can't|verb":['할 수 없다']},forms:{'stops|verb':'stop','stops|noun':'stop','bore|verb':'bear','bore|noun':'bore','loving|verb':'love'},
  renamed:{artistic:['autistic'],loving:['fucking'],"nobody's":['nobody']},verbs:new Set(['yodel','mope','mop','hopscotch','frolic','frolick','schmooze','schmooz','singe','sing','teethe','belie','kvetch']),
  adverbEndings:[['한','하게'],['적인','적으로']]});
const listed = word => headwordSenses(lookupIndex(),word,new Set(),new Set());
assert.deepEqual(listed('urgently'),['긴급하게']);
assert.deepEqual(listed('patiently'),[]);
assert.deepEqual(listed("they'd've"),['그들']);
assert.deepEqual(listed("can't"),['할 수 없다']);
assert.deepEqual(listed("zoe's"),[]);
assert.deepEqual(listed('gang up on'),['떼 지어 괴롭히다']);
assert.deepEqual(listed('fall in love with'),['사랑에 빠지다']);
assert.deepEqual(listed('gang up slowly'),[]);
const attested = lookupIndex();
attested.entries['urgently|adv'] = ['급히'];
addAdverb(attested,'urgently');
assert.deepEqual(attested.entries['urgently|adv'],['급히']);
// Tragically and visibly come from tragic and visible, and lively is an adjective, not live with an ending.
const derived = lookupIndex();
Object.assign(derived.entries,{'tragic|adj':['비극적인'],'visible|adj':['선명한'],'live|adj':['생생한'],'lively|adj':['활기찬']});
for (const [word,senses] of [['tragically',['비극적으로']],['visibly',['선명하게']],['lively',['활기찬']]])
  assert.deepEqual(headwordSenses(derived,word,new Set(),new Set()),senses,word);
// Every inflection of a verb without a meaning leads to one root, including those the spelling leaves open.
for (const [root,forms] of [['yodel','yodels yodeled yodelled yodeling'],['mope','mopes moped moping'],['mop','mops mopped mopping'],
  ['frolic','frolics frolicked frolicking'],['schmooze','schmoozes schmoozed schmoozing'],['teethe','teethes teething'],
  ['sing','sings singing'],['belie','belies belied belying'],['kvetch','kvetches kvetched kvetching'],['stop','stopped']]) {
  for (const form of forms.split(' ')) assert.equal(verbRoot(lookupIndex(),form),root,form);
}
for (const form of ['sterling','schmooze','red','bus']) assert.equal(verbRoot(lookupIndex(),form),undefined,form);
// Rows from an earlier version move to the name that subtitles use now. Entries, homographs and names stay.
for (const [before,sentence,now] of [['ca','I can’t.',"can't"],['stops','',"stop"],['yodele','She yodeled.','yodel'],['moping','He is moping.','mope'],
  ['moped','He moped.','moped'],['bore','A bore.','bore'],['moping','Mr. Moping left.','moping'],['moping','','moping'],['give up','I gave up.','give up']])
  assert.equal(currentName(lookupIndex(),before,sentence),now,before);
assert.equal(currentName(null,'wo'),"won't");
// Glasses was filed under glass until it had a meaning of its own. Five minutes are still minutes of time.
const plurals = {entries:{'glass|noun':['유리'],'glasses|noun':['안경'],'minute|noun':['분'],'minutes|noun':['회의록']},forms:{},renamed:{},verbs:new Set()};
for (const [before,sentence,now] of [['glass','Where are my glasses?','glasses'],['glass','He broke a glass.','glass'],['glass','A glass for my glasses.','glass'],
  ['minute','Give me five minutes.','minute']]) assert.equal(currentName(plurals,before,sentence),now,sentence);
// A word that was taken for a form of another one gets its own name back, if the sentence has it and not the other.
for (const [before,sentence,now] of [['autistic','She’s artistic.','artistic'],['autistic','He is autistic, not artistic.','autistic'],
  ['autistic','','autistic'],['love','A loving home.','love'],['fucking','A loving home.','loving'],['nobody','It is nobody’s fault.','nobody']])
  assert.equal(currentName(lookupIndex(),before,sentence),now,sentence);
// A short form is the whole word: its apostrophe tells it from another word, and an -in' has to be an -ing.
const short = () => ({entries:{'because|conj':['왜냐하면'],'and|conj':['그리고'],'cause|noun':['원인'],'around|prep':['주위에'],'around|adv':['이리저리'],'round|noun':['차례'],'bout|noun':['시합'],
  'about|prep':['에 대해'],'them|pron':['그들을'],'sing|verb':['노래하다'],'nothing|pron':['아무것도'],'win|verb':['이기다'],'wing|noun':['날개'],'darling|noun':['자기야']},
  forms:{"'cause|conj":'because','cause|conj':'because',"'round|prep":'around',"'round|adv":'around',"'bout|prep":'about','bout|prep':'about',
    "'em|pron":'them','em|pron':'them',"'n'|conj":'and','singing|verb':'sing'},renamed:{},verbs:new Set()});
for (const [cut,part,word,pos] of [["'cause",'intj','because','conj'],["'round",'noun','around','prep'],["'round",'adv','around','adv'],["singin'",'verb','singing','verb'],
  ["nothin'",'pron','nothing','pron'],["win'",'verb'],["'round'",'noun'],["erin'",'noun']])
  assert.deepEqual(fullWord(short(),cut,part),word && {word,pos},cut);
for (const [before,sentence,now] of [['cause','He quit ’cause he was tired.','because'],['cause','The cause is unknown.','cause'],['cause','’Cause the cause is unknown.','cause'],['cause','','cause'],
  ['bout','The bout lasted an hour.','bout'],['bout','How ’bout lunch?','about'],['round','One more round.','round'],['em','Get ’em.','them'],['em','','them'],['em','em','them'],
  // A mark that may open a quotation leaves the row alone.
  ['round',"'Round two,' he said.",'round'],['cause',"'Cause and effect,' she said.",'cause'],['cause',"'Cause effects last.",'cause'],['bout',"'Bout time,' he said.",'bout'],
  ['cause',"She calls it 'cause and effect'.",'cause'],['cause',"He quit 'cause he was singin' badly.",'because'],['em',"'Get 'em,' he said.",'them'],
  ['singin','She’s singin’ again.','sing'],['nothin','Nothin’ here.','nothing'],["darlin'",'','darling'],['n','Rock ’n’ roll.','and'],['round',"They said 'round' twice.",'round'],['win','He said ‘win’ twice.','win'],['erin','Erin’s here.','erin']])
  assert.equal(currentName(short(),before,sentence),now,before+': '+sentence);
// A name follows what the subtitles call the word, where the sentence leaves no doubt.
const later = () => ({entries:{'been|verb':['있었다'],'be|verb':['이다'],'miss|verb':['그리워하다'],'missing|adj':['실종된'],'being|noun':['존재'],'elect|verb':['선출하다'],'elected|adj':['선출된'],'laptop|noun':['노트북'],'dining room|noun':['식당'],'french horn|noun':['호른'],
  'draw|verb':['그리다'],'fell|verb':['베다'],'morning|noun':['아침']},
  forms:{'being|verb':'be','missing|verb':'miss','elected|verb':'elect','lap top|noun':'laptop','drew|verb':'draw','felled|verb':'fell'},
  variants:{joined:{diningroom:'dining room'},closed:{'lap top':'laptop'}},renamed:{},verbs:new Set()});
for (const [before,sentence,now] of [['been','I have been ill.','been'],['miss','He is missing.','missing'],['miss','Two are missing from here.','missing'],['miss','She is missing a tooth.','miss'],['miss','I miss her.','miss'],['being','I’m just being kind.','be'],['being','A human being.','being'],['being','','being'],
  ['elect','Our elected leaders.','elected'],['elect','They were elected.','elect'],['elect','They elect him.','elect'],['lap top','','laptop'],['laptop','My laptop.','laptop'],
  ['diningroom','','dining room'],['French horn','A French horn.','french horn'],['drew','Will you help Drew?','drew'],['drew','She drew it.','draw'],['fel','They felled it.','fell'],
  ['croutons','With croutons, please.','crouton'],['croutons','','croutons'],['croutons','croutons','croutons'],['teagues','Ms. Teagues!','teagues'],['mornin','Each mornin’, I wake.','morning']])
  assert.equal(currentName(later(),before,sentence),now,before+': '+sentence);
// Words that stood alone in an earlier version may be one with others now. Only a sentence without the word by itself,
// or a meaning that the whole alone has, tells so. Titles are one word whoever they belong to.
const grouped = () => ({entries:{'ex|noun':['전 애인'],'ex-wife|noun':['전처'],'load|noun':['짐'],'loads of|phrase':['아주 많은'],'god|noun':['신'],'oh my god|phrase':['맙소사'],'look|verb':['보다'],'look for|verb':['찾다'],
  'water bottle|noun':['물병'],'hot water bottle|noun':['탕파'],'majesty|noun':['폐하','위엄'],'your majesty|noun':['폐하'],'repress|verb':['억누르다'],'repressed|adj':['억눌린'],'i|pron':['나'],'do|verb':['하다']},
  forms:{'loads|noun':'load','bottles|noun':'bottle','repressed|verb':'repress','did|verb':'do'},variants:{joined:{},closed:{},titles:{'your majesty':'majesty'}},renamed:{},verbs:new Set()});
for (const [before,sentence,now,meaning] of [['ex','Lonnie’s ex-wife.','ex-wife'],['ex','My ex met his ex-wife.','ex'],['ex','','ex'],['i','I’m late.',"i'm"],['i','I know I’m late.','i'],['i',"I'm sure I'll go.",'i'],['do','He didn’t go.',"didn't"],
  ['load','There’s loads of stuff.','loads of','아주 많은'],['load','There’s loads of stuff.','load','짐'],['load','Loads of men load it.','load','아주 많은'],['god','Oh my god.','god','신'],['look','I look for it.','look','보다'],
  ['water bottle','Hot water bottles, sir.','hot water bottle','물병 · 물통'],['water bottle','A water bottle.','water bottle'],['your majesty','','majesty'],['majesty','Your Majesty.','majesty','폐하'],
  ['repress','My sexually repressed friend.','repressed'],['repress','He repressed it.','repress']])
  assert.equal(currentName(grouped(),before,sentence,meaning),now,before+': '+sentence);
// An expression has its own tense meaning wherever its verb form, its adverbs and a contraction leave it in place.
const tenses = {form:{'present-perfect':'이름','past-perfect':'이름','modal-perfect':'이름','passive-present':'이름',
  'passive-present-perfect':'이름','present-progressive':'이름'},
  expression:{'have been to':'가 봄','used to':'예전','be used to':'익숙','be about to':'막 하려 함','have got':''}};
function tense(label, text, verb, to = 'ADP') {
  const tokens = [...text.matchAll(/[A-Za-z]+(?=n't)|n't|'?[A-Za-z]+/g)].map(({0:surface,index}) =>
    ({surface,upos:surface === 'to' ? to : 'X',ranges:[[index,index+surface.length]]}));
  let at = 0;
  const ranges = verb.split('…').map(part => [at = text.indexOf(part,at),at += part.length]);
  return tenseMeaning({label,ranges},text,tokens,tenses);
}
for (const [text,verb,label = 'present-perfect'] of [["I've been to Oslo.","'ve been"],["She's already been to Oslo.","'s…been"],['He had been to Oslo.','had been','past-perfect'],
  ['Have you been to Oslo?','Have…been'],['No, we have been to Oslo.','have been']]) assert.equal(tense(label,text,verb),'가 봄',text);
assert.equal(tense('present-perfect','He has been to blame.','has been','PART'),'이름');
assert.equal(tense('present-perfect','She has been ill.','has been'),'이름');
assert.equal(tense('habitual-past','He used to smoke.','used to smoke','PART'),'예전');
assert.equal(tense('passive-present',"I'm used to it.","'m used"),'익숙');
assert.equal(tense('passive-present','It is used to cut bread.','is used','PART'),'이름');
assert.equal(tense('simple-present',"I'm about to leave.","'m",'PART'),'막 하려 함');
assert.equal(tense('simple-present',"I'm not about to leave.","'m not",'PART'),undefined);
assert.equal(tense('simple-past','I got used to it.','used'),undefined);
assert.equal(tense('present-perfect',"I've got a gun.","'ve got"),undefined);
// So does an adverb behind the group: She is really gone.
{
  const text = 'She is really gone.', tokens = [['She','PRON'],['is','AUX'],['really','ADV'],['gone','ADJ']].map(([surface,upos]) =>
    ({surface,upos,ranges:[[text.indexOf(surface),text.indexOf(surface)+surface.length]]}));
  assert.equal(tenseMeaning({label:'simple-present',ranges:[[4,6]]},text,tokens,{form:{},expression:{'be gone':'없음'}}),'없음');
}
// Nobody is baking says as little of baking as She is not baking does.
const baking = (text, subject, determiner) => {
  const token = (surface,deprel,parent) => ({surface,upos:'X',deprel,parent,ranges:[[text.indexOf(surface),text.indexOf(surface)+surface.length]]});
  const verb = token('baking','root'), who = token(subject,'nsubj',verb);
  return tenseMeaning({label:'present-progressive',ranges:[[text.indexOf('is'),text.length-1]]},text,[...determiner ? [token(determiner,'det',who)] : [],who,verb],tenses);
};
assert.equal(baking('Nobody is baking.','Nobody'),undefined);
assert.equal(baking('No cook is baking.','cook','No'),undefined);
assert.equal(baking('The cook is baking.','cook','The'),'이름');
// It says what is so. A negation, before the verb as well, and a modal do not.
for (const [text,verb,label = 'present-perfect'] of [["I haven't been to Oslo.","haven't been"],['He has never been to Oslo.','has never been'],['None of us have been to Oslo.','have been'],
  ['She could have been to Oslo.','could have been','modal-perfect'],["I'd have been to Oslo.","'d have been",'modal-perfect'],['I never used to smoke.','used to smoke','habitual-past']])
  assert.equal(tense(label,text,verb,label === 'habitual-past' ? 'PART' : 'ADP'),undefined,text);
assert.equal(tense('present-perfect',"I haven't seen it.","haven't seen"),'이름');
// What did not happen came before nothing.
for (const [text,verb,shown] of [['If you had asked me, I would go.','had asked'],['I wish they had asked.','had asked'],['Had I known, I would go.','Had…known'],['Had you met before?','Had…met','이름'],['They had asked if I knew.','had asked','이름']])
  assert.equal(tense('past-perfect',text,verb),shown,text);
assert.equal(tense('passive-present',"It's not only surrounded by sea.","'s not only surrounded"),'이름');
for (const [label,yes,no] of [['passive-present-perfect','has been fixed',"hasn't been fixed"],
  ['present-progressive','is taking','is not taking']]) {
  assert.equal(tense(label,`It ${yes}.`,yes),'이름');
  assert.equal(tense(label,`It ${no}.`,no),undefined);
}
console.log('Meaning spans, discourse, names and manual overrides passed');
