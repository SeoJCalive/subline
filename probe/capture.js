(() => {
  const local = location.hostname === '127.0.0.1';
  const visualSelector = '.player-timedtext-text-container';
  const ariaSelector = '[data-uia="player-timedtext"] [aria-live]:not([aria-live="off"]), .player-timedtext [aria-live]:not([aria-live="off"]), [data-uia="timedtext-aria-live"], [data-uia="subtitle-aria-live"]';
  const segment = crypto.randomUUID();
  const writes = new Set();
  let state, episode, video, cue, lastVisible, lastAria, lastTrack, lastSelection;
  let sequence = 0, queue = [], writeError, busy = false;

  function watchId() {
    const id = location.pathname.match(/^\/watch\/(\d+)\/?$/)?.[1];
    return id && (local ? 'local-' + id : id);
  }

  function metadata(id) {
    const title = document.querySelector('[data-uia="video-title"]');
    const parts = title ? Array.from(title.querySelectorAll('span'), span => span.textContent.trim()).filter(Boolean) : [];
    return {id, title: parts[0] || title?.textContent.trim() || null, episodeLabel: parts.slice(1).join(' · ') || null};
  }

  function emit(type, details = {}) {
    queue.push({episode, event: {type, recordingId: state.recordingId, segment, sequence: ++sequence,
      atMs: Date.now(), positionSec: video && Number.isFinite(video.currentTime) ? video.currentTime : null, ...details}});
  }

  function persist() {
    if (!queue.length) return;
    const batch = queue;
    queue = [];
    const task = chrome.storage.local.set({['log:' + segment + ':' + batch[0].event.sequence]: batch})
      .catch(error => { writeError = error; console.error('SubLine 기록 저장 실패', error); })
      .finally(() => writes.delete(task));
    writes.add(task);
  }

  async function flush() {
    persist();
    await Promise.all(writes);
    if (writeError) throw writeError;
  }

  async function session(next) {
    const result = await chrome.runtime.sendMessage({channel: 'subline-session', state: next});
    if (result.error) throw new Error(result.error);
    return result.value;
  }

  function endCue(reason, atMs = Date.now()) {
    if (cue) emit('cue-end', {cueId: cue, reason, atMs});
    cue = null;
  }

  const mediaEvents = ['play', 'pause', 'seeking', 'seeked', 'ended', 'loadedmetadata'];
  function onMedia(event) {
    if (!state || !episode || episode.id !== watchId()) return;
    emit(event.type);
    if (event.type === 'seeking') endCue('seek');
    sample();
  }

  function bindVideo(next) {
    if (next === video) return;
    for (const type of mediaEvents) video?.removeEventListener(type, onMedia);
    video = next;
    for (const type of mediaEvents) video?.addEventListener(type, onMedia);
  }

  function trackEvidence() {
    // Observe only public, already-exposed tracks; never request a source or change its mode.
    return Array.from(video?.textTracks ?? []).filter(track => ['captions', 'subtitles'].includes(track.kind))
      .map(track => ({language: track.language, mode: track.mode, exposedCues: track.cues?.length ?? null,
        lastCueEndSec: track.cues?.length ? track.cues[track.cues.length - 1].endTime : null}));
  }

  function selectedSubtitle() {
    const menu = document.querySelector('[data-uia="subtitle-menu"], [data-uia="audio-subtitle-controller"]');
    const item = menu?.querySelector('[data-uia^="subtitle-item"][aria-checked="true"], [data-uia^="subtitle-item"][aria-selected="true"], [data-uia^="subtitle-item"].selected');
    const track = Array.from(video?.textTracks ?? []).find(t => ['subtitles', 'captions'].includes(t.kind) && t.mode === 'showing');
    if (!item && !track) return null;
    const label = item?.textContent.trim() || track?.label || null;
    const language = item?.getAttribute('lang') || track?.language || null;
    return {label, language, off: /^(off|끄기|꺼짐|자막 없음)$/iu.test(label || '')};
  }

  function blocks(nodes, text) {
    return Array.from(nodes, text).map(s => s?.replace(/\u00a0/g, ' ').trim()).filter(Boolean).join('\n');
  }

  function read() {
    const containers = Array.from(document.querySelectorAll(visualSelector));
    const visibleText = blocks(containers.filter(node => node.checkVisibility({checkOpacity: true, checkVisibilityCSS: true})),
      node => node.innerText);
    const aria = new Set(document.querySelectorAll(ariaSelector));
    for (const node of containers) {
      if (node.hasAttribute('aria-label')) aria.add(node);
      for (const child of node.querySelectorAll('[aria-label], [aria-live]:not([aria-live="off"])')) aria.add(child);
    }
    const accessibilityText = blocks(aria, node => node.closest('[aria-hidden="true"], [hidden]') ? ''
      : node.getAttribute('aria-label') || node.textContent);
    return {visibleText, accessibilityText};
  }

  function sample() {
    if (!state || busy) return;
    try {
      const id = watchId();
      if (!id) {
        if (episode) { endCue('left-player'); emit('left-player'); episode = null; }
        return;
      }
      const started = performance.now();
      const changed = episode?.id !== id;
      if (changed) {
        const previous = episode?.id ?? state.lastEpisodeId;
        const stale = previous && previous !== id ? lastVisible : null;
        if (episode) { endCue('episode-change'); emit('left-episode', {nextEpisodeId: id}); }
        bindVideo(document.querySelector('video'));
        episode = metadata(id);
        emit(previous && previous !== id ? 'episode-change' : 'episode-start', {previousEpisodeId: previous});
        state.lastEpisodeId = id;
        session(state).catch(error => { writeError = error; });
        lastVisible = stale;
        lastAria = lastTrack = lastSelection = undefined;
      } else {
        bindVideo(document.querySelector('video'));
        if (!episode.episodeLabel) {
          const updated = metadata(id);
          if (updated.title && (updated.title !== episode.title || updated.episodeLabel)) episode = updated;
        }
      }
      const selection = selectedSubtitle();
      if (selection && JSON.stringify(selection) !== JSON.stringify(lastSelection)) {
        emit(selection.off ? 'subtitles-off' : 'subtitle-selection', {selection});
        lastSelection = selection;
      }
      const tracks = trackEvidence();
      const trackKey = JSON.stringify(tracks);
      if (trackKey !== lastTrack) {
        const future = tracks.some(track => track.lastCueEndSec > (video?.currentTime ?? 0));
        emit('prefetch-observation', {method: 'native-text-tracks', tracks, futureCuesExposed: future,
          fullEpisode: 'not-verified'});
        lastTrack = trackKey;
      }
      const readStart = performance.now();
      const {visibleText, accessibilityText} = read();
      const readMs = performance.now() - readStart;
      const atMs = Date.now();
      const positionSec = video && Number.isFinite(video.currentTime) ? video.currentTime : null;
      const language = (selection || lastSelection)?.language;
      const supported = !(selection?.off || (!selection && lastSelection?.off)) && (!language || /^en(?:-|$)/i.test(language));
      const visible = supported ? visibleText : '';
      const accessible = supported ? accessibilityText : '';
      if (accessible !== lastAria) {
        emit('accessibility-change', {accessibilityText: accessible, atMs, positionSec});
        lastAria = accessible;
      }
      if (video?.seeking || visible === lastVisible) return;
      lastVisible = visible;
      endCue(visible ? 'replaced' : selection?.off ? 'subtitles-off' : 'cleared', atMs);
      if (!visible) return;
      const analysisStart = performance.now();
      const analysis = SubLineAnalysis.analyze(visible);
      const lookupStart = performance.now();
      const lookup = SubLineAnalysis.lookup(analysis.targets);
      const finished = performance.now();
      cue = segment + ':' + (sequence + 1);
      emit('cue-start', {cueId: cue, visibleText: visible, accessibilityText: accessible, atMs, positionSec,
        visibleLines: visible.split('\n'), analysis, lookup,
        timingMs: {read: readMs, analyze: lookupStart - analysisStart, lookup: finished - lookupStart,
          total: finished - started}});
    } finally {
      persist();
    }
  }

  const observer = new MutationObserver(sample);
  let timer;
  function observe() {
    observer.observe(document.documentElement, {subtree: true, childList: true, characterData: true,
      attributes: true, attributeFilter: ['class', 'style', 'hidden', 'aria-hidden', 'aria-label', 'aria-live', 'aria-checked', 'aria-selected']});
    timer = setInterval(sample, 250);
    sample();
  }

  document.addEventListener('fullscreenchange', () => {
    if (!state || !episode) return;
    emit(document.fullscreenElement ? 'fullscreen-enter' : 'fullscreen-exit');
    persist();
  });
  addEventListener('pagehide', () => {
    if (!state || !episode) return;
    endCue('pagehide');
    lastVisible = undefined;
    emit('pagehide');
    persist();
  });

  const initialized = session().then(current => {
    state = current;
    if (state) observe();
  });
  chrome.runtime.onMessage.addListener(({type}, _sender, reply) => {
    (async () => {
      await initialized;
      if (type === 'start' && !state && watchId()) {
        busy = true;
        const next = {recordingId: crypto.randomUUID(), lastEpisodeId: null};
        try { await session(next); state = next; }
        finally { busy = false; }
        observe();
      }
      if (type === 'stop' && state) {
        busy = true;
        try {
          await session(null);
          observer.disconnect();
          clearInterval(timer);
          if (episode) { endCue('recording-stop'); emit('recording-stop'); }
          bindVideo(null);
          episode = state = lastVisible = null;
          await flush();
        } finally { busy = false; }
      }
      if (type === 'flush') { sample(); await flush(); }
      return {ready: Boolean(watchId()), active: Boolean(state)};
    })().then(reply, error => reply({error: error.message}));
    return true;
  });
})();
