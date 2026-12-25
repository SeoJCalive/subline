(() => {
  const nlp = typeof module === 'object' ? require('./vendor/compromise.js') : globalThis.nlp;
  const categories = ['verb', 'form', 'role', 'boundary', 'chunk', 'expression', 'feeling'];
  const word = text => text.toLowerCase().replaceAll('’', "'");
  const be = /^(?:am|is|are|was|were|be|been|being)$/;
  const have = /^(?:have|has|had)$/;
  const support = /^(?:do|does|did)$/;
  const modal = /^(?:will|shall|would|can|could|should|may|might|must|ought|oughta|gotta|hafta)$/;
  const past = /^(?:was|were|had|did|got)$/;
  // English verbs whose past is spelled like the base, and those whose participle is.
  const samePast = /^(?:(?:re|mis|over|under|out|off|up|in|be|sub|proof|broad|fore)?(?:beat|bet|bid|burst|cast|cost|cut|fit|hit|hurt|knit|lay|let|put|quit|read|rid|set|shed|shut|slit|spit|split|spread|thrust|wed|wet)|bust|sweat)$/;
  const sameParticiple = /^(?:be|over|out|re)?(?:come|run)$/;
  // Participles of verbs that take no passive, or hardly any. With no object to tell, only the verb
  // says that he's quit has and that he's hurt is.
  const intransitive = /^(?:gone|fallen|risen|arisen|happened|occurred|arrived|slept|died|disappeared|quit|burst|lasted)$/;
  // Behind a bare 's with nothing more to tell, somebody has mostly done something, He's eaten, and something has
  // mostly been done, The bill's paid. These are what others do to somebody, and what happens to a thing by itself.
  const undergone = /^(?:accused|appointed|arrested|assigned|attacked|banished|betrayed|blindfolded|buried|captured|charged|convicted|cursed|demoted|disqualified|dressed|drugged|elected|electrocuted|expelled|fired|forced|handcuffed|hired|incarcerated|invited|kidnapped|killed|murdered|ordered|poisoned|possessed|promoted|quarantined|robbed|scheduled|sentenced|shot|shown|surrounded|suspended|taken|told|trapped|vaccinated|warned|wounded)$/;
  const happens = /^(?:been|begun|changed|crashed|ended|escaped|expanded|exploded|failed|got|gotten|grown|had|improved|landed|leaked|left|moved|passed|returned|started|stopped|survived|vanished|won|worked|(?:over|be)?come)$/;
  const particle = /^(?:up|down|out|off|on|over|away|back|around|through|along|apart|aside|in|by|together)$/;
  // What these make or see somebody do is a plain verb.
  const causes = /^(?:let(?:s|ting)?|mak(?:es?|ing)|made|help(?:s|ed|ing)?|see(?:s|n|ing)?|saw|hear(?:s|d|ing)?|watch(?:es|ed|ing)?|feel(?:s|ing)?|felt|ha(?:ve|s|d|ving))$/;
  // Go see, come help, wanna dance: a plain verb stands right behind these.
  const follows = /^(?:go(?:es|ing|ne)?|went|c[oa]me|help(?:s|ed|ing)?|wanna)$/;
  // What these make or want done to something is a participle.
  const undergoes = /^(?:get(?:s|ting)?|got(?:ten)?|ha(?:ve|s|d|ving)|keep(?:s|ing)?|kept|like|want(?:s|ed|ing)?|need(?:s|ed|ing)?)$/;
  // I'm here begging you: these belong to be and not to the verb behind them, and so does the like of It's like flying.
  // Else is said of the word before it: Who else knows?
  const place = /^(?:here|there|home|nearby|(?:up|down)stairs|(?:in|out)side|like|else)$/;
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

  function indexExpressions({schemaVersion, entries, forms, families = {}}) {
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
    return {heads, roots, families:new Map(Object.entries(families).flatMap(([family,words]) => words.map(w => [w,family])))};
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
      // Do you know what this is? A question word with a subject behind it opens a clause of its own.
      if (/^(?:what|who|where|how)$/.test(word(last.form)) && allTokens.some(t => above(t) === last && t.deprel === 'nsubj' && t.start >= end)) return false;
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
        if (frame === 'preposition-object' && entry.words[1] === 'something' && word(last.form) === 'from') {
          const hidden = allTokens.find(t => above(t) === first && t.deprel === 'obj');
          if (!hidden || isAnimate(hidden) || !isAnimate(oblique)) return false;
        }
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
      // In the same boat is listed as an adjective.
      const prepositional = entry.pos === 'prep_phrase' || entry.pos === 'adj' && first.deprel === 'case';
      if (entry.pos === 'adj' && !prepositional && (root.upos !== 'ADJ' || root.deprel === 'parataxis')) return false;
      if (frame === 'predicative' && !allTokens.some(t => above(t) === root && t.deprel === 'cop')) return false;
      if (prepositional) {
        // A to-infinitive or an ordinary PP with a pronoun is not a lexical adverbial.
        if (first.deprel === 'mark' || root.upos === 'VERB' || root.upos === 'PRON' && matched.length === 2) return false;
        if (root.deprel === 'nmod' && above(root)?.upos === 'NOUN'
            || allTokens.some(t => above(t) === root && t.deprel === 'case' && !inside(t))) return false;
      }
      if (prepositional && first.deprel === 'case') {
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
    // Up 'n' down is up and down, marks and all.
    const cleanGap = (left, right) => (left.joint || right.joint ? /^\s*['’‘]?\s*$/ : /^\s*$/).test(text.slice(left.end, right.start));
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
        // Ran right away is no run away.
        if (part && !heads.get(terms[modifierAt].word)?.get(part.word)?.some(e => e.pos === 'adv') && cleanGap(terms[modifierAt - 1], terms[modifierAt]) && syntax.adverb(terms[modifierAt], first, part))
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
    // There didn't use to be a fence.
    if (first === 'used' && chain[1]?.word === 'to' || first === 'did' && chain[1]?.word === 'use' && chain[2]?.word === 'to') return 'habitual-past';
    const words = chain.map(term => term.word);
    // Is going to be seen, has to be done: what stands behind to tells the rest, as behind will and must.
    const going = words.some((word, i) => be.test(words[i - 1]) && (word === 'gonna' || word === 'going' && words[i + 1] === 'to'));
    const lead = words.findLastIndex((word, i) => word === 'gonna' && going || word === 'gotta' && i > 0 ||
      word === 'to' && (words[i - 1] === 'going' && going || have.test(words[i - 1]) || words[i - 1] === 'got' && have.test(words[i - 2])));
    const last = chain.at(-1);
    const future = going || lead < 0 && /^(?:will|shall)$/.test(first);
    const modalForm = !future && (lead >= 0 || modal.test(first));
    if (lead >= 0) chain = chain.slice(lead + 1);
    const tense = future ? 'future' : past.test(first) || tag(chain[0], 'PastTense') ? 'past' : 'present';
    const perfect = chain.some((term, i) => have.test(term.word) && participle(chain[i + 1]));
    const progressive = chain.some((term, i) => be.test(term.word) && gerund(chain[i + 1]));
    const passive = chain.length > 1 && be.test(chain.at(-2).word) && !gerund(last) && participle(last);
    if (perfect || progressive || passive) return (passive ? 'passive-' : '') + (modalForm ? 'modal' : tense)
      + (perfect ? '-perfect' : '') + (progressive ? '-progressive' : '');
    if (modalForm) return 'modal-infinitive';
    if (lead < 0 && gerund(last)) return 'participle';
    return 'simple-' + tense;
  }

  // Compromise supplies the inflection, but its tags miss homographs. Settle what is
  // a verb or a participle from aligned UD evidence before verbs are grouped, without
  // changing lookup terms.
  function verbEvidence(sentences, text, prefix, roots) {
    const at = new Map();
    for (const {tokens} of sentences) {
      for (const token of tokens) at.set(token.start, {token, tokens});
    }
    const kids = (tokens, t) => tokens.filter(v => v.head === t.id);
    // Ground is the past of grind as well as a verb of its own. Like cut, it takes its tense from the sentence.
    const pastOf = form => roots?.get(form)?.some(root => root !== form && nlp(root).tag('Verb').verbs().conjugate()[0]?.PastTense === form);
    // Broke and took are past, while broken and taken are what was done.
    const onlyPast = form => { const {PastTense, Participle} = nlp(headword(form, 'verb')).tag('Verb').verbs().conjugate()[0] ?? {}; return PastTense === form && !!Participle && Participle !== form; };
    const inverted = (tokens, aux, t) => kids(tokens, t).some(v => v.deprel === 'nsubj' && aux.end <= v.start && v.end <= t.start);
    const auxiliary = t => /^(?:aux|aux:pass|cop)$/.test(t?.deprel);
    // Goin' is going, but win is no -ing.
    const progressive = t => /in[g'’]$/i.test(t.form) || /in$/i.test(t.form) && /['’]/.test(text[t.end] ?? '');
    // Why bother?, Why not just be honest?: nobody and nothing stands between why and a plain verb.
    const whyDo = (t, tokens) => headword(t.form, 'verb') === word(t.form) && !kids(tokens, t).some(v => /^nsubj/.test(v.deprel) || /^aux/.test(v.deprel) && v.id < t.id) &&
      word(tokens.slice(0, t.id - 1).findLast(v => word(v.form) === 'why' || !/^(?:ADV|PART)$/.test(v.upos))?.form ?? '') === 'why';
    // What's he said?, Where's she put it?, When's he arrived?: who does it stands behind 's. What's it called? and What's he
    // accused of? ask what is done to it or him.
    const hasDone = (aux, t, tokens) => {
      const own = kids(tokens, t), form = word(t.form), who = own.find(v => v.deprel === 'nsubj' && v.id > aux.id && v.id < t.id), lead = tokens[aux.id - 2];
      // What's he do? is does.
      if (!who || t.upos !== 'VERB' || !inflects(form, roots) && !samePast.test(form)) return false;
      if (own.some(v => /^i?obj$/.test(v.deprel) && v.id > t.id || v.deprel === 'advmod' && /^(?:ever|lately|recently)$/.test(word(v.form))) || intransitive.test(form) || happens.test(form) || /^(?:lied|lived|slept|stayed|waited|worked|behaved)$/.test(form)) return true;
      // Which one's he picked?, What's that fool broken?: whoever stands there cannot be what is done to as well. Only with some
      // verbs can he: What's it called?, What's he expected to say?, and What's it made of? with a preposition left at its end.
      const asked = lead && [lead, ...kids(tokens, lead)].find(v => /^(?:what|who|which|whose)$/.test(word(v.form))), person = isAnimate(who) || anyone(who, tokens);
      if (!asked) return form === 'done' && person;
      if (samePast.test(form) && !person || /^(?:supposed|allowed|related|engaged|married|owed)$/.test(form) || /^(?:called|named)$/.test(form) && word(asked.form) !== 'who') return false;
      if (own.some(v => v.deprel === 'xcomp' && v.id > t.id)) return !/^(?:asked|told|expected|made|forced|paid|required|encouraged|taught|ordered|meant|used|known|sent|hired|trained)$/.test(form);
      return !own.some(v => v.id > t.id && v.upos === 'ADP' && !(v.deprel === 'compound:prt' && direction.test(word(v.form)))) || person && !undergone.test(form) && !/^(?:made|used|covered|known|involved|meant|armed)$/.test(form);
    };
    // He's hit me and he's run away say has. Bare 's broken stays as tagged.
    const perfect = (aux, tokens) => {
      const t = tokens[aux.head - 1], lead = tokens[aux.id - 2];
      // The parser often takes this 's for a mark, and can hang it from the question word.
      const asked = t && t === lead && /^(?:what|who|where|when|why|how)$/.test(word(t.form)) ? tokens.find(v => v.id > aux.id && v.upos === 'VERB' && (v.head === t.id || t.head === v.id)) : t;
      if (asked && word(aux.form) === "'s" && /^(?:aux|punct|cop)/.test(aux.deprel) && inverted(tokens, aux, asked)) return hasDone(aux, asked, tokens);
      if (aux.deprel !== 'aux') return false;
      const tags = at.get(t.start).tags;
      return t.upos === 'VERB' && !progressive(t)
        && (samePast.test(word(t.form)) || sameParticiple.test(word(t.form)) || /PastTense|Participle|Adjective/.test(tags))
        && (sameParticiple.test(word(t.form)) || intransitive.test(word(t.form)) || word(tokens[t.id]?.form ?? '') === 'into' || kids(tokens, t).some(v => v.deprel === 'obj'));
    };
    // The one that a verb or its object is about: them in boil them, you in lie to you.
    const about = (t, tokens) => word(kids(tokens, t).find(v => v.id > t.id && v.upos === 'PRON' && /^(?:i?obj|obl)$/.test(v.deprel))?.form ?? '');
    const doer = (t, tokens) => {
      let who, steps = 0;
      for (let up = t; up && !who && steps++ < tokens.length; up = up.deprel === 'xcomp' && tokens[up.head - 1]) who = kids(tokens, up).find(v => /^nsubj/.test(v.deprel));
      return who;
    };
    // You can boil them, fry them, and We could swim, hike, rest. go on with what can began, whether or not an and is still to come.
    // But You can stay, sit down. and I can't talk now, call me later. tell somebody.
    const goesOn = (t, tokens) => {
      const joined = v => v.upos === 'VERB' && /^(?:conj|parataxis)$/.test(v.deprel) && tokens[v.head - 1]?.upos === 'VERB' && v.head < v.id;
      if (!joined(t)) return false;
      let lead = tokens[t.head - 1];
      while (joined(lead)) lead = tokens[lead.head - 1];
      // The third can hang from the second.
      const row = [];
      for (const v of tokens) if (joined(v) && (v.head === lead.id || row.some(d => d.id === v.head))) row.push(v);
      // Never catch us: an adverb of the verb can stand between the comma and it.
      const after = v => { let k = v.id - 2; while (tokens[k]?.head === v.id && tokens[k].deprel === 'advmod') k--; return tokens[k]?.form === ','; };
      if (!row.every(v => headword(v.form, 'verb') === word(v.form) && after(v) && !kids(tokens, v).some(d => /^(?:nsubj|expl|mark|cc)/.test(d.deprel) || auxiliary(d))) ||
          kids(tokens, lead).some(v => /^(?:n't|not|never)$/.test(word(v.form)) && v.id < lead.id)) return false;
      const whom = about(lead, tokens), other = about(t, tokens), who = word(doer(lead, tokens)?.form ?? '');
      if (whom && whom === other) return true;
      if (other === 'me' || row.length > 1) return other !== 'me';
      if (who === 'you' || whom === 'you') return false;
      // One verb behind the comma: I'll go upstairs, take a shower goes on, I'll call the police, get out tells somebody. What
      // the sentence cannot tell leaves the verb without a tense ('open').
      const inside = v => { const seen = new Set([v]); for (const d of seen) for (const c of kids(tokens, d)) if (!row.includes(c) && c.id !== t.id) seen.add(c); return [...seen]; };
      const own = inside(t).filter(v => v !== t), mine = {i: /^(?:my|myself)$/, we: /^(?:our|ourselves)$/, he: /^(?:his|himself)$/, she: /^(?:her|herself)$/, they: /^(?:their|themselves)$/}[who];
      // Somebody else's word, or he's back, tell him: what is done to the one who does it is said with a reflexive.
      if (own.some(v => /^(?:you|your|yours|yourself|yourselves)$/.test(word(v.form))) || other && other === {i: 'me', we: 'us', he: 'him', she: 'her', they: 'them', it: 'it'}[who]) return false;
      if (mine && own.some(v => mine.test(word(v.form)))) return true;
      const given = kids(tokens, t).filter(v => /^(?:i?obj|obl)/.test(v.deprel) && v.upos !== 'ADV');
      const away = kids(tokens, t).some(v => (v.deprel === 'compound:prt' || v.deprel === 'advmod') && particle.test(word(v.form)));
      const object = given.find(v => /^(?:NOUN|PROPN)$/.test(v.upos));
      if (object && !kids(tokens, object).some(v => /^(?:this|that|these|those)$/.test(word(v.form)))) return !away || 'open';
      // Stop, hurry up, get out, drop it: what is said to whoever hears, with nothing of its own to do.
      if (given.every(v => /^(?:it|that|this)$/.test(word(v.form))) && (/^(?:stop|wait|hurry|relax|listen|look|freeze|run|sit|stand|come|leave|shut|calm|back|drop|hold|move|quit|forget|behave|hush|duck|step|watch)$/.test(word(t.form)) || /^(?:get|go|put)$/.test(word(t.form)) && away)) return false;
      return 'open';
    };
    // I'd rather die than surrender, Better to ask than guess: behind than, a verb without a subject of its own goes on as the one
    // before did, an infinitive. Compromise knows surrender as a noun.
    const afterThan = (t, tokens) => {
      if (t.upos !== 'VERB' || headword(t.form, 'verb') !== word(t.form) || kids(tokens, t).some(v => /^(?:nsubj|aux)/.test(v.deprel))) return false;
      let k = t.id - 2;
      while (k >= 0 && (tokens[k].upos === 'ADV' || word(tokens[k].form) === 'not')) k--;
      const lead = word(tokens[k]?.form ?? '') === 'than' && tokens.slice(0, k).findLast(v => v.upos === 'VERB');
      return !!lead && headword(lead.form, 'verb') === word(lead.form) && kids(tokens, lead).some(v => v.deprel === 'aux' && (modal.test(word(v.form)) || /^'(?:d|ll)$/.test(word(v.form))) || v.deprel === 'mark' && word(v.form) === 'to');
    };
    const settleTerm = term => {
      const row = at.get(term.start);
      if (!row) return term;
      const {token: t, tokens} = row, form = word(t.form);
      if (t.heard) return {...term, tags: ['Expression'], verbal: false};
      if (t.plain) return {...term, tags: ['Verb', 'Infinitive']};
      // I ain't seen him has an object, and He ain't invited none.
      if (form === 'ai' && /^(?:aux|cop)/.test(t.deprel) && term.word !== 'not') {
        const verb = tokens[t.head - 1], done = word(verb.form);
        const has = kids(tokens, verb).some(v => word(v.form) === 'been') || verb.upos === 'VERB' && !progressive(verb) &&
          (inflects(done, roots) || samePast.test(done)) && (happens.test(done) || intransitive.test(done) || kids(tokens, verb).some(v => /^i?obj$/.test(v.deprel) && v.id > verb.id));
        return {...term, word: has ? 'has' : 'is', tags: ['Verb', 'Auxiliary']};
      }
      // Nobody has born: The baby's born.
      if (term.suffix === "'s" && t.deprel === 'aux' && word(tokens[t.head - 1].form) === 'born') return {...term, word: 'is'};
      // As with 'd below, what comes next decides first: only has stands before been.
      if (term.suffix === "'s" && (/^(?:been|got)$/.test(word(tokens[t.id]?.form ?? '')) || perfect(t, tokens))) return {...term, word: 'has'};
      // Where's he gone? asks where he went.
      if (term.suffix === "'s" && word(tokens[t.id - 2]?.form ?? '') === 'where' && word(tokens[t.head - 1]?.form ?? '') === 'gone') return {...term, word: 'has'};
      if (term.suffix === "'s" && t.deprel === 'aux:pass') return {...term, word: 'is'};
      // 'd before a plain verb is would; had needs a participle (You'd love it, but He'd seen it).
      // Had better is a modal as well, whatever stands behind it: The wound had better be cleaned.
      if (/^(?:had|'d)$/.test(form) && word(tokens[t.id]?.form ?? '') === 'better' && /^(?:VERB|AUX|ADV|PART)$/.test(tokens[t.id + 1]?.upos)) return {...term, word: 'would', tags: ['Verb', 'Modal'], main: false};
      if (term.suffix === "'d" && t.deprel === 'aux') {
        // Whatever comes next decides, and it need not be the main verb: I'd been waiting, I'd be waiting.
        const verb = kids(tokens, tokens[t.head - 1]).find(v => auxiliary(v) && v.start >= t.end) ?? tokens[t.head - 1];
        if (/^(?:VERB|AUX)$/.test(verb?.upos) && !inverted(tokens, t, verb) && !/PastTense|Participle/.test(at.get(verb.start).tags) && !/(?:ed|en|wn)$/.test(word(verb.form))
            && !samePast.test(word(verb.form)) && !sameParticiple.test(word(verb.form))) return {...term, word: 'would'};
      }
      // The parser's tags for contractions are unreliable; their relations are not.
      if (term.suffix) return term;
      // I better go: with had left out, better is what makes it a modal.
      const verb = tokens[t.head - 1], before = tokens[t.id - 2];
      if (form === 'better' && (t.deprel === 'aux' || t.deprel === 'advmod' && /^(?:nsubj|expl)$/.test(before?.deprel) && before.head === t.head
          && (word(verb.form) === 'be' || verb.upos === 'VERB' && headword(verb.form, 'verb') === word(verb.form)))) return {...term, word: 'should', tags: ['Verb', 'Modal']};
      if (/^(?:will|can|might|must)$/.test(form) && t.upos === 'NOUN' && kids(tokens, t).some(v => /^(?:det|nmod:poss)$/.test(v.deprel))) return {...term, tags: ['Noun'], verbal: false};
      if (names.test(form) && t.upos === 'PROPN') return {...term, tags: ['Noun', 'ProperNoun'], verbal: false};
      if (t.start === prefix && t.upos === 'AUX' && t.deprel === 'aux' && names.test(form) && tag(term, 'ProperNoun')) {
        return {...term, tags: ['Verb', 'Modal']};
      }
      // That sounds like fun, He comes and naps: with its -s it can only be the present.
      if (t.upos === 'VERB' && /[^s]s$/.test(t.form) && (!/^\p{Lu}/u.test(t.form) || (!before || before.upos === 'PUNCT') && tokens[t.id]?.upos !== 'PART') && !tag(term, 'Verb') && headword(t.form, 'verb') !== form) return {...term, tags: ['Verb', 'PresentTense']};
      // Have a lot to learn: a lot is no adverb there, nor is the much of There's not much left.
      const tags = tag(term, 'Particle') && !/^(?:ADP|ADV|PART)$/.test(t.upos) ? ['Noun'] : /^(?:DET|NOUN)$/.test(t.upos) && /^(?:a|lot)$/.test(form) || t.upos === 'PRON' && /^(?:much|more|little|enough)$/.test(form) ? term.tags.filter(name => name !== 'Adverb') : term.tags;
      if (!/^(?:VERB|AUX)$/.test(t.upos)) return tag(term, 'Auxiliary') ? term : {...term, tags, verbal: false, subject: /^nsubj/.test(t.deprel), adverbial: t.deprel === 'advmod' && !tag(term, 'Particle')};
      // There have been reported cases: the participle belongs to its noun.
      if (t.deprel === 'amod' && verb.start > t.start) return {...term, verbal: false};
      // Are there seats left? asks with a main verb, which takes no participle. Is there going to be a problem? does not.
      if (!auxiliary(t) && be.test(form) && !/^(?:n't )?there going to /.test(tokens.slice(t.id, t.id + 5).map(v => word(v.form) + ' ').join(''))) return {...term, verbal: true, main: true};
      if (t.upos !== 'VERB') return {...term, verbal: true};
      // Came in from Rockford to play, the right to mate: a plain verb that the tree marks with to is an infinitive, even
      // where compromise knows a noun. No name is one.
      if (tokens[t.id - 2]?.deprel === 'mark' && word(tokens[t.id - 2].form) === 'to' && !/^\p{Lu}/u.test(t.form) && headword(t.form, 'verb') === form)
        return {...term, tags: ['Verb', 'Infinitive']};
      // The nearest auxiliary governs the form: must have come, has been waiting.
      const aux = kids(tokens, t).findLast(v => (auxiliary(v) || word(v.form) === "'s" && inverted(tokens, v, t)) && v.end <= t.start), w = aux && word(aux.form);
      const copular = aux && (be.test(w) || /^'(?:s|m|re)$/.test(w));
      const added = aux && (progressive(t) ? copular && aux.deprel === 'aux' && 'Gerund'
        : (aux.deprel === 'aux:pass' || have.test(w) || w === "'ve" || w === "'s" && perfect(aux, tokens)
          || copular && samePast.test(form) && !(w === "'s" && inverted(tokens, aux, t))) && 'Participle');
      if (added) return {...term, tags: [...term.tags, 'Verb', added]};
      // The winds slacken, Thicken the sauce: compromise takes these for the participles of slack and thick. A verb spelled -en
      // that is a base of its own and stands without an auxiliary is plain.
      if (!aux && /en$/.test(form) && headword(t.form, 'verb') === form && /Participle|PastTense/.test(term.tags.join())) return {...term, tags: ['Verb', 'Infinitive']};
      // Stand up and fight: a verb behind another one that opens the sentence is one, although compromise knows a noun.
      const joined = t.deprel === 'conj' && verb.upos === 'VERB' && /^(?:root|parataxis)$/.test(verb.deprel) && !kids(tokens, verb).some(v => /^(?:nsubj|mark|aux)/.test(v.deprel)) &&
        !kids(tokens, t).some(v => /^(?:nsubj|mark|aux)/.test(v.deprel)) && !progressive(t) && headword(t.form, 'verb') === form;
      // Play music. and Quick, call security! begin with one for the same reason, while Play music? offers some. So do
      // Climb right up! and Listen, head home.
      const opens = /^(?:root|parataxis)$/.test(t.deprel) && (before?.deprel === 'vocative' || kids(tokens, t).some(v => /^i?obj$/.test(v.deprel) || v.id > t.id && /^(?:ccomp|advcl|conj)$/.test(v.deprel) || v.deprel === 'advmod' && v.id > t.id && (particle.test(word(v.form)) || direction.test(word(v.form))))) && !kids(tokens, t).some(v => /^(?:nsubj|mark|aux)/.test(v.deprel)) &&
        tokens.slice(0, t.id - 1).every(v => /^(?:INTJ|PUNCT|ADV|ADJ)$/.test(v.upos) || word(v.form) === 'all' || v.upos === 'CCONJ' && /^(?:And|But)$/.test(v.form) || v.deprel === 'vocative' || v.upos === 'VERB' && tokens[v.id].form === ',') && tokens.at(-1).form !== '?' && !progressive(t) &&
        headword(t.form, 'verb') === form && !roots?.get(form)?.some(root => root !== form);
      // Won't that sound strange? has a plain verb, whatever tense Compromise gives it. Made out a bit is no command.
      if (tag(term, 'Verb') && !tag(term, 'Particle')) {
        const whole = headword(t.form, 'verb') === form, told = !aux && !before && !/Tense|Participle/.test(term.tags) && inflects(form, roots);
        return aux && helps.test(w) && !tag(term, 'Infinitive') && whole ? {...term, tags: ['Verb', 'Infinitive']} : told ? {...term, tags: ['Verb', 'PastTense']} : term;
      }
      // They fear the king, made him stand, a man waiting outside: a verb by its own words is one, although compromise knows
      // a noun. But a singular subject takes no plain verb (That look between the two of you), and no name is one.
      const next = tokens[t.id], who = kids(tokens, t).find(v => /^nsubj/.test(v.deprel) && v.id < t.id);
      if (/^\p{Lu}/u.test(t.form) && before && before.upos !== 'PUNCT' || before?.form === '-' && before.end === t.start || form !== 'let' && next?.start === t.end && /^['’]s$/i.test(next.form)) return term;
      if (progressive(t)) return t.deprel === 'nsubj' ? term : {...term, tags: ['Verb', 'Gerund']};
      const helped = aux || kids(tokens, t).some(v => /^['’](?:s|re|m|ve|ll|d)$/i.test(v.form) && v.id < t.id);
      const plain = headword(t.form, 'verb') === form && (helped ? !(copular && place.test(form)) : t.deprel === 'ccomp' || whyDo(t, tokens) || afterThan(t, tokens) || (t.deprel === 'conj' || goesOn(t, tokens) === true) && verb.upos === 'VERB' && !who && kids(tokens, verb).some(v => auxiliary(v) && !be.test(word(v.form)) && !have.test(word(v.form)) || v.deprel === 'mark' && word(v.form) === 'to') || t.deprel === 'xcomp' && (who || causes.test(word(verb.form)) || follows.test(word(verb.form))) || who && !singular(who, t));
      // Got them., Lost track of time. leave out who did, and Get things done says what is done to them.
      // Washed, dried and folded and Left alone, the dog howled are said of whoever the clause is about.
      const shares = t.deprel === 'conj' && verb.upos === 'VERB' && kids(tokens, verb).some(auxiliary) || t.deprel === 'advcl' && t.head > t.id && !kids(tokens, t).some(v => v.deprel === 'mark') && tokens.slice(0, t.id - 1).every(v => /^(?:INTJ|PUNCT|CCONJ|ADV)$/.test(v.upos));
      const begins = shares || t.deprel === 'acl' || t.deprel === 'xcomp' && !(form === 'left' && travels.test(word(verb.form))) || kids(tokens, t).some(v => v.deprel === 'obj') && tokens.slice(0, t.id - 1).every(v => /^(?:INTJ|PUNCT)$/.test(v.upos));
      if ((who || begins) && !helped && !(before?.upos === 'VERB' && before.head === t.id) && inflects(form, roots)) return {...term, tags: ['Verb', 'PastTense']};
      // If you see a light, run.
      const told = !who && !aux && mainClause(t) && headword(t.form, 'verb') === form && ahead(t, t, tokens).behind;
      return samePast.test(form) || joined || opens && !tag(term, 'Adjective') || plain || told ? {...term, tags: ['Verb', 'Infinitive']} : term;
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
    // The name of the verb group that ends at each place, for the verb that fillers set apart from it.
    const ended = new Map();
    // Nobody is told to want something: Just want to talk leaves out its I. For others what stands behind them tells,
    // Just hope he's okay and Just miss her, but Just think about it and Never miss a train.
    const states = (t, tokens) => {
      const form = word(t.form), behind = kids(tokens, t).filter(v => v.start > t.start), object = behind.find(v => v.deprel === 'obj');
      const somebody = object && (/^(?:me|you|him|her|us|them|other|your(?:self|selves))$/.test(word(object.form)) || isPerson(object));
      if (/^(?:want|wanna|need|prefer|wonder)$/.test(form)) return true;
      // Hope to see you, but Think big.
      if (/^(?:hope|wish)$/.test(form) && behind.some(v => v.deprel === 'xcomp' && kids(tokens, v).some(c => c.deprel === 'mark'))) return true;
      if (/^(?:hope|wish|think|guess|figure)$/.test(form)) return behind.some(v => v.deprel === 'ccomp' || word(v.form) === 'so') && !/^(?:,|how|what|who|which|why|when|where)$/.test(word(tokens[t.id].form));
      if (/^(?:love|like|hate)$/.test(form)) return object ? !somebody : behind.some(v => /^(?:xcomp|ccomp|advcl)$/.test(v.deprel));
      // Just feel free to ask.
      if (form === 'feel') return behind.some(v => v.deprel === 'xcomp' && v.upos === 'ADJ' && !kids(tokens, v).some(c => /^(?:xcomp|advcl)$/.test(c.deprel)));
      return form === 'miss' && somebody;
    };
    // Don't know why, Don't think she heard us, Don't get it leave out I. But Don't get up, Don't believe him, Don't think
    // you're special and Don't think I didn't notice tell somebody.
    const denies = (t, tokens) => t?.deprel === 'aux' && word(t.form) === 'do' && /^(?:n't|not)$/.test(word(tokens[t.id]?.form ?? ''));
    const unsure = (t, tokens) => {
      const form = word(t.form), behind = kids(tokens, t).filter(v => v.start > t.start), object = behind.find(v => v.deprel === 'obj');
      const asked = /^(?:how|what|who|which|why|when|where|if|whether)$/.test(word(tokens[t.id]?.form ?? ''));
      if (/^(?:know|care|understand|recall|remember|recognize|like|mean|agree|suppose|deserve|matter|hear|have|want|wanna|need)$/.test(form)) return true;
      if (form === 'see') return asked || !!object && kids(tokens, object).some(v => /^(?:any|much|many)$/.test(word(v.form)));
      if (form === 'get') return asked || /^(?:it|this|that)$/.test(word(object?.form ?? '')) && behind.every(v => v === object || /^(?:punct|discourse|vocative|advmod)$/.test(v.deprel));
      const clause = behind.find(v => v.deprel === 'ccomp');
      return /^(?:think|believe|figure|guess)$/.test(form) && !asked && (behind.some(v => word(v.form) === 'so') ||
        !!clause && !kids(tokens, clause).some(v => /^nsubj/.test(v.deprel) && word(v.form) === 'you' || /^(?:n't|not)$/.test(word(v.form))));
    };
    const feels = /^(?:admire|believe|blame|care|doubt|feel|forgive|guess|hate|hope|know|like|love|mean|need|pity|prefer|regret|resent|respect|suspect|trust|want|wish|wonder)$/;
    // Just don't know and Just don't get it say what I don't, but Just don't touch it and Just don't get caught are commands.
    const lacks = (t, tokens) => states(t, tokens) || unsure(t, tokens) || /^(?:see|feel|believe|trust)$/.test(word(t.form))
      || /^(?:get|think)$/.test(word(t.form)) && !kids(tokens, t).some(v => v.start > t.start && /^(?:xcomp|obl|ccomp|compound:prt|advcl)/.test(v.deprel));
    // Come on, let's go. Sit down, okay? Give me that, will you?: behind the comma stands what the mark asks, or only a call
    // for consent. Come here often, do you? Want some coffee, honey? and Work here, I guess? ask with the verb itself.
    const consent = /,\s*(?:ok|okay|all right|alright|yeah|please|understand|understood|got (?:it|that)|you hear(?: me)?|(?:will|would|can|could|won['’]t|can['’]t) you)\s*\?$/i;
    const urges = (t, tokens) => {
      const rest = text.slice(t.end, tokens.at(-1).end), comma = tokens.slice(t.id).find(v => v.form === ','), behind = comma && tokens[comma.id];
      if (!behind || states(t, tokens)) return false;
      return consent.test(rest) || !lacks(t, tokens) && !/,\s*(?:i|(?:do|does|did|have|has|am|are|is|was|were)(?:n['’]t)?)\s+\w+\s*\?$/i.test(rest) &&
        (/^(?:VERB|AUX)$/.test(behind.upos) || /^(?:who|what|which|where|when|why|how)$/.test(word(behind.form)) || tokens.slice(comma.id).some(v => v.deprel === 'nsubj' && v.head > comma.id));
    };
    // Pass me the salt? and Run those prints again? are asked of somebody: a verb with nobody to give to or a definite thing to do
    // it to. Want some salt? and See her? only leave out Do you, and so does any verb of liking or knowing.
    const requests = (t, tokens) => !lacks(t, tokens) && !feels.test(word(t.form)) && kids(tokens, t).some(v => v.id > t.id && (v.deprel === 'iobj' || /^(?:obj|obl)$/.test(v.deprel) && /^(?:me|us)$/.test(word(v.form)) || v.deprel === 'obj' &&
      kids(tokens, v).some(d => d.deprel === 'nummod' || d.deprel === 'nmod:poss' || d.deprel === 'det' && !/^(?:an?|some|any|no)$/.test(word(d.form)))));
    // My son, never forget this.
    const aside = (v, tokens) => /^(?:vocative|discourse)$/.test(v.deprel) || tokens[v.head - 1]?.deprel === 'vocative';
    // He lied, so just go. If he asks, never tell him. Behind so, and behind a clause with its own subject, a command begins
    // as it does in front of a sentence.
    const ahead = (t, verb, tokens) => {
      const so = tokens.findLast(v => v.id < t.id && v.upos === 'CCONJ' && word(v.form) === 'so' && v.head === verb.id);
      const clause = kids(tokens, verb).findLast(v => v.id < t.id && v.deprel === 'advcl' && kids(tokens, v).some(d => /^(?:nsubj|expl)/.test(d.deprel)));
      // If there's anything you need, just call: the parser can hang the call from need.
      const first = tokens.find(v => !/^(?:INTJ|PUNCT|CCONJ)$/.test(v.upos)), opened = first?.deprel === 'mark' && first.upos === 'SCONJ';
      const last = (clause || opened) && tokens.findLast(v => v.id < t.id && v.form === ',');
      const comma = last && (clause ? last.id > clause.id : tokens.some(v => v.id < last.id && /^(?:nsubj|expl)/.test(v.deprel))) && last;
      const from = Math.max(so?.id ?? 0, comma?.id ?? 0);
      return {behind: from > 1, leading: tokens.slice(from && from - 1, t.id - 1)};
    };
    // The tense already settled for a verb, which can hang on a word before it: Don't, to, Be quiet.
    // The one of have to go and used to go stands on the verb before to.
    const named = (t, tokens) => {
      const own = [t, ...kids(tokens, t).filter(v => auxiliary(v) || v.deprel === 'mark')], above = tokens[t.head - 1];
      return settled.get(own.find(v => settled.has(v)) ?? (t.deprel === 'xcomp' && own.some(v => word(v.form) === 'to') && [above, ...kids(tokens, above).filter(auxiliary)].find(v => settled.has(v))));
    };
    // The verb that another one is joined to. The parser can hang it from a noun of a command or from the talking of Stop talking
    // and listen, and the name of Let's try stands on let.
    const leads = (t, tokens) => {
      if (t?.deprel !== 'conj' || !kids(tokens, t).some(v => /^(?:cc|punct)$/.test(v.deprel) && v.id < t.id)) return;
      let lead = tokens[t.head - 1], steps = 0;
      while (lead && steps++ < tokens.length && (progressive(lead) || lead.upos !== 'VERB' && !named(lead, tokens))) lead = tokens[lead.head - 1];
      const above = lead?.deprel === 'xcomp' && tokens[lead.head - 1];
      return above && word(above.form) === 'let' && word(tokens[above.id]?.form ?? '') === "'s" ? above : lead;
    };
    const pastOrPresent = (t, tokens) => {
      const children = kids(tokens, t), lead = tokens[t.head - 1];
      if (children.some(v => /^(?:obl:|advmod)/.test(v.deprel)
          && tokens.some(c => (c === v || c.head === v.id) && /^(?:yesterday|ago|last)$/.test(word(c.form))))) return 'simple-past';
      if (children.some(v => v.deprel === 'csubj' && v.id < t.id)) return 'simple-past';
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
      if (t.plain) return 'bare-infinitive';
      // How messed-up this is, so run-down: a word made of a verb and its particle only describes.
      if (degree.test(word(prev?.form ?? '')) && /^[-‐‑]$/.test(next?.form ?? '') && next.start === t.end && tokens[next.id]?.start === next.end && particle.test(word(tokens[next.id].form))) return;
      if (single && !/^(?:VERB|AUX)$/.test(t.upos) && !auxiliary(t) && !clitics.has(t.start)) return;
      // He's put on weight has, she's set for life is.
      if (label === 'passive-present' && word(t.form) === "'s" && t.deprel === 'aux' && samePast.test(word(head.form)) && kids(tokens, head).some(v => v.deprel === 'obl')) return null;
      // Tom's arrested and the bill's paid is, he's eaten and the game's started has. Where only the sense tells, the verb goes without a tense.
      if (label === 'present-perfect' && word(t.form) === "'s" && t.deprel === 'aux' && !inverted(tokens, t, head) && head.upos === 'VERB' && !kids(tokens, head).some(v => /^(?:obj|ccomp)$/.test(v.deprel))) {
        const subject = kids(tokens, head).find(v => /^nsubj/.test(v.deprel)), done = word(head.form), who = subject && word(subject.form);
        // Of it the inflection already tells (It's stolen, It's started).
        const thing = subject && who !== 'it' && !anyone(subject, tokens) && isThing(subject);
        // All he's said: the object went ahead.
        const ahead = head.deprel === 'acl:relcl' && subject && !/^(?:who|that|which)$/.test(who);
        if (!ahead && (thing ? !intransitive.test(done) && !happens.test(done) && !sameParticiple.test(done) : undergone.test(done))) return null;
      }
      if (ranges.length === 1 && !/^(?:aux|flat)/.test(t.deprel) && whyDo(t, tokens)) return 'bare-infinitive';
      // It's made up is, but she's broken up has.
      if (single && word(t.form) === "'s" && t.deprel === 'aux' && kids(tokens, head).some(v => v.deprel === 'compound:prt')) return null;
      if (label === 'habitual-past' && t.employed) return null;
      // Relax, there's room. tells somebody to. Look, there's room. only asks to be heard.
      if (single && t.deprel === 'discourse' && t.upos === 'VERB' && !t.heard && next?.form === ',' && headword(t.form, 'verb') === word(t.form) && !progressive(t) && !/^(?:say|see|look|listen|wait|damn|bless|thank|fuck|screw)$/.test(word(t.form)) &&
          tokens.slice(0, t.id - 1).every(v => /^(?:INTJ|PUNCT|CCONJ)$/.test(v.upos)) && tokens.some(v => v.id > t.id && /^nsubj|^expl/.test(v.deprel))) return 'imperative';
      if (single && t.deprel === 'discourse' && !kids(tokens, t).some(v => /^nsubj/.test(v.deprel))) return;
      // We could, like, leave and We can just, like, chill: fillers set a verb apart from its modal, which still names the tense.
      if (single && t.upos === 'VERB' && /^(?:imperative|simple-(?:present|past))$/.test(label) && headword(t.form, 'verb') === word(t.form) && !kids(tokens, t).some(v => /^(?:nsubj|expl|mark)/.test(v.deprel))) {
        let k = t.id - 2;
        const fillers = [];
        while (k >= 0 && /^(?:ADV|INTJ|PUNCT)$/.test(tokens[k].upos)) fillers.push(tokens[k--]);
        const shared = k >= 0 && fillers.some(v => v.upos === 'INTJ') && ended.get(tokens[k].end);
        if (/^(?:simple-future|modal-infinitive|to-infinitive)$/.test(shared)) return shared;
      }
      // I'd rather die than surrender: what is left of the verb behind than is plain.
      if (ranges.length === 1 && afterThan(t, tokens)) return 'bare-infinitive';
      // I bet she knew, You bet I will, Bet he's late: bet has no past of its own before a clause, for it is what I say now.
      if (single && t.upos === 'VERB' && word(t.form) === 'bet' && /^(?:simple-(?:present|past)|imperative)$/.test(label) && kids(tokens, t).some(v => v.deprel === 'ccomp' && kids(tokens, v).some(c => /^(?:nsubj|expl)/.test(c.deprel)))) {
        const who = kids(tokens, t).find(v => /^nsubj/.test(v.deprel));
        if (!who ? mainClause(t) : /^(?:i|you)$/.test(word(who.form))) return 'simple-present';
      }
      // You know, I mean and you see between pauses only ask to be heard. As you know, Do you see, Frank? and What you see, you
      // keep say it, and You see, Frank? has no other verb. The same line stands in map.mjs.
      if (single && prev && /^(?:you (?:know|see)|i mean)$/.test(word(prev.form + ' ' + t.form)) && /^(?:PUNCT|CCONJ|INTJ)$/.test(tokens[prev.id - 2]?.upos ?? 'PUNCT') &&
          !(word(t.form) === 'see' && !tokens.some(v => v !== t && /^(?:VERB|AUX)$/.test(v.upos))) && (next?.form === ',' || tokens[prev.id - 2]?.form === ',' && (!next || /^[.!?]/.test(next.form)))) return;
      if (single && t.upos === 'VERB') {
        const part = tokens.find(v => v.deprel === 'compound:prt' && v.head === t.id && v.start > end);
        if (part) {
          const gap = text.slice(end, part.start);
          if (!gap.trim()) ranges[0][1] = part.end;
          else if (/^\s*(?:it|me|us|you|him|her|them|this|that)\s*$/i.test(gap) && next.deprel === 'obj') ranges.push([part.start, part.end]);
        }
      }
      // I, as a doctor, admire them and They have the men they catch: whoever does it stands before this verb.
      const commas = who => tokens.slice(who.id, t.id - 1).filter(v => v.form === ',').length;
      if (single && label === 'imperative' && kids(tokens, t).some(v => v.deprel === 'nsubj' && v.id < t.id && commas(v) > 1)) label = 'simple-present';
      if (single && label === 'bare-infinitive' && (t.deprel === 'acl:relcl' || kids(tokens, t).some(v => v.deprel === 'nsubj' && /^(?:i|he|she|we|they)$/.test(word(v.form))))) label = 'simple-present';
      // A key sewn up in the hem, had my watch repaired: a participle behind a noun or an object says what is done to it. Had
      // him cut the wire and let it burst are what somebody or something does. A root noun whose participle takes an object
      // has no other verb: A cruel pirate buried treasure is no relative clause.
      if (t.upos === 'VERB' && /^(?:simple-past|simple-present|bare-infinitive)$/.test(label) && !kids(tokens, t).some(v => /^nsubj/.test(v.deprel) || auxiliary(v) || v.deprel === 'mark')) {
        const form = word(t.form), taken = kids(tokens, t).some(v => v.deprel === 'obj'), object = tokens.slice(0, t.id - 1).findLast(v => v.head === t.head && v.deprel === 'obj');
        const cause = word(head?.form ?? ''), inflected = label === 'simple-past' && !samePast.test(form) || inflects(form, roots);
        const suffers = inflected || samePast.test(form) && !(causes.test(cause) && (taken || /^(?:let|ma[dk]|help)/.test(cause) || object && isPerson(object) || /^(?:me|him|her|us|them)$/.test(word(object?.form ?? ''))));
        if (suffers && (t.deprel === 'acl' ? inflected && head.id < t.id && !(head.deprel === 'root' && taken) || samePast.test(form) && !taken : t.deprel === 'xcomp' && (inflected || object || undergoes.test(cause)))) return 'participle';
      }
      if (!nonfiniteForm.test(label) && word(prev?.form ?? '') === 'wanna' && headword(t.form, 'verb') === word(t.form)) return 'bare-infinitive';
      // I hear you like jazz, We see people try: whoever takes no -s does so, for all that the verb tells.
      const object = tokens.slice(0, t.id - 1).findLast(v => v.head === head?.id && v.deprel === 'obj');
      if (single && /^(?:simple-present|bare-infinitive)$/.test(label) && /^(?:hear|see)$/.test(word(head?.form ?? '')) && !kids(tokens, head).some(auxiliary) && object && !singular(object, t)
          && !/^(?:me|him|us|them)$/.test(word(object.form))) return 'simple-present';
      // Made him stand, Let something as small as a collar agitate us, Go see: a plain verb behind another one.
      if (label === 'simple-present' && /^\w/.test(t.form) && /^[xc]comp$/.test(t.deprel) && headword(t.form, 'verb') === word(t.form) && !kids(tokens, t).some(v => auxiliary(v) || v.deprel === 'mark')
          && (follows.test(word(head.form)) && prev === head || causes.test(word(head.form)) && tokens.slice(0, t.id - 1).some(v =>
            v.head === head.id && (v.deprel === 'aux:pass' || v.id > head.id && v.deprel === 'obj') || v.head === t.id && v.deprel === 'nsubj' && !/^(?:i|he|she|we|they|who)$/.test(word(v.form)))
          && !kids(tokens, t).some(v => /^(?:i|he|she|we|they)$/.test(word(v.form))))) return 'bare-infinitive';
      // What we need to do is find him. But What they do is they lie.
      if (single && /^(?:simple-present|imperative)$/.test(label) && t.upos === 'VERB' && headword(t.form, 'verb') === word(t.form) &&
          kids(tokens, t).some(v => v.deprel === 'cop' && v.end <= start && !kids(tokens, t).some(s => /^nsubj/.test(s.deprel) && s.start > v.start))) return 'bare-infinitive';
      if (single && t.upos === 'VERB' && label === 'simple-present' && t.deprel === 'root' && prev?.form === ','
          && !tokens.some(v => v.head === t.id && /^(?:nsubj|aux)/.test(v.deprel)) && text.endsWith('?')) return 'imperative';
      const asked = ahead(t, t, tokens);
      if ((label === 'simple-present' || label === 'simple-past' && samePast.test(word(t.form))) && t.upos === 'VERB' && (asked.behind || mainClause(t)) && headword(t.form, 'verb') === word(t.form) &&
          (t.cry || word(prev?.form ?? '') === 'please' || tokens.at(-1).form === '?' && (urges(t, tokens) || requests(t, tokens))) && !kids(tokens, t).some(v => v.id < t.id && (/^nsubj/.test(v.deprel) || auxiliary(v))) &&
          (asked.behind || /^\p{Lu}/u.test(tokens.find(v => /^\p{L}/u.test(v.form)).form)) && asked.leading.every(v => /^(?:ADV|PUNCT|INTJ|CCONJ)$/.test(v.upos) || aside(v, tokens))) return 'imperative';
      // Are laid in spring and guarded by the male, has eaten and left, can sing and dance: a verb that is joined to another one
      // shares what stands before it. So does one that is joined behind did, to or let: Did he stop and ask?, to sit and think.
      // Will he help or be a problem?
      if (t.deprel === 'cop' && word(t.form) === 'be' && head.deprel === 'conj' && !kids(tokens, head).some(v => /^(?:nsubj|expl|mark|aux)/.test(v.deprel))) {
        const shared = named(tokens[head.head - 1], tokens);
        if (/^(?:simple-future|modal-infinitive|to-infinitive)$/.test(shared)) return shared;
      }
      if (t.upos === 'VERB' && head?.upos === 'VERB' && (t.deprel === 'conj' && [t, ...kids(tokens, head).filter(v => v.deprel === 'conj' && v.id > t.id)].some(c => kids(tokens, c).some(v => v.deprel === 'cc' && /^(?:and|or|but)$/.test(word(v.form)))) || goesOn(t, tokens) === true) && !kids(tokens, t).some(v => /^(?:nsubj|expl|mark)/.test(v.deprel) || auxiliary(v))) {
        const shared = named(head, tokens), form = word(t.form), done = inflects(form, roots) && !onlyPast(form) || samePast.test(form) || sameParticiple.test(form);
        const passive = /^passive-/.test(shared) && !kids(tokens, t).some(v => v.deprel === 'obj') && !intransitive.test(form) && !happens.test(form);
        // I know he didn't do it and feel awful: whoever knows can be the one who feels it as well, and nothing in the sentence tells.
        // In I know you didn't mean it and forgive you nobody but the one who knows can forgive.
        const outer = head.deprel === 'ccomp' && tokens[head.head - 1], mine = outer && kids(tokens, outer).find(v => /^nsubj/.test(v.deprel) && v.id < outer.id);
        if (mine && outer.id < head.id && headword(form, 'verb') === form && !singular(mine, outer) && /^(?:simple-present$|present-)/.test(named(outer, tokens) ?? '')) {
          if ({i: 'me', we: 'us', you: 'you'}[word(doer(head, tokens)?.form ?? '')] === (about(t, tokens) || 0)) return 'simple-present';
          if (shared === 'simple-past' && (states(t, tokens) || feels.test(form))) return null;
        }
        if (done && (passive || /^(?:present|past|future|modal)-perfect$/.test(shared)) || progressive(t) && /^(?:present|past|future|modal)-progressive$/.test(shared) ||
            headword(form, 'verb') === form && (/^(?:simple-future|modal-infinitive|habitual-past|(?:to|bare)-infinitive)$/.test(shared) || /^simple-/.test(shared) && kids(tokens, head).some(v => auxiliary(v) && support.test(word(v.form))))) return shared;
      }
      // I'll call the police, get out. may go on or tell somebody, and nothing in it says which.
      if ((end === t.end || next?.deprel === 'compound:prt' && next.end === end) && label === 'imperative' && t.upos === 'VERB' && head?.upos === 'VERB' && goesOn(t, tokens) === 'open' && /^(?:simple-future|modal-infinitive|to-infinitive)$/.test(named(head, tokens)) && !kids(tokens, t).some(v => /^(?:nsubj|expl|mark)/.test(v.deprel) || auxiliary(v))) return null;
      // Made in 1920, the watch still works. Left alone, the dog howled: set before somebody else's clause, it says what was done to him.
      if (single && t.upos === 'VERB' && /^\p{Lu}/u.test(t.form) && (label === 'simple-past' || label === 'simple-present') && (inflects(word(t.form), roots) && !onlyPast(word(t.form)) || samePast.test(word(t.form))) && tokens.slice(0, t.id - 1).every(v => /^(?:PUNCT|INTJ|CCONJ)$/.test(v.upos)) &&
          !kids(tokens, t).some(v => /^(?:nsubj|obj|aux)/.test(v.deprel))) {
        const main = t.deprel === 'advcl' ? head : kids(tokens, t).find(v => v.deprel === 'parataxis' && v.id > t.id), comma = tokens.slice(t.id).find(v => v.form === ',');
        const who = main && kids(tokens, main).find(v => /^nsubj/.test(v.deprel) && v.id < main.id);
        if (who && comma && comma.id < who.id) return 'participle';
      }
      // Given his age, Fallen in love: no past tense is spelled like these.
      if (single && label === 'simple-past' && /(?:en|wn|rn|[dg]one)$/.test(word(t.form)) && !kids(tokens, t).some(v => /^nsubj/.test(v.deprel))) return 'participle';
      // Left out of its own auxiliary's group, a verb has no tense to name.
      if (single && t.upos === 'VERB' && /^simple-/.test(label) && !/[^s]s$/i.test(t.form)
          && kids(tokens, t).some(v => v.end <= start && !(be.test(word(v.form)) && inverted(tokens, v, t) && !text.includes('?')) && (v.deprel === 'aux:pass' || v.deprel === 'aux'
            && (/^(?:did|having|'.+)$/.test(word(v.form)) || modal.test(word(v.form)) || be.test(word(v.form)) || have.test(word(v.form)))))) return;
      // Adverbs can open a command (Just call, Never do that, Just be quiet, Just don't touch it), without supplying a subject.
      // So can And and But, unless the verb is all that is left (All we can do is wait. And pray.). What stands behind Or may be what happens otherwise.
      const denied = denies(t, tokens);
      const verb = denied || t.deprel === 'cop' && word(t.form) === 'be' || t.deprel === 'aux:pass' && word(t.form) === 'get' ? head : t;
      // Don't you move! names who is told. Don't you like it? asks.
      const called = denied && kids(tokens, verb).find(v => /^nsubj/.test(v.deprel) && v.id > t.id && (word(v.form) === 'you' || anyone(v, tokens)));
      const asks = tokens.at(-1).form === '?' && !(denied && !called && consent.test(text.slice(verb.end, tokens.at(-1).end)));
      const {behind, leading} = ahead(t, verb, tokens);
      if ((label === 'simple-present' || label === 'simple-past' && samePast.test(word(t.form))) && (verb !== t || t.upos === 'VERB' || word(t.form) === 'get') && (behind || mainClause(verb)) &&
          headword(t.form, 'verb') === word(t.form) && !asks &&
          !kids(tokens, verb).some(v => /^nsubj/.test(v.deprel) && v !== called || v !== t && v.id < verb.id && auxiliary(v) && !(denied && /^(?:be|get|dare)$/.test(word(v.form)))) && !(!denied ? states : leading.at(-1)?.upos === 'ADV' ? lacks : unsure)(verb, tokens)) {
        // Uncapitalized fragments can be continuations; aspectual still and stance adverbs also introduce omitted subjects.
        // Don't fret.
        if ((behind || (leading.at(-1)?.deprel === 'vocative' || (denied || word(t.form) === 'do') && (!leading.length || leading.at(-1).form === ',') || leading.some(v => v.deprel === 'advmod' && v.head === verb.id && !/(?:ly$|^still$)/i.test(v.form) || v.upos === 'CCONJ' && word(v.form) !== 'or' && tokens.slice(t.id).some(d => d.upos !== 'PUNCT'))) &&
            /^\p{Lu}/u.test([...leading, t].find(v => /^\p{L}/u.test(v.form))?.form ?? '')) &&
            leading.every(v => /^(?:ADV|PUNCT|INTJ|CCONJ)$/.test(v.upos) || aside(v, tokens))) return 'imperative';
      }
      // Have you eaten? I have. The question names the verb that the answer leaves out.
      if (t.echo && /^simple-(?:present|past)$/.test(label)) return label.replace('simple-', '') + '-perfect';
      // Take it or leave it: a command goes on until somebody else does something.
      if (/^simple-(?:present|past)$/.test(label) && (t.upos === 'VERB' || verb !== t) && headword(t.form, 'verb') === word(t.form)
          && !kids(tokens, verb).some(v => /^nsubj/.test(v.deprel) && v !== called || v !== t && v.id < verb.id && auxiliary(v) && !(denied && /^(?:be|get|dare)$/.test(word(v.form)))) && !states(verb, tokens)) {
        const lead = leads(verb, tokens), name = lead && named(lead, tokens), who = lead && kids(tokens, lead).find(v => /^nsubj/.test(v.deprel));
        if (name === 'imperative') return 'imperative';
        // You can have it, but don't lose it. He's nice, but don't trust him: he takes no don't. I eat there and don't pay.
        if (denied && who && !unsure(verb, tokens) && (word(who.form) === 'you' ? name !== 'simple-present' : singular(who, lead))) return 'imperative';
      }
      if (/^simple-(?:present|past)$/.test(label) && samePast.test(word(t.form)) || label === 'simple-present' && pastOf(word(t.form))) return pastOrPresent(t, tokens);
      // Everybody get down!: a singular subject without -s takes no present.
      const clause = t.deprel === 'cop' ? head : t;
      if (label === 'simple-present' && /^\w/.test(t.form) && word(t.form) !== 'ai' && mainClause(clause) && !/^\?/.test(tokens.at(-1).form) && headword(t.form, 'verb') === word(t.form)
          && kids(tokens, clause).some(v => v.deprel === 'nsubj' && anyone(v, tokens)) && !kids(tokens, clause).some(v => v !== t && auxiliary(v))) return 'imperative';
      // How'd you like it? asks how you did or would, and nothing in it tells.
      if (label === 'simple-past' && word(t.form) === "'d" && word(head?.form ?? '') === 'like') return null;
      if (label === 'modal-infinitive' && word(t.form) === "'d" && !tokens.some(v => /^(?:rather|better)$/.test(word(v.form)))) {
        // I'd no idea had, by its object. I'd... breaks off before the verb that would tell.
        if (!head) return kids(tokens, t).some(v => v.deprel === 'obj') ? 'simple-past' : word(next?.form ?? '') === 'be' ? label : null;
        // 'd come is would come or had come. But He left before they'd cut the rope and She'd already come tell of an earlier time.
        const main = tokens[head.head - 1];
        const earlier = kids(tokens, head).some(v => word(v.form) === 'already' || v.deprel === 'mark' && /^(?:before|after|once)$/.test(word(v.form)) &&
          /PastTense/.test(at.get(main?.start)?.tags) && !kids(tokens, main).some(auxiliary));
        if (earlier && (samePast.test(word(head.form)) || sameParticiple.test(word(head.form)))) return 'past-perfect';
        if ((samePast.test(word(head.form)) || sameParticiple.test(word(head.form))) && !tokens.some(v => word(v.form) === 'if')) return null;
      }
      return label;
    };
    // Talk to you later and Get back to you on Monday, but Look behind you! names a place, and Take it with you takes something.
    const toYou = (t, tokens) => {
      let next = tokens[t.id];
      while (/^(?:advmod|compound:prt)$/.test(next?.deprel)) next = tokens[next.id];
      return next?.deprel === 'case' && /^(?:to|with|for|from|about|of)$/.test(word(next.form)) && word(tokens[next.id]?.form ?? '') === 'you' &&
        !kids(tokens, t).some(v => v.deprel === 'obj');
    };
    const label = (name, ranges) => {
      const [[start]] = ranges, {token: t, tokens} = at.get(start) ?? {};
      let form = settle(name, ranges);
      // For joining us, of being late: behind a preposition -ing names what is done. With her eyes shining only tells how.
      const doing = tokens?.find(v => v.start >= start && v.end <= ranges.at(-1)[1] && /^(?:VERB|AUX|NOUN|ADJ)$/.test(v.upos) && (/ing$/i.test(v.form) || progressive(v)));
      if (form && doing && /^(?:participle|passive-present|present-perfect)$/.test(form)) {
        const whole = auxiliary(doing) ? tokens[doing.head - 1] : doing, opens = kids(tokens, whole).filter(v => v.id < doing.id);
        if (opens.some(v => [v, ...kids(tokens, v)].some(d => d.gerund === true) && !opens.some(d => d.id > v.id && /^nsubj/.test(d.deprel)))) form = 'gerund-phrase';
        // Crossing the river is dangerous: what stands in the place of the subject names what is done as well. But Walking
        // home, he fell has its own subject, and Standing by the door was a man tells of him.
        const main = tokens[whole.head - 1];
        const lacks = main && main.id > whole.id && !kids(tokens, main).some(v => /^(?:nsubj|expl)/.test(v.deprel) && v.id < main.id) && !tokens.slice(whole.id, main.id - 1).some(v => v.form === ',' && [whole.id, main.id].includes(v.head));
        if (/^csubj/.test(whole.deprel) && main?.id > whole.id || whole.deprel === 'advcl' && lacks) {
          const placed = isPerson(main) || /^(?:fac|flank|hang|lin|sitt|stand|surround)ing$/.test(word(whole.form)) && main.upos === 'NOUN';
          if (!placed || !kids(tokens, main).some(v => v.deprel === 'cop')) form = 'gerund-phrase';
        }
        // Consider not telling him.
        const lead = tokens.slice(0, t.id - 1).findLast(v => !/^(?:ADV|PART)$/.test(v.upos));
        if (form === 'participle' && whole.deprel === 'xcomp' && lead === main && lead?.upos === 'VERB') form = 'gerund-phrase';
      }
      // Children being held here: behind a noun, being opens no tense.
      if (/^passive-/.test(form) && word(t?.form ?? '') === 'being' && tokens[t.head - 1]?.deprel === 'acl') form = 'participle';
      // Kept walking names what goes on, but They were seen leaving and He came running tell how.
      if (form === 'gerund-phrase' && doing?.deprel === 'xcomp' && doing.id === t.id) {
        const main = tokens[doing.head - 1];
        if (tokens[t.id - 2] === main && (/^(?:c[oa]me|coming|sit|sat|stood|stand|lay|lie)s?$/.test(word(main.form)) || !/^(?:done|finished)$/.test(word(main.form)) && kids(tokens, main).some(v => v.deprel === 'aux:pass'))) form = 'participle';
      }
      // Nobody is told to do something to you: Thank you and Love you leave out I, See you tomorrow I'll and Bless you God.
      // But Come here, you and Stay away, you fink call somebody.
      if (form === 'imperative' && t && toYou(t, tokens)) form = null;
      else if (form === 'imperative' && t && kids(tokens, t).some(v => /^i?obj$/.test(v.deprel) && v.id === t.id + 1 && word(v.form) === 'you'))
        form = /^(?:believe|hate|know|like|love|miss|need|thank|trust|want)$/.test(word(t.form)) ? 'simple-present' : null;
      // Need money. and Hope so. leave out I as well.
      else if (form === 'imperative' && denies(t, tokens) && word(tokens[t.id - 2]?.form ?? '') !== 'please' && !leads(tokens[t.head - 1], tokens) && unsure(tokens[t.head - 1], tokens)) form = 'simple-present';
      else if (form === 'imperative' && t?.upos === 'VERB' && word(t.form) !== 'feel' && !/^(?:please|then|do)$/.test(word(tokens[t.id - 2]?.form ?? '')) && states(t, tokens)) form = 'simple-present';
      settled.set(t, form);
      ended.set(ranges.at(-1)[1], form);
      return form;
    };
    // When was the last time you heard from her?: was asks, and heard belongs to another clause.
    // Was that Tom I heard?: a verb has one subject, so the other one is that of was. What's it like? has one verb.
    const linked = (aux, verb) => {
      const a = at.get(aux.start)?.token, {token: b, tokens} = at.get(verb.start) ?? {};
      // Are you sure he left?: are says what stands before the other verb.
      if (a?.deprel === 'cop' && a.id < a.head && a.head < b?.id) return false;
      return !b || (b.deprel !== 'acl:relcl' && /^(?:VERB|AUX)$/.test(b.upos) || a?.head === b.id && a.deprel !== 'cop')
        && kids(tokens, b).filter(v => v.deprel === 'nsubj' && v.start > aux.start && v.end <= b.start).length < 2;
    };
    // I just wanted, It rarely rains: is this adverb said of the verb behind it? A question word (How long is it?) asks,
    // so, then and neither join sentences (So did I), and most is a number of things (Most have left).
    const said = (adverb, verb) => {
      const {token: v, tokens} = at.get(verb.start) ?? {};
      let a = at.get(adverb.start)?.token;
      if (!v || !/^(?:VERB|AUX)$/.test(v.upos)) return false;
      while (a?.deprel === 'advmod' && a.id < v.id && !/^(?:how|why|when|where)$/.test(word(a.form)) && !kids(tokens, a).some(d => word(d.form) === 'how')) {
        // Now turn the page and Then drink it, but He then left, I now know, I moved and now teach. The same line stands in map.mjs.
        const lead = tokens[a.id - 2]?.upos ?? 'PUNCT';
        if (/^(?:now|then)$/.test(word(a.form)) && /^(?:PUNCT|CCONJ|INTJ)$/.test(lead) && !(word(a.form) === 'now' && lead === 'CCONJ' && tokens.slice(0, a.id - 1).some(d => d.upos === 'VERB'))) return false;
        if (a.head === v.id || auxiliary(v) && a.head === v.head) return !/^(?:so|neither|nor|most)$/.test(word(a.form));
        a = tokens[a.head - 1];
      }
      return false;
    };
    // Where are you going to?, the town we're going to: what stands in front is where somebody goes.
    const places = going => {
      const {token: t, tokens} = at.get(going.start) ?? {};
      return !!t && (/^acl/.test(t.deprel) || tokens.some(v => v.id < t.id && v.head === t.id && /^(?:where|what|which|who)$/.test(word(v.form))));
    };
    // Has the lock on the back gate been changed?: where the verb goes on behind its subject, however long that is.
    const resumes = term => {
      const {token: a, tokens} = at.get(term.start) ?? {}, verb = auxiliary(a) && tokens[a.head - 1];
      if (verb?.upos !== 'VERB' && !(a?.deprel === 'aux' && kids(tokens, verb).some(v => v.deprel === 'cop' && word(v.form) === 'be' && v.id > a.id))) return;
      const own = kids(tokens, verb).filter(v => v.id < verb.id), subject = own.find(v => /^(?:nsubj|expl)/.test(v.deprel) && v.id > a.id);
      // The point is you never knew, Is that why you ran?: this be stands between two clauses.
      if (!subject || own.some(v => v !== subject && /^nsubj/.test(v.deprel) && !(v.id === a.id - 1 && /^(?:who|what)$/.test(word(v.form))) && !/^(?:size|age|height|length|weight|width)$/.test(word(v.form)) || v.id > a.id && /^(?:why|how|when|where)$/.test(word(v.form)))
        || tokens.slice(a.id).find(v => /^(?:nsubj|expl)/.test(v.deprel)) !== subject) return;
      return (own.find(v => auxiliary(v) && v.id > subject.id) ?? verb).start;
    };
    return {align, label, clitics, linked, places, resumes, said, groups: []};
  }

  function verbChunks(terms, text, question, add, finite, evidence, prefix) {
    const gap = (left, right) => !text.slice(left.end, right.start).trim();
    const before = (i, pattern) => pattern.test(terms[i - 1]?.word || '') && gap(terms[i - 1], terms[i]);
    const base = term => term && (/^(?:be|have|do|gotta|hafta)$/.test(term.word)
      || verbTagged(term) && ((tag(term, 'Infinitive') || tag(term, 'Imperative') && headword(term.word, 'verb') === term.word) && !tag(term, 'PastTense') || samePast.test(term.word)) && !gerund(term));
    const follows = (aux, next) => modal.test(aux) || support.test(aux) ? base(next)
      : have.test(aux) ? participle(next) : be.test(aux) && (next.verbal !== false && gerund(next) || participle(next));
    // An adverb right before a word of the verb belongs to it, in every tense: just wanted, 'm not taking, might just say.
    const inner = term => modifier(term) && !place.test(term.word) && !particle.test(term.word);
    const apart = new Set();
    const skip = k => {
      // Did kind of deserve it.
      while (k < terms.length && gap(terms[k - 1], terms[k])) {
        const hedge = /^(?:kind|sort)$/.test(terms[k].word) && terms[k + 1]?.word === 'of';
        if (!hedge && !inner(terms[k])) break;
        if (hedge) apart.add(terms[k]).add(terms[k + 1]);
        k += hedge ? 2 : 1;
      }
      return k;
    };
    const spans = words => {
      const ranges = [];
      for (const term of words) {
        const last = ranges.at(-1);
        const previous = terms[term.index - 1];
        if (last && (term.start < last[1] || previous?.end === last[1] && gap(previous, term))) last[1] = Math.max(last[1], term.end);
        else ranges.push([term.start, term.end]);
      }
      return ranges;
    };
    let previousVerb = -1;
    // What an auxiliary went on with behind its subject. The subject can have verbs of its own: Does the man who lied know?
    const taken = new Set();
    for (let i = 0; i < terms.length; i++) {
      const first = terms[i];
      if (taken.has(first)) {
        previousVerb = i;
        continue;
      }
      const clauseStart = i === 0 || /^[,;:‐–—-]/.test(text.slice(terms[i - 1].end, first.start).trim());
      const imperativeCue = clauseStart || before(i, /^(?:please|then)$/);
      const command = imperativeCue && /^(?:thank|remember|come|bugger)$/.test(first.word);
      if (!predicate(first) && !command) {
        // UD settles the names. Whether a caption is a sentence keeps the tagged cue.
        if (verbTagged(first) && !gerund(first) && !tag(first, 'Participle') && !before(i, /^to$/)) finite(first.start);
        continue;
      }
      if (first.word === 'going' && tag(first, 'Auxiliary') && !gerund(first)) continue;
      let start = i;
      while (start && inner(terms[start - 1]) && gap(terms[start - 1], terms[start])) start--;
      const infinitive = before(start, /^to$/) && base(first);
      const chain = [first], included = infinitive ? terms.slice(start - 1, i + 1) : [first];
      let j = i;
      const cueQuestion = prefix && first.start === prefix && (modal.test(first.word) || support.test(first.word)) &&
        /^(?:i|you|he|she|it|we|they|there)$/.test(terms[i + 1]?.word);
      const auxiliary = be.test(first.word) || have.test(first.word) || support.test(first.word) || modal.test(first.word);
      const resume = auxiliary && !first.main ? evidence?.resumes(first) : undefined;
      if (resume || question && !first.main && auxiliary && (clauseStart || cueQuestion || terms.slice(0, i).every(term => !predicate(term))
        && terms.slice(0, i).some(term => tag(term, 'QuestionWord') || /^(?:what|which|who|how|where|when|why)(?:'.+)?$/.test(term.word)))) {
        let k = i + 1, subject = !!resume;
        while (resume ? terms[k]?.start < resume : k < terms.length && gap(terms[k - 1], terms[k]) && !predicate(terms[k]) && !/^(?:why|how|when|where)$/.test(terms[k].word)
          && (nominal(terms[k]) || modifier(terms[k]) || terms[k].word === 'there')) {
          if (!resume && subject && terms[k].verbal !== false && follows(first.word, terms[k])) break;
          subject ||= tag(terms[k], 'Noun') || terms[k].subject || terms[k].word === 'there';
          k++;
        }
        const next = terms[k];
        if (subject && next && gap(terms[k - 1], next) && (resume || !evidence || evidence.linked(first, next))) {
          // In colloquial wh-questions 's can stand for do-support.
          if (first.suffix === "'s" && base(next) && !participle(next)) first.word = 'does';
          // What'd you rather have?
          if (first.suffix === "'d" && terms[k - 1].word === 'rather') first.word = 'would';
          if (follows(first.word, next) || be.test(first.word) && next.word === 'going' && terms[k + 1]?.word === 'to' && base(terms[k + 2])) {
            chain.push(next);
            // Are / you / not coming?: only the subject stands apart.
            let from = k;
            while (inner(terms[from - 1]) && gap(terms[from - 1], terms[from])) from--;
            included.push(...terms.slice(from, k + 1));
            j = k;
          }
        }
      }
      const take = (...at) => {
        chain.push(...at.map(n => terms[n]));
        included.push(...terms.slice(j + 1, at.at(-1) + 1).filter(term => !apart.has(term)));
        j = at.at(-1);
      };
      while (j + 1 < terms.length) {
        const k = skip(j + 1);
        const current = chain.at(-1).word, next = terms[k];
        if (!next || !gap(terms[k - 1], next) || taken.has(next)) break;
        const t = skip(k + 1), m = skip(t + 1), to = terms[t], main = terms[m];
        if (be.test(current) && next.word === 'gonna' && to && gap(terms[t - 1], to) && base(to)) {
          take(k, t);
          continue;
        }
        if (be.test(current) && next.word === 'going' && t === k + 1 && to?.word === 'to' && base(main)
          && gap(next, to) && gap(terms[m - 1], main)) {
          take(k, t, m);
          continue;
        }
        // He used to smoke, but It is used to cut paper.
        if ((have.test(current) || current === 'used' && chain.length === 1 || current === 'ought'
          || current === 'going' && be.test(chain.at(-2)?.word) || current === 'got' && have.test(chain.at(-2)?.word) || current === 'use' && support.test(chain.at(-2)?.word)) && next.word === 'to' && base(to) && gap(terms[t - 1], to)) {
          take(k, t);
          continue;
        }
        // You don't have to., I'm going to, I promise., If you have to and can: to stands for what was said. Where are you going to? asks for a place.
        if (next.word === 'to' && gap(terms[k - 1], next) && (!to || !gap(terms[t - 1], to) || tag(to, 'Conjunction')) && (have.test(current) || current === 'ought' || current === 'used' && chain.length === 1 ||
            current === 'use' && support.test(chain.at(-2)?.word) || current === 'got' && have.test(chain.at(-2)?.word) || current === 'going' && be.test(chain.at(-2)?.word) && !evidence?.places(chain.at(-1)))) {
          take(k);
          break;
        }
        // The king is about to be crowned.
        if (be.test(current) && next.word === 'about' && to?.word === 'to' && base(main) && gap(next, to) && gap(terms[m - 1], main)) {
          included.push(...terms.slice(j + 1, k + 1));
          j = k;
          break;
        }
        // She's gotta go, They've gotta leave.
        if ((have.test(current) || be.test(current)) && next.word === 'gotta') {
          take(k);
          continue;
        }
        // To do all that time: only a do that opens its clause can be an auxiliary.
        if (support.test(current) && (chain.length > 1 || infinitive) || !follows(current, next) && !((current === "let's" || current === 'gonna' && chain.length > 1) && base(next))) break;
        take(k);
      }
      const opening = included[0].index;
      let lead = opening;
      // There once was a boy: an adverb is no part of a be that stands by itself. But not to be, always being hungry.
      while (evidence && lead && !(chain.length === 1 && /^(?:am|is|are|was|were)$/.test(first.word) && !/^(?:not|n't)$/.test(terms[lead - 1].word)) && inner(terms[lead - 1]) && gap(terms[lead - 1], terms[lead]) && evidence.said(terms[lead - 1], first)) lead--;
      const head = terms[j], words = spans([...terms.slice(lead, opening), ...included]);
      while (terms[j + 1] && gap(terms[j], terms[j + 1]) && (tag(terms[j + 1], 'Particle')
        || particle.test(terms[j + 1].word) && !be.test(head.word)
        && (tag(terms[j + 1], 'Adverb') || !nominal(terms[j + 2])))) included.push(terms[++j]);
      const bare = previousVerb >= 0 && i > previousVerb + 1 && base(first)
        && /^(?:let|make|made|help|helped|see|saw|hear|heard|watch|watched|have|had)$/.test(terms[previousVerb].word)
        && terms.slice(previousVerb + 1, i).every(term => nominal(term));
      const imperative = first.word === "let's" || command && !question || imperativeCue && !question
        && (base(first) && !modal.test(first.word) && !be.test(first.word) || first.word === 'be')
        && (!support.test(first.word) || chain.length > 1)
        // Do you even care! asks, and Don't you touch me! does not.
        && !(resume && j > i && terms[i + 1].word !== 'not');
      const label = gerund(first) && previousVerb >= 0 && i === previousVerb + 1 && gap(terms[previousVerb], first)
        ? 'gerund-phrase' : verbForm(chain, infinitive, imperative, bare);
      const ranges = spans(included);
      if (!nonfiniteForm.test(label) && !tag(first, 'Participle')) finite(first.start);
      const form = evidence ? evidence.label(label, ranges) : label;
      if (form !== undefined) add('verb', 'verb', ranges);
      // With a tree, the name goes on the phrase that the tree draws around these words.
      if (evidence && form !== undefined) evidence.groups.push({name: form, ranges: words});
      else if (form) add('form', form, ranges);
      previousVerb = head.index;
      if (resume && j > i) {
        for (const term of included) taken.add(term);
        previousVerb = i;
      } else i = j;
    }
  }

  const speaker = /^[ \t]*[-–—](?=[ \t]|[\p{L}[("“'‘.…♪¿])/u;
  const singing = /[♩♪♫♬]/;
  const terminal = /[.!?…]+["”’')\]]*(?=\s|$)/g;
  // (Dr. Lee) has a period inside, (I disagree.) ends in one.
  const captions = /\[[^\]\r\n]*\]|\((?:[^()\r\n.!?]|\.(?= )){1,40}\)/g;
  // A stammered onset repeats the start of the next word (C-coffee, th-that). A prefix
  // has its own vowel (co-conspirator), and an exact repetition is a word (bye-bye)
  // unless it only holds the sentence together (I-I love you, the-the doctor).
  const stammer = /(?<![\p{L}\d'’-])(?:(?:(i|you|he|she|it|we|they|my|your|his|her|our|their|this|that|there|a|the|and|but|if|to|in|of|is|are|was|were|do|did|can|what|who|where|when|why|how|just)-(?=\1(?:-\1|['’]\p{L}|\s+\p{L})))+|(?:(\p{L}|[^\P{L}aeiou]{2,3})-(?=\2(?:\p{L}|-\2)))+)/giu;
  // Rock 'n' roll: neither the parser nor Compromise knows what is left of and, but both know its sign. A bare N is one
  // only between two names, for vitamin N is a letter. So is a bare n, unless it stands between two words of a kind: the n word, If n is ten.
  const grammatical = /^(?:and|or|but|if|than|as|not|let|it|for|of|to|from|with|at|into|per|when|where|what|which|who|how|why)$/;
  const letter = (at, text) => {
    const [left, right] = [text.slice(0, at).match(/[\p{L}\d'’]+(?=\s*$)/u), text.slice(at + 1).match(/[\p{L}\d'’]+/u)].map(([w]) => word(w));
    return [left, right].some(w => [grammatical, be, have, support, modal, determiner].some(kind => kind.test(w))) ||
      [particle, person].some(kind => kind.test(left) !== kind.test(right));
  };
  const joining = /(?<=[\p{L}\d]\s+)(?:['’‘][nN]['’‘]?|[nN]['’‘]|n)(?=\s+[\p{L}\d])|(?<=\p{Lu}\p{L}+\s+)N(?=\s+\p{Lu})/gu;
  // Mr. Lee, John F. Kennedy, 3 a.m. when, the U.S. Army: the dots of a shortened word end no sentence unless what follows
  // begins one, as He, My and Did do. A name does so only behind 3 a.m., once the sentence has its verb. Such a dot becomes
  // a mark on its letter, which keeps the word whole, its length, and what the parser reads.
  const dot = '\u0307';
  const shortened = /(?<![\p{L}\p{M}\d.'’])(?:((?:Ph|\p{L})(?:\.\p{L})+)|\p{L}+)\.(?=(\s*["“‘'(]*)([\p{L}\d]+(?:['’]\p{L}+)*|[,;:])?)/gu;
  const tagged = (text, kind) => nlp(text).has(kind);
  const opener = /^(?:no|yes|now|then|please|here|there|ca|wo)$/;
  const begins = next => [opener, grammatical, be, have, support, modal, determiner, personal].some(kind => kind.test(next.replace(/n?'.*/, '')));
  const markDots = text => text.replace(shortened, (match, dotted, gap, next, at) => {
    const letters = match.slice(0, -1), small = word(letters), before = text.slice(0, at);
    const listed = !!nlp.model().one.abbreviations[small], title = capital.test(letters) && listed && tagged(letters, '#Honorific') && !/^(?:jr|sr|esq|md|phd|sir|hon)$/.test(small);
    const initial = /^\p{Lu}$/u.test(letters) && /(?:^|\p{Lu}[\p{L}\p{M}.'’]*\s+)$/u.test(before);
    const goes = () => {
      if (!dotted && !listed && !/^\p{L}$/u.test(letters)) return small === 'no' && /^\d/.test(next ?? '') && !!gap;
      if (!next) return /^(?:Mr|Mrs|Ms)$/.test(letters) && !text.slice(at + match.length).trim();
      if (/^[,;:]/.test(next)) return !gap;
      if (/^[\p{Ll}\d]/u.test(next)) return !!gap;
      if (title && names.test(word(next))) return true;
      if (begins(word(next))) return false;
      if (/^[ap]\.m$/.test(small)) return !tagged(before.split(/[.!?…]["”’')\]]*\s/).at(-1), '#Verb');
      if (dotted || initial) return !tagged(next, '#Verb') || tagged(next, '#Person');
      return title || /^(?:St|Mt|Ft)$/.test(letters);
    };
    return goes() ? match.replaceAll('.', dot) : dotted ? letters.replaceAll('.', dot) + '.' : match;
  });
  // The parser keeps the marks in the words. Their last one is no part of the word, as the dot was not.
  function settleDots(tokens) {
    for (const t of tokens) if (t.form.includes(dot)) {
      if (t.form.endsWith(dot)) Object.assign(t, {form: t.form.slice(0, -1), end: t.end - 1});
      t.form = t.form.replaceAll(dot, '.');
    }
  }

  // Who, who won? The, the door: said again behind a comma where a clause begins, or before any noun.
  const opening = "(?:i|you|he|she|it|we|they|my|your|his|her|our|their|this|that|there|a|the|and|but|if|to|in|is|are|was|were|do|did|can|what|who|where|when|why|how)(?:['’]\\p{L}+)?";
  const again = new RegExp("(?:(?<=^\\s*|[.!?…,;:]\\s*|(?<![\\p{L}'’])(?:and|but|or|so|well|oh|uh|um)\\s+)(?!there,\\s+there,)(?:(" + opening + "(?:\\s+[\\p{L}'’]+){1,2}),\\s+(?=\\1(?:['’]\\p{L}|\\s+\\p{L}))|(" + opening + "),\\s+(?=\\2(?:['’]\\p{L}|,?\\s+\\p{L})))" +
    "|(?<![\\p{L}'’])(the|an?|my|your|our|their|and|but|if),\\s+(?=\\3,?\\s+\\p{L}))", 'giu');
  // Ten-- I mean, twenty minutes. Two... no, three.
  const mended = /([\p{L}\d]+)(\s*(?:(?:-{2,}|—|\.{2,}|…)\s+(?:(?:I mean|or rather|make that),?|(?:no|sorry),)|,\s+(?:I mean|or rather),)\s+)(?=([\p{L}\d]+)([^.!?…]*))/giu;
  const mend = (match, first, between, second, rest) => ['#Value', '#Noun'].some(kind => tagged(first, kind) && tagged(second, kind)) &&
    !tagged(first + ' ' + second, '(#Pronoun|#Possessive)') && !tagged(second + rest, '#Verb') ? skip(match) : match;
  // What is said twice keeps its place in the line, but neither the parser nor the phrase around it sees the first time.
  const twice = '\u2028', skip = text => text.replace(/[^\r\n]/g, twice);
  // It's... complicated. goes on behind its dots, and I was... I was scared. only says its first words again. What has a
  // capital behind them begins anew and leaves the words before unsaid, but for I and names: But... I can't, The winner is... Ann.
  const pause = /(\.{2,}|…|-{2,}|—)([ \t]*\r?\n?[ \t]*)(?=[\s"“‘']*([\p{L}\d]))/gu;
  const goesOn = /^(?:and|but|or|so|because|'cause|if|when|while|although|though|that|think|thought|know|knew|mean|say|said|guess|hope|swear|feel|believe|suppose|wish|bet)$/;
  const asks = /^(?:am|are|is|was|were|do|does|did|have|has|had|can|could|will|would|shall|should|may|must)(?:n't)? (?:i|you|he|she|it|we|they|there)\b/;
  const spokenWords = text => [...text.matchAll(/[\p{L}\p{M}\d]+(?:['’]\p{L}+)*/gu)];
  function settlePauses(text) {
    for (const {index, 0: whole, 1: dots, 2: gap, 3: first} of text.matchAll(pause)) {
      if (!gap) continue;
      const end = index + dots.length, start = [...text.slice(0, index).matchAll(/(?<!\.)[.!?]["”’')\]]*\s|\u2029/g)].at(-1), from = start ? start.index + start[0].length : 0;
      const left = spokenWords(text.slice(from, index)), right = spokenWords(text.slice(index + whole.length).split(/[.!?…]/)[0]);
      const said = left.map(m => word(m[0])), next = right.map(m => word(m[0]));
      if (!said.length || !next.length) continue;
      let n = Math.min(5, said.length, next.length);
      const repeats = () => said.slice(-n).every((w, i) => w === next[i] || i === n - 1 && (next[i].startsWith(w + "'") || said.length === 1 && next[i].startsWith(w)));
      while (n && !repeats()) n--;
      // I love it... it is perfect.
      if (n === 1 && /^(?:it|you)$/.test(said.at(-1)) && said.length > 1 && !goesOn.test(said.at(-2)) && !begins(said.at(-2)) && tagged(said.at(-2), '#Verb')) n = 0;
      if (n) {
        const at = from + left.at(-n).index, anew = /\p{Lu}/u.test(first) && !/\p{Lu}/u.test(text[at]) && n < said.length;
        text = text.slice(0, at) + skip(text.slice(at, index)) + (/^[.…]/.test(dots) ? dots.replace(/./g, ' ') : skip(dots)) + (anew ? '\u2029' : text[end]) + text.slice(end + 1);
        continue;
      }
      // Okay, yeah-- wait: a cry needs nothing behind it.
      const cries = left.every(m => tagged(m[0], '#Expression'));
      if (/^[-—]/.test(dots) && cries) continue;
      const lead = left.map(m => m[0]).join(' '), rest = right.map(m => m[0]).join(' '), noun = !begins(next[0]) && tagged(right[0][0], '#Noun');
      const on = !/\p{Lu}/u.test(first) || !cries && (/^i(?:'|$)/.test(next[0]) || noun) && (goesOn.test(said.at(-1)) ||
        !tagged(lead, '#Verb') && tagged(left[0][0], '(#Conjunction|#Preposition|#Adverb)') || noun && !tagged(rest, '#Verb'));
      if (!on) text = text.slice(0, end) + '\u2029' + text.slice(end + 1);
      // Dad... can I ask something? calls him first.
      else if (/^[.…]/.test(dots)) text = text.slice(0, index) + (asks.test(next.join(' ')) && !tagged(lead, '#Verb') && tagged(left.at(-1)[0], '#Noun') ? ',' : ' ').padEnd(dots.length) + text.slice(end);
    }
    return text;
  }
  // MAN 1: Come on! A name in front of a line says who speaks, as [Maeve] does. Everything but a name does so only in capitals.
  const cue = /(^|\s)([ \t]*)((?:\p{Lu}[\p{Lu}\d.'’-]+)(?: [\p{Lu}\d][\p{Lu}\d.'’-]*){0,2}|\p{Lu}[\p{L}'’]+(?: (?:\p{Lu}[\p{L}'’]+|\d+)){0,2}):(?=\s|$)/gu;
  const speaks = name => !/\p{Ll}/u.test(name) || tagged(name, '(#Person|#Actor|#ProperNoun)');
  const hideCues = text => text.replace(cue, (match, gap, indent, name, at) => !/(?:^|\n)[ \t]*$/.test(text.slice(0, at) + gap) || !speaks(name) ? match
    : (text.slice(0, at).trim() ? '\u2029' : gap) + indent + skip(name + ':'));
  // She CC'd me, We 86'd the fish: behind letters or numbers that are read one by one, 'd ends a verb that both know as CCed. It is
  // would or had only where they name somebody and a verb follows: TJ'd better go, The DA'd never agree.
  const initials = /(?<![\p{L}\p{M}\d'’])(\p{Lu}{2,}|\d+|[^\P{Ll}aeiouy]{2,}|[Oo]k(?:ay)?)['’]d(?![\p{L}\d])/gu;
  const spellOut = (match, letters, at, text) => {
    const before = word(text.slice(0, at).match(/[\p{L}'’]+(?=\s+$)/u)?.[0] ?? '');
    const next = (text.slice(at + match.length).match(/^(?:\s+[\p{L}'’]+)+/u)?.[0] ?? '').trim().split(/\s+/).find(w => !tagged(w, '(#Adverb|#Negative)') || /^(?:better|rather)$/i.test(w));
    const helps = !!next && (/^(?:better|rather)$/i.test(next) || irregular.test(word(next)) || tagged(next, '#Verb') && (headword(next, 'verb') === word(next) || tagged(next, '#PastTense')));
    const done = [personal, be, have].some(kind => kind.test(before)) || /^(?:g[eo]t(?:s|ting|ten)?|(?:some|any|every|no)(?:one|body))$|['’](?:ve|s|d|re|m|t)$/.test(before);
    // Both take a number apart, so it goes in as letters.
    return done || !helps ? letters.replace(/\d/g, 'b') + 'ed' : match;
  };
  const mask = text => settlePauses(markDots(hideCues(text.replace(speaker, match => ' '.repeat(match.length)))
    .replace(captions, match => ' '.repeat(match.length)).replace(initials, spellOut).replace(/[♩♪♫♬]/g, ' ').replace(joining, (match, at, line) => match === 'n' && letter(at, line) ? match : match.replace(/n/i, '&').replace(/[^&]/g, ' '))
    .replace(stammer, (match, repeated, onset, at) => !repeated && /\p{Lu}/u.test(text[at]) && /\p{Lu}/u.test(text[at + match.length])
      && /[\p{L}\d,][ \t]+$/u.test(text.slice(0, at)) ? match : ' '.repeat(match.length)).replace(mended, mend).replace(again, skip)));

  function* speakerTurns(text) {
    let start = 0;
    for (const split of text.matchAll(/\r?\n(?=[ \t]*[-–—](?:[ \t]|[\p{L}[("“'‘.…♪¿]))/gu)) {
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
    return context.slice(Math.max(end, context.lastIndexOf('\u2029') + 1)).trim();
  }

  // Have you seen him? I have not. You've changed. I have? Whoever answers leaves out the verb, and only what was said
  // right before tells it from the have of Do you have a car? What somebody has got is no such verb.
  function settleEcho(sentences, earlier) {
    const before = [...speakerTurns(earlier)].map(turn => mask(turn.text).trim()).findLast(Boolean) ?? '';
    const tokens = sentences[0]?.tokens ?? [], t = tokens.find(v => have.test(word(v.form)));
    if (!t || !/[.!?]["”’']?$/.test(before) || !tokens.some(v => /^nsubj/.test(v.deprel) || v.upos === 'PRON') || tokens.some(v => v !== t && !/^(?:PUNCT|INTJ|PRON|ADV|PART)$/.test(v.upos)) ||
        tokens.filter(v => v.upos === 'PRON').length > 1) return;
    const said = before.split(/[.!?…]+["”’')\]]*(?=\s)/).at(-1).trim(), forms = [], ignore = () => {};
    if (/\bgot\b/i.test(said)) return;
    analyzeUtterance(said, undefined, (kind, label) => kind === 'form' && forms.push(label), ignore, undefined, said, 0, ignore);
    if (new RegExp('^(?:passive-)?' + (word(t.form) === 'had' ? 'past' : 'present') + '-perfect').test(forms[0])) Object.assign(t, {upos: 'AUX', echo: true});
  }

  // There's nothing going on down there + Just get out!: a line with a capital that begins with a verb, a question or a cry
  // is a sentence of its own. A name or a noun can finish the last one, and what ends in to or will waits for a verb.
  const waits = /^(?:to|will|would|can|could|shall|should|may|might|must|.+(?:'ll|n't)|not)$/;
  const opensAnew = (text, context) => {
    const terms = nlp(text).json()[0]?.terms ?? [], asks = /^[^.!…]*\?/.test(text);
    if (!/^[^\p{L}\d]*\p{Lu}/u.test(text) || waits.test(word(context.match(/[\p{L}'’]+$/u)?.[0] ?? ''))) return false;
    const cry = tag(terms[0], 'Expression'), first = terms.find(t => !/^(?:Expression|Adverb|Negative)$/.test(t.tags[0]));
    if (!first) return true;
    if (tag(first, 'QuestionWord')) return asks;
    if (tag(first, 'Conjunction')) return false;
    // Has exactly what he needs. goes on, and Has he? asks. Coach, we won. calls one.
    return cry || tag(first, 'Adjective') && /^\s*[,!?.]/.test(first.post) || tag(first, 'Verb') && !(/^\s*,/.test(first.post) && tagged('the ' + word(first.text), '(#Person|#Actor)')) && (asks || !/[^s]s$/i.test(first.text) && !/^(?:was|were)$/i.test(first.text));
  };
  // UTF-16 offsets in parser results are relative to each returned text, including its masked spaces.
  function prepareUtterances(text, previousCue = '') {
    const turns = [];
    const context = previousTail(previousCue);
    for (const turn of speakerTurns(text)) {
      const current = mask(turn.text);
      if (!current.trim()) continue;
      // A capitalized subject pronoun with its verb opens a clause of its own. Spliced onto an open verb
      // it turns into an object (found + You look beautiful.), while a name or noun can finish the tail.
      const continues = !/^[^\p{L}]*(?:I|You|He|She|It|We|They)(?:['’]\p{L}|\s+\p{L})/u.test(current) && !opensAnew(current, context);
      const prefix = turn.start === 0 && context && continues && !/^\s*\u2028/.test(current) && !speaker.test(turn.text) && !singing.test(turn.text) ? context + ' ' : '';
      turns.push({text: prefix + current, start: turn.start, prefix: prefix.length});
    }
    return turns;
  }

  const structureKinds = new Set(['role', 'chunk', 'boundary']);
  // The dot of Mr. parts nothing, so that Mr. Lee stays one piece.
  const unmark = text => text.replace(/\u0307(?=\p{L})/gu, '.').replace(/[\u0307\u2028]/g, ' ');
  // Did you find the...? breaks off as Did you find the... does.
  const completeEnding = punctuation => /^(?:\.(?![.…])|[!?])/.test(punctuation);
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
      for (const match of part.matchAll(/[.!?…]+["”’')\]]*(?=\s|$)|\u2029/g)) {
        const cut = match[0] === '\u2029' || /(?:--|[—–])$/.test(part.slice(from, match.index)) || /^(?:\.{2}|…).*[!?]/.test(match[0]);
        if (!cut && !completeEnding(match[0])) continue;
        const to = match.index + match[0].length;
        if (start + to > prefix && part.slice(from, match.index).trim()) {
          sentences.push({start: start + from, end: start + to, reason: cut ? 'unfinished' : 'no-predicate'});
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

  // A sentence has a structure to show where it has a verb, whether or not its be, have or I is said: Trying to kill her?,
  // Ever seen one?, Glad to help. The tree tells which word is a verb. Thanks and the cost of it are none.
  function parsedPredicate(token, tokens) {
    // Yogurt's vegan: what an 's is to the word behind it tells more than its tag.
    if (/^(?:aux|cop)/.test(token.deprel)) return true;
    // Just e-mail a request.: nothing but a verb has an object.
    if (!/^(?:VERB|AUX)$/.test(token.upos)) return /^(?:NOUN|PROPN)$/.test(token.upos) && tokens.some(t => t.head === token.id && t.deprel === 'obj');
    const form = word(token.form), plain = headword(token.form, 'verb') === form && !irregular.test(form);
    // Flying saucers, a written dispatch. But Hold fire is no kind of fire.
    if (/^(?:amod|compound)$/.test(token.deprel) && token.head > token.id && !plain) return false;
    const kids = tokens.filter(t => t.head === token.id && t.upos !== 'PUNCT'), alone = !kids.some(t => /^(?:nsubj|expl|obj|iobj|[xc]comp|mark)/.test(t.deprel));
    if (/ing$/i.test(token.form)) {
      // Nice going and No smoking name a thing, and Exhausting! tells what it is like.
      if (kids.some(t => t.id < token.id && /^(?:det|amod|compound|nmod:poss)$/.test(t.deprel)) || alone && describing.test(form)) return false;
      // What goes on from the last line may be anything: (I have) no trouble sleeping.
      if (token.deprel === 'root' && kids.some(t => t.deprel === 'nsubj') && tokens.at(-1).form !== '?' && !/^\p{Lu}/u.test(tokens.find(t => /^\p{L}/u.test(t.form)).form)) return false;
      // Jumping Jehoshaphat! is an oath.
      const [oath] = kids;
      return !(kids.length === 1 && token.deprel === 'root' && oath.id === token.id + 1 && /^(?:NOUN|PROPN)$/.test(oath.upos) && tokens.at(-1).form === '!' && tokens[oath.id] === tokens.at(-1));
    }
    // Married?, Well done. and Well played, Doctor. ask how somebody is or tell how good it was.
    return !alone || token.deprel === 'acl' || !((token.state || token.feels) && tokens.at(-1).form === '?' || !plain && kids.some(t => word(t.form) === 'well' && t.id < token.id));
  }

  const names = /^(?:will|may)$/;
  const clitic = /^'(?:s|m|re)$/;
  const degree = /^(?:so|too|very|quite|pretty|rather|super|how|as|more|most|less|that)$/;
  const personal = /^(?:i|you|he|she|we|they|who)$/;
  const isPerson = t => personal.test(word(t.form)) || t.upos === 'PROPN' || t.upos === 'NOUN' && (!!t.kin || nlp('the ' + t.form).has('(#Person|#Actor)'));
  const isThing = t => t.upos === 'PRON' ? /^(?:it|this|that|these|those|what|which|(?:some|any|every|no)thing)$/.test(word(t.form)) : !isPerson(t);
  const animal = /^(?:(?:cat|kitten|dog|horse|pony|rabbit|hamster|cow|pig|goat|bird|duck|lion|tiger|bear|monkey|ape|wolf|elephant|animal|pet)s?|pupp(?:y|ies)|ponies|wolves|sheep|geese|goose|fish)$/;
  const isAnimate = t => isPerson(t) || /^(?:me|him|her|us|them|(?:some|any|every|no)(?:one|body))$/.test(word(t.form)) ||
    t.upos === 'NOUN' && animal.test(word(t.form));
  // It's relaxing describes, although nothing but the verb tells it from It's raining: what it does to people is
  // left without an object. Either Compromise or the parser takes these for verbs. Somebody who is missing misses nothing.
  const describing = /^(?:alarm|appall|concern|convinc|damn|daunt|degrad|demoraliz|disconcert|discourag|distress|enlighten|entertain|exasperat|exhaust|fascinat|fulfill|harrow|haunt|heartbreak|humbl|infuriat|invigorat|miss|mortify|nauseat|patroniz|perplex|pleas|puzzl|reward|sicken|traumatiz|unsettl|upsett)ing$/;
  // He's relaxing and he's tiring of it are about himself. Of a thing they describe as well: It's worrying.
  const describingThings = /^(?:relax|suffocat|tir|worry)ing$/;
  const doing = form => /ing$/.test(form) && !describing.test(form) && tag(nlp("it's " + form).json()[0]?.terms.at(-1), 'Gerund');

  // Compromise knows these only as adjectives.
  const irregular = /^(?:(?:re|over|un)?done|drunk|frozen|left|lost|overwrought|understood|worn)$/;
  // Past forms, whether Compromise or the dictionary tells. Those spelled like the base are none.
  const inflects = (form, roots) => !samePast.test(form) && !sameParticiple.test(form) && !/in[g'’]?$|[^s]s$/.test(form) &&
    (headword(form, 'verb') !== form || irregular.test(form) || !!roots?.get(form)?.some(root => root !== form));

  // He's gone now and She's gone forever tell since when somebody is gone, not where to somebody went.
  const since = /^(?:now|already|again|forever|too|anyway|though|either)$/;

  // Gonna, gotta, lemme: a word that helps the verb behind it, written as one with what stood between them.
  const helping = /^(?:gonna|wanna|gotta|hafta|oughta|tryna|imma|lemme)$/;
  // So far, so long, so much are measures. So now and so then are not.
  const degreeOf = /^(?:far|long|much|little|few|often|soon|well|hard|fast|early|late|badly|very)$/;
  // So I see, so they say: what is seen or said stands in so, unless more follows.
  const reports = /^(?:see|hear|gather|notice|say|tell|understand|seem|appear|think|believe|guess|assume|suppose)$/;
  // Thank you, Excuse me, See you, Nice to meet you: said whole, as hello is.
  const greeting = /^(?:(?:god )?bless you|(?:thank|see|catch|talk to|speak to) you|(?:'?scuse|excuse|pardon) (?:me|us)|(?:nice|good|great|lovely|wonderful|glad|pleased|happy|delighted|honou?red|(?:a )?pleasure) (?:to (?:finally )?(?:meet|see|talk to)|meeting|seeing|talking to) you)(?= |$)/;
  // I want to thank you, Did he excuse me? and Come and see you say who does it or what is done, word by word.
  function settleGreetings(tokens) {
    for (const t of tokens) {
      const said = t.deprel !== 'flat' && tokens.slice(t.id - 1, t.id + 6).map(v => word(v.form)).join(' ').match(greeting)?.[0];
      if (!said) continue;
      const span = tokens.slice(t.id - 1, t.id - 1 + said.split(' ').length), last = span.at(-1);
      const top = span.filter(v => !span.includes(tokens[v.head - 1])), [{head, deprel}] = top, lead = tokens[head - 1];
      const around = tokens.filter(v => !span.includes(v) && span.includes(tokens[v.head - 1])), before = tokens[t.id - 2], next = tokens[last.id];
      const joins = deprel === 'conj' && lead?.upos === 'VERB' && tokens[(around.find(v => v.deprel === 'cc')?.id ?? 0) - 2]?.form !== ',';
      if (top.length > 1 || joins || /^(?:xcomp|csubj|acl|amod|compound|i?obj|obl|nmod)/.test(deprel) || helping.test(word(before?.form ?? '')) ||
          next?.start === last.end && /^['’]\p{L}/u.test(next.form) ||
          around.some(v => /^(?:nsubj|expl|aux|cop|mark)/.test(v.deprel) || /^[xc]comp/.test(v.deprel) && next?.form !== ',' ||
            v.id < t.id && /^(?:never|always|often|sometimes|rarely|hardly|barely|only|not)$/.test(word(v.form)))) continue;
      const finite = parsedPredicate(top[0], tokens);
      // Thank you all: what belongs to the one who is greeted stays there.
      for (const v of around) if (v.head !== last.id) v.head = t.id;
      for (const v of span) Object.assign(v, {head: t.id, deprel: 'flat'}, v.upos === 'VERB' && {upos: 'INTJ'});
      // Tell her thank you: what she is told stands where a clause does.
      Object.assign(t, {head, upos: 'INTJ', deprel: /^(?:ccomp|parataxis)$/.test(deprel) ? deprel : 'discourse', greeting: true, finite});
    }
  }

  // Hang a word below another one. If that one hung below it, the two change places, so that no two words hang from each other.
  function hang(tokens, t, head) {
    for (let up = tokens[head.head - 1]; up; up = tokens[up.head - 1]) if (up === t) {
      Object.assign(head, {head: t.head, deprel: t.deprel});
      break;
    }
    t.head = head.id;
    return t;
  }

  // Be before a word in -ing or a participle: the parser calls some verbs adjectives or nouns (I'm kidding, She is
  // painting houses) and some adjectives verbs (They were gone). Tense, role and slash all follow from the answer.
  function settleBe(tokens, t, dictionary) {
    const kids = v => tokens.filter(d => d.head === v.id);
    const head = tokens[t.head - 1], next = tokens[t.id];
    // Gettin' is getting.
    const form = word(t.form) + (/in$/i.test(t.form) && next?.start === t.end && /^['’]$/.test(next.form) ? 'g' : '');
    const isBe = v => !!v && (be.test(word(v.form)) || clitic.test(word(v.form)) && v.upos !== 'PART');
    if (isBe(t)) return;
    const own = kids(t), aux = own.findLast(v => v.id < t.id && /^(?:aux|cop)/.test(v.deprel) && word(v.form) !== 'like');
    if (isBe(aux)) {
      // Those were made-up mysteries: were belongs to the noun.
      if (t.upos === 'VERB' && t.deprel === 'amod' && head.id > t.id) {
        Object.assign(aux, {head: head.id, deprel: 'cop'});
        return;
      }
      const between = tokens.slice(aux.id, t.id - 1), subject = own.find(v => /^nsubj/.test(v.deprel) && v.start < t.start);
      // That's like flying, Is that why you ran?: this be has a clause of its own.
      if (between.some(v => /^(?:like|why|how|when|where)$/.test(word(v.form)))) {
        const like = between.find(v => word(v.form) === 'like');
        if (like && /ing$/.test(form)) {
          Object.assign(hang(tokens, like, t), {upos: 'SCONJ', deprel: 'mark'});
          aux.deprel = 'cop';
        // Is that why you called? asks what that is.
        } else if (!like && word(tokens[aux.id]?.form ?? '') === 'that') aux.deprel = 'cop';
        return;
      }
      if (/ing$/.test(form)) {
        const described = own.some(v => v.id < t.id && (/^(?:det|amod|compound|nummod|case|nmod)/.test(v.deprel) || v.deprel === 'advmod' && degree.test(word(v.form))));
        // He's annoying me: with an object it is something he does, and so is the train he's missing.
        const object = own.some(v => /^(?:obj|iobj)$/.test(v.deprel)) ||
          next?.head === t.id && next.upos === 'PRON' && /^(?:me|him|her|us|them)$/.test(word(next.form));
        const taken = object || own.some(v => v.deprel === 'compound:prt') || t.deprel === 'acl:relcl' && !!subject && !/^(?:who|that|which)$/.test(word(subject.form));
        const describes = describing.test(form) || describingThings.test(form) && !!subject && isThing(subject) && !isAnimate(subject);
        const verb = t.upos === 'VERB' && (taken || aux.deprel !== 'cop' && !describes) || t.upos === 'ADJ' && object || !described && !describes && doing(form)
          && (/^(?:ADJ|VERB)$/.test(t.upos) || /^(?:NOUN|PRON)$/.test(t.upos) && (aux.deprel === 'aux' || !!subject && isPerson(subject)));
        if (verb) {
          t.upos = 'VERB';
          if (aux.deprel === 'cop') aux.deprel = 'aux';
        } else if (t.upos === 'VERB') t.upos = 'ADJ', aux.deprel = 'cop';
      } else if (t.upos === 'VERB' && !samePast.test(form) && !irregular.test(form) && headword(form, 'verb') === form && !/^[^aeiouy]+ed$/.test(form)) {
        // You're obstinate and I'm Bear, but All we can do is wait: nobody is a bare verb. But I've been PM'd.
        const name = /^[A-Z][a-z]/.test(t.form);
        // Nor does anybody have to be one: You're supposed to be asleep.
        const wished = !subject && aux.deprel === 'cop' && !sameParticiple.test(form) && !dictionary?.roots.get(form)?.some(root => root !== form) && own.some(v => v.deprel === 'mark' && word(v.form) === 'to');
        // All he does is watch TV: is stands by itself. What's he do? has a does in it, He's come home a has.
        if (between.every(v => v.upos === 'ADV') && !(sameParticiple.test(form) && (word(aux.form) === "'s" || aux.deprel === 'aux:pass'))) aux.deprel = 'cop';
        if ((aux.deprel === 'cop' || name) && (wished || subject && isPerson(subject)) && !own.some(v => v.deprel === 'obj')) Object.assign(t, {upos: name ? 'PROPN' : 'ADJ'}), aux.deprel = 'cop';
        // It's still sabotage: a plain verb is nothing that it or that could be.
        else if (aux.deprel === 'cop' && !sameParticiple.test(form) && /^(?:it|this|that)$/.test(word(subject?.form ?? '')) && !own.some(v => /^(?:obj|mark)$/.test(v.deprel))) t.upos = 'NOUN';
      } else if (t.upos === 'VERB') {
        // Nobody goes a person, and the dictionary marks what else be turns into a state: They were gone, I'm done and
        // Are you lost? say how someone is, and so does The job is finished. with nothing behind it.
        // But He's gone home is short for He has gone home. He's gone. is not.
        const clipped = word(aux.form) === "'s", lone = intransitive.test(form), stops = !next || next.upos === 'PUNCT';
        // Another clause, a reason and whoever is told of it say nothing of where to: She's gone but I'm here. He's gone because of you. She's gone, man.
        const apart = v => /^(?:conj|advcl)$/.test(v.deprel) && kids(v).some(d => /^nsubj/.test(d.deprel)) && (v.deprel === 'conj' || kids(v).some(d => d.deprel === 'mark')) ||
          v.deprel === 'conj' && /^(?:NOUN|PROPN)$/.test(v.upos) && !kids(v).some(d => d.deprel === 'cc') || kids(v).some(d => d.deprel === 'case' && word(d.form) === 'because');
        const ends = stops || next.deprel === 'advmod' && next.head === t.id && since.test(word(next.form)) || /^(?:cc|mark|case)$/.test(next.deprel) && apart(tokens[next.head - 1]);
        const absent = form === 'gone' && !!subject && subject.start < aux.start && ends && !own.some(v => /^(?:obl|obj|ccomp|xcomp|advcl|conj)$/.test(v.deprel) && !apart(v));
        // This is how it is done tells how.
        const manner = own.some(v => word(v.form) === 'how') || /:relcl$/.test(t.deprel) && word(head.form) === 'how';
        const felt = t.feels && !lone && form !== 'born' && !own.some(v => v.deprel === 'compound:prt' || v.deprel === 'xcomp' && /^(?:ADJ|NOUN|PROPN)$/.test(v.upos)) && word(next?.form ?? '') !== 'into' && !!subject && isAnimate(subject) && /^(?:am|is|are|was|were|be|'(?:s|m|re))$/.test(word(aux.form)) && !manner && !own.some(v => /^(?:obj|obl:agent)$/.test(v.deprel) || kids(v).some(d => word(d.form) === 'by'));
        const state = felt || (lone ? !clipped || absent : t.state && !manner && !own.some(v => /^(?:obj|obl:agent|ccomp)$/.test(v.deprel) && !(stops && v.id > t.id))
          && (aux.deprel === 'cop' || (!!subject && isPerson(subject) ? stops || !clipped || aux.deprel !== 'aux' : stops && !own.some(v => v.deprel === 'mark' || helps.test(word(v.form))))));
        // Somebody's broken into the lab: nobody is in a state into something.
        if (!state && clipped && !!subject && isAnimate(subject) && word(next?.form ?? '') === 'into' && aux.deprel !== 'aux') aux.deprel = 'aux';
        if (state) t.upos = 'ADJ';
        if (state) aux.deprel = 'cop';
        else if (aux.deprel === 'cop') aux.deprel = lone ? 'aux' : 'aux:pass';
      }
      return;
    }
    // She is painting houses: a person is no house, unless the two words are one (He's living proof).
    if (!/^(?:NOUN|VERB)$/.test(t.upos) || !/^(?:compound|amod)$/.test(t.deprel) || head?.upos !== 'NOUN' || head.id < t.id || !doing(form)
        || dictionary?.heads.get(form)?.has(word(head.form))) return;
    let first = t.id - 2;
    while (tokens[first]?.deprel === 'advmod' && !place.test(word(tokens[first].form))) first--;
    const verb = tokens[first], subject = tokens[first - 1];
    const top = verb?.head === head.id ? head : verb?.id === head.head ? verb : null;
    if (!isBe(verb) || !top || !subject || !isPerson(subject)) return;
    const {head: above, deprel} = top, whole = subject.deprel === 'flat' && tokens[subject.head - 1];
    for (const v of tokens) {
      if (v === t || v === head || v === verb || v.head !== head.id && v.head !== verb.id) continue;
      if (v.head === head.id && (v.id > t.id && v.id < head.id || v.id > head.id && !/^(?:punct|advmod|obl|advcl|parataxis|discourse|vocative)/.test(v.deprel))) continue;
      v.head = t.id;
    }
    Object.assign(t, {upos: 'VERB', head: above, deprel});
    Object.assign(verb, {upos: 'AUX', head: t.id, deprel: 'aux'});
    Object.assign(head, {head: t.id, deprel: 'obj'});
    hang(tokens, whole && ![t, verb, head].includes(whole) ? whole : subject, t).deprel = 'nsubj';
  }

  // The one that was fired is a subject as the one that fired him is, for every rule that asks for one.
  function settleTree(tokens) {
    for (const t of tokens) if (/^[nc]subj:pass$/.test(t.deprel)) t.deprel = t.deprel.slice(0, 5);
    // With a bagful of apples to feed the horses.: the parser can hang everything from the mark at the end.
    const mark = tokens.find(t => !t.head && t.upos === 'PUNCT'), first = mark && tokens.find(t => t.head === mark.id && t.upos !== 'PUNCT');
    if (first) {
      for (const t of tokens) if (t.head === mark.id) t.head = first.id;
      Object.assign(first, {head: 0, deprel: 'root'});
      Object.assign(mark, {head: first.id, deprel: 'punct'});
    }
    // A rule can leave a word hanging from itself, or two from each other. No rule that climbs the tree would ever come out of there.
    for (const t of tokens) {
      let up = tokens[t.head - 1], steps = 0;
      while (up && up !== t && steps++ < tokens.length) up = tokens[up.head - 1];
      const root = up === t && tokens.find(v => !v.head);
      if (up === t) Object.assign(t, root ? {head: root.id} : {head: 0, deprel: 'root'});
    }
  }

  const clock = /^(?:dawn|sunrise|morning|noon|midday|afternoon|sunset|dusk|evening|midnight|spring|summer|autumn|fall|winter|march|may|moment|past|end)$/;

  // Verbs that go somewhere by themselves, those that nothing goes with unless it is their object, and those that work a machine.
  const travels = /^(?:climb|come|crawl|drive|fall|fly|get|go|head|jump|look|move|point|ride|run|slide|step|swim|travel|turn|walk)$/;
  const takesObject = /^(?:bring|carry|give|hand|lay|put|send|take|throw)$/;
  const switches = /^(?:leave|switch|turn)$/, fits = /^(?:break|have|leave|try)$/;
  const becomes = /^(?:end up|grow up|turn out|wind up)$/;
  const direction = /^(?:home|north|south|east|west|left|right|straight|back|away|forward|up|down|over|around|inside|outside|upstairs|downstairs)$/;
  const helps = /^(?:do|does|did|ca|can|could|wo|will|'ll|would|should|shall|may|might|must)$/;
  const preposition = /^(?:about|against|at|by|for|from|in|into|of|on|over|through|upon|with|without)$/;

  // Hidden, worn out: what a verb like seem or get says of its subject with a participle and nothing to do it to.
  const described = (tokens, t) => t.upos === 'VERB' && t.deprel === 'xcomp' && !/in[g'’]?$/i.test(t.form) && headword(t.form, 'verb') !== word(t.form)
    && !tokens.some(v => v.head === t.id && /^(?:nsubj|obj|aux|mark|ccomp|xcomp)/.test(v.deprel) || v.head === t.head && v.deprel === 'obj');

  // His mom's right. I'm telling you, his mom's right. The parser takes what ends a clause behind be for an adverb, and
  // what a comma sets apart for a part of the clause before it.
  function settleState(tokens, t, index) {
    const be = tokens[t.id - 2], next = tokens[t.id], form = word(t.form);
    if (!/^(?:ADJ|ADV)$/.test(t.upos) || !be || !/^(?:am|is|are|was|were|['’](?:s|m|re))$/i.test(be.form) || next && !/^[.,!?;…]/.test(next.form)) return;
    // Find out who you are first: with who before its subject, be lacks nothing.
    if (/^(?:who|what|where)$/.test(word(tokens[be.id - 3]?.form ?? ''))) return;
    const placed = particle.test(form) || place.test(form), adjective = t.upos === 'ADJ' || !placed && index.corrected?.includes(form + '|adj');
    if (!adjective && !placed) return;
    if (adjective) t.upos = 'ADJ';
    let noun = tokens[be.id - 2];
    while (noun?.deprel === 'flat') noun = tokens[noun.head - 1];
    if (t.head === be.id && adjective && /^(?:advmod|discourse)$/.test(t.deprel)) Object.assign(t, {deprel: 'xcomp'}), be.upos = 'AUX';
    if (!/^['’]s$/i.test(be.form) || !/^(?:punct|case|flat)$/.test(be.deprel) || !/^(?:NOUN|PROPN)$/.test(noun?.upos) || noun.head === t.id) return;
    let first = be.id - 1;
    while (tokens[first - 2]?.head === noun.id && tokens[first - 2].upos !== 'PUNCT') first--;
    const comma = tokens[first - 2];
    if (comma && comma.form !== ',') return;
    let verb = comma && tokens[comma.id - 2];
    while (verb && verb.upos !== 'VERB') verb = tokens[verb.head - 1];
    hang(tokens, noun, t).deprel = 'nsubj';
    if (verb && verb.id < noun.id) hang(tokens, t, verb).deprel = 'ccomp';
    else Object.assign(t, {head: 0, deprel: 'root'});
    Object.assign(be, {upos: 'AUX', head: t.id, deprel: 'cop'});
  }

  // He's worried Dad's gonna be mad, I'm glad Mom's here: who does or is something behind an adjective opens a clause.
  // The parser takes the adjective for his or him for its object. But You're good people tells what they are, and the
  // truth is poor people suffer.
  function settleFelt(tokens, t) {
    if (!/^(?:ADJ|VERB)$/.test(t.upos)) return;
    const owns = v => /^['’]s$/i.test(tokens[v.id]?.form ?? '') && tokens[v.id].start === v.end;
    let noun = tokens[t.id], verb = tokens[t.id - 2];
    while (noun && !owns(noun) && noun.head > noun.id && /^(?:det|nmod:poss|amod|compound)$/.test(noun.deprel)) noun = tokens[noun.head - 1];
    if (!/^(?:NOUN|PROPN|PRON)$/.test(noun?.upos)) return;
    while (/^(?:ADV|PART)$/.test(verb?.upos)) verb = tokens[verb.id - 2];
    const isBe = v => !!v && (be.test(word(v.form)) || clitic.test(word(v.form)));
    const pronoun = v => /^(?:i|you|he|she|it|we|they)$/.test(word(v?.form ?? ''));
    let who = tokens[verb?.id - 2];
    // Are you worried?
    if (pronoun(verb) && isBe(who)) [verb, who] = [who, verb];
    if (!isBe(verb)) return;
    const lone = owns(noun), own = tokens[noun.id], head = tokens[noun.head - 1];
    const above = noun.head === t.id && /^(?:i?obj|nsubj|vocative)$/.test(noun.deprel), below = t.deprel === 'amod' && t.head === noun.id && pronoun(who);
    if (!above && !below) return;
    // No owner stands before an article: She's proud Dad's a doctor.
    const does = (/^nsubj/.test(noun.deprel) || lone && noun.deprel === 'nmod:poss' && tokens[own.id]?.upos === 'DET') && head.id > noun.id ? head
      : lone && !/^(?:nmod|compound)/.test(noun.deprel) && tokens.find(v => v.id > own.id && (v.head === noun.id || v.head === t.id) && v.deprel !== 'punct');
    if (!does || tokens.slice(noun.id, does.id - 1).some(v => v.upos === 'PUNCT' && v !== own)) return;
    if (below) {
      const top = does === head ? does : noun;
      Object.assign(t, {head: top.head, deprel: top.deprel});
      for (const v of tokens.slice(0, t.id - 1)) if (v === who || v === verb || v.id > verb.id && v.head === does.id) v.head = t.id;
      Object.assign(who, {upos: 'PRON', deprel: 'nsubj'});
      Object.assign(verb, {upos: 'AUX', deprel: 'cop'});
    }
    Object.assign(does, {head: t.id, deprel: 'ccomp'});
    Object.assign(noun, {head: does.id, deprel: 'nsubj'});
    if (lone) Object.assign(own, {upos: 'AUX', head: does.id, deprel: does.upos === 'VERB' ? 'aux' : 'cop'});
  }

  // Who do you think would win? What did you say his name was? What stands before think or say belongs to the clause
  // behind it: as the subject that the clause lacks, or as what be says of the one it has. What do you want to do? stays.
  function settleAsked(tokens, t) {
    const kids = v => tokens.filter(d => d.head === v.id), verb = tokens[t.head - 1];
    if (!verb || t.id > verb.id || t.deprel !== 'obj' && !(t.deprel === 'nsubj' && kids(verb).some(v => v.deprel === 'nsubj' && v.id > t.id && v.id < verb.id))) return;
    // What he doesn't know won't hurt him asks nothing, and what stands before his verb belongs to it.
    if (word(t.form) === 'what' && t.id === 1 && tokens[t.id]?.head === verb.id && /^nsubj/.test(tokens[t.id].deprel)) return;
    const above = verb.deprel === 'ccomp' && tokens[verb.head - 1]?.id > t.id;
    const clause = kids(verb).find(v => v.deprel === 'ccomp' && v.id > verb.id) || above && verb;
    if (!clause) return;
    const asks = above && clause === verb ? tokens[verb.head - 1] : verb;
    // The parser can hang the subject of that clause on think or on the question word.
    const own = tokens.find(v => v.id > asks.id && v.id < clause.id && /^(?:obj|nsubj)/.test(v.deprel) && [asks.id, t.id, clause.id].includes(v.head) && !/^(?:me|him|her|us|them)$/.test(word(v.form)));
    const lead = kids(clause).filter(v => v.id < clause.id), form = word(clause.form);
    if (own ? !be.test(form) : lead.some(v => /^(?:nsubj|expl)/.test(v.deprel) && v !== t || v.deprel === 'mark') ||
        !(lead.some(v => /^(?:aux|cop)/.test(v.deprel)) || be.test(form) || samePast.test(form) || !/ing$/.test(form) && headword(form, 'verb') !== form)) return;
    if (own) Object.assign(own, {head: clause.id, deprel: 'nsubj'});
    Object.assign(t, {head: clause.id, deprel: own ? 'obj' : 'nsubj'});
  }

  // The man I used to work for tells a habit, and the knife he used to kill her names a tool: where the verb behind to has its
  // own object, or says itself where one gets, it leaves no place for the thing in front. The names she used to call me
  // looks the same, so neither is told. People are no tools, and days pass anyway.
  function employed(tokens, t, isTime) {
    const kids = v => tokens.filter(d => d.head === v.id), to = tokens[t.id];
    const verb = tokens.slice(t.id + 1).find(v => v.upos !== 'ADV');
    const who = kids(t).find(v => /^nsubj/.test(v.deprel) && v.id < t.id);
    if (word(to?.form ?? '') !== 'to' || !verb || !who || /^(?:who|that|which)$/.test(word(who.form))) return false;
    const before = tokens.filter(v => v.id < who.id && (v.head === t.id || v.head === verb.id));
    if (before.some(v => /^(?:where|when|why|how)$/.test(word(v.form)))) return false;
    const asked = before.find(v => /^(?:what|which)(?:ever)?$/.test(word(v.form)) || kids(v).some(d => /^(?:what|which)(?:ever)?$/.test(word(d.form))));
    const front = /^acl/.test(t.deprel) ? tokens[t.head - 1] : asked;
    if (!front || isPerson(front) || isTime(front)) return false;
    // Used to try to open it.
    const verbs = [t, verb];
    for (const v of tokens) if (v.id > verb.id && v.deprel === 'xcomp' && verbs.some(d => d.id === v.head)) verbs.push(v);
    const behind = tokens.filter(v => v.id > verb.id && verbs.some(d => d.id === v.head));
    if (behind.some(v => v.upos === 'ADP' && /^(?:about|at|by|for|from|into|of|to|upon|with|without)$/.test(word(v.form)))) return false;
    return behind.some(v => /^(?:obj|ccomp)$/.test(v.deprel) || v.head === verb.id && travels.test(word(verb.form)) &&
      (particle.test(word(v.form)) || v.deprel === 'obl' && kids(v).some(d => d.deprel === 'case')));
  }

  // An amount of time is what one waits, sleeps or tries. Only these do something to it, or give it to somebody.
  const holdsTime = /^(?:add|allow|allot|book|borrow|buy|celebrate|charge|choose|cost|count|cut|deserve|devote|do|earn|enjoy|extend|fill|find|forget|gain|get|give|grant|hate|have|include|invest|keep|kill|leave|lend|like|lose|love|make|mean|miss|name|need|offer|owe|own|pass|pay|pick|plan|promise|propose|recommend|remember|request|require|reserve|ruin|sacrifice|save|say|schedule|sell|serve|set|share|shave|skip|spare|spend|spoil|steal|suggest|survive|take|total|trade|use|want|waste|win)$/;
  // One more time counts how often, and there is less to do to that.
  const holdsTurn = /^(?:count|enjoy|forget|hate|have|like|love|mean|miss|need|remember|want)$/;
  const givesTime = /^(?:allow|ask|bring|buy|charge|cost|deny|earn|find|get|give|grant|leave|lend|loan|offer|owe|pay|promise|save|sell|show|spare|take|tell|win|wish)$/;
  const amountOf = /^(?:an?|one|another|all|half|every|each|whole|entire|full|single|solid|straight|long|few|couple|several|many|more|next|last|first|second|third|fourth|fifth|final|extra|little)$/;
  function measures(tokens, t, dictionary) {
    const kids = v => tokens.filter(d => d.head === v.id), verb = tokens[t.head - 1], own = kids(t).filter(v => v.upos !== 'PUNCT');
    if (t.deprel !== 'obj' || t.upos !== 'NOUN' || verb?.upos !== 'VERB' || verb.id > t.id || be.test(word(verb.form)) || clitic.test(word(verb.form)) || !t.time && !/^(?:minutes|while|life|lives|times?)$/.test(word(t.form))) return false;
    const before = own.filter(v => v.id < t.id), often = /^(?:this|that|one|another|each|every|next|last|first|second|third|fourth|fifth|final)$/;
    const turn = word(t.form) === 'times' || word(t.form) === 'time' && before.some(v => often.test(word(v.form)));
    // The time of my life, a day without war and a day that nobody forgets are more than an amount.
    if (own.some(v => v.id > t.id && (/^(?:acl|appos|conj)/.test(v.deprel) || v.deprel === 'nmod' && kids(v).some(d => /^(?:of|with|without|like)$/.test(word(d.form))))) || word(tokens[t.id]?.form ?? '') === 'away') return false;
    const amount = before.some(v => v.upos === 'NUM' || amountOf.test(word(v.form)) || turn) &&
      before.every(v => v.upos !== 'ADJ' || amountOf.test(word(v.form)));
    if (!amount) return false;
    const roots = [word(verb.form), headword(verb.form, 'verb'), ...dictionary.roots.get(word(verb.form)) || []];
    const others = kids(verb).filter(v => v !== t && /^i?obj$/.test(v.deprel));
    // What did you throw out this time? I told you a million times.
    if (others.length) return turn && !!before.length || !others.some(v => v.id > verb.id) || !roots.some(root => givesTime.test(root));
    // She'll have to give in one day: this verb takes nothing behind its particle.
    const part = kids(verb).find(v => v.id === verb.id + 1 && particle.test(word(v.form)));
    const listed = part && roots.flatMap(root => dictionary.heads.get(root)?.get(word(part.form)) ?? []).filter(e => e.words.length === 2);
    if (listed?.length && listed.every(e => e.valency === 'no-object')) return true;
    return !roots.some(root => (turn ? holdsTurn : holdsTime).test(root) || /^(?:live|lead)$/.test(root) && /^li(?:fe|ves)$/.test(word(t.form)));
  }

  // Of some words the one that all the others hang below or beside: nothing above it hangs from any of them.
  const topOf = (tokens, group) => group.find(v => {
    let up = tokens[v.head - 1], steps = 0;
    while (up && !group.includes(up) && steps++ < tokens.length) up = tokens[up.head - 1];
    return !up;
  });

  // Tom wait, the ice is thin! Come here kid. Do it for me soldier. Dad won't somebody call? Somebody who is called needs no
  // comma. Behind a place, a time or a pronoun no single person stands without an article, nobody by himself has a plain verb,
  // and one auxiliary has one subject.
  // They made him captain, He's now captain, God help us and Tom come home yet? are no calls.
  const dubs = /^(?:appoint|call|christen|consider|crown|declare|deem|dub|elect|find|have|keep|leave|make|name|nickname|play|proclaim|pronounce|remain|send|stay|think|turn|vote|want)$/;
  const endearing = /^(?:babe|darling|dear|hon|honey|sweetheart|sweetie)$/;
  const moments = /^(?:tonight|today|tomorrow|yesterday|now|again|anymore|later)$/;
  const holds = /^(?:be|believe|care|deserve|feel|hate|have|know|like|love|mean|need|own|say|seem|think|want)$/;
  function settleCalled(tokens, index) {
    const kids = v => tokens.filter(d => d.head === v.id), ends = v => !tokens[v.id] || tokens[v.id].upos === 'PUNCT';
    const alone = t => /^(?:NOUN|PROPN|INTJ)$/.test(t.upos) && !index.forms[word(t.form) + '|noun'] && !/(?:men|people|folks)$/.test(word(t.form)) &&
      (/^\p{Lu}/u.test(t.form) && (t.upos === 'PROPN' || !index.entries[word(t.form) + '|noun']) ? !nlp(t.form).has('(#Place|#Organization|#Date|#Demonym)') && (nlp(t.form).has('#Person') || !/s$/.test(t.form)) : isPerson({...t, upos: 'NOUN', form: word(t.form)}) || isKind(t.form, index, ...index.kinds.family));
    const called = (t, verb) => Object.assign(t, {head: verb.id, deprel: 'vocative'});
    for (const t of tokens) {
      const before = tokens[t.id - 2], lead = tokens[before?.id - 2], said = word(before?.form ?? '');
      if (!lead || t.deprel === 'vocative' && before.head !== t.id || !ends(t) || !alone(t) && !(endearing.test(word(t.form)) && !/^(?:VERB|AUX)$/.test(lead.upos)) || before.deprel === 'expl') continue;
      // Get some sleep tonight Detective.
      const slept = moments.test(said) && before.head === t.id && lead.head === t.id && lead.upos === 'NOUN' ? lead : undefined;
      const main = tokens.slice(0, before.id - 1).findLast(v => /^(?:VERB|AUX)$/.test(v.upos)), root = main && headword(main.form, 'verb');
      const placed = /^(?:here|there)$/.test(said), timed = moments.test(said) && !be.test(root) && !clitic.test(word(main?.form ?? '')) && !/^become$/.test(root);
      const given = /^(?:me|him|it|us|them|you)$/.test(said) && (lead.upos === 'ADP' && lead.deprel !== 'compound:prt' || lead === main && !be.test(root) && !dubs.test(root) && !givesTime.test(root));
      if (!main || !(placed || timed && !dubs.test(root) || given) || !slept && kids(t).some(v => v.id > t.id && v.upos !== 'PUNCT' || /^(?:amod|compound|nummod)$/.test(v.deprel) && v !== before || v.deprel === 'det' && v !== before)) continue;
      if (slept) {
        for (const v of kids(t)) v.head = slept.id;
        Object.assign(slept, {head: t.head, deprel: t.deprel});
        Object.assign(before, {head: main.id, deprel: 'advmod'});
      } else if (before.head === t.id) Object.assign(before, {head: t.head, deprel: placed || timed ? 'advmod' : t.deprel === 'root' ? 'obj' : t.deprel});
      for (const v of kids(t)) v.head = before.id;
      let verb = before, steps = 0;
      while (verb !== main && !/^(?:VERB|AUX)$/.test(verb.upos) && verb.head && steps++ < tokens.length) verb = tokens[verb.head - 1];
      called(t, verb);
      if (before.head && before.deprel === 'iobj' && !kids(tokens[before.head - 1]).some(v => v.deprel === 'obj')) before.deprel = 'obj';
    }
    const t = tokens.find(v => !/^(?:PUNCT|INTJ)$/.test(v.upos)), next = tokens[t?.id], verb = tokens[t?.head - 1];
    if (!t || !next || !alone(t) || /^(?:god|lord|heaven|jesus|christ|allah)$/.test(word(t.form)) || kids(t).some(v => v.id < t.id && v.upos !== 'PUNCT' || /^(?:conj|nmod|acl|appos|case)/.test(v.deprel) && v.id === next.id && v.upos !== 'PRON')) return;
    // Coach I can't feel my leg.
    if (!t.head && /^(?:i|he|she|we|they)$/.test(word(next.form)) && next.head === t.id) {
      const main = kids(t).find(v => v.id > next.id && v.upos !== 'PUNCT' && !kids(v).some(d => /^nsubj/.test(d.deprel)) && (v.upos === 'VERB' || kids(v).some(d => d.deprel === 'cop')));
      if (!main) return;
      for (const v of kids(t)) v.head = main.id;
      Object.assign(main, {head: 0, deprel: 'root'});
      Object.assign(next, {head: main.id, deprel: 'nsubj'});
      called(t, main);
    } else if (verb && /^nsubj/.test(t.deprel)) {
      const plain = /^\p{L}/u.test(verb.form) && headword(verb.form, 'verb') === word(verb.form) && !modal.test(word(verb.form)) && !samePast.test(word(verb.form)) && !holds.test(word(verb.form));
      // Sarah you're bleeding, Dad there's someone here. But Sarah I love names whom.
      const own = kids(verb).filter(v => v !== t), other = own.includes(next) && /^(?:i|you|he|she|it|we|they|there)$/.test(word(next.form)) && /^(?:nsubj|expl)/.test(next.deprel);
      if (other && (next.deprel === 'expl' || be.test(word(verb.form)) || own.some(v => /^(?:cop|obj|xcomp|ccomp)$/.test(v.deprel) || v.deprel === 'aux' && (be.test(word(v.form)) || clitic.test(word(v.form)))) || clitic.test(word(tokens[next.id]?.form ?? '')))) return void called(t, verb);
      const helped = /^(?:AUX|PART)$/.test(next.upos) && kids(verb).find(v => /^nsubj/.test(v.deprel) && v.id > next.id && v.id < verb.id);
      if (helped && !kids(verb).some(v => v.id < verb.id && /^(?:what|who|which|whose)$/.test(word(v.form)))) {
        for (const v of kids(t)) Object.assign(v, {head: verb.id, deprel: v === next ? 'aux' : 'advmod'}, v === next && {upos: 'AUX'});
        called(t, verb);
      } else if (next === verb && !verb.head && verb.upos === 'VERB' && plain && tokens.at(-1).form !== '?' && word(tokens[verb.id]?.form ?? '') !== 'like' && !kids(verb).some(v => /^(?:aux|nsubj)/.test(v.deprel) && v !== t)) called(t, verb);
    }
  }

  // He sleeps with the window open: with opens no clause, whatever is said of the window. With what and with how much are
  // left to the word behind it.
  function settleWith(tokens) {
    const kids = v => tokens.filter(d => d.head === v.id);
    for (const t of tokens) {
      let noun = tokens[t.id];
      if (!/^with(?:out)?$/.test(word(t.form)) || !noun || /^(?:wh|how)/.test(word(noun.form))) continue;
      while (noun.head > noun.id && /^(?:det|nmod:poss|amod|nummod|compound|advmod)/.test(noun.deprel)) noun = tokens[noun.head - 1];
      const state = /^nsubj/.test(noun.deprel) && noun.head > noun.id && tokens[noun.head - 1];
      if (!/^(?:NOUN|PROPN|PRON|NUM)$/.test(noun.upos) || t.head === noun.id && !state || t.deprel !== 'mark' && !(state && t.head === noun.id)) continue;
      const owner = state && kids(state).find(v => /^nsubj/.test(v.deprel) && v.id < t.id);
      if (state && !owner && t.id > 1 && !state.head) continue;
      Object.assign(t, {upos: 'ADP', head: noun.id, deprel: 'case'});
      if (owner) Object.assign(noun, {head: owner.id, deprel: 'nmod'});
      if (!state || owner) continue;
      const {head} = state;
      Object.assign(noun, {head, deprel: head ? 'obl' : 'root'});
      if (state.upos === 'VERB') Object.assign(state, {head: noun.id, deprel: 'acl'});
      else Object.assign(state, {head: head || noun.id, deprel: kids(state).some(v => v.deprel === 'case') ? 'obl' : state.upos === 'ADV' ? 'advmod' : 'xcomp'});
    }
  }

  // Nobody, I guess, told him: with a tense and nobody else to do it, the verb behind the aside has the pronoun before it for
  // its subject. Somebody, I beg you, help! has no tense. Taste that before serving: no -ing makes a clause with that.
  const asides = /^(?:appears?|assume|believe|bet|fear|figure|gather|guess|hear|hope|imagine|know|presume|reckon|say|seems?|suppose|suspect|swear|think)$/;
  function settleAside(tokens, roots) {
    const kids = v => tokens.filter(d => d.head === v.id);
    for (const t of tokens) {
      const form = word(t.form), before = tokens[t.id - 2], [comma, who, say, close] = tokens.slice(t.id, t.id + 4), above = tokens[t.head - 1];
      if (form === 'that' && t.deprel === 'mark' && before?.upos === 'VERB' && /ing$/.test(above?.form) && /^(?:before|after|while|when|without|since|by)$/.test(word(comma?.form ?? '')) && !kids(above).some(v => /^(?:aux|cop|nsubj|expl)/.test(v.deprel))) {
        Object.assign(t, {upos: 'PRON', head: before.id, deprel: 'obj'});
        continue;
      }
      const no = form === 'one' && word(before?.form ?? '') === 'no', lead = no ? tokens[before.id - 2] : before;
      if (!no && !/^(?:i|he|she|we|they|it|(?:some|every|no)(?:one|body|thing))$/.test(form) || lead && !/^(?:PUNCT|CCONJ|INTJ)$/.test(lead.upos)) continue;
      if (comma?.form !== ',' || close?.form !== ',' || !/^(?:i|we|it)$/.test(word(who.form)) || !asides.test(word(say.form))) continue;
      const first = tokens.slice(close.id).find(v => v.upos !== 'ADV'), helped = first && /^(?:aux|cop)/.test(first.deprel) && first.head > first.id;
      const verb = helped ? tokens[first.head - 1] : first, done = word(first?.form ?? '');
      if (!first || !helped && (first.upos !== 'VERB' && first.upos !== 'AUX' || !be.test(done) && !have.test(done) && !inflects(done, roots) && !(/[^s]s$/.test(done) && headword(done, 'verb') !== done)) || kids(verb).some(v => /^(?:nsubj|expl)/.test(v.deprel))) continue;
      const {head, deprel} = topOf(tokens, [t, say, verb]);
      for (const v of tokens) if (v !== say && v !== verb && (v.head === t.id && v.deprel !== 'det' || v.head === say.id && (v.id < t.id || v.id > close.id))) v.head = verb.id;
      Object.assign(verb, {head, deprel: head ? deprel : 'root'});
      Object.assign(say, {head: verb.id, deprel: 'parataxis'});
      Object.assign(t, {head: verb.id, deprel: 'nsubj'});
    }
  }

  // Nobody's on guard, When everyone's at lunch: what a preposition opens belongs to nobody, so at the head of a clause this 's is be.
  // We met at Peter's in June and Peter's from last year broke name what is his.
  function settleBeing(tokens) {
    const kids = v => tokens.filter(d => d.head === v.id);
    for (const t of tokens) {
      const host = tokens[t.id - 2], at = tokens[t.id], said = tokens[at?.head - 1];
      if (!/^['’]s$/i.test(t.form) || host?.end !== t.start || at?.deprel !== 'case' || at.upos !== 'ADP' || word(at.form) === 'of' || !(said?.id > at.id)) continue;
      const noun = host.deprel === 'flat' ? tokens[host.head - 1] : host, owned = noun.deprel === 'nmod:poss' && noun.head === said.id;
      let first = noun.id;
      while (tokens[first - 2]?.head === noun.id && /^(?:det|nmod:poss|amod|compound|nummod)$/.test(tokens[first - 2].deprel)) first--;
      const lead = tokens[first - 2], group = [noun, t, said];
      if (/^(?:nsubj|expl)/.test(noun.deprel) || !/^(?:NOUN|PROPN|PRON)$/.test(noun.upos) || !owned && (lead && lead.upos !== 'PUNCT' && !goesOn.test(word(lead.form)) || !group.includes(tokens[said.head - 1]))) continue;
      const end = tokens.find(v => v.id > said.id && v.upos === 'PUNCT')?.id ?? tokens.length;
      if (tokens.slice(said.id, end - 1).some(v => /^(?:VERB|AUX)$/.test(v.upos) && !/^(?:acl|xcomp|advcl)/.test(v.deprel) && !kids(v).some(d => d.deprel === 'mark'))) continue;
      const {head, deprel} = topOf(tokens, group);
      for (const v of tokens) if (!group.includes(v) && (v.head === t.id || v.head === noun.id && (v.id > t.id || v.id < first))) v.head = said.id;
      Object.assign(said, {head, deprel: deprel === 'obj' ? 'ccomp' : deprel === 'appos' ? 'parataxis' : deprel});
      Object.assign(noun, {head: said.id, deprel: 'nsubj'});
      Object.assign(t, {upos: 'AUX', head: said.id, deprel: 'cop'});
    }
  }

  // What no English sentence has: make as an auxiliary, a modal behind an article, anyone as an article, an auxiliary behind its verb.
  // The parser says so all the same, and only one other reading is left each time.
  const indefinite = /^(?:any|some|every|no)(?:one|body|thing)$/;
  function settleNever(tokens, index) {
    const kids = v => tokens.filter(d => d.head === v.id), known = (form, pos) => !!index.entries[form + '|' + pos] || !!index.forms[form + '|' + pos];
    const opens = v => !tokens[v.id - 2] || /^(?:PUNCT|CCONJ|INTJ)$/.test(tokens[v.id - 2].upos), ends = v => !tokens[v.id] || tokens[v.id].upos === 'PUNCT';
    const asks = tokens.at(-1)?.form === '?', none = {id:0, form:'', deprel:''};
    for (const t of tokens) {
      const form = word(t.form), before = tokens[t.id - 2], next = tokens[t.id], head = tokens[t.head - 1] ?? none, said = word(before?.form ?? '');
      // What made you change your mind?
      if (/^ma(?:kes?|de|king)$/.test(form)) {
        const who = t.deprel === 'aux' && head.id > t.id && kids(head).find(v => /^(?:nsubj|i?obj$)/.test(v.deprel) && v.id > t.id && v.id < head.id);
        if (who && !/^(?:i|he|she|we|they)$/.test(word(who.form))) {
          Object.assign(t, {upos: 'VERB', head: head.head, deprel: head.deprel});
          for (const v of kids(head)) if (v.id < t.id) v.head = t.id;
          Object.assign(who, {head: t.id, deprel: 'obj'});
          Object.assign(head, {head: t.id, deprel: 'xcomp'});
        }
        const whom = /^(?:what|who)$/.test(said) && kids(t).find(v => v.deprel === 'nsubj' && v.id > t.id);
        if (whom && kids(t).some(v => v.deprel === 'xcomp' && v.id > whom.id)) whom.deprel = 'obj';
        if (/^(?:what|who)$/.test(said) && !kids(t).some(v => /^(?:nsubj$|expl)/.test(v.deprel) && v !== before) && [t.id, ...kids(t).filter(v => v.deprel === 'xcomp').map(v => v.id)].includes(before.head)) Object.assign(before, {head: t.id, deprel: 'nsubj'});
      }
      // What a long day it was!: what belongs to the day, and so do its verb and who that is said of.
      if (form === 'what' && /^det/.test(t.deprel) && /^an?$/.test(word(next?.form ?? '')) && head.id > t.id) {
        for (const v of kids(t)) v.head = head.id;
        const is = kids(head).find(v => v.deprel === 'cop' && v.id > head.id), root = tokens.find(v => !v.head);
        for (const v of is ? kids(is) : []) v.head = head.id;
        if (is && /^nsubj/.test(head.deprel) && root !== head) Object.assign(head, {head: 0, deprel: 'root'}), Object.assign(root, {head: head.id, deprel: 'advcl'});
      }
      // So the will didn't include me? But His will be done.
      if (/^(?:will|can|might|must)$/.test(t.form) && t.upos === 'AUX' && /^(?:the|an?|my|your|our|their)$/.test(said) && before.upos !== 'PROPN' && (form === 'will' || next?.upos !== 'VERB')) {
        Object.assign(before, {head: t.id, deprel: /^(?:the|an?)$/.test(said) ? 'det' : 'nmod:poss'});
        Object.assign(t, {upos: 'NOUN'}, /^aux/.test(t.deprel) && {deprel: 'nsubj'});
      }
      // Didn't anyone offer?
      if (indefinite.test(form) && head.upos === 'VERB' && head.id > t.id && /^(?:det|i?obj|nmod|amod|compound)$/.test(t.deprel) && /^(?:AUX|PART)$/.test(before?.upos) && !kids(head).some(v => /^nsubj/.test(v.deprel))) {
        const aux = tokens[head.head - 1];
        t.deprel = 'nsubj';
        if (aux?.upos === 'AUX' && aux.id < t.id && head.deprel === 'xcomp') {
          Object.assign(head, {head: aux.head, deprel: aux.deprel});
          for (const v of kids(aux)) v.head = head.id;
          Object.assign(aux, {head: head.id, deprel: 'aux'});
        }
      }
      // Hasn't anyone seen him?
      const seen = indefinite.test(form) && asks && head.upos === 'AUX' && head.id < t.id && (opens(head) || /^(?:why|how|when|where)$/.test(word(tokens[head.id - 2].form))) && (before === head || before.head === head.id) && tokens.slice(t.id).find(v => v.upos !== 'ADV');
      if (seen?.upos === 'VERB' && seen.head === t.id && !/ing$/.test(seen.form)) {
        for (const v of kids(head)) v.head = seen.id;
        Object.assign(seen, {head: head.head, deprel: head.deprel});
        Object.assign(head, {head: seen.id, deprel: 'aux'});
        t.deprel = 'nsubj';
      }
      // Is that blackmail? But Is that man here?
      if (/^(?:this|that|these|those)$/.test(form) && t.deprel === 'det' && asks && head.id > t.id && be.test(said) && before.head === head.id && opens(before) && head.id === tokens.length - 1 && !kids(head).some(v => /^nsubj/.test(v.deprel))) Object.assign(t, {upos: 'PRON', deprel: 'nsubj'});
      // Is the duke your brother?
      if (t.deprel === 'nsubj' && head.id < t.id && asks && t.id === tokens.length - 1 && /^(?:NOUN|PROPN)$/.test(t.upos) && /^(?:NOUN|PROPN)$/.test(head.upos) &&
          kids(t).every(v => v.upos === 'PUNCT' || v.id < t.id && /^(?:det|nmod:poss|amod|compound)$/.test(v.deprel)) && !tokens.slice(head.id, t.id).some(v => v.upos === 'PUNCT')) {
        const above = tokens[head.head - 1], is = kids(head).find(v => v.deprel === 'cop' && opens(v));
        if (head.deprel === 'nsubj' && be.test(word(above?.form ?? '')) && above.id < head.id) Object.assign(t, {head: above.id, deprel: 'obj'});
        else if (is && !head.head) {
          Object.assign(t, {head: 0, deprel: 'root'});
          for (const v of kids(head)) if (v.id > t.id || v.id < head.id && !/^(?:det|nmod:poss|amod|compound|nummod)$/.test(v.deprel)) v.head = t.id;
          Object.assign(head, {head: t.id, deprel: 'nsubj'});
        }
      }
      // This is all we got left. But All she got left with was debt.
      if (form === 'left' && said === 'got' && t.upos === 'VERB' && t.deprel === 'acl:relcl' && head.id < before.id - 1 && /^(?:all|everything|anything|nothing)$/.test(word(head.form)) && (ends(t) || /^in the world$/.test(tokens.slice(t.id, t.id + 3).map(v => word(v.form)).join(' ')))) {
        for (const v of kids(t)) v.head = before.id;
        Object.assign(before, {upos: 'VERB', head: head.id, deprel: 'acl:relcl'});
        Object.assign(t, {head: before.id, deprel: 'xcomp'});
      }
      // He was kind to Sita. I'd love to hit Mark. But Just Google it.
      if (t.upos === 'VERB' && /^\p{Lu}\p{Ll}+$/u.test(t.form) && before && before.upos !== 'PUNCT' && !/^\p{Lu}\p{Ll}/u.test(before.form) && !kids(t).some(v => /^(?:aux|nsubj|obj)/.test(v.deprel)) && (nlp(t.form).has('#Person') || !known(form, 'verb') && !index.verbs?.has(headword(form, 'verb')) && nlp(t.form).has('#ProperNoun'))) {
        t.upos = 'PROPN';
        if (said === 'to' && before.head === t.id) Object.assign(before, {upos: 'ADP', deprel: 'case'}), t.deprel = 'obl';
        else if (before.id === t.head && before.upos === 'VERB' && /^[xc]comp$/.test(t.deprel)) t.deprel = 'obj';
        // To hit Mark myself.
        const self = t.deprel === 'obj' && /sel(?:f|ves)$/.test(word(next?.form ?? '')) && next.head === t.head && next.deprel === 'obj' && !givesTime.test(headword(before.form, 'verb')) && next;
        if (self) self.deprel = 'obl:unmarked';
      }
      // To the escape pods: nothing between an article and its noun is the verb.
      if (t.upos === 'VERB' && t.deprel === 'compound' && head.id > t.id && /^(?:NOUN|PROPN)$/.test(head.upos) && !/(?:ing|ed)$/.test(form) && kids(head).some(v => v.id < t.id && /^(?:det|nmod:poss)$/.test(v.deprel))) t.upos = 'NOUN';
      // Nothing but washed money.
      const but = t.upos === 'VERB' && said === 'but' && /^(?:nothing|anything)$/.test(word(tokens[before.id - 2]?.form ?? '')) && headword(form, 'verb') !== form && !/(?:ing|s)$/.test(form) && tokens.slice(t.id).find(v => /^(?:NOUN|PROPN|PUNCT)$/.test(v.upos));
      if (but && but.upos !== 'PUNCT' && [t.id, before.id - 1].includes(but.head) && before.head === t.id && kids(but).every(v => v.id > t.id && !/^(?:det|nmod:poss|punct)$/.test(v.deprel))) {
        for (const v of kids(t)) if (v !== but) v.head = but.id;
        Object.assign(before, {upos: 'ADP', deprel: 'case'});
        Object.assign(but, {head: before.id - 1, deprel: 'nmod'});
        Object.assign(t, {upos: 'ADJ', head: but.id, deprel: 'amod'});
      }
      // Isn't Walter sweet?, I found the count charming.
      if (t.upos === 'PROPN' && /^\p{Ll}/u.test(t.form) && index.entries[form + '|adj'] && ends(t) && !kids(t).some(v => v.upos !== 'PUNCT')) {
        const is = t.deprel === 'flat' && head.deprel === 'nsubj' && head.id < t.id && tokens[head.head - 1];
        if (is && be.test(word(is.form)) && is.id < head.id && asks && !index.entries[word(head.form) + '|noun'] && !kids(is).some(v => v !== head && !/^(?:PUNCT|PART|INTJ|CCONJ)$/.test(v.upos))) {
          Object.assign(t, {upos: 'ADJ', head: is.head, deprel: is.deprel});
          for (const v of kids(is)) v.head = t.id;
          Object.assign(is, {upos: 'AUX', head: t.id, deprel: 'cop'});
        } else if (t.deprel === 'obj' && before.deprel === 'obj' && before.head === t.head && !index.entries[form + '|noun']) Object.assign(t, {upos: 'ADJ', deprel: 'xcomp'});
      }
      // Everyone found the duke insufferable.
      if (t.upos === 'ADJ' && t.deprel === 'xcomp' && before?.deprel === 'compound' && before.head === t.id && isPerson(before) && /^(?:consider|deem|drive|find|leave|make|set|think)$/.test(headword(head.form, 'verb')) && !kids(head).some(v => v.deprel === 'obj')) {
        for (const v of kids(t)) if (v.id < before.id) v.head = before.id;
        Object.assign(before, {head: head.id, deprel: 'obj'});
      }
      // We thought the bishop insane.
      const whom = t.upos === 'ADJ' && /^[xc]comp$/.test(t.deprel) && /^(?:consider|deem|find|think)$/.test(headword(head.form, 'verb')) && !kids(t).some(v => /^(?:cop|aux|mark)/.test(v.deprel)) && kids(t).find(v => /^nsubj/.test(v.deprel) && v.id > head.id && v.id < t.id);
      if (whom) Object.assign(whom, {head: head.id, deprel: 'obj'}), t.deprel = 'xcomp';
      // We can't leave with the baby asleep.
      if (t.upos === 'NOUN' && t.deprel === 'advcl' && t.head && head.id < t.id && index.entries[form + '|adj'] && !known(form, 'noun') && !known(form, 'verb') && !kids(t).some(v => v.upos !== 'PUNCT')) Object.assign(t, {upos: 'ADJ', deprel: 'xcomp'});
      // Did he ask for rent up front?: no clause goes without a verb.
      if (t.deprel === 'mark' && /^(?:about|at|by|for|from|in|into|of|on|with|without)$/.test(form) && head.id > t.id && /^(?:NOUN|PROPN|PRON)$/.test(head.upos) && !kids(head).some(v => /^(?:nsubj|expl|aux|cop|csubj|mark)/.test(v.deprel) && v !== t)) {
        // He walked in without knocking.
        if (/ing$/.test(head.form) && index.entries[headword(head.form, 'verb') + '|verb']) head.upos = 'VERB';
        else Object.assign(t, {upos: 'ADP', deprel: 'case'}), head.deprel = head.deprel === 'advcl' ? 'obl' : head.deprel;
      }
      // Does the kid next to you talk?: what a preposition opens does nothing.
      const opened = /^nsubj/.test(t.deprel) && kids(t).find(v => v.deprel === 'case' && v.upos === 'ADP' && v.id < t.id), doer = opened && kids(head).find(v => /^nsubj/.test(v.deprel) && v.id < opened.id);
      if (doer) {
        if (word(tokens[opened.id - 2].form) === 'next') tokens[opened.id - 2].head = t.id;
        Object.assign(t, {head: doer.id, deprel: 'nmod'});
      }
      // Uncle Pete snores.: no name goes on in small letters.
      if (t.upos === 'PROPN' && t.deprel === 'flat' && /^\p{Ll}/u.test(t.form) && !head.head && before === head && /[^s]s$/.test(form) && index.entries[headword(form, 'verb') + '|verb'] && !kids(t).length) {
        for (const v of kids(head)) if (v.id > t.id) v.head = t.id;
        Object.assign(t, {upos: 'VERB', head: 0, deprel: 'root'});
        Object.assign(head, {head: t.id, deprel: 'nsubj'});
      }
      // My uncle snores too. But You guys cops?
      const who = (t.upos === 'NOUN' || t.upos === 'PROPN' && /^\p{Ll}/u.test(t.form)) && !t.head && /[^s]s$/.test(form) && index.entries[headword(form, 'verb') + '|verb'] && kids(t).find(v => (/^nsubj/.test(v.deprel) || t.upos === 'PROPN' && v === before && /^(?:compound|nmod)/.test(v.deprel)) && v.id < t.id);
      if (who && /^(?:NOUN|PROPN|PRON)$/.test(who.upos) && !/^(?:i|you|we|they|these|those|every(?:one|body))$/.test(word(who.form)) && !nlp(who.form).has('#Plural') && !kids(who).some(v => v.deprel === 'conj') && !kids(t).some(v => v !== who && /^(?:aux|cop|det|amod|compound|nmod|nummod|case)/.test(v.deprel))) t.upos = 'VERB', who.deprel = 'nsubj';
      // Do you think it won't? But Stop it will you!
      const not = /^(?:n't|not)$/.test(word(next?.form ?? '')) ? next : undefined;
      if (t.upos === 'AUX' && (helps.test(form) || be.test(form)) && head.id < t.id && head.upos === 'VERB' && /^(?:aux|cop|ccomp)$/.test(t.deprel) && /^(?:obj|ccomp)$/.test(before.deprel) && /^(?:PRON|NOUN|PROPN)$/.test(before.upos) && before.head === head.id && ends(not ?? t)) {
        Object.assign(before, {head: t.id, deprel: 'nsubj'});
        if (not) not.head = t.id;
        t.deprel = 'ccomp';
      }
      // He asked for gold up front.
      const within = t.upos === 'NOUN' && /^(?:compound|amod)$/.test(t.deprel) && head.id > t.id && kids(head).find(v => v.deprel === 'case' && v.id > t.id && !/^['’]/.test(v.form));
      if (within && !tokens.slice(t.id, head.id).some(v => v.form === '-')) {
        Object.assign(t, {head: head.head, deprel: head.deprel});
        for (const v of kids(head)) if (v.id < within.id) v.head = t.id;
        Object.assign(head, {head: t.id, deprel: 'nmod'});
      }
    }
  }

  // You fool, the door was open! Come here, you little thief. You cowards ran away.: a noun beside you says who you are.
  // Nobody but he and she has a verb in -s, and what the dictionary has only as a noun is no verb either. You run, I walk.
  // These are both, but as verbs they ask for somebody. Behind a command you need no comma to be called something, Get away from me
  // you creep!, unless the command asks for a clause: Trust me you win.
  const insults = /^(?:baby|bully|butcher|clown|creep|fool|freak|goof|jerk|rat|tease)$/;
  const asksClause = /^(?:believe|bet|call|feel|guess|hear|hope|imagine|know|make|mean|promise|remember|say|see|show|suppose|swear|tell|think|trust|wish)$/;
  function settleYou(tokens, index) {
    const kids = v => tokens.filter(d => d.head === v.id);
    for (const you of tokens) {
      let noun = tokens[you.id];
      if (word(you.form) !== 'you' || !noun) continue;
      while ((noun.upos === 'ADJ' || noun.deprel === 'amod') && /^(?:ADJ|NOUN|VERB|PROPN)$/.test(tokens[noun.id]?.upos)) noun = tokens[noun.id];
      const form = word(noun.form), before = tokens[you.id - 2], next = tokens[noun.id], described = noun.id > you.id + 1;
      const known = pos => !!index.entries[form + '|' + pos] || !!index.forms[form + '|' + pos], many = /^(?:people|folks|men|women|children|lot)$/.test(form) || !!index.forms[form + '|noun'] && /s$/.test(form);
      if (!/^(?:NOUN|VERB|PROPN)$/.test(noun.upos) && !(noun.upos === 'ADJ' && known('noun') && !known('adj')) || noun.upos === 'PROPN' && /^\p{Lu}/u.test(noun.form) || noun.upos === 'VERB' && (/ing$/.test(form) || /(?:ed|in)$/.test(form) && !known('noun')) || !known('noun') && (known('verb') || known('adj') || known('adv'))) continue;
      const opens = !before || /^(?:PUNCT|INTJ|CCONJ)$/.test(before.upos), ends = !next || next.upos === 'PUNCT';
      const main = !opens && ends && !/^(?:wh|how)/.test(word(before.form)) && !(before.head === noun.id && before.deprel === 'obj' && known('verb')) && !/^(?:VERB|AUX|ADP|SCONJ|DET|PART)$/.test(before.deprel === 'compound:prt' || before.deprel === 'case' && before.head > you.id ? '' : before.upos) && tokens.slice(0, you.id - 1).find(v => /^(?:VERB|AUX)$/.test(v.upos));
      const ordered = main && headword(main.form, 'verb') === word(main.form) && !asksClause.test(word(main.form)) && !kids(main).some(v => /^(?:nsubj|expl|mark)/.test(v.deprel) && v.id < main.id);
      const behind = main && !tokens.slice(0, you.id - 1).some(v => v.deprel === 'mark' && v.upos === 'SCONJ') && (many || !known('verb') || described && noun.upos === 'NOUN' || insults.test(form) && before.upos !== 'NOUN' || (ordered || tokens[noun.id]?.form === '!') && (insults.test(form) || isPerson({...noun, upos: 'NOUN'})));
      const called = behind || opens && ends && before?.upos !== 'CCONJ' && (described && noun.upos !== 'VERB' || many || !known('verb') || insults.test(form));
      const joined = !ends && many && noun.upos === 'NOUN' && /^nsubj|^(?:det|nmod)/.test(you.deprel) && (you.head === noun.id || you.head === noun.head);
      if (!called && !joined) continue;
      const run = tokens.slice(you.id - 1, noun.id);
      if (joined) {
        for (const v of run) if (v !== noun && !run.includes(tokens[v.head - 1])) v.head = noun.id;
        Object.assign(you, {head: noun.id, deprel: 'det'});
        continue;
      }
      const top = topOf(tokens, run) ?? noun, {head, deprel} = top;
      const rest = tokens.filter(v => !run.includes(v) && run.includes(tokens[v.head - 1]));
      let above = tokens[head - 1], steps = 0;
      while (behind && above && !/^(?:VERB|AUX)$/.test(above.upos) && above.head && steps++ < tokens.length) above = tokens[above.head - 1];
      const clause = above ?? rest.find(v => v.upos !== 'PUNCT' && v.upos !== 'INTJ' && (behind || v.id > noun.id));
      if (!above && clause) Object.assign(clause, {head: 0, deprel: 'root'});
      for (const v of rest) if (v !== clause && clause) Object.assign(v, {head: clause.id}, v === before && v.deprel === 'case' && {deprel: 'compound:prt'});
      for (const v of behind && clause ? kids(clause) : []) if (v.deprel === 'iobj' && !kids(clause).some(d => d.deprel === 'obj' && !run.includes(d))) v.deprel = 'obj';
      Object.assign(noun, {upos: 'NOUN'}, clause ? {head: clause.id, deprel: 'vocative'} : {head, deprel});
      for (const v of run) if (v !== noun) Object.assign(v, {head: noun.id, deprel: v === you ? 'det' : 'amod'});
    }
  }

  // We'll page Dr. Hines, It'd clot too fast, He could've cast a spell, Will the paint crack?: what a modal helps is a verb. The
  // parser takes a rare one for a noun or a name, and the noun behind it for the head of both.
  const modals = /^(?:'ll|'d|will|wo|would|can|ca|could|shall|sha|should|may|might|must)$/;
  function settleHelped(tokens, index) {
    const kids = v => tokens.filter(d => d.head === v.id);
    for (const aux of tokens) {
      const form = word(aux.form);
      if (!modals.test(form) || !/^['’]/.test(aux.form) && aux.upos !== 'AUX') continue;
      const nominal = v => /^(?:NOUN|PROPN|PRON|DET)$/.test(v?.upos) || /^(?:Will|May)$/.test(v?.form);
      const subject = tokens.slice(0, aux.id - 1).findLast(v => v.upos !== 'ADV');
      if (!nominal(subject) || /^(?:what|which|how|whose)$/.test(word(subject.form))) continue;
      let at = aux.id;
      const skip = () => { while (tokens[at] && (/^(?:n't|not|better|rather)$/.test(word(tokens[at].form)) || tokens[at].upos === 'ADV')) at++; };
      skip();
      const have = /^(?:have|'ve)$/.test(word(tokens[at]?.form ?? '')) ? tokens[at++] : undefined;
      if (have) skip();
      const t = tokens[at], said = word(t?.form ?? '');
      if (!t || !/^\p{Ll}/u.test(t.form)) continue;
      const listed = have ? index.forms[said + '|verb'] && !/ing$/.test(said) || samePast.test(said) : index.entries[said + '|verb'] && !index.forms[said + '|noun'] ||
        // It'd curdle, You'd better scram: nor does the dictionary know these as anything else.
        !['noun', 'adj', 'adv', 'prep'].some(pos => index.entries[said + '|' + pos]) && !index.forms[said + '|noun'] && !/ing$/.test(said);
      const hidden = have && t.upos === 'VERB' && /^(?:amod|compound)$/.test(t.deprel) && t.head > t.id;
      if (!listed || !hidden && !(/^(?:NOUN|PROPN|ADJ)$/.test(t.upos) || t.upos === 'ADP' && !index.entries[said + '|prep'] && !index.entries[said + '|adv']) || tokens.some(v => v.head === t.id && v.id < t.id && /^(?:det|case|nmod:poss)$/.test(v.deprel))) continue;
      const between = tokens.slice(aux.id, t.id - 1), own = [subject, aux, ...between, t];
      // The noun that took the verb for a part of itself is what is done to.
      const under = t.head > t.id && /^(?:amod|compound|case|flat|nmod)/.test(t.deprel) && tokens[t.head - 1];
      const object = under || tokens.find(v => v.id > t.id && /^(?:NOUN|PROPN|PRON)$/.test(v.upos) && own.includes(tokens[v.head - 1]) && /^(?:appos|flat|obj|nsubj|dep|nmod:unmarked)$/.test(v.deprel) &&
        tokens.slice(t.id, v.id - 1).every(d => d.head === v.id && d.upos !== 'PUNCT'));
      const group = object ? [...own, object] : own, top = topOf(tokens, group) ?? t;
      const {head, deprel} = top;
      for (const v of tokens) {
        const up = tokens[v.head - 1];
        if (group.includes(v) || !group.includes(up)) continue;
        // The words of the subject and of the object stay there.
        if (up === subject && v.id < aux.id || up === object && v.id > t.id && (v.id < object.id || /^(?:flat|nmod|acl|appos|compound)/.test(v.deprel))) continue;
        v.head = t.id;
      }
      for (const v of between) Object.assign(v, {head: t.id, deprel: v === have ? 'aux' : 'advmod'});
      Object.assign(aux, {upos: 'AUX', head: t.id, deprel: 'aux'});
      if (have) have.upos = 'AUX';
      Object.assign(subject, {head: t.id, deprel: 'nsubj'});
      if (object) Object.assign(object, {head: t.id, deprel: 'obj'});
      Object.assign(t, {upos: 'VERB', head, deprel: /^nsubj/.test(deprel) ? 'root' : deprel});
    }
    // We could swim, hike, fish: in a row behind a modal each word that can be a verb is one. The parser takes some for things.
    for (const lead of tokens) {
      const row = kids(lead).filter(v => v.id > lead.id && v.deprel === 'conj');
      if (lead.upos === 'VERB' && row.length > 1 && kids(lead).some(v => modals.test(word(v.form)) && v.deprel === 'aux') && !kids(lead).some(v => v.deprel === 'obj') &&
          row.every(v => headword(v.form, 'verb') === word(v.form) && index.entries[word(v.form) + '|verb'] && !kids(v).some(d => !/^(?:cc|punct)$/.test(d.deprel)))) for (const v of row) v.upos = 'VERB';
    }
    // Can the guy in the back dance?, Does the woman in room nine smoke?: what the subject does stands last, and the place belongs to her.
    const last = tokens.findLast(v => v.upos !== 'PUNCT'), doer = last && kids(last).find(v => v.deprel === 'nsubj'), help = doer && kids(last).find(v => v.deprel === 'aux' && v.id < doer.id);
    if (tokens.at(-1)?.form === '?' && last?.upos === 'NOUN' && help && helps.test(word(help.form)) && index.entries[word(last.form) + '|verb'] && !tokens.some(v => v.upos === 'VERB')) {
      const inner = kids(last).filter(v => v.id > doer.id && v.id < last.id), near = tokens[last.id - 2], host = tokens[near.id - 2];
      if (inner.includes(near) && inner.some(v => v.deprel === 'case')) {
        for (const v of inner) v.head = near.id;
        Object.assign(near, {upos: 'NOUN', head: doer.id, deprel: 'nmod'});
      } else if (near.upos === 'NUM' && inner.includes(near) && /^(?:NOUN|PROPN)$/.test(host.upos)) Object.assign(near, {head: host.id, deprel: 'flat'});
      if (!kids(last).some(v => v.id > doer.id && v.id < last.id && v.upos !== 'ADV')) last.upos = 'VERB';
    }
    // With no verb in it at all, a question has one in its last noun.
    const [aux, verb] = [tokens.find(v => !/^(?:INTJ|PUNCT|ADV|CCONJ)$/.test(v.upos)), tokens.findLast(v => v.upos !== 'PUNCT')], who = tokens[verb?.id - 2];
    if (tokens.at(-1)?.form === '?' && aux?.upos === 'AUX' && (modals.test(word(aux.form)) || support.test(word(aux.form))) && verb.upos === 'NOUN' && index.entries[word(verb.form) + '|verb'] &&
        (who?.deprel === 'compound' || who?.deprel === 'amod' && who.upos === 'NOUN') && who.head === verb.id && who.id > aux.id && !tokens.some(v => v.upos === 'VERB' || v.upos === 'AUX' && v !== aux)) {
      // Did the girl with the broken arm dance?
      const at = [...kids(verb), ...kids(who)].find(v => v.deprel === 'case' && v.id > aux.id && v.id < who.id), noun = at && tokens[at.id - 2];
      const owner = /^(?:NOUN|PROPN|PRON)$/.test(noun?.upos) ? noun : undefined;
      for (const v of kids(verb)) if (v.id > (owner?.id ?? aux.id) && v.id < who.id) v.head = who.id;
      if (owner) {
        const top = [aux, owner, verb].find(v => !v.head) ?? verb;
        for (const v of tokens) if (![aux, owner, verb, who].includes(v) && [aux.id, ...v.upos === 'PUNCT' ? [owner.id] : []].includes(v.head)) v.head = verb.id;
        for (const v of kids(verb)) if (v !== owner && v !== who && v.id > aux.id && v.id < owner.id) v.head = owner.id;
        Object.assign(verb, {head: top.head, deprel: top.deprel});
        Object.assign(owner, {head: verb.id, deprel: 'nsubj'});
      }
      Object.assign(who, owner ? {head: owner.id, deprel: 'nmod'} : {deprel: 'nsubj'});
      verb.upos = 'VERB';
      Object.assign(aux, {head: verb.id, deprel: 'aux'});
    }
  }

  // She did nothing but complain, There's nothing to do but wait, I can't help but laugh: behind but stands what else one does or
  // can do, and it has no tense. The parser takes it for a verb that is joined to the first one, or for a noun. But It did nothing
  // but harm names one.
  function settleBut(tokens, index) {
    const kids = v => tokens.filter(d => d.head === v.id);
    for (const but of tokens) {
      const t = word(but.form) === 'but' && tokens.slice(but.id).find(v => v.upos !== 'ADV'), form = word(t?.form ?? '');
      if (!t || !/^(?:VERB|NOUN)$/.test(t.upos) || !index.entries[form + '|verb'] || headword(form, 'verb') !== form || tokens[but.id - 2]?.form === ',' ||
          kids(t).some(v => v !== but && v.id < t.id && v.upos !== 'ADV')) continue;
      const main = tokens.slice(0, but.id - 1).findLast(v => /^(?:VERB|AUX)$/.test(v.upos)), verb = word(main?.form ?? '');
      const denied = main && [main, ...kids(main)].some(v => /^(?:ca|can|could)$/.test(word(v.form))) && kids(main).some(v => /^(?:n't|not)$/.test(word(v.form)));
      if (!(denied && (verb === 'help' || main.upos === 'AUX' && tokens[but.id - 2].upos === 'PART'))) {
        if (!/^(?:do|does|did|done|doing)$/.test(verb)) continue;
        const which = /^(?:nothing|anything|everything|little|what|thing|else)$/;
        let up = main, steps = 0;
        while (up && ![up, ...kids(up).filter(v => v.deprel === 'obj')].some(v => which.test(word(v.form))) && steps++ < tokens.length) up = /^(?:acl|advcl|amod|xcomp)/.test(up.deprel) ? tokens[up.head - 1] : undefined;
        if (!up) continue;
      }
      const who = kids(main).find(v => /^nsubj/.test(v.deprel));
      if (t.upos === 'NOUN' && !(who && isAnimate(who) && !/^(?:damage|good|harm|work|wrong)$/.test(form))) continue;
      for (const v of kids(main)) if (v.deprel === 'conj' && v.id > t.id) v.head = t.id;
      // Nothing but swim and fish.
      for (const v of kids(t)) if (v.deprel === 'conj' && v.upos === 'NOUN' && index.entries[word(v.form) + '|verb'] && headword(v.form, 'verb') === word(v.form) && kids(v).every(d => /^(?:cc|punct)$/.test(d.deprel))) v.upos = 'VERB';
      Object.assign(hang(tokens, t, main), {upos: 'VERB', deprel: 'xcomp', plain: true});
      Object.assign(but, {upos: 'SCONJ', head: t.id, deprel: 'mark'});
    }
  }

  // On the TV may be a place, and so the parser wavers between Turn on / the TV and Turn / on the TV, and between
  // turned / down a road and turned down / a road. The dictionary says which particles a verb takes, and the verb and
  // the kind of the noun whether this is one.
  function settleParticles(tokens, dictionary, index) {
    settleDots(tokens);
    settleTree(tokens);
    settleNever(tokens, index);
    settleBeing(tokens);
    settleWith(tokens);
    settleAside(tokens, dictionary.roots);
    settleYou(tokens, index);
    settleCalled(tokens, index);
    settleHelped(tokens, index);
    const ofKind = (noun, ...names) => names.some(name => isKind(noun.form, index, ...index.kinds[name]));
    for (const t of tokens) {
      const next = tokens[t.id], after = next && tokens[next.id], noun = next && tokens[next.head - 1];
      const listed = next && (index.entries[word(t.form) + ' ' + word(next.form) + '|verb'] ||
        dictionary.heads.get(word(t.form))?.get(word(next.form))?.some(e => e.words.length === 2 && hasParticle(e.frame)));
      // Line up! names no up.
      if (listed && t.head === next.id && t.deprel === 'compound' && next.deprel === 'root' && particle.test(word(next.form)) && (t.id === 1 || tokens[t.id - 2].upos === 'PUNCT')) {
        Object.assign(t, {upos: 'VERB', head: 0, deprel: 'root'});
        for (const v of tokens) if (v.head === next.id) v.head = t.id;
        Object.assign(next, {upos: 'ADP', head: t.id, deprel: 'compound:prt'});
      }
      // Back off! What the dictionary lists with the particle that belongs to it is that verb.
      if (t.upos !== 'VERB' && t.deprel === 'root' && next?.head === t.id && (next.deprel === 'compound:prt' || t.upos === 'ADV' && next.deprel === 'advmod') && listed) t.upos = 'VERB';
      // Back the car up. Whatever takes an object is a verb.
      if (/^(?:ADV|ADJ)$/.test(t.upos) && t.deprel === 'root' && index.entries[word(t.form) + '|verb'] && tokens.some(v => v.head === t.id && v.deprel === 'obj' && v.id > t.id)) t.upos = 'VERB';
      // Table the motion. Hand over the money: nothing but a verb stands right before an article at the start.
      if (t.upos !== 'NOUN' || !/^(?:root|parataxis)$/.test(t.deprel) || t.id > 1 && tokens[t.id - 2].upos !== 'PUNCT' || !index.entries[word(t.form) + '|verb']) continue;
      const bare = /^(?:DET|PRON)$/.test(next?.upos) && noun?.head === t.id;
      const over = next?.deprel === 'case' && noun?.head === t.id && takesObject.test(word(t.form)) && /^(?:DET|PRON)$/.test(after?.upos);
      if (bare && noun.id > next.id || over) Object.assign(t, {upos: 'VERB'}), noun.deprel = 'obj';
      // Dance with me. invites, War with them. does not, and Lunch with me? offers some.
      else if (noun?.head === t.id && noun.deprel === 'obl' && /^with (?:me|us)$/.test(word(next.form + ' ' + noun.form)) && tokens.at(-1).form !== '?') t.upos = 'VERB';
      // Head home. Turn left here. Step right up! Head for the hills. But Ride home? offers one.
      else if (travels.test(word(t.form)) && tokens.at(-1).form !== '?') {
        const to = next?.deprel === 'case' && noun?.head === t.id && /^(?:for|into|to|towards?)$/.test(word(next.form));
        const where = next?.deprel === 'advmod' && next.head === after?.id ? after : next, way = word(where?.form ?? '');
        if (to) Object.assign(t, {upos: 'VERB'}), noun.deprel = 'obl';
        else if (where?.head === t.id && (direction.test(way) || where !== next && particle.test(way))) Object.assign(t, {upos: 'VERB'}), Object.assign(where, {upos: 'ADV', deprel: 'advmod'});
      }
    }
    for (const t of tokens) {
      const form = word(t.form), before = tokens[t.id - 2];
      // Step 3, you push: what a number names is no verb.
      if (t.upos === 'VERB' && tokens[t.id]?.upos === 'NUM' && tokens[t.id].head === t.id && tokens[t.id].deprel === 'flat') t.upos = 'NOUN';
      // Be broke and be lost have a sense of their own in the dictionary, and are what somebody or something is.
      if (index.choices?.[form + '|adj']?.some(([beside]) => /(?:^| )be ~$/.test(beside))) t.state = true;
      // I was exhausted, She's engaged to him: so is a person whom the dictionary has a word for, unless others did it to him.
      if (/ed$|^(?:drunk|hurt|lost|mistaken|shaken|stuck|torn|upset)$/.test(form) && index.entries[form + '|adj'] && !undergone.test(form) && form !== 'supposed') t.feels = true;
      // Relax, nobody saw us: what the dictionary has only as a verb is no cry.
      if (t.upos === 'INTJ' && index.entries[form + '|verb'] && !['noun', 'adj', 'adv', 'intj'].some(pos => index.entries[form + '|' + pos])) t.upos = 'VERB';
      // Everyone involved, the people affected: behind its noun a participle says what happened to it.
      if (t.upos === 'ADJ' && /ed$/.test(form) && /^(?:acl|amod)$/.test(t.deprel) && t.head === t.id - 1 && /^(?:NOUN|PRON)$/.test(before.upos) && index.forms[form + '|verb']) Object.assign(t, {upos: 'VERB', deprel: 'acl'});
      if (t.upos === 'NOUN' && ofKind(t, 'family')) t.kin = true;
      // What was in the well, Constable?: no comma parts one adjective from its noun.
      const called = t.deprel === 'amod' && tokens[t.id]?.form === ',' && tokens[t.id + 1];
      if (called && called.id === t.head && index.entries[form + '|noun'] && (isPerson(called) || ofKind(called, 'human')) && (!tokens[called.id] || tokens[called.id].upos === 'PUNCT') && tokens.some(v => v.head === called.id && v.id < t.id && /^(?:det|nmod:poss)$/.test(v.deprel))) {
        Object.assign(t, {upos: 'NOUN', head: called.head, deprel: called.deprel});
        for (const v of tokens) if (v.head === called.id && v.id < t.id) v.head = t.id;
        Object.assign(called, {head: t.head || t.id, deprel: 'vocative'});
      }
      // Back in a minute tells when, and back in the bath where.
      if (/^(?:NOUN|PROPN|NUM)$/.test(t.upos) && (t.upos === 'NUM' || clock.test(word(t.form)) || ofKind(t, 'time') || t.upos === 'PROPN' && nlp(t.form).has('#Date'))) t.time = true;
      if (measures(tokens, t, dictionary)) t.deprel = 'obl:unmarked';
      // You've wasted the whole morning: nobody wastes without wasting something.
      else if (t.time && t.deprel === 'obl:unmarked' && t.head < t.id && /^(?:spend|waste)$/.test(headword(tokens[t.head - 1].form, 'verb')) && !tokens.some(v => v.head === t.head && v !== t && /^(?:i?obj|nsubj:pass|aux:pass)$/.test(v.deprel)) && !/^acl/.test(tokens[t.head - 1].deprel)) t.deprel = 'obj';
      if (form === 'used' && t.upos === 'VERB') t.employed = employed(tokens, t, noun => ofKind(noun, 'time'));
      settleFelt(tokens, t);
      settleAsked(tokens, t);
      settleState(tokens, t, index);
      const after = tokens[t.id], head = tokens[t.head - 1];
      // A key sewn up in the hem: what the dictionary has only as the past of a verb is no noun, and neither is what no
      // dictionary has but Compromise knows as one (regrown).
      const known = () => index.forms[form + '|verb'] || index.verbs?.has(headword(form, 'verb')) && headword(form, 'verb');
      if (/^(?:NOUN|PROPN)$/.test(t.upos) && /^[a-z]+$/.test(t.form) && !/(?:ing|s)$/.test(form) && !(t.head > t.id && /^(?:compound|amod)$/.test(t.deprel)) && !tokens.some(v => v.head === t.id && /^(?:case|mark)$/.test(v.deprel)) && ['noun', 'adj', 'verb'].every(pos => !index.entries[form + '|' + pos]) && !index.forms[form + '|noun'] &&
          (known() ? known() !== form : t.upos === 'PROPN' && nlp(form).has('#Participle'))) {
        t.upos = 'VERB';
        if (before?.head === t.id && before.deprel === 'compound') {
          for (const v of tokens) if (v.head === t.id && v.id < before.id) v.head = before.id;
          const made = undergoes.test(word(head?.form ?? ''));
          Object.assign(before, {head: t.head, deprel: made ? 'obj' : t.deprel});
          Object.assign(t, made ? {deprel: 'xcomp'} : {head: before.id, deprel: 'acl'});
          const part = tokens[t.id];
          if (part?.head === before.head && particle.test(word(part.form)) && /^(?:advmod|compound:prt)$/.test(part.deprel)) part.head = t.id;
        }
      }
      // Go around telling people: around belongs to the verb before it, also where the parser takes the -ing for what the people
      // are. But He went around missing children and around a burning tree name what he passes.
      if (form === 'around' && before?.upos === 'VERB' && /ing$/i.test(after?.form)) {
        const noun = tokens[after.id], shown = after.head === noun?.id && noun.head === before.id && [noun.id, before.id].includes(t.head);
        if (after.head === before.id && after.deprel === 'advcl' && t.head === after.id) Object.assign(t, {upos: 'ADV', head: before.id, deprel: 'advmod'});
        else if (/^(?:go|goes|going|went|gone|(?:run|walk|sit|stand|fool|hang|lie|play)(?:s|n?ing|t?ing)?|ran|walked|sat|stood|hung|lay)$/.test(word(before.form)) && shown && /^(?:amod|det|compound)$/.test(after.deprel) && !describing.test(word(after.form)) &&
            (!index.entries[word(after.form) + '|adj'] || isPerson(noun) || ofKind(noun, 'human'))) {
          Object.assign(t, {upos: 'ADV', head: before.id, deprel: 'advmod'});
          Object.assign(after, {upos: 'VERB', head: before.id, deprel: 'advcl'});
          Object.assign(noun, {head: after.id, deprel: 'obj'});
        }
      }
      // Got elected mayor: nobody gets a mayor without an article. What one is elected and what one is then are said of the subject.
      // But He got fried chicken.
      const role = /^(?:get|gets|got|gotten|getting)$/.test(form) && after?.upos === 'VERB' && !/ing$/.test(word(after.form)) &&
        tokens.find(v => v.id > after.id && v.upos === 'NOUN' && (after.head === v.id && /^(?:amod|compound)$/.test(after.deprel) || v.head === after.id && v.deprel === 'obj'));
      if (role && (isPerson(role) || ofKind(role, 'human', 'family') || /^(?:appointed|crowned|declared|elected|named|proclaimed|voted)$/.test(word(after.form))) && !index.forms[word(role.form) + '|noun'] && tokens.slice(after.id, role.id - 1).every(v => v.deprel === 'compound')) {
        if (t.head === after.id) {
          for (const v of tokens) if (v.head === after.id && v.id < t.id) v.head = t.id;
          Object.assign(t, after.head === role.id ? {head: role.head, deprel: role.deprel} : {head: after.head, deprel: after.deprel});
          if (/^(?:how|when|why|where)$/.test(word(tokens[t.head - 1]?.form ?? ''))) hang(tokens, tokens[t.head - 1], t).deprel = 'advmod';
        }
        t.upos = 'VERB';
        Object.assign(after, {upos: 'ADJ', head: t.id, deprel: 'xcomp'});
        Object.assign(role, {head: t.id, deprel: 'xcomp'});
      }
      if (after && word(after.form) === 'to') {
        const behind = tokens.slice(after.id).find(v => v.upos !== 'ADV'), what = behind && word(behind.form);
        const plain = /^(?:VERB|AUX)$/.test(behind?.upos) && headword(what, 'verb') === what;
        // Used to working: no infinitive ends in -ing, so to is what it is in used to it.
        if (after.deprel === 'mark' && /ing$/.test(what) && /^(?:VERB|AUX)$/.test(behind.upos) && !plain) Object.assign(after, {upos: 'SCONJ', gerund: true});
        // I'm used to it and A man used to getting his way are not about a use: a participle that the dictionary lists before
        // that very to is an adjective there, but not in The knife was used to kill her or But I used to.
        const own = tokens.filter(v => v.head === t.id && v.id < t.id), lead = tokens.slice(0, t.id - 1).findLast(v => !/^(?:ADV|PART)$/.test(v.upos));
        const isBe = v => be.test(word(v?.form ?? '')) || clitic.test(word(v?.form ?? ''));
        const aux = own.findLast(v => /^(?:aux|cop)/.test(v.deprel)) ?? (isBe(lead) ? lead : undefined);
        if (t.upos === 'VERB' && !plain && index.choices?.[form + '|adj']?.some(([beside]) => beside === '~ to') &&
            (aux ? isBe(aux) : behind && behind.upos !== 'PUNCT' && !own.some(v => /^nsubj/.test(v.deprel) && v.upos === 'PRON') && !/^(?:get|gets|got|gotten|getting)$/.test(word(lead?.form ?? '')))) {
          t.upos = 'ADJ';
          if (aux?.head === t.id) aux.deprel = 'cop';
        }
      }
      // Came in from town to dance: what opens a clause behind to is a verb. I'm off to work has none, and neither has what
      // the dictionary lists as going to it (go to work).
      if (before?.head === t.id && word(before.form) === 'to' && /^(?:NOUN|VERB)$/.test(t.upos) && !tokens.some(v => v.head === t.id && v !== before && v.id < t.id)) {
        const goes = /^(?:go|goes|going|went|gone)$/.test(word(tokens[t.id - 3]?.form ?? '')) && index.entries['go to ' + form + '|verb'];
        // To incubate: the dictionary has no noun like that.
        const only = index.entries[form + '|verb'] && !index.entries[form + '|noun'] && !index.forms[form + '|noun'];
        if (goes || t.upos === 'NOUN' && t.deprel === 'obl' && !only) Object.assign(t, {upos: 'NOUN', deprel: 'obl'}), Object.assign(before, {upos: 'ADP', deprel: 'case'});
        else if (t.upos === 'NOUN' && (only || /^(?:advcl|xcomp|acl)/.test(t.deprel) && index.entries[form + '|verb'])) Object.assign(t, {upos: 'VERB'}, t.deprel === 'obl' && {deprel: 'advcl'}), Object.assign(before, {upos: 'PART', deprel: 'mark'});
      }
      // Expelled for cheating: what the dictionary has only as a verb names no thing behind a preposition either.
      if (t.upos === 'NOUN' && /ing$/.test(form) && before?.head === t.id && before.deprel === 'case' && word(before.form) !== 'of' && preposition.test(word(before.form)) && !index.entries[form + '|noun'] && !index.forms[form + '|noun'] &&
          index.entries[headword(form, 'verb') + '|verb'] && !tokens.some(v => v.head === t.id && v !== before && (v.id < t.id || v.deprel === 'nmod' && tokens.some(d => d.head === v.id && word(d.form) === 'of')))) {
        t.upos = 'VERB';
        if (/^(?:obl|nmod)/.test(t.deprel)) t.deprel = t.deprel.startsWith('obl') ? 'advcl' : 'acl';
        Object.assign(before, {upos: 'ADP', gerund: true});
      }
      // There's a phone ringing somewhere: neither is it one that a noun without a verb of its own describes.
      const rings = t.upos === 'NOUN' && /ing$/.test(form) && before?.deprel === 'compound' && before.head === t.id && !index.entries[form + '|noun'] && !index.forms[form + '|noun'] && index.entries[headword(form, 'verb') + '|verb'];
      if (rings && tokens.some(v => v.head === t.head && v.deprel === 'expl') && tokens.some(v => v.head === t.id && v.deprel === 'det')) {
        for (const v of tokens) if (v.head === t.id && v.id < t.id) v.head = before.id;
        Object.assign(before, {head: t.head, deprel: t.deprel});
        Object.assign(t, {upos: 'VERB', head: before.id, deprel: 'acl'});
      }
      // I was robbed, officer.: nobody is a time.
      if (t.deprel === 'obl:unmarked' && t.upos === 'NOUN' && !t.time && before?.form === ',' && (!after || /^[.!?]$/.test(after.form)) && !tokens.some(v => v.head === t.id && v.upos !== 'PUNCT') && isPerson(t)) t.deprel = 'vocative';
      // Come on! Shut up! What the dictionary lists as a cry is one, whatever is asked behind its comma.
      if (t.upos === 'VERB' && after && tokens[after.id]?.upos === 'PUNCT' && index.entries[form + ' ' + word(after.form) + '|intj']) t.cry = true;
      // Thanks for joining us, but He cried, for he had lost it.
      if (/^(?:SCONJ|ADP)$/.test(t.upos) && /^(?:mark|case)$/.test(t.deprel) && preposition.test(form) &&
          /in[g'’]?$/i.test(tokens.slice(t.id).find(v => v.id === t.head || v.head === t.head && v.upos === 'AUX')?.form))
        // He was in taking a bath: right behind be the word may say where, and what he does stands apart from it.
        Object.assign(t, {upos: 'ADP', gerund: particle.test(form) && before && (be.test(word(before.form)) || clitic.test(word(before.form))) ? 'apart' : true});
      // Instead of helping: the of of a longer preposition opens it as well.
      else if (t.deprel === 'fixed' && form === 'of' && /^(?:VERB|AUX)$/.test(after?.upos) && /in[g'’]?$/i.test(after.form)) t.gerund = true;
      // Give this back, all right? A verb takes no particle for a second object. But one can break her back.
      if (t.deprel === 'obj' && particle.test(form) && before && word(before.form) !== 'her' && !tokens.some(v => v.head === t.id && v.deprel !== 'punct') &&
          tokens.some(v => v.head === t.head && v.id < t.id && /^i?obj$/.test(v.deprel))) Object.assign(t, {upos: 'ADV', deprel: 'advmod'});
      // Give me that back. Nor does this or that make a noun of it, if the verb takes both a person and the particle.
      if (t.deprel === 'obj' && t.upos === 'NOUN' && particle.test(form) && before?.head === t.id && /^(?:this|that)$/.test(word(before.form)) &&
          !tokens.some(v => v.head === t.id && v !== before && v.deprel !== 'punct') && tokens.some(v => v.head === t.head && v.deprel === 'iobj') &&
          [word(head.form), ...dictionary.roots.get(word(head.form)) || []].some(root => index.entries[root + ' ' + form + '|verb'])) {
        Object.assign(before, {upos: 'PRON', head: t.head, deprel: 'obj'});
        Object.assign(t, {upos: 'ADV', deprel: 'advmod'});
      }
      // Give that back. The particle of a verb is no noun.
      if (t.upos === 'NOUN' && t.deprel === 'compound:prt') t.upos = 'ADV';
      // Who's that with the hat? asks who that is.
      if (t.deprel === 'obj' && (be.test(word(head?.form ?? '')) || clitic.test(word(head?.form ?? ''))) && t.id > head.id &&
          tokens.some(v => v.head === head.id && v.id < head.id && v.deprel === 'nsubj' && /^(?:who|what|which)$/.test(word(v.form)))) t.deprel = 'nsubj';
      // You know what I mean? What stands before its own subject belongs to the verb behind it.
      const asked = after?.deprel === 'nsubj' && tokens[after.head - 1];
      if (/^(?:what|who|whom)$/.test(form) && t.deprel === 'obj' && asked?.upos === 'VERB' && asked.deprel === 'ccomp' && asked.head === t.head &&
          !tokens.some(v => v.head === asked.id && v.deprel === 'obj')) t.head = asked.id;
      // Reports of surges and power outages: two nouns with nothing between them are joined to the one before as a whole.
      if (t.upos === 'NOUN' && t.deprel === 'conj' && before?.upos === 'NOUN' && before.deprel === 'conj' && before.head && before.head !== t.id) {
        hang(tokens, t, tokens[before.head - 1]);
        for (const v of tokens) if (v.head === before.id) v.head = t.id;
        Object.assign(before, {head: t.id, deprel: 'compound'});
      }
      // That sounds made up: this and that stand before no plural, so what looks like one is the verb.
      if (t.upos === 'NOUN' && before?.head === t.id && /^(?:this|that)$/.test(word(before.form)) && index.forms[form + '|noun'] && index.forms[form + '|verb']) {
        const said = /^nsubj/.test(t.deprel) ? head : tokens.find(v => v.head === t.id && v.deprel === 'acl');
        if (said?.upos === 'VERB' && said.id > t.id && headword(said.form, 'verb') !== word(said.form) && !tokens.some(v => v.head === said.id && /^(?:obj|aux)/.test(v.deprel))) {
          if (said === head) Object.assign(t, {head: said.head, deprel: said.deprel});
          t.upos = 'VERB';
          Object.assign(before, {upos: 'PRON', deprel: 'nsubj'});
          Object.assign(said, {head: t.id, deprel: 'xcomp'});
        }
      }
      // Won't this look staged?: behind a modal or do one verb has to be a plain one. But Does this work pay well? has pay.
      if (t.upos === 'NOUN' && before?.head === t.id && before.deprel === 'det' && /^(?:this|that)$/.test(word(before.form)) && index.entries[form + '|verb']) {
        const no = /^(?:n't|not)$/.test(word(tokens[t.id - 3]?.form ?? '')) ? tokens[t.id - 3] : undefined, aux = tokens[(no ?? before).id - 2], lead = tokens[aux?.id - 2];
        const verb = tokens.slice(t.id).find(v => /^(?:VERB|AUX|SCONJ|CCONJ|PUNCT)$/.test(v.upos)), state = verb && verb === after && verb.upos === 'VERB' && headword(verb.form, 'verb') !== word(verb.form) ? verb : after?.upos === 'ADJ' ? after : undefined;
        if (aux?.upos === 'AUX' && helps.test(word(aux.form)) && lead?.upos !== 'PRON' && (state || after?.upos === 'PUNCT')) {
          const own = [aux, no, before, t, state].filter(Boolean), top = own.find(v => !own.includes(tokens[v.head - 1]));
          const {head: above, deprel} = top;
          for (const v of tokens) if (!own.includes(v) && own.includes(tokens[v.head - 1]) && tokens[v.head - 1] !== state) v.head = t.id;
          Object.assign(t, {upos: 'VERB', head: above, deprel});
          Object.assign(aux, {head: t.id, deprel: 'aux'});
          if (no) Object.assign(no, {head: t.id, deprel: 'advmod'});
          Object.assign(before, {upos: 'PRON', head: t.id, deprel: 'nsubj'});
          if (state) Object.assign(state, {upos: 'ADJ', head: t.id, deprel: 'xcomp'});
        }
      }
      // It sounds made up to me: so it seems to me, and nobody makes up to anybody.
      if (t.deprel === 'case' && form === 'to' && head?.deprel === 'obl' && described(tokens, tokens[head.head - 1] ?? t)) head.head = tokens[head.head - 1].head;
      // It doesn't matter: what do or a modal stands before is a verb.
      if (/^(?:NOUN|ADJ)$/.test(t.upos) && index.entries[form + '|verb'] || t.upos === 'PROPN' && /^\p{Ll}/u.test(t.form)) {
        const aux = !tokens.some(v => v.head === t.id && v.deprel === 'cop') && tokens.find(v => v.head === t.id && v.deprel === 'aux' && v.id < t.id);
        if (aux && helps.test(word(aux.form)) && !tokens.slice(aux.id, t.id - 1).some(v => /^(?:PUNCT|DET|VERB|ADP)$/.test(v.upos))) t.upos = 'VERB';
      // She's on leave: right behind a preposition it is the noun.
      } else if (t.upos === 'VERB' && before?.head === t.id && before.deprel === 'case' && word(before.form) !== 'to' && index.entries[form + '|noun']) t.upos = 'NOUN';
      // You were looking for someone to help: whoever hangs from the verb before for is looked for.
      else if (t.deprel === 'mark') {
        const noun = tokens.find(v => v.id > t.id && v.id < t.head && v.deprel === 'obl' && v.head && v.head < t.id);
        if (noun && tokens.slice(t.id, noun.id - 1).every(v => v.head === noun.id && v.deprel !== 'case')) Object.assign(hang(tokens, t, noun), {upos: 'ADP', deprel: 'case'});
      }
      // The man next door, They moved in next door: without an article before them the two words are one place.
      const door = tokens[t.id], host = tokens[t.id - 3];
      if (form !== 'next' || word(door?.form ?? '') !== 'door' || !before) continue;
      if (/^(?:NOUN|PROPN)$/.test(before.upos) && (t.head === before.id || before.head === door.id || door.deprel === 'nsubj' && door.head === before.head)) {
        if (before.head === door.id) for (const v of tokens) if (v.head === door.id && v !== t && v !== before) v.head = before.id;
        hang(tokens, door, before).deprel = 'flat';
        hang(tokens, t, door).deprel = 'amod';
      } else if (host?.upos === 'VERB' && door.head === host.id && particle.test(word(before.form)) && /^(?:advmod|case|compound:prt)$/.test(before.deprel)) {
        hang(tokens, before, host).deprel = 'compound:prt';
        door.deprel = 'obl:unmarked';
      }
    }
    for (const t of tokens) {
      const verb = tokens[t.id - 2], part = word(t.form);
      if (verb?.upos !== 'VERB' || !particle.test(part)) continue;
      const lemma = [word(verb.form), ...dictionary.roots.get(word(verb.form)) || []].find(root => index.entries[root + ' ' + part + '|verb']);
      if (!lemma) continue;
      const object = tokens.find(v => v.head === verb.id && v.deprel === 'obj');
      // This place brings back memories, Take back control: back says where to, although She gives back rubs names the rubs.
      if (part === 'back' && /^(?:bring|take)$/.test(lemma) && object?.id === t.id + 1 && t.head === object.id && /^(?:amod|compound)$/.test(t.deprel))
        Object.assign(t, {upos: 'ADV', head: verb.id, deprel: 'compound:prt'});
      const behind = tokens.find(v => v.head === verb.id && v.id > t.id && /^(?:obj|obl)$/.test(v.deprel) && !tokens.some(c => c.head === v.id && c.deprel === 'case' && c !== t));
      if (behind) {
        const waits = part === 'on' && /^(?:hang|hold)$/.test(lemma);
        // Come on Marvin calls him. Come on Monday names the day.
        const people = t.deprel !== 'case' || (behind.upos === 'PROPN' ? !nlp(behind.form).has('(#Date|#Place|#Organization)') : behind.upos === 'PRON' ? /^(?:you|every(?:one|body))$/.test(word(behind.form))
          : ofKind(behind, 'family', 'human') || nlp('the ' + behind.form).has('(#Person|#Actor)'));
        const calls = (waits || index.entries[word(verb.form) + ' ' + part + '|intj']) && behind.deprel === 'obl' && people && !ofKind(behind, 'time') &&
          !tokens.some(v => v.head === behind.id && v.deprel === 'det' || v.head === verb.id && v.id < verb.id && /^(?:nsubj|aux|mark)/.test(v.deprel) && tokens[verb.id - 2].form !== ',');
        // Hold on a minute tells how long: nobody holds anything on a minute.
        if (calls || waits && ofKind(behind, 'time')) {
          hang(tokens, t, verb).deprel = 'compound:prt';
          behind.deprel = calls ? 'vocative' : 'obl:unmarked';
          continue;
        }
        // And then I dropped off the kids: behind a particle that belongs to the verb, a noun by itself is its object.
        if (t.deprel === 'compound:prt' && behind.deprel === 'obl' && !object && behind.upos === 'NOUN' && !ofKind(behind, 'time')) behind.deprel = 'obj';
        // He ended up a hero is one, and It turned out a mess was one. They turned out the lights: no person is a light.
        const who = tokens.find(v => v.head === verb.id && v.deprel === 'nsubj');
        if (t.deprel === 'compound:prt' && becomes.test(lemma + ' ' + part) && !ofKind(behind, 'time') && (lemma === 'end' || who && isAnimate(who) === isAnimate(behind) &&
            (lemma === 'grow' || tokens.some(v => v.head === behind.id && /^an?$/.test(word(v.form))) && !ofKind(who, 'business')))) {
          behind.deprel = 'xcomp';
          continue;
        }
      }
      // Put on the table names the place, and only what is worn, switched on or performed goes on by itself.
      // A place has an article, and weight that is put on has none.
      const placed = /^(?:lay|put|throw)$/.test(lemma) && (part === 'in' || part === 'on' && tokens.some(v => v.head === t.head && /^(?:det|nmod:poss)$/.test(v.deprel)));
      // He was put in prison and the box he put on the table have their object elsewhere.
      const moved = /^acl/.test(verb.deprel) || tokens.some(v => v.head === verb.id && /:pass$/.test(v.deprel));
      if (t.deprel === 'case' && t.head) {
        const noun = tokens[t.head - 1];
        if (noun.head !== verb.id || noun.id < t.id || object && object !== noun || !/^(?:obj|obl)$/.test(noun.deprel)) continue;
        // They have sealed off the street: this verb takes its object with nothing but its particle.
        const always = !moved && dictionary.heads.get(lemma)?.get(part)?.some(e => e.words.length === 2 && e.frame === 'particle' && e.valency === 'object' && !e.literal);
        if (always || noun.deprel === 'obj' && !travels.test(lemma) || takesObject.test(lemma) && !moved && (placed ? part === 'on' && ofKind(noun, 'wear', 'machine', 'event') : !ofKind(noun, 'time')) ||
            switches.test(lemma) && ofKind(noun, 'machine') || fits.test(lemma) && ofKind(noun, 'wear')) {
          Object.assign(t, {head: verb.id, deprel: 'compound:prt'});
          noun.deprel = 'obj';
        // A saved turn down is not in turned down the road either.
        } else if (travels.test(lemma) && ofKind(noun, 'way')) t.literal = true;
        // Go over the plan or the fence: neither the verb nor the noun decides, and the lookup tells both.
        else if (noun.upos === 'NOUN' && !ofKind(noun, 'time', 'place', 'body') && !nlp('the ' + noun.form).has('(#Person|#Actor)') &&
            dictionary.heads.get(lemma)?.get(part)?.some(e => e.words.length === 2 && e.frame === 'particle' && e.valency !== 'no-object')) t.maybe = lemma + ' ' + part;
      } else if (t.head === verb.id && t.deprel === 'compound:prt' && travels.test(lemma)) {
        const noun = tokens.find(v => v.head === verb.id && v.id > t.id && /^(?:obj|obl)$/.test(v.deprel));
        const between = noun && tokens.slice(t.id, noun.id - 1);
        if (!noun || !between.length || !between.every(v => v.head === noun.id && v.deprel !== 'case') || !ofKind(noun, 'way')) continue;
        Object.assign(t, {head: noun.id, deprel: 'case', literal: true});
        noun.deprel = 'obl';
      }
    }
    settleBut(tokens, index);
  }

  // Now, who's next? Why, that's mine! Wait, you knew him? Set apart in front of a clause, these only ask to be heard. Now we
  // leave, Why did you go? and Wait here, Tom do not. Why, sir, did you go? asks why.
  function calls(tokens, t) {
    const form = word(t.form), next = tokens[t.id], before = tokens[t.id - 2], rest = tokens.slice(t.id + 1).filter(v => v.upos !== 'PUNCT');
    if (!/^(?:now|right|why|see|say|wait|listen)$/.test(form) || !/^[,—–-]$/.test(next?.form) || !rest.length) return false;
    const front = tokens.slice(0, t.id - 1).every(v => /^(?:INTJ|PUNCT)$/.test(v.upos) || /^(?:discourse|vocative)$/.test(v.deprel) || word(v.form) === 'so') && word(before?.form ?? '') !== 'not';
    const asks = tokens.at(-1).form === '?', acts = rest.some(v => /^(?:VERB|AUX)$/.test(v.upos) && !/^(?:amod|compound)$/.test(v.deprel) && word(v.form) !== form);
    // Wait, what? But Please listen, right? and Wait, Tom. ask for it.
    if (/^(?:wait|listen)$/.test(form)) return (front || before.upos === 'CCONJ' || before.form === ',') && word(before?.form ?? '') !== 'please' &&
      (acts || asks && /^(?:what|who|where|when|why|how|really|seriously)$/.test(word(rest[0].form)));
    if (!front || !acts) return false;
    if (/^(?:see|say)$/.test(form)) return asks || rest.some(v => /^(?:nsubj|expl)/.test(v.deprel));
    const first = rest.find(v => v.deprel !== 'vocative' && v.upos !== 'INTJ');
    return form !== 'why' || !asks || first === rest[0] || first?.upos !== 'AUX';
  }

  // Weren't there two guards at the gate? How many people were there at the funeral? Isn't there supposed to be a nurse?: be
  // right before there says what there is, once what there is stands behind it or was asked for in front. The parser takes
  // there for the place. Were you there? and Who was there? ask about one.
  function settleThereIs(tokens) {
    const kids = v => tokens.filter(d => d.head === v.id);
    for (const there of tokens) {
      const before = tokens[there.id - 2], be_ = /^(?:n['’]t|not)$/i.test(before?.form ?? '') ? tokens[there.id - 3] : before;
      if (word(there.form) !== 'there' || !be_ || !be.test(word(be_.form)) || word(be_.form) === 'been') continue;
      let behind = tokens[there.id];
      while (behind?.upos === 'ADV' && !place.test(word(behind.form)) && !/^(?:when|where|why|how)$/.test(word(behind.form)) && !(behind.head > behind.id && tokens[behind.head - 1].upos !== 'VERB')) behind = tokens[behind.id];
      if (!behind) continue;
      if (behind.upos === 'VERB' && word(tokens[behind.id]?.form ?? '') === 'to' && there.head === behind.id && be_.head === behind.id) {
        Object.assign(there, {upos: 'PRON', deprel: 'expl'});
        continue;
      }
      let noun = behind;
      while (noun.head > noun.id && /^(?:det|nmod:poss|amod|nummod|compound|advmod)/.test(noun.deprel)) noun = tokens[noun.head - 1];
      // Why are there so many flies?: nothing else than a noun is so many.
      if (noun.upos === 'VERB' && /[^s]s$/.test(word(noun.form)) && kids(noun).some(v => v.deprel === 'amod' && v.id < noun.id)) noun.upos = 'NOUN';
      // Who else was there that night? He'll be there tomorrow.: no night was there.
      const when = /^(?:yesterday|today|tonight|tomorrow)$/.test(word(noun.form)) || noun.time && (noun === behind && !/^times?$/.test(word(noun.form)) || /^(?:this|that|last|every|each|all)$/.test(word(behind.form)));
      const asked = tokens.slice(0, be_.id - 1).findLast(v => /^(?:NOUN|PROPN|PRON)$/.test(v.upos)), first = asked && tokens.slice(0, asked.id).findLast(v => /^(?:how|what|which|who)$/.test(word(v.form)));
      if (!when && /^(?:DET|ADJ|NUM|NOUN|PROPN|PRON|ADV)$/.test(behind.upos) && /^(?:NOUN|PROPN|PRON|DET|NUM)$/.test(noun.upos) && !/^(?:i|you|he|she|it|we|they|who|what|this|that)$/.test(word(noun.form)) && !kids(noun).some(v => v.deprel === 'case' && v.id < noun.id)) { /* what there is stands behind */ }
      else if (first && (word(first.form) !== 'who' || word(tokens[first.id]?.form ?? '') === 'else') && !tokens.slice(asked.id, be_.id - 1).some(v => v.upos !== 'ADV') && (when || behind.deprel === 'mark' || behind.deprel === 'case')) noun = asked;
      else continue;
      // Sami was there: a be with somebody before it needs nobody behind.
      if (noun !== asked && tokens.some(v => /^nsubj/.test(v.deprel) && v.id < be_.id && [there.id, be_.id].includes(v.head))) continue;
      if (there.deprel === 'expl' && be_.head !== there.id) {
        // Wasn't there anything you could do?
        if (noun.head === there.id) noun.head = be_.id;
        if (noun !== asked && be_.head === noun.id) Object.assign(hang(tokens, noun, be_), {deprel: 'nsubj'}), be_.upos = 'VERB';
        if (noun.head === be_.id && !/^nsubj/.test(noun.deprel) && noun !== asked) noun.deprel = 'nsubj';
        if (noun === asked) there.holds = true;
        continue;
      }
      if (be_.head === there.id) {
        const lead = tokens[there.head - 1];
        // Why wasn't there a guard?
        if (lead && /^(?:why|how|when|where)$/.test(word(lead.form)) && lead.id < be_.id) {
          Object.assign(be_, {head: lead.head, deprel: lead.deprel});
          for (const v of kids(lead)) if (v !== there) v.head = be_.id;
          Object.assign(lead, {head: be_.id, deprel: 'advmod'});
        } else Object.assign(be_, {head: there.head, deprel: there.deprel});
        for (const v of kids(there)) v.head = be_.id;
      }
      be_.upos = 'VERB';
      Object.assign(there, {upos: 'PRON', head: be_.id, deprel: 'expl', holds: true});
      hang(tokens, noun, be_).deprel = 'nsubj';
    }
  }

  // There, there, don't cry. comforts and is said whole. There was a witness, wasn't there? asks again whether there was one.
  function settleThereSaid(tokens) {
    for (const t of tokens) {
      if (word(t.form) !== 'there') continue;
      const [comma, again, stop] = tokens.slice(t.id, t.id + 3), before = tokens[t.id - 2];
      if (comma?.form === ',' && word(again?.form ?? '') === 'there' && (!stop || stop.upos === 'PUNCT') &&
          tokens.slice(0, t.id - 1).every(v => /^(?:INTJ|PUNCT)$/.test(v.upos) || /^(?:discourse|vocative)$/.test(v.deprel))) {
        if (t.head === again.id) Object.assign(t, {head: again.head, deprel: again.deprel});
        for (const v of tokens) if (v.head === again.id) v.head = t.id;
        for (const v of [comma, again]) Object.assign(v, {head: t.id, deprel: 'flat'});
        Object.assign(t, {upos: 'INTJ', deprel: 'discourse', greeting: true});
      }
      const aux = /^n['’]t$/i.test(before?.form) ? tokens[before.id - 2] : before, lead = tokens[aux?.id - 2];
      if (aux?.upos !== 'AUX' && !be.test(word(aux?.form ?? '')) || lead?.form !== ',' || comma && comma.upos !== 'PUNCT') continue;
      if (aux.head === t.id) aux.head = t.head;
      if (aux.head > aux.id || aux.head === t.id) aux.head = 1;
      Object.assign(aux, {upos: 'AUX', deprel: 'parataxis'});
      if (before !== aux) Object.assign(before, {head: aux.id, deprel: 'advmod'});
      Object.assign(t, {upos: 'PRON', head: aux.id, deprel: 'expl'});
    }
  }

  // It rained, so we left. So who won?: in front of a clause so joins it to what was said before. So tired and so many
  // measure, So did I and So I see stand for something said, and so does what ends a sentence: I think so.
  function settleSo(tokens) {
    const kids = v => tokens.filter(d => d.head === v.id), asks = tokens.at(-1)?.form === '?';
    // He wasn't invited, and neither was she: be stands for what was said, and she is no neither.
    for (const t of tokens) {
      const aux = tokens[t.id], who = aux && tokens[aux.head - 1];
      // Neither could the priest.
      if (/^(?:neither|nor)$/.test(word(t.form)) && t.deprel === 'det' && aux?.upos === 'AUX' && t.head > aux.id) {
        Object.assign(t, {upos: 'ADV', head: tokens[t.head - 1].head === aux.id ? aux.id : t.head, deprel: 'advmod'});
        continue;
      }
      if (!/^(?:so|neither|nor)$/.test(word(t.form)) || aux?.upos !== 'AUX' || !who || who.id < aux.id || !/^(?:PRON|NOUN|PROPN)$/.test(who.upos) || tokens[who.id] && tokens[who.id].upos !== 'PUNCT' ||
          !tokens.slice(aux.id, who.id - 1).every(v => v.head === who.id && /^(?:det|nmod:poss|amod|compound)$/.test(v.deprel))) continue;
      // And so is he: he can hang below so, which then stands where be belongs.
      const {head, deprel} = who.head === t.id ? t : who;
      Object.assign(aux, {head, deprel: deprel === 'advmod' ? 'conj' : deprel});
      for (const v of kids(who)) if (v.id < aux.id || v.id > who.id) v.head = aux.id;
      Object.assign(who, {head: aux.id, deprel: 'nsubj'});
      Object.assign(t, {upos: 'ADV', head: aux.id, deprel: 'advmod'});
    }
    const finite = v => /^(?:VERB|AUX)$/.test(v.upos) || kids(v).some(d => d.deprel === 'cop');
    const lead = /^(?:what|who|which|where|when|why|how|here|there)$/;
    for (const t of tokens) {
      const before = tokens[t.id - 2], next = tokens[t.id], after = tokens.slice(t.id).filter(v => v.upos !== 'PUNCT');
      if (word(t.form) !== 'so' || !/^(?:advmod|discourse|root|obj|parataxis|xcomp|conj)$/.test(t.deprel) || !next || next.upos === 'PUNCT' || word(next.form) === 'to') continue;
      let clause = tokens[t.head - 1];
      const own = clause?.id > t.id && kids(clause).some(v => /^(?:nsubj|expl)/.test(v.deprel) && v.id > t.id);
      if (before && !/^(?:PUNCT|CCONJ|INTJ)$/.test(before.upos) && !own) continue;
      const behind = kids(t).filter(v => v !== next && v.upos !== 'PUNCT'), said = next.upos === 'AUX' && next.head === t.id;
      if (next.upos === 'AUX' && !asks && /^(?:PRON|PROPN|NOUN|DET|NUM)$/.test(after[1]?.upos)) {
        // So am I. So did the others.
        if (said) {
          for (const v of behind) v.head = next.id;
          Object.assign(next, {head: t.head, deprel: t.deprel});
          Object.assign(t, {upos: 'ADV', head: next.id, deprel: 'advmod'});
          // The sheep are tired, but so are the wolves.
          const who = !kids(next).some(v => v.deprel === 'nsubj') && tokens.slice(next.id).find(v => /^(?:NOUN|PROPN|PRON)$/.test(v.upos) && v.head < next.id);
          if (who) Object.assign(who, {head: next.id, deprel: 'nsubj'});
        }
        continue;
      }
      if (said && asks && behind.length) {
        // So is this your horse? asks what this is.
        clause = behind.findLast(v => /^nsubj/.test(v.deprel)) ?? behind.at(-1);
        for (const v of [next, ...behind]) if (v !== clause) v.head = clause.id;
        Object.assign(clause, {head: t.head, deprel: t.deprel});
      }
      // So naturally he left, so now you know, So what if he knows?
      if (clause === next && next.upos === 'ADV' && !degreeOf.test(word(next.form)) && !finite(next)) clause = tokens[next.head - 1];
      if (!clause || clause.id < t.id || clause === next && lead.test(word(next.form)) && !finite(next)) clause = after.find(v => finite(v) && !/^(?:aux|cop|acl)/.test(v.deprel));
      if (!clause || clause.id < t.id || !finite(clause) || clause === next && clause.upos !== 'VERB' && !lead.test(word(next.form)) || word(next.form) === 'be' && word(after[1]?.form ?? '') === 'it') continue;
      // So badly hurt, but so dramatically changed: with nobody who does it, so measures.
      if (next.upos === 'ADV' && !kids(clause).some(v => /^(?:nsubj|expl)/.test(v.deprel)) && headword(clause.form, 'verb') !== word(clause.form)) continue;
      if ((reports.test(headword(clause.form, 'verb')) || word(clause.form) === 'goes') && !asks && !after.some(v => v.id > clause.id && !person.test(word(v.form)) || /^(?:n't|not)$/.test(word(v.form)))) continue;
      Object.assign(t, {upos: 'CCONJ', head: clause.id, deprel: 'cc'});
      // So open the gate! A command has no subject behind it.
      if (clause === next && next.upos === 'VERB' && !asks && headword(clause.form, 'verb') === word(clause.form)) for (const v of kids(clause)) if (v.deprel === 'nsubj' && v.id > clause.id) v.deprel = 'obj';
    }
  }

  // The parser reads the names Will and May as auxiliaries, and an 's behind a noun as a possessive or a
  // punctuation mark, even where the rest of its own tree leaves no room for that. Read both off the tree
  // once, before anything is named.
  function settleParse(parsed, dictionary, prefix) {
    return parsed.map(sentence => {
      // The parser names a relation even for the one word that has no head. Only an 's still has its own to tell below.
      const rooted = t => t.head ? t : {...t, deprel: 'root'};
      let tokens = sentence.tokens.map(t => ({.../^['’]s$/i.test(t.form) ? t : rooted(t)}));
      settleDots(tokens);
      settleTree(tokens);
      // Who, uh... slapped him? A filled pause is no part of the verb behind it.
      for (const t of tokens) if (t.deprel === 'advmod' && /^(?:uh|um|er|erm)$/.test(word(t.form))) Object.assign(t, {upos: 'INTJ', deprel: 'discourse'});
      const kids = t => tokens.filter(v => v.head === t.id);
      const auxiliary = v => /^(?:aux|cop)/.test(v.deprel);
      const subject = t => kids(t).some(v => /^nsubj/.test(v.deprel));
      for (const t of tokens) {
        const head = tokens[t.head - 1], hyphen = tokens[t.id], last = tokens[t.id + 1];
        // There's nothing left: what stands behind its noun is a verb of its own.
        if (t.deprel === 'amod' && t.upos === 'VERB' && head.id < t.id) t.deprel = 'acl';
        // A grown-up is one noun.
        else if (t.upos === 'VERB' && /^(?:amod|compound)$/.test(t.deprel) && hyphen?.form === '-' && head === last && last?.upos === 'NOUN' && t.end === hyphen.start && hyphen.end === last.start) t.upos = 'ADJ';
      }
      // My son-in-law is one noun, and so is a man-of-the-match.
      for (const t of tokens) {
        let end = t.id;
        while (tokens[end]?.form === '-' && tokens[end + 1] && tokens[end + 1].form !== '-' && tokens[end - 1].end === tokens[end].start && tokens[end].end === tokens[end + 1].start) end += 2;
        const run = tokens.slice(t.id - 1, end), last = run.at(-1);
        if (t.upos !== 'NOUN' || run[2]?.upos !== 'ADP' || run.length < 5) continue;
        // It hangs where its highest word did. A lower word may hang from a word that hangs from the noun itself.
        const within = v => { for (let up = tokens[v.head - 1]; up; up = tokens[up.head - 1]) if (run.includes(up)) return true; };
        const {head, deprel} = [last, ...run].find(v => !within(v));
        for (const v of kids(last)) if (!run.includes(v)) v.head = t.id;
        for (const v of run.slice(1)) Object.assign(v, {head: t.id, deprel: 'flat'});
        Object.assign(t, {head, deprel: deprel === 'compound' && head < t.id ? 'nmod' : deprel});
      }
      // An e-mail is one thing, and not two that hang from the same verb.
      for (const t of tokens) {
        const hyphen = tokens[t.id], last = tokens[t.id + 1];
        if (hyphen?.form === '-' && last?.upos === 'NOUN' && t.upos === 'NOUN' && t.head === last.head && t.end === hyphen.start && hyphen.end === last.start)
          Object.assign(t, {head: last.id, deprel: 'compound'});
      }
      // Backwards, so that in Will Will come? the name is known before its auxiliary is judged.
      for (const t of tokens.toReversed()) {
        const next = tokens[t.id], head = tokens[t.head - 1];
        if (!/^(?:Will|May)$/.test(t.form) || t.upos === 'PROPN' && t.deprel !== 'aux' || kids(t).some(v => v.id > t.id && /^nsubj/.test(v.deprel))) continue;
        // An auxiliary governs a plain verb, and is written small inside a sentence. Will do. and Will you come? have
        // one; Will?, Will Byers, Will didn't know and Did Will leave? have none.
        const verb = head && tokens.find(v => v.start >= t.end && word(v.form) !== "n't" && (v === head && /^(?:VERB|AUX)$/.test(v.upos) || v.head === t.head && auxiliary(v)));
        const plain = verb && !modal.test(word(verb.form)) && headword(verb.form, 'verb') === word(verb.form);
        const cueQuestion = t.start === prefix && tokens.at(-1).form === '?' && /^(?:i|you|he|she|it|we|they|there)$/.test(word(next?.form ?? ''));
        const inside = !cueQuestion && t.id > 1 && tokens[t.id - 2].upos !== 'PUNCT' && tokens.some(v => /^[a-z]{4}/.test(v.form));
        if (t.deprel === 'aux' && plain && !inside && next.upos !== 'PUNCT' && !kids(head).some(v => v.id < t.id && auxiliary(v))) continue;
        t.upos = 'PROPN';
        if (!/^(?:aux|discourse|punct)/.test(t.deprel)) continue;
        if (next?.form === ',') t.deprel = 'vocative';
        else if (/^(?:NOUN|PROPN)$/.test(next?.upos) && capital.test(next.form)) {
          hang(tokens, t, next).deprel = 'compound';
          if (/^aux/.test(next.deprel)) next.deprel = 'nsubj';
        }
        else t.deprel = subject(head) ? 'dep' : 'nsubj';
      }
      for (const t of tokens) {
        const host = tokens[t.id - 2];
        if (!/^['’]s$/i.test(t.form) || host?.end !== t.start) continue;
        // Part of it's still in the lock: the clitic leans on the last word of the subject.
        let noun = tokens[host.deprel === 'flat' ? host.head - 1 : t.id - 2];
        while (/^nmod$/.test(noun.deprel) && noun.head < noun.id) noun = tokens[noun.head - 1];
        const next = tokens[t.id], said = tokens[noun.head - 1];
        // Ms. Lee's dog bit me: of two subjects side by side the first owns the second.
        const owned = /^nsubj/.test(noun.deprel) && tokens.find(v => v.id > t.id && v.head === noun.head && /^nsubj/.test(v.deprel) && /^(?:NOUN|PROPN)$/.test(v.upos));
        if (t.deprel === 'case' && owned && tokens.slice(t.id, owned.id - 1).every(v => v.head === owned.id)) {
          Object.assign(noun, {head: owned.id, deprel: 'nmod:poss'});
          continue;
        }
        if (/^(?:case|punct|flat)$/.test(t.deprel)) {
          // Sita's there: nobody owns an adverb.
          if (noun.deprel === 'root' && next?.upos === 'ADV' && next.deprel === 'advmod' && next.head === noun.id && !kids(noun).some(v => v.id < t.id && auxiliary(v))) {
            for (const v of kids(noun)) if (v.id > next.id) v.head = next.id;
            Object.assign(next, {head: 0, deprel: 'root'});
            Object.assign(noun, {head: next.id, deprel: 'nsubj'});
            Object.assign(t, {upos: 'AUX', head: next.id, deprel: 'cop'});
          // Dinner's on you: nobody owns what a preposition opens.
          } else if (/^(?:root|parataxis|ccomp|conj|advcl)$/.test(noun.deprel) && next?.deprel === 'case' && word(next.form) !== 'of' && tokens[next.head - 1].head === noun.id && !kids(noun).some(v => auxiliary(v) || /^(?:nsubj|case)/.test(v.deprel))) {
            const at = tokens[next.head - 1], {head, deprel} = noun;
            for (const v of kids(noun)) if (v !== at && (v.id > at.id || !/^(?:det|amod|compound|nmod|flat|nummod)/.test(v.deprel))) v.head = at.id;
            Object.assign(at, {head, deprel});
            Object.assign(noun, {head: at.id, deprel: 'nsubj'});
            Object.assign(t, {upos: 'AUX', head: at.id, deprel: 'cop'});
          // As the season's Incomparable: a preposition before the noun belongs to what is owned. No owner stands before an article,
          // and nobody owns what a clause says is being done (Tom's driving).
          } else if ((/^nsubj/.test(noun.deprel) || noun.deprel === 'nmod' && next?.upos === 'DET' || noun.deprel === 'nmod:poss' && said.upos === 'VERB' && /ing$/i.test(said.form) && /^(?:root|ccomp|advcl|parataxis)$/.test(said.deprel)) && said.start >= t.end && !/[^s]s$/i.test(said.form)
              && !kids(said).some(v => v.deprel === 'case' && v.id < noun.id) && !kids(said).some(v => v !== t && v.id < said.id && auxiliary(v) && !/^been$/i.test(v.form))) {
            Object.assign(hang(tokens, t, said), {upos: 'AUX', deprel: said.upos === 'VERB' ? 'aux' : 'cop'});
            noun.deprel = noun.deprel.replace(/^nmod(?::poss)?$/, 'nsubj');
          }
        // Tom's a liar: whose clitic is the verb is no owner.
        } else if (auxiliary(t) && noun.deprel === 'nmod:poss' && noun.head === t.head) noun.deprel = 'nsubj';
      }
      tokens = tokens.map(rooted);
      // Which one's he picked?
      for (const t of tokens) if (t.deprel === 'punct' && /^['’]s$/i.test(t.form) && tokens[t.head - 1]?.upos === 'VERB' && tokens.some(v => v.head === t.head && /^nsubj/.test(v.deprel) && v.id > t.id && v.id < t.head)) Object.assign(t, {upos: 'AUX', deprel: 'aux'});
      // Are you two hungry?, See those 2 over there?: how many they are belongs to the pronoun.
      for (const t of tokens) {
        const who = tokens[t.id - 2];
        const own = kids(t).filter(v => v.upos !== 'PUNCT');
        if (t.upos !== 'NUM' || !/^(?:we|us|you|them|these|those)$/.test(word(who?.form ?? '')) || ![who.head, who.id].includes(t.head) || t.deprel === 'obj' || own.length && tokens[t.id]?.form !== ',') continue;
        for (const v of own) v.head = who.head || who.id;
        if (t.deprel === 'nsubj') who.deprel = 'nsubj';
        // Come on, you two, inside.
        if (who.deprel === 'nsubj' && who.head < who.id && tokens[who.id - 2]?.form === ',' && (!tokens[t.id] || tokens[t.id].upos === 'PUNCT')) who.deprel = 'vocative';
        Object.assign(t, {head: who.id, deprel: 'nmod:unmarked', separateVerb: true});
      }
      // Does the name Tex Penthollow mean anything: a name right behind a noun is no second subject.
      for (const t of tokens) {
        const noun = tokens[t.id - 2];
        // So is the second half of Queen Victoria.
        if (t.upos === 'PROPN' && t.deprel === 'nsubj' && /^(?:NOUN|PROPN)$/.test(noun?.upos) && noun.deprel === 'nsubj' && noun.head === t.head) Object.assign(t, {head: noun.id, deprel: noun.upos === 'PROPN' ? 'flat' : 'appos'});
      }
      for (const t of tokens) {
        const head = tokens[t.head - 1];
        // Who's Captain Finch? The parser hangs him from who, but be has both.
        // In That's what a gun's for the be before what has a subject of its own.
        const asked = head?.deprel === 'nsubj' && /^(?:who|what)$/i.test(head.form) && tokens[head.head - 1];
        if (t.deprel === 'nsubj' && asked && t.id > asked.id && head.id < asked.id && (be.test(word(asked.form)) || clitic.test(word(asked.form)))) t.head = asked.id;
        // Whoever it is: what the parser takes for a clause of its own says who it is.
        if (t.upos === 'AUX' && be.test(word(t.form)) && /^acl/.test(t.deprel) && !kids(t).length && kids(head).some(v => v.deprel === 'nsubj' && v.id > head.id && v.id < t.id)) t.deprel = 'cop';
        // Which is why the best thing is sleep: a second be has a subject of its own, and what follows it is said of that one.
        const again = kids(t).filter(v => v.deprel === 'cop').slice(1).at(-1), own = again && again.id > t.id && kids(t).findLast(v => v.deprel === 'nsubj' && v.id > t.id && v.id < again.id);
        const said = own && kids(t).find(v => v.id > again.id && /^(?:NOUN|PROPN|PRON|ADJ|NUM)$/.test(v.upos));
        if (said) for (const v of [again, own]) v.head = said.id;
        // He's not like... most.
        const most = t.deprel === 'compound:prt' && word(t.form) === 'like' && kids(t).find(v => v.id > t.id && v.upos !== 'PUNCT');
        if (most) {
          Object.assign(most, {upos: 'PRON', head: t.head, deprel: 'obl'});
          Object.assign(t, {upos: 'ADP', head: most.id, deprel: 'case'});
        }
        // What's up? be tells what up says of what.
        if (t.deprel === 'compound:prt' && /^what$/i.test(head.form) && kids(t).some(v => v.deprel === 'cop')) {
          Object.assign(t, {upos: 'ADV', head: head.head, deprel: head.deprel});
          Object.assign(head, {head: t.id, deprel: 'nsubj'});
        }
      }
      // What's making that noise?, What's in the bag?: with nobody else to do it or to be there, what is asked for is the subject.
      // What is she making? has somebody.
      for (const what of tokens) {
        if (!/^(?:what|who|which)$/.test(word(what.form))) continue;
        // What on earth: it only swears.
        const swears = tokens.slice(what.id, what.id + 3), end = swears.map(v => word(v.form)).join(' ').match(/^(?:on earth|in the world|in hell)(?= |$)/)?.[0].split(' ').length;
        if (end) {
          const noun = swears[end - 1];
          for (const v of kids(noun)) if (!swears.includes(v)) v.head = what.id;
          if (swears.slice(0, end).includes(tokens[what.head - 1])) Object.assign(what, {head: noun.head, deprel: noun.deprel});
          for (const v of swears.slice(0, end)) Object.assign(v, {head: what.id, deprel: 'flat'});
        }
        const from = what.id + (end ?? 0), told = v => /^(?:nsubj|expl|csubj)/.test(v.deprel);
        const beside = verb => tokens.slice(from, verb.id - 1).every(v => auxiliary(v) || /^(?:ADV|PART|INTJ)$/.test(v.upos)) && kids(verb).some(v => auxiliary(v) && v.id > what.id && v.id < verb.id);
        const above = tokens[what.head - 1];
        // Who's your mother told?: whoever stands behind the auxiliary is the one who told. But the surgeon who did his bypass is one.
        if (above?.upos === 'VERB' && /^(?:nsubj|ccomp)$/.test(what.deprel) && !/^(?:NOUN|PROPN|PRON)$/.test(tokens[what.id - 2]?.upos) && tokens[from] && auxiliary(tokens[from]) && kids(above).some(v => v.deprel === 'nsubj' && v.id > from + 1 && v.id < above.id)) what.deprel = 'obj';
        if (above?.upos === 'VERB' && above.id > what.id && what.deprel === 'obj' && beside(above) && !kids(above).some(told) && word(tokens[from].form) !== 'do') {
          what.deprel = 'nsubj';
          const done = !kids(above).some(v => /^(?:obj|aux:pass)$/.test(v.deprel)) && kids(above).find(v => v.deprel === 'xcomp' && v.upos === 'NOUN' && kids(v).some(d => d.deprel === 'det'));
          if (done) done.deprel = 'obj';
          continue;
        }
        const own = kids(what), is = own.find(v => v.deprel === 'cop' && v.id > what.id), {head, deprel} = what;
        // What is everyone staring at?, What's the baby eating?: the verb has a subject of its own, so what is asked for is its object.
        const acts = !head && deprel === 'root' && !is && tokens.at(-1).form === '?' && own.find(v => v.upos === 'VERB' && (/ing$/i.test(v.form) || inflects(word(v.form), dictionary?.roots)) && kids(v).some(d => d.deprel === 'aux' && d.id === from + 1));
        const doer = acts && [...kids(acts), ...own].find(v => v.deprel === 'nsubj' && v !== acts && v.id > from + 1 && v.id < acts.id);
        if (doer) {
          for (const v of own) if (v !== acts && v.id > what.id) v.head = acts.id;
          Object.assign(acts, {head: 0, deprel: 'root'});
          Object.assign(what, {head: acts.id, deprel: 'obj'});
          continue;
        }
        // What's stopping you?
        const does = own.find(v => v.deprel === 'acl:relcl' && v.upos === 'VERB' && beside(v) && !kids(v).some(told));
        // What is Doris cooking?: she is no kind of cooking.
        const cooks = is && own.find(v => v.deprel === 'nsubj' && v.upos === 'NOUN' && doing(word(v.form))), who = cooks && tokens[cooks.id - 2];
        const placed = is && !own.some(told) && tokens.find(v => v.id > is.id && [what.id, is.id].includes(v.head) && kids(v).some(d => d.deprel === 'case' && word(d.form) !== 'of') &&
          tokens.slice(is.id, v.id - 1).every(d => d.head === v.id || /^(?:ADV|PART)$/.test(d.upos)));
        const top = does || (who?.deprel === 'compound' && who.head === cooks.id && isPerson(who) ? cooks : placed);
        if (!top) continue;
        for (const v of [...own, ...is ? kids(is) : []]) if (v !== top && v.id >= from) v.head = top.id;
        Object.assign(top, {head, deprel});
        Object.assign(what, {head: top.id, deprel: top === cooks ? 'obj' : 'nsubj'});
        if (is) is.upos = 'AUX';
        if (top !== cooks) continue;
        for (const v of kids(cooks)) if (v.id > is.id && v.id < who.id) v.head = who.id;
        who.deprel = 'nsubj';
        cooks.upos = 'VERB';
        is.deprel = 'aux';
      }
      const inflected = t => t.upos === 'VERB' && inflects(word(t.form), dictionary?.roots);
      const alone = t => !kids(t).some(v => auxiliary(v) || /^(?:nsubj|mark|cc)/.test(v.deprel));
      const within = (t, top) => { for (let up = tokens[t.head - 1]; up; up = tokens[up.head - 1]) if (up === top) return true; };
      // Somebody looking for me?, Y'all coming?: with be left out, whoever stands right before the verb is who does it.
      for (const t of tokens) {
        const verb = !t.head && /^(?:you|we|they|y'all|(?:some|any|every|no)(?:one|body))$/.test(word(t.form)) && tokens.slice(t.id).find(v => v.upos !== 'ADV');
        if (verb?.upos !== 'VERB' || verb.head !== t.id || !/^(?:acl|ccomp|xcomp|parataxis)$/.test(verb.deprel) || !/in[g'’]?$/i.test(verb.form) && !inflected(verb) || !alone(verb)) continue;
        for (const v of kids(t)) v.head = verb.id;
        Object.assign(verb, {head: 0, deprel: 'root'});
        Object.assign(t, {head: verb.id, deprel: 'nsubj'});
      }
      // Have any of you seen him?: with no subject before it, have asks along with the verb behind.
      for (const have of tokens) {
        if (!/^ha(?:ve|s|d)$/.test(word(have.form)) || tokens.at(-1).form !== '?' || kids(have).some(v => v.deprel === 'nsubj' || auxiliary(v))) continue;
        const done = kids(have).find(v => /^(?:[xc]comp|advcl)$/.test(v.deprel) && inflected(v) && kids(v).some(d => d.deprel === 'nsubj' && d.id > have.id) && !kids(v).some(auxiliary));
        if (!done) continue;
        for (const v of kids(have)) if (v !== done) v.head = done.id;
        Object.assign(done, {head: have.head, deprel: have.deprel});
        Object.assign(have, {upos: 'AUX', head: done.id, deprel: 'aux'});
      }
      // Ain't no doctor.: the parser takes this be for a cry. What somebody ain't is said of him as behind is.
      for (const ai of tokens) {
        const not = tokens[ai.id];
        if (word(ai.form) !== 'ai' || word(not?.form ?? '') !== "n't") continue;
        const above = tokens[ai.head - 1], said = above ?? (/^(?:AUX|VERB)$/.test(ai.upos) ? undefined : kids(ai).find(v => v.id > not.id));
        if (!said || said.id < not.id || !/^(?:NOUN|PROPN|PRON|ADJ|NUM)$/.test(said.upos) || kids(said).some(v => v.deprel === 'expl')) continue;
        if (!above) {
          for (const v of kids(ai)) v.head = said.id;
          Object.assign(said, {head: 0, deprel: 'root'});
        }
        // Ain't nobody here: with a place or a state behind it, nobody is the one who is not there.
        if (/^(?:no|any)(?:body|one|thing)$/.test(word(said.form)) && kids(said).some(v => v.id > said.id && v.upos !== 'PUNCT')) {
          Object.assign(ai, {upos: 'AUX', head: said.head, deprel: said.deprel});
          for (const v of kids(said)) if (v !== ai) v.head = ai.id;
          Object.assign(said, {head: ai.id, deprel: 'nsubj'});
          continue;
        }
        Object.assign(ai, {upos: 'AUX', head: said.id, deprel: 'cop'});
        Object.assign(not, {head: said.id, deprel: 'advmod'});
      }
      // Why can't any of you?, Why do all of us?, Ain't nobody home: an auxiliary without its verb does nothing to anybody. What
      // stands behind it is its subject. But Why do all that work? has a verb.
      for (const aux of tokens) {
        const form = word(aux.form), not = word(tokens[aux.id]?.form ?? '') === "n't", object = kids(aux).find(v => /^i?obj$/.test(v.deprel) && v.id > aux.id);
        if (!object || !(helps.test(form) || form === 'ai') || !(form === 'ai' || tokens.at(-1).form === '?' || /^(?:why|how|when|where)$/.test(word(tokens[aux.id - 2]?.form ?? ''))) || subject(aux)) continue;
        if (/^(?:do|does|did)$/.test(form) && !not && !isAnimate(object) && !kids(object).some(v => v.deprel === 'nmod' && isAnimate(v))) continue;
        object.deprel = 'nsubj';
        aux.upos = 'AUX';
      }
      // I wanna go is I want to go, and a desk I want moved: want has the subject, and what one wants is a verb of its own.
      for (const t of tokens) {
        const verb = /^(?:wanna|want|need)$/.test(word(t.form)) && (t.deprel === 'aux' || t.deprel === 'discourse' && word(t.form) === 'wanna') && tokens[t.head - 1];
        if (!verb || verb.id < t.id || word(t.form) !== 'wanna' && !inflected(verb)) continue;
        // What do you wanna talk about?: what is asked stays with the verb that it is asked of.
        for (const v of kids(verb)) if (v !== t && v.id < t.id && !(/^(?:obj|obl)$/.test(v.deprel) && /^(?:what|who|whom|which)$/.test(word(v.form)))) v.head = t.id;
        Object.assign(t, {upos: 'VERB', head: verb.head, deprel: verb.deprel});
        Object.assign(verb, {head: t.id, deprel: 'xcomp'});
      }
      // The surgeon who did his bypass called, What she did shocked everyone: do helps no verb in the past, so it has the subject
      // and the object beside it for itself.
      for (const t of tokens) {
        const verb = /^(?:do|does|did)$/.test(word(t.form)) && t.deprel === 'aux' && tokens[t.head - 1];
        if (!verb || verb.id < t.id || !inflected(verb)) continue;
        const own = kids(verb).filter(v => v.id < verb.id), who = own.findLast(v => /^nsubj/.test(v.deprel) && v.id < t.id), what = own.find(v => word(v.form) === 'what' && v.id < (who?.id ?? 0));
        const noun = what ?? (/^acl/.test(verb.deprel) && who && /^(?:who|that|which)$/.test(word(who.form)) ? tokens[verb.head - 1] : undefined), above = noun && tokens[noun.head - 1];
        if (!noun || own.some(v => v.id > t.id && word(v.form) === "n't")) continue;
        for (const v of own) if (v !== what && v !== t && v.id > noun.id) Object.assign(v, {head: t.id}, v.id > t.id && /^nsubj/.test(v.deprel) && {deprel: 'obj'});
        Object.assign(t, {upos: 'VERB', head: noun.id, deprel: 'acl:relcl'});
        if (what) what.deprel = 'nsubj';
        else if (noun.deprel === 'obj' && undergoes.test(word(above?.form ?? ''))) Object.assign(verb, {head: above.id, deprel: 'xcomp'});
        else {
          const aux = above?.upos === 'AUX' && above.id < noun.id ? above : undefined, {head, deprel} = aux ?? noun;
          Object.assign(verb, {head, deprel});
          Object.assign(noun, {head: verb.id, deprel: 'nsubj'});
          if (aux) Object.assign(aux, {head: verb.id, deprel: 'aux'});
        }
      }
      // There won't be much left, There's not much left of it: much is what there is, and left is said of it.
      for (const t of tokens) {
        const much = tokens[t.id - 2], ahead = tokens.slice(0, Math.max(t.id - 2, 0)), is = ahead.findLast(v => be.test(word(v.form)) || clitic.test(word(v.form)));
        const there = is && ahead.find(v => word(v.form) === 'there' && [t.id, is.id].includes(v.head));
        if (word(t.form) !== 'left' || !there || !/^(?:much|more|little|enough)$/.test(word(much.form)) || !tokens.slice(is.id, much.id - 1).every(v => v === there || v.upos === 'ADV' || /^(?:n['’]t|not)$/i.test(v.form))) continue;
        if (is.head === t.id) Object.assign(is, {head: t.head, deprel: t.deprel});
        for (const v of tokens) if (v !== is && v !== much && v !== t && (v.head === much.id || v.head === t.id && (v.id < much.id || v.deprel === 'discourse'))) v.head = is.id;
        is.upos = 'VERB';
        Object.assign(there, {upos: 'PRON', head: is.id, deprel: 'expl'});
        Object.assign(much, {upos: 'PRON', head: is.id, deprel: 'nsubj'});
        Object.assign(t, {upos: 'VERB', head: much.id, deprel: 'acl'});
      }
      for (const t of tokens) {
        const verb = tokens[t.head - 1], before = tokens[t.id - 2];
        if (!verb) continue;
        // I got bitten: he who got it is the one who was bitten, as in We got bitten.
        const mine = t.upos === 'VERB' && t.deprel === 'xcomp' && /^(?:get|gets|got|gotten|getting)$/.test(word(verb.form)) && before === verb && (inflected(t) || samePast.test(word(t.form))) && !subject(verb) && kids(t).find(v => /^nsubj/.test(v.deprel) && v.id < verb.id);
        if (mine) {
          for (const v of kids(verb)) if (v !== t) v.head = t.id;
          Object.assign(t, {head: verb.head, deprel: verb.deprel});
          Object.assign(verb, {upos: 'AUX', head: t.id, deprel: 'aux:pass'});
          continue;
        }
        // Say hello: a cry that is said is what one says.
        if (t.upos === 'INTJ' && t.id === verb.id + 1 && /^(?:ccomp|discourse|advmod)$/.test(t.deprel) && /^(?:say|says|said|saying)$/.test(word(verb.form)) && /^(?:hello|hi|goodbye|bye|goodnight|yes|no|thanks|sorry|please|amen)$/.test(word(t.form))) Object.assign(t, {upos: 'NOUN', deprel: 'obj'});
        // You two are late, What were you two doing?: how many of you there are is a part of you.
        // But Send us one of them.
        if (t.upos === 'NUM' && before && /^(?:you|we|us|they|them)$/.test(word(before.form)) && before.head === t.head && before.deprel !== 'iobj' && !kids(t).length && /^(?:nsubj|obj|appos)$/.test(t.deprel)) {
          if (t.deprel === 'nsubj') before.deprel = 'nsubj';
          Object.assign(t, {head: before.id, deprel: 'flat'});
        }
        // There are fewer than ten left, We have only three left: nobody counts lefts.
        if (word(t.form) === 'left' && t.upos === 'NOUN' && before?.upos === 'NUM' && before.head === t.id) {
          Object.assign(before, {head: t.head, deprel: !/^(?:xcomp|advcl)$/.test(t.deprel) ? t.deprel : kids(verb).some(v => v.deprel === 'expl') ? 'nsubj' : 'obj'});
          Object.assign(t, {upos: 'VERB', head: before.id, deprel: 'acl'});
          for (const v of kids(t)) v.head = before.id;
          continue;
        }
        // Some things money can't buy: of a compound right before a verb of its own the last word is who does it.
        const compound = t.deprel === 'compound' && t.head === t.id + 1 && t.upos === 'NOUN' && nlp(t.form).has('#Plural') && kids(t).find(v => v.deprel === 'acl:relcl' && v.id > verb.id && !subject(v));
        if (compound) {
          const {head, deprel} = verb;
          for (const v of kids(verb)) if (v !== t) v.head = v.id < t.id ? t.id : compound.id;
          Object.assign(t, {head, deprel});
          Object.assign(verb, {head: compound.id, deprel: 'nsubj'});
          continue;
        }
        // There came a day when it stopped.
        if (t.deprel === 'obl:unmarked' && t.upos === 'NOUN' && verb.id < t.id && kids(verb).some(v => v.deprel === 'expl' && v.id < verb.id) && !subject(verb)) t.deprel = 'nsubj';
        // Rob, Sue and Tim left: what is joined to them without a word of its own is what they did.
        if (t.upos === 'VERB' && t.deprel === 'conj' && /^(?:PROPN|NOUN|PRON)$/.test(verb.upos) && verb.deprel === 'root' && !kids(t).some(v => v.deprel === 'cc' || /^nsubj/.test(v.deprel)) && before?.form !== ',' && kids(verb).some(v => v.deprel === 'conj' && v.id < t.id && kids(v).some(d => d.deprel === 'cc'))) {
          Object.assign(t, {head: 0, deprel: 'root'});
          for (const v of kids(verb)) if (v.id > t.id || v.id < verb.id && /^(?:discourse|advmod|cc)$/.test(v.deprel)) v.head = t.id;
          Object.assign(verb, {head: t.id, deprel: 'nsubj'});
          continue;
        }
        // Made us march: nobody makes them a name written small.
        if (t.upos === 'PROPN' && /^\p{Ll}/u.test(t.form) && t.deprel === 'obj' && before?.head === verb.id && before.upos === 'PRON' && /^i?obj$/.test(before.deprel) && causes.test(word(verb.form))) {
          Object.assign(t, {upos: 'VERB', deprel: 'xcomp'});
          before.deprel = 'obj';
        }
        // Can someone who speaks French help?: of two subjects the one right behind the verb of a clause is its object.
        const first = /^nsubj/.test(t.deprel) && kids(verb).find(v => /^nsubj/.test(v.deprel) && v.id < t.id), clause = first && kids(first).find(v => v.deprel === 'acl:relcl' && v.id > first.id && v.id < t.id);
        if (clause?.upos === 'VERB' && t.id < verb.id && !kids(clause).some(v => /^(?:obj|ccomp|xcomp)$/.test(v.deprel)) && tokens.slice(clause.id, t.id - 1).every(v => v.head === t.id)) Object.assign(t, {upos: t.upos === 'ADJ' ? 'NOUN' : t.upos, head: clause.id, deprel: 'obj'});
        // A boy that age can't drive, People your age sleep all day: an age sleeps no more than it drives.
        const noun = verb.deprel === 'acl:relcl' && tokens[verb.head - 1];
        if (noun && /^nsubj/.test(t.deprel) && /^(?:size|age|height|length|weight|width)$/.test(word(t.form)) && noun.upos === 'NOUN' && t.id > noun.id + 1 && tokens.slice(noun.id, t.id - 1).every(v => v.head === t.id)) {
          for (const v of kids(noun)) if (v.id > verb.id) v.head = verb.id;
          Object.assign(verb, {head: noun.head, deprel: noun.deprel});
          Object.assign(noun, {head: verb.id, deprel: 'nsubj'});
          Object.assign(t, {head: noun.id, deprel: 'flat'});
        }
        // Chapter three bored me: what stands right before a verb without a subject, and is no time, is its subject.
        if (t.deprel === 'obl:unmarked' && !t.time && kids(t).some(v => v.upos === 'NUM' && v.deprel === 'flat' && v.id === t.id + 1 && verb.id === v.id + 1) && verb.upos === 'VERB' && !subject(verb)) t.deprel = 'nsubj';
        // What kind of man does that?, Why do it?
        if (/^(?:it|this|that)$/.test(word(t.form)) && /^nsubj/.test(t.deprel) && /^(?:do|does|did)$/.test(word(verb.form)) && before === verb && !/^aux/.test(verb.deprel) && (!tokens[t.id] || tokens[t.id].upos === 'PUNCT' || word(verb.form) === 'do') && (kids(verb).some(v => /^nsubj/.test(v.deprel) && v.id < verb.id) || /^(?:why|not)$/.test(word(tokens[verb.id - 2]?.form ?? '')))) {
          t.deprel = 'obj';
          verb.upos = 'VERB';
        }
      }
      // That's what a gun's for, isn't it?, He asked what friends are for: with only for, like or about left behind it, be has what
      // stands before it for a subject, and what is asked of that one. The parser hangs these words in many ways.
      for (const t of tokens) {
        const outer = tokens.slice(0, t.id - 1).findLast(v => /^(?:VERB|AUX)$/.test(v.upos) || clitic.test(word(v.form)));
        if (word(t.form) !== 'what' || !outer) continue;
        let end = t.id;
        while (tokens[end] && (/^(?:DET|ADJ|NOUN|PROPN|NUM)$/.test(tokens[end].upos) || end === t.id && tokens[end].upos === 'PRON')) end++;
        const noun = tokens[end - 1], is = tokens[end], last = tokens[end + 1];
        if (noun === t || !/^(?:NOUN|PROPN)$/.test(noun.upos) && !/^(?:he|she|it|they|you|we)$/.test(word(noun.form)) || !/^(?:is|are|was|were|['’]s)$/i.test(is?.form ?? '') || !/^(?:for|like|about)$/.test(word(last?.form ?? '')) || tokens[last.id] && !/^(?:PUNCT|CCONJ)$/.test(tokens[last.id].upos)) continue;
        const asks = be.test(word(outer.form)) || clitic.test(word(outer.form)), group = tokens.slice(t.id - 1, last.id), said = tokens[outer.head - 1];
        // That's what a wife's for, you idiot: that be belongs to what, whoever is spoken to.
        if (asks && said && said !== t && outer.deprel === 'cop') {
          Object.assign(outer, group.includes(said) ? {head: group.map(v => tokens[v.head - 1]).find(v => v !== outer && !group.includes(v))?.id ?? 0} : {head: said.head});
          outer.deprel = outer.head ? 'parataxis' : 'root';
          for (const v of kids(said)) if (v.id < t.id) v.head = outer.id;
          // But That's what your sister is like, I'm afraid.
          const clause = said.upos === 'VERB' || kids(said).some(v => auxiliary(v) && v.id > last.id);
          if (!group.includes(said)) {
            if (!clause) for (const v of kids(said)) if (v.deprel === 'nsubj') v.deprel = 'det';
            Object.assign(said, {head: outer.id, deprel: clause ? 'parataxis' : said.upos === 'INTJ' ? 'discourse' : 'vocative'});
          }
        }
        if (!(asks && outer.head === t.id)) Object.assign(hang(tokens, t, outer), {deprel: asks ? 'nsubj' : 'obj'});
        for (const v of tokens) if (!group.includes(v) && v !== outer && v.id > last.id && group.includes(tokens[v.head - 1]) && v.upos !== 'PUNCT') v.head = t.id;
        for (const v of tokens.slice(t.id, noun.id - 1)) if (v.head === t.id || !group.includes(tokens[v.head - 1])) v.head = noun.id;
        t.upos = 'PRON';
        Object.assign(noun, {head: is.id, deprel: 'nsubj'});
        Object.assign(is, {upos: 'VERB', head: t.id, deprel: 'acl:relcl'});
        Object.assign(last, {head: t.id, deprel: 'case', upos: 'ADP'});
      }
      // Did any of the men you hired show up?: an auxiliary with a subject of its own lacks its verb. The parser hangs that one from the
      // clause before it.
      for (const aux of tokens) {
        const who = aux.upos === 'AUX' && helps.test(word(aux.form)) && !/^aux/.test(aux.deprel) && tokens.at(-1).form === '?' && kids(aux).find(v => /^nsubj/.test(v.deprel) && v.id > aux.id);
        const verb = who && tokens.findLast(v => v.upos === 'VERB' && /^(?:xcomp|ccomp|advcl)$/.test(v.deprel) && tokens[v.head - 1]?.deprel === 'acl:relcl' && within(v, who) && headword(v.form, 'verb') === word(v.form) && !kids(v).some(d => /^(?:nsubj|mark)/.test(d.deprel) || auxiliary(d)));
        if (!verb) continue;
        for (const v of kids(aux)) v.head = verb.id;
        Object.assign(verb, {head: aux.head, deprel: aux.deprel});
        Object.assign(aux, {head: verb.id, deprel: 'aux'});
      }
      // Building a nest takes weeks: what one builds has no place behind a noun.
      for (const t of tokens) if (t.upos === 'NOUN' && t.deprel === 'csubj' && /ing$/i.test(t.form)) t.upos = 'VERB';
      // Finding water took all day, Not knowing is worse: a verb with a tense and no subject has the -ing before it for one.
      for (const t of tokens) {
        const verb = /ing$/i.test(t.form) && t.upos === 'VERB' && (!t.head || tokens[t.head - 1].upos === 'PUNCT') && !kids(t).some(v => v.id < t.id && !/^(?:advmod|discourse|cc|punct)/.test(v.deprel)) &&
          kids(t).find(v => v.id > t.id && /^(?:[xc]comp|advcl|parataxis)$/.test(v.deprel));
        if (!verb || kids(verb).some(v => v.id < verb.id && /^(?:nsubj|expl|mark|cc)/.test(v.deprel)) || tokens.slice(t.id, verb.id).some(v => v.form === ',')) continue;
        const first = kids(verb).find(v => auxiliary(v) && v.id < verb.id) ?? verb, form = word(first.form);
        if (first === verb ? verb.upos !== 'VERB' || (samePast.test(form) ? !kids(verb).some(v => v.deprel === 'advmod' && v.id < verb.id) : headword(form, 'verb') === form) || /ing$/.test(form) || tokens[verb.id - 2].deprel === 'obj' && undergoes.test(word(t.form)) : !/^(?:is|are|was|were|has|had|does|did|wo|ca|do)$/.test(form) && !modal.test(form)) continue;
        hang(tokens, t, verb).deprel = 'csubj';
      }
      // Losing you would hurt: who stands right behind that -ing is no second subject.
      for (const t of tokens) {
        const lost = tokens[t.id - 2];
        if (/^nsubj/.test(t.deprel) && lost?.deprel === 'csubj' && lost.head === t.head && /ing$/i.test(lost.form) && t.id < t.head) Object.assign(t, {head: lost.id, deprel: 'obj'});
      }
      // Did you see the boat leave?, got the lights turned off: what somebody is made or seen to do, or what is done to a
      // thing, has no subject of its own. But I see people like it and I heard the king died tell what is so.
      for (const t of tokens) {
        const verb = tokens[t.head - 1];
        // Let something as small as a collar agitate us.
        if (t.deprel === 'advcl' && t.upos === 'VERB' && /^(?:let|ma[dk])/.test(word(verb.form)) && alone(t) && headword(t.form, 'verb') === word(t.form) && kids(verb).some(v => v.deprel === 'obj' && v.id > verb.id && v.id < t.id)) t.deprel = 'xcomp';
        const who = /^(?:[xc]comp|obj)$/.test(t.deprel) && kids(t).find(v => v.deprel === 'nsubj' && v.id < t.id);
        if (!who || t.upos !== 'VERB' || who.id < verb.id || kids(t).some(v => auxiliary(v) || v.deprel === 'mark')) continue;
        const single = who.upos === 'NOUN' && !nlp(who.form).has('#Plural') && !kids(who).some(v => v.deprel === 'conj');
        // He heard his name called: nobody calls but a person, and what can take an object lacks one here.
        const done = /^(?:hear|heard|see|saw|seen|feel|felt|find|found|watch(?:ed)?)$/.test(word(verb.form)) && who.upos === 'NOUN' && isThing(who) && !happens.test(word(t.form)) && !intransitive.test(word(t.form)) && !kids(t).some(v => /^(?:obj|xcomp|ccomp)$/.test(v.deprel) || v.id < who.id);
        const open = single || /^(?:me|him|her|us|them)$/.test(word(who.form)) || who.upos !== 'PRON' && /^(?:let|ma[dk]|watch)/.test(word(verb.form));
        // I'm touched you remembered.
        // We want those trees cut down.
        const cut = samePast.test(word(t.form)) && undergoes.test(word(verb.form)) && !/^ha/.test(word(verb.form)) && isThing(who) && !kids(t).some(v => v.deprel === 'obj');
        if (cut) { /* nobody else is said to cut them */ }
        else if (inflected(t) ? !done && !undergoes.test(word(verb.form)) && (t.deprel !== 'xcomp' || /^(?:i|you|he|she|we|they)$/.test(word(who.form))) : !open || !causes.test(word(verb.form)) || headword(t.form, 'verb') !== word(t.form)) continue;
        Object.assign(who, {head: verb.id, deprel: 'obj'});
        t.deprel = 'xcomp';
      }
      // I found a note slipped under it, Get the ring appraised: behind an object the participle is said of it.
      for (const t of tokens) if (/^(?:obj|ccomp)$/.test(t.deprel) && inflected(t) && alone(t) && tokens[t.head - 1].id < t.id && kids(tokens[t.head - 1]).some(v => v.deprel === 'obj' && v.id < t.id && !/^(?:what|who|whom|which)$/.test(word(v.form)) &&
        (!/^(?:you|it)$/.test(word(v.form)) || [causes, undergoes].some(kind => kind.test(word(tokens[t.head - 1].form)))))) t.deprel = 'xcomp';
      // I had the letter you wrote translated: the clause behind the noun ends before what is done to it.
      for (const t of tokens) {
        const clause = tokens[t.head - 1], verb = clause && tokens.findLast(v => v.id < clause.id && v.upos === 'VERB' && undergoes.test(word(v.form)));
        const noun = verb && kids(verb).find(v => v.deprel === 'obj' && v.id <= clause.id);
        const joined = /^(?:xcomp|advcl|obj|ccomp|acl:relcl)$/.test(t.deprel) && clause?.id === t.id - 1 ? clause : t.deprel === 'acl:relcl' && clause === noun && tokens[t.id - 2];
        if (!noun || !joined || joined === noun || !inflected(t) || !alone(t) || joined.upos !== 'VERB' || undergoes.test(word(joined.form)) || causes.test(word(joined.form)) || ![noun.id, verb.id].includes(joined.head) || !subject(joined)) continue;
        Object.assign(joined, {head: noun.id, deprel: 'acl:relcl'});
        Object.assign(t, {head: verb.id, deprel: 'xcomp'});
      }
      // A coin sewn into his coat saved him, There was a blade sewn up in it: a participle right behind a noun is said of it.
      for (const t of tokens) {
        const noun = tokens[t.id - 2], verb = tokens[t.head - 1];
        if (!inflected(t) || !/^(?:NOUN|PROPN|PRON)$/.test(noun?.upos) || noun.deprel !== 'nsubj') continue;
        if (t.deprel === 'csubj' && noun.head === t.id && verb.id > t.id && kids(t).every(v => v === noun || v.id > t.id)) Object.assign(noun, {head: verb.id});
        else if (t.deprel !== 'nsubj' || noun.head !== t.head || !alone(t)) continue;
        Object.assign(t, {head: noun.id, deprel: 'acl'});
      }
      // Have the men who robbed it been caught?, Isn't the man with the beard following us?, Is the key in the drawer?: an
      // auxiliary or be before a noun without a subject of its own asks about that noun, and what stands behind it is the predicate.
      for (const noun of tokens) {
        if (!/^(?:NOUN|PROPN|PRON)$/.test(noun.upos)) continue;
        // Did the wallet you found belong to Tom?: what somebody found is a clause of its own, and did helps the verb behind it.
        const inner = kids(noun).find(v => /^acl/.test(v.deprel) && v.upos === 'VERB' && kids(v).some(d => d.deprel === 'nsubj' && d.id > noun.id && d.id < v.id) && [v, ...kids(v).filter(d => /^[xc]comp$/.test(d.deprel))].some(c => kids(c).some(d => auxiliary(d) && d.id < noun.id)));
        const above = tokens[noun.head - 1];
        const main = inner && (noun.deprel === 'nsubj' && above.id > inner.id ? above : kids(inner).find(v => /^[xc]comp$/.test(v.deprel) && v.upos === 'VERB' && v.id > inner.id && !kids(v).some(d => /^(?:mark|nsubj)/.test(d.deprel))));
        if (main) {
          for (const v of [...kids(inner), ...kids(noun)]) if (v !== main && (v.id > main.id || auxiliary(v) && v.id < noun.id)) v.head = main.id;
          if (main !== above) Object.assign(main, {head: noun.head, deprel: noun.deprel}), Object.assign(noun, {head: main.id, deprel: 'nsubj'});
          continue;
        }
        const own = kids(noun), behind = own.filter(v => v.id > noun.id), be = own.find(v => v.deprel === 'cop' && v.id < noun.id);
        const helped = !be && behind.find(v => /^acl/.test(v.deprel) && v.upos === 'VERB' && kids(v).some(d => auxiliary(d) && d.id < noun.id));
        // Is this the picture taken in Paris?: the picture is what this is, so be is its own.
        const is = helped && own.some(v => /^nsubj/.test(v.deprel) && v.upos === 'PRON') && kids(helped).find(v => auxiliary(v) && v.id < noun.id && /^(?:is|are|was|were)$/.test(word(v.form)));
        if (is) {
          Object.assign(is, {head: noun.id, deprel: 'cop'});
          continue;
        }
        const asks = be && tokens.at(-1).form === '?' && own.some(v => /^(?:det|nmod:poss)$/.test(v.deprel)) && !own.some(v => /^(?:nsubj|expl|csubj|mark|case)/.test(v.deprel) || v.id < be.id && !/^(?:ADV|PUNCT|INTJ|CCONJ)$/.test(v.upos)) &&
          tokens.slice(be.id, noun.id - 1).every(v => own.includes(v) || within(v, noun)) && word(tokens[be.id]?.form ?? '') !== 'that';
        const cased = v => kids(v).filter(d => d.deprel === 'case');
        const said = helped || asks && (behind.find(v => /^nmod/.test(v.deprel) && !cased(v).length && !kids(v).some(d => d.deprel === 'punct')) ?? behind.find(v => v.deprel === 'acl' && !/^(?:nsubj)/.test(v.deprel)) ??
          // Was the letter you burned signed by him?
          behind.filter(v => v.deprel === 'acl:relcl' && subject(v)).flatMap(kids).find(v => /^(?:advcl|xcomp)$/.test(v.deprel) && v.id === v.head + 1 && inflected(v) && alone(v)) ??
          behind.findLast(v => v.deprel === 'nmod' && cased(v).length && !cased(v).some(d => word(d.form) === 'of')));
        if (!said) continue;
        Object.assign(said, {head: noun.head, deprel: noun.deprel});
        for (const v of own) if (v !== said && (v === be || /^(?:advmod|punct|discourse|cc|vocative)$/.test(v.deprel) && (v.id < noun.id && v.upos !== 'ADJ' || v.id > said.id || v.id === be?.id + 1 && v.upos === 'PART'))) v.head = said.id;
        Object.assign(noun, {head: said.id, deprel: 'nsubj'});
        if (be && said.upos === 'VERB' && !kids(said).some(v => v.deprel === 'mark')) be.deprel = inflected(said) ? 'aux:pass' : 'aux';
      }
      // Bats hunt at night, Will the girl with the violin play?: a noun right before a verb is no part of it. It is the subject,
      // or belongs to the one that stands before its preposition.
      for (const t of tokens) {
        const verb = tokens[t.id], first = verb && tokens.find(v => v.head === verb.id && v.id < t.id && v.deprel === 'case');
        if (t.deprel !== 'compound' || t.head !== verb?.id || !/^(?:NOUN|PROPN)$/.test(t.upos) || verb.upos !== 'VERB' || !/^(?:root|conj|parataxis|ccomp|advcl)$/.test(verb.deprel)) continue;
        const owner = kids(verb).find(v => /^nsubj/.test(v.deprel) && v.id < t.id);
        if (!owner) t.deprel = 'nsubj';
        else if (first?.id > owner.id) {
          Object.assign(t, {head: owner.id, deprel: 'nmod'});
          for (const v of tokens.slice(first.id - 1, t.id - 1)) if (v.head === verb.id) v.head = t.id;
        }
      }
      for (const t of tokens) settleBe(tokens, t, dictionary);
      for (const t of tokens) if (described(tokens, t)) t.upos = 'ADJ';
      for (const t of tokens) {
        const verb = tokens[t.head - 1];
        // Has to be kept shut, was found murdered: so is the one that is kept.
        if (t.upos === 'VERB' && t.deprel === 'xcomp' && (inflected(t) || samePast.test(word(t.form))) && alone(t) && verb.id < t.id && kids(verb).some(v => v.deprel === 'aux:pass') && !kids(t).some(v => v.deprel === 'obj')) t.upos = 'ADJ';
        // Leave me alone, She was left all alone: alone is how somebody is left, and in She lives alone how she lives.
        if (word(t.form) === 'alone' && t.deprel === 'advmod' && verb.id < t.id && /^(?:le(?:ave|aves|aving|ft)|(?:stay|remain|feel)(?:s|ed|ing)?|felt|let)$/.test(word(verb.form))) Object.assign(t, {upos: 'ADJ', deprel: 'xcomp'});
      }
      // You know what? Look, he's here. These only ask to be heard, as hey does, and nothing is looked at.
      for (const t of tokens) {
        const [before, next, after] = [t.id - 2, t.id, t.id + 1].map(i => tokens[i]), who = word(before?.form ?? '');
        const lead = who === 'you' ? tokens[before.id - 2] : before, opens = !lead || !/^(?:AUX|VERB|PART|ADP|DET)$/.test(lead.upos);
        const what = opens && word(next?.form ?? '') === 'what' && (!after || after.upos === 'PUNCT') && (word(t.form) === 'know' && who === 'you' || word(t.form) === 'guess' && who !== 'you');
        if (what) for (const v of who === 'you' ? [before, next] : [next]) Object.assign(v, {head: t.id, deprel: 'flat'});
        if (what) Object.assign(t, {upos: 'INTJ', deprel: 'discourse', finite: true});
        else if (t.upos === 'VERB' && word(t.form) === 'look' && next?.form === ',' && (!before || /^(?:PUNCT|CCONJ|INTJ)$/.test(before.upos) || before.deprel === 'vocative') || calls(tokens, t)) {
          // See, the trick is in the wrist: what the parser hangs from such a word stands by itself.
          const clause = !t.head && (kids(t).findLast(v => v.id > t.id && subject(v)) ?? kids(t).find(v => v.id > t.id && /^(?:VERB|AUX)$/.test(v.upos)));
          if (clause) {
            for (const v of kids(t)) if (v !== clause) Object.assign(v, {head: clause.id}, v.deprel === 'ccomp' && v.id < clause.id && {upos: 'AUX', deprel: 'cop'});
            Object.assign(clause, {head: 0, deprel: 'root'});
            t.head = clause.id;
          }
          Object.assign(t, {upos: 'INTJ', deprel: 'discourse', heard: true});
        }
      }
      settleGreetings(tokens);
      // Mother, never speak of him: one comma parts nobody from what he does, so she is told to.
      for (const t of tokens) {
        const comma = tokens[t.id], verb = tokens[t.head - 1], between = tokens.slice(t.id + 1, t.head - 1);
        if (t.deprel === 'nsubj' && (/^(?:NOUN|PROPN)$/.test(t.upos) || /^(?:you|every(?:one|body))$/.test(word(t.form))) && comma?.form === ',' && verb?.upos === 'VERB' && verb.id > comma.id && headword(verb.form, 'verb') === word(verb.form) && !samePast.test(word(verb.form)) &&
            between.length && between.every(v => v.head === verb.id && (v.upos === 'ADV' || /^(?:do|n['’]t|not)$/i.test(v.form))) && tokens.at(-1).form !== '?' &&
            tokens.slice(0, t.id - 1).every(v => /^(?:INTJ|PUNCT)$/.test(v.upos) || v.head === t.id && v.deprel === 'nmod:poss') && !kids(t).some(v => v.id > t.id && v.upos !== 'PUNCT')) t.deprel = 'vocative';
      }
      settleThereSaid(tokens);
      settleThereIs(tokens);
      settleSo(tokens);
      // We're all right now: that is how we are.
      for (const t of tokens) {
        const all = tokens[t.id - 2], be_ = tokens.slice(0, t.id - 2).findLast(v => v.upos !== 'ADV' && !/^(?:n['’]t|not)$/i.test(v.form));
        if (word(t.form) !== 'right' || word(all?.form ?? '') !== 'all' || t.upos !== 'ADV' || !be_ || !(be.test(word(be_.form)) || clitic.test(word(be_.form))) || !/^(?:VERB|AUX)$/.test(be_.upos) || auxiliary(be_)) continue;
        if (tokens[t.id]?.deprel === 'case') continue;
        const above = tokens[t.head - 1];
        if (above && above !== be_ && above !== all && above.id > t.id) hang(tokens, above, be_);
        hang(tokens, t, be_);
        Object.assign(t, {upos: 'ADJ', deprel: 'xcomp'});
        Object.assign(all, {head: t.id, deprel: 'advmod'});
      }
      // Look, boy his age, he's fine: nothing is done to anybody by a cry.
      for (const t of tokens) if (t.deprel === 'obj' && tokens[t.head - 1]?.upos === 'INTJ') t.deprel = 'dep';
      for (const t of tokens) {
        const next = tokens[t.id], before = tokens[t.id - 2], head = tokens[t.head - 1], after = word(next?.form ?? '');
        // Tell Beth I'm on my way: I am no part of her name.
        if (t.deprel === 'flat' && /^(?:i|he|she|we|they)$/.test(word(t.form)) && next?.start === t.end && /^['’]/.test(next.form)) {
          Object.assign(next, {upos: 'AUX', head: head.head, deprel: 'ccomp'});
          Object.assign(t, {head: next.id, deprel: 'nsubj'});
        // Come down here and Get in here both name one place. The parser hangs the first word on here in the one and on the verb in the other.
        } else if (/^(?:up|down|in|out|over|back)$/.test(word(t.form)) && before === head && head?.upos === 'VERB' && /^(?:here|there)$/.test(after) &&
            next.upos === 'ADV' && next.head === head.id && !capital.test(next.form) && [word(head.form), ...dictionary?.roots.get(word(head.form)) ?? []].some(root => root !== 'turn' && travels.test(root))) {
          Object.assign(t, {upos: 'ADV', head: next.id, deprel: 'advmod'});
          next.deprel = 'advmod';
        }
        // Now and then, once in a while: what the dictionary lists as one adverb is one, however its words hang from the verb.
        for (const {words, pos} of dictionary?.heads.get(word(t.form))?.get(after) ?? []) {
          const run = tokens.slice(t.id - 1, t.id - 1 + words.length), top = run.filter(v => !run.includes(tokens[v.head - 1]));
          if (pos !== 'adv' || top.length < 2 || run.length < words.length || run.some((v, i) => word(v.form) !== words[i]) ||
              top.some(v => v.head !== top[0].head || !/^(?:advmod|obl|cc|conj)/.test(v.deprel)) ||
              tokens.some(v => v.start > t.start && !run.includes(v) && run.includes(tokens[v.head - 1]) && v.deprel !== 'punct')) continue;
          Object.assign(t, {upos: 'ADV', head: top[0].head, deprel: 'advmod'});
          for (const v of run.slice(1)) Object.assign(v, {head: t.id, deprel: 'fixed'});
        }
      }
      settleTree(tokens);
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
    const listedParticle = dictionary && ((verb, part) => {
      // Go under is listed as a verb of two words.
      const takes = lemma => dictionary.heads.get(lemma)?.get(part)?.some(e => hasParticle(e.frame) || hasParticlePrefix(e) || part === 'under' && e.pos === 'verb' && e.words.length === 2);
      return takes(verb) || dictionary.roots.get(verb)?.some(takes);
    });
    const turns = prepareUtterances(text, previousCue);
    for (let i = 0; i < turns.length; i++) {
      const {text: raw, start, prefix} = turns[i];
      const parsed = parse?.[i] && settleParse(parse[i], dictionary, prefix);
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
      const spaced = unmark(raw);
      const original = (raw.slice(0, prefix) + text.slice(start, start + raw.length - prefix)).split('')
        .map((c, i) => raw[i] === dot || raw[i] === twice ? spaced[i] : c).join('');
      const source = parsed || dictionary ? original : raw;
      const sentences = structureSentences(raw, original, prefix);
      const sentenceAt = a => sentences.find(sentence => a >= sentence.start && a < sentence.end);
      const pending = [];
      const recordPredicate = a => {
        const sentence = sentenceAt(a);
        if (sentence?.reason === 'no-predicate') sentence.reason = null;
      };
      const ignore = () => {};
      const collect = (kind, label, ranges) => {
        if (structureKinds.has(kind)) pending.push({kind, label, ranges});
        else add(kind, label, ranges);
      };
      const evidence = analyzeUtterance(raw, dictionary && !singing.test(source) ? dictionary : undefined, collect, target, parsed, source, prefix, parsed ? ignore : recordPredicate, dictionary?.roots);
      const settled = parsed && settleClitics(parsed, evidence.clitics);
      if (settled) {
        // Staying in Brooklyn + Very well.: behind a capital only a name goes on with the verb of the last line.
        const lead = settled.flatMap(({tokens}) => tokens).find(t => t.start >= prefix && t.upos !== 'PUNCT');
        const anew = prefix && lead && /^\p{Lu}/u.test(lead.form) && lead.upos !== 'PROPN' && lead.form !== 'I';
        for (const {tokens} of settled) for (const token of tokens) {
          if (anew && token.start < prefix) continue;
          if (sentenceAt(token.start)?.reason === 'no-predicate' && (token.finite || parsedPredicate(token, tokens))) recordPredicate(token.start);
        }
      }
      // Keep the lexical context unchanged; only structure treats earlier ellipses as pauses. It was... adequate. goes on, and
      // a capital begins anew: We could always... Why me?
      const first = sentences[0];
      if (first?.start === 0 && first.reason === 'no-predicate' && !start && /^[^\p{L}]*\p{Ll}/u.test(raw.slice(prefix)) && !speaker.test(original)
        && !singing.test(original) && /\.{2,}|…/.test(previousCue ?? '')) {
        const context = previousTail(previousCue, completeEnding);
        if (context.length > Math.max(0, prefix - 1)) {
          const joined = context + ' ' + raw.slice(prefix, first.end);
          analyzeUtterance(joined, undefined, ignore, ignore, [], joined, 0, () => { first.reason = null; });
        }
      }
      if (settled) {
        for (const [kind, annotations] of Object.entries(mapDependencies(settled, source, {prefix, verbs: evidence.groups, listedParticle}))) {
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
        // [Maeve] / the boat: a slash stands between words that are said, not behind who says them.
        const before = kind === 'boundary' ? original.slice(0, ranges[0][0]).trimEnd().length : 0;
        if (before > prefix && raw[before - 1] === ' ') continue;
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

  function analyzeUtterance(text, dictionary, add, target, parsed, source, prefix, finite, roots) {
      // Compromise treats newlines as sentence breaks; preserve offsets across visual wrapping. It has its own mind about
      // Call Al. Tell him., so every sentence that ends here gets one.
      const whole = text.replace(/[\r\n\u2028]/g, ' ').replace(/\u2029|(?<=(?<![.…])[.!?]["”’')\]]*) /g, '\n').replaceAll(dot, '.');
      text = unmark(text);
      const doc = nlp(whole);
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
      const evidence = parsed && verbEvidence(parsed, text, prefix, roots);
      for (const sentence of sentences) {
        const visible = [], grammar = [];
        for (const term of sentence.terms) {
          const start = term.offset.start, end = start + term.offset.length;
          if (term.text) {
            const token = {word: word(term.text), tags: term.tags, start, end};
            if (dictionary) visible.push({...token, id: term.id, ...token.word === '&' && {word: 'and', joint: true}});
            grammar.push({...token, word: term.implicit && tag(term, 'Verb') && token.word !== "let's" && !/^(?:gonna|gotta|hafta)$/.test(token.word) ? term.implicit : token.word,
              index: grammar.length});
          } else if (tag(term, 'Verb')) {
            const suffix = text.slice(Math.max(0, start - 3), start).match(/['’](?:ve|d|ll|re|m|s)$/i)?.[0];
            if (suffix) grammar.push({word: term.implicit, suffix: word(suffix), tags: term.tags,
              start: start - suffix.length, end, index: grammar.length});
          }
        }
        verbChunks(evidence ? evidence.align(grammar) : grammar, text, sentence.text.endsWith('?'), add, finite, evidence, prefix);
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
      return evidence;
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
  const adjectival = t => /^(?:ADJ|ADV)$/.test(t?.upos);
  // Kinds of nouns come from their own leading senses, never from a list of nouns.
  function isKind(form, index, pattern, count = 1) {
    const noun = word(form || ''), kind = new RegExp(pattern);
    return !!index.entries[(index.forms[noun+'|noun'] || noun)+'|noun']?.slice(0,count).some(sense => kind.test(sense));
  }
  function personObject(t, index) {
    const noun = word(t.object || '');
    // My Kindle is a thing; only a bare name is a person.
    return !t.objectDet && (t.objectPos === 'PROPN' || t.objectPos === 'NOUN' && /^\p{Lu}/u.test(t.object) &&
      !index.entries[noun+'|noun'] && !index.forms[noun+'|noun']) || /^(?:me|you|him|her|us|them|(?:some|every|any|no)(?:one|body))$/i.test(t.object) ||
      nlp('the ' + (index.forms[noun + '|noun'] || noun)).has('(#Person|#Actor)');
  }
  // General Webb and Yes, Major! are officers, a General Election is not.
  function titled(t, before, after, index) {
    const next = after.match(/^[A-Z][\p{L}'’]+/u)?.[0];
    return (next ? !isKind(next,index,'') || nlp(next).has('#Person') : after.startsWith(',') || !!before && /^(?:[.!?…]|$)/.test(after)) &&
      capital.test(t.surface) && nlp(t.surface + ' Smith').has('^#Honorific');
  }
  // Worry and freak out feel something or make somebody feel it, and hide goes out of sight or puts something there.
  // An object asks for the second.
  function withObject(senses, endings) {
    const made = senses.find(sense => endings.some(([own,done]) => sense !== senses[0] && sense === senses[0].replace(new RegExp(own+'$'),done)));
    return made ? [...new Set([made,...senses])] : senses;
  }
  const clauseEnd = /[.,!?;:…—–"“”()[\]♪]|\n\s*[-‐]/;
  const unitsOf = text => text.replace(/\bcouple of\b/gi,'few').match(/\$|[\p{L}\d]+(?:['’][\p{L}\d]+)*/gu) || [];
  const determiner = /^(?:an?|the|this|that|these|those|some|any|no|another|my|your|his|her|its|our|their)$/;
  // The sense that dict/choices.csv picks for the words beside this one, written around its place:
  // "~ of", "tell [person] ~". Beside a verb stand also its subject and object, however far away, and
  // beside a noun the verb that takes it.
  function chosenSense(t, before, after, key, index) {
    // Minutes is an entry of its own, but ten minutes are still time.
    const singular = w => w.replace(/s$/,'');
    const ofKind = (name, form) => [form,singular(form)].some(noun => isKind(noun,index,...index.kinds[name]));
    const possessive = w => /^(?:my|your|his|her|its|our|their)$/.test(w) ||
      /['’]s$/.test(w) && !/^(?:it|he|she|that|there|here|what|who|where|how|let)['’]s$/.test(w);
    const fits = (name, form, related) => {
      const w = word(form).replace(/'(?:re|ll|ve|m|d)$/,''), noun = w.replace(/['’]s$/,'');
      if (name === "one's") return possessive(w);
      if (name === '[number]') return /^\d/.test(w) || quantity.test(w);
      const object = related && form === t.object;
      // It got dark, but She got a letter.
      if (name === '[state]') return t.becomes;
      if (name === '[object]' || name === '[none]') return name === '[object]' && object;
      if (name === '[thing]') return object && /^(?:NOUN|PROPN)$/.test(t.objectPos) && (!!t.objectDet || /s$/.test(w)) &&
        !personObject(t,index) && !ofKind('time',form);
      // Nothing is lost: a pronoun is no name for the capital of its sentence.
      const person = object ? personObject(t,index) : personObject({object:noun},index) ||
        /^\p{Lu}/u.test(form) && ['noun','pron','det'].every(pos => !index.entries[noun+'|'+pos]) && !index.forms[noun+'|noun'];
      if (name === '[person]') return person || /^(?:i|he|she|we|they|who)$/.test(w);
      if (name[0] === '[') return !(object && person) && ofKind(name.slice(1,-1),noun);
      return [w,noun,singular(w),index.forms[w+'|noun'],index.forms[w+'|verb'],index.forms[w+'|adj']].includes(name) || name === 'not' && /n['’]t$/.test(w);
    };
    const stands = (names, words, related) => {
      let at = 0;
      return names.every((name,i) => {
        if (name === '.') return at === words.length && (words !== left || begins);
        // What's it called?, a man called Tom: before a verb, be stands for all that makes it passive, wherever it is.
        if (name === 'be' && !i && words === left && t.pos === 'verb') return t.undergoes;
        // Keep out breaks off where the next subtitle can still name whom.
        if (name === '[none]') return t.objectless && !!after;
        if (!i && related && fits(name,related,true)) {
          at = words.indexOf(related)+1;
          return true;
        }
        // An article or an adjective may come before the noun.
        const describes = w => determiner.test(w) || quantity.test(w) || !!index.entries[w+'|adj'];
        if (name[0] === '[') while (at < words.length && !fits(name,words[at]) && describes(word(words[at]))) at++;
        // Read backwards they come behind it: how did your brother make out.
        else if (words === left && names[i-1]?.[0] === '[') while (at < words.length && !fits(name,words[at]) && describes(word(words[at]))) at++;
        return at < words.length && fits(name,words[at++]);
      });
    };
    const left = unitsOf(before.split(clauseEnd).at(-1)).reverse(), right = unitsOf(after.split(clauseEnd)[0]);
    // A comma ends a clause, but no sentence begins behind it.
    const begins = !/[,;:][^.!?…]*$/.test(before);
    const near = t.pos === 'noun' ? t.verb : t.subject, begun = new Map();
    // Lunch plans are no lunch, and who serves the king some wine doesn't serve the king: a noun by itself behind a verb is its object.
    // The computer charged me twice: whoever stands right behind the verb is an object too.
    const elsewhere = tail => t.pos === 'verb' && !t.undergoes && (!tail.length && /^(?:me|you|him|her|us|them)$/i.test(right[0]) || right.includes(t.object)) && (!tail.length || tail.length === 1 && (tail[0][0] === '[' || !!index.entries[tail[0]+'|noun']) && ![true,false].some(related => fits(tail[0],t.object,related)));
    // I got here late, but What have you got here? Whoever has something is not said to be anywhere.
    const has = tail => t.pos === 'verb' && !t.objectless && /^(?:home|here|there)$/.test(tail.join(' '));
    let best, most = 0;
    for (const [beside,sense] of index.choices[key]) {
      const [head,tail] = beside.split('~').map(side => side.split(' ').filter(Boolean));
      // The longer row is the closer one, a word is closer than a kind, and [thing] is only what is left. Whether there
      // is an object at all says the least.
      const weight = [...head,...tail].reduce((n,name) => n+(/^\[(?:object|none)\]$/.test(name) ? .5 : name === '[thing]' ? 1 : name[0] === '[' ? 3 : 4),0);
      const demonstrativeObject = t.pos === 'verb' && tail.length === 1 && /^(?:this|that)$/.test(tail[0]);
      if (weight > most && (!demonstrativeObject || t.object && fits(tail[0],t.object,true)) &&
          !elsewhere(tail) && !has(tail) && stands(head.reverse(),left,near) && stands(tail,right,t.object)) {
        most = weight;
        const senses = sense.split('|');
        best = {senses,focus:senses.length,loose:weight < 1};
      } else if (!head.length && tail.length > 1 && tail[0][0] === '[') {
        const senses = begun.get(tail[0]) || new Set();
        for (const option of sense.split('|')) senses.add(option);
        begun.set(tail[0],senses);
      }
    }
    // He served ten years leaves open what the longer rows tell apart, in prison or in the army: it is one of those.
    if (!best) for (const [name,senses] of begun) if (senses.size > 1 && stands([name],right,t.object)) return {senses:[...senses],focus:senses.size};
    return best;
  }
  // The senses of a word in the order that the words beside it ask for, if they ask for any. The others follow.
  function beside(t, lemma, index, text) {
    const key = lemma + '|' + t.pos, chosen = index.choices?.[key] &&
      chosenSense(t,text.slice(0,t.ranges[0][0]).trimEnd(),text.slice(t.ranges.at(-1)[1]).trimStart(),key,index);
    return chosen && {senses:[...new Set([...chosen.senses,...index.entries[key]])],focus:chosen.focus,loose:chosen.loose,open:true};
  }
  const start = '(?:^|[.!?,;—-]\\s*|\\b(?:and|but|so|because|that|if|how)\\s+)', somebody = '(?:i|you|we|they|he|she)';
  const always = '(?:\\s+(?:really|still|just|do|also|kinda|so|already|always|never))*$';
  const misses = new RegExp(`(?:${start}|\\b(?:do|does|will|would)\\s+)${somebody}(?:['’](?:ll|d)|\\s+(?:will|would|won['’]t)|(?:['’](?:m|re|s)|\\s+(?:am|are|is))\\s+(?:gonna|going\\s+to))?${always}`,'i');
  const hasMissed = new RegExp(`(?:${start}${somebody}(?:['’](?:ve|s)|\\s+(?:have|has))|\\b(?:have|has)\\s+${somebody})${always}`,'i');
  // What the place in the sentence, the punctuation or a capital decides, not the words beside it.
  // Only reinterpret an attested entry. Punctuation matters: 'right here',
  // 'the right turn' and 'Right, ...' have different functions in dialogue.
  function conversationalSense(w, before, after, t, context, lemma, senses, index) {
    const edge = !before || /[.!?,:;\]"“—-]$/.test(before);
    const end = !after || /^[.,!?:;…—-]/.test(after);
    if (w === 'free' && /[-‐‑]$/.test(before) && senses.includes('없는')) return '없는';
    if (end && (edge || /\boh$/i.test(before)) && /^(?:shit|damn|dammit|goddammit|fuck|crap|hell|bollocks|bullshit)$/.test(w))
      return /^(?:bollocks|bullshit)$/.test(w) ? context.swearNonsense : context.swearFrustration;
    if (/^(?:hell|heck|fuck)$/.test(w) && /\b(?:what|who|where|when|why|how) (?:in )?the$/i.test(before)) return context.questionIntensifier;
    if (/^(?:damn|damned|fucking|freaking|goddamn|bloody)$/.test(w)) {
      if (w !== 'bloody' && !end && /\b(?:the|this|that|these|those|my|your|his|her|our|their|a)$/i.test(before) && t.deprel !== 'advmod') return context.curseModifier;
      if (t.deprel === 'advmod' || /\b(?:so|too|pretty)$/i.test(before) && !end) return context.degreeIntensifier;
      // The parser takes what is left of fuckin' for a verb or a noun.
      if ((t.deprel === 'amod' || t.cut && !end) && w !== 'bloody') return context.curseModifier;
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
    // Lights, camera, action! is a call as well.
    if (edge && (!before.endsWith(',') || w === 'action') && end && Object.hasOwn(context.replies,w)) return context.replies[w];
    if (w === 'dead' && t.deprel === 'advmod' && adjectival(t.parent)) return context.deadModifier;
    if (w === 'dear' && edge && /^[A-Z]/.test(after)) return context.dearLetter;
    if (w === 'bloody' && t.deprel === 'amod') return context.bloodyModifier;
    if (t.pos === 'noun') {
      if (/^(?:lord|lady|sir|miss)$/.test(w) && /^[A-Z][a-z]/.test(after) && /^[A-Z][a-z]/.test(t.surface))
        return context.titles[w];
      if (w === 'father' && t.upos === 'PROPN' && /^[A-Z]/.test(after)) return context.fatherTitle;
      if (w === 'cabinet' && /^[A-Z][a-z]/.test(t.surface)) return context.cabinetOffice;
      if (w === 'apple' && t.upos === 'PROPN' && capital.test(t.surface)) return context.appleCompany;
      if (w === 'cheers' && end) return context.cheersReply;
    }
    // Whatever is one's own is longed for, and so is what somebody misses, will miss or has missed. The rest went by,
    // and so does a train or a show, unless somebody misses it now.
    if (t.pos === 'verb' && lemma === 'miss' && /^(?:NOUN|PROPN)$/.test(t.objectPos) && !personObject(t,index)) {
      const longed = w === 'missed' ? hasMissed.test(before) : /^miss(?:es)?$/.test(w) && misses.test(before);
      const passes = ['vehicle','event'].some(name => isKind(t.object,index,...index.kinds[name]));
      const now = /^miss(?:es)?$/.test(w) && !/(?:['’](?:ll|d)|\b(?:will|would|won['’]t|gonna|going\s+to|(?:if|when|unless)\s+\w+))(?:\s+\w+)?$/i.test(before);
      if (passes ? !longed || !now && !index.forms[word(t.object)+'|noun'] : t.indefinite || t.objectDet !== 'nmod:poss' && !longed)
        return [...context.missChance,senses[0]];
    }
    if (w === 'right' && /,$/.test(before) && after.startsWith('?')) return context.rightTag;
    if (w === 'right' && t.deprel === 'advmod' && t.parent?.upos !== 'VERB' && t.parent?.ranges[0][0] > t.ranges[0][0]) return context.rightLocation;
    if (/^(?:hell|heck|fuck)$/.test(w) && /\bthe$/i.test(before) && /^(?:out|off|away|up|down)\b/i.test(after)) return context.particleIntensifier;
    if (w === 'please' && (edge || end) && !/^(?:me|him|her|them|us|yourself)\b/i.test(after)) return context.politePlease;
    if (w === 'pardon' && end && edge) return after.startsWith('?') ? context.pardonQuestion : context.pardonMe;
    if (w === 'sure' && edge && end) return context.sureReply;
    if (w === 'fine' && edge && end) return context.fineReply;
    if (w === 'enough' && edge && end) return context.enoughStop;
    if (w === 'look' && edge && after.startsWith(',')) return context.lookAttention;
    if (end && (edge || t.deprel === 'vocative' || /\b(?:hey|hi|oh)$/i.test(before))) {
      if (w === 'so') return after.startsWith('?') ? context.soQuestion : context.soTransition;
      if (w === 'boy' && edge && after.startsWith(',')) return context.boyExclamation;
      if (w === 'son' || w === 'kid') return context.childAddress;
      if (w === 'morning' && !/^\?/.test(after)) return context.morningGreeting;
      // The parser calls the like of a pause an interjection, and its own readings are tried in turn.
      if (w === 'well' || w === 'like' && t.upos === 'INTJ' && t.pos === 'conj') return context.pause;
      if (w === 'right') return after.startsWith(',') ? context.rightTransition : context.rightReply;
    }
    // Pop, wait! and I told Pop are about a father, whatever pop means first.
    if (t.pos === 'noun' && !t.modifiesNext && !/^[A-Z]/.test(after) && (address || capital.test(t.surface) && !t.determined && /[a-z\d,;]$/.test(before))) {
      const kin = senses.filter(sense => new RegExp(index.kinds.family[0]).test(sense));
      if (kin.length) return kin;
    }
    if (w === 'mean' && /(?:^|[.!?,:;\]—-]\s*)i$/i.test(before) && after.startsWith(',')) return context.iMean;
    if (w === 'course' && edge && /^not\b/i.test(after)) return context.ofCourse;
    if (w === 'ex' && /^-\p{L}/u.test(after)) return context.exPrefix;
    // This better be good: nothing but advice stands before a bare be.
    if (w === 'better' && (/^be\b/i.test(after) || /\b(?:had|i|you|we|he|she|they|it|that|this|these|those|there|[a-z]+['’]d)$/i.test(before) &&
      (t.beforeVerb || /^not\b/i.test(after)))) return context.hadBetter;
    if (w === 'miss' && /^\p{Lu}\p{Ll}/u.test(after) && t.surface === 'Miss') return context.titleMiss;
    if (w === 'lord' && /\bmy$/i.test(before)) return context.titleLord;
    if (w === 'why' && /\b(?:that|this|which|it)(?:['’]s| is| was)$/i.test(before)) return context.reasonWhy;
    if (t.beforeInfinitive && /^to\b/i.test(after)) {
      if (have.test(w)) return context.haveTo;
      if (w === 'going') return context.goingTo;
      if (w === 'used' && !/(?:\b(?:am|is|are|was|were|be|been)|['’](?:m|s|re))$/i.test(before)) return context.usedTo;
    }
    if (w === 'known' && /(?:\b(?:be|is|are|was|were|been)|['’]s)$/i.test(before)) return context.beKnown;
  }

  function displaySenses(target, index, text, {context:gloss, shortNounLength}) {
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
      // Born is no form of a verb that the dictionary has: what it lists as an adjective alone is one behind be, too.
      if (pos === 'verb' && index.entries[surface+'|adj'] && !index.entries[surface+'|verb'] && !index.forms[surface+'|verb']) pos = 'adj';
      if (target.upos === 'PROPN' && /^[A-Z][a-z]/.test(target.surface) && personalNames.has(surface) &&
        !/\b(?:a|an|the|my|your|his|her|our|their|this|that|last|next|in|on)$/i.test(before)) return;
      if (pos === 'noun' && !(target.upos === 'NOUN' && /^[a-z]/.test(target.surface)) && /^(?:will|can|may|might|would|could|should|shall|anyone|someone|everyone|anything|something|everything)$/.test(surface)) return;
      if (surface === 'there' && /^(?:is|are|was|were|(?:must|may|can|might|will)\s+be)\b/i.test(after)) return;
      if (pos !== 'other' && /^(?:here|there|later|just)$/.test(surface)) pos = 'adv';
      if (surface === 'next' && pos === 'noun') pos = 'adj';
      // He opened the safe: with an article and no noun behind it, the word is the noun.
      if (pos === 'adj' && index.entries[surface+'|noun'] && (titled(target,before,after,index) ||
        target.determined && /^(?:i?obj|obl|nmod|nsubj)/.test(target.deprel))) pos = 'noun';
      // Our elected leaders: in front of a noun the participle describes, if the dictionary knows it as an adjective.
      if (pos === 'verb' && target.deprel === 'amod' && !target.object && index.entries[surface+'|adj']) pos = 'adj';
      // In dialogue broke can describe a person's finances or a nonworking device.
      if (/^(?:hurt|broke)$/.test(surface) && pos === 'verb' && target.passive && !target.object && index.entries[surface+'|adj']) pos = 'adj';
      // A patient man is none of the patients: what is somebody itself describes a person, if the word can.
      if (pos === 'noun' && target.deprel === 'compound' && index.entries[surface+'|adj'] && index.kinds?.human &&
        [surface,target.parent?.surface].every(noun => isKind(noun,index,...index.kinds.human))) pos = 'adj';
      // Miss takes an object, so whoever is missing without one is gone.
      if (surface === 'missing' && pos === 'verb' && !target.object && target.deprel !== 'acl:relcl' && index.entries['missing|adj']) pos = 'adj';
      if (pos === 'noun' && /^(?:good|okay|sure|pretty|nice|cool|sorry|great|wrong|right|alright)$/.test(surface) &&
        !/\b(?:a|the|my|your)$/i.test(before) && index.entries[surface+'|adj']) pos = 'adj';
      if (surface === 'miss' && target.surface === 'Miss' && /^[A-Z][a-z]/.test(after)) pos = 'noun';
      if (surface === 'well' && index.entries['well|adj'] && /^(?:enough|again|today)\b/i.test(after) &&
        /(?:\b(?:be|is|are|was|were|been|feel|feeling)|['’](?:s|m|re))(?:\s+(?:not|yet|very|quite|still))*$/i.test(before)) pos = 'adj';
      if (surface === 'mean' && pos === 'adj' && /\b(?:it|that|this|you)$/i.test(before)) pos = 'verb';
      // A group infinitive can include other words. Prefer the attested single-word form.
      const base = surface.replace(/'s$/, '');
      const root = pos === 'verb' && target.root || index.forms[base + '|' + pos];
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
    if (!expression && ranges && text) {
      const chosen = beside({...target,pos},lemma,index,text);
      if (chosen) return {lemma,pos,...chosen};
      const context = conversationalSense(surface,before,after,target,gloss,lemma,senses,index);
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
    // Promote a reviewed sense only when its place in the clause supports it.
    let preferred;
    if (surface === 'afraid' && /\bi(?:['’]m| am)$/i.test(before) &&
      /^(?:that|i|you|we|they|he|she|it|there|not|so|the|this|these|those)\b/i.test(after)) preferred = gloss.afraidIntro;
    if (surface === 'cool' && /^(?:[?.!,]|$)/.test(after) &&
      /(?:\b(?:that|this|it|we|you|is|are)|['’](?:s|re))$/i.test(before)) preferred = gloss.coolAgreement;
    if (lemma === 'count' && !target.object) {
      if (/\b(?:that|it|this|those|these|doesn't|don't|didn't)$/i.test(before)) preferred = gloss.countQualified;
      else if (/\b(?:every|each)\s+\w+$/i.test(before)) preferred = gloss.countImportance;
    }
    if (lemma === 'copy' && /\b(?:do you|can you|i)$/i.test(before) && /^[.?!]/.test(after)) preferred = gloss.copyRadio;
    if (lemma === 'see' && /^(?:[.!?]|$)/.test(after) && /\bi$/i.test(before)) preferred = gloss.seeUnderstood;
    if (lemma === 'get' && surface === 'got' && /(?:\b(?:have|has)(?:\s+\w+)?|['’](?:s|ve))$/i.test(before)) preferred = gloss.gotPossession;
    if (preferred && senses.includes(preferred)) return {lemma, pos, senses: [preferred, ...senses.filter(s => s !== preferred)]};
    return {lemma, pos, senses: pos === 'verb' && target.object ? withObject(senses,gloss.causative) : senses};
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
      if (index) Object.assign(hit, {meanings, senses, focus:display?.focus, open:display?.open, ranges:target.ranges, surface, expression:!!target.expression});
      hits.push(hit);
    }
    return {source: index ? 'meanings' : dictionary ? 'wiktionary' : 'unavailable',
      queried: targets.length, hits};
  }

  // A headword for one form, so that inflections missing from the dictionary still share it.
  // Every rule about a verb asks for it, and Compromise takes a millisecond to tell. It makes wanna a form of want to.
  const infinitives = new Map([['wanna', 'wanna']]);
  function headword(surface, pos) {
    const form = word(surface);
    if (pos === 'verb') {
      // Slacken and thicken are no participles of slack and thick: a participle is that of a verb, and no adjective is one.
      if (!infinitives.has(form)) infinitives.set(form, /en$/.test(form) && nlp(form.slice(0, -2)).has('#Adjective') ? form : nlp(form).tag('Verb').verbs().toInfinitive().text() || form);
      return infinitives.get(form);
    }
    const terms = nlp(form);
    if (pos === 'noun' && terms.has('#Plural')) return terms.nouns().toSingular().text() || form;
    return form;
  }

  const api = {analyze, prepareUtterances, indexExpressions, lookup, headword, isKind, isPerson:personObject, withObject, beside, settleParticles, settleEcho, settleParse, tagWords, categories, captions, helping};
  if (typeof module === 'object') module.exports = api;
  else globalThis.SubLineAnalysis = api;
})();
