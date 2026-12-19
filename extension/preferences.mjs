export const levels = [
  ['초급', 300, 'letter'], ['중급', 1000, 'coffee'], ['고급', 2000, 'shadow'], ['원어민', 2809, 'throne'],
];
export const appearance = {
  topFont: 'sans-serif', topSize: 15, topColor: '#8ed6ff',
  mainFont: 'Arial', mainSize: 32, mainColor: '#ffffff',
  belowFont: 'sans-serif', belowSize: 16, belowColor: '#ffda80',
  position: 'original', background: false,
};
export const groups = {
  '문장 구조': {verbs:'동사 덩어리', tense:'시제·문법 이름', feeling:'짧은 느낌', roles:'문장 뼈대', slash:'끊어 읽기 /', chunks:'구문 이름'},
  '묶음 밑줄': {phrasal:'구동사', pair:'짝꿍 표현', idiom:'관용구'},
  '뜻을 볼 품사': {noun:'명사', verb:'동사', adj:'형용사', adv:'부사', prep:'전치사', other:'그 외 품사'},
};
export const posNames = {...groups['뜻을 볼 품사'], phrase:'표현', prep_phrase:'전치사구'};
const defaults = {...appearance, auto:true, extraMeanings:false, count:2, posName:false, pauseOnLookup:false,
  ...Object.fromEntries(Object.values(groups).flatMap(g => Object.keys(g).map(k => [k, !['prep','other','pair','idiom'].includes(k)])))};

export function settings(store) {
  const level = store.level ?? 1;
  const options = {...defaults, threshold:levels[level][1], level};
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

export const rules = {show:'항상 뜻 보기', '':'단계 따르기', hide:'뜻 숨기기'};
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
  const header = anki ? '#separator:tab\n#html:false\n#columns:단어\t짧은 뜻\t자막 문장\t작품 이름\n' : '\ufeff단어,짧은 뜻,자막 문장,작품 이름\r\n';
  return header + rows.map(({word, meaning, sentence, title}) =>
    [word,meaning,sentence,title].map(field).join(anki ? '\t' : ',')).join('\r\n');
}
