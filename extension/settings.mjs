import {appearance, groups, levels, settings, setRule, saveWord, serialize, sortRows} from './preferences.mjs';
import {draw} from './overlay.mjs';
import {loadMeanings, prepare, wordSearch} from './pipeline.mjs';
import {chooseLanguage, format, loadCopy, packURL, readAsset, readLanguages} from './locale.mjs';

const $ = selector => document.querySelector(selector);
const local = chrome.storage.local;
const languages = await readLanguages();
let store = await local.get();
const browser = chrome.i18n.getUILanguage();
const {tag, title} = chooseLanguage(languages,store.language,browser);
const [locale, markup] = await Promise.all([
  loadCopy(tag), readAsset(packURL(tag,'settings.html')).then(response => response.text()),
]);
const {preferencesText, settingsText:copy, statusText} = locale;
const {rules} = preferencesText;
const restored = history.state;
if (restored) history.replaceState(null,'');
document.documentElement.lang = tag;
document.title = title;
document.body.innerHTML = markup;
const popup = chrome.extension.getViews({type:'popup'}).includes(window);
if (popup) document.body.classList.add('popup');
// Each toggle jumps to an example in which it changes something (see fieldSamples).
const examples = ['She has given up coffee.', 'I found a letter.\n- I saw a shadow.', 'She gave it up.', 'They made fun of him.', 'In the end, we won.', 'They gave him another pop quiz.',
  'A letter, coffee, a shadow, a throne.', 'I watched the waves crash against the shore.',
  'Her sharp voice echoed softly.', 'They abandoned the castle.', 'We ran eventually out of steam.',
  'She stood beside him.', 'Hello, how are you?'];
const samples = [6,0,7,0,0];
const fieldSamples = {feeling:0,phrasal:0,pair:3,idiom:4,chunks:7,count:7,posName:7,noun:7,adj:8,adv:8,verb:9,prep:11,other:12};
let cue, analyze, selection = 0, activeTab;
function el(tag, text = '', cls = '') {
  const element = document.createElement(tag);
  element.textContent = text;
  element.className = cls;
  return element;
}
function options(select, pairs) {
  for (const [key,value] of pairs) select.add(new Option(value,key));
  return select;
}
const picker = $('#language');
for (const {tag,name} of Object.values(languages)) {
  const option = new Option(name,tag);
  option.lang = tag;
  picker.add(option);
}
picker.value = tag;
picker.onchange = () => local.set({language:picker.value});
$('#version').textContent = chrome.runtime.getManifest().version;
const area = $('#preview');
$('#lookupLabel').textContent = locale.lookupText.panel;
const narrow = matchMedia('(max-width: 610px)');
let practice;
const demoActions = {
  toggle(data,item) {
    const key = 'saved:'+item.word;
    practice[key] = !data[key];
    preview();
  },
  setRule(data,word,rule) {
    practice['rule:'+word] = rule;
    preview();
  },
};
function preview() {
  if (!cue) return;
  area.querySelector('.sl-lookup')?.remove();
  // Only the current tab supplies settings. The extra-meaning sample also depends on idioms.
  const data = {};
  if (activeTab === 0) {
    data.level = store.level;
    for (const {word} of cue.words) data['rule:'+word] = store['rule:'+word];
  } else if (activeTab === 4) {
    for (const {word} of cue.words) data['saved:'+word] = store['saved:'+word];
    if (!cue.words.some(w => data['saved:'+w.word])) data['saved:coffee'] = true;
  } else {
    if (activeTab === 2) data['option:idiom'] = store['option:idiom'];
    for (const field of document.querySelectorAll('#controls section:not([hidden]) :is(input,select)')) {
      data['option:'+field.id] = store['option:'+field.id];
    }
  }
  const layer = draw(area,cue,Object.assign(data,practice),area.clientWidth-10,locale,demoActions);
  $('#demoMeaning').disabled = !layer.querySelector('.below');
  $('#demoSave').disabled = $('#demoShift').disabled = !layer.querySelector('[aria-pressed]');
  $('#demoSave b').textContent = demoWord()?.getAttribute('aria-pressed') === 'true' ? copy.remove : copy.save;
  if (popup) {
    // Fit two-line examples without adding height to the fixed popup tabs.
    const height = parseFloat(getComputedStyle(area).minHeight);
    layer.style.zoom = Math.min(Number(layer.style.zoom),height/layer.offsetHeight);
  }
}
async function example(index) {
  $('#sample').selectedIndex = index;
  if (!analyze) return;
  const token = ++selection;
  const result = await analyze(examples[index]);
  if (token !== selection) return;
  // Wrap long samples without changing the analysis or its character offsets.
  cue = narrow.matches ? {...result,text:result.text.replace(/ (a shadow,|crash against|another pop|out of steam)/,'\n$1')} : result;
  practice = {};
  area.replaceChildren();
  preview();
}
function demoWord() {
  return $('.sl-row .sl-group') || $('.sl-row [aria-pressed=false]') || $('.sl-row [aria-pressed]');
}
narrow.onchange = () => example($('#sample').selectedIndex);
for (const button of document.querySelectorAll('.tips button')) {
  button.onclick = async () => {
    const shiftKey = button.id === 'demoShift';
    let target = demoWord();
    if (button.id !== 'demoSave') {
      const meanings = [...area.querySelectorAll('.below')];
      const gloss = meanings.find(el => el.wordButton) || meanings[0];
      target = shiftKey ? gloss?.wordButton || target : gloss;
    }
    if (!target || $('.tips .playing')) return;
    area.querySelector('.sl-lookup')?.remove();
    if (!matchMedia('(prefers-reduced-motion: reduce)').matches) {
      button.classList.add('playing');
      const cursor = el('span','','pointer');
      target.append(cursor);
      await cursor.animate([{transform:'translate(28px,24px)'},{transform:'none',offset:.7},{transform:'scale(.7)'}],
        {duration:720,easing:'ease-out'}).finished;
      cursor.remove();
      button.classList.remove('playing');
    }
    if (target.isConnected && !document.querySelector('dialog[open]')) {
      target.dispatchEvent(new MouseEvent('click',{shiftKey}));
    }
  };
}
$('#sample').onchange = e => example(e.target.selectedIndex);
$('#enabled').onchange = e => local.set({enabled:e.target.checked});
$('#done').onclick = async () => { await local.set({configured:true}); window.close(); };
const tabs = [...document.querySelectorAll('nav button')];
function tab(i) {
  if (i === activeTab) return;
  activeTab = i;
  tabs.forEach((button,n) => button.setAttribute('aria-pressed',n === i));
  document.querySelectorAll('#controls section').forEach((section,n) => section.hidden = n !== i);
  example(i === 2 && settings(store).extraMeanings ? (settings(store).idiom ? 10 : 5) : samples[i]);
}
tabs.forEach((button,i) => button.onclick = () => tab(i));
for (const [i,[,word]] of levels.entries()) {
  const label = el('label'), radio = el('input');
  radio.type = 'radio'; radio.name = 'level'; radio.value = i;
  radio.onchange = () => {
    local.set({level:i});
    if ($('#sample').selectedIndex !== samples[0]) example(samples[0]);
  };
  label.append(radio,preferencesText.levelNames[i],el('span',word));
  $('#levels').append(label);
}
for (const [group,fields] of Object.entries(groups)) {
  const title = preferencesText.groupTitles[group];
  const grid = el('div','','checks');
  for (const key of fields) {
    const input = el('input'), label = el('label');
    input.type = 'checkbox'; input.id = key;
    label.append(input,preferencesText.fields[key]);
    grid.append(label);
  }
  if (group === 'partsOfSpeech') $('#pause').before(el('h2',title),grid);
  else $('#grammar').append(el('h2',title),grid);
}
for (const [key,name] of Object.entries(copy.rowNames)) {
  const line = el('div',name,'line');
  const font = options(el('select'),Object.entries(copy.fonts));
  const sizes = key === 'main' ? [20,24,28,32,36,40,44,48] : [11,12,13,14,15,16,18,20,22,24];
  const size = options(el('select'),sizes.map(n => [n,n+'px']));
  const color = el('input'); color.type = 'color';
  for (const [element,id] of [[font,'Font'],[size,'Size'],[color,'Color']]) {
    element.id = key+id;
    element.setAttribute('aria-label',format(copy.rowControls[id],{row:name}));
    line.append(element);
  }
  $('#rows').append(line);
}
$('#reset').onclick = () => local.remove(Object.keys(appearance).map(key => 'option:'+key));
const fields = document.querySelectorAll('#controls [id]:is(input,select), #theme');
for (const input of fields) {
  input.onchange = () => {
    const key = input.id;
    const value = input.type === 'checkbox' ? input.checked : key.endsWith('Size') || key === 'count' ? Number(input.value) : input.value;
    local.set({['option:'+key]:value});
    // The idiom covers the individual reading of “pop” when enabled.
    const sample = key === 'extraMeanings' ? (settings(store).idiom ? 10 : 5) : fieldSamples[key];
    if (sample != null && $('#sample').selectedIndex !== sample) example(sample);
  };
}
const ruleOptions = Object.entries(rules).filter(([key]) => key);
const dialog = $('#listWindow'), system = $('#systemWindow'), list = $('#list'), search = $('#search'), sort = $('#sort');
const results = $('#results');
let dictionary, lookup;
const recentRows = 5;
let exceptions, saved, editingRules;
function lists() {
  exceptions = []; saved = [];
  for (const key in store) {
    if (key.startsWith('rule:')) {
      const word = key.slice(5);
      exceptions.push({word,addedAt:store['ruleAdded:'+word]});
    } else if (key.startsWith('saved:')) saved.push(store[key]);
  }
  for (const [id,title,rows] of [['rules',copy.rulesCount,exceptions],['saved',copy.savedCount,saved]]) {
    const name = format(title,{count:rows.length});
    $('#'+id).textContent = format(copy.view,{list:name});
    if (editingRules === (id === 'rules')) $('#listTitle').textContent = name;
  }
  $('#exportLabel').textContent = format(copy.exportLabel,{count:saved.length});
  $('#csv').disabled = $('#anki').disabled = !saved.length;
  renderRecent();
  if (dialog.open) renderList();
}
function renderRecent() {
  const rows = sortRows(saved,'new').slice(0,recentRows);
  $('#recent').replaceChildren(...rows.map(({word,meaning}) => {
    const row = el('div','','row');
    row.append(el('b',word),el('span',meaning));
    return row;
  }));
  if (!rows.length) $('#recent').append(el('p',copy.recentHint));
}
const glosses = new Map();
function meaning(word) {
  if (!dictionary) return '';
  const count = settings(store).count, key = count+'|'+word;
  if (!glosses.has(key)) {
    lookup ??= wordSearch(dictionary);
    glosses.set(key,lookup(word).matches.find(item => item.word === word)?.senses.slice(0,count).join(' · ') ?? '');
  }
  return glosses.get(key);
}
const resultLimit = 40;
const control = line => line?.querySelector('select,.add,.remove');
// One row shape for the whole dictionary: words already in the list and new ones differ only in their state.
function renderList() {
  const rows = editingRules ? exceptions : saved;
  const query = search.value.trim().toLowerCase().replace(/\s+/g,' ').replaceAll('’',"'");
  sort.disabled = !rows.length || !!query;
  const count = settings(store).count;
  let shown = [], more = false;
  if (query) {
    if (dictionary) lookup ??= wordSearch(dictionary);
    const found = dictionary ? lookup(query,resultLimit) : {matches:[],more:false};
    const mine = new Map(rows.map(row => [row.word,row]));
    more = found.more;
    shown = found.matches.map(item => ({word:item.word,tier:item.tier,item,row:mine.get(item.word)}));
    const known = new Set(found.matches.map(item => item.word));
    // Never hide a word that is already in the list, even when the dictionary has no entry for it.
    for (const row of rows) {
      const word = row.word, lower = word.toLowerCase();
      if (known.has(word) || !lower.includes(query)) continue;
      shown.push({word,row,tier:lower.startsWith(query) ? 2 : (' '+lower).includes(' '+query) ? 3 : 4});
    }
    shown.sort((a,b) => a.tier-b.tier || a.word.length-b.word.length || a.word.localeCompare(b.word,'en'));
  } else shown = sortRows(rows,sort.value).map(row => ({word:row.word,row}));
  search.onkeydown = e => {
    if (e.key !== 'Enter' || e.isComposing) return;
    e.preventDefault();
    const first = control(list.querySelector('.line'));
    // Enter on a word that is already in the list must not land on its remove button.
    if (!e.repeat && first && !first.classList.contains('remove')) first.focus();
  };
  const focused = document.activeElement;
  const index = [...list.children].indexOf(focused.parentElement);
  list.replaceChildren();
  if (query && shown.length) list.append(el('small',format(more ? copy.filteredMore : copy.filtered,{count:shown.length})));
  for (const {word,item,row} of shown) {
    const line = el('div','',row ? 'line' : 'line new'), details = el('div');
    const senses = item ? item.senses.slice(0,count).join(' · ') : editingRules ? meaning(word) : '';
    details.append(el('b',word));
    const gloss = !editingRules && row ? row.meaning : senses;
    if (gloss) details.append('  '+gloss);
    if (!editingRules && row?.sentence) details.append(el('p',row.sentence),el('small',row.title || copy.untitled));
    line.append(details);
    const action = (kind, label, run) => {
      const button = el('button',label,kind);
      button.title = format(copy.actionAria,{word,action:label});
      button.setAttribute('aria-label',button.title);
      button.onclick = run;
      return button;
    };
    if (editingRules) {
      // A word with no exception reads as "follows the level" and registers as soon as a rule is picked.
      const select = options(el('select'),row ? ruleOptions : Object.entries(rules));
      select.value = row ? store['rule:'+word] : '';
      select.setAttribute('aria-label',format(copy.ruleAria,{word}));
      select.onchange = () => setRule(store,word,select.value);
      line.append(select);
      if (row) line.append(action('remove',copy.remove,() => setRule(store,word,'')));
      else {
        const spacer = action('remove',copy.remove);
        spacer.classList.add('spacer');
        spacer.disabled = true;
        spacer.removeAttribute('aria-label');
        spacer.setAttribute('aria-hidden','true');
        line.append(spacer);
      }
    } else if (row) line.append(action('remove',copy.remove,() => local.remove('saved:'+word)));
    else line.append(action('add',copy.save,() => saveWord(item,count)));
    list.append(line);
  }
  if (index >= 0) {
    const row = list.children[index] || list.lastElementChild;
    (row?.querySelector(focused.tagName) || search).focus({preventScroll:true});
  }
  $('#empty').hidden = !!shown.length;
  $('#empty').classList.toggle('plain',!!query);
  const missing = dictionary === undefined ? copy.loading : dictionary ? copy.noResults : locale.lookupText.unavailable;
  $('#empty').textContent = query ? missing : editingRules ? copy.emptyRules : copy.empty;
}
function openList(isRule) {
  editingRules = isRule;
  search.value = '';
  sort.value = 'word';
  lists();
  renderList();
  dialog.showModal();
  results.scrollTop = 0;
}
$('#rules').onclick = () => openList(true);
$('#saved').onclick = () => openList(false);
$('#closeList').onclick = () => dialog.close();
$('#system').onclick = () => system.showModal();
$('#closeSystem').onclick = () => system.close();
const confirmation = $('#confirmation');
$('#resetAll').onclick = () => {
  $('#scope').textContent = format(copy.scope,{saved:saved.length,rules:exceptions.length});
  confirmation.showModal();
};
$('#cancel').onclick = () => confirmation.close();
$('#confirm').onclick = async () => {
  $('#confirm').disabled = true;
  try {
    const keys = Object.keys(store).filter(key => /^(enabled|configured|language|level)$|^(option|saved|rule|ruleAdded):/.test(key));
    await local.remove(keys);
    location.reload();
  } catch {
    $('#scope').append(el('p',copy.resetError));
    $('#confirm').disabled = false;
  }
};
search.oninput = sort.onchange = () => { renderList(); results.scrollTop = 0; };
dialog.oncancel = e => {
  if (!search.value) return;
  e.preventDefault();
  search.value = '';
  search.oninput();
  search.focus();
};
dialog.onkeydown = e => {
  // A focused select keeps the arrow keys for its own options.
  if (e.isComposing || e.target !== search && (e.target.tagName !== 'BUTTON' || !list.contains(e.target))) return;
  if (e.key !== 'ArrowDown' && e.key !== 'ArrowUp') return;
  e.preventDefault();
  const choices = [search,...[...list.querySelectorAll('.line')].map(control)];
  const next = choices.indexOf(e.target) + (e.key === 'ArrowDown' ? 1 : -1);
  choices.at(next % choices.length).focus();
};
for (const id of ['csv','anki']) {
  const button = $('#'+id);
  button.title = format(copy.exportAria,{format:button.textContent});
  button.setAttribute('aria-label',button.title);
  $('#'+id).onclick = () => {
    const link = el('a');
    link.href = URL.createObjectURL(new Blob([serialize(saved,id === 'anki',preferencesText)],{type:'text/plain;charset=utf-8'}));
    link.download = id === 'anki' ? copy.ankiFilename : copy.csvFilename;
    link.click();
    setTimeout(() => URL.revokeObjectURL(link.href),1000);
  };
}
const failures = ['readFailed','dictionaryFailed'];
async function status() {
  const [active] = await chrome.tabs.query({active:true,currentWindow:true});
  const state = active && await chrome.tabs.sendMessage(active.id,'status').catch(() => null);
  const off = store.enabled === false;
  $('#status').textContent = off ? copy.disabled : statusText[state] || copy.statusFallback;
  $('#status').classList.toggle('failed',!off && failures.includes(state));
  $('#status').classList.toggle('active',!off && state === 'showing');
  $('#status').classList.toggle('off',off);
}
function update() {
  const opts = settings(store);
  document.documentElement.dataset.theme = opts.theme;
  $('#enabled').checked = store.enabled !== false;
  $('#done').hidden = Boolean(store.configured);
  $('h1').textContent = store.configured ? copy.title : copy.firstTitle;
  $(`#levels input[value="${opts.level}"]`).checked = true;
  // Turning SubLine off greys out everything that only shapes the subtitles, like turning off the meanings does.
  const on = store.enabled !== false;
  for (const field of fields) {
    if (field.type === 'checkbox') field.checked = opts[field.id];
    else field.value = opts[field.id];
    if (field.closest('#controls')) field.disabled = !on || field.closest('#words') && !['auto','pauseOnLookup'].includes(field.id) && !opts.auto;
  }
  for (const control of document.querySelectorAll('#levels input,#reset')) control.disabled = !on;
  $('aside').inert = !on;
  lists(); preview(); status();
}
function reloadLanguage() {
  if (chooseLanguage(languages,store.language,browser).tag === tag) return false;
  history.replaceState({tab:tabs.findIndex(button => button.getAttribute('aria-pressed') === 'true'),
    sample:$('#sample').selectedIndex, system:system.open, focus:document.activeElement === picker},'');
  location.reload();
  return true;
}
tab(restored?.tab ?? 0);
if (restored) $('#sample').selectedIndex = restored.sample;
if (restored?.system) {
  system.showModal();
  if (restored.focus) picker.focus();
}
let appliedTimer;
// Settings take effect the moment they change. Show it where a save button would be looked for.
function flashApplied() {
  const note = $('#applied');
  note.textContent = copy.applied;
  note.classList.add('on');
  clearTimeout(appliedTimer);
  appliedTimer = setTimeout(() => {
    note.classList.remove('on');
    appliedTimer = setTimeout(() => { note.textContent = ''; }, 600);
  }, 1600);
}
chrome.storage.onChanged.addListener((changes,area) => {
  if (area !== 'local') return;
  if (Object.keys(changes).some(key => /^(option:|level$|enabled$)/.test(key))) flashApplied();
  for (const [key,{newValue}] of Object.entries(changes)) {
    if (newValue === undefined) delete store[key];
    else store[key] = newValue;
  }
  if (confirmation.open) confirmation.close();
  if (!changes.language || !reloadLanguage()) update();
});
// A different settings view can change the selection while the markup loads.
store = await local.get();
if (!reloadLanguage()) {
  update();
  addEventListener('resize',preview);
  setInterval(status,1500);
  try {
    const meanings = loadMeanings(tag);
    meanings.then(index => {
      dictionary = index;
      if (dialog.open) renderList();
    });
    analyze = await prepare(tag,locale,meanings);
    await example($('#sample').selectedIndex);
  } catch (error) {
    $('#preview').textContent = copy.exampleError;
    console.error(error);
  }
}
