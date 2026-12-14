import { createServer } from 'node:http';
import { readFile, readdir } from 'node:fs/promises';
import { join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';

export async function serveReplay(root, port = 0) {
  const recordings = new Map();
  for (const split of ['평가', '조정']) {
    const dir = join(root, split);
    for (const name of (await readdir(dir)).filter(name => name.endsWith('.json')).sort()) {
      recordings.set(split + '/' + name, join(dir, name));
    }
  }
  const files = new Map(await Promise.all([
    ['/replay', 'replay.html', 'text/html'], ['/replay.js', 'replay.js', 'text/javascript'],
  ].map(async ([path, file, mime]) => [path, [await readFile(new URL(file, import.meta.url)), mime]])));
  const server = createServer(async (req, res) => {
    const url = new URL(req.url, 'http://127.0.0.1');
    const reply = (body, type = 'application/json') => {
      res.writeHead(200, { 'Content-Type': type + '; charset=utf-8', 'Cache-Control': 'no-store' });
      res.end(type === 'application/json' ? JSON.stringify(body) : body);
    };
    try {
      if (req.method !== 'GET') return res.writeHead(405).end();
      if (files.has(url.pathname)) return reply(...files.get(url.pathname));
      if (url.pathname === '/recordings') return reply([...recordings.keys()]);
      const file = recordings.get(url.searchParams.get('recording'));
      if (url.pathname !== '/cues' || !file) return res.writeHead(404).end();
      const limit = Number(url.searchParams.get('limit') ?? Infinity);
      if (limit < 1 || (limit !== Infinity && !Number.isSafeInteger(limit))) return res.writeHead(400).end();
      const { events } = JSON.parse(await readFile(file, 'utf8'));
      const timeline = [];
      let count = 0, active;
      for (const event of events) {
        if (event.type === 'cue-start') {
          if (count === limit) break;
          if (timeline.at(-1)?.[0] === event.atMs && timeline.at(-1)[1] === 0) timeline.pop();
          timeline.push([event.atMs, ++count, event.visibleLines.join('\n')]);
          active = event.cueId;
        } else if (event.type === 'cue-end' && event.cueId === active) {
          timeline.push([event.atMs, 0]);
          active = undefined;
        }
      }
      if (!count) return res.writeHead(422).end();
      reply(timeline);
    } catch {
      res.writeHead(500).end();
    }
  });
  await new Promise((resolve, reject) => server.once('error', reject).listen(port, '127.0.0.1', resolve));
  return { server, recordings: [...recordings.keys()], url: 'http://127.0.0.1:' + server.address().port };
}

if (process.argv[1] && resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  if (!process.argv[2]) throw Error('Usage: node serve-replay.mjs PROBE_RESULTS_DIR');
  const { url } = await serveReplay(process.argv[2]);
  console.log(url + '/replay');
}
