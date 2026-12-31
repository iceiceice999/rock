import test from 'node:test';
import assert from 'node:assert/strict';
import { screen } from './fixtures/noah/screen.mjs';
import * as surface from '../lib/noah-surface.ts';
import { withMiniSite } from '../services/sky-web/domain-router.mjs';
import { MAIN_DISCOVERY_PATHS } from '../services/sky-web/main-page-policy.mjs';
import { noahReturnPath } from '../lib/noah-navigation.ts';
import { NOAH_SHORT_PAGES, noahShortPageDestination } from '../services/sky-web/noah-page-routes.mjs';

void test('short URLs reach the Noah app with the original URL and stay out of the public sitemap', async () => {
  const seen = [];
  const app = withMiniSite({fetch: request => {
    seen.push(request.url);
    return new Response();
  }}, () => assert.fail('unexpected Mini proxy'));
  assert.equal(new Set(NOAH_SHORT_PAGES.map(([short]) => short)).size, 11);
  for (const [short] of NOAH_SHORT_PAGES) {
    const target = `${short}?source=fixture&tag=a&tag=b#section`;
    assert.equal(noahReturnPath(target), target);
    assert.ok(!MAIN_DISCOVERY_PATHS.includes(short));
    for (const method of ['GET', 'HEAD']) {
      const url = `https://avoado.si${target}`;
      const response = await app.fetch(new Request(url, {method}));
      assert.equal(response.status, 200, `${method} ${short}`);
      assert.equal(response.headers.get('location'), null, short);
      assert.equal(seen.at(-1), url);
    }
  }
  for (const path of ['/aries/more', '/Aries', '/aries-extra']) {
    assert.equal(noahReturnPath(path), '/noah');
    assert.equal((await app.fetch(new Request(`https://avoado.si${path}`))).status, 404);
  }
  assert.equal(noahReturnPath('//elsewhere.test/aries'), '/noah');
  for (const host of ['avoado.si', 'localhost:8787']) {
    const response = await app.fetch(new Request(`https://${host}/noah/profile?from=menu#permissions`));
    assert.equal(response.status, 308);
    assert.equal(response.headers.get('location'), `https://${host}/aries?from=menu#permissions`);
  }
});

void test('old discovery URLs keep queries, repeated filters, category and anchors on the home without a loop', async () => {
  const app = withMiniSite({fetch: () => new Response('home')}, () => assert.fail('unexpected proxy'));
  for (const host of ['avoado.si', 'localhost:8787']) for (const method of ['GET', 'HEAD']) {
    const suffix = '?q=%E8%B3%87%E6%96%99+%26+image&tab=catalog&collectionSource=&collectionTopic=work&tag=a&tag=b&via=trial-300#noah-collection';
    const response = await app.fetch(new Request('https://' + host + '/noah/explore' + suffix, {method}));
    assert.equal(response.status, 308);
    const target = new URL(response.headers.get('location'));
    assert.equal(target.pathname, '/noah');
    assert.equal(target.searchParams.get('view'), 'discover');
    const original = new URL('https://' + host + '/noah/explore' + suffix);
    original.searchParams.set('view', 'discover');
    assert.equal(target.search, original.search);
    assert.equal(target.hash, '#noah-collection');
    assert.equal((await app.fetch(new Request(target))).status, 200);
  }
  assert.ok(!MAIN_DISCOVERY_PATHS.includes('/noah/explore'));
});

void test('home searches its existing collection with the selected category and clears only the query', async () => {
  for (const [query, expectedSource] of [['?q=資料&tab=catalog&collectionTopic=work', ''], ['?q=資料&collectionSource=github&collectionTopic=work','github']]) {
    const ui = screen({search:query, modules:{'./noah-pin-grid':{default:()=>null},'./noah-timeline':{default:()=>({type:'p',props:{children:'TIMELINE'}})}}, fetch:async()=>({body:{items:[],total:0,nextCursor:null,ownerScope:null}})});
    const home = ui.mount('components/noah-home.tsx',{mode:'public'}); await home.flush();
    const requests = ui.calls.map(call => new URL(call.url,'https://avoado.si'));
    assert.ok(requests.length > 0);
    for (const url of requests) {
      assert.equal(url.pathname, '/api/noah/discover');
      assert.equal(url.searchParams.get('q'), '資料');
      assert.equal(url.searchParams.get('source'), expectedSource);
      assert.equal(url.searchParams.get('topic'), 'work');
    }
    assert.match(home.text(), /検索結果/); assert.doesNotMatch(home.text(), /TIMELINE/);
    await home.click('検索条件をクリア');
    const cleared = new URL(ui.visits.at(-1),'https://avoado.si');
    assert.equal(cleared.searchParams.has('q'), false);
    assert.equal(cleared.searchParams.get('collectionTopic'), 'work');
  }
});

void test('public account menu omits home and separate discovery or timeline destinations', () => {
  const ui = screen({search:'?q=資料&collectionSource=',modules:{'next/navigation':{usePathname:()=>'/noah'},'@/lib/noah-surface':surface}});
  const shell = ui.mount('components/noah-shell.tsx',{mode:'public',children:null});
  const menu = shell.find('nav').find(node=>node.props['aria-label']==='メインメニュー');
  const links = shell.nodes(menu).filter(node=>node.type==='a');
  assert.equal(links.filter(node=>node.props.href==='/noah').length,0);
  assert.ok(links.every(node=>!['Agentを探す','タイムライン','登録情報','任せる範囲','ココナラの仕事'].includes(shell.text(node))));
  assert.ok(links.every(node=>!node.props.href.includes('/explore') && !node.props.href.includes('#timeline')));
  assert.deepEqual(links.map(node=>[shell.text(node),node.props.href]), [
    ['コミュニティ','/noah/community'],
    ['ブログ','/noah/blog'],
    ['Eve','/noah/engineering?eveStart=new'],
    // 「使い方」は、操作の設定のすぐ上（spec-250 の 4.3）。
    ['使い方','/noah/learn?guide=help'],
    ['操作の設定','/noah/preferences'],
  ]);
  assert.equal(new Set(links.map(link=>link.props.href)).size, links.length);
  assert.equal(shell.find('a').filter(node=>node.props.href === '/noah/shared-compute#pool-title').length, 1);
  assert.equal(shell.find('a').filter(node=>node.props.href === '/noah/manage/share').length, 0);
  assert.equal(shell.find('a').filter(node=>node.props.href === '/noah/manage/cloud?view=profile').length, 1);
});

void test('the common header uses one global search control and the canonical home is discovery', () => {
  for (const [pathname, search, view] of [
    ['/noah', '', 'discover'],
    ['/noah', '?view=discover', 'discover'],
    ['/noah', '?q=資料', 'discover'],
    ['/noah', '?collectionSource=noah', 'discover'],
    ['/noah', '?collectionTopic=work', 'discover'],
    ['/noah', '?tab=catalog', 'discover'],
    ['/noah', '?tab=ready', 'discover'],
    ['/noah', '?tab=tools&view=discover', undefined],
    ['/noah/public', '', undefined],
    ['/noah/manage/connections', '', undefined],
    ['/noah', '?project=example', undefined],
    ['/noah', '?project=', 'discover'],
    ['/noah', '?project=a&project=b', 'discover'],
    ['/aries', '', undefined],
  ]) {
    const ui = screen({ search, modules: { 'next/navigation': { usePathname: () => pathname }, '@/lib/noah-surface': surface } });
    const shell = ui.mount('components/noah-shell.tsx', { mode: 'public', children: null });
    assert.equal(shell.find('header')[0].props['data-noah-view'], view, pathname);
    if (search === '?project=example') {
      assert.equal(shell.find('header')[0].props['data-detail-header'], true);
      assert.equal(shell.find('a').find(link => link.props['aria-label'] === 'Agent一覧')?.props.href, '/noah');
    }
    assert.equal(shell.find('input').filter(node => node.props.type === 'search').length, 0, pathname);
  }
});

void test('a selected project uses the public home without loading its grid behind the detail', async () => {
  const ui = screen({ search: '?project=example' });
  const home = ui.mount('components/noah-home.tsx', { mode: 'public', project: '選んだAgentの詳細' });
  await home.flush();
  assert.match(home.text(), /選んだAgentの詳細/);
  assert.equal(ui.calls.filter(call => call.url.startsWith('/api/noah/discover?')).length, 0);
});

void test('all Noah pages keep the common menu, with quick navigation on the mobile public home', () => {
    const paths = ['/noah', '/noah/learn', '/noah/my', '/noah/activity', '/noah/saved', '/noah/profile', '/noah/preferences',
    '/noah/engineering', '/noah/manage/work', '/noah/manage/cloud', '/noah/manage/share',
    '/noah/community', '/noah/blog', '/noah/contests', '/noah/guides', '/noah/u/example', '/noah/public/my',
    ...NOAH_SHORT_PAGES.map(([short]) => short)];
  const routes = [...paths.map(path => [path, '']),
    ['/noah', '?view=discover'], ['/noah/manage/cloud', '?view=profile'],
    ['/noah/manage/cloud', '?view=usage'], ['/noah/manage/cloud', '?view=saved']];
  for (const mode of ['public', 'local']) for (const [pathname, search] of routes) {
    let closed = 0;
    let onMenuClick;
    class MenuTarget {
      constructor(link) { this.link = link; }
      closest(selector) { return selector === 'a[href]' ? this.link : null; }
    }
    const ui = screen({
      modules: { 'next/navigation': { usePathname: () => pathname }, '@/lib/noah-surface': surface },
      search,
      Element: MenuTarget,
      hostElement: (tag, props) => tag === 'div' && props.popover === 'auto' ? {
        addEventListener(type, callback) { if (type === 'click') onMenuClick = callback; },
        removeEventListener() {},
        hidePopover() { closed++; },
      } : null,
    });
    const shell = ui.mount('components/noah-shell.tsx',{mode,children:'PAGE CONTENT'});
    assert.equal(shell.find('aside').length, 0, pathname);
    assert.equal(shell.find('header').length, 1, pathname);
    assert.ok(!shell.nodes().some(node=>['rail','desktopNav','bottomNav'].includes(node.props.className)), pathname);
    const resolvedPath = noahShortPageDestination(pathname)?.split('?')[0] ?? pathname;
    const eveDevelopment = mode === 'public' && resolvedPath === '/noah/engineering';
    const triggers = shell.find('button').filter(node => ['メニュー', 'メインメニュー'].includes(node.props['aria-label']));
    assert.equal(triggers.length, 1, pathname);
    const [trigger] = triggers;
    assert.equal(trigger.props['aria-label'], eveDevelopment ? 'メインメニュー' : 'メニュー');
    assert.ok(trigger, pathname);
    const panel = shell.find('div').find(node=>node.props.id===trigger.props.popoverTarget && node.props.popover==='auto');
    assert.ok(panel && shell.nodes(shell.find('header')[0]).includes(panel), pathname);
    const base = pathname.startsWith('/noah/public') ? '/noah/public' : '/noah';
    const grouped = mode === 'public' && base === '/noah';
    const ownerProfile = resolvedPath === '/noah/manage/cloud' && search === '?view=profile';
    const editorial = ['/noah/community', '/noah/blog'];
    const destinations = base === '/noah/public'
      ? ['/noah/engineering', '/leo', `${base}/activity`, `${base}/saved?tab=results`, '/noah/learn?guide=help', `${base}/preferences`]
      : mode === 'public'
        ? [...editorial, '/noah/engineering?eveStart=new', '/noah/learn?guide=help', `${base}/preferences`]
        : [`${base}/activity`, `${base}/saved`, `${base}/engineering`, '/noah/learn?guide=help', `${base}/preferences`];
    const account = eveDevelopment ? shell.nodes(panel).find(node => node.props.id === 'eve-account') : panel;
    assert.ok(account, pathname);
    const menuLinks = shell.nodes(account).filter(node => node.type === 'a');
    const usageLinks = menuLinks.filter(link => link.props.href === '/noah/manage/cloud?view=usage#noah-allowances');
    assert.equal(usageLinks.length, 1, pathname + search);
    assert.equal(usageLinks[0].props['aria-current'], resolvedPath === '/noah/manage/cloud' && ['', '?view=usage'].includes(search) ? 'page' : undefined, pathname + search);
    const navLinks = shell.nodes(shell.nodes(account).find(node => node.type === 'nav')).filter(node => node.type === 'a');
    assert.equal(navLinks.filter(link => link.props.href === base).length, 0, pathname);
    if (grouped) {
      assert.deepEqual(navLinks.map(link => link.props.href), destinations, pathname + search);
      const profileLink = menuLinks.find(link => link.props.href === '/noah/manage/cloud?view=profile');
      assert.equal(profileLink?.props['aria-current'], ownerProfile ? 'page' : undefined, pathname + search);
    }
    for (const href of destinations) {
      assert.equal(navLinks.filter(link => link.props.href === href).length, 1, `${pathname} → ${href}`);
    }
    const mobileHome = mode === 'public' && (pathname === '/noah' || NOAH_SHORT_PAGES.some(([short, target]) => short === pathname && target === '/noah'));
    const primary = shell.find('nav').filter(node => node.props['aria-label'] === 'ストアナビゲーション');
    assert.equal(shell.find('summary', '開発中のAgent').length, Number(eveDevelopment), pathname);
    const headerSearch = shell.nodes(shell.find('header')[0]).filter(node => node.type === 'button' && node.props['aria-label'] === '検索');
    const hasHeaderSearch = grouped && resolvedPath !== '/noah/profile' && !ownerProfile && !pathname.startsWith('/noah/u/') && !eveDevelopment;
    assert.equal(headerSearch.length, Number(hasHeaderSearch), pathname);
    assert.equal(primary.length, 1, pathname);
    const expected = eveDevelopment ? [['Agent一覧', '/noah?view=discover']] : [
      ...(mobileHome ? [['エヴァ', '/noah/engineering']] : []),
      ['学ぶ', '/noah/learn'],
    ];
    assert.deepEqual(shell.nodes(primary[0]).filter(node => node.type === 'a').map(node => [node.props['aria-label'] ?? shell.text(node), node.props.href]), expected, pathname);
    if (eveDevelopment) assert.equal(shell.nodes(primary[0]).filter(node => node.props['aria-current'] === 'page' && shell.text(node).includes('ėṿė')).length, 1);
    assert.equal(shell.find('nav').length, 2 + Number(mobileHome) + Number(eveDevelopment), pathname);
    if (mobileHome) {
      const quickNav = shell.find('nav').find(node => node.props['aria-label'] === 'ホーム');
      const actions = shell.nodes(quickNav).filter(node => node.type === 'a' || node.type === 'button');
      // 下の 3 つは「ホーム／検索／保存」（spec-250 の決めた事 4。前は「探す／検索／保存済み」）。ホームの帯なので、ホームはいつも今いる所。
      assert.deepEqual(actions.map(node => shell.text(node)), ['ホーム', '検索', '保存']);
      assert.equal(actions[0].props['aria-current'], 'page');
      assert.equal(actions[0].props.href, '/noah');
      assert.equal(actions[2].props.href, '/noah/manage/cloud?tab=boards&view=saved');
      assert.equal(actions[1].type, 'button');
    }
    const profileHref = mode === 'public' && base === '/noah' ? '/noah/manage/cloud?view=profile' : `${base}/profile`;
    const brandName = 'Nöah';
    assert.equal(shell.find('a').filter(node=>node.props.href===profileHref).length,eveDevelopment ? 2 : 1,pathname);
    const brandHref = eveDevelopment ? '/noah?view=discover' : base;
    assert.equal(shell.find('a').filter(node => node.props.href === brandHref &&
      node.props['aria-label'] === (eveDevelopment ? 'Agent一覧' : brandName)).length, 1, pathname);
    if (eveDevelopment) onMenuClick = panel.props.onClick;
    assert.equal(typeof onMenuClick, 'function', pathname);
    onMenuClick({ target: new MenuTarget(null) });
    assert.equal(closed, 0, pathname);
    for (const link of menuLinks) onMenuClick({ target: new MenuTarget(link) });
    assert.equal(closed, menuLinks.length, pathname);
    assert.match(shell.text(),/PAGE CONTENT/);
  }
});
