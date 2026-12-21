import {loadParser, loadExpressions} from './engine.mjs';
import {mapDependencies} from './assets/map.mjs';
import {findPhrasals} from './phrasal.mjs';
import {markMeanings, lexemes} from './meanings.mjs';
import {packURL, readAsset} from './locale.mjs';

const json = async url => (await readAsset(url)).json();
let ranksLoading, warmup;
const pos = {NOUN:'noun', PROPN:'noun', VERB:'verb', ADJ:'adj', ADV:'adv', ADP:'prep'};
const dictionaryParts = ['noun','verb','adj','adv','prep','phrase','prep_phrase'];
const transitiveReading = new Map([['get together','gather'], ['break in','train'], ['piss off','anger']]);
function family(frame) {
  if (frame.startsWith('particle')) return 'phrasal';
  return frame === 'fixed' || frame === 'verb' ? 'idiom' : 'pair';
}

export async function loadMeanings(tag) {
  const index = await json(packURL(tag,'meanings.json')).catch(() => null);
  return index?.schemaVersion === 1 && index.entries && index.forms ? index : null;
}

// Without sentence context, keep each possible headword rather than guessing a part of speech.
function readings(index, key) {
  const matches = [];
  for (const pos of dictionaryParts) {
    const word = index.forms[key+'|'+pos] || key;
    const senses = index.entries[word+'|'+pos];
    if (senses) matches.push({word,pos,senses});
  }
  return matches;
}

export function wordSearch(index) {
  const words = [...new Set(Object.keys(index.entries).map(key => key.split('|')[0]))].sort((a,b) => a.length-b.length);
  return query => {
    const matches = new Map();
    function add({word,senses}) {
      if (!matches.has(word)) matches.set(word,new Set());
      for (const sense of senses) matches.get(word).add(sense);
    }
    const [head,...rest] = query.split(' ');
    const root = index.forms[head+'|verb'];
    const prefix = root && rest.length ? [root,...rest].join(' ') : query;
    // A literal headword can also be another word's inflection (bee / be).
    const direct = readings(index,query);
    direct.sort((a,b) => Number(b.word === query) - Number(a.word === query));
    direct.forEach(add);
    if (prefix !== query) readings(index,prefix).forEach(add);
    const exact = [...matches.keys()];
    for (const word of words) {
      if (matches.size >= 5) break;
      if (!word.startsWith(query) && !word.startsWith(prefix) || matches.has(word)) continue;
      for (const item of readings(index,word)) if (item.word === word) add(item);
    }
    return {exact,matches:[...matches].map(([word,senses]) => ({word,senses:[...senses]}))};
  };
}

export async function prepare(tag, locale, meanings = loadMeanings(tag)) {
  const [parser, dictionary, ranks, index, lexical] = await Promise.all([
    loadParser(), loadExpressions(packURL(tag,'expressions.json')),
    ranksLoading ??= json(new URL('./assets/ngsl.json', import.meta.url)).then(list => new Map(list.map((word, i) => [word, i + 1]))),
    meanings, json(packURL(tag,'lexical.json')),
  ]);
  const api = globalThis.SubLineAnalysis;
  const usable = !!index;
  const names = new Set(index?.names);
  const reviewed = new Set(index?.reviewed), interjections = new Set(index?.interjections);
  // The dictionary owns the order. Retain all supplied senses for manual lookup.
  function entry(lemma, surface, part, ranges, group) {
    const key = surface.toLowerCase().replaceAll('’',"'");
    const word = lemma || (usable && index.forms[key+'|'+part]) || key;
    const senses = usable && index.entries[word+'|'+part];
    return {word,pos:part,ranges,senses:senses || [],family:group};
  }
  const analyze = async (text, previousCue = '') => {
    const parse = [], tokens = [], phrasals = [];
    for (const turn of api.prepareUtterances(text, previousCue)) {
      const sentences = await parser.parse(turn.text);
      parse.push(sentences);
      for (const {tokens} of sentences) phrasals.push(...findPhrasals(tokens,dictionary,turn,text));
      for (const sentence of sentences) for (const [i,t] of sentence.tokens.entries()) {
        if (t.start < turn.prefix || /^(PUNCT|SYM|SPACE)$/.test(t.upos)) continue;
        const a = turn.start + t.start - turn.prefix, b = a + t.end - t.start;
        const next = sentence.tokens[i+1];
        const head = sentence.tokens[t.head-1];
        tokens.push({surface:text.slice(a,b),pos:pos[t.upos] || 'other',ranges:[[a,b]],upos:t.upos,deprel:t.deprel,
          namePart:(head?.upos === 'PROPN' && t.deprel === 'compound') ||
            (next?.upos === 'PROPN' && next.head === t.id && next.deprel === 'flat'),
          modifiesNext:next?.upos === 'NOUN' && head === next &&
            (t.upos === 'NOUN' && t.deprel === 'compound' || t.upos === 'ADJ' && t.deprel === 'amod'),
          object:t.upos === 'VERB' && sentence.tokens.find(child => child.head === t.id && child.deprel === 'obj')?.form,
          beforeVerb:next?.upos === 'VERB',
          beforeInfinitive:next?.upos === 'PART' && next.deprel === 'mark' && sentence.tokens[i+2]?.upos === 'VERB'});
      }
    }
    const {items, targets} = api.analyze(text, dictionary, {parse, previousCue, mapDependencies});
    let words = [];
    for (const {kind,label,ranges} of items) {
      if (kind !== 'expression') continue;
      const target = targets.find(t => t.expression && t.lemma === label);
      if (!target) continue;
      // A lexical entry can include the intervening object. Prefer the parser's
      // separated verb spans for the underline when both edges coincide.
      const parts = label.split(' ');
      const split = target.pos === 'verb' && parts.length === 3 && items.find(i =>
        i.kind === 'verb' && i.ranges.length === 2 && i.ranges[0][0] === ranges[0][0] &&
        i.ranges[1][1] === ranges.at(-1)[1]);
      const name = split ? parts[0]+' '+parts[2] : label;
      const [a,b] = name.split(' ');
      const match = dictionary.heads.get(a)?.get(b)?.find(e => e.lemma === name && e.pos === target.pos);
      const item = entry(name,target.surface,target.pos,split?.ranges || ranges,family(match?.frame || 'fixed'));
      if (usable && !item.senses.length && target.gloss) item.senses = target.gloss.split('; ');
      words.push(item);
    }
    // Even when underlines are off, use the particle to disambiguate the verb.
    // Keep the original token's word, rank and range; never cover a split object.
    for (const token of tokens) {
      const start = token.ranges[0][0];
      token.lexical = false;
      const target = targets.find(t => {
        if (t.expression || t.ranges[0][0] !== start) return false;
        if (t.ranges.length === 1 && t.ranges[0][1] === token.ranges[0][1]) token.lexical = true;
        return t.pos === token.pos && t.surface === token.surface;
      });
      token.lemma = target?.lemma;
      if (token.pos === 'verb') token.phrasal = words.find(w => w.family === 'phrasal' &&
        w.pos === 'verb' && w.ranges[0][0] === start);
    }
    const hits = usable ? api.lookup(tokens,dictionary,index,text,3,lexical).hits : [];
    // Replace only the underline candidates, after the original verb hints have been consumed.
    const original = words;
    words = phrasals.map(({word,ranges}) => {
      const known = original.find(w => w.word === word && w.pos === 'verb');
      const item = known ? {...known, ranges, family:'phrasal'} : entry(word,word,'verb',ranges,'phrasal');
      // A direct object changes the reading, not the detected verb or its spans.
      const transitive = locale.transitiveSenses[transitiveReading.get(word)];
      if (transitive && item.senses.includes(transitive) && tokens.find(t => t.ranges[0][0] === ranges[0][0])?.object)
        item.senses = [transitive, ...item.senses.filter(s => s !== transitive)];
      return item;
    });
    for (const item of original) if (item.family !== 'phrasal') words.push(item);
    const singles = tokens.map(({surface,pos,ranges,lemma}) => {
      const hit = hits.find(h => h.ranges === ranges);
      const word = hit?.word || lemma || surface.toLowerCase(), part = hit?.pos || pos;
      return {word,pos:part,ranges,senses:hit?.meanings || [],reviewed:reviewed.has(word+'|'+part),
        interjection:interjections.has(surface.toLowerCase())};
    });
    if (usable) markMeanings(text,tokens,singles,index.entries,names,index.fixed,index.units,words,index.variants,locale);
    words.push(...singles);
    // prepareUtterances masks captions for syntax. Resolve them separately for
    // click/Shift+click without creating automatic candidates for metadata.
    if (usable) for (const caption of text.matchAll(/\[([^\]\r\n]*)\]/g)) {
      const add = (surface, start) => {
        const ranges = [[start,start+surface.length]];
        const key = surface.toLowerCase().replaceAll('’',"'");
        const matches = readings(index,key);
        if (!matches.length) return false;
        const item = matches.length === 1 ? matches[0] : {
          word:key,pos:'other',senses:[...new Set(matches.flatMap(r => r.senses))],
        };
        words.push({...item,ranges,manualOnly:true});
        return true;
      };
      const label = caption[1].trim();
      const start = caption.index + 1 + (caption[1].length - caption[1].trimStart().length);
      if (!add(label,start)) for (const m of label.matchAll(lexemes)) add(m[0],start+m.index);
    }
    return {text, items, words, ranks, unavailable: !usable};
  };
  await (warmup ??= analyze('She has given up coffee.'));
  return analyze;
}
