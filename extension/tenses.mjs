// The short meaning beside a tense name. An expression in the table has its own, and any other verb group has
// the one that its name always has (dict/tenses.csv).
const negative = /^(?:no|not|n't|never|none|nobody|nothing|neither|nor|cannot|hardly|without)$/;
const modal = /^(?:would|should|can|could|may|might|must|ca|cannot)$/, future = /^(?:will|shall|'ll|wo|sha)$/;
const having = /^(?:have|has|had|having|'ve|'d)$/, being = /^(?:be|am|is|are|was|were|'m|'re|'s)$/;
const split = text => text.toLowerCase().replaceAll('’',"'").match(/[a-z]+(?=n't)|n't|'?[a-z]+/g) || [];

export function tenseMeaning({label,ranges}, text, tokens, {form, expression}) {
  const group = ranges.flatMap(range => split(text.slice(...range)));
  const open = word => negative.test(word) || modal.test(word) || word === "'d" && label.includes('modal');
  const words = group.filter(word => !open(word) && !future.test(word)), [first] = words;
  if (having.test(first) || first === "'s" && label.includes('perfect')) words[0] = 'have';
  else if (being.test(first)) words[0] = 'be';
  // A preposition can finish the expression (have been to Paris). The to of has been to blame belongs to the
  // next verb, and that of got used to it to get.
  let end = ranges.at(-1)[1];
  if (/^(?:have|be)$/.test(words[0])) for (const {surface,upos,ranges:[[a,b]]} of tokens) {
    if (a < end) continue;
    if (upos === 'PART' || !/^\s+$/.test(text.slice(end,a))) break;
    words.push(...split(surface));
    end = b;
  }
  const phrase = words.join(' ')+' ';
  const own = Object.keys(expression).filter(name => phrase.startsWith(name+' ')).sort((a,b) => b.length-a.length)[0];
  if (!own) return form[label];
  // Such a meaning says what is so. I haven't been to Paris and I should have been to Paris do not, and what
  // the name alone means can be wrong for the expression.
  const clause = split(text.slice(0,ranges[0][0]).match(/[^.,!?;:…—\n]*$/)[0]);
  return group.some(open) || clause.some(word => negative.test(word)) ? undefined : expression[own];
}
