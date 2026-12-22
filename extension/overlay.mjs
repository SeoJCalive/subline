import {settings, setRule, toggle} from './preferences.mjs';
import {automatic, lexemes} from './meanings.mjs';
import {format} from './locale.mjs';

const intersects = ([a,b], [x,y]) => a < y && x < b;
const overlaps = (a,b) => a.ranges.some(r => b.ranges.some(s => intersects(r,s)));

function grammar(cue, o, {labels, formSeparator, notes:formNotes, examples}) {
  const formName = label => labels[label] || label.split('-').map(part => labels[part]).join(formSeparator);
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
    const name = chunk.label === 'verb' ? (o.verbs ? labels.verb : '')
      : role ? (o.roles ? labels[role.label] : '') : o.chunks ? labels[chunk.label] : '';
    const parts = [name];
    if (form && chunk.label === 'verb') {
      if (o.tense) parts.push(formName(form.label));
      if (o.feeling) {
        const feeling = items.find(i => i.kind === 'feeling' && overlaps(i,form))?.label;
        // An example may illustrate a specific reading, not a general tense rule.
        const note = feeling || examples[text.toLowerCase()]?.[form.label] || formNotes[form.label];
        if (note) parts.push(note);
      }
    }
    const choices = [];
    while (parts.length) {
      const label = parts.filter(Boolean).join(' · ');
      if (label) choices.push(label);
      if (parts.length === 2 && name === labels.verb && o.tense) parts.shift();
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

function lookup(root, anchor, item, cue, store, {lookupText:copy, preferencesText:{rules, fields}}, actions) {
  root.querySelector('.sl-lookup')?.remove();
  const box = node('section', '', 'sl-lookup');
  box.setAttribute('aria-label', copy.panel);
  const close = node('button','×','close');
  close.title = copy.close;
  close.setAttribute('aria-label',copy.close);
  close.onclick = () => { box.remove(); anchor.focus({preventScroll:true}); };
  box.onkeydown = e => { if (e.key === 'Escape') close.click(); e.stopPropagation(); };
  box.onclick = e => e.stopPropagation();
  const select = node('select');
  select.setAttribute('aria-label',copy.rule);
  for (const [key,value] of Object.entries(rules)) select.add(new Option(value,key));
  select.value = store['rule:'+item.word] || '';
  select.onchange = async () => { await actions.setRule(store,item.word,select.value); box.remove(); };
  const saved = store['saved:'+item.word];
  const save = node('button',saved ? '−' : '+','save');
  save.title = saved ? copy.unsave : copy.save;
  save.setAttribute('aria-label',save.title);
  save.onclick = async () => { await actions.toggle(store,item,cue,settings(store).count); box.remove(); };
  const message = cue.unavailable ? copy.unavailable : item.senses.join(' · ') || copy.missing;
  const controls = node('div','','actions');
  controls.append(select,save);
  box.append(close,node('strong',item.word),node('span',!item.mixed && fields[item.pos] || '','pos'),node('p',message),controls);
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
      if (!above) {
        // A phrase gloss can cover several independently clickable words.
        if (parts[0].item.word === item.word) el.wordButton = parts[0].el;
        el.onclick = e => { e.stopPropagation(); open(el,item); };
      }
      row.append(el);
      taken.push([left,left+w]);
      break;
    }
  }
}

const liveActions = {setRule,toggle};
export function draw(root, cue, store, maxWidth, locale, actions = liveActions) {
  const {lookupText:copy, preferencesText:{fields}} = locale;
  const o = settings(store);
  root.host?.setAttribute('data-theme',o.theme);
  const layer = node('div','','sl-layer');
  if (o.position === 'up') layer.classList.add('sl-raised');
  if (o.background) layer.classList.add('sl-backdrop');
  const open = (el,item) => {
    lookup(root,el,item,cue,store,locale,actions);
    if (actions === liveActions && o.pauseOnLookup) document.querySelector('video')?.pause();
  };
  const top = grammar(cue,o,locale.grammarText), below = [];
  const groups = cue.words.filter(w => w.family && (o[w.family] || store['rule:'+w.word] === 'show'));
  const resolve = enabled => [...enabled, ...cue.words.filter(w => !w.family && !enabled.some(g => overlaps(g,w)))];
  const words = resolve(groups);
  // Keep underlines and click targets. Only automatic glosses prefer the longer unit.
  const readings = groups.some(g => g.insideUnit) ? resolve(groups.filter(g => !g.insideUnit || store['rule:'+g.word])) : words;
  for (const item of automatic(readings,cue.ranks,o,store)) {
    const prefix = o.posName && !item.mixed ? (fields[item.pos] || copy.other)+' · ' : '';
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
    for (const match of line.matchAll(lexemes)) {
      const a = offset+match.index, range = [a,a+match[0].length];
      const gap = line.slice(cursor,match.index);
      cursor = match.index+match[0].length;
      const item = words.find(w => w.ranges.some(r => intersects(r,range))) ||
        {word:match[0].toLowerCase(), senses:[], pos:'other'};
      // A contiguous expression is one target. Never include an intervening object or slash.
      const previous = spans.at(-1);
      if (item.family && previous?.item === item && !breaks.has(a) && !gap.trim()) {
        previous.el.append(gap,match[0]);
        previous.range[1] = range[1];
        continue;
      }
      row.append(gap);
      if (breaks.has(a) && spans.length) row.append(node('span','/','sl-slash'));
      const el = node('button',match[0],item.family && o[item.family] ? 'sl-group' : '');
      const saved = !!store['saved:'+item.word];
      el.title = format(copy.wordHint,{word:item.word, action:saved ? copy.unsave : copy.save, panel:copy.panel});
      el.setAttribute('aria-pressed',saved);
      el.onclick = e => {
        e.stopPropagation();
        if (e.shiftKey) open(el,item);
        else actions.toggle(store,item,cue,o.count);
      };
      spans.push({range,el,item});
      row.append(el);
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
