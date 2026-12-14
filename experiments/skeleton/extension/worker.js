const offscreenUrl = chrome.runtime.getURL('offscreen.html');
let creating;

async function ensureOffscreen() {
  const contexts = await chrome.runtime.getContexts({
    contextTypes: ['OFFSCREEN_DOCUMENT'], documentUrls: [offscreenUrl],
  });
  if (!contexts.length) {
    creating ??= chrome.offscreen.createDocument({
      url: offscreenUrl, reasons: ['TESTING'],
      justification: 'Compare MV3 parser-to-overlay latency in a local benchmark.',
    }).finally(() => { creating = undefined; });
    await creating;
  }
}

chrome.runtime.onMessage.addListener((message, sender, reply) => {
  if (!sender.tab || message !== 'create-offscreen') return;
  ensureOffscreen().then(() => reply({ ok: true }), error => reply({ error: error.message }));
  return true;
});
