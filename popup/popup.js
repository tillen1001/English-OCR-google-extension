document.getElementById('open-vocab').addEventListener('click', () => {
  chrome.tabs.create({ url: chrome.runtime.getURL('vocab/vocab.html') });
  window.close();
});

document.getElementById('open-options').addEventListener('click', () => {
  chrome.runtime.openOptionsPage();
  window.close();
});
