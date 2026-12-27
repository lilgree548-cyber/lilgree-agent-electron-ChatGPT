'use strict';
const $ = s => document.querySelector(s);
const uid = () => Date.now().toString(36) + Math.random().toString(36).slice(2, 8);
const esc = s => String(s ?? '').replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));

/* Minimal safe Markdown: code blocks, inline code, bold/italic, headings, lists, links, quotes */
function md(src) {
  const blocks = [];
  let t = esc(src).replace(/```(\w*)\n([\s\S]*?)```/g, (_m, lang, code) => {
    blocks.push('<pre><button class="copy-btn">复制</button><code>' + code.replace(/\n$/, '') + '</code></pre>');
    return '\u0001' + (blocks.length - 1) + '\u0001';
  });
  t = t.replace(/`([^`\n]+)`/g, '<code>$1</code>')
    .replace(/\*\*([^*]+)\*\*/g, '<strong>$1</strong>')
    .replace(/(^|\W)\*([^*\n]+)\*/g, '$1<em>$2</em>')
    .replace(/\[([^\]]+)\]\((https?:[^)\s]+)\)/g, '<a href="$2" target="_blank" rel="noreferrer">$1</a>');
  const lines = t.split('\n'); const out = []; let list = null;
  const closeList = () => { if (list) { out.push('</' + list + '>'); list = null; } };
  for (const line of lines) {
    const h = /^(#{1,4})\s+(.*)/.exec(line);
    const ul = /^\s*[-*]\s+(.*)/.exec(line);
    const ol = /^\s*\d+[.)]\s+(.*)/.exec(line);
    if (h) { closeList(); out.push('<h' + (h[1].length + 2) + '>' + h[2] + '</h' + (h[1].length + 2) + '>'); }
    else if (ul) { if (list !== 'ul') { closeList(); out.push('<ul>'); list = 'ul'; } out.push('<li>' + ul[1] + '</li>'); }
    else if (ol) { if (list !== 'ol') { closeList(); out.push('<ol>'); list = 'ol'; } out.push('<li>' + ol[1] + '</li>'); }
    else if (/^&gt;\s?/.test(line)) { closeList(); out.push('<blockquote>' + line.replace(/^&gt;\s?/, '') + '</blockquote>'); }
    else if (line.trim()) { closeList(); out.push('<p>' + line + '</p>'); }
    else closeList();
  }
  closeList();
  return out.join('').replace(/\u0001(\d+)\u0001/g, (_m, i) => blocks[+i]);
}

const COLORS = ['#0a84ff', '#5e5ce6', '#bf5af2', '#ff375f', '#ff9f0a', '#30d158', '#64d2ff', '#ac8e68'];
function defaultState() {
  const g1 = uid(), g2 = uid(), g3 = uid();
  const mk=(groupId,name,kind,emoji,color,systemPrompt)=>({id:uid(),groupId,name,kind,emoji,color,systemPrompt,
    providerId:'pollinations',model:'openai-fast',temperature:0.7,toolsEnabled:true,memory:''});
  const agents=[
    mk(g1,'通用助手','sparkles','✨','#df5e2c','你是 LilGree。请给出简明、准确、可操作的中文回答。'),
    mk(g1,'写作助手','feather','🪶','#8660ca','你是中文编辑，保留作者的语气，删去赘词，给出可直接使用的文稿。'),
    mk(g1,'编程助手','code-xml','💻','#426ac6','你是软件工程师。给出可运行的代码、测试和取舍。'),
    mk(g2,'研究助理','book-open','📚','#22826c','你是严谨的研究助理。分清事实与推测，不要捏造引文。'),
    mk(g2,'翻译助手','languages','🌐','#3b87b7','请准确翻译并标出需要确认的术语。'),
    mk(g3,'生活管家','coffee','☕','#bd8028','你擅长安排日程、饮食与旅行。给出可执行的清单。')
  ];
  agents[0].pinned=true; agents[0].pinnedAt=Date.now();
  return { theme: 'light',
    ui: { accent: '#e9602d', fontSize: 14, sidebarWidth: 268, compact: false,
      bubbleStyle: 'rounded', wallpaper: 'none', themeMode: 'auto' },
    groups: [{ id: g1, name: '工作创作' }, { id: g2, name: '学习研究' }, { id: g3, name: '日常生活' }],
    agents, conversations: [], activeAgentId: agents[0].id, activeConvId: null,
    providerSettings: {}, maxIterations: 8 };
}

let state = defaultState();
let presets = [];
let keysInfo = { keys: {}, encrypted: true };
let account = { current: null, users: [] };
let streaming = null; // {runId, convId, el, text}
let pendingAttachments = [];
const ATT = window.LilGreeAttachments;

const agent = () => state.agents.find(a => a.id === state.activeAgentId) || state.agents[0];
const conv = () => state.conversations.find(c => c.id === state.activeConvId && (c.room || c.agentId === agent().id)) || null;
async function save() { try { await window.api.saveState(state); } catch { toast("存储空间不足或无法写入，最新修改未保存。请先导出对话。"); } }
function toast(msg) { const el = $('#toast'); el.textContent = msg; el.hidden = false; setTimeout(() => el.hidden = true, 2600); }

const drafts = new Map();
let currentDraft;
function syncDraft(){
  const id = conv()?.id || 'new:'+agent().id;
  if(currentDraft===id) return;
  if(currentDraft) drafts.set(currentDraft,{ text:$('#input').value, attachments:pendingAttachments });
  currentDraft=id;
  $('#input').value=drafts.get(id)?.text || '';
  pendingAttachments=drafts.get(id)?.attachments || [];
  renderAttachChips(); resizeInput();
}
function resizeInput(){
  const el=$('#input');
  el.style.height='auto';
  el.style.height=Math.min(152,el.scrollHeight)+'px';
}
function selectChat(a,c) {
  state.activeAgentId=a.id;
  state.activeConvId=c?.id || null;
  document.body.classList.remove('drawer');
  save();renderAll();
}
function confirmDelete(name,fn) {
  openModal('确认删除？','<p>删除「'+esc(name)+'」后，相关记录无法恢复。</p><div class="modal-actions"><button id="cancel">取消</button><button id="remove" class="danger">删除</button></div>');
  $('#cancel').onclick=closeModal;
  $('#remove').onclick=()=>{closeModal();fn();};
}
function menu(name,actions) {
  openModal(name,actions.map(([id,label])=>'<button class="option">'+icon(id)+esc(label)+'</button>').join(''));
  document.querySelectorAll('#modal .option').forEach((b,i)=>b.onclick=()=>{closeModal();actions[i][2]();});
}
function agentOptions(a) {
  menu(a.name,[
    ['square-pen','新对话',()=>selectChat(a,null)],
    ['pen-line','编辑 Agent',()=>agentModal(a)],
    [a.pinned?'pin-off':'pin',a.pinned?'取消置顶':'置顶助手',()=>{
      a.pinned=!a.pinned; a.pinnedAt=a.pinned?Date.now():null;
      save();renderTree();
    }],
    ['trash-2','删除助手和全部对话',()=>{
      if(state.agents.length===1) return toast('至少保留一个 Agent');
      if(streaming?.roomRun?.team.some(x=>x.id===a.id)||state.conversations.some(c=>c.agentId===a.id&&c.id===streaming?.convId))return toast('请先停止生成');
      confirmDelete(a.name,()=>{
        state.agents=state.agents.filter(x=>x!==a);
        state.conversations=state.conversations.filter(c=>c.agentId!==a.id);
        for(const c of state.conversations.filter(x=>x.room)){
          c.room.ids=c.room.ids.filter(id=>id!==a.id);
          if(c.room.lead===a.id)c.room.lead=c.room.ids[0];
        }
        if(state.activeAgentId===a.id){
          state.activeAgentId=state.agents[0].id;
          if(!conv()?.room)state.activeConvId=null;
        }
        save();renderAll();
      });
    }]
  ]);
}
function conversationRow(c,container,withAgent=false) {
  const a=c.room?agent():state.agents.find(x=>x.id===c.agentId);
  if(!a)return;
  const el=document.createElement('div');
  el.className='conv'+(c.id===state.activeConvId?' active':'');
  const badge=c.room?icon(roomIcon(c.room.mode),17):withAgent?agentAvatarHtml(a):icon('message-square',14);
  el.innerHTML='<button class="pick">'+badge+'<span>'+esc(c.title)+'</span>'+(withAgent?'<small>'+esc(c.room?Collab.describe(c.room.mode):a.name)+'</small>':'')+'</button><button class="more" aria-label="管理对话" data-tip="重命名或删除对话">'+icon('ellipsis',16)+'</button>';
  el.firstChild.onclick=()=>{closeModal();selectChat(a,c);};
  el.lastChild.onclick=()=>menu(c.title,[
    ...(c.room?[['users-round','管理群聊',()=>roomEditor(c)]]:[]),
    ['pen-line','重命名对话',()=>promptModal('重命名对话',c.title,v=>{c.title=v;c.autoTitle=false;save();renderTop();renderTree();})],
    ['trash-2','删除对话',()=>{
      if(streaming?.convId===c.id)return toast('请先停止生成');
      confirmDelete(c.title,()=>{
        state.conversations=state.conversations.filter(x=>x!==c);
        if(state.activeConvId===c.id)state.activeConvId=null;
        save();renderAll();
      });
    }]
  ]);
  container.append(el);
}
function matches(c,q) {
  return c.title.toLowerCase().includes(q)||c.messages.some(m=>m.content.toLowerCase().includes(q));
}
function renderTree() {
  const q=$('#search').value.trim().toLowerCase();
  const tree=$('#tree');tree.replaceChildren();
  listRooms(q);
  const pinned=state.agents.filter(a=>a.pinned).sort((a,b)=>b.pinnedAt-a.pinnedAt);
  for(const g of [{name:'置顶'},...state.groups]){
    const agents=g.id?state.agents.filter(a=>a.groupId===g.id&&!a.pinned):pinned;
    const visible=agents.filter(a=>!q||[a.name,g.name,a.model].some(v=>v.toLowerCase().includes(q))||
      state.conversations.some(c=>c.agentId===a.id&&matches(c,q)));
    if(!visible.length&&(q||!g.id))continue;
    const section=document.createElement('section');
    section.className='group';
    const closed=g.collapsed&&!q;
    section.innerHTML='<div class="group-head"><button class="group-name" aria-expanded="'+!closed+'">'+
      icon(g.id?(closed?'chevron-right':'chevron-down'):'pin',14)+'<span>'+esc(g.name)+'</span></button>'+
      (g.id?'<button class="more" aria-label="管理分组" data-tip="重命名或删除分组">'+icon('ellipsis',16)+'</button>':'')+'</div>';
    if(g.id){
      section.querySelector('.group-name').onclick=()=>{g.collapsed=!g.collapsed;save();renderTree();};
      section.querySelector('.more').onclick=()=>menu(g.name,[
        ['pen-line','重命名分组',()=>promptModal('重命名分组',g.name,v=>{g.name=v;save();renderTree();})],
        ['trash-2','删除空分组',()=>{
          if(state.agents.some(a=>a.groupId===g.id))return toast('请先移走组内的助手，包括已置顶的助手');
          confirmDelete(g.name,()=>{state.groups=state.groups.filter(x=>x!==g);save();renderTree();});
        }]
      ]);
    }else section.querySelector('.group-name').disabled=true;
    tree.append(section);
    if(closed)continue;
    if(!visible.length)section.insertAdjacentHTML('beforeend','<div class="note">'+(state.agents.some(a=>a.groupId===g.id)?'本组助手已置顶':'暂无助手')+'</div>');
    for(const a of visible) {
      const row=document.createElement('div');
      const active=!conv()?.room&&a.id===state.activeAgentId;
      row.className='agent'+(active?' active':'');
      row.innerHTML='<button class="pick" data-tip="'+esc(a.name+' · '+a.model)+'">'+agentAvatarHtml(a)+'<span>'+esc(a.name)+'</span></button><button class="more" aria-label="管理 '+esc(a.name)+'" data-tip="置顶、编辑或删除助手">'+icon('ellipsis')+'</button>';
      const chats=state.conversations.filter(c=>c.agentId===a.id);
      row.firstChild.onclick=()=>selectChat(a,chats[0]);
      row.lastChild.onclick=()=>agentOptions(a);
      section.append(row);
      if(active||q) for(const c of chats.filter(c=>!q||matches(c,q)).slice(0,q?50:4))conversationRow(c,section);
    }
  }
  if(!tree.childElementCount&&$('#roomList').hidden)tree.innerHTML='<div class="note">没有找到匹配的助手或对话</div>';
}
const prompts=[
  ['feather','帮我写作','#cf662b','请帮我写一篇短文。先问我主题、目标读者和想传达的观点。'],
  ['lightbulb','头脑风暴','#be8418','请围绕我的主题，提出五个角度不同的创意，分别说明受众和第一步。主题是：'],
  ['file-text','总结文档','#208466','请从下面的材料中提炼三条结论、关键数据和待办事项，标明出处。\n'],
  ['code-xml','编写代码','#6663c6','请帮我实现下面的功能，先确认技术栈，再给出可运行的代码和测试示例。\n'],
  ['languages','翻译润色','#427aac','请把以下文字译成自然的英文，保留原文语气，并解释关键用词。\n'],
  ['list-checks','制定计划','#39846b','把我的目标拆分为可执行的每周计划。先问我现有资源和截止时间。目标是：']
];
function renderTop(){
  const a=agent(), c=conv();
  roomProgress();
  $('#area').classList.toggle('home',!c?.messages.length);
  $('#exportBtn').hidden=!c?.messages.length;
  $('#memoryBtn').hidden=!!c?.room;
  if(c?.room)return renderRoom(c);
  $('#agentTitle').dataset.tip='编辑当前 Agent 的指令、记忆和模型';
  $('#agentTitle').innerHTML=agentAvatarHtml(a)+'<span>'+esc(a.name)+'</span>'+icon('chevron-down',15);
  $('#chatTitle').textContent=c?c.title:'';
  $('#input').placeholder='给'+a.name+'发送消息，或拖入文件…';
  $('#memoryBtn').classList.toggle('enabled',!!a.memory);
  const p=presets.find(p=>p.id===a.providerId);
  const free=p?.id==='pollinations';
  $('#modelPickerBtn').innerHTML=icon('boxes',17)+'<span>'+esc(free?'免费通道':p?.id==='demo'?'离线演示':a.model)+'</span>'+icon('chevron-down',14);
  $('#modelPickerBtn').dataset.tip='切换模型或配置 API · '+a.model;
  $('#footnote').textContent=free?'消息和文本附件会发送至 Pollinations，失败时尝试 LLM7。请勿提交敏感信息。':
    p?.id==='demo'?'离线演示仅用于体验工具和界面，不连接语言模型。':'当前模型 · '+a.model+'　请核实重要信息。';
  if(c?.messages.length)return;
  $('#greeting').textContent=a.kind==='sparkles'?'你好，今天想做点什么？':'你好，我是'+a.name;
  const indexes=({ 'code-xml':[3,1,2,5], feather:[0,4,1,2], 'book-open':[2,1,4,5], languages:[4,0,2,1],coffee:[5,1,0,4] })[a.kind] || [0,1,2,3];
  $('#starters').replaceChildren();
  for(const idx of indexes){
    const [id,label,tint,text]=prompts[idx],btn=document.createElement('button');
    btn.innerHTML=icon(id,17)+label;btn.style.setProperty('--tint',tint);
    btn.dataset.tip=text;
    btn.onclick=()=>{const el=$('#input');el.value=text+el.value;el.focus();resizeInput();};
    $('#starters').append(btn);
  }
}
function bubbleEl(role, html, a) {
  const d = document.createElement('div'); d.className = 'msg ' + role;
  const u = account.current;
  d.innerHTML = (role === 'user'
    ? avatarHtml(u)
    : agentAvatarHtml(a || { emoji: '🤖', color: '#0a84ff' }))
    + '<div class="bubble">' + html + '</div>';
  d.querySelectorAll('.copy-btn').forEach(b => b.onclick = () => { navigator.clipboard.writeText(b.nextElementSibling.textContent); toast('已复制代码'); });
  return d;
}
function renderMessages() {
  const box = $('#messages'); box.innerHTML = '';
  const c = conv(); const a = agent();
  if (!c || !c.messages.length) return;
  for (const m of c.messages) {
    if (m.role === 'tool-note') { const d = document.createElement('div'); d.className = 'tool-note'; d.textContent = m.content; box.appendChild(d); }
    else if (m.role === 'user' || m.role === 'assistant') {
      const atts = (m.attachments || []).map(x => x.kind === 'image'
        ? '<img src="' + x.dataUrl + '" alt="' + esc(x.name) + '">'
        : '<span class="file-tag">' + (x.kind === 'pdf' ? '📕' : '📄') + ' ' + esc(x.name) +
          ' <small>' + ATT.fmtSize(x.size || 0) + '</small></span>').join('');
      const html=(atts?'<div class="msg-atts">'+atts+'</div>':'')+md(m.content);
      box.appendChild(m.speaker?roomBubble(m,html):bubbleEl(m.role,html,a));
    }
    if(m.role==='assistant'){
      const actions=document.createElement('div');actions.className='reply-tools';
      actions.innerHTML='<button data-tip="复制回答" aria-label="复制回答">'+icon('copy',15)+'</button>';
      actions.firstChild.onclick=async()=>{try{await navigator.clipboard.writeText(m.content);toast('回答已复制');}catch{toast('无法访问剪贴板');}};
      if(m.final&&!m.failed){
        const download=document.createElement('button');
        download.innerHTML=icon('download',15)+'保存成稿';
        download.onclick=()=>window.api.exportFile('LilGree-作品.md',m.content);
        actions.append(download);
      }
      if(m.usage?.total_tokens&&(m.speaker||a).providerId!=='demo')actions.insertAdjacentHTML('beforeend','<small>'+esc(m.usage.total_tokens)+' tokens</small>');
      if(m.failed&&c.messages.at(-1)===m){
        const retry=document.createElement('button');retry.textContent='重新编辑';
        retry.onclick=()=>{
          const last=c.messages.findLast(x=>x.role==='user');
          if(!last)return;
          if($('#input').value||pendingAttachments.length)return toast('请先处理当前草稿');
          $('#input').value=last.content;pendingAttachments=[...(last.attachments||[])];
          renderAttachChips();resizeInput();$('#input').focus();
        };
        actions.append(retry);
      }
      box.append(actions);
    }
  }
  if(streaming?.convId===c.id)box.append(streaming.el);
  box.scrollTop = box.scrollHeight;
}
const WALLPAPERS = {
  none: 'none',
  aurora: 'linear-gradient(160deg,rgba(94,92,230,.16),rgba(48,209,88,.10) 55%,rgba(10,132,255,.14))',
  sunset: 'linear-gradient(160deg,rgba(255,159,10,.16),rgba(255,55,95,.10) 60%,rgba(191,90,242,.13))',
  ocean: 'linear-gradient(160deg,rgba(100,210,255,.18),rgba(10,132,255,.10) 60%,rgba(94,92,230,.12))',
  graphite: 'linear-gradient(160deg,rgba(127,127,127,.16),rgba(127,127,127,.05))',
};
function applyUi() {
  const ui = Object.assign({ accent: '#e9602d', fontSize: 14, sidebarWidth: 268, compact: false,
    bubbleStyle: 'rounded', wallpaper: 'none', themeMode: 'auto' }, state.ui || {});
  state.ui = ui;
  const root = document.documentElement.style;
  root.setProperty('--accent', ui.accent);
  root.setProperty('--accent-soft', ui.accent + '26');
  root.setProperty('--font-size', ui.fontSize + 'px');
  root.setProperty('--sidebar-w', ui.sidebarWidth + 'px');
  root.setProperty('--wallpaper', WALLPAPERS[ui.wallpaper] || 'none');
  const dark = ui.themeMode === 'dark' ||
    (ui.themeMode === 'auto' && window.matchMedia('(prefers-color-scheme: dark)').matches);
  document.body.classList.toggle('dark', dark);
  document.body.classList.toggle('compact', !!ui.compact);
  document.body.classList.toggle('bubble-minimal', ui.bubbleStyle === 'minimal');
  document.body.classList.toggle('bubble-outline', ui.bubbleStyle === 'outline');
  landscape(dark);
  $('#themeBtn').innerHTML=icon(dark?'sun':'moon');
  state.theme = dark ? 'dark' : 'light';
}
window.matchMedia('(prefers-color-scheme: dark)').addEventListener('change', () => { applyUi(); });
const validAvatar = v => v && String(v).length <= 400000 &&
  /^data:image\/(png|jpeg|webp);base64,[A-Za-z0-9+/=]+$/.test(String(v)) ? String(v) : null;
function avatarHtml(profile, size) {
  if(!profile)return '<div class="avatar guest">'+icon('user-round')+'</div>';
  const img = profile && validAvatar(profile.avatarDataUrl);
  if (img) return '<div class="avatar avatar-img"><img src="' + esc(img) + '" alt=""></div>';
  const label = profile ? (profile.emoji || (profile.displayName || '?').slice(0, 1).toUpperCase()) : '👤';
  const bg = profile ? profile.color : 'rgba(127,127,127,.45)';
  return '<div class="avatar" style="background:' + esc(bg) + '">' + esc(label) + '</div>';
}
function agentAvatarHtml(a) {
  const img = a && validAvatar(a.avatarDataUrl);
  if (img) return '<div class="avatar avatar-img"><img src="' + esc(img) + '" alt=""></div>';
  if(a?.kind&&Object.hasOwn(glyphs,a.kind))return '<div class="avatar tinted" style="--tint:'+esc(a.color)+'">'+icon(a.kind,17)+'</div>';
  return '<div class="avatar" style="background:' + esc(a ? a.color : '#0a84ff') + '">' + esc(a ? a.emoji : '🤖') + '</div>';
}
/* Custom avatar: pick local image -> square crop (drag to move, slider to
   zoom) -> 256x256 data URL persisted locally (account / agent state). */
function pickAvatarImage(onDone) {
  const input = document.createElement('input');
  input.type = 'file'; input.accept = 'image/png,image/jpeg,image/webp,image/gif';
  input.onchange = () => {
    const file = input.files && input.files[0]; if (!file) return;
    if (file.size > 8 * 1024 * 1024) return toast('头像图片不能超过 8MB');
    const url = URL.createObjectURL(file);
    const img = new Image();
    img.onload = () => { URL.revokeObjectURL(url); cropAvatar(img, onDone); };
    img.onerror = () => { URL.revokeObjectURL(url); toast('图片读取失败，换一张试试'); };
    img.src = url;
  };
  input.click();
}
function cropAvatar(img, onDone) {
  const SIZE = 280;
  const wrap = document.createElement('div'); wrap.className = 'crop-backdrop';
  wrap.innerHTML = '<div class="crop-card" role="dialog" aria-modal="true" aria-label="裁剪头像">' +
    '<h3>裁剪头像</h3><p class="note">拖动图片调整位置，滑杆缩放；方形区域即最终头像。</p>' +
    '<canvas width="' + SIZE + '" height="' + SIZE + '"></canvas>' +
    '<input type="range" min="1" max="3" step="0.01" value="1" aria-label="缩放">' +
    '<div class="modal-actions"><button data-crop-cancel>取消</button>' +
    '<button class="primary" data-crop-ok>使用这张头像</button></div></div>';
  document.body.appendChild(wrap);
  const canvas = wrap.querySelector('canvas'), ctx = canvas.getContext('2d');
  const range = wrap.querySelector('input[type=range]');
  let zoom = 1, ox = 0, oy = 0, drag = null;
  const base = Math.max(SIZE / img.naturalWidth, SIZE / img.naturalHeight);
  function clamp() {
    const w = img.naturalWidth * base * zoom, h = img.naturalHeight * base * zoom;
    ox = Math.min(0, Math.max(SIZE - w, ox)); oy = Math.min(0, Math.max(SIZE - h, oy));
  }
  function draw(c, size) {
    const k = size / SIZE, w = img.naturalWidth * base * zoom, h = img.naturalHeight * base * zoom;
    c.clearRect(0, 0, size, size); c.drawImage(img, ox * k, oy * k, w * k, h * k);
  }
  function render() { clamp(); draw(ctx, SIZE); }
  ox = (SIZE - img.naturalWidth * base) / 2; oy = (SIZE - img.naturalHeight * base) / 2; render();
  range.oninput = () => { const cx = (SIZE / 2 - ox) / zoom, cy = (SIZE / 2 - oy) / zoom;
    zoom = parseFloat(range.value); ox = SIZE / 2 - cx * zoom; oy = SIZE / 2 - cy * zoom; render(); };
  canvas.addEventListener('pointerdown', e => { drag = { x: e.clientX - ox, y: e.clientY - oy };
    canvas.setPointerCapture(e.pointerId); });
  canvas.addEventListener('pointermove', e => { if (!drag) return;
    ox = e.clientX - drag.x; oy = e.clientY - drag.y; render(); });
  canvas.addEventListener('pointerup', () => { drag = null; });
  const close = () => wrap.remove();
  wrap.querySelector('[data-crop-cancel]').onclick = close;
  wrap.addEventListener('click', e => { if (e.target === wrap) close(); });
  wrap.querySelector('[data-crop-ok]').onclick = () => {
    const out = document.createElement('canvas'); out.width = out.height = 256;
    draw(out.getContext('2d'), 256);
    let dataUrl = out.toDataURL('image/jpeg', 0.88);
    if (dataUrl.length > 380000) dataUrl = out.toDataURL('image/jpeg', 0.7);
    close(); onDone(dataUrl);
  };
}
/* Avatar edit row used by agent + account modals. get/set hold the data URL. */
function avatarEditHtml(id, current, fallbackHtml) {
  return '<div class="avatar-edit"><span id="' + id + 'Preview">' +
    (validAvatar(current) ? '<div class="avatar avatar-img avatar-lg"><img src="' + esc(current) + '" alt=""></div>' : fallbackHtml) +
    '</span><div class="avatar-edit-btns">' +
    '<button type="button" id="' + id + 'Upload" data-tip="从本机上传图片作头像，方形裁剪后只存本机">上传头像</button>' +
    '<button type="button" id="' + id + 'Remove" data-tip="移除自定义头像，恢复 Emoji 头像"' +
    (validAvatar(current) ? '' : ' hidden') + '>移除</button></div></div>';
}
function wireAvatarEdit(id, get, set, fallbackHtml) {
  const refresh = () => { const cur = get();
    $('#' + id + 'Preview').innerHTML = validAvatar(cur)
      ? '<div class="avatar avatar-img avatar-lg"><img src="' + esc(cur) + '" alt=""></div>' : fallbackHtml();
    $('#' + id + 'Remove').hidden = !validAvatar(cur); };
  $('#' + id + 'Upload').onclick = () => pickAvatarImage(d => { set(d); refresh(); });
  $('#' + id + 'Remove').onclick = () => { set(null); refresh(); };
  return refresh;
}
function renderAccountCard() {
  const btn = $('#accountBtn'); if (!btn) return;
  const u = account.current;

  btn.innerHTML = avatarHtml(u) + '<div style="min-width:0"><div class="ac-name">' +
    esc(u ? u.displayName : '登录账号') + '</div></div>';
  btn.setAttribute('data-tip', u ? '@' + u.username + ' · 本地账号，点击管理账号' : '点击登录 / 注册（可选，数据只存本机）');
}
function renderAll() { applyUi(); syncDraft(); renderAccountCard(); renderTree(); renderTop(); renderMessages(); }

function newConversation() {
  $('#search').value='';
  selectChat(agent(),null);$('#input').focus();
}

/* ---------- Attachments: button / drag-drop / paste ---------- */
function renderAttachChips() {
  const box = $('#attachChips');
  box.hidden = !pendingAttachments.length;
  box.innerHTML = pendingAttachments.map((a, i) =>
    '<div class="attach-chip">' +
    (a.kind === 'image' ? '<img src="' + a.dataUrl + '" alt="">'
      : '<div class="fi">' + (a.kind === 'pdf' ? '📕' : '📄') + '</div>') +
    '<div style="min-width:0"><div class="fn">' + esc(a.name) + '</div>' +
    '<div class="fs">' + ATT.fmtSize(a.size) + (a.truncated ? ' · 已截断' : '') + '</div></div>' +
    '<button class="rm" data-rm="' + i + '" data-tip="移除这个附件">✕</button></div>').join('');
  box.querySelectorAll('[data-rm]').forEach(b => b.onclick = () => {
    pendingAttachments.splice(+b.dataset.rm, 1); renderAttachChips(); });
}
const readAsDataUrl = f => new Promise((res, rej) => {
  const r = new FileReader(); r.onload = () => res(r.result); r.onerror = rej; r.readAsDataURL(f); });
async function shrinkImage(file, dataUrl) {
  // Downscale big images (max 1568px, JPEG) so history stays light; keep PNG/GIF small ones as-is.
  if (file.size <= 600 * 1024) return dataUrl;
  try {
    const img = new Image(); img.src = dataUrl; await img.decode();
    const scale = Math.min(1, 1568 / Math.max(img.width, img.height));
    if (scale === 1 && file.size <= 1500 * 1024) return dataUrl;
    const cv = document.createElement('canvas');
    cv.width = Math.round(img.width * scale); cv.height = Math.round(img.height * scale);
    cv.getContext('2d').drawImage(img, 0, 0, cv.width, cv.height);
    return cv.toDataURL('image/jpeg', 0.85);
  } catch { return dataUrl; }
}
async function pdfText(file) {
  const buf = new Uint8Array(await file.arrayBuffer());
  let latin = ''; for (let i = 0; i < buf.length; i += 8192)
    latin += String.fromCharCode.apply(null, buf.subarray(i, i + 8192));
  let text = ATT.extractPdfText(latin);
  if (text.length < 40 && typeof DecompressionStream !== 'undefined') {
    // Try inflating FlateDecode streams (most generated PDFs)
    const parts = [];
    const re = /stream\r?\n([\s\S]*?)\r?\nendstream/g; let m;
    while ((m = re.exec(latin)) && parts.join(' ').length < ATT.LIMITS.textChars) {
      try {
        const raw = Uint8Array.from(m[1], c => c.charCodeAt(0));
        const ds = new DecompressionStream('deflate');
        const out = await new Response(new Blob([raw]).stream().pipeThrough(ds)).arrayBuffer();
        const u = new Uint8Array(out); let t = '';
        for (let i = 0; i < u.length; i += 8192) t += String.fromCharCode.apply(null, u.subarray(i, i + 8192));
        const got = ATT.extractPdfText(t); if (got) parts.push(got);
      } catch { /* not flate / image stream */ }
    }
    if (parts.join(' ').length > text.length) text = parts.join('\n');
  }
  return text;
}
async function addFiles(fileList) {
  const dest=pendingAttachments;
  for (const file of [...fileList]) {
    const err = ATT.validate(file, dest.length);
    if (err) { toast(err); continue; }
    const kind = ATT.classify(file);
    try {
      if (kind === 'image') {
        const dataUrl = await shrinkImage(file, await readAsDataUrl(file));
        dest.push({ kind, name: file.name || '图片.png', mime: ATT.mimeFor(file),
          size: file.size, dataUrl });
      } else if (kind === 'pdf') {
        const raw = await pdfText(file);
        if (!raw) { toast(file.name + '：没提取到文字（可能是扫描版 PDF），已按文件名发送'); }
        const { text, truncated } = ATT.truncateText(raw || '（未能提取文字，可能是扫描版 PDF）');
        dest.push({ kind, name: file.name, mime: 'application/pdf', size: file.size, text, truncated });
      } else {
        const { text, truncated } = ATT.truncateText(await file.text());
        dest.push({ kind, name: file.name, mime: ATT.mimeFor(file), size: file.size, text, truncated });
      }
    } catch (e) { toast('读取 ' + file.name + ' 失败：' + e.message); }
  }
  if(dest!==pendingAttachments)return;
  dest.splice(5);renderAttachChips();
  if (dest.length) $('#input').focus();
}

async function send() {
  const text = $('#input').value.trim();
  if ((!text && !pendingAttachments.length) || streaming) return;
  if(conv()?.room)return startRoom(conv(),text);
  if(agent().providerId==='pollinations'&&pendingAttachments.some(x=>x.kind==='image'))return toast('免费通道只接收文本，请先切换到支持图片的模型');
  const attachments = pendingAttachments; pendingAttachments = []; renderAttachChips();
  $('#input').value = ''; resizeInput();
  const a = agent();
  let c = conv();
  if (!c) {
    c={id:uid(),agentId:a.id,title:'新对话',messages:[],createdAt:Date.now()};
    state.activeConvId=c.id;
  }
  state.conversations=[c,...state.conversations.filter(x=>x!==c)];
  c.messages.push({ role: 'user', content: text || '（附件）', attachments: attachments.length ? attachments : undefined });
  if (c.title === '新对话') c.title = (text || attachments[0].name).slice(0, 28);

  save(); renderAll();
  const runId = uid();
  const el = bubbleEl('assistant', '<em>思考中…</em>', a);
  $('#messages').appendChild(el); $('#messages').scrollTop = $('#messages').scrollHeight;
  streaming = { runId, convId: c.id, el, text: '' };
  $('#sendBtn').hidden = true; $('#stopBtn').hidden = false;
  const preset = presets.find(p => p.id === a.providerId);
  const ps = state.providerSettings[a.providerId] || {};
  try { await window.api.runChat({ runId, providerId: a.providerId, model: a.model,
    baseUrl: ps.baseUrl || (preset && preset.baseUrl) || '', systemPrompt: [a.systemPrompt,a.memory].filter(Boolean).join("\n\n用户偏好与记忆\n"),
    history: c.messages.filter(m => !m.failed && (m.role === 'user' || m.role === 'assistant')).map(m => ({ role: m.role, content: m.content, attachments: m.attachments })),
    temperature: a.temperature, toolsEnabled: a.toolsEnabled, maxIterations: state.maxIterations }); } catch(e){if(streaming?.runId===runId)finishStream('发送失败 · '+e.message,null,true);}
}
function finishStream(finalText, usage, failed=false) {
  if (!streaming) return;
  const c = state.conversations.find(x => x.id === streaming.convId);
  if(!finalText){failed=true;finalText='模型没有返回文本，请检查配置或切换服务。';}
  if(pendingApproval)closeModal();
  if(streaming.roomRun)return finishTurn(streaming,finalText,usage,failed);
  if (c) c.messages.push({ role: 'assistant', content: finalText, failed, usage: usage || undefined });
  streaming = null; $('#sendBtn').hidden = false; $('#stopBtn').hidden = true;
  save(); renderAll();
}
window.api.onChatEvent(ev => {
  if (!streaming || ev.runId !== streaming.runId) {
    if (ev.type === 'approval')window.api.answerApproval(ev.approvalId,false);
    return;
  }
  if (ev.type === 'token') {
    streaming.text += ev.text;
    streaming.el.querySelector('.bubble').innerHTML = md(streaming.text);
    if(streaming.el.isConnected)$('#messages').scrollTop = $('#messages').scrollHeight;
  } else if (ev.type === 'status') {
    if (!streaming.text) streaming.el.querySelector('.bubble').innerHTML = '<em>' + esc(ev.message) + '</em>';
  } else if (ev.type === 'tool_start') {
    const d = document.createElement('div'); d.className = 'tool-note';
    d.textContent = '调用工具 · ' + ev.name;
    if(streaming.el.isConnected)$('#messages').insertBefore(d,streaming.el);
    const c=state.conversations.find(x=>x.id===streaming.convId); if (c) c.messages.push({ role: 'tool-note', content: d.textContent });
  } else if (ev.type === 'tool_end') {
    const d = document.createElement('div'); d.className = 'tool-note';
    d.textContent = ev.name + ' · ' + String(ev.result).slice(0, 300);
    if(streaming.el.isConnected)$('#messages').insertBefore(d,streaming.el);
    const c=state.conversations.find(x=>x.id===streaming.convId); if (c) c.messages.push({ role: 'tool-note', content: d.textContent });
  } else if (ev.type === 'approval') approvalModal(ev);
  else if (ev.type === 'done') finishStream(ev.content || streaming.text, ev.usage);
  else if (ev.type === 'error') finishStream((streaming.text ? streaming.text + '\n\n' : '') + '请求中断 · ' + ev.message,null,true);
});

/* ---------- Modals ---------- */
let revertSettings;
function restoreSettings(){
  if(revertSettings)revertSettings();
  revertSettings=null;
}
function openModal(title, bodyHtml) {
  restoreSettings();
  $('#app').inert=true;
  $('#modal').scrollTop=0;
  $('#modalTitle').textContent = title; $('#modalBody').innerHTML = bodyHtml; $('#modalBackdrop').hidden = false;
  $('#modalClose').focus();
}
let pendingApproval;
function closeModal() {
  restoreSettings();
  if(pendingApproval)window.api.answerApproval(pendingApproval,false);
  pendingApproval=null;
  $('#modalBackdrop').hidden=true; $('#app').inert=false;
  $('#modalBody').replaceChildren();
}
$('#modalClose').onclick = closeModal;
$('#modalBackdrop').addEventListener('click', e => { if (e.target.id === 'modalBackdrop') closeModal(); });

function promptModal(title, value, onOk) {
  openModal(title, '<div class="field"><input id="pmInput" value="' + esc(value) + '"></div>' +
    '<div class="modal-actions"><button id="pmCancel">取消</button><button id="pmOk" class="primary">确定</button></div>');
  $('#pmInput').focus(); $('#pmInput').select();
  $('#pmCancel').onclick = closeModal;
  $('#pmOk').onclick = () => { const v = $('#pmInput').value.trim(); if (v) { closeModal(); onOk(v); } };
}
function approvalModal(ev) {
  pendingApproval=ev.approvalId;
  openModal('授权工具操作',
    '<p class="note">'+esc(ev.action.title||'写入工作区文件')+' <strong>' + esc(ev.action.path) + '</strong></p>' +
    '<pre style="background:var(--code);padding:12px;border-radius:10px;overflow:auto">' + esc(ev.action.preview) + '</pre>' +
    '<div class="modal-actions"><button id="apNo">拒绝</button><button id="apYes" class="primary">允许本次操作</button></div>');
  $('#apNo').onclick = () => { closeModal(); };
  $('#apYes').onclick = () => { pendingApproval=null;window.api.answerApproval(ev.approvalId, true); closeModal(); };
}
function agentModal(existing) {
  const a = existing || { name: '新 Agent', emoji: '✨', color: COLORS[state.agents.length % COLORS.length],
    groupId: state.groups[0].id, systemPrompt: '你是一个乐于助人的中文 AI 助手。', providerId: 'pollinations',
    model: 'openai-fast', temperature: 0.7, toolsEnabled: true };
  openModal(existing ? '编辑 Agent' : '新建 Agent',
    '<div class="row"><div class="field"><label>名称</label><input id="agName" value="' + esc(a.name) + '"></div>' +
    '<div class="field"><label>头像 Emoji</label><input id="agEmoji" value="' + esc(a.emoji) + '"></div>' +
    '<div class="field"><label>颜色</label><input id="agColor" type="color" value="' + esc(a.color) + '"></div></div>' +
    '<div class="row"><div class="field"><label>分组</label><select id="agGroup">' +
      state.groups.map(g => '<option value="' + g.id + '"' + (g.id === a.groupId ? ' selected' : '') + '>' + esc(g.name) + '</option>').join('') + '</select></div>' +
    '<div class="field"><label>供应商</label><select id="agProvider">' +
      presets.map(p => '<option value="' + p.id + '"' + (p.id === a.providerId ? ' selected' : '') + '>' + esc(p.label) + '</option>').join('') + '</select></div>' +
    '<div class="field"><label>模型</label><input id="agModel" value="' + esc(a.model) + '"></div></div>' +
    '<div class="row"><div class="field"><label>温度 <span id="agTempV">' + a.temperature + '</span></label>' +
      '<input id="agTemp" type="range" min="0" max="2" step="0.1" value="' + a.temperature + '"></div>' +
    '<div class="field"><label>工具调用</label><select id="agTools"><option value="1"' + (a.toolsEnabled ? ' selected' : '') + '>开启</option>' +
      '<option value="0"' + (!a.toolsEnabled ? ' selected' : '') + '>关闭</option></select></div></div>' +
    '<div class="field"><label>自定义头像（可选，本地上传）</label>' +
      avatarEditHtml('agAvatar', a.avatarDataUrl,
        '<div class="avatar avatar-lg" style="background:' + esc(a.color) + '">' + esc(a.emoji) + '</div>') + '</div>' +
    '<div class="field"><label>系统提示词 (人设)</label><textarea id="agPrompt" rows="4">' + esc(a.systemPrompt) + '</textarea></div>' +
    '<div class="modal-actions"><button id="agCancel">取消</button><button id="agOk" class="primary">保存</button></div>');
  $('#agTemp').oninput = e => $('#agTempV').textContent = e.target.value;
  $('#agProvider').onchange = e => { const p = presets.find(x => x.id === e.target.value); if (p && p.models[0]) $('#agModel').value = p.models[0]; else $('#agModel').value=''; };
  let agAvatar = validAvatar(a.avatarDataUrl);
  wireAvatarEdit('agAvatar', () => agAvatar, v => { agAvatar = v; },
    () => '<div class="avatar avatar-lg" style="background:' + esc($('#agColor').value) + '">' + esc($('#agEmoji').value || '🤖') + '</div>');
  $('#agCancel').onclick = closeModal;
  $('#agOk').onclick = () => {
    if($('#agProvider').value==='custom'&&!state.providerSettings.custom?.baseUrl)return toast('请先在模型服务中配置自定义地址');
    if(!$('#agModel').value.trim())return toast('请填写模型名称');
    if($('#agEmoji').value.trim()!==a.emoji)delete a.kind;
    Object.assign(a, { name: $('#agName').value.trim() || a.name, emoji: $('#agEmoji').value.trim() || '🤖',
      color: $('#agColor').value, groupId: $('#agGroup').value, providerId: $('#agProvider').value,
      model: $('#agModel').value.trim(), temperature: parseFloat($('#agTemp').value),
      toolsEnabled: $('#agTools').value === '1', systemPrompt: $('#agPrompt').value, avatarDataUrl: agAvatar });
    if (!existing) { a.id = uid(); state.agents.push(a); state.activeAgentId = a.id; state.activeConvId = null; }
    closeModal(); save(); renderAll();
  };
}

/* ---------- Account (local only) ---------- */
async function changeAccount(r) {
  account=r;state=await window.api.getState()||defaultState();
  drafts.clear();currentDraft=null;keysInfo={keys:{}};
  $('#search').value='';
  closeModal(); renderAll();
}
function accountModal() {
  if(streaming)return toast('请先停止生成，再切换账号');
  const u = account.current;
  if (u) {
    openModal('账号',
      '<div class="account-hero">' + avatarHtml(u) +
      '<div class="nm">' + esc(u.displayName) + '</div>' +
      '<div class="note">@' + esc(u.username) + ' · 本地账号，数据只存本机</div></div>' +
      '<div class="field"><label>自定义头像（可选，本地上传）</label>' +
        avatarEditHtml('acAvatar', u.avatarDataUrl, avatarHtml({ ...u, avatarDataUrl: null })) + '</div>' +
      '<div class="row"><div class="field"><label>显示名称</label><input id="acName" value="' + esc(u.displayName) + '"></div>' +
      '<div class="field"><label>头像 Emoji（留空用首字母）</label><input id="acEmoji" value="' + esc(u.emoji || '') + '" placeholder="如 🦊"></div>' +
      '<div class="field"><label>头像颜色</label><input id="acColor" type="color" value="' + esc(u.color) + '"></div></div>' +
      (account.users.length > 1 ? '<div class="section-title">切换账号</div>' +
        account.users.filter(x => x.id !== u.id).map(x =>
          '<div class="user-row" data-switch="' + esc(x.username) + '">' + avatarHtml(x) +
          '<div><div style="font-weight:600">' + esc(x.displayName) + '</div><div class="note">@' + esc(x.username) + ' · 点击后输入密码登录</div></div></div>').join('') : '') +
      '<div class="modal-actions"><button id="acLogout">退出登录（回到访客）</button>' +
      '<button id="acSave" class="primary">保存资料</button></div>');
    let acAvatar = validAvatar(u.avatarDataUrl);
    wireAvatarEdit('acAvatar', () => acAvatar, v => { acAvatar = v; },
      () => avatarHtml({ emoji: $('#acEmoji').value.trim() || null, displayName: $('#acName').value, color: $('#acColor').value }));
    document.querySelectorAll('[data-switch]').forEach(el => el.onclick = () => accountAuthModal('login', el.dataset.switch));
    $('#acLogout').onclick = async () => { await changeAccount(await window.api.logoutAccount()); toast('已退出，当前为访客模式'); };
    $('#acSave').onclick = async () => {
      const r = await window.api.updateAccount({ displayName: $('#acName').value, emoji: $('#acEmoji').value.trim(), color: $('#acColor').value, avatarDataUrl: acAvatar });
      if (r.ok) { account = r; closeModal(); renderAll(); toast('资料已保存'); } else toast(r.error);
    };
  } else accountAuthModal('login', '');
}
function accountAuthModal(mode, presetUser) {
  const isReg = mode === 'register';
  openModal(isReg ? '注册本地账号' : '登录',
    '<div class="account-hero"><div class="avatar" style="background:var(--panel)"><img src="mark.svg" width="48" alt=""></div>' +
    '<div class="nm">LilGree Agent</div><div class="note">本地账号 · 密码经加盐哈希，只存本机，永不上传。切换账号会切换本地对话和助手。</div></div>' +
    '<div class="seg" style="margin:16px 0"><button id="acTabLogin" class="' + (!isReg ? 'sel' : '') + '">登录</button>' +
    '<button id="acTabReg" class="' + (isReg ? 'sel' : '') + '">注册</button></div>' +
    '<div class="field"><label>用户名</label><input id="acUser" autocomplete="username" value="' + esc(presetUser || '') + '" placeholder="2–24 位"></div>' +
    (isReg ? '<div class="field"><label>显示名称（可选）</label><input id="acDisp" placeholder="如 gree"></div>' : '') +
    '<div class="field"><label>密码</label><input id="acPass" type="password" autocomplete="' + (isReg ? 'new-password' : 'current-password') + '" placeholder="至少 6 位"></div>' +
    '<div class="err" id="acErr"></div>' +
    '<div class="modal-actions"><button id="acGuest">访客模式继续</button>' +
    '<button id="acGo" class="primary">' + (isReg ? '注册并登录' : '登录') + '</button></div>');
  $('#acTabLogin').onclick = () => accountAuthModal('login', $('#acUser').value);
  $('#acTabReg').onclick = () => accountAuthModal('register', $('#acUser').value);
  $('#acGuest').onclick = closeModal;
  const go = async () => {
    const username = $('#acUser').value.trim(), password = $('#acPass').value;
    const r = isReg
      ? await window.api.registerAccount({ username, password, displayName: ($('#acDisp') || {}).value || username })
      : await window.api.loginAccount(username, password);
    if (r.ok) { await changeAccount(r); toast('欢迎，' + account.current.displayName); }
    else $('#acErr').textContent = r.error || '操作失败';
  };
  $('#acGo').onclick = go;
  $('#acPass').addEventListener('keydown', e => { if (e.key === 'Enter') go(); });
  $('#acUser').focus();
}

/* Settings -> Agent 头像: single entry; click opens a picker window,
   choose one agent, then upload/remove its avatar there. */
function agentAvatarPicker() {
  const wrap = document.createElement('div'); wrap.className = 'crop-backdrop';
  document.body.appendChild(wrap);
  const close = () => wrap.remove();
  wrap.addEventListener('click', e => { if (e.target === wrap) close(); });
  const groupName = a => { const g = state.groups.find(x => x.id === a.groupId); return g ? g.name : ''; };
  function showPicker() {
    wrap.innerHTML = '<div class="crop-card picker-card" role="dialog" aria-modal="true" aria-label="选择 Agent">' +
      '<h3>Agent 头像</h3><p class="note">选择一个 Agent，再上传它的自定义头像。</p>' +
      '<div class="picker-list">' + state.agents.map(a =>
        '<button type="button" class="picker-row" data-pick="' + esc(a.id) + '" data-tip="为「' + esc(a.name) + '」设置头像">' +
        agentAvatarHtml(a) + '<span class="picker-meta"><strong>' + esc(a.name) + '</strong>' +
        '<small>' + esc(groupName(a)) + (validAvatar(a.avatarDataUrl) ? ' · 已有自定义头像' : '') + '</small></span>' +
        '<span class="ac-chev">›</span></button>').join('') + '</div>' +
      '<div class="modal-actions"><button data-picker-close>关闭</button></div></div>';
    wrap.querySelector('[data-picker-close]').onclick = close;
    wrap.querySelectorAll('[data-pick]').forEach(b => b.onclick = () => {
      const a = state.agents.find(x => x.id === b.dataset.pick); if (a) showEditor(a);
    });
  }
  function showEditor(a) {
    wrap.innerHTML = '<div class="crop-card picker-card" role="dialog" aria-modal="true" aria-label="设置 Agent 头像">' +
      '<h3>' + esc(a.name) + '</h3><p class="note">' + esc(groupName(a)) + ' · 自定义头像只存本机</p>' +
      '<div class="picker-editor">' + avatarEditHtml('pickAvatar', a.avatarDataUrl,
        '<div class="avatar avatar-lg" style="background:' + esc(a.color) + '">' + esc(a.emoji) + '</div>') + '</div>' +
      '<div class="modal-actions"><button data-picker-back>‹ 返回选择</button>' +
      '<button class="primary" data-picker-close>完成</button></div></div>';
    wireAvatarEdit('pickAvatar', () => a.avatarDataUrl,
      v => { a.avatarDataUrl = v; save(); renderAll(); toast(v ? '头像已保存' : '已恢复 Emoji 头像'); },
      () => '<div class="avatar avatar-lg" style="background:' + esc(a.color) + '">' + esc(a.emoji) + '</div>');
    wrap.querySelector('[data-picker-back]').onclick = showPicker;
    wrap.querySelector('[data-picker-close]').onclick = close;
  }
  showPicker();
}


/* ---------- API / model selection: single entry -> type -> vendor -> model+key ---------- */
async function apiModal(view, presetId) {
  if(streaming?.roomRun)return toast('请等待本轮协作结束后更改服务配置');
  keysInfo = await window.api.getKeys();
  const badge=p=>'<span class="vendor-badge" style="--vc:'+esc(p.color)+'">'+icon(({demo:'laptop',ollama:'hard-drive',custom:'cable',pollinations:'sparkles'})[p.id]||'cloud',17)+'</span>';
  if(view!=='detail'){
    openModal('选择模型服务','<input id="vendorSearch" type="search" placeholder="搜索服务商或模型，例如 DeepSeek">'+
      '<div id="filters" class="seg"><button class="sel" data-channel="">全部</button><button data-channel="free">免费选项</button><button data-channel="vendor">厂商</button><button data-channel="custom">自定义</button></div>'+
      '<div class="vendor-grid"></div><p class="note">免费额度、模型可用性和定价以服务商为准。可使用 Ollama 在本机运行已下载的模型。</p>');
    let filter='';
    function list(){
      const q=$('#vendorSearch').value.trim().toLowerCase();
      const options=presets.filter(p=>(!filter||p.channel===filter)&&[p.vendor,p.label,p.id,...p.models].join(' ').toLowerCase().includes(q));
      $('.vendor-grid').innerHTML=options.map(p=>'<button class="vendor-card" data-vendor="'+p.id+'" data-tip="'+esc(p.label)+'">'+badge(p)+
        '<span class="vendor-name">'+esc(p.vendor)+'</span><small>'+
        (p.id===agent().providerId?'使用中':p.id==='demo'?'离线':p.id==='ollama'?'本地':keysInfo.keys[p.id]?'已配置':p.noKey?'免 Key':'')+'</small></button>').join('')||'<p class="note">未找到服务商</p>';
      document.querySelectorAll('[data-vendor]').forEach(el=>el.onclick=()=>apiModal('detail',el.dataset.vendor));
    }
    $('#vendorSearch').oninput=list;
    document.querySelectorAll('[data-channel]').forEach(b=>b.onclick=()=>{
      filter=b.dataset.channel;$('#filters .sel').classList.remove('sel');b.classList.add('sel');list();
    });
    list();return;
  }
  const p = presets.find(x => x.id === presetId); if (!p) return apiModal('types');
  const a = agent();
  const ps = state.providerSettings[p.id] || {};
  const curModel = a.providerId === p.id ? a.model : (p.models[0] || '');
  openModal(p.vendor || p.label,
    '<div class="api-detail-head">' + badge(p) + '<strong>' + esc(p.label) + '</strong>' +
    '<button type="button" id="apiInfoBtn" class="api-info" data-tip="展开详情" aria-expanded="false">ⓘ</button></div>' +
    '<div id="apiDetail" class="api-detail" hidden>' +
    (p.note ? '<p class="note">' + esc(p.note) + '</p>' : '<p class="note">Key 只保存在本机，不上传、不进仓库。</p>') +
    '<p class="note">Base URL</p><input id="apiBase" value="' + esc(ps.baseUrl || p.baseUrl) + '">' +
    (p.id === 'ollama' ? '<p class="note"><button id="ollamaCheck" type="button">🔍 检测本地 Ollama</button> <span id="ollamaResult"></span></p>' : '') +
    '</div>' +
    '<div class="field"><label>模型</label><div class="model-chips">' +
    p.models.map(m => '<button type="button" class="model-chip' + (m === curModel ? ' sel' : '') +
      '" data-model="' + esc(m) + '">' + esc(m) + '</button>').join('') + '</div>' +
    '<input id="apiModel" value="' + esc(curModel) + '" placeholder="模型名（可手动输入）"></div>' +
    (p.id==='pollinations'||p.id==='demo'||p.id==='ollama'
      ? '<div class="field"><label>API Key</label><input type="text" value="无需 Key" disabled></div>'
      : '<div class="field"><label>API Key</label><input id="apiKey" type="password" placeholder="粘贴 API Key（只存本机）" value="' +
        esc(keysInfo.keys[p.id] || '') + '"></div>') +
    (window.api.isWeb?'<p class="note">网页版密钥仅暂存在当前标签页内存中，刷新即清除。浏览器跨域限制可能阻止请求。</p>':'')+
    '<div class="modal-actions">' +
    (p.keyUrl ? '<a class="api-key-link" href="' + esc(p.keyUrl) + '" target="_blank" rel="noreferrer">' +
      '服务商网站 ↗' + '</a>' : '') +
    '<button id="apiBack">‹ 返回</button><button id="apiSave" class="primary">保存并使用</button></div>');
  if(['custom','ollama'].includes(p.id)){
    $('#apiDetail').hidden=false;$('#apiInfoBtn').setAttribute('aria-expanded','true');
  }
  $('#apiInfoBtn').onclick = e => { const d = $('#apiDetail'); d.hidden = !d.hidden;
    e.currentTarget.setAttribute('aria-expanded', String(!d.hidden)); };
  document.querySelectorAll('[data-model]').forEach(b => b.onclick = () => {
    $('#apiModel').value = b.dataset.model;
    document.querySelectorAll('[data-model]').forEach(x => x.classList.toggle('sel', x === b)); });
  const oc = $('#ollamaCheck');
  if (oc) oc.onclick = async () => { const out = $('#ollamaResult'); out.textContent = '检测中…';
    const r = await window.api.checkOllama(($('#apiBase').value || 'http://localhost:11434').trim());
    out.textContent = r.ok ? (r.models.length ? '✅ 已连接：' + r.models.join('、') : '✅ 已运行，未下载模型：ollama pull qwen2.5:1.5b')
      : '❌ 未检测到（' + r.error + '），先到 ollama.com 安装打开'; };
  $('#apiBack').onclick = () => apiModal(p.channel === 'free' ? 'free' : p.channel);
  $('#apiSave').onclick = async () => {
    const keys = Object.assign({}, keysInfo.keys);
    const keyEl = $('#apiKey'); if (keyEl) keys[p.id] = keyEl.value.trim();
    const target=$('#apiBase').value.trim();
    if(p.id!=='demo'){
      if(!$('#apiModel').value.trim())return toast('请填写模型名称');
      try {
        const url=new URL(target);
        if(url.username||url.password||url.search||url.hash||!(url.protocol==='https:'||(url.protocol==='http:'&&['localhost','127.0.0.1','[::1]'].includes(url.hostname))))throw Error();
      }catch{return toast('请使用 HTTPS 地址或本机 HTTP 地址，去掉参数与凭据');}
      if(keyEl&&keysInfo.keys[p.id]&&keys[p.id]===keysInfo.keys[p.id]&&target!==(ps.baseUrl||p.baseUrl)){
        if(keyEl.dataset.confirmed!==target){
          keyEl.dataset.confirmed=target;keyEl.value='';return toast('地址已更改，请重新输入密钥以确认目标服务');
        }
      }
      if(keyEl&&!keys[p.id]&&!p.noKey&&p.id!=='custom')return toast('请先填写 API Key');
    }
    try{await window.api.saveKeys(keys);}catch{return toast('无法保存密钥，请检查本地密钥服务');}
    state.providerSettings[p.id] = { baseUrl: $('#apiBase').value.trim() };
    a.providerId = p.id; a.model = $('#apiModel').value.trim() || p.models[0] || '';

    await save(); closeModal(); renderAll();
    toast('已切换到 ' + (p.vendor || p.label) + ' · ' + a.model);
  };
}

async function settingsModal() {
  keysInfo = await window.api.getKeys();
  const ws = await window.api.workspacePath();
  const ui = state.ui;
  const ACCENTS = ['#e9602d','#0a84ff', '#5e5ce6', '#bf5af2', '#ff375f', '#ff9f0a', '#30d158', '#64d2ff', '#ac8e68'];
  const seg = (id, opts, cur) => '<div class="seg" id="' + id + '">' + opts.map(([v, l]) =>
    '<button data-v="' + v + '" class="' + (v === cur ? 'sel' : '') + '">' + l + '</button>').join('') + '</div>';
  const me = account.current;
  openModal('设置',
    '<div class="section-title">账号</div>' +
    '<button type="button" id="settingsAccountEntry" class="avatar-entry" data-tip="' +
      (me ? '管理本地账号：资料、头像、切换、退出' : '登录或注册本地账号，数据只存本机') + '">' +
    avatarHtml(me) + '<span class="picker-meta"><strong>' +
      esc(me ? me.displayName : '登录 / 注册') + '</strong><small>' +
      esc(me ? '@' + me.username + ' · 本地账号，点击管理' : '访客模式 · 点击登录本地账号') +
      '</small></span><span class="ac-chev">›</span></button>' +
    '<div class="section-title">API</div>' +
    '<button type="button" id="apiEntry" class="avatar-entry" data-tip="API：点击选择类型——免费领取通道、大模型厂商或自定义">' +
    '<span class="avatar-entry-ico">'+icon('cable')+'</span><span class="picker-meta"><strong>模型与 API</strong></span>' +
    '<span class="api-count-badge" data-tip="已配置 Key 的厂商数">' +
    presets.filter(p => keysInfo.keys[p.id]).length + '</span><span class="ac-chev">›</span></button>' +
    '<div class="row"><div class="field"><label>工具调用上限 (次/轮)</label><input id="setMax" type="number" min="1" max="20" value="' + state.maxIterations + '"></div></div>' +
    '<div class="section-title">外观自定义</div>' +
    '<div class="field"><label>主题</label>' + seg('uiTheme', [['auto', '跟随系统'], ['light', '浅色'], ['dark', '深色']], ui.themeMode) + '</div>' +
    '<div class="field"><label>强调色</label><div class="swatches">' +
      ACCENTS.map(c => '<button class="swatch' + (c === ui.accent ? ' sel' : '') + '" data-accent="' + c + '" style="background:' + c + '" data-tip="主题色 ' + c + '"></button>').join('') +
      '<input id="uiAccentCustom" type="color" value="' + esc(ui.accent) + '" data-tip="自定义主题颜色" style="width:44px"></div></div>' +
    '<div class="row"><div class="field"><label>字号 <span id="uiFontV">' + ui.fontSize + 'px</span></label>' +
      '<input id="uiFont" type="range" min="13" max="17" step="0.5" value="' + ui.fontSize + '"></div>' +
    '<div class="field"><label>侧边栏宽度 <span id="uiSideV">' + ui.sidebarWidth + 'px</span></label>' +
      '<input id="uiSide" type="range" min="240" max="360" step="4" value="' + ui.sidebarWidth + '"></div></div>' +
    '<div class="switch-row"><div class="lbl"><strong>紧凑模式</strong><small>减小助手之间的间距</small></div>' +
      '<button id="uiCompact" class="switch' + (ui.compact ? ' on' : '') + '" role="switch" aria-checked="' + !!ui.compact + '"></button></div>' +
    '<div class="field"><label>消息气泡</label>' + seg('uiBubble', [['rounded', '圆润'], ['minimal', '极简'], ['outline', '描边']], ui.bubbleStyle) + '</div>' +
    '<div class="field"><label>背景</label><div class="wallpapers">' +
      [['none', '纯色', 'var(--bg)'], ['aurora', '极光', 'linear-gradient(135deg,#5e5ce6,#30d158)'],
       ['sunset', '晚霞', 'linear-gradient(135deg,#ff9f0a,#ff375f)'], ['ocean', '海洋', 'linear-gradient(135deg,#64d2ff,#0a84ff)'],
       ['graphite', '石墨', 'linear-gradient(135deg,#8e8e93,#48484a)']].map(([v, l, bg]) =>
        '<button class="wallpaper' + (v === ui.wallpaper ? ' sel' : '') + '" data-wall="' + v + '" style="background:' + bg + '"><span>' + l + '</span></button>').join('') +
      '</div></div>' +
    '<div class="section-title">Agent 头像</div>' +
    '<button type="button" id="agentAvatarEntry" class="avatar-entry" data-tip="打开窗口选择一个 Agent，再上传它的自定义头像">' +
    '<span class="avatar-entry-ico">'+icon('image')+'</span><span class="picker-meta"><strong>自定义 Agent 头像</strong>' +
    '<small>点击后选择具体 Agent</small></span><span class="ac-chev">›</span></button>' +
    '<div class="modal-actions"><button id="setExport">导出助手</button><button id="setImport">导入助手</button>' +
    '<button id="setCancel">取消</button><button id="setOk" class="primary">保存</button></div>');
  $('#settingsAccountEntry').onclick = accountModal;
  $('#apiEntry').onclick = () => apiModal('types');
  $('#agentAvatarEntry').onclick = agentAvatarPicker;
  const initial=structuredClone(state.ui);
  revertSettings=()=>{state.ui=initial;applyUi();};
  const refreshUi=()=>applyUi();
  const segWire = (id, key) => document.querySelectorAll('#' + id + ' button').forEach(b => b.onclick = () => {
    state.ui[key] = b.dataset.v;
    document.querySelectorAll('#' + id + ' button').forEach(x => x.classList.toggle('sel', x === b)); refreshUi(); });
  segWire('uiTheme', 'themeMode'); segWire('uiBubble', 'bubbleStyle');
  document.querySelectorAll('[data-accent]').forEach(b => b.onclick = () => {
    state.ui.accent = b.dataset.accent; $('#uiAccentCustom').value = b.dataset.accent;
    document.querySelectorAll('[data-accent]').forEach(x => x.classList.toggle('sel', x === b)); refreshUi(); });
  $('#uiAccentCustom').oninput = e => { state.ui.accent = e.target.value; refreshUi(); };
  $('#uiFont').oninput = e => { state.ui.fontSize = parseFloat(e.target.value); $('#uiFontV').textContent = e.target.value + 'px'; refreshUi(); };
  $('#uiSide').oninput = e => { state.ui.sidebarWidth = parseInt(e.target.value); $('#uiSideV').textContent = e.target.value + 'px'; refreshUi(); };
  $('#uiCompact').onclick = e => { state.ui.compact = !state.ui.compact;
    e.currentTarget.classList.toggle('on', state.ui.compact); refreshUi(); };
  document.querySelectorAll('[data-wall]').forEach(b => b.onclick = () => {
    state.ui.wallpaper = b.dataset.wall;
    document.querySelectorAll('[data-wall]').forEach(x => x.classList.toggle('sel', x === b)); refreshUi(); });
  const ocBtn = $('#ollamaCheck');
  if (ocBtn) ocBtn.onclick = async () => {
    const out = $('#ollamaResult'); out.textContent = '检测中…';
    const base = (document.querySelector('[data-base="ollama"]') || {}).value || 'http://localhost:11434';
    const r = await window.api.checkOllama(base.trim());
    out.textContent = r.ok
      ? (r.models.length ? '✅ 已连接，已下载模型：' + r.models.join('、') + '。在顶部选 Ollama 本地、模型填其中一个即可。'
                         : '✅ Ollama 已运行，但还没下载模型。终端运行：ollama pull qwen2.5:1.5b')
      : '❌ 未检测到 Ollama（' + r.error + '）。先到 ollama.com 安装并打开，再运行 ollama pull qwen2.5:1.5b，然后重新检测。';
  };
  $('#setCancel').onclick = closeModal;
  $('#setExport').onclick = async () => {
    const { groups, agents, maxIterations, theme, ui } = state;
    const p = await window.api.exportFile('greeagent-settings.json', JSON.stringify({ groups, agents:agents.map(({memory,...a})=>a), maxIterations, theme, ui }, null, 2));
    if (p) toast('已导出到 ' + p);
  };
  $('#setImport').onclick = () => {
    const inp = document.createElement('input'); inp.type = 'file'; inp.accept = '.json';
    inp.onchange = async () => { try {
      const data = JSON.parse(await inp.files[0].text());
      if(!Array.isArray(data.groups)||!Array.isArray(data.agents)||!data.groups.length||!data.agents.length)throw Error();
      const groups=data.groups.map(g=>({id:uid(),name:String(g.name).slice(0,60)}));
      const agents=data.agents.map(a=>{
        const idx=data.groups.findIndex(g=>g.id===a.groupId);
        if(idx<0||!presets.some(p=>p.id===a.providerId))throw Error();
        return {id:uid(),groupId:groups[idx].id,name:String(a.name).slice(0,60),emoji:String(a.emoji).slice(0,8),
          color:/^#[0-9a-f]{6}$/i.test(a.color)?a.color:COLORS[0],model:String(a.model),temperature:Math.max(0,Math.min(2,Number(a.temperature)||0)),
          toolsEnabled:false,systemPrompt:String(a.systemPrompt||''),avatarDataUrl:validAvatar(a.avatarDataUrl),providerId:a.providerId};
      });
      openModal('导入助手','<p>将追加 '+agents.length+' 个助手，保留当前对话。请先检查导入的指令。工具默认关闭，服务地址与密钥保持原设置。</p><div class="modal-actions"><button id="merge" class="primary">追加助手</button></div>');
      $('#merge').onclick=()=>{state.groups.push(...groups);state.agents.push(...agents);save();closeModal();renderAll();};
    } catch { toast('导入失败：文件不是有效设置'); } };
    inp.click();
  };
  $('#setOk').onclick = async () => {
    revertSettings=null;
    state.maxIterations = Math.min(20, Math.max(1, parseInt($('#setMax').value) || 8));
    await save(); closeModal(); toast('设置已保存');
  };
}

/* ---------- Events ---------- */
$('#sendBtn').onclick = send;
const attachMenu = $('#attachMenu');
function closeAttachMenu() { attachMenu.hidden = true; $('#attachBtn').setAttribute('aria-expanded', 'false'); }
$('#attachBtn').onclick = e => { e.stopPropagation(); const open = attachMenu.hidden;
  attachMenu.hidden = !open; $('#attachBtn').setAttribute('aria-expanded', String(open)); };
$('#uploadFileBtn').onclick = () => { closeAttachMenu(); $('#fileInput').click(); };
$('#uploadImageBtn').onclick = () => { closeAttachMenu(); $('#imageInput').click(); };
document.addEventListener('click', e => { if (!attachMenu.hidden && !e.target.closest('.attach-wrap')) closeAttachMenu(); });
document.addEventListener('keydown', e => { if (e.key === 'Escape') closeAttachMenu(); });
/* Single download button: click opens Windows/macOS/release/GitHub choices */
const downloadMenu = $('#downloadMenu');
function closeDownloadMenu() { downloadMenu.hidden = true; $('#downloadBtn').setAttribute('aria-expanded', 'false'); }
$('#downloadBtn').onclick = e => { e.stopPropagation(); const open = downloadMenu.hidden;
  downloadMenu.hidden = !open; $('#downloadBtn').setAttribute('aria-expanded', String(open)); };
downloadMenu.addEventListener('click', () => closeDownloadMenu());
document.addEventListener('click', e => { if (!downloadMenu.hidden && !e.target.closest('.download-wrap')) closeDownloadMenu(); });
document.addEventListener('keydown', e => { if (e.key === 'Escape') closeDownloadMenu(); });
for (const id of ['#fileInput', '#imageInput'])
  $(id).addEventListener('change', e => { addFiles(e.target.files); e.target.value = ''; });
$('#input').addEventListener('paste', e => {
  const files = [...(e.clipboardData || {}).files || []];
  if (files.length) { e.preventDefault(); addFiles(files); }
});
let dragDepth = 0;
document.addEventListener('dragenter', e => { if ([...(e.dataTransfer || {}).types || []].includes('Files')) { dragDepth++; $('#dropOverlay').hidden = false; } });
document.addEventListener('dragleave', () => { if (--dragDepth <= 0) { dragDepth = 0; $('#dropOverlay').hidden = true; } });
document.addEventListener('dragover', e => e.preventDefault());
document.addEventListener('drop', e => { e.preventDefault(); dragDepth = 0; $('#dropOverlay').hidden = true;
  if (e.dataTransfer.files.length) addFiles(e.dataTransfer.files); });
$('#stopBtn').onclick=()=>{
  if(!streaming)return;
  const current=streaming;
  if(current.roomRun)current.roomRun.stopped=true;
  window.api.stopChat(current.runId);
  if(current.roomRun&&streaming===current)finishStream((current.text?current.text+'\n':'')+'已停止生成',null,true);
};
$('#newRoom').onclick=()=>roomEditor();
$('#input').addEventListener('keydown', e => { if (e.key === 'Enter' && !e.shiftKey && !e.isComposing && e.keyCode!==229) { e.preventDefault(); send(); } });
$('#newAgentBtn').onclick = () => agentModal(null);
$('#newGroupBtn').onclick = () => promptModal('新建分组', '新分组', v => { state.groups.push({ id: uid(), name: v }); save(); renderTree(); });
$('#settingsBtn').onclick = settingsModal;
$('#themeBtn').onclick=()=>{state.ui.themeMode=state.theme==='light'?'dark':'light';applyUi();save();};
$('#accountBtn').onclick = accountModal;
$('#search').addEventListener('input', renderTree);
$('#modelPickerBtn').onclick = () => conv()?.room?roomEditor(conv()):apiModal('types');
$('#exportBtn').onclick = async () => {
  const c = conv(); if (!c) return toast('当前没有对话');
  const mdText = '# ' + c.title + '\n\n' + c.messages.map(m =>
    (m.role === 'user' ? '**🧑 我**' : m.role === 'assistant' ? '**' + (m.speaker?m.speaker.name+' · '+m.stage+' · '+m.speaker.model:agent().name) + '**' : '> ' + m.content) +
    (m.role === 'tool-note' ? '' : '\n\n' + m.content)).join('\n\n---\n\n');
  const p = await window.api.exportFile(c.title.replace(/[\\/:*?"<>|]/g, '_') + '.md', mdText);
  if (p) toast('已导出到 ' + p);
};
const mobile=matchMedia('(max-width:760px)');
function toggleSide(open) {
  document.body.classList.toggle(mobile.matches?'drawer':'folded',mobile.matches?open:!open);
}
$('#expand').onclick=()=>toggleSide(true);
$('#veil').onclick=$('#fold').onclick=()=>toggleSide(false);
$('#phoneNew').onclick=$('#newChat').onclick=()=>newConversation();
$('#agentTitle').onclick=()=>conv()?.room?roomEditor(conv()):agentModal(agent());
$('#input').oninput=resizeInput;
$('#memoryBtn').onclick=()=>{
  const a=agent();
  openModal('长期记忆','<p class="note">仅用于「'+esc(a.name)+'」的对话。每次提问都会随系统指令发送给所选模型，请勿填写密钥或其他敏感信息。</p>'+
    '<div class="field"><textarea maxlength="3000" id="memory" rows="6" placeholder="例如，默认用中文回答，先给结论，再列出依据。">'+esc(a.memory)+'</textarea></div>'+
    '<div class="modal-actions"><button id="forget">清空内容</button><button id="remember" class="primary">保存记忆</button></div>');
  $('#forget').onclick=()=>{$('#memory').value='';};
  $('#remember').onclick=()=>{a.memory=$('#memory').value.trim();save();closeModal();renderTop();toast(a.memory?'已更新记忆':'已清空记忆');};
};
$('#historyBtn').onclick=()=>{
  openModal('历史对话','<input id="historySearch" type="search" placeholder="搜索全部助手的对话标题和正文"><div id="history"></div>');
  const show=()=>{
    const q=$('#historySearch').value.trim().toLowerCase(), list=$('#history');
    list.replaceChildren();
    for(const c of state.conversations.filter(c=>matches(c,q)))conversationRow(c,list,true);
    if(!list.childElementCount)list.innerHTML='<p class="note">'+(q?'未找到相关对话':'还没有对话。发送第一条消息后，对话会保存在这里。')+'</p>';
  };
  $('#historySearch').oninput=show;show();$('#historySearch').focus();
};
document.addEventListener('keydown', e=>{
  if(e.isComposing)return;
  if($('.crop-backdrop')){if(e.key==='Escape')$('.crop-backdrop').click();return;}
  if(!$('#modalBackdrop').hidden){
    if(e.key==='Escape')closeModal();
    if(e.key==='Enter'&&e.target.id==='pmInput')$('#pmOk').click();
    if(e.key==='Tab'){
      const items=[...document.querySelectorAll('#modal button,#modal input,#modal textarea,#modal select,#modal a')].filter(x=>x.offsetWidth&&!x.disabled);
      if(e.shiftKey&&document.activeElement===items[0]){e.preventDefault();items.at(-1).focus();}
      else if(!e.shiftKey&&document.activeElement===items.at(-1)){e.preventDefault();items[0].focus();}
    }
    return;
  }
  if((e.ctrlKey||e.metaKey)&&e.key.toLowerCase()==='k'){e.preventDefault();toggleSide(true);$('#search').focus();}
  if((e.ctrlKey||e.metaKey)&&e.key.toLowerCase()==='n'){e.preventDefault();newConversation();}
  if(e.key==='Escape'){document.body.classList.remove('drawer');}
});
(async () => {
  presets = await window.api.presets();
  try { account = await window.api.getAccount(); } catch { account = { current: null, users: [] }; }
  const saved = await window.api.getState();
  if (saved && saved.agents && saved.agents.length) {
    state = Object.assign(defaultState(), saved);
  }
  renderAll();
})();

// ---- Custom hover tooltips: show after mouse stops 1s (Apple-style, no native title) ----
(function initTooltips() {
  const tip = document.createElement('div');
  tip.id = 'tooltip'; tip.setAttribute('role', 'tooltip'); tip.hidden = true;
  document.body.appendChild(tip);
  let timer = null, current = null;
  const hide = () => { clearTimeout(timer); timer = null; current = null; tip.hidden = true; tip.classList.remove('show'); };
  const textOf = el => {
    let t = el.getAttribute('data-tip');
    if (!t && el.title) { t = el.title; el.setAttribute('data-tip', t); el.removeAttribute('title'); }
    return t || el.getAttribute("aria-label") || el.textContent.trim();
  };
  const show = el => {
    const t = textOf(el); if (!t) return;
    tip.textContent = t; tip.hidden = false;
    const r = el.getBoundingClientRect(), tw = tip.offsetWidth, th = tip.offsetHeight;
    const x = Math.min(Math.max(8, r.left + r.width / 2 - tw / 2), innerWidth - tw - 8);
    let y = r.top - th - 10; if (y < 8) y = r.bottom + 10;
    tip.style.left = x + 'px'; tip.style.top = y + 'px';
    requestAnimationFrame(() => tip.classList.add('show'));
  };
  document.addEventListener('mousemove', e => {
    const el = e.target.closest && e.target.closest('[data-tip],[title],button');
    if (!el || !textOf(el)) { hide(); return; }
    if (el !== current) { hide(); current = el; }
    clearTimeout(timer); tip.hidden = true; tip.classList.remove('show');
    timer = setTimeout(() => { if (current === el) show(el); }, 1000);
  }, true);
  document.addEventListener('mouseleave', hide, true);
  document.addEventListener('click', hide, true);
  document.addEventListener('keydown', hide, true);
  addEventListener('scroll', hide, true);
  document.addEventListener('focusin', e => {
    const el = e.target.closest && e.target.closest('[data-tip]');
    if (el) { current = el; clearTimeout(timer); timer = setTimeout(() => show(el), 1000); }
  });
  document.addEventListener('focusout', hide, true);
})();
