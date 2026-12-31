import { isWorld } from './eve-game-world.ts';
import { worldPage } from './eve-game-world-view.ts';
import { gameRules } from './eve-game-rules.ts';
import type { GameSpec } from './eve-game-engine.ts';
import { games, type Genre } from './eve-game-project.ts';

// This document never interpolates file contents or an imported title.
export function previewGame(genre: Genre, spec?: GameSpec, testId?: string, studio=false) {
  if(isWorld(genre)) return worldPage(genre,spec,testId,studio);
  const base = games[genre];
  const goal = spec?.goal ?? 5;
  const game = !spec ? base : { title: spec.title, rule: ({
    action: spec.hero + 'と' + spec.prize + 'を' + goal + '個集めよう',
    puzzle: spec.hero + 'と同じ絵を3組探そう',
    adventure: spec.hero + 'と' + spec.prize + 'を探して進もう',
    rhythm: '中央で' + goal + '回タップして' + spec.prize + 'を手に入れよう',
  })[genre] };
  const palette = ['#bc5142,#44284c,#171a35', '#14769c,#154264,#101934', '#628c56,#224841,#0b222e','#9954be,#463567,#171a35'][(spec?.palette ?? 1) - 1].split(',');
  const values = JSON.stringify({ rules: gameRules(spec?.seed ?? 1, spec?.prize ?? '星'), seed: spec?.seed ?? 0, pace: spec?.pace ?? 2100, goal, choices: spec?.choices, prize: spec?.prize ?? '星' }).replaceAll('<','\\u003c');
  if (!/^[\p{L}\p{N} ー]+$/u.test(game.title) || !/^[\p{L}\p{N} ー]+$/u.test(game.rule) || (testId && !/^[a-f0-9-]{36}$/.test(testId))) throw Error('表示できないゲーム定義です。');
  return `<!doctype html><html lang="ja"><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1">
<meta http-equiv="Content-Security-Policy" content="default-src 'none'; style-src 'unsafe-inline'; script-src 'unsafe-inline'; base-uri 'none'; form-action 'none'">
<title>${game.title}</title><style>
*{box-sizing:border-box}body{margin:0;background:#111329;color:#fff;font:600 15px system-ui,sans-serif;overflow:hidden;text-align:center}
main{position:relative;width:100%;height:100dvh;min-height:230px;display:grid;grid-template-rows:48px 1fr 44px;background:radial-gradient(ellipse at 50% 120%,${palette[0]},${palette[1]} 40%,${palette[2]} 80%);isolation:isolate}
svg{position:absolute;inset:auto 0 0;width:100%;height:100%;z-index:-1}header,footer{display:flex;align-items:center;justify-content:space-between;padding:0 16px;gap:8px}
footer{justify-content:center;font-size:13px}output{color:#ffcf88}section{position:relative;display:flex;align-items:center;justify-content:center;flex-wrap:wrap;gap:10px;align-content:center}
button{font:inherit;cursor:pointer;min-height:44px;min-width:44px;color:white;border:1px solid #fff5;border-radius:10px;padding:8px 16px;background:#222038;touch-action:manipulation}button:focus-visible{outline:3px solid #fff}button:hover{border-color:#ffb779}
.star{position:absolute;padding:0;font-size:42px;line-height:1;color:#ffcf73;text-shadow:0 0 18px #fa732d;background:none;border:none;transform:translate(-50%,-50%)}
.board{display:grid;grid-template-columns:repeat(3,min(18vw,76px));gap:8px}.board button{font-size:24px;height:clamp(44px,20vh,74px);color:#ffbf87;padding:0}
.board button:disabled{background:#813d34;color:#fff;border-color:#f69655}
.track{width:80%;height:24px;position:relative;border-radius:4px;background:#171325;border:1px solid #ffffff55}.track:after{content:"";position:absolute;inset:0 40%;background:#f47b20}.track i{position:absolute;z-index:1;background:white;width:6px;top:-6px;bottom:-6px;transform:translateX(-50%);border-radius:2px}
section p{margin:0;width:100%;padding:4px 12px}section b{display:block;width:100%;font-size:22px}.hit{width:60%;margin-top:12px}
</style><main><svg viewBox="0 0 320 160" preserveAspectRatio="none" shape-rendering="crispEdges" aria-hidden="true">
<g fill="#ffdfad">${Array.from({length:52},(_,i)=>'<rect x="'+(i*137%318)+'" y="'+(i*i*19%112)+'" width="1" height="1" opacity="'+(.25+(i%4)*.2)+'"/>').join('')}</g>
<path fill="#ffa258" d="M259 24h12v3h5v5h3v12h-3v5h-5v3h-12v-3h-5v-5h-3V32h3v-5h5Z"/>
<path fill="#40203a" d="M0 96h24v8h10v10h19v7h34v8h12v11h92v-8h20v-12h14v-7h18v-10h20v-8h14v-7h43v72H0Z"/>
<path fill="#19162f" d="M0 112h12v-8h8v20h23v8h20v8h38v8h110v-8h23v-8h23v-10h20v-7h18v-13h8v6h17v52H0Z"/></svg>
<header><span>${game.title}</span><output aria-live="polite"></output></header><section></section><footer>${game.rule}</footer></main>
<script>
const kind='${genre}', area=document.querySelector('section'), score=document.querySelector('output'), note=document.querySelector('footer');
const config=${values},goal=config.goal;
let n=0,frame=0,timeout,seed,deck=[],simulate,won=false;
function random(){seed=(Math.imul(1664525,seed)+1013904223)>>>0;return seed/4294967296}
function pathChoice(i){return config.rules.route[i]}
function add(text,run,cls='',parent=area){const b=document.createElement('button'); b.type='button'; b.className=cls; b.textContent=text; b.onclick=run; parent.append(b); return b}
function finish(text){won=true;cancelAnimationFrame(frame);area.replaceChildren();const b=document.createElement('b');b.textContent=text;area.append(b);note.textContent='';add('もう一度',start)}
function count(goal){score.textContent=n+' / '+goal}
function start(){
 document.onvisibilitychange=null;won=false;seed=config.seed||Math.floor(Math.random()*10000);area.replaceChildren();clearTimeout(timeout);cancelAnimationFrame(frame);n=0;note.textContent='${game.rule}';
 if(kind==='action'){
  count(goal);const star=add('★',()=>{n++;count(goal);if(n===goal)finish(config.prize+'を'+goal+'つ集めた！');else move()},'star');star.setAttribute('aria-label',config.prize+'を集める');
  function move(){star.style.left=(15+random()*70)+'%';star.style.top=(18+random()*64)+'%'}move()
 }else if(kind==='puzzle'){
  count(3);const grid=document.createElement('div');grid.className='board';area.append(grid);let first=null,lock=false;
  deck=['★','◆','●','★','◆','●'];for(let i=5;i>0;i--){const j=Math.floor(random()*(i+1));[deck[i],deck[j]]=[deck[j],deck[i]]}
  deck.forEach((sign,i)=>{const b=add('?',()=>{
   if(lock||first===b)return;b.textContent=sign;
   if(!first){first=b;return}
   if(first.textContent===sign){b.disabled=first.disabled=true;first=null;n++;count(3);if(n===3)finish('3組そろった！')}
   else{lock=true;timeout=setTimeout(()=>{first.textContent=b.textContent='?';first=null;lock=false},650)}
  },'',grid);b.title=(i+1)+'枚目'})
 }else if(kind==='adventure'){
  let keys=0;function scene(){
   area.replaceChildren();area.dataset.keys=String(keys);count(3);
   if(n===3){finish(config.rules.endings[Number(keys>=config.rules.threshold)]);return}
   const story=['左の道','右の道'];
   const p=document.createElement('p');p.textContent=config.rules.questions[n];area.append(p);
   for(let i=0;i<2;i++)add(config.choices?config.choices[n*2+i]:story[i],()=>{if(i===pathChoice(n))keys++;n++;scene()})
  }scene()
 }else{
  count(goal);const track=document.createElement('div'),mark=document.createElement('i');track.className='track';track.append(mark);area.append(track);
  let phase=0,last=-1,beat=0,origin=performance.now();
  function position(t){
   const twice=2*Math.max(0,Math.floor(t));beat=Math.floor(twice/config.pace);phase=twice%config.pace;
   mark.style.left=(beat%2?1-phase/config.pace:phase/config.pace)*100+'%';
  }
  let simulated;
  simulate=t=>{simulated=t;position(t)};
  function sample(){position(simulated??(performance.now()-origin))}
  function tick(){sample();frame=requestAnimationFrame(tick)}tick();
  const hit=add('タップ',()=>{
   if(won||hit.dataset.stopped)return;
   sample();
   const [min,max]=config.rules.window;
   if(phase*100>=config.pace*min&&phase*100<=config.pace*max&&beat!==last){
    last=beat;n++;count(goal);note.textContent='ぴったり！';if(n===goal)finish(goal+'回成功！')
   }else note.textContent='次の中央をねらおう'
  },'hit');
  hit.onkeydown=e=>{if(e.repeat)e.preventDefault()};
  document.onvisibilitychange=()=>{
   if(document.hidden){cancelAnimationFrame(frame);hit.dataset.stopped=String(performance.now())}
   else if(hit.dataset.stopped&&!won){origin+=performance.now()-Number(hit.dataset.stopped);delete hit.dataset.stopped;tick()}
  };
 }
}start();
/*EVE_READY*/
/*EVE_TEST*/${testId ? playTest(testId, spec?.test === 'restart', spec) : ''}
</script></html>`;
}

// Drive the same DOM controls and win/restart paths as the exported page.
// The rhythm check supplies deterministic time to the game's real clock function.
function playTest(id: string, restart: boolean, spec?: GameSpec) {
  // This independent oracle intentionally does not use the generated route, gate or endings.
  const answer = (spec?.seed ?? 1) % 8;
  const win = JSON.stringify((spec?.prize ?? '星') + 'を見つけた！').replaceAll('<', '\\u003c');
  return `try{
    const total=kind==='puzzle'||kind==='adventure'?3:goal;
    if(kind==='rhythm'){
      // The key event must sample current time even if a frame is late.
      try{
        let t=1000;
        Object.defineProperty(performance,'now',{value:()=>t,configurable:true});
        start();t+=Math.ceil(config.pace/5);area.querySelector('.hit').click();check(n===1);
        t=1000;start();t+=Math.floor(config.pace*.30)+1;area.querySelector('.hit').click();check(n===0);
      }finally{delete performance.now;start()}
    }
    function check(value){if(!value)throw Error('playtest')}
    function step(i){
      if(kind==='action')area.querySelector('.star').click();
      if(kind==='adventure')area.querySelectorAll('button')[pathChoice(i)].click();
      if(kind==='rhythm'){simulate(config.pace*(i+.25));area.querySelector('.hit').click()}
      if(kind==='puzzle'){
        const cards=area.querySelectorAll('button');
        const first=deck.findIndex((v,k)=>!cards[k].disabled);
        cards[first].click();cards[deck.indexOf(deck[first],first+1)].click();
      }
    }
    check(area.querySelector('button')&&n===0&&!won);
    if(${restart}){step(0);check(n===1&&!won);start();check(n===0&&!won)}
    if(kind==='adventure'){
      let wins=0;
      for(let path=0;path<8;path++){
        let expected=0;
        for(let j=0;j<3;j++){
          const side=Math.floor(path/2**j)%2;
          const buttons=area.querySelectorAll('button');
          check(buttons.length===2&&area.querySelector('p').textContent===['最初にどうする？','次の一手は？','最後はどうする？'][j]);
          if(config.choices)check(buttons[0].textContent===config.choices[j*2]&&buttons[1].textContent===config.choices[j*2+1]);
          buttons[side].click();
          if(Math.floor(${answer}/2**j)%2===side)expected++;
          check(n===j+1&&Number(area.dataset.keys)===expected);
        }
        const result=area.querySelector('b').textContent;
        check(won&&result===(expected>=2?${win}:'雲の港に到着'));
        if(result===${win})wins++;
        area.querySelector('button').click();check(n===0&&!won&&area.dataset.keys==='0');
      }
      check(wins===4);
    }
    if(kind==='rhythm'){
      const low=Math.ceil(config.pace/5),high=Math.floor(config.pace*3/10);
      const press=t=>{simulate(t);area.querySelector('.hit').click()};
      for(const [time,points] of [[low-1,0],[low,1],[Math.ceil(config.pace*.205),1],[high,1],[high+1,0]]){
        start();press(time);press(time);check(n===points);press(Math.floor(config.pace*.75));check(n===points+1);
      }
      start();
    }
    for(let i=0;i<total;i++){check(!won);step(i);check(n===i+1);if(i<total-1)check(!won)}
    check(won&&area.querySelector('b')&&area.querySelector('button').textContent==='もう一度');
    area.querySelector('button').click();
    check(!won&&n===0&&score.textContent==='0 / '+total);
    parent.postMessage({eveTest:'${id}',ok:true},'*');
  }catch{parent.postMessage({eveTest:'${id}',ok:false},'*')}`;
}
