import {loadParser, loadExpressions} from './engine.mjs';
import {mapDependencies} from './assets/map.mjs';
import {findPhrasals} from './phrasal.mjs';
import {markMeanings, joinWords, lexemes, hyphenated, family} from './meanings.mjs';
import {packURL, readAsset} from './locale.mjs';

const json = async url => (await readAsset(url)).json();
let ranksLoading, warmup;
const pos = {NOUN:'noun', PROPN:'noun', VERB:'verb', ADJ:'adj', ADV:'adv', ADP:'prep'};
// The display keeps one opt-in group for these, but each has its own dictionary entry.
const otherParts = {PRON:'pron', CCONJ:'conj', SCONJ:'conj', INTJ:'intj', NUM:'num', DET:'det', PART:'particle', AUX:'verb'};
const dictionaryParts = [...new Set([...Object.values(pos), 'phrase','prep_phrase', ...Object.values(otherParts)])];
const transitiveReading = new Map([['get together','gather'], ['break in','train'], ['piss off','anger']]);

export async function loadMeanings(tag) {
  const index = await json(packURL(tag,'meanings.json')).catch(() => null);
  return index?.schemaVersion === 1 && index.entries && index.forms ? index : null;
}

// Without sentence context, keep each possible headword rather than guessing a part of speech.
function readings(index, key, parts = dictionaryParts) {
  const matches = [];
  for (const pos of parts) {
    const word = index.forms[key+'|'+pos] || key;
    const senses = index.entries[word+'|'+pos];
    if (senses) matches.push({word,pos,senses});
  }
  return matches;
}

// Tiers: 0 the word itself, 1 a word it inflects (bee / be), 2 begins with the query,
// 3 has a word that begins with it (give up / up), 4 contains it.
export function wordSearch(index) {
  const words = [...new Set(Object.keys(index.entries).map(key => key.split('|')[0]))]
    .sort((a,b) => a.length-b.length || (a < b ? -1 : Number(a > b)));
  return (query, limit = 0) => {
    const matches = new Map();
    function add({word,senses}, tier) {
      if (!matches.has(word)) matches.set(word,{senses:new Set(),tier});
      for (const sense of senses) matches.get(word).senses.add(sense);
    }
    const [head,...rest] = query.split(' ');
    const root = index.forms[head+'|verb'];
    const prefix = root && rest.length ? [root,...rest].join(' ') : query;
    // A literal headword can also be another word's inflection (bee / be).
    const direct = readings(index,query);
    direct.sort((a,b) => Number(b.word === query) - Number(a.word === query));
    direct.forEach(item => add(item,item.word === query ? 0 : 1));
    if (prefix !== query) readings(index,prefix).forEach(item => add(item,item.word === prefix ? 0 : 1));
    const exact = [...matches.keys()];
    const slots = limit - matches.size;
    let more = false;
    if (slots > 0) {
      const tiers = [[],[],[]], cap = slots+1;
      const bounded = [' '+query,' '+prefix];
      for (const word of words) {
        if (matches.has(word)) continue;
        const tier = word.startsWith(query) || word.startsWith(prefix) ? 0
          : bounded.some(part => word.includes(part)) ? 1
          : query.length > 1 && (word.includes(query) || word.includes(prefix)) ? 2 : -1;
        if (tier >= 0 && tiers[tier].length < cap) tiers[tier].push(word);
        if (tiers.every(list => list.length >= cap)) break;
      }
      // Each kind of match keeps a share of the slots, so a short word cannot crowd out the expressions that contain it.
      let room = slots;
      const taken = tiers.map((list,i) => {
        const n = Math.min(list.length,Math.ceil(slots*[.6,.3,.1][i]),room);
        room -= n;
        return list.slice(0,n);
      });
      for (const [i,list] of tiers.entries()) {
        const extra = list.slice(taken[i].length,taken[i].length+room);
        taken[i].push(...extra);
        room -= extra.length;
      }
      more = tiers.some((list,i) => list.length > taken[i].length);
      for (const [i,list] of taken.entries()) for (const word of list) {
        for (const item of readings(index,word)) if (item.word === word) add(item,i+2);
      }
    }
    return {exact,more,matches:[...matches].map(([word,{senses,tier}]) => ({word,tier,senses:[...senses]}))};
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
  function expression(word, part, ranges, gloss) {
    const pos = index?.fixed?.[word] || part;
    let senses = index?.entries[word+'|'+pos] || index?.entries[word+'|phrase'] || [];
    const group = family(dictionary,word,part,senses);
    // Keep secondary readings for pairs, not unrelated homographs of fixed idioms.
    if (usable && gloss && (!senses.length || group === 'pair')) senses = [...new Set([...senses,...gloss.split('; ')])];
    return {word,pos,ranges,family:family(dictionary,word,part,senses),senses};
  }
  const analyze = async (text, previousCue = '') => {
    const parse = [], tokens = [], phrasals = [], nodes = new Map();
    for (const turn of api.prepareUtterances(text, previousCue)) {
      const sentences = await parser.parse(turn.text);
      parse.push(sentences);
      for (const {tokens} of sentences) phrasals.push(...findPhrasals(tokens,dictionary,turn,text));
      for (const sentence of sentences) for (const [i,t] of sentence.tokens.entries()) {
        if (t.start < turn.prefix || /^(PUNCT|SYM|SPACE)$/.test(t.upos)) continue;
        const a = turn.start + t.start - turn.prefix, b = a + t.end - t.start;
        const next = sentence.tokens[i+1];
        const head = sentence.tokens[t.head-1];
        const object = t.upos === 'VERB' && sentence.tokens.find(child => child.head === t.id && child.deprel === 'obj');
        const token = {surface:text.slice(a,b),pos:pos[t.upos] || 'other',ranges:[[a,b]],upos:t.upos,deprel:t.deprel,parent:head,
          namePart:(head?.upos === 'PROPN' && t.deprel === 'compound') ||
            (next?.upos === 'PROPN' && next.head === t.id && next.deprel === 'flat'),
          modifiesNext:next?.upos === 'NOUN' && head === next &&
            (t.upos === 'NOUN' && t.deprel === 'compound' || t.upos === 'ADJ' && t.deprel === 'amod'),
          object:object?.form,objectPos:object?.upos,
          quantified:sentence.tokens[i-1]?.upos === 'NUM',
          beforeVerb:next?.upos === 'VERB',
          beforeInfinitive:next?.upos === 'PART' && next.deprel === 'mark' && sentence.tokens[i+2]?.upos === 'VERB'};
        nodes.set(t,token);
        tokens.push(token);
      }
    }
    for (const token of tokens) token.parent = nodes.get(token.parent);
    const {items, targets} = api.analyze(text, dictionary, {parse, previousCue, mapDependencies});
    const groups = [];
    for (const {kind,label,ranges} of items) {
      if (kind !== 'expression') continue;
      const target = targets.find(t => t.expression && t.lemma === label && t.ranges[0][0] === ranges[0][0]);
      if (!target) continue;
      // A lexical entry can include the intervening object. Prefer the parser's
      // separated verb spans for the underline when both edges coincide.
      const parts = label.split(' ');
      const split = target.pos === 'verb' && parts.length === 3 && items.find(i =>
        i.kind === 'verb' && i.ranges.length === 2 && i.ranges[0][0] === ranges[0][0] &&
        i.ranges[1][1] === ranges.at(-1)[1]);
      const name = split ? parts[0]+' '+parts[2] : label;
      const item = expression(name,target.pos,split?.ranges || ranges,target.gloss);
      // Only findPhrasals can mark a plain verb and particle. Others wait until the user lists them.
      if (item.family === 'phrasal' && (parts.length === 2 || split || !item.senses.length)) item.registeredOnly = true;
      groups.push(item);
    }
    for (const token of tokens) {
      const start = token.ranges[0][0];
      token.lexical = false;
      const target = targets.find(t => {
        if (t.expression || t.ranges[0][0] !== start) return false;
        if (t.ranges.length === 1 && t.ranges[0][1] === token.ranges[0][1]) token.lexical = true;
        return t.pos === token.pos && t.surface === token.surface;
      });
      if (target?.lemma && !target.lemma.includes(' ')) token.lemma = target.lemma;
    }
    const hits = usable ? api.lookup(tokens,dictionary,index,text,3,lexical).hits : [];
    for (const {word,ranges,registeredOnly} of phrasals) {
      const known = groups.find(w => w.word === word && w.ranges[0][0] === ranges[0][0]);
      const item = known || expression(word,'verb',ranges);
      Object.assign(item,{ranges,registeredOnly,family:'phrasal'});
      // A direct object changes the reading, not the detected verb or its spans.
      const transitive = locale.transitiveSenses[transitiveReading.get(word)];
      if (transitive && item.senses.includes(transitive) && tokens.find(t => t.ranges[0][0] === ranges[0][0])?.object)
        item.senses = [transitive, ...item.senses.filter(s => s !== transitive)];
      if (!known) groups.push(item);
    }
    const singles = tokens.map(({surface,pos,ranges,lemma}) => {
      const hit = hits.find(h => h.ranges === ranges);
      const word = hit?.word || lemma || api.headword(surface,pos), part = hit?.pos || pos;
      return {word,pos:part,ranges,senses:hit?.senses || [],focus:hit?.focus,reviewed:reviewed.has(word+'|'+part),
        interjection:interjections.has(surface.toLowerCase())};
    });
    if (usable) markMeanings(text,tokens,singles,index.entries,names,index.fixed,index.units,groups,index.variants,dictionary);
    // Fill the remaining entries last, so that they cannot displace a reading chosen above.
    if (usable) for (const [i,item] of singles.entries()) {
      const {surface,upos,deprel} = tokens[i], key = surface.toLowerCase().replaceAll('’',"'");
      // The rest of a contraction ('s, 'll) shares the button of the word before it.
      if (item.senses.length || key.startsWith("'")) continue;
      const slot = upos === 'PRON' && deprel === 'nmod:poss' ? 'det' : otherParts[upos];
      const [own] = readings(index,key,upos === 'INTJ' ? ['intj','particle'] : [slot]);
      // "Honey, wait!" uses honey as "Thanks, honey." does, however the parser tags it.
      const spoken = upos === 'INTJ' && readings(index,key).map(r =>
        api.lookup([{...tokens[i],pos:r.pos}],dictionary,index,text,3,lexical).hits[0]).find(hit => hit?.focus);
      if (spoken) {
        const {word,senses,focus} = spoken;
        Object.assign(item,own ? {word:own.word,focus,senses:[...new Set([...senses.slice(0,focus),...own.senses,...senses])]}
          : {word,senses,focus,pos:spoken.pos});
        continue;
      }
      if (own && upos !== 'AUX') {
        Object.assign(item,{word:own.word,senses:own.senses});
        continue;
      }
      // Any other reading helps on click, but is no evidence for automatic display.
      // An article has none: its other entries are about the letter A.
      const all = own ? [own] : readings(index,key,upos === 'DET' ? ['pron'] : undefined);
      if (!all.length) continue;
      const word = (all.find(r => r.word === key) || all[0]).word;
      const matches = all.filter(r => r.word === word);
      Object.assign(item,{word,uncertain:true,mixed:matches.length > 1,senses:[...new Set(matches.flatMap(r => r.senses))]});
      if (matches.length === 1 && Object.values(pos).includes(matches[0].pos)) item.pos = matches[0].pos;
    }
    const words = joinWords(text,tokens,singles,index || {entries:{},forms:{}}).concat(groups);
    // prepareUtterances masks captions for syntax. Resolve them separately for
    // click/Shift+click without creating automatic candidates for metadata.
    // A sound in round brackets still follows its word's own rule.
    if (usable) for (const caption of text.matchAll(api.captions)) {
      const add = (surface, start) => {
        const ranges = [[start,start+surface.length]];
        const key = surface.toLowerCase().replaceAll('’',"'");
        const matches = readings(index,key);
        if (!matches.length) return false;
        const item = matches.length === 1 ? matches[0] : {
          word:key,pos:'other',senses:[...new Set(matches.flatMap(r => r.senses))],
        };
        words.push({...item,ranges,[text[caption.index] === '[' ? 'manualOnly' : 'lookupOnly']:true});
        return true;
      };
      const inner = caption[0].slice(1,-1);
      const label = inner.trim();
      const start = caption.index + 1 + (inner.length - inner.trimStart().length);
      if (!add(label,start)) for (const m of label.matchAll(hyphenated)) {
        if (!add(m[0],start+m.index)) for (const part of m[0].matchAll(lexemes)) add(part[0],start+m.index+part.index);
      }
    }
    return {text, items, words, ranks, unavailable: !usable};
  };
  await (warmup ??= analyze('She has given up coffee.'));
  return analyze;
}
