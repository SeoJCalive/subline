import {appearance, complete, forget, groups, levels, separator, settings, setRule, setSaved, serialize, sortRows} from './preferences.mjs';
import {draw, glossed, legible, narrowVideo, readings, listPicker} from './overlay.mjs';
import {resolve} from './meanings.mjs';
import {namesIn, prepare, wordSearch, wordSenses} from './pipeline.mjs';
import {chooseLanguage, format, loadCopy, loadMeanings, packURL, readAsset, readLanguages} from './locale.mjs';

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
// Each toggle jumps to an example in which it changes something (see fieldSamples). In the popup and beside the
// settings each fits its preview at the default size, or it would shrink. No level hides the words that the
// last five are about.
const examples = ['She has given up coffee.', 'I found a letter.\n- I saw a shadow.', 'She gave it up.', 'They took a break.', 'They made fun of him.',
  'Books, letters, coffee,\na shadow, the throne.', 'Beasts crawl on a shore.',
  'Her eerie voice echoed softly.', 'They besieged the castle.',
  'She stood underneath it.', 'She knows everyone.', 'I know a man who wants to leave.'];
const samples = [5,0,6,0,0];
const fieldSamples = {tense:0,feeling:0,verbs:0,roles:0,slash:0,phrasal:0,pair:3,idiom:4,chunks:6,count:6,posName:6,noun:6,adj:7,adv:7,verb:8,prep:9,other:10,secondName:11,lines:11,brackets:11};
// While the parser loads, analyze is undefined. When it fails, null.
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
let practice;
const demoActions = {
  // The lookup can cover the heading that says so.
  note:$('aside h2 small').textContent,
  setSaved(data,item,cue,saved) {
    practice['saved:'+item.word] = saved;
    preview();
  },
  setRule(data,word,rule) {
    practice['rule:'+word] = rule;
    preview();
  },
};
const usualVideo = {width:1366,height:768};
// Only a window as narrow as a narrow video previews one. The small box of the popup takes no mark away.
const narrow = () => !popup && innerWidth < narrowVideo;
function preview() {
  if (!cue) return;
  // Every tab previews the same draft. Only the last one marks saved words.
  const opts = chosen(), data = {level:opts.level};
  for (const {id} of fields) data['option:'+id] = opts[id];
  for (const {word} of cue.words) data['rule:'+word] = store['rule:'+word];
  if (activeTab === 4) {
    for (const {word} of cue.words) data['saved:'+word] = store['saved:'+word];
    // Show what the mark looks like only to a reader who has saved a word. A saved give stays inside given up.
    if (saved.length && !resolve(cue.words,settings(data),data).some(w => data['saved:'+w.word])) data['saved:coffee'] = true;
  }
  // In the popup, leave space for both positions even when two rows fill the preview.
  const width = area.clientWidth-2, height = popup ? parseFloat(getComputedStyle(area).minHeight)-22 : innerHeight;
  Object.assign(data,practice);
  const video = narrow() ? {width:innerWidth,height:innerHeight} : usualVideo;
  const show = (data, scale) => draw(area,cue,data,video.width-24,locale,demoActions,video.height,{width,height,scale});
  let scale = 1;
  // Where the sizes are chosen, one scale with room for the largest English shows every step up to it, unless the
  // usual names would be too small to read.
  if (activeTab === 3 && video === usualVideo) {
    const {topSize,belowSize} = defaults;
    const largest = {...data,'option:mainSize':+$('#mainSize').lastChild.value,'option:topSize':topSize,'option:belowSize':belowSize};
    scale = Math.max(legible/topSize,show(largest).style.zoom);
  }
  const layer = show(data,scale);
  const gloss = layer.querySelector('.below');
  $('#demoMeaning').disabled = !gloss;
  // Kinds of words that are off can leave every level looking the same.
  const {partsOfSpeech} = groups, every = Object.fromEntries(partsOfSpeech.map(key => [key,true]));
  const off = gloss ? [] : glossed(cue,{...opts,...every},data).map(w => w.pos);
  levelOff.textContent = cue.unavailable ? locale.lookupText.unavailable : off.length ? format(copy.fieldOff,{field:partsOfSpeech.some(key => opts[key])
    ? [...new Set(off)].map(key => preferencesText.fields[key]).join(separator) : copy.everyPart}) : '';
  $('#demoSave').disabled = $('#demoShift').disabled = !layer.querySelector('[aria-pressed]');
  const remove = demoWord()?.getAttribute('aria-pressed') === 'true';
  $('#demoSave b').textContent = remove ? '− '+copy.remove : '+ '+copy.save;
  area.querySelector('.sl-lookup')?.place();
}
addEventListener('scroll',() => area.querySelector('.sl-lookup')?.place());
async function example(index) {
  $('#sample').selectedIndex = index;
  if (!analyze) return;
  const token = ++selection;
  const result = await analyze(examples[index]);
  if (token !== selection) return;
  cue = result;
  practice = {};
  area.replaceChildren();
  preview();
}
function demoWord() {
  // Settings can hide every gloss. Then practice on what a click would save, if it has a meaning to learn.
  return [...area.querySelectorAll('.below')].find(el => el.wordButton)?.wordButton ||
    area.querySelector('.sl-group') || [...area.querySelectorAll('[aria-pressed]')].find(({item}) =>
      !item.uncertain && (item.senses.length || cue.unavailable) && !['prep','other'].includes(item.pos));
}
for (const button of document.querySelectorAll('.tips button')) {
  button.onclick = async () => {
    const shiftKey = button.id === 'demoShift';
    const word = demoWord();
    const target = button.id === 'demoMeaning' ? [...area.querySelectorAll('.below')].find(el => el.wordButton === word) || area.querySelector('.below') : word;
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
  note.className = 'failure';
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
const verbColor = 'option:verbColor';
// The popup closes on any press outside it. What was chosen and not saved waits for the next settings view, until the
// browser closes or an update may have changed what there is to choose. A view that is open keeps its own choices, and
// each key stands alone, so that no view drops those of another.
const session = chrome.storage.session, kept = 'draft:';
const forgetDraft = keys => session.remove(keys.map(key => kept+key));
const stage = (field,value) => {
  const key = field === 'level' ? field : 'option:'+field;
  draft[key] = value;
  settle();
  if (Object.hasOwn(draft,key)) session.set({[kept+key]:value});
  else forgetDraft([key]);
};
// A choice is unsaved only while it differs from what is stored now, whoever stored it.
function settle() {
  for (const key of Object.keys(draft)) {
    const stored = key === verbColor ? settings(store).verbColor : store[key] ?? defaults[key.replace('option:','')];
    if (draft[key] === stored) delete draft[key];
  }
}
// Legacy profiles keep one colour for both marks. Choosing the grammar colour leaves the verbs as they were.
const chosen = () => ({...settings(draft),verbColor:draft[verbColor] === store[verbColor] ? settings(store).verbColor : draft[verbColor]});
$('#revert').onclick = () => {
  forgetDraft(Object.keys(draft));
  draft = Object.create(store);
  $('#applied').textContent = '';
  updateControls();
};
$('#done').onclick = $('#save').onclick = async e => {
  const finish = e.currentTarget.id === 'done';
  const changes = {...draft};
  if ('option:topColor' in changes) changes[verbColor] = chosen().verbColor;
  if (finish) changes.configured = true;
  $('main').inert = true;
  try {
    await local.set(changes);
    // Whatever another view kept for these settings is older than this.
    await forgetDraft(Object.keys(changes));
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
  example(samples[i]);
}
tabs.forEach((button,i) => button.onclick = () => tab(i));
for (const [i,[key,,word]] of levels.entries()) {
  const label = el('label'), radio = el('input');
  radio.type = 'radio'; radio.name = 'level'; radio.value = key;
  radio.onchange = () => {
    stage('level',key);
    updateControls();
    if ($('#sample').selectedIndex !== samples[0]) example(samples[0]);
  };
  label.append(radio,preferencesText.levelNames[i],el('span',word ? format(copy.levelFrom,{word}) : copy.levelNone));
  $('#levels').append(label);
}
const meaningsOff = [], levelOff = el('p','','reason');
levelOff.id = 'levelReason';
$('#levels').after(levelOff);
for (const [group,fields] of Object.entries(groups)) {
  const title = preferencesText.groupTitles[group];
  const heading = el('h2',title+' '), grid = el('div','','checks');
  for (const key of fields) {
    const input = el('input'), label = el('label');
    input.type = 'checkbox'; input.id = key;
    label.append(input,preferencesText.fields[key]);
    const example = copy.examples[key];
    if (example) {
      input.setAttribute('aria-description',example);
      label.dataset.hint = example;
    }
    grid.append(label);
  }
  if (grid.querySelector('[data-hint]')) {
    // Every hint of a group stands in one place, beside its heading, where it covers no switch. The pointer comes first.
    // Each name that a hint explains keeps to a line of its own, or side by side where the group has the width but not the height.
    const hint = el('small','','hint');
    const point = () => {
      const text = (grid.querySelector('label:hover') || grid.querySelector('label:has(:focus-visible)'))?.dataset.hint;
      const box = el('span');
      if (text) box.append(...text.split('\n').map(part => el('p',part)));
      hint.replaceChildren(...text ? [box] : []);
    };
    for (const type of ['mouseover','mouseleave','focusin','focusout']) grid.addEventListener(type,point);
    heading.append(hint);
  }
  if (group !== 'grammar') {
    const note = el('small');
    heading.append(note);
    meaningsOff.push(note);
  }
  if (group === 'partsOfSpeech') {
    heading.id = 'partsTitle';
    grid.setAttribute('role','group');
    grid.setAttribute('aria-labelledby',heading.id);
    $('#pause').before(heading,grid);
  }
  else {
    $('#grammar').append(heading,grid);
    // The second names belong with the names of the structure, before the underlines.
    if (group === 'grammar') $('#grammar').append($('#second'));
  }
}
for (const [key,name] of Object.entries(copy.rowNames)) {
  const line = el('div',name,'line');
  // Arial has no Korean letters, so on the Korean lines it would look like the first choice.
  const font = options(el('select'),Object.entries(copy.fonts).filter(([font]) => key === 'main' || font !== 'Arial'));
  const sizes = key === 'main' ? [20,24,28,32,36,40,44,48] : [11,12,13,14,15,16,18,20,22,24];
  const size = options(el('select'),sizes.map(n => [n,n+'px']));
  for (const [element,id] of [[font,'Font'],[size,'Size']]) {
    element.id = key+id;
    element.setAttribute('aria-label',format(copy.rowControls[id],{row:name}));
    line.append(element);
  }
  // The names above a line have two colours, each beside what it paints.
  const cell = el('div');
  for (const [id,mark] of key === 'top' ? Object.entries(copy.markNames) : [[key]]) {
    const color = el('input'), label = el('label');
    color.type = 'color'; color.id = id+'Color';
    color.setAttribute('aria-label',format(copy.rowControls.Color,{row:mark || name}));
    label.append(color,mark || '');
    cell.append(label);
  }
  line.append(cell);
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
    // The look of a mark stays in the example at hand while that has one.
    const mark = key.match(/^(?:top|verb|below)(?=[A-Z])/)?.[0];
    // A narrow video drops the slashes of a line that does not fit, so there the shortest one shows them.
    const sample = key === 'slash' && narrow() ? 2 : !mark ? fieldSamples[key] : area.querySelector(mark === 'below' ? '.below' : '.above') ? null : 0;
    if (sample != null && $('#sample').selectedIndex !== sample) example(sample);
  };
}
const ruleOptions = Object.entries(rules).filter(([key]) => key);
const dialog = $('#listWindow'), system = $('#systemWindow'), list = $('#list'), search = $('#search'), sort = $('#sort');
const results = $('#results');
let dictionary, lookup;
// The spelling to show for a word, as in the subtitle it was saved from. The word itself stays the key.
let spell = word => word;
const nameOf = (word,row) => spell(word,row?.sentence ?? store['saved:'+word]?.sentence);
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
      // Earlier versions stored only the first senses, and only in Korean.
      saved.push((row.language ?? 'ko') !== tag ? row :
        {...row,meaning:complete(row.meaning.split(separator).filter(Boolean),row.word,dictionarySenses).join(separator)});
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
function clearRemoved() {
  removed.clear();
  forget();
}
function wordAction(row,remove,run) {
  const {word} = row;
  const button = el('button',remove ? '−' : '+',remove ? 'remove' : 'add');
  button.title = format(copy.actionAria,{word:nameOf(word,row),action:remove ? copy.remove : copy.save});
  button.setAttribute('aria-label',button.title);
  button.onclick = e => {
    // The second half of a double click would undo the first.
    if (e.detail > 1) return;
    if (remove) removed.set((dialog.open && editingRules ? 'rule:' : 'saved:')+word,row);
    apply(run,remove);
  };
  return button;
}
const previewSenses = 2;
function missingMeaning() {
  return dictionary === null ? locale.lookupText.unavailable : dictionary ? locale.lookupText.missing : copy.loading;
}
const sensesOf = row => row.meaning.split(separator).filter(Boolean);
const opened = rows => new Set([...rows.querySelectorAll('details[open] b')].map(name => name.textContent));
function meaningLine(word, senses, open) {
  const label = el('span',senses.slice(0,previewSenses).join(separator) || missingMeaning());
  const reading = readings([el('b',word),' ',label],senses.slice(previewSenses),open);
  if (open) reading.open = true;
  return reading;
}
// Every list gives a word one line. Whether that is enough depends on the window and the font.
function foldLines(rows) {
  for (const line of rows.querySelectorAll('.reading-summary')) {
    const details = line.closest('details');
    if (details?.open || details?.querySelector('.reading-rest')) continue;
    const cut = line.scrollWidth > line.clientWidth;
    if (cut !== !!details) (details || line).replaceWith(readings([...line.childNodes],[],cut));
  }
}
const widths = new ResizeObserver(entries => { for (const {target} of entries) foldLines(target); });
widths.observe($('#recent'));
widths.observe(list);
function renderRecent() {
  const recent = $('#recent');
  const rows = sortRows(dialog.open ? saved : withRemoved(saved),'new').slice(0,recentRows);
  const active = document.activeElement, focused = [...recent.children].indexOf(active.closest('#recent > *'));
  const open = opened(recent);
  recent.replaceChildren(...rows.map(item => {
    const {word} = item, name = nameOf(word,item), mine = !!store['saved:'+word];
    const row = el('div','',mine ? 'row' : 'row new');
    row.append(meaningLine(name,sensesOf(item),open.has(name)),wordAction(item,mine,() => setSaved(store,item,listed,!mine)));
    return row;
  }));
  foldLines(recent);
  if (!rows.length) {
    const hint = el('p'), link = el('button',copy.recentSearch), [before,after] = copy.recentHint.split('{search}');
    // The list button stays when the first word replaces this hint, so it takes the focus back.
    link.onclick = () => { $('#saved').focus(); $('#saved').click(); };
    hint.append(before,link,after);
    recent.append(hint);
  }
  const next = recent.children[focused];
  (active.matches('summary') && next?.querySelector('summary') || next?.querySelector('button'))?.focus();
}
let dictionarySenses = () => [];
const listed = {language:tag,sensesOf:word => dictionarySenses(word)};
// No dictionary entry under any part of speech: no exception can make a meaning appear.
const meaningless = word => dictionary !== null && !dictionarySenses(word).length;
const resultLimit = 40, arrowRoom = 28;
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
  // A word without a meaning keeps its rule. Say which before the choice, not after it.
  const show = changeRule.querySelector('[value=show]'), [word,...more] = [...selected].filter(meaningless);
  show.disabled = more.length+!!word === selected.size;
  show.textContent = dictionary && word ? format(copy.showExcept,{rule:rules.show,
    word:more.length ? format(copy.wordAndMore,{word:nameOf(word),count:more.length}) : nameOf(word)}) : rules.show;
}
function choose(active) {
  clearRemoved();
  selected.clear();
  bulk.hidden = $('#stopChoosing').hidden = !active;
  $('#choose').hidden = active;
  changeRule.hidden = !editingRules;
  renderList();
  results.scrollTop = 0;
  const next = active ? $('#stopChoosing') : $('#choose');
  // With nothing left to choose from, the next thing to do is to search.
  (next.disabled ? search : next).focus();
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
  const words = [...selected].filter(word => changeRule.value !== 'show' || !meaningless(word));
  const changes = Object.fromEntries(words.map(word => ['rule:'+word,changeRule.value]));
  changeRule.value = '';
  await apply(() => local.set(changes));
};
const typed = () => search.value.trim().toLowerCase().replace(/\s+/g,' ').replaceAll('’',"'");
// What the subtitles call the words of the search. The answer comes a moment later and draws the list again.
let heard = {};
async function hear(query) {
  if (!analyze || heard.query === query) return;
  heard = {query};
  const names = await analyze(query).then(namesIn,() => []);
  if (heard.query !== query) return;
  heard.names = names;
  if (dialog.open && typed() === query) renderList();
}
// One row shape for the whole dictionary: words already in the list and new ones differ only in their state.
function renderList() {
  const current = editingRules ? exceptions : saved;
  const rows = withRemoved(current);
  const query = typed(), focused = document.activeElement;
  sort.disabled = !rows.length || !!query;
  $('#listStatus').className = '';
  $('#listStatus').textContent = '';
  let shown = [], more = false, waiting = false;
  if (query) {
    if (dictionary) lookup ??= wordSearch(dictionary);
    const answer = heard.query === query && heard.names, names = answer || [];
    const found = dictionary ? lookup(query,resultLimit,names) : {matches:[],beyond:[]};
    // What stands in the dictionary as it was typed needs no second look.
    waiting = !answer && analyze !== null && !found.matches.some(item => item.tier < 2);
    if (waiting) hear(query);
    const mine = new Map(rows.map(row => [row.word,row])), beyond = new Set(found.beyond);
    more = found.beyond.some(word => !mine.has(word));
    shown = found.matches.map(item => ({word:item.word,tier:item.tier,item,row:mine.get(item.word)}));
    const known = new Set(found.matches.map(item => item.word));
    // Never hide a word that is already in the list, even when the dictionary has no entry for it.
    for (const row of rows) {
      const word = row.word, lower = word.toLowerCase();
      if (known.has(word) || !lower.includes(query) && !beyond.has(word) && !names.includes(word)) continue;
      shown.push({word,row,tier:names.includes(word) ? 1 : lower.startsWith(query) ? 2 : (' '+lower).includes(' '+query) ? 3 : 4});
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
    if (first && !first.classList.contains('remove')) first.focus();
  };
  const focusedWord = focused.closest('#list .line')?.querySelector('b').textContent;
  const open = opened(list);
  list.replaceChildren();
  if (query && shown.length) list.append(el('small',format(more ? copy.filteredMore : copy.filtered,{count:shown.length})));
  for (const {word,item,row} of shown) {
    const mine = !!store[(editingRules ? 'rule:' : 'saved:')+word], name = nameOf(word,row);
    const line = el('div','',mine ? 'line' : 'line new'), details = el('div');
    // A saved gloss belongs to the language and context it was captured in.
    const senses = !editingRules && row ? sensesOf(row) : item?.senses || dictionarySenses(word);
    details.append(meaningLine(name,senses,open.has(name)));
    if (!editingRules && row?.sentence) details.append(el('p',row.sentence),el('small',row.title || copy.untitled));
    line.append(details);
    if (!bulk.hidden) {
      const box = el('input');
      box.type = 'checkbox';
      box.value = word;
      box.checked = selected.has(word);
      box.setAttribute('aria-label',format(copy.chooseWord,{word:name}));
      box.onchange = () => {
        if (box.checked) selected.add(word);
        else selected.delete(word);
        selectionState();
      };
      line.prepend(box);
      line.onclick = e => {
        const summary = e.target.closest('summary');
        if (summary) {
          // The arrow and the keyboard open the line. The rest of it chooses the word, as on every other line.
          if (!e.detail || e.clientX > summary.getBoundingClientRect().right-arrowRoom) return;
          e.preventDefault();
        }
        if (e.target !== box) box.click();
      };
      if (editingRules) line.append(el('span',rules[store['rule:'+word]]));
    } else if (editingRules) {
      const select = listPicker(options(el('select'),mine ? ruleOptions : Object.entries(rules)));
      select.value = store['rule:'+word] || '';
      select.querySelector('[value=show]').disabled = meaningless(word);
      select.setAttribute('aria-label',format(copy.ruleAria,{word:name}));
      select.onchange = () => apply(() => setRule(store,word,select.value));
      line.append(select);
      if (mine) line.append(wordAction(row,true,() => setRule(store,word,'')));
    } else line.append(wordAction(row || item,mine,() => setSaved(store,item || row,listed,!mine)));
    list.append(line);
  }
  foldLines(list);
  if (!bulk.hidden) selectionState();
  if (focusedWord) {
    const row = [...list.querySelectorAll('.line')].find(line => line.querySelector('b').textContent === focusedWord);
    const next = focused.matches('summary') ? row?.querySelector('summary') : control(row);
    // Enter pressed again right after adding must not take the word out.
    (next && (!next.matches('.remove') || focused.matches('.remove')) ? next : search).focus({preventScroll:true});
  } else if (focused.matches('dialog :disabled')) search.focus();
  // Without the dictionary, my own words are not all there is to find. An exception says so on its line already.
  const partial = !!query && bulk.hidden && !dictionary && !editingRules;
  $('#empty').hidden = !!shown.length && !partial;
  $('#empty').classList.toggle('plain',!!query);
  $('#empty').classList.toggle('partial',!!shown.length);
  const missing = dictionary === undefined || !analyze && waiting ? copy.loading : dictionary ? copy.noResults : locale.lookupText.unavailable;
  if (!query) $('#empty').textContent = editingRules ? copy.emptyRules : copy.empty;
  else if (/\p{Script=Hangul}/u.test(query)) $('#empty').textContent = copy.searchEnglish;
  // Until the subtitles have answered, nothing is said to be missing.
  else $('#empty').textContent = analyze && waiting ? '' : bulk.hidden || waiting ? missing : copy.noMatches;
}
function openList(isRule) {
  editingRules = isRule;
  $('#export').hidden = isRule;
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
dialog.onclose = () => { clearRemoved(); renderRecent(); };
// Like the draft, only what was chosen here and differs from what is in use.
let display = {};
function displaySettings() {
  const used = {language:tag,'option:theme':settings(store).theme};
  for (const [select,key] of [[picker,'language'],[theme,'option:theme']]) {
    if (display[key] === used[key]) delete display[key];
    select.value = display[key] ?? used[key];
  }
  const dirty = Object.keys(display).length > 0;
  document.documentElement.dataset.theme = theme.value;
  $('#saveSystem').disabled = $('#revertSystem').hidden = !dirty;
  if (dirty) $('#systemStatus').textContent = '';
}
function resetDisplay() {
  display = {};
  $('#systemStatus').textContent = '';
  displaySettings();
}
picker.onchange = () => { display.language = picker.value; displaySettings(); };
theme.onchange = () => { display['option:theme'] = theme.value; displaySettings(); };
$('#revertSystem').onclick = resetDisplay;
$('#saveSystem').onclick = async () => {
  $('#saveSystem').disabled = true;
  try {
    await local.set({...display});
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
  $('#removals').replaceChildren(...(dialog.open ? Array.from(selected,word => el('li',nameOf(word))) : []));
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
    await forgetDraft(['level',...Object.keys(defaults).map(key => 'option:'+key)]);
    location.reload();
  } catch {
    $('#scope').append(el('p',removing ? copy.removeError : copy.resetError,'failure'));
  } finally {
    $('#confirm').disabled = false;
  }
};
search.oninput = sort.onchange = e => {
  clearRemoved();
  if (!e || e.target === search) selected.clear();
  renderList();
  results.scrollTop = 0;
};
// One step for each Escape, and the last one closes the window. Left to Chrome, the key closes a window on the second
// press whatever its cancel event says, and the popup along with the window.
addEventListener('keydown',e => {
  const top = [confirmation,dialog,system].find(d => d.open);
  if (e.key !== 'Escape' || e.isComposing || !top) return;
  e.preventDefault();
  if (top !== dialog) top.close();
  else if (!bulk.hidden) choose(false);
  else if (search.value) {
    search.value = '';
    search.oninput();
    search.focus();
  } else top.close();
});
dialog.onkeydown = e => {
  if (e.isComposing || e.altKey || e.target !== search && !list.contains(e.target)) return;
  if (e.key !== 'ArrowDown' && e.key !== 'ArrowUp') return;
  e.preventDefault();
  const choices = [search,...[...list.querySelectorAll('.line')].map(control)];
  const next = choices.indexOf(control(e.target.closest('.line')) ?? search) + (e.key === 'ArrowDown' ? 1 : -1);
  choices.at(next % choices.length).focus();
};
for (const id of ['csv','anki']) {
  const button = $('#'+id);
  button.title = format(copy.exportAria,{format:button.textContent});
  button.setAttribute('aria-label',button.title);
  $('#'+id).onclick = () => {
    const link = el('a');
    const rows = sortRows(saved,sort.value).map(row => ({...row,word:nameOf(row.word,row)}));
    link.href = URL.createObjectURL(new Blob([serialize(rows,id === 'anki',preferencesText)],{type:'text/plain;charset=utf-8'}));
    link.download = id === 'anki' ? copy.ankiFilename : copy.csvFilename;
    link.click();
    setTimeout(() => URL.revokeObjectURL(link.href),1000);
  };
}
const failures = ['startupFailed','readFailed','dictionaryFailed'];
let statusRequest = 0;
async function status() {
  const request = ++statusRequest;
  const [[here],{netflix = []},tabs] = await Promise.all([
    chrome.tabs.query({active:true,currentWindow:true}), chrome.storage.session.get('netflix'), chrome.tabs.query({}),
  ]);
  // The Netflix tab under the popup, or else the one seen last in any window. Chrome dates tabs from 121 on.
  const found = await Promise.all(tabs.filter(({id}) => netflix.includes(id)).sort((a,b) => b.lastAccessed-a.lastAccessed)
    .map(async ({id}) => ({id,state:await chrome.tabs.sendMessage(id,'status').catch(() => null)})));
  if (request !== statusRequest) return;
  const {state} = found.find(({id}) => id === here?.id) || found.find(({state}) => state && state !== 'waitingPlayback') ||
    found.find(({state}) => state) || {};
  const off = store.enabled === false;
  // On another site, a tab elsewhere that lost its script is not this one.
  const lost = popup ? found.some(({id}) => id === here?.id) : found.length > 0;
  const fallback = lost ? copy.statusReload : copy.statusFallback;
  $('#status').textContent = off ? copy.disabled : statusText[state] || fallback;
  $('#status').classList.toggle('failed',!off && failures.includes(state));
  $('#status').classList.toggle('active',!off && state === 'showing');
  $('#status').classList.toggle('off',off);
}
function updateControls() {
  settle();
  const opts = chosen();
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
  // Turning SubLine off greys out everything that only shapes the subtitles. Showing no meanings greys out
  // which of them to show. How a meaning looks still matters to the words that have a rule.
  const on = store.enabled !== false, none = opts.level === 'none';
  for (const note of meaningsOff) note.textContent = dictionary === null ? locale.lookupText.unavailable : none ? copy.allOff : '';
  for (const field of fields) {
    if (field.type === 'checkbox') field.checked = opts[field.id];
    else field.value = opts[field.id];
    field.disabled = !on || none && groups.partsOfSpeech.includes(field.id) || field.id === 'feeling' && !opts.tense || field.id === 'secondName' && !opts.roles;
  }
  for (const control of document.querySelectorAll('#levels input,#reset')) control.disabled = !on;
  $('aside').inert = !on;
  preview();
}
function update() {
  if (system.open) displaySettings();
  else resetDisplay();
  lists(); updateControls(); status();
}
function reloadLanguage() {
  if (chooseLanguage(languages,store.language,browser).tag === tag) return false;
  history.replaceState({tab:tabs.findIndex(button => button.getAttribute('aria-pressed') === 'true'),
    sample:$('#sample').selectedIndex, system:system.open, focus:document.activeElement === picker, display},'');
  location.reload();
  return true;
}
// A different settings view can change the selection while the markup loads.
const [now, waiting] = await Promise.all([local.get(),session.get()]);
store = now;
draft = Object.create(store);
for (const key in waiting) if (key.startsWith(kept)) draft[key.slice(kept.length)] = waiting[key];
for (const select of document.querySelectorAll('select')) listPicker(select);
tab(restored?.tab ?? 0);
if (restored) $('#sample').selectedIndex = restored.sample;
if (restored?.system) {
  display = restored.display;
  displaySettings();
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
      dictionarySenses = wordSenses(index);
      lists();
      updateControls();
    });
    analyze = await prepare(tag,locale,meanings);
    spell = analyze.spell;
    lists();
    await example($('#sample').selectedIndex);
  } catch (error) {
    analyze = null;
    lists();
    $('#preview').textContent = copy.exampleError;
    console.error(error);
  }
}
