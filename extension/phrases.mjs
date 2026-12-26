// The settled tree names tokens within a sentence. A phrase refers to whitespace words
// in the original subtitle, including across turns. A token in the previous cue has no number.
export function phrases(turns, text, original) {
  const ends = [...text.matchAll(/\S+/g)].map(m => m.index+m[0].length);
  const out = [];
  for (const {sentences,start,prefix} of turns) for (const {tokens} of sentences) {
    const numbered = tokens.map(t => {
      const at = start+t.start-prefix;
      const offset = original ? original(at) : at;
      const i = t.start < prefix ? -1 : ends.findIndex(end => offset < end);
      return {...t,ws:i < 0 ? null : i+1};
    });
    out.push(...extract(numbered));
  }
  return out.sort((a,b) => a.start-b.start || a.end-b.end || a.kind.localeCompare(b.kind));
}

const WH = /^(?:what|who|whom|whose|which|where|when|why|how|whether|if)$/i;
const fixedPhrase = /^(?:of course|at all|at least|at once|for example|by the way|in fact|in the end)$/i;
const bound = new Set(['have', 'has', 'had', "'ve", "'d", '’ve', '’d', 'ought', 'used', 'supposed', 'going']);
const prepWord = /^(?:of|about|by|for|on|from|at|in|with|without|to|into|through|over|against|after|before|since|until)$/i;
const quantity = /^(?:most|many|much|some|all|any|none|each|both|few|several|half|more|less|least|enough|plenty|neither|either|one|two|three|other)$/i;
const quote = /^["“”‘]/;
const BE = /^(?:be|been|being|am|is|are|was|were|'s|’s|'re|’re|'m|’m)$/i;

function extract(tokens) {
  const n = tokens.length, by = id => tokens[id - 1];
  const kids = Array.from({length: n + 1}, () => []);
  for (const t of tokens) if (t.head > 0 && t.head <= n) kids[t.head].push(t);
  const base = t => t.deprel.split(':')[0];
  // Leave out coordinated clauses with their own subject or to, but never the starting node itself.
  const coordinated = c => /^conj/.test(c.deprel) && /^(?:VERB|AUX|ADJ|NOUN)$/.test(c.upos) && kids[c.id].some(k => /^nsubj/.test(k.deprel) || k.deprel === 'mark' && /^to$/i.test(k.form) && k.upos === 'PART');
  const subtree = (t, nominal = false) => {
    const seen = [], stack = [t];
    while (stack.length) {
      const x = stack.pop();
      if (seen.includes(x)) continue;
      seen.push(x);
      for (const c of kids[x.id]) {
        if (coordinated(c) || (nominal && x === t && c.deprel === 'conj' && c.upos === 'VERB' && !/ing$/i.test(c.form))) continue;
        stack.push(c);
      }
    }
    return seen;
  };
  const lower = t => t.form.toLowerCase();
  // Possessive case is a particle, not a preposition.
  const caseMarker = t => t?.deprel === 'case' && (t.upos === 'ADP' || kids[t.id].some(c => c.deprel === 'fixed' && c.upos === 'ADP'));
  const comparative = (t, h) => /^(?:as|than)$/i.test(t.form) && h.upos === 'ADV' && h.deprel === 'obl' && !kids[h.id].some(c => /^advcl/.test(c.deprel));
  const howAbout = (t, h) => /^about$/i.test(t.form) && h && /^(?:what|how)$/i.test(h.form) && h.id + 1 === t.id;
  const boundTo = (h, to) => bound.has(lower(h)) && !(/^(?:have|has|had|'ve|’ve)$/i.test(h.form) && by(to.id - 1)?.head === h.id && /^yet$/i.test(by(to.id - 1).form));
  const hasVerb = tokens.some(t => t.upos === 'VERB' || t.upos === 'AUX');
  const out = [], seenKey = new Set();
  // Both endpoints are inclusive, numbered from one in the visible cue.
  const span = list => {
    const ids = list.map(t => t.id).sort((a, b) => a - b);
    let lo = 0, hi = ids.length - 1;
    // Trim punctuation, vocatives and discourse markers at either edge.
    const inside = new Set(list);
    const edge = x => {
      if (x.upos === 'PUNCT') return true;
      for (let y = x; inside.has(by(y.head)); y = by(y.head)) if (/^(?:vocative|discourse)/.test(y.deprel)) return true;
      return false;
    };
    while (lo <= hi && edge(by(ids[lo]))) lo++;
    while (hi >= lo && edge(by(ids[hi]))) hi--;
    if (lo > hi || by(ids[lo]).ws == null) return null;  // It started in the previous cue.
    const seen = ids.slice(lo, hi + 1).map(by).filter(t => t.ws != null);
    return seen.length ? [Math.min(...seen.map(t => t.ws)), Math.max(...seen.map(t => t.ws))] : null;
  };
  const add = (kind, list, child, anchor) => {
    const range = span(list);
    if (!range) return;
    const [start,end] = range, head = (anchor ?? by(child.head))?.ws ?? null;
    const key = [kind,start,end,head].join();
    if (seenKey.has(key)) return;
    seenKey.add(key);
    out.push({kind,start,end,head});
  };
  const quoted = (list) => {
    const rest = list.filter(t => t.upos !== 'PUNCT' || quote.test(t.form));
    if (!rest.length) return false;
    const lo = rest.reduce((a, t) => t.id < a.id ? t : a);
    if (lo.upos === 'PUNCT') return true;
    const before = by(lo.id - 1);
    return !!before && before.upos === 'PUNCT' && quote.test(before.form);
  };
  // Of two copulas on the same predicate, take the nearest preceding one.
  const copula = (x, before = Infinity) => kids[x.id].filter(c => c.deprel === 'cop' && c.id < before).pop();
  // An outer subject makes the clause a complement: What I understand is [you are not taking care].
  const outerBe = x => kids[x.id].some(c => /^(?:nsubj|csubj):outer$/.test(c.deprel)) ? kids[x.id].find(c => c.deprel === 'cop') ?? kids[x.id].filter(c => /^aux/.test(c.deprel) && BE.test(c.form)).sort((p, q) => p.id - q.id)[0] : undefined;
  // Include the words before to in “not to” and “in order to”.
  const infinitiveStart = (t, to) => {
    const pre = by(to.id - 1), m = pre && pre.deprel === 'fixed' && by(pre.head);
    if (pre && pre.head === t.id && pre.deprel === 'advmod' && pre.upos === 'PART' && /^(?:not|n't|n’t)$/i.test(pre.form)) return pre;
    if (m && m.deprel === 'mark' && m.head === t.id && m.id < to.id) return m;
    return to;
  };
  // Leave introductory conjunctions and asides outside the clause.
  const clauseTokens = t => {
    const drop = new Set();
    for (const c of kids[t.id]) if (/^(?:cc|discourse|vocative)(?::|$)/.test(c.deprel)) for (const x of subtree(c)) drop.add(x);
    return subtree(t).filter(x => !drop.has(x));
  };
  const subject = x => kids[x.id].find(c => /^(?:nsubj|csubj|expl)/.test(c.deprel) && !/:outer$/.test(c.deprel));
  const question = tokens.some(x => x.form === '?');
  const clauseStart = (t, list) => {
    const toks = list.filter(c => c.upos !== 'PUNCT').sort((p, q) => p.id - q.id);
    const first = toks[1], s = subject(t);
    if (first?.deprel === 'mark' && first.head === t.id && howAbout(first, toks[0])) return;
    for (const w of toks) {
      const prev = by(w.id - 1);
      if (w.head === t.id && w.deprel === 'mark' && (w.upos === 'SCONJ' || kids[w.id].some(c => c.deprel === 'fixed')) && !/^to$/i.test(w.form)) {
        // Even though stays together even when even is a separate modifier.
        return /^though$/i.test(w.form) && prev?.head === t.id && prev.deprel === 'advmod' && /^even$/i.test(prev.form) ? prev : w;
      }
      const head = by(w.head), directly = head === t || (head?.deprel === 'advmod' && head.head === t.id);
      if (directly && w.deprel === 'advmod' && w.upos === 'ADV' && WH.test(w.form) && s && s.id > w.id && !question && !kids[t.id].some(c => /^(?:aux|cop)/.test(c.deprel) && c.id < s.id)) return w;
      // Skip ordinary modifiers only.
      if (w.deprel !== 'advmod' || (w.head !== t.id && by(w.head)?.head !== t.id) || WH.test(w.form)) break;
    }
  };
  const from = (list, start) => start ? list.filter(c => c.id >= start.id) : list;
  for (const t of tokens) {
    const d = t.deprel, b = base(t), h = by(t.head);
    const clausal = b === 'acl' || b === 'advcl' || b === 'ccomp' || b === 'csubj' || b === 'xcomp';
    const to = kids[t.id].find(c => c.deprel === 'mark' && c.upos === 'PART' && /^to$/i.test(c.form)), be = outerBe(t);
    // Exclude fronted words before the head: Who do you think [bailed you out]?
    const sub0 = subtree(t), fronted = clausal && h && !to && t.id > h.id && sub0.some(c => c.id < h.id), sub = fronted ? sub0.filter(c => c.id > h.id) : sub0;
    // I meant to. The infinitive has lost its verb.
    if (h && b === 'xcomp' && t.upos === 'PART' && /^to$/i.test(t.form) && tokens.slice(t.id).every(c => c.upos === 'PUNCT') && !boundTo(h, t)) add('infinitive', [t], t);
    // Rather than can be cc + fixed instead of a marker.
    if (b === 'conj' && h && t.upos === 'VERB' && !to) {
      const rather = kids[t.id].find(c => c.deprel === 'cc' && /^rather$/i.test(c.form) && kids[c.id].some(k => k.deprel === 'fixed' && /^than$/i.test(k.form)));
      if (rather) add('clause', from(sub, rather), t);
    }
    // Gerund after a preposition. Being may itself be the copula.
    const prep = !to && kids[t.id].find(c => c.deprel === 'mark' && (c.upos === 'ADP' || prepWord.test(c.form)));
    const gerund = prep && (/ing$/i.test(t.form) ? t : kids[t.id].find(c => c.deprel === 'cop' && /^being$/i.test(c.form)));
    if (gerund && !subject(t) && (clausal || prep.upos === 'ADP' && !h && copula(t, prep.id))) {
      if (!(/^of$/i.test(prep.form) && h && /^(?:NOUN|PROPN|PRON|NUM|DET)$/.test(h.upos)) && !quoted(sub))
        add('preposition', from(sub, prep), t, copula(t, prep.id));
      continue;
    }
    if (b === 'conj' && to && h) {
      let top = t; while (/^conj/.test(top.deprel) && by(top.head)) top = by(top.head);
      const g = by(top.head), tb = base(top), s = infinitiveStart(t, to);
      const topTo = kids[top.id].find(c => c.deprel === 'mark' && c.upos === 'PART' && /^to$/i.test(c.form));
      if (!(g && topTo && boundTo(g, topTo) && tb === 'xcomp')) add('infinitive', sub.filter(c => c.id >= s.id), top);
    }
    // That's why he left. My job is to keep ...
    if (be) {
      if (to && !clausal) add('infinitive', sub.filter(c => c.id >= infinitiveStart(t, to).id), t, be);
      else if (!to && subject(t)) {
        const list = sub.filter(c => c.id > be.id);
        add('clause', from(list, clauseStart(t, list)), t, be);
      }
    }
    const cop = copula(t, t.id);
    if (cop && WH.test(t.form) && t.id > cop.id && kids[t.id].some(c => /^(?:acl|advcl|ccomp)/.test(c.deprel) && c.id > t.id)) add('clause', sub.filter(c => c.id >= t.id), t, cop);
    // A whole cue can be a dependent clause: Because you have an amazing story to tell.
    if (!h && /^(?:VERB|AUX|ADJ|NOUN|PROPN|PRON|ADV|NUM)$/.test(t.upos)) {
      const list = clauseTokens(t);
      const start = clauseStart(t, list);
      if (start) add('clause', from(list, start), t);
      const f = list.filter(c => c.upos !== 'PUNCT').sort((p, q) => p.id - q.id)[0];
      if (f && /^which$/i.test(f.form) && f.upos === 'PRON' && f.head === t.id && /^(?:nsubj|obj|nsubj:pass)$/.test(f.deprel) && !question) add('relative', list, t);
    }
    if (b === 'conj' && h && !to && /^(?:VERB|AUX|ADJ|NOUN)$/.test(t.upos) && subject(t)) {
      const list = clauseTokens(t);
      const start = clauseStart(t, list);
      if (start) {
        let top = t; while (/^conj/.test(top.deprel) && by(top.head)) top = by(top.head);
        add('clause', from(list, start), top);
      }
    }
    if (clausal) {
      if (d === 'advcl:relcl') continue;
      if (to) {
        // To belongs to the verb itself.
        if (h && boundTo(h, to) && b === 'xcomp') continue;
        if (h && /^(?:got|get|gets|getting)$/i.test(h.form) && kids[h.id].some(c => /^aux/.test(c.deprel) && /^(?:have|has|had|'ve|’ve|'s|’s|'d)$/i.test(c.form))) continue;
        // When to leave is a single clause. With intervening words the infinitive also stands alone.
        const wh = (b === 'ccomp' || b === 'csubj' || b === 'xcomp') && kids[t.id].find(c => c.id < to.id && WH.test(c.form));
        const adjacent = wh && tokens.slice(wh.id, to.id - 1).every(x => subtree(wh).includes(x));
        if (wh) add('clause', sub, t);
        if (adjacent) continue;
        const s = infinitiveStart(t, to), toList = sub.filter(c => c.id >= s.id);
        add('infinitive', toList.length ? toList : sub, t, be);
        continue;
      }
      if (b === 'xcomp') continue;
      if (d === 'acl:relcl') {
        if (h && /^(?:what|whatever|whoever|whichever)$/i.test(h.form)) {
          // Attach to be when the what clause is its subject or complement.
          const ph = by(h.head), anchor = copula(h, h.id) ?? (/^(?:nsubj|csubj)/.test(h.deprel) && ph ? kids[ph.id].find(c => c.deprel === 'cop' && c.id > h.id) : undefined);
          add('clause', [h, ...sub], h, anchor);
        } else add('relative', sub, t);
        continue;
      }
      if (b === 'acl') {
        const mark = kids[t.id].find(c => c.deprel === 'mark');
        if (mark) { add('clause', sub, t); continue; }
        if (kids[t.id].some(c => /^nsubj/.test(c.deprel))) { add('relative', sub, t); continue; }
        continue;
      }
      // Exclude quoted speech and parenthetical you know or I mean.
      const reported = quoted(sub);
      if (b === 'ccomp' && reported) continue;
      if (h && /^(?:know|mean|see)$/i.test(h.form) && by(h.id + 1)?.form === ',' && b === 'ccomp') continue;
      // A bare participle without a subject or marker is not a clause.
      const first = sub.filter(c => c.upos !== 'PUNCT').reduce((a, c) => c.id < a.id ? c : a, t);
      if (!WH.test(first.form) && !kids[t.id].some(c => c.deprel === 'mark' || /^(?:nsubj|csubj|expl)/.test(c.deprel))) continue;
      add('clause', from(sub, clauseStart(t, sub)), t);
    }
    if (caseMarker(t) && h) {
      const N = h, p0 = by(t.id - 1);
      if (N.id < t.id || p0?.head === N.id && caseMarker(p0)) continue;
      if (comparative(t, N) || howAbout(t, by(N.head)) && !by(N.head).head) continue;
      // In need ... and hope ...: a separate verb after a nominal complement is outside the phrase.
      const list = from(subtree(N, !N.head && /^(?:NOUN|PROPN|PRON)$/.test(N.upos)), t);
      if (t.form.toLowerCase() === 'of' && /^nmod/.test(N.deprel) && by(N.head) && (/^(?:NOUN|PROPN|PRON|NUM|DET)$/.test(by(N.head).upos) || quantity.test(by(N.head).form))) continue;
      // Fixed expressions.
      const phrase = list.filter(c => c.upos !== 'PUNCT').sort((p, q) => p.id - q.id).map(c => c.form).join(' ');
      if (fixedPhrase.test(phrase)) continue;
      let top = N; while (/^conj/.test(top.deprel) && by(top.head)) top = by(top.head);
      const p = by(top.head);
      if (!hasVerb && !(p && /^(?:NOUN|PROPN|PRON|ADJ|NUM)$/.test(p.upos))) continue;
      // She is [in the room]: attach to the copula of the predicate noun.
      const cop = copula(N, t.id);
      add('preposition', list, top, cop);
    }
  }
  return out;
}
