chrome.runtime.onMessage.addListener((message, sender, reply) => {
  if (sender.id !== chrome.runtime.id || message?.type !== 'collect') return;
  chrome.runtime.sendNativeMessage('com.markvein.collect', message.payload).then(reply).catch(error => reply({ ok: false, error: error.message }));
  return true;
});
