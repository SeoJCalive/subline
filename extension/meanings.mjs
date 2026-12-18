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

// A short reply is a speech act, not necessarily the literal adjective/adverb.
const replies = new Map([
  ['absolutely','물론이지'], ['certainly','물론이죠'], ['definitely','그럼'],
  ['exactly','바로 그거야'], ['precisely','맞아'], ['indeed','그러게'],
  ['seriously','진짜로'], ['obviously','당연하지'], ['surely','설마'],
  ['perfect','좋아'], ['brilliant','훌륭해'], ['excellent','훌륭해'], ['lovely','좋아'],
  ['wonderful','멋져'], ['fantastic','멋져'], ['cool','좋아'], ['awesome','끝내줘'],
]);

function dialogue(t, before, after, word) {
  const w = t.surface.toLowerCase();
  const edge = !before || /[.!?:;—\]-]$/.test(before);
  const end = !after || /^[,.!?;:…]/.test(after);
  const address = end && (t.deprel === 'vocative' || /,$/.test(before) || edge);
  if (address && /^(?:dear|honey|sweetheart|darling|babe|sweetie)$/.test(w)) return ['자기야','얘야'];
  if (address && /^(?:buddy|pal|mate|dude|bro)$/.test(w)) return ['친구야','이봐'];
  if (address && /^(?:folks|guys|ladies|gentlemen)$/.test(w)) return ['여러분',w === 'folks' ? '사람들' : w === 'ladies' ? '숙녀들' : '남자들'];
  if (address && w === 'sir') return ['선생님','상관님'];
  if (address && /^(?:madam|ma’am|ma'am)$/.test(w)) return ['부인','여사님'];
  if (end && (edge || /\b(?:oh|my|good|dear)$/i.test(before)) && /^(?:god|gosh|jesus|christ|heavens|goodness|lord)$/.test(w))
    return ['맙소사', /^(?:god|jesus|christ|lord)$/.test(w) ? '주님' : '세상에'];
  if (edge && end && replies.has(w)) return [replies.get(w)];
  if (w === 'dear' && edge && /^[A-Z]/.test(after)) return ['친애하는'];
  if (w === 'bloody' && t.deprel === 'amod') return ['빌어먹을','피투성이의'];
  if (w === 'positive' && /\b(?:test|tested|testing)$/i.test(before)) return ['양성인'];
  if (w === 'late' && /\b(?:the|my|his|her|our|your|their)$/i.test(before) && /^[A-Z]/.test(after)) return ['고인이 된'];
  if (t.pos === 'noun') {
    if (/^(?:lord|lady|sir|miss)$/.test(w) && /^[A-Z][a-z]/.test(after) && capital.test(t.surface))
      return [{lord:'경',lady:'부인',sir:'경',miss:'양'}[w]];
    if (w === 'father' && t.upos === 'PROPN' && /^[A-Z]/.test(after)) return ['신부님'];
    if (w === 'crown' && /\bthe$/i.test(before)) return ['왕권','왕관'];
    if (w === 'cabinet' && capital.test(t.surface)) return ['내각'];
    if (w === 'party' && /\b(?:republican|democratic|labour|conservative|liberal|communist)$/i.test(before)) return ['정당'];
    if (w === 'subject' && /\b(?:loyal|royal)$/i.test(before)) return ['신하','백성'];
    if (w === 'charge' && /^of\b/i.test(after) && /\bin$/i.test(before)) return ['책임','담당'];
    if (w === 'spell' && /\b(?:for|a short|a little)$/i.test(before)) return ['한동안'];
    if (w === 'folks' && /\b(?:my|his|her|your|our|their)$/i.test(before)) return ['부모님','가족'];
    if (w === 'cheers' && end) return ['건배','고마워'];
  }
  if (t.pos === 'verb') {
    if (word === 'charge' && /^(?:phone|battery|laptop)$/i.test(t.object)) return ['충전하다'];
    if (word === 'blow' && /^it$/i.test(t.object)) return ['망치다'];
    if (word === 'miss' && /^(?:train|bus|flight|opportunity|chance|point)$/i.test(t.object)) return ['놓치다'];
    if (word === 'shoot' && /^(?:scene|film|movie|video|picture|photo)$/i.test(t.object)) return ['촬영하다'];
  }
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
  if (/\b(?:your|his|her|their)$/i.test(before) && capital.test(t.surface)) {
    if (w === 'majesty') return '폐하';
    if (w === 'highness' || w === 'grace') return '전하';
    if (w === 'honor' || w === 'honour') return '재판장님';
  }
  if (w === 'dear' && /\boh$/i.test(before) && end) return '이런';
}

// Only reviewed strings can span more than a syntactic noun pair. Use the
// surface inside the phrase, allowing inflection on its verb or final noun.
function fixedReading(text, tokens, singles, i, entries, fixed) {
  const start = singles[i].ranges[0][0];
  let prefix = tokens[i].surface.toLowerCase();
  if (singles[i].pos === 'verb') prefix = singles[i].word;
  let match;
  for (let j=i+1; j<singles.length && j<i+4; j++) {
    const t = singles[j], [a,b] = t.ranges[0];
    if (!/^[ \t]+$/.test(text.slice(singles[j-1].ranges[0][1],a))) break;
    const literal = prefix+' '+tokens[j].surface.toLowerCase();
    const word = t.pos === 'noun' && !fixed[literal] ? prefix+' '+t.word : literal;
    const pos = fixed[word];
    if (pos) match = {word,pos,ranges:[[start,b]],senses:entries[word+'|'+pos],size:j-i+1};
    prefix = literal;
  }
  return match;
}

export function markMeanings(text, tokens, singles, entries, names, fixed) {
  for (const [i, t] of tokens.entries()) {
    const item = singles[i];
    const [a,b] = t.ranges[0];
    if (item.senses.length) {
      const before = text.slice(0,a).trimEnd(), after = text.slice(b).trimStart();
      const sense = reading(t,before,after);
      const display = sense ? [sense] : dialogue(t,before,after,item.word);
      if (display) item.display = display;
      else if (personal(t,before,after,names) ||
          (t.deprel === 'discourse' && /^(?:like|well|so|right|yeah|okay|man|boy)$/i.test(t.surface)))
        item.lookupOnly = true;
    }
    if (fixed) {
      item.compound = fixedReading(text,tokens,singles,i,entries,fixed);
      if (item.compound) continue;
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
    const w = words[i], span = w.compound;
    if (span) {
      const size = span.size || 2;
      const parts = words.slice(i,i+size);
      const phrase = span.pos === 'phrase';
      if (parts.length === size && parts.at(-1).ranges[0][1] === span.ranges[0][1] &&
          !parts.some(p => rule(p) || p.lookupOnly) && (rule(span) || (phrase || options.noun) && parts.some(eligible))) {
        if (phrase ? options.auto && rule(span) !== 'hide' : eligible(span)) yield span;
        i += parts.length-1;
        continue;
      }
    }
    if (!w.senses.length || (w.lookupOnly && !rule(w)) || !eligible(w)) continue;
    yield w.display ? {...w, senses:w.display} : w;
  }
}
