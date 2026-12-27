// 送っていくカード（スマホの全画面の 1 枚と、ふつうの 1 枚）が、「届くもの」の文の長さで、画面の幅より広がらない事（R-noah-detail-04・W-noah-detail-7）。
// 短い文だけで測ると、はみ出しを見逃す。だから、長い文（30 字・100 字・220 字）で、360・390・430・1280 px の画面を測る。
// 本物の React の部品と、本物の CSS を、Chrome の中の「その幅の画面」に置いて測る。通信はしない。Chrome が無い所では、測る試験だけを飛ばす。
import assert from 'node:assert/strict';
import { spawn } from 'node:child_process';
import { existsSync, readFileSync } from 'node:fs';
import { mkdtemp, rm, writeFile } from 'node:fs/promises';
import { createRequire } from 'node:module';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import test from 'node:test';
import { runInThisContext } from 'node:vm';
import { build } from 'esbuild';

const root = new URL('..', import.meta.url).pathname;
const read = (file) => readFileSync(join(root, file), 'utf8');
const chrome = process.env.ROCK_TEST_CHROME || ['/Applications/Google Chrome.app/Contents/MacOS/Google Chrome', '/usr/bin/google-chrome', '/usr/bin/chromium'].find(existsSync);
const WIDTHS = [360, 390, 430, 1280], HEIGHT = 844;
/** 「届くもの」の字の数。20 は、直す前から収まっていた長さ。30 はピンの上限。220 は用途の例の上限。 */
const LENGTHS = [20, 30, 100, 220];
/** 全画面の 1 枚の、広い画面での幅（components/noah-swipe-card.module.css の max-width）。ふつうの 1 枚は 420 px まで。 */
const FILL_MAX = 520, PLAIN_MAX = 420;

/** 画面の部品を、本物の React で HTML の文字にし、使った CSS と一緒に返す。 */
async function rendered() {
  const entry = `
    import { renderToStaticMarkup } from 'react-dom/server';
    import NoahDeck from './components/noah-deck';
    import NoahSwipeCard from './components/noah-swipe-card';
    import wish from './components/noah-wish.module.css';
    const card = (get) => ({ id: 'io.example/market-agent', name: 'Market Agent', summary: 'Looks up train timetables and returns the next departures.', provider: 'io.example', host: 'agent.example.com',
      users: 3, oneTap: true, topic: 'work', shape: 0, savedIn: [], pin: { title: 'Market Agent', give: '駅の名前', get, scene: 'sort' } });
    const one = (get, fill) => <NoahSwipeCard fill={fill} card={card(get)} href="#" ownerScope="owner-v1:test" onNext={() => {}} />;
    // 全画面の 1 枚は、ホーム（components/noah-pin-home.tsx）と同じ入れ子に置く。
    export const deck = (get) => renderToStaticMarkup(<NoahDeck top={null} shortTop pages={[{ key: 'a', label: 'a', render: () => <div className={wish.cardPage}>{one(get, true)}</div> }]} />);
    export const plain = (get) => renderToStaticMarkup(one(get, false));`;
  const { outputFiles } = await build({ stdin: { contents: entry, resolveDir: root, loader: 'tsx' }, outdir: 'out', bundle: true, write: false, platform: 'node', format: 'cjs', jsx: 'automatic', logLevel: 'silent',
    external: ['/brand/*', '/noah/*'],
    define: { 'process.env.NODE_ENV': '"production"' }, loader: { '.module.css': 'local-css' }, plugins: [{ name: 'aliases', setup(builder) {
      // 日本語のほかの言葉の表は、build の時に作る物で、ここでは読まない。
      builder.onResolve({ filter: /\/generated\/noah-locale-/ }, (args) => ({ path: args.path, external: true }));
      builder.onResolve({ filter: /^@\// }, (args) => builder.resolve(`./${args.path.slice(2)}`, { resolveDir: root, kind: args.kind }));
      builder.onResolve({ filter: /^next\// }, (args) => ({ path: args.path, namespace: 'next' }));
      builder.onLoad({ filter: /.*/, namespace: 'next' }, ({ path }) => ({ loader: 'js', contents: path === 'next/navigation'
        ? 'export const usePathname = () => "/noah", useSearchParams = () => new URLSearchParams(), useRouter = () => ({});' : `export default ${path === 'next/image' ? '"img"' : '"a"'};` }));
    } }] });
  const unit = { exports: {} };
  runInThisContext(`(function (module, exports, require) {${outputFiles.find((file) => file.path.endsWith('.js')).text}\n})`)(unit, unit.exports, createRequire(import.meta.url));
  // 頁の全体の CSS（app/layout.tsx と同じ並び）の後に、部品の CSS。@import（外の仕組みの読み込み）は、読めないので外す。
  const shared = [...read('app/layout.tsx').matchAll(/^import '\.\/([^']+\.css)';/gmu)].map(([, file]) => read(`app/${file}`).replace(/@import[^;]+;/gu, ''));
  assert.ok(shared.length >= 5, '頁の全体の CSS');
  return { ...unit.exports, css: [...shared, outputFiles.find((file) => file.path.endsWith('.css')).text].join('\n') };
}

/** 測る式。親の頁の中で動く。1 つの画面（iframe）につき、部品の場所を返す。 */
function measureAll() {
  const out = [...document.querySelectorAll('iframe')].map((frame) => {
    const doc = frame.contentDocument, card = doc.querySelector('[data-noah-swipe-card]'), box = (node) => { const r = node.getBoundingClientRect(); return { left: r.left, right: r.right, width: r.width, height: r.height }; };
    const connect = [...card.querySelectorAll('button')].at(-1), lines = [...card.querySelectorAll('[data-noah-delivery] dd')], stage = card.querySelector('[class*="stage"]');
    const scroller = doc.querySelector('[data-noah-deck]') ?? doc.documentElement;
    return { name: frame.title, screen: frame.contentWindow.innerWidth, scroll: scroller.scrollWidth, card: box(card), connect: { text: connect.textContent, ...box(connect) }, picture: box(card.querySelector('a')), stage: stage && box(stage),
      lines: lines.map((line) => ({ ...box(line), cut: line.scrollWidth > line.clientWidth, overflow: frame.contentWindow.getComputedStyle(line).textOverflow, lineHeight: parseFloat(frame.contentWindow.getComputedStyle(line).lineHeight) })) };
  });
  const pre = document.createElement('pre'); pre.id = 'measured'; pre.textContent = JSON.stringify(out); document.body.replaceChildren(pre);
}

function dumpDom(profile, page) {
  return new Promise((resolve, reject) => {
    // 開くのは、この試験が書いた手元の頁だけ。root で動く所（容器の中）では、Chrome の決まりで sandbox を外す。
    const child = spawn(chrome, ['--headless=new', '--disable-gpu', '--no-first-run', '--disable-background-networking', '--host-resolver-rules=MAP * ~NOTFOUND', ...(process.getuid?.() === 0 ? ['--no-sandbox'] : []),
      `--user-data-dir=${profile}`, '--window-size=1400,1000', '--virtual-time-budget=5000', '--dump-dom', `file://${page}`], { stdio: ['ignore', 'pipe', 'ignore'] });
    let text = '';
    child.stdout.setEncoding('utf8').on('data', (part) => { text += part; });
    const timer = setTimeout(() => child.kill('SIGKILL'), 90_000);
    child.once('error', (error) => { clearTimeout(timer); reject(error); });
    child.once('close', () => { clearTimeout(timer); resolve(text); });
  });
}

void test('the narrow delivery lines never set the width of what holds them, also in a browser that does not know contain', () => {
  const css = read('components/noah-detail-top.module.css');
  const rules = [...css.matchAll(/\.deliveryCompact \{([^}]*)\}/gu)].map(([, body]) => body).join(' ');
  for (const rule of ['contain: inline-size', 'min-width: 0', 'max-width: 100%', 'overflow: hidden']) assert.ok(rules.includes(rule), rule);
  assert.match(css, /\.deliveryCompact dd \{[^}]*min-width: 0;[^}]*overflow: hidden;[^}]*text-overflow: ellipsis;[^}]*white-space: nowrap;/u);
});

void test('with a long "what arrives" text the swipe card stays as wide as the screen, and the connect button stays inside it', { skip: !chrome && 'Chrome がありません' }, async (t) => {
  const dir = await mkdtemp(join(tmpdir(), 'noah-swipe-width-'));
  t.after(() => rm(dir, { recursive: true, force: true, maxRetries: 10, retryDelay: 200 }));
  const { css, deck, plain } = await rendered();
  const cases = [['deck', deck], ['plain', plain]].flatMap(([kind, draw]) => WIDTHS.flatMap((width) => LENGTHS.map((length) => ({ kind, width, length, html: draw('あ'.repeat(length)) }))));
  const attribute = (text) => text.replace(/&/gu, '&amp;').replace(/"/gu, '&quot;');
  await writeFile(join(dir, 'page.css'), css);
  await writeFile(join(dir, 'page.html'), `<!doctype html><meta charset="utf-8"><body>${cases.map(({ kind, width, length, html }) =>
    `<iframe title="${kind}-${width}-${length}" style="border:0;width:${width}px;height:${HEIGHT}px" srcdoc="${attribute(`<!doctype html><html lang="ja"><meta charset="utf-8"><style>${css}</style><body style="margin:0">${html}`)}"></iframe>`).join('')
  }<script>addEventListener('load', ${measureAll.toString()});</script>`);
  let measured;
  // Chrome が混んでいて何も書かずに終わった時だけ、もう一度開く（測れた数字が合わない時は、開き直さない）。
  for (let attempt = 0; attempt < 3 && !measured; attempt++) measured = /<pre id="measured">([^<]*)<\/pre>/u.exec(await dumpDom(join(dir, `profile-${attempt}`), join(dir, 'page.html')))?.[1];
  assert.ok(measured, 'Chrome で測れませんでした');
  const rows = JSON.parse(measured.replace(/&quot;/gu, '"').replace(/&amp;/gu, '&'));
  assert.equal(rows.length, cases.length);
  for (const [index, row] of rows.entries()) {
    const { kind, width, length } = cases[index], label = `${kind} ${width}px ${length}字: ${JSON.stringify(row)}`;
    if (process.env.NOAH_TEST_REPORT) console.log(kind, width, length, 'card', row.card.width, 'connect', row.connect.right, 'picture', row.picture.right, 'stage', row.stage?.right, 'scroll', row.scroll);
    assert.equal(row.name, `${kind}-${width}-${length}`);
    assert.equal(row.screen, width, label);
    assert.ok(row.scroll <= width, `横に送れない: ${label}`);
    // カードの幅は、文の長さで変わらない（全画面の 1 枚は、画面の幅と同じ）。
    assert.equal(Math.round(row.card.width), Math.min(width, kind === 'deck' ? FILL_MAX : PLAIN_MAX), label);
    assert.ok(row.card.left >= 0 && row.card.right <= width, label);
    // 押す所・絵・係の顔の舞台が、画面の中にある。押す所は 44 px 以上。
    assert.equal(row.connect.text, '接続', label);
    for (const part of [row.connect, row.picture, ...(kind === 'deck' ? [row.stage] : [])]) assert.ok(part.width > 0 && part.left >= row.card.left && part.right <= row.card.right, label);
    assert.ok(row.connect.height >= 44, label);
    // 「届くもの」「受け取る場所」は 1 行ずつ。入りきらない文は「…」で切る。
    assert.equal(row.lines.length, 2, label);
    for (const line of row.lines) assert.ok(line.height <= line.lineHeight + 1 && line.right <= row.card.right && line.overflow === 'ellipsis', label);
    if (length >= 100) assert.equal(row.lines[0].cut, true, label);
  }
});
