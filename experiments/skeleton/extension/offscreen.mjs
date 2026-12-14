import { analyze, preload } from './engine.mjs';

chrome.runtime.onMessage.addListener((message, sender, reply) => {
  if (!sender.tab || message?.target !== 'offscreen') return;
  const result = message.text === undefined
    ? preload().then(({ loadMs }) => ({ loadMs }))
    : analyze(message.text, message.previousCue);
  result.then(reply, error => reply({ error: error.message }));
  return true;
});
