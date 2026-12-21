// Display evidence only: keep the parser's groups and the original word buttons intact.
import {showMeaning} from './preferences.mjs';
import * as korean from './locales/ko.mjs';

export const lexemes = /[\p{L}\d]+(?:['’\-][\p{L}\d]+)*/gu;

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
const replyWords = new Set([
  'absolutely', 'certainly', 'definitely', 'exactly', 'precisely', 'indeed', 'seriously', 'obviously', 'surely',
  'perfect', 'brilliant', 'excellent', 'lovely', 'wonderful', 'fantastic', 'cool', 'awesome',
  'unbelievable', 'ridiculous', 'impossible', 'agreed', 'deal', 'done', 'terrific', 'fabulous',
]);

function dialogue(t, before, after, word, {context, replies}) {
  const w = t.surface.toLowerCase();
  const edge = !before || /[.!?:;—\]-]$/.test(before);
  const end = !after || /^[,.!?;:…]/.test(after);
  const address = end && (t.deprel === 'vocative' || /,$/.test(before) || edge);
  if (address && /^(?:dear|honey|sweetheart|darling|babe|sweetie|love|sugar|angel|baby)$/.test(w)) return context.dearAddress;
  if (address && /^(?:buddy|pal|mate|dude|bro|bud|champ|kiddo|sonny)$/.test(w)) return context.friendAddress;
  if (address && /^(?:folks|guys|ladies|gentlemen)$/.test(w)) return context.groupAddress[w];
  if (address && w === 'sir') return context.sirAddress;
  if (address && /^(?:madam|ma’am|ma'am)$/.test(w)) return context.madamAddress;
  if (end && (edge || /\b(?:oh|my|good|dear)$/i.test(before)) && /^(?:god|gosh|jesus|christ|heavens|goodness|lord)$/.test(w))
    return /^(?:god|jesus|christ|lord)$/.test(w) ? context.religiousExclamation : context.mildExclamation;
  if (edge && end && replyWords.has(w)) return [replies[w]];
  if (w === 'sick' && /^of\b/i.test(after)) return context.sickOf;
  if (w === 'positive' && /^(?:that|about)\b/i.test(after)) return context.positiveCertain;
  if (w === 'straight' && /\b(?:tell|give) (?:it to )?(?:me|us)$/i.test(before)) return context.tellStraight;
  if (w === 'clean' && /\b(?:come|came)$/i.test(before)) return context.comeClean;
  if (w === 'dead' && /^(?:sure|right|wrong|serious|quiet|silent|tired|set)\b/i.test(after)) return context.deadModifier;
  if (w === 'dear' && edge && /^[A-Z]/.test(after)) return context.dearLetter;
  if (w === 'bloody' && t.deprel === 'amod') return context.bloodyModifier;
  if (w === 'positive' && /\b(?:test|tested|testing)$/i.test(before)) return context.testPositive;
  if (w === 'late' && /\b(?:the|my|his|her|our|your|their)$/i.test(before) && /^[A-Z]/.test(after)) return context.deceased;
  if (t.pos === 'noun') {
    if (/^(?:lord|lady|sir|miss)$/.test(w) && /^[A-Z][a-z]/.test(after) && capital.test(t.surface))
      return context.titles[w];
    if (w === 'father' && t.upos === 'PROPN' && /^[A-Z]/.test(after)) return context.fatherTitle;
    if (w === 'crown' && /\bthe$/i.test(before)) return context.theCrown;
    if (w === 'cabinet' && capital.test(t.surface)) return context.cabinetOffice;
    if (w === 'party' && /\b(?:republican|democratic|labour|conservative|liberal|communist)$/i.test(before)) return context.politicalParty;
    if (w === 'subject' && /\b(?:loyal|royal)$/i.test(before)) return context.royalSubject;
    if (w === 'charge' && /^of\b/i.test(after) && /\bin$/i.test(before)) return context.inCharge;
    if (w === 'spell' && /\b(?:for|a short|a little)$/i.test(before)) return context.forASpell;
    if (w === 'folks' && /\b(?:my|his|her|your|our|their)$/i.test(before)) return context.familyFolks;
    if (/^(?:bucks|grand|quid|dimes)$/.test(w) && /\b(?:\d+|a|an|one|two|three|four|five|six|seven|eight|nine|ten|twenty|fifty|hundred|thousand|million|few|couple of)$/i.test(before))
      return context.money[w];
    if (word === 'charge' && /\b(?:drop|face|file|press|criminal|felony|murder|drug)$/i.test(before)) return context.criminalCharges;
    if (word === 'shot' && /^of (?:whiskey|whisky|vodka|tequila|rum)\b/i.test(after)) return context.drinkShot;
    if (word === 'joint' && /\b(?:roll|smoke|light|pass)(?: (?:a|the|that|another))?$/i.test(before)) return context.weedJoint;
    if (word === 'sentence' && /\b(?:prison|life|death|shorter|lighter|suspended)$/i.test(before)) return context.prisonSentence;
    if (w === 'cheers' && end) return context.cheersReply;
  }
  if (t.pos === 'verb') {
    if (word === 'charge' && /^(?:phone|battery|laptop)$/i.test(t.object)) return context.chargeDevice;
    if (word === 'charge' && /^(?:(?:him|her|them|us|me|you) )?with\b/i.test(after)) return context.chargeAccuse;
    if (word === 'charge' && /^(?:\$|\d|(?:me|you|them|us|him|her) (?:\$|\d|for\b))/i.test(after)) return context.chargeFee;
    if (word === 'hurt' && t.object) return context.hurtObject;
    if (word === 'serve' && /^(?:time|sentence|years?|months?)$/i.test(t.object)) return context.serveSentence;
    if (word === 'run' && /^(?:business|company|shop|store|place|show|bar|restaurant|operation)$/i.test(t.object)) return context.runBusiness;
    if (word === 'deal' && /^(?:drugs|dope|coke|weed)$/i.test(t.object)) return context.dealDrugs;
    if (word === 'move' && /^(?:money|cash|funds|assets)$/i.test(t.object)) return context.moveMoney;
    if (word === 'catch' && /^(?:bus|train|flight|plane)$/i.test(t.object)) return context.catchTransport;
    if (word === 'drop' && /^(?:charges|case|lawsuit|complaint)$/i.test(t.object)) return context.dropCharges;
    if (word === 'blow' && /^it$/i.test(t.object)) return context.blowIt;
    if (word === 'miss' && /^(?:train|bus|flight|opportunity|chance|point)$/i.test(t.object)) return context.missChance;
    if (word === 'shoot' && /^(?:scene|film|movie|video|picture|photo)$/i.test(t.object)) return context.shootFilm;
  }
}

function reading(t, before, after, context) {
  const w = t.surface.toLowerCase();
  const end = !after || /^[,.!?;:…]/.test(after);
  const edge = !before || /[.!?,:;—\]-]$/.test(before);
  if (end && (edge || /\boh$/i.test(before)) && /^(?:shit|damn|dammit|goddammit|fuck|crap|hell|bollocks|bullshit)$/.test(w))
    return /^(?:bollocks|bullshit)$/.test(w) ? context.swearNonsense : context.swearFrustration;
  if (/^(?:hell|heck|fuck)$/.test(w) && /\b(?:what|who|where|when|why|how) (?:in )?the$/i.test(before)) return context.questionIntensifier;
  if (/^(?:damn|damned|fucking|freaking|goddamn|bloody)$/.test(w)) {
    if (w !== 'bloody' && !end && /\b(?:the|this|that|these|those|my|your|his|her|our|their|a)$/i.test(before) && t.deprel !== 'advmod') return context.curseModifier;
    if (t.deprel === 'advmod' || /\b(?:so|too|pretty)$/i.test(before) && !end) return context.degreeIntensifier;
    if (t.deprel === 'amod' && w !== 'bloody') return context.curseModifier;
  }
  if (/\b(?:your|his|her|their)$/i.test(before) && capital.test(t.surface)) {
    if (w === 'majesty') return context.titleMajesty;
    if (w === 'highness' || w === 'grace') return context.titleGrace;
    if (w === 'honor' || w === 'honour') return context.titleJudge;
  }
  if (w === 'dear' && /\boh$/i.test(before) && end) return context.ohDear;
}

// Frequency alone also admits compositional pairs (e.g. chronic disease).
// For untranslated expressions require a lexical anchor, not just adjacency.
const anchor = /\b(?:arms?|backs?|blood|bones?|brains?|breath|brows?|butts?|chest|ears?|elbows?|eyes?|face|feet|fingers?|fists?|foot|guts?|hair|hands?|heads?|heart|heels?|hips?|knees?|legs?|lips?|mouth|neck|nerves?|nose|shoulders?|skin|stomach|teeth|throat|thumbs?|toes?|tongue|tooth|wrist|ass|balls?|beans?|belt|boat|book|box|bridge|bucket|cards?|cat|chair|clock|corner|door|fire|floor|glass|ice|knife|line|mask|nail|needle|page|paper|plate|pot|road|rope|shoe|stick|stone|table|towel|wall|water|wheel|window|hell|heck|damn|shit|fuck)\b/;

// Try literal readings first. Combine slots on the same path, e.g. gave her
// a piece of my mind. Never treat an arbitrary noun phrase as a wildcard.
const possessive = / (?:my|your|his|her|its|our|their|[a-z]+'s) /;
const pronoun = /^(\S+) (me|you|him|her|it|us|them) /;
const slot = /\b(?:someone|something|oneself|one's)\b/;
const article = / (?:another|one|some|any|this|that|my|your|his|her|its|our|their|the|an?) /;
function frameKeys(keys, phrase, verb) {
  const owned = phrase.replace(possessive," one's ");
  if (owned !== phrase) keys.push(owned, owned.replace(" one's "," someone's "));
  if (!verb) return;
  const frame = phrase.replace(pronoun, (_,v,p) => v+(p === 'it' ? ' something ' : ' someone '))
    .replace(/ (?:myself|yourself|himself|herself|itself|ourselves|yourselves|themselves)(?= |$)/,' oneself')
    .replace(/ the (?:fuck|heck|crap|shit)(?= (?:out|off|up|down|away|alone)\b)/,' the hell');
  if (frame !== phrase) {
    keys.push(frame);
    const combined = frame.replace(possessive," one's ");
    if (combined !== frame) keys.push(combined, combined.replace(" one's "," someone's "));
  }
  const det = frame.match(article)?.[0];
  if (det) {
    for (const d of [' a ',' an ',' the ']) if (d !== det) keys.push(frame.replace(article,d));
  }
}

// The parser may split don't, God's or ice-cream. Retain the original UTF-16
// offsets for lookup and manual rules, even when a spelling changes length.
function fixedReading(text, tokens, singles, i, entries, fixed, units, variants) {
  const first = singles[i], start = first.ranges[0][0];
  const verb = first.pos === 'verb' || tokens[i].upos === 'VERB';
  let prefix = '', rooted = '', match, count = 0, hyphen = false, insert;
  for (let j=i; j<singles.length; j++) {
    const t = singles[j], [a,b] = t.ranges[0];
    const gap = j === i ? '' : text.slice(singles[j-1].ranges[0][1],a);
    const part = tokens[j].surface.toLowerCase().replaceAll('’',"'");
    if (j > i && !gap) {
      if (!/^(?:n't|'s|'re|'ll|'ve|'m|'d)$/.test(part)) break;
      prefix += part;
      rooted += part;
    } else {
      if (++count > 7) break;
      if (j === i) {
        prefix = part;
        rooted = verb ? (first.word === part && variants?.verbs[part]) || first.word : part;
        if (first.pos !== 'noun' || !variants) continue;
        const word = variants.joined[part] || variants.joined[first.word] ||
          (part.endsWith('s') && variants.joined[part.slice(0,-1)]);
        if (word && fixed[word] === 'noun')
          match = {word,pos:'noun',ranges:[[a,b]],senses:entries[word+'|noun'],size:1};
        continue;
      }
      if (/^[-‐‑]$/.test(gap)) hyphen = true;
      else if (!/^[ \t]+$/.test(gap)) break;
      if (verb && !insert && (tokens[j].upos === 'ADV' && /ly$/.test(part) ||
          /^(?:right|straight|way|much|damn|freaking|fucking|bloody|all)$/.test(part)))
        insert = {at:rooted.length, length:part.length+1, token:j};
      prefix += ' '+part;
      rooted += ' '+part;
    }
    if (count < 2) continue;
    const keys = [prefix];
    if (rooted !== prefix) keys.push(rooted);
    if (t.pos === 'noun' && t.word !== part) keys.push(rooted.slice(0,-part.length)+t.word);
    if (t.pos === 'noun' && t.word === part && /[a-z]s$/.test(part)) {
      keys.push(rooted.slice(0,-1));
      if (part.endsWith('es')) keys.push(rooted.slice(0,-2));
    }
    const literal = keys.length;
    if (count >= 3 || verb) {
      for (let k=rooted === prefix ? 0 : 1; k<literal; k++) frameKeys(keys,keys[k],verb);
    }
    const contiguous = keys.length;
    if (insert && insert.token < j) {
      const {at,length} = insert;
      const short = rooted.slice(0,at)+rooted.slice(at+length);
      keys.push(short);
      frameKeys(keys,short,verb);
    }
    // Flexible determiners and adverb gaps require a reviewed expression.
    // A translated, shorter particle verb must not defeat a full idiom.
    const word = keys.find(k => fixed[k]) || keys.find(k => units?.[k] &&
      (k === prefix || k === rooted || units[k] === 'noun' || slot.test(k)));
    if (!word) continue;
    const pos = fixed[word] || units[word];
    if (pos === 'phrase' && !verb && /\b(?:someone|something|oneself)\b/.test(word)) continue;
    if (hyphen && pos !== 'noun') continue;
    if (pos === 'verb' && (!verb || !(anchor.test(word) || slot.test(word)))) continue;
    if (pos === 'noun' && verb && /^(?:in|out|through|off|up|on|over|down|back)$/.test(part)) continue;
    const senses = entries[word+'|'+pos] || [];
    if (pos === 'noun' && !fixed[word]) {
      if (t.pos !== 'noun') continue;
      // A free adjective before a product isn't necessarily a product name.
      if (!senses.length && tokens[i].upos === 'ADJ' && !tokens[i].modifiesNext) continue;
    }
    if (pos === 'name' && !(capital.test(tokens[i].surface) && capital.test(tokens[j].surface) &&
        (institution.test(tokens[j].surface) || tokens[i].upos === 'PROPN' && tokens[j].upos === 'PROPN'))) continue;
    // An untranslated extension is not a better reading of a translated prefix.
    if (!senses.length && match?.senses.length) continue;
    match = {word,pos,ranges:[[start,b]],senses,size:j-i+1};
    // A reviewed adverbial can be harder than all its words. Require the exact
    // spelling and a single reading, not a slot or an inflection guess.
    if (pos === 'phrase' && word === prefix && units?.[word] === 'adv' && senses.length === 1)
      match.adverbial = true;
    if (keys.indexOf(word) >= contiguous) {
      const n = insert.token;
      match.ranges = [[start,singles[n-1].ranges[0][1]],[singles[n+1].ranges[0][0],b]];
      match.insert = n-i;
    }
  }
  return match;
}

// A capitalized head may be parsed as a common noun even inside a place name.
const institution = /^(?:academy|association|agency|avenue|bank|bureau|center|centre|church|college|company|corporation|court|department|district|foundation|hospital|hotel|institute|lane|library|museum|office|park|plaza|police|road|school|square|station|street|university|valley)$/i;
function named(text, tokens, i) {
  const t = tokens[i];
  if (/^[A-Z]{2,6}$/.test(t.surface) && t.upos === 'PROPN' && /[a-z]/.test(text)) return true;
  if (!capital.test(t.surface) || title.test(t.surface)) return false;
  for (const j of [i-1,i+1]) {
    const other = tokens[j];
    if (!other || !capital.test(other.surface) || title.test(other.surface)) continue;
    const first = i < j ? t : other, last = i < j ? other : t;
    if (!/^[ \t]+$/.test(text.slice(first.ranges[0][1],last.ranges[0][0]))) continue;
    if (institution.test(last.surface) || first.upos === 'PROPN' && last.upos === 'PROPN' &&
        (first.namePart || last.deprel === 'flat')) return true;
  }
  return false;
}

// Extra caution for dictionary homographs in addresses, labels and vocal reactions.
// An ambiguous word in normal syntax is still a useful vocabulary target.
function uncertain(t, item, before, after, names) {
  const s = t.surface;
  if (item.reviewed) return false;
  const edge = !before || /[.!?,:;…—\]\-]$/.test(before);
  const end = !after || /^[,.!?;:…]/.test(after);
  if (edge && end && (item.interjection || /^(?:u+h+|u+m+|m+h*m*|h+m+|a+h+|o+h+|ha(?:ha)*|he(?:he)+|sh+h*|wow|whoa|oops|ow|huh|yep|nope)$/i.test(s))) return true;
  // In a repeated exclamation the literal noun is weak evidence (e.g. "Tut, tut!").
  if (item.pos !== 'noun') return false;
  if (edge && end && (/^!/.test(after) && before.match(/\b([a-z]+),$/i)?.[1].toLowerCase() === s.toLowerCase() ||
      after.match(/^,\s*([a-z]+)!/i)?.[1].toLowerCase() === s.toLowerCase())) return true;
  if (!capital.test(s) || title.test(s)) return false;
  const prior = before.match(/\b([A-Z][a-z]+)\.?$/)?.[1];
  if (prior && title.test(prior)) return true;
  if (/\b(?:the|a|an|my|our|his|her|your|their|this|that)$/i.test(before)) return false;
  if (t.namePart && (prior || capital.test(after))) return true;
  return names.has(s.toLowerCase()) && (t.deprel === 'vocative' || !!prior && names.has(prior.toLowerCase()) ||
    capital.test(after) && names.has(after.match(/^[a-z]+/i)[0].toLowerCase()));
}

// Speaker labels and short sound directions are caption metadata, not dialogue.
// Keep their offsets, underlines and lookup targets, including whole phrases.
const caption = /(?:^|[-‐‑–—])[ \t]*[A-Z][A-Z0-9 .'’\-]*:(?=\s|$)|\((?:[A-Z][a-z]+ )?[a-z]+(?:[ \t]+[a-z]+){0,4}\)/gm;
const nameRun = /(?<=[a-z] )([A-Z][a-z]+)(?:[ \t]+[A-Z][a-z]+)+\b/g;

export function markMeanings(text, tokens, singles, entries, names, fixed, units, groups=[], variants, copy=korean) {
  for (const m of text.matchAll(caption)) {
    const end = m.index + m[0].length;
    for (const items of [singles, groups]) for (const w of items) {
      if (m.index <= w.ranges[0][0] && w.ranges.at(-1)[1] <= end) w.lookupOnly = true;
    }
  }
  // Even NOUN/ADJ can be part of a name. Require mid-sentence title case,
  // spare forms of address and allow a known whole reading to win.
  for (const m of text.matchAll(nameRun)) {
    if (title.test(m[1])) continue;
    const first = tokens.findIndex(t => t.ranges[0][0] === m.index);
    if (first < 0 || tokens[first].deprel === 'nmod:desc') continue;
    const end = m.index + m[0].length;
    for (let i=first; i<singles.length && singles[i].ranges[0][1]<=end; i++) singles[i].uncertain = true;
  }
  // Underlines can be off. Protect only the attested lexical parts, never a
  // skipped object, ordinary verb + preposition or a compositional predicate.
  for (const g of groups) {
    if (g.family !== 'idiom' && !(g.family === 'pair' && g.pos === 'noun')) continue;
    if (!['verb','noun','phrase'].includes(g.pos)) continue;
    if (g.ranges.length === 1 && !anchor.test(g.word) && !g.senses?.length && g.pos !== 'phrase') continue;
    const parts = singles.filter(w => g.ranges.some(([a,b]) => a <= w.ranges[0][0] && b >= w.ranges[0][1]));
    if (g.pos === 'verb' && !parts.some(w => w.pos === 'noun')) continue;
    for (const part of parts) part.unitPart = true;
  }
  for (const [i, t] of tokens.entries()) {
    const item = singles[i];
    const [a,b] = t.ranges[0];
    if (item.senses.length) {
      const before = text.slice(0,a).trimEnd(), after = text.slice(b).trimStart();
      const sense = reading(t,before,after,copy.context);
      const display = sense ? [sense] : dialogue(t,before,after,item.word,copy);
      if (display) item.display = display;
      else if (personal(t,before,after,names) || named(text,tokens,i) ||
          (t.deprel === 'discourse' && /^(?:like|well|so|right|yeah|okay|man|boy)$/i.test(t.surface)))
        item.lookupOnly = true;
      else if (uncertain(t,item,before,after,names)) item.uncertain = true;
      // A lexical unit without a gloss can leave a raw token reading behind.
      // Keep separately identified targets and contextual readings unchanged.
      if (t.lexical === false && !item.display) item.extra = groups.some(g =>
        g.family === 'idiom' && !g.senses?.length &&
        (g.pos === 'noun' || g.pos === 'adj' || (g.pos === 'verb' && item.unitPart && !slot.test(g.word))) &&
        g.ranges.some(([x,y]) => x <= a && b <= y && (x < a || b < y)));
    }
    if (fixed) {
      item.compound = fixedReading(text,tokens,singles,i,entries,fixed,units,variants);
      if (item.compound) {
        const span = item.compound, end = span.ranges.at(-1)[1];
        // Keep the boundary, but do not consume a nested reading or an enabled
        // particle verb when there is no replacement to display.
        if (!span.senses.length) {
          for (let k=0; k<span.size; k++) if (k !== span.insert) singles[i+k].unitPart = true;
          continue;
        }
        for (const g of groups) {
          if (span.pos !== 'phrase' || g.ranges[0][0] < a || g.ranges.at(-1)[1] > end) continue;
          if (g.ranges[0][0] > a || g.ranges.at(-1)[1] < end || g.ranges.length > 1 && !span.insert) {
            g.insideUnit = true;
            // Common words can still form an enabled phrasal verb. Inherit its
            // eligibility for the reviewed whole, not for any single word.
            if (g.family === 'phrasal' && g.senses?.length) span.phrasal = g;
          }
        }
        continue;
      }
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
    if (span?.senses.length) {
      const size = span.size || 2;
      const parts = words.slice(i,i+size);
      const phrase = span.pos === 'phrase';
      if (parts.length === size && parts.at(-1).ranges[0][1] === span.ranges.at(-1)[1] && !parts.some(rule)) {
        if (!parts.some(p => p.lookupOnly) &&
            (rule(span) || parts.some(eligible) ||
              (span.phrasal ? eligible(span.phrasal) : span.adverbial && options.adv)) &&
            (phrase ? options.auto && rule(span) !== 'hide' : eligible(span))) {
          // A closed spelling is still one word for selection, level and lookup.
          yield size === 1 ? {...w,senses:span.senses} : span;
        }
        const extra = parts[span.insert];
        if (extra?.senses.length && !extra.lookupOnly && !extra.uncertain && (options.extraMeanings || rule(extra)) && eligible(extra))
          yield extra.display ? {...extra,senses:extra.display} : extra;
        i += parts.length-1;
        continue;
      }
    }
    const literal = w.unitPart && !w.reviewed && !w.display;
    if (!w.senses.length || w.manualOnly || ((w.lookupOnly || w.uncertain || literal || w.extra && !options.extraMeanings) && !rule(w)) || !eligible(w)) continue;
    yield w.display ? {...w, senses:w.display} : w;
  }
}
