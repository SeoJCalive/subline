const states = chrome.storage.session;

chrome.runtime.onMessage.addListener((message, sender, reply) => {
  if (!sender.tab || message.channel !== 'subline-session') return;
  const key = 'tab:' + sender.tab.id;
  const operation = message.state === undefined
    ? states.get(key).then(result => result[key] ?? null)
    : states.set({[key]: message.state});
  operation.then(value => reply({value}), error => reply({error: error.message}));
  return true;
});

chrome.tabs.onRemoved.addListener(tabId => chrome.storage.session.remove('tab:' + tabId));
