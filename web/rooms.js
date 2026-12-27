'use strict';
function roomIcon(mode) {return mode==='create'?'pen-tool':'messages-square';}
function roster(room) {
  return '<span class="roster">'+Collab.members(room,state.agents).slice(0,3).map(agentAvatarHtml).join('')+'</span>';
}
function listRooms(q){
  const list=$('#roomList');
  const rooms=state.conversations.filter(c=>c.room&&(!q||matches(c,q)||
    Collab.members(c.room,state.agents).some(a=>a.name.toLowerCase().includes(q))));
  list.hidden=!rooms.length;
  list.innerHTML='<div class="room-cap">群聊 <small>'+rooms.length+'</small></div>';
  for(const c of rooms)conversationRow(c,list);
}

function roomEditor(c=null){
  if(c&&streaming?.convId===c.id)return toast('请先停止本轮协作，再编辑群聊');
  if(state.agents.length<2)return toast('请先新建一位助手。群聊至少需要两位助手。');
  const room=c?structuredClone(c.room):{mode:'discuss',ids:[agent().id],rounds:1,memory:false};
  room.ids=Collab.members(room,state.agents).map(a=>a.id);
  const modes=[['discuss','依次发言，回应不同观点'],['create','各自贡献，主笔整合成稿']];
  openModal(c?'管理群聊':'新建群聊',
    '<div class="mode-cards">'+modes.map(([mode,note])=>
      '<button type="button" data-mode="'+mode+'">'+icon(roomIcon(mode),20)+
      '<strong>'+Collab.describe(mode)+'</strong><small>'+note+'</small></button>').join('')+'</div>'+
    '<div class="field"><label for="roomTitle">群聊名称</label><input id="roomTitle" maxlength="54" placeholder="选填，默认使用第一条消息" value="'+esc(c?.title||'')+'"></div>'+
    '<div class="member-cap"><b>选择助手</b><span id="memberCount"></span></div>'+
    '<div class="members">'+state.agents.map(a=>
      '<button data-member="'+esc(a.id)+'" data-tip="'+esc(a.name+' · '+a.model)+'">'+agentAvatarHtml(a)+
      '<span><b>'+esc(a.name)+'</b><small>'+esc(a.model)+'</small></span><i></i></button>').join('')+'</div>'+
    '<div class="room-line" id="roundLine"><label for="rounds">讨论轮数</label><select id="rounds"><option value="1">一轮 · 分享观点</option><option value="2">两轮 · 互相评议</option></select></div>'+
    '<div class="room-line" id="leadLine"><label for="lead">指定主笔</label><select id="lead"></select></div>'+
    '<label class="memory-toggle"><input id="allowMemory" type="checkbox">允许助手参考各自的长期记忆</label>'+
    '<p class="note room-note">按选择顺序发言。群内消息和附件会发送给所选模型，可能产生费用。免费通道可能限流或切换至 LLM7。不会读取单聊记录。</p>'+
    '<div class="modal-actions"><span id="turnCount"></span><button id="roomCancel">取消</button><button class="primary" id="roomSave">'+(c?'保存修改':'创建群聊')+'</button></div>');
  const refresh=()=>{
    const team=Collab.members(room,state.agents);
    const create=room.mode==='create';
    document.querySelectorAll('[data-mode]').forEach(b=>b.setAttribute('aria-pressed',String(room.mode===b.dataset.mode)));
    document.querySelectorAll('[data-member]').forEach(b=>{
      const n=room.ids.indexOf(b.dataset.member);
      b.setAttribute('aria-pressed',String(n!==-1));
      b.querySelector('i').textContent=n===-1?'':n+1;
    });
    $('#memberCount').textContent='已选 '+team.length+' 位';
    $('#leadLine').hidden=!create;
    $('#roundLine').hidden=create;
    if(!room.ids.includes(room.lead))room.lead=team[0]?.id;
    $('#lead').innerHTML=team.map(a=>'<option value="'+esc(a.id)+'">'+esc(a.name)+'</option>').join('');
    $('#lead').value=room.lead||'';
    const demoLead=create&&team.find(a=>a.id===room.lead)?.providerId==='demo';
    $('#roomSave').disabled=team.length<2||demoLead;
    $('#turnCount').textContent=team.length<2?'至少选择 2 位':demoLead?'请选择非演示模型作为主笔':'每次发送 · '+Collab.plan(room,team).length+' 次发言';
  };
  $('#rounds').value=String(room.rounds);
  $('#rounds').onchange=e=>{room.rounds=Number(e.target.value);refresh();};
  $('#lead').onchange=e=>room.lead=e.target.value;
  $('#allowMemory').checked=room.memory;
  document.querySelectorAll('[data-mode]').forEach(b=>b.onclick=()=>{room.mode=b.dataset.mode;refresh();});
  document.querySelectorAll('[data-member]').forEach(b=>b.onclick=()=>{
    const id=b.dataset.member;
    if(room.ids.includes(id))room.ids=room.ids.filter(x=>x!==id);
    else room.ids.push(id);
    refresh();
  });
  $('#roomCancel').onclick=closeModal;
  $('#roomSave').onclick=()=>{
    if(room.ids.length<2)return;
    room.memory=$('#allowMemory').checked;
    const title=$('#roomTitle').value.trim();
    const chat=c||{id:uid(),messages:[],createdAt:Date.now()};
    chat.room=room;
    chat.autoTitle=!title||!!(c?.autoTitle&&title===c.title);
    chat.title=title||Collab.describe(room.mode);
    if(!c)state.conversations.unshift(chat);
    $('#search').value='';
    closeModal();selectChat(agent(),chat);$('#input').focus();
  };
  refresh();
}

function renderRoom(c){
  const room=c.room, team=Collab.members(room,state.agents);
  const mode=Collab.describe(room.mode);
  $('#agentTitle').innerHTML=roster(room)+'<span>'+esc(c.title)+'</span>'+icon('chevron-down',15);
  $('#agentTitle').dataset.tip='管理群聊成员和协作方式';
  $('#chatTitle').textContent=mode;
  $('#input').placeholder=room.mode==='create'?'描述要完成的作品、受众和交付要求…':'提出一个问题，听听大家的观点…';
  $('#modelPickerBtn').innerHTML=icon(roomIcon(room.mode))+'<span>'+mode+' · '+team.length+' 人</span>'+icon('chevron-down',14);
  $('#modelPickerBtn').dataset.tip='调整群聊成员、轮数或主笔';
  $('#footnote').textContent=team.length<2?'成员不足，请点击群名添加助手。':
    '每次发送将发言 '+Collab.plan(room,team).length+' 次，群内消息和附件会共享给各成员模型。'+
    (team.some(a=>a.providerId==='pollinations')?'免费通道可能限流。':'');
  if(c.messages.length)return;
  $('#greeting').textContent=room.mode==='create'?'一起完成什么作品？':'今天，一起聊点什么？';
  const people=document.createElement('div');
  people.className='gather';
  for(const a of team){
    const b=document.createElement('button');
    b.innerHTML=agentAvatarHtml(a)+'<span>'+esc(a.name)+'</span>'+(room.mode==='create'&&room.lead===a.id?'<small>主笔</small>':'');
    b.dataset.tip='编辑 '+a.name+' · '+a.model;
    b.onclick=()=>agentModal(a);
    people.append(b);
  }
  const edit=document.createElement('button');
  edit.innerHTML=icon('user-round-plus',16)+'调整成员';
  edit.onclick=()=>roomEditor(c);
  people.append(edit);
  $('#starters').replaceChildren(people);
}

// Preserve author, model and role on every message even after edits or removal.
// Custom avatar data stays on the agent rather than duplicating it on every turn.
function roomBubble(m,body){
  const person=state.agents.find(a=>a.id===m.speaker.id)||m.speaker;
  const el=bubbleEl('assistant',body,person);
  const label=document.createElement('div');
  label.className='byline';
  label.innerHTML='<strong>'+esc(m.speaker.name)+'</strong><span>'+esc(m.stage)+'</span><small>'+esc(m.speaker.model)+'</small>';
  el.querySelector('.bubble').before(label);
  el.classList.add('authored');
  if(m.final&&!m.failed)el.classList.add('work');
  return el;
}

function roomProgress(){
  const el=$('#roomProgress'), run=streaming?.roomRun;
  el.hidden=!run;
  if(!run)return;
  const here=run.chat.id===state.activeConvId;
  const next=run.team.find(a=>a.id===run.turns[run.index].id);
  el.innerHTML='<button id="returnRoom"><span class="pulse"></span>'+esc(here?next.name+' 正在发言':run.chat.title+' · 返回群聊')+'</button>'+
    '<progress max="'+run.turns.length+'" value="'+(run.index+1)+'"></progress><small>'+(run.index+1)+' / '+run.turns.length+'</small>';
  $('#returnRoom').onclick=()=>selectChat(agent(),run.chat);
}

function startRoom(c,text){
  const team=Collab.members(c.room,state.agents);
  if(team.length<2||c.room.mode==='create'&&team.find(a=>a.id===c.room.lead)?.providerId==='demo')return roomEditor(c);
  if(team.some(a=>a.providerId==='pollinations')&&(pendingAttachments.some(a=>a.kind==='image')||
    c.messages.some(m=>m.attachments?.some(a=>a.kind==='image'))))return toast('群内有纯文本免费助手。请先改用支持图片的模型。');
  const attachments=pendingAttachments;
  pendingAttachments=[];renderAttachChips();$('#input').value='';resizeInput();
  const task=text||'请分析所附文件';
  if(c.autoTitle){c.title=(text||attachments[0].name).slice(0,28);c.autoTitle=false;}
  state.conversations=[c,...state.conversations.filter(x=>x!==c)];
  c.messages.push({role:'user',content:task,attachments:attachments.length?attachments:undefined});
  const run={chat:c,team:structuredClone(team),turns:Collab.plan(c.room,team),index:0,successes:0,
    settings:structuredClone(state.providerSettings),maxIterations:state.maxIterations};
  nextTurn(run);
}
function nextTurn(run){
  const turn=run.turns[run.index],c=run.chat;
  const a=run.team.find(x=>x.id===turn.id);
  const {id,name,model,providerId,kind,color,emoji}=a;
  const meta={speaker:{id,name,model,providerId,kind,color,emoji},stage:turn.stage,final:!!turn.final};
  const {history,systemPrompt}=Collab.context(c.room,run.team,c.messages,turn);
  // Offline calculator demos should only inspect the current task.
  if(providerId==='demo')history[0]=c.messages.findLast(m=>m.role==='user');
  const runId=uid(), el=roomBubble(meta,'<em>思考中…</em>');
  streaming={runId,convId:c.id,el,text:'',roomRun:run,meta};
  $('#stopBtn').hidden=false;$('#sendBtn').hidden=true;
  save();renderAll();
  const preset=presets.find(p=>p.id===providerId);
  const baseUrl=run.settings[providerId]?.baseUrl||preset?.baseUrl||'';
  window.api.runChat({runId,providerId,model,baseUrl,history,systemPrompt,temperature:a.temperature,
    toolsEnabled:a.toolsEnabled,maxIterations:run.maxIterations})
    .catch(e=>{if(streaming?.runId===runId)finishStream('发送失败 · '+e.message,null,true);});
}

function finishTurn(current,content,usage,failed){
  const run=current.roomRun;
  run.chat.messages.push({...current.meta,role:'assistant',content,failed,usage:usage||undefined});
  if(!failed)run.successes++;
  run.index++;
  const next=run.turns[run.index];
  if(!run.stopped&&next&&(!next.final||run.successes))return nextTurn(run);
  streaming=null;
  $('#sendBtn').hidden=false;$('#stopBtn').hidden=true;
  save();renderAll();
  if(run.stopped)toast('已停止整轮协作，已完成的发言已保存');
  else if(!run.successes)toast('没有成员成功回复，请检查模型配置或稍后重试');
  else if(run.successes<run.turns.length)toast('部分成员未能完成发言，请查看群聊记录');
}
