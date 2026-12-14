(() => {
  const nlp = typeof module === 'object' ? require('./vendor/compromise.js') : globalThis.nlp;
  const categories = ['verb', 'form', 'role', 'boundary', 'chunk', 'expression', 'feeling'];
  const phrasal = new Set(['give up', 'turn off', 'turn on', 'take off', 'pick up', 'put down', 'put away',
    'call back', 'hand over', 'throw away', 'work out', 'write down', 'bring back', 'look up']);
  // Local, authored calibration vocabulary: this measures lookup cost, not Kaikki coverage.
  const calibration = new Map(Object.entries({
    'give up|verb': '포기하다', 'turn off|verb': '끄다', 'wait|verb': '기다리다',
    'letter|noun': '편지', 'coffee|noun': '커피', 'bag|noun': '가방', 'street|noun': '거리',
    'lose|verb': '잃어버리다', 'light|noun': '불빛', 'quietly|adv': '조용히', 'quiet|adj': '조용한',
  }));

  function analyze(text) {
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
      for (const sentence of sentences) {
        const sentenceIndex = sentence.terms[0]?.index[0];
        let groups = verbs.filter(group => group.terms[0].index[0] === sentenceIndex);
        const sentenceNouns = nouns.filter(terms => terms[0].index[0] === sentenceIndex);
        let questionSubject;
        if (groups.length === 2 && sentence.text.endsWith('?')) {
          const [aux, verb] = groups;
          const between = sentenceNouns.find(terms => span(terms)[0] >= span(aux.terms)[1] && span(terms)[1] <= span(verb.terms)[0]);
          const first = aux.terms[0].normal;
          if (between && /^(do|does|did|will|would|can|could|should|may|might|must)$/.test(first)) {
            const form = /^(do|does)$/.test(first) ? 'simple-present' : first === 'did' ? 'simple-past'
              : first === 'will' ? 'simple-future' : 'modal-infinitive';
            questionSubject = between;
            groups = [{...verb, terms: [...aux.terms, ...verb.terms], lexicalTerms: verb.terms,
              ranges: [span(aux.terms), span(verb.terms)], form}];
          }
        }
        for (const group of groups) {
          const ranges = group.ranges || [span(group.terms)];
          add('verb', 'verb', ranges);
          add('form', group.form || group.verb.grammar.form, ranges);
          for (const range of ranges) chunks.push(['verb', range]);
          const lexical = group.lexicalTerms || group.terms;
          const head = lexical.find(term => term.tags.includes('Verb') && !term.tags.some(tag => ['Auxiliary', 'Particle', 'Modal'].includes(tag))) || lexical[0];
          const headIndex = allTerms.findIndex(term => term.id === head.id);
          const lemma = group.verb.infinitive.replace(/^[^a-z]+/i, '').toLowerCase();
          const bare = lemma.split(' ')[0];
          let particle;
          for (let i = headIndex + 1; headIndex >= 0 && i <= headIndex + 5 && i < allTerms.length; i++) {
            const term = allTerms[i];
            const previous = allTerms[i - 1];
            if (term.index[0] !== head.index[0] || /[,;:]/.test(previous.post) || (i > headIndex + 1 && previous.tags.includes('Verb'))) break;
            if (phrasal.has(bare + ' ' + term.normal)) { particle = term; break; }
          }
          if (particle) {
            const expression = bare + ' ' + particle.normal;
            const pieces = [bounds(head), bounds(particle)];
            add('expression', expression, pieces);
            targets.push({surface: pieces.map(([a, b]) => text.slice(a, b)).join(' '), lemma: expression, pos: 'verb'});
            covered.add(particle.id);
          } else if (head.text && !head.tags.includes('Modal') && bare) {
            targets.push({surface: head.text, lemma: lemma || head.normal, pos: 'verb'});
          }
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

  function lookup(targets) {
    const hits = [];
    for (const {surface, lemma, pos} of targets) {
      const word = (lemma || surface).toLowerCase();
      const gloss = calibration.get(word + '|' + pos);
      if (gloss) hits.push({word, pos, gloss});
    }
    return {source: 'authored-calibration', queried: targets.length, hits};
  }

  const api = {analyze, lookup, categories};
  if (typeof module === 'object') module.exports = api;
  else globalThis.SubLineAnalysis = api;
})();
