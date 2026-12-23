import {chooseLanguage, loadMeanings, readLanguages} from './locale.mjs';
import {currentName, headwordSenses, readings} from './meanings.mjs';
import {formerLevel, separator} from './preferences.mjs';

chrome.runtime.onInstalled.addListener(({reason}) => {
  if (reason === 'install') chrome.runtime.openOptionsPage();
  if (reason === 'update') carryOver();
});

// The settings ask the Netflix tabs for their status. Those report in themselves, for without the tabs permission
// every site looks the same here. Turning SubLine off clears the list, and pages left without a script report again.
const session = chrome.storage.session;
let writing = Promise.resolve();
const queue = run => { writing = writing.then(run).catch(() => {}); }; // The tab can be gone by then.
const list = async change => {
  const {netflix = []} = await session.get('netflix');
  await session.set({netflix:change(netflix)});
};
const forget = id => list(tabs => tabs.filter(tab => tab !== id));
chrome.tabs.onRemoved.addListener(id => queue(() => forget(id)));
// Chrome drops a tab's own badge colour with its document, and keeps it when only the address changes, as it does
// for the next episode. No badge text, so it never shows.
const colour = [1,2,3,255];
const mark = tabId => chrome.action.setBadgeBackgroundColor({tabId,color:colour});
const marked = async tabId => String(await chrome.action.getBadgeBackgroundColor({tabId})) === String(colour);
chrome.tabs.onUpdated.addListener((id,{status}) => {
  if (status === 'loading') queue(async () => { if (!await marked(id)) await forget(id); });
});
chrome.runtime.onMessage.addListener((msg,{tab}) => {
  if (msg !== 'netflixTab' || !tab) return;
  queue(async () => {
    await list(tabs => [...new Set([...tabs,tab.id])]);
    await mark(tab.id);
  });
});

// Bring what earlier versions stored to its current form.
async function carryOver() {
  const store = await chrome.storage.local.get();
  const {tag} = chooseLanguage(await readLanguages(),store.language,chrome.i18n.getUILanguage());
  const index = await loadMeanings(tag);
  const changes = {}, old = ['option:auto','option:extraMeanings'].filter(key => key in store);
  if (formerLevel(store)) changes.level = formerLevel(store);
  // Subtitles look a word up under its current name, so its rows follow it.
  for (const [key,value] of Object.entries(store)) {
    const [,kind,before] = key.match(/^(saved|rule|ruleAdded):(.+)$/) || [];
    // A rule keeps no sentence of its own.
    const row = store['saved:'+before];
    const word = kind && currentName(index,before,row?.sentence ?? before,row?.meaning);
    if (word === before || !kind) continue;
    const name = kind+':'+word;
    // The meaning of another word goes. The lists fill in the word's own.
    const other = index?.renamed[word]?.includes(before) || index && readings(index,before).some(r => r.word === before);
    if (!(name in store) && !(name in changes)) changes[name] = kind === 'saved' ? {...value,word,...other && {meaning:''}} : value;
    // Two rows of one word keep a sentence each. Was has no meaning under its own name, and takes that of be.
    else if (kind === 'saved' && value.sentence) {
      if (index && !value.meaning) changes[key] = {...value,meaning:headwordSenses(index,word,new Set(index.corrected),new Set(index.reviewed)).join(separator)};
      continue;
    }
    old.push(key);
  }
  await chrome.storage.local.set(changes);
  await chrome.storage.local.remove(old);
}
