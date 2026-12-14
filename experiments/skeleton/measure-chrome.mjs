import assert from 'node:assert/strict';
import { spawn } from 'node:child_process';
import { once } from 'node:events';
import { mkdtemp, readFile, readdir, rm, stat, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { setTimeout as delay } from 'node:timers/promises';
import { fileURLToPath } from 'node:url';
import { parseArgs } from 'node:util';
import { serveReplay } from './serve-replay.mjs';

const extension = fileURLToPath(new URL('extension/', import.meta.url));
const { values: args } = parseArgs({ options: {
  root: { type: 'string' }, recording: { type: 'string' }, context: { type: 'string' },
  rate: { type: 'string', default: '1' }, 'cap-ms': { type: 'string' },
  limit: { type: 'string' }, output: { type: 'string' }, smoke: { type: 'boolean' },
  screenshot: { type: 'string' },
} });
const rate = Number(args.rate);
const gapCapMs = args['cap-ms'] && Number(args['cap-ms']);
const limit = args.limit && Number(args.limit);
assert(args.root && ['content', 'offscreen'].includes(args.context) && [1, 4].includes(rate),
  'Use --root PROBE_RESULTS --context content|offscreen [--rate 1|4] [--cap-ms MS] [--limit CUES]');
assert(gapCapMs === undefined || gapCapMs > 0 && Number.isFinite(gapCapMs));
assert(limit === undefined || Number.isSafeInteger(limit) && limit > 0);
assert(!args.screenshot || args.smoke, 'Screenshots are limited to the synthetic smoke case');

function cdp(browser) {
  const pending = new Map();
  const events = new Map();
  let id = 0;
  let partial = '';
  const outbound = browser.stdio[3];
  const inbound = browser.stdio[4];
  outbound.on('error', () => {});
  inbound.setEncoding('utf8').on('data', chunk => {
    partial += chunk;
    let end;
    while ((end = partial.indexOf('\0')) >= 0) {
      const message = JSON.parse(partial.slice(0, end));
      partial = partial.slice(end + 1);
      if (message.id) {
        const operation = pending.get(message.id);
        if (!operation) continue;
        pending.delete(message.id);
        if (message.error) operation.reject(Error(operation.method + ': ' + message.error.message));
        else operation.resolve(message.result);
      } else {
        events.get(message.method)?.(message.params);
      }
    }
  });
  inbound.on('close', () => {
    for (const operation of pending.values()) operation.reject(Error('Chrome CDP pipe closed'));
    pending.clear();
  });
  return {
    send(method, params = {}, sessionId) {
      return new Promise((resolve, reject) => {
        pending.set(++id, { method, resolve, reject });
        outbound.write(JSON.stringify({ id, method, params, sessionId }) + '\0');
      });
    },
    on: (name, fn) => events.set(name, fn),
  };
}

async function bytes(dir) {
  let total = 0;
  for (const entry of await readdir(dir, { withFileTypes: true })) {
    const path = join(dir, entry.name);
    total += entry.isDirectory() ? await bytes(path) : (await stat(path)).size;
  }
  return total;
}

async function peakRssKiB(pid) {
  if (!pid) return null;
  try {
    const status = await readFile('/proc/' + pid + '/status', 'utf8');
    return Number(/^VmHWM:\s+(\d+)/m.exec(status)?.[1]) || null;
  } catch (error) {
    if (['ENOENT', 'EACCES'].includes(error.code)) return null;
    throw error;
  }
}

function stats(values) {
  if (!values.length) return null;
  const sorted = values.sort((a, b) => a - b);
  const n = sorted.length;
  return {
    median: (sorted[Math.floor((n - 1) / 2)] + sorted[Math.floor(n / 2)]) / 2,
    p95: sorted[Math.ceil(0.95 * n) - 1], max: sorted[n - 1],
  };
}

const web = await serveReplay(args.root);
const profile = await mkdtemp(join(tmpdir(), 'subline-chrome-'));
const browser = spawn('/usr/bin/google-chrome', [
  '--headless=new', '--remote-debugging-pipe', '--enable-unsafe-extension-debugging',
  '--offscreen-document-testing',
  '--disable-background-networking', '--disable-component-update', '--no-first-run',
  '--disable-renderer-backgrounding', '--disable-background-timer-throttling',
  '--host-resolver-rules=MAP * ~NOTFOUND, EXCLUDE 127.0.0.1',
  '--user-data-dir=' + profile, 'about:blank',
], { stdio: ['ignore', 'ignore', 'ignore', 'pipe', 'pipe'] });
const exited = once(browser, 'close');
const stop = () => browser.kill('SIGTERM');
process.once('SIGINT', stop);
process.once('SIGTERM', stop);
const devtools = cdp(browser);
const send = devtools.send;

async function js(session, expression) {
  const { result, exceptionDetails } = await send('Runtime.evaluate', {
    expression, awaitPromise: true, returnByValue: true,
  }, session);
  if (exceptionDetails) throw Error(exceptionDetails.exception?.description || exceptionDetails.text);
  return result.value;
}

try {
  const { product } = await send('Browser.getVersion');
  const { id } = await send('Extensions.loadUnpacked', { path: extension });
  const targets = async () => (await send('Target.getTargets')).targetInfos;
  const attach = async targetId => (await send('Target.attachToTarget', { targetId, flatten: true })).sessionId;
  const page = await attach((await targets()).find(target => target.type === 'page').targetId);
  const url = web.url + '/replay?context=' + args.context;
  const throttle = session => send('Emulation.setCPUThrottlingRate', { rate }, session);
  await throttle(page);
  await send('Page.enable', {}, page);
  const loaded = new Promise(resolve => devtools.on('Page.loadEventFired', resolve));
  await send('Page.navigate', { url }, page);
  await loaded;
  const cold = await js(page, 'waitForSubLine()');

  let parser = page;
  if (args.context === 'offscreen') {
    const offscreen = (await targets()).find(target => target.url === 'chrome-extension://' + id + '/offscreen.html');
    assert(offscreen, 'Offscreen parser must be a debuggable CDP target');
    parser = await attach(offscreen.targetId);
    await throttle(parser);
  }

  // Verify that CDP throttles the actual target thread, not just the replay tab.
  const calibration = {};
  if (rate === 4) {
    const workload = `(() => {
      const times = [];
      function run() {
        let acc = 1;
        for (let i = 0; i < 8_000_000; i++) acc = Math.imul(acc ^ i, 31);
        return acc;
      }
      run();
      for (let i = 0; i < 3; i++) {
        const start = performance.now();
        const acc = run();
        times.push([performance.now() - start, acc]);
      }
      return times;
    })()`;
    for (const [name, session] of parser === page ? [['shared', page]] : [['parser', parser], ['replay', page]]) {
      await send('Emulation.setCPUThrottlingRate', { rate: 1 }, session);
      const normal = stats((await js(session, workload)).map(([ms]) => ms)).median;
      await throttle(session);
      const throttled = stats((await js(session, workload)).map(([ms]) => ms)).median;
      calibration[name] = { normal, throttled, ratio: throttled / normal };
    }
  }

  if (args.smoke) {
    const result = await js(page, 'smoke()');
    assert.equal(result.missing, 0);
    assert.equal(result.samples.find(x => x.id === 1).dropped, 'result');
    assert(Number.isFinite(result.samples.find(x => x.id === 2).painted));
    const overlay = await js(page, '({ visible: document.querySelector("#subline-overlay").checkVisibility(), ' +
      'roles: [...document.querySelectorAll("#subline-overlay .role")].map(x => x.textContent), ' +
      'slashes: document.querySelectorAll("#subline-overlay .slash").length })');
    assert(overlay.visible && overlay.roles.includes('subject') && overlay.roles.includes('object') && overlay.slashes > 0);
    if (args.screenshot) {
      const { data } = await send('Page.captureScreenshot', { format: 'png' }, page);
      await writeFile(args.screenshot, Buffer.from(data, 'base64'));
    }
    console.log(JSON.stringify({ product, context: args.context, rate, cold, calibration, overlay, smoke: 'passed' }));
  } else {
    const markers = [];
    devtools.on('Tracing.dataCollected', ({ value }) => {
      markers.push(...value.filter(x => x.name === 'subline-parser' || x.name === 'subline-replay'));
    });
    const traceEnded = new Promise(resolve => devtools.on('Tracing.tracingComplete', resolve));
    await send('Tracing.start', { categories: 'blink.user_timing' });
    await js(parser, 'performance.mark("subline-parser").name');
    await js(page, 'performance.mark("subline-replay").name');
    await send('Tracing.end');
    await traceEnded;
    const pid = name => markers.find(x => x.name === name)?.pid;
    const recording = args.recording ?? web.recordings.find(name => name.startsWith('평가/'));
    assert(web.recordings.includes(recording), 'Unknown recording');
    const options = JSON.stringify({ recording, limit, gapCapMs });
    const { expected, samples, missing, playedMs } = await js(page, 'replay(' + options + ')');
    const painted = samples.filter(x => x.painted !== undefined);
    assert(painted.length, 'No overlay frames were measured');
    const metric = fn => stats(painted.map(fn));
    const wasmBytes = (await stat(join(extension, 'assets/ort-wasm-simd-threaded.wasm'))).size;
    const modelBytes = await bytes(join(extension, 'assets/model'));
    const summary = {
      product, context: args.context, rate, recording, limit: limit ?? null, gapCapMs: gapCapMs ?? null,
      expected, painted: painted.length, missing, playedMs,
      droppedResult: samples.filter(x => x.dropped === 'result').length,
      droppedFrame: samples.filter(x => x.dropped === 'frame').length,
      atLeast100Ms: painted.filter(x => x.painted - x.observed >= 100).length,
      mutationToPaintedAtLeast100Ms: painted.filter(x => x.painted - x.changed >= 100).length,
      firstCue: samples.find(x => x.id === 1), cold, calibration,
      peakRssKiB: {
        parserRenderer: await peakRssKiB(pid('subline-parser')),
        replayRenderer: await peakRssKiB(pid('subline-replay')),
      },
      bundle: { wasmBytes, modelBytes, totalBytes: await bytes(extension) },
      ms: {
        mutationToObserve: metric(x => x.observed - x.changed),
        observeToReceive: metric(x => x.received - x.observed),
        analysis: metric(x => x.analysisMs),
        receiveToWrite: metric(x => x.written - x.received),
        writeToPainted: metric(x => x.painted - x.written),
        receiveToPainted: metric(x => x.painted - x.received),
        observeToPainted: metric(x => x.painted - x.observed),
        mutationToPainted: metric(x => x.painted - x.changed),
      },
    };
    if (args.output) await writeFile(args.output, JSON.stringify({ summary, samples }, null, 2) + '\n');
    console.log(JSON.stringify(summary));
    assert.equal(missing, 0, 'Replay lost cue metrics');
  }
} finally {
  try {
    await Promise.race([send('Browser.close').catch(() => {}), delay(1000, undefined, { ref: false })]);
    if (await Promise.race([exited.then(() => false), delay(3000, true, { ref: false })])) stop();
    await exited;
  } finally {
    web.server.close();
    await rm(profile, { recursive: true, force: true });
  }
}
