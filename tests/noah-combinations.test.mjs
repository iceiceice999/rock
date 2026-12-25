import { test } from 'node:test';
import assert from 'node:assert/strict';
import { mkdtemp, rm } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import path from 'node:path';
import { build } from 'esbuild';
import { readFileSync } from 'node:fs';
import { Miniflare, convertV4MiniflareOptions } from 'miniflare';
import { screen } from './fixtures/noah/screen.mjs';
import { painDatabase } from './fixtures/noah/pain-db.mjs';
import { NOAH_LOCALES, noahTranslate } from '../lib/noah-i18n.ts';
import { NOAH_DATA_USES_EMPTY, NOAH_OPEN_CONSENT_VERSION, NOAH_OPEN_DATA_TERMS, noahDataUses, noahOpenDatasets, noahOpenPainTable } from '../lib/noah-open-data.ts';
import { createNoahOpenPainCache } from '../lib/noah-pain-ledger.ts';
import { loadNoahOpenPain, noahOpenPainView } from '../lib/noah-open-pain-view.ts';
import { noahPartCapability } from '../lib/noah-part-cards.ts';
import { NOAH_WISH_EVE_KEY } from '../lib/noah-wish-store.ts';
import * as engineeringEve from '../lib/noah-engineering-eve.ts';
import {
  validateCombinationConfig,
  combinationVerdict,
  publicCombination,
  emptyCombinationState,
  runCombinations,
  prepareCombination,
  applyCombinationObservation,
  combinationReport,
} from '../toolkits/noah-affiliate-agents/combination-core.mjs';
const now = Date.now(),
  at = new Date(now).toISOString();
const scheme = {
  id: 'sample-bank',
  title: '合成サービス',
  summary: '実案件ではない試験用サービス',
  category: 'finance',
  tool: {
    name: '公式ツール',
    serviceKeys: ['sample-bank'],
    available: true,
    useAllowed: true,
  },
  offer: {
    id: '1',
    productName: '合成口座',
    serviceKey: 'sample-bank',
    rewardYen: 12000,
    partnered: true,
    channels: ['owned_web'],
    event: 'account',
  },
  checkedAt: at,
  validUntil: new Date(now + 86400000).toISOString(),
  evidence: [
    {
      url: 'https://example.com/official',
      note: '公式の説明',
      checkedAt: at,
      public: true,
    },
    {
      url: 'https://example.com/private',
      note: 'PRIVATE-CONTRACT',
      checkedAt: at,
      public: false,
    },
  ],
  preparation: ['費用と必要事項を確認'],
  exclusions: ['重複申込は対象外'],
  siteId: '2',
  termsConsistent: true,
  mediaApproved: true,
  contentApproved: true,
  guideApproved: true,
  enabled: true,
  affiliateUrl: 'https://www.rentracks.jp/adx/r.html?idx=0.1.2.3.4&dna=5',
};
const config = { schema: 'noah-combinations/1', schemes: [scheme] };
const input = {
  schemeId: scheme.id,
  purpose: 'open',
  region: 'jp',
  adult: true,
  existingAccount: false,
  riskUnderstood: true,
};
const active = () => ({ ...emptyCombinationState(), enabled: true });
const prepare = (state = active(), c = config) =>
  prepareCombination(state, c, input, { now, uuid: 'a'.repeat(32) });
const capture = (status = 'pending', sha = 'a', time = now) => ({
  schema: 'noah-source-observation/1',
  stream: 'rentracks_orders',
  sourceUrl: 'https://manage.rentracks.jp/manage/detail_sales',
  offerId: '1',
  sha256: sha.repeat(64),
  observedAt: new Date(time).toISOString(),
  scope: { allSites: true, allStates: true },
  summary: { targetRows: 1 },
  rows: [
    {
      id: '123',
      offerId: '1',
      uix: 'nb.' + 'a'.repeat(32),
      status,
      rewardYen: 12000,
      sourceRef: 'rentracks.sha256.' + sha.repeat(64) + '.order.123',
    },
  ],
});
await test('独立した許可と鮮度がすべて揃う場合だけ正式紹介', () => {
  validateCombinationConfig(config);
  assert.equal(combinationVerdict(scheme, now).state, 'ready');
  for (const change of [
    { tool: { ...scheme.tool, serviceKeys: ['other-bank'] } },
    { tool: { ...scheme.tool, useAllowed: false } },
    { offer: { ...scheme.offer, partnered: false } },
    { offer: { ...scheme.offer, channels: ['email'] } },
    { mediaApproved: false },
    { contentApproved: false },
    { termsConsistent: false },
    { enabled: false },
    { affiliateUrl: 'https://evil.example/' },
    { validUntil: new Date(now - 1).toISOString() },
  ]) {
    const c = { ...config, schemes: [{ ...scheme, ...change }] };
    assert.equal(prepare(active(), c).result.referralUrl, null);
  }
  assert.throws(() =>
    validateCombinationConfig({ ...config, schemes: [scheme, scheme] }),
  );
  assert.equal(prepare(emptyCombinationState()).result.referralUrl, null);
  assert.equal(prepare(emptyCombinationState()).result.state, 'preparing');
  for (const change of [
    { adult: false },
    { region: 'other' },
    { existingAccount: true },
    { purpose: 'compare' },
    { riskUnderstood: false },
  ])
    assert.equal(
      prepareCombination(active(), config, { ...input, ...change }, { now })
        .result.referralUrl,
      null,
    );
});
await test('公開投影にASP契約・単価・正式URLを混ぜない', () => {
  assert.doesNotMatch(
    JSON.stringify(publicCombination(scheme, now)),
    /PRIVATE|rewardYen|12000|rentracks|siteId|partnered/,
  );
  const { state, result } = prepare();
  assert.match(result.referralUrl, /uix=nb\./);
  assert.deepEqual(Object.keys(state.leads[result.uix]).sort(), [
    'campaign',
    'createdAt',
    'offerId',
    'schemeId',
    'siteId',
  ]);
});
await test('定期実行・期限切れ・公開撤回', () => {
  const first = runCombinations(active(), config, now);
  assert.equal(first.state.articles[scheme.id].state, 'ready');
  assert.equal(runCombinations(first.state, config, now + 1000).ran, false);
  const expired = runCombinations(first.state, config, now + 2 * 86400000);
  assert.equal(expired.state.articles[scheme.id].state, 'preparing');
  assert.equal(
    expired.state.stages[scheme.id].approvalTracking,
    'needs_connection',
  );
  const removed = runCombinations(
    first.state,
    { ...config, schemes: [{ ...scheme, guideApproved: false }] },
    now + 900000,
  );
  assert.deepEqual(removed.state.articles, {});
});
await test('実成果の帰属・重複・承認遷移と費用不明を保持', () => {
  let state = prepare().state;
  state = applyCombinationObservation(state, config, capture(), now).state;
  assert.equal(combinationReport(state, config)[0].pending, 1);
  assert.equal(
    applyCombinationObservation(state, config, capture(), now).duplicate,
    true,
  );
  state = applyCombinationObservation(
    state,
    config,
    capture('approved', 'b'),
    now,
  ).state;
  const report = combinationReport(state, config)[0];
  assert.equal(report.approvedYen, 12000);
  assert.equal(report.approved, 1);
  assert.equal(report.approvedMinusCostYen, null);
  assert.equal(report.depositVerified, false);
  assert.throws(() =>
    applyCombinationObservation(state, config, capture('pending', 'c'), now),
  );
  assert.throws(() =>
    applyCombinationObservation(
      state,
      config,
      capture('approved', 'c', now - 1),
      now,
    ),
  );
  const other = capture();
  other.rows[0].uix = 'nb.' + 'b'.repeat(32);
  assert.equal(
    applyCombinationObservation(prepare().state, config, other, now).unmatched,
    1,
  );
  const invalid = capture();
  invalid.rows[0].sourceRef = 'unverified';
  assert.throws(() =>
    applyCombinationObservation(prepare().state, config, invalid, now),
  );
});
await test('0件の取得と期限切れを区別', () => {
  const empty = { ...capture(), rows: [], summary: { targetRows: 0 } };
  const observed = applyCombinationObservation(
    active(),
    config,
    empty,
    now,
  ).state;
  assert.equal(
    runCombinations(observed, config, now).state.stages[scheme.id]
      .approvalTracking,
    'observed',
  );
  assert.equal(
    runCombinations(observed, config, now + 86400001).state.stages[scheme.id]
      .approvalTracking,
    'stale',
  );
});
await test(
  '実Worker/SQLite: 認証・MCP・アラーム・再起動後の承認追跡',
  { timeout: 60000 },
  async () => {
    const dir = await mkdtemp(path.join(tmpdir(), 'noah-combinations-'));
    const built = await build({
      entryPoints: ['toolkits/noah-affiliate-agents/combination-worker.mjs'],
      bundle: true,
      format: 'esm',
      platform: 'browser',
      write: false,
    });
    const token = 'synthetic-operations-only-token-for-test';
    const options = {
      ...convertV4MiniflareOptions({
        script: built.outputFiles[0].text,
        modules: true,
        compatibilityDate: '2026-10-01',
        durableObjects: {
          COMBINATIONS: { className: 'CombinationLedger', useSQLite: true },
        },
        durableObjectsPersist: dir,
        bindings: {
          COMBINATION_CONFIG_JSON: JSON.stringify(config),
          OPERATIONS_TOKEN: token,
        },
      }),
      resourcePersistencePath: dir,
      isolatedResourcePersistencePath: dir,
    };
    let mf = new Miniflare(options);
    const request = (p, v, headers = {}) =>
      mf.dispatchFetch('https://agent.example' + p, {
        method: v === undefined ? 'GET' : 'POST',
        headers: { 'content-type': 'application/json', ...headers },
        body: v === undefined ? undefined : JSON.stringify(v),
      });
    const owner = (v) =>
      request('/operations/api', v, { authorization: 'Bearer ' + token });
    try {
      assert.equal(
        (await request('/operations/api', { action: 'start' })).status,
        401,
      );
      assert.equal(
        (
          await request('/api/prepare', input, {
            origin: 'https://evil.example',
          })
        ).status,
        403,
      );
      assert.equal(
        (await (await request('/api/prepare', input)).json()).referralUrl,
        null,
      );
      await owner({ action: 'start' });
      let state;
      for (let i = 0; i < 50; i++) {
        state = await (await owner({ action: 'status' })).json();
        if (state.runCount > 0) break;
        await new Promise((r) => setTimeout(r, 100));
      }
      assert.ok(state.runCount > 0);
      const catalog = await (await request('/api/catalog')).json();
      assert.equal(catalog.items.length, 1);
      assert.doesNotMatch(JSON.stringify(catalog), /PRIVATE|rewardYen/);
      const prep = await (await request('/api/prepare', input)).json();
      assert.match(prep.referralUrl, /uix=nb\./);
      const obs = capture('approved');
      obs.rows[0].uix = prep.uix;
      assert.equal(
        (await (await owner({ action: 'observe', observation: obs })).json())
          .accepted,
        1,
      );
      const mcp = await (
        await request('/consult/mcp', {
          jsonrpc: '2.0',
          id: 1,
          method: 'tools/call',
          params: { name: 'list_service_combinations', arguments: {} },
        })
      ).json();
      assert.equal(JSON.parse(mcp.result.content[0].text)[0].id, scheme.id);
      assert.equal((await request('/agent/' + scheme.id)).status, 200);
      await owner({ action: 'stop' });
      assert.equal(
        (await (await request('/api/prepare', input)).json()).referralUrl,
        null,
      );
      await mf.dispose();
      mf = new Miniflare(options);
      const restored = await (await owner({ action: 'status' })).json();
      assert.equal(restored.enabled, false);
      assert.equal(restored.report[0].approved, 1);
    } finally {
      await mf.dispose();
      await rm(dir, { recursive: true, force: true });
    }
  },
);

await test('掛け合わせは確認済みサービスキーだけ。新規候補は必ず公開前', async () => {
  const { draftCombinationCandidates } =
    await import('../toolkits/noah-affiliate-agents/combination-candidates.mjs');
  const t = {
    id: 'official-tool',
    name: '公式ツール',
    summary: '準備を整理',
    category: 'finance',
    serviceKeys: ['sample-bank'],
    allowedServices: ['sample-bank'],
    available: true,
    evidence: scheme.evidence,
    preparation: scheme.preparation,
  };
  const o = {
    ...scheme.offer,
    publicName: '合成口座',
    siteId: '2',
    evidence: scheme.evidence,
    exclusions: scheme.exclusions,
    termsConsistent: true,
  };
  const r = draftCombinationCandidates(
    [t],
    [o, { ...o, id: '2', serviceKey: 'different-bank' }],
    now,
  );
  assert.equal(r.config.schemes.length, 1);
  assert.equal(r.config.schemes[0].guideApproved, false);
  assert.equal(r.config.schemes[0].affiliateUrl, null);
  assert.equal(r.assessments[0].state, 'preparing');
});

// ---- 「みんなの困りごと」（W-noah-data-commons-4・7。app/noah/engineering/combinations/open-pain.tsx） ----
const openPart = (id, name) => ({ server: `mcp-registry:example/${id}`, name, tool: `find_${id}`, ranAt: '2026-12-01', consumes: [], readOnly: true, description: '', pain: '探すのに時間がかかる', evidence: null });
const openParts = [openPart('a', '会社さがし'), openPart('b', '登記しらべ'), openPart('c', '時刻表')];
const wantOf = (part) => noahPartCapability(part).produces, routeOf = (part) => `${part.server}#${part.tool}`;
/** total 人が part の型で route を試し、そのうち solved 人は消えた。 */
const openTries = (part, route, total, solved, from = 0) => Array.from({ length: total }, (_, n) => ({
  person: `p${from + n}`, want: wantOf(part), routeKey: routeOf(route), accepted: n < solved, openConsentVersion: NOAH_OPEN_CONSENT_VERSION, at: Date.parse('2026-12-20T03:00:00Z'),
}));
const openRows = noahOpenPainTable([
  ...openTries(openParts[0], openParts[0], 7, 5), ...openTries(openParts[0], openParts[1], 4, 1, 7), ...openTries(openParts[2], openParts[2], 3, 0),
], { cards: openParts });
const openDataset = { name: '試験の統計', url: 'https://example.com/data', holder: '試験の役所', license: '出典を書けば使える', checkedAt: '2026-12-20', for: wantOf(openParts[2]) };
const openDay = Date.parse('2026-12-20T00:00:00+09:00');
const openAnswer = (rows, extra = {}) => ({
  rows, period: rows.length ? { from: openDay, to: openDay } : { from: null, to: null }, terms: NOAH_OPEN_DATA_TERMS, generatedAt: Date.parse('2026-12-25T12:34:00+09:00'), ...extra,
});
const openPainScreen = (view, locale = 'ja') => {
  const t = (text, values) => noahTranslate(locale, text, values);
  const ui = screen({ modules: { '@/components/noah-locale': { NoahText: ({ text, values }) => t(text, values), useNoahLocale: () => ({ t, locale }) } } });
  return { ui, page: ui.mount('app/noah/engineering/combinations/open-pain.tsx', { view }) };
};
const drawOpenPain = (view, locale) => openPainScreen(view, locale).page;
const useLinks = (page) => page.nodes().filter((node) => node.props['data-use-in-eve'] !== undefined);

await test('みんなの困りごと: 一番上は文で、表はその下に畳む。文の数字は表の数字と同じ', () => {
  const page = drawOpenPain(noahOpenPainView(openAnswer(openRows), [], openParts)), text = page.text();
  const uses = noahDataUses(openRows, openParts);
  assert.equal(uses.length, 3);
  let last = -1;
  for (const { text: use } of uses) { assert.ok(text.indexOf(use) > last, use); last = text.indexOf(use); }
  assert.ok(text.indexOf('表を見る（2 行）') > last, '表は文の下');
  const [fold] = page.find('details');
  assert.equal(page.find('details').length, 1);
  assert.ok(!fold.props.open, '初めは畳んである');
  const cells = page.find('td').filter((cell) => !cell.props.colSpan).map((cell) => [cell.props.children].flat().join(''));
  assert.deepEqual(cells, ['11 人', '会社さがし', '71%（試した 7 人のうち 5 人）', '3 人', 'まだありません', '0%（試した 3 人のうち 0 人）']);
  const table = [...page.find('th').map((cell) => [cell.props.children].flat().join('')), ...cells].join(' ');
  for (const use of uses) for (const number of use.text.match(/\d+(?= 人)/gu) ?? []) assert.match(table, new RegExp(`(?<!\\d)${number} 人`, 'u'), use.text);
  assert.match(text, /集めた期間 2026-12-20 〜 2026-12-20/);
  assert.ok(text.includes(NOAH_OPEN_DATA_TERMS));
  assert.doesNotMatch(text, /out-|mcp-registry|find_/, '英数字の印を出さない');
  assert.equal(page.find('a').filter((link) => link.props.href === '/api/noah/collection').length, 1);
});

await test('みんなの困りごと: 表を外へ保存するボタン・リンク・文が無い', () => {
  for (const locale of NOAH_LOCALES) {
    const page = drawOpenPain(noahOpenPainView(openAnswer(openRows), [openDataset], openParts), locale);
    assert.equal(page.nodes().filter((node) => 'download' in node.props).length, 0);
    assert.equal(page.find('a').filter((link) => link.props.href.includes('pain-ledger')).length, 0);
    assert.equal(page.find('button').length, 0);
  }
  assert.doesNotMatch(drawOpenPain(noahOpenPainView(openAnswer(openRows), [openDataset], openParts)).text(), /保存|ダウンロード/u);
  const source = readFileSync(new URL('../app/noah/engineering/combinations/open-pain.tsx', import.meta.url), 'utf8');
  assert.doesNotMatch(source, /createObjectURL|new Blob|clipboard|\bdownload\b/u);
});

await test('みんなの困りごと: 「Eve で使う」が行ごとにあり、型と道の鍵だけを渡す。消えた道が無い行は型だけ', async () => {
  const { ui, page } = openPainScreen(noahOpenPainView(openAnswer(openRows), [], openParts));
  const [table] = page.find('table'), links = useLinks(page);
  assert.equal(links.length, openRows.length);
  assert.equal(page.nodes(table).filter((node) => links.includes(node)).length, openRows.length, '表の行の中にある');
  const wanted = [
    `型「${wantOf(openParts[0])}」・道「${routeOf(openParts[0])}」のデータをもとに、次の Agent を作りたいです。`,
    `型「${wantOf(openParts[2])}」のデータをもとに、次の Agent を作りたいです。`,
  ];
  for (const [index, link] of links.entries()) {
    assert.equal(page.text(link), 'Eve で使う');
    assert.equal(link.props.href, engineeringEve.engineeringEveHref('create', 'ja'), 'URL に型と道を載せない');
    ui.storage.clear();
    await page.press(link);
    assert.deepEqual([...ui.storage], [[NOAH_WISH_EVE_KEY, wanted[index]]]);
  }
  assert.deepEqual(ui.calls, [], '押しただけでは、何も送らない');

  // 開いた先（本物の Eve の画面）: 欄に下書きとして入り、本人が送るまで何も送らない。
  const local = await import('../lib/eve-chat-local.ts');
  const eve = screen({ storage: Object.fromEntries(ui.storage), search: '?step=create&lang=ja', modules: {
    '@/lib/eve-chat': await import('../lib/eve-chat.ts'), '@/lib/noah-engineering-eve': engineeringEve,
    '@/lib/eve-engineering-navigation': await import('../lib/eve-engineering-navigation.ts'), '@/lib/noah-cloud-contract': await import('../lib/noah-cloud-contract.ts'),
    '@/lib/owner-intent': await import('../lib/owner-intent.ts'), './noah-ready-detail': { default: () => null },
    '@/lib/eve-chat-local': { ...local, eveLocalStore: () => ({ list: async () => [], get: async () => null, save: async (chat) => chat }) },
  }, fetch: async ({ url }) => (url === '/api/noah/eve-chat' ? { body: { ownerScope: `owner-v1:${'a'.repeat(64)}`, available: true } } : { status: 404, body: {} }) });
  const opened = eve.mount('components/noah-engineering-eve.tsx', {});
  await opened.flush();
  await opened.tick(60_000);
  assert.equal(opened.find('textarea')[0].props.value, wanted[1]);
  assert.deepEqual(eve.calls.filter((call) => call.method !== 'GET'), []);
});

await test('みんなの困りごと: 行が 0 の時・表を開けない時・前の表の時', () => {
  const none = drawOpenPain(noahOpenPainView(openAnswer([]), []));
  assert.ok(none.text().includes(NOAH_DATA_USES_EMPTY));
  assert.match(none.text(), /まだ 3 人そろった困りごとがありません/);
  assert.equal(none.find('table').length + none.find('details').length + useLinks(none).length, 0);
  const stopped = drawOpenPain(noahOpenPainView(null, []));
  assert.match(stopped.text(), /今は表を開けません/);
  assert.equal(stopped.find('table').length, 0);
  const stale = drawOpenPain(noahOpenPainView(openAnswer(openRows, { stale: true, next: '3~x' }), [], openParts)).text();
  assert.match(stale, /2026-12-25 12:34（日本時間）に作った前の表/);
  assert.match(stale, /2 行までを出しています/);
});

await test('みんなの困りごと: 値段の入力欄と買うボタンが無く、どの言葉でも文が辞書にある', async () => {
  for (const locale of NOAH_LOCALES) for (const [answer, datasets] of [[openAnswer(openRows, { stale: true, next: '3~x' }), [openDataset]], [openAnswer([]), []], [null, []]]) {
    const { ui, page } = openPainScreen(noahOpenPainView(answer, datasets, openParts), locale);
    for (const tag of ['input', 'button', 'form', 'select', 'textarea']) assert.equal(page.find(tag).length, 0, tag);
    assert.doesNotMatch(page.text(), /円|¥|\$|買う|購入|売れます|稼げます/u);
    assert.doesNotMatch(page.text(), /\{\w+\}/u, locale);
    const said = [page.text()];
    for (const link of useLinks(page)) {
      assert.equal(link.props.href, engineeringEve.engineeringEveHref('create', locale));
      await page.press(link);
      said.push(link.props['aria-label'], ui.storage.get(NOAH_WISH_EVE_KEY));
    }
    if (locale === 'ja') continue;
    const own = [...openParts.map((part) => part.name), ...Object.values(openDataset)].reduce((text, name) => text.replaceAll(name, ''), said.join('\n'));
    assert.doesNotMatch(own, locale === 'zh-CN' ? /[\u3040-\u30ff]/u : /[\u3040-\u30ff\u4e00-\u9fff]/u, locale);
  }
});

await test('公開データの案内: 0 件の時は正直に書き、件がある時は 1 件を 1 枚のカードにして「無料」と「Eve で使う」を付ける', async () => {
  assert.deepEqual(noahOpenPainView(null).datasets, noahOpenDatasets());
  assert.match(drawOpenPain(noahOpenPainView(openAnswer([]), [])).text(), /運営が確かめた公開データの案内は、まだありません。/);
  const datasets = noahOpenDatasets({ datasets: [openDataset, { ...openDataset, name: '試験の地図', url: 'https://example.com/map' }] });
  const { ui, page } = openPainScreen(noahOpenPainView(openAnswer([]), datasets, openParts));
  const cards = page.nodes(page.nodes().find((node) => 'data-open-datasets' in node.props)).filter((node) => node.type === 'li');
  assert.equal(cards.length, 2);
  const inside = (type) => page.nodes(cards[0]).filter((node) => node.type === type);
  assert.doesNotMatch(page.text(), /案内は、まだありません/);
  assert.deepEqual(inside('dt').map((node) => node.props.children), ['データの持ち主', '利用の条件', '確かめた日']);
  assert.deepEqual(inside('dd').map((node) => node.props.children), ['試験の役所', '出典を書けば使える', '2026-12-20']);
  assert.equal(inside('span').filter((node) => page.text(node) === '無料').length, 1);
  const [link, use, ...rest] = inside('a');
  assert.equal(rest.length, 0);
  assert.equal(link.props.href, 'https://example.com/data');
  assert.equal(link.props.children, '試験の統計');
  assert.equal(link.props.rel, 'noopener noreferrer');
  assert.equal(page.text(use), 'Eve で使う');
  assert.equal(use.props.href, engineeringEve.engineeringEveHref('create', 'ja'));
  await page.press(use);
  assert.deepEqual([...ui.storage], [[NOAH_WISH_EVE_KEY, `型「${wantOf(openParts[2])}」のための Agent を、公開データ「試験の統計」（https://example.com/data）を使って作りたいです。`]]);
  assert.deepEqual(ui.calls, []);
});

await test('みんなの困りごと: 設定が閉の時は枠が出ない。開いた時の集計は、同意の版が同じなら 10 分に 1 回。止まっても頁を壊さない', async (t) => {
  const { db, queries, hooks } = painDatabase(t);
  let now = Date.parse('2026-12-25T12:34:00+09:00');
  const load = (env, cache) => loadNoahOpenPain(env, cache, () => now);
  for (const flag of [undefined, '', 'off', 'true', 'ON']) assert.equal(await load({ DB: db, NOAH_OPEN_DATA: flag }, createNoahOpenPainCache()), null);
  assert.equal(queries.length, 0, '閉じている間は DB を引かない');
  const cache = createNoahOpenPainCache(), open = { DB: db, NOAH_OPEN_DATA: 'on' };
  // 渡すのは DB と設定だけ。だれが見ているかは渡さないし、頁もサインインを聞かない。
  assert.deepEqual((await load(open, cache)).table.lines, []);
  // 見るたびに引いてよいのは、同意の版（全員の合計の 1 行）だけ。記録は読み直さない。
  const isVersion = (query) => query.startsWith('SELECT') && query.includes('noah_pain_consent_epochs') && !query.includes('noah_pain_records');
  const tallies = () => queries.filter((query) => !isVersion(query)).length, once = tallies();
  assert.ok(once > 0);
  for (let n = 0; n < 5; n++) await load(open, cache);
  assert.equal(tallies(), once);
  now += 600_000;
  hooks.fail = (query) => !isVersion(query);
  assert.equal((await load(open, cache)).table.stale, true, '版が同じ時だけ、前の表を出す');
  hooks.fail = () => true;
  assert.equal((await load(open, cache)).table, null, '版を読めない時は、前の表も出さない');
  assert.equal((await load(open, createNoahOpenPainCache())).table, null);
  assert.equal((await load({ NOAH_OPEN_DATA: 'on' }, createNoahOpenPainCache())).table, null);
  // 頁は、この読み方だけを通して枠を出す。
  const page = readFileSync(new URL('../app/noah/engineering/combinations/page.tsx', import.meta.url), 'utf8');
  assert.match(page, /const view = await loadNoahOpenPain\(/);
  assert.match(page, /return view && <OpenPain view=\{view\} \/>;/);
  assert.equal(page.match(/<OpenPain /g).length, 1);
  assert.doesNotMatch(page, /authenticate|session|cookies|headers\(|redirect|signin|login/iu);
});
