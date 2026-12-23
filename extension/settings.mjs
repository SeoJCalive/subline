import {appearance, groups, levels, settings, setRule, setSaved, serialize, sortRows} from './preferences.mjs';
import {draw, rulePicker} from './overlay.mjs';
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
  'She stood beside him.', 'She knows everyone.'];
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
const theme = $('#theme');
$('#version').textContent = chrome.runtime.getManifest().version;
const area = $('#preview');
$('#lookupLabel').textContent = locale.lookupText.panel;
const narrow = matchMedia('(max-width: 610px)');
let practice;
const demoActions = {
  setSaved(data,item,cue,count,saved) {
    practice['saved:'+item.word] = saved;
    preview();
  },
  setRule(data,word,rule) {
    practice['rule:'+word] = rule;
    preview();
  },
};
function preview() {
  if (!cue) return;
  // The reading tabs share one draft. Style and saved words use independent examples.
  const data = {};
  if (activeTab < 3) {
    for (const field of fields) {
      if (!(field.id in appearance)) data['option:'+field.id] = draft['option:'+field.id];
    }
    data.level = draft.level;
    for (const {word} of cue.words) data['rule:'+word] = store['rule:'+word];
  } else if (activeTab === 4) {
    for (const {word} of cue.words) data['saved:'+word] = store['saved:'+word];
    if (!cue.words.some(w => data['saved:'+w.word])) data['saved:coffee'] = true;
  } else {
    for (const key in appearance) data['option:'+key] = draft['option:'+key];
  }
  const layer = draw(area,cue,Object.assign(data,practice),area.clientWidth-10,locale,demoActions);
  $('#demoMeaning').disabled = !layer.querySelector('.below');
  $('#demoSave').disabled = $('#demoShift').disabled = !layer.querySelector('[aria-pressed]');
  const remove = demoWord()?.getAttribute('aria-pressed') === 'true';
  $('#demoSave b').textContent = remove ? '− '+copy.remove : '+ '+copy.save;
  if (popup) {
    // Leave space for both positions even when two rows fill the preview.
    const height = parseFloat(getComputedStyle(area).minHeight);
    layer.style.zoom = Math.min(Number(layer.style.zoom),(height-24)/layer.offsetHeight);
  }
  area.querySelector('.sl-lookup')?.place();
}
addEventListener('scroll',() => area.querySelector('.sl-lookup')?.place());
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
function failure(note,message) {
  clearTimeout(note.timer);
  note.className = '';
  note.textContent = message;
}
async function apply(run,remove = false) {
  const note = dialog.open ? $('#listStatus') : $('#applied');
  $('#applied').textContent = $('#listStatus').textContent = '';
  try {
    await run();
  } catch {
    $('#enabled').checked = store.enabled !== false;
    if (dialog.open) renderList();
    failure(note,remove ? copy.removeError : copy.saveError);
  }
}
$('#enabled').onchange = e => apply(() => local.set({enabled:e.target.checked}));
// Only edited keys shadow the live store. A word action or another view can still update everything else.
let draft;
const defaults = settings({});
function stage(field,value) {
  if (field === 'topColor' || field === 'verbColor') {
    const saved = settings(store), next = settings(draft);
    next[field] = value;
    const unchanged = next.topColor === saved.topColor && next.verbColor === saved.verbColor;
    for (const color of ['topColor','verbColor']) {
      if (unchanged) delete draft['option:'+color];
      else draft['option:'+color] = next[color];
    }
    return;
  }
  const key = field === 'level' ? field : 'option:'+field;
  if ((store[key] ?? defaults[field]) === value) delete draft[key];
  else draft[key] = value;
}
$('#revert').onclick = () => {
  draft = Object.create(store);
  $('#applied').textContent = '';
  updateControls();
};
$('#done').onclick = $('#save').onclick = async e => {
  const finish = e.currentTarget.id === 'done';
  const changes = {...draft};
  if (finish) changes.configured = true;
  $('main').inert = true;
  try {
    await local.set(changes);
    if (finish) return window.close();
    draft = Object.create(store);
    updateControls();
    flashApplied($('#applied'));
  } catch {
    failure($('#applied'),copy.saveError);
  } finally {
    $('main').inert = false;
  }
};
const tabs = [...document.querySelectorAll('nav button')];
const sections = document.querySelectorAll('#controls section');
function tab(i) {
  if (i === activeTab) return;
  activeTab = i;
  tabs.forEach((button,n) => button.setAttribute('aria-pressed',n === i));
  sections.forEach((section,n) => section.hidden = n !== i);
  const opts = settings(draft);
  example(i === 2 && opts.extraMeanings ? (opts.idiom ? 10 : 5) : samples[i]);
}
tabs.forEach((button,i) => button.onclick = () => tab(i));
for (const [i,[,word]] of levels.entries()) {
  const label = el('label'), radio = el('input');
  radio.type = 'radio'; radio.name = 'level'; radio.value = i;
  radio.onchange = () => {
    stage('level',i);
    updateControls();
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
    const hint = copy.examples[key];
    if (hint) {
      input.setAttribute('aria-description',hint);
      label.append(el('small',hint));
    }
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
  if (key === 'top') {
    const label = el('label',preferencesText.fields.verb);
    const verb = el('input');
    verb.type = 'color'; verb.id = 'verbColor';
    verb.setAttribute('aria-label',format(copy.rowControls.Color,{row:preferencesText.fields.verb}));
    label.append(verb);
    line.append(label);
  }
  $('#rows').append(line);
}
$('#reset').onclick = () => {
  // Store defaults with the other edits in one quota-checked write.
  for (const key in appearance) stage(key,appearance[key]);
  updateControls();
};
const fields = document.querySelectorAll('#controls [id]:is(input,select)');
for (const input of fields) {
  input.onchange = () => {
    const key = input.id;
    const value = input.type === 'checkbox' ? input.checked : key.endsWith('Size') || key === 'count' ? Number(input.value) : input.value;
    stage(key,value);
    updateControls();
    // The idiom covers the individual reading of “pop” when enabled.
    const sample = key === 'extraMeanings' ? (settings(draft).idiom ? 10 : 5) : fieldSamples[key];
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
    } else if (key.startsWith('saved:')) {
      const row = store[key];
      saved.push(row.meaning ? row : {...row,meaning:dictionarySenses(row.word).join(separator)});
    }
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
// A row taken out here keeps its place, so that nothing moves under the pointer and the same
// button brings it back. Counts, exports and bulk actions never include it.
const removed = new Map();
function withRemoved(rows) {
  return rows.concat([...removed].filter(([key]) => !store[key]).map(([,row]) => row));
}
function wordAction(row,remove,run) {
  const {word} = row;
  const button = el('button',remove ? '−' : '+',remove ? 'remove' : 'add');
  button.title = format(copy.actionAria,{word,action:remove ? copy.remove : copy.save});
  button.setAttribute('aria-label',button.title);
  button.onclick = e => {
    // The second half of a double click would undo the first.
    if (e.detail > 1) return;
    if (remove) removed.set((dialog.open && editingRules ? 'rule:' : 'saved:')+word,row);
    apply(run,remove);
  };
  return button;
}
const separator = ' · ';
const previewSenses = 2;
function missingMeaning() {
  return dictionary === null ? locale.lookupText.unavailable : dictionary ? locale.lookupText.missing : copy.loading;
}
function meaningLine(word, senses, expandable) {
  const name = el('b',word);
  const label = el('span',senses.slice(0,previewSenses).join(separator) || missingMeaning());
  if (!expandable || senses.length <= previewSenses) {
    const summary = el('div','','reading-summary');
    summary.append(name,' ',label);
    return summary;
  }
  const details = el('details','','readings'), summary = el('summary','','reading-summary');
  summary.append(name,' ',label);
  details.append(summary,el('div',senses.slice(previewSenses).join(separator),'reading-rest'));
  return details;
}
function renderRecent() {
  const recent = $('#recent');
  const rows = sortRows(dialog.open ? saved : withRemoved(saved),'new').slice(0,recentRows);
  const focused = [...recent.children].indexOf(document.activeElement.parentElement);
  recent.replaceChildren(...rows.map(item => {
    const {word,meaning} = item, mine = !!store['saved:'+word];
    const row = el('div','',mine ? 'row' : 'row new');
    const gloss = el('span',meaning.split(separator,previewSenses).join(separator) || missingMeaning());
    row.append(el('b',word),gloss,wordAction(item,mine,() => setSaved(store,item,null,undefined,!mine)));
    return row;
  }));
  recent.children[focused]?.querySelector('button').focus();
  if (!rows.length) recent.append(el('p',copy.recentHint));
}
const glosses = new Map();
function dictionarySenses(word) {
  if (!dictionary) return [];
  if (!glosses.has(word)) {
    lookup ??= wordSearch(dictionary);
    glosses.set(word,lookup(word).matches.find(item => item.word === word)?.senses || []);
  }
  return glosses.get(word);
}
// No dictionary entry under any part of speech: no exception can make a meaning appear.
const meaningless = word => dictionary !== null && !dictionarySenses(word).length;
const resultLimit = 40;
const control = line => line?.querySelector('input,select,.add,.remove');
const bulk = $('#bulk'), all = $('#chooseAll'), changeRule = options($('#changeRule'),ruleOptions);
const selected = new Set();
function selectionState() {
  const total = list.querySelectorAll('input').length;
  all.disabled = !total;
  all.checked = total > 0 && selected.size === total;
  all.indeterminate = selected.size > 0 && !all.checked;
  $('#selected').textContent = format(copy.selected,{count:selected.size});
  $('#removeSelected').disabled = changeRule.disabled = !selected.size;
}
function choose(active) {
  removed.clear();
  selected.clear();
  bulk.hidden = $('#stopChoosing').hidden = !active;
  $('#choose').hidden = active;
  changeRule.hidden = !editingRules;
  renderList();
  results.scrollTop = 0;
  (active ? $('#stopChoosing') : $('#choose')).focus();
}
$('#choose').onclick = () => choose(true);
$('#stopChoosing').onclick = () => choose(false);
all.onchange = () => {
  selected.clear();
  for (const box of list.querySelectorAll('input')) {
    box.checked = all.checked;
    if (all.checked) selected.add(box.value);
  }
  selectionState();
};
changeRule.onchange = async () => {
  const changes = Object.fromEntries([...selected].map(word => ['rule:'+word,changeRule.value]));
  changeRule.value = '';
  try {
    await local.set(changes);
    choose(false);
  } catch {
    $('#selected').textContent = copy.saveError;
  }
};
// One row shape for the whole dictionary: words already in the list and new ones differ only in their state.
function renderList() {
  const current = editingRules ? exceptions : saved;
  const rows = withRemoved(current);
  const query = search.value.trim().toLowerCase().replace(/\s+/g,' ').replaceAll('’',"'");
  sort.disabled = !rows.length || !!query;
  $('#listStatus').textContent = editingRules && !settings(store).auto ? copy.autoOff : '';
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
  $('#choose').disabled = !current.length;
  if (!bulk.hidden) {
    shown = shown.filter(entry => entry.row);
    more = false;
    const visible = new Set(shown.map(entry => entry.word));
    for (const word of selected) if (!visible.has(word)) selected.delete(word);
  }
  search.onkeydown = e => {
    if (e.key !== 'Enter' || e.isComposing) return;
    e.preventDefault();
    const first = control(list.querySelector('.line'));
    // Enter on a word that is already in the list must not land on its remove button.
    if (!e.repeat && first && !first.classList.contains('remove')) first.focus();
  };
  const focused = document.activeElement;
  const focusedWord = focused.closest('#list .line')?.querySelector('b').textContent;
  const expanded = new Set([...list.querySelectorAll('details[open] b')].map(name => name.textContent));
  list.replaceChildren();
  if (query && shown.length) list.append(el('small',format(more ? copy.filteredMore : copy.filtered,{count:shown.length})));
  for (const {word,item,row} of shown) {
    const mine = !!store[(editingRules ? 'rule:' : 'saved:')+word];
    const line = el('div','',mine ? 'line' : 'line new'), details = el('div');
    // A saved gloss belongs to the language and context it was captured in.
    const senses = !editingRules && row ? row.meaning.split(separator).filter(Boolean) : item?.senses || dictionarySenses(word);
    const reading = meaningLine(word,senses,bulk.hidden);
    if (expanded.has(word) && reading.tagName === 'DETAILS') reading.open = true;
    details.append(reading);
    if (!editingRules && row?.sentence) details.append(el('p',row.sentence),el('small',row.title || copy.untitled));
    line.append(details);
    if (!bulk.hidden) {
      const box = el('input');
      box.type = 'checkbox';
      box.value = word;
      box.checked = selected.has(word);
      box.setAttribute('aria-label',format(copy.chooseWord,{word}));
      box.onchange = () => {
        if (box.checked) selected.add(word);
        else selected.delete(word);
        selectionState();
      };
      line.prepend(box);
      line.onclick = e => { if (e.target !== box) box.click(); };
      if (editingRules) line.append(el('span',rules[store['rule:'+word]]));
    } else if (editingRules) {
      const select = rulePicker(options(el('select'),mine ? ruleOptions : Object.entries(rules)));
      select.value = store['rule:'+word] || '';
      select.querySelector('[value=show]').disabled = meaningless(word);
      select.setAttribute('aria-label',format(copy.ruleAria,{word}));
      select.onchange = () => apply(() => setRule(store,word,select.value));
      line.append(select);
      if (mine) line.append(wordAction(row,true,() => setRule(store,word,'')));
    } else line.append(wordAction(row || item,mine,() => setSaved(store,item || row,null,undefined,!mine)));
    list.append(line);
  }
  if (!bulk.hidden) selectionState();
  if (focusedWord) {
    const row = [...list.querySelectorAll('.line')].find(line => line.querySelector('b').textContent === focusedWord);
    const next = focused.matches('summary') ? row?.querySelector('summary') : control(row);
    // Enter pressed again right after adding must not take the word out.
    (next && (!next.matches('.remove') || focused.matches('.remove')) ? next : search).focus({preventScroll:true});
  }
  $('#empty').hidden = !!shown.length;
  $('#empty').classList.toggle('plain',!!query);
  const missing = dictionary === undefined ? copy.loading : dictionary ? copy.noResults : locale.lookupText.unavailable;
  if (!query) $('#empty').textContent = editingRules ? copy.emptyRules : copy.empty;
  else if (/\p{Script=Hangul}/u.test(query)) $('#empty').textContent = copy.searchEnglish;
  else $('#empty').textContent = bulk.hidden ? missing : copy.noMatches;
}
function openList(isRule) {
  editingRules = isRule;
  search.value = '';
  sort.value = 'word';
  lists();
  choose(false);
  dialog.showModal();
  results.scrollTop = 0;
}
$('#rules').onclick = () => openList(true);
$('#saved').onclick = () => openList(false);
$('#closeList').onclick = () => dialog.close();
dialog.onclose = () => { removed.clear(); renderRecent(); };
function displaySettings() {
  const dirty = picker.value !== tag || theme.value !== settings(store).theme;
  document.documentElement.dataset.theme = theme.value;
  $('#saveSystem').disabled = $('#revertSystem').hidden = !dirty;
  $('#systemStatus').textContent = '';
}
function resetDisplay() {
  picker.value = tag;
  theme.value = settings(store).theme;
  displaySettings();
}
picker.onchange = theme.onchange = displaySettings;
$('#revertSystem').onclick = resetDisplay;
$('#saveSystem').onclick = async () => {
  const changes = {};
  if (picker.value !== tag) changes.language = picker.value;
  if (theme.value !== settings(store).theme) changes['option:theme'] = theme.value;
  $('#saveSystem').disabled = true;
  try {
    await local.set(changes);
    $('#revertSystem').hidden = true;
    flashApplied($('#systemStatus'));
  } catch {
    failure($('#systemStatus'),copy.saveError);
    $('#saveSystem').disabled = false;
  }
};
$('#system').onclick = () => system.showModal();
$('#closeSystem').onclick = () => system.close();
system.onclose = resetDisplay;
const confirmation = $('#confirmation');
const resetLabel = $('#confirm').textContent;
function ask(label,scope) {
  $('#confirmTitle').textContent = $('#confirm').textContent = label;
  $('#scope').textContent = scope;
  $('#removals').replaceChildren(...(dialog.open ? Array.from(selected,word => el('li',word)) : []));
  confirmation.showModal();
};
$('#resetAll').onclick = () => ask(resetLabel,format(copy.scope,{saved:saved.length,rules:exceptions.length}));
$('#removeSelected').onclick = () => ask(copy.remove,format(editingRules ? copy.rulesCount : copy.savedCount,{count:selected.size}));
$('#cancel').onclick = () => confirmation.close();
$('#confirm').onclick = async () => {
  const removing = dialog.open;
  $('#confirm').disabled = true;
  try {
    if (removing) {
      const keys = [...selected].flatMap(word => editingRules ? ['rule:'+word,'ruleAdded:'+word] : ['saved:'+word]);
      await local.remove(keys);
      confirmation.close();
      choose(false);
      return;
    }
    const keys = Object.keys(store).filter(key => /^(enabled|configured|language|level)$|^(option|saved|rule|ruleAdded):/.test(key));
    await local.remove(keys);
    location.reload();
  } catch {
    $('#scope').append(el('p',removing ? copy.removeError : copy.resetError));
  } finally {
    $('#confirm').disabled = false;
  }
};
search.oninput = sort.onchange = e => {
  removed.clear();
  if (!e || e.target === search) selected.clear();
  renderList();
  results.scrollTop = 0;
};
dialog.oncancel = e => {
  if (!bulk.hidden) {
    e.preventDefault();
    choose(false);
    return;
  }
  if (!search.value) return;
  e.preventDefault();
  search.value = '';
  search.oninput();
  search.focus();
};
dialog.onkeydown = e => {
  // A focused select keeps the arrow keys for its own options.
  if (e.isComposing || e.target !== search && (!list.contains(e.target) || e.target.tagName === 'SELECT')) return;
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
const failures = ['startupFailed','readFailed','dictionaryFailed'];
const ownTab = chrome.tabs.getCurrent();
let statusRequest = 0;
async function status() {
  const request = ++statusRequest;
  const own = await ownTab;
  let [target] = await chrome.tabs.query({active:true,currentWindow:true});
  if (own && target?.id === own.id) {
    const previous = await chrome.runtime.sendMessage('previousStatusTab');
    target = previous == null ? null : await chrome.tabs.get(previous).catch(() => null);
  }
  const state = target && await chrome.tabs.sendMessage(target.id,'status').catch(() => null);
  if (request !== statusRequest) return;
  const off = store.enabled === false;
  const lost = !state && target && await chrome.runtime.sendMessage({isNetflixTab:target.id});
  if (request !== statusRequest) return;
  const fallback = lost ? copy.statusReload : copy.statusFallback;
  $('#status').textContent = off ? copy.disabled : statusText[state] || fallback;
  $('#status').classList.toggle('failed',!off && failures.includes(state));
  $('#status').classList.toggle('active',!off && state === 'showing');
  $('#status').classList.toggle('off',off);
}
function updateControls() {
  const opts = settings(draft);
  const changed = new Set(Object.keys(draft).map(key =>
    (key === 'level' ? $('#levels') : document.getElementById(key.slice(7))).closest('section')));
  tabs.forEach((button,i) => {
    if (changed.has(sections[i])) button.title = copy.unsaved;
    else button.removeAttribute('title');
  });
  const dirty = changed.size > 0;
  $('#save').disabled = $('#revert').hidden = !dirty;
  if (dirty) $('#applied').textContent = '';
  $('#enabled').checked = store.enabled !== false;
  $('#save').hidden = !store.configured;
  $('#done').hidden = Boolean(store.configured);
  $('h1').textContent = store.configured ? copy.title : copy.firstTitle;
  $(`#levels input[value="${opts.level}"]`).checked = true;
  // Turning SubLine off greys out everything that only shapes the subtitles, like turning off the meanings does.
  const on = store.enabled !== false;
  for (const field of fields) {
    if (field.type === 'checkbox') field.checked = opts[field.id];
    else field.value = opts[field.id];
    field.disabled = !on || field.closest('#words') && !['auto','pauseOnLookup'].includes(field.id) && !opts.auto;
  }
  for (const control of document.querySelectorAll('#levels input,#reset')) control.disabled = !on;
  $('aside').inert = !on;
  preview();
}
function update() {
  if (!system.open) resetDisplay();
  updateControls(); lists(); status();
}
function reloadLanguage() {
  if (chooseLanguage(languages,store.language,browser).tag === tag) return false;
  history.replaceState({tab:tabs.findIndex(button => button.getAttribute('aria-pressed') === 'true'),
    sample:$('#sample').selectedIndex, system:system.open, focus:document.activeElement === picker, draft:{...draft}},'');
  location.reload();
  return true;
}
// A different settings view can change the selection while the markup loads.
store = await local.get();
draft = Object.assign(Object.create(store),restored?.draft);
tab(restored?.tab ?? 0);
if (restored) $('#sample').selectedIndex = restored.sample;
if (restored?.system) {
  resetDisplay();
  system.showModal();
  if (restored.focus) picker.focus();
}
function flashApplied(note) {
  note.className = 'applied';
  note.textContent = copy.applied;
  clearTimeout(note.timer);
  note.timer = setTimeout(() => { note.textContent = ''; },1600);
}
chrome.storage.onChanged.addListener((changes,area) => {
  if (area !== 'local') return;
  for (const [key,{newValue}] of Object.entries(changes)) {
    if (practice) delete practice[key];
    if (newValue !== undefined) removed.delete(key);
    if (newValue === undefined) delete store[key];
    else store[key] = newValue;
  }
  if (confirmation.open) confirmation.close();
  if (!changes.language || !reloadLanguage()) update();
});
if (!reloadLanguage()) {
  update();
  addEventListener('resize',preview);
  setInterval(status,1500);
  try {
    const meanings = loadMeanings(tag);
    meanings.then(index => {
      dictionary = index;
      lists();
    });
    analyze = await prepare(tag,locale,meanings);
    await example($('#sample').selectedIndex);
  } catch (error) {
    $('#preview').textContent = copy.exampleError;
    console.error(error);
  }
}
