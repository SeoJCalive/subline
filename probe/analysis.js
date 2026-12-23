(() => {
  const nlp = typeof module === 'object' ? require('./vendor/compromise.js') : globalThis.nlp;
  const categories = ['verb', 'form', 'role', 'boundary', 'chunk', 'expression', 'feeling'];
  const word = text => text.toLowerCase().replaceAll('’', "'");
  const be = /^(?:am|is|are|was|were|be|been|being)$/;
  const have = /^(?:have|has|had)$/;
  const support = /^(?:do|does|did)$/;
  const modal = /^(?:will|shall|would|can|could|should|may|might|must|ought)$/;
  const past = /^(?:was|were|had|did|got)$/;
  // English verbs whose past is spelled like the base, and those whose participle is.
  const samePast = /^(?:(?:re|mis|over|under|out|off|up|in|be|sub|proof|broad|fore)?(?:beat|bet|bid|burst|cast|cost|cut|fit|hit|hurt|knit|lay|let|put|quit|read|rid|set|shed|shut|slit|spit|split|spread|thrust|wed|wet)|bust|sweat)$/;
  const sameParticiple = /^(?:be|over|out|re)?(?:come|run)$/;
  // Participles of verbs that take no passive, or hardly any. With no object to tell, only the verb
  // says that he's quit has and that he's hurt is.
  const intransitive = /^(?:gone|fallen|risen|arisen|happened|occurred|arrived|slept|died|disappeared|quit|burst)$/;
  const particle = /^(?:up|down|out|off|on|over|away|back|around|through|along|apart|aside|in|by|together)$/;
  const possessive = /^(?:my|your|his|her|its|our|their|.+['’]s)$/;
  const person = /^(?:me|you|him|her|us|them|someone|somebody)$/;
  const spatialPreposition = /^(?:at|in|into|on|onto|out|over|through|under)$/i;
  const expressionSlots = ['someone', 'something'];
  const tag = (term, name) => term?.tags.includes(name);
  // The parser sometimes leaves a clitic (Here's, What's) as punctuation although it is a verb.
  const looseClitic = t => t.upos === 'PUNCT' && /^['’](?:s|re|m|ve|ll|d)$/i.test(t.form);
  const verbTagged = term => term && (tag(term, 'Verb') && !tag(term, 'Particle') && term.word !== 'to'
    || (term.verbal && !/^(?:will|may)$/.test(term.word) || !tag(term, 'ProperNoun')) && (be.test(term.word) || modal.test(term.word) || support.test(term.word) || have.test(term.word)));
  const predicate = term => term?.verbal !== false && verbTagged(term);
  const gerund = term => term?.word === 'being' || tag(term, 'Gerund')
    || tag(term, 'Auxiliary') && term.word.endsWith('ing');
  const participle = term => term && term.verbal !== false && (tag(term, 'PastTense') || tag(term, 'Participle')
    || /^(?:been|done|gone|got|gotten|known|seen|shown|taken|told|written)$/.test(term.word)
    || /ed$/.test(term.word) && tag(term, 'Adjective'));
  const modifier = term => term.adverbial || tag(term, 'Adverb') || tag(term, 'Negative');
  const nominal = term => tag(term, 'Noun') || tag(term, 'Determiner') || tag(term, 'Adjective') || tag(term, 'Value');

  function indexExpressions({schemaVersion, entries, forms}) {
    if (schemaVersion !== 3) throw new Error('Unsupported expression dictionary version; rebuild expressions.json');
    const heads = new Map(), roots = new Map();
    for (const [lemma, pos, gloss, frame, valency, literal, nounTails] of entries) {
      const words = word(lemma).split(' ');
      const head = words[0];
      if (!heads.has(head)) heads.set(head, new Map());
      const tails = heads.get(head);
      const entry = {lemma, pos, gloss, words, frame, valency, literal, nounTails};
      const second = words.length === 2 && nounTails ? [words[1], ...nounTails] : [words[1]];
      for (const next of second) {
        if (!tails.has(next)) tails.set(next, []);
        tails.get(next).push(entry);
      }
    }
    for (const [root, ...surfaces] of forms) for (const surface of surfaces) {
      if (!roots.has(surface)) roots.set(surface, []);
      roots.get(surface).push(root);
    }
    return {heads, roots};
  }

  const hasPreposition = frame => frame === 'preposition' || frame === 'preposition-object' || frame === 'particle-or-preposition';
  const hasParticle = frame => frame === 'particle' || frame === 'particle-or-preposition';
  const hasParticlePrefix = ({frame, words}) => frame === 'preposition' && words.length === 3 && particle.test(words[1]);

  function expressionSyntax(sentences) {
    const at = new Map(), parent = new Map(), objects = new Set(), subjects = new Set(), allTokens = [];
    for (const {tokens} of sentences) {
      const byId = new Map(tokens.map(token => [token.id, token]));
      for (const token of tokens) {
        at.set(token.start, token);
        const head = byId.get(token.head);
        parent.set(token, head);
        allTokens.push(token);
        if (token.deprel === 'obj') objects.add(head);
        if (/^nsubj(?::|$)/.test(token.deprel)) subjects.add(head);
      }
    }
    const token = term => at.get(term.start);
    const above = term => parent.get(term);
    const verbal = term => /^(VERB|AUX)$/.test(token(term)?.upos);
    const contractedBe = term => {
      if (!term.word.includes("'")) return;
      const suffix = term.word.match(/'(?:s|m|re)$/)?.[0];
      if (!suffix) return;
      const start = term.end - suffix.length;
      const aux = at.get(start);
      if (aux?.end === term.end && /^(?:cop|aux:pass)$/.test(aux.deprel)) return {...term, word: 'be', start};
    };
    const objectOf = (term, head) => {
      for (let child = token(term); child && child !== head; child = above(child)) {
        if (above(child) === head) return child.deprel === 'obj' ? child : undefined;
      }
    };
    const objectEnd = (terms, start, verb) => {
      const head = token(verb), object = objectOf(terms[start], head);
      if (!object) return start;
      let end = start + 1;
      while (end < terms.length && objectOf(terms[end], head) === object && token(terms[end])?.upos !== 'PUNCT') end++;
      return token(terms[end - 1])?.upos !== 'CCONJ' && token(terms[start]).start <= object.start
        && object.end <= terms[end - 1].end ? end : start;
    };
    const isParticle = (verb, part, literal) => {
      const head = token(verb), tail = token(part);
      if (!tail || above(tail) !== head) return false;
      if (tail.deprel === 'compound:prt') return true;
      // The parser also attaches lexical particles as adverbs (or as a second object).
      return !literal && (tail.deprel === 'advmod' && /^(?:ADV|ADP)$/.test(tail.upos)
        && (objects.has(head) || subjects.has(head))
        && !allTokens.some(t => t.start > tail.end && above(t) === head && t.deprel === 'advmod' && /^(?:here|there)$/i.test(t.form))
        || tail.deprel === 'obj' && tail.upos === 'ADP'
        && allTokens.some(t => t.end <= tail.start && t.deprel === 'obj' && above(t) === head));
    };
    const adverb = (term, verb, part) => token(term)?.deprel === 'advmod' &&
      (above(token(term)) === token(verb) || above(token(term)) === token(part));
    const supported = (entry, matched, terms) => {
      const {frame, valency, literal} = entry;
      const first = token(matched[0]), last = token(matched.at(-1));
      if (!first || !last) return false;
      const start = first.start, end = matched.at(-1).end;
      const inside = part => part && start <= part.start && part.end <= end;
      if (matched.some(term => /^(?:discourse|vocative)$/.test(token(term)?.deprel)
        || token(term)?.upos === 'INTJ')) return false;
      // More or less in front of an adjective is a degree word, not the end of a phrase (no more difficult).
      const degreed = above(last);
      if (/^(?:more|less)$/.test(word(last.form)) && /^(?:ADJ|ADV)$/.test(degreed?.upos) && !inside(degreed) && degreed.start > last.start) return false;
      if (hasParticle(frame) || hasPreposition(frame)) {
        if (!verbal(matched[0]) || valency === 'no-object' && objects.has(first)) return false;
        const host = first.deprel === 'cop' || first.deprel === 'aux:pass' ? above(first) : first;
        const oblique = above(last), governor = above(oblique);
        for (let i = 1; i < matched.length - 1; i++) {
          const part = token(matched[i]);
          if (!part || part !== host && above(part) !== host && !inside(above(part))
              && !(governor === host && above(part) === oblique && /^(?:case|fixed)$/.test(part.deprel))) return false;
        }
        if (hasParticle(frame) && isParticle(matched[0], matched.at(-1), literal)) {
          if (!literal) return true;
          // Imperatives and controlled infinitives share an implicit subject.
          const implicit = /^(?:xcomp|acl|conj|root)$/.test(first.deprel) &&
            !allTokens.some(t => above(t) === first && t.deprel === 'obj' && t.start >= end);
          return (objects.has(first) || subjects.has(first) || implicit) && !allTokens.some(part =>
            part.deprel === 'obj' && above(part) === first && part.start >= end && /^(?:this|that|these|those)$/i.test(part.form)
            || part.start >= end && (
              part.deprel === 'advmod' && particle.test(word(part.form)) && (above(part) === first || above(part) === last)
              || part.deprel === 'case' && spatialPreposition.test(part.form) && above(above(part)) === first));
        }
        if (!hasPreposition(frame)) return false;
        if (last.deprel === 'mark') return !literal && word(last.form) === 'to' && governor === host
          && (oblique.deprel === 'xcomp' || oblique.deprel === 'advcl' && /ing$/i.test(oblique.form));
        const nested = inside(governor) && above(governor) === host;
        if (last.deprel !== 'case' || !(governor === host && /^obl(?::|$)/.test(oblique?.deprel)
            && (frame === 'preposition-object' || !objects.has(first) || matched.some(t => above(token(t)) === first && token(t).deprel === 'obj')
              || hasParticlePrefix(entry) && isParticle(matched[0], matched[1], literal))
            || nested && /^(?:obl|nmod)(?::|$)/.test(oblique?.deprel))) return false;
        // With a simple verb, an animate recipient is evidence for a literal dative,
        // not for a lexicalized sense. Explicit literal readings of non-spatial pairs
        // cannot be separated from the idiom by this parse alone.
        if (entry.words.length > 2) return true;
        if (literal && !spatialPreposition.test(last.form)) return false;
        // An ordinary place adjunct is not evidence for a second, prepositional sense.
        if (hasParticle(frame) && spatialPreposition.test(last.form) && oblique.upos === 'NOUN') return false;
        if (!hasParticle(frame)) {
          if (word(last.form) === 'to' && (oblique.upos === 'PRON' || oblique.upos === 'PROPN'
              || terms.some(t => t.start === oblique.start && (tag(t, 'Person') || tag(t, 'Actor'))))) return false;
        }
        // An explicitly attested spatial reading can share the same tree. Keep only strong animate cues.
        if (!literal || /^(?:me|us|him|her|them|you|someone|somebody)$/i.test(oblique.form)) return true;
        const object = terms.find(term => term.start === oblique.start);
        return tag(object, 'Person') || tag(object, 'Actor') && !tag(object, 'Possessive');
      }
      if (frame === 'verb' && !verbal(matched[0])) return false;
      let root;
      for (const term of matched) {
        const part = token(term);
        if (!part) return false;
        if (!inside(above(part))) {
          if (root) {
            // A final adposition can govern a noun outside the lexical span.
            if (frame === 'verb' && part === last && last.deprel === 'case' && inside(above(above(last)))) continue;
            return false;
          }
          root = part;
        }
      }
      if (!root) return false;
      if (frame === 'verb') return root === first || /^(?:cop|aux:pass)$/.test(first.deprel) && above(first) === root;
      if (frame === 'corpus-compound') return root === last && last.upos === 'NOUN' && above(first) === last
        && (first.upos === 'NOUN' && first.deprel === 'compound' || first.upos === 'ADJ' && first.deprel === 'amod');
      if (entry.pos === 'noun') {
        // Avoid quoted mentions, bare fragments and compound fragments inside longer NPs.
        return root.upos === 'NOUN' && !/^(?:appos|compound)$/.test(root.deprel)
          && !allTokens.some(t => above(t) === root && !inside(t) && (t.deprel === 'compound'
            || t.deprel === 'advmod' && root.deprel === 'root' && t.start >= end
            || t.deprel === 'amod' && above(root)?.upos === 'VERB' && allTokens.some(c => above(c) === root && c.deprel === 'case')));
      }
      if (entry.pos === 'adj' && (root.upos !== 'ADJ' || root.deprel === 'parataxis')) return false;
      if (frame === 'predicative' && !allTokens.some(t => above(t) === root && t.deprel === 'cop')) return false;
      if (entry.pos === 'prep_phrase') {
        // A to-infinitive or an ordinary PP with a pronoun is not a lexical adverbial.
        if (first.deprel === 'mark' || root.upos === 'VERB' || root.upos === 'PRON' && matched.length === 2) return false;
        if (root.deprel === 'nmod' && above(root)?.upos === 'NOUN'
            || allTokens.some(t => above(t) === root && t.deprel === 'case' && !inside(t))) return false;
      }
      if (entry.pos === 'prep_phrase' && first.deprel === 'case') {
        // The parser can make either the wh-pronoun or the PP noun the head of a locative question.
        const interrogative = t => t?.upos === 'PRON' && /^(?:what|which|who|where)$/i.test(t.form);
        const governor = above(root);
        if (interrogative(governor) && allTokens.some(t => above(t) === governor && t.deprel === 'cop')
            || allTokens.some(t => above(t) === root && /^nsubj(?::|$)/.test(t.deprel) && interrogative(t))
              && allTokens.some(t => above(t) === root && t.deprel === 'cop')) return false;
      }
      if (entry.pos === 'adv' && !/^(?:advmod|root)(?::|$)/.test(root.deprel)) return false;
      return true;
    };
    return {verbal, contractedBe, objectEnd, adverb, supported,
      possessive: term => /^(?:(?:nmod|det):poss|det)$/.test(token(term)?.deprel)};
  }

  function matchExpressions(terms, text, prefix, dictionary, add, target, covered, syntax) {
    if (!dictionary) return;
    const {heads, roots} = dictionary;
    const cleanGap = (left, right) => !text.slice(left.end, right.start).trim();
    const candidates = [];
    for (let i = 0; i < terms.length - 1; i++) {
      const first = terms[i];
      if (first.end <= prefix || covered.has(first.id)) continue;
      const isVerb = syntax ? syntax.verbal(first) : predicate(first);
      const inflections = isVerb || !syntax && tag(first, 'Adjective') ? roots.get(first.word) : null;
      const copula = syntax?.contractedBe(first);
      if (!heads.has(first.word) && !inflections && !copula) continue;
      let best;
      function search(head, second, at, inflected, lead = first, adverbGap = false) {
        for (const entry of heads.get(head)?.get(second) || []) {
          const {words, pos, frame, valency, literal, nounTails} = entry;
          const verbal = pos === 'verb';
          if (frame === 'corpus-compound' && i && possessive.test(terms[i - 1].word)
              && /^[A-Z]/.test(text[first.start]) && /^[A-Z]/.test(text[terms[at].start])) continue;
          if (inflected && !verbal || verbal && lead === first && !isVerb && (syntax || !inflected)) continue;
          if (best && words.length < best.entry.words.length) continue;
          if (at > i + 1 && (adverbGap ? !hasParticle(frame) && !hasParticlePrefix(entry)
            : !hasParticle(frame) && !hasParticlePrefix(entry) && frame !== 'preposition-object'
              && !(frame === 'verb' && particle.test(words[1])) || valency === 'no-object')) continue;
          const matched = [lead];
          let j = at, k = 1;
          for (; k < words.length && j < terms.length; k++) {
            const expected = words[k];
            if (!cleanGap(terms[j - 1], terms[j])) break;
            if (verbal && expressionSlots.includes(expected)) {
              const end = syntax ? syntax.objectEnd(terms, j, first) : person.test(terms[j].word) || terms[j].word === 'it' ? j + 1 : j;
              if (end === j) break;
              j = end;
              continue;
            }
            if (expected === 'oneself' && /^(?:(?:my|your|him|her|it|one)self|(?:our|your|them)selves)$/.test(terms[j].word)) {
              j++;
              continue;
            }
            if (expected === "one's") {
              if (!possessive.test(terms[j].word) || syntax && !syntax.possessive(terms[j])) break;
              j++;
              continue;
            }
            if (terms[j].word !== expected && !(k === words.length - 1 && nounTails?.includes(terms[j].word))) break;
            matched.push(terms[j++]);
          }
          if (k !== words.length || matched.length < 2) continue;
          if (pos === 'prep_phrase' && text[matched.at(-1).end] === ','
              && (!i || !cleanGap(terms[i - 1], first)) && /^(?:other|more|related|breaking|recent)$/.test(second)) continue;
          const corpus = frame === 'corpus-compound' || frame === 'corpus-nominal';
          if (syntax ? !syntax.supported(entry, matched, terms) : hasPreposition(frame) || literal || corpus
            || frame === 'predicative' && (!i || !tag(terms[i - 1], 'Copula') || !cleanGap(terms[i - 1], first))) continue;
          const rank = corpus ? -1 : (verbal ? 2 : 0) + (entry.gloss ? 1 : 0);
          if (!best || words.length > best.entry.words.length || rank > best.rank)
            best = {entry, matched, rank};
        }
      }
      function attempt(second, at, adverbGap) {
        search(first.word, second, at, false, first, adverbGap);
        if (inflections) for (const root of inflections) search(root, second, at, true, first, adverbGap);
        if (copula) search('be', second, at, true, copula, adverbGap);
      }
      const next = terms[i + 1].word;
      attempt(next, i + 1);
      if (next !== "one's" && possessive.test(next)) attempt("one's", i + 1);
      for (const slot of expressionSlots) if (slot !== next && isVerb) attempt(slot, i + 1);
      if (isVerb && /(?:self|selves)$/.test(next)) attempt('oneself', i + 1);
      if (syntax && isVerb && cleanGap(first, terms[i + 1])) {
        const afterObject = syntax.objectEnd(terms, i + 1, first);
        if (afterObject > i + 1 && terms[afterObject]) attempt(terms[afterObject].word, afterObject);
        const modifierAt = Math.max(i + 1, afterObject), part = terms[modifierAt + 1];
        if (part && cleanGap(terms[modifierAt - 1], terms[modifierAt]) && syntax.adverb(terms[modifierAt], first, part))
          attempt(part.word, modifierAt + 1, true);
      } else if (!syntax && isVerb) {
        // Without UD, only skip a short, uninterrupted nominal object.
        let noun = false;
        for (let j = i + 2; j < terms.length && j <= i + 6; j++) {
          const object = terms[j - 1];
          if (!cleanGap(terms[j - 2], object) || predicate(object)
            || !(nominal(object) || tag(object, 'Adverb') && tag(terms[j], 'Adjective'))) break;
          noun ||= tag(object, 'Noun') || tag(object, 'Value');
          if (noun && particle.test(terms[j].word)) attempt(terms[j].word, j);
        }
      }
      if (best) candidates.push(best);
    }
    // Resolve overlap after syntax checks. An object or modifier skipped by a winner stays free.
    const winners = [];
    for (const candidate of candidates.sort((a, b) => b.entry.words.length - a.entry.words.length || (a.rank < 0) - (b.rank < 0))) {
      if (candidate.matched.some(term => covered.has(term.id))) continue;
      for (const term of candidate.matched) covered.add(term.id);
      winners.push(candidate);
    }
    for (const {entry: {lemma, pos, gloss}, matched} of winners.sort((a, b) => a.matched[0].start - b.matched[0].start)) {
      const ranges = [];
      for (let j = 0; j < matched.length; j++) {
        const term = matched[j];
        if (j === 0 || !cleanGap(matched[j - 1], term)) {
          ranges.push([term.start, term.end]);
        } else {
          ranges.at(-1)[1] = term.end;
        }
      }
      add('expression', lemma, ranges);
      target({lemma, pos, expression: true, ...(gloss && {gloss})}, ranges);
    }
  }

  function verbForm(chain, infinitive, imperative, bare) {
    const first = chain[0].word;
    if (infinitive) return 'to-infinitive';
    if (imperative) return 'imperative';
    if (bare) return 'bare-infinitive';
    if (first === 'used' && chain[1]?.word === 'to') return 'habitual-past';
    const words = chain.map(term => term.word);
    if (words.some((word, i) => word === 'to' && have.test(words[i - 1]))) return 'modal-infinitive';
    if (words.some((word, i) => be.test(words[i - 1]) && (word === 'gonna' || word === 'going' && words[i + 1] === 'to'))) return 'simple-future';
    const last = chain.at(-1);
    const future = /^(?:will|shall)$/.test(first);
    const modalForm = modal.test(first) && !future;
    const tense = future ? 'future' : past.test(first) || tag(chain[0], 'PastTense') ? 'past' : 'present';
    const perfect = chain.some((term, i) => have.test(term.word) && participle(chain[i + 1]));
    const progressive = chain.some((term, i) => be.test(term.word) && gerund(chain[i + 1]));
    const passive = chain.length > 1 && be.test(chain.at(-2).word) && !gerund(last) && participle(last);
    if (perfect || progressive || passive) return (passive ? 'passive-' : '') + (modalForm ? 'modal' : tense)
      + (perfect ? '-perfect' : '') + (progressive ? '-progressive' : '');
    if (modalForm) return 'modal-infinitive';
    if (gerund(last)) return 'participle';
    return 'simple-' + tense;
  }

  // Compromise supplies the inflection, but its tags miss homographs. Settle what is
  // a verb or a participle from aligned UD evidence before verbs are grouped, without
  // changing lookup terms.
  function verbEvidence(sentences, text) {
    const at = new Map();
    for (const {tokens} of sentences) {
      for (const token of tokens) at.set(token.start, {token, tokens});
    }
    const kids = (tokens, t) => tokens.filter(v => v.head === t.id);
    const inverted = (tokens, aux, t) => kids(tokens, t).some(v => v.deprel === 'nsubj' && aux.end <= v.start && v.end <= t.start);
    const auxiliary = t => /^(?:aux|aux:pass|cop)$/.test(t?.deprel);
    const progressive = t => /in[g'’]?$/i.test(t.form);
    // He's hit me and he's run away say has. Bare 's broken stays as tagged.
    const perfect = (aux, tokens) => {
      const t = tokens[aux.head - 1];
      if (aux.deprel !== 'aux') return false;
      const tags = at.get(t.start).tags;
      return t.upos === 'VERB' && !progressive(t) && !inverted(tokens, aux, t)
        && (samePast.test(word(t.form)) || sameParticiple.test(word(t.form)) || /PastTense|Participle|Adjective/.test(tags))
        && (sameParticiple.test(word(t.form)) || intransitive.test(word(t.form)) || kids(tokens, t).some(v => v.deprel === 'obj'));
    };
    const settleTerm = term => {
      const row = at.get(term.start);
      if (!row) return term;
      const {token: t, tokens} = row, form = word(t.form);
      if (term.suffix === "'s" && perfect(t, tokens)) return {...term, word: 'has'};
      if (term.suffix === "'s" && t.deprel === 'aux:pass') return {...term, word: 'is'};
      // 'd before a plain verb is would; had needs a participle (You'd love it, but He'd seen it).
      if (term.suffix === "'d" && t.deprel === 'aux') {
        if (word(tokens[t.id]?.form ?? '') === 'better') return {...term, word: 'would'};
        // Whatever comes next decides, and it need not be the main verb: I'd been waiting, I'd be waiting.
        const verb = kids(tokens, tokens[t.head - 1]).find(v => auxiliary(v) && v.start >= t.end) ?? tokens[t.head - 1];
        if (/^(?:VERB|AUX)$/.test(verb?.upos) && !inverted(tokens, t, verb) && !/PastTense|Participle/.test(at.get(verb.start).tags) && !/(?:ed|en|wn)$/.test(word(verb.form))
            && !samePast.test(word(verb.form)) && !sameParticiple.test(word(verb.form))) return {...term, word: 'would'};
      }
      // The parser's tags for contractions are unreliable; their relations are not.
      if (term.suffix) return term;
      // I better go: with had left out, better is what makes it a modal.
      const verb = tokens[t.head - 1], before = tokens[t.id - 2];
      if (form === 'better' && (t.deprel === 'aux' || t.deprel === 'advmod' && before?.deprel === 'nsubj' && before.head === t.head
          && verb.upos === 'VERB' && headword(verb.form, 'verb') === word(verb.form))) return {...term, word: 'should', tags: ['Verb', 'Modal']};
      if (names.test(form) && t.upos === 'PROPN') return {...term, tags: ['Noun', 'ProperNoun'], verbal: false};
      const tags = tag(term, 'Particle') && !/^(?:ADP|ADV|PART)$/.test(t.upos) ? ['Noun'] : term.tags;
      if (!/^(?:VERB|AUX)$/.test(t.upos)) return tag(term, 'Auxiliary') ? term : {...term, tags, verbal: false, subject: /^nsubj/.test(t.deprel), adverbial: t.deprel === 'advmod' && !tag(term, 'Particle')};
      // Are there seats left? asks with a main verb, which takes no participle.
      if (!auxiliary(t) && be.test(form)) return {...term, verbal: true, main: true};
      if (t.upos !== 'VERB') return {...term, verbal: true};
      // The nearest auxiliary governs the form: must have come, has been waiting.
      const aux = kids(tokens, t).findLast(v => auxiliary(v) && v.end <= t.start), w = aux && word(aux.form);
      const copular = aux && (be.test(w) || /^'(?:s|m|re)$/.test(w));
      const added = aux && (progressive(t) ? copular && aux.deprel === 'aux' && 'Gerund'
        : (aux.deprel === 'aux:pass' || have.test(w) || w === "'ve" || w === "'s" && perfect(aux, tokens)
          || copular && samePast.test(form) && !(w === "'s" && inverted(tokens, aux, t))) && 'Participle');
      if (added) return {...term, tags: [...term.tags, 'Verb', added]};
      return samePast.test(form) && !tag(term, 'Verb') ? {...term, tags: ['Verb', 'Infinitive']} : term;
    };
    const clitics = new Set();
    const align = terms => {
      const all = [];
      for (const [i, term] of terms.entries()) {
        const row = at.get(term.start), start = term.end - 2;
        if (row) row.tags = term.tags.join();
        // Only a copula stands alone: before a verb (Gursky's gonna give) the clitic belongs to that verb.
        if (term.suffix && row && looseClitic(row.token) && !(terms[i + 1] && (predicate(terms[i + 1]) || /^(?:gonna|gotta|wanna)$/.test(terms[i + 1].word)))) clitics.add(term.start);
        all.push(term);
        // Dad's sleeping: tagged as a possessive, the auxiliary has no term of its own.
        const clitic = at.get(start)?.token;
        if (!term.suffix && word(text.slice(start, term.end)) === "'s" && terms[i + 1]?.start !== start && (auxiliary(clitic) || clitic?.upos === 'VERB'))
          all.push({word: 'is', suffix: "'s", tags: ['Verb', 'Auxiliary'], start, end: term.end});
      }
      return all.map((term, index) => ({...settleTerm(term), index}));
    };
    // Third-person singular agreement leaves only the past reading of cut or put.
    const singular = (s, t) => {
      if (/^(?:who|that|which)$/.test(word(s.form)) && t.deprel === 'acl:relcl') s = at.get(t.start).tokens[t.head - 1];
      if (s.upos === 'PRON') return /^(?:he|she|it|this|that|who|whoever|what|which|one|another|each|either|neither|(?:no|some|any|every)(?:one|body|thing)|who(?:ever)?)$/.test(word(s.form));
      const {tags = '', tokens} = at.get(s.start);
      return /^(?:NOUN|PROPN)$/.test(s.upos) && /Singular|Uncountable|ProperNoun/.test(tags) && !/Plural/.test(tags) && word(s.form) !== 'police'
        && !tokens.some(v => v.head === s.id && v.deprel === 'conj');
    };
    // A clause about everybody or somebody can also be a command to them, and a question can leave its verb out:
    // Everybody put your hands up!, Everyone set? But Someone cut the wire. only reports.
    const anyone = (s, tokens) => /^(?:no|some|any|every)(?:one|body)$/.test(word(s.form)) || /^no one$/.test(word(text.slice(tokens[s.id - 2]?.start, s.end)));
    const mainClause = t => /^(?:root|parataxis|conj)$/.test(t.deprel);
    const ambiguous = (s, t, tokens) => anyone(s, tokens) && mainClause(t)
      && (/^[!?]/.test(tokens.at(-1).form) || tokens.some(v => /^your(?:self|selves)?$/.test(word(v.form)))
        || /^every/.test(word(s.form)) && kids(tokens, t).some(v => /^(?:obj|compound:prt|xcomp)$/.test(v.deprel)));
    const settled = new Map();
    const pastOrPresent = (t, tokens) => {
      const children = kids(tokens, t), lead = tokens[t.head - 1];
      if (children.some(v => /^(?:obl:|advmod)/.test(v.deprel)
          && tokens.some(c => (c === v || c.head === v.id) && /^(?:yesterday|ago|last)$/.test(word(c.form))))) return 'simple-past';
      const subject = children.find(v => v.deprel === 'nsubj');
      if (!subject) return t.deprel === 'conj' && /^(?:simple-|imperative)/.test(settled.get(lead)) ? settled.get(lead) : null;
      // She demands that he cut it: a subjunctive has no agreement either.
      if (t.deprel === 'ccomp' && /^(?:suggest|insist|demand|recommend|propose|request|require)/.test(word(lead.form))) return null;
      return singular(subject, t) && !ambiguous(subject, t, tokens) ? 'simple-past' : null;
    };
    // undefined: not a verb group. null: a verb whose tense the sentence leaves open.
    const settle = (label, ranges) => {
      const [[start, end]] = ranges;
      const row = at.get(start);
      if (!row) return label;
      const {token: t, tokens} = row;
      const prev = tokens[t.id - 2], next = tokens[t.id], head = tokens[t.head - 1];
      const single = ranges.length === 1 && t.end === end;
      if (single && !/^(?:VERB|AUX)$/.test(t.upos) && !auxiliary(t) && !clitics.has(t.start)) return;
      // He's put on weight has, she's set for life is.
      if (label === 'passive-present' && word(t.form) === "'s" && t.deprel === 'aux' && samePast.test(word(head.form)) && kids(tokens, head).some(v => v.deprel === 'obl')) return null;
      // It's made up is, but she's broken up has.
      if (single && word(t.form) === "'s" && t.deprel === 'aux' && kids(tokens, head).some(v => v.deprel === 'compound:prt')) return null;
      if (single && t.deprel === 'discourse') return;
      if (single && prev && /^(?:you know|i mean)$/.test(word(prev.form + ' ' + t.form)) && text[end] === ',') return;
      if (single && t.upos === 'VERB') {
        const part = tokens.find(v => v.deprel === 'compound:prt' && v.head === t.id && v.start > end);
        if (part) {
          const gap = text.slice(end, part.start);
          if (!gap.trim()) ranges[0][1] = part.end;
          else if (/^\s*(?:it|me|us|you|him|her|them|this|that)\s*$/i.test(gap) && next.deprel === 'obj') ranges.push([part.start, part.end]);
        }
      }
      if (single && t.upos === 'VERB' && prev?.deprel === 'obj' && t.deprel === 'xcomp' && /ed$/i.test(t.form)) return;
      if (single && label === 'simple-present' && t.upos === 'VERB' && prev && word(prev.form) === 'wanna') return 'bare-infinitive';
      if (single && t.upos === 'VERB' && label === 'simple-present' && t.deprel === 'root' && prev?.form === ','
          && !tokens.some(v => v.head === t.id && /^(?:nsubj|aux)/.test(v.deprel)) && text.endsWith('?')) return 'imperative';
      // Is there a man called Tom: a participle after its noun is not a past tense.
      // A root noun whose participle takes an object has no other verb: A cruel pirate buried treasure is no relative clause.
      if (single && t.deprel === 'acl' && label === 'simple-past' && !(head?.deprel === 'root' && kids(tokens, t).some(v => v.deprel === 'obj'))) return 'participle';
      // Left out of its own auxiliary's group, a verb has no tense to name.
      if (single && t.upos === 'VERB' && /^simple-/.test(label) && !/[^s]s$/i.test(t.form)
          && kids(tokens, t).some(v => v.end <= start && !(be.test(word(v.form)) && inverted(tokens, v, t) && !text.includes('?')) && (v.deprel === 'aux:pass' || v.deprel === 'aux'
            && (/^(?:did|having|'.+)$/.test(word(v.form)) || modal.test(word(v.form)) || be.test(word(v.form)) || have.test(word(v.form)))))) return;
      if (/^simple-(?:present|past)$/.test(label) && samePast.test(word(t.form))) return pastOrPresent(t, tokens);
      // Everybody get down!: a singular subject without -s takes no present.
      const clause = t.deprel === 'cop' ? head : t;
      if (label === 'simple-present' && /^\w/.test(t.form) && mainClause(clause) && !/^\?/.test(tokens.at(-1).form) && headword(t.form, 'verb') === word(t.form)
          && kids(tokens, clause).some(v => v.deprel === 'nsubj' && anyone(v, tokens)) && !kids(tokens, clause).some(v => v !== t && auxiliary(v))) return 'imperative';
      // 'd come is would come or had come.
      if (label === 'modal-infinitive' && word(t.form) === "'d" && (samePast.test(word(head.form)) || sameParticiple.test(word(head.form)))
          && !tokens.some(v => /^(?:if|rather|better)$/.test(word(v.form)))) return null;
      return label;
    };
    const label = (name, ranges) => {
      const [[start]] = ranges, form = settle(name, ranges);
      settled.set(at.get(start)?.token, form);
      return form;
    };
    // When was the last time you heard from her?: was asks, and heard belongs to another clause.
    const linked = (aux, verb) => {
      const a = at.get(aux.start)?.token, b = at.get(verb.start)?.token;
      return b?.deprel !== 'acl:relcl' || a?.head === b.id;
    };
    return {align, label, clitics, linked};
  }

  function verbChunks(terms, text, question, add, finite, evidence) {
    const gap = (left, right) => !text.slice(left.end, right.start).trim();
    const before = (i, pattern) => pattern.test(terms[i - 1]?.word || '') && gap(terms[i - 1], terms[i]);
    const base = term => term && (/^(?:be|have|do)$/.test(term.word)
      || verbTagged(term) && (tag(term, 'Infinitive') && !tag(term, 'PastTense') || samePast.test(term.word)) && !gerund(term));
    const follows = (aux, next) => modal.test(aux) || support.test(aux) ? base(next)
      : have.test(aux) ? participle(next) : be.test(aux) && (gerund(next) || participle(next));
    let previousVerb = -1;
    for (let i = 0; i < terms.length; i++) {
      const first = terms[i];
      const clauseStart = i === 0 || /^[,;:–—-]/.test(text.slice(terms[i - 1].end, first.start).trim());
      const imperativeCue = clauseStart || before(i, /^(?:please|then)$/);
      const command = imperativeCue && /^(?:thank|remember|come|bugger)$/.test(first.word);
      if (!predicate(first) && !command) {
        // UD settles the names. Whether a caption is a sentence keeps the tagged cue.
        if (verbTagged(first) && !gerund(first) && !tag(first, 'Participle') && !before(i, /^to$/)) finite(first.start);
        continue;
      }
      if (first.word === 'going' && tag(first, 'Auxiliary') && !gerund(first)) continue;
      let start = i;
      const infinitive = before(i, /^to$/) && base(first);
      if (infinitive) start--;
      const chain = [first], included = infinitive ? [terms[start], first] : [first];
      let j = i;
      if (question && !first.main && (clauseStart || terms.slice(0, i).every(term => !predicate(term))
        && terms.slice(0, i).some(term => tag(term, 'QuestionWord') || /^(?:what|which|who|how|where|when|why)(?:'.+)?$/.test(term.word))) && (be.test(first.word)
        || have.test(first.word) || support.test(first.word) || modal.test(first.word))) {
        let k = i + 1, subject = false;
        while (k < terms.length && gap(terms[k - 1], terms[k]) && !predicate(terms[k]) && !/^(?:why|how|when|where)$/.test(terms[k].word)
          && (nominal(terms[k]) || modifier(terms[k]) || terms[k].word === 'there')) {
          if (subject && terms[k].verbal !== false && follows(first.word, terms[k])) break;
          subject ||= tag(terms[k], 'Noun') || terms[k].subject || terms[k].word === 'there';
          k++;
        }
        const next = terms[k];
        if (subject && next && gap(terms[k - 1], next) && (!evidence || evidence.linked(first, next))) {
          // In colloquial wh-questions 's can stand for do-support.
          if (first.suffix === "'s" && base(next) && !participle(next)) first.word = 'does';
          if (follows(first.word, next) || be.test(first.word) && next.word === 'going' && terms[k + 1]?.word === 'to' && base(terms[k + 2])) {
            chain.push(next);
            included.push(next);
            j = k;
          }
        }
      }
      while (j + 1 < terms.length) {
        let k = j + 1;
        while (k < terms.length && modifier(terms[k]) && gap(terms[k - 1], terms[k])) k++;
        const current = chain.at(-1).word, next = terms[k];
        if (!next || !gap(terms[k - 1], next)) break;
        // I'm going home to eat: a place between them keeps going and to apart.
        if (next.word === 'to' && terms.slice(j + 1, k).some(term => term.adverbial)) break;
        const to = terms[k + 1], main = terms[k + 2];
        if (be.test(current) && next.word === 'gonna' && to && gap(next, to) && base(to)) {
          chain.push(next, to);
          included.push(next, to);
          j = k + 1;
          break;
        }
        if (be.test(current) && next.word === 'going' && to?.word === 'to' && base(main)
          && gap(next, to) && gap(to, main)) {
          chain.push(next, to, main);
          included.push(next, to, main);
          j = k + 2;
          break;
        }
        // He used to smoke, but It is used to cut paper.
        if ((have.test(current) || current === 'used' && chain.length === 1 || current === 'ought'
          || current === 'going' && be.test(chain.at(-2)?.word)) && next.word === 'to' && base(to) && gap(next, to)) {
          chain.push(next, to);
          included.push(next, to);
          j = k + 1;
          continue;
        }
        if (!follows(current, next) && !(current === "let's" && base(next))) break;
        for (let n = j + 1; n < k; n++) if (tag(terms[n], 'Negative')) included.push(terms[n]);
        chain.push(next);
        included.push(next);
        j = k;
      }
      const head = terms[j];
      while (terms[j + 1] && gap(terms[j], terms[j + 1]) && (tag(terms[j + 1], 'Particle')
        || particle.test(terms[j + 1].word) && !be.test(head.word)
        && (tag(terms[j + 1], 'Adverb') || !nominal(terms[j + 2])))) included.push(terms[++j]);
      const bare = previousVerb >= 0 && i > previousVerb + 1 && base(first)
        && /^(?:let|make|made|help|helped|see|saw|hear|heard|watch|watched|have|had)$/.test(terms[previousVerb].word)
        && terms.slice(previousVerb + 1, i).every(term => nominal(term));
      const imperative = first.word === "let's" || command && !question || imperativeCue && !question
        && (base(first) && !modal.test(first.word) && !be.test(first.word) || first.word === 'be')
        && (!support.test(first.word) || chain.length > 1);
      const label = gerund(first) && previousVerb >= 0 && i === previousVerb + 1 && gap(terms[previousVerb], first)
        ? 'gerund-phrase' : verbForm(chain, infinitive, imperative, bare);
      const ranges = [];
      for (const term of included) {
        const last = ranges.at(-1);
        const previous = terms[term.index - 1];
        if (last && (term.start < last[1] || previous?.end === last[1] && gap(previous, term))) last[1] = Math.max(last[1], term.end);
        else ranges.push([term.start, term.end]);
      }
      if (!nonfiniteForm.test(label) && !tag(first, 'Participle')) finite(first.start);
      const form = evidence ? evidence.label(label, ranges) : label;
      if (form !== undefined) add('verb', 'verb', ranges);
      if (form) add('form', form, ranges);
      previousVerb = head.index;
      i = j;
    }
  }

  const speaker = /^[ \t]*[-–—](?=[ \t]|\p{L})/u;
  const singing = /[♩♪♫♬]/;
  const terminal = /[.!?…]+["”’')\]]*(?=\s|$)/g;
  // (Dr. Lee) has a period inside, (I disagree.) ends in one.
  const captions = /\[[^\]\r\n]*\]|\((?:[^()\r\n.!?]|\.(?= )){1,40}\)/g;
  // A stammered onset repeats the start of the next word (C-coffee, th-that). A prefix
  // has its own vowel (co-conspirator), and an exact repetition is a word (bye-bye)
  // unless it only holds the sentence together (I-I love you, the-the doctor).
  const stammer = /(?<![\p{L}\d'’-])(?:(?:(i|you|he|she|it|we|they|my|your|his|her|our|their|this|that|there|a|the|and|but|if|to|in|of|is|are|was|were|do|did|can|what|who|where|when|why|how|just)-(?=\1(?:-\1|['’]\p{L}|\s+\p{L})))+|(?:(\p{L}|[^\P{L}aeiou]{2,3})-(?=\2(?:\p{L}|-\2)))+)/giu;
  const mask = text => text.replace(speaker, match => ' '.repeat(match.length))
    .replace(captions, match => ' '.repeat(match.length)).replace(/[♩♪♫♬]/g, ' ')
    .replace(stammer, (match, repeated, onset, at) => !repeated && /\p{Lu}/u.test(text[at]) && /\p{Lu}/u.test(text[at + match.length])
      && /[\p{L}\d,][ \t]+$/u.test(text.slice(0, at)) ? match : ' '.repeat(match.length));

  function* speakerTurns(text) {
    let start = 0;
    for (const split of text.matchAll(/\r?\n(?=[ \t]*[-–—](?:[ \t]|\p{L}))/gu)) {
      yield {text: text.slice(start, split.index), start};
      start = split.index + split[0].length;
    }
    yield {text: text.slice(start), start};
  }

  function previousTail(previousCue, endsSentence) {
    if (!previousCue) return '';
    let last;
    for (const turn of speakerTurns(previousCue)) last = turn.text;
    if (singing.test(last)) return '';
    const context = mask(last).trim();
    let end = 0;
    for (const match of context.matchAll(terminal)) {
      if (!endsSentence || endsSentence(match[0])) end = match.index + match[0].length;
    }
    return context.slice(end).trim();
  }

  // UTF-16 offsets in parser results are relative to each returned text, including its masked spaces.
  function prepareUtterances(text, previousCue = '') {
    const turns = [];
    const context = previousTail(previousCue);
    for (const turn of speakerTurns(text)) {
      const current = mask(turn.text);
      if (!current.trim()) continue;
      // A capitalized subject pronoun with its verb opens a clause of its own. Spliced onto an open verb
      // it turns into an object (found + You look beautiful.), while a name or noun can finish the tail.
      const continues = !/^[^\p{L}]*(?:I|You|He|She|It|We|They)(?:['’]\p{L}|\s+\p{L})/u.test(current);
      const prefix = turn.start === 0 && context && continues && !speaker.test(turn.text) && !singing.test(turn.text) ? context + ' ' : '';
      turns.push({text: prefix + current, start: turn.start, prefix: prefix.length});
    }
    return turns;
  }

  const structureKinds = new Set(['role', 'chunk', 'boundary']);
  const completeEnding = punctuation => /^\.(?![.…])|[!?]/.test(punctuation);
  const nonfiniteForm = /^(?:to-infinitive|bare-infinitive|participle|gerund-phrase)$/;
  // A complementizer before an already determined NP is not its determiner.
  const clauseMarker = /^that\s+(?=(?:the|a|an|my|your|his|her|its|our|their|this|that|these|those)\b)/i;
  const withoutMarker = (text, [a, b]) => [a + (text.slice(a, b).match(clauseMarker)?.[0].length ?? 0), b];

  function structureSentences(raw, source, prefix) {
    const sentences = [];
    const notes = [...source.matchAll(/[♩♪♫♬]/g)];
    const speech = (start, end) => {
      const part = raw.slice(start, end);
      let from = 0;
      for (const match of part.matchAll(terminal)) {
        if (!completeEnding(match[0])) continue;
        const to = match.index + match[0].length;
        if (start + to > prefix && part.slice(from, match.index).trim()) {
          sentences.push({start: start + from, end: start + to, reason: 'no-predicate'});
        }
        from = to;
      }
      if (end > prefix && part.slice(from).trim()) sentences.push({start: start + from, end, reason: 'unfinished'});
    };
    let start = 0;
    for (let i = 0; i < notes.length; i += 2) {
      const opening = notes.length === 1 ? 0 : notes[i].index;
      const end = notes[i + 1] ? notes[i + 1].index + 1 : raw.length;
      speech(start, opening);
      sentences.push({start: opening, end, reason: 'song-or-sound'});
      start = end;
    }
    speech(start, raw.length);
    return sentences;
  }

  function parsedPredicate(token, tokens) {
    if (!/^(?:VERB|AUX)$/.test(token.upos)) return false;
    const form = typeof token.feats === 'string' ? token.feats : token.feats?.VerbForm;
    if (form && /(?:^|[|])(?:VerbForm=)?(?:Inf|Ger|Part|Conv)(?:[|]|$)/.test(form)) return false;
    if (form && /(?:^|[|])(?:VerbForm=)?Fin(?:[|]|$)/.test(form)) return true;
    // SlopSift's token output omits VerbForm. Exclude explicit non-finite constructions.
    return !tokens.some(t => t.head === token.id && t.deprel === 'mark' && word(t.form) === 'to')
      && !/^(?:xcomp|acl)(?::|$)/.test(token.deprel)
      && !/^(?:been|done|gone|gotten|seen|shown|taken|written)$|ing$/i.test(token.form);
  }

  const names = /^(?:will|may)$/;
  // The parser reads the names Will and May as auxiliaries, and an 's behind a noun as a possessive or a
  // punctuation mark, even where the rest of its own tree leaves no room for that. Read both off the tree
  // once, before anything is named.
  function settleParse(parsed) {
    return parsed.map(sentence => {
      const tokens = sentence.tokens.map(t => ({...t}));
      const kids = t => tokens.filter(v => v.head === t.id);
      const auxiliary = v => /^(?:aux|cop)/.test(v.deprel);
      const subject = t => kids(t).some(v => /^nsubj/.test(v.deprel));
      // My son-in-law is one noun.
      for (const t of tokens) {
        const run = tokens.slice(t.id - 1, t.id + 4), [, , inner, , last] = run;
        if (t.upos !== 'NOUN' || inner?.upos !== 'ADP' || !last || !run.every((v, i) => (i % 2 === 1) === (v.form === '-') && (!i || v.start === run[i - 1].end))) continue;
        const outer = [last, t].find(v => !run.some(d => d.id === v.head)), {head, deprel} = outer ?? t;
        for (const v of kids(last)) if (!run.includes(v)) v.head = t.id;
        for (const v of run.slice(1)) Object.assign(v, {head: t.id, deprel: 'flat'});
        Object.assign(t, {head, deprel: deprel === 'compound' && head < t.id ? 'nmod' : deprel});
      }
      // Backwards, so that in Will Will come? the name is known before its auxiliary is judged.
      for (const t of tokens.toReversed()) {
        const next = tokens[t.id], head = tokens[t.head - 1];
        if (!/^(?:Will|May)$/.test(t.form) || t.upos === 'PROPN' && t.deprel !== 'aux' || kids(t).some(v => v.id > t.id && /^nsubj/.test(v.deprel))) continue;
        // An auxiliary governs a plain verb, and is written small inside a sentence. Will do. and Will you come? have
        // one; Will?, Will Byers, Will didn't know and Did Will leave? have none.
        const verb = head && tokens.find(v => v.start >= t.end && word(v.form) !== "n't" && (v === head && /^(?:VERB|AUX)$/.test(v.upos) || v.head === t.head && auxiliary(v)));
        const plain = verb && !modal.test(word(verb.form)) && headword(verb.form, 'verb') === word(verb.form);
        const inside = t.id > 1 && tokens[t.id - 2].upos !== 'PUNCT' && tokens.some(v => /^[a-z]{4}/.test(v.form));
        if (t.deprel === 'aux' && plain && !inside && next.upos !== 'PUNCT' && !kids(head).some(v => v.id < t.id && auxiliary(v))) continue;
        t.upos = 'PROPN';
        if (!/^(?:aux|discourse|punct)/.test(t.deprel)) continue;
        if (next?.form === ',') t.deprel = 'vocative';
        else if (/^(?:NOUN|PROPN)$/.test(next?.upos) && capital.test(next.form)) Object.assign(t, {head: next.id, deprel: 'compound'});
        else t.deprel = subject(head) ? 'dep' : 'nsubj';
      }
      for (const t of tokens) {
        const host = tokens[t.id - 2];
        if (!/^['’]s$/i.test(t.form) || host?.end !== t.start) continue;
        // Part of it's still in the lock: the clitic leans on the last word of the subject.
        let noun = tokens[host.deprel === 'flat' ? host.head - 1 : t.id - 2];
        while (/^nmod$/.test(noun.deprel) && noun.head < noun.id) noun = tokens[noun.head - 1];
        const next = tokens[t.id], said = tokens[noun.head - 1];
        if (/^(?:case|punct|flat)$/.test(t.deprel)) {
          // Sita's there: nobody owns an adverb.
          if (noun.deprel === 'root' && next?.upos === 'ADV' && next.deprel === 'advmod' && next.head === noun.id && !kids(noun).some(v => v.id < t.id && auxiliary(v))) {
            for (const v of kids(noun)) if (v.id > next.id) v.head = next.id;
            Object.assign(next, {head: 0, deprel: 'root'});
            Object.assign(noun, {head: next.id, deprel: 'nsubj'});
            Object.assign(t, {upos: 'AUX', head: next.id, deprel: 'cop'});
          // As the season's Incomparable: a preposition before the noun belongs to what is owned. No owner stands before an article.
          } else if ((/^nsubj/.test(noun.deprel) || noun.deprel === 'nmod' && next?.upos === 'DET') && said.start >= t.end && !/[^s]s$/i.test(said.form)
              && !kids(said).some(v => v.deprel === 'case' && v.id < noun.id) && !kids(said).some(v => v !== t && v.id < said.id && auxiliary(v) && !/^been$/i.test(v.form))) {
            Object.assign(t, {upos: 'AUX', head: said.id, deprel: said.upos === 'VERB' ? 'aux' : 'cop'});
            noun.deprel = noun.deprel.replace(/^nmod$/, 'nsubj');
          }
        // Tom's a liar: whose clitic is the verb is no owner.
        } else if (auxiliary(t) && noun.deprel === 'nmod:poss' && noun.head === t.head) noun.deprel = 'nsubj';
      }
      return {...sentence, tokens};
    });
  }

  // Compromise says which of those are verbs. Give those the relation they lack, so that they head a verb
  // group like any other: auxiliary of a verb, copula elsewhere.
  const settleClitics = (parsed, verbal) => !verbal?.size ? parsed : parsed.map(sentence => ({...sentence,
    tokens: sentence.tokens.map(t => !verbal.has(t.start) ? t
      : {...t, upos: 'AUX', deprel: sentence.tokens[t.head - 1]?.upos === 'VERB' ? 'aux' : 'cop'})}));

  // parse[i] is the UD sentence array for prepareUtterances(text, previousCue)[i].
  // mapDependencies is the same mapper in Node and the parser-enabled browser bundle.
  function analyze(text, dictionary, {previousCue, parse, mapDependencies} = {}) {
    const items = [], targets = [];
    const turns = prepareUtterances(text, previousCue);
    for (let i = 0; i < turns.length; i++) {
      const {text: raw, start, prefix} = turns[i];
      const parsed = parse?.[i] && settleParse(parse[i]);
      const project = !start && !prefix ? ranges => ranges : ranges => ranges
        .filter(([a, b]) => a === b ? a >= prefix : b > prefix)
        .map(([a, b]) => [start + Math.max(a - prefix, 0), start + b - prefix]);
      const add = (kind, label, ranges) => {
        const visible = project(ranges);
        if (visible.length) items.push({kind, label, ranges: visible});
      };
      const target = (entry, ranges) => {
        const visible = project(ranges);
        if (visible.length) targets.push({...entry, ranges: visible, surface: visible.map(([a, b]) => text.slice(a, b)).join(' ')});
      };
      const original = raw.slice(0, prefix) + text.slice(start, start + raw.length - prefix);
      const source = parsed || dictionary ? original : raw;
      const sentences = structureSentences(raw, original, prefix);
      const sentenceAt = a => sentences.find(sentence => a >= sentence.start && a < sentence.end);
      const pending = [];
      const recordPredicate = a => {
        const sentence = sentenceAt(a);
        if (sentence?.reason === 'no-predicate') sentence.reason = null;
      };
      const collect = (kind, label, ranges) => {
        if (structureKinds.has(kind)) pending.push({kind, label, ranges});
        else add(kind, label, ranges);
      };
      const verbal = analyzeUtterance(raw, dictionary && !singing.test(source) ? dictionary : undefined, collect, target, parsed, source, prefix, recordPredicate);
      if (parsed) {
        for (const {tokens} of parsed) for (const token of tokens) {
          if (sentenceAt(token.start)?.reason === 'no-predicate' && parsedPredicate(token, tokens)) recordPredicate(token.start);
        }
      }
      // Keep the lexical context unchanged; only structure treats earlier ellipses as pauses.
      const first = sentences[0];
      if (first?.start === 0 && first.reason === 'no-predicate' && !start && !speaker.test(original)
        && !singing.test(original) && /\.{2,}|…/.test(previousCue ?? '')) {
        const context = previousTail(previousCue, completeEnding);
        if (context.length > Math.max(0, prefix - 1)) {
          const joined = context + ' ' + raw.slice(prefix, first.end);
          const ignore = () => {};
          analyzeUtterance(joined, undefined, ignore, ignore, [], joined, 0, () => { first.reason = null; });
        }
      }
      if (parsed && sentences.some(sentence => !sentence.reason)) {
        for (const [kind, annotations] of Object.entries(mapDependencies(settleClitics(parsed, verbal), source, {prefix}))) {
          for (const annotation of annotations) {
            const [label, spans] = annotation.split('@');
            collect(kind, label, spans.split('+').map(span => span.split(':').map(Number)));
          }
        }
      }
      const lastChunk = new Set();
      for (const {kind, label, ranges} of pending) {
        const sentence = sentenceAt(ranges[0][0]);
        if (!sentence || sentence.reason || ranges.some(([, b]) => b > sentence.end)) continue;
        // Rule chunks can be adjacent across two sentences in one speaker turn.
        if (!parsed && kind === 'boundary' && !lastChunk.has(sentence)) continue;
        add(kind, label, label === 'subject' ? ranges.map(range => withoutMarker(raw, range)) : ranges);
        if (kind === 'chunk') lastChunk.add(sentence);
      }
    }
    return {items, targets};
  }

  const contentPos = tags => tags.includes('Noun') && !tags.includes('Pronoun') && !tags.includes('Possessive') ? 'noun'
    : tags.includes('Adjective') ? 'adj' : tags.includes('Adverb') && !tags.includes('Negative') ? 'adv' : null;

  // Captions never reach the parser, but their words still have a part of speech.
  function tagWords(text) {
    return nlp(text).json({offset: true}).flatMap(({terms}) => terms).map(({tags, offset: {start, length}}) =>
      ({start, end: start + length, pos: tags.includes('Verb') ? 'verb' : contentPos(tags)}));
  }

  function analyzeUtterance(text, dictionary, add, target, parsed, source, prefix, finite) {
      // Compromise treats newlines as sentence breaks; preserve offsets across visual wrapping.
      const doc = nlp(text.replace(/[\r\n]/g, ' '));
      const bounds = term => {
        const start = term.offset.start;
        const elision = !term.text && term.tags.includes('Auxiliary') && text.slice(Math.max(0, start - 3), start).match(/['’](?:ve|d|ll|re|m|s)$/i);
        return elision ? [start - elision[0].length, start] : [start, start + term.offset.length];
      };
      const span = terms => [bounds(terms[0])[0], bounds(terms.at(-1))[1]];
      const verbs = doc.verbs().json({offset: true}).map(group => ({...group,
        terms: group.terms.filter(term => term.text || bounds(term)[0] < bounds(term)[1])})).filter(group => group.terms.length);
      const nouns = parsed ? [] : doc.nouns().json({offset: true}).map(group => group.terms.filter(term => term.text))
        .filter(group => group.length);
      const sentences = doc.json({offset: true});
      const allTerms = sentences.flatMap(sentence => sentence.terms).filter(term => term.text);
      const covered = new Set();
      const chunks = [];
      const syntax = dictionary && parsed && expressionSyntax(parsed);
      const evidence = parsed && verbEvidence(parsed, text);
      for (const sentence of sentences) {
        const visible = [], grammar = [];
        for (const term of sentence.terms) {
          const start = term.offset.start, end = start + term.offset.length;
          if (term.text) {
            const token = {word: word(term.text), tags: term.tags, start, end};
            if (dictionary) visible.push({...token, id: term.id});
            grammar.push({...token, word: term.implicit && tag(term, 'Verb') && token.word !== "let's" && token.word !== 'gonna' ? term.implicit : token.word,
              index: grammar.length});
          } else if (tag(term, 'Verb')) {
            const suffix = text.slice(Math.max(0, start - 3), start).match(/['’](?:ve|d|ll|re|m|s)$/i)?.[0];
            if (suffix) grammar.push({word: term.implicit, suffix: word(suffix), tags: term.tags,
              start: start - suffix.length, end, index: grammar.length});
          }
        }
        verbChunks(evidence ? evidence.align(grammar) : grammar, text, sentence.text.endsWith('?'), add, finite, evidence);
        matchExpressions(visible, source, prefix, dictionary, add, target, covered, syntax);
        const sentenceIndex = sentence.terms[0]?.index[0];
        let groups = verbs.filter(group => group.terms[0].index[0] === sentenceIndex);
        const sentenceNouns = nouns.filter(terms => terms[0].index[0] === sentenceIndex);
        let questionSubject;
        if (!parsed && groups.length === 2 && sentence.text.endsWith('?')) {
          const [aux, verb] = groups;
          const between = sentenceNouns.find(terms => span(terms)[0] >= span(aux.terms)[1] && span(terms)[1] <= span(verb.terms)[0]);
          const first = aux.terms[0].normal;
          if (between && /^(do|does|did|will|would|can|could|should|may|might|must)$/.test(first)) {
            questionSubject = between;
            groups = [{...verb, terms: [...aux.terms, ...verb.terms], lexicalTerms: verb.terms,
              ranges: [span(aux.terms), span(verb.terms)]}];
          }
        }
        for (const group of groups) {
          if (!parsed) for (const range of group.ranges || [span(group.terms)]) chunks.push(['verb', range]);
          const lexical = group.lexicalTerms || group.terms;
          const head = lexical.find(term => term.tags.includes('Verb') && !term.tags.some(tag => ['Auxiliary', 'Particle', 'Modal'].includes(tag))) || lexical[0];
          const lemma = group.verb.infinitive.replace(/^[^a-z]+/i, '').toLowerCase();
          if (!covered.has(head.id) && head.text && !head.tags.includes('Modal') && lemma) target({lemma, pos: 'verb'}, [bounds(head)]);
          for (const term of group.terms) if (term.tags.some(tag => ['Verb', 'Particle', 'Auxiliary'].includes(tag))) covered.add(term.id);
        }
        // In clauses with several predicates, require a subject immediately before its verb.
        if (!parsed && groups.length > 1) {
          for (const {terms} of groups) {
            const [start] = span(terms);
            const subject = sentenceNouns.find(noun => {
              const [, end] = span(noun);
              return end <= start && !text.slice(end, start).trim();
            });
            if (subject && !/\bto\s*$/i.test(text.slice(0, start))) {
              const range = withoutMarker(text, span(subject));
              chunks.push(['subject', range]);
              add('role', 'subject', [range]);
            }
          }
        }
        // A bare post-verbal NP is not always an object.
        if (!parsed && groups.length === 1) {
          const verb = groups[0];
          const [start, end] = span(verb.terms);
          const subject = questionSubject ? span(questionSubject) : sentenceNouns.map(span).findLast(([a, b]) =>
            b <= start || (a < start && start < b && /['’]/.test(text[start])));
          const objects = sentenceNouns.filter(terms => span(terms)[0] >= end);
          if (subject) {
            const range = withoutMarker(text, questionSubject ? subject : [subject[0], Math.min(subject[1], start)]);
            chunks.push(['subject', range]);
            add('role', 'subject', [range]);
          }
          if (objects.length && !verb.verb.grammar.passive && !/^(be|seem|become)$/.test(verb.verb.infinitive)) {
            const first = objects[0];
            const gap = text.slice(end, span(first)[0]);
            if (!gap.trim()) {
              const second = objects[1];
              if (second && /^(give|send|tell|show|offer|hand|lend|bring|buy)$/.test(verb.verb.infinitive)
                && !text.slice(span(first)[1], span(second)[0]).trim()) {
                chunks.push(['indirect-object', span(first)], ['object', span(second)]);
                add('role', 'indirect-object', [span(first)]);
                add('role', 'object', [span(second)]);
              } else {
                chunks.push(['object', span(first)]);
                add('role', 'object', [span(first)]);
              }
            }
          }
        }
      }
      for (const terms of nouns) {
        const range = span(terms);
        if (!chunks.some(([, [a, b]]) => a < range[1] && range[0] < b)) chunks.push(['noun-phrase', range]);
      }
      let previous;
      for (const [label, range] of chunks.sort((a, b) => a[1][0] - b[1][0])) {
        if (previous && previous[1] > range[0]) continue;
        if (previous) add('boundary', '/', [[range[0], range[0]]]);
        add('chunk', label, [range]);
        previous = range;
      }
      for (const term of allTerms) {
        if (covered.has(term.id)) continue;
        const pos = contentPos(term.tags);
        if (pos) target({pos}, [bounds(term)]);
      }
      return evidence?.clitics;
  }

  // Capitalization and PROPN also apply to ranks, offices and institutions.
  // Restrict name collisions to personal names with a misleading common meaning.
  const personalNames = new Set([
    'amber', 'ash', 'barry', 'ben', 'bill', 'bob', 'chad', 'chase', 'chuck',
    'cliff', 'dawn', 'dick', 'dusty', 'frank', 'harry', 'jack', 'jim', 'john', 'joy',
    'justin', 'lily', 'lucy', 'mark', 'matt', 'max', 'mike', 'pat', 'penny', 'peter', 'ray',
    'rob', 'roger', 'rose', 'sandy', 'sue', 'ted', 'tom', 'tony', 'victor', 'violet',
  ]);

  const quantity = /\b(?:\d+|one|two|three|four|five|six|seven|eight|nine|ten|eleven|twelve|thirteen|fourteen|fifteen|sixteen|seventeen|eighteen|nineteen|twenty|thirty|forty|fifty|sixty|seventy|eighty|ninety|hundred|thousand|million|few|several|many|couple of)$/i;
  const capital = /^[A-Z][a-z]/;
  const timeUnit = /^(?:seconds?|minutes?|hours?|days?|nights?|weeks?|months?|years?|decades?|time)$/i;
  const adjectival = t => /^(?:ADJ|ADV)$/.test(t?.upos);
  // Kinds of nouns come from their own leading senses, never from a list of nouns.
  function isKind(form, index, pattern, count = 1) {
    const noun = word(form || ''), kind = new RegExp(pattern);
    return !!index.entries[(index.forms[noun+'|noun'] || noun)+'|noun']?.slice(0,count).some(sense => kind.test(sense));
  }
  function personObject(t, index) {
    const noun = word(t.object || '');
    // My Kindle is a thing; only a bare name is a person.
    return t.objectPos === 'PROPN' && !t.objectDet || /^(?:me|you|him|her|us|them|someone|everyone|anyone|nobody)$/i.test(t.object) ||
      nlp('the ' + (index.forms[noun + '|noun'] || noun)).has('(#Person|#Actor)');
  }
  // Only reinterpret an attested entry. Punctuation matters: 'right here',
  // 'the right turn' and 'Right, ...' have different functions in dialogue.
  // objectIs tests the object's own dictionary senses. Each rule first settles what an
  // object it has never seen means, and the kinds are the exceptions to that default.
  function conversationalSense(w, before, after, t, context, word, senses, objectIs, person) {
    const edge = !before || /[.!?,:;\]"“—-]$/.test(before);
    const end = !after || /^[.,!?:;…—-]/.test(after);
    if (w === 'dear' && /\boh\s*,?$/i.test(before) && end) return context.ohDear;
    if (/^(?:god|gosh|goodness|jesus|christ|heavens)$/.test(w) && end && /\bthank$/i.test(before)) return context.godThank;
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
    const address = end && (t.deprel === 'vocative' || /,$/.test(before) || edge);
    if (address && /^(?:dear|honey|sweetheart|darling|babe|sweetie|love|sugar|angel|baby)$/.test(w)) return context.dearAddress;
    if (address && /^(?:man|buddy|pal|mate|dude|bro|bud|champ|kiddo|sonny)$/.test(w)) return context.friendAddress;
    if (address && /^(?:folks|guys|ladies|gentlemen)$/.test(w)) return context.groupAddress[w];
    if (address && w === 'sir') return context.sirAddress;
    if (address && /^(?:madam|ma’am|ma'am)$/.test(w)) return context.madamAddress;
    if (end && (edge || /\b(?:oh|my|good|dear|jesus)$/i.test(before)) && /^(?:god|gosh|jesus|christ|heavens|goodness|lord)$/.test(w))
      return /^(?:god|jesus|christ|lord)$/.test(w) ? context.religiousExclamation : context.mildExclamation;
    if (edge && !before.endsWith(',') && end && Object.hasOwn(context.replies,w)) return context.replies[w];
    if (w === 'sick' && /^of\b/i.test(after)) return context.sickOf;
    if (w === 'positive' && /^(?:that|about)\b/i.test(after)) return context.positiveCertain;
    if (w === 'straight' && /\b(?:tell|give) (?:it to )?(?:me|us)$/i.test(before)) return context.tellStraight;
    if (w === 'clean' && /\b(?:come|came)$/i.test(before)) return context.comeClean;
    if (w === 'dead' && t.deprel === 'advmod' && adjectival(t.parent)) return context.deadModifier;
    if (w === 'dear' && edge && /^[A-Z]/.test(after)) return context.dearLetter;
    if (w === 'bloody' && t.deprel === 'amod') return context.bloodyModifier;
    if (w === 'positive' && /\b(?:test|tested|testing)$/i.test(before)) return context.testPositive;
    if (w === 'late' && /\b(?:the|my|his|her|our|your|their)$/i.test(before) && /^[A-Z]/.test(after)) return context.deceased;
    if (t.pos === 'noun') {
      if (/^(?:lord|lady|sir|miss)$/.test(w) && /^[A-Z][a-z]/.test(after) && /^[A-Z][a-z]/.test(t.surface))
        return context.titles[w];
      if (w === 'father' && t.upos === 'PROPN' && /^[A-Z]/.test(after)) return context.fatherTitle;
      if (w === 'crown' && /\bthe$/i.test(before)) return context.theCrown;
      if (w === 'cabinet' && /^[A-Z][a-z]/.test(t.surface)) return context.cabinetOffice;
      if (w === 'charge' && /^of\b/i.test(after) && /\bin$/i.test(before)) return context.inCharge;
      if (w === 'spell' && /\b(?:for|a short|a little)$/i.test(before)) return context.forASpell;
      if (w === 'folks' && /\b(?:my|his|her|your|our|their)$/i.test(before)) return context.familyFolks;
      if (Object.hasOwn(context.money,w) && (t.quantified || quantity.test(before) || /\ban?$/i.test(before)))
        return context.money[w];
      // A bare of-complement permits a measure reading, but can also describe a photo.
      if (word === 'shot' && /^of\s+(?!(?:an?|the|my|your|his|her|our|their)\b)\w/i.test(after))
        return [...context.drinkShot,senses[0]];
      if (word === 'joint' && t.deprel === 'obj' && /\b(?:a|another)$/i.test(before)) return context.objectJoint;
      if (w === 'cheers' && end) return context.cheersReply;
    }
    if (t.pos === 'verb') {
      if (word === 'charge' && /^(?:(?:him|her|them|us|me|you) )?with\b/i.test(after)) return context.chargeAccuse;
      if (word === 'charge' && /^(?:\$|\d|(?:me|you|them|us|him|her) (?:\$|\d|for\b))/i.test(after)) return context.chargeFee;
      if (word === 'blow' && /^it$/i.test(t.object)) return context.blowIt;
      if (word === 'hurt' && t.object) return context.hurtObject;
      if (word === 'move' && t.object) return [...context.moveObject,senses[0]];
      if (word === 'serve' && (timeUnit.test(t.object) || /^sentences?$/i.test(t.object))) return context.serveTime;
      if (/^(?:NOUN|PROPN)$/.test(t.objectPos) && !person()) {
        // One thing or several take a charge. What has no number, a sum or whoever pays is billed.
        if (word === 'charge' && (t.objectDet || /s$/i.test(t.object)) && !objectIs('amount',3) && !objectIs('payer',2))
          return [...context.chargeDevice,senses[0]];
        if (word === 'catch' && objectIs('vehicle')) return context.catchTransport;
        if (word === 'run' && !timeUnit.test(t.object) && !objectIs('course')) return [...context.runBusiness,senses[0]];
        if (word === 'deal') return context.dealObject;
        if (word === 'drop' && objectIs('legal',3)) return context.dropLegal;
        if (word === 'drop' && objectIs('topic')) return context.dropTopic;
        // Whatever is one's own, or is missed right now, is longed for. The rest, and any occasion, went by.
        if (word === 'miss' && (objectIs('occasion') || objectIs('vehicle') || t.indefinite || t.objectDet !== 'nmod:poss' &&
            !(/^miss(?:es)?$/.test(w) && /(?:^|[.!?,;—-]\s*|\b(?:and|but|so|because|that|if|how|do|does)\s+)(?:i|you|we|they|he|she)(?:\s+(?:really|still|just|do|also|kinda|so|already))*$/i.test(before))))
          return [...context.missChance,senses[0]];
      }
    }
    if (w === 'right' && /,$/.test(before) && after.startsWith('?')) return context.rightTag;
    if (w === 'right' && t.deprel === 'advmod' && t.parent?.upos !== 'VERB' && t.parent?.ranges[0][0] > t.ranges[0][0]) return context.rightLocation;
    if (w === 'right' && /\ball$/i.test(before)) return /^all$/i.test(before) && end ? context.rightAllReply : context.rightAllModifier;
    if (/^(?:hell|heck|fuck)$/.test(w) && /\bthe$/i.test(before) && /^(?:out|off|away|up|down)\b/i.test(after)) return context.particleIntensifier;
    if (w === 'please' && (edge || end) && !/^(?:me|him|her|them|us|yourself)\b/i.test(after)) return context.politePlease;
    if (w === 'excuse' && /^me\b/i.test(after) && edge) return context.excuseMe;
    if (w === 'pardon' && (end || /^me\b/i.test(after)) && edge) return after.startsWith('?') ? context.pardonQuestion : context.pardonMe;
    if (w === 'sure' && edge && end) return context.sureReply;
    if (w === 'fine' && edge && end) return context.fineReply;
    if (w === 'enough' && edge && end) return context.enoughStop;
    if (w === 'look' && edge && after.startsWith(',')) return context.lookAttention;
    if ((w === 'kind' || w === 'sort') && /^of\b/i.test(after) &&
      !/\b(?:a|the|what|which|this|that|some|any|no|same|different)$/i.test(before)) return context.kindOf;
    if (end && (edge || t.deprel === 'vocative' || /\b(?:hey|hi|oh)$/i.test(before))) {
      if (w === 'so') return after.startsWith('?') ? context.soQuestion : context.soTransition;
      if (w === 'boy' && edge && after.startsWith(',')) return context.boyExclamation;
      if (w === 'son' || w === 'kid') return context.childAddress;
      if (w === 'morning' && !/^\?/.test(after)) return context.morningGreeting;
      if (w === 'well') return context.wellPause;
      if (w === 'right') return after.startsWith(',') ? context.rightTransition : context.rightReply;
    }
    if (w === 'mean' && /(?:^|[.!?,:;\]—-]\s*)i$/i.test(before) && after.startsWith(',')) return context.iMean;
    if (w === 'course' && edge && /^not\b/i.test(after)) return context.ofCourse;
    if (/^(?:loads|tons|heaps)$/.test(w) && /^of\b/i.test(after) && !quantity.test(before)) return context.loadsOf;
    if (w === 'ex' && /^-\p{L}/u.test(after)) return context.exPrefix;
    if (w === 'better' && /\b(?:had|i|you|we|he|she|they|it|that|[a-z]+['’]d)$/i.test(before) &&
      (t.beforeVerb || /^not\b/i.test(after))) return context.hadBetter;
    if (w === 'sake' && /\bfor\s+(?:god|christ|heaven|goodness|fuck)(?:['’]s)?$/i.test(before) && end) return context.forSake;
    if (w === 'supposed' && /^to\b/i.test(after)) return context.supposedTo;
    if (w === 'miss' && /^\p{Lu}\p{Ll}/u.test(after) && t.surface === 'Miss') return context.titleMiss;
    if (w === 'prime' && /^minister\b/i.test(after)) return context.primeMinisterModifier;
    if (w === 'minister' && /\bprime$/i.test(before)) return context.primeMinister;
    if (w === 'lord' && /\bmy$/i.test(before)) return context.titleLord;
    if (w === 'little' && /\ba$/i.test(before) && /^bit\b/i.test(after)) return context.aLittleBit;
    if (w === 'barely' && /^any\b/i.test(after)) return context.barelyAny;
    if (w === 'why' && /\b(?:that|this|which|it)(?:['’]s| is| was)$/i.test(before)) return context.reasonWhy;
    if (t.beforeInfinitive && /^to\b/i.test(after)) {
      if (have.test(w)) return context.haveTo;
      if (w === 'going') return context.goingTo;
      if (w === 'used' && !/(?:\b(?:am|is|are|was|were|be|been)|['’](?:m|s|re))$/i.test(before)) return context.usedTo;
    }
    if (w === 'known' && /(?:\b(?:be|is|are|was|were|been)|['’]s)$/i.test(before)) return context.beKnown;
    if (w === 'watch' && /^(?:where|out)\b/i.test(after)) return context.watchOut;
  }

  function displaySenses(target, index, text, {context:gloss, shortNounLength, objectKinds}) {
    const {expression, ranges} = target;
    const surface = word(target.surface);
    const before = ranges && text ? text.slice(0, ranges[0][0]).trimEnd() : '';
    const after = ranges && text ? text.slice(ranges.at(-1)[1]).trimStart() : '';
    let pos = target.pos;
    let lemma = word(target.lemma || surface).replace(/[.,!?;:]+$/, '');
    if (!expression) {
      // Do not attach a contracted auxiliary's meaning to the following word.
      if (pos === 'verb' && (be.test(surface) || lemma === 'be' || modal.test(surface))) return;
      if (lemma === 'have' && ((!have.test(surface) && surface !== 'having')
        || /^(?:(?:i|you|we|he|she|it|they)\s+)?got\b/i.test(after))) return;
      if (lemma === 'do' && (/n't$/.test(surface) || (support.test(surface)
        && !/\b(?:to|can|could|will|would|should|did|don't)$/i.test(before)
        && /^(?:i|you|we|he|she|it|they|that|this)\s+\w/i.test(after)))) return;
      if (surface === "let's" || (surface === 'know' && /\byou$/i.test(before) && /^[,.?]/.test(after))) return;
      if (target.upos === 'PROPN' && /^[A-Z][a-z]/.test(target.surface) && personalNames.has(surface) &&
        !/\b(?:a|an|the|my|your|his|her|our|their|this|that|last|next|in|on)$/i.test(before)) return;
      if (pos === 'noun' && /^(?:will|can|may|might|would|could|should|shall|anyone|someone|everyone|anything|something|everything)$/.test(surface)) return;
      if (surface === 'there' && /^(?:is|are|was|were|(?:must|may|can|might|will)\s+be)\b/i.test(after)) return;
      if (pos !== 'other' && /^(?:here|there|later|just)$/.test(surface)) pos = 'adv';
      if (surface === 'next' && pos === 'noun') pos = 'adj';
      if (pos === 'noun' && /^(?:good|okay|sure|pretty|nice|cool|sorry|great|wrong|right|alright)$/.test(surface) &&
        !/\b(?:a|the|my|your)$/i.test(before) && index.entries[surface+'|adj']) pos = 'adj';
      if (surface === 'miss' && target.surface === 'Miss' && /^[A-Z][a-z]/.test(after)) pos = 'noun';
      if (surface === 'well' && index.entries['well|adj'] && /^(?:enough|again|today)\b/i.test(after) &&
        /(?:\b(?:be|is|are|was|were|been|feel|feeling)|['’](?:s|m|re))(?:\s+(?:not|yet|very|quite|still))*$/i.test(before)) pos = 'adj';
      if (surface === 'mean' && pos === 'adj' && /\b(?:it|that|this|you)$/i.test(before)) pos = 'verb';
      // A group infinitive can include other words. Prefer the attested single-word form.
      const base = surface.replace(/'s$/, '');
      const root = index.forms[base + '|' + pos];
      if (base === 'minutes' && pos === 'noun' && index.entries['minute|noun'] &&
        (quantity.test(before) || /\b(?:last|next|more|extra)$/i.test(before) ||
          /^(?:ago|later|early|late|left|away|before|after|until|to go)\b/i.test(after))) lemma = 'minute';
      else if (root) lemma = root;
      else if (lemma.includes(' ') || !index.entries[lemma + '|' + pos]) lemma = base;
      if (pos === 'adj' && !index.entries[lemma + '|adj'] && /(?:ing|ed)$/.test(base) && index.forms[base + '|verb']) {
        pos = 'verb';
        lemma = index.forms[base + '|verb'];
      }
    }
    const senses = index.entries[lemma + '|' + pos];
    if (!senses) return;
    const objectIs = (kind, count) => isKind(target.object,index,objectKinds[kind],count);
    if (!expression && ranges && text) {
      const context = conversationalSense(surface,before,after,target,gloss,lemma,senses,objectIs,() => personObject(target,index));
      if (context) {
        const first = Array.isArray(context) ? context : [context];
        const alternatives = index.entries[lemma+'|adj'] || [];
        return {lemma,pos,senses:[...new Set([...first,...senses,...alternatives])],focus:first.length};
      }
      // A bare one-syllable noun is poor evidence for a title or a personal name.
      if (pos === 'noun' && /^[A-Z][a-z]/.test(target.surface) && senses.length === 1 && senses[0].length === shortNounLength &&
        (target.deprel === 'vocative' || (target.upos === 'PROPN' && target.deprel === 'flat') ||
          (/^(?:[,!?.]|$)/.test(after) && /(?:,|\bhey|\bhi)$/i.test(before)) ||
          ((!before || /[-\]]$/.test(before)) && after.startsWith(',')))) return;
      if (surface === 'little' && /\ba$/i.test(before) && /^[a-z]/i.test(after)) {
        return {lemma, pos, senses:[senses[0], gloss.littleModifier, ...senses.slice(1)]};
      }
      if (surface === 'got' && /^it\s*[!.?]/i.test(after) && /\b(?:i|you|we)$/i.test(before)) {
        return {lemma, pos, senses:[gloss.gotIt, ...senses]};
      }
    }
    // Promote a reviewed sense only when the local complement supports it.
    let preferred;
    if (surface === 'afraid' && /\bi(?:['’]m| am)$/i.test(before) &&
      /^(?:that|i|you|we|they|he|she|it|there|not|so|the|this|these|those)\b/i.test(after)) preferred = gloss.afraidIntro;
    if (surface === 'cool' && (/^with\b/i.test(after) || (/^(?:[?.!,]|$)/.test(after) &&
      /(?:\b(?:that|this|it|we|you|is|are)|['’](?:s|re))$/i.test(before)))) preferred = gloss.coolAgreement;
    if (lemma === 'cast' && target.object) preferred = objectIs('magic') ? gloss.castMagic : personObject(target,index) && gloss.castActor;
    if (lemma === 'count' && !target.object) {
      if (/^as\b/i.test(after) || /\b(?:that|it|this|those|these|doesn't|don't|didn't)$/i.test(before)) preferred = gloss.countQualified;
      else if (/\b(?:every|each)\s+\w+$/i.test(before)) preferred = gloss.countImportance;
    }
    if (lemma === 'copy' && /\b(?:do you|can you|i)$/i.test(before) && /^[.?!]/.test(after)) preferred = gloss.copyRadio;
    if (surface === 'just' && /^(?:when|as|then|in time)\b/i.test(after)) preferred = gloss.justTime;
    if (lemma === 'take' && /^(?:(?:a|an|one|two|three|some|\d+)\s+)?(?:time|while|minutes?|seconds?|hours?|days?|years?)\b/i.test(after)) preferred = gloss.takeTime;
    if (lemma === 'make' && (objectIs('earnings') || after.startsWith('$'))) preferred = gloss.makeMoney;
    if (lemma === 'see' && /^(?:[.!?]|$)/.test(after) && /\bi$/i.test(before)) preferred = gloss.seeUnderstood;
    if (lemma === 'get' && surface === 'got' && /(?:\b(?:have|has)(?:\s+\w+)?|['’](?:s|ve))$/i.test(before)) preferred = gloss.gotPossession;
    if (lemma === 'then' && /\b(?:back|by|until|since)$/i.test(before)) preferred = gloss.thenTime;
    if (lemma === 'really' && /(?:\bnot|n't)$/i.test(before)) preferred = gloss.notReally;
    if (lemma === 'have' && objectIs('meal')) preferred = gloss.haveMeal;
    if (preferred && senses.includes(preferred)) return {lemma, pos, senses: [preferred, ...senses.filter(s => s !== preferred)]};
    return {lemma, pos, senses};
  }

  function lookup(targets, dictionary, index, text, count = 2, language) {
    if (![1, 2, 3].includes(count)) throw new RangeError('Expected 1–3 meanings');
    if (index && index.schemaVersion !== 1) throw new Error('Unsupported meanings dictionary version');
    const hits = [];
    for (const target of targets) {
      const {surface, lemma, pos, gloss: dictionaryGloss} = target;
      const display = index && displaySenses(target, index, text, language);
      const word = display?.lemma || (lemma || surface).toLowerCase();
      const senses = display?.senses || dictionaryGloss?.split('; ');
      if (!senses) continue;
      // A contraction can yield two POS candidates anchored to the same token.
      if (index && target.ranges?.length === 1 && hits.some(h => h.ranges?.length === 1
        && h.ranges[0][0] === target.ranges[0][0] && h.ranges[0][1] === target.ranges[0][1])) continue;
      const meanings = senses.slice(0, count);
      const hit = {word, pos: display?.pos || pos, gloss: meanings.join('; ')};
      if (index) Object.assign(hit, {meanings, senses, focus:display?.focus, ranges:target.ranges, surface, expression:!!target.expression});
      hits.push(hit);
    }
    return {source: index ? 'meanings' : dictionary ? 'wiktionary' : 'unavailable',
      queried: targets.length, hits};
  }

  // A headword for one form, so that inflections missing from the dictionary still share it.
  function headword(surface, pos) {
    const form = word(surface);
    if (pos === 'verb') return nlp(form).tag('Verb').verbs().toInfinitive().text() || form;
    const terms = nlp(form);
    if (pos === 'noun' && terms.has('#Plural')) return terms.nouns().toSingular().text() || form;
    return form;
  }

  const api = {analyze, prepareUtterances, indexExpressions, lookup, headword, isKind, tagWords, categories, captions};
  if (typeof module === 'object') module.exports = api;
  else globalThis.SubLineAnalysis = api;
})();
