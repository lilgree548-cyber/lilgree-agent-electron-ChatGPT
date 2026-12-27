'use strict';
/** Multi-provider adapters. All return {content, toolCalls, usage} and stream via onToken.
 * Runs in Electron main (Node) and in the web build (browser, via window globals). */
const ATTACHMENTS_LIB = (typeof require === 'function' && typeof module === 'object')
  ? require('./attachments')
  : (typeof self !== 'undefined' ? self.LilGreeAttachments : null);

const PRESETS = [
  { id: 'pollinations', icon: '🆓', vendor: '免费通道', channel: 'free', color: '#30d158', label: '免费通道 · 免 Key', kind: 'freechain', baseUrl: 'https://text.pollinations.ai', models: ['openai-fast'], free: true, noKey: true, keyUrl: 'https://enter.pollinations.ai', noTools: true, note: '仅支持文本。请求失败时会转至 LLM7，两个服务均可能限流。请勿提交敏感信息。' },
  { id: 'demo', icon: '🎮', vendor: '演示', channel: 'custom', color: '#8e8e93', label: '演示模式 (无需 Key)', kind: 'mock', baseUrl: '', models: ['gree-demo-1'], free: true, note: '离线演示，不联网、不花钱，先试界面和工具调用。' },
  { id: 'gemini', icon: '✦', vendor: 'Google', channel: 'free', color: '#4285f4', label: 'Google Gemini', kind: 'gemini', baseUrl: 'https://generativelanguage.googleapis.com/v1beta', models: ['gemini-2.5-flash', 'gemini-2.5-flash-lite', 'gemini-2.5-pro'], free: true, keyUrl: 'https://aistudio.google.com/apikey', note: '可用模型、免费额度和数据使用条款请在服务商网站确认。可手动填写模型 ID。' },
  { id: 'groq', icon: '⚡', vendor: 'Groq', channel: 'free', color: '#f55036', label: 'Groq', kind: 'openai', baseUrl: 'https://api.groq.com/openai/v1', models: ['openai/gpt-oss-120b', 'openai/gpt-oss-20b'], free: true, keyUrl: 'https://console.groq.com/keys', note: '可用模型、免费额度和数据使用条款请在服务商网站确认。可手动填写模型 ID。' },
  { id: 'openrouter', icon: '🧭', vendor: 'OpenRouter', channel: 'free', color: '#6467f2', label: 'OpenRouter 模型', kind: 'openai', baseUrl: 'https://openrouter.ai/api/v1', models: ['openrouter/free', 'meta-llama/llama-3.3-70b-instruct:free', 'nvidia/nemotron-3-ultra-550b-a55b:free'], free: true, keyUrl: 'https://openrouter.ai/keys', note: '可用模型、免费额度和数据使用条款请在服务商网站确认。可手动填写模型 ID。' },
  { id: 'llm7', icon: '7️⃣', vendor: 'LLM7.io', channel: 'free', color: '#ff9f0a', label: 'LLM7.io 免Key备用', kind: 'openai', baseUrl: 'https://api.llm7.io/v1', models: ['default'], free: true, noKey: true, keyUrl: 'https://dash.llm7.io', note: '免 Key 备用通道（默认免费通道限流时自动尝试）。匿名额度按 IP 共享、可能已满；到 dash.llm7.io 免费领 token 可提高额度。第三方中转，敏感内容慎用。' },
  { id: 'sambanova', icon: '🦙', vendor: 'SambaNova', channel: 'free', color: '#e8590c', label: 'SambaNova', kind: 'openai', baseUrl: 'https://api.sambanova.ai/v1', models: ['gpt-oss-120b', 'Meta-Llama-3.3-70B-Instruct'], free: true, keyUrl: 'https://cloud.sambanova.ai/apis', note: '可用模型、免费额度和数据使用条款请在服务商网站确认。可手动填写模型 ID。' },
  { id: 'zhipu', icon: '🧠', vendor: '智谱 GLM', channel: 'free', color: '#3859ff', label: '智谱 GLM', kind: 'openai', baseUrl: 'https://open.bigmodel.cn/api/paas/v4', models: ['glm-4.7-flash', 'glm-4-flash-250414'], free: true, keyUrl: 'https://open.bigmodel.cn/usercenter/apikeys', note: '可用模型、免费额度和数据使用条款请在服务商网站确认。可手动填写模型 ID。' },
  { id: 'siliconflow', icon: '🌊', vendor: '硅基流动', channel: 'free', color: '#6c5ce7', label: '硅基流动 模型', kind: 'openai', baseUrl: 'https://api.siliconflow.cn/v1', models: ['THUDM/GLM-Z1-9B-0414'], free: true, keyUrl: 'https://cloud.siliconflow.cn/account/ak', note: '可用模型、免费额度和数据使用条款请在服务商网站确认。可手动填写模型 ID。' },
  { id: 'bailian', icon: '☁️', vendor: '阿里云百炼', channel: 'free', color: '#ff6a00', label: '阿里云百炼', kind: 'openai', baseUrl: 'https://dashscope.aliyuncs.com/compatible-mode/v1', models: ['qwen-flash', 'qwen-plus'], free: true, keyUrl: 'https://bailian.console.aliyun.com', note: '可用模型、免费额度和数据使用条款请在服务商网站确认。可手动填写模型 ID。' },
  { id: 'cloudflare', icon: '🌩', vendor: 'Cloudflare', channel: 'free', color: '#f48120', label: 'Cloudflare Workers AI', kind: 'openai', baseUrl: 'https://api.cloudflare.com/client/v4/accounts/{account_id}/ai/v1', models: ['@cf/meta/llama-3.1-8b-instruct'], free: true, keyUrl: 'https://dash.cloudflare.com', note: '可用模型、免费额度和数据使用条款请在服务商网站确认。可手动填写模型 ID。' },
  { id: 'mistral', icon: '🇫🇷', vendor: 'Mistral', channel: 'free', color: '#ff7000', label: 'Mistral 实验档', kind: 'openai', baseUrl: 'https://api.mistral.ai/v1', models: ['mistral-small-latest'], free: true, keyUrl: 'https://console.mistral.ai/api-keys', note: '控制台开启 Experiment 免费档后可免费调用（限流较严、数据可能用于训练，以官网条款为准）。' },
  { id: 'cerebras', icon: '🧠', vendor: 'Cerebras', channel: 'vendor', color: '#f15a29', label: 'Cerebras（试用额度）', kind: 'openai', baseUrl: 'https://api.cerebras.ai/v1', models: ['gpt-oss-120b'], keyUrl: 'https://cloud.cerebras.ai', note: '可用模型、免费额度和数据使用条款请在服务商网站确认。可手动填写模型 ID。' },
  { id: 'openai', icon: '◎', vendor: 'OpenAI', channel: 'vendor', color: '#10a37f', label: 'OpenAI', kind: 'openai', baseUrl: 'https://api.openai.com/v1', models: ['gpt-4o-mini', 'gpt-4o', 'gpt-4.1-mini'], keyUrl: 'https://platform.openai.com/api-keys' },
  { id: 'deepseek', icon: '🐋', vendor: 'DeepSeek', channel: 'vendor', color: '#4d6bfe', label: 'DeepSeek', kind: 'openai', baseUrl: 'https://api.deepseek.com/v1', models: ['deepseek-chat', 'deepseek-reasoner'], keyUrl: 'https://platform.deepseek.com/api_keys' },
  { id: 'xai', icon: '𝕏', vendor: 'xAI', channel: 'vendor', color: '#111111', label: 'xAI Grok', kind: 'openai', baseUrl: 'https://api.x.ai/v1', models: ['grok-4', 'grok-3-mini'], keyUrl: 'https://console.x.ai' },
  { id: 'moonshot', icon: '🌙', vendor: 'Moonshot', channel: 'vendor', color: '#16161a', label: 'Moonshot Kimi', kind: 'openai', baseUrl: 'https://api.moonshot.cn/v1', models: ['kimi-k2-0711-preview', 'moonshot-v1-8k'], keyUrl: 'https://platform.moonshot.cn/console/api-keys' },
  { id: 'anthropic', icon: '✳', vendor: 'Anthropic', channel: 'vendor', color: '#d97757', label: 'Anthropic Claude', kind: 'anthropic', baseUrl: 'https://api.anthropic.com', models: ['claude-sonnet-4-5', 'claude-haiku-4-5'], keyUrl: 'https://console.anthropic.com/settings/keys' },
  { id: 'ollama', icon: '🦙', vendor: 'Ollama', channel: 'free', color: '#333333', label: 'Ollama 本地', kind: 'ollama', baseUrl: 'http://localhost:11434', models: ['qwen2.5:1.5b', 'qwen2.5:3b', 'llama3.1'], free: true, keyUrl: 'https://ollama.com', note: '长期真正免费：完全离线、不限量、数据不出本机、无需 Key。安装：1) 到 ollama.com 下载安装 Ollama 并打开；2) 终端运行 ollama pull qwen2.5:1.5b（小模型，普通电脑可跑；配置好可用 qwen2.5:3b）；3) 回到本应用选 Ollama 本地，模型填 qwen2.5:1.5b。下方按钮可检测本机 Ollama 与已下载模型。' },
  { id: 'custom', icon: '🛠', vendor: '自定义', channel: 'custom', color: '#8e8e93', label: '自定义 OpenAI 兼容', kind: 'openai', baseUrl: '', models: [] },
];

async function readLines(res, onLine) {
  const reader = res.body.getReader(); const dec = new TextDecoder(); let buf = '';
  for (;;) { const { done, value } = await reader.read(); if (done) break;
    buf += dec.decode(value, { stream: true });
    let idx; while ((idx = buf.indexOf('\n')) >= 0) { onLine(buf.slice(0, idx).trim()); buf = buf.slice(idx + 1); } }
  if (buf.trim()) onLine(buf.trim());
}
async function ensureOk(res) { if (!res.ok) throw new Error('HTTP ' + res.status + ': ' + (await res.text()).slice(0, 400)); }

/* ---------- OpenAI-compatible (OpenAI / DeepSeek / Grok / Kimi / custom) ---------- */
function toOpenAI(messages) {
  return messages.map(m => {
    if (m.role === 'tool') return { role: 'tool', tool_call_id: m.toolCallId, content: m.content };
    const images = ATTACHMENTS_LIB ? ATTACHMENTS_LIB.imagesOf(m) : [];
    const text = ATTACHMENTS_LIB ? ATTACHMENTS_LIB.messageText(m) : (m.content || '');
    const out = { role: m.role, content: images.length
      ? [{ type: 'text', text: text || '请分析这张图片' },
         ...images.map(a => ({ type: 'image_url', image_url: { url: a.dataUrl } }))]
      : text };
    if (m.toolCalls && m.toolCalls.length) out.tool_calls = m.toolCalls.map(c => ({ id: c.id, type: 'function', function: { name: c.name, arguments: JSON.stringify(c.args || {}) } }));
    return out;
  });
}
function openAIProvider(cfg, fetchImpl) {
  const doFetch = fetchImpl || fetch;
  return { async chat({ messages, tools, temperature, onToken, signal }) {
    const res = await doFetch(cfg.baseUrl.replace(/\/$/, '') + '/chat/completions', {
      method: 'POST', signal,
      headers: Object.assign({ 'content-type': 'application/json' }, cfg.apiKey ? { authorization: 'Bearer ' + cfg.apiKey } : {}),
      body: JSON.stringify({ model: cfg.model, messages: toOpenAI(messages), temperature, stream: true,
        stream_options: { include_usage: true },
        tools: tools.length ? tools.map(t => ({ type: 'function', function: { name: t.name, description: t.description, parameters: t.parameters } })) : undefined }),
    });
    await ensureOk(res);
    let content = '', usage = null; const calls = new Map();
    await readLines(res, line => {
      if (!line.startsWith('data:')) return;
      const data = line.slice(5).trim(); if (data === '[DONE]') return;
      let j; try { j = JSON.parse(data); } catch { return; }
      if (j.usage) usage = j.usage;
      const d = j.choices && j.choices[0] && j.choices[0].delta; if (!d) return;
      if (d.content) { content += d.content; if (onToken) onToken(d.content); }
      for (const tc of d.tool_calls || []) {
        const cur = calls.get(tc.index) || { id: tc.id || ('call_' + tc.index), name: '', argsText: '' };
        if (tc.id) cur.id = tc.id;
        if (tc.function && tc.function.name) cur.name += tc.function.name;
        if (tc.function && tc.function.arguments) cur.argsText += tc.function.arguments;
        calls.set(tc.index, cur);
      }
    });
    if (!content && !calls.size)throw Error('模型未返回有效的流式回答，请检查模型 ID 或服务地址');
    return { content, usage, toolCalls: [...calls.values()].map(c => ({ id: c.id, name: c.name, args: safeJson(c.argsText) })) };
  } };
}
function safeJson(s) { try { return JSON.parse(s || '{}'); } catch { return {}; } }


/* ---------- Pollinations Classic anonymous (no key, download-and-use) ----------
   IMPORTANT: send NO Authorization header — any key triggers HTTP 402 on the
   anonymous tier. Limits: 1 concurrent, >=45s apart per IP, ~100/day,
   prompt <=16000 chars, reply <=1500 tokens, best-effort/no uptime guarantee. */
function trimForPollinations(messages, maxChars = 16000) {
  const msgs = messages.map(m => {
    let content = ATTACHMENTS_LIB ? ATTACHMENTS_LIB.messageText(m) : String(m.content || '');
    if (ATTACHMENTS_LIB && ATTACHMENTS_LIB.imagesOf(m).length)
      content += '\n（注：免费通道是纯文本通道，图片未发送；看图请切换 Gemini / OpenAI / Claude 等支持图片的模型。）';
    return { role: m.role === 'tool' ? 'user' : m.role, content };
  });
  let total = msgs.reduce((n, m) => n + m.content.length, 0);
  // Drop oldest non-system messages first; always keep system + latest user turn.
  while (total > maxChars && msgs.length > 2) {
    const idx = msgs.findIndex((m, i) => m.role !== 'system' && i < msgs.length - 1);
    if (idx < 0) break;
    total -= msgs[idx].content.length; msgs.splice(idx, 1);
  }
  if (total > maxChars) { // last resort: truncate the longest message from the head
    const last = msgs[msgs.length - 1];
    const over = total - maxChars;
    if (last.content.length > over) last.content = last.content.slice(over);
    else last.content = last.content.slice(-maxChars);
  }
  return msgs;
}
function pollinationsError(status, bodyText, retryAfter) {
  let wait = '';
  const secs = parseInt(retryAfter, 10);
  if (Number.isFinite(secs) && secs > 0) wait = '请等约 ' + secs + ' 秒再试。';
  if (status === 402 || status === 429)
    return new Error('免费通道限流中（匿名免费额度：两次请求至少间隔约 45 秒、每天最多约 100 次）。' + (wait || '请稍等一会儿再发送。') + '想不限量可用本地 Ollama，或在设置里免费领 Gemini Key 升级。');
  if (status >= 500)
    return new Error('免费通道暂时不可用（HTTP ' + status + '，该通道为尽力而为服务、无可用性保障）。请稍后重试，或切换到本地 Ollama / Gemini 免费 Key。');
  return new Error('免费通道请求失败 HTTP ' + status + ': ' + String(bodyText || '').slice(0, 300));
}
function pollinationsProvider(cfg, fetchImpl) {
  const doFetch = fetchImpl || fetch;
  return { async chat({ messages, temperature, onToken, onStatus, signal }) {
    if (onStatus) onStatus('免费通道排队中…（匿名免费通道同一时间只处理 1 个请求，可能需要等一会儿）');
    const timer = onStatus ? setTimeout(() => onStatus('免费通道仍在排队…请耐心等待，或点停止后切换 Ollama / Gemini'), 15000) : null;
    let res;
    try {
      res = await doFetch(cfg.baseUrl.replace(/\/$/, '') + '/openai', {
        method: 'POST', signal,
        headers: { 'content-type': 'application/json' }, // NO Authorization: any key -> 402
        body: JSON.stringify({ model: cfg.model || 'openai-fast', temperature,
          max_tokens: 1500, stream: true,
          messages: trimForPollinations(messages) }), // tools intentionally not sent
      });
    } finally { if (timer) clearTimeout(timer); }
    if (!res.ok) throw pollinationsError(res.status, await res.text().catch(() => ''),
      res.headers && res.headers.get ? res.headers.get('retry-after') : null);
    const ctype = (res.headers && res.headers.get ? res.headers.get('content-type') : '') || '';
    let content = '', usage = null;
    if (ctype.includes('text/event-stream')) {
      await readLines(res, line => {
        if (!line.startsWith('data:')) return;
        const data = line.slice(5).trim(); if (data === '[DONE]') return;
        let j; try { j = JSON.parse(data); } catch { return; }
        if (j.usage) usage = j.usage;
        const d = j.choices && j.choices[0] && (j.choices[0].delta || j.choices[0].message);
        if (d && d.content) { content += d.content; if (onToken) onToken(d.content); }
      });
    } else {
      const j = await res.json();
      usage = j.usage || null;
      content = (j.choices && j.choices[0] && j.choices[0].message && j.choices[0].message.content) || j.content || '';
      if (content && onToken) onToken(content);
    }
    if (!content) throw new Error('免费通道返回了空回复，请稍后重试，或切换到本地 Ollama / Gemini 免费 Key。');
    return { content, usage, toolCalls: [] };
  } };
}

/* ---------- Ollama local check (long-term free route) ---------- */
async function checkOllama(baseUrl, fetchImpl) {
  const doFetch = fetchImpl || fetch;
  const base = String(baseUrl || 'http://localhost:11434').replace(/\/$/, '');
  const ctrl = new AbortController();
  const timer = setTimeout(() => ctrl.abort(), 3000);
  try {
    const res = await doFetch(base + '/api/tags', { signal: ctrl.signal });
    if (!res.ok) return { ok: false, models: [], error: 'HTTP ' + res.status };
    const j = await res.json();
    return { ok: true, models: (j.models || []).map(m => m.name).filter(Boolean) };
  } catch (e) {
    return { ok: false, models: [], error: e.name === 'AbortError' ? '连接超时' : e.message };
  } finally { clearTimeout(timer); }
}

/* ---------- Anthropic Claude ---------- */
function anthropicProvider(cfg) {
  return { async chat({ messages, tools, temperature, onToken, signal }) {
    const system = messages.filter(m => m.role === 'system').map(m => m.content).join('\n');
    const msgs = [];
    for (const m of messages) {
      if (m.role === 'system') continue;
      if (m.role === 'tool') { msgs.push({ role: 'user', content: [{ type: 'tool_result', tool_use_id: m.toolCallId, content: m.content }] }); continue; }
      const blocks = [];
      for (const a of (ATTACHMENTS_LIB ? ATTACHMENTS_LIB.imagesOf(m) : [])) {
        const parts = ATTACHMENTS_LIB.dataUrlParts(a.dataUrl);
        if (parts) blocks.push({ type: 'image', source: { type: 'base64', media_type: parts.mime, data: parts.base64 } });
      }
      const mtext = ATTACHMENTS_LIB ? ATTACHMENTS_LIB.messageText(m) : m.content;
      if (mtext) blocks.push({ type: 'text', text: mtext });
      for (const c of m.toolCalls || []) blocks.push({ type: 'tool_use', id: c.id, name: c.name, input: c.args || {} });
      msgs.push({ role: m.role, content: blocks.length ? blocks : '' });
    }
    const res = await fetch(cfg.baseUrl.replace(/\/$/, '') + '/v1/messages', {
      method: 'POST', signal,
      headers: { 'content-type': 'application/json', 'x-api-key': cfg.apiKey, 'anthropic-version': '2023-06-01', 'anthropic-dangerous-direct-browser-access': 'true' },
      body: JSON.stringify({ model: cfg.model, system: system || undefined, messages: msgs, temperature, max_tokens: 4096, stream: true,
        tools: tools.length ? tools.map(t => ({ name: t.name, description: t.description, input_schema: t.parameters })) : undefined }),
    });
    await ensureOk(res);
    let content = '', usage = null; const calls = []; let cur = null;
    await readLines(res, line => {
      if (!line.startsWith('data:')) return;
      let j; try { j = JSON.parse(line.slice(5)); } catch { return; }
      if (j.type === 'message_start' && j.message && j.message.usage) usage = j.message.usage;
      if (j.type === 'content_block_start' && j.content_block.type === 'tool_use') cur = { id: j.content_block.id, name: j.content_block.name, argsText: '' };
      if (j.type === 'content_block_delta') {
        if (j.delta.type === 'text_delta') { content += j.delta.text; if (onToken) onToken(j.delta.text); }
        if (j.delta.type === 'input_json_delta' && cur) cur.argsText += j.delta.partial_json;
      }
      if (j.type === 'content_block_stop' && cur) { calls.push({ id: cur.id, name: cur.name, args: safeJson(cur.argsText) }); cur = null; }
      if (j.type === 'message_delta' && j.usage) usage = Object.assign({}, usage, j.usage);
    });
    return { content, usage, toolCalls: calls };
  } };
}

/* ---------- Google Gemini ---------- */
function geminiProvider(cfg) {
  return { async chat({ messages, tools, temperature, onToken, signal }) {
    const system = messages.filter(m => m.role === 'system').map(m => m.content).join('\n');
    const contents = [];
    for (const m of messages) {
      if (m.role === 'system') continue;
      if (m.role === 'tool') { contents.push({ role: 'user', parts: [{ functionResponse: { name: m.name, response: { result: m.content } } }] }); continue; }
      const parts = [];
      for (const a of (ATTACHMENTS_LIB ? ATTACHMENTS_LIB.imagesOf(m) : [])) {
        const dp = ATTACHMENTS_LIB.dataUrlParts(a.dataUrl);
        if (dp) parts.push({ inlineData: { mimeType: dp.mime, data: dp.base64 } });
      }
      const gtext = ATTACHMENTS_LIB ? ATTACHMENTS_LIB.messageText(m) : m.content;
      if (gtext) parts.push({ text: gtext });
      for (const c of m.toolCalls || []) parts.push({ functionCall: { name: c.name, args: c.args || {} } });
      contents.push({ role: m.role === 'assistant' ? 'model' : 'user', parts });
    }
    const url = cfg.baseUrl.replace(/\/$/, '') + '/models/' + encodeURIComponent(cfg.model) + ':streamGenerateContent?alt=sse';
    const res = await fetch(url, { method: 'POST', signal, headers: { 'content-type': 'application/json','x-goog-api-key':cfg.apiKey },
      body: JSON.stringify({ contents, generationConfig: { temperature },
        systemInstruction: system ? { parts: [{ text: system }] } : undefined,
        tools: tools.length ? [{ functionDeclarations: tools.map(t => ({ name: t.name, description: t.description, parameters: t.parameters })) }] : undefined }) });
    await ensureOk(res);
    let content = '', usage = null; const calls = [];
    await readLines(res, line => {
      if (!line.startsWith('data:')) return;
      let j; try { j = JSON.parse(line.slice(5)); } catch { return; }
      if (j.usageMetadata) usage = j.usageMetadata;
      const parts = j.candidates && j.candidates[0] && j.candidates[0].content && j.candidates[0].content.parts || [];
      for (const p of parts) {
        if (p.text) { content += p.text; if (onToken) onToken(p.text); }
        if (p.functionCall) calls.push({ id: 'gemini_' + calls.length, name: p.functionCall.name, args: p.functionCall.args || {} });
      }
    });
    return { content, usage, toolCalls: calls };
  } };
}

/* ---------- Ollama (local) ---------- */
function ollamaProvider(cfg) {
  return { async chat({ messages, tools, temperature, onToken, signal }) {
    const res = await fetch(cfg.baseUrl.replace(/\/$/, '') + '/api/chat', {
      method: 'POST', signal, headers: { 'content-type': 'application/json' },
      body: JSON.stringify({ model: cfg.model, stream: true, options: { temperature },
        messages: messages.map(m => {
          const imgs = ATTACHMENTS_LIB ? ATTACHMENTS_LIB.imagesOf(m).map(a => (ATTACHMENTS_LIB.dataUrlParts(a.dataUrl) || {}).base64).filter(Boolean) : [];
          const out = { role: m.role === 'tool' ? 'tool' : m.role, content: ATTACHMENTS_LIB ? ATTACHMENTS_LIB.messageText(m) : (m.content || '') };
          if (imgs.length) out.images = imgs; // vision models only (e.g. llava)
          return out;
        }),
        tools: tools.length ? tools.map(t => ({ type: 'function', function: { name: t.name, description: t.description, parameters: t.parameters } })) : undefined }),
    });
    await ensureOk(res);
    let content = ''; const calls = [];
    await readLines(res, line => {
      let j; try { j = JSON.parse(line); } catch { return; }
      const m = j.message || {};
      if (m.content) { content += m.content; if (onToken) onToken(m.content); }
      for (const tc of m.tool_calls || []) calls.push({ id: 'ollama_' + calls.length, name: tc.function.name, args: tc.function.arguments || {} });
    });
    return { content, usage: null, toolCalls: calls };
  } };
}

/* ---------- Demo mock: works with no key, exercises the tool loop ---------- */
function mockProvider() {
  return { async chat({ messages, tools, onToken, signal }) {
    const last = messages[messages.length - 1];
    let reply, toolCalls = [];
    if (last.role === 'tool') {
      reply = '计算或查询的结果是 **' + last.content + '**。';
    } else {
      const text = last.content || '';
      const calc = /(\(?[0-9][0-9\s.+\-*/%^()]*[0-9)])/.exec(text);
      if (tools.some(t => t.name === 'calculator') && calc && /[+\-*/^%]/.test(calc[1])) {
        toolCalls = [{ id: 'demo_1', name: 'calculator', args: { expression: calc[1].trim() } }];
        reply = '我来用计算器工具算一下…';
      } else if (tools.some(t => t.name === 'current_time') && /(时间|几点|日期|time)/i.test(text)) {
        toolCalls = [{ id: 'demo_1', name: 'current_time', args: {} }];
        reply = '我来查一下当前时间…';
      } else {
        const attNote = (last.attachments && last.attachments.length)
        ? '\n\n📎 收到 ' + last.attachments.length + ' 个附件：' + last.attachments.map(a => a.name).join('、') +
          '。演示模式不真正解析；切到 Gemini / OpenAI / Claude 可看图，文本文件内容会随消息发给模型。' : '';
      reply = '当前为**离线演示**。试试输入「计算 (12+8)*3」或「现在几点」。如需生成内容，请在输入框左下方选择模型。' + attNote;
      }
    }
    if (onToken) for (const ch of reply.match(/.{1,4}/gs) || []) { signal?.throwIfAborted(); onToken(ch); await new Promise(r => setTimeout(r, 8)); }
    return { content: reply, toolCalls, usage: { total_tokens: 42 } };
  } };
}

function createProvider(preset, cfg, deps = {}) {
  const full = Object.assign({}, preset, cfg);
  if (!full.baseUrl) full.baseUrl = preset.baseUrl;
  switch (preset.kind) {
    case 'mock': return mockProvider();
    case 'anthropic': return anthropicProvider(full);
    case 'gemini': return geminiProvider(full);
    case 'ollama': return ollamaProvider(full);
    case 'pollinations': return pollinationsProvider(full, deps.fetch);
    case 'freechain': return { async chat(args) {
      try { return await pollinationsProvider(full, deps.fetch).chat(args); }
      catch (e) {
        if (args.signal && args.signal.aborted) throw e;
        if (args.onStatus) args.onStatus('免费主通道限流，自动切换备用免费通道 LLM7…');
        try { return await openAIProvider({ baseUrl: 'https://api.llm7.io/v1', model: 'default', apiKey: '' }, deps.fetch).chat(Object.assign({}, args, { tools: [],messages:trimForPollinations(args.messages) })); }
        catch (e2) { throw new Error(e.message + '（备用通道 LLM7 也不可用：' + String(e2.message || e2).slice(0, 160) + '）'); }
      } } };
    default: return openAIProvider(full, deps.fetch);
  }
}
const PROVIDERS_API = { PRESETS, createProvider, toOpenAI, safeJson, trimForPollinations, pollinationsError, checkOllama };
if (typeof module === 'object' && module.exports) module.exports = PROVIDERS_API;
if (typeof self !== 'undefined') self.LilGreeProviders = PROVIDERS_API;
