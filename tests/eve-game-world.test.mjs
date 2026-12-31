import test from 'node:test';
import assert from 'node:assert/strict';
import {createWorld,inspectWorld,settleBoard} from '../lib/eve-game-world.ts';

const example=seed=>({hero:'ウミ',prize:'灯火',seed,goal:3+seed%7});
const total=process.env.EVE_WORLD_EXHAUSTIVE==='1'?9999:64;

void test('matched groups drop together, adjacent groups wait for gravity and the input stays intact',()=>{
  const original=['bbb','b','c','aaa','a'];
  assert.deepEqual(settleBoard(original),[original,['','','c','','']]);
  assert.equal(original.join(''),'bbbbcaaaa');
  assert.deepEqual(settleBoard(['bb','aab','a','c','aa']),[
    ['bb','aab','a','c','aa'],['bb','b','','c','aa'],['','','','c','aa']]);
  assert.equal(settleBoard(['b','ab','cab']).length,1);
});

void test('all playable positions can be left, errors in non-optimal routes cannot hide behind a winning play',()=>{
  const nodes=createWorld('jump',example(1)).nodes;
  for(const [code,mutate] of [
    ['ACTION',n=>n[0].actions.pop()],['EDGE',n=>n[0].next[0]=-1],
    ['STUCK',n=>n[1].next.fill(1)],['RESET',n=>n.at(-1).next[0]=1],
    ['UNREACHABLE',n=>n.push(n[0])],
  ]){
    const bad=structuredClone(nodes);mutate(bad);
    assert.throws(()=>inspectWorld(bad),new RegExp('EVE_WORLD_'+code));
  }
  for(const seed of [0,10000,NaN,1.2])assert.throws(()=>createWorld('jump',example(seed)));
});

for(const kind of ['chain','jump','rpg'])void test(kind+': replay and independent game constraints over '+total+' seeds',()=>{
  for(let seed=1;seed<=total;seed++){
    const spec=example(seed),{nodes,solution}=createWorld(kind,spec);
    let node=nodes[0];
    for(let play=0;play<2;play++){
      for(const input of solution){assert.equal(node.win,false);node=nodes[node.next[input]]}
      assert.ok(node.win);node=nodes[node.next[0]];assert.equal(node,nodes[0]);
    }
    if(kind==='chain'){
      const counts=new Set();
      for(const n of nodes.filter(n=>n.flights)){
        const [x,rot]=n.flights;
        assert.ok(x>=0&&x<5&&x+[0,1,0,-1][rot]>=0&&x+[0,1,0,-1][rot]<5);
        const end=nodes[n.next[n.actions.indexOf('落とす')]];
        assert.equal(end.trace[0].join('').length,n.board.join('').length+2);
        for(let i=1;i<end.trace.length;i++)assert.ok(end.trace[i-1].join('').length-end.trace[i].join('').length>=3);
        assert.equal(end.win,end.trace.length>=3);if(rot===0)assert.equal(end.win,false);counts.add(end.trace.length-1);
      }
      assert.ok(counts.has(0)&&counts.has(1)&&counts.has(2));
    }else if(kind==='jump'){
      assert.equal(solution.length,spec.goal+3);
      for(const n of nodes.filter(n=>!n.outcome)){
        const [height,x,...dist]=n.flights;
        // Independent descending crossing of y(t)=12t-0.25t² to within 0.001 ticks.
        let lo=24,hi=48;
        for(let j=0;j<28;j++){const t=(lo+hi)/2;if(t*(12-t/4)>height)lo=t;else hi=t}
        assert.equal(n.next.filter(id=>nodes[id].step===n.step+1).length,1);
        for(const [i,id] of n.next.entries()){
          assert.equal(dist[i],Math.round((i+1)*hi));
          if(Math.abs(dist[i]-x)<=12)assert.equal(nodes[id].step,n.step+1);
          else {assert.equal(nodes[id].outcome,'miss');assert.equal(nodes[nodes[id].next[0]],n)}
        }
      }
    }else{
      const tiles=nodes.filter(n=>n.tile!=null);
      assert.equal(new Set(tiles.map(n=>n.tile)).size,64);
      for(const tile of tiles){
        for(const [i,name] of tile.actions.entries()){
          const to=nodes[tile.next[i]], delta=({北:-8,東:1,南:8,西:-1})[name];
          if(delta){assert.equal(to.tile,tile.tile+delta);assert.ok(to.next.some(j=>nodes[j]===tile))}
          if(name==='鍵を持ち帰る'){assert.equal(tile.tile,tile.landmark);assert.equal(to.step,3)}
        }
      }
      assert.equal(tiles.filter(n=>n.actions.includes('鍵を持ち帰る')).length,1);
      const reward=nodes.findIndex(n=>n.win);
      assert.equal(nodes.filter(n=>n.win).length,1);
      assert.deepEqual(nodes.filter(n=>n.next.includes(reward)).map(n=>[n.place,n.step]),[[0,6],[0,7]]);
      for(const n of nodes.filter(n=>n.place===5&&n.step<6)){
        assert.equal(nodes[n.next[n.actions.indexOf('手紙を渡す')]].step,n.step+2);
      }
      const cargo=nodes.find(n=>n.actions[0]==='1列目');
      assert.deepEqual([...new Set(cargo.next.map(id=>nodes[id].outcome))].sort((a,b)=>Number(a)-Number(b)),['0','1','2']);
    }
  }
});
