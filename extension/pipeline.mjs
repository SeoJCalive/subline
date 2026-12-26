import {loadParser, loadExpressions} from './engine.mjs';
import {mapDependencies} from './assets/map.mjs';
import {phrases} from './phrases.mjs';
import {findPhrasals} from './phrasal.mjs';
import {markMeanings, joinWords, spoken, doing, lexemes, hyphenated, hosted, capital, nameCue, frame, family, readings, headwordSenses, merge, fullWord, addAdverb, verbRoot} from './meanings.mjs';
import {respell} from './spelling.mjs';
import {tenseMeaning} from './tenses.mjs';
import {loadMeanings, packURL, readAsset} from './locale.mjs';

const json = async url => (await readAsset(url)).json();
let ranksLoading, warmup;
const pos = {NOUN:'noun', PROPN:'noun', VERB:'verb', ADJ:'adj', ADV:'adv', ADP:'prep'};
// The display keeps one opt-in group for these, but each has its own dictionary entry.
const otherParts = {PRON:'pron', CCONJ:'conj', SCONJ:'conj', INTJ:'intj', NUM:'num', DET:'det', PART:'particle', AUX:'verb'};
const partOf = upos => otherParts[upos] || pos[upos], shownAs = part => Object.values(pos).includes(part) ? part : 'other';
const tagOf = {conj:'SCONJ', prep:'ADP', pron:'PRON', adv:'ADV', adj:'ADJ', det:'DET', intj:'INTJ', verb:'AUX'};
// Where a word has no meaning for its part of speech, these mean the most like it: back in give it back is the adverb.
const closest = {ADP:['adv'], SCONJ:['prep','adv'], CCONJ:['prep','adv'], ADJ:['det','adv'], ADV:['conj','prep','adj'], DET:['adj','pron'],
  PRON:['det'], PART:['adv'], AUX:['adv'], INTJ:['conj','prep'], NOUN:['noun'], PROPN:['noun']};

// Everything the dictionary lists for a word, in the order of the lists.
export function wordSenses(index) {
  const corrected = new Set(index?.corrected), reviewed = new Set(index?.reviewed);
  return word => index ? headwordSenses(index,word,corrected,reviewed) : [];
}

// What the subtitles call the words of a search: gave it up, made fun of him and coffee. are looked up as they are there.
// First what covers the most of it. Two words that only stand side by side are neither of them.
export function namesIn({text, words}) {
  const found = [...text.matchAll(lexemes)], from = found[0]?.index, to = found.at(-1)?.index+found.at(-1)?.[0].length;
  const length = ({ranges}) => ranges.at(-1)[1]-ranges[0][0];
  return [...new Set(words.filter(w => w.family || w.ranges[0][0] <= from && to <= w.ranges.at(-1)[1])
    .sort((a,b) => length(b)-length(a) || b.word.length-a.word.length).map(w => w.word))];
}

// Tiers: 0 the word itself, 1 a word it inflects (bee / be), 2 begins with the query,
// 3 has a word that begins with it (give up / up), 4 contains it.
export function wordSearch(index) {
  const headwords = new Set(Object.keys(index.entries).map(key => key.split('|')[0]));
  const words = [...headwords].sort((a,b) => a.length-b.length || (a < b ? -1 : Number(a > b)));
  // Laptop is also found as lap top.
  const spaced = Object.entries(index.forms).map(([form,word]) => [form.split('|')[0],word])
    .filter(([form,word]) => form !== word && form.includes(' ') && form.replaceAll(' ','') === word);
  const plain = text => text.replaceAll('-',' ');
  const sensesOf = wordSenses(index);
  const titled = name => index.variants?.titles?.[name] || name;
  return (query, limit = 0, seen = []) => {
    const matches = new Map();
    function add(name, tier) {
      const word = titled(name);
      if (!matches.has(word)) matches.set(word,tier);
    }
    const [head,...rest] = query.split(' ');
    const root = index.forms[head+'|verb'];
    const prefix = root && rest.length ? [root,...rest].join(' ') : query;
    // A literal headword can also be another word's inflection (bore / bear).
    for (const key of new Set([query,prefix,query.includes("'") && fullWord(index,query)?.word || query])) {
      // She's is a word of its own to the subtitles, and mom's is mom.
      if (!hosted.test(key) && sensesOf(key).length) add(key,0);
      for (const {word} of readings(index,key)) add(word,word === key ? 0 : 1);
    }
    for (const [i,name] of seen.entries()) if (sensesOf(name).length) add(name,i ? 1 : 0);
    const slots = limit - matches.size;
    let beyond = [];
    if (slots > 0) {
      const tiers = [[],[],[]], listed = new Set(matches.keys());
      // Her majesty and his majesty are one line, so they take one slot.
      const put = (name, tier) => {
        const word = titled(name);
        if (!listed.has(word)) tiers[tier].push(word);
        listed.add(word);
      };
      for (const [form,word] of spaced) if (query.includes(' ') && form.startsWith(query)) put(word,0);
      const scan = (query, prefix, written) => {
        const bounded = [' '+query,' '+prefix];
        for (const name of words) {
          const word = written(name);
          const tier = word.startsWith(query) || word.startsWith(prefix) ? 0
            : bounded.some(part => word.includes(part)) ? 1
            : query.length > 1 && (word.includes(query) || word.includes(prefix)) ? 2 : -1;
          if (tier >= 0) put(name,tier);
        }
      };
      scan(query,prefix,word => word);
      // Mother in law is found as mother-in-law, and ice-cr as ice cream.
      if (/[ -]/.test(query) && !listed.size) scan(plain(query),plain(prefix),plain);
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
      beyond = tiers.flatMap((list,i) => list.slice(taken[i].length));
      for (const [i,list] of taken.entries()) for (const word of list) add(word,i+2);
    }
    return {beyond,matches:[...matches].map(([word,tier]) => ({word,tier,senses:sensesOf(word)}))};
  };
}

const title = word => word[0].toUpperCase()+word.slice(1);
// Christmas and God are the same word with their capital, while Chase is no chase and Mark no mark.
const impersonal = (index, form) => !!index?.proper.includes(form.toLowerCase()) && !globalThis.nlp('I told '+form+' about it').has('#Person');

// Words are looked up and saved in small letters. To be shown, they get back the capital that they always have: I, the
// days, peoples and places that compromise knows, and what the expressions never write small (French horn, TV). The sentence
// a word came from tells the rest (in May, on Earth), and there a word without an entry is a name as it stands. Any
// other word stays small, also in a name or an address: the Royal Navy, Yes, Captain.
function speller(index, {heads}) {
  const nlp = globalThis.nlp, place = '(#Country|#City|#Region)', whole = new Map(), uses = new Map(), known = new Map();
  for (const lemma of new Set([...heads.values()].flatMap(tails => [...tails.values()].flat().map(e => e.lemma)))) {
    const key = lemma.toLowerCase();
    whole.set(key,whole.has(key) ? key : lemma);
    for (const word of new Set(lemma.match(lexemes))) {
      const small = word.toLowerCase(), use = uses.get(small) || {small:0,large:0};
      if (word === small) use.small++;
      else Object.assign(use,{large:use.large+1,word});
      uses.set(small,use);
    }
  }
  const listed = word => !index || readings(index,word).length > 0;
  // What the word is whatever the sentence says, what it is in case the sentence says nothing, and how the expressions write it.
  function about(word) {
    if (known.has(word)) return known.get(word);
    const doc = nlp(word), use = uses.get(word), actor = doc.has('#Actor');
    const always = word === 'i' || !word.includes('-') && doc.has('(#Demonym|#WeekDay)') ? title(word)
      : use?.large > (doc.has('#Person') ? 2 : 1) && use.large >= 10*use.small && !actor ? use.word : undefined;
    const usual = listed(word) ? word : doc.has('#Acronym') ? word.toUpperCase() : doc.has('(#ProperNoun|#Month)') ? title(word) : word;
    const found = {word,always,usual,place:doc.has(place),written:use?.large > 0 && !use.small && !actor};
    known.set(word,found);
    return found;
  }
  function said(word, sentence) {
    const forms = [...sentence.matchAll(word.includes('-') ? hyphenated : lexemes)];
    const places = forms.filter(([form]) => form.toLowerCase().startsWith(word) && /^(?:e?s)?(?:'|$)/i.test(form.slice(word.length))).map(m => m.index);
    const written = sentence.slice(places[0],places[0]+word.length), short = /^[A-Z\d]{2,}$/.test(written);
    if (!places.length) return;
    if (places.some(at => sentence.slice(at,at+word.length) === word)) return word;
    // EBay and O'Connor have their own capitals wherever they stand.
    if (/[a-z'][A-Z][a-z]/.test(written)) return written;
    if (!places.some(at => short ? /[a-z]\S*\s+$/.test(sentence.slice(0,at)) : nameCue({surface:written,ranges:[[at]]},sentence))) return;
    if (!listed(word)) return written;
    const term = nlp(sentence.replaceAll('\n',' ')).match(word);
    if (short) return term.has('#Acronym') && (index?.names.includes(word) || !/[aeiou]/.test(word)) ? written : undefined;
    if (impersonal(index,written) && !globalThis.SubLineAnalysis.isKind(word,index,...index.kinds.family) || about(word).written) return written;
    // On its own, not beside another name: moved to Turkey, speaks Polish, but not the New York office.
    const joined = places.some(at => /[a-z,;]\s+[A-Z]\S*\s+$/.test(sentence.slice(0,at)) || /^\S*\s+[A-Z][a-z]/.test(sentence.slice(at)));
    const people = /(?:ish|ic|an)$/.test(word) && !!index?.entries[word+'|adj'];
    if (!joined && (people || term.has('#Month') || term.has(place))) return written;
  }
  return (key, sentence = '') => {
    const own = whole.get(key), alone = !key.includes(' '), text = sentence.replaceAll('’',"'");
    if (!alone && own && own !== key) return own;
    const words = key.split(' ').map(word => {
      const base = word.replace(/[,.!?]+$/,'').replace(hosted,''), {always,usual,place} = about(base);
      return (always || said(base,text) || (alone || place ? usual : base))+word.slice(base.length);
    });
    // Good Friday, North Korean, Great Britain
    const last = words.length === 2 && about(key.split(' ')[1]);
    if (last && words[1] !== last.word && (last.always || !listed(last.word))) words[0] = title(words[0]);
    let shown = words.join(' ');
    if (!alone) for (const name of nlp(key).match(place+'+').out('array')) if (name.includes(' '))
      shown = shown.replace(new RegExp(name,'i'),name.replace(/\S+/g,word => word === 'of' ? word : title(word)));
    return shown;
  };
}

export async function prepare(tag, locale, meanings = loadMeanings(tag)) {
  const [parser, dictionary, ranks, index, lexical] = await Promise.all([
    loadParser(), loadExpressions(packURL(tag,'expressions.json')),
    ranksLoading ??= json(new URL('./assets/ngsl.json', import.meta.url)).then(list => new Map(list.map((word, i) => [word, i + 1]))),
    meanings, json(packURL(tag,'lexical.json')),
  ]);
  const api = globalThis.SubLineAnalysis;
  const usable = !!index, sensesOf = wordSenses(index), spell = speller(index,dictionary);
  const names = new Set(index?.names);
  const reviewed = new Set(index?.reviewed), interjections = new Set(index?.interjections);
  // The dictionary owns the order. Retain all supplied senses for manual lookup.
  function expression(word, part, ranges) {
    const reviewed = index?.fixed?.[word];
    // Take out the trash is not a takeout, and Let me go is not Let go!
    const pos = reviewed && !(part === 'verb' && (reviewed === 'noun' || ranges.length > 1 && index.entries[word+'|verb'])) ? reviewed : part;
    const name = pos === 'noun' && index?.variants.closed[word] || word;
    const senses = index?.entries[name+'|'+pos] || index?.entries[name+'|phrase'] || [];
    const shape = frame(dictionary,word,part,senses);
    return {word:name,pos,ranges,frame:shape,family:family(dictionary,name,shape),senses};
  }
  // Ran out of the house, went through the door and came across the street only move. Out of also moves
  // out of any one thing: a supply that runs out is a mass or a plural (ran out of milk, of the pills).
  const {movement} = lexical.objectKinds, places = usable ? [index.kinds.place,index.kinds.way] : [];
  function literalMotion(word, senses, particle, tokens, verb) {
    // She came down to eat, I'll come down to dinner: somebody who comes down goes there, and only a matter comes down to something. But it comes down to trust.
    if (word === 'come down to') {
      const who = tokens.find(t => t.parent === verb && /^nsubj/.test(t.deprel)), after = tokens.find(t => t.ranges[0][0] >= particle.ranges[0][1]);
      if (who && (who.upos === 'PROPN' || /^(?:i|you|he|she|we|they|everyone|everybody|someone|somebody|anyone|anybody|nobody)$/i.test(who.surface) || usable && api.isKind(who.surface,index,...index.kinds.family)) ||
          particle?.upos === 'PART' && after && !index.entries[after.surface.toLowerCase()+'|noun']) return new RegExp(movement);
    }
    // The door he went through: the noun may have gone ahead.
    const noun = particle?.deprel === 'case' ? particle.parent : /^acl/.test(verb?.deprel) ? verb.parent
      : tokens.find(t => t.parent === verb && /^(?:obj|obl)$/.test(t.deprel) && t.ranges[0][0] < verb.ranges[0][0]);
    if (!/^(?:run|back|come|go|turn|get) .*(?:of|into|through|across|over|to)$/.test(word) || noun?.upos !== 'NOUN') return;
    const det = tokens.find(t => t.parent === noun && /^(?:det|nmod:poss)$/.test(t.deprel));
    if (!det || !word.endsWith(' of') && /^an?$/i.test(det.surface)) return;
    // Ran into the fence hit it, and ran into the mountains did not.
    if (/^(?:run|turn) into$/.test(word) && api.isKind(noun.surface,index,...index.kinds.barrier) && !index.forms[noun.surface.toLowerCase()+'|noun']) return;
    const thing = word === 'run out of' && /^(?:an?|the|this|that)$/i.test(det.surface) && !index.forms[noun.surface.toLowerCase()+'|noun'];
    const compound = tokens.find(t => t.parent === noun && t.deprel === 'compound');
    if (thing || [noun.surface,compound?.surface+' '+noun.surface].some(name => places.some(kind => api.isKind(name,index,...kind))) ||
        !api.isKind(noun.surface,index,'')) return new RegExp(movement);
  }
  const surfaceKey = t => t.surface.toLowerCase().replaceAll('’',"'");
  // At 6 p.m. sharp: the last dot is no part of the token, but it is part of the entry.
  const shortened = (text, a, b) => usable && text[b] === '.' && text.slice(a,b).includes('.') ? readings(index,text.slice(a,b+1).toLowerCase())[0] : undefined;
  // I was, like, obsessed: between pauses like is a pause itself. What the parser takes for one elsewhere compares.
  const pausing = (text, a, b) => /(?:^|[.!?,:;…\]"“—]|(?:^|\s)[-‐–])\s*$/.test(text.slice(0,a)) && /^\s*(?:[.,!?…—-]|$)/.test(text.slice(b));
  // A name is no inflection: Drew didn't draw.
  function anyReading(key, name) {
    addAdverb(index,key);
    const found = readings(index,key).filter(r => !name || r.word === key || r.pos !== 'verb');
    return found.length || name ? found : readings(index,key.replace(hosted,''));
  }
  // Ground, found and bore are verbs of their own and the past of grind, find and bear. To, do and modals take
  // the first (That will bore them), and somebody who does it without an -s did it (He ground his teeth).
  function homograph(t, kids, tokens) {
    const form = t.form.toLowerCase();
    const past = usable && index.entries[form+'|verb'] && dictionary.roots.get(form)?.find(root => root !== form && root !== 'be' && index.entries[root+'|verb']);
    if (!past) return;
    const helper = kids.findLast(child => /^(?:aux|mark)/.test(child.deprel) && child.id < t.id)?.form.toLowerCase().replaceAll('’',"'");
    if (/^(?:to|do|does|did|will|'ll|wo|would|can|ca|could|may|might|must|shall|should|gonna)$/.test(helper)) return form;
    if (/^(?:have|has|had|having|'ve|'s|'re|'m|am|be|been|being|is|are|was|were)$/.test(helper)) return past;
    const subject = !kids.some(child => /^aux/.test(child.deprel)) && kids.find(child => child.deprel === 'nsubj'), who = subject && subject.form.toLowerCase();
    if (subject && (subject.upos === 'PRON' ? /^(?:he|she|it|this|that|who|(?:some|every|any|no)(?:one|body|thing))$/.test(who)
      : /^(?:NOUN|PROPN)$/.test(subject.upos) && !index.forms[who+'|noun'] && !tokens.some(c => c.head === subject.id && c.deprel === 'conj'))) return past;
  }
  // They won, which is great. takes up what was said, and The house which he built only the noun before it. Which is it? and
  // I know which is better ask.
  function refers(t, tokens) {
    if (t.form.toLowerCase() !== 'which') return;
    const next = tokens[t.id], after = tokens.slice(t.id), end = tokens.at(-1).form;
    // Both of which, in which case.
    let at = t.id-2;
    while (tokens[at]?.upos === 'ADP' || /^(?:DET|PRON|NUM|ADJ)$/.test(tokens[at]?.upos) && /^of$/i.test(tokens[at+1].form)) at--;
    const lead = tokens[at], named = t.upos === 'DET';
    if (!next || next.upos === 'PUNCT' || /^of$/i.test(next.form) || named && at === t.id-2) return;
    // Which do you want?, in which state were you born?
    const aux = after.find(c => c.upos === 'AUX');
    if (aux && /^(?:i|you|he|she|it|we|they|there)$/i.test(tokens[aux.id]?.form) && after.slice(0,aux.id-t.id-1).every(c => /^(?:NOUN|PROPN|ADJ|CCONJ)$/.test(c.upos))) return;
    const opens = !lead || lead.upos === 'PUNCT' || lead.upos === 'CCONJ' && !at;
    // They won, which is great, right?
    if (end === '?' && !(opens && lead && after.some(c => c.form === ',') && tokens.slice(0,at).some(c => c.upos === 'VERB'))) return;
    if (opens) return 'clause';
    if (named) return;
    let clause = tokens[t.head-1] || t;
    while (tokens[clause.head-1]?.id > t.id) clause = tokens[clause.head-1];
    if (clause.deprel === 'advcl:relcl') return 'clause';
    // Certain means which you might..., that which matters.
    if (/^acl/.test(clause.deprel) || /^(?:NOUN|PRON)$/.test(lead.upos) && !/^(?:me|you|him|her|us|them)$/i.test(lead.form) && (clause.id < t.id || !clause.head)) return 'noun';
  }
  // The parser reads "It is creaking" as an adjective or a noun as often as a verb.
  const inflected = (surface, pos) => usable && (pos === 'verb' || /(?:ing|ed)$/i.test(surface)) &&
    verbRoot(index,surface.toLowerCase());
  const read = async (text, previousCue, adverbs, written, original) => {
    const parse = [], tokens = [], phrasals = [], nodes = new Map();
    const turns = api.prepareUtterances(text, previousCue);
    for (const turn of turns) {
      const sentences = await api.parseTurn(parser, turn);
      if (usable) for (const {tokens} of sentences) api.settleParticles(tokens,dictionary,index);
      if (!turn.prefix) api.settleEcho(sentences,turn.start ? text.slice(0,turn.start) : previousCue);
      parse.push(sentences);
      for (const {tokens} of sentences) {
        phrasals.push(...findPhrasals(tokens,dictionary,turn,text,index?.entries));
        const at = turn.start-turn.prefix;
        for (const t of tokens) {
          const from = t.maybe && at+tokens[t.id-2].start;
          if (t.maybe && from >= turn.start && !phrasals.some(p => p.word === t.maybe && p.ranges[0][0] === from))
            phrasals.push({word:t.maybe,ranges:[[from,at+t.end]],registeredOnly:true,maybe:true});
        }
      }
      const settled = api.settleParse(sentences,dictionary,turn.prefix);
      for (const [n,sentence] of sentences.entries()) for (const [i,t] of sentence.tokens.entries()) {
        if (t.start < turn.prefix || /^(PUNCT|SYM|SPACE)$/.test(t.upos)) continue;
        const a = turn.start + t.start - turn.prefix, b = a + t.end - t.start;
        const next = sentence.tokens[i+1];
        const head = sentence.tokens[t.head-1];
        const kids = sentence.tokens.filter(child => child.head === t.id), taken = kids.find(child => child.deprel === 'obj');
        const be = settled[n].tokens.some(child => child.head === t.id && /^(?:aux|cop)/.test(child.deprel) && /^(?:['’](?:m|re|s)|am|is|are|was|were|be|been|being|get|gets|got|getting)$/i.test(child.form));
        // I'll sweeten the pot, Don't baby me: what takes an object, and is no such adjective or preposition, is a verb.
        // They were gone: behind be the meaning reads the word as the name above it does.
        let upos = taken && /^(?:NOUN|ADJ|ADP)$/.test(t.upos) && usable && index.entries[t.form.toLowerCase()+'|verb'] &&
          !readings(index,t.form.toLowerCase(),[pos[t.upos]]).length ? 'VERB' : be || /^so$/i.test(t.form) ? settled[n].tokens[i].upos : t.upos;
        const full = t.form === '&' ? {word:'and',pos:'conj'} : shortened(text,a,b);
        if (full && full.pos !== partOf(upos)) upos = tagOf[full.pos];
        else if (/^like$/i.test(t.form) && (/^(?:INTJ|ADJ|ADV|AUX)$/.test(upos) || upos === 'VERB' && /(?:['’]s|\b(?:is|are|was|were|be|been))\s+$/i.test(text.slice(0,a))))
          upos = pausing(text,a,b) ? 'INTJ' : upos === 'ADJ' ? upos : 'ADP';
        // C'mon! The parser may take a cry for a name.
        else if (upos === 'PROPN' && usable && pausing(text,a,b) && readings(index,surfaceKey({surface:t.form})).map(r => r.pos).join() === 'intj') upos = 'INTJ';
        // Daddy, look! Look Pop, I don't know. The parser may take whoever is called for a cry, or for what one looks like.
        else if ((upos === 'INTJ' || upos === 'ADJ' && nameCue({surface:t.form,upos,ranges:[[a]]},text)) && usable && api.isKind(t.form,index,...index.kinds.family)) upos = 'NOUN';
        // I'm Bear: nobody is a bare verb.
        else if (upos === 'VERB' && capital.test(t.form) && !taken && !/(?:ing|ed|en|ne)$/.test(t.form) && nameCue({surface:t.form,upos,ranges:[[a]]},text) &&
          kids.some(child => child.id < t.id && /^(?:aux|cop)$/.test(child.deprel) && /^(?:['’](?:m|re|s)|am|is|are|was|were)$/i.test(child.form))) upos = 'NOUN';
        const object = upos === 'VERB' && taken;
        // The sky cleared up. An object may have gone ahead (the mess I cleared up, It was cleared up), or stand there with another name.
        const objectless = upos === 'VERB' && settled[n].tokens[i].upos !== 'ADJ' && !taken && !/^acl/.test(t.deprel) && !/^(?:what|which|who)(?:ever)?$/i.test(next?.form) && kids.filter(child => child.deprel === 'nsubj').length < 2 && !(be && !/in[g'’]?$/i.test(t.form)) && !(head?.upos === 'ADJ' && kids.some(child => child.deprel === 'mark')) &&
          !kids.some(child => child.deprel === 'ccomp' || /^(?:iobj|obl)$/.test(child.deprel) && !sentence.tokens.some(c => c.head === child.id && c.deprel === 'case'));
        const subject = kids.find(child => /^(?:nsubj|expl)/.test(child.deprel))?.form;
        // It's called Mirkwood is, and He's called me has, unless the parser tells.
        const undergoes = upos === 'VERB' && !/in[g'’]?$/i.test(t.form) && (t.deprel === 'acl' && !subject && !kids.some(child => child.deprel === 'mark') ||
          be && (/^(?:it|this|that|what|which)$/i.test(subject) || kids.some(child => child.deprel === 'aux:pass' || /^(?:aux|cop)/.test(child.deprel) && !/^['’]s$/i.test(child.form) && !/^ha(?:ve|s|d)$/i.test(child.form))));
        const surface = !full ? text.slice(a,b) : capital.test(t.form) ? full.word[0].toUpperCase()+full.word.slice(1) : full.word;
        const token = {surface,cut:!!full,pos:pos[upos] || 'other',ranges:[[a,b]],upos,deprel:t.deprel,parent:head,literal:t.literal,employed:t.employed,
          namePart:(head?.upos === 'PROPN' && t.deprel === 'compound') ||
            (next?.upos === 'PROPN' && next.head === t.id && next.deprel === 'flat'),
          proper:capital.test(t.form) && (globalThis.nlp(t.form).has('(#Demonym|#Date)') || impersonal(index,t.form) ||
            usable && api.isKind(t.form,index,...index.kinds.family)),
          actor:capital.test(t.form) && globalThis.nlp('the '+t.form.toLowerCase()).has('#Actor'),
          modifiesNext:/^(?:NOUN|PROPN)$/.test(next?.upos) && head === next && /^(?:compound|amod)$/.test(t.deprel),
          subject,undergoes,refers:refers(t,sentence.tokens),becomes:!taken && kids.some(child => child.deprel === 'xcomp' && settled[n].tokens[child.id-1].upos === 'ADJ'),
          determined:kids.some(child => /^(?:det|nmod:poss)$/.test(child.deprel)),passive:be,objectless,named:kids.some(child => child.id < t.id && /^(?:compound|flat)$/.test(child.deprel)),
          root:upos === 'VERB' ? homograph(t,kids,sentence.tokens) : undefined,
          verb:t.deprel === 'obj' ? head?.form : undefined,
          object:object?.form,objectPos:object?.upos,
          objectDet:object && sentence.tokens.find(child => child.head === object.id && /^(?:det|nmod:poss)$/.test(child.deprel))?.deprel,
          indefinite:object && sentence.tokens.some(child => child.head === object.id && /^(?:an?|any|no|every|each|another|single)$/i.test(child.form)),
          beforeVerb:next?.upos === 'VERB',
          beforeInfinitive:next?.upos === 'PART' && next.deprel === 'mark' && /^(?:VERB|AUX)$/.test(sentence.tokens[i+2]?.upos)};
        nodes.set(t,token);
        tokens.push(token);
      }
    }
    for (const token of tokens) token.parent = nodes.get(token.parent);
    // Keep the very trees used for the names, after clitic repair. A settings change can
    // redraw this same cue; only walk the trees when a mark is first requested.
    let turn = 0, found;
    const {items, targets} = api.analyze(text, dictionary, {parse, previousCue, mapDependencies(sentences, source, options) {
      turns[turn++].sentences = sentences;
      return mapDependencies(sentences, source, options);
    }});
    const structure = () => found ??= phrases(turns,written,original);
    if (usable) for (const item of items) if (item.kind === 'form') item.meaning = tenseMeaning(item,text,tokens,index.tenses);
    const groups = usable ? adverbs.filter(({ranges:[[at]]}) => tokens.some(t => t.upos === 'ADV' && t.ranges[0][0] === at)).map(({word,ranges}) => expression(word,'phrase',ranges)) : [];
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
      const item = expression(name,target.pos,split?.ranges || ranges);
      // Only findPhrasals can mark a plain verb and particle. Others wait until the user lists them.
      if (item.frame === 'particle' && (parts.length === 2 || split || !item.senses.length)) item.registeredOnly = true;
      groups.push(item);
    }
    // Compromise names the verb group and knows a gerund, while the parser may take painting houses for a kind of
    // house. Somebody named before be is doing it. My hobby is painting only tells what the hobby is.
    for (const {kind,label,ranges} of items) {
      if (kind !== 'form' || !label.includes('progressive')) continue;
      const [from,to] = ranges.at(-1);
      const token = tokens.find(t => t.upos === 'NOUN' && /ing$/i.test(t.surface) && from <= t.ranges[0][0] && t.ranges[0][1] <= to);
      if (!token) continue;
      const object = token.deprel === 'compound' ? token.parent : undefined;
      const subject = tokens.find(t => t.parent === (object || token) && t.deprel === 'nsubj');
      if (doing(text,token) || subject && usable && api.isPerson({object:subject.surface,objectPos:subject.upos},index))
        Object.assign(token,{pos:'verb',upos:'VERB',modifiesNext:false,object:object?.surface,objectPos:object?.upos});
    }
    // Who starts painting paints. The parser takes what is started for a thing.
    for (const token of tokens) if (usable && token.upos === 'NOUN' && token.deprel === 'obj' && /ing$/i.test(token.surface) && !token.determined && !token.named &&
        /^(?:start|begin|stop|keep|finish|quit)/i.test(token.verb) && (inflected(token.surface,'verb') || index.forms[token.surface.toLowerCase()+'|verb']))
      Object.assign(token,{pos:'verb',upos:'VERB'});
    for (const token of tokens) {
      const start = token.ranges[0][0];
      token.lexical = false;
      const target = targets.find(t => {
        if (t.expression || t.ranges[0][0] !== start) return false;
        if (t.ranges.length === 1 && t.ranges[0][1] === token.ranges[0][1]) token.lexical = true;
        return t.pos === token.pos && t.surface === token.surface;
      });
      const form = surfaceKey(token);
      if (token.root) token.lemma = token.root;
      else if (target?.lemma && !target.lemma.includes(' ')) token.lemma = target.lemma;
      // Came up is grouped as one verb, and hoed alone has two roots in the dictionary.
      else if (token.upos === 'VERB' && !index?.forms[form+'|verb']) token.lemma = api.headword(token.surface,'verb');
      // A root guessed for a verb that the dictionary lists as written has to have that form: tuck is none of tick.
      if (usable && token.pos === 'verb' && token.lemma && token.lemma !== form && (index.entries[form+'|verb'] || index.verbs.has(form)) &&
          !dictionary.roots.get(form)?.includes(token.lemma)) token.lemma = form;
      if (usable && token.pos === 'adv') addAdverb(index,token.surface.toLowerCase());
    }
    const hits = usable ? api.lookup(tokens,dictionary,index,text,3,lexical).hits : [];
    const context = (word, ranges, verb) => usable && verb && api.beside({...verb,pos:'verb',ranges},word,index,text);
    for (const item of groups) if (item.frame === 'particle' && !phrasals.some(p => p.word === item.word && p.ranges[0][0] === item.ranges[0][0])) {
      const chosen = context(item.word,item.ranges,tokens.find(t => t.ranges[0][0] === item.ranges[0][0]));
      if (chosen) item.senses = chosen.senses;
    }
    for (const {word,ranges,registeredOnly:candidate,loose,maybe,figurative} of phrasals) {
      const known = groups.find(w => w.word === word && w.ranges[0][0] === ranges[0][0]);
      const verb = tokens.find(t => t.ranges[0][0] === ranges[0][0]);
      const item = known || expression(word,'verb',ranges);
      const literal = usable && literalMotion(word,item.senses,tokens.find(t => t.ranges[0][1] === ranges.at(-1)[1]),tokens,verb);
      if (literal) {
        item.senses = item.senses.filter(s => literal.test(s));
        if (!item.senses.length) {
          if (known) groups.splice(groups.indexOf(known),1);
          continue;
        }
      }
      // The words around it choose the sense of a verb with its particle as they do for a word alone, and leave no
      // literal one to doubt: what brings back memories carries nothing. An object by itself, or none, only picks a sense.
      // The back of I've got your back is what one has, and no particle of the verb that has it.
      const own = tokens.some(t => t.ranges[0][1] === ranges.at(-1)[1] && t.deprel === 'obj' && t.determined);
      const beside = own ? undefined : context(word,ranges,verb), cry = index?.entries[word+'|intj'], end = ranges.at(-1)[1];
      // Come on! is not The lights come on, and nothing else can be meant by it. Look out at the sea and Look out that hatch look.
      const said = cry && verb && (!verb.object || text[end] === ',') && !(beside && !beside.loose) && spoken(word,verb,tokens,text) &&
        !tokens.some(t => t.parent === verb && t.deprel === 'obl' && /^\s/.test(text.slice(end,t.ranges[0][0])) && !tokens.some(c => c.parent === t && c.deprel === 'case'));
      // Get back here! and Did you get your bag back? are told apart by the object. Get him back on his feet says where he gets,
      // and get back up is an expression of its own.
      const following = text.slice(end).match(/^\s+([a-z]+)/i)?.[1].toLowerCase();
      const registeredOnly = candidate && !(figurative && !index?.fixed?.[word+' '+following] && (beside ? ranges.length < 2 || !/^\s*[^\s.,!?;:…]/.test(text.slice(end)) : verb?.objectless));
      Object.assign(item,{ranges,registeredOnly:registeredOnly && !said,loose,maybe,frame:'particle',family:family(dictionary,item.word,'particle')});
      if (said) Object.assign(item,{said:true,senses:[...new Set([...cry,...item.senses])]});
      else if (beside) Object.assign(item,{senses:beside.senses,registeredOnly:registeredOnly && (!!maybe || beside.loose)});
      else if (verb?.object) item.senses = api.withObject(item.senses,lexical.context.causative);
      // May didn't turn back has nothing to turn back: the senses that dict/choices.csv gives to an object alone wait for a sentence with one.
      if (verb?.objectless && !said) {
        const needs = new Set((index?.choices?.[word+'|verb'] ?? []).filter(([beside]) => beside.trim() === '~ [object]').flatMap(([,sense]) => sense.split('|')));
        const left = item.senses.filter(sense => !needs.has(sense));
        if (left.length) item.senses = left;
      }
      if (!known) groups.push(item);
    }
    const singles = tokens.map(token => {
      const {surface,pos,ranges,lemma} = token, name = nameCue(token,text);
      const hit = hits.find(h => h.ranges === ranges);
      const root = !hit && !name && inflected(surface,pos);
      const word = hit?.word || root || (name ? surfaceKey(token) : lemma || api.headword(surface,pos)), part = hit?.pos || root && 'verb' || pos;
      return {word,pos:part,ranges,senses:hit?.senses || [],focus:hit?.focus,open:hit?.open,uncertain:token.employed,reviewed:reviewed.has(word+'|'+part),
        interjection:interjections.has(surface.toLowerCase())};
    });
    if (usable) markMeanings(text,tokens,singles,index.entries,names,index.fixed,index.units,groups,index.variants,dictionary,lexical);
    // Fill the remaining entries last, so that they cannot displace a reading chosen above.
    if (usable) for (const [i,item] of singles.entries()) {
      const {surface,upos,deprel} = tokens[i], key = surfaceKey(tokens[i]);
      // The rest of a contraction ('s, 'll) shares the button of the word before it.
      if (item.senses.length || item.named || key.startsWith("'")) continue;
      // Isn't that your car? asks about that, as its name above the word says.
      const asked = key === 'that' && upos === 'SCONJ' && items.some(({kind,label,ranges:[range],ranges}) =>
        kind === 'role' && label === 'subject' && ranges.length === 1 && String(range) === String(tokens[i].ranges[0]));
      const slot = asked ? 'pron' : upos === 'PRON' && deprel === 'nmod:poss' ? 'det' : otherParts[upos];
      const [own] = readings(index,key,upos === 'INTJ' ? ['intj','particle'] : [slot]);
      // "Honey, wait!" uses honey as "Thanks, honey." does, however the parser tags it.
      const spoken = upos === 'INTJ' && readings(index,key).map(r =>
        api.lookup([{...tokens[i],pos:r.pos}],dictionary,index,text,3,lexical).hits[0]).find(hit => hit?.focus);
      if (spoken) {
        const {word,senses,focus} = spoken;
        Object.assign(item,own ? {word:own.word,focus,senses:[...new Set([...senses.slice(0,focus),...own.senses,...senses])]}
          : {word,senses,focus,pos:shownAs(spoken.pos)});
        continue;
      }
      // Every other noun has an article and every other verb a to, so their glosses wait for a click like an auxiliary's.
      if (own && upos !== 'AUX' && !/^(?:an?|the)$/.test(key) && !(key === 'to' && upos === 'PART')) {
        // No word stands for the which of The house which he built, so its meaning waits for a click.
        const {refers} = tokens[i], taken = refers && lexical.context.whichRefers[own.pos];
        Object.assign(item,{word:own.word,senses:taken ? [taken] : own.senses},refers === 'noun' && {lookupOnly:true});
        continue;
      }
      // Any other reading helps on click, but is no evidence for automatic display.
      // Object to it and Hand me that are verbs, and the noun is another word there, not another reading.
      // Lucky me: a word that no dictionary knows as a verb is not one.
      const child = pattern => upos === 'VERB' && (index.verbs.has(item.word) || index.entries[item.word+'|verb']) &&
        tokens.some(t => t.parent === tokens[i] && pattern.test(t.deprel));
      const name = nameCue(tokens[i],text);
      const all = own ? [own] : anyReading(key,upos !== 'VERB' && name).filter(r => r.pos === 'verb' ||
        !child(r.pos === 'adj' ? /^obj/ : /^(?:nsubj|obj|iobj|obl|aux|mark|compound:prt)/));
      if (!all.length) continue;
      // Oh, sweet. Ugh, gross! What is cried out by itself, and is no cry in the dictionary, describes.
      const cried = !own && !name && deprel !== 'vocative' && (upos === 'INTJ' || upos === 'PROPN' && !capital.test(surface)) &&
        pausing(text,...tokens[i].ranges[0]) && all.find(r => r.pos === 'adj');
      if (cried) {
        Object.assign(item,cried);
        continue;
      }
      // Will! and May! are called, for no auxiliary stands alone like that.
      const called = upos === 'INTJ' && (name || deprel === 'vocative' || /^(?:will|may)$/.test(key));
      // Nor does a preposition stand before I or we: Later on we can talk, but How about we talk?
      const adrift = upos === 'SCONJ' && /^(?:I|we|he|she|they)$/i.test(tokens[i+1]?.surface) && !/^(?:how|what)$/i.test(tokens[i-1]?.surface);
      const near = (adrift ? ['adv'] : closest[called ? 'NOUN' : upos])?.map(part => all.find(r => r.pos === part)).find(Boolean);
      // Without one, the reading that leads the list of the word stands for it: Wait, you read Italian?
      const main = merge(all,key), [lead] = sensesOf(main.word);
      const {word,mixed,senses,pos:part} = near || all.find(r => r.word === main.word && r.senses[0] === lead) || main;
      // Overkill and Listen! have one entry, whatever the parser calls them, and googling is what somebody googles for.
      // Another noun with the spelling of a verb, and the end of post-operative, may be a word the dictionary lacks.
      const sole = all.length === 1 && !own && !name && !called && text[tokens[i].ranges[0][0]-1] !== '-' &&
        (part === 'verb' ? upos === 'INTJ' || upos === 'NOUN' && /ing$/.test(key)
          : upos === 'NOUN' || /^(?:INTJ|ADJ|ADV)$/.test(upos) && /^(?:noun|adj|adv)$/.test(part));
      Object.assign(item,{word,uncertain:!sole,mixed,senses});
      // Have you seen him? is what the perfect above it says, and nobody has anything there.
      if (word === 'have' && upos === 'AUX' && !/^got$/i.test(tokens[i].parent?.surface) && items.some(({kind,label,ranges}) => kind === 'form' && label.includes('perfect') &&
          ranges.some(([a,b]) => a <= tokens[i].ranges[0][0] && tokens[i].ranges[0][1] <= b))) item.senses = [lexical.context.havePerfect,...senses];
      // There is a problem says that it exists, not where.
      if (word === 'there' && deprel === 'expl' && /^(?:be|been|is|are|was|were|['’]s|['’]re)$/i.test(tokens[i].parent?.surface) &&
          !/^(?:I|you|he|she|it|we|they)$/i.test(tokens[i+1]?.surface)) Object.assign(item,{pos:'other',senses:[lexical.context.thereIs,...senses]});
      else if (part) item.pos = shownAs(part);
    }
    const words = joinWords(text,tokens,singles,index || {entries:{},forms:{}},dictionary).concat(groups);
    // prepareUtterances masks captions for syntax. Resolve them separately for
    // click/Shift+click without creating automatic candidates for metadata.
    // Explicit rules apply inside either kind of bracket.
    // Nor does the parser see what is said twice (I was... I was only asking), which stands as U+2028.
    const unheard = [...text.matchAll(api.captions)].map(({0:caption, index}) => [index+1,index+caption.length-1]);
    for (const {text:heard, start, prefix} of turns) for (const {index, 0:part} of heard.matchAll(/\u2028+/g))
      if (index >= prefix) unheard.push([index-prefix+start,index-prefix+start+part.length]);
    if (usable) for (const [from,to] of unheard) {
      const inner = text.slice(from,to);
      const label = inner.trim();
      const start = from + (inner.length - inner.trimStart().length);
      const tagged = api.tagWords(label), posAt = at => tagged.find(t => t.start <= at && at < t.end)?.pos || 'other';
      // Who speaks has a capital, but so has any first word: [Drew], [Manning groans] and [Creaking].
      const speaker = word => capital.test(word) && names.has(word.toLowerCase());
      // [Door closes], [Bear sighs]: behind the noun that makes the sound, the first -s is what it does. Behind what may
      // only describe it, that takes a word that is a verb first: [beeping stops], not [howling winds].
      const acts = (surface, at, {word, senses}) => {
        const earlier = [...label.slice(0,at).matchAll(lexemes)].map(([word]) => word), last = earlier.at(-1);
        return !!last && /[a-z]s$/.test(surface) && (/^(?:noun|verb)$/.test(posAt(label.lastIndexOf(last,at-1))) || /^[a-z]+ing$/.test(last)) &&
          !/^\s+\w+ing\b/.test(label.slice(at+surface.length)) && !earlier.some(word => /s$/.test(word) && index.forms[word.toLowerCase()+'|verb']) &&
          (!/^[a-z]+(?:ing|ed)$/.test(last) || sensesOf(word)[0] === senses[0]) &&
          // The noun may name the very sound, where the verb means other things first: [latex snaps].
          !api.isKind(word,index,lexical.objectKinds.sound);
      };
      const add = (surface, at) => {
        const ranges = [[start+at,start+at+surface.length]];
        const key = surface.toLowerCase().replaceAll('’',"'"), every = anyReading(key,speaker(surface) && posAt(at) === 'noun');
        // A sound is described, not said: [cheers] is no toast.
        const matches = every.some(r => /^(?:noun|verb)$/.test(r.pos)) ? every.filter(r => r.pos !== 'intj') : every;
        if (!matches.length) return false;
        // The words beside it choose here as in a sentence: [rock music plays]. By itself [sighs] is as much a noun as a verb,
        // so both stand, and first what makes the sound: [train whistle]. On and off lead to a noun or end the phrase.
        const [verb,prep,adv] = ['verb','prep','adv'].map(pos => matches.find(r => r.pos === pos));
        const item = matches.map(r => ({...r,...api.beside({surface,pos:r.pos,ranges},r.word,index,text)})).find(r => r.focus) ||
          prep && adv && (/^\s+[\p{L}\d"]/u.test(label.slice(at+surface.length)) ? prep : adv) ||
          verb && acts(surface,at,verb) && verb || merge(matches,key);
        words.push({...item,ranges,lookupOnly:true,...api.helping.test(item.word) && {uncertain:true}});
        return true;
      };
      if (!add(label,0)) for (const m of label.matchAll(hyphenated)) {
        if (!add(m[0],m.index)) for (const part of m[0].matchAll(lexemes)) {
          const at = m.index+part.index;
          if (add(part[0],at)) continue;
          // Without a meaning the word still has a part of speech and a headword.
          const pos = posAt(at), name = speaker(part[0]), root = !name && inflected(part[0],pos);
          words.push({word:root || (name || pos === 'noun' && capital.test(part[0]) ? part[0].toLowerCase() : api.headword(part[0],pos)),
            pos:root ? 'verb' : name ? 'noun' : pos,senses:[],ranges:[[start+at,start+at+part[0].length]],lookupOnly:true});
        }
      }
    }
    return {text, items, words, ranks, phrases:structure, language:tag, sensesOf, spell:word => spell(word,text), unavailable: !usable};
  };
  const analyze = async (text, previousCue = '') => {
    const plain = respell(text,index,previousCue);
    const cue = plain.restore(await read(plain.text,respell(previousCue,index).text,plain.adverbs,text,plain.original));
    // I'm gonna go, It's gonna rain: the parser calls one of these an auxiliary and the other a verb. Their meanings wait
    // for a click in both, like those of every auxiliary.
    for (const item of cue.words) if (api.helping.test(item.word)) item.uncertain = true;
    return {...cue,text};
  };
  await (warmup ??= analyze('She has given up coffee.'));
  // The lists show the same spelling without a subtitle of their own.
  return Object.assign(analyze,{spell});
}
