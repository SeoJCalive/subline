import {preload} from './engine.mjs';
import {mapDependencies} from './assets/map.mjs';

const local = async name => {
  const response = await fetch(new URL(`./assets/${name}.json`, import.meta.url));
  if (!response.ok) throw Error(name);
  return response.json();
};
const pos = {NOUN:'noun', PROPN:'noun', VERB:'verb', ADJ:'adj', ADV:'adv', ADP:'prep'};
function family(frame) {
  if (frame.startsWith('particle')) return 'phrasal';
  return frame === 'fixed' || frame === 'verb' ? 'idiom' : 'pair';
}

export async function prepare() {
  const [{parser,dictionary}, list, index] = await Promise.all([
    preload(), local('ngsl'), local('meanings').catch(() => null),
  ]);
  const api = globalThis.SubLineAnalysis;
  const ranks = new Map(list.map((word, i) => [word, i + 1]));
  const usable = index?.schemaVersion === 1 && index.entries && index.forms;
  // The dictionary owns the order. Retain all supplied senses for manual lookup.
  function entry(lemma, surface, part, ranges, group) {
    const key = surface.toLowerCase().replaceAll('’',"'");
    const word = lemma || (usable && index.forms[key+'|'+part]) || key;
    const senses = usable && index.entries[word+'|'+part];
    return {word,pos:part,ranges,senses:senses || [],family:group};
  }
  const analyze = async (text, previousCue = '') => {
    const parse = [], tokens = [];
    for (const turn of api.prepareUtterances(text, previousCue)) {
      const sentences = await parser.parse(turn.text);
      parse.push(sentences);
      for (const sentence of sentences) for (const t of sentence.tokens) {
        if (t.start < turn.prefix || /^(PUNCT|SYM|SPACE)$/.test(t.upos)) continue;
        const a = turn.start + t.start - turn.prefix, b = a + t.end - t.start;
        tokens.push({surface:text.slice(a,b),part:pos[t.upos] || 'other',ranges:[[a,b]]});
      }
    }
    const {items, targets} = api.analyze(text, dictionary, {parse, previousCue, mapDependencies});
    // Ranged lookup is supplied by the dictionary worker. Earlier probes only
    // expose the surface, so use the parser offsets and preordered index there.
    const hits = usable && targets[0]?.ranges ? api.lookup(targets,dictionary,index,text,3).hits : null;
    const words = [];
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
    for (const {surface,part,ranges} of tokens) {
      const target = targets.find(t => !t.expression && t.surface === surface && t.pos === part &&
        (!t.ranges || t.ranges[0][0] === ranges[0][0]));
      if (hits && target) {
        const hit = hits.find(h => h.ranges === target.ranges);
        words.push({word:hit?.word || target.lemma || surface.toLowerCase(),pos:hit?.pos || part,ranges,senses:hit?.meanings || []});
      } else words.push(entry(target?.lemma, surface, part, ranges));
    }
    return {text, items, words, ranks, unavailable: !usable};
  };
  await analyze('She has given up coffee.');
  return analyze;
}
