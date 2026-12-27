'use strict';
/* Web build: window.api shim with the same interface as Electron preload.
 * Everything stays in this browser: state/accounts in localStorage, keys in memory,
 * chat goes browser -> provider directly (Pollinations free / BYOK keys).
 * Keys are never uploaded to any LilGree server (there is none). */
(function () {
  const LS = { state: 'lilgree.chatgpt.state', keys: 'lilgree.chatgpt.keys', accounts: 'lilgree.chatgpt.accounts' };
  const read = (k, fb) => { try { const v = JSON.parse(localStorage.getItem(k)); return v ?? fb; } catch { return fb; } };
  const write = (k, v) => { try { localStorage.setItem(k, JSON.stringify(v)); } catch (e) {
    throw e; } };
  const volatileKeys=new Map();
  const profile=()=>loadAccounts().currentUserId||'guest';
  const P = window.LilGreeProviders;
  window.addEventListener('storage',e=>{
    if(e.key===LS.accounts&&JSON.parse(e.oldValue)?.currentUserId!==JSON.parse(e.newValue)?.currentUserId)location.reload();
  });
  const handlers = new Set();
  const runs = new Map();
  const emit = ev => handlers.forEach(fn => fn(ev));

  /* --- local accounts (PBKDF2 in localStorage; desktop uses scrypt) --- */
  async function hashPw(salt, password) {
    const enc=new TextEncoder();
    const key=await crypto.subtle.importKey('raw',enc.encode(password),'PBKDF2',false,['deriveBits']);
    const buf=await crypto.subtle.deriveBits({name:'PBKDF2',hash:'SHA-256',salt:enc.encode(salt),iterations:600000},key,256);
    return [...new Uint8Array(buf)].map(b => b.toString(16).padStart(2, '0')).join('');
  }
  const loadAccounts = () => { const s = read(LS.accounts, null);
    return (s && Array.isArray(s.users)) ? s : { users: [], currentUserId: null }; };
  const sanitizeAvatar = v => (v && String(v).length <= 400000 &&
    /^data:image\/(png|jpeg|webp);base64,[A-Za-z0-9+/=]+$/.test(String(v))) ? String(v) : null;
  const pub = u => u ? { id: u.id, username: u.username, displayName: u.displayName,
    emoji: u.emoji || null, color: u.color || '#0a84ff',
    avatarDataUrl: sanitizeAvatar(u.avatarDataUrl) } : null;
  const accountView = s => ({ current: pub(s.users.find(u => u.id === s.currentUserId)),
    users: s.users.map(pub) });

  /* --- web tools: calculator + time only (no local filesystem in browser) --- */
  const webTools = [
    { name: 'calculator', description: '计算数学表达式', parameters: { type: 'object',
      properties: { expression: { type: 'string' } }, required: ['expression'] },
      run: a => calculate(a.expression) },
    { name: 'current_time', description: '获取当前时间', parameters: { type: 'object', properties: {} },
      run: () => new Date().toLocaleString('zh-CN') },
  ];

  async function runChat(req) {
    const { runId, providerId, model, baseUrl, systemPrompt, history, temperature, toolsEnabled, maxIterations } = req;
    const preset = P.PRESETS.find(p => p.id === providerId) || P.PRESETS[0];
    const keys = volatileKeys.get(profile())||{};
    const provider = P.createProvider(preset,
      { apiKey: keys[providerId] || '', baseUrl: baseUrl || preset.baseUrl, model });
    const controller = new AbortController(); runs.set(runId, controller);
    const send = (type, payload) => emit({ runId, type, ...payload });
    try {
      const messages = [];
      if (systemPrompt) messages.push({ role: 'system', content: systemPrompt });
      messages.push(...history);
      const tools = (toolsEnabled && !preset.noTools) ? webTools : [];
      const byName = new Map(tools.map(t => [t.name, t]));
      const maxIter = Math.min(Math.max(maxIterations || 8, 1), 20);
      let usage = null, finalText = '';
      for (let iter = 0; iter <= maxIter; iter++) {
        const res = await provider.chat({ messages, tools, temperature,
          signal: controller.signal,
          onToken: t => send('token', { text: t }),
          onStatus: m => send('status', { message: m }) });
        if (res.usage) usage = res.usage;
        finalText = res.content || '';
        const calls = res.toolCalls || [];
        messages.push({ role: 'assistant', content: finalText, toolCalls: calls.length ? calls : undefined });
        if (!calls.length || iter === maxIter) break;
        for (const call of calls) {
          send('tool_start', { name: call.name, args: call.args });
          let out;
          try { const t = byName.get(call.name); if (!t) throw new Error('网页版不支持工具 ' + call.name);
            out = String(await t.run(call.args || {})); }
          catch (e) { out = '工具执行失败: ' + e.message; }
          send('tool_end', { name: call.name, result: out.slice(0, 2000) });
          messages.push({ role: 'tool', content: out, toolCallId: call.id, name: call.name });
        }
      }
      send('done', { content: finalText, usage, iterations: 0 });
      return { ok: true };
    } catch (err) {
      let msg = err.name === 'AbortError' ? '已停止生成' : err.message;
      if (/Failed to fetch|NetworkError|Load failed/i.test(msg))
        msg = '网络错误：浏览器连不上该供应商域名。若在受限网络，请开启代理/VPN 后重试，或下载桌面版。';
      send('error', { message: msg });
      return { ok: false, error: msg };
    } finally { runs.delete(runId); }
  }

  window.api = {
    isWeb: true,
    getState: async () => read(LS.state+'.'+profile(),null),
    saveState: async s => { write(LS.state+'.'+profile(),s); return true; },
    presets: async () => P.PRESETS,
    getKeys: async () => ({ keys: volatileKeys.get(profile())||{}, encrypted: false }),
    saveKeys: async k => { volatileKeys.set(profile(),k); return false; },
    workspacePath: async () => '网页版无本地工作区（文件工具仅桌面版）',
    getAccount: async () => accountView(loadAccounts()),
    registerAccount: async ({ username, password, displayName }) => {
      username = String(username || '').trim();
      if (username.length < 2 || username.length > 24) return { ok: false, error: '用户名需 2–24 位' };
      if (!password || password.length < 6) return { ok: false, error: '密码至少 6 位' };
      const s = loadAccounts();
      if (s.users.some(u => u.username.toLowerCase() === username.toLowerCase()))
        return { ok: false, error: '用户名已被注册' };
      const salt = [...crypto.getRandomValues(new Uint8Array(16))].map(b => b.toString(16).padStart(2, '0')).join('');
      const user = { id: Date.now().toString(36), username, displayName: displayName || username,
        emoji: null, color: '#0a84ff', avatarDataUrl: null, salt, hash: await hashPw(salt, password) };
      s.users.push(user); s.currentUserId = user.id; write(LS.accounts, s);
      return { ok: true, ...accountView(s) };
    },
    loginAccount: async (username, password) => {
      const s = loadAccounts();
      const u = s.users.find(x => x.username.toLowerCase() === String(username || '').trim().toLowerCase());
      if (!u || (await hashPw(u.salt, password || '')) !== u.hash)
        return { ok: false, error: '用户名或密码不正确' };
      s.currentUserId = u.id; write(LS.accounts, s);
      return { ok: true, ...accountView(s) };
    },
    logoutAccount: async () => { const s = loadAccounts(); s.currentUserId = null;
      write(LS.accounts, s); return accountView(s); },
    updateAccount: async patch => { const s = loadAccounts();
      const u = s.users.find(x => x.id === s.currentUserId);
      if (!u) return { ok: false, error: '未登录' };
      if (patch.displayName) u.displayName = String(patch.displayName).trim().slice(0, 24) || u.displayName;
      if ('emoji' in patch) u.emoji = String(patch.emoji || '').slice(0, 4) || null;
      if (/^#[0-9a-f]{6}$/i.test(patch.color || '')) u.color = patch.color;
      if ('avatarDataUrl' in patch) u.avatarDataUrl = sanitizeAvatar(patch.avatarDataUrl);
      write(LS.accounts, s); return { ok: true, ...accountView(s) }; },
    checkOllama: async baseUrl => {
      try { return await P.checkOllama(baseUrl || 'http://localhost:11434'); }
      catch (e) { return { ok: false, models: [], error: e.message }; }
    },
    exportFile: async (name, content) => {
      const a = document.createElement('a');
      a.href = URL.createObjectURL(new Blob([content], { type: 'text/plain;charset=utf-8' }));
      a.download = name; a.click(); setTimeout(() => URL.revokeObjectURL(a.href), 4000);
      return name;
    },
    runChat,
    stopChat: runId => { const c = runs.get(runId); if (c) c.abort(); },
    answerApproval: () => {},
    onChatEvent: fn => handlers.add(fn),
  };
})();
