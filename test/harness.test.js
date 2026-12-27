'use strict';
const test = require('node:test');
const assert = require('node:assert');
const fs = require('fs'); const os = require('os'); const path = require('path');
const { calculate, createTools, stripHtml } = require('../src/lib/tools');
const { runAgent } = require('../src/lib/harness');
const { createProvider, PRESETS, toOpenAI, trimForPollinations, pollinationsError, checkOllama } = require('../src/lib/providers');

test('calculator: precedence, functions, rejects junk', () => {
  assert.strictEqual(calculate('(12+8)*3^2'), 180);
  assert.strictEqual(calculate('sqrt(144)+abs(-2)'), 14);
  assert.ok(Math.abs(calculate('pi*2') - Math.PI * 2) < 1e-9);
  assert.throws(() => calculate('1;process.exit()'));
  assert.throws(() => calculate('foo(1)'));
});

test('stripHtml removes tags/scripts', () => {
  assert.strictEqual(stripHtml('<p>hi<script>x()</script> <b>there</b></p>'), 'hi there');
});

test('file tools are workspace-scoped and writes need approval', async () => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'gree-'));
  let approved = false;
  const tools = createTools({ workspaceDir: dir, approve: async () => approved });
  const write = tools.find(t => t.name === 'file_write');
  await assert.rejects(() => write.run({ path: 'a.txt', content: 'x' }), /拒绝/);
  approved = true;
  await write.run({ path: 'sub/a.txt', content: 'hello' });
  assert.strictEqual(fs.readFileSync(path.join(dir, 'sub/a.txt'), 'utf8'), 'hello');
  await assert.rejects(() => write.run({ path: '../escape.txt', content: 'x' }), /超出工作区/);
  const read = tools.find(t => t.name === 'file_read');
  assert.strictEqual(await read.run({ path: 'sub/a.txt' }), 'hello');
});

test('harness loops tools until final answer (mock provider)', async () => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'gree-'));
  const tools = createTools({ workspaceDir: dir, approve: async () => true });
  const provider = createProvider(PRESETS.find(x => x.id === 'demo'), {});
  const events = [];
  const res = await runAgent({ provider, tools,
    messages: [{ role: 'user', content: '计算 (12+8)*3' }],
    onEvent: e => events.push(e.type) });
  assert.match(res.content, /60/);
  assert.deepStrictEqual(events, ['tool_start', 'tool_end']);
  assert.strictEqual(res.usage.total_tokens, 42);
});

test('harness respects maxIterations', async () => {
  const looper = { async chat() { return { content: '', toolCalls: [{ id: 'x', name: 'calculator', args: { expression: '1+1' } }] }; } };
  const tools = createTools({ workspaceDir: os.tmpdir(), approve: async () => true });
  const res = await runAgent({ provider: looper, tools, maxIterations: 2, messages: [{ role: 'user', content: 'go' }] });
  assert.match(res.content, /工具调用上限/);
});

test('toOpenAI converts tool messages', () => {
  const out = toOpenAI([
    { role: 'assistant', content: '', toolCalls: [{ id: 'c1', name: 'calculator', args: { expression: '1+1' } }] },
    { role: 'tool', content: '2', toolCallId: 'c1', name: 'calculator' },
  ]);
  assert.strictEqual(out[0].tool_calls[0].function.name, 'calculator');
  assert.strictEqual(out[1].tool_call_id, 'c1');
});

test('presets cover required providers', () => {
  const ids = PRESETS.map(p => p.id);
  for (const id of ['pollinations', 'demo', 'openai', 'deepseek', 'xai', 'moonshot', 'anthropic', 'gemini', 'groq', 'openrouter', 'ollama', 'custom'])
    assert.ok(ids.includes(id), id);
});

test('vendor badges, channels and free channel grouping', () => {
  for (const p of PRESETS) assert.ok(p.icon && p.vendor && p.channel && p.color, p.id);
  assert.deepStrictEqual(PRESETS.filter(p => p.channel === 'free').map(p => p.id),
    ['pollinations', 'gemini', 'groq', 'openrouter', 'llm7', 'sambanova', 'zhipu', 'siliconflow', 'bailian', 'cloudflare', 'mistral', 'ollama']);
  for (const id of ['openai', 'anthropic', 'deepseek', 'xai', 'moonshot']) {
    const p = PRESETS.find(x => x.id === id);
    assert.strictEqual(p.channel, 'vendor', id); assert.ok(p.keyUrl && p.models.length, id);
  }
});

test('free providers are labelled with key links', () => {
  for (const id of ['gemini', 'groq', 'openrouter', 'ollama']) {
    const p = PRESETS.find(x => x.id === id);
    assert.ok(p && p.free && p.keyUrl && p.note, id);
  }
  assert.ok(PRESETS.find(p => p.id === 'groq').models.includes('openai/gpt-oss-120b'));
  assert.ok(PRESETS.find(p => p.id === 'openrouter').models.every(m => m.endsWith(':free') || m === 'openrouter/free'));
});

test('pollinations preset is default no-key free channel', () => {
  const p = PRESETS[0];
  assert.strictEqual(p.id, 'pollinations');
  assert.ok(p.free && p.noKey && p.noTools);
  assert.strictEqual(p.baseUrl, 'https://text.pollinations.ai');
  assert.deepStrictEqual(p.models, ['openai-fast']);
});

test('pollinations sends NO Authorization header and parses JSON reply', async () => {
  let seen = null;
  const fakeFetch = async (url, opts) => {
    seen = { url, opts };
    return { ok: true, status: 200,
      headers: { get: () => 'application/json' },
      json: async () => ({ choices: [{ message: { content: '你好！' } }], usage: { total_tokens: 9 } }) };
  };
  const preset = PRESETS.find(x => x.id === 'pollinations');
  const provider = createProvider(preset, { model: 'openai-fast' }, { fetch: fakeFetch });
  const statuses = []; const tokens = [];
  const res = await provider.chat({ messages: [{ role: 'user', content: 'hi' }], tools: [{ name: 'calculator' }],
    onToken: t => tokens.push(t), onStatus: m => statuses.push(m) });
  assert.strictEqual(seen.url, 'https://text.pollinations.ai/openai');
  assert.ok(!('authorization' in seen.opts.headers) && !('Authorization' in seen.opts.headers));
  const body = JSON.parse(seen.opts.body);
  assert.strictEqual(body.model, 'openai-fast');
  assert.strictEqual(body.max_tokens, 1500);
  assert.ok(!('tools' in body));
  assert.strictEqual(res.content, '你好！');
  assert.deepStrictEqual(res.toolCalls, []);
  assert.ok(statuses[0].includes('排队'));
  assert.deepStrictEqual(tokens, ['你好！']);
});

test('pollinations parses SSE stream', async () => {
  const sse = 'data: {"choices":[{"delta":{"content":"你"}}]}\n\ndata: {"choices":[{"delta":{"content":"好"}}]}\n\ndata: [DONE]\n';
  const fakeFetch = async () => ({ ok: true, status: 200,
    headers: { get: () => 'text/event-stream' },
    body: new ReadableStream({ start(c) { c.enqueue(new TextEncoder().encode(sse)); c.close(); } }) });
  const preset = PRESETS.find(x => x.id === 'pollinations');
  const provider = createProvider(preset, { model: 'openai-fast' }, { fetch: fakeFetch });
  const res = await provider.chat({ messages: [{ role: 'user', content: 'hi' }], tools: [] });
  assert.strictEqual(res.content, '你好');
});

test('pollinations 402/429 gives friendly Chinese limit message', async () => {
  const fakeFetch = async () => ({ ok: false, status: 402,
    headers: { get: h => h === 'retry-after' ? '45' : null },
    text: async () => 'payment required' });
  const preset = PRESETS.find(x => x.id === 'pollinations');
  const provider = createProvider(preset, { model: 'openai-fast' }, { fetch: fakeFetch });
  await assert.rejects(() => provider.chat({ messages: [{ role: 'user', content: 'hi' }], tools: [] }),
    /免费通道限流中.*45 秒.*Ollama/);
  assert.match(pollinationsError(503, 'x').message, /暂时不可用/);
});

test('trimForPollinations caps prompt at 16000 chars keeping latest', () => {
  const msgs = [{ role: 'system', content: 'S'.repeat(100) },
    { role: 'user', content: 'A'.repeat(20000) },
    { role: 'assistant', content: 'B'.repeat(20000) },
    { role: 'user', content: '最新问题' }];
  const out = trimForPollinations(msgs);
  assert.ok(out.reduce((n, m) => n + m.content.length, 0) <= 16000);
  assert.strictEqual(out[out.length - 1].content, '最新问题');
  assert.strictEqual(out[0].role, 'system');
});

test('checkOllama lists local models / reports offline', async () => {
  const okFetch = async () => ({ ok: true, json: async () => ({ models: [{ name: 'qwen2.5:1.5b' }] }) });
  assert.deepStrictEqual(await checkOllama('http://localhost:11434', okFetch),
    { ok: true, models: ['qwen2.5:1.5b'] });
  const downFetch = async () => { throw new Error('ECONNREFUSED'); };
  const down = await checkOllama('http://localhost:11434', downFetch);
  assert.strictEqual(down.ok, false);
});

const accounts = require('../src/lib/accounts');
test('local accounts: register/login, hashed password, no plaintext', () => {
  const store = { users: [], currentUserId: null };
  const p = accounts.register(store, { username: 'gree', password: 'secret123', displayName: 'gree' });
  assert.strictEqual(p.username, 'gree');
  assert.strictEqual(store.currentUserId, p.id);
  assert.ok(!JSON.stringify(store).includes('secret123'), 'password must not be stored');
  assert.ok(store.users[0].salt && store.users[0].hash.length === 128);
  assert.throws(() => accounts.register(store, { username: 'GREE', password: 'secret123' }), /已被注册/);
  assert.throws(() => accounts.login(store, 'gree', 'wrong-pass'), /不正确/);
  store.currentUserId = null;
  assert.strictEqual(accounts.login(store, 'gree', 'secret123').id, p.id);
  assert.ok(!('hash' in accounts.publicProfile(store.users[0])));
});
test('custom avatar: sanitize data URL, persists in public profile', () => {
  const good = 'data:image/jpeg;base64,' + Buffer.from('fakejpeg').toString('base64');
  assert.strictEqual(accounts.sanitizeAvatar(good), good);
  assert.strictEqual(accounts.sanitizeAvatar('https://example.com/a.png'), null);
  assert.strictEqual(accounts.sanitizeAvatar('data:text/html;base64,PHNjcmlwdD4='), null);
  assert.strictEqual(accounts.sanitizeAvatar('data:image/png;base64,' + 'A'.repeat(400001)), null);
  assert.strictEqual(accounts.sanitizeAvatar(null), null);
  const store = { users: [], currentUserId: null };
  const p = accounts.register(store, { username: 'ava', password: 'secret123', avatarDataUrl: good });
  assert.strictEqual(p.avatarDataUrl, good);
  assert.strictEqual(accounts.publicProfile(store.users[0]).avatarDataUrl, good);
});
test('local accounts: validation', () => {
  assert.match(accounts.validateCredentials('a', 'secret123'), /用户名/);
  assert.match(accounts.validateCredentials('gree', '123'), /密码/);
  assert.strictEqual(accounts.validateCredentials('gree_1', 'secret123'), null);
});

const ATT = require('../src/lib/attachments');
test('attachments: classify + validate limits', () => {
  assert.strictEqual(ATT.classify({ name: 'a.png', type: 'image/png' }), 'image');
  assert.strictEqual(ATT.classify({ name: 'a.pdf', type: '' }), 'pdf');
  assert.strictEqual(ATT.classify({ name: 'a.csv', type: '' }), 'text');
  assert.strictEqual(ATT.classify({ name: 'a.exe', type: '' }), null);
  assert.match(ATT.validate({ name: 'a.png', type: 'image/png', size: 99e6 }, 0), /太大/);
  assert.match(ATT.validate({ name: 'a.txt', type: 'text/plain', size: 10 }, 5), /最多/);
  assert.strictEqual(ATT.validate({ name: 'a.txt', type: 'text/plain', size: 10 }, 0), null);
});
test('attachments: messageText embeds file text, pdf extraction', () => {
  const m = { role: 'user', content: '总结', attachments: [
    { kind: 'text', name: 'n.md', text: 'hello' }, { kind: 'image', name: 'p.png', dataUrl: 'data:image/png;base64,AA==' }] };
  assert.match(ATT.messageText(m), /附件文件：n\.md[\s\S]*hello/);
  assert.strictEqual(ATT.imagesOf(m).length, 1);
  assert.deepStrictEqual(ATT.dataUrlParts('data:image/png;base64,AA=='), { mime: 'image/png', base64: 'AA==' });
  assert.match(ATT.extractPdfText('BT (Hello PDF) Tj ET'), /Hello PDF/);
});
test('toOpenAI sends images as image_url parts + file text', () => {
  const out = toOpenAI([{ role: 'user', content: '看图', attachments: [
    { kind: 'image', name: 'p.png', dataUrl: 'data:image/png;base64,AA==' },
    { kind: 'text', name: 'a.txt', text: 'file-body' }] }]);
  assert.strictEqual(out[0].content[1].type, 'image_url');
  assert.match(out[0].content[0].text, /file-body/);
});
test('pollinations strips images with explanation, keeps file text', () => {
  const out = trimForPollinations([{ role: 'user', content: 'hi', attachments: [
    { kind: 'image', name: 'p.png', dataUrl: 'data:image/png;base64,AA==' },
    { kind: 'text', name: 'a.txt', text: 'file-body' }] }]);
  assert.match(out[0].content, /纯文本通道，图片未发送/);
  assert.match(out[0].content, /file-body/);
  assert.ok(!out[0].content.includes('base64'));
});
test('web build exists and reuses renderer', () => {
  for (const f of ['index.html', 'app.js', 'api.js', 'providers.js', 'attachments.js', 'styles.css'])
    assert.ok(fs.existsSync(path.join(__dirname, '..', 'web', f)), f);
  const html = fs.readFileSync(path.join(__dirname, '..', 'web', 'index.html'), 'utf8');
  assert.match(html, /api\.js/); assert.match(html, /attachBtn/);
});

test('desktop tools refuse unapproved reads and URL requests', async () => {
  const workspaceDir = fs.mkdtempSync(path.join(os.tmpdir(), 'lg-test-'));
  const tools=createTools({workspaceDir,approve:async()=>false,fetchImpl:()=>assert.fail('network')});
  const run=(name,args)=>tools.find(t=>t.name===name).run(args);
  await assert.rejects(run('file_read',{path:'test.txt'}),/拒绝/);
  await assert.rejects(run('web_fetch',{url:'https://example.org'}),/拒绝/);
});

test('limited free channel never forwards image data to fallback', async () => {
  const requests=[];
  const fetch=async (url,opts)=>{
    requests.push(JSON.parse(opts.body));
    return requests.length===1 ? new Response('',{status:429}) :
      new Response('data: {"choices":[{"delta":{"content":"ok"}}]}\n\n');
  };
  const provider=createProvider(PRESETS[0],{},{fetch});
  const reply=await provider.chat({messages:[{role:'user',content:'hello',attachments:[
    {kind:'image',dataUrl:'data:image/png;base64,QUJD',mime:'image/png'}]}],tools:[]});
  assert.equal(reply.content,'ok');
  assert.equal(requests.length,2);
  assert.doesNotMatch(JSON.stringify(requests),/base64/);
});

test('both static distributions match the app and include every script',()=>{
  for(const dest of ['docs','web']){
    const html=fs.readFileSync(dest+'/index.html','utf8');
    for(const [,script] of html.matchAll(/<script src="([^"]+)"/g))assert.ok(fs.existsSync(dest+'/'+script));
    for(const f of ['app.js','collab.js','rooms.js','studio.js','icons.js','styles.css','mark.svg'])
      assert.equal(fs.readFileSync(dest+'/'+f,'utf8'),fs.readFileSync('src/renderer/'+f,'utf8'));
    assert.ok(html.includes('Content-Security-Policy'));
  }
});
