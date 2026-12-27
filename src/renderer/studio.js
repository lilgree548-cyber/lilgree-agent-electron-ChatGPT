'use strict';
function icon(id, size = 18) {
  return '<svg aria-hidden="true" width="'+size+'" height="'+size+'" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round">'+(glyphs[id] || glyphs.sparkles)+'</svg>';
}
for (const el of document.querySelectorAll('[data-icon]')) {
  el.innerHTML = icon(el.dataset.icon);
  if (el.dataset.tip) el.setAttribute('aria-label', el.dataset.tip);
}
for (const el of document.querySelectorAll('[data-key]')) {
  el.textContent = (/Mac/.test(navigator.platform) ? '⌘ ' : 'Ctrl ')+el.dataset.key;
}
const repo = 'https://github.com/lilgree548-cyber/lilgree-agent-electron-ChatGPT';
const downloadRoot = repo + '/releases/download/v0.5.1/LilGree-Agent-ChatGPT-0.5.1-';
document.querySelector('#downloadMenu').innerHTML = [
  ['macOS', 'Apple 芯片 · arm64', downloadRoot+'macOS-arm64.dmg'],
  ['macOS', 'Intel · x64', downloadRoot+'macOS-x64.dmg'],
  ['Windows', '64 位安装程序', downloadRoot+'Windows-x64.exe'],
  ['GitHub', '源码和发布说明', repo],
].map(([name,desc,url])=>'<a role="menuitem" href="'+url+'" target="_blank" rel="noreferrer">'+icon(name==='GitHub'?'code-xml':'laptop')+'<span><strong>'+name+'</strong><small>'+desc+'</small></span></a>').join('');

// A deterministic ink landscape, rendered once per palette at 2x resolution.
let scenePalette;
function landscape(dark) {
  if (scenePalette === dark) return;
  scenePalette = dark;
  const c = document.querySelector('#scene').getContext('2d');
  let seed = 347;
  const rand = () => (seed = 16807 * seed % 2147483647) / 2147483647;
  c.setTransform(2,0,0,2,0,0);
  c.clearRect(0,0,800,190);
  function wash(x,y,w,h,color) {
    c.save(); c.translate(x,y); c.scale(w,h);
    const g=c.createRadialGradient(0,0,0,0,0,1);
    g.addColorStop(0,color);g.addColorStop(1,color.slice(0,7)+'00');
    c.fillStyle=g; c.fillRect(-1,-1,2,2); c.restore();
  }
  wash(398,108,385,112,dark?'#fc936746':'#ffd9a880');
  const gradient=c.createLinearGradient(0,38,0,123);
  gradient.addColorStop(0,'#ff753d');gradient.addColorStop(1,'#ffc78c');
  c.fillStyle=gradient; c.beginPath(); c.arc(411,85,42,0,Math.PI*2); c.fill();
  function poly(points, color) {
    c.fillStyle=color; c.beginPath(); for(const [x,y] of points) c.lineTo(x,y); c.closePath(); c.fill();
  }
  function ridge(pts, color, depth, trees=0) {
    const path=[];
    function detail(x,y,X,Y,n) {
      if(X-x<1) { path.push([x,y]); return; }
      const u=(x+X)/2,v=(y+Y)/2+(rand()-.5)*n;
      detail(x,y,u,v,n*.62); detail(u,v,X,Y,n*.62);
    }
    for(let i=1;i<pts.length;i++) detail(...pts[i-1],...pts[i],Math.min(15,(pts[i][0]-pts[i-1][0])*.25));
    poly([...path,[pts.at(-1)[0],depth],[pts[0][0],depth]], color);
    if(trees) for(const [x,y] of path) {
      if(rand()>.32) continue;
      const h=trees*(.15+rand()**3)*Math.min(1,(depth-y)/16);
      for(let j=0;j<7;j++){
        const w=h*(.04+j*.017),b=y-h+j*h*.13;
        poly([[x,b],[x-w*rand(),b+h*.29],[x+w*rand(),b+h*.29]],color);
      }
    }
  }
  const tones = dark ? ['#76534a','#a16a53','#665450','#444549','#30383d','#1c242a'] :
    ['#f7dfc9','#fac79f','#dca987','#a48c7a','#655e54','#363c37'];
  ridge([[0,104],[128,79],[230,93],[318,62],[378,99],[406,110],[505,79],[566,46],[628,89],[710,70],[800,119]],tones[0],130);
  ridge([[0,76],[170,47],[244,70],[346,100],[418,119],[528,91],[606,68],[705,89],[800,120]],tones[1],131);
  ridge([[0,110],[125,64],[178,83],[213,78],[326,111],[360,123],[435,130],[522,110],[645,60],[738,53],[800,98]],tones[2],132);
  ridge([[0,89],[115,73],[172,98],[207,101],[275,122],[354,135]],tones[3],135,7);
  ridge([[468,134],[539,120],[576,102],[607,106],[680,79],[730,69],[800,97]],tones[3],135,6);
  wash(413,134,350,30,dark?'#fcab7544':'#fff3d9ee');
  for(let i=0;i<740;i++) {
    const x=rand()*800,y=132+rand()*56;
    c.fillStyle= Math.abs(x-411)<rand()*50?'#ff9d5659':tones[3]+'37';
    c.fillRect(x,y,rand()*26,.3+rand()*.65);
  }
  ridge([[0,70],[114,94],[179,115],[214,120],[300,142]],tones[4],142,18);
  ridge([[523,141],[605,122],[636,112],[695,103],[800,76]],tones[4],141,20);
  ridge([[0,94],[99,108],[171,134],[234,151]],tones[5],151,34);
  ridge([[596,152],[655,135],[728,94],[800,86]],tones[5],152,30);
  poly([[437,151],[460,150],[455,154],[441,154]],'#4a3930');
  poly([[447,149],[447,124],[458,148]],'#d45629');
  poly([[445,149],[446,132],[438,149]],'#e49563');
  for(const [x,y,w] of [[320,39,7],[338,46,5],[301,45,4],[355,35,4],[345,29,3]]) {
    c.beginPath(); c.moveTo(x-w,y-2); c.quadraticCurveTo(x-2,y-2,x,y+2); c.quadraticCurveTo(x+1,y-2,x+w,y-3);
    c.lineWidth=1.3; c.strokeStyle=dark?'#ffd8af':'#594c46'; c.stroke();
  }
  const frame = c.getImageData(0,0,1600,380), d = frame.data;
  for(let i=0;i<d.length;i+=4) {
    const n = (rand()-.5)*22;
    for(let k=0;k<3;k++) d[i+k]+=n;
    const x=i/4%1600/2, y=Math.floor(i/6400)/2;
    d[i+3]*=Math.min(1,Math.max(0, (1-((x-400)/393)**2-((y-105)/102)**2)*1.8))*Math.min(1,(190-y)/42);
  }
  c.putImageData(frame,0,0);
}
