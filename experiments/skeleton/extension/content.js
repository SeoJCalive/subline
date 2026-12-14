(() => {
  const host = document.querySelector('.player-timedtext');
  if (!host) return;
  const mode = new URL(location.href).searchParams.get('context') ?? 'content';
  const overlay = document.createElement('div');
  overlay.id = 'subline-overlay';
  overlay.setAttribute('aria-hidden', 'true');
  host.after(overlay);

  async function message(payload) {
    const reply = await chrome.runtime.sendMessage(payload);
    if (reply?.error) throw Error(reply.error);
    return reply;
  }

  async function start() {
    const began = performance.now();
    if (mode === 'offscreen') {
      await message('create-offscreen');
      const { loadMs } = await message({ target: 'offscreen' });
      return { analyze: (text, previousCue) => message({ target: 'offscreen', text, previousCue }), loadMs, readyMs: performance.now() - began };
    }
    const engine = await import(chrome.runtime.getURL('engine.mjs'));
    const { loadMs } = await engine.preload();
    return { analyze: engine.analyze, loadMs, readyMs: performance.now() - began };
  }

  const ready = start();
  ready.then(({ loadMs, readyMs }) => {
    host.dataset.sublineReady = JSON.stringify({ loadMs, readyMs });
  }, error => { host.dataset.sublineError = error.message; });

  function render(text, { role, boundary, items }) {
    if (items) {
      // Group coincident role/chunk labels and split only at actual range edges.
      const edges = new Set([0, text.length]);
      for (const item of items) for (const [a, b] of item.ranges) { edges.add(a); edges.add(b); }
      const offsets = [...edges].sort((a, b) => a - b);
      const fragment = document.createDocumentFragment();
      for (const [i, start] of offsets.slice(0, -1).entries()) {
        const span = document.createElement('span');
        const labels = new Set();
        for (const { kind, label, ranges } of items) {
          if (kind === 'boundary' && ranges[0][0] === start) {
            const slash = document.createElement('span');
            slash.className = 'slash';
            slash.textContent = '/';
            fragment.append(slash);
          } else if (kind === 'expression') {
            if (ranges.some(([a, b]) => a <= start && start < b)) span.className = 'expression';
          } else if (label !== 'verb' && ranges[0][0] === start) labels.add(label);
        }
        if (labels.size) {
          const label = document.createElement('span');
          label.textContent = [...labels].join(' · ');
          span.classList.add('annotated');
          span.append(label);
        }
        span.append(text.slice(start, offsets[i + 1]));
        fragment.append(span);
      }
      overlay.replaceChildren(fragment);
      return;
    }
    const marks = [];
    for (const item of role) {
      const [label, span] = item.split('@');
      marks.push({ offset: Number(span.split(':', 1)[0]), label });
    }
    for (const item of boundary) marks.push({ offset: Number(item.slice(2).split(':', 1)[0]), label: '/' });
    marks.sort((a, b) => a.offset - b.offset || Number(b.label === '/') - Number(a.label === '/'));
    const fragment = document.createDocumentFragment();
    let cursor = 0;
    for (const { offset, label } of marks) {
      fragment.append(text.slice(cursor, offset));
      const mark = document.createElement('span');
      mark.className = label === '/' ? 'slash' : 'role';
      mark.textContent = label;
      fragment.append(mark);
      cursor = offset;
    }
    fragment.append(text.slice(cursor));
    overlay.replaceChildren(fragment);
  }

  let previous;
  const cue = () => host.firstElementChild;
  const record = detail => host.dispatchEvent(new CustomEvent('subline:metric', { detail }));
  new MutationObserver(async () => {
    const observed = performance.now();
    const node = cue();
    overlay.replaceChildren();
    if (!node) return;
    const { id, changed } = node.dataset;
    const text = node.textContent;
    const previousCue = previous?.id + 1 === Number(id) ? previous.text : '';
    previous = { id: Number(id), text };
    const sample = { id: Number(id), changed: Number(changed), observed };
    try {
      const { analyze } = await ready;
      const result = await analyze(text, previousCue);
      sample.received = performance.now();
      sample.analysisMs = result.analysisMs;
      if (node !== cue()) return record({ ...sample, dropped: 'result' });
      render(text, result);
      sample.written = performance.now();
      // The second callback follows a rendering opportunity, not a GPU presentation fence.
      requestAnimationFrame(() => requestAnimationFrame(() => {
        if (node !== cue()) return record({ ...sample, dropped: 'frame' });
        record({ ...sample, painted: performance.now() });
      }));
    } catch (error) {
      host.dataset.sublineError = error.message;
    }
  }).observe(host, { childList: true });
})();
