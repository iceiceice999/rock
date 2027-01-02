import assert from 'node:assert/strict';
import test from 'node:test';
import { ideaWork } from '../lib/eve-creator-intake.ts';
import { blankWork, chooseRoutes, advanceEdition } from '../lib/eve-creator-routing.ts';
import { serializeBook, rememberEdition, readBook } from '../lib/eve-creator-book.ts';
import { grant, forgetDevice, operating, draftMaterial, renewEditor, reviewEdition, revoke } from '../lib/eve-creator-operator.ts';
import { deviceBook, deviceText } from '../lib/eve-creator-device.ts';
import { cashTotals } from '../lib/eve-creator-cash.ts';

const owner='owner-v1:'+'a'.repeat(64), other='owner-v1:'+'b'.repeat(64);
const now=Date.parse('2027-01-02T00:00:00Z');
const game={...blankWork(),title:'雲の港',medium:'game',gameBuild:'web',origin:'ai',rights:true,brief:'灯台から迷子の舟を導く。'};
const research={...ideaWork('大学の研究で得た「未発表の固有記号Z921」を商品化'),title:'作業量をそろえて比較する方法',origin:'human',rights:true,
  brief:'一件あたりの時間＝合計時間÷件数。件数がゼロのときは算出しない。',sample:'折り紙を4枚作るのに12分かかったら、1枚あたり3分。',cleared:{affiliation:true,publication:true,privacy:true}};
const idea={...ideaWork('「朝、やらないことを一つ決める」という思考をブログにして'),origin:'human',rights:true};
function start(work) {
  const id=chooseRoutes(work).main[0].id;
  const e=rememberEdition({draft:work,editions:[]},id,[id]).editions[0];
  return {...grant({...e,work},owner,now),work:e.work};
}
function publish(e) {
  for (const step of ['受付','審査通過','公開']) e=advanceEdition(e,step,'R-1',new Date(now).toISOString());
  return e;
}
const stats={views:23,orders:0,requests:0,refunds:0};
void test('a browser game gets a download listing, not an unverified PC build or invited Playable',()=>{
  assert.equal(chooseRoutes(game).main[0].id,'booth');
  assert.equal(chooseRoutes({...game,gameBuild:'pc'}).main[0].id,'steam');
  assert.match(draftMaterial(game,'booth').files['draft-booth.txt'],/迷子の舟/);
  assert.throws(()=>draftMaterial({...game,exclusive:true},'booth'));
  assert.equal(chooseRoutes({...game,adult:true}).main.length,0);
  const film={...game,medium:'film',origin:'human',goal:'fans',adult:true,filmExt:'webm'};
  assert.equal(chooseRoutes(film).main.length,0);
  assert.equal(chooseRoutes({...film,filmExt:'mp4'}).main[0].id,'fantia');
});
void test('never retain the original research transcript; separate clearance, synthetic example and public teaser',()=>{
  const raw=ideaWork('大学の共同研究の「未発表の固有記号Z921」を収益化したい');
  assert.equal(raw.medium,'method');
  assert.doesNotMatch(JSON.stringify(raw),/Z921/);
  for(const field of ['affiliation','publication','privacy']) {
    const w={...research,cleared:{...research.cleared,[field]:false}};
    assert.throws(()=>draftMaterial(w,'note'));
    assert.doesNotMatch(serializeBook({draft:w,editions:[]}),/折り紙/);
  }
  for(const sample of ['顧客名 A', '試験担当者 abc@example.com',research.brief,''])
    assert.throws(()=>draftMaterial({...research,sample},'note'));
  const kit=draftMaterial(research,'note');
  assert.match(kit.copy,/折り紙/);assert.match(kit.copy,/÷/);
  assert.doesNotMatch(kit.teaser,/折り紙|÷/);
  assert.doesNotMatch(JSON.stringify(kit.files),/Z921|affiliation|owner-v1/);
  assert.equal(kit.files['sample.txt'],undefined);
});
void test('a thought becomes a post, a separate sponsored article requires authorization, ordinary chat stays ordinary',()=>{
  assert.equal(ideaWork('今日は明るいね'),null);
  assert.equal(ideaWork('この小説は収益化しないで'),null);
  assert.equal(idea.medium,'article');
  assert.equal(chooseRoutes(idea).main[0].id,'note');
  assert.match(draftMaterial(idea,'note').copy,/やらないこと/);
  const affiliate={...idea,medium:'affiliate',ownSite:true};
  assert.throws(()=>draftMaterial(affiliate,'site'));
  const ok={...affiliate,affiliateApproved:true};
  assert.match(draftMaterial(ok,'site').teaser,/^【広告・PR】/);
  assert.equal(chooseRoutes(ok).main.length,1);
});
void test('authorized editor revises only once per observation, remembers previous copy, halts on returns',()=>{
  const ed=start(game);
  assert.equal(reviewEdition(ed,owner,now),ed);
  const published=publish(ed);
  const result=reviewEdition({...published,stats},owner,now+1);
  assert.equal(result.editor.reviews,1);
  assert.equal(result.editor.previous,ed.editor.original);
  assert.notEqual(result.editor.revision,ed.editor.original);
  assert.equal(reviewEdition(result,owner,now+2),result);
  const sequel=reviewEdition({...result,stats:{...stats,orders:1}},owner,now+3);
  assert.equal(sequel.editor.id,ed.editor.id);
  assert.match(sequel.editor.revision,/続き/);
  const halted=reviewEdition({...sequel,stats:{...stats,orders:1,refunds:1}},owner,now+4);
  assert.equal(halted.editor.reviews,2);
  assert.equal(operating(halted,owner,now+5),false);
});
void test('grant is scoped to approved version, destination, device account and time; pause or withdrawal cannot auto-resume',()=>{
  const ed=publish(start(research));
  for (const e of [revoke(ed),{...ed,work:{...ed.work,paused:true}}, {...ed,id:'booth'},
    {...ed,work:{...ed.work,brief:'別の方法'}},advanceEdition(ed,'取り下げ','R-2',new Date(now).toISOString())])
    assert.equal(operating(e,owner,now),false);
  assert.equal(operating(ed,other,now),false);
  assert.equal(operating(ed,owner,now+30*86400000),false);
  assert.equal(operating(ed,owner,now-1),false);
  assert.throws(()=>grant(ed,owner,now));
});
void test('device resumes only allowed editions, a portable archive never grants access, cash and approval stay separate',()=>{
  const ed=start(idea);
  const book={draft:research,editions:[ed,forgetDevice(start(game))]};
  const local=deviceText(book,owner,now);
  assert.doesNotMatch(local,/折り紙|雲の港/);
  const saved=deviceBook(local,owner,now);
  assert.equal(saved.editions.length,1);
  assert.equal(operating(saved.editions[0],owner,now),true);
  assert.equal(deviceBook(local,other,now).editions.length,0);
  const expired=deviceBook(local,owner,now+31*86400000).editions;
  assert.equal(expired.length,1);
  assert.equal(expired[0].editor.until,undefined);
  const archive=serializeBook(book);
  assert.doesNotMatch(archive,/owner-v1|binding|until|cleared/);
  assert.equal(readBook(archive).editions[0].editor,undefined);
  assert.equal(readBook(local).editions[0].editor,undefined);
  assert.equal(deviceText({draft:game,editions:[forgetDevice(ed)]},owner,now),'');
});
void test('company receipt is never counted twice; identical proof across works is rejected on reload',()=>{
  const e=publish(start(game));
  const entries=[['direct',4000],['company',10000],['distributed',3000],['direct',900,'expense']].map(([bucket,amountYen,kind],i)=>
    ({id:'r'+i,proofRef:'cash-ref-'+i,bucket,amountYen,kind:kind??'receipt',status:'actual'}));
  const cash={...e.cash,entries};
  assert.deepEqual(cashTotals(cash),{net:6100,direct:3100,company:10000,distributed:3000});
  const duplicate=serializeBook({draft:blankWork(),editions:[{...e,cash},{...e,cash:{...cash,editionId:'other'}}]});
  assert.throws(()=>readBook(duplicate));
});
void test('spoken thoughts without quotation marks keep the thought and discard the instruction',()=>{
  const w=ideaWork('朝の散歩では、今日やらないことを一つ決める。これをブログにして');
  assert.equal(w.brief,'朝の散歩では、今日やらないことを一つ決める。');
  assert.equal(ideaWork('大学での研究で得た機密の式を売りたい').brief,'');
});
void test('promotional bundles exclude paid text, formula and working example even in supplementary files',()=>{
  const post={...idea,brief:'購入者だけに渡す具体例です。',ownSite:true};
  for(const w of [post,{...research,ownSite:true}]) {
    const promo=draftMaterial(w,'site');
    assert.doesNotMatch(JSON.stringify(promo.files),/購入者だけ|折り紙|÷/);
    assert.equal(promo.teaser,promo.copy);
  }
});
void test('a recorded refund before view metrics stops work and preserves the private cash book',()=>{
  const e=publish(start(game));
  const receipt={id:'1',amountYen:1200,proofRef:'paid',bucket:'direct',kind:'receipt',status:'actual'};
  const refund={...receipt,id:'2',kind:'refund',againstProofRef:'paid',proofRef:'reversed'};
  const next=reviewEdition({...e,cash:{...e.cash,entries:[receipt,refund]}},owner,now);
  assert.equal(next.editor.until,undefined);
  const restored=deviceBook(deviceText({draft:blankWork(),editions:[next]},owner,now),owner,now);
  assert.equal(restored.editions[0].cash.entries.length,2);
  assert.equal(operating(restored.editions[0],owner,now),false);
  assert.throws(()=>cashTotals({...e.cash,entries:[{...receipt,status:'pending'},refund]}));
});

void test('renew only the same approved work and media, preserving every receipt and release step',()=>{
  const later=now+31*86400000;
  const initial=publish(start(research));
  const saved=deviceBook(deviceText({draft:idea,editions:[initial]},owner,now),owner,later).editions[0];
  assert.equal(operating(saved,owner,later),false);
  assert.throws(()=>renewEditor(saved,{...research,cleared:undefined},owner,later));
  assert.throws(()=>renewEditor(saved,{...research,sample:'まったく別の例'},owner,later));
  assert.throws(()=>renewEditor(saved,research,other,later));
  assert.throws(()=>renewEditor({...saved,stats:{...stats,orders:1,refunds:1}},research,owner,later));
  const restarted=renewEditor(saved,research,owner,later);
  assert.equal(operating(restarted,owner,later),true);
  assert.deepEqual(restarted.cash,initial.cash);
  assert.deepEqual(restarted.trail,initial.trail);
  const portable=readBook(serializeBook({draft:idea,editions:[restarted]})).editions[0];
  assert.equal(operating(portable,owner,later),false);
  assert.throws(()=>renewEditor(portable,portable.work,owner,later));
  assert.equal(renewEditor(portable,research,owner,later).editor.id,initial.cash.editionId);
});
