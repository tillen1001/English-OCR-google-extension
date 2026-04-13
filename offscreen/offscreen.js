// Offscreen document：在 chrome-extension:// 同源環境下執行 Tesseract OCR
// 完全不受網頁 CSP 影響

let workerPromise = null;

async function getWorker() {
  if (workerPromise) return workerPromise;
  workerPromise = (async () => {
    if (typeof Tesseract === 'undefined') {
      throw new Error('Tesseract.js 未載入');
    }
    return Tesseract.createWorker('eng', 1, {
      workerPath: chrome.runtime.getURL('lib/worker.min.js'),
      corePath: chrome.runtime.getURL('lib/'),
      langPath: chrome.runtime.getURL('lib/'),
      workerBlobURL: false,
      gzip: false  // 我們的 eng.traineddata 是未壓縮版本
    });
  })();
  return workerPromise;
}

chrome.runtime.onMessage.addListener((msg, sender, sendResponse) => {
  if (msg?.target !== 'offscreen' || msg?.type !== 'RUN_OCR') return;
  (async () => {
    try {
      const worker = await getWorker();
      const { data } = await worker.recognize(msg.imageDataUrl);
      const tokens = (data.words || [])
        .map((w) => (w.text || '').trim())
        .map((t) => t.replace(/^[^A-Za-z]+|[^A-Za-z'-]+$/g, ''))
        .filter((t) => /^[A-Za-z][A-Za-z'-]*$/.test(t) && t.length >= 2);
      sendResponse({ ok: true, words: Array.from(new Set(tokens)) });
    } catch (err) {
      sendResponse({ ok: false, error: err?.message || String(err) });
    }
  })();
  return true;
});
