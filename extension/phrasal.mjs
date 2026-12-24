// SubLine's hand-written English construction rules (MIT, see LICENSE).
// Inflections and particle frames come from the expression dictionary in locales/<tag>/.
const complements = new Set([
  'back out of', 'break up with', 'break out of', 'catch up with', 'check up on', 'come across as',
  'come down to', 'come up with', 'come up against', 'cut back on', 'do away with', 'drop out of',
  'end up with', 'fall back on', 'feel up to', 'fill in for', 'follow up on', 'follow up with',
  'get along with', 'get away with', 'get back at', 'get back to', 'get down to', 'get on with',
  'get out of', 'give up on', 'go along with', 'go on about', 'go on with', 'go out with',
  'go through with', 'grow out of', 'hang out with', 'hang up on', 'hook up with', 'keep up with',
  'kick out of', 'let out of', 'live up to', 'look down on', 'look forward to', 'look out for',
  'look up to', 'make out with', 'make up for', 'make up with', 'make up to', 'pass off as',
  'pick up on', 'put up with', 'reach out to', 'run out of', 'sign up for', 'split up with',
  'stand up for', 'stick up for', 'take away from', 'take out of', 'take out on', 'talk out of',
  'team up with', 'wind up with',
]);
const prepositional = new Set([
  'account for', 'apply for', 'believe in', 'belong to', 'break into', 'bump into', 'care for',
  'catch on', 'come across', 'cope with', 'count on', 'deal with', 'depend on', 'fall for',
  'feed into', 'get over', 'go through', 'go with', 'hear from', 'hear of', 'insist on', 'lead to',
  'live with', 'look after', 'look for', 'look into', 'mess with', 'pick on', 'rely on', 'resort to',
  'root for', 'run into', 'settle for', 'stand for', 'stick to', 'take after', 'turn into', 'turn to',
  'work on',
]);
// Motion/light verbs often take literal directions. Require an explicit lexical reading.
const particles = new Set([
  'bring up', 'carry on', 'carry out', 'come around', 'come up', 'cut off', 'fall apart', 'get along',
  'get by', 'get over', 'get together', 'get through', 'get up', 'give away', 'give in', 'give up',
  'go ahead', 'go off', 'go on', 'grow up', 'hand in', 'hand over', 'hang on', 'hang out', 'hang up',
  'hold on', 'hold up', 'keep up', 'leave out', 'let down', 'look up', 'move on', 'pass away',
  'pass out', 'pick out', 'pick up', 'point out', 'pull off', 'put off', 'put on', 'put together',
  'run out', 'set up', 'stand for', 'stand up', 'step up', 'stick around', 'take back', 'take off', 'take on',
  'take over', 'take up', 'throw away', 'throw up', 'turn down', 'turn off', 'turn on', 'turn out',
  'turn up',
]);
export const ambiguous = new Set([
  'come', 'go', 'run', 'stay', 'walk', 'look', 'move', 'get', 'head', 'turn', 'sit', 'stand', 'jump',
  'step', 'travel', 'crawl', 'climb', 'drive', 'fly', 'swim', 'leave', 'pass', 'follow', 'ride',
  'push', 'pull', 'reach', 'throw', 'carry', 'slide', 'put', 'take', 'bring', 'give', 'send', 'lead',
  'return', 'fall', 'drop', 'draw', 'hand', 'keep', 'hold', 'be', 'have', 'do',
]);

// Of those, verbs that still move or hold a body while the particle says where. Get, take and keep hardly do.
export const bodily = new Set([
  'bring', 'carry', 'climb', 'come', 'crawl', 'drive', 'fall', 'fly', 'go', 'jump', 'move', 'put', 'ride', 'run',
  'send', 'sit', 'slide', 'stand', 'step', 'swim', 'travel', 'walk',
]);

// Coordinates are local to the parsed turn, including any previous-cue prefix.
// Ambiguous pairs are candidates only: registeredOnly means the user must ask for them.
export function findPhrasals(tokens, {heads, roots}, turn, text, entries = {}) {
  const matches = [];
  const offset = turn.start - turn.prefix;
  const clean = (a,b) => !text.slice(offset + a.end, offset + b.start).trim();
  // What are you looking for?, the man I ran into: with its noun gone ahead, a preposition hangs from the verb itself.
  // On, through and the like are adverbs as well (The bill went through), so there the noun has to be found. A deal to go
  // through goes through itself, but something to work on is worked on.
  function stranded(verb, t) {
    if (t.head !== verb.id || !/^(?:compound:prt|advmod|obj|obl)$/.test(t.deprel)) return false;
    if (!/^(?:across|in|on|over|through)$/i.test(t.form)) return true;
    const kids = v => tokens.filter(c => c.head === v.id);
    for (let up = verb; up; up = /^[xc]comp$/.test(up.deprel) ? tokens[up.head-1] : undefined) {
      const below = /^(?:NOUN|PROPN|PRON)$/.test(tokens[up.head-1]?.upos) && /^(?:acl|xcomp)$/.test(up.deprel);
      if ((up.deprel === 'acl:relcl' || below && /^(?:in|on)$/i.test(t.form)) && !kids(up).some(c => c.deprel === 'nsubj' && /^(?:who|that|which)$/i.test(c.form)) ||
          kids(up).some(c => up === verb && c.deprel === 'aux:pass' || /^(?:obj|obl)$/.test(c.deprel) && c.start < up.start && !kids(c).some(p => p.deprel === 'case'))) return true;
    }
    return false;
  }
  // A listed expression was asked for by name, so its own words around an object or an adverb are enough,
  // however the parser labels the last one (Think it over, Let me go, Come right back).
  function split(i, lemmas) {
    const verb = tokens[i];
    for (let j = i+1; j < tokens.length && j <= i+6; j++) {
      const t = tokens[j], lemma = lemmas.find(l => entries[l+' '+t.form.toLowerCase()+'|verb']);
      if (!clean(tokens[j-1],t)) return;
      if (j > i+1 && lemma && t.head === verb.id && /^(?:compound:prt|advmod|obj|xcomp|ccomp)$/.test(t.deprel) &&
          !tokens.some(c => c.head === t.id && c.start > t.start && c.upos !== 'PUNCT')) {
        const inside = c => c === verb || c === t || !!c && inside(tokens[c.head-1]);
        const between = tokens.slice(i+1,j);
        // Came right back, but not died right away or let's go.
        if (between.every(c => inside(c) && !/^['’]/.test(c.form)) && !/right away$/i.test(text.slice(offset,offset + t.end)))
          return {word:lemma+' '+t.form.toLowerCase(), registeredOnly:true, loose:true,
            ranges:[[offset + verb.start, offset + verb.end], [offset + t.start, offset + t.end]]};
      }
      if (!/^(?:DET|ADJ|NOUN|PROPN|PRON|ADV|NUM)$/.test(t.upos)) return;
    }
  }
  for (const [i,verb] of tokens.entries()) {
    // Back off: a word with a particle of its own is a verb, whatever its tag.
    if (verb.start < turn.prefix || verb.upos !== 'VERB' && !tokens.some(t => t.head === verb.id && t.deprel === 'compound:prt')) continue;
    const form = verb.form.toLowerCase();
    // Let's hand it off lets nobody off.
    if (form === 'let' && /^['’]s$/i.test(tokens[i+1]?.form)) continue;
    const lemmas = [form, ...(roots.get(form) || [])];
    const found = matches.length;
    let gap = false;
    search: for (let j = i+1; j < tokens.length && j <= i+6; j++) {
      const t = tokens[j], next = tokens[j+1];
      if (!clean(tokens[j-1],t) || /^(PUNCT|VERB)$/.test(t.upos)) break;
      const direct = t.head === verb.id && /^(compound:prt|advmod|obj)$/.test(t.deprel);
      const prep = t.deprel === 'case' && tokens[t.head-1]?.head === verb.id || stranded(verb,t);
      const part = t.form.toLowerCase();
      if (j === i+1 || gap) for (const lemma of lemmas) {
        const pair = lemma+' '+part;
        const longer = next && pair+' '+next.form.toLowerCase();
        // It sounds made up to me: that to belongs to the verb above.
        const full = complements.has(longer) && clean(t,next) && !(verb.deprel === 'xcomp' && next.deprel === 'case' && tokens[next.head-1]?.head === verb.head);
        let registeredOnly = false, figurative = false;
        if (!full && !(prep && !gap && prepositional.has(pair))) {
          if (!direct) continue;
          const frames = heads.get(lemma)?.get(part)?.filter(e => e.words.length === 2 && e.frame.startsWith('particle')) || [];
          if (!particles.has(pair) && !frames.length) continue;
          // Give back can only mean one thing: the dictionary has a single sense for it and no literal use. Sit down and
          // come back do as well, but there the verb still moves, unless it always moves something else, as send back does.
          const sole = entries[pair+'|verb']?.length === 1 && !frames.some(e => e.literal) && (!bodily.has(lemma) || frames.every(e => e.valency === 'object'));
          // Get back has no literal use either, but whether one comes back or gets something back is for the object to say.
          figurative = !sole && entries[pair+'|verb']?.length > 1 && frames.length > 0 && !frames.some(e => e.literal) && !bodily.has(lemma);
          // She looked up at the sky looks nothing up.
          registeredOnly = !particles.has(pair) && ambiguous.has(lemma) && !sole || lemma === 'look' && !tokens.some(c => c.head === verb.id && /^(?:obj|obl)$/.test(c.deprel) && !tokens.some(p => p.head === c.id && p.deprel === 'case'));
        }
        // Get over here! and Come up there only move, and the particle belongs to the place.
        if (/^(?:get|come|go)$/.test(lemma) && /^(?:up|down|in|out|over)$/.test(part) && /^(?:here|there)$/i.test(next?.form) && clean(t,next)) break search;
        const end = offset + (full ? next : t).end;
        const ranges = gap ? [[offset + verb.start, offset + verb.end], [offset + t.start, end]]
          : [[offset + verb.start, end]];
        matches.push({word:full ? longer : pair, ranges, registeredOnly, ...registeredOnly && figurative && {figurative}});
        break search;
      }
      // Up to five intervening tokens, with an object or modifier attached to the verb.
      if (!/^(DET|ADJ|NOUN|PROPN|PRON|ADV|NUM)$/.test(t.upos)) break;
      if (t.head === verb.id && /^(i?obj|advmod)$/.test(t.deprel)) gap = true;
    }
    // Come on over is come over with an on that only urges.
    const last = matches[found];
    const listed = (!last || last.ranges.length === 1 && / on$/.test(last.word)) && split(i,lemmas);
    if (listed) matches.push(listed);
  }
  return matches;
}
