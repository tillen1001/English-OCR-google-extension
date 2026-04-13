// Service worker：處理快捷鍵、右鍵選單、截圖、OCR 路由、AI 呼叫、單字庫寫入
import { fetchWordInfo } from '../lib/ai-client.js';

const MENU_ID = 'start-ocr-menu';
const OFFSCREEN_PATH = 'offscreen/offscreen.html';

chrome.runtime.onInstalled.addListener(() => {
  chrome.contextMenus.create({
    id: MENU_ID,
    title: '啟用 OCR 框選',
    contexts: ['page', 'frame', 'image', 'selection']
  });
});

chrome.contextMenus.onClicked.addListener((info, tab) => {
  if (info.menuItemId === MENU_ID && tab?.id != null) {
    triggerOcr(tab.id);
  }
});

chrome.commands.onCommand.addListener(async (command) => {
  if (command !== 'start-ocr') return;
  const [tab] = await chrome.tabs.query({ active: true, currentWindow: true });
  if (tab?.id != null) triggerOcr(tab.id);
});

async function triggerOcr(tabId) {
  try {
    await chrome.tabs.sendMessage(tabId, { type: 'START_OCR' });
  } catch (err) {
    console.warn('[OCR] 無法在此分頁啟用：', err?.message);
  }
}

// ---------- Offscreen document ----------

let creatingOffscreen = null;

async function ensureOffscreen() {
  const url = chrome.runtime.getURL(OFFSCREEN_PATH);
  const existing = await chrome.runtime.getContexts({
    contextTypes: ['OFFSCREEN_DOCUMENT'],
    documentUrls: [url]
  });
  if (existing.length > 0) return;

  if (creatingOffscreen) {
    await creatingOffscreen;
    return;
  }
  creatingOffscreen = chrome.offscreen.createDocument({
    url: OFFSCREEN_PATH,
    reasons: ['WORKERS'],
    justification: '在隔離環境執行 Tesseract.js OCR，避開網頁 CSP 限制'
  });
  try {
    await creatingOffscreen;
  } finally {
    creatingOffscreen = null;
  }
}

// ---------- 訊息處理 ----------

chrome.runtime.onMessage.addListener((msg, sender, sendResponse) => {
  // 略過 offscreen 自己會處理的訊息
  if (msg?.target === 'offscreen') return;

  if (msg?.type === 'CAPTURE_VISIBLE_TAB') {
    chrome.tabs.captureVisibleTab(
      sender.tab.windowId,
      { format: 'png' },
      (dataUrl) => {
        if (chrome.runtime.lastError) {
          sendResponse({ ok: false, error: chrome.runtime.lastError.message });
        } else {
          sendResponse({ ok: true, dataUrl });
        }
      }
    );
    return true;
  }

  if (msg?.type === 'RUN_OCR') {
    (async () => {
      try {
        await ensureOffscreen();
        const res = await chrome.runtime.sendMessage({
          target: 'offscreen',
          type: 'RUN_OCR',
          imageDataUrl: msg.imageDataUrl
        });
        sendResponse(res);
      } catch (err) {
        sendResponse({ ok: false, error: err?.message || String(err) });
      }
    })();
    return true;
  }

  if (msg?.type === 'LOOKUP_WORD') {
    handleLookup(msg.word)
      .then((data) => sendResponse({ ok: true, data }))
      .catch((err) => sendResponse({ ok: false, error: err.message }));
    return true;
  }

  if (msg?.type === 'TEST_API_KEY') {
    fetchWordInfo('test', msg.settings)
      .then(() => sendResponse({ ok: true }))
      .catch((err) => sendResponse({ ok: false, error: err.message }));
    return true;
  }
});

async function handleLookup(word) {
  const settings = await getSettings();
  if (!settings.apiKey) {
    throw new Error('尚未設定 API Key，請先到設定頁輸入。');
  }
  const data = await fetchWordInfo(word, settings);
  await saveVocab(data);
  return data;
}

async function getSettings() {
  const { settings } = await chrome.storage.sync.get('settings');
  return settings || { provider: 'openai', model: '', apiKey: '' };
}

async function saveVocab(entry) {
  const { vocabList = [] } = await chrome.storage.local.get('vocabList');
  const lower = entry.word.toLowerCase();
  const idx = vocabList.findIndex((v) => v.word.toLowerCase() === lower);
  const record = {
    id: idx >= 0 ? vocabList[idx].id : crypto.randomUUID(),
    createdAt: idx >= 0 ? vocabList[idx].createdAt : Date.now(),
    pinned: idx >= 0 ? vocabList[idx].pinned : false,
    ...entry
  };
  if (idx >= 0) vocabList.splice(idx, 1);
  vocabList.unshift(record);
  await chrome.storage.local.set({ vocabList });
}
