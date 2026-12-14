const host = document.querySelector('.player-timedtext');
const select = document.querySelector('#recording');
const metrics = [];
host.addEventListener('subline:metric', event => metrics.push(event.detail));
const delay = ms => new Promise(resolve => setTimeout(resolve, ms));

function show(id, text) {
  if (!id) return host.replaceChildren();
  const cue = document.createElement('div');
  cue.className = 'player-timedtext-text-container';
  cue.textContent = text;
  cue.dataset.id = id;
  cue.dataset.changed = performance.now();
  host.replaceChildren(cue);
}

window.waitForSubLine = async () => {
  const deadline = performance.now() + 20_000;
  while (!host.dataset.sublineReady) {
    if (host.dataset.sublineError || performance.now() > deadline) {
      throw Error(host.dataset.sublineError || 'SubLine did not preload');
    }
    await delay(20);
  }
  return JSON.parse(host.dataset.sublineReady);
};

async function collect(expected, playedMs) {
  const deadline = performance.now() + 5_000;
  while (metrics.length < expected && performance.now() < deadline) {
    if (host.dataset.sublineError) throw Error(host.dataset.sublineError);
    await delay(20);
  }
  const samples = metrics.splice(0);
  if (new Set(samples.map(sample => sample.id)).size !== samples.length || samples.length > expected) {
    throw Error('Duplicate replay samples');
  }
  return { expected, playedMs, samples, missing: expected - samples.length };
}

window.replay = async ({ recording, gapCapMs = Infinity, limit } = {}) => {
  await waitForSubLine();
  const query = new URLSearchParams({ recording });
  if (limit) query.set('limit', limit);
  const response = await fetch('/cues?' + query);
  if (!response.ok) throw Error('Replay cues: HTTP ' + response.status);
  const events = await response.json();
  const started = performance.now();
  let previous = events[0][0], elapsed = 0, expected = 0;
  for (const [at, id, text] of events) {
    elapsed += Math.min(at - previous, gapCapMs);
    previous = at;
    const remaining = started + elapsed - performance.now();
    if (remaining > 0) await delay(remaining);
    else if (expected) await delay(0); // Never batch an overdue start and clear into one observer delivery.
    show(id, text);
    if (id) expected++;
  }
  return collect(expected, performance.now() - started);
};

window.smoke = async () => {
  await waitForSubLine();
  show(1, 'Maya lent Leo a map.');
  await new Promise(resolve => queueMicrotask(() => {
    show(2, 'She reads books.');
    resolve();
  }));
  return collect(2, 0);
};

const recordings = await fetch('/recordings').then(response => response.json());
for (const name of recordings) select.add(new Option(name, name));
const button = document.querySelector('#play');
button.onclick = async () => {
  button.disabled = true;
  const status = document.querySelector('#status');
  status.value = 'Playing';
  try {
    const { expected, samples, missing } = await replay({ recording: select.value });
    status.value = 'Cues: ' + expected + ', dropped: ' + samples.filter(x => x.dropped).length + ', missing: ' + missing;
  } catch (error) {
    status.value = error.message;
  } finally {
    button.disabled = false;
  }
};
