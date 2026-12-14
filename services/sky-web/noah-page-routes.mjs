// UI routes only. API identifiers, authentication and persisted records stay unchanged.
export const NOAH_PAGES = [
  ['marketplace', 'marketplace', 'マーケットプレイス'],
  ['purchases', 'purchases', '購入履歴'], ['sell', 'sell', '販売管理'],
  ['publish', 'publish', 'コード・SDKを公開'], ['register', 'register', 'Toolの掲載申請'],
  ['devices', 'devices', '端末・実行先'], ['network', 'network', '接続の管理'],
  ['free-cloud', 'free-cloud', 'クラウドの設定'],
  ['linux', 'linux', 'Linuxの設定'], ['compute-grid', 'compute-grid', '計算資源'],
  ['esim', 'esim', '回線'], ['help', 'help', '使い方・制限'],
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
  ['/pisces', '/noah/help'],
];

// Eye（共通の管理者画面）の入口。中身は Noah のホームと同じ頁（docs/services/noah-eye.md）。
// 星座の短い住所（NOAH_SHORT_PAGES）とは別に置く。印の付け外しは components/eye-gate.tsx がする。
export const NOAH_EYE_PAGE = ['/eye', '/noah'];
// 2026-12-14（作業票 304）: Eye は自分の住所の中だけ。/eye/<普通の住所> が、その頁の管理者画面（例 /eye/noah/ready/agent?id=…）。
// 普通の住所（/noah・/noah/…・星座の短い住所）には、何が保存されていても Eye は出ない。
// 書き換えは、Noah の頁（/noah と /noah/…）と星座の短い住所だけ。ほかの住所は /eye/ の下に作らない（404 のまま）。
export const NOAH_EYE_INNER_PAGES = [
  ...NOAH_SHORT_PAGES.map(([source, destination]) => ['/eye' + source, destination]),
  ['/eye/noah', '/noah'],
  ['/eye/noah/:path*', '/noah/:path*'],
];

export function noahShortPageDestination(pathname) {
  const path = pathname.replace(/\/$/, '');
  if (path === NOAH_EYE_PAGE[0]) return NOAH_EYE_PAGE[1];
  if (path.startsWith(NOAH_EYE_PAGE[0] + '/')) {
    const inner = path.slice(NOAH_EYE_PAGE[0].length);
    if (inner === '/noah' || inner.startsWith('/noah/')) return inner;
    return NOAH_SHORT_PAGES.find(([source]) => source === inner)?.[1] ?? null;
  }
  return NOAH_SHORT_PAGES.find(([source]) => source === path)?.[1] ?? null;
}

export const NOAH_REDIRECTS = [
  ['/noah/profile', NOAH_PROFILE_PATH],
  ['/cancer', '/noah/engineering?step=connect#engineering-work'],
  ['/noah/explore', NOAH_DISCOVER_HREF],
  ['/noah/coconala', '/noah'],
  ['/noah/public/explore', NOAH_DISCOVER_HREF],
  ...['/sky', '/os/sky'].flatMap(prefix => [
    [prefix, '/noah'], [prefix + '/agents', '/noah/saved?tab=roles'],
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
    const pattern = from.replace(/:([a-zA-Z]+)/g, (_, name) => { names.push(name); return '([^/]+)'; });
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
  if(!target.hash) target.hash = source.hash;
  return target;
}
