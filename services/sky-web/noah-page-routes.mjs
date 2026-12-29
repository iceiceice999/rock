// UI routes only. API identifiers, authentication and persisted records stay unchanged.
export const NOAH_PAGES = [
  ['marketplace', 'marketplace', 'マーケットプレイス'],
  ['purchases', 'purchases', '購入履歴'], ['sell', 'sell', '販売管理'],
  ['publish', 'publish', 'コード・SDKを公開'], ['register', 'register', 'Toolの掲載申請'],
  ['devices', 'devices', '端末・実行先'], ['network', 'network', '接続の管理'],
  ['free-cloud', 'free-cloud', 'クラウドの設定'],
  ['linux', 'linux', 'Linuxの設定'], ['compute-grid', 'compute-grid', '計算資源'],
  ['esim', 'esim', '回線'],
  ['billing', 'billing', '月次請求のテスト'], ['billing/provider-test', 'billing/provider-test', '課金接続テスト'],
  ['agents/citations', 'citations', '出典整理'], ['visual-scribe', 'visual-scribe', 'ビジュアル記録'],
  ['add/zoom', 'add/zoom', 'Zoom連携'],
  ['tools/:toolId', 'tools/:toolId', 'Toolの詳細'], ['code/:id', 'code/:id', '共有コード'],
];
export const NOAH_LOCAL_LABS = ['add/linux','add/zoom/device','add/zoom/interpret','add/zoom/lab','apps/planner/lab'];
export const NOAH_DISCOVER_HREF = '/noah?view=discover';
export const NOAH_PROFILE_PATH = '/aries';
export const NOAH_SHORT_PAGES = [
  [NOAH_PROFILE_PATH, '/noah/profile'],
  ['/taurus', '/noah/saved'],
  ['/gemini', '/noah'],
  ['/leo', '/noah/saved?tab=agents'],
  ['/virgo', '/noah/preferences'],
  ['/libra', '/noah/combinations'],
  ['/scorpio', '/noah/activity'],
  ['/sagittarius', '/noah/devices'],
  ['/capricorn', '/noah/engineering'],
  ['/aquarius', '/noah/network'],
  ['/pisces', '/noah/learn?guide=help'],
];

// Eye（共通の管理者画面）は Noah と別の住所（app/eye）。/eye は扉とメニュー、/eye?preview=1 はホームの編集、/eye/operations は運転。
// 2026-12-14 15:05（作業票 304）: /eye/<普通の住所> が、その頁の管理者画面（例 /eye/noah/ready/agent?id=…）。中身は普通の頁で、住所だけ /eye のまま。
// 書き換えは Noah の頁（/noah/…）と星座の短い住所だけ。ほかの /eye/… は作らない。普通の住所には、何が保存されていても Eye は出ない。
export const NOAH_EYE_INNER_PAGES = [
  ...NOAH_SHORT_PAGES.map(([source, destination]) => ['/eye' + source, destination]),
  ['/eye/noah', '/noah'],
  ['/eye/noah/:path*', '/noah/:path*'],
];

export function noahShortPageDestination(pathname) {
  const path = pathname.replace(/\/$/, '');
  if (path.startsWith('/eye/')) {
    const inner = path.slice('/eye'.length);
    if (inner === '/noah' || inner.startsWith('/noah/')) return inner;
    return NOAH_SHORT_PAGES.find(([source]) => source === inner)?.[1] ?? null;
  }
  return NOAH_SHORT_PAGES.find(([source]) => source === path)?.[1] ?? null;
}

// Former standalone tools live with the action they support. Keep shared links working.
export const NOAH_INLINE_DESTINATIONS = [
  ['/noah/engineering/combinations', '/noah/engineering#eve-combinations'],
  ['/noah/engineering/table', '/noah/engineering#eve-tools'],
  ['/noah/agents/new', '/noah/engineering?step=create#engineering-work'],
  ['/noah/guides/eve-workshop', '/noah/learn#eve-workshop'],
  ['/noah/deep', '/noah/pain#deep'],
  ['/noah/cards', '/noah/learn#agent-examples'],
  ['/noah/cards/play.html', '/noah/learn'],
  ['/noah/discover/agent', '/noah'],
  ['/eye/preview', '/eye?preview=1'],
  ['/noah/review/stats', '/noah?stats=1'],
  ['/offline.html', '/noah/engineering'],
  ['/account/import/pro', '/noah/preferences?view=account&import=pro'],
  ['/settings', '/noah/preferences?view=account'],
  ['/noah/terms/compute-sharing', '/noah/learn?guide=compute-sharing'],
  ['/noah/help', '/noah/learn?guide=help'],
  ['/noah/terms', '/noah/learn?guide=compute-sharing'],
  ['/princeton', '/noah/learn?guide=princeton'],
  ['/noah/guides/agent-gif', '/noah/learn?guide=agent-gif'],
  ['/noah/guides/claude-mcp', '/noah/learn?guide=claude-mcp'],
  ['/noah/blog/creatorstories', '/noah/blog'],
  ['/noah/community/originals', '/noah/community?view=shots'],
  ['/noah/community/creators', '/noah/community?view=creators'],
  ['/noah/community/shots', '/noah/community?view=shots'],
  ['/noah/community/projects', '/noah/community?view=projects'],
  ['/noah/community/feed', '/noah/community?view=feed'],
];

export const NOAH_REDIRECTS = [
  ...NOAH_INLINE_DESTINATIONS,
  ['/noah/profile', NOAH_PROFILE_PATH],
  ['/cancer', '/noah/engineering?step=connect#engineering-work'],
  ['/noah/explore', NOAH_DISCOVER_HREF],
  ['/noah/coconala', '/noah'],
  ['/noah/public/explore', NOAH_DISCOVER_HREF],
  ...['/sky', '/os/sky'].flatMap(prefix => [
    [prefix, '/noah'], [prefix + '/agents', '/noah/saved?tab=roles'],
    [prefix + '/help', '/noah/learn?guide=help'],
    [prefix + '/outputs', '/noah/saved?tab=files'],
    ...NOAH_PAGES.map(([from, to]) => [prefix + '/' + from, '/noah/' + to]),
  ]),
  ['/add', '/noah/add'], ['/add/data', '/noah/add/data'],
  ['/guide', '/rockstaros/guide'],
  ['/amc', '/os/eve?mode=tools&view=work'], ['/zema/amc', '/os/eve?mode=tools&view=work'],
  ['/zema/library', '/noah/saved?tab=roles'], ['/studio', '/noah/publish'],
  ['/zema/tools/:toolId', '/noah/tools/:toolId'],
  ['/noah/public', '/noah'], ['/noah/public/my', '/noah/my'],
  ['/noah/public/agents', '/noah?tab=catalog'],
  ['/noah/public/agents/:id', '/noah/agents/:id'],
];
/** Exact segment matches: unknown pages remain 404; values never become redirect origins. */
export function noahPageRedirect(pathname) {
  const path = pathname.replace(/\/$/, '');
  for (const [from, to] of NOAH_REDIRECTS) {
    const names = [];
    const pattern = from.replaceAll('.', '\\.').replace(/:([a-zA-Z]+)/g, (_, name) => { names.push(name); return '([^/]+)'; });
    const match = path.match(new RegExp('^' + pattern + '$'));
    if (!match) continue;
    return to.replace(/:([a-zA-Z]+)/g, (_, name) => match[names.indexOf(name) + 1]);
  }
  return null;
}
export function noahRedirectURL(source, destination) {
  const target = new URL(destination, source);
  // Keep shared selections, repeated filters and fragments. Fixed destinations
  // control only their own keys (e.g. the work view replacing retired AMC).
  const fixed = new URLSearchParams(target.search);
  target.search = source.search;
  for (const key of new Set(fixed.keys())) {
    target.searchParams.delete(key);
    for (const value of fixed.getAll(key)) target.searchParams.append(key, value);
  }
  if (source.pathname.replace(/\/$/, '') === '/noah/discover/agent') {
    // Only a single non-empty original ID selects a detail. A query supplied by a
    // third party must not switch to a different project or a different panel.
    const ids = source.searchParams.getAll('id');
    for (const key of ['id', 'project', 'helper', 'package', 'model', 'pack', 'revenueAgent', 'tab']) target.searchParams.delete(key);
    if (ids.length === 1 && ids[0].trim()) target.searchParams.set('project', ids[0]);
  }
  if(!target.hash) target.hash = source.hash;
  return target;
}
