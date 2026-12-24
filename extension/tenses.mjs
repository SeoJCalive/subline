// The short meaning beside a tense name. An expression in the table has its own, and any other verb group has
// the one that its name always has (dict/tenses.csv).
const negative = /^(?:no|not|n't|never|none|nobody|nothing|neither|nor|cannot|hardly|without)$/;
const modal = /^(?:would|should|can|could|may|might|must|ca|cannot)$/, future = /^(?:will|shall|'ll|wo|sha)$/;
const having = /^(?:have|has|had|having|'ve|'d)$/, being = /^(?:be|am|is|are|was|were|'m|'re|'s)$/;
const split = text => text.toLowerCase().replaceAll('’',"'").match(/[a-z]+(?=n't)|n't|'?[a-z]+/g) || [];

export function tenseMeaning({label,ranges}, text, tokens, {form, expression}) {
  // An adverb inside the verb changes nothing here: I'm still used to it.
  const adverbs = tokens.filter(({surface,upos,deprel}) => (upos === 'ADV' || deprel === 'advmod') && !negative.test(surface.toLowerCase())).map(t => t.ranges[0]);
  const group = ranges.flatMap(([a,b]) => {
    const words = [];
    for (const [from,to] of adverbs) if (from >= a && to <= b) {
      words.push(...split(text.slice(a,from)));
      a = to;
    }
    return words.concat(split(text.slice(a,b)));
  });
  const open = word => negative.test(word) || modal.test(word) || word === "'d" && label.includes('modal');
  const words = group.filter(word => !open(word) && !future.test(word)), [first] = words;
  if (having.test(first) || first === "'s" && label.includes('perfect')) words[0] = 'have';
  else if (being.test(first)) words[0] = 'be';
  // A preposition can finish the expression (have been to Paris). The to of has been to blame belongs to the
  // next verb, and that of got used to it to get.
  const groupEnd = ranges.at(-1)[1];
  let end = groupEnd;
  if (/^(?:have|be)$/.test(words[0])) for (const {surface,upos,ranges:[[a,b]]} of tokens) {
    if (a < end) continue;
    if (!/^\s+$/.test(text.slice(end,a))) break;
    // She's really gone.
    if (adverbs.some(([from]) => from === a)) {
      end = b;
      continue;
    }
    if (upos === 'PART') {
      // Be about to leave: the infinitive marker follows be's separate predicate, not a participle in the group.
      if (words[0] === 'be' && end > groupEnd && surface.toLowerCase() === 'to') words.push('to');
      break;
    }
    words.push(...split(surface));
    end = b;
  }
  const phrase = words.join(' ')+' ';
  const own = Object.keys(expression).filter(name => phrase.startsWith(name+' ')).sort((a,b) => b.length-a.length)[0];
  // Passive and progressive glosses assert an event or state. An ordinary perfect only relates it to a time.
  if (!own) {
    // Had I known, if you had asked and I wish you had tell of what did not happen, not of what happened before.
    const before = text.slice(0,ranges[0][0]).match(/[^.,!?;:…—]*$/)[0];
    if (label.includes('past-perfect') && (/\b(?:if|wish(?:es|ed)?|rather)\b/i.test(before) ||
        ranges.length > 1 && !/[a-z]/i.test(before) && !/^[^.,!…]*\?/.test(text.slice(groupEnd)))) return;
    const asserts = /^passive-/.test(label) || label.endsWith('-progressive');
    const negated = asserts && ranges.some(([a,b]) => split(text.slice(a,b)).some((word,i,words) =>
      negative.test(word) && !(/^(?:not|n't)$/.test(word) && /^(?:only|just|merely)$/.test(words[i+1]))));
    // No one's following, None of us are sleeping: a subject that is nobody denies it as well.
    const denies = t => negative.test(t.surface.toLowerCase());
    const nobody = asserts && tokens.some(t => /^nsubj/.test(t.deprel) && t.parent && ranges.some(([a,b]) => a <= t.parent.ranges[0][0] && t.parent.ranges[0][1] <= b) &&
      (denies(t) || tokens.some(c => c.parent === t && c.ranges[0][0] < t.ranges[0][0] && denies(c))));
    return negated || nobody ? undefined : form[label];
  }
  // An expression says what is so. I haven't been to Paris and I should have been to Paris do not. One without
  // a meaning in the table gets none: what its name means does not fit I've got a gun or I'm supposed to go.
  const clause = split(text.slice(0,ranges[0][0]).match(/[^.,!?;:…—\n]*$/)[0]);
  return group.some(open) || clause.some(word => negative.test(word)) ? undefined : expression[own] || undefined;
}
