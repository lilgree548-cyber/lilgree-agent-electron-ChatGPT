'use strict';
const fs = require('fs');
const path = require('path');

const calculate=require('./calculate');
function stripHtml(html) {
  return html.replace(/<script[\s\S]*?<\/script>/gi, ' ').replace(/<style[\s\S]*?<\/style>/gi, ' ')
    .replace(/<[^>]+>/g, ' ').replace(/&nbsp;/g, ' ').replace(/&amp;/g, '&').replace(/&lt;/g, '<')
    .replace(/&gt;/g, '>').replace(/&quot;/g, '"').replace(/&#39;/g, "'").replace(/\s+/g, ' ').trim();
}

/**
 * Built-in tools. ctx: { workspaceDir, approve(action)->Promise<boolean>, fetchImpl }
 * File tools are scoped to workspaceDir; writes require approval.
 */
function createTools(ctx) {
  const root = path.resolve(ctx.workspaceDir);
  const scoped = (p) => {
    const abs = path.resolve(root, String(p || '.'));
    if (abs !== root && !abs.startsWith(root + path.sep)) throw new Error('路径超出工作区范围: ' + p);
    let cursor=root;
    for(const part of path.relative(root,abs).split(path.sep)){
      cursor=path.join(cursor,part);
      if(fs.lstatSync(cursor,{throwIfNoEntry:false})?.isSymbolicLink())throw Error('不允许访问符号链接');
    }
    return abs;
  };
  return [
    {
      name: 'calculator', description: 'Evaluate an arithmetic expression, e.g. (12+8)*3^2, sqrt(144), pi*2',
      parameters: { type: 'object', properties: { expression: { type: 'string' } }, required: ['expression'] },
      run: async ({ expression }) => String(calculate(expression)),
    },
    {
      name: 'current_time', description: 'Get the current local date and time',
      parameters: { type: 'object', properties: {} },
      run: async () => new Date().toLocaleString('zh-CN', { hour12: false }) + ' (' + Intl.DateTimeFormat().resolvedOptions().timeZone + ')',
    },
    {
      name: 'web_fetch', description: 'Fetch a public http(s) URL and return its readable text (truncated)',
      parameters: { type: 'object', properties: { url: { type: 'string' } }, required: ['url'] },
      run: async ({ url }) => {
        const u = new URL(url);
        if (!/^https?:$/.test(u.protocol)) throw new Error('只支持 http/https');
        if(!await ctx.approve?.({title:'请求访问网址',path:u.href,preview:'只允许可信的公开网址。返回的网页文本将交给模型。'}))throw Error('用户拒绝访问网址');
        const res = await (ctx.fetchImpl || fetch)(u.href, { headers: { 'user-agent': 'LilGree-Agent/0.1' }, redirect: 'error', signal:AbortSignal.timeout(15000) });
        if (!res.ok) throw new Error('HTTP ' + res.status);
        const text = stripHtml(await res.text());
        return text.slice(0, 8000) + (text.length > 8000 ? '\n…[已截断]' : '');
      },
    },
    {
      name: 'file_list', description: 'List files in the agent workspace directory (relative path)',
      parameters: { type: 'object', properties: { dir: { type: 'string' } } },
      run: async ({ dir }) => {
        const abs = scoped(dir || '.');
        return fs.readdirSync(abs, { withFileTypes: true }).map(e => (e.isDirectory() ? '[dir] ' : '') + e.name).join('\n') || '(空)';
      },
    },
    {
      name: 'file_read', description: 'Read a text file from the agent workspace (relative path, truncated)',
      parameters: { type: 'object', properties: { path: { type: 'string' } }, required: ['path'] },
      run: async ({ path: p }) => {
        if(!await ctx.approve?.({title:'请求读取文件',path:p,preview:'文件内容将交给模型。'}))throw Error('用户拒绝读取文件');
        return fs.readFileSync(scoped(p),'utf8').slice(0,12000);
      },
    },
    {
      name: 'file_write', description: 'Write a text file in the agent workspace. Requires user approval in the UI.',
      parameters: { type: 'object', properties: { path: { type: 'string' }, content: { type: 'string' } }, required: ['path', 'content'] },
      run: async ({ path: p, content }) => {
        const abs = scoped(p);
        const ok = ctx.approve ? await ctx.approve({ type: 'file_write', path: p, preview: String(content).slice(0, 500) }) : false;
        if (!ok) throw new Error('用户拒绝了写入');
        scoped(p);
        fs.mkdirSync(path.dirname(abs), { recursive: true });
        fs.writeFileSync(abs, String(content), 'utf8');
        return '已写入 ' + p + ' (' + Buffer.byteLength(String(content)) + ' bytes)';
      },
    },
  ];
}
module.exports = { calculate, stripHtml, createTools };
