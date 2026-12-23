chrome.runtime.onInstalled.addListener(({reason}) => {
  if (reason === 'install') chrome.runtime.openOptionsPage();
  if (reason === 'update') restoreContractions();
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

// Earlier versions filed can't under the parser's first token, ca. Those stems are not words.
async function restoreContractions() {
  const store = await chrome.storage.local.get();
  const changes = {}, old = [];
  for (const [key,value] of Object.entries(store)) {
    const [,kind,stem] = key.match(/^(saved|rule|ruleAdded):(ca|wo|sha|ai)$/) || [];
    if (!kind) continue;
    const word = stem+"n't", name = kind+':'+word;
    if (!(name in store)) changes[name] = kind === 'saved' ? {...value,word} : value;
    old.push(key);
  }
  if (!old.length) return;
  await chrome.storage.local.set(changes);
  await chrome.storage.local.remove(old);
}
