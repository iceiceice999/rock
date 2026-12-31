import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import ts from 'typescript';
import { NOAH_LOCALES, NOAH_MESSAGES, noahTranslate, resolveNoahLocale } from '../lib/noah-i18n.ts';
import { noahWorkGroups, noahWorkStages, noahWorkState } from '../lib/noah-work-view.ts';
import * as askView from '../lib/noah-ask-view.ts';
import * as ownerIntent from '../lib/owner-intent.ts';
import { legacyProfileCloudHref, NOAH_USAGE_HREF } from '../lib/noah-management-routes.ts';
import { screen } from './fixtures/noah/screen.mjs';

void test('locale negotiation uses supported device languages and falls back to English',()=>{
  for(const [languages,expected] of [[['en-US'],'en'],[['zh-HK'],'zh-CN'],[['ko-KR'],'ko'],[['es-MX'],'es'],[['ar-EG'],'ar'],[['de-DE','ja-JP'],'ja'],[[],'en']])assert.equal(resolveNoahLocale(languages),expected);
  for(const [source,translations] of Object.entries(NOAH_MESSAGES)){
    assert.ok(translations.length >= 1 && translations.length < NOAH_LOCALES.length, source);
    const slots=text=>[...text.matchAll(/\{(\w+)\}/g)].map(m=>m[1]).sort((a,b)=>a.localeCompare(b));
    for(const text of translations){assert.ok(text.trim(),source);assert.deepEqual(slots(text),slots(source),source);}
    for(const locale of NOAH_LOCALES.slice(translations.length + 1)) assert.equal(noahTranslate(locale, source), source);
  }
  for(const locale of NOAH_LOCALES){assert.equal(noahTranslate(locale,'Customer authored text'),'Customer authored text');assert.ok(noahTranslate(locale,'道具 12 個').includes('12'));}
  assert.equal(noahTranslate('en','あと 2 タップ'),'2 more taps');
});
void test('primary screens have translations for every literal UI message',()=>{
  const files=['noah-provider-runner','noah-ask','noah-card','noah-connect-button','noah-interaction','noah-loading','noah-profile-readiness','noah-profile','noah-ready-detail','noah-ready','noah-registration-browser','noah-registration-sheet','noah-registration','noah-shell','noah-timeline','noah-work-list','noah-task-detail','noah-result-content','noah-agent-feedback','noah-public-detail','noah-teikibin','rockstar-account'];
  for(const file of files){const source=ts.createSourceFile(file,readFileSync(new URL(`../components/${file}.tsx`,import.meta.url),'utf8'),ts.ScriptTarget.Latest,true,ts.ScriptKind.TSX);
    function visit(n){if(ts.isCallExpression(n)&&n.expression.getText(source)==='t'&&ts.isStringLiteral(n.arguments[0]))assert.ok(NOAH_MESSAGES[n.arguments[0].text],`${file}: ${n.arguments[0].text}`);ts.forEachChild(n,visit);}visit(source);
  }
});
void test('work groups prioritize attention and never invent progress beyond remote protocol stages',()=>{
  const asks=[{id:'done',state:'succeeded',finishedAt:10},{id:'running',state:'running'},{id:'failed',state:'failed',finishedAt:9},{id:'wait',state:'needs_user'},{id:'uncertain',state:'unknown',finishedAt:11}];
  assert.deepEqual(noahWorkGroups(asks).map(g=>[g.label,g.items.map(a=>a.id)]),[['確認待ち',['failed','wait','uncertain']],['作業中',['running']],['履歴',['done']]]);
  assert.deepEqual(noahWorkStages({state:'succeeded'}).map(s=>s.state),['done','done','active']);
  assert.equal(noahWorkState({state:'running',stopRequested:true}),'停止を確認中');
  assert.equal(noahWorkState({state:'your_turn'}),'確認待ち');assert.equal(noahWorkState({state:'limit'}),'上限に到達');
  assert.deepEqual(noahWorkGroups([{id:'turn',state:'your_turn'}]).map(g=>g.label),['確認待ち']);
});
const base={id:'job-1',state:'running',revision:2,host:'example.com',tool:'Research',createdAt:1,updatedAt:2};
const modules={'@/lib/noah-ask-view':askView,'@/lib/owner-intent':ownerIntent};
void test('task detail uses the owned item response and stops with its displayed revision and owner scope',async()=>{
  let item={...base,ownerScope:'scope-a'};
  const ui=screen({modules,fetch:async request=>{
    if(request.method==='POST'){item={...item,stopRequested:true};return {body:item};}
    return {body:request.url==='/api/noah/ask'?{ownerScope:'scope-a',asks:[item]}:item};
  }});const page=ui.mount('components/noah-task-detail.tsx',{id:base.id});await page.flush();
  await page.click('停止');const sent=ui.calls.find(c=>c.method==='POST');assert.equal(sent.headers[ownerIntent.OWNER_SCOPE_HEADER],'scope-a');assert.deepEqual(sent.body,{action:'stop',revision:2});assert.match(page.text(),/停止を確認中/);
});
void test('task detail shows one run line: the clock runs only while the work runs, and only an arrived answer is marked done',async()=>{
  const mounted=async item=>{const ui=screen({modules,fetch:async({url})=>({body:url==='/api/noah/ask'?{ownerScope:'scope-a',asks:[item]}:item})});const page=ui.mount('components/noah-task-detail.tsx',{id:base.id});await page.flush();return page;};
  const tone=page=>page.find('div').map(node=>node.props['data-tone']).find(Boolean);
  const running=await mounted({...base,ownerScope:'scope-a'});assert.equal(tone(running),'working');assert.match(running.text(),/頼んでから/);
  const done=await mounted({...base,ownerScope:'scope-a',state:'succeeded',createdAt:1_000,finishedAt:62_900});assert.equal(tone(done),'done');assert.match(done.text(),/かかった時間\s*1:01/);assert.doesNotMatch(done.text(),/頼んでから/);
  const hours=await mounted({...base,ownerScope:'scope-a',state:'failed',createdAt:0,finishedAt:3_661_000});assert.equal(tone(hours),'ended');assert.match(hours.text(),/1:01:01/);
  assert.equal(tone(await mounted({...base,ownerScope:'scope-a',state:'needs_user'})),'waiting');
  assert.equal(tone(await mounted({...base,ownerScope:'scope-a',state:'unknown',finishedAt:9})),'ended');
});
void test('task detail hides a result without an authenticated item owner scope',async()=>{
  const item={...base,state:'succeeded',finishedAt:3,result:{text:'Private result'}};
  const ui=screen({modules,fetch:async({url})=>({body:url==='/api/noah/ask'?{ownerScope:'different-owner',asks:[]}:item})});
  const page=ui.mount('components/noah-task-detail.tsx',{id:base.id});await page.flush();assert.doesNotMatch(page.text(),/Private result/);assert.match(page.text(),/仕事を読み込めませんでした/);
});

void test('Noah posts use the same locale, logo loader and Noah account return path',()=>{
  const ui=screen({locale:'es',modules:{'./sky-social-timeline':{default:props=>({type:'section',props:{children:props.translate('ポストする'),'data-account':props.accountHref,'data-loader':Boolean(props.loadingIndicator)}})},'@/lib/noah-surface':{noahActionHref:()=>'/noah/library'}}});
  const page=ui.mount('components/noah-social.tsx',{mode:'public'});const section=page.find('section')[0];assert.equal(page.text(section),'Publicar');assert.equal(section.props['data-account'],'/noah/esim?returnTo=%2Fnoah');assert.equal(section.props['data-loader'],true);
});

void test('profile readiness opens external registration for both saved and missing information',async()=>{
  const provider={id:'p',name:'Provider',agentIds:['agent'],fields:[{key:'email',label:'メール',required:true,profileField:'email'}]};
  for(const fields of [{},{email:'saved@example.com'}]){
    const ui=screen({fetch:async({url})=>({body:url.includes('registration')?{providers:[provider]}:{items:[]}})});
    const page=ui.mount('components/noah-profile-readiness.tsx',{profile:{reuseEnabled:true,fields,documents:[]}});await page.flush();
    assert.equal(page.find('a','Provider')[0].props.href,'/noah/registration?agent=agent');
  }
});

void test('saved task detail remains accessible even beyond the fifty-item list window',async()=>{
 const item={...base,state:'succeeded',finishedAt:3,ownerScope:'scope-a',result:{text:'Older saved result'}};
 const ui=screen({modules,fetch:async({url})=>{assert.equal(url,'/api/noah/ask/'+base.id);return {body:item};}});
 const page=ui.mount('components/noah-task-detail.tsx',{id:base.id});await page.flush();
 assert.match(page.text(),/Older saved result/);assert.equal(ui.calls.length,1);
});

void test('management usage reads personal history on demand and displays separate measured counts', async () => {
  const ui = screen({
    fetch: async () => ({ body: { scope: 'personal', sources: [
      { source: 'platform_agent', metrics: { runs: 7 } },
      { source: 'model', metrics: { runs: 2 } },
    ] } }),
  });
  const panel = ui.mount('components/noah-profile-usage.tsx', {});
  assert.equal(ui.calls.length, 0);
  panel.find('details')[0].props.onToggle({ currentTarget: { open: true } });
  await panel.flush();
  assert.deepEqual(ui.calls.map(call => [call.method, call.url]), [
    ['GET', '/api/noah/usage?scope=personal&days=7'],
  ]);
  assert.deepEqual(panel.find('meter').map(meter => [meter.props.value, meter.props.max]), [[7, 7], [2, 7]]);
  panel.find('details')[0].props.onToggle({ currentTarget: { open: false } });
  await panel.flush();
  assert.equal(panel.find('meter').length, 0);
});

void test('profile puts authored agents before cloud and keeps appearance editing available', () => {
  const ui = screen({ modules: {
    './use-noah-profile': { useNoahProfile: () => ({ profile: {
      ownerScope: 'fixture', available: true, fields: { displayName: 'Noah User', name: 'Private Legal Name' },
      documents: [], grants: [], consents: [],
    } }) },
    './noah-profile-readiness': { default: () => null },
  } });
  const page = ui.mount('components/noah-profile.tsx', {});
  const [heading] = page.find('header');
  assert.match(page.text(heading), /PORTFOLIO/);
  assert.match(page.text(heading), /プロフィール/);
  assert.match(page.text(heading), /Noah User/);
  assert.doesNotMatch(page.text(heading), /Private Legal Name/);
  assert.ok(page.find('button', 'プロフィールを編集').length);
  assert.equal(page.find('form').length, 0);
  assert.ok(page.find('nav').every(node => node.props['aria-labelledby'] !== 'profile-management'));
  assert.match(page.text(), /作成したAgent[\s\S]*利用状況・クラウド/);
  assert.deepEqual(page.find('a', '利用状況とクラウド明細').map(link => link.props.href), [NOAH_USAGE_HREF]);
  const [footer] = page.find('footer');
  assert.match(page.text(footer), /利用状況・クラウド[\s\S]*公開プロフィール[\s\S]*NoahでAgentを探す/);
  assert.equal(page.find('section').filter(node => node.props['data-management-view']).length, 0);
  assert.ok(page.find('button', 'プロフィールを共有').length);
  assert.doesNotMatch(page.text(), /プロフィールの管理メニュー|仕事・成果|Agent・ストア|端末・接続|過去7日の利用状況/);
  assert.doesNotMatch(page.text(), /登録情報|操作の設定/);
  assert.ok(page.find('a').every(node => !['/virgo', '#profile-registration'].includes(node.props.href)));
});


void test('management categories render their selected content with navigation on the same path', () => {
  const ui = screen({ modules: { './noah-revenue-pack': { NoahRevenuePackMenuItem: () => null } } });
  /** @type {[string, string, string[]][]} */
  const groups = [
    ['cloud', 'status', ['usage', 'settings', 'esim', 'status']],
    ['connections', 'mac', ['devices', 'network', 'pair', 'mac', 'registration', 'profile-data', 'account']],
  ];
  for (const [groupId, view, items] of groups) {
    const page = ui.mount('components/noah-management-page.tsx', { groupId, view, children: 'Selected panel' });
    const base = groupId === 'connections' ? '/noah/preferences' : '/noah/manage/cloud';
    assert.deepEqual(page.find('a').map(link => link.props.href), items.map(item => `${base}?view=${item}`));
    assert.deepEqual(page.find('a').filter(link => link.props['aria-current'] === 'page').map(link => link.props.href), [`${base}?view=${view}`]);
    assert.match(page.text(), /Selected panel/);
  }
});

void test('old profile cloud tabs open their corresponding management page and keep filters', () => {
  assert.equal(legacyProfileCloudHref('usage', { view: 'profile', cloud: 'usage' }), NOAH_USAGE_HREF);
  for (const view of ['settings', 'esim', 'status']) {
    assert.equal(legacyProfileCloudHref(view, { view: 'profile', cloud: view, lang: 'en' }),
      `/noah/manage/cloud?view=${view}&lang=en#noah-management-title`);
  }
  assert.equal(legacyProfileCloudHref('usage', { view: 'profile', cloud: 'usage', scope: 'publisher', agent: 'a/b' }),
    '/noah/manage/cloud?view=usage&scope=publisher&agent=a%2Fb#noah-allowances');
});

void test('only the owner management panel offers agent management links on the cloud path', () => {
  for (const showOwnerNav of [false, true]) {
    const ui = screen({ modules: { './noah-revenue-pack': { NoahRevenuePackMenuItem: () => null } } });
    const page = ui.mount('components/noah-management-page.tsx', {
      groupId: 'cloud', view: 'profile', showOwnerNav, children: null,
    });
    const menu = page.find('nav').find(node => node.props['aria-label'] === 'Agent管理');
    assert.equal(Boolean(menu), showOwnerNav);
    if (menu) {
      const links = page.nodes(menu).filter(node => node.type === 'a');
      assert.deepEqual(links.map(node => node.props.href), ['agents', 'saved', 'publish', 'outbox', 'sales', 'purchases']
        .map(view => '/noah/manage/cloud?view=' + view));
    }
  }
});

void test('checking the dedicated cloud is a read on demand and only offers the cloud form after success', async () => {
  for (const status of [200, 401, 503]) {
    const ui = screen({ fetch: () => ({ status }) });
    const page = ui.mount('components/noah-cloud-connection-status.tsx', {});
    assert.equal(ui.calls.length, 0);
    await page.click('接続状況を確認');
    await page.flush();
    assert.deepEqual(ui.calls.map(call => [call.method, call.url]), [['GET', '/api/noah/cloud-work']]);
    assert.equal(page.find('a').length, status === 200 ? 1 : 0);
  }
});
