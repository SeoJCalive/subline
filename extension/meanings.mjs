// Collect candidate spans during analysis. Resolve overlaps once per settings snapshot.
import {everyday, separator, showMeaning} from './preferences.mjs';
import {ambiguous, bodily} from './phrasal.mjs';

export const lexemes = /[\p{L}\d]+(?:['’][\p{L}\d]+)*/gu;
export const hyphenated = /[\p{L}\d]+(?:['’\-][\p{L}\d]+)*/gu;

// What the grammar of an expression lets stand in it: a particle that moves, an open place for more words, or nothing.
// A noun with its own reading is one lexical word even when it is also a frequent pair.
export function frame(dictionary, word, pos, senses) {
  if (pos === 'noun' && senses.length) return 'fixed';
  const [head,tail] = word.split(' ');
  const entries = dictionary?.heads.get(head)?.get(tail)?.filter(e => e.lemma === word) || [];
  const listed = (entries.find(e => e.pos === pos) || entries[0])?.frame || 'fixed';
  if (listed.startsWith('particle')) return 'particle';
  return listed === 'fixed' || listed === 'verb' ? 'fixed' : 'open';
}

// Which setting an expression follows. The dictionary tells by its meaning, whatever preposition comes after it.
export function family(dictionary, word, frame) {
  const words = word.split(' ');
  while (words.length > 2 && !dictionary?.families?.has(words.join(' ')) && complement.test(words.at(-1))) words.pop();
  return dictionary?.families?.get(words.join(' ')) || (frame === 'particle' ? 'phrasal' : 'idiom');
}

const title = /^(?:mr|mrs|ms|miss|sir|madam|lady|lord|king|queen|prince|princess|duke|duchess|saint|father|mother|uncle|aunt|cousin|papa|dr|doc|doctor|nurse|professor|judge|officer|captain|general|president|mayor|minister|chief|detective|sergeant|colonel|major|reverend|majesty|highness)$/i;
export const capital = /^[A-Z][a-z]/;

// Every sentence begins with a capital. Inside one, or on a proper noun, it marks a name: Byers is no plural of byer.
const midway = /[a-z\d,;]['"’”]?\s+["“‘]?$/;
export const nameCue = (t, text) => capital.test(t.surface) &&
  (t.upos === 'PROPN' || midway.test(text.slice(0,t.ranges[0][0])) || /\b(?:Mr|Mrs|Ms|Dr)\.\s+$/.test(text.slice(0,t.ranges[0][0])));

// A quotation and a line of a song begin with one as well.
const inside = /[a-z\d,;]['"’”]?[ \t]+$/;

function personal(t, text, before, after, names) {
  if (!capital.test(t.surface) || title.test(t.surface) || /^(?:God|Jesus|Christ|Heaven)$/.test(t.surface)) return false;
  // Dr. Strange, whatever the parser takes strange for, but not General Election.
  const prior = before.match(/([a-z]+)\.?$/i)?.[1], named = names.has(t.surface.toLowerCase());
  if (t.upos !== 'PROPN' && prior && capital.test(prior) && title.test(prior) && !/^(?:General|Major)$/.test(prior) && !t.actor &&
    (!before.endsWith('.') || /^(?:Mr|Mrs|Ms|Dr)$/.test(prior))) return true;
  const listed = /\b(?:the|a|an|my|our|his|her|your|their|this|that)$/i.test(before);
  // Ask Chase. Where is Clay? A bare noun is written small there, unless the dictionary knows it by its capital,
  // it is an office, or it describes the next word: on Earth, thanks, Chef, a Coke can, Step 3.
  if (t.upos !== 'PROPN' && named && !listed && !t.actor && !t.proper && !t.determined && !t.named && !t.object && !institution.test(t.surface) &&
      !(t.upos === 'ADJ' && t.deprel === 'amod') && !/^(?:ADV|ADP|DET|PRON|SCONJ|CCONJ|NUM)$/.test(t.upos) && !/s$/.test(t.surface) &&
      !(t.modifiesNext && /^[a-z]/.test(after)) && !/^\d/.test(after) && inside.test(text.slice(0,t.ranges[0][0]))) return true;
  // Faith, come here.
  if (t.upos === 'NOUN' && t.deprel === 'nsubj' && !before && after.startsWith(',') && named && !t.actor && !t.proper) return true;
  // My son, Hop. The parser often takes who is addressed or introduced there for a noun or a verb.
  if (t.upos !== 'PROPN') return /[a-z],$/i.test(before) && /^(?:[.!?…]|$)/.test(after) && !t.actor &&
    (t.upos === 'VERB' || t.upos === 'NOUN' && named);
  // Do not interpret an ordinary capitalized noun after a determiner as a name.
  if (prior && title.test(prior)) return true;
  if (listed) return false;
  if (t.deprel === 'flat' || t.namePart) return true;
  if (!named || t.proper) return false;
  return t.deprel === 'vocative' || /(?:,|\bhey|\bhi)$/i.test(before) ||
    (!before && /^(?:[,!?]|$)/.test(after)) || /[a-z]$/i.test(before);
}

// Frequency alone also admits compositional pairs (e.g. chronic disease).
// For untranslated expressions require a lexical anchor, not just adjacency.
const anchor = /\b(?:arms?|backs?|blood|bones?|brains?|breath|brows?|butts?|chest|ears?|elbows?|eyes?|face|feet|fingers?|fists?|foot|guts?|hair|hands?|heads?|heart|heels?|hips?|knees?|legs?|lips?|mouth|neck|nerves?|nose|shoulders?|skin|stomach|teeth|throat|thumbs?|toes?|tongue|tooth|wrist|ass|balls?|beans?|belt|boat|book|box|bridge|bucket|cards?|cat|chair|clock|corner|door|fire|floor|glass|ice|knife|line|mask|nail|needle|page|paper|plate|pot|road|rope|shoe|stick|stone|table|towel|wall|water|wheel|window|hell|heck|damn|shit|fuck)\b/;

// The dictionary lists some verb idioms with no literal sense at all (hit a lick): no reading of their
// words can mislead, whatever the nouns are.
function idiomatic(dictionary, word) {
  const [head,tail] = word.split(' ');
  return !!dictionary?.heads.get(head)?.get(tail)?.some(e => e.frame === 'verb' && !e.literal && e.lemma.toLowerCase() === word);
}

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
  // Took another chance is take a chance, but got a picture isn't get the picture.
  const det = frame.match(article)?.[0];
  if (det) {
    for (const d of /^ (?:another|one|some|any|an?) $/.test(det) ? [' a ',' an '] : [' a ',' an ',' the ']) if (d !== det) keys.push(frame.replace(article,d));
  }
}

// The best man for the job is no groom's man.
const ranked = (text, t, end) => /^best\s+m[ae]n$/i.test(text.slice(t.ranges[0][0],end)) && /^\s+(?:for|to|in|i|you|we|he|she|they|who|that)\b/i.test(text.slice(end));

// A dictionary phrase stands for one constituent. Reject the same words when the parse
// shows them as pieces of a larger clause: "that's all right", "you know how I hate it".
function constituent(text, tokens, from, to, nominal) {
  const span = tokens.slice(from,to+1), last = span.at(-1);
  if (ranked(text,span[0],last.ranges[0][1])) return false;
  const after = /^\s*(?:$|[.,!?…:;—–\-\])"”])/.test(text.slice(last.ranges[0][1]));
  if (after && /(?:^|[.,!?…:;—–\-\]("“])\s*$/.test(text.slice(0,span[0].ranges[0][0]))) return true;
  // A function word may open a slot for an object that still belongs to the phrase.
  const outer = span.filter(t => !span.includes(t.parent) &&
    !(/^(?:case|mark|cc|det)$/.test(t.deprel) && t.parent && span.includes(t.parent.parent)));
  // As if, might as well and what the hell attach word by word instead.
  if (outer.length > 1 && !(nominal && outer.every(t => /^(?:amod|compound)$/.test(t.deprel))) && !span.some(t => t.deprel === 'cc') && !interrogative.test(span[0].surface) &&
      (outer.length < span.length && outer.some(t => t.parent !== outer[0].parent) ||
      !outer.every(t => /^(?:case|mark|fixed|advmod|det|aux)$/.test(t.deprel)) &&
      !outer.every(t => t.deprel === 'discourse'))) return false;
  const root = outer[0];
  // More or less in front of an adjective is a degree word of its own (any more exciting), not the end of a phrase.
  if (/^(?:more|less)$/i.test(last.surface) && last.parent && /^(?:ADJ|ADV)$/.test(last.parent.upos) &&
      !span.includes(last.parent) && last.parent.ranges[0][0] > last.ranges[0][0]) return false;
  const own = (deprel, parent) => span.some(t => t.parent === parent && deprel.test(t.deprel));
  // Tell me you got it from him, and so long as you play.
  if (root && /^(?:acl|ccomp)/.test(root.deprel) && own(/^nsubj/,root)) return false;
  const ahead = text.slice(last.ranges[0][1]);
  if (/^(?:as|so)$/i.test(span[0].surface) && !/^as$/i.test(last.surface) && /^\s*as\b/i.test(ahead) ||
      /^(?:more|less)$/i.test(last.surface) && /^\s*than\b/i.test(ahead)) return false;
  return !tokens.some(t => {
    const head = t.parent;
    if (span.includes(t) || !span.includes(head)) return false;
    // The kind of person, a good day to die: an ordinary noun, unless the entry is one.
    if (head === root && root.upos === 'NOUN' && !nominal && /^(?:det|nmod:poss)$/.test(t.deprel)) return true;
    // Where the hell have you been? The parser takes hell for a subject of its own.
    if (/^(?:aux|mark)$/.test(t.deprel)) return !interrogative.test(span[0].surface) && own(/^nsubj/,head);
    if (after) return false;
    if (/^(?:nsubj|cop)/.test(t.deprel)) return head === last && interrogative.test(last.surface);
    if (/^(?:obj|iobj|ccomp|xcomp)$/.test(t.deprel) && (own(/^nsubj/,head) || span[0].upos === 'INTJ')) return true;
    // Make it our home fills a slot that make it doesn't have.
    return t.deprel === 'xcomp' && span.some(o => o.parent === head && o.deprel === 'obj' && o.upos === 'PRON');
  });
}
const interrogative = /^(?:what|who|whom|which|where|when|why|how)$/i;

// Come on! and Break a leg! are things to say: they take no subject, auxiliary or inflection.
// Boys, come on! calls them, for one comma never parts a subject from its verb, and in Come on, we have to go they do something else.
// Everybody come on! calls them too, for otherwise everybody comes on.
export const spoken = (word, t, tokens, text) => t.surface.toLowerCase() === word.split(' ')[0] &&
  !tokens.some(c => c.parent === t && /^(?:nsubj|aux|mark)/.test(c.deprel) && c.ranges[0][0] < t.ranges[0][0] &&
    !(c.deprel === 'nsubj' && (/^[^,]*,[^,]*$/.test(text.slice(c.ranges[0][1],t.ranges[0][0])) || /^every(?:one|body)$/i.test(c.surface) && !/^[xc]comp$/.test(t.deprel))));
// A verb phrase glossed as an utterance, not as a verb or a modifier, is one of those. He broke a leg isn't,
// and I'll take it easy needs the gloss of a verb.
function phrasing(word, entries, t, tokens, {predicate, modifier}, inflected, text) {
  const senses = entries[word+'|phrase'] || [];
  // He's all hopped up is a state, but He hopped up on the table did something.
  if (t.upos === 'VERB' && new RegExp(modifier).test(senses[0]) && tokens.some(c => c.parent === t && c.deprel === 'nsubj') &&
      !tokens.some(c => c.parent === t && /^aux/.test(c.deprel) && !/^(?:have|has|had|['’]ve)$/i.test(c.surface))) return entries[word+'|verb'] || [];
  if (t.upos !== 'VERB' || new RegExp(predicate+'|'+modifier).test(senses[0]) || !inflected && spoken(word,t,tokens,text)) return senses;
  return [...new Set([...entries[word+'|verb'] || [],...senses])].filter(sense => new RegExp(predicate).test(sense));
}

// Some expressions are several in one spelling: All right, let's go. Let's go, all right? She did it, all right.
// Where one stands tells them apart: said by itself, asked for consent, stressing a statement, or part of a clause.
function useOf(g, text, tokens, singles, uses, cooked) {
  const [a] = g.ranges[0], b = g.ranges.at(-1)[1], before = text.slice(0,a).trimEnd(), after = text.slice(b);
  const within = (from, to) => tokens.filter(t => t.ranges[0][0] >= from && t.ranges[0][0] < to);
  const span = within(a,b), previous = within(0,a).at(-1);
  const joined = /[\p{L}\p{N}]['’]?$/u.test(before) && !/^(?:INTJ|CCONJ)$/.test(previous?.upos) && !before.toLowerCase().endsWith(g.word);
  if (joined || /^\s+(?:with|by|if)\b/i.test(after) || tokens.some(t => t.deprel === 'cop' && span.includes(t.parent))) {
    // I like it well done says how it should be made.
    const verb = span.at(-1).parent;
    return uses.cooked && (singles.some(w => w.pos === 'noun' && w.senses.slice(0,2).some(s => cooked.test(s))) ||
      verb && within(0,a).some(t => t.deprel === 'obj' && t.parent === verb)) ? 'cooked' : 'part';
  }
  // Nothing but an address may come before the question mark: All right, Mom? but not All right, what now?
  const question = after.match(/^[^.!?…]*\?/);
  if (question && !/\n\s*[-‐–—]/.test(question[0]) && within(b,b+question[0].length).every(t =>
    t.deprel === 'vocative' || /^(?:INTJ|PROPN)$/.test(t.upos) || /^(?:you|guys|every(?:one|body))$/i.test(t.surface))) return 'asked';
  if (uses.stressed && /[,–—-]$/.test(before) && /^[.!](?!\.)/.test(after)) {
    // After an order, or I'm coming, all right! it is still a reply.
    const edge = [...before.matchAll(/[.!?…\])]|(?:^|\n)\s*[-‐–—]/g)].at(-1);
    const subject = within(edge ? edge.index+edge[0].length : 0,a).find(t => /^nsubj/.test(t.deprel));
    if (subject && !(/^(?:I|we)$/i.test(subject.surface) && after.startsWith('!'))) return 'stressed';
  }
  return 'said';
}

// An expression may keep the sense of a part (close the door) or replace it (make fun of). The part keeps
// its sense only if the expression's own gloss still says it. A reading taken from context has to match in full.
function keeps({senses, focus}, expression, {predicate, light, noun}) {
  const verb = new RegExp(predicate), whole = expression.senses.slice(0,expression.focus);
  const says = (gloss, sense) => {
    if (sense.includes(' ')) return gloss.includes(sense);
    const stem = sense.replace(verb,''), words = gloss.split(' ');
    // One syllable is a word only on its own or with a particle (문을, not 문제).
    if (stem === sense && sense.length === 1) return words.some(w => new RegExp('^'+sense+noun).test(w));
    return words.some(w => w.endsWith(sense) || stem.length > 1 && w.startsWith(stem));
  };
  return !!focus && whole.includes(senses[0]) || senses.slice(focus).some(sense => !light.includes(sense) && whole.some(gloss => says(gloss,sense)));
}

// She was cutting board after board: whoever is named before be does something, and is no cutting board.
const progressive = /(?:\b(?:i|you|he|she|we|they|who)(?:['’](?:m|re|s)|\s+(?:am|are|is|was|were)(?:n['’]t)?)|\b(?:am|are|is|was|were)(?:n['’]t)?\s+(?:i|you|he|she|we|they)|\bbeen)(?:\s+(?:not|just|still|already|\w+ly))*\s+$/i;
export const doing = (text, t) => /ing$/i.test(t.surface) && progressive.test(text.slice(0,t.ranges[0][0]));

// The parser may split don't, God's or ice-cream. Retain the original UTF-16
// offsets for lookup and manual rules, even when a spelling changes length.
function fixedReading(text, tokens, singles, i, entries, fixed, units, variants, groups, dictionary, gloss) {
  const first = singles[i], start = first.ranges[0][0];
  const verb = first.pos === 'verb' || tokens[i].upos === 'VERB', named = (key, pos) => pos === 'noun' && variants?.closed?.[key] || key;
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
        // I'm all ears is be all ears.
        rooted = verb ? (first.word === part && variants?.verbs[part]) || first.word : tokens[j].upos === 'AUX' && /^(?:'m|'re|'s|am|is|are|was|were|been)$/.test(part) ? 'be' : part;
        if (first.pos !== 'noun' || !variants) continue;
        const word = variants.joined[part] || variants.joined[first.word] ||
          (part.endsWith('s') && variants.joined[part.slice(0,-1)]);
        // Diningrooms is a spelling of one headword, not an expression.
        if (word && fixed[word] === 'noun') Object.assign(first,{word,senses:entries[word+'|noun']});
        continue;
      }
      if (/^[-‐‑]$/.test(gap)) hyphen = true;
      // "Oh, dear" and "Oh dear" are one interjection.
      else if (!/^[ \t]+$/.test(gap) && !(tokens[j-1].cut && /^['’][ \t]+$/.test(gap)) && !(tokens[j].cut && /^[ \t]+['’‘]$/.test(gap)) &&
        !((tokens[j-1].upos === 'INTJ' || /^please$/i.test(tokens[j].surface)) && /^,[ \t]+$/.test(gap))) break;
      if (verb && !insert && (tokens[j].upos === 'ADV' && /ly$/.test(part) ||
          /^(?:right|straight|way|much|damn|freaking|fucking|bloody|all)$/.test(part)))
        insert = {at:rooted.length, length:part.length+1, token:j};
      prefix += ' '+part;
      rooted += ' '+part;
    }
    if (count < 2) continue;
    const keys = [prefix];
    if (rooted !== prefix) keys.push(rooted);
    // I've got your back is having it.
    if (/^got (?:my|your|his|her|its|our|their) /.test(prefix)) keys.push('have'+prefix.slice(3));
    if (t.pos === 'noun' && t.word !== part) keys.push(rooted.slice(0,-part.length)+t.word);
    if (t.pos === 'noun' && t.word === part && /[a-z]s$/.test(part)) {
      keys.push(rooted.slice(0,-1));
      if (part.endsWith('es')) keys.push(rooted.slice(0,-2));
    }
    // Retain exact dictionary prefixes even if the parser prefers a longer
    // construction or the particle is too ambiguous for automatic marking.
    for (const key of keys) {
      const pos = fixed[key] && !(fixed[key] === 'noun' && verb) ? fixed[key]
        : entries[key+'|verb'] ? 'verb' : entries[key+'|noun'] ? 'noun' : 'phrase';
      const word = named(key,pos), senses = entries[word+'|'+pos];
      if (!senses || count === 2 && t.pos !== 'noun' && tokens[j].literal || groups.some(g => g.word === word && g.ranges[0][0] === start && g.ranges.at(-1)[1] === b)) continue;
      const shape = frame(dictionary,key,pos,senses);
      groups.push({word,pos,senses,ranges:[[start,b]],registeredOnly:true,adjacent:true,frame:shape,family:family(dictionary,word,shape)});
    }
    const literal = keys.length;
    if (count >= 3 || verb) {
      for (let k=rooted === prefix ? 0 : 1; k<literal; k++) frameKeys(keys,keys[k],verb);
    }
    // Take the piss is an entry of its own, not take a piss with another article.
    const [head,tail] = rooted.split(' ');
    if (dictionary?.heads.get(head)?.get(tail)?.some(e => e.lemma === rooted)) keys.length = literal;
    const contiguous = keys.length;
    // He ran right away is no run away.
    if (insert && insert.token < j && !fixed[rooted.slice(insert.at+1)]) {
      const {at,length} = insert;
      const short = rooted.slice(0,at)+rooted.slice(at+length);
      keys.push(short);
      frameKeys(keys,short,verb);
    }
    // Flexible determiners and adverb gaps require a reviewed expression.
    // A translated, shorter particle verb must not defeat a full idiom.
    const meaning = k => fixed[k] === 'phrase' ? phrasing(k,entries,tokens[i],tokens,gloss,k !== prefix,text) : entries[named(k,fixed[k])+'|'+(fixed[k] || units[k])] || [];
    const usable = k => fixed[k] && (fixed[k] !== 'phrase' || meaning(k).length);
    const word = keys.find(usable) || keys.find(k => !fixed[k] && units?.[k] &&
      (k === prefix || k === rooted || units[k] === 'noun' || slot.test(k)));
    if (!word) continue;
    const pos = fixed[word] || units[word];
    if (pos === 'phrase' && !verb && /\b(?:someone|something|oneself)\b/.test(word)) continue;
    if (hyphen && pos !== 'noun') continue;
    if (pos === 'verb' && (!verb || !(meaning(word).length || anchor.test(word) || slot.test(word) || idiomatic(dictionary,word)))) continue;
    if (pos === 'noun' && (verb && /^(?:in|out|through|off|up|on|over|down|back)$/.test(part) || doing(text,tokens[i]))) continue;
    const senses = meaning(word);
    if (pos === 'noun' && !fixed[word]) {
      if (t.pos !== 'noun') continue;
      // A free adjective before a product isn't necessarily a product name.
      if (!senses.length && tokens[i].upos === 'ADJ' && !tokens[i].modifiesNext) continue;
    }
    if (pos === 'name' && !(capital.test(tokens[i].surface) && capital.test(tokens[j].surface) &&
        (institution.test(tokens[j].surface) || tokens[i].upos === 'PROPN' && tokens[j].upos === 'PROPN'))) continue;
    if (!constituent(text,tokens,i,j,entries[named(word,'noun')+'|noun'])) continue;
    // An untranslated extension is not a better reading of a translated prefix.
    if (!senses.length && match?.senses.length) continue;
    match = {word:named(word,pos),pos,ranges:[[start,b]],senses,size:j-i+1};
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
const caption = /(?:^|[-‐‑–—])[ \t]*[A-Z][A-Z0-9 .'’\-]*:(?=\s|$)|\([^()\r\n.!?]{1,40}\)/gm;
const nameRun = /(?<=[a-z] )([A-Z][a-z]+)(?:[ \t]+[A-Z][a-z]+)+\b/g;

// After a hyphen these are suffixes, not words: Nut-proof is not nut and evidence.
const combining = /(?<=[\p{L}\d]-)(?:proof|wise|free|like|style|esque|ish|based|sized)(?![\p{L}\d'’-])/giu;

// Collect every candidate expression and note which readings it makes unsafe.
export function markMeanings(text, tokens, singles, entries, names, fixed, units, groups=[], variants, dictionary, {gloss, objectKinds, expressionUses}) {
  for (const m of text.matchAll(combining)) {
    for (const w of singles) if (w.ranges[0][0] === m.index) w.lookupOnly = true;
  }
  // Blue-eyed is having blue eyes. Where the piece is a verb too (double-edged, hard-boiled), offer both on lookup.
  for (const [i,t] of tokens.entries()) {
    const w = singles[i], before = tokens[i-1], s = t.surface.toLowerCase();
    if (!s.endsWith('ed') || !/^(?:ADJ|NUM)$/.test(before?.upos) || text.slice(before.ranges[0][1],t.ranges[0][0]) !== '-') continue;
    const word = [w.word,s.slice(0,-2),s.slice(0,-3),s.slice(0,-1)].find(k => entries[k+'|noun']);
    if (!word || w.senses.length && word !== w.word) continue;
    const [first,...rest] = entries[word+'|noun'];
    Object.assign(w,w.senses.length ? {mixed:true,uncertain:true,senses:[first,...w.senses,...rest]} : {word,pos:'noun',senses:[first,...rest]});
  }
  for (let i=groups.length-1; i>=0; i--) {
    const g = groups[i], verb = tokens.find(t => t.ranges[0][0] === g.ranges[0][0]);
    if (verb && (g.pos === 'noun' ? doing(text,verb) : fixed?.[g.word] === 'phrase' && g.pos === 'phrase' && !g.said &&
        !(g.senses = phrasing(g.word,entries,verb,tokens,gloss,false,text)).length)) groups.splice(i,1);
  }
  for (const m of text.matchAll(caption)) {
    const end = m.index + m[0].length;
    for (const items of [singles, groups]) for (const w of items) {
      if (m.index <= w.ranges[0][0] && w.ranges.at(-1)[1] <= end) w.lookupOnly = true;
    }
  }
  // A big fish that is caught and a piece of cake that is eaten are just that.
  const handling = new RegExp(objectKinds.handling), movement = new RegExp(objectKinds.movement);
  function handled(i, size) {
    const span = tokens.slice(i,i+size), host = singles[tokens.indexOf(span.find(t => !span.includes(t.parent))?.parent)];
    return host?.pos === 'verb' && host.senses.slice(0,2).some(s => handling.test(s));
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
  for (const [i, t] of tokens.entries()) {
    const item = singles[i], aside = item.lookupOnly;
    // The pipeline may still offer other parts of speech for it on lookup.
    item.bare = item.pos === 'verb' && !item.senses.length;
    const [a,b] = t.ranges[0];
    if (item.senses.length) {
      const before = text.slice(0,a).trimEnd(), after = text.slice(b).trimStart();
      const key = t.surface.toLowerCase(), person = !item.focus && personal(t,text,before,after,names);
      // Mr. Burns is no burn, and an ordinary noun is not plural in front of the one it describes: the Snares penguins.
      if (item.word !== key && (person && t.deprel === 'flat' ||
          capital.test(t.surface) && title.test(before.match(/([a-z]+)\.?$/i)?.[1]) ||
          t.deprel === 'compound' && /s$/.test(key) && nameCue(t,text) && /^[a-z]/.test(after) && !/\bof the$/.test(before)))
        Object.assign(item,{word:key,senses:[],named:true});
      else if (person || !item.focus && (named(text,tokens,i) ||
          (t.deprel === 'discourse' && /^(?:like|well|so|right|yeah|okay|man|boy)$/i.test(t.surface))))
        item.lookupOnly = true;
      else if (uncertain(t,item,before,after,names)) item.uncertain = true;
    }
    let span = fixed && fixedReading(text,tokens,singles,i,entries,fixed,units,variants,groups,dictionary,gloss);
    if (!span && t.modifiesNext && /^[ \t]+$/.test(text.slice(b,singles[i+1].ranges[0][0])) && !doing(text,t) && !ranked(text,t,singles[i+1].ranges[0][1])) {
      // A dining table is listed as such: dining is neither the headword dine nor a verb here.
      const next = singles[i+1], word = [t.surface.toLowerCase(),item.word].flatMap(w =>
        [next.word,tokens[i+1].surface.toLowerCase()].map(noun => variants?.closed?.[w+' '+noun] || w+' '+noun)).find(w => entries[w+'|noun']);
      if (word) span = {word,pos:'noun',senses:entries[word+'|noun'],ranges:[[a,next.ranges[0][1]]],size:2};
    }
    if (!span) continue;
    if (fixed?.[span.word] === 'phrase' && entries[span.word+'|noun'] && handled(i,span.size)) {
      const same = groups.findIndex(g => !g.adjacent && g.word === span.word && g.ranges[0][0] === a);
      if (same >= 0) groups.splice(same,1);
      continue;
    }
    if (!span.senses.length) {
      for (let k=0; k<span.size; k++) if (k !== span.insert) Object.assign(singles[i+k],{unitPart:true,plain:span.pos === 'noun' && span.size === 2});
      continue;
    }
    const end = span.ranges.at(-1)[1];
    const same = groups.find(g => !g.adjacent && g.ranges[0][0] === a && g.ranges.at(-1)[1] === end && g.word === span.word);
    if (span.insert) singles[i+span.insert].extra = true;
    // Reed on its own may be a name, but a reed warbler is not.
    if (aside) span.lookupOnly = true;
    span.frame = frame(dictionary,span.word,span.pos,span.senses);
    span.family = family(dictionary,span.word,span.frame);
    // Pay attention to is pay attention with a complement marker.
    const longer = groups.find(g => g.frame === 'open' && !g.senses.length && g.ranges[0][0] === a &&
      g.word.startsWith(span.word+' ') && complement.test(g.word.slice(span.word.length+1)));
    if (longer) longer.senses = span.senses;
    else if (!same) groups.push(span);
    else if (!same.senses.length) Object.assign(same,{senses:span.senses,pos:span.pos,frame:span.frame,family:span.family});
  }
  const cooked = new RegExp(objectKinds.cooked);
  for (const g of groups) {
    const uses = expressionUses[g.word];
    if (uses) {
      const senses = uses[useOf(g,text,tokens,singles,uses,cooked)];
      Object.assign(g,{senses:[...new Set([...senses,...g.senses])],focus:senses.length});
    }
    const parts = singles.filter(w => g.ranges.some(([a,b]) => a <= w.ranges[0][0] && b >= w.ranges[0][1]));
    // Go back to is go back with a complement marker.
    if (g.frame === 'particle' && !g.senses.length) {
      const [head,particle,marker] = g.word.split(' ');
      if (complement.test(marker)) g.senses = entries[head+' '+particle+'|verb'] || [];
    }
    if (g.adjacent) continue;
    const [head,tail] = g.word.split(' ');
    const literal = dictionary?.heads.get(head)?.get(tail)?.some(e => e.lemma === g.word && e.literal);
    if (g.senses.length) {
      // The whole has its own meaning, whether its setting is on or off. Where it replaces the sense of a
      // part, looking up that part finds the whole. A pair with a literal use is only a candidate.
      const motion = g.registeredOnly && !g.said && ambiguous.has(head);
      // Come in and walk away still move in and away. Have a way in and have it in here are hardly have in.
      const apart = g.ranges.length > 1, held = head === 'have' && apart;
      if (!parts.length || g.maybe || motion && (bodily.has(head) || held || keeps(parts[0],g,gloss))) {
        // He stepped down moved or resigned, and the lookup of either word tells both.
        if (!held) for (const part of parts) part.also = g;
        continue;
      }
      const certain = !g.lookupOnly && !(motion && g.loose) && (!g.registeredOnly || g.said || !literal);
      for (const part of parts) {
        const {surface, upos} = tokens[singles.indexOf(part)];
        // Get says little in get out, but out is out.
        if (motion && part !== parts[0] && g.senses.some(s => movement.test(s))) continue;
        // Her in changed her mind fills a slot.
        if (/^(?:PRON|DET)$/.test(upos) && !g.word.split(' ').includes(surface.toLowerCase()) || keeps(part,g,gloss)) continue;
        part.covered = true;
        // Where every word is asked for, the meaning of the whole stands once in place of the one it hides.
        // Get this off makes it come off, while the meaning tells of whoever gets off.
        // Nor does leaving on Monday leave anything on.
        if (part === parts[0] && !g.lookupOnly && !(head === 'get' && apart) &&
          !(g.frame === 'particle' && tokens[singles.indexOf(parts.at(-1))].deprel === 'case')) part.instead = g;
        if (!(certain || part.bare)) part.also ||= g;
        else if (!(part.whole?.word.length > g.word.length)) part.whole = g;
      }
      continue;
    }
    // Without one, a light verb or a particle verb still says little about its words (take a breath, act up).
    for (const [i,part] of parts.entries()) {
      if (g.frame === 'particle' ? !literal && !bodily.has(head) && part.pos !== 'noun'
        : !i && /^(?:do|get|give|have|hold|keep|let|make|set|take)$/.test(part.word)) part.covered ||= !part.focus;
    }
    // Without a meaning, keep the group only where a literal reading would mislead.
    // Never let it hide the readings of a compositional pair.
    const opaque = (g.frame === 'fixed' || g.frame === 'open' && g.pos === 'noun') &&
      ['verb','noun','phrase','prep_phrase'].includes(g.pos) &&
      (g.ranges.length > 1 || anchor.test(g.word) || /phrase$/.test(g.pos)) &&
      (g.pos !== 'verb' || parts.some(w => w.pos === 'noun'));
    for (const part of parts) {
      // Peer pressure is the pressure of peers. Two nouns say what they are, unlike a big fish in a small pond.
      part.plain ||= g.pos === 'noun' && parts.length === 2 && /^\S+ \S+$/.test(g.word);
      if (opaque) part.unitPart = part.lookupOnly = part.rawPart = true;
      // A raw component reading (pop in pop quiz) is not a gloss for this use.
      if (g.frame === 'fixed' && !part.focus && tokens[singles.indexOf(part)].lexical === false &&
          (/^(?:noun|adj)$/.test(g.pos) || opaque && g.pos === 'verb' && !slot.test(g.word))) part.lookupOnly = part.rawPart = true;
    }
    // An underline promises a meaning, and without one it only marks the words as unreadable.
    g.registeredOnly = true;
  }
  for (const g of groups) g.word = variants?.titles?.[g.word] || g.word;
}

const lexical = ['noun','adj','verb','adv','prep','pron','conj','intj','num','det','particle','phrase'];
const dictionaryParts = ['noun','verb','adj','adv','prep','phrase','prep_phrase','pron','conj','intj','num','det','particle'];
const functional = new Set(['prep','pron','conj','num','det','particle','prep_phrase']);

function reading({entries}, word, pos) {
  const senses = word && entries[word+'|'+pos];
  if (senses?.length) return {word,pos,senses};
}

export function readings(index, key, parts = dictionaryParts, literal = false) {
  const matches = [];
  for (const pos of parts) {
    const word = literal ? key : index.forms[key+'|'+pos] || key;
    const item = reading(index,word,pos);
    if (item) matches.push(item);
  }
  return matches;
}

// Several entries can answer for one form without saying which of them it is.
export function merge(matches, key) {
  const {word} = matches.find(item => item.word === key) || matches[0];
  const same = matches.filter(item => item.word === word);
  return {word,mixed:same.length > 1,pos:same.length === 1 ? same[0].pos : undefined,
    senses:[...new Set(same.flatMap(item => item.senses))]};
}

// The word at a place with the apostrophes that cut it short. A mark that may open or close a quotation is none, unless
// what is left is no word: 'Round two,' he said, but He's 'round the corner, and 'Scuse me.
export function cutWord(index, text, a, b) {
  const mark = at => /^['’‘]$/.test(text[at]), letter = at => /^[\p{L}\d]$/u.test(text[at]);
  const word = text.slice(a,b).toLowerCase(), leads = mark(a-1) && !letter(a-2) && !mark(a-2), trails = mark(b) && !letter(b+1);
  if (!leads && !trails) return word;
  // Between two marks stands a quoted word, or rock 'n' roll.
  if (leads && trails) return "'"+word+"'";
  // Nor is it a quoted noun or verb in front of I or we: 'Cause I said so.
  const own = readings(index,word).length > 0 && !(leads && /^,?\s+(?:I|we|you|he|she|it|they|there)\b/.test(text.slice(b)));
  if (trails) {
    const opened = [...text.slice(0,a).matchAll(/(?:^|[^\p{L}\d])['‘]([\p{L}\d]+)/gu)].some(([,first]) => !fullWord(index,"'"+first.toLowerCase()));
    return own && opened ? word : word+"'";
  }
  const opens = text[a-1] !== '’' && /^\p{Lu}/u.test(text[a]) && /(?:^|[^\p{L}\d\s])\s*$/u.test(text.slice(0,a-1));
  const closes = [...text.slice(b).matchAll(/([\p{L}\d]*)[^\p{L}\d\s'’]*['’](?![\p{L}\d])/gu)].some(([end,last]) => !fullWord(index,last.toLowerCase()+"'") || end.length > last.length+1);
  return own && (opens || closes) ? word : "'"+word;
}

// 'Cause, o' and doin' are because, of and doing. What is left of a word without its apostrophe is often another word.
// The part of speech is the parser's if the whole word has it.
export function fullWord(index, cut, part) {
  const known = word => readings(index,word).length || verbRoot(index,word), word = cut.replace(/in'$/,'ing');
  // A takin is an animal, but takin' is take far more often.
  if (word !== cut && known(word) && (!known(cut.slice(0,-1)) || index.forms[word+'|verb'] && !readings(index,word,dictionaryParts,true).length)) return {word,pos:part};
  const parts = ['conj','prep',...dictionaryParts].filter(pos => index.forms[cut+'|'+pos]);
  if (parts.length) {
    const pos = parts.includes(part) ? part : parts[0];
    return {word:index.forms[cut+'|'+pos],pos};
  }
}

// Derive an adverb only from attested adjective glosses, using the target language's endings.
export function addAdverb(index, word) {
  // Lively is no adverb of live.
  if (!word.endsWith('ly') || ['adv','adj','noun','verb'].some(pos => index.entries[word+'|'+pos])) return;
  // Happily, visibly and tragically are spelled differently from happy, visible and tragic.
  const stem = word.slice(0,-2), adj = [stem.replace(/i$/,'y'),stem+'le',stem.replace(/(?<=ic)al$/,'')].find(key => index.entries[key+'|adj']);
  const senses = [];
  for (const sense of index.entries[adj+'|adj'] || []) {
    const ending = index.adverbEndings.find(([from]) => sense.endsWith(from));
    if (ending) senses.push(sense.slice(0,-ending[0].length)+ending[1]);
  }
  if (senses.length) index.entries[word+'|adv'] = senses;
}

// The dictionary also lists verbs that it cannot translate, so creaking still belongs to creak
// and moping to mope. Spelling alone does not tell: hoping is hope, hopping is hop.
export function verbRoot(index, form) {
  const known = word => index.verbs.has(word) || !!index.entries[word+'|verb'];
  const [,stem,ending] = form.match(/^(.+?)(ies|ied|es|ed|ing|s)$/) || [];
  if (!stem || known(form)) return;
  if (/^[dltv]ying$/.test(form)) return form[0]+'ie';
  if (/^ie[sd]$/.test(ending)) return [stem+'y',stem+'ie',stem+'i'].find(known);
  if (ending === 's') return known(stem) ? stem : undefined;
  // Prefer the usual spelling of a variant: schmooze and teethe, not schmooz and teeth.
  const mute = /[aeiou](?:z|th)$|[cuv]$/.test(stem), short = stem.slice(0,-1);
  if (ending === 'es') return (!mute && /(?:[sxzo]|[cs]h)$/.test(stem) ? [stem,stem+'e',short] : [stem+'e',stem,short]).find(known);
  if (/([^aeiou])\1$/.test(stem)) return (/[bdgmnprt]$/.test(stem) ? [short,stem,stem+'e'] : [stem,short,stem+'e']).find(known);
  if (/[aeiou].*ick$/.test(stem) && known(short)) return short;
  return [...mute || /(?:^|[^aeiou])[aeiouy][^aeiouwxy]$/.test(stem) ? [stem+'e',stem] : [stem,stem+'e'],
    stem.replace(/ck$/,'c'),stem.replace(/y$/,'ie')].find(known);
}

// Earlier versions took some words for a form of another one (artistic for autistic) and saved that one.
// The sentence still has the word itself.
function mistaken(index, word, sentence) {
  const forms = [...sentence.toLowerCase().replaceAll('’',"'").matchAll(lexemes)].map(([form]) => form);
  if (!forms.some(form => form === word || form.replace(hosted,'') === word || dictionaryParts.some(pos => index.forms[form+'|'+pos] === word)))
    return forms.find(form => Object.hasOwn(index.renamed,form) && index.renamed[form].includes(word));
}

// An e-mail is an email, but to re-sign is not to resign, and a do-do is stammered.
const closed = word => /^(?:re-|(.+)-\1$)/.test(word) ? undefined : word.replaceAll('-','');

// They also filed what is written as one word under its first piece: I'm, didn't and ex-wife under i, did and ex.
// A piece that stands in the sentence by itself as well may be the one that was saved.
const contracted = /^(?:i|you|he|she|it|we|they|this|that|these|those|there|here|who|what|where|when|why|how|let|could|should|would|might|must)'/;
const isWord = (index, form, word) => form === word || dictionaryParts.some(pos => index.forms[form+'|'+pos] === word);
function writtenWhole(index, word, sentence) {
  const names = new Set();
  for (const [form] of sentence.toLowerCase().replaceAll('’',"'").matchAll(hyphenated)) {
    const own = form.replace(/'s$/,''), pieces = form.split('-').map(piece => piece.replace(/(?:n't|'.*)$/,''));
    if (!pieces.some(piece => isWord(index,piece,word))) continue;
    let whole;
    if (pieces.length > 1) {
      const spaced = own.replaceAll('-',' ');
      whole = (readings(index,own)[0] || !reading(index,spaced,'verb') && readings(index,spaced)[0] || readings(index,closed(own))[0])?.word;
    } else if (contracted.test(form) || /n't/.test(form)) whole = form;
    if (!whole) return;
    if (isWord(index,pieces[0],word)) names.add(whole);
  }
  if (names.size === 1) return [...names][0];
}

// And they filed the words of an expression one by one. Loads (of) was saved with a meaning that only the whole has,
// and a water bottle may have been the rest of a hot water bottle.
function expressionOf(index, word, sentence, meaning) {
  const text = sentence.toLowerCase().replaceAll('’',"'"), tokens = [...text.matchAll(lexemes)], size = word.split(' ').length;
  const joined = (i, j) => {
    const words = tokens.slice(i,j), last = words.pop()[0];
    if (words.some((t,n) => !/^\s+$/.test(text.slice(t.index+t[0].length,tokens[i+n+1].index)))) return [];
    return [last,index.forms[last+'|noun']].filter(Boolean).map(form => [...words.map(([w]) => w),form].join(' '));
  };
  const [first] = meaning.split(separator), own = readings(index,word,dictionaryParts,true).some(r => r.senses.includes(first));
  const names = new Set();
  for (let at=0; at+size<=tokens.length; at++) {
    if (!joined(at,at+size).some(key => size > 1 ? key === word : isWord(index,key,word))) continue;
    let whole;
    for (let i=Math.max(0,at-6); i<=at && !whole; i++) for (let j=Math.min(tokens.length,i+7); j>=at+size && !whole; j--) if (j-i > size)
      whole = joined(i,j).find(key => size > 1 && j === at+size && reading(index,key,'noun') ||
        first && !own && ['noun','phrase'].some(pos => reading(index,key,pos)?.senses[0] === first));
    names.add(whole);
  }
  if (names.size === 1) return [...names][0];
}

// The name that a word saved by an earlier version has now. Those filed can't under the parser's first token,
// ca, and an inflection under itself or a misspelt root: creaking, and groveled under grovele.
export function currentName(index, word, sentence = '', meaning = '') {
  if (/^(?:ca|wo|sha|ai)$/.test(word)) return word+"n't";
  // So was what an apostrophe left of 'cause and doin', unless the sentence has that very word too.
  const said = sentence || word, cuts = index && /^[a-z]+'?$/.test(word) ? [...said.matchAll(lexemes)]
    .filter(([form]) => form.toLowerCase() === word.replace("'",'')).map(m => cutWord(index,said,m.index,m.index+m[0].length)) : [];
  const full = cuts.length && cuts.every(cut => cut.includes("'")) && fullWord(index,cuts[0])?.word;
  if (full) {
    const root = dictionaryParts.map(pos => index.forms[full+'|'+pos]).find(Boolean) || !readings(index,full).length && verbRoot(index,full);
    // Whether fuckin' describes or does something is for the sentence to say.
    return root && reading(index,full,'adj') ? word : root || full;
  }
  if (!index) return word;
  const own = mistaken(index,word,sentence) || writtenWhole(index,word,sentence) || expressionOf(index,word,sentence,meaning) || word;
  if (own !== word || index.variants?.titles?.[word]) return index.variants?.titles?.[own] || own;
  const seen = [...sentence.matchAll(lexemes)].map(m => ({form:m[0],before:sentence.slice(0,m.index),after:sentence.slice(m.index+m[0].length)}));
  const same = seen.filter(({form}) => form.toLowerCase() === word), {forms} = index;
  // Inside a sentence a capital marks a name: Drew, Hong Kong.
  if (same.length && same.every(({form,before}) => capital.test(form) && midway.test(before))) return word;
  if (readings(index,word,dictionaryParts,true).length) {
    // I'm just being realistic is no being. An adjective, as in She is charming, would stand there too.
    if (same.length) return !reading(index,word,'adj') && same.every(({before}) => progressive.test(before)) && /ing$/.test(word) && forms[word+'|verb'] || word;
    // So were glasses and shades under glass and shade, while five minutes are still a minute each.
    const plural = word !== 'minute' && seen.map(({form}) => form.toLowerCase()).find(form => (form === word+'s' || form === word+'es') && reading(index,form,'noun'));
    if (plural) return plural;
    // Our elected leaders and so depressed were filed under elect and depress, before they had a meaning of their own.
    const described = seen.filter(({form}) => forms[form.toLowerCase()+'|verb'] === word), [{form,before,after} = {}] = described;
    // Whoever is missing without an object misses nobody, as in the subtitle.
    return described.length === 1 && reading(index,form.toLowerCase(),'adj') && (/^missing$/i.test(form) && /^\s*(?:$|[^\s\p{L}]|(?:from|in|since|for|and|or|again|now|too)\b)/u.test(after) || /\b(?:very|so|too|quite|more|most|pretty)\s+$/i.test(before) ||
      /\b(?:an?|the|my|your|his|its|our|their)\s+(?:[a-z]+ly\s+)?$/i.test(before) && /^\s+[a-z]/i.test(after)) ? form.toLowerCase() : word;
  }
  // French horn and lap top have one spelling now.
  if (reading(index,word.toLowerCase(),'noun')) return word.toLowerCase();
  const roots = new Set([...dictionaryParts.map(pos => forms[word+'|'+pos]),index.variants?.joined[word]].filter(Boolean));
  if (roots.size) return roots.size === 1 ? [...roots][0] : word;
  if (!/^[a-z]+$/.test(word) || !sentence) return word;
  // A capital may belong to a name, such as Harding. Grovele and fel were guessed from groveled and felled.
  const at = seen.filter(({form}) => form === word || form.startsWith(word) && /^[a-z]?(?:d|ed|ing)$/.test(form.slice(word.length)));
  const root = at.length && (forms[at[0].form+'|verb'] || verbRoot(index,at[0].form));
  if (root?.length > 2) return root;
  // A plural that no list has still names one of them, if the sentence and not only its rule has it. Pancreas is none.
  return same.length && sentence !== word && same.every(({form}) => form === word) && word.length > 4 && /[^aiosuv]s$|[^v]es$/.test(word)
    ? word.replace(/ies$/,'y').replace(/(ch|sh|x|z|s)es$/,'$1').replace(/s$/,'') : word;
}

// The rest of a contraction whose host has the meaning: she's, they'd've.
export const hosted = /(?:'(?:s|d|m|re|ve|ll))+$/;

// No sentence chooses a part of speech here. Prefer fixed expressions, function
// readings, the dialogue review and then local corrections, and take one sense per POS before taking seconds.
export function headwordSenses(index, word, corrected, reviewed) {
  const priority = ({pos}) => pos === index.fixed?.[word] ? 0
    : functional.has(pos) ? 1 : reviewed.has(word+'|'+pos) ? 2 : corrected.has(word+'|'+pos) ? 3 : 4;
  addAdverb(index,word);
  const matches = readings(index,word,dictionaryParts,true);
  if (!matches.length) {
    // She's is saved under its own name but means she, and gang up on is gang up with a complement marker.
    const [,phrase,marker] = word.match(/^(\S+ .+) (\S+)$/) || [];
    const host = marker && complement.test(marker) ? phrase : word.replace(hosted,'');
    return host === word ? [] : headwordSenses(index,host,corrected,reviewed);
  }
  if (matches.length < 2) return matches[0]?.senses || [];
  matches.sort((a,b) => priority(a)-priority(b));
  const senses = new Set();
  for (let i = 0, depth = Math.max(...matches.map(item => item.senses.length)); i < depth; i++) {
    for (const item of matches) if (i < item.senses.length) senses.add(item.senses[i]);
  }
  return [...senses];
}
const clitic = /^(?:['’](?:s|d|m|re|ve|ll)?)+$/i;
// What the reader sees as one word is one entry. The parser splits can't and mother-in-law.
export function joinWords(text, tokens, singles, index, dictionary) {
  const words = [];
  let i = 0;
  const take = end => {
    const from = i;
    while (i < tokens.length && tokens[i].ranges[0][0] < end) i++;
    return from;
  };
  function whole(key, ranges, parts) {
    for (const pos of new Set([parts.at(-1).pos,parts[0].pos,...lexical])) {
      const item = reading(index,key,pos) || reading(index,index.forms[key+'|'+pos],pos);
      if (item) return {...item,pos:lexical.indexOf(pos) < 4 ? pos : 'other',ranges,
        lookupOnly:parts.every(w => w.lookupOnly),covered:parts.every(w => w.covered)};
    }
  }
  for (const m of text.matchAll(hyphenated)) {
    let start = m.index;
    const end = start+m[0].length;
    take(start);
    const inside = tokens.slice(i).findIndex(t => t.ranges[0][0] >= end);
    const last = inside < 0 ? tokens.length : i+inside;
    if (last === i) continue;
    if (m[0].includes('-')) {
      const key = m[0].toLowerCase().replaceAll('’',"'"), parts = singles.slice(i,last);
      // Face-to-face is face to face. Make-up isn't to make up, but neither is it to make.
      const spaced = key.replaceAll('-',' '), action = reading(index,spaced,'verb');
      const known = whole(key,[[start,end]],parts) || whole(key.replace(/'\w*$/,''),[[start,end]],parts) ||
        !action && whole(spaced,[[start,end]],parts) || whole(closed(key),[[start,end]],parts);
      if (action) for (const part of parts) part.covered = true;
      // C-minus and the B-team, Ring-a-ding-ding: behind a letter, or in a jingle that ends on the same piece twice, no piece means what it does by itself.
      const pieces = key.split('-'), jingle = pieces.length > 2 && pieces.at(-1) === pieces.at(-2) && pieces[0] !== pieces.at(-1);
      if (!known && parts.length >= pieces.length && (/^[A-HJ-Z]-/.test(m[0]) || jingle && parts.some(w => w.pos !== 'other' && w.senses.length))) {
        words.push({word:key.replace(/'\w*$/,''),pos:'other',ranges:[[start,end]],senses:[]});
        i = last;
        continue;
      }
      if (known) {
        if (known.word === spaced && known.pos === 'other') known.family = family(dictionary,spaced);
        words.push(known);
        i = last;
        continue;
      }
    }
    for (const atom of m[0].matchAll(lexemes)) {
      const b = m.index+atom.index+atom[0].length;
      const from = take(b);
      // The masked onset of a stammer (C-coffee) belongs to the word that follows.
      if (from === i) continue;
      const host = tokens[from], ranges = [[start,b]];
      const clitics = tokens.slice(from+1,i);
      start = b+1;
      // 's after a content word, and any possessive, leave its headword intact (but not let's).
      const word = atom[0].toLowerCase().replaceAll('’',"'");
      if (!contracted.test(word) && clitics.every(t => clitic.test(t.surface) && t.upos !== 'PRON' &&
          (t.deprel === 'case' || /^(?:NOUN|PROPN|ADJ|NUM|VERB)$/.test(host.upos)))) words.push({...singles[from],ranges});
      else {
        // She's still means she; can't doesn't mean can, and let's isn't let.
        const known = whole(word,ranges,singles.slice(from,i));
        if (known) words.push({...known,word,lookupOnly:true});
        else if (host.upos !== 'VERB' && clitics.every(t => clitic.test(t.surface))) words.push({...singles[from],word,ranges,level:singles[from].word});
        else words.push({word,pos:'other',ranges,senses:[]});
      }
    }
  }
  return words;
}

// A longer entry that only adds these is the same expression (take part / take part in).
const complement = /^(?:(?:about|against|as|at|be|by|for|from|in|into|of|off|on|onto|over|to|with)(?: |$))+$/;
const overlap = (a,b) => a.ranges.some(([x,y]) => b.ranges.some(([u,v]) => x < v && u < y));
const start = w => w.ranges[0][0], end = w => w.ranges.at(-1)[1];
const size = w => w.ranges.reduce((n,[a,b]) => n+b-a,0);
const listed = (w, store) => !!(store['rule:'+w.word] || store['saved:'+w.word]);

// The single decision on which expression or word occupies each part of the cue.
// Include hidden expressions so the very same button can undo the rule.
export function resolve(words, options, store) {
  // Turning an expression off does not hand its words to a shorter one (let out of in let the cat out of
  // the bag). Turn out in turn out to be is still the same particle verb.
  const off = words.filter(w => w.family && w.senses.length && !w.registeredOnly && !options[w.family] && !listed(w,store));
  const within = (w,l) => start(l) <= start(w) && end(w) <= end(l) && l.word.length > w.word.length &&
    !(w.family === 'phrasal' && l.word.startsWith(w.word+' ') && complement.test(l.word.slice(w.word.length+1)));
  const enabled = words.filter(w => w.family &&
    (listed(w,store) || !w.registeredOnly && options[w.family] && !off.some(l => within(w,l))));
  const own = new Set(enabled.filter(w => listed(w,store) && !enabled.some(l =>
    l.senses.length && start(l) <= start(w) && end(w) <= end(l) && l.word.length > w.word.length &&
    !(l.word.startsWith(w.word+' ') && complement.test(l.word.slice(w.word.length+1))))));
  enabled.sort((a,b) => own.has(b)-own.has(a) || !!b.senses.length-!!a.senses.length ||
    (end(b)-start(b))-(end(a)-start(a)) || size(b)-size(a) || !!a.registeredOnly-!!b.registeredOnly);
  const chosen = [];
  for (const group of enabled) if (!chosen.some(w => overlap(w,group))) chosen.push(group);
  // An expression that a chosen one overlaps doesn't speak for its verb either.
  const spoken = g => g && !chosen.some(c => c.family && overlap(c,g)) ? g : undefined;
  for (const w of words) if (!w.family && !chosen.some(g => overlap(g,w)))
    chosen.push(w.whole && !enabled.includes(w.whole) && !listed(w,store) ? {...w.whole,ranges:w.ranges,registeredOnly:true,instead:spoken(w.instead)}
      : w.instead ? {...w,instead:spoken(w.instead)} : w);
  return chosen;
}

// An unlisted candidate can be looked up, but is never marked or glossed by itself.
export const marked = (w, store) => !!w.family && (!w.registeredOnly || listed(w,store));

export function* automatic(words, ranks, options, store) {
  const every = options.level === 'all';
  for (let w of words) {
    // An empty taxi pulled up: the verb is hidden for saying the wrong thing, and what the whole says is known.
    if (every && w.instead && !store['rule:'+w.word]) w = {...w.instead,ranges:w.ranges,instead:w.instead};
    const rule = store['rule:'+w.word];
    if (!w.senses.length || !showMeaning(w,ranks.get(w.level || w.word),options,rule)) continue;
    if (!rule) {
      if (w.family && !marked(w,store) && !(every && w.instead)) continue;
      // The reader asked for easy words: an expression that is off or has no meaning does not hide them.
      const easy = every && (w.plain || (ranks.get(w.level || w.word) ?? Infinity) <= everyday);
      if (w.lookupOnly && !(w.rawPart && easy) || w.uncertain || w.covered || w.extra && !every) continue;
      if (w.unitPart && !w.reviewed && !w.focus && !easy) continue;
    }
    yield w;
  }
}
