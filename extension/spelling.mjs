// One word is written in many ways: goin', 'em, Lemme, soooo, “no”, OH, NO! The parser, the rules and the dictionary read its
// usual spelling, and what they find is put back on the words as the subtitle has them.
import {cutWord, fullWord, lexemes, merge, readings, verbRoot} from './meanings.mjs';

// Marks of one width that say the same.
const marks = {'’':"'",'‘':"'",'“':'"','”':'"','‐':'-','‑':'-'};
const plainMarks = text => text.replace(/[’‘“”‐‑]/g, mark => marks[mark]);

// Several words written as one. What stands behind whatcha tells its verb, and kinda is one adverb to the parser as well.
const progressive = /^\s+(?:not\s+)?(?:gonna\b|\w+in(?:g\b|'))/i;
const merged = {
  lemme:'let me', gimme:'give me', hafta:'have to', "'tis":'it is', tis:'it is', "'twas":'it was', twas:'it was',
  lotta:'lot of', lotsa:'lots of', outta:'out of',
  kinda:(after, before) => /\b(?:what|which|some|any|every|all|same|other|the)\s+$/i.test(before) ? 'kind of' : 'kinda', sorta:'kinda',
  dunno:(after, before) => /[\p{L}\d]\s+$/u.test(before) ? "don't know" : "I don't know",
  whatcha:after => progressive.test(after) ? 'what are you' : /^\s+(?:got|been)\b/i.test(after) ? 'what have you' : 'what do you',
  whaddya:'what do you', didja:'did you', wouldja:'would you', couldja:'could you',
};
// The expression that the adverb stands for: sort of famous.
const phrases = {kinda:'kind of',sorta:'sort of'};

// The 1st floor, but June 1st.
const ordinals = {'1st':'first','2nd':'second','3rd':'third'}, month = /\b(?:Jan|Feb|Mar|Apr|May|Jun|Jul|Aug|Sep|Oct|Nov|Dec)[a-z]*\.?\s+$/;

const known = (index, word) => readings(index,word).length > 0 || index.verbs.has(word) || !!verbRoot(index,word);
// Sooo is so, and goood is good. Mmm, World War III and AAA are written so.
function unstretched(index, word) {
  if (!/(\p{L})\1\1/iu.test(word) || /^(\p{L})\1+$/iu.test(word)) return;
  const [twice,once] = ['$1$1','$1'].map(kept => word.replace(/(\p{L})\1{2,}/giu,kept));
  // Ohhh is oh, although ohh is written as well.
  return [twice,once].find(short => known(index,short.toLowerCase()) && readings(index,short.toLowerCase()).some(r => r.pos !== 'intj')) ||
    [once,twice].find(short => known(index,short.toLowerCase()));
}
// Without its apostrophe a short form is one only if it is no other word: em, til and coulda, but not cause and bout.
function shortForm(index, word) {
  if (['noun','verb','adj','adv','intj'].some(pos => index.entries[word+'|'+pos])) return;
  const verb = index.forms[word+'|verb'];
  return ['conj','prep','pron'].map(pos => index.forms[word+'|'+pos]).find(Boolean) || (verb?.endsWith("'ve") ? verb : undefined);
}

const letters = (word, written) => word === 'I' || !/^\W*\p{Lu}/u.test(written) ? word
  : /\p{Lu}.*\p{Lu}/u.test(written) && !/\p{Ll}/u.test(written) ? word.toUpperCase() : word[0].toUpperCase()+word.slice(1);

// Who speaks and what is heard keep their capitals: they tell them from what is said.
const aside = /\[[^\]]*\]|\([^)]*\)|^[ \t]*-?[ \t]*\p{Lu}[\p{Lu}\d .'#-]*:(?=\s|$)/gmu;
function smallLetters(index, text) {
  const kept = [...text.matchAll(aside)].map(m => [m.index,m.index+m[0].length]);
  const said = [...text.matchAll(lexemes)].filter(({index:at}) => !kept.some(([a,b]) => a <= at && at < b));
  if (said.length < 2 || said.some(([word]) => /\p{Ll}/u.test(word))) return text;
  for (const {0:word,index:at} of said) {
    // A word that no dictionary knows is a name.
    const lower = word.toLowerCase(), base = lower.replace(/(?:n't|'.*)$/,''), verb = () => globalThis.nlp?.(lower).has('#Verb');
    const named = !/\d/.test(base) && ![lower,base,base+'g'].some(form => known(index,form)) && !verb();
    text = text.slice(0,at)+(named ? word[0]+lower.slice(1) : lower)+text.slice(at+word.length);
  }
  return text;
}
// Each sentence, I and Mr. Lee get their capitals. After dots it may go on, and so it does after a line that ends no sentence.
const ends = /(?<![.…]|\b(?:mrs?|ms|dr|st|[ap]\.m|\p{L}))[.!?]["']?\s*$/iu;
const capitals = (text, goes) => text.replace(/\p{Ll}[\p{L}']*/gu,(word, at) => {
  const before = text.slice(0,at).replace(aside,''), opens = /^[\s"'-]*$/.test(before) ? !goes : ends.test(before) || /\n\s*-\s*["']?$/.test(before);
  return opens && !/[\p{L}\d]$/u.test(before) || /^i(?:'|$)/.test(word) || /^(?:mrs?|ms|dr)$/.test(word) || /(?:^|\s)(?:mrs?|ms|dr)\.?\s$/i.test(before) ? word[0].toUpperCase()+word.slice(1) : word;
});
// A line in small letters may go on with the last one. One that ends a sentence and begins another so has no capitals at all.
const small = text => /\p{Ll}/u.test(text) && !/\p{Lu}/u.test(text);
const uncapitalized = (text, previous) => small(text) && (/(?<![\p{L}'])(?:i(?=['\s])|(?:mrs?|ms|dr)\.\s)/u.test(text) || ends.test(previous) && !/\p{Lu}/u.test(previous) ||
  [...text.matchAll(/\s["']?\p{Ll}/gu)].some(m => ends.test(text.slice(0,m.index))));

// The usual spelling of a subtitle, and restore, which puts its ranges back on the subtitle.
export function respell(written, index, previous = '') {
  let text = plainMarks(written);
  const said = plainMarks(previous), lowered = index ? smallLetters(index,text) : text;
  if (lowered !== text || uncapitalized(text,said)) text = capitals(lowered,!!said && !ends.test(said));
  // Get rid⏎of it: a sentence goes on in the next row.
  text = text.replace(/(?<=[^\s\])♪])\r?\n(?=["']?\p{Ll})/gu, gap => ' '.padStart(gap.length));
  const edits = [], edit = (from, to, plain, word) => edits.push({from,to,plain,word});
  for (const {0:word,index:at} of text.matchAll(lexemes)) {
    let from = at, to = at+word.length;
    const lower = word.toLowerCase(), led = /(?:^|[^\p{L}\d])'$/u.test(text.slice(0,at)) && Object.hasOwn(merged,"'"+lower);
    const key = led ? "'"+lower : lower;
    // A kinda-sorta friend and a will-o'-the-wisp are words of their own, but a-dancin' is dancing.
    const old = /in$/i.test(word) && text[to] === "'" && /(?<![\p{L}\d'])a-$/iu.test(text.slice(0,at));
    if (!old && /[\p{L}\d]-$/u.test(text.slice(0,at)) || /^'?-\p{L}/u.test(text.slice(to))) continue;
    if (Object.hasOwn(merged,key)) {
      if (led) from--;
      const plain = typeof merged[key] === 'string' ? merged[key] : merged[key](text.slice(to),text.slice(0,at));
      edit(from,to,letters(plain,word),key);
      continue;
    }
    if (Object.hasOwn(ordinals,lower) && /^\s+\p{Ll}/u.test(text.slice(to)) && !month.test(text.slice(0,at))) edit(from,to,ordinals[lower]);
    // 'S and 're stand apart from their word at times.
    if (!index || /^(?:s|m|re|ve|ll|d|t)$/.test(lower)) continue;
    const cut = cutWord(index,written,from,to), marked = cut !== lower && cut !== "'"+lower+"'";
    const plain = marked ? fullWord(index,cut)?.word : unstretched(index,word) ?? shortForm(index,lower);
    if (!plain || plain === lower) continue;
    if (marked && cut.startsWith("'")) from--;
    if (marked && cut.endsWith("'")) to++;
    if (old) from -= 2;
    edit(from,to,letters(plain,word));
  }
  // Is he "dead"?: a mark around one word in the middle of a sentence only sets it off, unless the word is what is said or called.
  for (const {0:quoted,2:word,index:at} of text.matchAll(/(?<=[\p{L}\d] )(?<!\b(?:sa(?:y|ys|id|ying)|(?:call|yell|shout|whisper|scream|answer|spell)(?:s|ed|ing)?|typ(?:es?|ed|ing)|writ(?:es?|ing)|wrote|do|does|did|me|you|him|her|it|us|them) )(["'])([\p{L}\d]+(?:'\p{L}+)?)\1(?![\p{L}\d'])/giu))
    if (word.toLowerCase() !== 'n' && !edits.some(e => e.from < at+quoted.length && at < e.to)) edit(at,at+quoted.length,word);
  for (const {index:at} of text.matchAll(/…/g)) edit(at,at+1,'...');
  if (!edits.length) return {text,adverbs:[],restore:cue => cue};
  edits.sort((a,b) => a.from-b.from);
  let plain = '', done = 0;
  for (const e of edits) {
    plain += text.slice(done,e.from);
    e.start = plain.length;
    plain += e.plain;
    e.end = plain.length;
    done = e.to;
  }
  plain += text.slice(done);
  // Kinda is marked as kind of is.
  const adverbs = edits.filter(e => e.plain.toLowerCase() === 'kinda').map(e => ({word:phrases[e.word],ranges:[[e.start,e.end]]}));
  // The structure marks need the original position even when one word becomes several (gimme).
  const back = (at, end) => {
    let shift = 0;
    for (const e of edits) {
      if (at < e.start || at === e.start && end) break;
      if (at < e.end || at === e.end && end) return end ? e.to : e.from;
      shift = e.to-e.end;
    }
    return at+shift;
  };
  return {text:plain,adverbs,original:back,restore:cue => restore(cue,edits,index,back)};
}

function restore({items, words, ...cue}, edits, index, back) {
  const spans = ranges => {
    const found = [];
    for (const range of ranges.map(([a,b]) => a === b ? [back(a),back(a)] : [back(a),back(b,true)]))
      if (!found.some(([a,b]) => a <= range[0] && range[1] <= b)) found.push(range);
    return found;
  };
  const meets = (e, {ranges}) => ranges.some(([a,b]) => a < e.end && e.start < b);
  for (const e of edits) if (e.word) {
    items = items.filter(({kind,ranges:[[at]]}) => kind !== 'boundary' || at <= e.start || e.end <= at);
    // One word has one name: Lemme is a verb, whatever me is to it.
    const own = items.filter(i => i.kind === 'chunk' && meets(e,i)), name = own.find(i => i.label === 'verb') || own[0];
    items = items.flatMap(item => {
      if (!/^(?:chunk|role)$/.test(item.kind) || item === name || !meets(e,item) || item.kind === 'role' && name?.label !== 'verb') return [item];
      const ranges = item.ranges.flatMap(([a,b]) => [[a,Math.min(b,e.start)],[Math.max(a,e.end),b]]).filter(([a,b]) => a < b);
      return ranges.length ? [{...item,ranges}] : [];
    });
    // And one entry, its own if the dictionary has one.
    const parts = words.filter(w => !w.family && meets(e,w)), entries = index ? readings(index,e.word) : [];
    if (!parts.length) continue;
    const {pos,...entry} = entries.length ? merge(entries,e.word) : {word:e.word,senses:[]};
    const whole = {...entry,pos:pos || 'other',ranges:[[e.start,e.end]]};
    words = words.flatMap(w => w === parts[0] ? [whole] : parts.includes(w) ? [] : [w]);
  }
  return {...cue,items:items.map(i => ({...i,ranges:spans(i.ranges)})),words:words.map(w => ({...w,ranges:spans(w.ranges)}))};
}
