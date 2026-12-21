import {preferencesText as copy} from './locale.mjs';

export const levels = [[300,'letter'], [1000,'coffee'], [2000,'shadow'], [2809,'throne']];
export const appearance = {
  topFont: 'sans-serif', topSize: 15, topColor: '#8ed6ff',
  mainFont: 'Arial', mainSize: 32, mainColor: '#ffffff',
  belowFont: 'sans-serif', belowSize: 16, belowColor: '#ffda80',
  position: 'original', background: false,
};
export const groups = {
  grammar: ['verbs','tense','feeling','roles','slash','chunks'],
  underlines: ['phrasal','pair','idiom'],
  partsOfSpeech: ['noun','verb','adj','adv','prep','other'],
};
export const posNames = Object.fromEntries([...groups.partsOfSpeech,'phrase','prep_phrase'].map(pos => [pos,copy.fields[pos]]));
const defaults = {...appearance, auto:true, extraMeanings:false, count:2, posName:false, pauseOnLookup:false,
  ...Object.fromEntries(Object.values(groups).flat().map(k => [k, !['prep','other','pair','idiom'].includes(k)]))};

export function settings(store) {
  const level = store.level ?? 1;
  const options = {...defaults, threshold:levels[level][0], level};
  for (const key in defaults) options[key] = store['option:'+key] ?? defaults[key];
  // A custom grammar colour applies to the entire top row.
  options.verbColor = store['option:topColor'] ?? '#ffaac1';
  return options;
}

export function showMeaning(item, rank, options, rule) {
  if (!options.auto) return false;
  if (rule) return rule === 'show';
  if (item.family) return options[item.family];
  return (rank ?? Infinity) > options.threshold && options[item.pos in posNames ? item.pos : 'other'];
}

export const rules = copy.rules;
export const setRule = (word, rule) => rule ? chrome.storage.local.set({['rule:'+word]:rule}) : chrome.storage.local.remove('rule:'+word);
export function toggle(store, item, cue, count) {
  const key = 'saved:'+item.word;
  if (store[key]) return chrome.storage.local.remove(key);
  const row = {word:item.word, meaning:item.senses.slice(0,count).join(' · '), sentence:cue.text, title:cue.title || ''};
  return chrome.storage.local.set({[key]:row});
}

export function serialize(rows, anki) {
  const field = value => {
    if (!anki && /^\s*(?:[=+@]|-(?!\s))/.test(value)) value = "'" + value;
    return '"' + value.replaceAll('"', '""') + '"';
  };
  // Anki's text importer accepts quoted tabs and multiline fields, with HTML disabled.
  const header = anki ? '#separator:tab\n#html:false\n#columns:'+copy.columns.join('\t')+'\n' :
    '\ufeff'+copy.columns.map(value => /[",\r\n]/.test(value) ? field(value) : value).join(',')+'\r\n';
  return header + rows.map(({word, meaning, sentence, title}) =>
    [word,meaning,sentence,title].map(field).join(anki ? '\t' : ',')).join('\r\n');
}
