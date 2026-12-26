import {complete, separator, settings, setRule, setSaved} from './preferences.mjs';
import {automatic, lexemes, marked, resolve} from './meanings.mjs';
import {format} from './locale.mjs';

const intersects = ([a,b], [x,y]) => a < y && x < b;
const overlaps = (a,b) => a.ranges.some(r => b.ranges.some(s => intersects(r,s)));
// The words with a meaning below a subtitle under these settings.
export const glossed = (cue, options, store) => [...automatic(resolve(cue.words,options,store),cue.ranks,options,store)];

export function grammar(cue, o, {labels, formSeparator}) {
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
    // To go in I'd like to go is what the verb wants. It is named for what it is there, and not for the verb it holds.
    const taken = chunk.label === 'verb' && o.roles && items.find(i => i.kind === 'role' && String(i.ranges) === String(chunk.ranges));
    const name = taken ? labels[taken.label] : chunk.label === 'verb' ? (o.verbs ? labels.verb : '')
      : role ? (o.roles ? labels[role.label] : '') : o.chunks ? labels[chunk.label] : '';
    const parts = [name], named = !taken && form && chunk.label === 'verb';
    if (named && o.tense) parts.push(formName(form.label));
    const choices = [];
    while (parts.length) {
      const label = parts.filter(Boolean).join(' · ');
      if (label) choices.push(label);
      if (parts.length === 2 && name === labels.verb && o.tense) parts.shift();
      else parts.pop();
    }
    // That, the subject, is also a relative pronoun, and to go the object a to-infinitive: the second name says what kind of
    // word the first one names.
    const kind = o.secondName !== 'off' && (taken || role && o.roles && chunk.label !== 'verb') && items.find(i => i.kind === 'also' && overlaps(chunk,i));
    if (choices.length) notes.push({...chunk, choices, second:kind ? labels[kind.label] : '', meaning:named && o.feeling && form.meaning, color:chunk.label === 'verb' && !taken ? o.verbColor : o.topColor});
  }
  return notes;
}

function node(tag, text, cls) {
  const el = document.createElement(tag);
  if (text) el.textContent = text;
  if (cls) el.className = cls;
  return el;
}

// One line of a word's meanings. The rest opens below it, in the lookup and the lists alike.
// So does a line that is cut off.
export function readings(line, rest, cut = false) {
  const more = cut || rest.length > 0;
  const summary = node(more ? 'summary' : 'div','','reading-summary');
  summary.append(...line);
  if (!more) return summary;
  const details = node('details','','readings');
  details.append(summary);
  if (rest.length) details.append(node('div',rest.join(separator),'reading-rest'));
  return details;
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
    (box?.querySelector('.actions') || root).append(note);
    box?.refresh();
    box?.place();
    setTimeout(() => { note.remove(); box?.place(); },5000);
  }
}

// A redraw replaces every button. A word and its gloss keep their place in the subtitle, and a word that has
// become part of an expression is found in it.
function again(layer, el) {
  const at = Math.max(...Array.from(layer.querySelectorAll('[data-at]'),e => +e.dataset.at).filter(at => at <= el.dataset.at));
  return [...layer.querySelectorAll(`[data-at="${at}"]`)].at(el.matches('.below') ? -1 : 0);
}

// Two lines of meanings above the buttons, at the spacing of a low picture.
const lookupRoom = 180;
// A key held down repeats Enter, and each repeat would press the focused button or link again. Whatever takes
// focus from a press, a held Enter acts once. Text fields keep typing, and the player's own keys on Netflix are left alone.
addEventListener('keydown',e => {
  if (e.key !== 'Enter' || !e.repeat || e.target.localName === 'textarea' || e.target.isContentEditable) return;
  if (e.target.localName !== 'subline-view' && location.protocol !== 'chrome-extension:') return;
  e.preventDefault();
  e.stopImmediatePropagation();
},true);

// Chrome closes the list of a select as soon as focus leaves it, and the player takes focus whenever its controls hide.
// This list stays until the reader chooses or leaves, and hears the keys wherever the focus is. The select keeps the
// name, the value and what cannot be chosen. `settle` makes room for the list and tells whether it opens upwards.
let picking;
const picked = () => picking?.list.isConnected && picking;
function pick(select, settle) {
  const list = node('ul','','sl-rules');
  list.popover = 'manual';
  list.setAttribute('role','listbox');
  list.setAttribute('aria-label',select.getAttribute('aria-label') || select.labels[0].textContent);
  const close = (row, pressed) => {
    picking = null;
    select.focus({preventScroll:true});
    list.remove();
    // What was pressed must not move before the press ends.
    if (pressed) addEventListener('pointerup',() => setTimeout(() => settle?.()),{once:true,capture:true});
    else settle?.();
    if (!row || row.option.selected) return;
    row.option.selected = true;
    select.dispatchEvent(new Event('change',{bubbles:true}));
  };
  const state = {select,list,close,rows:[]};
  for (const option of select.options) {
    // The name of the whole select is not a choice.
    if (option.hidden) continue;
    const row = node('li',option.text);
    row.option = option;
    row.setAttribute('role','option');
    row.setAttribute('aria-selected',option.selected);
    if (option.disabled) row.setAttribute('aria-disabled',true);
    else {
      row.tabIndex = -1;
      // The mark stays where the next key acts, even while an ad has the focus.
      row.onfocus = () => {
        state.row?.classList.remove('on');
        row.classList.add('on');
        state.row = row;
        row.scrollIntoView({block:'nearest'});
      };
      row.onpointermove = () => row.focus({preventScroll:true});
      row.onclick = () => close(row);
      state.rows.push(row);
    }
    list.append(row);
  }
  list.onwheel = e => { if (list.scrollHeight <= list.clientHeight) e.preventDefault(); };
  list.style.minWidth = select.offsetWidth+'px';
  list.style.fontSize = getComputedStyle(select).fontSize;
  select.before(list);
  list.showPopover();
  const up = settle?.(list);
  select.scrollIntoView({block:'nearest'});
  const from = select.getBoundingClientRect(), {offsetWidth:width, offsetHeight:height} = list;
  const y = up ?? from.bottom+height+8 > innerHeight ? from.top-height-4 : from.bottom+4;
  const top = Math.max(4,Math.min(y,innerHeight-height-4));
  list.style.top = top+'px';
  // On a low picture it stands beside the select instead of over it.
  list.style.left = Math.max(4,Math.min(top === y ? from.left : from.right+4,innerWidth-width-4))+'px';
  picking = state;
  (state.rows.find(row => row.option.selected) || state.rows[0]).focus({preventScroll:true});
}
// Only a choice from the list changes the value. A closed select in Chrome would change it on every arrow and letter.
export function listPicker(select, settle) {
  select.onmousedown = e => {
    if (e.button) return;
    e.preventDefault();
    if (picked()?.select === select) picking.close();
    else pick(select,settle);
  };
  select.onkeydown = e => {
    if (e.ctrlKey || e.metaKey || e.isComposing) return;
    const opens = e.altKey ? /^Arrow(Up|Down)$/.test(e.key) : /^( |Enter|F4)$/.test(e.key);
    if (opens || !e.altKey && (/^(Arrow|Home|End|Page)/.test(e.key) || e.key.length === 1)) e.preventDefault();
    if (opens) pick(select,settle);
  };
  return select;
}
addEventListener('keydown',e => {
  if (!picked() || e.ctrlKey || e.metaKey || e.isComposing) return;
  e.stopImmediatePropagation();
  const {rows,row,close} = picking, {key} = e, at = rows.indexOf(row), last = rows.length-1;
  // The browser goes on from the select, as it does from a list of its own.
  if (key === 'Tab') return close(row);
  const to = {ArrowUp:Math.max(0,at-1),ArrowDown:Math.min(last,at+1),Home:0,PageUp:0,End:last,PageDown:last}[key];
  if (to === undefined && !/^(Enter| |Escape)$/.test(key)) return;
  e.preventDefault();
  if (key === 'Escape' || e.altKey) close();
  else if (to !== undefined) rows[to].focus({preventScroll:true});
  else if (!e.repeat) close(row);
},true);
for (const type of ['pointerdown','wheel']) addEventListener(type,e => {
  if (!picked()) return;
  const {select,list,close} = picking, target = select.getRootNode().elementFromPoint(e.clientX,e.clientY);
  if (target !== select && !list.contains(target)) close(null,type === 'pointerdown');
},true);
addEventListener('resize',() => picked()?.close());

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
  const opener = root.getRootNode().activeElement, keyboard = box.keyboard = opener?.matches(':focus-visible');
  close.onclick = e => {
    box.remove();
    const layer = root.querySelector('.sl-layer');
    // Return a keyboard user to the place they opened it from. After a click, keys belong to the player.
    let target;
    if (keyboard && !e.detail) {
      target = opener.isConnected && !opener.disabled ? opener : layer?.text === cue.text && again(layer,anchor);
    }
    target ||= root.host?.parentElement?.closest('[tabindex]');
    if (!target && layer) {
      target = layer;
      target.tabIndex = -1;
    }
    // Between subtitles nothing else is left to focus. On the host, a tabindex would skip every later word.
    if (target) target.focus({preventScroll:true});
  };
  box.onkeydown = e => e.stopPropagation();
  box.onclick = e => e.stopPropagation();
  let up;
  // Between the meaning and the buttons the list covers neither those nor the subtitle, if the lookup can grow by it.
  const select = listPicker(node('select'),list => {
    controls.style.marginTop = list && up ? list.offsetHeight+14+'px' : '';
    box.place();
    if (list && box.scrollHeight > box.clientHeight) {
      controls.style.marginTop = '';
      box.place();
    }
    return up;
  });
  select.setAttribute('aria-label',copy.rule);
  for (const [key,value] of Object.entries(rules)) select.add(new Option(value,key));
  select.onchange = () => apply(root,() => actions.setRule(store,item.word,select.value),settingsText.saveError);
  // The word and the expression told with it are saved alike.
  const saves = [item,item.also].filter(Boolean).map(target => {
    const button = node('button','','save');
    button.refresh = () => {
      const saved = !!store['saved:'+target.word], action = saved ? copy.unsave : copy.save;
      button.textContent = saved ? '−' : '+';
      button.title = item.also ? format(settingsText.actionAria,{word:cue.spell(target.word),action}) : action;
      button.setAttribute('aria-label',button.title);
      button.onclick = e => {
        // The second half of a double click would undo the first.
        if (e.detail < 2) apply(root,() => actions.setSaved(store,target,cue,!saved),
          saved ? settingsText.removeError : settingsText.saveError);
      };
    };
    return button;
  });
  const reason = node('small');
  const promised = item.senses.length > 0;
  select.querySelector('[value=show]').disabled = !promised && !cue.unavailable;
  box.refresh = (data = store) => {
    store = data;
    select.value = store['rule:'+item.word] || '';
    const options = settings(store);
    const field = item.family || item.pos, none = options.level === 'none';
    // Name a setting only if changing it alone puts the meaning below this word.
    const change = none ? {level:'all',threshold:0} : options[field] === false && {[field]:true};
    const helps = promised && !select.value && change &&
      glossed(cue,{...options,...change},store).some(w => w.word === item.word && overlaps(w,item));
    reason.textContent = !helps ? '' : none ? settingsText.allOff : format(settingsText.fieldOff,{field:fields[field]});
    for (const button of saves) button.refresh();
  };
  box.refresh();
  // Show what saving keeps: the reading of this sentence, then every other sense. The part of speech stands with
  // the senses it is true of.
  const all = complete(item.senses,item.word,cue.sensesOf), own = promised ? item.senses : all;
  const message = cue.unavailable ? copy.unavailable : own.join(separator) || copy.missing;
  const part = !item.mixed && promised && fields[item.pos];
  const meaning = readings([...part ? [node('span',part,'pos'),' '] : [],message],all.slice(own.length));
  meaning.ontoggle = () => box.place();
  meaning.classList.add('meaning');
  const controls = node('div','','actions');
  controls.append(select,saves[0],reason);
  box.append(close,node('strong',cue.spell(item.word)));
  if (actions.note) box.append(node('span',actions.note,'practice'));
  box.append(meaning);
  if (item.also) {
    const phrase = node('div','','also'), told = node('p');
    told.append(node('b',cue.spell(item.also.word)),' '+item.also.senses.join(separator));
    phrase.append(told,saves[1]);
    box.append(phrase);
  }
  box.append(controls);
  root.append(box);
  // Over a video, menus outside the player would cover it. The top layer stands above them all.
  if (root.host) {
    box.popover = 'manual';
    box.showPopover();
  }
  let center = .5, top = 1, bottom = 1;
  box.place = () => {
    // Another subtitle must not move the list away from the pointer.
    if (box.contains(picked()?.list)) return;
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
    // On a low picture two meanings and the buttons matter more than the share of it they cover. The name and the
    // first line of meanings come before even the subtitle.
    const first = meaning.offsetTop+parseFloat(getComputedStyle(meaning).lineHeight);
    const least = first+parseFloat(getComputedStyle(box).paddingBottom)+2*box.clientTop;
    box.style.maxHeight = Math.max(least,Math.min(Math.max(innerHeight*.42,lookupRoom),Math.max(above,below)))+'px';
    box.style.left = Math.max(4, Math.min(center*innerWidth-box.offsetWidth/2, innerWidth-box.offsetWidth-4))+'px';
    up = above >= box.offsetHeight || above >= below;
    const y = up ? above+4-box.offsetHeight : innerHeight-below-4;
    box.style.top = Math.max(4,Math.min(y,innerHeight-box.offsetHeight-4))+'px';
    // Where the buttons would stand in front of its letters, 2px short of the line, they scroll with the rest.
    controls.classList.toggle('last',first-2 > box.clientHeight-controls.offsetHeight);
    box.onscroll();
  };
  box.onscroll = () => controls.classList.toggle('more',box.scrollHeight-box.scrollTop-box.clientHeight > 1);
  box.place();
  // Over a video, whoever opened it with the mouse keeps the keys on the player.
  if (keyboard || !root.host) close.focus({preventScroll:true});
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

// A word with two names (that, the subject and relative pronoun) shows the second one smaller and fainter. Beside the first
// it stands in the same label. Above, it is a cap that costs the row the height of one more line.
const secondRatio = .78;

function annotate(row, notes, spans, {family,size:full,grow,scale,second:mode}, above, open, width) {
  const slots = [], tag = above ? 'span' : 'button', cls = 'sl-note '+(above ? 'above' : 'below');
  const margin = (width-row.offsetWidth)/2;
  // Canvas text can be narrower than the same label in the page.
  const ruler = node(tag,'',cls), font = `500 ${full*grow}px/1.2 ${family}`;
  ruler.style.font = font;
  row.append(ruler);
  // The second name is no larger than the first, and no smaller than a reader can make out on the screen.
  const small = Math.min(full*grow,Math.max(full*grow*secondRatio,legible/scale));
  const named = second => {
    const el = node('span',second,'sl-second '+(mode === 'above' ? 'cap' : 'side'));
    el.style.fontSize = small+'px';
    return el;
  };
  const size = (label, second = '') => {
    ruler.textContent = label;
    let cap = 0;
    if (second) {
      const name = named(second);
      ruler.append(name);
      if (mode === 'above') cap = name.getBoundingClientRect().width;
    }
    return Math.ceil(Math.max(ruler.getBoundingClientRect().width,cap))+8;
  };
  let room = width;
  for (const item of notes) {
    const parts = spans.filter(s => item.ranges.some(r => intersects(r,s.range)));
    const second = item.settled ? item.second : '';
    const first = parts[0], label = item.choices.at(-1), w = size(label,second);
    const center = margin+(first.left+parts.at(-1).right)/2;
    slots.push({item,first,center,label,second,width:w,reach:(parts.at(-1).right-first.left)/2});
    room -= w;
  }
  // Larger notes on a small picture must not cost any of them.
  if (room < 0 && grow > 1) {
    ruler.remove();
    return annotate(row,notes,spans,{family,size:full,grow:1,scale,second:mode},above,open,width);
  }
  slots.sort((a,b) => a.center-b.center || a.item.ranges[0][0]-b.item.ranges[0][0]);
  // Reserve a reading for every target before spending space on longer forms.
  // Only a row too dense even for those can lose a note.
  while (room < 0) {
    let drop = slots.findLastIndex(s => !s.item.family && s.item.label !== 'verb');
    if (drop < 0) drop = slots.length-1;
    room += slots.splice(drop,1)[0].width;
  }
  const expand = (s, label, second = s.second) => {
    const min = s.width;
    s.width = size(label,second);
    if (s.width-min <= room) {
      pack(slots,room+min-s.width);
      if (slots.every(n => Math.abs(n.x-n.center) <= n.width/2+n.reach)) {
        room -= s.width-min;
        s.label = label;
        s.second = second;
        return true;
      }
    }
    s.width = min;
  };
  for (const s of slots) for (const label of s.item.choices) if (label === s.label || expand(s,label)) break;
  // Only room that every first name leaves is spent on a second one.
  for (const s of slots) if (s.item.second && !s.item.settled && mode !== 'off') expand(s,s.label,s.item.second);
  // The meaning of a tense takes only the room that every name in the row leaves.
  for (const s of slots) if (s.item.meaning && s.label === s.item.choices[0]) expand(s,s.label+' · '+s.item.meaning);
  ruler.remove();
  pack(slots,room);
  let extent = 0;
  for (const {item,first,label,second,x,width:w} of slots) {
    const el = node(tag,label,cls);
    Object.assign(el.style,{font,color:item.color,left:(x-margin)+'px'});
    if (second) el.append(named(second));
    if (above) el.ranges = item.ranges;
    else {
      // A phrase gloss can cover several independently clickable words.
      if (first.item.word === item.word) el.wordButton = first.el;
      el.dataset.at = first.range[0];
      el.onclick = e => { e.stopPropagation(); open(el,item); };
    }
    row.append(el);
    item.width = w;
    item.choices = [label];
    item.meaning = '';
    item.second = second;
    item.settled = true;
    extent = Math.max(extent,2*Math.abs(x-width/2)+w);
  }
  if (above) row.style.setProperty('--cap',mode === 'above' && slots.some(s => s.second) ? Math.ceil(small*1.2)+'px' : '0px');
  return extent;
}

// Below this many pixels the strokes of Korean run together.
export const legible = 10;
const rowPadding = 24;

// English keeps its size first. The notes give way down to a legible size, and only then
// does everything shrink. `lines` holds one [above, below, cap] triple per row, telling which notes it has, and whether a
// second name stands above the first.
function fit(lines, widest, maxWidth, maxHeight, narrow, {mainSize,topSize,belowSize}) {
  let english = 0, notes = 0;
  for (const [above,below,cap] of lines) {
    english += mainSize*1.15+(above ? 2 : 3)+3;
    notes += (above ? topSize*1.2 : 0)+(below ? belowSize*1.2 : 0)+(cap ? topSize*1.2*Math.min(1,Math.max(secondRatio,legible/topSize)) : 0);
  }
  const width = maxWidth/widest, whole = Math.min(1,width,maxHeight/(english+notes));
  if (!narrow || !notes) return {scale:whole,grow:1};
  const least = Math.min(1,legible/Math.min(topSize,belowSize));
  const scale = Math.min(1,width,(maxHeight-notes*Math.min(whole,least))/english);
  return {scale,grow:Math.min(Math.max(scale,least),(maxHeight-english*scale)/notes)/scale};
}

// Ways to lay a line out on up to three rows: the narrowest for each number of rows and broken phrases.
function layouts({row,spans}, edges, maxWidth) {
  const total = row.offsetWidth, best = new Map(), cuts = [], range = document.createRange();
  const add = (...at) => {
    let from = 0, widest = 0, broken = 0;
    for (const {end,next,cost} of [...at,{end:total,cost:0}]) {
      widest = Math.max(widest,Math.ceil(end-from));
      broken += cost;
      from = next;
    }
    const key = at.length+':'+broken;
    if (!(best.get(key)?.widest <= widest)) best.set(key,{at:at.map(c => c.index),widest,broken});
  };
  add();
  const {left} = row.getBoundingClientRect();
  if (total > maxWidth) for (const [index,{el,range:[start]}] of spans.entries()) {
    if (!index) continue;
    const before = el.previousSibling, slash = before.className === 'sl-slash';
    const text = slash ? before.firstChild : before, gap = text.textContent;
    if (!slash && !/\s$/.test(gap)) continue;
    // The space at the cut is not drawn. A slash ends the row before it.
    range.setStart(text,gap.trimEnd().length);
    range.setEnd(text,gap.length);
    // Without a parsed boundary, at least keep an article or preposition with what follows it.
    const cost = edges.has(start) || /\p{P}/u.test(gap) ? 0 : /^(?:prep|other)$/.test(spans[index-1].item.pos) ? 2 : 1;
    const cut = {index,cost,end:range.getBoundingClientRect().left-left+rowPadding/2,next:el.offsetLeft-rowPadding/2};
    add(cut);
    for (const first of cuts) add(first,cut);
    cuts.push(cut);
  }
  return [...best.values()];
}

// Names and meanings that are already chosen need their room too.
const roomFor = own => Math.max(0,...own.flat().map(notes => notes.reduce((n,{width=0}) => n+width,0)));

// Another row, or a broken phrase, must each make the English larger by about one step of the size
// setting (44 to 48px), the least a reader sees. Wrapped rows may cover half the picture. Move existing
// nodes: a word keeps its click target, and the halves are not analysed as separate sentences.
const visibleGain = 1.1;
function wrap(rows, edges, share, maxWidth, maxHeight, o, {wrapped = maxHeight/2, gain = visibleGain, narrow = true} = {}) {
  const crowded = roomFor(share(rows.map(row => row.spans))) > maxWidth;
  const plans = rows.reduce((plans,row) => {
    const own = layouts(row,edges,crowded ? 0 : maxWidth);
    return plans.flatMap(plan => own.map(layout => [...plan,layout]));
  },[[]]).map(plan => {
    const own = share(plan.flatMap(({at},i) => [0,...at].map((from,n) => rows[i].spans.slice(from,at[n]))));
    const {scale} = fit(lanes(own,o),Math.max(roomFor(own),...plan.map(l => l.widest)),maxWidth,
      own.length > rows.length ? wrapped : maxHeight,narrow,o);
    // Both lines of a dialogue have to break before either grows. That counts as one more row.
    return {plan,worth:scale/gain**plan.reduce((n,l) => n+l.broken,Math.max(...plan.map(l => l.at.length)))};
  });
  const {plan} = plans.reduce((a,b) => b.worth > a.worth ? b : a);
  for (let i=rows.length-1; i>=0; i--) for (const cut of plan[i].at.toReversed()) {
    const {row,spans} = rows[i], next = row.cloneNode(false), tail = spans.splice(cut);
    const gap = tail[0].el.previousSibling;
    if (gap.className === 'sl-slash') gap.style.margin = 0;
    else gap.textContent = gap.textContent.trimEnd();
    while (gap.nextSibling) next.append(gap.nextSibling);
    row.after(next);
    rows.splice(i+1,0,{row:next,spans:tail});
  }
}

// Enable each kind independently for the two marks.
const lineKinds = ['relative','infinitive','preposition'];
const bracketKinds = ['relative','infinitive','preposition','clause'];

// A link runs between the names of its two words, level with them, and rises over a name in between. Between two rows it
// joins the name in the lower one and the word above. Heights count from the top of a row until it makes room for them.
function linkNames(layer, rows, links, o, room, draw) {
  const gap = 5, order = rows.map(r => r.row);
  const box = el => {
    const cap = el.querySelector('.cap'), half = el.offsetWidth/2;
    return {ranges:el.ranges, x:el.parentNode.offsetLeft+el.offsetLeft, half, wide:Math.max(half,(cap?.offsetWidth ?? 0)/2),
      y:el.offsetTop+el.offsetHeight/2+2, top:el.offsetTop-(cap?.offsetHeight ?? 0)};
  };
  const names = new Map(order.map(row => [row,[...row.querySelectorAll('.above')].map(box)]));
  const between = (row,p,q) => names.get(row).filter(n => n.x+n.wide > Math.min(p,q) && n.x-n.wide < Math.max(p,q));
  // I'm has two names: a phrase begins at the first and leans on the last.
  const named = (row,word,at) => names.get(row).filter(n => n.ranges.some(r => intersects(r,word))).at(at);
  const beside = (n,side) => ({x:n.x+side*(n.half+gap),y:n.y});
  // Where a link leaves or reaches a word to rise: next to its name, above the name in a dense row, or right above a
  // word without one.
  const foot = ({row,span,name},side) => {
    if (name) {
      const x = name.x+side*(name.wide+gap);
      return between(row,x,x+side*gap).some(n => n !== name) ? {x:name.x,y:name.top-1} : {x,y:name.y};
    }
    // Links into a word and out of it stay apart.
    const x = row.offsetLeft+(span.left+span.right)/2+side*o.mainSize*.2;
    const over = between(row,x,x);
    return {x,y:over.length ? Math.min(...over.map(n => n.top))-1 : parseFloat(row.style.getPropertyValue('--top'))};
  };
  // The underside of a word, or of the meaning that stands there.
  const under = ({row,span:{left,right,el}},side) => {
    const x = row.offsetLeft+(left+right)/2+side*Math.min((right-left)/4,o.mainSize*.2);
    const glosses = [...row.querySelectorAll('.below')].filter(n => Math.abs(row.offsetLeft+n.offsetLeft-x) < n.offsetWidth/2+gap);
    return {x,y:Math.max(el.offsetTop+el.offsetHeight,...glosses.map(n => n.offsetTop+n.offsetHeight))+2};
  };
  const arcs = [];
  const arc = (row,p,q,y,clear = 2) => {
    const it = {row,clear,from:Math.min(p,q),to:Math.max(p,q),top:Math.min(y-12,...between(row,p,q).map(n => n.top-8))};
    arcs.push(it);
    return it;
  };
  const plans = links.flatMap(([first,target,start,head]) => {
    const a = {row:first.el.parentNode,span:first}, b = {row:target.el.parentNode,span:target};
    a.name = named(a.row,start,0);
    b.name = named(b.row,head,-1);
    if (a.name === b.name) a.name = b.name = undefined;
    if (a.row === b.row) {
      const side = Math.sign(target.left-first.left);
      if (a.name && b.name) {
        const from = beside(a.name,side), to = beside(b.name,-side);
        if ((to.x-from.x)*side >= 14 && !between(a.row,from.x,to.x).some(n => n !== a.name && n !== b.name)) return {from,to,a,b};
      }
      const from = foot(a,side), to = foot(b,-side);
      return {from,to,a,b,over:arc(a.row,from.x,to.x,Math.min(from.y,to.y))};
    }
    // It runs over the names of the lower row. Past a row in between it would cut through the English.
    const [high,low] = order.indexOf(a.row) < order.indexOf(b.row) ? [a,b] : [b,a];
    if (order.indexOf(low.row)-order.indexOf(high.row) > 1) return [];
    const middle = ({row,span}) => row.offsetLeft+(span.left+span.right)/2, side = Math.sign(middle(high)-middle(low)) || 1;
    const lower = foot(low,side), upper = under(high,-side);
    const over = arc(low.row,lower.x,upper.x,lower.y,Math.max(2,upper.y+12-high.row.offsetHeight));
    return {from:a === low ? lower : upper,to:a === low ? upper : lower,a,b,over,level:low.row};
  });
  // A longer arc passes over the shorter ones that it meets.
  arcs.sort((p,q) => p.to-p.from-(q.to-q.from));
  for (const [i,it] of arcs.entries()) for (const inner of arcs.slice(0,i))
    if (inner.row === it.row && inner.from < it.to && inner.to > it.from) it.top = Math.min(it.top,inner.top-5);
  const risen = [...new Set(arcs.map(it => it.row))];
  const most = Math.max(0,(room-layer.offsetHeight)/risen.length);
  for (const row of risen) {
    const own = arcs.filter(it => it.row === row);
    const rise = Math.min(most,Math.max(0,...own.map(it => it.clear-it.top)));
    row.style.marginTop = rise+'px';
    for (const it of own) it.top = Math.max(it.top,it.clear-rise);
  }
  // The head of the arrow, pointing along (x,y).
  const head = (at,x,y) => {
    const l = Math.hypot(x,y)/6, [u,v] = [x/l,y/l];
    return `M${at.x-u*.8+v*.55} ${at.y-v*.8-u*.55}L${at.x} ${at.y}L${at.x-u*.8-v*.55} ${at.y-v*.8+u*.55}`;
  };
  for (const {from,to,a,b,over,level = a.row} of plans) {
    const p = {x:from.x,y:from.y+a.row.offsetTop}, q = {x:to.x,y:to.y+b.row.offsetTop};
    const mid = (p.x+q.x)/2, side = Math.sign(q.x-p.x);
    if (over) {
      const top = over.top+level.offsetTop, bend = side*Math.min(24,Math.abs(q.x-p.x)/4);
      draw(`M${p.x} ${p.y}C${p.x} ${p.y+(top-p.y)*.75} ${p.x+bend} ${top} ${mid} ${top}`+
        `C${q.x-bend} ${top} ${q.x} ${q.y+(top-q.y)*.75} ${q.x} ${q.y}`+head(q,0,q.y-top));
    } else {
      const bow = Math.min(16,8+Math.abs(q.x-p.x)*.08);
      draw(`M${p.x} ${p.y}Q${mid} ${p.y-bow} ${q.x} ${q.y}`+head(q,q.x-mid,bow));
    }
  }
}

// Measure only after wrapping. The marks are not text: they cost no English width,
// do not split a button and never receive a pointer event.
function markPhrases(layer, rows, cue, o, room) {
  const phrases = cue.phrases();
  if (!phrases.length) return;
  const words = [...cue.text.matchAll(/\S+/g)].map(m => [m.index,m.index+m[0].length]);
  const spans = rows.flatMap(r => r.spans);
  const links = [], brackets = [];
  for (const {kind,start,end,head} of phrases) {
    const first = spans.find(s => intersects(words[start-1],s.range));
    if (!first) continue;
    if (o.brackets && bracketKinds.includes(kind)) {
      const last = spans.findLast(s => intersects(words[end-1],s.range));
      if (last) brackets.push([first,-1,words[start-1][0]],[last,1,words[end-1][1]]);
    }
    if (o.lines && head && lineKinds.includes(kind)) {
      const target = spans.find(s => intersects(words[head-1],s.range));
      if (target && target !== first) links.push([first,target,words[start-1],words[head-1]]);
    }
  }
  if (!links.length && !brackets.length) return;
  const svg = tag => document.createElementNS('http://www.w3.org/2000/svg',tag);
  const marks = svg('svg');
  marks.setAttribute('class','sl-marks');
  marks.setAttribute('aria-hidden','true');
  const draw = (name,d) => {
    const path = svg('path');
    path.setAttribute('class',name);
    path.setAttribute('d',d);
    marks.append(path);
  };
  if (links.length) linkNames(layer,rows,links,o,room,d => draw('sl-link',d));
  const size = o.mainSize;
  // Include punctuation outside the button (Will!), but not the following space or slash.
  // A multiword expression can also put a boundary inside a single button.
  const edge = (s,side,at) => {
    const left = side < 0, index = at-s.range[left ? 0 : 1];
    const outside = side*index > 0;
    const text = outside ? (left ? s.el.previousSibling : s.el.nextSibling) : s.el.firstChild;
    if (!index || text?.nodeType !== Node.TEXT_NODE) return s.el.parentNode.offsetLeft+(left ? s.left : s.right);
    const range = document.createRange();
    const pos = index+(index < 0 ? text.length : 0);
    range.setStart(text,Math.max(0,Math.min(text.length,pos)));
    return range.getBoundingClientRect().left-layer.getBoundingClientRect().left;
  };
  // Two brackets closing together still fit in one space.
  const step = size*.09;
  for (const [s,side,at] of brackets) {
    const row = s.el.parentNode, key = side < 0 ? 'opens' : 'closes';
    const n = s[key] || 0;
    s[key] = n+1;
    const x = edge(s,side,at)+side*step*(1+n);
    const height = size*.8+n*3;
    const y = row.offsetTop+s.el.offsetTop+(s.el.offsetHeight-height)/2;
    draw('sl-bracket',`M${x-side*step} ${y} H${x} v${height} h${-side*step}`);
  }
  layer.append(marks);
}

const lanes = (own, {secondName}) => own.map(([above,below]) => [above.length > 0,below.length > 0,secondName === 'above' && above.some(n => n.second)]);
const liveActions = {setRule,setSaved};
// A video narrower than this drops the slashes of a line that does not fit and breaks it.
export const narrowVideo = 800;
// With a box, everything a video of the given size shows is made to fit the box, no larger than the scale of the box.
export function draw(root, cue, store, maxWidth, locale, actions = liveActions, maxHeight = innerHeight, box) {
  const {lookupText:copy, preferencesText:{fields}} = locale;
  const o = settings(store);
  root.host?.setAttribute('data-theme',o.theme);
  const layer = node('div','','sl-layer');
  layer.text = cue.text;
  // Space belongs to the player even on a focused word. Enter presses the word and must not play the video too.
  layer.onkeyup = e => { if (e.key === ' ') e.preventDefault(); };
  layer.onkeydown = e => { if (e.key === 'Enter') e.stopPropagation(); };
  if (o.position === 'up') layer.classList.add('sl-raised');
  if (o.background) layer.classList.add('sl-backdrop');
  const open = (el,item) => {
    lookup(root,el,item,cue,store,locale,actions);
    if (actions === liveActions && o.pauseOnLookup) document.querySelector('video')?.pause();
  };
  const top = grammar(cue,o,locale.grammarText), below = [];
  const words = resolve(cue.words,o,store);
  for (const item of automatic(words,cue.ranks,o,store)) {
    // The switches for parts of speech do not reach an expression, so it bears none of their names.
    const prefix = o.posName && !item.mixed ? (fields[item.family ? 'phrase' : item.pos] || copy.other)+' · ' : '';
    const choices = [];
    for (let n=Math.min(o.count,!item.open && item.focus || o.count); n>0; n--) {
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
    let cursor = 0;
    for (const match of line.matchAll(lexemes)) {
      const a = offset+match.index, range = [a,a+match[0].length];
      const gap = line.slice(cursor,match.index);
      // A slash can stand before the quotation mark that opens the word: said, / "I
      let edge = gap.length;
      while (edge && !breaks.has(a-gap.length+edge)) edge--;
      cursor = match.index+match[0].length;
      const item = words.find(w => w.ranges.some(r => intersects(r,range))) ||
        {word:match[0].toLowerCase(), senses:[], pos:'other'};
      // A contiguous expression is one target. Never include an intervening object or slash.
      const previous = spans.at(-1);
      const cut = breaks.has(a-gap.length+edge) && gap !== '-';
      if (previous?.item === item && !cut && /^(?:[\s'’]*|-)$/.test(gap)) {
        // One piece of text: the shadow of another would cut the underline.
        previous.el.textContent += gap+match[0];
        previous.range[1] = range[1];
        continue;
      }
      if (cut && spans.length) {
        row.append(gap.slice(0,edge),node('span','/','sl-slash'));
        if (edge < gap.length) row.append(gap.slice(edge));
      } else row.append(gap);
      const el = node('button',match[0],marked(item,store) && o[item.family] ? 'sl-group' : '');
      const saved = !!store['saved:'+item.word];
      el.title = format(copy.wordHint,{word:cue.spell(item.word), action:saved ? copy.unsave : copy.save, panel:copy.panel});
      el.setAttribute('aria-pressed',saved);
      el.dataset.at = a;
      el.item = item;
      el.onclick = e => {
        e.stopPropagation();
        if (e.shiftKey) open(el,item);
        else if (e.detail < 2) apply(root,() => actions.setSaved(store,item,cue,!saved),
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
  // Chrome sizes the popup to its page, even to a line that is not shrunk yet, and a new size draws the preview again.
  if (box) layer.style.position = 'fixed';
  root.append(layer);
  // A video reserves 12px on each edge.
  // The half-picture limit below chooses the English size, not the clearance between
  // a wrapped row's meanings and the links on the next row.
  const available = box?.height ?? maxHeight;
  const narrow = maxWidth < narrowVideo-rowPadding;
  for (const {spans} of rows) for (const s of spans) s.width = s.el.offsetWidth;
  const touches = (note,{range}) => note.ranges.some(r => intersects(r,range));
  // A phrase can span rows. Name it once, over its widest part. A meaning goes where it begins.
  const share = lines => {
    const own = lines.map(() => [[],[]]);
    for (const [i,notes] of [top,below].entries()) for (const note of notes) {
      const parts = lines.map(spans => spans.reduce((n,s) => n+(touches(note,s) ? s.width : 0),0));
      own[i ? parts.findIndex(Boolean) : parts.indexOf(Math.max(...parts) || null)]?.[i].push(note);
    }
    return own;
  };
  const lines = rows.length, edges = new Set(cue.items.filter(i => i.kind === 'boundary').map(i => i.ranges[0][0]));
  if (narrow) {
    for (const {row} of rows) {
      if (row.offsetWidth > maxWidth) for (const slash of row.querySelectorAll('.sl-slash')) slash.remove();
    }
    wrap(rows,edges,share,maxWidth,maxHeight,o);
    if (rows.length > lines) maxHeight /= 2;
  }
  let scale, natural, extent;
  const place = (maxWidth, maxHeight, small) => {
    for (const {spans} of rows) for (const s of spans) {
      s.left = s.el.offsetLeft;
      s.right = s.left+s.width;
    }
    const own = share(rows.map(row => row.spans));
    natural = layer.offsetWidth;
    extent = Math.max(natural,roomFor(own));
    // Rows keep room on both sides of the English, unless that room would cost its size.
    const used = lanes(own,o), spaced = used.map(([above,below,cap]) => above || below ? [true,true,cap] : [above,below,cap]);
    const [loose,tight] = [spaced,used].map(lines => ({lines,...fit(lines,extent,maxWidth,maxHeight,small,o)}));
    const fitted = (small || box) && tight.scale > loose.scale ? tight : loose, {lines,grow} = fitted;
    ({scale} = fitted);
    const width = Math.max(extent,maxWidth/scale);
    for (const [i,{row,spans}] of rows.entries()) {
      row.style.setProperty('--below', (lines[i][1] ? o.belowSize*1.2*grow+3 : 3)+'px');
      extent = Math.max(extent,
        annotate(row,own[i][0],spans,{family:o.topFont,size:o.topSize,grow,scale,second:o.secondName},true,open,width),
        annotate(row,own[i][1],spans,{family:o.belowFont,size:o.belowSize,grow,scale},false,open,width));
      // A cap stands in the room of the row above the first names, which are placed by now.
      row.style.setProperty('--top', (lines[i][0] ? o.topSize*1.2*grow+2 : 3)+parseFloat(row.style.getPropertyValue('--cap'))+'px');
    }
  };
  place(maxWidth,maxHeight,narrow);
  if (box) {
    // The slashes, names and meanings are chosen by now. Rows break before anything shrinks, and then all three
    // lines shrink alike, or a larger one would seem to make the others smaller. Rows that the video broke itself
    // stay as they are there while the box is nearly as wide.
    const {scale:most = 1} = box, width = box.width/most, height = box.height/most;
    for (const note of layer.querySelectorAll('.sl-note')) note.remove();
    wrap(rows,edges,share,width,height,o,{wrapped:height,gain:rows.length > lines ? visibleGain : 1.02,narrow:false});
    place(width,height,false);
    scale *= most;
    layer.style.position = '';
  }
  if (extent > natural) layer.style.minWidth = extent+'px';
  if (o.lines || o.brackets) markPhrases(layer,rows,cue,o,available/scale);
  layer.style.zoom = scale;
  if (kept) again(layer,kept)?.focus({preventScroll:true});
  root.querySelector('.sl-lookup')?.refresh(store);
  return layer;
}
