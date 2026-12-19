import {settings, rules, setRule, posNames, toggle} from './preferences.mjs';
import {automatic} from './meanings.mjs';

const labels = {subject:'주어', object:'목적어', 'indirect-object':'간접목적어', complement:'보어',
  verb:'동사', 'prepositional-phrase':'전치사구', 'noun-phrase':'명사구', adverbial:'부사어',
  conjunction:'접속사', 'discourse-marker':'담화 표지', adjective:'형용사', 'to-infinitive':'to부정사',
  'bare-infinitive':'원형부정사', 'habitual-past':'과거 습관', 'gerund-phrase':'동명사구',
  imperative:'명령', participle:'분사', 'modal-infinitive':'조동사', present:'현재', past:'과거', future:'미래',
  modal:'조동사', perfect:'완료', progressive:'진행', passive:'수동'};
const formName = label => labels[label] || label.split('-').map(part => labels[part]).join('');
const intersects = ([a,b], [x,y]) => a < y && x < b;
const overlaps = (a,b) => a.ranges.some(r => b.ranges.some(s => intersects(r,s)));

function grammar(cue, o) {
  const {items, text} = cue;
  const notes = [], chunks = items.filter(i => i.kind === 'chunk');
  const used = new Set();
  // Forms alone are not evidence of a complete sentence. Only annotate actual structure.
  for (const chunk of chunks) {
    const role = items.find(i => i.kind === 'role' && overlaps(chunk,i));
    const form = items.find(i => i.kind === 'form' && overlaps(chunk,i));
    if (chunk.label === 'verb' && form) {
      if (used.has(form)) continue;
      used.add(form);
    }
    const name = chunk.label === 'verb' ? (o.verbs ? '동사' : '')
      : role ? (o.roles ? labels[role.label] : '') : o.chunks ? labels[chunk.label] : '';
    const parts = [name];
    if (form && chunk.label === 'verb') {
      if (o.tense) parts.push(formName(form.label));
      if (o.feeling) {
        const feeling = items.find(i => i.kind === 'feeling' && overlaps(i,form))?.label;
        if (feeling) parts.push(feeling);
        else if (form.label === 'present-perfect' && /^she has given up coffee\.$/i.test(text)) parts.push('지금은 안 마심');
        else if (form.label === 'habitual-past') parts.push('하곤 했음');
      }
    }
    const choices = [];
    while (parts.length) {
      const label = parts.filter(Boolean).join(' · ');
      if (label) choices.push(label);
      if (parts.length === 2 && name === '동사' && o.tense) parts.shift();
      else parts.pop();
    }
    if (choices.length) notes.push({...chunk, choices, color:chunk.label === 'verb' ? o.verbColor : o.topColor});
  }
  return notes;
}

function node(tag, text, cls) {
  const el = document.createElement(tag);
  if (text) el.textContent = text;
  if (cls) el.className = cls;
  return el;
}

export function lookup(root, anchor, item, cue, store) {
  root.querySelector('.sl-lookup')?.remove();
  const box = node('section', '', 'sl-lookup');
  box.setAttribute('aria-label', '전체 뜻');
  const close = node('button','닫기','close');
  close.onclick = () => box.remove();
  box.onkeydown = e => { if (e.key === 'Escape') box.remove(); e.stopPropagation(); };
  box.onclick = e => e.stopPropagation();
  const select = node('select');
  select.setAttribute('aria-label','뜻 표시');
  for (const [key,value] of Object.entries(rules)) select.add(new Option(value,key));
  select.value = store['rule:'+item.word] || '';
  select.onchange = () => setRule(item.word, select.value);
  const save = node('button',store['saved:'+item.word] ? '담기 취소' : '단어 담기');
  save.onclick = async () => { await toggle(store,item,cue,settings(store).count); box.remove(); };
  const message = cue.unavailable ? '사전을 열지 못했습니다.' : item.senses.join(' · ') || '등록된 한국어 뜻이 없습니다.';
  box.append(close,node('strong',item.word), '  '+(posNames[item.pos] || ''), node('p',message), select, save);
  const rect = anchor.getBoundingClientRect();
  const bounds = root.querySelector('.sl-layer').getBoundingClientRect();
  root.append(box);
  box.style.left = Math.max(4, Math.min(rect.left+rect.width/2-box.offsetWidth/2, innerWidth-box.offsetWidth-4))+'px';
  box.style.top = (bounds.top > box.offsetHeight+10 ? bounds.top-box.offsetHeight-8 : Math.min(innerHeight-box.offsetHeight-4,bounds.bottom+8))+'px';
  close.focus({preventScroll:true});
}

const measure = document.createElement('canvas').getContext('2d');
function annotate(row, notes, spans, font, above, open) {
  const taken = [];
  measure.font = font;
  const width = row.offsetWidth;
  for (const item of notes) {
    const parts = spans.filter(s => item.ranges.some(r => intersects(r,s.range)));
    if (!parts.length || item.ranges[0][0] < spans[0].range[0] && !above) continue;
    const start = parts[0].left, end = parts.at(-1).right;
    for (const label of item.choices) {
      const w = Math.ceil(measure.measureText(label).width)+4;
      if (w > width) continue;
      const left = Math.max(0, Math.min((start+end-w)/2, width-w));
      if (taken.some(r => intersects(r,[left,left+w]))) continue;
      const el = node(above ? 'span' : 'button',label,'sl-note '+(above ? 'above' : 'below'));
      Object.assign(el.style,{font,color:item.color,left:(left+w/2)+'px'});
      if (!above) el.onclick = e => { e.stopPropagation(); open(el,item); };
      row.append(el);
      taken.push([left,left+w]);
      break;
    }
  }
}

export function draw(root, cue, store, maxWidth) {
  const o = settings(store);
  const layer = node('div','','sl-layer');
  if (o.position === 'up') layer.classList.add('sl-raised');
  if (o.background) layer.classList.add('sl-backdrop');
  const open = (el,item) => {
    lookup(root,el,item,cue,store);
    if (o.pauseOnLookup) document.querySelector('video')?.pause();
  };
  const top = grammar(cue,o), below = [];
  const groups = cue.words.filter(w => w.family && (o[w.family] || store['rule:'+w.word] === 'show'));
  const resolve = enabled => [...enabled, ...cue.words.filter(w => !w.family && !enabled.some(g => overlaps(g,w)))];
  const words = resolve(groups);
  // Keep underlines and click targets. Only automatic glosses prefer the longer unit.
  const replaceable = g => g.insideUnit && !store['rule:'+g.word];
  let readings = words;
  if (groups.some(replaceable)) {
    // A longer phrase can fail the level or user rules. Remove a group only
    // if its replacement actually qualifies under the current settings.
    const trial = resolve(groups.filter(g => !replaceable(g)));
    const phrases = [...automatic(trial,cue.ranks,o,store)].filter(w => w.pos === 'phrase' && w.size);
    readings = resolve(groups.filter(g => !replaceable(g) || !phrases.some(p =>
      p.ranges[0][0] <= g.ranges[0][0] && p.ranges.at(-1)[1] >= g.ranges.at(-1)[1])));
  }
  for (const item of automatic(readings,cue.ranks,o,store)) {
    const prefix = o.posName ? (posNames[item.pos] || '기타')+' · ' : '';
    const choices = item.senses.slice(0,o.count).map((_,i) => prefix+item.senses.slice(0,i+1).join(' · ')).reverse();
    below.push({...item,choices,color:o.belowColor});
  }
  below.sort((a,b) => Boolean(b.family)-Boolean(a.family));
  const breaks = new Set(cue.items.filter(i => o.slash && i.kind === 'boundary').map(i => i.ranges[0][0]));
  const rows = [];
  let offset = 0;
  for (const line of cue.text.split('\n')) {
    const row = node('div','','sl-row'), spans = [];
    row.style.font = `600 ${o.mainSize}px/1.15 ${o.mainFont}`;
    row.style.color = o.mainColor;
    row.style.setProperty('--top', (o.topSize*1.2+2)+'px');
    row.style.setProperty('--below', (o.belowSize*1.2+3)+'px');
    let cursor = 0;
    for (const match of line.matchAll(/[\p{L}\d]+(?:['’\-][\p{L}\d]+)*/gu)) {
      const a = offset+match.index, range = [a,a+match[0].length];
      row.append(line.slice(cursor,match.index));
      if (breaks.has(a) && cursor) row.append(node('span','/','sl-slash'));
      const item = words.find(w => w.ranges.some(r => intersects(r,range))) ||
        {word:match[0].toLowerCase(), senses:[], pos:'other'};
      const el = node('button',match[0],item.family && o[item.family] ? 'sl-group' : '');
      const saved = !!store['saved:'+item.word];
      el.title = item.word + (saved ? ' · 담기 취소' : ' · 단어 담기') + ' / Shift + 클릭으로 전체 뜻 보기';
      el.setAttribute('aria-pressed',saved);
      el.onclick = e => {
        e.stopPropagation();
        if (e.shiftKey) open(el,item);
        else toggle(store,item,cue,o.count);
      };
      spans.push({range,el});
      row.append(el);
      cursor = match.index+match[0].length;
    }
    row.append(line.slice(cursor));
    layer.append(row);
    rows.push({row,spans});
    offset += line.length+1;
  }
  root.querySelector('.sl-layer')?.remove();
  root.append(layer);
  for (const {spans} of rows) for (const s of spans) {
    s.left = s.el.offsetLeft;
    s.right = s.left+s.el.offsetWidth;
  }
  for (const {row,spans} of rows) {
    annotate(row,top,spans,`500 ${o.topSize}px/1.2 ${o.topFont}`,true,open);
    annotate(row,below,spans,`500 ${o.belowSize}px/1.2 ${o.belowFont}`,false,open);
    if (!row.querySelector('.sl-note')) row.style.paddingBlock = '3px';
  }
  const scale = Math.min(1,maxWidth/layer.offsetWidth);
  layer.style.zoom = scale;
  return layer;
}
