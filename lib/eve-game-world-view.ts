import { createWorld, type WorldKind } from './eve-game-world.ts';
import { games } from './eve-game-project.ts';
import type { GameSpec } from './eve-game-engine.ts';

export const defaultWorld = {seed:1,goal:5,hero:'星',prize:'星'};
export function saveKey(kind:WorldKind,spec?:GameSpec) {
  const s=spec??defaultWorld;
  return JSON.stringify(['eve-journey/1',kind,s.seed,s.goal,s.hero,s.prize,spec?.title??games[kind].title]);
}

export function worldPage(kind:WorldKind,spec?:GameSpec,testId?:string,studio=false) {
  if(testId!==undefined&&!/^[a-f0-9-]{36}$/.test(testId))throw Error('invalid test id');
  const world=createWorld(kind,spec??defaultWorld), game=games[kind], title=spec?.title??game.title;
  const data=JSON.stringify({kind,title,world,bridge:studio&&!testId,key:saveKey(kind,spec),palette:spec?.palette??2,rule:game.rule}).replaceAll('<','\\u003c');
  return `<!doctype html><html lang="ja"><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1">
<meta http-equiv="Content-Security-Policy" content="default-src 'none'; style-src 'unsafe-inline'; script-src 'unsafe-inline'; base-uri 'none'; form-action 'none'">
<title>Eve</title>
<style>
*{box-sizing:border-box}html,body{margin:0;background:#0b1a2a;color:#fcfaf0;font:600 16px/1.5 system-ui,sans-serif;text-align:center;min-height:100%}
body{--accent:#f4bd70;--light:#a7ebde;--sky:#1d5271;--sea:#133854}
main{min-height:345px;height:100dvh;display:grid;grid-template-rows:auto minmax(135px,1fr) auto auto;gap:6px;max-width:1100px;margin:auto;padding:9px clamp(9px,3vw,26px) 12px}
header,nav,.row{display:flex;align-items:center;gap:7px}header{justify-content:space-between;min-width:0}
strong{font-size:clamp(15px,3vw,20px);overflow:hidden;text-overflow:ellipsis;white-space:nowrap}
button{font:inherit;min-height:44px;border:1px solid #7090a3;color:white;background:#193b54;border-radius:12px;padding:7px 13px;cursor:pointer;touch-action:manipulation}
button:first-child:not(.quiet){color:#14242c;border-color:var(--accent);background:var(--accent)}
button:active{transform:translateY(1px)}button:disabled{opacity:.54}button:focus-visible{outline:3px solid #fff;outline-offset:2px}
.quiet{font-size:14px;min-height:44px;white-space:nowrap;border-color:#ffffff38;background:#0f2639;padding:4px 9px}
[hidden]{display:none!important}#stage{position:relative;display:grid;place-items:center;overflow:hidden;border-radius:15px;background:radial-gradient(ellipse at 62% 65%,var(--sky),var(--sea));isolation:isolate}
svg{width:100%;height:100%;position:absolute;inset:0}#scene{width:100%;height:100%;position:absolute;inset:0}#stage svg text{font-family:system-ui,sans-serif;font-weight:700}
#caption{position:absolute;top:7px;left:10px;text-align:left;font-size:14px;color:var(--light);white-space:pre-line;text-shadow:0 1px 3px #00172c;line-height:1.35}
#tip{margin:auto;max-width:780px;padding:2px;line-height:1.4}nav{justify-content:center;flex-wrap:wrap}nav button{flex:1;min-width:70px;max-width:250px}
#info{font-size:13px;position:absolute;bottom:8px;right:10px;background:#091d2de6;color:#ffdfad;border-radius:8px;padding:3px 9px;max-width:90%}
@media(max-width:540px){main{gap:5px;padding:5px 7px 9px}nav{gap:5px}nav button{font-size:14px;padding:7px 6px;min-width:52px}#caption{font-size:12px}#tip{font-size:15px}header{gap:4px}.quiet{font-size:13px;min-height:44px}}
@media(max-height:390px) and (min-width:630px){main{height:100dvh;min-height:264px;grid-template-columns:1.3fr 1fr;grid-template-rows:auto 1fr auto;column-gap:15px}header{grid-column:1/-1}#stage{grid-row:2/4}nav{display:grid;grid-template-columns:repeat(2,1fr)}#tip{font-size:14px}}
</style>
<main><header><strong id="title"></strong><div class="row"><button class="quiet" id="load" hidden>続きから</button><button class="quiet" id="save">保存</button></div></header>
<div id="stage"><div id="scene" aria-hidden="true"></div><span id="caption"></span><span role="status" hidden id="info"></span></div>
<div id="tip" aria-live="polite"></div><nav aria-label="ゲームの操作"></nav></main>
<script>
const config=${data};
${worldScript}
/*EVE_READY*/
/*EVE_TEST*/${testId?worldTest(testId):''}
</script></html>`;
}

const worldScript=String.raw`
const $=id=>document.getElementById(id),nodes=config.world.nodes,bar=document.querySelector('nav');
const skyThemes=[['#ac4b51','#492d53'],['#247187','#15344f'],['#488971','#154447'],['#684687','#25305e']];
const tone=skyThemes[config.palette-1]||skyThemes[1];
document.body.style.setProperty('--sky',tone[0]);document.body.style.setProperty('--sea',tone[1]);
document.title=$('title').textContent=config.title;
const bridge=config.bridge&&parent!==window;
let current=0,saved=-1,busy=false,autopilot=false,timer;
const stars=Array.from({length:40},(_,i)=>'<circle cx="'+(i*131%480)+'" cy="'+(i*i*17%160)+'" r="'+(.5+i%3*.4)+'" fill="#ffe7a1" opacity=".7"/>').join('');
const boat='<g fill="#67382d"><path d="M-23 1H23L12 12H-12Z"/><path d="M0 0V-25L18-4H1" fill="#fff1b5"/><path d="M-4-3V-18L-17-3Z" fill="#ef9367"/></g>';
const hero='<g id="courier" stroke="#162b3b" stroke-width="2" stroke-linejoin="round"><path d="M-7 0V-5H5V0" fill="none" stroke-width="4"/><rect x="-12" y="-25" width="23" height="22" rx="6" fill="#ff996c"/><path d="M-7-17H7V-9H-7Z M-7-17L0-12L7-17" fill="#fff5d1"/><rect x="-9" y="-37" width="19" height="14" rx="5" fill="#ffe7bc"/><path d="M-13-33H14L8-39H-7Z" fill="#f27551"/><path d="M-1-31V-28M6-31V-28" stroke-width="2.5"/></g>';
function at(x,y,what,scale=1){return '<g transform="translate('+x+' '+y+') scale('+scale+')">'+what+'</g>'}
const wave='<path d="M0 168Q60 145 120 163T240 164T360 163T480 158V224H0Z" fill="#1a687e"/><path d="M0 187Q60 163 120 182T240 180T360 179T480 179V224H0Z" fill="#16445c"/>';
const cloud='<path fill="#e0f3ec" d="M-48 0Q-55-22-31-21Q-23-37-5-30Q18-52 33-20Q53-21 48 0Z"/>';
function scene(content,compact=false){$('scene').innerHTML='<svg viewBox="'+(compact&&innerWidth<540?'103 -25 274 268':'0 -5 480 235')+'" xmlns="http://www.w3.org/2000/svg">'+stars+content+'</svg>'}
const inks={'◆':'#ffa975','●':'#8bdfc0','▲':'#a7c4ff','■':'#e2b1ef'};
function tile(mark,x,y){
 return at(x,y,'<rect x="-14" y="-14" width="28" height="28" rx="7" fill="'+(inks[mark]||'#0d243f80')+'"/><text y="6" font-size="17" fill="#1a3145" text-anchor="middle">'+(mark||'')+'</text>')
}
function board(n,cols=n.board){
 let b='',a=n.flights;
 for(let x=0;x<5;x++){
  for(let y=0;y<Math.max(4,cols[x].length);y++)b+=tile(cols[x][y],172+x*34,188-y*32);
  b+=at(172+x*34,221,'<text font-size="15" fill="#fff" text-anchor="middle">'+(x+1)+'</text>');
 }
 if(a){
  const [x,r,k]=a,g=Object.keys(inks),dx=[0,1,0,-1],dy=[1,0,-1,0];
  const y=r===0?50:20;
  b+=tile(g[k],172+x*34,y);
  if(r>=0)b+=tile(g[(k+3)%4],172+(x+dx[r])*34,y-31*dy[r]);
 }
 scene(b+at(69,183,hero,1.35)+at(411,186,boat,1.55),true)
}
function sky(n){
 const f=n.flights||[77,109],endX=62+f[1]*2.5,endY=183-f[0]*1.02;
 scene(at(92,191,cloud,1.2)+at(endX,endY,cloud,.95)+at(400,48,cloud,.42)+
 '<path stroke-dasharray="4 7" stroke="#d9ffff" stroke-width="2" fill="none" d="M62 155Q'+((endX+62)/2)+' -35 '+endX+' '+(endY-30)+'"/>'+
 '<rect x="'+(endX-30)+'" y="'+(endY-30)+'" width="60" height="7" rx="3" fill="#ffc36c"/>'+at(62,157,hero,.95));
}
function wild(n){
 const x=n.tile%8,y=Math.floor(n.tile/8);
 const tones=['#6db78a','#42879e','#b4bf6e','#788387'];
 let map='<rect x="309" y="20" width="148" height="148" rx="12" fill="#0b1d32" opacity=".94"/>';
 for(let k=0;k<64;k++){
   const a=k%8,b=Math.floor(k/8);
   map+=at(324+17*a,35+17*b,'<rect x="-7" y="-7" width="14" height="14" rx="3" fill="'+(k===n.tile?'#ff9865':k===n.landmark?'#ffdc86':'#345368')+'"/>'+
   (k===n.tile||k===n.landmark?'<text y="4" font-size="12" text-anchor="middle">'+(k===n.tile?'●':'◆')+'</text>':''));
 }
 const land=tones[n.biome];
 let bg=wave+'<path d="M0 171L108 88L238 106L310 220H0Z" fill="'+land+'"/>';
 for(let i=0;i<8;i++){
  const px=14+(i*47+x*9)%221,py=93+(i*15+y*9)%67;
  const shape=['<path d="M0 0V-35" stroke="#643a41" stroke-width="4"/><path d="M-17-9L0-52L17-9Z" fill="#245953"/>',
   '<ellipse rx="22" ry="7" fill="#8fcece"/>','<circle r="4" fill="#ffe295"/><path d="M0 5V20" stroke="#34735b"/>',
   '<path d="M-18 7L-6-18L12-14L18 7Z" fill="#5a6b7a"/>'][n.biome];
  bg+=at(px,py,shape,.6+(i%3)*.25);
 }
 scene(bg+at(132,186,hero,1.3)+map+'<text x="383" y="193" fill="#e8f4ef" text-anchor="middle" font-size="15">● 現在地　◆ 遺跡</text>');
}
function town(n){
 const s=n.step||0,p=n.place||0;
 const land=(x,y)=>at(x,y,'<ellipse rx="81" ry="18" fill="#254854"/><ellipse cy="-9" rx="81" ry="19" fill="#89c5a7"/>');
 const home='<rect x="-29" y="-38" width="58" height="38" rx="2" fill="#ffd390"/><path d="M-39-37L0-65L39-37Z" fill="#d97559"/><path d="M-19-29H-5V-14H-19ZM5-30H20V0H5Z" fill="#254854"/>';
 const tower='<path d="M-18 0L-10-80H10L18 0Z" fill="#fff5d8"/><path d="M-13-57H13L14-42H-14ZM-16-25H16L17-10H-17ZM-20-80H20L0-97Z" fill="#f4866a"/><rect x="-8" y="-77" width="16" height="13" fill="#ffd36b"/><path d="M-8-77L-196-99L-196-56L-8-64Z" fill="#fff6b644"/>';
 const tree='<path d="M0-5V-55" stroke="#422d3c" stroke-width="8"/><path d="M-25-14L-9-40H-21L0-80L21-40H9L25-14Z" fill="#4da880"/>';
 let back=wave+land(111,165)+land(372,143)+at(392,132,tower)+at(70,154,home,.85)+at(123,153,tree,.85);
 if(n.route==='橋'&&s>=5)back+='<path d="M158 153L320 133" stroke="#f8c37b" stroke-width="9" stroke-dasharray="12 2"/>';
 else back+=at(240,169,boat,1.1);
 if(p===2||n.scene==='fight')back+=at(155,155,tree,1.33)+at(94,152,tree,1.1);
 if(n.scene==='fight')back+=at(322,132,'<path d="M-28 0V-47L-14-31Q0-40 14-31L28-47V0Z" fill="#403957"/><path d="M-15-22L-4-18M15-22L4-18" stroke="#ffac64" stroke-width="5"/><path d="M-33 0L-40-73" stroke="#ffddad" stroke-width="5"/>',1.23);
 back+=at(p>=4?337:p===3?225:145,p>=4?130:p===3?167:155,hero,1.12);
 scene(back);
}
window.addEventListener('resize',()=>{if(!busy&&nodes[current].board)board(nodes[current])});
function toast(s){clearTimeout(timer);$('info').textContent=s;$('info').hidden=false;timer=setTimeout(()=>$('info').hidden=true,2200)}
function draw(){
 const n=nodes[current];
 $('tip').textContent=n.text;
 $('caption').textContent=n.board?(n.win?'連鎖成功':n.outcome?n.outcome+'連鎖':n.flights?.[1]<0?'落とす列を選択':'上の荷物を動かす'):n.scene==='sky'?(n.step+'段　'+(n.win?'到着':'上へ')):n.art;
 if(n.board)board(n);
 else if(n.scene==='sky')sky(n);
 else if(n.tile!==undefined)wild(n);else town(n);
 bar.replaceChildren();
 n.actions.forEach((label,i)=>{
   const b=document.createElement('button');b.type='button';b.textContent=label;b.onclick=()=>move(i);bar.append(b)
 });
 $('load').hidden=n.win||saved<0||saved===current;
 $('save').disabled=n.win;
}
function setBusy(value){
 busy=value;
 for(const b of document.querySelectorAll('button'))b.disabled=value;
}
function move(i){
 const old=nodes[current],next=old.next[i];if(busy||!Number.isInteger(next))return;
 const n=nodes[next];$('info').hidden=true;
 function arrive(){
   if(!autopilot&&bridge)parent.postMessage({eveWorld:'action',key:config.key,value:i},'*');
   if(n.win&&!autopilot){
     saved=-1;
     if(!bridge)try{localStorage.removeItem(config.key)}catch{}
   }
   current=next;setBusy(false);draw()
 }
 if(autopilot||matchMedia('(prefers-reduced-motion: reduce)').matches)return arrive();
 if(n.trace&&n.trace.length>0){
   setBusy(true);let j=0;
   function step(){if(j===n.trace.length){arrive();return}board(n,n.trace[j++]);setTimeout(step,260)}
   step();return
 }
 if(old.scene==='sky'&&!old.outcome){
   setBusy(true);
   const [height,,...ranges]=old.flights, tMax=24+Math.sqrt(576-4*height), t0=performance.now();
   const h=$('courier');
   function frame(t){
     const f=Math.min(1,Math.max(0,(t-t0)/590)),u=f*tMax;
     h.setAttribute('transform','translate('+(ranges[i]*f*2.5/.95)+' '+(-(12*u-.25*u*u)*1.02/.95)+')');
     if(f<1)requestAnimationFrame(frame);else arrive()
   }
   requestAnimationFrame(frame);return;
 }
 arrive()
}
function restore(value){
 if(Number.isInteger(value)&&value>=0&&value<nodes.length&&!nodes[value].win){saved=value;$('load').hidden=nodes[current].win||saved===current}
}
$('load').onclick=()=>{if(saved>=0&&!busy&&!nodes[current].win){current=saved;if(bridge)parent.postMessage({eveWorld:'load',key:config.key,value:saved},'*');draw();toast('保存した場所から再開')}};
$('save').onclick=()=>{
 if(busy||nodes[current].win)return;
 restore(current);
 if(!bridge){
  try{localStorage.setItem(config.key,String(current));toast('この端末に保存しました')}
  catch{toast('この画面を開いている間だけ保存しました')}
 }else{
   toast('この画面に保存しました');parent.postMessage({eveWorld:'save',key:config.key,value:current},'*')
 }
};
if(!bridge){
 try{const raw=localStorage.getItem(config.key);if(raw!==null)restore(Number(raw))}catch{}
}else{
 window.addEventListener('message',event=>{
  const msg=event.data;
  if(nodes[current].win||event.source!==parent||msg?.key!==config.key||msg.eveWorld!=='restore')return;
  restore(msg.value);if(msg.ack)toast('この端末に保存しました')
 });
 parent.postMessage({eveWorld:'ready',key:config.key},'*')
}
document.addEventListener('keydown',e=>{
 if(e.repeat||busy)return;
 if(/^[1-5]$/.test(e.key))bar.children[Number(e.key)-1]?.click();
 if(config.kind==='chain'){
  const label=({ArrowLeft:'左へ',ArrowRight:'右へ',ArrowUp:'回転',ArrowDown:'落とす'})[e.key];
  if(label){e.preventDefault();Array.from(bar.children).find(b=>b.textContent===label)?.click()}
 }
});
draw();
`;

function worldTest(testId:string) {
  return `try{
    autopilot=true;
    function check(ok){if(!ok)throw Error('EVE_WORLD_TEST')}
    for(let round=0;round<2;round++){
      check(current===0&&!nodes[current].win);
      for(const action of config.world.solution){
        const prev=nodes[current];check(!prev.win&&bar.children.length===prev.actions.length);
        check(bar.children[action].textContent===prev.actions[action]);bar.children[action].click();
        check(current===prev.next[action]&&$('tip').textContent===nodes[current].text);
      }
      check(nodes[current].win&&bar.children.length===1);
      bar.children[0].click();check(current===0);
    }
    for(let at=0;at<nodes.length;at++){
      const n=nodes[at];for(let i=0;i<n.actions.length;i++){
        current=at;draw();bar.children[i].click();check(current===n.next[i]&&bar.children.length===nodes[current].actions.length);
      }
    }
    current=0;draw();autopilot=false;
    parent.postMessage({eveTest:'${testId}',ok:true},'*')
  }catch{parent.postMessage({eveTest:'${testId}',ok:false},'*')}`;
}
