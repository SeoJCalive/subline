import {chooseLanguage, loadMeanings, readLanguages} from './locale.mjs';
import {currentName} from './meanings.mjs';
import {formerLevel} from './preferences.mjs';

chrome.runtime.onInstalled.addListener(({reason}) => {
  if (reason === 'install') chrome.runtime.openOptionsPage();
  if (reason === 'update') carryOver();
});

// Options occupy a tab themselves. Remember the previous activation across worker suspensions.
const session = chrome.storage.session;
let activation = Promise.resolve();
chrome.tabs.onActivated.addListener(({windowId,tabId}) => {
  const key = 'active:'+windowId;
  activation = activation.then(async () => {
    const {[key]:[last] = []} = await session.get(key);
    if (last !== tabId) await session.set({[key]:[tabId,last ?? null]});
  });
});
// Content scripts report in, so a tab that lost its script (extension toggled) can be told from other sites.
// Without the tabs permission a page change shows no address: unless a script answers, forget the tab.
// Neither storage area fits: session storage is cleared by a toggle, and local writes reach every storage.onChanged listener.
const tabs = () => caches.open('netflix-tabs');
const tabKey = id => 'https://tab.invalid/'+id; // Cache keys must be http(s) URLs
chrome.runtime.onStartup.addListener(() => caches.delete('netflix-tabs'));
const forget = id => tabs().then(cache => cache.delete(tabKey(id)));
chrome.tabs.onRemoved.addListener(forget);
chrome.tabs.onUpdated.addListener((id,{status}) => {
  if (status === 'loading') chrome.tabs.sendMessage(id,'status').catch(() => forget(id));
});
chrome.runtime.onMessage.addListener((msg,{tab},reply) => {
  if (msg === 'previousStatusTab' && tab) {
    const key = 'active:'+tab.windowId;
    activation.then(() => session.get(key)).then(({[key]:[last,previous] = []}) => {
      reply(last === tab.id ? previous : last);
    });
    return true;
  }
  if (msg === 'netflixTab' && tab) {
    tabs().then(cache => cache.put(tabKey(tab.id),new Response()));
  } else if (msg.isNetflixTab !== undefined) {
    tabs().then(cache => cache.match(tabKey(msg.isNetflixTab))).then(found => reply(!!found));
    return true;
  }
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
    const word = kind && currentName(index,before,store['saved:'+before]?.sentence ?? before);
    if (word === before || !kind) continue;
    const name = kind+':'+word;
    if (!(name in store) && !(name in changes)) changes[name] = kind === 'saved' ? {...value,word} : value;
    old.push(key);
  }
  if (!old.length) return;
  await chrome.storage.local.set(changes);
  await chrome.storage.local.remove(old);
}
