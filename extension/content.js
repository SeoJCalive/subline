(() => {
  const {read} = SubLinePlayer;
  const url = chrome.runtime.getURL.bind(chrome.runtime);
  // On direct watch navigations, starting analysis at document_end can stall player startup.
  // Give it the first 1.8 s (format checks began by 1.4 s without analysis). Waiting for
  // video itself is too late: the first subtitle can arrive with it.
  let startEarly;
  const headStart = /^\/watch\/\d+\/?$/.test(location.pathname) ? new Promise(resolve => {
    const timeout = setTimeout(() => startEarly(),1800);
    startEarly = () => {
      clearTimeout(timeout);
      startEarly = null;
      resolve();
    };
  }) : null;
  let status = 'preparing', store, draw, analyze, current, result, running, last = '', episodeId, paused = false;
  let selectLanguage, activeTag, languageChange, initializationFailed = false;
  // Whether the last subtitles with words were in another language. Before the first ones nobody knows.
  let track, recent, foreign, doubt, choice = null;
  const host = document.createElement('subline-view');
  host.style.cssText = 'all:initial;inset:0;pointer-events:none;user-select:text;display:block';
  const root = host.attachShadow({mode:'closed'});
  const sheet = new CSSStyleSheet();
  root.adoptedStyleSheets = [sheet];
  const covered = new Set();
  // Right after the picture inside the player, the controls, menus and ads that cover the player's own subtitle cover
  // this one too, and keys reach the player. The picture is a stacking context of its own. Out of it and without
  // another, the word under the pointer can still rise above all of them.
  let picture;
  function mount() {
    const subtitle = document.querySelector('.player-timedtext'), player = subtitle?.closest('[tabindex]');
    picture = player && [...player.children].find(e => e.contains(subtitle));
    const parent = player || document.fullscreenElement || document.body;
    if (picture ? host.previousSibling === picture : host.parentNode === parent) return;
    host.style.position = picture ? 'absolute' : 'fixed';
    host.style.zIndex = picture ? 'auto' : 2147483646;
    if (picture) picture.after(host);
    else parent.append(host);
    // Moving the host closed it.
    for (const box of root.querySelectorAll('[popover]')) box.showPopover();
  }
  // How much of the picture the controls take. An open menu makes them shorter for a while.
  let controls = {height:0};
  function measureControls() {
    const box = document.querySelector('[data-uia="controls-standard"]')?.getBoundingClientRect();
    if (!box?.height) return false;
    const size = innerWidth+'x'+innerHeight, height = innerHeight-box.top+1;
    if (size === controls.size && height <= controls.height) return false;
    controls = {size,height};
    return true;
  }
  // While the controls show, clear boxes across the whole picture take every press, for the player's own subtitle has
  // nothing to press. Raise the word under the pointer above them, unless something is drawn or can be pressed there.
  let pointer = [-1,-1];
  function solid(node) {
    const {backgroundColor,backgroundImage} = getComputedStyle(node);
    return node.matches('a,button,input,select,img,svg,video,canvas,[role],[tabindex]') ||
      backgroundColor !== 'rgba(0, 0, 0, 0)' || backgroundImage.includes('url(');
  }
  function raise() {
    const layer = root.querySelector('.sl-layer');
    if (!layer || !picture) return;
    let word = root.elementsFromPoint(...pointer).find(e => root.contains(e))?.closest('.sl-layer button');
    if (word) for (const node of document.elementsFromPoint(...pointer)) {
      if (node === host) continue;
      if (picture.contains(node)) break;
      if (solid(node)) { word = null; break; }
    }
    const old = layer.querySelector('.sl-over');
    if (old === (word || null)) return;
    old?.classList.remove('sl-over');
    word?.classList.add('sl-over');
  }
  for (const type of ['pointermove','pointerdown']) addEventListener(type,e => {
    pointer = [e.clientX,e.clientY];
    raise();
  },true);
  // Keys belong to the player after a press on a word, and once a focused word is gone.
  let releasing = false;
  const player = () => host.parentElement?.closest('[tabindex]');
  function release() {
    releasing = true;
    player()?.focus({preventScroll:true});
    releasing = false;
  }
  root.addEventListener('mousedown',e => {
    if (!player() || !e.target.closest('.sl-layer,.sl-lookup :is(button,summary)')) return;
    e.preventDefault();
    release();
  });
  // The list of exceptions hears the keys while it is open, and then gives the focus to its select.
  let pressed = false;
  for (const type of ['pointerdown','keydown']) addEventListener(type,() => { pressed = type === 'pointerdown'; },true);
  root.addEventListener('focusin',({target}) => {
    if (pressed && player() && target.localName === 'select') release();
  });
  // The player also takes focus by itself whenever its controls hide. Only a key or a press may move a reader off a word,
  // out of an open list or out of a lookup opened from the keyboard.
  root.addEventListener('focusout',({target,relatedTarget,sourceCapabilities}) => {
    if (releasing || sourceCapabilities || !relatedTarget?.contains(host)) return;
    if (!target.matches('.sl-layer button,[role=option]') && !target.closest('.sl-lookup')?.keyboard) return;
    queueMicrotask(() => target.focus({preventScroll:true}));
  });
  function uncover() {
    for (const node of covered) node.removeAttribute('data-subline-covered');
    covered.clear();
  }
  function restore() {
    uncover();
    if (root.activeElement?.closest('.sl-layer')) release();
    root.querySelector('.sl-layer')?.remove();
  }
  function clearCue(message) {
    current = result = null;
    last = '';
    restore();
    status = message;
  }
  function reset(message) {
    clearCue(message);
    root.replaceChildren();
    host.remove();
  }
  function failed(error, initializing = false) {
    if (initializing) initializationFailed = true;
    reset(initializing ? 'startupFailed' : 'readFailed');
    console.warn('SubLine:',error.message);
  }
  function paint() {
    const {nodes} = current;
    mount();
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
    // Caps and links extend the layer upward only. Keep the English in place.
    const caps = [...layer.querySelectorAll('.sl-row')].reduce((sum,row) => sum+(parseFloat(row.style.getPropertyValue('--cap')) || 0)+(parseFloat(row.style.marginTop) || 0),0)*Number(layer.style.zoom);
    // The player lifts its subtitle above the controls while they show. Stand above their place all along, or a word
    // moves away from the pointer that comes for it.
    const floor = innerHeight-controls.height;
    const y = Math.max(0,Math.min(floor,Math.min(floor,bottom)-(bottom-top-height+caps)/2)-height-lift);
    // zoom affects CSS offsets too; position in the unscaled parent's coordinates.
    layer.style.left = (x-frame.left)/Number(layer.style.zoom)+'px';
    layer.style.top = (y-frame.top)/Number(layer.style.zoom)+'px';
    root.querySelector('.sl-lookup')?.place();
    for (const node of nodes) {
      node.setAttribute('data-subline-covered','');
      covered.add(node);
    }
    raise();
    status = result.unavailable ? 'dictionaryFailed' : 'showing';
  }
  // At most one in flight and the newest pending cue. Identity also guards A → B → A.
  async function run() {
    if (running || !current || !analyze) return;
    running = true;
    try {
      while (current && !result && analyze) {
        const job = current;
        try {
          const cue = await analyze(job.visibleText,job.previous);
          if (job !== current) continue;
          sample();
          if (job !== current) continue;
          const {episode} = job;
          result = {...cue, get title() { return episode.title; }};
          paint();
        } catch (error) {
          if (job === current) failed(error);
        }
      }
    } finally { running = false; }
  }
  // The menu marks the chosen subtitle only in the name of its row, and tells the language only by its label.
  function readMenu() {
    const row = document.querySelector('[data-uia^="subtitle-item-selected"]'), label = row?.textContent.trim();
    if (!label || label === choice?.label) return;
    const name = new Intl.DisplayNames([document.documentElement.lang || 'en'],{type:'language'}).of('en').toLowerCase();
    const isEnglish = row => row.textContent.toLowerCase().includes(name);
    const language = isEnglish(row) ? 'en' : null, off = !language && row.matches(':first-child');
    // Where no row is called English, the menu may call it something else.
    const other = !language && !off && [...document.querySelectorAll('[data-uia^="subtitle-item"]')].some(isEnglish);
    choice = {label, language, off, other};
  }
  // The player does not always tell which language is on. One caption is weak evidence: Korean ones
  // have English letters (FBI가 왔어요) and English ones quote 김치. Judge by the last ten as well.
  // Next to other letters, or after another language, names alone (New York) are no English either.
  const latin = /\p{Script=Latin}+/gu, other = /(?:(?!\p{Script=Latin})[\p{L}\p{M}])+/gu;
  const sentence = /(?<!\p{L})(?:\p{Ll}+|I)(?!\p{L})/u;
  const count = (text,letters) => text.match(letters)?.length ?? 0;
  function english(text) {
    const captions = recent.slice(-10), others = count(captions.join('\n'),other);
    const words = captions.filter(line => !others && !doubt || sentence.test(line)).join('\n');
    return !foreign && count(text,latin) >= count(text,other) && count(words,latin) > others;
  }
  // What the subtitles are while none has letters: as the menu says, or else as the last ones were.
  function elsewhere() {
    if (choice?.other || foreign) return true;
    const captions = recent.join('\n'), others = count(captions,other), words = count(captions,latin);
    return others || words ? others > words : !choice && doubt;
  }
  // French or Spanish shares the letters. Chrome tells them apart once there are ten, and takes
  // short English lines for another language less often with twenty.
  async function detect() {
    const captions = recent;
    const {isReliable,languages} = await chrome.i18n.detectLanguage(captions.join('\n'));
    const found = isReliable && languages[0].language !== 'en';
    if (captions !== recent || found === foreign) return;
    foreign = found;
    sample();
  }
  function sample(redraw = false) {
    try {
      if (!chrome.runtime?.id) {
        observer.disconnect();
        clearInterval(timer);
        // SubLine can be back whenever the reader comes to this tab or leaves it for the settings.
        for (const type of ['focus','blur','visibilitychange']) addEventListener(type,announce);
        announce();
        return reset('extensionDisabled');
      }
      if (startEarly && document.querySelector('video,.player-timedtext-text-container')) startEarly();
      if (paused || !store) return;
      if (store.enabled === false) return reset('disabled');
      if (initializationFailed) return reset('startupFailed');
      const next = read();
      if (!next) { episodeId = null; return reset('waitingPlayback'); }
      if (episodeId !== next.episode.id) {
        clearCue(analyze ? 'waitingEnglish' : 'preparing');
        root.querySelector('.sl-lookup')?.remove();
        episodeId = next.episode.id;
        track = choice = null;
      }
      readMenu();
      const shifted = measureControls();
      if (next.status === 'seeking') return clearCue(next.status);
      if (next.status) {
        if (next.status === 'nonEnglish') doubt = true;
        return reset(next.status);
      }
      const {visibleText:text, nodes} = next;
      const {language,label:chosen} = choice || {language:next.language,label:next.track};
      if (track !== chosen) {
        track = chosen;
        recent = [];
        foreign = false;
      }
      if (text && text !== recent.at(-1)) {
        recent = [...recent.slice(-19),text];
        if (!language && recent.length > 9) detect();
      }
      if (!/[a-z]/i.test(text) || !language && !english(text)) {
        if (current) { current = result = null; restore(); }
        status = !language && (/\p{L}/u.test(text) || elsewhere()) ? 'nonEnglish'
          : choice?.off ? 'subtitlesOff' : analyze && (language || doubt !== undefined) ? 'waitingEnglish' : 'preparing';
        if (status === 'nonEnglish') doubt = true;
        return;
      }
      doubt = false;
      if (current && text === current.visibleText) {
        // Netflix can replace the subtitle DOM without advancing the cue, as it does whenever its controls hide.
        // Keep its analysis, previous-cue context and focused word; only move the overlay.
        const moved = nodes.length !== current.nodes.length || nodes.some((n,i) => n !== current.nodes[i]);
        if (moved) {
          uncover();
          current.nodes = nodes;
        }
        if (result && (redraw || moved || shifted)) paint();
        return;
      }
      restore();
      current = {...next, previous:last};
      last = text;
      result = null;
      run();
    } catch (error) { failed(error); } finally { raise(); }
  }
  const observer = new MutationObserver(records => {
    if (records.every(r => r.type === 'childList' && (r.addedNodes[0] === host || r.removedNodes[0] === host))) return;
    sample(records.some(r => r.type === 'attributes' && covered.has(r.target)));
  });
  observer.observe(document.documentElement,{subtree:true,childList:true,characterData:true,attributes:true,
    attributeFilter:['class','style','hidden','aria-checked','aria-selected','lang']});
  const timer = setInterval(sample,250);
  function reposition() {
    sample(true);
    if (!result && host.isConnected) {
      mount();
      root.querySelector('.sl-lookup')?.place();
    }
  }
  addEventListener('resize',reposition);
  document.addEventListener('fullscreenchange',() => {
    // What enters the top layer last stands in front, and now that is the video.
    for (const box of root.querySelectorAll('[popover]')) {
      box.hidePopover();
      box.showPopover();
    }
    reposition();
  });
  for (const event of ['seeking','seeked','ended']) document.addEventListener(event,() => sample(),true);
  // A script that outlived its extension cannot send messages. A page of the extension in a frame reports for it.
  const reporter = url('report.html');
  function announce() {
    if (chrome.runtime?.id) return chrome.runtime.sendMessage('netflixTab');
    const frame = document.createElement('iframe');
    frame.hidden = true;
    frame.src = reporter;
    document.documentElement.append(frame);
    setTimeout(() => frame.remove(),1000);
  }
  announce();
  addEventListener('pagehide',() => { paused = true; reset('waitingPlayback'); });
  addEventListener('pageshow',() => { paused = false; sample(); announce(); });
  chrome.runtime.onMessage.addListener((msg,_,reply) => {
    if (msg === 'status') reply(status);
  });
  chrome.storage.onChanged.addListener((changes,area) => {
    if (area !== 'local') return;
    for (const [key,value] of Object.entries(changes)) {
      if (store) store[key] = value.newValue;
      else pending[key] = value.newValue;
    }
    if (changes.language) selectLanguage?.();
    // Only a full reset takes this key away. What was removed before it must not come back.
    if (changes.configured && !changes.configured.newValue) import(url('preferences.mjs')).then(m => m.forget());
    root.querySelector('.sl-lookup')?.refresh(store);
    sample(true);
  });
  const pending = {};
  Promise.all([
    chrome.storage.local.get().then(data => { store = Object.assign(data,pending); sample(); }),
    Promise.all(['theme.css','overlay.css'].map(name => fetch(url(name)).then(r => { if (!r.ok) throw Error('CSS'); return r.text(); })))
      .then(css => sheet.replace(css.join('\n'))),
    import(url('overlay.mjs')), import(url('pipeline.mjs')),
    import(url('locale.mjs')).then(async m => [m, await m.readLanguages()]),
  ]).then(([, , renderer, pipeline, [i18n,languages]]) => {
    const browser = chrome.i18n.getUILanguage();
    selectLanguage = () => {
      const {tag} = i18n.chooseLanguage(languages,store.language,browser);
      if (tag === activeTag) return;
      activeTag = tag;
      initializationFailed = false;
      analyze = result = null;
      // Invalidate an in-flight result, without discarding this cue's previous text.
      if (current) current = {...current};
      restore();
      root.querySelector('.sl-lookup')?.remove();
      status = store.enabled === false ? 'disabled' : 'preparing';
      const change = languageChange = i18n.loadCopy(tag).then(async locale => {
        await headStart;
        if (change !== languageChange) return [];
        return [locale, await pipeline.prepare(tag,locale)];
      });
      change.then(([locale,ready]) => {
        if (change !== languageChange) return;
        draw = (root,cue,store,width) => renderer.draw(root,cue,store,width,locale);
        analyze = ready;
        sample();
        run();
      }).catch(error => { if (change === languageChange) failed(error,true); });
    };
    selectLanguage();
  }).catch(error => { observer.disconnect(); clearInterval(timer); failed(error,true); });
})();
