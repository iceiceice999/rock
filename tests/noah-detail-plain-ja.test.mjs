// 詳細を人の言葉に（仕様書 251 の 3 章。components/noah-detail-plain.tsx・noah-ready-detail.tsx・noah-detail-template.tsx・noah-discovery-detail.tsx）。
// 作り方は tests/noah-detail-plain.test.mjs と同じ（本物の頁を、試験の台で描く）。
import test from 'node:test';
import assert from 'node:assert/strict';
import { renderNoahExplanationFixture } from './fixtures/noah/explanation-markup.mjs';
import { screen } from './fixtures/noah/screen.mjs';
import { noahAgentToolListExplanation } from '../lib/noah-agent-explanation.ts';
import * as engineeringEve from '../lib/noah-engineering-eve.ts';
import * as ownerIntent from '../lib/owner-intent.ts';
import * as askView from '../lib/noah-ask-view.ts';
import * as botNotice from '../lib/noah-bot-notice.ts';
import * as formLib from '../lib/noah-form.ts';
import * as readyView from '../lib/noah-ready-view.ts';
import * as surface from '../lib/noah-surface.ts';
import { mcpServer, tool } from './fixtures/noah/mcp-server.mjs';
import { world, familyId, hostOf, rpcs } from './fixtures/noah/connect-world.mjs';

// &amp; は最後に戻す（先に戻すと「&amp;quot;」が 2 回戻る。CodeQL の指摘）。
const text = (html) => html.replace(/<[^>]+>/g, ' ').replace(/&quot;/g, '"').replace(/&#x27;|&#39;/g, "'").replace(/&amp;/g, '&').replace(/\s+/g, ' ');
const between = (body, from, to) => body.slice(body.indexOf(from), body.indexOf(to, body.indexOf(from)));
const count = (body, needle) => body.split(needle).length - 1;

const example = { input: { query: 'やさしい手書き風' }, inputText: 'やさしい手書き風', expect: 'serif|font', expectWords: ['serif', 'font'], ranAt: '2026-12-04', evidence: 'フォントごとの頁の URL が付く' };
// 道具の一覧だけの説明（今の掲載中の Agent の多くと同じ形）に、説明の元が足す物を載せる。
const tools = [
  { name: 'search_fonts', summary: 'Search fonts by mood.', inputs: [{ field: 'query', type: 'string', required: true }, { field: 'limit', type: 'integer', required: false }] },
  { name: 'get_font', summary: 'Get one font.', inputs: [{ field: 'font_id', type: 'string', required: true }] },
];
const explanation = (() => {
  const base = noahAgentToolListExplanation([], tools);
  return { ...base, steps: base.steps.map((step) => step.label === 'search_fonts'
    ? { ...step, labelJa: 'フォントを探す', plainJa: '雰囲気や使い道を言うと、合うフォントを出します。', inputsJa: { query: '探したい雰囲気（例: やさしい手書き風）', limit: '件数' }, example }
    : step.label === 'get_font' ? { ...step, inputsJa: { font_id: 'font id' } } : step) };
})();

void test('日本語: 人の言葉がある道具は、見出しが名前（元の名前は title）、文が 1 行、要る情報が人の言葉。「説明は Noah が書き直しました」', async () => {
  const html = await renderNoahExplanationFixture('single', { explanation });
  const body = text(html);
  const uses = between(body, 'こんな事を頼めます', '使い方');
  assert.match(html, /<h3 title="search fonts">フォントを探す<\/h3>/);
  assert.match(uses, /フォントを探す 雰囲気や使い道を言うと、合うフォントを出します。 要る情報: 探したい雰囲気（例: やさしい手書き風）（ほかに任意 1 個）/);
  // 人の言葉が無い道具は、今のまま（読める形の道具の名前）。
  assert.match(html, /<h3>get font<\/h3>/);
  assert.match(uses, /get font Get one font\. 要る情報: font id/);
  assert.match(uses, /説明は Noah が書き直しました。提供者が書いた元の文は、下の「操作の流れと道具」にあります。/);
  assert.doesNotMatch(uses, /説明は自動翻訳です/);
  // 提供者の元の文は、下の工程に、そのまま出る。
  assert.ok(body.lastIndexOf('Search fonts by mood.') > body.indexOf('使い方'));
});

void test('日本語: 「頼むとこう返る」は、運営が確かめた入力と、成果にあった語だけ。つながる前は「この例で試す」を出さない', async () => {
  const body = text(await renderNoahExplanationFixture('single', { explanation }));
  const uses = between(body, 'こんな事を頼めます', '使い方');
  assert.match(uses, /頼むとこう返る 入れた物: やさしい手書き風 返った物: 成果に「serif」か「font」がありました。 フォントごとの頁の URL が付く。 運営が 2026-12-04 に本番で 1 回動かして確かめた例です。 接続すると、この例で試せます。/);
  assert.doesNotMatch(uses, /この例で試す/);
  assert.equal(count(uses, '頼むとこう返る'), 1, '見本は、表にある道具だけ');
});

void test('使い方の 3 段は、番号（1・2・3）の札。札は読み上げない', async () => {
  const html = await renderNoahExplanationFixture('single', { explanation });
  const how = html.slice(html.indexOf('使い方'), html.indexOf('</ol>', html.indexOf('使い方')));
  const labels = [...how.matchAll(/<span class="flowLabel stepNumber" aria-hidden="true">(\d)<\/span>/g)].map((match) => match[1]);
  assert.deepEqual(labels, ['1', '2', '3']);
  assert.doesNotMatch(text(how), /入力|操作|出力/);
});

void test('同じ一覧は 1 回だけ: 「こんな用途に使えます」を出さない。下の「開発者向けの定義」は、最初は閉じている', async () => {
  const html = await renderNoahExplanationFixture('single', { explanation });
  const body = text(html);
  assert.doesNotMatch(body, /こんな用途に使えます/);
  assert.equal(count(body, 'フォントを探す'), 1);
  const definitions = /<details[^>]*id="noah-detail-definitions"[^>]*>/.exec(html)?.[0];
  assert.ok(definitions, '開発者向けの定義');
  assert.doesNotMatch(definitions, /\sopen/);
  assert.match(html, /<details[^>]*id="noah-detail-definitions"[^>]*><summary>開発者向けの定義<\/summary>/);
  // 道具の定義（受け取る項目）と工程の図は、その中にある。
  assert.ok(html.indexOf('この Agent でできる事') > html.indexOf('id="noah-detail-definitions"'));
});

void test('道具の工程が無く、上に一覧が出ない Agent では、「開発者向けの定義」を開いておく', async () => {
  const connection = { consumes: [], produces: [], showMaterials: false, steps: [{ id: 'connect:open', kind: 'tap', label: '接続', after: [] }] };
  const html = await renderNoahExplanationFixture('single', { explanation: connection });
  assert.doesNotMatch(text(html), /こんな事を頼めます/);
  assert.match(/<details[^>]*id="noah-detail-definitions"[^>]*>/.exec(html)[0], /\sopen/);
});

void test('表紙: 動画も図解も作者の表紙も無い Agent は、大きな表紙を出さない。「渡す物 → 返る物」の箱を、名前と主操作のすぐ下に 1 回だけ', async () => {
  // 作業票 297: 下の並びの確かめは、作業票 276 の並びが残る「市場のページ」（?view=market）で行う（既定の詳細の並びは tests/noah-detail-top-ui.test.mjs）。
  const html = await renderNoahExplanationFixture('chain', { view: 'market' });
  const body = text(html);
  assert.doesNotMatch(html, /class="screen"/);
  assert.equal(count(body, '渡す物'), 1, '箱は 1 回だけ（下の説明には出さない）');
  assert.ok(body.indexOf('CSV の整理と確認') < body.indexOf('渡す物'), '名前の下');
  // task 276（本人 2026-12-13）: 掲載中の Agent は予測市場の並び。主操作と「押すと…」の 1 行は、一番下の「つなげる」の帯へ動いた。
  // 箱は、市場の部分の下・札の上（表紙の場所）に 1 回だけ出て、帯の 1 行より上にある。
  assert.ok(body.indexOf('トップホルダー') < body.indexOf('渡す物'), '市場の部分の下');
  assert.ok(body.indexOf('渡す物') < body.indexOf('道具 3 個'), '札の上');
  assert.ok(body.indexOf('渡す物') < body.lastIndexOf('押すと、すぐにつながります。'), '帯の 1 行の上');
  assert.ok(body.indexOf('渡す物') < body.indexOf('詳細'), '詳細の上');
});

void test('日本語以外の表示は、今のまま（人の言葉・書き直しの 1 行・成果の確かめ方を出さない）', async () => {
  const body = text(await renderNoahExplanationFixture('single', { explanation, locale: 'en' }));
  assert.doesNotMatch(body, /フォントを探す|Noah rewrote|フォントごとの頁/);
  assert.match(body, /search fonts Search fonts by mood\./);
  assert.match(body, /What you get back Input: やさしい手書き風 Result: the output contained “serif or font”\./);
});

const unavailableDetail = (locale = 'ja') => {
  const quiet = { default: () => null };
  const ui = screen({ locale, modules: {
    './noah-agent-feedback': quiet, './noah-art-motion': { useArtEntrance: () => undefined, NoahPinMotion: () => null },
  } });
  return ui.mount('components/noah-guided-detail.tsx', {
    id: 'project-0de568f451e2', name: 'open-receipt', provider: 'happydeveloper', summary: '領収書の管理。', facts: ['提供元の接続条件を確認'],
    unavailable: { sourceHref: 'https://github.com/happydeveloper/open-receipt', eveHref: engineeringEve.engineeringEveHref('create', locale) },
    intro: 'intro-text',
  });
};

void test('Noah の中で頼めない Agent: 名前のすぐ下にそう書く。主操作は「配布元を開く」「Eve で似た物を作る」、今の主操作はその後ろ', () => {
  const page = unavailableDetail();
  const body = page.text();
  const name = body.indexOf('open-receipt'), notice = body.indexOf('Noah の中では、まだ頼めません。配布元で使えます。');
  assert.ok(name >= 0 && notice > name && notice < body.indexOf('詳細'), body);
  const links = page.find('a').map((node) => [page.text(node), node.props.href, node.props.target ?? null]);
  assert.deepEqual(links.filter(([label]) => ['配布元を開く', 'Eve で似た物を作る'].includes(label)), [
    ['配布元を開く', 'https://github.com/happydeveloper/open-receipt', '_blank'],
    ['Eve で似た物を作る', '/noah/engineering?step=create&lang=ja#eve-compose', null],
  ]);
  // Agent の名前や説明を、Eve の URL に載せない。
  assert.doesNotMatch(links.find(([label]) => label === 'Eve で似た物を作る')[1], /open-receipt|領収書|happydeveloper/);
  assert.ok(body.indexOf('Eve で似た物を作る') < body.indexOf('利用条件を見る'), '今の主操作は、2 つの後ろ');
});

void test('外で見つかった Agent の詳細（公開ソースの候補）: 名前のすぐ下に「Noah の中では、まだ頼めません。」。下の今の説明は残す', async () => {
  const quiet = { default: ({ children }) => children ?? null };
  const metadata = { name: 'open-receipt', summary: 'Receipts.', author: 'happydeveloper', provider: 'github', license: 'MIT', commit: null, language: 'TypeScript', sdk: null, url: 'https://github.com/happydeveloper/open-receipt' };
  const ui = screen({ locale: 'ja', fetch: async () => ({ body: { candidate: { id: 'c1', checkedAt: 0, currentRevision: 1, versions: [{ revision: 1, digest: 'd', observedAt: 0, metadata }] } } }),
    modules: { './workspace-shell': quiet, '@/lib/noah-engineering-eve': engineeringEve } });
  const page = ui.mount('components/noah-discovery-detail.tsx', { id: 'c1' });
  await page.flush();
  const body = page.text();
  const name = body.indexOf('open-receipt'), notice = body.indexOf('Noah の中では、まだ頼めません。配布元で使えます。');
  assert.ok(name >= 0 && notice > name && notice < body.indexOf('Receipts.'), body);
  assert.deepEqual(page.find('a', '配布元を開く').map((node) => node.props.href), ['https://github.com/happydeveloper/open-receipt']);
  assert.deepEqual(page.find('a', 'Eve で似た物を作る').map((node) => node.props.href), ['/noah/engineering?step=create&lang=ja#eve-compose']);
  assert.match(body, /この紹介情報だけでは、Agent本体かどうか/);
});

void test('配布元の URL が無い時は「配布元を開く」を出さない', () => {
  const quiet = { default: () => null };
  const ui = screen({ locale: 'ja', modules: { './noah-agent-feedback': quiet, './noah-art-motion': { useArtEntrance: () => undefined, NoahPinMotion: () => null } } });
  const page = ui.mount('components/noah-guided-detail.tsx', { id: 'x1', name: 'x', summary: 's', facts: [], unavailable: { sourceHref: null, eveHref: '/noah/engineering?step=create&lang=ja#eve-compose' } });
  assert.equal(page.find('a', '配布元を開く').length, 0);
  assert.equal(page.find('a', 'Eve で似た物を作る').length, 1);
});

// 「この例で試す」（3.2）: つないだ後に押すと、その道具を選び、入力欄に同じ値を入れる。押しただけでは送らない。

const MODULES = { '@/lib/owner-intent': ownerIntent, '@/lib/noah-ready-view': readyView, '@/lib/noah-ask-view': askView, '@/lib/noah-bot-notice': botNotice, '@/lib/noah-form': formLib, '@/lib/noah-surface': surface, 'next/image': { default: 'img' }, 'next/navigation': { usePathname: () => '/noah/ready' } };

void test('「この例で試す」: つないだ後だけ出る。押すと道具を選び、入力欄に見本の値を入れる。送らない', async (t) => {
  const string = { type: 'string' };
  const server = mcpServer({ tools: [
    tool('lookup', true, { description: 'Looks up a player.', inputSchema: { type: 'object', required: ['query'], properties: { query: string } } }),
    tool('stats', true, { description: 'Shows stats.', inputSchema: { type: 'object', required: ['season'], properties: { season: string } } }),
  ] });
  const w = await world(t, { [hostOf(1)]: server });
  const session = { user: 'owner-a' };
  const base = w.browser(session);
  // 説明の元が工程に載せる物（見本）を、詳細の応答に載せる（試験の世界の系列は、入力の表に無いため）。
  const steps = [
    { id: 'tool:0', kind: 'auto', label: 'lookup', after: [], note: 'Looks up a player.', flow: { inputs: ['query（文字）'] },
      example: { input: { query: 'player-42' }, inputText: 'player-42', expect: 'ban', expectWords: ['ban'], ranAt: '2026-12-04', evidence: null } },
    { id: 'tool:1', kind: 'auto', label: 'stats', after: [], note: 'Shows stats.', flow: { inputs: ['season（文字）'] } },
  ];
  const fetch = async (request) => {
    const reply = await base(request);
    if (request.url.startsWith('/api/noah/intake') && reply.status === 200) reply.body = { ...reply.body, explanation: { consumes: [], produces: [], ioSummary: false, steps } };
    return reply;
  };
  const ui = screen({ fetch, modules: MODULES, now: w.f.time() });
  const page = ui.mount('components/noah-ready-detail.tsx', { id: familyId(1) });
  await page.flush();
  assert.match(page.text(), /頼むとこう返る入れた物: player-42返った物: 成果に「ban」がありました。運営が 2026-12-04 に本番で 1 回動かして確かめた例です。接続すると、この例で試せます。/);
  assert.equal(page.find('button', 'この例で試す').length, 0, 'つながる前は出さない');
  await page.click('接続');
  const before = ui.calls.length;
  await page.click('この例で試す');
  await page.flush();
  const request = page.find('div').find((node) => node.props.id === 'noah-agent-request');
  const input = page.nodes(request).find((node) => ['input', 'textarea'].includes(node.type) && node.props.id?.endsWith('-query'));
  assert.equal(input?.props.value, 'player-42', '入力欄に見本の値');
  assert.equal(page.find('button').filter((node) => node.props['data-tool-name'] === 'lookup' && node.props['aria-pressed'] === true).length, 1, '道具が選ばれている');
  const sent = ui.calls.slice(before).filter((call) => call.method === 'POST');
  assert.deepEqual(sent, [], '押しただけでは送らない');
  assert.equal(rpcs(server).includes('tools/call'), false, '道具は呼ばない');
});
