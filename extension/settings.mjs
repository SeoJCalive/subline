import {appearance, groups, levels, settings, setRule, serialize} from './preferences.mjs';
import {draw} from './overlay.mjs';
import {prepare} from './pipeline.mjs';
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
function preview() {
  if (!cue || $('#layout').hidden) return;
  const area = $('#preview');
  const layer = draw(area,cue,store,area.clientWidth-10,locale);
  if (popup && !$('#rules').offsetHeight) {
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
  $('.sl-lookup')?.remove();
  tabs.forEach((button,n) => button.setAttribute('aria-pressed',n === i));
  document.querySelectorAll('#controls section').forEach((section,n) => section.hidden = n !== i);
  $('#layout').hidden = i === 4;
  $('article').hidden = i !== 4;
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
for (const input of document.querySelectorAll('#controls [id]:is(input,select)')) {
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
options($('form select'),Object.entries(rules));
$('form').onsubmit = e => {
  e.preventDefault();
  const field = $('form input');
  const word = field.value.trim().toLowerCase().replace(/\s+/g,' ').replaceAll('’',"'");
  if (word) setRule(word,$('form select').value);
  field.value = '';
};
function lists() {
  const rows = [];
  $('#rules').replaceChildren(); $('#list').replaceChildren();
  for (const [key,item] of Object.entries(store)) {
    const line = el('div','','line');
    if (key.startsWith('rule:')) {
      const word = key.slice(5);
      const select = options(el('select'),Object.entries(rules));
      select.value = item;
      select.setAttribute('aria-label',format(copy.ruleAria,{word}));
      select.onchange = () => setRule(word,select.value);
      line.append(word,select);
      $('#rules').append(line);
    } else if (key.startsWith('saved:')) {
      rows.push(item);
      const details = el('div'), remove = el('button',copy.remove);
      details.append(el('b',item.word),'  '+item.meaning,el('p',item.sentence),el('small',item.title || copy.untitled));
      remove.onclick = () => local.remove(key);
      line.append(details,remove);
      $('#list').append(line);
    }
  }
  $('article h2').textContent = format(copy.savedCount,{count:rows.length});
  $('#empty').hidden = !!rows.length;
  for (const id of ['csv','anki']) {
    const button = $('#'+id);
    button.disabled = !rows.length;
    button.onclick = () => {
      const link = el('a');
      link.href = URL.createObjectURL(new Blob([serialize(rows,id === 'anki',preferencesText)],{type:'text/plain;charset=utf-8'}));
      link.download = id === 'anki' ? 'SubLine-Anki.txt' : copy.csvFilename;
      link.click();
      setTimeout(() => URL.revokeObjectURL(link.href),1000);
    };
  }
}
async function status() {
  const [active] = await chrome.tabs.query({active:true,currentWindow:true});
  const state = active && await chrome.tabs.sendMessage(active.id,'status').catch(() => null);
  $('#status').textContent = store.enabled === false ? copy.disabled : statusText[state] || copy.statusFallback;
}
function update() {
  const opts = settings(store);
  $('#enabled').checked = store.enabled !== false;
  $('#done').hidden = Boolean(store.configured);
  $('h1').textContent = store.configured ? copy.title : copy.firstTitle;
  $(`#levels input[value="${opts.level}"]`).checked = true;
  for (const field of document.querySelectorAll('#controls [id]:is(input,select)')) {
    if (field.type === 'checkbox') field.checked = opts[field.id];
    else field.value = opts[field.id];
    if (field.closest('#words') && !['auto','pauseOnLookup'].includes(field.id)) field.disabled = !opts.auto;
  }
  lists(); preview(); status();
}
function reloadLanguage() {
  if (chooseLanguage(languages,store.language,browser).tag === tag) return false;
  history.replaceState({tab:tabs.findIndex(button => button.getAttribute('aria-pressed') === 'true'),
    sample:$('#sample').selectedIndex, focus:document.activeElement === picker},'');
  location.reload();
  return true;
}
tab(restored?.tab ?? 0);
$('#sample').selectedIndex = restored?.sample ?? 0;
if (restored?.focus) picker.focus();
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
    analyze = await prepare(tag,locale);
    await example($('#sample').selectedIndex);
  } catch (error) {
    $('#preview').textContent = copy.exampleError;
    console.error(error);
  }
}
