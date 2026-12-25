import test from 'node:test';
import assert from 'node:assert/strict';
import { mergeNoahMarketplaceDirectory } from '../lib/noah-marketplace-directory.ts';
import { noahMarketplaceHref } from '../lib/noah-marketplace-view.ts';
import { noahCardIdentity, selectNoahDirectory } from '../lib/noah-agent-directory.ts';
import { noahCardHref } from '../lib/noah-project-view.ts';
import { createSkyToolPackageDraft } from '../lib/sky-tool-package.ts';
import { catalog } from '../lib/catalog.ts';
import { skyAiMarketplaceEntries } from '../lib/sky-ai-marketplace.ts';
import { screen } from './fixtures/noah/screen.mjs';
import * as compatibility from '../lib/sky-tool-compatibility.ts';
import * as packageView from '../lib/noah-agent-package-view.ts';
import { includedRockstarServicePackageKeys } from '../lib/rockstar-service-package-access.ts';
import { eveLineageTable, eveLineageView, eveLineageWithParents } from '../lib/eve-agent-lineage.ts';

const source = 'https://github.com/example/memo';
function item(name = 'Memo Agent', time = 100) {
  const manifest = createSkyToolPackageDraft({ name, sourceKind:'github', sourceUrl:source, developerId:'publisher', developerName:'Publisher', license:'MIT' });
  manifest.id = name.toLowerCase().replaceAll(' ', '-');
  return { packageKey: `${manifest.id}@${time}`, manifest, manifestSha256:'a'.repeat(64), status:'verified', installable:true, createdAt:time, publishedAt:time };
}
void test('one directory includes the full old catalog and models; only reviewed packages survive', async () => {
  const oldest=item(), newest=item('Memo Agent',200), revoked={...item('Revoked'),status:'revoked'}, expired={...item('Expired'),installable:false};
  newest.manifest.fund.tags = ['agent'];
  const rows = await mergeNoahMarketplaceDirectory([], [oldest,revoked,newest,expired]);
  assert.equal(rows.length,catalog.length+skyAiMarketplaceEntries.length+1);
  assert.equal(rows.filter(row=>row.card.marketplace?.kind==='package').length,1);
  const found=selectNoahDirectory(rows,'','Memo Agent');
  assert.equal(found.length,1);assert.equal(found[0].card.marketplace.key,newest.packageKey);
  assert.equal(found[0].card.marketplace.label, '公開版 ' + newest.manifest.version + ' · 料金・購入条件');
  assert.equal(noahCardHref(found[0].card),'/noah?package=memo-agent%40200');
  const selected = new URL(noahCardHref(found[0].card,{q:'Memo',collectionTopic:'work'}),'https://avoado.si');
  assert.equal(selected.searchParams.get('q'),'Memo');assert.equal(selected.searchParams.get('collectionTopic'),'work');
  assert.ok(rows.every(row=>row.families.length===0 && row.card.oneTap===false));
  assert.ok(rows.filter(row=>row.card.marketplace?.kind==='tool').every(row=>noahCardHref(row.card).startsWith('/noah/tools/')));
});
void test('the three Mr. tools enter the ordinary external Agent search once per tool', async () => {
  const rows = await mergeNoahMarketplaceDirectory([], []);
  for (const id of ['coconala', 'mr-citations', 'mr-free-article']) {
    const tool = catalog.find(tool => tool.id === id);
    const cards = selectNoahDirectory(rows, 'github', tool.name)
      .filter(row => row.card.id === `market:tool:${id}`).map(row => row.card);
    assert.equal(cards.length, 1, id);
    const [card] = cards;
    assert.equal(card.external, true);
    assert.equal(card.provider, 'Mr.');
    assert.equal(card.marketplace, undefined);
    assert.equal(noahCardHref(card), `/noah/discover/agent?id=market%3Atool%3A${id}`);
  }
});
void test('exact single distribution merges purchase into one existing card without losing saves or identity', async () => {
  const id=await noahCardIdentity(source,''), original={families:['family'],observedAt:50,card:{id:'family',feedbackId:id,name:'Memo',provider:'Collector',summary:'existing',summaryJa:'古い説明',pin:{title:'古い題'},pinVideo:{url:'/old.mp4'},savedIn:['board'],topic:'work',shape:0}};
  const rows=await mergeNoahMarketplaceDirectory([original],[item()]);
  const row=rows.find(row=>row.card.feedbackId===id);
  assert.deepEqual(row.families,['family']);assert.deepEqual(row.card.savedIn,['board']);
  const release = item();
  assert.equal(row.card.marketplace.key, release.packageKey);
  assert.equal(row.card.name, release.manifest.name);
  assert.equal(row.card.summary, release.manifest.summary);
  assert.equal(row.card.provider, release.manifest.developer.displayName);
  assert.equal(row.card.pin, undefined);
  assert.equal(row.card.pinVideo, undefined);
  assert.equal(row.card.summaryJa, undefined);
  assert.equal(rows.filter(row=>row.card.marketplace?.kind==='package').length,1);
  assert.equal(original.card.marketplace,undefined,'input is not mutated');
  const shared=await mergeNoahMarketplaceDirectory([original],[item(),item('Other Agent')]);
  assert.equal(shared.filter(row=>row.card.marketplace?.kind==='package').length,2,'shared repository cannot collapse distinct tools');
  assert.equal(shared.find(row=>row.card.feedbackId===id).card.marketplace,undefined);
});
void test('載った日は、版を上げても変わらない。前からある Agent が「この 1 か月」の一番上へ戻らない', async () => {
  const day = 86_400_000, now = Date.UTC(2026, 11, 25), names = rows => selectNoahDirectory(rows, '', '', 'month', now).map(row => row.card.name);
  const old = item('Old Agent', now - 90 * day), updated = item('Old Agent', now - day), fresh = item('Fresh Agent', now - 3 * day), freshAgain = item('Fresh Agent', now);
  for (const registry of [[old, updated, fresh, freshAgain], [freshAgain, updated, fresh, old]]) {
    const rows = await mergeNoahMarketplaceDirectory([], registry);
    assert.deepEqual(names(rows), ['Fresh Agent']);
    assert.equal(rows.find(row => row.card.name === 'Fresh Agent').listedAt, now - 3 * day);
    assert.equal(rows.find(row => row.card.name === 'Old Agent').createdAt, now - day, '「出た順」は、今までどおり新しい版の日');
  }
  // 前から一覧にあった物（prior）は、早い方の日のまま。
  const id = await noahCardIdentity(source, ''), prior = listedAt => ({ families: ['family'], observedAt: 50, listedAt, card: { id: 'family', feedbackId: id, name: 'Memo', provider: 'Collector', summary: '', savedIn: [], topic: 'work' } });
  const merged = async listedAt => (await mergeNoahMarketplaceDirectory([prior(listedAt)], [item('Memo Agent', now)])).find(row => row.card.feedbackId === id).listedAt;
  assert.equal(await merged(now - 200 * day), now - 200 * day);
  assert.equal(await merged(undefined), now);
});
void test('legacy entry keeps selected package, model and search but cannot redirect offsite', () => {
  assert.equal(noahMarketplaceHref(),'/noah');
  const url=new URL(noahMarketplaceHref({package:['memo@1','ignored'],q:'memo',returnTo:'https://evil.test'}),'https://avoado.si');
  assert.equal(url.pathname,'/noah');assert.equal(url.searchParams.get('package'),'memo@1');assert.equal(url.searchParams.get('q'),'memo');assert.equal(url.searchParams.has('returnTo'),false);
  assert.equal(new URL(noahMarketplaceHref({package:'https://evil.test'}),'https://avoado.si').origin,'https://avoado.si');
});
void test('selecting a timeline package replaces the grid with the detail and keeps the return filters',async()=>{
  const ui=screen({search:'?package=memo-agent%40100&model=openai&collectionTopic=work',fetch:async()=>({body:{items:[],nextCursor:null,ownerScope:null,total:0}})});
  const page=ui.mount('components/noah-home.tsx',{mode:'public'});await page.flush();
  assert.equal(page.find('ul').length,0);
  const detail=page.find('dynamic-component')[0];
  assert.equal(detail.props.initialPackageKey,'memo-agent@100');
  assert.equal(detail.props.detailsOnly,true);
  assert.equal(detail.props.initialModel,null,'a package link takes priority over a conflicting model selection');
  assert.equal(detail.props.returnHref,'/noah?collectionTopic=work#timeline');
  assert.deepEqual(ui.calls,[]);
});
function detailScreen(packages, entitlementStatus=401, reply={}) {
  return screen({navigator:{userAgent:'Macintosh',maxTouchPoints:0},modules:{
    '@/lib/catalog':{catalog:[]}, '@/lib/noah-agent-package-view':packageView,
    '@/lib/sky-tool-compatibility':compatibility, '@/lib/sky-tool-ui':{},
    '@/lib/use-sky-tool-context':{useSkyToolContext:()=>({})},
    '@/lib/sky-ai-marketplace':{skyAiMarketplaceEntries},
    '@/lib/rockstar-service-package-access':{includedRockstarServicePackageKeys},
    '@/components/sky-tool-card':{default:()=>null}, '@/components/sky-tool-overview':{default:()=>null},
    '@/components/workspace-shell':{default:'main'},
    '@/lib/sky-citation-agent':{SKY_CITATION_AGENT_ID:'citations'},
    '@/components/ui/dialog':{Dialog:({open,children})=>open?children:null,DialogTitle:'h2',DialogDescription:'p',DialogContent:'dialog'},
    '@/components/sky-commerce':{CommerceNavigation:()=>null,MarketplacePurchase:'purchase',commerceAmount:()=> '300円',usePublicCommerceOffers:()=>({data:{configured:true,mode:'test',offers:[{packageKey:item().packageKey}]}})},
  },fetch:async({url})=>url.startsWith('/api/sky/tool-registry')?{body:{packages,...reply}}:{status:entitlementStatus}});
}
void test('home detail keeps purchase gates, excludes the second list, and never buys on open',async()=>{
  for(const status of [401,503]) {
    const ui=detailScreen([item()],status),page=ui.mount('components/sky-marketplace.tsx',{initialPackageKey:item().packageKey,detailsOnly:true});await page.flush();
    assert.equal(page.find('main').length,1);
    assert.match(page.text(), /成果の合格条件/);
    assert.ok(ui.calls.some(call => call.url === `/api/sky/tool-registry?package=${encodeURIComponent(item().packageKey)}`));
    assert.equal(page.find('dialog').length,0);
    assert.equal(page.find('purchase').length,0);
    await page.click('利用条件を見る');
    assert.equal(page.find('purchase').length,status===401?1:0);
    if(status===503)assert.match(page.text(),/購入を保留/);
    assert.ok(ui.calls.every(call=>call.method==='GET'));
  }
  const ui=detailScreen([{...item(),status:'revoked'}]),page=ui.mount('components/sky-marketplace.tsx',{initialPackageKey:item().packageKey,detailsOnly:true});await page.flush();
  assert.equal(page.find('dialog').length,0);
  assert.equal(page.find('purchase').length,0);assert.match(page.text(),/現在の公開一覧にありません/);
});

void test('every listed model uses the full detail, preserves its connection link, and opens no dialog', async () => {
  for (const model of skyAiMarketplaceEntries) {
    const ui = detailScreen([]);
    const page = ui.mount('components/sky-marketplace.tsx', { initialModel: model.id, detailsOnly: true });
    await page.flush();
    assert.equal(page.find('main').length, 1, model.id);
    assert.equal(page.find('dialog').length, 0, model.id);
    const settings = model.id === 'ollama' ? '/noah/models' : '/noah/network';
    assert.equal(page.find('a', '接続設定')[0].props.href, settings, model.id);
    if (model.id === 'ollama') assert.match(page.text(), /このMacのNoahで対応モデルを準備/);
    assert.ok(ui.calls.every(call => call.method === 'GET'));
  }
});

void test('timeline return uses history while modified clicks retain the filtered link', async () => {
  let closed = 0;
  const ui = detailScreen([item()]);
  const page = ui.mount('components/sky-marketplace.tsx', {
    initialPackageKey: item().packageKey, detailsOnly: true,
    returnHref: '/noah?q=memo#timeline', onClose: () => { closed++; },
  });
  await page.flush();
  const link = page.find('a', 'ホームへ戻る')[0];
  assert.equal(link.props.href, '/noah?q=memo#timeline');
  let prevented = 0;
  link.props.onClick({ button: 0, preventDefault: () => { prevented++; } });
  assert.equal(closed, 1); assert.equal(prevented, 1);
  for (const modifier of ['metaKey', 'ctrlKey', 'shiftKey', 'altKey']) {
    link.props.onClick({ button: 0, [modifier]: true, preventDefault: () => { prevented++; } });
  }
  assert.equal(closed, 1); assert.equal(prevented, 1);
});

void test('the package page shows the family tree with both parents, and stays as before without a record', async () => {
  const id = item().manifest.id, own = eveLineageView(eveLineageTable([]), { part: id });
  const lineage = eveLineageWithParents(own, [{ ref: 'open.tool', title: '翻訳係', isPublic: true, href: '/noah?package=open.tool%401.0.0' }, { ref: 'personal:secret', title: '', isPublic: false }]);
  const open = async (reply) => {
    const page = detailScreen([item()], 401, reply).mount('components/sky-marketplace.tsx', { initialPackageKey: item().packageKey, detailsOnly: true });
    await page.flush();
    return page;
  };
  const page = await open({ lineage });
  assert.equal(page.find('a', '翻訳係')[0].props.href, '/noah?package=open.tool%401.0.0');
  assert.match(page.text(), /家系図/u);
  assert.match(page.text(), /非公開の親/u);
  assert.doesNotMatch(page.text(), /personal:/u);
  const plain = await open({});
  assert.match(plain.text(), /成果の合格条件/u);
  assert.doesNotMatch(plain.text(), /家系図/u);
});
