const roles = { nsubj: 'subject', obj: 'object', iobj: 'indirect-object' };
const nominal = /^(NOUN|PROPN|PRON|NUM)$/;
const modifier = /^(det|amod|nummod|compound|flat|fixed|clf)$/;
const be = /^(?:am|is|are|was|were|be|been|being|'m|'re|'s)$/i;
const base = token => token.deprel?.split(':')[0];
const surface = token => token.form.replaceAll('’', "'").toLowerCase();
const particle = token => token.deprel === 'compound:prt' || token.deprel === 'advmod' && surface(token) !== "n't";
const labels = () => ({ role: [], boundary: [], chunk: [], form: [] });

function ranges(tokens, text) {
  const result = [];
  for (const { start, end } of [...tokens].sort((a, b) => a.start - b.start)) {
    const last = result.at(-1);
    const gap = last && text.slice(last[1], start), onset = gap?.match(/^\s+((\p{L}+)-)+$/u)?.[2];
    // The b-bomb is one phrase, although the parser never sees the stammer.
    if (last && (/^(?:\s*|[-‐‑])$/.test(gap) || onset && text.slice(start).toLowerCase().startsWith(onset.toLowerCase()))) last[1] = end;
    else result.push([start, end]);
  }
  return result;
}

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
      for (const { name: form, words } of named) {
        const own = form ? unnamed.filter(([start, end]) => words.some(t => tokens.includes(t) && t.start >= start && t.end <= end)) : [];
        if (!own.length) continue;
        out.form.push(form + '@' + own.map(span => span.join(':')).join('+'));
        unnamed = unnamed.filter(span => !own.includes(span));
      }
    } else if (allChunks) out.chunk.push(annotation);
    else if (name !== 'noun-phrase' && spans.length === 1) {
      // A residual NP has no resolved function. Keep its slash, not a guess at its name.
      const [start, end] = spans[0];
      const clustered = name === 'adverbial' && (/(?:ly|\bnot|\bstill|\byet)\s+$/i.test(text.slice(0, start))
        || /^\s+(?:not|just|yet|enough|\w+ly)\b/i.test(text.slice(end)));
      if (!clustered) out.chunk.push(annotation);
    }
    if (Object.values(roles).includes(name) || name === 'complement') out.role.push(annotation);
  }
  starts.sort((a, b) => a[0] - b[0]);
  for (let i = 1; i < starts.length; i++) {
    const [start] = starts[i];
    // Keep a suffix label, but never a slash inside the contraction or across sentence punctuation.
    if (!/^[\s\p{P}]/u.test(text.slice(start - 1, start)) || /^[’']/.test(text.slice(start)) ||
        /[.!?][\s\p{P}]*$/u.test(text.slice(starts[i - 1][1], start))) continue;
    out.boundary.push('/@' + start + ':' + start);
  }
}

// verbs holds the verb groups found so far, each with the name of its tense and the ranges of its words.
export function mapDependencies(sentences, text, {allChunks = false, prefix = 0, verbs = []} = {}) {
  const out = labels();
  for (const { tokens: parsed } of sentences) {
    const tokens = parsed.map(t => {
      // A pronoun or a name is no conjunction, and neither is the that of a question: Is that you?, Is Tom there?
      if (t.deprel === 'mark' && /^(?:PRON|PROPN)$/.test(t.upos) ||
          t.id === 2 && surface(t) === 'that' && be.test(surface(parsed[0])) && /^(?:mark|case)$/.test(t.deprel)) return { ...t, deprel: 'nsubj' };
      // Is that you, Dad?: the copula belongs to what stands before the comma, not to the address behind it.
      const noun = base(t) === 'cop' && parsed[t.head - 1];
      const said = noun && parsed.find(d => d.start > t.end && d.end < noun.start && text.slice(d.end, noun.start).trim() === ',' &&
        (noun.deprel === 'conj' && noun.head === d.id || d.deprel === 'parataxis' && d.head === noun.id));
      return said ? { ...t, head: said.id } : t;
    });
    const children = new Map();
    for (const token of tokens) {
      if (!children.has(token.head)) children.set(token.head, []);
      children.get(token.head).push(token);
    }
    const kids = token => children.get(token.id) ?? [];
    const subtree = (root, follow) => [root, ...kids(root).filter(follow).flatMap(t => subtree(t, follow))];
    const phrase = root => subtree(root, t => modifier.test(base(t)) || t.deprel === 'nmod:poss' ||
      (/^(?:case|punct)$/.test(base(t)) && /^['’]s$/i.test(t.form)) ||
      (base(t) === 'case' && surface(t) === 'of' && t.start > root.end) ||
      (t.deprel === 'nmod' && t.start > root.end && kids(t).some(c => base(c) === 'case' && surface(c) === 'of')) ||
      // Very good, but Now I'm ready: an adverb across the subject or its be is a phrase of its own.
      (base(t) === 'advmod' && t.head === root.id && root.upos === 'ADJ' && surface(t) !== 'not' &&
        !tokens.slice(t.id, Math.max(t.id, root.id - 1)).some(d => d.upos === 'AUX' || roles[base(d)])));
    const chunks = [];
    const used = new Set();
    const add = (name, parts) => {
      const available = parts.filter(t => !used.has(t));
      if (!available.length) return;
      chunks.push([name, available]);
      for (const t of available) used.add(t);
    };
    // Reserve addresses before a mistaken object or subject can claim them.
    // A carried-over clause need not have a comma before the new cue's address.
    for (const t of tokens) {
      if (base(t) === 'vocative') add(null, phrase(t));
      else if (roles[base(t)] && /^(NOUN|PROPN|INTJ)$/.test(t.upos)) {
        const parts = phrase(t), start = Math.min(...parts.map(p => p.start)), end = Math.max(...parts.map(p => p.end));
        const carried = prefix && start >= prefix && !text.slice(prefix, start).trim() && /^[A-Z]/.test(t.form);
        const duplicate = t.deprel === 'nsubj' && kids(tokens[t.head - 1]).some(d => d !== t && d.deprel === 'nsubj');
        const listed = kids(t).some(d => base(d) === 'conj' || carried && base(d) === 'appos');
        const initial = (carried || duplicate && start === tokens[0].start) && !listed && /^\s*,/.test(text.slice(t.end));
        // No object follows a comma: I told her, Frank.
        const final = (duplicate || base(t) !== 'nsubj') && text.slice(0, start).trimEnd().endsWith(',') && /^\s*(?:[,.!?]|$)/.test(text.slice(end));
        // MAN 1: on a line of its own names the speaker, even after an unfinished line.
        const cue = /\n[ \t]*$/.test(text.slice(0, start)) && /^:(?=\s|$)/.test(text.slice(end));
        // One comma never parts a subject from its verb: Boys and girls, come on.
        const called = subtree(t, d => parts.includes(d) || /^(?:conj|cc)$/.test(base(d)) || modifier.test(base(d)));
        const comma = tokens[Math.max(...called.map(d => d.id))];
        const verb = comma?.form === ',' && tokens.slice(comma.id).find(d => d.upos !== 'INTJ');
        const opening = tokens.every(d => d.id > t.id || d.head === t.id || called.includes(d) || /^(?:INTJ|PUNCT|CCONJ)$/.test(d.upos));
        const parted = base(t) === 'nsubj' && opening && verb && (verb.id === t.head || verb.head === t.head && /^(?:aux|cop)$/.test(base(verb)));
        if (parted) add(null, called);
        else if (initial || final || cue) add(null, parts);
      } else if (/^(NOUN|PROPN)$/.test(t.upos) && tokens[t.id - 2]?.form === ',' && base(tokens[t.id - 3] ?? t) === 'cop' && tokens[t.id - 3].head === t.id) {
        // You will be, son.
        add(null, phrase(t));
      }
    }
    // Where the hell is he: the intensifier stands between the question word and its verb.
    for (const t of tokens) {
      const [question, the, verb, subject] = [t.id - 3, t.id - 2, t.id, t.id + 1].map(i => tokens[i]);
      if (question && /^(?:who|what|which|where|when|why|how)$/.test(surface(question)) && surface(the) === 'the' && the.head === t.id &&
          verb?.upos === 'AUX' && subject && (subject.deprel === 'nsubj' || tokens[subject.head - 1]?.deprel === 'nsubj')) add(null, [the, t]);
      // What the hell happened?: with no other subject, the question word is the subject.
      else if (question && /^(?:who|what|which)$/.test(surface(question)) && surface(the) === 'the' && the.head === t.id &&
          /^(?:hell|heck|fuck|devil|deuce|dickens)$/.test(surface(t)) && t.deprel === 'nsubj' && !kids(tokens[t.head - 1]).some(d => d !== t && d.deprel === 'nsubj')) {
        add(null, [the, t]);
        add('subject', [question]);
      }
    }
    const addresses = new Set(chunks.flatMap(([name, parts]) => name === null ? parts : []));
    // Keep the words of one verb together before a role claims any of them: I don't mind, wouldn't be happy.
    const named = verbs.map(({ name, ranges }) => ({ name, words: tokens.filter(t => ranges.some(([a, b]) => t.start >= a && t.end <= b)) }));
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
      const next = !subject && kids(head).find(d => d.deprel === 'xcomp' || surface(d) === 'going');
      return next ? postponed(next) : [head, subject];
    };
    for (const t of tokens) {
      if (used.has(t) || surface(t) === "n't") continue;
      const next = tokens[t.id];
      if (next && !used.has(next) && /^(?:you know|i mean)$/.test(surface(t) + ' ' + surface(next)) && text[next.end] === ',') {
        add(null, [t, next]);
      }
      if (base(t) === 'expl' && surface(t) === 'there' && kids(t).some(d => d.deprel === 'nsubj')) {
        // Was she there?: the parser hangs her on there, which is the place she was.
        add('adverbial', [t]);
      } else if (base(t) === 'expl' && surface(t) === 'there') {
        const [head, nsubj] = postponed(tokens[t.head - 1]);
        const existential = be.test(surface(head));
        const subject = nsubj ?? (existential ? null : kids(head).find(d => d.deprel === 'obj'));
        // Are you there?: a subject before there leaves there as the place.
        const placed = subject && subject.start < t.start;
        // Existential be keeps its grammatical subject, even in inversion. In
        // "there she stood" and "there goes the bus", there denotes a place.
        if (subject && (!existential || placed || subject.start < head.start)) {
          add('adverbial', [t]);
          add('subject', phrase(subject));
        } else {
          add('subject', [t]);
          if (subject) add(null, phrase(subject));
        }
      }
      if (t.deprel === 'nsubj') {
        const head = tokens[t.head - 1], subjects = kids(head).filter(d => d.deprel === 'nsubj');
        const cop = be.test(surface(head)) ? head : [head, ...subjects].flatMap(kids).find(d => base(d) === 'cop');
        // A fronted question word is predicative.
        const asked = cop && t.start < cop.start && /^(who|what|which)$/.test(surface(t)) && subjects.some(d => d.start > cop.end);
        if (asked || predicative(t)) add('complement', phrase(t));
      }
      // Is that your car?: the parser hangs the subject on the noun, so that noun is what is said of it.
      if (t.deprel === 'nsubj' && kids(t).some(d => d.deprel === 'nsubj' && d.upos === 'PRON')) {
        add('complement', phrase(t));
        continue;
      }
      const name = roles[base(t)] ?? (base(t) === 'expl' && surface(t) === 'it' ? 'subject' : null);
      if (name) add(name, phrase(t));
    }
    for (const t of tokens) {
      const dependents = kids(t);
      // The verb of a wanted man is a part of the noun phrase.
      if (surface(t) === "n't" || t.deprel === 'amod' && t.head > t.id) continue;
      const aux = dependents.filter(d => ['aux', 'cop'].includes(base(d)) ||
        d.deprel === 'compound:prt' || (base(d) === 'mark' && surface(d) === 'to'));
      if (t.upos !== 'VERB' && !be.test(surface(t)) && dependents.some(d => base(d) === 'cop')) {
        const cases = dependents.filter(d => base(d) === 'case');
        add('complement', [...cases.flatMap(d => subtree(d, c => base(c) === 'fixed')), ...phrase(t)]);
      } else if (base(t) === 'xcomp' && /^(ADJ|NOUN|PROPN)$/.test(t.upos)) {
        add('complement', phrase(t));
      }
      const verbal = t.upos === 'VERB' || t.upos === 'AUX' && !['aux', 'cop'].includes(base(t));
      if (verbal || aux.length) {
        // I'm here, you're there; Is that why you ran?: a be of its own is no auxiliary of another verb.
        const others = verbal ? aux.filter(d => base(d) === 'cop' || d.upos === 'VERB') : [];
        for (const d of others) add('verb', [d]);
        const group = verbal ? [t, ...aux.filter(d => !others.includes(d))] : aux;
        // The parser calls the same particle compound:prt in one sentence and advmod in the next: has sunk in, go back out.
        // The back of come back here is that of the place back here, by its tree.
        if (verbal && !be.test(surface(t))) {
          const particles = [];
          for (let d = tokens[t.id], end = t.end; d && /^(?:advmod|compound:prt)$/.test(d.deprel) && !text.slice(end, d.start).trim() &&
              /^(?:up|out|off|on|in|away|back|over|around|down|along|by|through|together|apart|aside|ahead|forward)$/.test(surface(d)); end = d.end, d = tokens[d.id]) particles.push(d);
          while (particles.length && particles.at(-1).head !== t.id) particles.pop();
          group.push(...particles);
        }
        const begun = chunks.find(([name, parts]) => name === 'verb' && group.some(d => parts.includes(d)));
        if (begun) for (const d of group.filter(d => !used.has(d))) {
          begun[1].push(d);
          used.add(d);
        } else add('verb', group);
      }
    }
    for (const t of tokens) {
      if (used.has(t) || /^(?:PUNCT|SYM)$/.test(t.upos)) continue;
      const cases = kids(t).filter(d => base(d) === 'case' && !/^['’]s$/i.test(d.form));
      if (cases.length) {
        const intensifiers = kids(t).filter(d => base(d) === 'advmod' && /^(?:right|straight|just)$/.test(surface(d)) && d.end < cases[0].start);
        add('prepositional-phrase', [...intensifiers, ...cases.flatMap(d => subtree(d, c => base(c) === 'fixed')), ...phrase(t)]);
      }
    }
    for (const t of tokens) {
      if (used.has(t) || /^(?:PUNCT|SYM)$/.test(t.upos)) continue;
      if (/^(?:sir|ma'am|madam)$/.test(surface(t)) || /^(?:miss|mom|dad|mum)$/.test(surface(t)) &&
          /^\s*[,!?\.]/.test(text.slice(t.end))) add(null, phrase(t));
      else if (surface(t) === 'so' && /^\s*,/.test(text.slice(t.end))) add(null, [t]);
      else if (surface(t) === 'when' && tokens[t.head - 1]?.deprel === 'advcl') add('conjunction', [t]);
      else if (t.deprel === 'obl:unmarked' || /^(?:today|yesterday|tomorrow|tonight)$/.test(surface(t))) add('adverbial', phrase(t));
      else if (base(t) === 'discourse' || t.upos === 'INTJ') add(null, subtree(t, d => base(d) === 'fixed'));
      else if (t.upos === 'CCONJ' || t.upos === 'SCONJ' || base(t) === 'mark') add('conjunction', subtree(t, d => base(d) === 'fixed'));
      else if (t.upos === 'ADV' || base(t) === 'advmod' || t.deprel === 'obl:tmod') add('adverbial', subtree(t, d => /^(advmod|fixed)$/.test(base(d))));
      else if (nominal.test(t.upos) || t.upos === 'ADJ') {
        if (modifier.test(base(t)) && tokens.some(parent => parent.id === t.head && !used.has(parent))) continue;
        add(t.upos === 'ADJ' ? 'complement' : 'noun-phrase', phrase(t));
      }
    }
    chunks.sort((a, b) => a[1][0].start - b[1][0].start);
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
      if (/^(prepositional-phrase|adverbial)$/.test(name) && chunks[i - 1]?.[1] === previousVerb &&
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
