const status = document.querySelector('#status');
const start = document.querySelector('#start');
const stop = document.querySelector('#stop');
const save = document.querySelector('#export');
let tabId;

async function send(type) {
  const result = await chrome.tabs.sendMessage(tabId, {type});
  if (result.error) throw new Error(result.error);
  return result;
}

async function refresh() {
  const state = await send('status').catch(() => null);
  start.disabled = !state?.ready || state.active;
  stop.disabled = !state?.active;
  save.disabled = false;
  status.textContent = state?.active ? '기록 중' : state?.ready ? '기록 정지' : '넷플릭스 재생 화면을 여세요.';
}

async function exportEpisodes() {
  await send('flush').catch(error => {
    if (!/Receiving end does not exist|Could not establish connection/.test(error.message)) throw error;
  });
  const episodes = new Map();
  for (const [key, batch] of Object.entries(await chrome.storage.local.get(null))) {
    if (!key.startsWith('log:')) continue;
    for (const row of batch) {
      const id = row.episode.id;
      let rows = episodes.get(id);
      if (!rows) episodes.set(id, rows = []);
      rows.push(row);
    }
  }
  for (const [id, rows] of episodes) {
    rows.sort(({event: a}, {event: b}) => a.atMs - b.atMs || a.sequence - b.sequence);
    let episode = {...rows[0].episode};
    for (const {episode: next} of rows) {
      if ('episodeTitle' in next) {
        // Do not use legacy title guesses to fill gaps in a new capture.
        if (!('episodeTitle' in episode)) episode = {...next};
        episode.title = next.title || episode.title;
        episode.episodeLabel = next.episodeLabel || episode.episodeLabel;
        episode.episodeTitle = next.episodeTitle || episode.episodeTitle;
      } else if (!('episodeTitle' in episode) && next.title) {
        episode = {...next};
      }
    }
    const namePart = (text, limit) => (text || '').replace(/[^\p{L}\p{N}_ -]/gu, '_').slice(0, limit).trim();
    const title = [namePart(episode.title, 60), namePart(episode.episodeLabel || episode.episodeTitle, 30)].filter(Boolean).join(' - ') || 'subline';
    const data = {schemaVersion: 1, episode, events: rows.map(row => row.event)};
    const file = new Blob([JSON.stringify(data, null, 2)], {type: 'application/json'});
    const url = URL.createObjectURL(file);
    try {
      await chrome.downloads.download({url, filename: 'subline/' + title + '-' + id + '.json', conflictAction: 'uniquify'});
    } finally {
      // The download request has acquired the Blob; release the popup's reference.
      URL.revokeObjectURL(url);
    }
  }
  return episodes.size;
}

for (const button of [start, stop, save]) {
  button.addEventListener('click', async () => {
    for (const control of [start, stop, save]) control.disabled = true;
    try {
      const count = button === save ? await exportEpisodes() : (await send(button.id), null);
      await refresh();
      if (count !== null) status.textContent = count ? count + '편 다운로드 요청' : '내보낼 기록이 없습니다.';
    } catch (error) {
      await refresh();
      status.textContent = '실패: ' + error.message;
    }
  });
}

chrome.tabs.query({active: true, currentWindow: true}).then(async ([tab]) => {
  tabId = tab.id;
  await refresh();
});
