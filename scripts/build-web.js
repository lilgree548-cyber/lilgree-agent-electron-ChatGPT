'use strict';
/** Build web/ static site (GitHub Pages) from the Electron renderer sources.
 * Same UI code as desktop; window.api is provided by src/web/api.js. */
const fs = require('fs');
const path = require('path');
const root = path.join(__dirname, '..');
const out = path.join(root, 'web');
fs.mkdirSync(out, { recursive: true });

let html = fs.readFileSync(path.join(root, 'src/renderer/index.html'), 'utf8');
html = html
  .replace(/<meta http-equiv="Content-Security-Policy"[^>]*>/,
    '<meta http-equiv="Content-Security-Policy" content="default-src \'self\'; style-src \'self\' \'unsafe-inline\'; img-src \'self\' data: blob:; connect-src https: http://localhost:* http://127.0.0.1:*"><meta name="description"  content="LilGree Agent 网页版 — 多模型助手、群聊讨论、共同创作与文件上传">')
  .replace('<title>LilGree Agent</title>', '<title>LilGree Agent 网页版</title>')
  .replace('<script src="../lib/attachments.js"></script>',
    '<script src="attachments.js"></script>\n<script src="providers.js"></script>\n<script src="calculate.js"></script>\n<script src="api.js"></script>');
fs.writeFileSync(path.join(out, 'index.html'), html);

const copies = [
  ...['studio.js', 'collab.js', 'rooms.js', 'icons.js', 'lucide-license.txt', 'mark.svg'].map(f => ['src/renderer/'+f, f]),
  ['src/renderer/styles.css', 'styles.css'],
  ['src/renderer/app.js', 'app.js'],
  ['src/lib/attachments.js', 'attachments.js'],
  ['src/lib/providers.js', 'providers.js'],
  ['src/web/api.js', 'api.js'], ['src/lib/calculate.js','calculate.js'],
];
for (const [src, dst] of copies)
  fs.copyFileSync(path.join(root, src), path.join(out, dst));
fs.writeFileSync(path.join(out, '.nojekyll'), '');
// Also copy into docs/ so GitHub Pages can serve main:/docs with no Actions workflow.
const docs = path.join(root, 'docs');
fs.mkdirSync(docs, { recursive: true });
for (const f of fs.readdirSync(out))
  fs.copyFileSync(path.join(out, f), path.join(docs, f));
console.log('web build ->', out, '+ docs/', fs.readdirSync(out).join(', '));
