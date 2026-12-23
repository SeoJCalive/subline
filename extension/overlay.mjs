import {settings, setRule, setSaved} from './preferences.mjs';
import {automatic, lexemes, marked, resolve} from './meanings.mjs';
import {format} from './locale.mjs';

// Closed native selects commit on arrow and type-ahead in Chrome. Only a choice inside
// the picker should write a rule. Leave Space and Enter to the browser: a picker opened by
// showPicker() in a content script never returns the choice or closes.
export function rulePicker(select) {
  select.onkeydown = e => {
    if (e.altKey || e.ctrlKey || e.metaKey || e.isComposing) return;
    if (/^(Arrow|Home|End|Page)/.test(e.key) || e.key.length === 1 && e.key !== ' ') e.preventDefault();
  };
  return select;
}

const intersects = ([a,b], [x,y]) => a < y && x < b;
const overlaps = (a,b) => a.ranges.some(r => b.ranges.some(s => intersects(r,s)));

function grammar(cue, o, {labels, formSeparator, notes:formNotes, examples}) {
  const formName = label => labels[label] || label.split('-').map(part => labels[part]).join(formSeparator);
  const {items, text} = cue;
  // The pieces of pimple-headed are not constituents of their own. The word after M- in M-Maybe is.
  const inside = ([[at]]) => {
    const [piece] = text.slice(0,at).match(/[\p{L}\d]+(?=-$)/u) || [];
    return piece && !text.slice(at).toLowerCase().startsWith(piece.toLowerCase());
  };
  const notes = [], chunks = items.filter(i => i.kind === 'chunk' && !inside(i.ranges));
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

// Success shows in the word and the lookup themselves, through storage. Only a failure
// needs words, next to where the reader acted.
async function apply(root, run, message) {
  root.querySelector('.sl-result')?.remove();
  try {
    await run();
  } catch {
    const box = root.querySelector('.sl-lookup');
    const note = node('div',message,'sl-result failure');
    note.setAttribute('role','alert');
    if (!box) {
      const top = root.querySelector('.sl-layer')?.getBoundingClientRect().top ?? innerHeight/2;
      note.style.bottom = innerHeight-top+8+'px';
    }
    (box || root).append(note);
    box?.refresh();
    box?.place();
    setTimeout(() => { note.remove(); box?.place(); },5000);
  }
}

// A redraw replaces every button. A word and its gloss keep their place in the subtitle.
function again(layer, el) {
  return [...layer.querySelectorAll(`[data-at="${el.dataset.at}"]`)].at(el.matches('.below') ? -1 : 0);
}

// The player may take focus while a lookup remains open in its shadow tree.
let lookupRoot;
addEventListener('keydown',e => {
  if (e.key !== 'Escape' || e.isComposing || document.querySelector('dialog[open]')) return;
  const close = lookupRoot?.querySelector('.sl-lookup .close');
  if (!close?.isConnected) return;
  e.preventDefault();
  e.stopPropagation();
  close.click();
},true);

function lookup(root, anchor, item, cue, store, {lookupText:copy, preferencesText:{rules, fields}, settingsText}, actions) {
  root.querySelector('.sl-lookup')?.remove();
  const box = node('section', '', 'sl-lookup');
  box.setAttribute('aria-label', copy.panel);
  const close = node('button','×','close');
  close.title = copy.close;
  close.setAttribute('aria-label',copy.close);
  lookupRoot = root;
  const opener = root.getRootNode().activeElement, keyboard = opener?.matches(':focus-visible');
  close.onclick = e => {
    box.remove();
    const layer = root.querySelector('.sl-layer');
    // Return a keyboard user to the place they opened it from. After a click, keys belong to the player.
    let target;
    if (keyboard && !e.detail) {
      target = opener.isConnected && !opener.disabled ? opener : layer?.text === cue.text && again(layer,anchor);
    }
    if (!target) {
      target = layer || root.host || root;
      target.tabIndex = -1;
    }
    target.focus({preventScroll:true});
  };
  box.onkeydown = e => e.stopPropagation();
  box.onclick = e => e.stopPropagation();
  const select = rulePicker(node('select'));
  select.setAttribute('aria-label',copy.rule);
  for (const [key,value] of Object.entries(rules)) select.add(new Option(value,key));
  select.onchange = () => apply(root,() => actions.setRule(store,item.word,select.value),settingsText.saveError);
  const save = node('button','','save');
  const reason = node('small');
  const promised = item.senses.length > 0;
  select.querySelector('[value=show]').disabled = !promised && !cue.unavailable;
  box.refresh = (data = store) => {
    store = data;
    select.value = store['rule:'+item.word] || '';
    const options = settings(store);
    const field = item.family || item.pos;
    reason.textContent = !promised ? '' : !options.auto ? settingsText.autoOff :
      !select.value && !options[field] && fields[field] ? format(settingsText.fieldOff,{field:fields[field]}) : '';
    const saved = !!store['saved:'+item.word];
    save.textContent = saved ? '−' : '+';
    save.title = saved ? copy.unsave : copy.save;
    save.setAttribute('aria-label',save.title);
    save.onclick = e => {
      // The second half of a double click would undo the first.
      if (e.detail < 2) apply(root,() => actions.setSaved(store,item,cue,settings(store).count,!saved),
        saved ? settingsText.removeError : settingsText.saveError);
    };
  };
  box.refresh();
  const message = cue.unavailable ? copy.unavailable : item.senses.join(' · ') || copy.missing;
  const controls = node('div','','actions');
  controls.append(select,save,reason);
  box.append(close,node('strong',item.word),node('span',!item.mixed && fields[item.pos] || '','pos'),node('p',message),controls);
  root.append(box);
  let center = .5, top = 1, bottom = 1;
  box.place = () => {
    const bounds = root.querySelector('.sl-layer')?.getBoundingClientRect();
    // Between subtitles, keep clear of where the last one was.
    if (bounds) [top,bottom] = [bounds.top/innerHeight,bounds.bottom/innerHeight];
    // Every redraw replaces the word. Stay where it was instead of jumping sideways.
    if (anchor.isConnected) {
      const rect = anchor.getBoundingClientRect();
      center = (rect.left+rect.width/2)/innerWidth;
    }
    const above = Math.min(1,top)*innerHeight-12;
    const below = innerHeight-Math.max(0,bottom)*innerHeight-12;
    box.style.maxHeight = Math.min(innerHeight*.42,Math.max(above,below))+'px';
    box.style.left = Math.max(4, Math.min(center*innerWidth-box.offsetWidth/2, innerWidth-box.offsetWidth-4))+'px';
    const y = above >= box.offsetHeight || above >= below ? above+4-box.offsetHeight : innerHeight-below-4;
    box.style.top = Math.max(4,y)+'px';
  };
  box.place();
  close.focus({preventScroll:true});
}

// Pack in reading order. Average the two sweeps so a collision moves both
// neighbours, including subject and verb sharing a single contraction button.
function pack(slots, room) {
  // Subtract the space occupied by labels. The remaining offsets must be
  // nondecreasing and between zero and the total free space.
  let used = 0, left = 0;
  for (const s of slots) {
    s.base = used+s.width/2;
    used += s.width;
    s.gap = Math.min(room,Math.max(0,s.center-s.base));
    s.left = left = Math.max(left,s.gap);
  }
  let right = room;
  for (let i=slots.length-1; i>=0; i--) {
    const s = slots[i];
    right = Math.min(right,s.gap);
    s.x = s.base+(s.left+right)/2;
  }
}

function annotate(row, notes, spans, font, above, open, width) {
  const slots = [], tag = above ? 'span' : 'button', cls = 'sl-note '+(above ? 'above' : 'below');
  const margin = (width-row.offsetWidth)/2;
  // Canvas text can be narrower than the same label in the page.
  const ruler = node(tag,'',cls);
  ruler.style.font = font;
  row.append(ruler);
  const size = label => {
    ruler.textContent = label;
    return Math.ceil(ruler.getBoundingClientRect().width)+8;
  };
  let room = width;
  for (const item of notes) {
    const parts = spans.filter(s => item.ranges.some(r => intersects(r,s.range)));
    if (!parts.length || item.ranges[0][0] < spans[0].range[0] && !above) continue;
    const first = parts[0], label = item.choices.at(-1), w = size(label);
    const center = margin+(first.left+parts.at(-1).right)/2;
    slots.push({item,first,center,label,width:w,reach:(parts.at(-1).right-first.left)/2});
    room -= w;
  }
  slots.sort((a,b) => a.center-b.center || a.item.ranges[0][0]-b.item.ranges[0][0]);
  // Reserve a reading for every target before spending space on longer forms.
  // Only a row too dense even for those can lose a note.
  while (room < 0) {
    let drop = slots.findLastIndex(s => !s.item.family && s.item.label !== 'verb');
    if (drop < 0) drop = slots.length-1;
    room += slots.splice(drop,1)[0].width;
  }
  for (const s of slots) {
    const min = s.width;
    for (const label of s.item.choices) {
      if (label === s.label) break;
      s.width = size(label);
      if (s.width-min <= room) {
        pack(slots,room+min-s.width);
        if (slots.every(n => Math.abs(n.x-n.center) <= n.width/2+n.reach)) {
          room -= s.width-min;
          s.label = label;
          break;
        }
      }
      s.width = min;
    }
  }
  ruler.remove();
  pack(slots,room);
  let extent = 0;
  for (const {item,first,label,x,width:w} of slots) {
    const el = node(tag,label,cls);
    Object.assign(el.style,{font,color:item.color,left:(x-margin)+'px'});
    if (!above) {
      // A phrase gloss can cover several independently clickable words.
      if (first.item.word === item.word) el.wordButton = first.el;
      el.dataset.at = first.range[0];
      el.onclick = e => { e.stopPropagation(); open(el,item); };
    }
    row.append(el);
    extent = Math.max(extent,2*Math.abs(x-width/2)+w);
  }
  return extent;
}

// Keep a word or expression and its click target intact. Move existing nodes
// rather than changing the cue or reanalysing the halves as separate sentences.
function fitRows(rows, maxWidth) {
  for (let i=rows.length-1; i>=0; i--) {
    const {row,spans} = rows[i];
    if (row.offsetWidth <= maxWidth) continue;
    const middle = row.offsetWidth/2;
    let cut = 0, distance = middle;
    for (let j=1; j<spans.length; j++) {
      const el = spans[j].el;
      if (!/\s$/.test(el.previousSibling.textContent)) continue;
      const d = Math.abs(el.offsetLeft-middle);
      if (d < distance) { distance = d; cut = j; }
    }
    if (!cut) continue;
    const next = row.cloneNode(false), tail = spans.splice(cut);
    const gap = tail[0].el.previousSibling;
    gap.textContent = gap.textContent.trimEnd();
    while (gap.nextSibling) next.append(gap.nextSibling);
    row.after(next);
    rows.splice(i+1,0,{row:next,spans:tail});
  }
}

const liveActions = {setRule,setSaved};
export function draw(root, cue, store, maxWidth, locale, actions = liveActions, maxHeight = innerHeight) {
  const {lookupText:copy, preferencesText:{fields}} = locale;
  const o = settings(store);
  root.host?.setAttribute('data-theme',o.theme);
  const layer = node('div','','sl-layer');
  layer.text = cue.text;
  // Space belongs to the player even on a focused word, and one press of Enter acts once.
  layer.onkeyup = e => { if (e.key === ' ') e.preventDefault(); };
  layer.onkeydown = e => { if (e.key === 'Enter' && e.repeat) e.preventDefault(); };
  if (o.position === 'up') layer.classList.add('sl-raised');
  if (o.background) layer.classList.add('sl-backdrop');
  const open = (el,item) => {
    lookup(root,el,item,cue,store,locale,actions);
    if (actions === liveActions && o.pauseOnLookup) document.querySelector('video')?.pause();
  };
  const top = grammar(cue,o,locale.grammarText), below = [];
  const words = resolve(cue.words,o,store);
  for (const item of automatic(words,cue.ranks,o,store)) {
    const prefix = o.posName && !item.mixed ? (fields[item.pos] || copy.other)+' · ' : '';
    const choices = [];
    for (let n=Math.min(o.count,item.focus ?? o.count); n>0; n--) {
      const label = item.senses.slice(0,n).join(' · ');
      if (prefix) choices.push(prefix+label);
      choices.push(label);
    }
    below.push({...item,choices,color:o.belowColor});
  }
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
      const cut = breaks.has(a) && gap !== '-';
      if (previous?.item === item && !cut && /^(?:\s*|-)$/.test(gap)) {
        previous.el.append(gap,match[0]);
        previous.range[1] = range[1];
        continue;
      }
      row.append(gap);
      if (cut && spans.length) row.append(node('span','/','sl-slash'));
      const el = node('button',match[0],marked(item,store) && o[item.family] ? 'sl-group' : '');
      const saved = !!store['saved:'+item.word];
      el.title = format(copy.wordHint,{word:item.word, action:saved ? copy.unsave : copy.save, panel:copy.panel});
      el.setAttribute('aria-pressed',saved);
      el.dataset.at = a;
      el.onclick = e => {
        e.stopPropagation();
        if (e.shiftKey) open(el,item);
        else if (e.detail < 2) apply(root,() => actions.setSaved(store,item,cue,o.count,!saved),
          saved ? locale.settingsText.removeError : locale.settingsText.saveError);
      };
      spans.push({range,el,item});
      row.append(el);
    }
    row.append(line.slice(cursor));
    layer.append(row);
    rows.push({row,spans});
    offset += line.length+1;
  }
  // Keep a keyboard user on the word or gloss. After a click, keys belong to the player again.
  const old = root.querySelector('.sl-layer');
  const kept = old?.querySelector('button:focus-visible');
  old?.remove();
  root.append(layer);
  // A video reserves 12px on each edge. Keep its original lines from 800px up.
  // Below that, slashes go first. Wrapped rows may cover half the picture, so
  // wrap only where twice the rows in that space still leave larger English.
  if (maxWidth < 800-24) {
    for (const {row} of rows) {
      if (row.offsetWidth > maxWidth) for (const slash of row.querySelectorAll('.sl-slash')) slash.remove();
    }
    if (maxHeight/2/(2*layer.offsetHeight) > maxWidth/layer.offsetWidth) {
      maxHeight /= 2;
      fitRows(rows,maxWidth);
    }
  }
  for (const {spans} of rows) for (const s of spans) {
    s.left = s.el.offsetLeft;
    s.right = s.left+s.el.offsetWidth;
  }
  const natural = layer.offsetWidth, width = Math.max(natural,maxWidth);
  let extent = natural;
  for (const {row,spans} of rows) {
    extent = Math.max(extent,
      annotate(row,top,spans,`500 ${o.topSize}px/1.2 ${o.topFont}`,true,open,width),
      annotate(row,below,spans,`500 ${o.belowSize}px/1.2 ${o.belowFont}`,false,open,width));
    if (!row.querySelector('.sl-note')) row.style.paddingBlock = '3px';
  }
  if (extent > natural) layer.style.minWidth = extent+'px';
  const scale = Math.min(1,maxWidth/natural,maxHeight/layer.offsetHeight);
  layer.style.zoom = scale;
  if (kept) again(layer,kept)?.focus({preventScroll:true});
  root.querySelector('.sl-lookup')?.refresh(store);
  return layer;
}
