const roles = { nsubj: 'subject', obj: 'object', iobj: 'indirect-object' };
const nominal = /^(NOUN|PROPN|PRON|NUM)$/;
const modifier = /^(det|amod|nummod|compound|flat|fixed|clf)$/;
const be = /^(?:am|is|are|was|were|be|been|being|'m|'re|'s)$/i;
const base = token => token.deprel?.split(':')[0];
const surface = token => token.form.replaceAll('’', "'").toLowerCase();
const owner = /^['’]s?$/i;
const subjectPronoun = /^(?:i|you|he|she|it|we|they|this|that|these|those|there)$/;
const direction = /^(?:up|out|off|on|in|away|back|over|around|down|along|by|through|together|apart|aside|ahead|forward)$/;
const limit = /^(?:just|only|even|not|almost|nearly|about|exactly|precisely|quite|merely|roughly|hardly|barely|right|straight|halfway|midway|far|deep|high|way|all|more|directly|immediately|squarely)$/;
const localDirection = /^(?:up|down|in|out|over|back|around)$/;
const day = /^(?:(?:mon|tues|wednes|thurs|fri|satur|sun)days?|january|february|march|april|may|june|july|august|september|october|november|december)$/;
// Places that take no article: somebody runs out of them, but nobody has none left.
const bare = /^(?:town|school|church|bed|class|court|jail|prison|camp|bounds|range|reach|sight|control|hiding)$/;
// What one tells or asks can follow as a sentence in place of a second object. Him in tell him to go is an object, as in want him to go.
const tells = /^(?:tell|told|ask|promis|show|teach|taught)/;
const title = /^(?:Mr|Mrs|Ms|Miss|Dr|Prof|Rev|St|Sgt|Cpl|Pvt|Lt|Capt|Cmdr|Maj|Col|Gen|Adm|Gov|Sen|Rep|Det|Sir|Dame|Lord|Lady|Captain|Colonel|General|President|King|Queen)$/;
const capital = /^\p{Lu}/u;
const spaced = (text, a, b) => /^\s+$/.test(text.slice(a.end, b.start));
const particle = token => token.deprel === 'compound:prt' || token.deprel === 'advmod' && surface(token) !== "n't";
const spot = /^(?:here|there|home|nearby|up|down|in|out|over|back|away|off|on|around|outside|inside|(?:up|down)stairs)$/;
const points = /^(?:go(?:es|ing)?|went|gone|(?:stand|sit|hang|run|walk|lie)s?|stood|sat|hung|ran|lay|walked)$/;
const gives = /^(?:given|offered|shown|showed|taught|told|asked|paid|promised|handed|sent|lent|loaned|granted|awarded|denied|refused|allowed|permitted|charged|owed|sold|served|fed|brought|dealt|assigned|issued|forgiven|spared|left|thrown|tossed|passed|read|fined|bought|guaranteed|wished)$/;
const apart = /^(?:still|already|always|never|ever|probably|also|maybe|perhaps|now|again|often|usually|sometimes|finally|certainly|definitely|obviously|apparently|clearly|actually|suddenly|rarely|seldom|frequently|occasionally|normally|generally|currently|once|soon|eventually|constantly|supposedly|allegedly|presumably|evidently|possibly|surely|honestly|frankly|technically|officially|basically|essentially|luckily|fortunately|unfortunately)$/;
// Behind these, an adjective tells how somebody or something is or gets.
const linking = /^(?:be|bec[ao]m|get|got|look|seem|feel|felt|sound|smell|taste|stay|remain|gr[eo]w|turn|go)/;
// Adjectives that tell how something is done as often as adverbs do: do it better, drive slow, hold me tight.
const flat = /^(?:better|best|worse|worst|right|wrong|tight|slow|slower|fast|faster|quick|quicker|hard|harder|loud|louder|good|great|close|closer|easy|easier|straight|deep|deeper|high|higher|low|lower|long|longer|sure|real|much|more|most|less|last|first|different)$/;
const speaks = /^(?:sa(?:y|id)|tell|told|ask|answer|repl[yi]|whisper|shout|yell|scream|cr(?:y|ied)|writ|wrote|typ(?:e|ing)|spell|read|mutter|mumble|repeat|mean)/;
const labels = () => ({ role: [], boundary: [], chunk: [], form: [], also: [] });

// Correct the dependency before assigning ownership; preserve the noun's external role.
// There's going to be a party: what stands before to be is the verb, and the noun behind be is the subject.
// There were only three left: left is said of the three.
function settleThere(tokens) {
  const helps = t => be.test(surface(t)) || /^(?:has|have|had|'ve|'d)$/.test(surface(t));
  const light = t => helps(t) || /^(?:ADV|PART|AUX)$/.test(t.upos) && surface(t) !== 'to';
  for (const there of tokens) {
    if (surface(there) !== 'there' || base(there) !== 'expl') continue;
    const to = tokens.find(t => t.id > there.id && surface(t) === 'to' && tokens[t.id] && surface(tokens[t.id]) === 'be');
    const verb = to && tokens[to.id - 2];
    if (verb && verb !== there && /^(?:VERB|ADJ|AUX)$/.test(verb.upos) && !be.test(surface(verb)) && tokens.slice(there.id, verb.id - 1).every(light)) {
      const exist = tokens[to.id];
      const noun = tokens.find(t => t.id > exist.id && nominal.test(t.upos) && [verb.id, exist.id].includes(t.head) && /^(?:xcomp|nsubj|obj)$/.test(base(t)));
      if (noun) Object.assign(noun, { head: exist.id, deprel: 'nsubj' });
      Object.assign(there, { head: verb.id });
      hang(tokens, exist, verb, 'xcomp');
      exist.upos = 'VERB';
      Object.assign(to, { head: exist.id, deprel: 'mark' });
    }
    const left = tokens.find(t => t.id > there.id && surface(t) === 'left'), many = left && tokens[left.id - 2];
    const exist = many && tokens.findLast(t => t.id < many.id && be.test(surface(t)));
    if (!exist || !(there.head === left.id || left.head === exist.id && base(left) === 'nsubj') || !tokens.slice(Math.max(exist.id, there.id), many.id - 1).every(light)) continue;
    if (under(tokens, exist, left)) Object.assign(exist, { head: left.head, deprel: left.deprel, upos: 'VERB' });
    Object.assign(many, { head: exist.id, deprel: 'nsubj', upos: nominal.test(many.upos) ? many.upos : 'PRON' });
    Object.assign(left, { head: many.id, deprel: 'acl', upos: 'VERB' });
  }
}

function settleAdjacent(tokens, text, listedParticle) {
  for (const t of tokens) {
    const next = tokens[t.id], verb = tokens[t.head - 1];
    // More than six of them, no less than a hundred: how many there are is one number.
    const count = /^(?:more|less|fewer)$/.test(surface(t)) && next && surface(next) === 'than' && tokens[next.head - 1];
    if (count && count.id > next.id && count.head === t.id && (count.upos === 'NUM' || tokens.some(d => d.head === count.id && base(d) === 'nummod')) && !tokens.some(d => d.head === count.id && base(d) === 'nsubj')) {
      // No more than one professor knows. Few live to be more than a hundred.
      const lacks = t.deprel === 'advmod' && verb?.id > count.id && !tokens.some(d => d.head === verb.id && /^(?:nsubj|expl|csubj)/.test(d.deprel));
      for (const d of tokens) if (d.head === t.id && /^(?:cop|mark|nsubj|aux)$/.test(base(d))) d.head = count.id;
      Object.assign(count, {head: t.head, deprel: lacks ? 'nsubj' : t.deprel});
      Object.assign(t, {head: count.id, deprel: 'advmod'});
      Object.assign(next, {head: t.id, deprel: 'fixed'});
    }
    // There's only one road: right before a noun, only and almost measure it and not the verb.
    if (/^(?:only|just|almost|nearly|exactly|roughly|about)$/.test(surface(t)) && t.deprel === 'advmod' && t.head < t.id && verb && /^(?:VERB|AUX)$/.test(verb.upos) && /^(?:DET|NUM)$/.test(next?.upos)) {
      const noun = nominal.test(next.upos) && next.head === verb.id ? next : tokens[next.head - 1];
      if (noun?.head === verb.id && /^(?:nsubj|obj|xcomp)$/.test(base(noun)) && noun.id > t.id) t.head = noun.id;
    }
    // Hid it so well that nobody found it.
    if (/^(?:so|very|too|quite|pretty|really|as)$/.test(surface(t)) && t.deprel === 'advmod' && next?.upos === 'ADV' && next.deprel === 'advmod' && next.head === t.head && !direction.test(surface(next)) && !spot.test(surface(next))) t.head = next.id;
    // Twice a day, three times a week.
    const every = tokens[t.id + 1];
    if (/^(?:once|twice|times)$/.test(surface(t)) && next && /^(?:an?|each|every)$/.test(surface(next)) && every?.time && next.head === every.id && every.deprel !== 'nmod') hang(tokens, every, t, 'flat');
    // I'd like my wallet back, asked for his ticket back: the parser can hang the back from what comes back.
    if (surface(t) === 'back' && t.deprel === 'advmod' && verb?.id === t.id - 1 && (base(verb) === 'obj' || base(verb) === 'obl' && tokens.some(d => d.head === verb.id && surface(d) === 'for')) && tokens[verb.head - 1]?.upos === 'VERB' && verb.head < verb.id && (!next || /^(?:PUNCT|CCONJ|SCONJ)$/.test(next.upos)))
      Object.assign(t, {head: verb.head, deprel: 'compound:prt'});
    // Called him back, I want my money back, turn it right back on, asked for it back: a direction behind the object is the
    // verb's particle. Raised him together tells how, unless the dictionary lists it, and so do right away, back then, two years
    // back and a way in.
    // Get that down, okay?: the parser can call the particle a complement of the verb as well.
    if ((t.deprel === 'advmod' || t.deprel === 'xcomp' && t.upos === 'ADV') && verb?.upos === 'VERB' && direction.test(surface(t)) && (/^(?:up|out|off|on|in|away|back|over|down)$/.test(surface(t)) || listedParticle?.(surface(verb), surface(t))) &&
        !/^(?:here|there|then)$/.test(surface(next ?? t)) && !/^(?:right|straight) away$|^way /.test(surface(tokens[t.id - 2] ?? t) + ' ' + surface(t)) &&
        !tokens.some(d => d.head === t.id && (/^(?:conj|case|obl:unmarked)$/.test(d.deprel) || base(d) === 'advmod' && !/^(?:right|straight|back)$/.test(surface(d))))) {
      const between = tokens.slice(verb.id, t.id - 1), own = between.filter(d => d.head === verb.id && /^(?:i?obj|obl)/.test(d.deprel));
      const placed = d => between.some(c => c.head === d.id && base(c) === 'case' && !(surface(c) === 'for' && surface(t) === 'back'));
      if (own.length && own.every(d => d.deprel !== 'obl:unmarked' && !placed(d))) t.deprel = 'compound:prt';
    }
    if (!next || !spaced(text, t, next)) continue;
    const head = tokens[t.head - 1], word = surface(t);
    if (base(t) === 'det' && /^(?:a|an|the)$/.test(word) && t.head < t.id && nominal.test(next.upos) && head && head.head === next.head) {
      t.head = next.id;
    } else if (capital.test(t.form) && capital.test(next.form)) {
      if (title.test(t.form)) {
        if (next.head === t.id && next.upos === 'PROPN') next.deprel = 'flat';
        else if (t.head === next.id && (next.upos === 'PROPN' || t.deprel === 'nmod:desc')) {
          next.upos = 'PROPN';
          t.deprel = 'flat';
        }
      } else if (t.upos === 'PROPN' && next.upos === 'PROPN' && t.head === next.head && t.deprel === next.deprel &&
          /^(?:La|Le|De|Del|Da|Di|Van|Von)$/.test(t.form)) {
        const prep = tokens[t.id - 2];
        if (prep?.head === next.id && base(prep) === 'case') Object.assign(t, {head: next.id, deprel: 'flat'});
        else Object.assign(next, {head: t.id, deprel: 'flat'});
      } else if (nominal.test(t.upos) && t.upos !== 'PRON' && nominal.test(next.upos) && t.head === next.id && base(t) === 'case') {
        // A capitalized noun in a name is not a preposition.
        t.deprel = 'flat';
      }
    } else if (/^(?:with|without)$/.test(word) && base(t) === 'mark' && /^(?:ADV|ADJ)$/.test(head?.upos) && head.id > t.id &&
        /^(?:nmod:poss|det)$/.test(next.deprel) && next.head < head.id && tokens[next.head - 1]?.head === head.head) {
      Object.assign(t, {head: next.head, upos: 'ADP', deprel: 'case'});
    } else if (word === 'of' && base(t) === 'mark' && head === next && next.upos === 'VERB' && /ing$/i.test(next.form) &&
        next.deprel === 'acl:relcl' && nominal.test(tokens[next.head - 1]?.upos) &&
        !tokens.some(d => d.head === next.id && /^(?:nsubj|obj|iobj|aux|cop|xcomp|ccomp)$/.test(base(d)))) {
      // Of leaving is not a relative clause. Keep ordinary gerund clauses intact.
      Object.assign(t, {upos: 'ADP', deprel: 'case'});
      Object.assign(next, {upos: 'NOUN', deprel: 'nmod', separateVerb: true});
    } else if (t.upos === 'AUX' && base(t) === 'aux' && head === next && next.upos === 'VERB' && /^(?:want|need)(?:s|ed|ing)?$/.test(word)) {
      // I want it moved / the desk I want moved: want is the governing verb, not an auxiliary.
      for (const d of tokens) if (d.head === next.id && base(d) === 'nsubj') d.head = t.id;
      Object.assign(t, {head: next.head, upos: 'VERB', deprel: next.deprel});
      Object.assign(next, {head: t.id, deprel: 'xcomp', separateVerb: true});
    } else if (word === 'but' && base(t) === 'cc' && t.head === next.id && nominal.test(next.upos)) {
      const left = tokens[t.id - (tokens[t.id - 2]?.form === ',' ? 3 : 2)];
      if (left && next.head === left.id && /^(?:no|any|every)(?:body|one|thing)$/.test(surface(left))) {
        Object.assign(next, {head: left.head, deprel: 'obl'});
        Object.assign(t, {upos: 'ADP', deprel: 'case'});
      }
    }
  }
}

// Hang a word from another one. If that one hung below it, it takes its place first, so that no two words hang from each other.
const under = (tokens, t, top) => { for (let up = tokens[t.head - 1], left = tokens.length; up && left--; up = tokens[up.head - 1]) if (up === top) return true; };
function hang(tokens, t, head, deprel) {
  if (under(tokens, head, t)) Object.assign(head, {head: t.head, deprel: t.deprel});
  Object.assign(t, {head: head.id, deprel});
}

// Made it all up, for us both, they all know: what counts a pronoun from behind belongs to it. But tell you all about it,
// all over the place and left her all alone measure what comes next.
function settleAll(tokens, text) {
  for (const t of tokens) {
    const who = tokens[t.id - 2], next = tokens[t.id], word = surface(t);
    if (!who || !/^(?:all|both|each)$/.test(word) || !/^(?:advmod|nmod:unmarked)$/.test(t.deprel) || !spaced(text, who, t)) continue;
    const own = t.head === who.id, beside = t.head === who.head, behind = next && spaced(text, t, next) ? next : null;
    const place = word === 'all' && behind && base(behind) === 'case' && (own ? /^(?:about|over)$/ : /^(?:about|over|through|around|along|across)$/).test(surface(behind)) && tokens[behind.head - 1];
    const counted = word === 'all' ? /^(?:it|us|you|them|we|they)$/ : /^(?:us|you|them|we|they)$/;
    if (place) hang(tokens, t, place, 'advmod');
    else if (own && behind && (surface(behind) === 'too' || !counted.test(surface(who)) && /^(?:ADJ|ADV)$/.test(behind.upos)))
      hang(tokens, t, surface(behind) === 'too' && tokens[behind.head - 1] || behind, 'advmod');
    else if (counted.test(surface(who)) && (own || (base(who) === 'nsubj'
      // You all right? You all set? leave out their be.
      ? word !== 'all' || (who.id > 1 || tokens.at(-1).form !== '?' || tokens.some(d => d.head === t.head && base(d) === 'obj')) && (beside || t.head === behind?.id) && surface(behind ?? t) !== 'but' &&
        (/^(?:VERB|AUX)$/.test(behind?.upos) || behind?.upos === 'ADV' && behind.head === t.head && tokens[t.head - 1].upos === 'VERB')
      : beside || t.head === behind?.id && behind.head === who.head && surface(behind) !== 'along' && direction.test(surface(behind))))) Object.assign(t, {head: who.id, deprel: 'nmod:unmarked', separateVerb: true});
  }
}

// In room four, a tumor that size, nobody your age: a number or a measure right behind a noun tells which one or how big.
// A noun measured so is not known yet: told the man his age, in the photo the size of it shows.
const measures = /^(?:size|age|height|length|weight|width|depth|shape|colou?r)$/;
function settleMeasure(tokens, text) {
  for (const t of tokens) {
    let first = t.id - 1;
    while (first && tokens[first - 1].head === t.id && /^(?:that|this|the|half|twice|my|your|his|her|its|our|their)$/.test(surface(tokens[first - 1]))) first--;
    const noun = tokens[first - 1], own = tokens.slice(first, t.id - 1), verb = tokens[t.head - 1];
    if (!noun || !(noun.upos === 'NOUN' || t.upos === 'NUM' && noun.upos === 'PROPN' || /^(?:some|any|no|every)(?:body|one|thing)$/.test(surface(noun))) || !tokens.slice(first, t.id).every(d => spaced(text, tokens[d.id - 2], d)) ||
        noun.head === t.id) continue;
    if (t.upos === 'NUM' && !own.length && (/^(?:flat|nmod|obl|appos)/.test(t.deprel) || base(t) === 'conj' && base(noun) === 'conj' || base(t) === 'nsubj' && tokens.some(d => d.id < t.id && d.head === t.head && base(d) === 'nsubj')) && !tokens.some(d => d.head === t.id && !/^(?:punct|conj|cc)$/.test(base(d))) &&
        (base(t) === 'flat' || !tokens.some(d => d.head === noun.id && /^(?:det|nmod:poss)/.test(d.deprel)))) Object.assign(t, {head: noun.id, deprel: 'flat'});
    else if (t.upos === 'NOUN' && own.length && measures.test(surface(t)) && (verb === noun || t.head === noun.head || verb?.head === noun.id) && !/^(?:iobj|case|compound)$/.test(base(noun)) &&
        !tokens.some(d => d.head === noun.id && d.id < noun.id && (/^(?:the|this|that|these|those)$/.test(surface(d)) || d.deprel === 'nmod:poss')) &&
        (base(t) !== 'nsubj' || base(noun) === 'nsubj') && !(verb && verb !== noun && tells.test(surface(verb))) &&
        !tokens.some(d => d.head === t.id && /^(?:cop|nsubj|case|mark)$/.test(base(d)) && !own.includes(d))) {
      Object.assign(t, {head: noun.id, deprel: 'flat'});
    }
  }
}

// Which one did he finish?, In which state were you born?, what course others take: the parser gives the question word and its
// noun a place each, but the verb has one for both. In caves in which bats sleep, the bats have their own.
function settleWhich(tokens) {
  for (const t of tokens) {
    if (!/^(?:which|what|whose)$/.test(surface(t))) continue;
    if (surface(t) === 'what' && /^an?$/.test(tokens[t.id] ? surface(tokens[t.id]) : '')) {
      settleWhatA(tokens, t);
      continue;
    }
    const noun = tokens.slice(t.id).find(d => d.head !== t.id && !(d.head > d.id && /^(?:amod|compound|nummod|advmod|det)$/.test(base(d)) && tokens.slice(d.id, d.head - 1).every(v => v.head === d.head || v.head > d.head)));
    if (!noun || !/^(?:NOUN|PROPN|NUM)$/.test(noun.upos) || t.head !== noun.id && t.head !== noun.head || !tokens.slice(t.id, noun.id - 1).every(d => d.head === noun.id || tokens[d.head - 1]?.head === noun.id)) continue;
    let end = noun.id;
    while (tokens[end] && /^(?:conj|cc)$/.test(base(tokens[end])) && tokens[end].id > noun.id && /^(?:NOUN|PROPN|CCONJ)$/.test(tokens[end].upos)) end++;
    const aux = tokens[end], denied = aux && surface(tokens[aux.id] ?? aux) === "n't", verb = tokens[noun.head - 1];
    const subject = aux?.upos === 'AUX' && tokens.slice(aux.id + denied).find(d => base(d) !== 'det' && base(d) !== 'nmod' && d.upos !== 'ADJ' && base(d) !== 'compound');
    const inverted = !!subject && /^nsubj/.test(subject.deprel) && subject.head === noun.head;
    const cases = tokens.filter(d => base(d) === 'case' && d.id < t.id && (d.head === t.id || d.head === noun.id));
    if (t.head === noun.id) {
      if (base(noun) !== 'nsubj') continue;
      if (!inverted && cases.length && verb?.id > noun.id) {
        Object.assign(t, {head: verb.id, deprel: 'obl', upos: 'PRON'});
        for (const d of cases) d.head = t.id;
      } else if (surface(t) === 'what' && aux && be.test(surface(aux)) && verb?.upos === 'NOUN' && verb.id > aux.id && tokens.slice(aux.id, verb.id - 1).every(d => d.head === verb.id) &&
          tokens.some(d => d.head === verb.id && (surface(d) === 'the' || d.deprel === 'nmod:poss'))) {
        // What color was the car? asks what the car was.
        for (const d of tokens) if (d.head === verb.id && (d.id > verb.id || d.id < noun.id)) d.head = noun.id;
        Object.assign(noun, {head: verb.head, deprel: verb.deprel});
        Object.assign(verb, {head: noun.id, deprel: 'nsubj'});
        Object.assign(aux, {head: noun.id, deprel: 'cop'});
      }
    }
  }
}

// That's what a gun's for: no noun with an article is asked for by what, so the noun is the subject of the clause that what
// opens. But What a day it's been! and What a lovely house you have! cry about the noun, and somebody else is the subject.
function settleWhatA(tokens, t) {
  const noun = tokens.slice(t.id + 1).find(d => /^(?:NOUN|PROPN)$/.test(d.upos) && d.deprel !== 'compound'), next = noun && tokens[noun.id];
  if (!noun) return;
  if (next && /^nsubj/.test(next.deprel) || next?.upos === 'PRON') {
    if (t.head !== noun.id) {
      const verb = tokens.find(d => d.head === t.id && base(d) === 'cop' && d.id > next.id);
      Object.assign(noun, {head: t.head, deprel: t.deprel});
      Object.assign(t, {head: noun.id, deprel: 'det'});
      if (verb) Object.assign(verb, {head: noun.id, deprel: 'acl:relcl', upos: 'VERB'});
    }
    noun.cried = true;
  }
}

// A slow, but steady, pulse: what stands between commas describes the noun behind them as well. An article in front needs that
// noun, and so does a verb that takes one. But She was poor, but proud, Father calls him.
function settleInserted(tokens) {
  for (const close of tokens) {
    const noun = tokens[close.id], last = tokens[close.id - 2], lead = tokens[last?.head - 1];
    // A tall, thin, angry woman: each of a row describes her.
    if (close.form === ',' && last?.upos === 'ADJ' && last.deprel === 'conj' && lead?.upos === 'ADJ' && lead.deprel === 'amod' && lead.head > close.id &&
        !tokens.slice(close.id, lead.head - 1).some(d => /^(?:nsubj|expl|cop|aux|det|case|mark)$/.test(base(d)))) Object.assign(last, {head: lead.head, deprel: 'amod'});
    if (close.form !== ',' || noun?.upos !== 'NOUN' || !(/^(?:ADJ|VERB)$/.test(last?.upos) || last?.upos === 'PROPN' && !capital.test(last.form)) || tokens.some(d => d.head === noun.id && d.id > close.id && /^(?:case|det|nmod:poss|amod)$/.test(d.deprel))) continue;
    let open = last.id - 1;
    while (/^(?:ADV|CCONJ|SCONJ)$/.test(tokens[open - 1]?.upos) || tokens[open - 1] && surface(tokens[open - 1]) === 'not') open--;
    const between = tokens.slice(open, last.id - 1), first = tokens[open - 2];
    if (tokens[open - 1]?.form !== ',' || first?.upos !== 'ADJ') continue;
    let start = first.id - 1;
    const before = tokens[start - 1], verb = tokens[first.head - 1], owned = before && (/^(?:DET|NUM)$/.test(before.upos) || before.deprel === 'nmod:poss' || /^(?:several|many|few)$/.test(surface(before)));
    const joined = between.some(d => /^(?:CCONJ|SCONJ)$/.test(d.upos) || /^(?:yet|though)$/.test(surface(d)));
    const taken = joined && (base(first) === 'obj' || base(first) === 'xcomp' && verb?.upos === 'VERB' &&
      !linking.test(surface(verb)));
    const placed = before && base(before) === 'case' && before.head === first.id && joined;
    if (!owned && !taken && !placed) continue;
    if (owned) Object.assign(before, {head: noun.id}, before.deprel !== 'nmod:poss' && {deprel: 'det'});
    for (const d of between) Object.assign(d, {head: last.id, deprel: /^(?:ADV|PART)$/.test(d.upos) ? 'advmod' : 'cc'});
    for (const d of [first, last]) Object.assign(d, {head: noun.id, deprel: 'amod', upos: 'ADJ', separateVerb: true});
  }
}

// Far below the ice, all the way down to the mill, the wiring up in the attic: how far and which way open the phrase of the place.
// But gave up on the case, woke him up in the night and turn right at the light have them with the verb.
function settleWay(tokens, text, listedParticle) {
  const placed = t => {
    const next = tokens[t.id], noun = next && base(next) === 'case' && spaced(text, t, next) ? tokens[next.head - 1] : null;
    return noun && noun.id > next.id && (nominal.test(noun.upos) || noun.upos === 'ADJ') ? noun : null;
  };
  for (const t of tokens) {
    const word = surface(t), next = tokens[t.id], verb = tokens[t.head - 1], bare = !tokens.some(d => d.head === t.id && base(d) === 'advmod' && !/^(?:n't|not)$/.test(surface(d)));
    if (word === 'way' && /^obl|^obj$/.test(t.deprel) && tokens.some(d => d.head === t.id && /^(?:all|whole)$/.test(surface(d))) && next) {
      const turns = direction.test(surface(next)) || spot.test(surface(next)), noun = placed(t) ?? (turns ? placed(next) : null);
      const opens = noun && tokens[noun === placed(t) ? t.id : next.id];
      // Turned the volume all the way down: the way can hang from the very word behind it.
      const head = t.head === next.id ? next.head : t.head;
      if (noun && !/^(?:with|without|for|by|like|as|of)$/.test(surface(opens))) {
        if (opens !== next) Object.assign(next, {head: noun.id, deprel: 'case'});
        Object.assign(noun, {head, deprel: 'obl'});
        Object.assign(t, {head: noun.id, deprel: 'advmod', upos: 'ADV'});
      } else if (turns && next.upos !== 'NOUN' && base(next) === 'advmod') {
        Object.assign(next, {head, deprel: 'advmod'});
        Object.assign(t, {head: next.id, deprel: 'advmod', upos: 'ADV'});
      }
      continue;
    }
    const noun = placed(t), how = noun && surface(next);
    if (!noun || t.fixedRepair || t.upos === 'NOUN') continue;
    if (t.deprel === 'advmod' && bare && (/^(?:far|halfway|midway|deep|high)$/.test(word) ||
        /^(?:right|straight)$/.test(word) && !/^(?:at|on|in|for|with|by)$/.test(how) && !/^(?:turn|bear|veer|swing)/.test(surface(verb ?? t))) &&
        noun.head === t.id) noun.head = t.head;
    // The cabin is high above the valley, He was nowhere near it: with a place behind it, how high is part of where.
    if ((t.upos === 'ADJ' && /^(?:far|deep|high|low|halfway|midway)$/.test(word) || how === 'near' && /^(?:any|no|some)where$/.test(word)) && bare && noun.head === t.id && /^(?:above|below|under|beneath|beyond|in|inside|within|into|from|up|down|behind|near)$/.test(how) && tokens.some(d => d.head === t.id && base(d) === 'cop')) {
      for (const d of tokens) if (d.head === t.id && d !== noun) d.head = noun.id;
      Object.assign(noun, {head: t.head, deprel: t.deprel});
      Object.assign(t, {head: noun.id, deprel: 'advmod', upos: 'ADV'});
      continue;
    }
    // Long before the war, soon after lunch, once upon a time, once in a while. The preposition takes them along.
    if (t.deprel === 'advmod' && bare && (/^(?:long|shortly|soon|immediately|directly|well)$/.test(word) && /^(?:before|after)$/.test(how) || word === 'once' && (how === 'upon' || how === 'in' && surface(noun) === 'while')) &&
        (verb === noun || noun.head === t.head || noun.head === t.id)) {
      if (noun.head === t.id) Object.assign(noun, {head: t.head, deprel: 'obl'});
      t.head = next.id;
      continue;
    }
    // He's up to no good, but She looks up to him.
    const reaches = word === 'up' && how === 'to';
    if (!/^(?:up|down|out|over|back)$/.test(word) || !reaches && !/^(?:at|on|in|by|under|behind|near|inside|outside|beside|above|below)$/.test(how) || base(t) === 'case' || noun.time) continue;
    const cop = tokens.find(d => (d.head === t.id || noun.head === t.id && d.head === noun.id) && /^(?:aux|cop)/.test(d.deprel) && be.test(surface(d)));
    const lead = tokens.slice(0, t.id - 1).findLast(d => d.head !== t.id && !(d.upos === 'ADV' && limit.test(surface(d))) && d.upos !== 'PART');
    const main = [lead, verb].find(d => d && be.test(surface(d)) && !/^(?:aux|cop)/.test(d.deprel) && !(d === verb && t.id < verb.id));
    // The war is over in Europe: over with a place in it may well be ended.
    if (cop || main) {
      if (word === 'over' && how === 'in' || noun.head !== t.id && noun.head !== main?.id) continue;
      if (cop) {
        for (const d of tokens) if (d.head === t.id && d !== noun) d.head = noun.id;
        cop.deprel = 'cop';
        Object.assign(noun, {head: t.head, deprel: t.deprel});
      } else Object.assign(noun, {head: main.id, deprel: 'obl'});
    } else if (reaches) continue;
    else if (lead && !/^(?:PUNCT|CCONJ|INTJ)$/.test(lead.upos)) {
      if (!nominal.test(lead.upos)) continue;
      const taker = verb?.upos === 'VERB' && verb.id < t.id && tokens.some(d => d.head === verb.id && /^i?obj$/.test(base(d)) && d.id > verb.id && d.id < t.id);
      if (taker && (!listedParticle || listedParticle(surface(verb), word))) continue;
      if (noun.head === t.id) Object.assign(noun, {head: t.head, deprel: verb && nominal.test(verb.upos) ? 'nmod' : 'obl'});
    } else if (noun.head === t.id) Object.assign(noun, {head: t.head, deprel: t.head ? 'obl' : t.deprel});
    Object.assign(t, {head: noun.id, deprel: 'case'});
  }
}

// We need flour, eggs and butter: the parser hangs all of a list from its first word. What and joins without a comma are the last two.
function settleListed(tokens) {
  for (const cc of tokens) {
    const last = tokens[cc.head - 1], first = tokens[last?.head - 1];
    if (base(cc) !== 'cc' || cc.id > last.id || base(last) !== 'conj' || !(nominal.test(last.upos) || last.upos === 'ADJ') || tokens.some(d => d.head === last.id && /^(?:case|cop|nsubj|mark)$/.test(base(d)) && !owner.test(d.form))) continue;
    // My father, my uncle and my brother: the second can hang as another name of the first.
    const near = tokens.slice(0, cc.id - 1).findLast(d => d === first || d.head === first.id && /^(?:conj|appos)$/.test(base(d)));
    if (!near || near.id < first.id || base(near) !== 'conj' && base(near) !== 'appos' || !(nominal.test(near.upos) || near.upos === last.upos) || !tokens.slice(near.id, cc.id - 1).every(d => under(tokens, d, near)) ||
        tokens.slice(near.id, cc.id - 1).some(d => d.form === ',')) continue;
    near.deprel = 'conj';
    last.head = near.id;
  }
}

// There's like ten people, It took like two weeks: before a number, like means about. But It's like two worlds and He fights like two men compare.
function settleLike(tokens) {
  for (const t of tokens) {
    // She was like, "Get out.": like opens what somebody said, and names no part of the clause.
    if (surface(t) === 'like' && tokens[t.id]?.form === ',' && /^["“]$/.test(tokens[t.id + 1]?.form ?? '')) {
      Object.assign(t, {upos: 'INTJ', deprel: t.head ? 'discourse' : 'root'});
      continue;
    }
    // He left like an hour ago: like goes with how long ago, which is one adverb.
    const ago = surface(t) === 'like' && tokens.find(d => d.id > t.id && surface(d) === 'ago');
    // It looks like a week ago he was fine: like belongs to the verb of how things seem, and a clause follows.
    if (ago && ![tokens[t.head - 1], tokens[tokens[t.head - 1]?.head - 1], tokens[ago.head - 1]].some(d => /^(?:look|seem|feel|felt|sound|smell|taste|appear)/.test(surface(d ?? t))) && /^(?:case|advmod|xcomp|mark|discourse|obl)$/.test(base(t)) && tokens.slice(t.id, ago.id - 1).every(d => under(tokens, d, ago))) {
      Object.assign(t, {head: ago.id, deprel: 'advmod', upos: 'ADV'});
      continue;
    }
    let number = tokens[t.id];
    if (surface(t) !== 'like' || !/^(?:case|advmod|discourse|compound:prt|mark)$/.test(t.deprel) || !number) continue;
    if (/^an?$/.test(surface(number))) number = tokens[number.id];
    if (number?.upos !== 'NUM' && !/^(?:hundred|thousand|million|dozen|couple)$/.test(surface(number ?? t))) continue;
    let noun = number;
    while (/^(?:nummod|compound)$/.test(base(noun)) && noun.head > noun.id) noun = tokens[noun.head - 1];
    const main = tokens[(noun.head === t.id ? t : noun).head - 1];
    const there = be.test(surface(main ?? t)) && tokens.some(d => base(d) === 'expl' && surface(d) === 'there' && d.id < t.id);
    if (!main || main.id > t.id || tokens.some(d => d.head === t.id && base(d) === 'nsubj' && d !== noun) || !there && (main.upos !== 'VERB' || linking.test(surface(main)) || be.test(surface(main)) || /^act/.test(surface(main)))) continue;
    const long = noun.time || /^(?:times|seconds|minutes|miles?|feet|foot|blocks?|yards|inches)$/.test(surface(noun));
    if (!there && !long && /^(?:talk|s[iau]ng|f(?:ight|ought)|work|walk|r[ua]n|sle(?:ep|pt)|cr(?:y|ied)|laugh|danc|behav|liv|sw[iau]m|stand|stood|sit|sat|fl(?:y|ew))/.test(surface(main))) continue;
    Object.assign(t, {head: number.id, deprel: 'advmod', upos: 'ADV', separateVerb: true});
  }
}

// Survived the week, haven't got all day, This ship flies itself: what these verbs act on is a stretch of time, and the one who acts.
// The parser calls it obj or obl:unmarked by the words around it, not by the verb. Waited an hour, slept all night, one day: how long, or when.
const spans = /^(?:spen[dt]|wast(?:e|es|ed|ing)|surviv(?:e|es|ed|ing)|outliv(?:e|es|ed|ing)|endur(?:e|es|ed|ing)|miss(?:es|ed|ing)?|pass(?:es|ed|ing)?|ha(?:ve|s|d|ving)|g[eo]t|gotten|getting|need(?:s|ed|ing)?|spar(?:e|es|ed|ing)|sav(?:e|es|ed|ing)|l[eo]s(?:e|es|t|ing)|kill(?:s|ed|ing)?)$/;
function settleSpan(tokens) {
  const kids = t => tokens.filter(d => d.head === t.id);
  for (const t of tokens) {
    const verb = tokens[t.head - 1];
    if (!verb || verb.upos !== 'VERB' || verb.id > t.id) continue;
    const others = kids(verb).filter(d => d !== t && /^i?obj$/.test(base(d)));
    const particle = kids(verb).some(d => d.deprel === 'compound:prt');
    const own = kids(t);
    if (t.deprel === 'obl:unmarked' && !others.length) {
      // Got back Monday, was killed Friday: a day or a month by name says when. So does any time word after a verb that has its place or its passive already.
      const point = [t, ...own].some(d => d.upos === 'PROPN' && /^(?:(?:mon|tues|wednes|thurs|fri|satur|sun)day|january|february|march|april|may|june|july|august|september|october|november|december|christmas|easter)$/i.test(surface(d))) && !own.some(d => /^(?:det|nmod:poss)$/.test(base(d)));
      const settled = kids(verb).some(d => /:pass$/.test(d.deprel) || d.id > verb.id && d.id < t.id && /^(?:advmod|compound:prt|obl|xcomp)/.test(d.deprel));
      if (t.time && !point && !settled && nominal.test(t.upos) && spans.test(surface(verb)) && !particle && !own.some(d => /^(?:det|amod)$/.test(base(d)) && /^(?:every|each|this|that|these|those|last|next|other|same|following|previous)$/.test(surface(d)) || base(d) === 'acl')) t.deprel = 'obj';
    // He'll give in one day, I hope one day to write: one day and some day say when, whatever the verb.
    } else if (base(t) === 'obj' && t.time && nominal.test(t.upos) && !others.length && (particle || !spans.test(surface(verb))) &&
        own.some(d => /^(?:nummod|det)$/.test(base(d)) && d.id < t.id && /^(?:one|some|any)$/.test(surface(d))) && !own.some(c => /^(?:amod|nmod|acl|appos|case|obl)/.test(c.deprel))) t.deprel = 'obl:unmarked';
  }
}

// Baked the neighbors a pie, bade his knights farewell: two objects side by side are the one who gets and what is given,
// unless the verb makes the first one something: call him Bob, make him king.
const makes = /^(?:call(?:s|ed|ing)?|nam(?:e|es|ed|ing)|dub(?:s|bed|bing)?|christen(?:s|ed|ing)?|label(?:s|ed|ing)?|nicknam(?:e|es|ed|ing)|elect(?:s|ed|ing)?|appoint(?:s|ed|ing)?|crown(?:s|ed|ing)?|consider(?:s|ed|ing)?|declar(?:e|es|ed|ing)|proclaim(?:s|ed|ing)?|pronounc(?:e|es|ed|ing)|deem(?:s|ed|ing)?|renam(?:e|es|ed|ing)|vot(?:e|es|ed|ing)|select(?:s|ed|ing)?|anoint(?:s|ed|ing)?|ordain(?:s|ed|ing)?)$/;
function settleGive(tokens, text) {
  for (const verb of tokens) {
    if (verb.upos !== 'VERB') continue;
    // Bid him farewell, bade us goodnight: the parser takes these for adverbs, but they are what is given.
    for (const d of tokens) if (d.head === verb.id && /^(?:xcomp|advmod|obl:unmarked)$/.test(d.deprel) && /^(?:farewell|goodbye|goodnight|adieu|welcome)$/.test(surface(d))) Object.assign(d, {deprel: 'obj', upos: 'NOUN'});
    // Call me that: the parser can take the one who is called for who gets it.
    if (makes.test(surface(verb))) {
      const who = tokens.find(d => d.head === verb.id && d.deprel === 'iobj' && d.id > verb.id), what = who && tokens.find(d => d.head === verb.id && d.deprel === 'obj' && d.id > who.id && !tokens.some(c => c.head === d.id && /^(?:an?)$/.test(surface(c))));
      if (what) Object.assign(who, {deprel: 'obj'}) && Object.assign(what, {deprel: 'xcomp'});
    }
    const objects = tokens.filter(d => d.head === verb.id && d.deprel === 'obj' && d.id > verb.id && nominal.test(d.upos));
    for (let i = 1; i < objects.length; i++) {
      const [one, two] = [objects[i - 1], objects[i]];
      const between = tokens.slice(one.id, two.id - 1);
      if (!between.length && two.id !== one.id + 1 || !between.every(d => under(tokens, d, one) || under(tokens, d, two)) || /[,;:]/.test(text.slice(one.end, two.start)) && !(surface(two) === 'farewell' && tokens.some(d => d.head === one.id && base(d) === 'conj'))) continue;
      // To hit Mark myself: whoever does it by himself is not what is given.
      if (/sel(?:f|ves)$/.test(surface(two)) && !/sel(?:f|ves)$/.test(surface(one))) {
        two.deprel = 'obl:unmarked';
        continue;
      }
      // A number is no one who gets (I'll bet 10-to-1 it), that Betty is an address, bug me none and call him names say how, taking me shopping is where.
      if (one.upos === 'NUM' || /^(?:that|this|it|these|those|what|which)$/.test(surface(one)) && two.upos === 'PROPN' || /^(?:none|names)$/.test(surface(two)) ||
          /ing$/.test(surface(two)) && !tokens.some(d => d.head === two.id && /^(?:det|amod|nmod:poss|nummod|compound)$/.test(base(d)))) continue;
      // Call us a taxi, Can you call me a cab?: asked of someone, call gets something for the one who asks. Called me a liar and Don't call me a coward name him.
      const asks = /^call/.test(surface(verb)) && !tokens.some(d => d.head === verb.id && (base(d) === 'advmod' && /^(?:not|n't)$/.test(surface(d)) || base(d) === 'aux' && /^(?:do|does|did|don't)$/.test(surface(d)))) &&
        (!tokens.some(d => d.head === verb.id && /^nsubj/.test(d.deprel)) && base(verb) === 'root' || tokens.some(d => d.head === verb.id && d.deprel === 'nsubj' && surface(d) === 'you') && tokens.some(d => d.head === verb.id && base(d) === 'aux' && /^(?:can|could|would|will)$/.test(surface(d))));
      if (makes.test(surface(verb)) && !asks) two.deprel = 'xcomp';
      else one.deprel = 'iobj';
    }
  }
}

// It's hard for him to say no, a chance for her to win: for takes the one who does it, as any preposition does, and to says what is done.
function settleFor(tokens) {
  for (const f of tokens) {
    const verb = tokens[f.head - 1], to = verb && tokens.find(d => d.head === verb.id && d.id > f.id && d.id < verb.id && base(d) === 'mark' && surface(d) === 'to');
    if (surface(f) !== 'for' || base(f) !== 'mark' || verb?.upos !== 'VERB' || !to) continue;
    const between = tokens.slice(f.id, to.id - 1), who = between.find(d => between.every(c => c === d || under(tokens, c, d)));
    if (!who || !nominal.test(who.upos) || who.deprel === 'expl' && surface(who) !== 'there' || !/^(?:expl|nsubj|nmod|obl|obj|iobj)/.test(who.deprel) || who.deprel === 'nsubj:pass') continue;
    Object.assign(f, {head: who.id, deprel: 'case', upos: 'ADP'});
    // It's rare for there to be snow: the snow is still what there is.
    if (/^(?:nsubj|expl)$/.test(base(who))) who.deprel = 'obl';
  }
}

// Right behind the victim: what says how close a preposition is stands with it, wherever the parser hangs it. So does what
// narrows it at the start of a clause: Only in winter do they sleep.
function settleDegree(tokens) {
  for (const t of tokens) {
    const next = tokens[t.id], noun = next && tokens[next.head - 1];
    if (t.upos === 'ADV' && base(t) === 'advmod' && limit.test(surface(t)) && (!/^(?:not|even|only|all|more|about)$/.test(surface(t)) || /^(?:even|only)$/.test(surface(t)) && /^(?:PUNCT|CCONJ)$/.test(tokens[t.id - 2]?.upos ?? 'PUNCT')) && next?.upos === 'ADP' && base(next) === 'case' &&
        nominal.test(noun?.upos) && noun.id > next.id && t.head !== noun.id) hang(tokens, t, noun, t.deprel);
  }
}

// What are you talking about?, Who do these boots belong to?: what is asked is the object of the preposition left at the end.
function settleLeft(tokens) {
  for (const t of tokens) {
    // So where did the money come from?: where is still a place, and from says that it is where it began.
    const from = surface(t) === 'where' && /^(?:advmod|obl)$/.test(t.deprel) && tokens.find(d => d.id > t.id && d.head === t.id && base(d) === 'case');
    if (from) Object.assign(from, {head: t.head, deprel: 'dep'}), t.deprel = 'advmod';
    const own = tokens.find(d => d.head === t.id && d.id < t.id && /^(?:what|which|whose)$/.test(surface(d)));
    if (!/^(?:what|who|whom|which)$/.test(surface(t)) && !(own && t.upos === 'NOUN')) continue;
    const verb = tokens[t.head - 1], next = d => tokens[d.id];
    if (!verb || verb.id < t.id || !(/^(?:obl|obj)/.test(t.deprel) || t.deprel === 'nsubj' && tokens.some(d => d.id > t.id && d.head === verb.id && d.deprel === 'nsubj'))) continue;
    const left = tokens.find(d => d.id > verb.id && d.upos === 'ADP' && (d.head === t.id && base(d) === 'case' || d.head === verb.id && (base(d) === 'obl' || base(d) === 'advmod' && (t.deprel === 'obl' || surface(d) === 'by'))) &&
      (!next(d) || /^(?:PUNCT|CCONJ|SCONJ|AUX)$/.test(next(d).upos)) && !tokens.some(c => c.head === d.id));
    if (!left) continue;
    Object.assign(left, {head: verb.id, deprel: 'dep'});
    Object.assign(t, {deprel: 'obl', asked: true});
  }
}

// Isn't that soup cold?, Frank, isn't that guy your boss?: with a bare noun and something more behind it, that only shows which
// one is meant. But Isn't that a wolf?, Isn't that Paul? and Isn't that proof enough? ask about that.
function settleShown(tokens, be_, neg, that) {
  // Isn't that baby hungry?: the parser can hang that from hungry.
  const own = tokens[that.head - 1], beside = tokens[that.id], noun = own?.upos !== 'NOUN' && beside?.head === that.head ? beside : own;
  if (!be.test(surface(be_)) || base(that) !== 'det' || !/^(?:this|that|these|those)$/.test(surface(that)) || noun?.upos !== 'NOUN' || noun.id < that.id ||
      !tokens.slice(that.id, noun.id - 1).every(d => d.head === noun.id && /^(?:amod|compound|nummod)$/.test(base(d)))) return false;
  let said = tokens[noun.id];
  if (!said || said.upos === 'PUNCT' || surface(said) === 'enough') return false;
  that.head = noun.id;
  if (tokens[be_.head - 1]?.upos === 'VERB' && be_.head > noun.id) return true;
  const placed = base(said) === 'case';
  while (said && tokens[said.head - 1]?.id > said.id && /^(?:case|det|amod|compound|nummod|advmod|nmod|obl:unmarked)/.test(said.deprel)) said = tokens[said.head - 1];
  if (!placed && !/^(?:ADJ|NOUN|PROPN|PRON|NUM)$/.test(said.upos)) return true;
  const group = [be_, neg, noun, said], top = group.find(d => !group.includes(tokens[d.head - 1]));
  const {head, deprel} = top, main = placed ? be_ : said;
  for (const d of tokens) if (!group.includes(d) && [be_, neg, noun].some(g => g.id === d.head)) {
    if (d.id > noun.id) d.head = main.id;
    else if (d.id < be_.id && base(d) === 'nsubj') d.deprel = 'vocative';
  }
  Object.assign(main, {head, deprel: /^(?:root|conj|ccomp|advcl|parataxis)/.test(deprel) ? deprel : 'root'});
  if (main.deprel === 'root') main.head = 0;
  Object.assign(noun, {head: main.id, deprel: 'nsubj'});
  Object.assign(neg, {head: main.id, deprel: 'advmod'});
  Object.assign(...placed ? [said, {head: be_.id, deprel: 'obl'}] : [be_, {head: said.id, deprel: 'cop'}]);
  return true;
}


// Get 'em, 'tis: the parser takes the mark of a left-out sound for a word. It belongs to the word behind it.
function settleElision(tokens) {
  for (const t of tokens) {
    const next = tokens[t.id], before = tokens[t.id - 2];
    if (!/^['‘’]$/.test(t.form) || base(t) === 'punct' && t.upos === 'PUNCT' || next?.start !== t.end || before?.end === t.start && before.upos !== 'PUNCT') continue;
    if (next.head === t.id) Object.assign(next, {head: t.head, deprel: t.deprel});
    else if (next.head === t.head && roles[base(t)]) next.deprel = t.deprel;
    for (const d of tokens) if (d.head === t.id) d.head = next.id;
    Object.assign(t, {upos: 'PUNCT', head: next.id, deprel: 'punct'});
  }
}

// Repair missing UD fixed edges here, before a verb or role can claim the words.
// Unlike a dictionary idiom, each of these acts as one grammatical unit.
function settleFixed(tokens, text, listedParticle) {
  const attach = (head, ...parts) => {
    for (const t of parts) hang(tokens, t, head, 'fixed'), t.fixedRepair = true;
  };
  // The clause that a question word opens behind no matter, whether the parser hangs it from matter or from what matter hangs from.
  const asked = (matter, wh) => {
    for (let up = tokens[wh.head - 1], left = tokens.length; up && left--; up = tokens[up.head - 1])
      if (/^(?:acl|advcl|ccomp)/.test(up.deprel) && up.id > wh.id && (up.head === matter.id || up.head === matter.head)) return up;
  };
  for (const t of tokens) {
    const next = tokens[t.id];
    if (!next || !spaced(text, t, next)) continue;
    const word = surface(t), after = tokens[next.id], head = tokens[t.head - 1];
    const third = form => after && surface(after) === form && spaced(text, next, after);
    const nextTo = surface(next);
    const kids = d => tokens.filter(c => c.head === d.id);
    if (word === 'how' && nextTo === 'come') {
      // How come nobody told me?: come asks why, and whatever the parser hangs from it belongs to the clause behind it.
      const verbal = d => /^(?:VERB|AUX)$/.test(d.upos) && !/^(?:aux|cop)/.test(d.deprel) || kids(d).some(c => base(c) === 'cop');
      const own = tokens.filter(d => d.id > next.id && (d.head === t.id || d.head === next.id) && d.upos !== 'PUNCT');
      const clause = next.head > next.id ? tokens[next.head - 1] : own.find(verbal) ?? own.find(d => be.test(surface(d)));
      const {head: outer, deprel} = next.head === t.id ? t : next;
      if (clause && [t, next].some(d => under(tokens, clause, d))) Object.assign(clause, {head: outer, deprel});
      // How come?
      const above = clause?.id ?? outer;
      Object.assign(t, {head: above, deprel: above ? 'advmod' : 'root', upos: above ? 'ADV' : 'INTJ'});
      attach(t, next);
      next.upos = 'ADV';
    } else if (word === 'why' && nextTo === 'not' && head?.id > next.id && next.head === head.id && !kids(head).some(d => /^(?:nsubj|expl|csubj)/.test(d.deprel))) {
      // Why not ask her? But I know why not everyone came.
      attach(t, next);
    } else if (/^(?:what|how)$/.test(word) && nextTo === 'about' && base(next) === 'case' && next.head > next.id && (t.head < t.id || under(tokens, t, tokens[next.head - 1])) &&
        /^(?:PUNCT|CCONJ|ADV)$/.test(tokens[t.id - 2]?.upos ?? 'PUNCT')) {
      // He's safe, but what about the money in the car?: without a verb, all of it is one question.
      const noun = tokens[next.head - 1];
      const inside = d => d === noun || !!d && /^(?:det|amod|nummod|compound|flat|fixed|nmod|case|cc|conj|advmod|appos)$/.test(base(d)) && !(base(d) === 'conj' && !nominal.test(d.upos)) && inside(tokens[d.head - 1]);
      let end = noun.id;
      while (tokens[end] && inside(tokens[end])) end++;
      attach(t, ...tokens.slice(t.id, end));
      Object.assign(t, {upos: 'INTJ', deprel: 'discourse'});
    } else if (word === 'or' && /^(?:something|anything|whatever|what)$/.test(nextTo) && next.deprel === 'conj' && (!after || /^(?:PUNCT|CCONJ|SCONJ)$/.test(after.upos)) &&
        (tokens[next.head - 1]?.upos === 'VERB' || base(tokens[next.head - 1] ?? t) === 'xcomp' && /ing$/i.test(tokens[next.head - 1].form))) {
      // Did you fall or something? But Eat or something bad will happen.
      // Go dancing or something: with the rest behind it, the parser takes the dancing for a thing.
      tokens[next.head - 1].upos = 'VERB';
      Object.assign(next, {upos: 'INTJ', deprel: 'discourse'});
      attach(next, t);
    } else if (word === 'or' && nextTo === 'not' && next.upos === 'PART' && base(next) === 'conj' && (!after || after.upos === 'PUNCT') && surface(tokens[t.id - 2] ?? t) !== 'whether') {
      // Are you coming or not?: what is left to say is one more thing, said of the clause.
      Object.assign(next, {upos: 'INTJ', deprel: 'discourse'});
      attach(next, t);
    } else if (word === 'no' && nextTo === 'matter' && after && /^(?:what|where|who|whom|which|when|how|why|whose)$/.test(surface(after)) && spaced(text, next, after) && asked(next, after)) {
      // No matter what you say, She dances no matter how tired she is: like however, it opens a clause and takes the part its question word plays in it.
      Object.assign(asked(next, after), {head: next.head, deprel: next.head ? 'advcl' : 'root'});
      attach(after, t, next);
    } else if (/^(?:time|moment|minute|second|instant)$/.test(word) && next.upos !== 'PUNCT') {
      // By the time we got there, The moment he saw her, Every time it rains: with a clause right behind it, such a time opens
      // the clause as when does. But I remember the moment he was born, and She waited for the moment he left.
      const lead = tokens[t.id - (/^(?:very|exact|single)$/.test(surface(tokens[t.id - 2] ?? t)) ? 3 : 2)], by = lead && tokens[lead.id - 2];
      const each = word === 'time' && lead && /^(?:every|each|any|next)$/.test(surface(lead));
      const until = word === 'time' && lead && surface(lead) === 'the' && by && surface(by) === 'by';
      // Whoever stands right behind the time does something in that clause, wherever the parser hangs it.
      const who = tokens.find(d => d.id > t.id && /^(?:nsubj|expl)/.test(d.deprel) && (d === next || under(tokens, next, d))), clause = who && tokens[who.head - 1];
      if (!clause || clause.id < who.id || !until && clause === head && base(head) !== 'advcl' || surface(next) === 'that' && base(next) !== 'det' || !(each || until || word !== 'time' && lead && surface(lead) === 'the') ||
          !until && kids(t).some(d => base(d) === 'case') || !each && !until && !/^(?:obl|advmod|nmod:unmarked)/.test(t.deprel)) continue;
      const opens = until ? by : lead;
      if (clause.head === t.id) Object.assign(clause, {head: t.head, deprel: t.head ? 'advcl' : 'root'});
      for (const d of kids(t)) if (d.id > t.id) d.head = clause.id;
      Object.assign(opens, {head: clause.id, deprel: 'mark', upos: 'SCONJ'});
      attach(opens, ...tokens.slice(opens.id, t.id));
    } else if (t.upos === 'VERB' && base(t) === 'case' && t.head > t.id && !/(?:en|ed)$|^depending$/.test(word)) {
      // According to the map, including you: the parser knows that it is a preposition here, but calls it a verb. Based on her
      // answers and depending on them still tell of something.
      Object.assign(t, {upos: 'ADP', separateVerb: true});
    } else if (word === 'given' && t.upos === 'VERB' && base(t) === 'case' && head?.id > t.id && base(head) === 'obl') {
      // Given the choice, I'd go: what is given is named a verb, so the choice is what it takes.
      Object.assign(t, {head: head.head, deprel: 'advcl'});
      Object.assign(head, {head: t.id, deprel: 'obj'});
    } else if (/^(?:through|to)$/.test(nextTo) && after && surface(tokens[t.id - 2] ?? t) !== 'from' && (day.test(word) && day.test(surface(after)) || t.upos === 'NUM' && after.upos === 'NUM') &&
        // Lead one through two doors, prefer one to two.
        (after.deprel !== 'nummod' || t.deprel === 'nummod' && t.head === after.head) && (nextTo === 'through' || t.upos !== 'NUM' || after.head === t.id || t.deprel === 'nummod')) {
      // Chapters 3 through 8, Monday to Friday, two to three weeks: the range is one number.
      for (const d of [next, after]) Object.assign(d, {head: t.id, deprel: 'flat'});
    } else if (word === 'one' && nextTo === 'way' && third('or')) {
      // Pick one way or the other way.
      const last = tokens.slice(after.id).find(d => surface(d) !== 'the');
      if (!last || !/^(?:an)?other$/.test(surface(last)) || last.head > last.id) continue;
      next.deprel = next.head ? 'obl:unmarked' : 'root';
      attach(next, ...tokens.slice(next.id, last.id));
    } else if (/^(?:run|runs|ran|running)$/.test(word) && nextTo === 'out' && third('of') && base(next) === 'case' && next.head === after.head && next.head > after.id) {
      // We ran out of milk, but He ran out of the house and out of town.
      const noun = tokens[next.head - 1];
      if (!bare.test(surface(noun)) && noun.upos !== 'PROPN' && !kids(noun).some(d => d.id < noun.id && (d.deprel === 'nmod:poss' || /^(?:an?|the|this|that|these|those)$/.test(surface(d))))) Object.assign(next, {head: t.id, deprel: 'compound:prt'});
    } else if (/^(?:here|there)$/.test(nextTo) && next.upos === 'ADV' && localDirection.test(word) && word !== 'in' && base(t) === 'case' && t.head === next.id) {
      // Put it over there. In there may be called either.
      Object.assign(t, {upos: 'ADV', deprel: 'advmod'});
    } else if (word === 'next' && nextTo === 'to' && after && (after.upos === 'ADJ' && after.head < after.id || /^(?:nothing|zero)$/.test(surface(after)))) {
      // Next to impossible, next to nothing: almost, and no place.
      if (after.deprel === 'obl') after.deprel = linking.test(surface(tokens[after.head - 1])) ? 'xcomp' : 'obj';
      Object.assign(t, {upos: 'ADV', head: after.id, deprel: 'advmod'});
      attach(t, next);
    } else if (word === 'next' && nextTo === 'to' && base(next) === 'case' && t.upos === 'ADV') {
      attach(t, next);
    } else if (word === 'up' && nextTo === 'to' && base(next) === 'case') {
      if (base(t) === 'case' && t.head === next.head) attach(t, next);
      else if (t.upos === 'ADJ' && tokens[next.head - 1]?.head === t.id && tokens.some(d => d.head === t.id && base(d) === 'cop')) {
        // Is she up to it? The complement is the entire prepositional phrase.
        const object = tokens[next.head - 1];
        Object.assign(object, {head: t.head, deprel: t.deprel});
        Object.assign(t, {head: object.id, deprel: 'case', upos: 'ADP'});
        attach(t, next);
      }
    } else if (word === 'over' && nextTo === 'with' && base(next) !== 'case' && head?.upos === 'VERB' && kids(head).some(d => base(d) === 'obj' && d.id < t.id)) {
      // Get it over with before lunch, but Take it over with you.
      for (const d of [t, next]) Object.assign(d, {head: head.id, deprel: 'compound:prt'});
    } else if (word === 'now' && nextTo === 'that' && next.upos === 'SCONJ' && base(next) === 'mark') {
      const clause = tokens[next.head - 1];
      if (clause.head === t.id) Object.assign(clause, {head: t.head, deprel: 'advcl'});
      Object.assign(t, {head: clause.id, deprel: 'mark', upos: 'SCONJ'});
      attach(t, next);
    } else if (word === 'all' && nextTo === 'right' && !/^(?:amod|compound|nsubj|obj)/.test(next.deprel) && /(?:^|[^\p{L}\d\s.…])\s*$/u.test(text.slice(0, t.start)) &&
        !tokens.some(d => d.head === next.id && (/^(?:cop|aux)/.test(d.deprel) || d.id < t.id && d.deprel === 'nsubj'))) {
      next.upos = 'INTJ';
      attach(next, t);
    } else if (word === 'all' && nextTo === 'right' && after?.form === ',' && base(t) === 'advmod' && next.deprel === 'advmod' && t.head === next.head) {
      attach(next, t);
    } else if (/^(?:by|after)$/.test(nextTo) && third(word) && next.head === after.id && base(next) === 'case' &&
        (after.head === t.id || base(after) === 'obl' && (after.head === t.head || after.head === head?.head && base(t) === 'flat')) &&
        (nominal.test(t.upos) || t.upos === 'ADV' || t.upos === 'ADJ') &&
        !tokens.some(d => (d.head === t.id || d.head === after.id) && /^(?:amod|det|nummod)$/.test(base(d)))) {
      Object.assign(t, {upos: 'ADV', deprel: t.head ? 'advmod' : 'root'});
      attach(t, next, after);
    } else if (word === 'first' && nextTo === 'of' && third('all') && t.upos === 'ADV' && next.head === after.id && after.head === t.id) {
      attach(t, next, after);
    } else if (word === 'so' && nextTo === 'to' && third('speak') && t.head === after.id &&
        (base(next) === 'fixed' || base(next) === 'mark' && (/[,–—]\s*$/.test(text.slice(0, t.start)) || !tokens[after.id] || tokens[after.id].upos === 'PUNCT'))) {
      // He's late, so to speak: said of the whole, it names no part of it.
      Object.assign(t, {head: after.head, deprel: after.head ? 'discourse' : 'root', upos: 'INTJ'});
      attach(t, next, after);
    } else if (word === 'upside' && nextTo === 'down' && t.upos === 'ADV' &&
        (t.head === next.id || t.head === next.head) && /^(?:advmod|compound:prt)$/.test(next.deprel)) {
      attach(t, next);
    } else if (/^(?:kind|sort)$/.test(word) && nextTo === 'of' && head === after && head?.upos === 'VERB' &&
        (base(next) === 'fixed' && !tokens.some(d => d.head === t.id && /^(?:det|amod|nmod:poss)$/.test(d.deprel)) ||
          base(t) === 'advmod' && base(next) === 'mark' && t.head === next.head)) {
      Object.assign(t, {upos: 'ADV', deprel: 'advmod'});
      attach(t, next);
    } else if (/^(?:out|instead)$/.test(word) && nextTo === 'of' && /^(?:mark|advmod)$/.test(base(t)) && base(next) === 'mark' && t.head === next.head && /in[g'’]?$/i.test(head.form)) {
      Object.assign(t, {upos: 'ADP', deprel: 'case'});
      attach(t, next);
    } else if (next.upos === 'ADV' && /^(?:here|there)$/.test(nextTo) && localDirection.test(word) && base(t) === 'advmod' && next.head === t.id && base(next) === 'obl') {
      // The gardener over here: the parser attaches the place back to its modifier.
      attach(t, next);
    } else if (next.upos === 'ADV' && /^(?:here|there)$/.test(nextTo) && localDirection.test(word) && t.head === next.head &&
        /^(?:advmod|compound:prt)$/.test(t.deprel) && /^(?:advmod|obl)$/.test(base(next)) &&
        (head?.upos !== 'VERB' || t.head !== t.id - 1 || base(t) === 'advmod' &&
          (t.upos === 'ADP' || tokens.some(d => d.head === t.head && d.deprel === 'aux:pass'))) &&
        (t.deprel !== 'compound:prt' || listedParticle && !listedParticle(surface(head), word))) {
      // Sibling location modifiers belong together, but not a verb particle: wound up / here.
      attach(next, t);
    } else if (nextTo === 'the' && after && /^(?:hell|heck|fuck)$/.test(surface(after)) && /^(?:obj|compound|obl)$/.test(base(after))) {
      // Get the hell out, Sit the fuck down: it only swears between a verb and where to. But one can scare the hell out of somebody.
      const part = tokens[after.id], verb = tokens[(after.head === part?.id ? part : after).head - 1];
      if (!part || verb?.upos !== 'VERB' || !spaced(text, next, after) || !spaced(text, after, part) || !(/^(?:ADV|ADP)$/.test(part.upos) || direction.test(surface(part))) ||
          surface(tokens[part.id] ?? part) === 'of' && !/^(?:get|gets|getting|got|go|goes|going|went|gone|come|came|coming|stay|move)$/.test(surface(verb))) continue;
      if (verb === t) {
        if (part.head === t.id && direction.test(surface(part))) part.deprel = 'compound:prt';
        attach(t, next, after);
      } else if (t.head === verb.id && part.head === verb.id) attach(part, next, after);
    }
  }
}

function ranges(tokens, text) {
  const result = [];
  for (const { start, end } of [...tokens].sort((a, b) => a.start - b.start)) {
    const last = result.at(-1);
    const gap = last && text.slice(last[1], start), onset = gap?.match(/^\s+((\p{L}+)-)+$/u)?.[2];
    // The b-bomb, rock 'n' roll and a... shrink are one phrase each, although the parser never sees the stammer or the marks.
    if (last && (/^(?:\s*(?:(?:\.{2,}|…)\s+)?|[-‐‑]|\s+['’‘]|['’‘]\s+)$/.test(gap) || onset && text.slice(start).toLowerCase().startsWith(onset.toLowerCase()))) last[1] = end;
    else result.push([start, end]);
  }
  return result;
}

// Said, / "I can't wait.", Get / 'em: a mark that opens a word stays with it.
const opening = /(?:(?<=^|\s)\p{P}+|(?<![\p{L}\d])["“‘'([]+)$/u;
function emit(out, chunks, text, allChunks = true, named = []) {
  const starts = [];
  for (const [name, tokens] of chunks) {
    const spans = ranges(tokens, text);
    starts.push(...spans);
    // Unlabelled chunks still own tokens and contribute slash boundaries.
    if (name === null) continue;
    const annotation = name + '@' + spans.map(span => span.join(':')).join('+');
    // Inversion splits the displayed VP, not the tense annotation (Did / you / go?).
    // A particle left behind the object is part of that verb, not another one.
    if (name === 'verb') {
      const shown = spans.filter(([start, end]) => tokens.some(t => t.start >= start && t.end <= end && !particle(t)) || /\b(?:and|or|but)\s+$/i.test(text.slice(0, start)));
      for (const [start, end] of shown) out.chunk.push(`verb@${start}:${end}`);
      // The tense names the same pieces that the slashes leave, and each piece has one name.
      let unnamed = shown;
      for (const { name: form, words, object } of named) {
        const own = form ? unnamed.filter(([start, end]) => words.some(t => tokens.includes(t) && t.start >= start && t.end <= end)) : [];
        if (!own.length) continue;
        out.form.push(form + '@' + own.map(span => span.join(':')).join('+'));
        // What the verb before it wants has the name of that, and tells what kind of phrase it is besides.
        if (object) {
          out.role.push('object@' + own.map(span => span.join(':')).join('+'));
          out.also.push('to-infinitive@' + own.map(span => span.join(':')).join('+'));
        }
        unnamed = unnamed.filter(span => !own.includes(span));
      }
    } else if (allChunks) out.chunk.push(annotation);
    else if (name !== 'noun-phrase' && spans.length === 1) {
      // A residual NP has no resolved function. Keep its slash, not a guess at its name.
      const [start, end] = spans[0];
      // The word before it: remotely today and loudly there are two adverbials, but really well is one, and my family there is not.
      const near = chunks.flatMap(([, own]) => own).find(t => t.end <= start && /^\s*$/.test(text.slice(t.end, start)));
      const clustered = name === 'adverbial' && !(tokens.length === 1 && (apart.test(surface(tokens[0])) || /^(?:how|why|when|where)$/.test(surface(tokens[0])))) && (/(?:\bnot|\bstill|\byet)\s+$/i.test(text.slice(0, start)) || near?.upos === 'ADV' && /ly$/i.test(near.form) && (tokens[0].upos === 'ADV' && !spot.test(surface(tokens[0])) || near.head === tokens[0].id)
        || /^\s+(?:not|just|yet|enough|\w+ly)\b/i.test(text.slice(end)));
      // Why not / just ask?: a fixed unit keeps its name whatever stands behind it.
      if (!clustered || tokens.some(t => t.fixedRepair)) out.chunk.push(annotation);
    }
    if (Object.values(roles).includes(name) || name === 'complement') out.role.push(annotation);
  }
  starts.sort((a, b) => a[0] - b[0]);
  for (let i = 1; i < starts.length; i++) {
    // But / I-I never did: the slash stands before the stammer, which the parser never sees.
    const [own] = starts[i], onset = text.slice(starts[i - 1][1], own).match(/(?:(\p{L}+)-)+$/u);
    const start = onset && text.slice(own).toLowerCase().startsWith(onset[1].toLowerCase()) ? own - onset[0].length : own, before = text.slice(0, start);
    // Keep a suffix label, but never a slash inside the contraction or across sentence punctuation.
    // Well-plated is one word, whatever its halves are.
    if (!/[\s\p{P}]$/u.test(before) || /[\p{L}\d][-‐‑]$/u.test(before) || /^[’']/.test(text.slice(start)) && !/\s$/.test(before) ||
        /[.!?][\s\p{P}]*$/u.test(text.slice(starts[i - 1][1], start))) continue;
    const at = start - (before.match(opening)?.[0].length ?? 0);
    out.boundary.push('/@' + at + ':' + at);
  }
}

// verbs holds the verb groups found so far, each with the name of its tense and the ranges of its words.
export function mapDependencies(sentences, text, {allChunks = false, prefix = 0, verbs = [], listedParticle} = {}) {
  const out = labels();
  for (const { tokens: parsed } of sentences) {
    const tokens = parsed.map(t => {
      // A pronoun or a name is no conjunction, and neither is the that of a question: Is that you?, Is Tom there?
      // You is no my either: Are you really his brother?
      if (t.deprel === 'mark' && /^(?:PRON|PROPN)$/.test(t.upos) || t.deprel === 'nmod:poss' && t.head !== t.id + 1 && /^(?:i|you|he|she|it|we|they)$/.test(surface(t)) ||
          t.id === 2 && surface(t) === 'that' && be.test(surface(parsed[0])) && /^(?:mark|case)$/.test(t.deprel)) return { ...t, deprel: 'nsubj' };
      if (t.deprel === 'case' && /^(?:my|your|his|her|our|their)$/.test(surface(t))) return { ...t, deprel: 'nmod:poss' };
      // Are those my shoes?: my needs no those before it, so those are what is asked about.
      if (/^(?:this|that|these|those)$/.test(surface(t)) && /^det/.test(t.deprel) && /^(?:det|nmod:poss)$/.test(parsed[t.id]?.deprel) && parsed[t.id].head === t.head && be.test(surface(parsed[t.id - 2] ?? t))) return { ...t, upos: 'PRON', deprel: 'nsubj' };
      if (base(t) === 'nsubj' && surface(t) === 'there') return { ...t, deprel: 'expl' };
      // Who else knows: else is said of the word before it.
      if (surface(t) === 'else' && /^(?:PRON|ADV)$/.test(parsed[t.id - 2]?.upos) && parsed[t.id - 2].head !== t.id) return { ...t, head: t.id - 1, deprel: 'advmod' };
      // I'm not like you: after be, like is no verb.
      if (surface(t) === 'like' && t.upos === 'VERB' && parsed.some(d => d.head === t.id && base(d) === 'aux' && be.test(surface(d)))) return { ...t, upos: 'ADP' };
      // Is that you, Dad?: the copula belongs to what stands before the comma, not to the address behind it.
      const noun = base(t) === 'cop' && parsed[t.head - 1];
      const said = noun && parsed.find(d => d.start > t.end && d.end < noun.start && text.slice(d.end, noun.start).trim() === ',' &&
        (noun.deprel === 'conj' && noun.head === d.id || d.deprel === 'parataxis' && d.head === noun.id));
      // Is this your blood?: nothing but a verb has an auxiliary.
      const asks = !t.head && be.test(surface(t)) && /^(?:this|that|these|those)$/.test(surface(parsed[t.id] ?? t)) && /^det/.test(parsed[t.id].deprel) && /^(?:det|nmod:poss)$/.test(parsed[t.id + 1]?.deprel) && parsed[parsed[t.id].head - 1];
      if (asks?.head === t.id) return { ...t, head: asks.id, deprel: 'cop' };
      if (t.head && !parsed[t.head - 1].head && be.test(surface(parsed[t.head - 1])) && parsed[t.head]?.head === t.id && /^(?:this|that|these|those)$/.test(surface(parsed[t.head])) && /^det/.test(parsed[t.head].deprel) && /^(?:det|nmod:poss)$/.test(parsed[t.head + 1]?.deprel)) return { ...t, head: 0, deprel: 'root' };
      const copular = t.deprel === 'aux' && be.test(surface(t)) && /^(?:NOUN|PROPN|PRON|ADJ|NUM)$/.test(parsed[t.head - 1]?.upos);
      return { ...t, head: said ? said.id : t.head, deprel: copular ? 'cop' : t.deprel };
    });
    settleElision(tokens);
    // Inverted contracted auxiliaries leave their subject after n't, not in the preceding clause or predicate.
    for (const aux of tokens) {
      const neg = tokens[aux.id], who = tokens[aux.id + 1], after = tokens[aux.id + 2];
      if (aux.upos !== 'AUX' || !neg || surface(neg) !== "n't" || !who || !subjectPronoun.test(surface(who))) continue;
      if (settleShown(tokens, aux, neg, who)) continue;
      const before = tokens[aux.id - 2];
      if (before?.form === ',' && after?.form === '?') {
        const outer = aux.head === who.id ? who.head : aux.head;
        const head = outer < aux.id && !(outer && [aux, neg, who].some(d => d.id === outer || under(tokens, tokens[outer - 1], d))) ? outer : 0;
        Object.assign(aux, {head, deprel: head ? 'parataxis' : 'root'});
        Object.assign(neg, {head: aux.id, deprel: 'advmod'});
        Object.assign(who, {upos: 'PRON', head: aux.id, deprel: surface(who) === 'there' ? 'expl' : 'nsubj'});
      }
    }
    // He's not like that, In case you wonder: a preposition is the case of the noun behind it.
    for (const t of tokens) {
      const behind = base(t) === 'mark' && tokens.find(d => d.id > t.id && d.head === t.head && /^(?:obl|nmod)$/.test(d.deprel));
      if (behind && tokens.slice(t.id, behind.id - 1).every(d => d.head === behind.id && base(d) !== 'case')) Object.assign(t, { head: behind.id, deprel: 'case' });
      const noun = t.upos === 'ADP' && tokens.find(d => d.head === t.id && base(d) === 'obj' && d.id > t.id);
      const lead = tokens[t.id - (surface(tokens[t.id - 2] ?? t) === "n't" ? 3 : 2)];
      if (!noun || lead?.upos === 'AUX' && !be.test(surface(lead))) continue;
      for (const d of tokens) if (d.head === t.id && d !== noun) Object.assign(d, { head: noun.id }, base(d) === 'aux' && { deprel: 'cop' });
      Object.assign(noun, { head: t.head, deprel: /^(?:root|conj|ccomp|advcl|parataxis)/.test(t.deprel) ? t.deprel : 'obl' });
      Object.assign(t, { head: noun.id, deprel: 'case' });
    }
    // Where the hell is he, What the hell happened: the intensifier belongs to the question word, not to the verb.
    for (const t of tokens) {
      const [question, the, verb, subject] = [t.id - 3, t.id - 2, t.id, t.id + 1].map(i => tokens[i]);
      if (!question || !/^(?:who|what|which|where|when|why|how)$/.test(surface(question)) || surface(the) !== 'the' || the.head !== t.id) continue;
      const swears = /^(?:hell|heck|fuck)$/.test(surface(t));
      if (!swears && !(verb?.upos === 'AUX' && subject && (subject.deprel === 'nsubj' || subject.head > t.id && tokens[subject.head - 1]?.deprel === 'nsubj'))) continue;
      hang(tokens, t, question, 'flat');
    }
    // At the gate last night: a time without a preposition is said of the verb, whatever noun stands before it.
    for (const t of tokens) if (t.deprel === 'nmod:unmarked' && t.time && t.upos === 'NOUN' && tokens[t.head - 1].id < t.id && tokens.some(d => d.head === t.id && d.id < t.id && /^(?:last|next|this|that|every|each|all|yesterday|tomorrow)$/.test(surface(d))) && !/^(?:PRON|PROPN|NUM)$/.test(tokens[t.head - 1].upos)) t.deprel = 'obl:unmarked';
    settleLike(tokens);
    settleListed(tokens);
    settleThere(tokens);
    settleAll(tokens, text);
    settleInserted(tokens);
    settleMeasure(tokens, text);
    settleWhich(tokens);
    settleWay(tokens, text, listedParticle);
    settleAdjacent(tokens, text, listedParticle);
    settleFixed(tokens, text, listedParticle);
    settleLeft(tokens);
    settleSpan(tokens);
    settleGive(tokens, text);
    settleFor(tokens);
    settleDegree(tokens);
    // No two words may hang from each other below, where phrases are gathered from the top down.
    for (const t of tokens) if (under(tokens, t, t)) {
      const root = tokens.find(d => !d.head);
      Object.assign(t, root ? {head: root.id} : {head: 0, deprel: 'root'});
    }
    const children = new Map();
    for (const token of tokens) {
      if (!children.has(token.head)) children.set(token.head, []);
      children.get(token.head).push(token);
    }
    const kids = token => children.get(token.id) ?? [];
    const subtree = (root, follow) => [root, ...kids(root).filter(follow).flatMap(t => subtree(t, follow))];
    // Is not says no as isn't does: this not belongs to the verb before it.
    const negates = t => !!t && surface(t) === 'not' && (tokens[t.id - 2]?.upos === 'AUX' || be.test(surface(tokens[t.id - 2] ?? { form: '' })));
    // Live here rent-free, eat free of charge: free tells how it is done, as it tells how a thing is, unless the verb is one of being.
    const freely = t => surface(t) === 'free' && t.upos === 'ADJ' && (/^[-‐‑]$/.test(tokens[t.id - 2]?.form ?? '') || surface(tokens[t.id] ?? t) === 'of' && /^(?:charge|cost)$/.test(surface(tokens[t.id + 1] ?? t))) && tokens[t.head - 1]?.upos === 'VERB' && !linking.test(surface(tokens[t.head - 1])) && !kids(tokens[t.head - 1]).some(d => base(d) === 'cop');
    // What stands before a word and says how much, which or whose is a part of its phrase, in every phrase:
    // so many questions, right now, just a friend, a while ago, Aunt Agnes. Behind it only enough and else are.
    const modifies = t => {
      const head = tokens[t.head - 1], before = t.id < t.head, word = surface(t);
      // Then / see you, as in Then / I'll see / you.
      if (/^(?:VERB|AUX)$/.test(head.upos) || head.finite) return false;
      // Still, already and never speak of the time or the sentence and not of how wet: is / still / wet, but almost full.
      if (base(t) === 'advmod' && before && apart.test(word) && kids(head).some(d => base(d) === 'cop' && d.id < t.id)) return false;
      if (base(t) === 'advmod') {
        // The people upstairs complain, as in the man next door. But There's nobody upstairs.
        // On her way up.
        if (!before) return /^(?:enough|else)$/.test(word) || surface(head) === 'way' && t.id === head.id + 1 && /^(?:up|down|back|out|over)$/.test(word) || head.upos === 'ADJ' && direction.test(word) ||
          t.id === head.id + 1 && spot.test(word) && base(head) === 'nsubj' && (head.upos === 'NOUN' || /^(?:every|some|any|no)(?:body|one|thing)$/.test(surface(head))) && head.head > t.id && !kids(t).length;
        // We're all afraid: this all is we. But They're all right.
        if (negates(t) || /^(?:all|both|each)$/.test(word) && surface(head) !== 'right' && /^(?:are|were|'re)$/.test(surface(tokens[t.id - 2] ?? t)) && surface(tokens[t.id - 3] ?? t) !== 'you') return false;
        // A noun, a question word and a place have no degrees. Only the few adverbs that limit or measure them are theirs:
        // just a scratch, almost there, out here. The rest speaks of the sentence: It's probably him, Surely another came.
        if (!nominal.test(head.upos) && !direction.test(surface(head)) && !/^(?:where|when|why|how|just)$/.test(surface(head)) && !spot.test(surface(head))) return true;
        // Once upon a time, once a week. But He was once a king speaks of him.
        return limit.test(word) || word === 'no' && surface(tokens[t.id] ?? t) === 'more' || /^(?:any|no|some)where$/.test(word) && surface(tokens[t.id] ?? t) === 'near' || word === 'really' && t.id < head.id && kids(head).some(d => base(d) === 'cop' && d.id < t.id) || word === 'like' && head.upos === 'NUM' || direction.test(word) || kids(t).some(d => /^(?:than|to)$/.test(surface(d)) && base(d) === 'fixed') || word === 'once' && !kids(head).some(d => base(d) === 'cop') || word === 'so' && nominal.test(head.upos) && !/^(?:PUNCT|CCONJ)$/.test(tokens[t.id - 2]?.upos ?? 'PUNCT') ||
          !/^(?:here|there)$/.test(word) && kids(t).some(d => d.deprel === 'advmod');
      }
      // Either tea or milk, but both what they did and how.
      // She knows both where he went and why: a clause stands between the two.
      if (t.deprel === 'cc:preconj') return before && kids(head).some(d => d.deprel === 'conj' && joins(head, d) && tokens.slice(head.id, d.id).every(v => under(tokens, v, head)));
      // Mr. Lee, and Martha dear.
      if (t.deprel === 'nmod:desc') return before || t.id === head.id + 1 && /^(?:NOUN|PROPN)$/.test(head.upos);
      if (t.deprel === 'compound:prt') return !before && /^(?:ADJ|ADV)$/.test(head.upos);
      if (t.deprel === 'obl:unmarked') return before && /^(?:ADJ|ADV)$/.test(head.upos);
      // You guys, July 25th, my friend Eric.
      if (t.deprel === 'nmod:unmarked') return before || /^(?:PRON|PROPN|NUM)$/.test(head.upos);
      // At least one of us: behind a noun, a preposition phrase is its own.
      if (t.deprel === 'nmod') return before;
      return t.deprel === 'appos' && !before && /^(?:PROPN|NUM)$/.test(t.upos);
    };
    // Are you in or out?: two places, whatever the parser calls them, are joined as two nouns are.
    const joins = (a, b) => nominal.test(a.upos) && nominal.test(b.upos) || a.upos === b.upos || spot.test(surface(a)) && spot.test(surface(b)) || b.upos === 'PRON' && /^(?:ADJ|ADV)$/.test(a.upos);
    // One unbroken stretch of words around its root.
    const phrase = (root, cases = false) => {
      const parts = new Set(subtree(root, t => modifier.test(base(t)) || t.deprel === 'nmod:poss' ||
        (base(t) === 'case' ? owner.test(t.form) : base(t) === 'punct' && /^['’]s$/i.test(t.form)) ||
        (base(t) === 'case' && surface(t) === 'of' && t.start > root.end) ||
        (t.deprel === 'nmod' && t.start > root.end && kids(t).some(c => base(c) === 'case' && surface(c) === 'of')) || modifies(t)));
      for (const t of [...parts]) if (t === root ? cases : t.id < root.id) {
        for (const d of kids(t)) if (base(d) === 'case') for (const c of subtree(d, c => /^(?:fixed|advmod)$/.test(base(c)))) parts.add(c);
      }
      const within = t => !/^(?:nsubj|expl|aux|cop|mark|obj|iobj|obl|advcl|ccomp|parataxis|discourse|vocative)(?!:unmarked)/.test(t.deprel) &&
        (parts.has(tokens[t.head - 1]) || !!t.head && within(tokens[t.head - 1]));
      let first = root.id, last = root.id;
      // Two and a half hand jobs, a cold, wet day: whatever stands between a phrase and its own first word is inside it. So is
      // what is only groped for: with, like, nine people.
      for (let id = root.id - 1; id; id--) {
        const t = tokens[id - 1];
        if (parts.has(t)) first = id;
        else if (t.groped) continue;
        else if (t.upos === 'PUNCT' ? !(/^["“”'‘’‐‑-]$/.test(t.form) || t.form === ',' && base(tokens[id - 2] ?? t) === 'amod')
          : !within(t)) break;
      }
      while (parts.has(tokens[last]) || /^[-‐‑]$/.test(tokens[last]?.form) && parts.has(tokens[last + 1])) last++;
      // You and your mum, soup or salad: what a conjunction joins without a comma has one place in the sentence.
      for (let cc; (cc = tokens[last]) && base(cc) === 'cc';) {
        const other = tokens[cc.head - 1], pair = tokens[other?.head - 1];
        if (!other || base(other) !== 'conj' || pair !== root && !parts.has(pair) || !joins(pair, other) ||
            kids(other).some(d => /^(?:case|cop|nsubj|mark|aux)$/.test(base(d)) && !owner.test(d.form))) break;
        const joined = phrase(other);
        if (joined[0].id !== cc.id + 1) break;
        parts.add(other);
        last = joined.at(-1).id;
        // Signs of storms and power failures.
        while (parts.has(tokens[last])) last++;
      }
      return tokens.slice(first - 1, last);
    };
    // What are you talking about?: a preposition left behind is still the case of its word.
    const withCases = t => {
      const own = phrase(t, true);
      return [...own, ...kids(t).filter(d => base(d) === 'case' && !own.includes(d))];
    };
    // He is at home and He's at home: a phrase that a preposition opens is named by its form, whatever its tree says of be.
    // What is it for?: a preposition left behind be is no part of what is asked.
    // This is why I drink, That's how it was done: what such a word asks about belongs to the clause behind it. That's where he is.
    // Nor is it where you need to be. That isn't why I called: the parser can hang why from that clause.
    const opened = t => /^(?:why|how|where|when)$/.test(surface(t)) && !/^(?:VERB|AUX)$/.test(tokens[t.id]?.upos) && (base(t) === 'advmod' && t.head > t.id && tokens[t.head - 1].upos === 'VERB' && !be.test(surface(tokens[t.head - 1])) || kids(t).some(d => d.id > t.id && /^(?:acl|advcl|ccomp)$/.test(base(d)) && ![d, ...kids(d).filter(v => base(v) === 'xcomp')].some(v => be.test(surface(v)))));
    // There they are!, Here we are: ahead of whoever it is, such a word shows where to look.
    const arrives = t => /^(?:here|there)$/.test(surface(t)) && tokens[t.id]?.upos === 'PRON' && base(tokens[t.id]) === 'nsubj' && be.test(surface(tokens[t.id + 1] ?? t)) && kids(t).includes(tokens[t.id]);
    const predicate = t => opened(t) ? add('adverbial', phrase(t)) : add(kids(t).some(d => base(d) === 'case' && d.id < t.id && !owner.test(d.form) && !(d.upos === 'ADV' && limit.test(surface(d))))
      ? 'prepositional-phrase' : arrives(t) ? 'adverbial' : 'complement', /^(?:what|who|whom|which|where)$/.test(surface(t)) ? phrase(t, true) : withCases(t));
    // The word that this one belongs to names them both.
    const relates = t => {
      const before = tokens[t.id - 2], verb = tokens[t.head - 1];
      if (!before) return false;
      // Was that when you heard it?
      if (/^(?:that|this|it)$/.test(surface(before)) && tokens[before.id - 2] && /^(?:is|was)$/.test(surface(tokens[before.id - 2])) && !/^(?:NOUN|PRON|PROPN)$/.test(tokens[before.id - 3]?.upos)) return true;
      // I don't know when he left.
      if (verb.deprel === 'advcl' && tokens[verb.head - 1] === before && /^(?:know|knew|known|wonder|remember|forg[eo]t|ask|guess)(?:s|ed|ing)?$/.test(surface(before))) return true;
      if (be.test(surface(before)) && before.upos !== 'PART' && surface(before) !== 'been' && base(before) !== 'aux') return tokens.some(d => base(d) === 'nsubj' && d.id < before.id && (d.head === before.id || d.head === before.head));
      const noun = before.upos === 'NOUN' && (before.time || /^(?:season|era|age|period|phase)$/.test(surface(before))) ? before : null, the = !!noun && kids(noun).some(d => surface(d) === 'the');
      return !!noun && noun.deprel !== 'obl:unmarked' && (base(noun) !== 'obl' || the) && (the || !tokens.some(d => surface(d) === 'it' && d.head === noun.id));
    };
    const inside = t => tokens.some(d => d !== t && !used.has(d) && phrase(d).includes(t));
    const cry = t => base(t) === 'discourse' || t.upos === 'INTJ' && base(t) !== 'vocative';
    // Oh, / thank you stays apart from what is cried before it.
    const exclaims = t => t.upos === 'INTJ' && !t.greeting && !(tokens[t.id - 2]?.form === ',' && /^\p{Lu}/u.test(t.form) && !/^(?:god|jesus|christ|lord)$/.test(surface(t)));
    const chunks = [];
    const used = new Set();
    const add = (name, parts) => {
      const available = (name === 'verb' ? parts.flatMap(t => negates(tokens[t.id]) && !parts.includes(tokens[t.id]) ? [t, tokens[t.id]] : [t]) : parts).filter(t => !used.has(t));
      if (!available.length) return;
      chunks.push([name, available]);
      for (const t of available) used.add(t);
    };
    // The money, I gave to Frank; Everyone he met, he charmed: what goes ahead of a comma and of somebody else's clause has no
    // name there. But Last night, I heard a noise tells when, and in What he did, I can't forgive the what has a place of its own.
    const fronted = t => {
      if (!(nominal.test(t.upos) || t.upos === 'DET' && t.head > t.id && !modifier.test(base(t)) || t.upos === 'ADJ' && kids(t).some(d => d.deprel === 'nmod')) || t.time && t.upos !== 'NUM' || kids(t).some(d => d.id < t.id && base(d) === 'case' && !owner.test(d.form))) return false;
      const own = phrase(t), comma = tokens.slice(own.at(-1).id).find(d => d.form === ','), behind = comma && tokens.slice(own.at(-1).id, comma.id - 1);
      if (!comma || !behind.every(d => under(tokens, d, t)) || behind.length && /^(?:what|who|which)(?:ever)?$/.test(surface(own[0])) || !tokens.slice(0, own[0].id - 1).every(d => /^(?:INTJ|PUNCT|CCONJ)$/.test(d.upos))) return false;
      const who = tokens.slice(comma.id).find(d => /^nsubj/.test(d.deprel)), verb = who && tokens[who.head - 1];
      if (!who || verb.id < who.id || phrase(who)[0].id !== comma.id + 1 || tokens[phrase(who).at(-1).id]?.form === ',' || speaks.test(surface(verb))) return false;
      // Every single one, he naps: one what, or when, only the last line knows.
      if (t.deprel === 'obl:unmarked') return t.upos === 'NOUN' && surface(t) !== 'one' && t.head === verb.id && kids(t).some(d => /^(?:det|nmod:poss)/.test(d.deprel)) && !kids(t).some(d => base(d) === 'nummod') && !/^(?:way|life|lives|place|thing|moment|distance)$/.test(surface(t)) && !kids(verb).some(d => /^(?:obj|ccomp|xcomp|cop)$/.test(base(d)));
      return /^(?:obj|nsubj|dislocated)$/.test(base(t)) && t.head === verb.id || !t.head && under(tokens, verb, t);
    };
    // He said "sorry," "Never" is a long time: a word or a piece in quotes has the name of the place that it stands in.
    // What is a clause of its own there keeps its names.
    for (const {0: quote, 1: inner, index} of text.matchAll(/["“]([^"“”]+)["”]/g)) {
      const said = d => /[\p{L}\d]/u.test(d.form), own = tokens.filter(d => said(d) && d.start > index && d.end < index + quote.length);
      // The quote can hold more than this sentence, or a comma of its own.
      if (!own.length || /[\p{L}\d]/u.test(text.slice(index, own[0].start) + text.slice(own.at(-1).end, index + quote.length)) || /[,;.!?…]\s*[\p{L}\d]/u.test(inner) ||
          own.some(d => d.upos === 'AUX' || d.upos === 'VERB' && base(d) !== 'obj')) continue;
      const before = tokens.findLast(d => said(d) && d.end <= index), after = tokens.find(d => d.start >= index + quote.length);
      const verb = before?.upos === 'VERB' ? before : before && speaks.test(surface(tokens[before.head - 1] ?? before)) && /^i?obj$/.test(base(before)) ? tokens[before.head - 1] : null;
      if (verb && !be.test(surface(verb)) && (speaks.test(surface(verb)) || own.length > 1 && own.some(d => d.head === verb.id && base(d) === 'obj')) && !kids(verb).some(d => d.deprel === 'aux:pass')) {
        add('object', own);
        // Told me "never": me is the one who is told it.
        for (const d of own) if (d.head === verb.id) d.deprel = 'obj';
      }
      else if (/^(?:VERB|AUX)$/.test(after?.upos) && (!before || /^(?:AUX|CCONJ|SCONJ)$/.test(before.upos))) add('subject', own);
    }
    // A list that and or or ends, whatever hangs from what.
    const listed = first => kids(first).some(d => base(d) === 'conj' && (kids(d).some(c => base(c) === 'cc') || listed(d)));
    // Reserve addresses before a mistaken object or subject can claim them.
    // A carried-over clause need not have a comma before the new cue's address.
    for (const t of tokens) {
      if (used.has(t)) continue;
      if (base(t) === 'vocative' || fronted(t)) add(null, phrase(t));
      else if (surface(t) === 'you' && t.deprel !== 'det' && /^(?:NOUN|PROPN|VERB)$/.test(tokens[t.id]?.upos ?? '') &&
          /^(?:parataxis|vocative)$/.test(tokens[t.id].deprel) && /^[.!]$/.test(tokens[t.id + 1]?.form ?? '') &&
          verbs.some(v => v.name === 'imperative' && v.ranges.at(-1)[1] <= t.start) &&
          !kids(tokens[t.id]).some(d => d !== t && /^(?:nsubj|obj|aux|cop)$/.test(base(d)))) {
        // An address after a command is not a second clause. Leave its existing word boundaries alone.
        add(null, [t]);
        add(null, [tokens[t.id]]);
      } else if (/^(?:NOUN|PROPN|INTJ|ADJ)$/.test(t.upos) && !modifier.test(base(t))) {
        const whole = phrase(t), parts = prefix && t.start >= prefix ? whole.filter(v => v.start >= prefix) : whole;
        const start = parts[0].start, end = parts.at(-1).end;
        const carried = prefix && start >= prefix && !text.slice(prefix, start).trim() && /^[A-Z]/.test(t.form);
        const duplicate = t.deprel === 'nsubj' && kids(tokens[t.head - 1]).some(d => d !== t && d.deprel === 'nsubj');
        const row = kids(t).some(d => base(d) === 'conj' || carried && base(d) === 'appos');
        const next = tokens[parts.at(-1).id], commaAfter = next?.form === ',', after = commaAfter ? tokens[next.id] : next;
        const subjectFollows = after?.deprel.startsWith('nsubj') && after.head > after.id && !parts.includes(tokens[after.head - 1]);
        const atOpening = start === tokens[0].start || carried;
        const possessor = kids(t).some(d => d.deprel === 'nmod:poss');
        const detached = atOpening && subjectFollows && !/^(?:obl|advmod)$/.test(base(t)) &&
          !kids(t).some(d => d.start >= start && /^(?:case|acl)/.test(d.deprel)) &&
          (commaAfter && (t.upos === 'PROPN' || possessor || base(t) === 'dislocated') ||
            possessor && duplicate && /^(?:PRON|PROPN)$/.test(after.upos));
        const secondObject = commaAfter && subjectFollows && base(t) === 'obj' && kids(tokens[t.head - 1]).some(d => d.id < t.id && d.deprel === 'obj');
        const initial = !row && commaAfter && roles[base(t)] && (carried || duplicate && atOpening);
        // No object follows a comma: I told her, Frank. Neither does a bare nominal complement after a complete verb.
        const final = (duplicate || base(t) !== 'nsubj') && text.slice(0, start).trimEnd().endsWith(',') &&
          /^\s*(?:[,.!?]|$)/.test(text.slice(end)) && (roles[base(t)] && t.upos !== 'ADJ' || t.deprel === 'obl:unmarked' && t.upos === 'PROPN' && !t.time ||
            /^(?:conj|xcomp)$/.test(base(t)) && !(base(t) === 'conj' && joins(tokens[t.head - 1], t) && listed(tokens[t.head - 1])) && !kids(t).some(d => /^(?:case|cc)$/.test(base(d))) &&
            (t.upos === 'PROPN' || possessor || nominal.test(t.upos) && /^\s*[.!?]/.test(text.slice(end))));
        // MAN 1: on a line of its own names the speaker, even after an unfinished line.
        const cue = roles[base(t)] && /\n[ \t]*$/.test(text.slice(0, start)) && /^:(?=\s|$)/.test(text.slice(end));
        // One comma never parts a subject from its verb: Boys and girls, come on.
        const called = subtree(t, d => parts.includes(d) || /^(?:conj|cc)$/.test(base(d)) || modifier.test(base(d)));
        const comma = tokens[Math.max(...called.map(d => d.id))];
        const verb = comma?.form === ',' && tokens.slice(comma.id).find(d => d.upos !== 'INTJ');
        const opening = tokens.every(d => d.id > t.id || d.head === t.id || called.includes(d) || /^(?:INTJ|PUNCT|CCONJ)$/.test(d.upos));
        // But And the winner, is John only pauses: nobody is called by an article.
        const parted = base(t) === 'nsubj' && opening && verb && (verb.id === t.head || verb.head === t.head && /^(?:aux|cop)$/.test(base(verb))) &&
          (kids(tokens[t.head - 1]).some(d => d !== t && base(d) === 'nsubj') || surface(verb) === 'be' || !be.test(surface(verb)) || !kids(t).some(d => d.deprel === 'det'));
        // You will be, son. An adjective before an address can be tagged as a separate object. The answer is, money only pauses.
        const copulaAddress = nominal.test(t.upos) && tokens[t.id - 2]?.form === ',' && base(tokens[t.id - 3] ?? t) === 'cop' && tokens[t.id - 3].head === t.id &&
          (/^(?:sir|ma'am|madam)$/.test(surface(t)) || !kids(t).some(d => base(d) === 'nsubj' && d.upos !== 'PRON'));
        const vocativeTail = base(next ?? t) === 'vocative' && text.slice(0, start).trimEnd().endsWith(',') && /^\s*(?:[.!?]|$)/.test(text.slice(next.end));
        if (parted) add(null, called);
        else if (initial || detached || secondObject || final || cue || copulaAddress || vocativeTail) add(null, detached ? whole : parts);
      }
    }
    const addresses = new Set(chunks.flatMap(([name, parts]) => name === null ? parts : []));
    // Even if, ever since, as long as, what if: an adverb or a bare question word right before a conjunction is part of it.
    for (const t of tokens) {
      const clause = tokens[t.head - 1], before = tokens[t.id - 2];
      if (used.has(t) || !before || used.has(before) || !(base(t) === 'mark' && /^(?:SCONJ|ADP|ADV)$/.test(t.upos) || surface(t) === 'when' && clause?.deprel === 'advcl')) continue;
      const lead = phrase(before), own = subtree(t, d => base(d) === 'fixed');
      if (surface(t) === 'as' && before.upos === 'ADV' && clause.head === before.id && /^(?:as|so)$/.test(surface(lead[0]))) {
        // As soon as possible has no clause behind it. As swiftly / as they had come tells how first.
        if (kids(clause).length === 1) add('adverbial', [...lead, ...own, clause]);
        else if (/^(?:soon|long|far|much)$/.test(surface(before))) add('conjunction', [...lead, ...own]);
        else add('adverbial', lead), add('conjunction', own);
      }
      // Long before he came tells how long, as two days before he came does.
      else if (before.deprel === 'advmod' && (before.head === t.head || before.head === t.id) && /^(?:before|after)$/.test(surface(t)) && /^(?:long|shortly|soon|immediately|well)$/.test(surface(before))) add('adverbial', lead), add('conjunction', own);
      else if (before.deprel === 'advmod' && (before.head === t.head || before.head === t.id) && (surface(t) === 'that' || !/^(?:so|then|now)$/.test(surface(before))) ||
          surface(t) === 'if' && /^(?:PRON|DET)$/.test(before.upos) && (!roles[base(before)] || surface(before) === 'what') || surface(t) === 'as' && /^(?:long|soon)$/.test(surface(before)) && before.id > 1 && /^(?:as|so)$/.test(surface(tokens[before.id - 2])) &&
          surface(tokens[t.id] ?? t) !== 'to' && surface(tokens[before.id - 3] ?? t) !== 'just') add('conjunction', [...lead, ...own]);
    }
    // Keep the words of one verb together before a role claims any of them: I don't mind, wouldn't be happy.
    const prenominalGerund = t => t.upos === 'VERB' && base(t) === 'compound' && t.head > t.id && /ing$/i.test(t.form) && nominal.test(tokens[t.head - 1].upos);
    // I'd like to go, She tried to open it: the infinitive is what the verb before it wants. It is not where that verb has an
    // object of its own and the infinitive says what that one is to do (I want him to go, I asked her to leave), nor behind a
    // passive (He was told to go), nor behind a verb that only seems, gets or comes to (It seems to work, I got to know him),
    // that has to (I have to go) or is to (I am to be his heir, you supposed to go), or that says why somebody goes or stops
    // (She stopped to rest), nor behind one that takes no object in that sense (They fought to stay alive, I'm dying to know).
    const lacks = /^(?:(?:seem|appear|happen|tend|turn|stay|remain|rush)(?:s|ed|es|ing)?|prove[ds]?|proven|proving|chance[ds]?|chancing|stop(?:s|ped|ping)?|hurr(?:y|ies|ied|ying)|comes?|came|coming|go(?:es)?|went|gone|going|gets?|got|gotten|getting|grows?|grew|grown|growing|fights?|fought|fighting|dying|(?:struggle|hesitate)[ds]?|struggling|hesitating|yearn(?:s|ed|ing)?|ha(?:ve|s|d|ving)|ought|supposed|destined|bound|obliged|am|is|are|was|were|be|been|being|'(?:m|s|re))$/;
    const named = verbs.map(({ name, ranges }) => {
      const words = tokens.filter(t => !t.fixedRepair && !t.separateVerb && !prenominalGerund(t) && ranges.some(([a, b]) => t.start >= a && t.end <= b));
      // To be a slave, to be lonely: what the parser takes for the complement of the verb before it carries the to, with be beside it.
      const to = name === 'to-infinitive' && words.find(t => base(t) === 'mark' && surface(t) === 'to'), verb = to && tokens[to.head - 1], head = verb?.deprel === 'xcomp' && tokens[verb.head - 1];
      return { name, words, object: !!head && head.upos === 'VERB' && head.id < verb.id && !lacks.test(surface(head)) &&
        !kids(head).some(d => /^(?:i?obj|aux:pass|nsubj:pass)$/.test(d.deprel)) && !kids(verb).some(d => base(d) === 'nsubj') };
    });
    for (const { words } of named) if (words.length > 1) add('verb', words);
    // Be has one subject. What follows it, or follows the subject of a question, is said of that subject:
    // No, it's no problem.; Is that your mom or your aunt?; but There's a problem.; What's her name?
    const first = parts => Math.min(...parts.map(d => d.id));
    // What stands before a token, past plain adverbs. How and why open a clause of their own.
    const previous = id => {
      let d = tokens[id - 2];
      while (d && (d.upos === 'PART' || d.upos === 'ADV' && !/^(?:why|how|when|where)$/.test(surface(d)))) d = tokens[d.id - 2];
      return d;
    };
    const subjectEnding = last => last && tokens.find(d => (d.deprel === 'nsubj' || base(d) === 'expl' && surface(d) === 'it') &&
      !addresses.has(d) && phrase(d).includes(last) && phrase(d).every(p => p.id <= last.id));
    const predicative = t => {
      const own = phrase(t), last = previous(first(own));
      // Whatever it was it's strange: with a be of its own behind it, a word is the next subject.
      if (/^(?:aux|cop)/.test(tokens[Math.max(...own.map(d => d.id))]?.deprel)) return false;
      if (last && be.test(surface(last))) return /^(?!who$|what$|which$)/.test(surface(subjectEnding(previous(last.id)) ?? { form: 'what' }));
      const subject = subjectEnding(last), verb = subject && tokens[first(phrase(subject)) - 2];
      return !!verb && be.test(surface(verb)) && (t.head === verb.id || t.head === verb.head) && !subjectEnding(previous(verb.id));
    };
    // There seems to be a mistake: the subject hangs on the last verb.
    const postponed = head => {
      const subject = kids(head).find(d => d.deprel === 'nsubj' && surface(d) !== "n't");
      const next = !subject && kids(head).find(d => d.deprel === 'xcomp');
      return next ? postponed(next) : [head, subject];
    };
    // The parser calls the one that is told or paid an indirect object even where the verb has no other: Trust me.
    // Another one stands beside it, follows as a clause, or went ahead: What did he tell you?, the thing I wanted to tell you.
    const receives = t => {
      const verb = tokens[t.head - 1], told = tells.test(surface(verb));
      const other = d => d !== t && !addresses.has(d);
      // I'd tell you if I knew tells nothing yet, and Tell me if it hurts and He wouldn't tell me if it was true ask whether.
      const past = d => verbs.some(v => /past/.test(v.name) && v.ranges[0][0] >= Math.min(d.start, ...kids(d).map(c => c.start)) && v.ranges[0][0] <= d.start);
      const unreal = d => kids(d).some(c => surface(c) === 'if') && kids(verb).some(c => /^(?:would|'d)$/.test(surface(c)) && base(c) === 'aux' && !(surface(tokens[c.id]) === "n't" && kids(verb).some(s => base(s) === 'nsubj' && s.id < c.id))) && !kids(verb).some(c => /^(?:not|never)$/.test(surface(c))) && past(d);
      const comma = d => /,/.test(text.slice(t.end, tokens.find(v => v.id > t.id && (v === d || v.head === d.id) && v.upos !== 'PUNCT').start));
      if (kids(verb).some(d => d.id < t.id && base(d) === 'iobj' && other(d))) return false;
      // Remind me why I'm here: an adverb with a subject of its own is a clause.
      if (/^g[ia]v/.test(surface(verb)) || kids(verb).some(d => other(d) && (/^i?obj$/.test(base(d)) || d.id > t.id && (base(d) === 'ccomp' && !unreal(d) && !(d.upos === 'INTJ' && comma(d)) || base(d) === 'advmod' && kids(d).some(c => c.deprel === 'nsubj') ||
          (base(d) === 'parataxis' || /^(?:yes|no)$/.test(surface(d))) && !comma(d) ||
          // Tell me why.: a question word alone is what is told, as the clause behind it would be.
          told && base(d) === 'advmod' && /^\s+(?:(?:exactly|just|precisely)\s+)?(?:why|how|where|when)\b[\w\s]*$/i.test(text.slice(t.end, d.end)) ||
          base(d) === 'advcl' && !unreal(d) && (told ? /^\s+(?:if|whether|why)\b/i : /^\s+why\b/i).test(text.slice(t.end)))))) return true;
      for (let up = verb; told && up; up = base(up) === 'xcomp' ? tokens[up.head - 1] : null) {
        // I'll tell them to go, all right? asks and tells nothing.
        if (kids(up).some(d => d.id > t.id && (base(d) === 'ccomp' && !unreal(d) && d.upos !== 'INTJ' || base(d) === 'parataxis' && (/^(?:VERB|AUX)$/.test(d.upos) || kids(d).some(c => /^(?:nsubj|expl|cop)/.test(c.deprel)))))) return true;
      }
      for (let up = verb; up; up = /^[xc]comp$/.test(base(up)) ? tokens[up.head - 1] : null) {
        if (up !== verb && kids(up).some(d => d.id < up.id && base(d) === 'obj')) return true;
        // The man who paid me lacks a subject, and the guy you told me about the object of about.
        if (up.deprel === 'acl:relcl') return kids(up).some(d => d.deprel === 'nsubj' && !/^(?:who|that|which)$/.test(surface(d))) &&
          !kids(verb).some(d => d.id > t.id && d.upos === 'ADP' && d.deprel !== 'compound:prt');
      }
      return false;
    };
    // The ship was christened the Aurora, That's called a crossbow: what is said behind a passive is what somebody or something
    // is made or called, but for the verbs that take two objects and leave one of them there: He was given a week.
    const calls = t => t.id > t.head && !/sel(?:f|ves)$/.test(surface(t)) && kids(tokens[t.head - 1]).some(d => d.deprel === 'aux:pass' && !tokens.slice(d.id, t.head - 1).some(v => base(v) === 'mark' || /^(?:who|that|which|what)$/.test(surface(v)))) && !/^did$/.test(surface(tokens[t.head - 1])) && !gives.test(surface(tokens[t.head - 1])) &&
      // She's been taken care of: with something left to say of whom, care is what was taken.
      !(tokens[t.id]?.upos === 'ADP' && (!tokens[t.id + 1] || !tokens.some(d => d.head === t.id + 1 || d.id === tokens[t.id].head && d.id > t.id + 1)));
    for (const t of tokens) {
      if (used.has(t) || surface(t) === "n't") continue;
      const next = tokens[t.id];
      if (next && !used.has(next) && /^(?:you (?:know|see)|i mean)$/.test(surface(t) + ' ' + surface(next)) && /^(?:PUNCT|CCONJ|INTJ)$/.test(tokens[t.id - 2]?.upos ?? 'PUNCT') &&
          !(surface(next) === 'see' && !tokens.some(d => d !== next && /^(?:VERB|AUX)$/.test(d.upos))) && (tokens[next.id]?.form === ',' || tokens[t.id - 2]?.form === ',' && (!tokens[next.id] || /^[.!?]/.test(tokens[next.id].form)))) {
        add(null, [t, next]);
      }
      if (base(t) === 'expl' && surface(t) === 'there' && kids(t).some(d => d.deprel === 'nsubj')) {
        // Was she there?, Who was there with you?: the parser hangs her on there, which is the place she was.
        add(be.test(surface(tokens[t.id - 2] ?? t)) ? 'complement' : 'adverbial', [t]);
      } else if (base(t) === 'expl' && surface(t) === 'there') {
        const [head, nsubj] = postponed(tokens[t.head - 1]);
        // There exists no cure, Down in the valley there lies a village: with somebody or something not known yet, other verbs
        // tell what there is as well, but for There goes a good man, which points.
        const shown = nsubj ?? kids(head).find(d => d.deprel === 'obj'), known = shown && (shown.upos === 'PROPN' || /^(?:PRON|DET)$/.test(phrase(shown)[0].upos) && !/^(?:an?|no|some|any|another|many|much|every|each|(?:no|some|any|every)(?:body|thing|one)|one|nothing)$/.test(surface(phrase(shown)[0])));
        const existential = be.test(surface(head)) || !!shown && !known && head.id > t.id && (!points.test(surface(head)) || kids(head).some(d => d.id < t.id && /^(?:obl|advmod)$/.test(base(d))));
        // There's always tomorrow, There's so much to do: with no other noun, what follows be is there.
        const subject = nsubj ?? kids(head).find(d => d.deprel === 'obj' || existential && t.id < d.id && head.id < d.id &&
          (d.deprel === 'obl:unmarked' || d.deprel === 'advmod' && (d.upos === 'ADJ' || /^(?:much|many|little|more|less|enough)$/.test(surface(d)))) &&
          tokens.slice(Math.max(head.id, t.id), first(phrase(d)) - 1).every(b => /^(?:ADV|PART)$/.test(b.upos)));
        // Are you there?: a subject before there leaves there as the place.
        const placed = subject && subject.start < t.start;
        // In "there she stood" and "there goes the bus", there denotes a place. In There's a bug and Is there a bug?
        // it only holds the place of the subject, which is the noun that be agrees with.
        // Who was there? asks who was at that place, but How many are there? and What's there to see? how much or what there is.
        const present = !t.holds && placed && be.test(surface(head)) && head.id < t.id;
        add(present ? /^(?:how|what)$/.test(surface(phrase(subject)[0])) ? null : 'complement' : !t.holds && subject && (!existential || placed || subject.start < head.start) ? 'adverbial' : null, [t]);
        if (subject) add('subject', phrase(subject));
      }
      // What I need is a drink, That's what I mean: what is named by its place in its own clause.
      const who = /^what(?:ever)?$/.test(surface(t)) && tokens.slice(t.id).find(d => base(d) === 'nsubj'), clause = who && tokens[who.head - 1];
      const own = clause && !kids(t).some(d => base(d) === 'case' && d.id < t.id) && !(clause.head === t.id && kids(clause).some(d => base(d) === 'ccomp')) && clause.id >= who.id && who.id > t.id && phrase(who)[0].id === t.id + (owner.test(tokens[t.id].form) ? 2 : 1) && (clause.deprel === 'acl:relcl' && clause.head === t.id || base(t) === 'nsubj' && t.head > clause.id && !/^(?:aux|cop)/.test(clause.deprel)) && clause;
      if (own) {
        const said = be.test(surface(own)) || kids(own).some(d => base(d) === 'cop' && d.id < own.id) && !kids(own).some(d => d.id > own.id && d.upos === 'ADP');
        add(said ? 'complement' : 'object', phrase(t));
        continue;
      }
      const cries = t.cried && kids(t).find(d => base(d) === 'acl');
      if (cries) {
        add(be.test(surface(cries)) ? 'complement' : 'object', phrase(t));
        continue;
      }
      if (t.deprel === 'nsubj') {
        const head = tokens[t.head - 1], subjects = kids(head).filter(d => d.deprel === 'nsubj');
        const cop = be.test(surface(head)) ? head : [head, ...subjects].flatMap(kids).find(d => base(d) === 'cop');
        // A fronted question word is predicative: Who is that?, Who else could it be?, What kind of animal would that be?
        const asked = cop && t.start < cop.start && /^(?:who|what|which)$/.test(surface(phrase(t)[0])) && [...subjects, ...kids(t).filter(d => d.deprel === 'nsubj')].some(d => d.start > t.end);
        // What it is they need: they stand behind be, but in a clause of their own.
        if (asked || predicative(t) && !(base(head) === 'acl' && head.id > t.id)) add('complement', phrase(t));
      }
      // Is that your car?: the parser hangs the subject on the noun, so that noun is what is said of it.
      if (roles[base(t)] && kids(t).some(d => d.deprel === 'nsubj' && d.upos === 'PRON')) {
        add('complement', phrase(t));
        continue;
      }
      const name = t.asked ? 'object' : roles[base(t)] ?? (base(t) === 'expl' && surface(t) === 'it' ? 'subject' : null);
      // What do you want to be?: with nothing behind it, the last be is said of what is asked.
      const lacks = v => be.test(surface(v)) ? !kids(v).some(d => d.id > v.id && /^(?:nsubj|obj|obl|xcomp|ccomp|advmod)/.test(d.deprel)) : kids(v).some(d => base(d) === 'xcomp' && lacks(d));
      const becomes = base(t) === 'obj' && t.id < t.head && /^(?:who|what|which)$/.test(surface(phrase(t)[0])) && lacks(tokens[t.head - 1]);
      // That's it, It's 3:30: be has no object.
      if (name) add(becomes || /^i?obj$/.test(base(t)) && (be.test(surface(tokens[t.head - 1])) || calls(t)) ? 'complement' : name === 'indirect-object' && !receives(t) ? 'object' :
        name === 'object' && tells.test(surface(tokens[t.head - 1])) && kids(tokens[t.head - 1]).some(d =>
          d.id > t.id && base(d) === 'ccomp' && /^\s+(?:why|how|where|when|what|who|which|whether)\b/i.test(text.slice(t.end))) ? 'indirect-object' : name, phrase(t));
    }
    // Ships in the harbor and soldiers on the walls: what is joined from afar has the name of what it is joined to.
    const echo = () => { for (const t of tokens) {
      if (used.has(t) || t.deprel !== 'conj' || !nominal.test(t.upos) || kids(t).some(d => /^(?:case|cop|nsubj|mark)$/.test(base(d)))) continue;
      const first = tokens[t.head - 1], role = chunks.find(([, parts]) => parts.includes(first))?.[0];
      // Five in my legs and my stomach, bid Philippa or Penelope farewell: who knows where these belong.
      if (!kids(t).some(d => d.id > t.id && /^(?:nmod|acl)/.test(d.deprel)) && tokens.slice(first.id, t.id - 1).some(d => base(d) === 'case' && !owner.test(d.form)) ||
          t.upos === 'PROPN' && kids(t).some(d => base(d) === 'flat' && !capital.test(d.form) && d.upos !== 'NUM')) continue;
      // Short on food, water and medicine: a list in a preposition phrase names each of its words as the first one is.
      const names = /^(?:subject|(?:indirect-)?object|complement)$/.test(role) || role === 'prepositional-phrase' && kids(first).some(d => base(d) === 'case' && d.id < first.id && !owner.test(d.form));
      if ((nominal.test(first.upos) || roles[base(first)]) && names && (kids(t).some(d => base(d) === 'cc') || listed(first))) add(role, phrase(t));
    } };
    echo();
    for (const t of tokens) {
      const dependents = kids(t);
      // The verb of a wanted man is a part of the noun phrase.
      if (surface(t) === "n't" || t.fixedRepair || t.deprel === 'amod' && t.head > t.id || prenominalGerund(t)) continue;
      // For joining us, instead of helping: the preposition stays with what is done, as the to of to join does.
      const opens = d => d.id < t.id && [d, ...kids(d)].some(c => c.gerund === true) && !dependents.some(c => base(c) === 'nsubj' && c.id > d.id) &&
        (t.upos === 'VERB' || dependents.some(c => /^(?:aux|cop)$/.test(base(c)) && c.id > d.id));
      const aux = dependents.filter(d => ['aux', 'cop'].includes(base(d)) ||
        d.deprel === 'compound:prt' || (base(d) === 'mark' && surface(d) === 'to') || opens(d)).flatMap(d => opens(d) ? subtree(d, c => base(c) === 'fixed') : d.deprel === 'compound:prt' ? subtree(d, c => base(c) === 'advmod' && /^(?:right|straight|back)$/.test(surface(c))) : [d]);
      if (t.upos !== 'VERB' && !be.test(surface(t)) && !negates(t) && dependents.some(d => base(d) === 'cop')) {
        predicate(t);
      } else if (base(t) === 'xcomp' && !freely(t) && (/^(ADJ|NOUN|PROPN)$/.test(t.upos) || /^(NUM|PRON|ADV|ADP)$/.test(t.upos) && be.test(surface(tokens[t.head - 1])))) {
        predicate(t);
      }
      const verbal = t.upos === 'VERB' || t.upos === 'AUX' && !['aux', 'cop'].includes(base(t));
      if (verbal || aux.length) {
        // I'm here, you're there; Is that why you ran?: a be of its own is no auxiliary of another verb.
        // So is the be of This is for helping you.
        const others = verbal ? aux.filter(d => base(d) === 'cop' || d.upos === 'VERB' || base(d) === 'aux' && dependents.some(c => c.id > d.id && opens(c))) : [];
        for (const d of others) add('verb', [d]);
        const group = verbal ? [t, ...dependents.filter(d => d.fixedRepair), ...aux.filter(d => !others.includes(d))] : aux.filter(d => d.deprel !== 'compound:prt');
        // I don't much want to, who really knew: an adverb between two words of the verb, or between subject and verb.
        let from = t.id - 1;
        while (tokens[from - 1]?.deprel === 'advmod' && tokens[from - 1].head === t.id && !used.has(tokens[from - 1]) &&
          !/^(?:so|neither|nor|most|all|both|each|when|where|why|how)$/.test(surface(tokens[from - 1])) &&
          !(/^(?:now|then)$/.test(surface(tokens[from - 1])) && /^(?:PUNCT|CCONJ|INTJ)$/.test(tokens[from - 2]?.upos ?? 'PUNCT') &&
            !(surface(tokens[from - 1]) === 'now' && tokens[from - 2]?.upos === 'CCONJ' && tokens.slice(0, from - 1).some(d => d.upos === 'VERB')))) from--;
        const left = tokens[from - 1];
        if (verbal && left && (group.includes(left) || surface(left) === "n't" || left.deprel === 'nsubj' && left.head === t.id)) group.push(...tokens.slice(from, t.id - 1));
        // The parser calls the same particle compound:prt in one sentence and advmod in the next: has sunk in, go back out.
        // The back of come back here is that of the place back here, by its tree.
        if (verbal && !be.test(surface(t))) {
          const particles = [];
          // Walk right in, went straight back. But She left right away. Went under is one only where the dictionary has it.
          const leads = d => direction.test(surface(d)) || surface(d) === 'under' && listedParticle?.(surface(t), 'under');
          const straight = d => /^(?:right|straight)$/.test(surface(d)) && tokens[d.id] && surface(tokens[d.id]) !== 'away' && leads(tokens[d.id]);
          for (let d = tokens[t.id], end = t.end; d && /^(?:advmod|compound:prt)$/.test(d.deprel) && !text.slice(end, d.start).trim() &&
              (leads(d) || straight(d)); end = d.end, d = tokens[d.id]) particles.push(d);
          while (particles.length && (straight(particles.at(-1)) || particles.at(-1).head !== t.id && !particles.slice(0, -1).some(d => d.id === particles.at(-1).head))) particles.pop();
          // Texting back and forth.
          if (particles.length && kids(particles.at(-1)).some(d => d.deprel === 'conj')) particles.pop();
          group.push(...particles);
        }
        const begun = chunks.find(([name, parts]) => name === 'verb' && group.some(d => parts.includes(d)));
        if (begun) for (const d of group.filter(d => !used.has(d))) {
          begun[1].push(d);
          used.add(d);
        } else add('verb', group);
      }
    }
    echo();
    // Play it safe, However cold it gets: an adjective on a verb tells how somebody or something is, or gets. But You sure look fine.
    const describes = t => {
      const verb = tokens[t.head - 1], word = surface(verb ?? t);
      // Stay where you are, but where it rains: with a be of its own and nothing else said, where is what somebody is.
      if (surface(t) === 'where') return [verb, ...kids(t)].some(d => d && be.test(surface(d)) && d.id > t.id && /^(?:VERB|AUX)$/.test(d.upos) && !/^(?:aux|cop)/.test(d.deprel) && tokens.slice(t.id, d.id - 1).some(s => /^nsubj/.test(s.deprel)));
      // As the shark gets closer: right behind get, a comparative tells what somebody or something becomes. Got further and got together do not.
      if (t.upos === 'ADV' && verb && /^g[eo]t/.test(word) && t.id === verb.id + 1 && /er$/.test(surface(t)) && !/^(?:further|farther|together|over|under|sooner|earlier)$/.test(surface(t))) return true;
      return t.upos === 'ADJ' && verb?.upos === 'VERB' && (t.id > verb.id || /^(?:how|however)$/.test(surface(phrase(t)[0]))) &&
        (linking.test(word) && !/^go/.test(word) ? !kids(verb).some(d => base(d) === 'obl' && d.id > verb.id && d.id < t.id) : !flat.test(surface(t)));
    };
    // Turn on the radio: the parser may call the on a preposition, but the verb chunk holds it, so the radio is what is turned on.
    for (const t of tokens) {
      if (used.has(t) || t.deprel !== 'obl' || !nominal.test(t.upos)) continue;
      const own = phrase(t);
      if (chunks.some(([name, parts]) => name === 'verb' && parts.includes(tokens[t.head - 1]) &&
          parts.some(d => d.id === own[0].id - 1 && (d.head === t.id && base(d) === 'case' || d.head === t.head && /^(?:compound:prt|advmod)$/.test(d.deprel))))) add('object', own);
    }
    for (const t of tokens) {
      if (used.has(t) || /^(?:PUNCT|SYM)$/.test(t.upos)) continue;
      const own = withCases(t);
      if (own.some(d => d !== t && base(d) === 'case' && !owner.test(d.form) && (d.head === t.id || d.id === own[0].id)) && !inside(t)) add('prepositional-phrase', own);
    }
    echo();
    for (const t of tokens) {
      if (used.has(t) || /^(?:PUNCT|SYM)$/.test(t.upos)) continue;
      if (inside(t)) continue;
      if (/^(?:sir|ma'am|madam)$/.test(surface(t)) || /^(?:miss|mom|dad|mum)$/.test(surface(t)) &&
          /^\s*[,!?\.]/.test(text.slice(t.end))) add(null, phrase(t));
      else if (surface(t) === 'so' && /^\s*,/.test(text.slice(t.end)) && !/^(?:VERB|AUX|PART)$/.test(tokens[t.id - 2]?.upos)) add(null, [t]);
      // A time when we trusted him, That's when she screamed: such a when stands for the time. When he left, we slept.
      else if (surface(t) === 'when' && tokens[t.head - 1]?.deprel === 'advcl') add(relates(t) || kids(t).some(d => d.fixedRepair) ? 'adverbial' : 'conjunction', subtree(t, d => d.fixedRepair));
      // Say "over" when you're done: behind what is said in quotes, when opens a clause of its own, not an answer to what is asked.
      else if (surface(t) === 'when' && base(t) === 'advmod' && /["”]\s*$/.test(text.slice(0, t.start)) && tokens[t.head - 1]?.upos !== 'ADV' && tokens[tokens[t.head - 1]?.head - 1]) add('conjunction', [t]);
      else if (t.deprel === 'obl:unmarked' || /^(?:today|yesterday|tomorrow|tonight)$/.test(surface(t))) add('adverbial', phrase(t));
      else if (cry(t)) {
        // Oh, my God is one exclamation, with or without its commas. Uh, Sita calls somebody.
        const parts = phrase(t), end = parts[0].id - (tokens[parts[0].id - 2]?.form === ',' ? 2 : 1);
        const begun = exclaims(t) && (tokens[parts[0].id - 2]?.form !== ',' || !tokens.some(d => d.id > t.id && /^(?:VERB|AUX)$/.test(d.upos) && !cry(d)) || kids(t).some(d => surface(d) === 'my') || /^(?:god|gosh|goodness|jesus|christ|lord)$/.test(surface(t))) && chunks.find(([name, before]) => name === null && before.at(-1).id === end && before.some(exclaims) && before.every(d => !cry(d) || exclaims(d)));
        begun ? begun[1].push(...tokens.slice(end, parts[0].id - 1), ...parts) : add(null, parts);
        for (const d of parts) used.add(d);
      }
      else if (base(t) === 'case' && tokens[t.head - 1]?.upos === 'VERB' && kids(t).some(d => d.fixedRepair))
        add('prepositional-phrase', subtree(t, d => base(d) === 'fixed'));
      else if (base(t) === 'mark' && t.gerund) add('prepositional-phrase', subtree(t, d => base(d) === 'fixed'));
      else if (t.upos === 'CCONJ' || t.upos === 'SCONJ' || base(t) === 'mark') add('conjunction', subtree(t, d => base(d) === 'fixed'));
      else if (freely(t)) add('adverbial', phrase(t));
      else if (t.upos === 'ADV' || /^(?:advmod|compound:prt|obl:tmod)$/.test(t.deprel)) add(describes(t) ? 'complement' : 'adverbial', phrase(t));
      else if (nominal.test(t.upos) || t.upos === 'ADJ' || t.upos === 'DET' && (base(t) !== 'det' || tokens[t.id]?.upos === 'PUNCT')) add(t.upos === 'ADJ' ? 'complement' : 'noun-phrase', phrase(t));
    }
    chunks.sort((a, b) => a[1][0].start - b[1][0].start);
    // The one that cares, the house which he built: who, whom, which and that open a clause that tells more of the noun before
    // them, and are what that clause lacks. That says where somebody is or what is meant (Who is that?), what a clause is
    // about (I know who did it), and a that that only joins (I know that he left) are none of these, and neither is the which
    // of They won, which is great or You never tasted it, which is brave, that tells of no noun. Nor is a That behind a capital,
    // which begins a sentence of its own: a line that goes on from the one before (All three girls / That's right) is read as one.
    for (const t of tokens) {
      const clause = tokens[t.head - 1], noun = tokens[clause?.head - 1];
      if (/^(?:who|whom|which|that)$/.test(surface(t)) && !(capital.test(t.form) && /\p{Ll}/u.test(t.form)) && t.upos === 'PRON' && /^(?:nsubj|obj)$/.test(base(t)) &&
          clause?.deprel === 'acl:relcl' && (nominal.test(noun?.upos) || noun?.upos === 'DET') && noun.id < t.id &&
          !(surface(t) === 'which' && /^(?:it|them|him|her|me|us|you)$/.test(surface(noun)))) out.also.push('relative-pronoun@' + t.start + ':' + t.end);
    }
    emit(out, chunks, text, allChunks, named);
  }
  return out;
}

export function mapPos(sentences, text) {
  const out = labels();
  for (const { tokens } of sentences) {
    const chunks = [];
    for (let i = 0; i < tokens.length;) {
      const t = tokens[i++];
      const part = [t];
      const next = () => tokens[i];
      const take = () => part.push(tokens[i++]);
      const noun = () => {
        // A pronoun is complete by itself; adjacent pronouns can have separate roles.
        while (next() && /^(DET|ADJ|NUM)$/.test(next().upos)) take();
        if (next() && nominal.test(next().upos)) {
          take();
          while (next() && /^(NOUN|PROPN)$/.test(next().upos) && /^(NOUN|PROPN)$/.test(part.at(-1).upos)) take();
        }
      };
      let name;
      if (/^(PUNCT|SYM|SPACE)$/.test(t.upos)) continue;
      if (t.upos === 'ADP' && !(surface(t) === 'to' && next()?.upos === 'VERB')) {
        name = 'prepositional-phrase';
        noun();
      } else if (/^(VERB|AUX)$/.test(t.upos) || surface(t) === 'to' && next()?.upos === 'VERB') {
        name = 'verb';
        while (next() && (/^(?:n't|n’t)$/.test(next().form) ||
          part.at(-1).upos === 'AUX' && /^(AUX|VERB)$/.test(next().upos) ||
          surface(part.at(-1)) === 'to' && next().upos === 'VERB')) take();
      } else if (t.upos === 'INTJ' || /^(yes|yeah|no|nope|okay|ok|oh|hey|well|uh|um|hmm|wow|hi|hello|bye)$/i.test(t.form) &&
           (!next() || /^(?:[,!?;:.…])$/.test(next().form))) name = null;
      else if (/^(CCONJ|SCONJ)$/.test(t.upos)) name = 'conjunction';
      else if (t.upos === 'ADV') {
        if (next()?.upos === 'ADJ') { name = 'adjective'; take(); noun(); }
        else name = 'adverbial';
      } else if (nominal.test(t.upos) || /^(DET|ADJ)$/.test(t.upos)) {
        name = t.upos === 'ADJ' ? 'adjective' : 'noun-phrase';
        if (!nominal.test(t.upos)) noun();
        else if (/^(NOUN|PROPN)$/.test(t.upos)) {
          while (next() && /^(NOUN|PROPN)$/.test(next().upos)) take();
        }
        if (t.upos === 'ADJ' && nominal.test(part.at(-1).upos)) name = 'noun-phrase';
      } else continue;
      chunks.push([name, part]);
    }
    let subject = false;
    let previousVerb = null;
    for (let i = 0; i < chunks.length; i++) {
      const [name, part] = chunks[i];
      if (name === 'conjunction' && chunks[i + 1]?.[0] === 'noun-phrase' && chunks[i + 2]?.[0] === 'verb') {
        subject = false;
        previousVerb = null;
      }
      if (name === 'verb') { previousVerb = part; continue; }
      if (name === 'adverbial' && chunks[i - 1]?.[1] === previousVerb &&
          previousVerb?.length === 1 && be.test(surface(previousVerb[0])) && part.length > 1) {
        chunks[i][0] = 'complement';
        continue;
      }
      if (name === 'adjective') {
        if (previousVerb?.some(t => be.test(surface(t)))) chunks[i][0] = 'complement';
        else if (nominal.test(part.at(-1).upos)) chunks[i][0] = 'noun-phrase';
        else chunks[i][0] = 'adverbial';
        continue;
      }
      if (name !== 'noun-phrase') continue;
      const followingVerb = chunks[i + 1]?.[0] === 'verb' || chunks[i + 1]?.[0] === 'adverbial' && chunks[i + 2]?.[0] === 'verb';
      const inverted = previousVerb?.every(t => t.upos === 'AUX') && !subject &&
        (followingVerb || !chunks.slice(0, i - 1).some(([label]) => label === 'noun-phrase'));
      if (followingVerb || inverted) {
        chunks[i][0] = 'subject';
        subject = true;
      } else if (previousVerb) {
        if (previousVerb.length === 1 && be.test(surface(previousVerb[0]))) chunks[i][0] = 'complement';
        else chunks[i][0] = chunks[i + 1]?.[0] === 'noun-phrase' && part[0].upos === 'PRON' ? 'indirect-object' : 'object';
      }
    }
    emit(out, chunks, text);
  }
  return out;
}
