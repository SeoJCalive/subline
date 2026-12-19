import {appearance, groups, levels, rules, settings, setRule, serialize} from './preferences.mjs';
import {draw} from './overlay.mjs';
import {prepare} from './pipeline.mjs';

const $ = selector => document.querySelector(selector);
const local = chrome.storage.local;
const store = await local.get();
if (chrome.extension.getViews({type:'popup'}).includes(window)) document.body.style.minWidth = '650px';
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
function preview() {
  if (cue && !$('#layout').hidden) draw($('#preview'),cue,store,$('#preview').clientWidth-10);
}
async function example(index) {
  $('#sample').selectedIndex = index;
  if (!analyze) return;
  const token = ++selection;
  const result = await analyze(examples[index]);
  if (token !== selection) return;
  cue = {...result,title:'SubLine 예문'};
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
for (const [i,[name,,word]] of levels.entries()) {
  const label = el('label'), radio = el('input');
  radio.type = 'radio'; radio.name = 'level'; radio.value = i;
  radio.onchange = () => local.set({level:i});
  label.append(radio,name,el('span',word));
  $('#levels').append(label);
}
for (const [title,fields] of Object.entries(groups)) {
  const grid = el('div','','checks');
  for (const [key,name] of Object.entries(fields)) {
    const input = el('input'), label = el('label');
    input.type = 'checkbox'; input.id = key;
    label.append(input,name);
    grid.append(label);
  }
  if (fields.noun) $('#pause').before(el('h2',title),grid);
  else $('#grammar').append(el('h2',title),grid);
}
for (const [key,name] of [['top','문법'],['main','영어 원문'],['below','한국어 뜻']]) {
  const line = el('div',name,'line');
  const font = options(el('select'),[['sans-serif','고딕'],['serif','명조'],['Arial','Arial'],['monospace','고정폭']]);
  const sizes = key === 'main' ? [20,24,28,32,36,40,44,48] : [11,12,13,14,15,16,18,20,22,24];
  const size = options(el('select'),sizes.map(n => [n,n+'px']));
  const color = el('input'); color.type = 'color';
  for (const [element,id,title] of [[font,'Font','글꼴'],[size,'Size','크기'],[color,'Color','색']]) {
    element.id = key+id;
    element.setAttribute('aria-label',name+' '+title);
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
      select.setAttribute('aria-label',word+' 뜻 표시');
      select.onchange = () => setRule(word,select.value);
      line.append(word,select);
      $('#rules').append(line);
    } else if (key.startsWith('saved:')) {
      rows.push(item);
      const details = el('div'), remove = el('button','빼기');
      details.append(el('b',item.word),'  '+item.meaning,el('p',item.sentence),el('small',item.title || '작품명 없음'));
      remove.onclick = () => local.remove(key);
      line.append(details,remove);
      $('#list').append(line);
    }
  }
  $('article h2').textContent = '외울 단어 '+rows.length+'개';
  $('#empty').hidden = !!rows.length;
  for (const id of ['csv','anki']) {
    const button = $('#'+id);
    button.disabled = !rows.length;
    button.onclick = () => {
      const link = el('a');
      link.href = URL.createObjectURL(new Blob([serialize(rows,id === 'anki')],{type:'text/plain;charset=utf-8'}));
      link.download = id === 'anki' ? 'SubLine-Anki.txt' : 'SubLine-외울단어.csv';
      link.click();
      setTimeout(() => URL.revokeObjectURL(link.href),1000);
    };
  }
}
async function status() {
  const [active] = await chrome.tabs.query({active:true,currentWindow:true});
  const text = active && await chrome.tabs.sendMessage(active.id,'status').catch(() => null);
  $('#status').textContent = store.enabled === false ? '꺼짐' : text || '넷플릭스 영어 자막에서 사용';
}
function update() {
  const opts = settings(store);
  $('#enabled').checked = store.enabled !== false;
  $('#done').hidden = Boolean(store.configured);
  $('h1').textContent = store.configured ? '자막 설정' : '내게 맞는 자막 고르기';
  $(`#levels input[value="${opts.level}"]`).checked = true;
  for (const field of document.querySelectorAll('#controls [id]:is(input,select)')) {
    if (field.type === 'checkbox') field.checked = opts[field.id];
    else field.value = opts[field.id];
    if (field.closest('#words') && !['auto','pauseOnLookup'].includes(field.id)) field.disabled = !opts.auto;
  }
  lists(); preview(); status();
}
chrome.storage.onChanged.addListener((changes,area) => {
  if (area !== 'local') return;
  for (const [key,{newValue}] of Object.entries(changes)) {
    if (newValue === undefined) delete store[key];
    else store[key] = newValue;
  }
  update();
});
tab(0); update();
addEventListener('resize',preview);
setInterval(status,1500);
try {
  analyze = await prepare();
  await example($('#sample').selectedIndex);
} catch (error) {
  $('#preview').textContent = '예문을 불러오지 못했습니다.';
  console.error(error);
}
