// 統一的 LLM 客戶端：依使用者設定呼叫 OpenAI / Gemini / Claude
// 回傳格式：{ word, translation, pos, example, exampleZh }

const SYSTEM_PROMPT =
  '你是一個英文單字學習助手。給你一個英文單字後，請回傳一個 JSON 物件，' +
  '欄位包含：word（原單字，小寫）、translation（精煉的繁體中文翻譯，最多 20 字）、' +
  'pos（詞性，例如 n. / v. / adj. / adv.，可多個用逗號分隔）、' +
  'example（一個自然的英文例句）、exampleZh（例句的繁體中文翻譯）。' +
  '只回傳 JSON，不要有任何其他文字或 markdown 標記。';

export async function fetchWordInfo(word, settings) {
  const provider = settings.provider || 'openai';
  if (!settings.apiKey) throw new Error('未設定 API Key');

  const call = () => {
    if (provider === 'openai') return callOpenAI(word, settings);
    if (provider === 'gemini') return callGemini(word, settings);
    if (provider === 'claude') return callClaude(word, settings);
    throw new Error(`未知的 provider: ${provider}`);
  };

  // 遇到 429 / 503 / 5xx 自動重試（指數退避：1s → 2s → 4s）
  const raw = await withRetry(call, 3);

  const json = parseJson(raw);
  return {
    word: String(json.word || word).toLowerCase(),
    translation: String(json.translation || '').trim(),
    pos: String(json.pos || '').trim(),
    example: String(json.example || '').trim(),
    exampleZh: String(json.exampleZh || '').trim()
  };
}

// 可重試的錯誤：429 (額度) / 5xx (伺服器忙)
class RetryableError extends Error {
  constructor(status, body) {
    super(`HTTP ${status}: ${body}`);
    this.status = status;
  }
}

async function withRetry(fn, maxAttempts = 3) {
  let lastErr;
  for (let attempt = 0; attempt < maxAttempts; attempt++) {
    try {
      return await fn();
    } catch (err) {
      lastErr = err;
      const status = err?.status;
      const retryable = status === 429 || (status >= 500 && status < 600);
      if (!retryable || attempt === maxAttempts - 1) throw err;
      const delay = 1000 * Math.pow(2, attempt);
      await new Promise((r) => setTimeout(r, delay));
    }
  }
  throw lastErr;
}

function parseJson(text) {
  // 嘗試直接 parse；失敗則抓出第一個 { ... }
  try {
    return JSON.parse(text);
  } catch {
    const m = text.match(/\{[\s\S]*\}/);
    if (m) return JSON.parse(m[0]);
    throw new Error('AI 回傳格式無法解析');
  }
}

async function callOpenAI(word, settings) {
  const model = settings.model || 'gpt-4o-mini';
  const res = await fetch('https://api.openai.com/v1/chat/completions', {
    method: 'POST',
    headers: {
      'Content-Type': 'application/json',
      Authorization: `Bearer ${settings.apiKey}`
    },
    body: JSON.stringify({
      model,
      messages: [
        { role: 'system', content: SYSTEM_PROMPT },
        { role: 'user', content: word }
      ],
      response_format: { type: 'json_object' },
      temperature: 0.3
    })
  });
  if (!res.ok) {
    const body = await res.text();
    throw new RetryableError(res.status, `OpenAI: ${body}`);
  }
  const data = await res.json();
  return data.choices?.[0]?.message?.content || '';
}

async function callGemini(word, settings) {
  const model = settings.model || 'gemini-2.0-flash';
  const url = `https://generativelanguage.googleapis.com/v1beta/models/${model}:generateContent?key=${encodeURIComponent(settings.apiKey)}`;
  const res = await fetch(url, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({
      systemInstruction: { parts: [{ text: SYSTEM_PROMPT }] },
      contents: [{ role: 'user', parts: [{ text: word }] }],
      generationConfig: {
        responseMimeType: 'application/json',
        temperature: 0.3
      }
    })
  });
  if (!res.ok) {
    const body = await res.text();
    throw new RetryableError(res.status, `Gemini: ${body}`);
  }
  const data = await res.json();
  return data.candidates?.[0]?.content?.parts?.[0]?.text || '';
}

async function callClaude(word, settings) {
  const model = settings.model || 'claude-haiku-4-5-20251001';
  const res = await fetch('https://api.anthropic.com/v1/messages', {
    method: 'POST',
    headers: {
      'Content-Type': 'application/json',
      'x-api-key': settings.apiKey,
      'anthropic-version': '2023-06-01',
      'anthropic-dangerous-direct-browser-access': 'true'
    },
    body: JSON.stringify({
      model,
      max_tokens: 512,
      system: SYSTEM_PROMPT,
      messages: [{ role: 'user', content: word }]
    })
  });
  if (!res.ok) {
    const body = await res.text();
    throw new RetryableError(res.status, `Claude: ${body}`);
  }
  const data = await res.json();
  return data.content?.[0]?.text || '';
}
