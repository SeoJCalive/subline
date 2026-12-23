import {chooseLanguage, loadMeanings, readLanguages} from './locale.mjs';
import {currentName, readings} from './meanings.mjs';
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
// Neither storage area fits: session storage is cleared by a toggle, and local writes reach every storage.onChanged listener.
const tabs = () => caches.open('netflix-tabs');
const tabKey = id => 'https://tab.invalid/'+id; // Cache keys must be http(s) URLs
chrome.runtime.onStartup.addListener(() => caches.delete('netflix-tabs'));
const forget = id => tabs().then(cache => cache.delete(tabKey(id)));
chrome.tabs.onRemoved.addListener(forget);
// Without the tabs permission the next episode and another site look the same here. Chrome drops a tab's own
// badge colour with its document, though, and keeps it when only the address changes. No badge text, so it never shows.
const colour = [1,2,3,255];
const mark = tabId => chrome.action.setBadgeBackgroundColor({tabId,color:colour});
const marked = async tabId => String(await chrome.action.getBadgeBackgroundColor({tabId})) === String(colour);
let marks = Promise.resolve();
const queue = run => { marks = marks.then(run).catch(() => {}); }; // The tab can be gone by then.
// A toggle clears the marks together with session storage.
queue(async () => {
  if ((await session.get('marked')).marked) return;
  await session.set({marked:true});
  for (const {url} of await (await tabs()).keys()) await mark(Number(url.slice(tabKey('').length))).catch(() => {});
});
chrome.tabs.onUpdated.addListener((id,{status}) => {
  if (status === 'loading') queue(async () => { if (!await marked(id)) await forget(id); });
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
    queue(async () => {
      await (await tabs()).put(tabKey(tab.id),new Response());
      await mark(tab.id);
    });
  } else if (msg.isNetflixTab !== undefined) {
    marks.then(tabs).then(cache => cache.match(tabKey(msg.isNetflixTab))).then(found => reply(!!found));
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
    // The meaning of another word goes. The lists fill in the word's own.
    const other = index?.renamed[word]?.includes(before) || index && readings(index,before).some(r => r.word === before);
    if (!(name in store) && !(name in changes)) changes[name] = kind === 'saved' ? {...value,word,...other && {meaning:''}} : value;
    old.push(key);
  }
  if (!old.length) return;
  await chrome.storage.local.set(changes);
  await chrome.storage.local.remove(old);
}
