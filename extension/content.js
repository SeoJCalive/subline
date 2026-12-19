(() => {
  const {read} = SubLinePlayer;
  const url = chrome.runtime.getURL.bind(chrome.runtime);
  let status = '자막 준비 중', store, draw, analyze, current, result, running, last = '', episodeId, paused = false;
  const host = document.createElement('subline-view');
  host.style.cssText = 'all:initial;position:fixed;inset:0;z-index:2147483646;pointer-events:none;display:block';
  const root = host.attachShadow({mode:'closed'});
  const sheet = new CSSStyleSheet();
  root.adoptedStyleSheets = [sheet];
  const covered = new Set();
  function restore() {
    for (const node of covered) node.removeAttribute('data-subline-covered');
    covered.clear();
    root.querySelector('.sl-layer')?.remove();
  }
  function reset(message) {
    current = result = null;
    last = '';
    restore();
    root.replaceChildren();
    host.remove();
    status = message;
  }
  function failed(error) {
    reset('자막 읽기 실패 · 원래 자막 표시 중');
    console.warn('SubLine:',error.message);
  }
  function paint() {
    const {nodes} = current;
    const parent = document.fullscreenElement || document.body;
    if (host.parentNode !== parent) parent.append(host);
    const rects = nodes.map(node => node.getBoundingClientRect());
    const left = Math.min(...rects.map(r => r.left)), right = Math.max(...rects.map(r => r.right));
    const top = Math.min(...rects.map(r => r.top)), bottom = Math.max(...rects.map(r => r.bottom));
    if (bottom <= top || right <= left || bottom < 0 || top > innerHeight) throw Error('Subtitle position unavailable');
    const layer = draw(root,result,store,innerWidth-24);
    layer.style.position = 'absolute';
    const {width,height} = layer.getBoundingClientRect();
    if (!width || !height || height > innerHeight) throw Error('Overlay does not fit');
    const frame = host.getBoundingClientRect();
    const x = Math.max(0,Math.min(innerWidth-width,(left+right-width)/2));
    const lift = layer.classList.contains('sl-raised') ? innerHeight * .1 : 0;
    const y = Math.max(0,Math.min(innerHeight-height,(top+bottom-height)/2-lift));
    // zoom affects CSS offsets too; position in the unscaled parent's coordinates.
    layer.style.left = (x-frame.left)/Number(layer.style.zoom)+'px';
    layer.style.top = (y-frame.top)/Number(layer.style.zoom)+'px';
    for (const node of nodes) {
      node.setAttribute('data-subline-covered','');
      covered.add(node);
    }
    status = result.unavailable ? '사전 열기 실패 · 문법만 표시 중' : '영어 자막 표시 중';
  }
  // At most one in flight and the newest pending cue. Identity also guards A → B → A.
  async function run() {
    if (running || !current || !analyze) return;
    running = true;
    try {
      while (current && !result) {
        const job = current;
        try {
          const cue = await analyze(job.visibleText,job.previous);
          if (job !== current) continue;
          sample();
          if (job !== current) continue;
          result = {...cue, title:job.episode.title};
          paint();
        } catch (error) {
          if (job === current) failed(error);
        }
      }
    } finally { running = false; }
  }
  function sample(redraw = false) {
    try {
      if (!chrome.runtime?.id) {
        observer.disconnect();
        clearInterval(timer);
        return reset('확장 꺼짐');
      }
      if (paused || !store) return;
      if (store.enabled === false) return reset('SubLine 꺼짐');
      const next = read();
      if (!next) { episodeId = null; return reset('넷플릭스 재생 대기 중'); }
      if (episodeId !== next.episode.id) {
        reset('영어 자막 대기 중');
        episodeId = next.episode.id;
      }
      if (next.inactive) return reset('영어 자막 대기 중');
      const {visibleText:text, nodes} = next;
      if (!text || !/[a-z]/i.test(text) || /[가-힣ぁ-ヿ一-鿿]/u.test(text)) {
        if (current) { current = result = null; restore(); }
        status = analyze ? '영어 자막 대기 중' : '자막 준비 중';
        return;
      }
      if (current && text === current.visibleText) {
        // Netflix can replace the subtitle DOM without advancing the cue.
        // Keep its analysis and previous-cue context; only move the overlay.
        const moved = nodes.length !== current.nodes.length || nodes.some((n,i) => n !== current.nodes[i]);
        if (moved) {
          restore();
          current.nodes = nodes;
        }
        current.episode = next.episode;
        if (result && (redraw || moved)) paint();
        return;
      }
      restore();
      current = {...next, previous:last};
      last = text;
      result = null;
      run();
    } catch (error) { failed(error); }
  }
  const observer = new MutationObserver(records => {
    if (records.every(r => r.type === 'childList' && (r.addedNodes[0] === host || r.removedNodes[0] === host))) return;
    sample(records.some(r => r.type === 'attributes' && covered.has(r.target)));
  });
  observer.observe(document.documentElement,{subtree:true,childList:true,characterData:true,attributes:true,
    attributeFilter:['class','style','hidden','aria-checked','aria-selected','lang']});
  const timer = setInterval(sample,250);
  addEventListener('resize',() => sample(true));
  document.addEventListener('fullscreenchange',() => sample(true));
  document.addEventListener('seeking',() => reset('탐색 중'),true);
  document.addEventListener('seeked',() => sample(),true);
  addEventListener('pagehide',() => { paused = true; reset('재생 종료'); });
  addEventListener('pageshow',() => { paused = false; sample(); });
  chrome.runtime.onMessage.addListener((msg,_,reply) => {
    if (msg === 'status') reply(status);
  });
  chrome.storage.onChanged.addListener((changes,area) => {
    if (area !== 'local' || !store) return;
    for (const [key,value] of Object.entries(changes)) store[key] = value.newValue;
    sample(true);
  });
  Promise.all([
    chrome.storage.local.get().then(data => { store = data; sample(); }),
    fetch(url('overlay.css')).then(r => { if (!r.ok) throw Error('CSS'); return r.text(); }).then(css => sheet.replace(css)),
    import(url('overlay.mjs')), import(url('pipeline.mjs')).then(m => m.prepare()),
  ]).then(([, , renderer, ready]) => {
    draw = renderer.draw;
    analyze = ready;
    sample();
    run();
  }).catch(error => { observer.disconnect(); clearInterval(timer); failed(error); });
})();
