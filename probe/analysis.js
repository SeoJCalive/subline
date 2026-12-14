(() => {
  const nlp = typeof module === 'object' ? require('./vendor/compromise.js') : globalThis.nlp;
  const categories = ['verb', 'form', 'role', 'boundary', 'chunk', 'expression', 'feeling'];
  const word = text => text.toLowerCase().replaceAll('’', "'");
  const be = /^(?:am|is|are|was|were|be|been|being)$/;
  const have = /^(?:have|has|had)$/;
  const support = /^(?:do|does|did)$/;
  const modal = /^(?:will|shall|would|can|could|should|may|might|must|ought)$/;
  const past = /^(?:was|were|had|did)$/;
  const particle = /^(?:up|down|out|off|on|over|away|back|around|through|along|apart|aside|in|by|together)$/;
  const possessive = /^(?:my|your|his|her|its|our|their|.+['’]s)$/;
  const person = /^(?:me|you|him|her|us|them|someone|somebody)$/;
  const tag = (term, name) => term?.tags.includes(name);
  const predicate = term => term && (tag(term, 'Verb') && !tag(term, 'Particle') && term.word !== 'to'
    || !tag(term, 'ProperNoun') && (be.test(term.word) || modal.test(term.word) || support.test(term.word) || have.test(term.word)));
  const gerund = term => term?.word === 'being' || tag(term, 'Gerund')
    || tag(term, 'Auxiliary') && term.word.endsWith('ing');
  const participle = term => term && (tag(term, 'PastTense') || tag(term, 'Participle')
    || /^(?:been|done|gone|got|gotten|known|seen|shown|taken|told|written)$/.test(term.word)
    || /ed$/.test(term.word) && tag(term, 'Adjective'));
  const modifier = term => tag(term, 'Adverb') || tag(term, 'Negative');
  const nominal = term => tag(term, 'Noun') || tag(term, 'Determiner') || tag(term, 'Adjective') || tag(term, 'Value');

  function indexExpressions({schemaVersion, entries, forms}) {
    if (schemaVersion !== 1) throw new Error('Unsupported expression dictionary version');
    const heads = new Map(), roots = new Map();
    for (const [lemma, pos, gloss] of entries) {
      const words = lemma.split(' ');
      const head = words[0];
      if (!heads.has(head)) heads.set(head, new Map());
      const tails = heads.get(head), next = words[1];
      if (!tails.has(next)) tails.set(next, []);
      tails.get(next).push({lemma, pos, gloss, words});
    }
    for (const [root, ...surfaces] of forms) for (const surface of surfaces) {
      if (!roots.has(surface)) roots.set(surface, []);
      roots.get(surface).push(root);
    }
    return {heads, roots};
  }

  function matchExpressions(terms, text, dictionary, add, targets, covered) {
    if (!dictionary) return;
    const {heads, roots} = dictionary;
    const cleanGap = (left, right) => !text.slice(left.end, right.start).trim();
    for (let i = 0; i < terms.length - 1; i++) {
      const first = terms[i];
      let best;
      function search(head, second, at, inflected) {
        for (const entry of heads.get(head)?.get(second) || []) {
          const {words, pos, gloss} = entry;
          const verbal = pos === 'verb' || head === 'be' && pos === 'phrase';
          if (inflected && !verbal) continue;
          if (pos === 'verb' && !predicate(first) && !inflected && !tag(first, 'Adjective')
            && !words.slice(1).some(part => particle.test(part))) continue;
          if (words.length > terms.length - i || best && words.length < best.entry.words.length) continue;
          if (at > i + 1 && (pos !== 'verb' || second === 'from' && words.length !== 2)) continue;
          const matched = [first];
          let j = at;
          for (let k = 1; k < words.length && j < terms.length; k++, j++) {
            const expected = words[k];
            const matches = term => term.word === expected || (expected === "one's" && possessive.test(term.word))
              || ((expected === 'someone' || expected === 'somebody') && person.test(term.word));
            if (!cleanGap(terms[j - 1], terms[j])) break;
            if (!matches(terms[j])) break;
            matched.push(terms[j]);
          }
          if (matched.length !== words.length) continue;
          const separated = matched[1] !== terms[i + 1];
          const phrasal = pos === 'verb' && (particle.test(words[1])
            || words.length === 2 && /^(?:at|for|from|into|of|with)$/.test(words[1]));
          const rank = (!separated ? 4 : 0) + (phrasal || verbal && predicate(first) ? 2 : 0) + (gloss ? 1 : 0);
          if (!best || words.length > best.entry.words.length || rank > best.rank)
            best = {entry, matched, end: j, phrasal, separated, rank};
        }
      }
      const inflections = predicate(first) || tag(first, 'Adjective') ? roots.get(first.word) : null;
      function attempt(second, at) {
        search(first.word, second, at, false);
        if (inflections) for (const root of inflections) search(root, second, at, true);
      }
      const next = terms[i + 1].word;
      attempt(next, i + 1);
      if (next !== "one's" && possessive.test(next)) attempt("one's", i + 1);
      if (next !== 'someone' && person.test(next)) attempt('someone', i + 1);
      if (predicate(first)) {
        // A movable object must be short, nominal and bounded by uninterrupted whitespace.
        let noun = false;
        for (let j = i + 2; j < terms.length && j <= i + 6; j++) {
          const object = terms[j - 1];
          if (!cleanGap(terms[j - 2], object) || predicate(object)
            || !(nominal(object) || tag(object, 'Adverb') && tag(terms[j], 'Adjective'))) break;
          noun ||= tag(object, 'Noun') || tag(object, 'Value');
          if (noun && (particle.test(terms[j].word) || terms[j].word === 'from')) attempt(terms[j].word, j);
        }
      }
      if (!best) continue;
      const {entry: {lemma, pos, gloss, words}, matched, phrasal, separated, end} = best;
      const ranges = phrasal ? matched.map(({start, end}) => [start, end])
        : pos === 'verb' && words[1] === "one's" ? [[first.start, first.end], [matched[1].start, matched.at(-1).end]]
        : [[first.start, matched.at(-1).end]];
      add('expression', lemma, ranges);
      targets.push({surface: ranges.map(([a, b]) => text.slice(a, b)).join(' '), lemma, pos, ...(gloss && {gloss})});
      for (const term of matched) covered.add(term.id);
      if (!separated) i = end - 1;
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
    if (words.some((word, i) => word === 'going' && be.test(words[i - 1]) && words[i + 1] === 'to')) return 'simple-future';
    const last = chain.at(-1);
    const future = /^(?:will|shall)$/.test(first);
    const modalForm = modal.test(first) && !future;
    const tense = future ? 'future' : past.test(first) || tag(chain[0], 'PastTense') ? 'past' : 'present';
    const perfect = chain.some((term, i) => have.test(term.word) && participle(chain[i + 1]));
    const progressive = chain.some((term, i) => be.test(term.word) && gerund(chain[i + 1]));
    const passive = chain.length > 1 && be.test(chain.at(-2).word) && participle(last);
    if (modalForm) return perfect ? 'modal-perfect' : passive ? 'modal-passive' : progressive ? 'modal-progressive' : 'modal-infinitive';
    if (passive && !perfect && !progressive) return 'passive-' + tense;
    if (perfect || progressive) return tense + (perfect ? '-perfect' : '') + (progressive ? '-progressive' : '') + (passive ? '-passive' : '');
    if (gerund(last)) return 'participle';
    return 'simple-' + tense;
  }

  function verbChunks(terms, text, question, add) {
    const gap = (left, right) => !text.slice(left.end, right.start).trim();
    const before = (i, pattern) => pattern.test(terms[i - 1]?.word || '') && gap(terms[i - 1], terms[i]);
    const base = term => term && (/^(?:be|have|do)$/.test(term.word)
      || predicate(term) && tag(term, 'Infinitive') && !tag(term, 'PastTense') && !gerund(term));
    const follows = (aux, next) => modal.test(aux) || support.test(aux) ? base(next)
      : have.test(aux) ? participle(next) : be.test(aux) && (gerund(next) || participle(next));
    let previousVerb = -1;
    for (let i = 0; i < terms.length; i++) {
      const first = terms[i];
      const clauseStart = i === 0 || /^[,;:–—-]/.test(text.slice(terms[i - 1].end, first.start).trim());
      const imperativeCue = clauseStart || before(i, /^(?:please|then)$/);
      const command = imperativeCue && /^(?:thank|remember|come|bugger)$/.test(first.word);
      if (!predicate(first) && !command) continue;
      if (first.word === 'going' && tag(first, 'Auxiliary') && !gerund(first)) continue;
      let start = i;
      const infinitive = before(i, /^to$/) && base(first);
      if (infinitive) start--;
      const chain = [first], included = infinitive ? [terms[start], first] : [first];
      let j = i;
      if (question && (clauseStart || terms.slice(0, i).every(term => !predicate(term))
        && terms.slice(0, i).some(term => tag(term, 'QuestionWord') || /^(?:what|which|who|how|where|when|why)(?:'.+)?$/.test(term.word))) && (be.test(first.word)
        || have.test(first.word) || support.test(first.word) || modal.test(first.word))) {
        let k = i + 1, subject = false;
        while (k < terms.length && gap(terms[k - 1], terms[k]) && !predicate(terms[k])
          && (nominal(terms[k]) || modifier(terms[k]) || terms[k].word === 'there')) {
          if (subject && follows(first.word, terms[k])) break;
          subject ||= tag(terms[k], 'Noun') || terms[k].word === 'there';
          k++;
        }
        const next = terms[k];
        if (subject && next && gap(terms[k - 1], next)) {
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
        const to = terms[k + 1], main = terms[k + 2];
        if (be.test(current) && next.word === 'going' && to?.word === 'to' && base(main)
          && gap(next, to) && gap(to, main)) {
          chain.push(next, to, main);
          included.push(next, to, main);
          j = k + 2;
          break;
        }
        if ((have.test(current) || current === 'used' || current === 'ought'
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
      add('verb', 'verb', ranges);
      add('form', label, ranges);
      previousVerb = head.index;
      i = j;
    }
  }
  // Local, authored calibration vocabulary: this measures lookup cost, not Kaikki coverage.
  const calibration = new Map(Object.entries({
    'give up|verb': '포기하다', 'turn off|verb': '끄다', 'wait|verb': '기다리다',
    'letter|noun': '편지', 'coffee|noun': '커피', 'bag|noun': '가방', 'street|noun': '거리',
    'lose|verb': '잃어버리다', 'light|noun': '불빛', 'quietly|adv': '조용히', 'quiet|adj': '조용한',
  }));

  function analyze(text, dictionary) {
    const items = [], targets = [];
    const add = (kind, label, ranges) => items.push({kind, label, ranges});
    // Real line breaks are not grammatical breaks, except explicit speaker turns.
    for (const turn of text.matchAll(/(?:^|\n(?=\s*[-–—]\s))[^]*?(?=\n\s*[-–—]\s|$)/g)) {
      const raw = turn[0];
      if (!raw.trim()) continue;
      const base = turn.index;
      // Compromise treats newlines as sentence breaks; preserve offsets across visual wrapping.
      const doc = nlp(raw.replace(/[\r\n]/g, ' '));
      const bounds = term => {
        const start = term.offset.start;
        const elision = !term.text && term.tags.includes('Auxiliary') && raw.slice(0, start).match(/['’](?:ve|d|ll|re|m|s)$/i);
        return elision ? [base + start - elision[0].length, base + start]
          : [base + start, base + start + term.offset.length];
      };
      const span = terms => [bounds(terms[0])[0], bounds(terms.at(-1))[1]];
      const verbs = doc.verbs().json({offset: true}).map(group => ({...group,
        terms: group.terms.filter(term => term.text || bounds(term)[0] < bounds(term)[1])})).filter(group => group.terms.length);
      const nouns = doc.nouns().json({offset: true}).map(group => group.terms.filter(term => term.text))
        .filter(group => group.length);
      const sentences = doc.json({offset: true});
      const allTerms = sentences.flatMap(sentence => sentence.terms).filter(term => term.text);
      const covered = new Set();
      const chunks = [];
      const directions = [...raw.matchAll(/\[[^\]]*\]/g)];
      for (const sentence of sentences) {
        const visible = [], grammar = [];
        for (const term of sentence.terms) {
          const offset = term.offset.start;
          if (directions.some(match => match.index <= offset && offset < match.index + match[0].length)) continue;
          const start = base + offset, end = start + term.offset.length;
          if (term.text) {
            const token = {word: word(term.text), tags: term.tags, start, end};
            if (dictionary) visible.push({...token, id: term.id});
            grammar.push({...token, word: term.implicit && tag(term, 'Verb') && token.word !== "let's" ? term.implicit : token.word,
              index: grammar.length});
          } else if (tag(term, 'Verb')) {
            const suffix = raw.slice(Math.max(0, offset - 3), offset).match(/['’](?:ve|d|ll|re|m|s)$/i)?.[0];
            if (suffix) grammar.push({word: term.implicit, suffix: word(suffix), tags: term.tags,
              start: start - suffix.length, end, index: grammar.length});
          }
        }
        verbChunks(grammar, text, sentence.text.endsWith('?'), add);
        matchExpressions(visible, text, dictionary, add, targets, covered);
        const sentenceIndex = sentence.terms[0]?.index[0];
        let groups = verbs.filter(group => group.terms[0].index[0] === sentenceIndex);
        const sentenceNouns = nouns.filter(terms => terms[0].index[0] === sentenceIndex);
        let questionSubject;
        if (groups.length === 2 && sentence.text.endsWith('?')) {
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
          const ranges = group.ranges || [span(group.terms)];
          for (const range of ranges) chunks.push(['verb', range]);
          const lexical = group.lexicalTerms || group.terms;
          const head = lexical.find(term => term.tags.includes('Verb') && !term.tags.some(tag => ['Auxiliary', 'Particle', 'Modal'].includes(tag))) || lexical[0];
          const lemma = group.verb.infinitive.replace(/^[^a-z]+/i, '').toLowerCase();
          if (!covered.has(head.id) && head.text && !head.tags.includes('Modal') && lemma) targets.push({surface: head.text, lemma, pos: 'verb'});
          for (const term of group.terms) if (term.tags.some(tag => ['Verb', 'Particle', 'Auxiliary'].includes(tag))) covered.add(term.id);
        }
        // Candidate roles only for a single predicate; a bare post-verbal NP is not always an object.
        if (groups.length === 1) {
          const verb = groups[0];
          const [start, end] = span(verb.terms);
          const subject = questionSubject ? span(questionSubject) : sentenceNouns.map(span).findLast(([a, b]) =>
            b <= start || (a < start && start < b && /['’]/.test(text[start])));
          const objects = sentenceNouns.filter(terms => span(terms)[0] >= end);
          if (subject) {
            const range = questionSubject ? subject : [subject[0], Math.min(subject[1], start)];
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
        add('chunk', label, [range]);
        if (previous) add('boundary', '/', [[range[0], range[0]]]);
        previous = range;
      }
      for (const term of allTerms) {
        if (covered.has(term.id)) continue;
        const tags = term.tags;
        const pos = tags.includes('Noun') && !tags.includes('Pronoun') && !tags.includes('Possessive') ? 'noun'
          : tags.includes('Adjective') ? 'adj' : tags.includes('Adverb') && !tags.includes('Negative') ? 'adv' : null;
        if (pos) targets.push({surface: term.text, pos});
      }
    }
    return {items, targets};
  }

  function lookup(targets, dictionary) {
    const hits = [];
    for (const {surface, lemma, pos, gloss: dictionaryGloss} of targets) {
      const word = (lemma || surface).toLowerCase();
      const gloss = dictionaryGloss || calibration.get(word + '|' + pos);
      if (gloss) hits.push({word, pos, gloss});
    }
    return {source: dictionary ? 'authored-calibration+wiktionary' : 'authored-calibration', queried: targets.length, hits};
  }

  const api = {analyze, indexExpressions, lookup, categories};
  if (typeof module === 'object') module.exports = api;
  else globalThis.SubLineAnalysis = api;
})();
