# OCR 英文單字學習 Chrome Extension

用 OCR 框選網頁上的英文單字，自動翻譯並收進你的單字卡庫。

## 功能

- 用快捷鍵 `Ctrl+Shift+S` 或右鍵選單啟用 OCR 框選
- 拖曳矩形 → 自動辨識區塊內的英文單字 → 點選要查的字
- 顯示中文翻譯、詞性、英文例句、例句中文翻譯（由 LLM 生成）
- 自動寫入單字庫，可在卡片頁面置頂或刪除
- 支援 OpenAI / Google Gemini / Anthropic Claude 三種 AI 服務（可在設定頁切換）

## 安裝步驟

### 1. 下載 Tesseract.js 必要檔案

由於 MV3 不允許從 CDN 載入腳本，需要把 Tesseract.js 的執行檔放在 `lib/` 資料夾。
請從以下來源下載並放入 `lib/`：

從 [Tesseract.js Releases](https://github.com/naptha/tesseract.js/releases)（建議 v5.x）：

- `tesseract.min.js` — 主程式
- `worker.min.js` — Web Worker 入口

從 [tesseract.js-core](https://www.npmjs.com/package/tesseract.js-core)：

- `tesseract-core.wasm.js`
- `tesseract-core.wasm`
（或 simd 版本：`tesseract-core-simd.wasm.js` / `tesseract-core-simd.wasm`）

從 [tessdata](https://github.com/tesseract-ocr/tessdata)：

- `eng.traineddata.gz`

放置後 `lib/` 結構應該是：

```
lib/
├── ai-client.js               (已內附)
├── tesseract.min.js
├── worker.min.js
├── tesseract-core.wasm.js
├── tesseract-core.wasm
└── eng.traineddata.gz
```

> 最快的方法：在專案根目錄執行 `npm i tesseract.js@5 tesseract.js-core@5`，
> 然後把 `node_modules/tesseract.js/dist/tesseract.min.js`、
> `node_modules/tesseract.js/dist/worker.min.js`、
> `node_modules/tesseract.js-core/tesseract-core.wasm.js`、
> `node_modules/tesseract.js-core/tesseract-core.wasm`
> 複製到 `lib/`，再從 tessdata repo 下載 `eng.traineddata.gz`。

### 2. 加上 icon

`icons/` 資料夾需要 4 個 PNG：`icon16.png` / `icon32.png` / `icon48.png` / `icon128.png`。
你可以放任意圖示。

### 3. 載入擴充功能

1. 開啟 Chrome → `chrome://extensions/`
2. 右上角開啟「開發人員模式」
3. 點「載入未封裝項目」→ 選擇本專案資料夾
4. 點擴充功能圖示 → 開啟「設定」→ 選 provider、輸入 API Key、儲存
5. 任意網頁按 `Ctrl+Shift+S` 開始使用

## API Key 取得

- **OpenAI**：https://platform.openai.com/api-keys
- **Gemini**：https://aistudio.google.com/apikey
- **Claude**：https://console.anthropic.com/settings/keys

## 修改快捷鍵

`chrome://extensions/shortcuts` 可自訂快捷鍵組合。

## 資料儲存

- 單字庫存於 `chrome.storage.local`（僅本機）
- API Key / 設定存於 `chrome.storage.sync`（會跨裝置同步，但僅與你的 Google 帳號繫結）
- API Key 不會被傳送到任何第三方，僅在你選擇的 AI 服務 API 呼叫中使用

## 專案結構

```
ocr-vocab-extension/
├── manifest.json
├── background/service-worker.js   # 指令、右鍵選單、截圖、AI 呼叫、寫入單字庫
├── content/                       # 框選遮罩、OCR 流程、結果浮層
│   ├── overlay.js
│   └── overlay.css
├── popup/                         # 工具列彈出面板（兩個按鈕）
├── options/                       # 設定頁（provider / API Key）
├── vocab/                         # 單字卡列表
├── lib/
│   ├── ai-client.js               # OpenAI / Gemini / Claude 統一封裝
│   └── (Tesseract.js 檔案，需自行下載)
└── _locales/zh_TW/messages.json
```
