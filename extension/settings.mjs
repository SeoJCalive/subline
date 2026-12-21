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
const examples = ['She has given up coffee.', 'I found a letter.\n- I saw a shadow.', 'She gave it up.', 'I look after my brother.', 'In the end, we won.', 'They gave him another pop quiz.'];
let cue, analyze, selection = 0;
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
function preview() {
  if (!cue) return;
  const area = $('#preview');
  const layer = draw(area,cue,store,area.clientWidth-10,locale,openList);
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
  cue = {...result,title:copy.exampleTitle};
  $('#preview').replaceChildren();
  preview();
}
$('#sample').onchange = e => example(e.target.selectedIndex);
$('#enabled').onchange = e => local.set({enabled:e.target.checked});
$('#done').onclick = async () => { await local.set({configured:true}); window.close(); };
const tabs = [...document.querySelectorAll('nav button')];
function tab(i) {
  tabs.forEach((button,n) => button.setAttribute('aria-pressed',n === i));
  document.querySelectorAll('#controls section').forEach((section,n) => section.hidden = n !== i);
  preview();
}
tabs.forEach((button,i) => button.onclick = () => tab(i));
for (const [i,[,word]] of levels.entries()) {
  const label = el('label'), radio = el('input');
  radio.type = 'radio'; radio.name = 'level'; radio.value = i;
  radio.onchange = () => local.set({level:i});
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
    if (key === 'pair') example(3);
    if (key === 'idiom') example(4);
    if (key === 'phrasal') example(0);
    if (key === 'extraMeanings') example(5);
  };
}
const ruleOptions = Object.entries(rules).filter(([key]) => key);
const dialog = $('#listWindow'), system = $('#systemWindow'), list = $('#list'), search = $('#search'), sort = $('#sort');
const results = $('#results'), suggestions = $('#suggestions');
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
function suggest(item, count) {
  const {word,senses} = item, line = el('div','','line');
  const details = el('div');
  details.append(el('b',word),'  '+senses.slice(0,count).join(' · '));
  line.append(details);
  for (const [rule,label] of editingRules ? ruleOptions : [['',copy.save]]) {
    const button = el('button',label);
    button.setAttribute('aria-label',format(copy.actionAria,{word,action:label}));
    button.onclick = () => {
      search.value = word;
      search.select();
      results.scrollTop = 0;
      if (editingRules) setRule(store,word,rule);
      else saveWord(item,count);
    };
    line.append(button);
  }
  suggestions.append(line);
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
function renderList() {
  const rows = editingRules ? exceptions : saved;
  sort.disabled = !rows.length;
  const query = search.value.trim().toLowerCase().replace(/\s+/g,' ').replaceAll('’',"'");
  suggestions.replaceChildren();
  if (query && dictionary) lookup ??= wordSearch(dictionary);
  const {matches,exact} = query && lookup ? lookup(query) : {matches:[],exact:[]};
  const count = settings(store).count;
  for (const item of matches) {
    if (!store[(editingRules ? 'rule:' : 'saved:')+item.word]) suggest(item,count);
  }
  const visible = sortRows(rows.filter(row => row.word.toLowerCase().includes(query) || exact.includes(row.word)),sort.value);
  const found = visible.findIndex(row => row.word === query || row.word === exact[0]);
  if (found > 0) visible.unshift(...visible.splice(found,1));
  search.onkeydown = e => {
    if (e.key !== 'Enter' || e.isComposing) return;
    e.preventDefault();
    if (!e.repeat && found < 0) suggestions.querySelector('button')?.focus();
  };
  if (suggestions.childElementCount) suggestions.prepend(el('small',format(copy.dictionary,{count:suggestions.childElementCount})));
  const focused = document.activeElement;
  const index = [...list.children].indexOf(focused.parentElement);
  const first = visible.length ? list : suggestions;
  if (results.firstElementChild !== first) results.prepend(first);
  list.replaceChildren();
  if (query && visible.length) {
    list.append(el('small',format(copy.filtered,{count:visible.length})));
  }
  for (const item of visible) {
    const {word} = item, line = el('div','','line');
    const remove = el('button',copy.remove);
    remove.setAttribute('aria-label',format(copy.actionAria,{word,action:remove.textContent}));
    if (editingRules) {
      const select = options(el('select'),ruleOptions);
      select.value = store['rule:'+word];
      select.setAttribute('aria-label',format(copy.ruleAria,{word}));
      select.onchange = () => setRule(store,word,select.value);
      remove.onclick = () => setRule(store,word,'');
      const details = el('div'), senses = meaning(word);
      details.append(el('b',word));
      if (senses) details.append('  '+senses);
      line.append(details,select);
    } else {
      const details = el('div');
      details.append(el('b',word),'  '+item.meaning);
      if (item.sentence) details.append(el('p',item.sentence),el('small',item.title || copy.untitled));
      remove.onclick = () => local.remove('saved:'+word);
      line.append(details);
    }
    line.append(remove);
    list.append(line);
  }
  if (index >= 0) {
    const row = list.children[index] || list.lastElementChild;
    (row?.querySelector(focused.tagName) || search).focus({preventScroll:true});
  }
  $('#empty').hidden = !!(visible.length || matches.length);
  $('#empty').classList.toggle('plain',!!query);
  const missing = dictionary === undefined ? copy.loading : dictionary ? copy.noResults : locale.lookupText.unavailable;
  $('#empty').textContent = query ? missing : editingRules ? copy.emptyRules : copy.empty;
}
function openList(isRule, word = '') {
  editingRules = isRule;
  search.value = word;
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
search.oninput = sort.onchange = () => { renderList(); results.scrollTop = 0; };
dialog.oncancel = e => {
  if (!search.value) return;
  e.preventDefault();
  search.value = '';
  search.oninput();
  search.focus();
};
dialog.onkeydown = e => {
  if (e.isComposing || e.target !== search && !suggestions.contains(e.target)) return;
  if (e.key !== 'ArrowDown' && e.key !== 'ArrowUp') return;
  e.preventDefault();
  const choices = [search,...suggestions.querySelectorAll('button')];
  const next = choices.indexOf(e.target) + (e.key === 'ArrowDown' ? 1 : -1);
  choices.at(next % choices.length).focus();
};
for (const id of ['csv','anki']) {
  $('#'+id).setAttribute('aria-label',format(copy.exportAria,{format:$('#'+id).textContent}));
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
$('#sample').selectedIndex = restored?.sample ?? 0;
if (restored?.system) {
  system.showModal();
  if (restored.focus) picker.focus();
}
chrome.storage.onChanged.addListener((changes,area) => {
  if (area !== 'local') return;
  for (const [key,{newValue}] of Object.entries(changes)) {
    if (newValue === undefined) delete store[key];
    else store[key] = newValue;
  }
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
