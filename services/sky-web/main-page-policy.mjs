// Public document boundary for the Noah/Eve site. APIs, assets, stored work and
// other hardware/campus hosts have their own routing and authorization.
// Eve の相談欄を開いた文書だけが、マイクの許可を本人に求められる。
export const EVE_VOICE_PATHS = ['/noah/engineering', '/capricorn'];
// These query variants replace the chat with another screen.
export const EVE_VOICE_EXCLUSIONS = [{ key: 'personal' }, { key: 'mii', value: '1' }, { key: 'mode', value: 'device' }];
// The framework normalizes hosts to hostnames before matching its header rules.
export const EVE_VOICE_HOST = '(avoado\\.si|sky-marketplace\\.noellesugar1\\.chatgpt\\.site|localhost|127\\.0\\.0\\.1|\\[::1\\])';
const eveVoiceHost = new RegExp(`^${EVE_VOICE_HOST}$`);

export function eveVoicePermissions(baseline) {
  return baseline.replace('microphone=()', 'microphone=(self)');
}

export function isEveVoiceDocument(url, response) {
  return response.status === 200 && !response.headers.has('content-disposition') &&
    response.headers.get('content-type')?.split(';')[0].trim().toLowerCase() === 'text/html' &&
    eveVoiceHost.test(url.hostname) && EVE_VOICE_PATHS.includes(url.pathname.replace(/\/$/, '')) &&
    !EVE_VOICE_EXCLUSIONS.some(({ key, value }) => value ? url.searchParams.getAll(key).includes(value) : url.searchParams.has(key));
}

export const NOAH_PUBLIC_GUIDE_PATHS = [
  '/noah/guides/eve-workshop',
  '/noah/guides/claude-mcp',
  '/noah/guides/agent-gif',
  '/noah/guides/how-to-use-noah',
];

export const NOAH_PUBLIC_COMMUNITY_PATHS = [
  '/noah/community', '/noah/community/feed', '/noah/community/projects',
  '/noah/community/shots', '/noah/community/creators', '/noah/community/rooms',
  '/noah/community/blogs', '/noah/community/originals',
];

export const NOAH_PUBLIC_EDITORIAL_PATHS = [
  '/noah/learn',
  ...NOAH_PUBLIC_COMMUNITY_PATHS,
  '/noah/blog', '/noah/blog/creatorstories', '/noah/contests',
  ...NOAH_PUBLIC_GUIDE_PATHS,
];

// Published editorial records are repeated here so the edge-generated sitemap
// remains complete without importing application data into the routing worker.
// tests/noah-public-editorial-routes.test.mjs keeps this list in sync with the
// published projection; draft and withdrawn records must never be added.
export const NOAH_PUBLIC_ARTICLE_PATHS = [
  '/noah/blog/first-agent-from-a-problem',
  '/noah/blog/read-connection-permissions',
  '/noah/blog/what-ready-to-connect-means',
  '/noah/blog/compare-three-agent-states',
  '/noah/blog/results-stay-with-the-same-owner',
];

export const NOAH_PUBLIC_STATS_PATH = '/noah/review/stats';

export const MAIN_PAGE_PATHS = [
  '/', '/princeton', '/noah', '/noah/activity', '/noah/saved',
  '/noah/profile', '/noah/preferences', '/noah/help', '/noah/terms', '/noah/terms/compute-sharing', '/noah/usage',
  '/noah/manage/work', '/noah/manage/store', '/noah/manage/cloud', '/noah/manage/connections', '/noah/manage/share',
  '/noah/engineering', '/noah/engineering/combinations', '/noah/combinations',
  '/noah/cards', '/noah/agents/new', '/noah/agents/verified', '/noah/discover/agent', '/noah/ready/agent',
  '/noah/registration', '/noah/registration/browser', '/noah/publisher',
  '/noah/publish', '/noah/register', '/noah/developers',
  '/noah/devices', '/noah/models', '/noah/network', '/noah/shared-compute', '/noah/shared-compute/embed', '/noah/free-cloud', '/noah/linux', '/noah/esim',
  '/noah/mac/connect', '/noah/purchases', '/noah/marketplace', '/noah/sell',
  '/noah/add', '/noah/add/data', '/noah/inbox', '/noah/outbox', '/noah/my/cloud-results',
  '/noah/revenue-pack', '/noah/first-earning', '/noah/pain', '/noah/deep', '/noah/clips',
  '/noah/sns', '/noah/engineering/table', '/noah/league', '/noah/market',
  ...NOAH_PUBLIC_EDITORIAL_PATHS,
  '/noah/review', '/noah/review/intake', '/noah/review/business',
  NOAH_PUBLIC_STATS_PATH, '/noah/review/stats/internal',
  '/noah/review/teikibin', '/noah/review/pins', '/noah/review/fund', '/noah/review/support',
  '/os/eve/combinations', '/account/import/pro',
  '/settings',
  '/signin-with-chatgpt',
];

export const RETIRED_MAIN_PAGE_ROOTS = [
  '/campus', '/fitness', '/fund', '/csv', '/income', '/market', '/wallet',
  '/rocket-star', '/crowdfunding', '/preorder', '/zema/compose',
  '/sky/campus', '/os/sky/campus',
  '/noah/billing', '/noah/compute-grid', '/noah/citations',
  '/noah/visual-scribe', '/noah/add/zoom', '/noah/resale', '/noah/teikibin',
];

export const MAIN_DISCOVERY_PATHS = [
  '/', '/princeton', '/noah', '/noah/help', '/noah/engineering',
  '/noah/learn', '/noah/community', '/noah/blog', '/noah/contests', ...NOAH_PUBLIC_GUIDE_PATHS,
  ...NOAH_PUBLIC_ARTICLE_PATHS,
];

export const RETIRED_MAIN_EXACT_PATHS = [
  '/privacy', '/rockstaros/guide', '/settings/system',
  '/legal', '/connect/service', '/connect/done',
  '/connect', '/account', '/noah/account', '/noah/account/login',
  '/noah/guides/cowagent-mac', '/noah/goals/health', '/noah/coconala/agent',
  '/noah/my', '/os/eve/remix', '/os/eve',
];

const retiredExact = new Set(RETIRED_MAIN_EXACT_PATHS);
const exact = new Set(MAIN_PAGE_PATHS);
const below = (path, root) => path === root || path.startsWith(root + '/');
const dynamic = /^\/noah\/(?:agents|boards|code|combinations|feedback|invites|library|releases|tasks|tools)\/[^/]+$/;
// The page itself resolves the public record and calls notFound for an unknown,
// private, scheduled or withdrawn slug. The edge only opens the three explicit
// document namespaces and rejects extra segments or unsafe slug shapes.
const publicRoom = /^\/noah\/community\/rooms\/[a-f0-9]{8}-[a-f0-9]{4}-4[a-f0-9]{3}-[89ab][a-f0-9]{3}-[a-f0-9]{12}$/;
const publicEditorialRecord = /^\/noah\/(?:blog|contests)\/[a-z0-9](?:[a-z0-9-]{0,98}[a-z0-9])?$/;

export function normalizedMainPath(path) {
  try { return decodeURIComponent(path).replace(/\/+$/, '') || '/'; }
  catch { return null; }
}

// Call with the resolved legacy destination, so an old alias cannot expose a
// retired screen. Keep exact segment boundaries (e.g. /fitness is not /fitness2).
export function mainPageStatus(pathname) {
  const path = normalizedMainPath(pathname);
  if (!path) return 404;
  if (['/eye','/eye/preview','/eye/operations'].includes(path)) return 200;
  const handlePath = /^\/u\/([^/]+)$/.exec(path);
  const publicHandle = handlePath && /^[a-z][a-z0-9_]{2,29}$/i.test(handlePath[1].trim());
  if (retiredExact.has(path) || RETIRED_MAIN_PAGE_ROOTS.some(root => below(path, root))) return 410;
  if (exact.has(path) || dynamic.test(path) || publicRoom.test(path) || publicEditorialRecord.test(path) || /^\/(?:noah\/engineering|os\/eve)\/combinations\/[^/]+$/.test(path) ||
      /^\/noah\/u\/[a-f0-9]{8}(?:-[a-f0-9]{4}){3}-[a-f0-9]{12}$/.test(path) ||
      /^\/noah\/sns\/events\/[a-f0-9]{8}(?:-[a-f0-9]{4}){3}-[a-f0-9]{12}$/.test(path) ||
      publicHandle) return 200;
  // Device claim callbacks and existing installation/deep-link handoffs.
  if (below(path, '/connect') || path === '/install') return 200;
  // 小さな道具の入口（売り場を通さないページ）。中身は lib/noah-tool-site.ts が決める。無い場所はそこで 404 になる。
  if (below(path, '/tools')) return 200;
  // These are not documents governed by this policy. Preserve all existing
  // authorization, streaming, callbacks, static assets and other products.
  if (below(path, '/api') || below(path, '/_next') || below(path, '/.well-known') ||
      path.startsWith('/MATOU') || ['/pro', '/mini', '/create', '/avocado-mini'].includes(path) ||
      path === '/offline.html' || /\.(?:js|mjs|css|map|json|xml|txt|vtt|webmanifest|wasm|png|jpg|jpeg|gif|svg|webp|avif|ico|woff2?|ttf|otf|mp4|webm|mp3|wav|pdf|zip|sha256)$/.test(path)) return null;
  return 404;
}

const unavailablePage = (status) => {
  const gone = status === 410;
  const title = gone ? 'このページの公開は終了しました。' : 'ページが見つかりません。';
  const lead = gone
    ? 'ここにあった画面は、今は使えません。Noahのホームから、Agentを探せます。'
    : '住所が変わったか、打ち間違いかもしれません。Noahのホームから、Agentを探せます。';
  // 自分だけで表示できる 1 枚。外の script・font・画像の読み込みに頼らない（ロゴだけ同じ origin）。
  return `<!doctype html>
<html lang="ja">
<head>
<meta charset="utf-8">
<meta name="viewport" content="width=device-width, initial-scale=1">
<meta name="robots" content="noindex">
<meta name="theme-color" content="#080808">
<title>${title} — Noah</title>
<style>
:root{color-scheme:dark}
*{box-sizing:border-box}
body{margin:0;min-height:100dvh;display:grid;place-items:center;padding:24px;background:#080808;color:#f4f4f5;font:16px/1.7 -apple-system,BlinkMacSystemFont,"Hiragino Kaku Gothic ProN","Noto Sans JP",sans-serif}
main{width:min(100%,440px);text-align:center}
a.mark{display:inline-block;line-height:0}
img{width:56px;height:56px}
p.code{margin:20px 0 4px;font-size:13px;letter-spacing:.12em;color:#a1a1aa}
h1{margin:0 0 12px;font-size:24px;line-height:1.4;text-wrap:balance;word-break:auto-phrase}
p{margin:0 0 24px;color:#d4d4d8}
form{display:flex;gap:8px;margin:0 0 12px}
input{flex:1;min-width:0;min-height:48px;padding:0 16px;border:1px solid #3f3f46;border-radius:12px;background:#18181b;color:inherit;font:inherit}
button,a.home{display:inline-flex;align-items:center;justify-content:center;min-height:48px;padding:0 20px;border-radius:12px;font:inherit;font-weight:700;text-decoration:none;cursor:pointer}
button{border:1px solid #3f3f46;background:#18181b;color:inherit}
a.home{width:100%;border:0;background:#a8480d;color:#fff}
:focus-visible{outline:3px solid #f4f4f5;outline-offset:2px}
</style>
</head>
<body>
<main>
<a class="mark" href="/noah" aria-label="Noah"><img src="/brand/noah-icon-v2.png" alt="" width="56" height="56"></a>
<p class="code">${status}</p>
<h1>${title}</h1>
<p>${lead}</p>
<form action="/noah" method="get" role="search"><input type="search" name="q" maxlength="200" aria-label="Agentを探す" placeholder="Agentを探す"><button type="submit">探す</button></form>
<a class="home" href="/noah">Noahのホームへ</a>
</main>
</body>
</html>
`;
};

export function mainPageUnavailable(status, method = 'GET') {
  return new Response(method === 'HEAD' ? null : unavailablePage(status), {
    status,
    headers: { 'content-type': 'text/html; charset=utf-8', 'cache-control': 'no-store', 'x-robots-tag': 'noindex' },
  });
}
