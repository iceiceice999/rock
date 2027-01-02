import assert from 'node:assert/strict';
import test from 'node:test';
import { chooseRoutes, blankWork, prepareCopy, advice, advanceEdition, media, goals, channelIds } from '../lib/eve-creator-routing.ts';
import { readBook, rememberEdition, serializeBook } from '../lib/eve-creator-book.ts';

const w = { ...blankWork(), title:'雨の日', by:'夕凪', brief:'ある喫茶店', adult:true, origin:'ai', rights:true };
const offered = (patch={},ext) => chooseRoutes({...w, ...patch},ext).main.map(r=>r.id);

void test('comic recommendations share studio policy and distinguish promotional copy from the full work',()=>{
  assert.deepEqual(offered(), ['fanza']);
  assert.deepEqual(offered({origin:'mixed'}), ['fanza']);
  assert.deepEqual(offered({origin:'human'}), ['fanza','fantia']);
  assert.deepEqual(offered({origin:'human',goal:'fans'}), ['fantia']);
  assert.deepEqual(offered({goal:'fans'}), []);
  assert.deepEqual(offered({medium:'film',origin:'human'},'webm'),['fanza']);
  assert.deepEqual(offered({adult:false,medium:'article',ownSite:true,goal:'reach'}),['site']);
  const candidates=chooseRoutes({...w, adult:false, origin:'human', medium:'novel', ownSite:true});
  assert.equal(candidates.promo[0].id,'site');
  assert.equal(candidates.main[0].id,'fantia');
});
void test('all combinations respect channel exclusions, pause, age, rights and unknown origin',()=>{
  for(const medium of Object.keys(media)) for (const goal of Object.keys(goals)) for(const adult of [false,true]) {
    const common={medium,goal,adult,ownSite:true};
    for (const block of [{paused:true},{rights:false},{origin:'unknown'},{title:' '},{excluded:channelIds}]) {
      const candidate={...w,...common,...block};
      const plan=chooseRoutes(candidate);
      assert.deepEqual([...plan.main,...plan.promo],[]);
      for(const channel of channelIds)assert.throws(()=>prepareCopy(candidate,channel));
    }
    for (const c of channelIds) assert.ok(!offered({...common,excluded:[c]}).includes(c));
    if(adult)assert.ok(!offered(common).includes('site'));
  }
});
void test('games require matching builds and explicit invitation for Playables',()=>{
  const game={medium:'game',adult:false};
  assert.deepEqual(offered(game),['steam']);
  assert.deepEqual(offered({...game,gameBuild:'web',goal:'reach'}),[]);
  assert.deepEqual(offered({...game,gameBuild:'web',goal:'reach',invited:true}),['youtube']);
  assert.deepEqual(offered({...game,gameBuild:'roblox',goal:'reach'}),['roblox']);
  assert.deepEqual(offered({...game,adult:true}),[]);
});
void test('public copy contains only creator-approved fields and optional sample',()=>{
  const files=prepareCopy({...w,privateNote:'HIDDEN',sample:'見本'},'fanza');
  assert.equal(files['sample.txt'],'見本');assert.match(files['announcement.txt'],/夕凪/);
  assert.doesNotMatch(JSON.stringify(files),/HIDDEN/);assert.match(files['checklist.txt'],/未送信/);
  assert.throws(()=>prepareCopy(w,'fantia'));
});
void test('edition can be reviewed, paused, withdrawn and reloaded without trusting old approvals',()=>{
  let book=rememberEdition({draft:w,editions:[]},'fanza',['fanza']);
  assert.throws(()=>rememberEdition({...book,draft:w},'fanza',['fanza']));
  let ed=book.editions[0];const at='2027-01-02T00:00:00Z';
  assert.throws(()=>advanceEdition(ed,'公開','one',at));
  assert.throws(()=>advanceEdition({...ed,work:{...w,paused:true}},'受付','one',at));
  for(const step of ['受付','審査通過','公開','取り下げ'])ed=advanceEdition(ed,step,'one',at);
  assert.throws(()=>advanceEdition(ed,'取り下げ','one',at));
  book={draft:w,editions:[ed]};
  const loaded=readBook(serializeBook(book));
  assert.equal(loaded.editions[0].trail.length,4);
  assert.equal(loaded.draft.rights,false);assert.equal(loaded.draft.origin,'unknown');
  for (const patch of [{title:42},{medium:'__proto__'},{excluded:['file:bad']},{by:'x'.repeat(49)}])
    assert.throws(()=>readBook(JSON.stringify({...book,version:1,draft:{...w,...patch}})));
  assert.throws(()=>readBook(JSON.stringify({...book,version:1,editions:[{...ed,trail:[ed.trail[2]]}]})));
});
void test('customer feedback results in one actionable next step; refunds override promotion',()=>{
  const stats={views:10,orders:3,requests:2,refunds:1};
  assert.match(advice(stats),/返品/);
  assert.match(advice({...stats,refunds:0}),/問い合わせ/);
  assert.match(advice({...stats,refunds:0,requests:0}),/続編/);
  assert.throws(()=>advice({...stats,refunds:4}));
});

import { inspectInterest } from '../lib/eve-creator-signals.ts';
void test('demand extraction deduplicates, discards identifying text and refuses to pool buyer budgets',()=>{
  const note='Aさんが漫画を依頼。予算２万円';
  const single=inspectInterest([note,note,'動画はいらない'].join('\n'));
  assert.equal(single.suggestions.length,1);
  assert.equal(single.suggestions[0].amount,20000);
  assert.equal(single.suggestions[0].count,1);
  assert.doesNotMatch(JSON.stringify(single),/Aさん/);
  assert.equal(inspectInterest(note+'\n別の漫画をお願い。報酬は5,000円').suggestions[0].amount,null);
  assert.equal(inspectInterest('動画の続きが見たい').suggestions[0].requests,0);
});
void test('a forged menu and a reversed time cannot authorize a transition',()=>{
  assert.throws(()=>rememberEdition({draft:w,editions:[]},'fantia',['fantia']));
  const started=advanceEdition({work:w,id:'fanza',trail:[]},'受付','ref','2027-01-01');
  assert.throws(()=>advanceEdition(started,'審査通過','ref','2026-12-31'));
});
