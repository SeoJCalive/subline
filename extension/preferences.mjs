import {preferencesText as korean} from './locales/ko.mjs';

// How many meanings to show, from every one to none: the stored value, how many of the most common words
// to leave out, and the easiest word left. The four levels keep the numbers they have always been stored under.
export const everyday = 1000;
export const levels = [['all',0,'book'], [0,300,'letter'], [1,everyday,'coffee'], [2,2000,'shadow'], [3,2809,'throne'], ['none',Infinity]];
// Two switches used to answer the same question. This is what they showed, whatever the level.
export const formerLevel = store => store['option:auto'] === false ? 'none' : store['option:extraMeanings'] ? 'all' : undefined;
export const appearance = {
  topFont: 'sans-serif', topSize: 15, topColor: '#8ed6ff', verbColor: '#ffaac1',
  mainFont: 'Arial', mainSize: 32, mainColor: '#ffffff',
  belowFont: 'sans-serif', belowSize: 16, belowColor: '#ffda80',
  position: 'original', background: false,
};
export const groups = {
  grammar: ['tense','feeling','verbs','roles','slash','chunks','lines','brackets'],
  underlines: ['phrasal','pair','idiom'],
  partsOfSpeech: ['noun','verb','adj','adv','prep','other'],
};
const parts = new Set([...groups.partsOfSpeech,'phrase','prep_phrase']);
const defaults = {...appearance, count:2, posName:false, pauseOnLookup:false, theme:'auto', secondName:'above',
  ...Object.fromEntries(Object.values(groups).flat().map(k => [k, !['prep','other','lines','brackets'].includes(k)]))};

export function settings(store) {
  const [level,threshold] = levels.find(([key]) => key === (store.level ?? 1));
  const options = {...defaults, threshold, level};
  for (const key in defaults) options[key] = store['option:'+key] ?? defaults[key];
  // Legacy profiles saved a single colour for both marks. New edits store the pair.
  if (store['option:verbColor'] == null) options.verbColor = store['option:topColor'] ?? defaults.verbColor;
  for (const key of ['topFont','belowFont']) if (options[key] === 'Arial') options[key] = defaults[key];
  // The meaning of a tense stands beside its name. The stored choice waits until the name is back.
  options.feeling &&= options.tense;
  return options;
}

export function showMeaning(item, rank, options, rule) {
  if (rule) return rule === 'show';
  if (options.level === 'none') return false;
  if (item.family) return options[item.family];
  // Nearly all of these are among the most common words, so a level would hide the whole group.
  if (item.pos === 'other' || item.pos === 'prep') return options[item.pos] && item.senses.length > 0;
  return (rank ?? Infinity) > options.threshold && options[parts.has(item.pos) ? item.pos : 'other'];
}

// What this view took out. Adding a word back in the same place restores its original row.
const removed = new Map();
// Once the lists no longer show what was taken out, adding a word is a new start.
export const forget = () => removed.clear();
// The player can name the title after a word was saved. Its cue reads the name as it is now.
const sources = new Map();
export function setRule(store, word, rule) {
  const key = 'rule:'+word, added = 'ruleAdded:'+word;
  if (!rule) {
    if (store[added]) removed.set(added,store[added]);
    return chrome.storage.local.remove([key,added]);
  }
  const changes = {[key]:rule};
  if (!store[key]) changes[added] = removed.get(added) ?? Date.now();
  return chrome.storage.local.set(changes);
}

export const separator = ' · ';
// The sense read from a sentence comes first, then everything else the dictionary lists for the word.
export const complete = (senses, word, sensesOf) => [...new Set([...senses,...sensesOf(word)])];
// Without a sentence, a list passes only its language and dictionary for the cue.
export function setSaved(store, item, cue, saved) {
  const key = 'saved:'+item.word, place = [key,cue.title,cue.text].join('\n');
  if (!saved) {
    if (store[key]) removed.set(place,store[key]);
    return chrome.storage.local.remove(key);
  }
  let row = removed.get(place);
  if (!row) {
    row = {word:item.word, meaning:complete(item.senses,item.word,cue.sensesOf).join(separator), language:cue.language,
      sentence:cue.text || '', title:cue.title || '', addedAt:Date.now()};
    if (cue.text) sources.set(key,cue);
  } else if (!row.title && row.sentence) {
    const source = row.sentence === cue.text ? cue : sources.get(key);
    row = {...row,title:source?.title || ''};
  }
  return chrome.storage.local.set({[key]:row});
}

// 'new' and 'old' put rows without a timestamp last; ties and 'word' sort alphabetically.
export function sortRows(rows, order) {
  return rows.toSorted((a,b) => {
    if (order !== 'word') {
      if (a.addedAt == null && b.addedAt != null) return 1;
      if (b.addedAt == null && a.addedAt != null) return -1;
      const diff = a.addedAt - b.addedAt;
      if (diff) return order === 'old' ? diff : -diff;
    }
    return a.word.localeCompare(b.word,'en');
  });
}
export function serialize(rows, anki, {columns} = korean) {
  const field = value => {
    // Excel takes these for a formula, "- Are you there?" too, and shows an error in place of the line.
    if (!anki && /^\s*[=+@-]/.test(value)) value = "'" + value;
    return '"' + value.replaceAll('"', '""') + '"';
  };
  // Anki's text importer accepts quoted tabs and multiline fields, with HTML disabled. A `#columns:` line would
  // make it match those names against the note's fields and send the unmatched column to the tags.
  const header = anki ? '#separator:tab\n#html:false\n' :
    '\ufeff'+columns.map(value => /[",\r\n]/.test(value) ? field(value) : value).join(',')+'\r\n';
  return header + rows.map(({word, meaning, sentence, title}) => {
    if (anki) return field(word)+'\t'+field([meaning,sentence,title].filter(Boolean).join('\n'));
    return [word,meaning,sentence,title].map(field).join(',');
  }).join('\r\n');
}
