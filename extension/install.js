chrome.runtime.onInstalled.addListener(({reason}) => {
  if (reason === 'install') chrome.runtime.openOptionsPage();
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
chrome.tabs.onRemoved.addListener(id => tabs().then(cache => cache.delete(tabKey(id))));
chrome.runtime.onMessage.addListener((msg,{tab},reply) => {
  if (msg === 'previousStatusTab' && tab) {
    const key = 'active:'+tab.windowId;
    activation.then(() => session.get(key)).then(({[key]:[last,previous] = []}) => {
      reply(last === tab.id ? previous : last);
    });
    return true;
  }
  if (msg.netflixTab !== undefined && tab) {
    tabs().then(cache => msg.netflixTab ? cache.put(tabKey(tab.id),new Response()) : cache.delete(tabKey(tab.id)));
  } else if (msg.isNetflixTab !== undefined) {
    tabs().then(cache => cache.match(tabKey(msg.isNetflixTab))).then(found => reply(!!found));
    return true;
  }
});
