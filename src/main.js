'use strict';
const { app, BrowserWindow, ipcMain, safeStorage, dialog, shell } = require('electron');
const fs = require('fs');
const path = require('path');
const { PRESETS, createProvider, checkOllama } = require('./lib/providers');
const { createTools } = require('./lib/tools');
const { runAgent } = require('./lib/harness');
const accountsLib = require('./lib/accounts');

let win = null;
const profileDir=()=> {
  const id=loadAccounts().currentUserId;
  return path.join(app.getPath('userData'),'profiles',/^u_[a-f0-9]+$/.test(id)?id:'guest');
};
const dataFile = () => path.join(profileDir(), 'data.json');
const keysFile = () => path.join(profileDir(), 'keys.json');
const accountsFile = () => path.join(app.getPath('userData'), 'accounts.json');
const workspaceDir = () => { const d = path.join(profileDir(), 'workspace'); fs.mkdirSync(d, { recursive: true }); return d; };

function readJson(file, fallback) { try { return JSON.parse(fs.readFileSync(file, 'utf8')); } catch { return fallback; } }
function writeJson(file, obj) { fs.mkdirSync(path.dirname(file), { recursive: true }); fs.writeFileSync(file+'.tmp', JSON.stringify(obj),{mode:0o600}); fs.renameSync(file+'.tmp',file); }

/* API keys: encrypted with OS keychain via safeStorage when available.
   Fallback (some Linux setups without a keyring) stores base64 and is flagged in UI. */
function loadKeys() {
  const raw = readJson(keysFile(), {});
  const out = {};
  for (const [k, v] of Object.entries(raw)) {
    try { out[k] = v.enc ? safeStorage.decryptString(Buffer.from(v.value, 'base64')) : Buffer.from(v.value, 'base64').toString('utf8'); }
    catch { out[k] = ''; }
  }
  return out;
}
function saveKeys(keys) {
  const enc = safeStorage.isEncryptionAvailable();
  if(!enc&&Object.values(keys).some(Boolean)) throw Error('密钥服务不可用');
  const raw = {};
  for (const [k, v] of Object.entries(keys)) {
    if (!v) continue;
    raw[k] = enc ? { enc: true, value: safeStorage.encryptString(v).toString('base64') }
                 : { enc: false, value: Buffer.from(v, 'utf8').toString('base64') };
  }
  writeJson(keysFile(), raw);
  return enc;
}

const runs = new Map();       // runId -> AbortController
const approvals = new Map();  // approvalId -> resolve

function createWindow() {
  win = new BrowserWindow({
    width: 1240, height: 820, minWidth: 860, minHeight: 560,
    title: 'LilGree Agent ChatGPT', backgroundColor: '#fffefa', autoHideMenuBar:true,
    titleBarStyle: 'default',
    webPreferences: { preload: path.join(__dirname, 'preload.js'), contextIsolation: true, nodeIntegration: false, sandbox: true },
  });
  win.loadFile(path.join(__dirname, 'renderer', 'index.html'));
  if (process.env.GREE_SCREENSHOT) { // dev: capture UI screenshot then quit
    win.webContents.once('did-finish-load', () => setTimeout(async () => {
      const ready=await win.webContents.executeJavaScript("Boolean(document.querySelector('#tree .agent') && document.querySelector('#greeting').textContent)");
      if(!ready){app.exit(1);return;}
      const img = await win.webContents.capturePage();
      fs.writeFileSync(process.env.GREE_SCREENSHOT, img.toPNG());
      app.quit();
    }, 1500));
  }
  win.webContents.on('will-navigate',e=>e.preventDefault());
  win.webContents.session.setPermissionRequestHandler((_wc,_permission,cb)=>cb(false));
  win.webContents.setWindowOpenHandler(({ url }) => { if(/^https?:\/\//i.test(url)) shell.openExternal(url); return { action: 'deny' }; });
}
app.whenReady().then(createWindow);
app.on('window-all-closed', () => { if (process.platform !== 'darwin') app.quit(); });
app.on('activate', () => { if (BrowserWindow.getAllWindows().length === 0) createWindow(); });

ipcMain.handle('state:get', () => readJson(dataFile(), null));
ipcMain.handle('state:save', (_e, state) => { writeJson(dataFile(), state); return true; });
ipcMain.handle('presets', () => PRESETS);
/* Local accounts: hashed passwords only, stored in userData, never uploaded. */
const loadAccounts = () => { const s = readJson(accountsFile(), null);
  return (s && Array.isArray(s.users)) ? s : { users: [], currentUserId: null }; };
const saveAccounts = s => writeJson(accountsFile(), s);
const accountView = s => ({ current: accountsLib.publicProfile(s.users.find(u => u.id === s.currentUserId)),
  users: s.users.map(accountsLib.publicProfile) });
ipcMain.handle('account:get', () => accountView(loadAccounts()));
ipcMain.handle('account:register', (_e, input) => { const s = loadAccounts();
  try { accountsLib.register(s, input || {}); saveAccounts(s); return { ok: true, ...accountView(s) }; }
  catch (err) { return { ok: false, error: err.message }; } });
ipcMain.handle('account:login', (_e, { username, password }) => { const s = loadAccounts();
  try { accountsLib.login(s, username, password); saveAccounts(s); return { ok: true, ...accountView(s) }; }
  catch (err) { return { ok: false, error: err.message }; } });
ipcMain.handle('account:logout', () => { const s = loadAccounts(); s.currentUserId = null; saveAccounts(s); return accountView(s); });
ipcMain.handle('account:update', (_e, patch) => { const s = loadAccounts();
  const u = s.users.find(x => x.id === s.currentUserId); if (!u) return { ok: false, error: '未登录' };
  if (patch.displayName) u.displayName = String(patch.displayName).trim().slice(0, 24) || u.displayName;
  if ('emoji' in patch) u.emoji = String(patch.emoji || '').slice(0, 4) || null;
  if (/^#[0-9a-f]{6}$/i.test(patch.color || '')) u.color = patch.color;
  if ('avatarDataUrl' in patch) u.avatarDataUrl = accountsLib.sanitizeAvatar(patch.avatarDataUrl);
  saveAccounts(s); return { ok: true, ...accountView(s) }; });
ipcMain.handle('keys:get', () => ({ keys: loadKeys(), encrypted: safeStorage.isEncryptionAvailable() }));
ipcMain.handle('keys:save', (_e, keys) => saveKeys(keys));
ipcMain.handle('workspace:path', () => workspaceDir());
ipcMain.handle('ollama:check', async (_e, baseUrl) => {
  const base = String(baseUrl || 'http://localhost:11434');
  if (!/^http:\/\/(localhost|127\.0\.0\.1)(:\d+)?\/?$/.test(base))
    return { ok: false, models: [], error: '只检测本机 Ollama（localhost）' };
  return checkOllama(base);
});
ipcMain.handle('export:file', async (_e, { name, content }) => {
  const r = await dialog.showSaveDialog(win, { defaultPath: name });
  if (r.canceled) return null;
  fs.writeFileSync(r.filePath, content, 'utf8');
  return r.filePath;
});
ipcMain.on('approval:answer', (_e, { id, ok }) => { const fn = approvals.get(id); if (fn) { approvals.delete(id); fn(!!ok); } });
ipcMain.on('chat:stop', (_e, runId) => { const c = runs.get(runId); if (c) c.abort(); });

ipcMain.handle('chat:run', async (e, req) => {
  const { runId, providerId, model, baseUrl, systemPrompt, history, temperature, toolsEnabled, maxIterations } = req;
  const preset = PRESETS.find(p => p.id === providerId) || PRESETS[0];
  const keys = loadKeys();
  const provider = createProvider(preset, { apiKey: keys[providerId] || '', baseUrl: baseUrl || preset.baseUrl, model });
  const send = (type, payload) => { if (!e.sender.isDestroyed()) e.sender.send('chat:event', { runId, type, ...payload }); };
  const approve = (action) => new Promise(resolve => {
    const id = 'ap_' + Date.now() + '_' + Math.random().toString(36).slice(2, 8);
    if(controller.signal.aborted)return resolve(false);
    const denied=()=>{if(approvals.delete(id))resolve(false);};
    controller.signal.addEventListener('abort',denied,{once:true});
    approvals.set(id, resolve);
    send('approval', { approvalId: id, action });
    setTimeout(() => { if (approvals.has(id)) { approvals.delete(id); resolve(false); } }, 120000);
  });
  const tools = (toolsEnabled && !preset.noTools) ? createTools({ workspaceDir: workspaceDir(), approve }) : [];
  const controller = new AbortController();
  runs.set(runId, controller);
  try {
    const messages = [];
    if (systemPrompt) messages.push({ role: 'system', content: systemPrompt });
    messages.push(...history);
    const result = await runAgent({
      provider, messages, tools, temperature,
      maxIterations: Math.min(Math.max(maxIterations || 8, 1), 20),
      signal: controller.signal,
      onToken: t => send('token', { text: t }),
      onEvent: ev => send(ev.type, ev),
    });
    send('done', { content: result.content, usage: result.usage, iterations: result.iterations });
    return { ok: true };
  } catch (err) {
    send('error', { message: err.name === 'AbortError' ? '已停止生成' : err.message });
    return { ok: false, error: err.message };
  } finally { runs.delete(runId); }
});
