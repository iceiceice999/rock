// A bounded, deterministic rule compiler. Only these constructors can create transitions.
// The browser and the native emitters consume the same inert graph. No code in a model reply.
export type WorldKind = 'chain' | 'jump' | 'rpg';
export function isWorld(kind: unknown): kind is WorldKind {
  return kind === 'chain' || kind === 'jump' || kind === 'rpg';
}
export type WorldNode = {
  text: string; art: string; actions: string[]; next: number[]; win: boolean;
  scene: 'board'|'sky'|'port'|'wood'|'sea'|'light'|'fight';
  board?: string[]; flights?: number[]; route?: string; place?: number; inventory?: string;
  tile?: number; landmark?:number; biome?:number; step?: number; outcome?: string; trace?: string[][];
};
export type World = {nodes:WorldNode[]; solution:number[]};
export type WorldSpec = {seed:number;goal:number;hero:string;prize:string};
type Edge = [string, string];
type Scene = Omit<WorldNode,'next'|'actions'|'win'>;
function book() {
  const pending = new Map<string,{scene:Scene;choices:Edge[];win:boolean}>();
  function add(key:string, scene:Scene, choices:Edge[], win=false){
    if(pending.has(key)) throw Error('EVE_DUPLICATE_SCENE');
    pending.set(key,{scene,choices,win});
  }
  function finish(): World {
    const ids=new Map([...pending.keys()].map((k,i)=>[k,i]));
    const nodes=[...pending.values()].map(({scene,choices,win})=>({...scene,win,
      actions:choices.map(([label])=>label),next:choices.map(([,id])=>ids.get(id)??-1)}));
    return {nodes, solution:inspectWorld(nodes)};
  }
  return {add,finish};
}

// Find a shortest winning input; also reject dead ends on routes the solver didn't choose.
export function inspectWorld(nodes: readonly WorldNode[]) {
  if (!nodes.length || nodes.length>128 || nodes[0].win) throw Error('EVE_WORLD_SIZE');
  const incoming=nodes.map(()=>[] as number[]), seen=new Set([0]), queue=[0], routes:number[][]=[[]];
  const wins:number[]=[];
  for(let i=0;i<queue.length;i++){
    const p=queue[i], node=nodes[p];
    if(!node.text||!node.art||!node.actions.length||node.next.length!==node.actions.length||node.next.length>5||
      new Set(node.actions).size!==node.actions.length||node.actions.some(label=>!label.trim()))throw Error('EVE_WORLD_ACTION');
    if(node.win){
      if(node.next.length!==1||node.next[0]!==0)throw Error('EVE_WORLD_RESET');
      wins.push(p);
    }
    for(const [button,n] of node.next.entries()){
      if(!Number.isInteger(n)||!nodes[n]) throw Error('EVE_WORLD_EDGE');
      incoming[n].push(p);
      if(!seen.has(n)){seen.add(n);queue.push(n);routes[n]=[...routes[p],button]}
    }
  }
  if(!wins.length||seen.size!==nodes.length)throw Error('EVE_WORLD_UNREACHABLE');
  const path=routes[wins[0]], safe=new Set(wins);
  for(let i=0;i<wins.length;i++)for(const p of incoming[wins[i]])if(!safe.has(p)){safe.add(p);wins.push(p)}
  if(safe.size!==nodes.length)throw Error('EVE_WORLD_STUCK');
  return path;
}

const glyphs=['◆','●','▲','■'];
const boardText=(cols:string[])=>Array.from({length:Math.max(4,...cols.map(c=>c.length))},(_,i)=>
  cols.map(col=>col[Math.max(4,...cols.map(c=>c.length))-i-1]||'·').join(' ')).join('\n');
function cargo(seed:number) {
  const [a,b,c,d]=Array.from({length:4},(_,i)=>glyphs[(i+seed)%4]);
  const cols=[b+b,a+a+b,'',c,a+a];
  if(seed%2)cols.reverse();
  return {a,b,c,d,cols};
}
// Each column is bottom first. Find all groups before removing any; gravity preserves order.
export function settleBoard(input:string[]) {
  let cols=input.slice();
  const trace=[cols];
  for(let pass=0;pass<=12;pass++){
    const visited=new Set<number>(),remove=new Set<number>();
    for(let x=0;x<cols.length;x++)for(let y=0;y<cols[x].length;y++){
      const cell=x*16+y;
      if(visited.has(cell))continue;
      const group=[cell];visited.add(cell);
      for(let q=0;q<group.length;q++){
        const a=group[q]>>4,b=group[q]%16;
        for(const [nx,ny] of [[a+1,b],[a-1,b],[a,b+1],[a,b-1]]){
          const key=nx*16+ny;
          if(cols[nx]?.[ny]===cols[x][y]&&!visited.has(key)){visited.add(key);group.push(key)}
        }
      }
      if(group.length>=3)for(const c of group)remove.add(c);
    }
    if(!remove.size)return trace;
    cols=cols.map((c,x)=>Array.from(c).filter((_,y)=>!remove.has(x*16+y)).join(''));
    trace.push(cols);
  }
  throw Error('EVE_CHAIN_LIMIT');
}
function chain(spec:WorldSpec){
  const {add,finish}=book(),{a,b,c,d}=cargo(spec.seed);
  // Stable two-step layouts. None can be cleared with the original orientation.
  const layouts=[
    ['ccd','db','d','acd','ab'], ['dc','bd','bcd','d','aad'], ['d','','dc','aad','cc'],
    ['cad','dda','','db','ab'], ['a','a','bda','adc','c'], ['d','aa','','dda','ab'],
    ['c','cbb','ada','d','dc'], ['cb','d','da','','acd'], ['','baa','adb','a','cdb'],
  ];
  const cols=layouts[spec.seed%layouts.length].map(col=>Array.from(col).map(v=>[a,b,c,d]['abcd'.indexOf(v)]).join(''));
  if(spec.seed%2)cols.reverse();
  const dirs=[[0,1],[1,0],[0,-1],[-1,0]];
  const start=spec.seed%2?0:4;
  const name=(x:number,r:number)=>'b'+x+r;
  for(let j=0;j<5;j++)for(let rot=0;rot<4;rot++){
    const col=(start+j)%5, [dx,dy]=dirs[rot], other=col+dx;
    if(other<0||other>4)continue;
    const id=name(col,rot),r=(rot+1)%4;
    const min=dx<0?1:0,max=dx>0?3:4;
    const x=Math.max(dirs[r][0]<0?1:0,Math.min(col,dirs[r][0]>0?3:4));
    const falling=cols.map(()=> '');falling[col]=a;falling[other]=dy<0?d+a:dy>0?a+d:d;
    const trace=settleBoard(cols.map((c,i)=>c+falling[i])), count=trace.length-1;
    const next:Edge[]=[];
    if(col>min)next.push(['左へ',name(col-1,rot)]);
    next.push(['回転',name(x,r)]);
    if(col<max)next.push(['右へ',name(col+1,rot)]);
    next.push(['落とす','end'+id]);
    add(id,{scene:'board',text:'同じ印が縦横に3個で消える。2連鎖を作ろう',art:boardText(cols)+'\n'+(col+1)+'列目 '+a+['の上に','の右に','の下に','の左に'][rot]+d,
      board:cols,flights:[col,rot,spec.seed%4]},next);
    const win=count>=2,last=trace[count];
    add('end'+id,{scene:'board',board:last,art:boardText(last),trace,outcome:String(count),
      text:win?count+'連鎖！ '+spec.prize+'を手に入れた':count+'連鎖。'+d+'と'+a+'の向きと落とす列を変えよう'},
      [[win?'もう一度':'積み直す',win?name(start,0):id]],win);
  }
  return finish();
}

// The same ballistic rule generates the reachable band, simulates each launch and animates it.
export function landingRange(height:number,power:number){
  return Math.round((24+Math.sqrt(576-4*height))*power);
}
function jump(spec:WorldSpec){
  const {add,finish}=book();
  const total=spec.goal+3;
  let n=spec.seed;
  for(let i=0;i<total;i++){
    n=(Math.imul(1664525,n)+1013904223)>>>0;
    const h=48+(n%41), target=(n>>>8)%3;
    const distances=[1,2,3].map(power=>landingRange(h,power));
    const x=distances[target]+(n>>>16)%13-6;
    const actions:Edge[]=distances.map((d,j)=>[['小さく跳ぶ','普通に跳ぶ','大きく跳ぶ'][j],Math.abs(x-d)<=12?'h'+(i+1):'miss'+i]);
    add('h'+i,{scene:'sky',text:(i+1)+' / '+total+'　雲の中心まで '+x+'。着地幅は前後12',
      art:'高さ '+h+'　飛距離\n'+distances.join(' ／ '),flights:[h,x,...distances],step:i},
      actions.map(([label,id],k)=>[label+' '+distances[k],id]));
    add('miss'+i,{scene:'sky',text:'足場を外した。目標に近い飛距離を選ぼう',art:'到達 '+i+'段　残り '+(total-i)+'段',step:i,flights:[h,x,...distances],outcome:'miss'},[['この段から','h'+i],['下から挑戦','h0']]);
  }
  add('h'+total,{scene:'sky',text:total+'段を登った！ '+spec.prize+'を発見',art:'雲の上の郵便局',step:total,outcome:'finish'},[['もう一度','h0']],true);
  return finish();
}

function rpg(spec:WorldSpec){
  const {add,finish}=book(),{a,cols}=cargo(spec.seed);
  const dir=['北','東','南','西'],placeNames=['港','倉庫','森','桟橋','岬','灯台'];
  const road: [number,number][][]=[[[1,1],[2,2]],[[3,0],[2,3]],[[0,0],[1,3],[2,4]],[[0,1],[3,2]],[[0,2],[1,5]],[[3,4]]];
  const stages=['未受注','手紙','渡し券','橋の鍵','船で上陸','橋で上陸','配達済み','橋で配達済み'];
  const where=(p:number,s:number)=>'p'+p+'s'+s;
  const scene=(p:number,s:number):Scene=>({scene:(['port','board','wood','sea','sea','light'] as const)[p],
    text:'',art:'',place:p,step:s,inventory:stages[s],route:s===2||s===4?'船':s===3||s===5||s===7?'橋':undefined});
  for(let s=0;s<=7;s++)for(let p=0;p<6;p++){
    if(p>=4&&s<4)continue;
    const edges:Edge[]=[];
    let text=['郵便局で依頼を聞こう','荷物を積んで航路を開こう','船頭に渡し券を見せよう','森の番人を倒して橋へ','灯台に手紙を届けよう','橋を渡った。灯台に手紙を届けよう','届け先の返事を持って港に戻ろう','届け先の返事を橋から港に持ち帰ろう'][s];
    if(p===0&&s===0){edges.push(['依頼を受ける',where(0,1)]);text='局長「'+spec.hero+'、灯台に手紙を届けてくれる？」'}
    if(p===0&&s>=6){edges.push(['報告する','reward']);text='局長「灯台の返事だね。よく戻った！」'}
    if(p===1&&s===1)edges.push(['荷物を積む','cargo']);
    if(p===2&&s===1){edges.push(['奥地を探索','wild0']);text='森番「奥地にも橋の鍵がある。港の倉庫からでも渡れるよ」'}
    if(p===2&&s===3)edges.push(['番人と戦う','fight']);
    if(p===3&&(s===4||s===6))edges.push(['船で岬へ',where(4,s)]);
    if(p===3&&s===2)edges.push(['船に乗る',where(4,4)]);
    if(p===5&&(s===4||s===5)){edges.push(['手紙を渡す',where(5,s===5?7:6)]);text='灯台守「その封筒、港の消印だ！」'}
    for(const [d,q] of road[p]){
      if(q===4&&p===2&&s<4)continue;
      if(q===4&&p===2&&(s===4||s===6))continue;
      if(p===4&&q===2&&(s===4||s===6)){edges.push(['船で桟橋へ',where(3,s)]);continue;}
      edges.push([dir[d]+'・'+placeNames[q],where(q,s)]);
    }
    const tile=['波止場','庭','小道','広場','見張り台','丘'][(p*5+spec.seed)%6];
    add(where(p,s),{...scene(p,s),text,art:placeNames[p]+'・'+tile+'\n'+stages[s]},edges);
  }
  // A second way to earn the bridge key. Every region has a return path and a stable ID.
  // Build the tile metadata once; the renderer instantiates only the current region.
  const ruin=8*(5+spec.seed%3)+5+Math.floor(spec.seed/3)%3;
  for(let cell=0;cell<64;cell++){
    const x=cell%8, y=Math.floor(cell/8);
    const biome=((cell*17+spec.seed*13)^((cell+spec.seed)>>>2))%4;
    const title=['銀葉の森','潮だまり','星の丘','青い渓谷'][biome];
    const exits:Edge[]=[];
    if(cell===ruin)exits.push(['鍵を持ち帰る',where(2,3)]);
    if(y>0)exits.push(['北','wild'+(cell-8)]);
    if(x<7)exits.push(['東','wild'+(cell+1)]);
    if(y<7)exits.push(['南','wild'+(cell+8)]);
    if(x>0)exits.push(['西','wild'+(cell-1)]);
    if(cell!==ruin)exits.push(['森に戻る',where(2,1)]);
    const dx=ruin%8-x,dy=Math.floor(ruin/8)-y;
    const wind=dx===0?'':(dx>0?'東':'西')+Math.abs(dx);
    const trail=dy===0?'':(dy>0?'南':'北')+Math.abs(dy);
    add('wild'+cell,{...scene(2,1),text:ruin===cell?'石の門の下に橋の鍵を見つけた！':
      ['銀の葉が風に舞う','潮の満ちる音がする','小さな鳥が道を横切る','谷底の川が輝く'][biome]+'。遺跡まで '+wind+' '+trail,
      art:title+'　'+(x+1)+'・'+(y+1),tile:cell,biome,landmark:ruin},exits);
  }
  const paths=cols.map((_,i)=>settleBoard(cols.map((v,j)=>i===j?v+a:v)));
  add('cargo',{...scene(1,1),text:a+'を落とす。1連鎖で船、2連鎖で橋',art:boardText(cols),board:cols,flights:[2,-1,spec.seed%4]},
    paths.map((t,i)=>[(i+1)+'列目','c'+i]));
  for(const [i,trace] of paths.entries()){
    const count=trace.length-1,board=trace[count];
    add('c'+i,{...scene(1,1),scene:'board',text:count===0?'つながらない。3個の印を隣り合わせよう':count===1?'1連鎖！ 渡し券を受け取った':'2連鎖！ 橋の鍵を手に入れた',
      art:boardText(board),board,trace,outcome:String(count)},count===0?[['積み直す','cargo']]:[['倉庫を出る',where(1,count===1?2:3)]]);
  }
  const fight={...scene(2,3),scene:'fight' as const};
  const shield=spec.seed%2===0;
  add('fight',{...fight,text:shield?'番人が槍を構えた。攻撃が来る！':'番人が盾を直している。いまが隙だ',art:'体力 2　番人 2'},[['守る',shield?'counter':'hurt'],['斬る',shield?'hurt':'defend'],['退く',where(2,3)]]);
  if(!shield)add('defend',{...fight,text:'敵の体力はあと1。槍が光った！',art:'体力 2　番人 1'},[['守る','counter'],['斬る','hurt']]);
  add('counter',{...fight,text:'槍を弾いた。反撃のチャンス！',art:'体力 2　番人 1'},[['反撃',where(4,5)],['様子を見る','fight']]);
  add('hurt',{...fight,text:'一撃を受けた。薬草で回復してやり直そう',art:'体力 1　薬草 1'},[['薬草を使う','fight'],['森に戻る',where(2,3)]]);
  add('reward',{...scene(0,6),text:'配達完了！ '+spec.prize+'を受け取った',art:'手紙 1通　報酬 1個',outcome:'delivered'},[['もう一度',where(0,0)]],true);
  return finish();
}
export function createWorld(kind:WorldKind,spec:WorldSpec):World{
  if(!Number.isInteger(spec.seed)||spec.seed<1||spec.seed>9999||!Number.isInteger(spec.goal)||spec.goal<3||spec.goal>9)throw Error('EVE_WORLD_SPEC');
  if(kind==='jump')return jump(spec);
  if(kind==='rpg')return rpg(spec);
  if(kind==='chain')return chain(spec);
  throw Error('EVE_WORLD_KIND');
}
