// Content script: 矩形框選 → 截圖裁切 → Tesseract OCR → 單字選擇 → 翻譯浮層
(() => {
  if (window.__ocrVocabInjected) return;
  window.__ocrVocabInjected = true;

  let overlayEl = null;
  let rectEl = null;
  let startX = 0;
  let startY = 0;
  let isDragging = false;

  chrome.runtime.onMessage.addListener((msg) => {
    if (msg?.type === 'START_OCR') startSelection();
  });

  function startSelection() {
    if (overlayEl) return;
    closeAllPopups();

    overlayEl = document.createElement('div');
    overlayEl.className = 'ocrvocab-overlay';
    rectEl = document.createElement('div');
    rectEl.className = 'ocrvocab-rect';
    overlayEl.appendChild(rectEl);

    const hint = document.createElement('div');
    hint.className = 'ocrvocab-hint';
    hint.textContent = '拖曳框選英文單字區域，按 Esc 取消';
    overlayEl.appendChild(hint);

    document.documentElement.appendChild(overlayEl);

    overlayEl.addEventListener('mousedown', onMouseDown);
    overlayEl.addEventListener('mousemove', onMouseMove);
    overlayEl.addEventListener('mouseup', onMouseUp);
    document.addEventListener('keydown', onKeyDown, true);
  }

  function cleanupSelection() {
    if (!overlayEl) return;
    overlayEl.removeEventListener('mousedown', onMouseDown);
    overlayEl.removeEventListener('mousemove', onMouseMove);
    overlayEl.removeEventListener('mouseup', onMouseUp);
    document.removeEventListener('keydown', onKeyDown, true);
    overlayEl.remove();
    overlayEl = null;
    rectEl = null;
    isDragging = false;
  }

  function onKeyDown(e) {
    if (e.key === 'Escape') {
      e.preventDefault();
      cleanupSelection();
      closeAllPopups();
    }
  }

  function onMouseDown(e) {
    if (e.button !== 0) return;
    isDragging = true;
    startX = e.clientX;
    startY = e.clientY;
    Object.assign(rectEl.style, {
      left: `${startX}px`,
      top: `${startY}px`,
      width: '0px',
      height: '0px',
      display: 'block'
    });
  }

  function onMouseMove(e) {
    if (!isDragging) return;
    const x = Math.min(e.clientX, startX);
    const y = Math.min(e.clientY, startY);
    const w = Math.abs(e.clientX - startX);
    const h = Math.abs(e.clientY - startY);
    Object.assign(rectEl.style, {
      left: `${x}px`,
      top: `${y}px`,
      width: `${w}px`,
      height: `${h}px`
    });
  }

  async function onMouseUp(e) {
    if (!isDragging) return;
    isDragging = false;
    const rect = {
      x: Math.min(e.clientX, startX),
      y: Math.min(e.clientY, startY),
      width: Math.abs(e.clientX - startX),
      height: Math.abs(e.clientY - startY)
    };

    if (rect.width < 8 || rect.height < 8) {
      cleanupSelection();
      return;
    }

    // 隱藏 overlay 但保留座標供顯示結果用
    const anchor = { x: rect.x, y: rect.y, width: rect.width, height: rect.height };
    cleanupSelection();

    showStatus(anchor, '正在辨識…');

    try {
      const dataUrl = await captureTab();
      const cropped = await cropImage(dataUrl, rect);
      const words = await runOcr(cropped);
      if (!words.length) {
        showStatus(anchor, '未辨識到單字', true);
        return;
      }
      hideStatus();
      showWordPicker(anchor, words);
    } catch (err) {
      console.error('[OCR]', err);
      const msg = err?.message || (typeof err === 'string' ? err : '未知錯誤');
      showStatus(anchor, `錯誤：${msg}`, true);
    }
  }

  // ---------- 截圖與裁切 ----------

  function captureTab() {
    return new Promise((resolve, reject) => {
      chrome.runtime.sendMessage({ type: 'CAPTURE_VISIBLE_TAB' }, (res) => {
        if (chrome.runtime.lastError) return reject(new Error(chrome.runtime.lastError.message));
        if (!res?.ok) return reject(new Error(res?.error || '截圖失敗'));
        resolve(res.dataUrl);
      });
    });
  }

  function cropImage(dataUrl, rect) {
    return new Promise((resolve, reject) => {
      const img = new Image();
      img.onload = () => {
        const dpr = window.devicePixelRatio || 1;
        // captureVisibleTab 回傳的圖以實際像素為單位 (= viewport CSS px * dpr)
        const scale = img.width / window.innerWidth;
        const sx = rect.x * scale;
        const sy = rect.y * scale;
        const sw = rect.width * scale;
        const sh = rect.height * scale;
        const canvas = document.createElement('canvas');
        // 放大一些可改善小字辨識
        const upscale = sw < 400 ? 2 : 1;
        canvas.width = sw * upscale;
        canvas.height = sh * upscale;
        const ctx = canvas.getContext('2d');
        ctx.imageSmoothingEnabled = true;
        ctx.imageSmoothingQuality = 'high';
        ctx.drawImage(img, sx, sy, sw, sh, 0, 0, canvas.width, canvas.height);
        canvas.toBlob((blob) => {
          if (!blob) return reject(new Error('裁切失敗'));
          resolve(blob);
        }, 'image/png');
      };
      img.onerror = () => reject(new Error('截圖載入失敗'));
      img.src = dataUrl;
    });
  }

  // ---------- OCR：交給 background → offscreen document ----------

  function blobToDataUrl(blob) {
    return new Promise((resolve, reject) => {
      const r = new FileReader();
      r.onload = () => resolve(r.result);
      r.onerror = () => reject(new Error('讀取圖片失敗'));
      r.readAsDataURL(blob);
    });
  }

  async function runOcr(blob) {
    const dataUrl = await blobToDataUrl(blob);
    return new Promise((resolve, reject) => {
      chrome.runtime.sendMessage({ type: 'RUN_OCR', imageDataUrl: dataUrl }, (res) => {
        if (chrome.runtime.lastError) return reject(new Error(chrome.runtime.lastError.message));
        if (!res?.ok) return reject(new Error(res?.error || 'OCR 失敗'));
        resolve(res.words || []);
      });
    });
  }

  // ---------- UI 浮層 ----------

  let statusEl = null;
  let pickerEl = null;
  let resultEl = null;

  function closeAllPopups() {
    [statusEl, pickerEl, resultEl].forEach((el) => el && el.remove());
    statusEl = pickerEl = resultEl = null;
  }

  function placeNear(el, anchor) {
    const margin = 8;
    const top = anchor.y + anchor.height + margin;
    const left = anchor.x;
    el.style.top = `${Math.max(8, top)}px`;
    el.style.left = `${Math.max(8, left)}px`;
  }

  function showStatus(anchor, text, isError = false) {
    hideStatus();
    statusEl = document.createElement('div');
    statusEl.className = 'ocrvocab-popup ocrvocab-status' + (isError ? ' is-error' : '');
    statusEl.textContent = text;
    document.documentElement.appendChild(statusEl);
    placeNear(statusEl, anchor);
    if (isError) {
      setTimeout(hideStatus, 3500);
    }
  }

  function hideStatus() {
    if (statusEl) {
      statusEl.remove();
      statusEl = null;
    }
  }

  function showWordPicker(anchor, words) {
    if (pickerEl) pickerEl.remove();
    pickerEl = document.createElement('div');
    pickerEl.className = 'ocrvocab-popup ocrvocab-picker';

    const title = document.createElement('div');
    title.className = 'ocrvocab-picker-title';
    title.textContent = '請選擇要查詢的單字';
    pickerEl.appendChild(title);

    const list = document.createElement('div');
    list.className = 'ocrvocab-picker-list';
    words.forEach((w) => {
      const btn = document.createElement('button');
      btn.type = 'button';
      btn.className = 'ocrvocab-chip';
      btn.textContent = w;
      btn.addEventListener('click', () => {
        pickerEl.remove();
        pickerEl = null;
        lookupWord(anchor, w);
      });
      list.appendChild(btn);
    });
    pickerEl.appendChild(list);

    const close = document.createElement('button');
    close.type = 'button';
    close.className = 'ocrvocab-close';
    close.textContent = '×';
    close.addEventListener('click', closeAllPopups);
    pickerEl.appendChild(close);

    document.documentElement.appendChild(pickerEl);
    placeNear(pickerEl, anchor);
  }

  async function lookupWord(anchor, word) {
    showStatus(anchor, `查詢 "${word}" 中…`);
    chrome.runtime.sendMessage({ type: 'LOOKUP_WORD', word }, (res) => {
      hideStatus();
      if (chrome.runtime.lastError) {
        showStatus(anchor, `錯誤：${chrome.runtime.lastError.message}`, true);
        return;
      }
      if (!res?.ok) {
        showStatus(anchor, `錯誤：${res?.error || '未知錯誤'}`, true);
        return;
      }
      showResult(anchor, res.data);
    });
  }

  function showResult(anchor, info) {
    if (resultEl) resultEl.remove();
    resultEl = document.createElement('div');
    resultEl.className = 'ocrvocab-popup ocrvocab-result';

    resultEl.innerHTML = `
      <div class="ocrvocab-result-head">
        <span class="ocrvocab-word"></span>
        <span class="ocrvocab-pos"></span>
      </div>
      <div class="ocrvocab-translation"></div>
      <div class="ocrvocab-example"></div>
      <div class="ocrvocab-example-zh"></div>
      <div class="ocrvocab-saved">已加入單字庫</div>
    `;
    resultEl.querySelector('.ocrvocab-word').textContent = info.word;
    resultEl.querySelector('.ocrvocab-pos').textContent = info.pos || '';
    resultEl.querySelector('.ocrvocab-translation').textContent = info.translation;
    resultEl.querySelector('.ocrvocab-example').textContent = info.example;
    resultEl.querySelector('.ocrvocab-example-zh').textContent = info.exampleZh;

    const close = document.createElement('button');
    close.type = 'button';
    close.className = 'ocrvocab-close';
    close.textContent = '×';
    close.addEventListener('click', closeAllPopups);
    resultEl.appendChild(close);

    document.documentElement.appendChild(resultEl);
    placeNear(resultEl, anchor);
  }
})();
