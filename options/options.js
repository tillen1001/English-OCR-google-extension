const MODEL_OPTIONS = {
  openai: ['gpt-4o-mini', 'gpt-4o', 'gpt-4.1-mini'],
  gemini: ['gemini-2.0-flash', 'gemini-2.5-flash', 'gemini-2.5-pro'],
  claude: ['claude-haiku-4-5-20251001', 'claude-sonnet-4-6', 'claude-opus-4-6']
};

const providerEl = document.getElementById('provider');
const modelEl = document.getElementById('model');
const apiKeyEl = document.getElementById('api-key');
const toggleKeyEl = document.getElementById('toggle-key');
const saveBtn = document.getElementById('save');
const testBtn = document.getElementById('test');
const statusEl = document.getElementById('status');
const openShortcutsEl = document.getElementById('open-shortcuts');

function fillModels(provider, selected) {
  modelEl.innerHTML = '';
  MODEL_OPTIONS[provider].forEach((m) => {
    const opt = document.createElement('option');
    opt.value = m;
    opt.textContent = m;
    if (m === selected) opt.selected = true;
    modelEl.appendChild(opt);
  });
}

async function load() {
  const { settings = {} } = await chrome.storage.sync.get('settings');
  providerEl.value = settings.provider || 'openai';
  fillModels(providerEl.value, settings.model);
  apiKeyEl.value = settings.apiKey || '';
}

providerEl.addEventListener('change', () => {
  fillModels(providerEl.value);
});

toggleKeyEl.addEventListener('click', () => {
  const isPwd = apiKeyEl.type === 'password';
  apiKeyEl.type = isPwd ? 'text' : 'password';
  toggleKeyEl.textContent = isPwd ? '隱藏' : '顯示';
});

saveBtn.addEventListener('click', async () => {
  const settings = {
    provider: providerEl.value,
    model: modelEl.value,
    apiKey: apiKeyEl.value.trim()
  };
  await chrome.storage.sync.set({ settings });
  setStatus('已儲存', 'ok');
});

testBtn.addEventListener('click', () => {
  const settings = {
    provider: providerEl.value,
    model: modelEl.value,
    apiKey: apiKeyEl.value.trim()
  };
  if (!settings.apiKey) return setStatus('請先輸入 API Key', 'err');
  setStatus('測試中…');
  chrome.runtime.sendMessage({ type: 'TEST_API_KEY', settings }, (res) => {
    if (chrome.runtime.lastError) return setStatus(chrome.runtime.lastError.message, 'err');
    if (res?.ok) setStatus('連線成功 ✓', 'ok');
    else setStatus(`失敗：${res?.error || '未知錯誤'}`, 'err');
  });
});

openShortcutsEl.addEventListener('click', (e) => {
  e.preventDefault();
  chrome.tabs.create({ url: 'chrome://extensions/shortcuts' });
});

function setStatus(text, kind = '') {
  statusEl.textContent = text;
  statusEl.className = 'status' + (kind ? ' ' + kind : '');
}

load();
