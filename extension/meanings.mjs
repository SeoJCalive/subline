// Display evidence only: keep the parser's groups and the original word buttons intact.
import {showMeaning} from './preferences.mjs';

const title = /^(?:mr|mrs|ms|miss|sir|madam|lady|lord|king|queen|prince|princess|duke|duchess|saint|father|mother|uncle|aunt|dr|doctor|professor|judge|officer|captain|general|president|mayor|minister|chief|detective|sergeant|colonel|major|reverend)$/i;
const capital = /^[A-Z][a-z]/;

function personal(t, before, after, names) {
  if (t.upos !== 'PROPN' || !capital.test(t.surface) || title.test(t.surface) ||
      /^(?:God|Jesus|Christ|Heaven)$/.test(t.surface)) return false;
  // Do not interpret an ordinary capitalized noun after a determiner as a name.
  const prior = before.match(/([a-z]+)\.?$/i)?.[1];
  if (prior && title.test(prior)) return true;
  if (/\b(?:the|a|an|my|our|his|her|your|their|this|that)$/i.test(before)) return false;
  if (t.deprel === 'flat' || t.namePart) return true;
  if (!names.has(t.surface.toLowerCase())) return false;
  return t.deprel === 'vocative' || /(?:,|\bhey|\bhi)$/i.test(before) ||
    (!before && /^(?:[,!?]|$)/.test(after)) || /[a-z]$/i.test(before);
}

function reading(t, before, after) {
  const w = t.surface.toLowerCase();
  const end = !after || /^[,.!?;:…]/.test(after);
  const edge = !before || /[.!?,:;—\]-]$/.test(before);
  if (end && (edge || /\boh$/i.test(before)) && /^(?:shit|damn|fuck|crap|hell|bullshit)$/.test(w))
    return w === 'bullshit' ? '헛소리' : '젠장';
  if (/^(?:hell|heck|fuck)$/.test(w) && /\b(?:what|who|where|when|why|how) (?:in )?the$/i.test(before)) return '도대체';
  if (/^(?:damn|damned|fucking|goddamn|bloody)$/.test(w)) {
    if (t.deprel === 'advmod' || /\b(?:so|too|pretty)$/i.test(before) && !end) return '엄청';
    if (t.deprel === 'amod' && w !== 'bloody') return '빌어먹을';
  }
  if (end && /^(?:dear|honey|sweetheart|darling|babe|sweetie)$/.test(w) &&
      (t.deprel === 'vocative' || /,$/.test(before))) return '자기야';
  if (/\b(?:your|his|her|their)$/i.test(before) && capital.test(t.surface)) {
    if (w === 'majesty') return '폐하';
    if (w === 'highness' || w === 'grace') return '전하';
    if (w === 'honor' || w === 'honour') return '재판장님';
  }
  if (w === 'dear' && /\boh$/i.test(before) && end) return '이런';
}

// Look only at syntactically linked neighbors. Never join across punctuation,
// speakers or lines, or create an expression/underline in the grammar layer.
export function markMeanings(text, tokens, singles, entries, names) {
  for (const [i, t] of tokens.entries()) {
    const item = singles[i];
    const [a,b] = t.ranges[0];
    if (item.senses.length) {
      const before = text.slice(0,a).trimEnd(), after = text.slice(b).trimStart();
      const sense = reading(t,before,after);
      if (sense) item.display = [sense];
      else if (personal(t,before,after,names) ||
          (t.deprel === 'discourse' && /^(?:like|well|so|right|yeah|okay|man|boy)$/i.test(t.surface)))
        item.lookupOnly = true;
    }
    const next = singles[i+1];
    if (!t.modifiesNext || !/^[ \t]+$/.test(text.slice(b,next.ranges[0][0]))) continue;
    const word = item.word+' '+next.word;
    const senses = entries[word+'|noun'];
    if (senses) item.compound = {word, pos:'noun', senses, ranges:[[a,next.ranges[0][1]]]};
  }
}

// The overlay has already resolved enabled groups. A manual rule on a component
// takes precedence; disabling a compound does not re-enable its literal pieces.
export function* automatic(words, ranks, options, store) {
  const rule = w => store['rule:'+w.word];
  const eligible = w => showMeaning(w,ranks.get(w.word),options,rule(w));
  for (let i=0; i<words.length; i++) {
    const w = words[i], pair = w.compound, next = words[i+1];
    if (pair && next && next.ranges[0][1] === pair.ranges[0][1] && !next.lookupOnly && !rule(w) && !rule(next) &&
        (rule(pair) || options.noun && (eligible(w) || eligible(next)))) {
      if (eligible(pair)) yield pair;
      i++;
      continue;
    }
    if (!w.senses.length || (w.lookupOnly && !rule(w)) || !eligible(w)) continue;
    yield w.display ? {...w, senses:w.display} : w;
  }
}
