#!/usr/bin/env node
/**
 * 小さな道具: 選ぶ・作る・確かめる（2026-12-03）。仕様は docs/services/eve-small-tools.md。
 *
 *   node --experimental-strip-types scripts/noah-small-tools.mjs plan
 *     一覧の数と、点の高い順・まだ中身が無い物を出す。
 *   node --experimental-strip-types scripts/noah-small-tools.mjs build --out=<Git の外の dir> [--only=id,id] [--mode=dev|release] ...
 *     拡張機能・入口のページ・ストアの説明を dir に書き、zip にする。売る版（release）は、下の値が無いと止まる:
 *     --price-ja= --price-en= --checkout= --verify= --seller= --contact= --legal= [--store-url=]
 *   node --experimental-strip-types scripts/noah-small-tools.mjs check --out=<Git の外の dir>
 *     開発版を作り、実際の Chromium に入れて、道具ごとの仕事・無料の回数・有料の切り替え・入口のページを確かめる。
 *     結果は <dir>/check.json、確かめた時の画面の写真（1280×800）は <dir>/<道具>/check/ に置く。Playwright（Chromium）が要る。
 *     ストアに出す画面の写真は、売る版を作った後に撮り直す（確かめ用の写真には、試験の値段が写っている）。
 *
 *   node --experimental-strip-types scripts/noah-small-tools.mjs sources [--write]
 *     道具の中身（toolkits/small-tools）を、会社のサイトが読む 1 つのファイル（lib/noah-small-tools-sources.generated.ts）に写す。
 *     --write が無い時は、今のファイルが最新かを確かめるだけ（古ければ終了コード 1）。中身を変えたら --write で作り直す。
 *
 *   node --experimental-strip-types scripts/noah-small-tools.mjs site-check --base=<動いているサーバー> [--out=<Git の外の dir>]
 *     会社のサイトに並べたページ（/tools）を、実際の Chromium で確かめる。手元の本番用ビルドか、公開した後のサイトに向ける。
 *     売る設定の答えだけをブラウザの中で差し替えて、買う流れも確かめる（Stripe にはつながない）。
 *
 * ツールバーのアイコンを押す操作は自動にできない。なので check は、開発版だけにある「手元の試験のページを読む権限」で、同じ処理を確かめる。
 */
import { execFileSync } from 'node:child_process';
import { createHash } from 'node:crypto';
import { mkdirSync, readFileSync, readdirSync, rmSync, writeFileSync } from 'node:fs';
import http from 'node:http';
import { createRequire } from 'node:module';
import path from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';
import { eveBuildSmallTool } from '../lib/eve-part-extension.ts';
import { NOAH_TOOL_COPY, eveThinkTools, noahToolBacklog, noahToolCounts } from '../lib/noah-small-tools.ts';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const KIT = path.join(ROOT, 'toolkits', 'small-tools');

const readDir = (dir) => Object.fromEntries(readdirSync(dir, { withFileTypes: true }).filter((entry) => entry.isFile()).map((entry) => [entry.name, readFileSync(path.join(dir, entry.name), 'utf8')]));
export const smallToolEngines = () => readdirSync(path.join(KIT, 'engines'), { withFileTypes: true }).filter((entry) => entry.isDirectory()).map((entry) => entry.name).sort();

/** 作る側に渡す中身を読む。言葉ごとの入口を持つ部品は、変換の一覧と、実際に変換した例も読む。 */
export async function smallToolSources(engineId) {
  const dir = path.join(KIT, 'engines', engineId);
  const meta = JSON.parse(readFileSync(path.join(dir, 'engine.json'), 'utf8'));
  const sources = { shell: readDir(path.join(KIT, 'shell')), engine: readDir(dir), meta };
  if (meta.variantParam) {
    const core = await import(pathToFileURL(path.join(dir, 'core.js')).href);
    sources.variants = core.TRANSFORM_IDS.map((id) => {
      const item = core.TRANSFORMS[id];
      return { id, label: { ja: item.ja, en: item.en }, keyword: item.keyword, sample: item.sample, result: item.run(item.sample) };
    });
  }
  return sources;
}

export const SOURCES_MODULE = path.join(ROOT, 'lib', 'noah-small-tools-sources.generated.ts');

/** 会社のサイト（/tools）が読む、道具の中身の写し。サーバーはファイルを読めないので、文字として持たせる。 */
export async function smallToolSourcesModule() {
  const engines = {};
  for (const id of smallToolEngines()) {
    const { engine, meta, variants } = await smallToolSources(id);
    engines[id] = { engine: Object.fromEntries(meta.files.map((name) => [name, engine[name]])), meta, ...(variants ? { variants } : {}) };
  }
  const json = (value) => JSON.stringify(value, null, 2);
  return `/* eslint-disable */
// 生成物（手で直さない）。元は toolkits/small-tools。作り直す時:
//   node --experimental-strip-types scripts/noah-small-tools.mjs sources --write
import type { EveEngineMeta, EveToolVariant } from './eve-part-extension.ts';

/** 共通の枠（拡張機能のポップアップと、Web のページで同じ物）。 */
export const NOAH_TOOL_SHELL: Readonly<Record<string, string>> = ${json(readDir(path.join(KIT, 'shell')))};

/** 会社のサイトだけで使う物（販売者の表示・買う・支払いの後のページ）。 */
export const NOAH_TOOL_SITE_ASSETS: Readonly<Record<string, string>> = ${json(readDir(path.join(KIT, 'site')))};

/** 道具の中身。名前は部品（engine）の名前。 */
export const NOAH_TOOL_ENGINES: Readonly<Record<string, { engine: Readonly<Record<string, string>>; meta: EveEngineMeta; variants?: readonly EveToolVariant[] }>> = ${json(engines)};
`;
}

function writeFiles(dir, files) {
  for (const [name, value] of Object.entries(files)) {
    const file = path.join(dir, name);
    mkdirSync(path.dirname(file), { recursive: true });
    writeFileSync(file, value);
  }
}

export async function buildSmallTools({ out, only, mode, options = {} }) {
  const plans = eveThinkTools({ engines: smallToolEngines() }).filter((plan) => plan.buildableNow && NOAH_TOOL_COPY[plan.id] && (!only || only.includes(plan.id)));
  const built = [];
  for (const tool of plans) {
    const build = eveBuildSmallTool({ tool, sources: await smallToolSources(tool.engine), mode, version: options.version ?? '0.1.0', ...options });
    if (mode === 'release' && build.problems.length) throw new Error(`${tool.id}: 売る版を出せません。\n- ${build.problems.join('\n- ')}`);
    const dir = path.join(out, tool.id);
    rmSync(dir, { recursive: true, force: true });
    writeFiles(path.join(dir, 'extension'), build.extension);
    writeFiles(path.join(dir, 'site'), build.site);
    writeFiles(path.join(dir, 'listing'), { 'listing.json': `${JSON.stringify(build.listing, null, 2)}\n`, 'description.ja.txt': `${build.listing.description.ja}\n`, 'description.en.txt': `${build.listing.description.en}\n` });
    execFileSync('zip', ['-q', '-r', '-X', path.join(dir, `${tool.id}-${mode}-extension.zip`), '.'], { cwd: path.join(dir, 'extension') });
    execFileSync('zip', ['-q', '-r', '-X', path.join(dir, `${tool.id}-${mode}-site.zip`), '.'], { cwd: path.join(dir, 'site') });
    built.push({ id: tool.id, dir, problems: build.problems, extensionFiles: Object.keys(build.extension).length, sitePages: Object.keys(build.site).filter((name) => name.endsWith('index.html')).length });
  }
  return built;
}

// ---------------------------------------------------------------------------
// 確かめる（実際の Chromium）
// ---------------------------------------------------------------------------

const FIXTURE = `<!doctype html><html lang="ja"><head><meta charset="utf-8"><title>Fixture [試験] のページ</title>
<meta name="description" content="試験用のページの説明です。"></head><body>
<h1>試験のページ</h1><p id="sel">こんにちは world</p><h2>表</h2>
<table><caption>売上</caption><tr><th>品名</th><th colspan="2">数と値段</th></tr><tr><td>りんご, 大</td><td>3</td><td>"特価" 100</td></tr><tr><td>みかん</td><td>10</td><td>50</td></tr></table>
<h4>段を飛ばした見出し</h4><img src="data:image/gif;base64,R0lGODlhAQABAAAAACw=" width="1" height="1"><video id="v"></video>
<script>getSelection().selectAllChildren(document.getElementById('sel'));</script></body></html>`;
const EXPECTED_CSV = String.fromCharCode(0xFEFF) + '品名,数と値段,数と値段\r\n"りんご, 大",3,"""特価"" 100"\r\nみかん,10,50\r\n';
const TEST_KEY = 'TEST-KEY-12345';
const MIME = { '.html': 'text/html; charset=utf-8', '.js': 'text/javascript; charset=utf-8', '.css': 'text/css; charset=utf-8', '.json': 'application/json', '.png': 'image/png' };

function fixtureServer(out) {
  const server = http.createServer((req, res) => {
    const url = new URL(req.url, 'http://127.0.0.1');
    if (url.pathname === '/verify') {
      res.setHeader('access-control-allow-origin', '*');
      res.setHeader('access-control-allow-headers', 'content-type');
      if (req.method === 'OPTIONS') { res.writeHead(204).end(); return; }
      let body = '';
      req.on('data', (part) => { body += part; });
      req.on('end', () => {
        const key = JSON.parse(body || '{}').key;
        res.setHeader('content-type', 'application/json');
        res.end(JSON.stringify({ valid: key === TEST_KEY, until: Date.now() + 30 * 86_400_000 }));
      });
      return;
    }
    if (url.pathname.startsWith('/site/')) {
      const [, , id, ...rest] = url.pathname.split('/');
      let file = path.join(out, id, 'site', ...rest);
      if (url.pathname.endsWith('/')) file = path.join(file, 'index.html');
      if (!file.startsWith(path.join(out, id, 'site'))) { res.writeHead(403).end(); return; }
      try {
        res.setHeader('content-type', MIME[path.extname(file)] ?? 'application/octet-stream');
        res.end(readFileSync(file));
      } catch { res.writeHead(404).end(); }
      return;
    }
    res.setHeader('content-type', 'text/html; charset=utf-8');
    res.end(FIXTURE);
  });
  return new Promise((resolve) => { server.listen(0, '127.0.0.1', () => resolve(server)); });
}

/** 展開して入れた拡張機能の ID は、置き場所から決まる（SHA-256 の先頭 32 桁を a〜p に替える）。 */
const extensionId = (dir) => Array.from(createHash('sha256').update(dir).digest('hex').slice(0, 32), (hex) => String.fromCharCode(97 + Number.parseInt(hex, 16))).join('');

const expect = (results, name, pass, detail = '') => { results.push({ name, pass: !!pass, ...(pass ? {} : { detail: String(detail).slice(0, 300) }) }); };

/**
 * ボタンを押し、道具がその 1 回分の仕事（仕事・回数を数える・回数の表示を直す）を終えるまで待つ。
 * 仕事は非同期なので、押した直後に画面を読むと、直る前の表示を読む事がある。枠が付ける #app の data-settled を待つ。
 */
async function pressAndSettle(page, selector) {
  const before = Number((await page.getAttribute('#app', 'data-settled')) ?? 0);
  await page.click(selector);
  await page.waitForFunction((count) => Number(document.getElementById('app')?.dataset.settled ?? 0) > count, before, { timeout: 15_000 });
}

/** 道具ごとの仕事を、開発版のポップアップで確かめる。popup は道具の画面、page は試験のページ。 */
const SCENARIOS = {
  'text-count': async ({ popup, results }) => {
    await popup.click('[data-action="selection"]');
    await popup.waitForSelector('[data-stat="chars"]');
    expect(results, '選んだ文字「こんにちは world」は 11 文字', (await popup.textContent('[data-stat="chars"]')) === '11');
    expect(results, '空白を除くと 10 文字', (await popup.textContent('[data-stat="charsNoSpace"]')) === '10');
    expect(results, 'バイト数は 21', (await popup.textContent('[data-stat="bytes"]')) === '21');
  },
  'copy-link': async ({ popup, results, base }) => {
    await popup.click('[data-format="markdown"]');
    await popup.waitForFunction(() => document.getElementById('out').value !== '');
    const value = await popup.inputValue('#out');
    expect(results, 'Markdown のリンク（題の角括弧を文字として出す）', value === `[Fixture \\[試験\\] のページ](${base}/)`, value);
  },
  'table-csv': async ({ popup, results }) => {
    await popup.click('[data-action="find"]');
    await popup.waitForSelector('[data-table="0"]');
    expect(results, '表が 1 つ見つかる', (await popup.locator('[data-table]').count()) === 1);
    const [download] = await Promise.all([popup.waitForEvent('download'), popup.click('[data-table="0"] [data-action="save"]')]);
    const text = readFileSync(await download.path(), 'utf8');
    expect(results, '保存した CSV（列をまたぐ見出し・カンマ・引用符）', text === EXPECTED_CSV, JSON.stringify(text));
  },
  'text-tools': async ({ popup, results }) => {
    await popup.selectOption('#kind', 'zenkaku-to-hankaku');
    await popup.fill('#in', 'ＡＢＣ１２３');
    await pressAndSettle(popup, '[data-action="convert"]');
    expect(results, '全角「ＡＢＣ１２３」が半角になる', (await popup.inputValue('#out')) === 'ABC123');
  },
  'page-outline': async ({ popup, results }) => {
    await popup.click('[data-action="read"]');
    await popup.waitForSelector('[data-stat="headings"]');
    expect(results, '見出しは 3 つ', (await popup.textContent('[data-stat="headings"]')) === '3');
    const notes = await popup.locator('[data-note]').evaluateAll((items) => items.map((item) => item.dataset.note));
    expect(results, '段の飛びと alt の無い画像に気づく', notes.includes('skippedLevel') && notes.includes('imagesWithoutAlt') && !notes.includes('noH1'), notes.join(','));
  },
  'media-speed': async ({ popup, page, results }) => {
    await popup.click('[data-rate="1.5"]');
    await popup.waitForFunction(() => document.querySelector('[data-stat="rate"]').textContent === '1.5×');
    expect(results, 'ページの動画が 1.5 倍になる', (await page.evaluate(() => document.getElementById('v').playbackRate)) === 1.5);
    await popup.click('[data-action="reset"]');
    await popup.waitForFunction(() => document.querySelector('[data-stat="rate"]').textContent === '1×');
    expect(results, '元の速さに戻る', (await page.evaluate(() => document.getElementById('v').playbackRate)) === 1);
  },
  'dev-jwt': async ({ popup, results }) => {
    const part = (value) => Buffer.from(JSON.stringify(value)).toString('base64url');
    await popup.fill('#in', `Bearer ${part({ alg: 'HS256', typ: 'JWT' })}.${part({ sub: '1234567890', name: '山田 花子', iat: 1700000000, exp: 1700003600 })}.c2lnbmF0dXJl`);
    await pressAndSettle(popup, '[data-action="decode"]');
    expect(results, 'JWT のヘッダーと中身が、読める形で出る（日本語の名前も）', (await popup.inputValue('#header')).includes('"alg": "HS256"') && (await popup.inputValue('#payload')).includes('"name": "山田 花子"'));
    expect(results, '期限（exp）が日時で出て、切れている事が分かる', (await popup.textContent('[data-claim="exp"]')) === '2023-11-14T23:13:20.000Z' && (await popup.getAttribute('[data-stat="expired"]', 'data-value')) === 'yes');
  },
  'dev-regex': async ({ popup, results }) => {
    await popup.fill('#pattern', '(\\d{3})-(\\d{4})');
    await popup.fill('#in', '〒100-0001 と 150-0002');
    await pressAndSettle(popup, '[data-action="test"]');
    expect(results, '郵便番号の形が 2 か所に当たる', (await popup.textContent('[data-stat="count"]')) === '2');
    expect(results, '当たった文字と、かっこの中身が出る', (await popup.textContent('[data-match="0"] [data-text]')) === '100-0001' && (await popup.textContent('[data-match="1"] [data-group="2"]')).endsWith('0002'));
  },
  'dev-timestamp': async ({ popup, results }) => {
    await popup.fill('#in', '1700000000');
    await pressAndSettle(popup, '[data-action="convert"]');
    expect(results, '1700000000 秒は 2023-11-14T22:13:20Z', (await popup.textContent('[data-stat="iso"]')) === '2023-11-14T22:13:20.000Z' && (await popup.textContent('[data-stat="milliseconds"]')) === '1700000000000');
    await popup.fill('#in', '2023-11-14T22:13:20Z');
    await pressAndSettle(popup, '[data-action="convert"]');
    expect(results, '日時から Unix 時刻に戻る', (await popup.textContent('[data-stat="seconds"]')) === '1700000000');
  },
  'dev-uuid': async ({ popup, results }) => {
    await popup.fill('#count', '3');
    await pressAndSettle(popup, '[data-action="make"]');
    const ids = (await popup.inputValue('#out')).split('\n');
    expect(results, 'UUID（版 4）が 3 個でき、全部違う', ids.length === 3 && new Set(ids).size === 3 && ids.every((id) => /^[0-9a-f]{8}-[0-9a-f]{4}-4[0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/u.test(id)), ids.join(' '));
  },
};

/** 貼るだけで動く道具。入口のページの中でも、ポップアップと同じ場面で確かめる。 */
const PASTE_ONLY = new Set(['dev-jwt', 'dev-regex', 'dev-timestamp', 'dev-uuid']);

/** 無料の回数（試験では合計 2 回）と、有料の切り替えを確かめる。 */
async function checkGate({ popup, results }) {
  const convert = async (text) => { await popup.fill('#in', text); await pressAndSettle(popup, '[data-action="convert"]'); };
  // 前の確かめで使った回数を消して、入れたばかりの状態から始める。
  await popup.evaluate(() => chrome.storage.local.clear());
  await popup.reload();
  await popup.waitForSelector('#app[data-ready="1"]');
  await popup.selectOption('#kind', 'uppercase');
  await convert('one');
  expect(results, '1 回目は動き、残りが 1 になる', (await popup.inputValue('#out')) === 'ONE' && (await popup.getAttribute('#gate [data-left]', 'data-left')) === '1');
  await convert('two');
  expect(results, '2 回目は動き、残りが 0 になる', (await popup.inputValue('#out')) === 'TWO' && (await popup.getAttribute('#gate', 'data-state')) === 'blocked');
  await convert('three');
  expect(results, '3 回目は動かない（無料の回数を使い切った）', (await popup.inputValue('#out')) === 'TWO');
  await popup.fill('#license-key', 'WRONG-KEY-00000');
  await popup.click('#activate');
  await popup.waitForFunction(() => document.getElementById('license-result').textContent !== '');
  expect(results, '違う鍵では有料にならない', (await popup.getAttribute('#gate', 'data-state')) === 'blocked');
  await popup.fill('#license-key', TEST_KEY);
  await popup.click('#activate');
  await popup.waitForFunction(() => document.getElementById('gate').dataset.state === 'paid');
  await convert('three');
  expect(results, '正しい鍵で有料になり、続けて使える', (await popup.inputValue('#out')) === 'THREE');
  await popup.reload();
  await popup.waitForSelector('#app[data-ready="1"]');
  expect(results, '開き直しても有料のまま', (await popup.getAttribute('#gate', 'data-state')) === 'paid');
}

export async function checkSite({ context, results, base, id, sources }) {
  const page = await context.newPage();
  const errors = [];
  page.on('pageerror', (error) => errors.push(error.message));
  await page.goto(`${base}/site/${id}/`);
  expect(results, '入口のページが開く（題と見出しがある）', (await page.title()).length > 0 && (await page.locator('h1').count()) === 1);
  if (sources.meta.web) {
    await page.waitForSelector('#app[data-ready="1"]');
    if (id === 'text-count') {
      await page.fill('#text', 'こんにちは world');
      await pressAndSettle(page, '[data-action="count"]');
      expect(results, '入口のページの中で、道具が動く', (await page.textContent('[data-stat="chars"]')) === '11');
    } else if (PASTE_ONLY.has(id)) {
      const inner = [];
      await SCENARIOS[id]({ popup: page, results: inner });
      expect(results, '入口のページの中で、道具が動く', inner.length > 0 && inner.every((result) => result.pass), inner.filter((result) => !result.pass).map((result) => result.name).join(' / '));
    }
  }
  if (sources.variants?.length) {
    const variant = sources.variants.find((item) => item.id === 'zenkaku-to-hankaku') ?? sources.variants[0];
    await page.goto(`${base}/site/${id}/t/${variant.id}/`);
    await page.waitForSelector('#app[data-ready="1"]');
    expect(results, '言葉ごとの入口は、その変換が選ばれた状態で開く', (await page.inputValue('#kind')) === variant.id);
    await page.fill('#in', variant.sample);
    await pressAndSettle(page, '[data-action="convert"]');
    expect(results, '言葉ごとの入口で、ページに書いた例と同じ結果が出る', (await page.inputValue('#out')) === variant.result);
    expect(results, 'ページに、変換の例が書いてある', (await page.locator('.example').textContent()).includes(variant.result.split('\n')[0]));
  }
  expect(results, '入口のページにエラーが出ない', errors.length === 0, errors.join(' / '));
  await page.close();
}

export async function checkSmallTools({ out }) {
  let chromium;
  try { ({ chromium } = createRequire(import.meta.url)('playwright')); } catch { throw new Error('Playwright が見つかりません。Chromium のある所で動かしてください。'); }
  mkdirSync(out, { recursive: true });
  const server = await fixtureServer(out);
  const base = `http://127.0.0.1:${server.address().port}`;
  const license = { checkoutUrl: `${base}/checkout`, verifyUrl: `${base}/verify` };
  const built = await buildSmallTools({ out, mode: 'dev', options: { free: { freeUses: 2, periodMs: 0 }, license, priceLabel: { ja: '試験の値段', en: 'test price' } } });
  const report = { checkedAt: new Date().toISOString(), tools: [] };
  for (const item of built) {
    const results = [];
    const dir = path.join(item.dir, 'extension');
    const sources = await smallToolSources(eveThinkTools({ engines: smallToolEngines() }).find((plan) => plan.id === item.id).engine);
    expect(results, '作る側の点検に通る（開発版）', item.problems.length === 0, item.problems.join(' / '));
    const context = await chromium.launchPersistentContext('', {
      channel: 'chromium', headless: true, locale: 'ja-JP', viewport: { width: 1280, height: 800 }, deviceScaleFactor: 1,
      args: [`--disable-extensions-except=${dir}`, `--load-extension=${dir}`, '--lang=ja'], env: { ...process.env, LANGUAGE: 'ja' },
    });
    try {
      const page = await context.newPage();
      await page.goto(`${base}/`);
      const popup = await context.newPage();
      const errors = [];
      popup.on('pageerror', (error) => errors.push(error.message));
      popup.on('console', (message) => { if (message.type() === 'error') errors.push(message.text()); });
      await popup.goto(`chrome-extension://${extensionId(dir)}/popup.html?tabUrl=${encodeURIComponent(`${base}/`)}`);
      await popup.waitForSelector('#app[data-ready="1"]', { timeout: 15_000 });
      expect(results, '拡張機能が入り、画面が開く', (await popup.locator('h1').textContent()) === NOAH_TOOL_COPY[item.id].name.ja, await popup.locator('h1').textContent());
      await SCENARIOS[item.id]({ popup, page, results, base });
      mkdirSync(path.join(item.dir, 'check'), { recursive: true });
      await popup.screenshot({ path: path.join(item.dir, 'check', 'popup-ja-1280x800.png') });
      if (item.id === 'text-tools') await checkGate({ popup, results });
      expect(results, '道具の画面にエラーが出ない', errors.length === 0, errors.join(' / '));
      await checkSite({ context, results, base, id: item.id, sources });
    } catch (error) {
      expect(results, '確かめの途中で止まらない', false, error?.stack ?? error);
    } finally {
      await context.close();
    }
    report.tools.push({ id: item.id, passed: results.filter((result) => result.pass).length, failed: results.filter((result) => !result.pass).length, results });
  }
  server.close();
  writeFileSync(path.join(out, 'check.json'), `${JSON.stringify(report, null, 2)}\n`);
  return report;
}

// ---------------------------------------------------------------------------
// 会社のサイトに並べたページを確かめる（動いているサーバーに、実際の Chromium でつなぐ）
// ---------------------------------------------------------------------------

const GOOD_KEY = 'NT1-CheckSubscription01-0123456789abcdef0123456789abcdef';

/**
 * base は、サイトを出しているサーバー（例: 手元の本番用ビルド http://127.0.0.1:8787）。
 * 前半は、サーバーの本当の答え（売る設定なし）で確かめる。後半は、売る設定と鍵の確かめ先の答えだけをブラウザの中で差し替えて、買う流れを確かめる。
 * 差し替えるのは答えだけで、ページと道具はサーバーから来た本物を使う。Stripe には 1 回もつながない。
 */
export async function checkToolSite({ base, out }) {
  const { chromium } = createRequire(import.meta.url)('playwright');
  const root = `${base.replace(/\/+$/u, '')}/tools`;
  const results = [];
  const errors = [];
  const browser = await chromium.launch();
  const watch = (page) => page.on('pageerror', (error) => errors.push(`${page.url()}: ${error.message}`));
  const count = async (page, text) => { await page.fill('#text', text); await pressAndSettle(page, '[data-action="count"]'); };
  try {
    // 1. 売る設定が無い時（サーバーの本当の答え）
    let context = await browser.newContext({ locale: 'ja-JP' });
    let page = await context.newPage(); watch(page);
    await page.goto(root);
    const links = await page.locator('ul.tools a').evaluateAll((nodes) => nodes.map((node) => node.getAttribute('href')));
    expect(results, '一覧に、道具が 1 つ以上並ぶ', links.length >= 6 && (await page.locator('h1').count()) === 1, String(links.length));
    const statuses = await Promise.all(links.map(async (href) => (await page.request.get(new URL(href, base).href)).status()));
    expect(results, '一覧のリンクは、全部開ける', statuses.every((status) => status === 200), statuses.join(','));
    const sitemap = await (await page.request.get(`${root}/sitemap.xml`)).text();
    const locs = [...sitemap.matchAll(/<loc>([^<]+)<\/loc>/gu)].map((match) => match[1]);
    const sitemapStatuses = await Promise.all(locs.map(async (loc) => (await page.request.get(loc.replace(/^https?:\/\/[^/]+/u, base.replace(/\/+$/u, '')))).status()));
    expect(results, 'サイトマップのページは、全部開ける', locs.length >= 40 && sitemapStatuses.every((status) => status === 200), `${locs.length} 件`);
    if (out) { mkdirSync(out, { recursive: true }); await page.setViewportSize({ width: 390, height: 844 }); await page.screenshot({ path: path.join(out, 'tools-390.png'), fullPage: true }); await page.setViewportSize({ width: 1280, height: 800 }); await page.screenshot({ path: path.join(out, 'tools-1280.png'), fullPage: true }); }
    expect(results, '一覧は、390px の幅で横にはみ出さない', await (async () => { await page.setViewportSize({ width: 390, height: 844 }); return page.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth); })());

    await page.goto(`${root}/text-count`);
    await page.waitForSelector('#app[data-ready="1"]');
    for (let index = 0; index < 7; index += 1) await count(page, 'こんにちは world');
    expect(results, '売る設定が無い間は、道具が回数の上限なしで動く', (await page.textContent('[data-stat="chars"]')) === '11' && (await page.locator('#gate').getAttribute('data-state')) === 'free' && (await page.locator('#gate *').count()) === 0);
    expect(results, '道具のページは、390px の幅で横にはみ出さない', await page.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth));
    await page.goto(`${root}/text-tools/t/zenkaku-to-hankaku`);
    await page.waitForSelector('#app[data-ready="1"]');
    await page.fill('#in', 'ＡＢＣ１２３'); await pressAndSettle(page, '[data-action="convert"]');
    expect(results, '言葉ごとの入口は、その変換が選ばれた状態で開き、動く', (await page.inputValue('#kind')) === 'zenkaku-to-hankaku' && (await page.inputValue('#out')) === 'ABC123');
    for (const id of PASTE_ONLY) {
      const inner = [];
      await page.goto(`${root}/${id}`);
      await page.waitForSelector('#app[data-ready="1"]');
      await SCENARIOS[id]({ popup: page, results: inner });
      expect(results, `「${NOAH_TOOL_COPY[id].name.ja}」が、ページの中で動く`, inner.length > 0 && inner.every((result) => result.pass), inner.filter((result) => !result.pass).map((result) => result.name).join(' / '));
    }
    await page.goto(`${root}/text-count/en`);
    expect(results, '英語のページは、英語で出る', (await page.locator('html').getAttribute('lang')) === 'en' && (await page.locator('h1').textContent()) === 'Character Counter');
    await page.goto(`${root}/legal`); await page.waitForSelector('#out[data-ready="1"]');
    expect(results, '販売者の表示は、「いまは販売していません」と出る', (await page.locator('[data-state="not-selling"]').count()) === 1);
    await page.goto(`${root}/buy`); await page.waitForSelector('#out[data-ready="1"]');
    expect(results, '買うページは、売る設定が無い間はどこへも進まない', page.url() === `${root}/buy` && (await page.locator('[data-state="not-selling"]').count()) === 1);
    await page.goto(`${root}/thanks`); await page.waitForSelector('#out[data-ready="1"]');
    expect(results, '支払いの後のページは、番号が無ければ鍵を出さない', (await page.locator('[data-state="no-session"]').count()) === 1 && (await page.locator('#license-key').count()) === 0);
    await context.close();

    // 2. 売る設定がある時（答えだけを差し替える）
    const selling = { selling: true, priceLabel: { ja: '月 300 円（試験）', en: 'US$2 per month (test)' }, license: { checkoutUrl: 'https://buy.example.test/pay', verifyUrl: `${base.replace(/\/+$/u, '')}/api/tools/license` }, seller: { name: '試験の販売者', contactUrl: 'mailto:seller@example.test', notice: '特定商取引法にもとづく表示（試験）\n2 行目' } };
    const withSales = async () => {
      const made = await browser.newContext({ locale: 'ja-JP' });
      await made.route('**/api/tools/config', (route) => route.fulfill({ json: selling }));
      await made.route('**/api/tools/license', (route) => route.fulfill({ json: JSON.parse(route.request().postData() ?? '{}').key === GOOD_KEY ? { valid: true, until: Date.now() + 30 * 86_400_000 } : { valid: false } }));
      await made.route('**/api/tools/license/claim*', (route) => route.fulfill({ json: new URL(route.request().url()).searchParams.get('session_id') === 'cs_test_CheckSession01' ? { key: GOOD_KEY, until: Date.now() + 30 * 86_400_000 } : { reason: 'not-paid' } }));
      await made.route('https://buy.example.test/**', (route) => route.fulfill({ contentType: 'text/html', body: '<title>pay</title><h1>pay</h1>' }));
      return made;
    };
    context = await withSales(); page = await context.newPage(); watch(page);
    await page.goto(`${root}/text-count`); await page.waitForSelector('#app[data-ready="1"]');
    expect(results, '売る設定がある時は、無料の残りと値段が出る', (await page.locator('#gate [data-left]').getAttribute('data-left')) === '5' && (await page.locator('#gate .price').textContent()).includes('月 300 円（試験）'));
    for (let index = 0; index < 5; index += 1) await count(page, 'あいう');
    await count(page, 'この 6 回目は数えない');
    expect(results, '無料の 5 回を使い切ると止まる（6 回目は動かない）', (await page.locator('#gate').getAttribute('data-state')) === 'blocked' && (await page.textContent('[data-stat="chars"]')) === '3');
    const second = await context.newPage(); watch(second);
    await second.goto(`${root}/text-tools`); await second.waitForSelector('#app[data-ready="1"]');
    expect(results, '無料の回数は、道具ごとに数える（別の道具は 5 回残っている）', (await second.locator('#gate [data-left]').getAttribute('data-left')) === '5');
    await page.fill('#license-key', 'NT1-WrongSubscription-00000000000000000000000000000000'); await page.click('#activate');
    await page.waitForFunction(() => document.getElementById('license-result')?.textContent !== '');
    expect(results, '違う鍵は「使えません」と出て、止まったまま', (await page.textContent('#license-result')) === 'この鍵は使えません。' && (await page.locator('#gate').getAttribute('data-state')) === 'blocked');
    await page.fill('#license-key', GOOD_KEY); await page.click('#activate');
    await page.waitForSelector('#gate[data-state="paid"]');
    await count(page, '有料なら動く');
    expect(results, '正しい鍵で有料になり、道具が動く', (await page.textContent('[data-stat="chars"]')) === '6');
    await second.reload(); await second.waitForSelector('#app[data-ready="1"]');
    expect(results, '鍵は、同じサイトのほかの道具でも効く', (await second.locator('#gate').getAttribute('data-state')) === 'paid');
    await page.goto(`${root}/legal`); await page.waitForSelector('#out[data-ready="1"]');
    const legalText = await page.locator('#out').innerText();
    expect(results, '販売者の表示に、名前・値段・表示の本文が出る', legalText.includes('試験の販売者') && legalText.includes('月 300 円（試験）') && legalText.includes('2 行目') && (await page.locator('#out a[href="mailto:seller@example.test"]').count()) === 1);
    await context.close();

    context = await withSales(); page = await context.newPage(); watch(page);
    await page.goto(`${root}/thanks?session_id=cs_test_Unknown0001`); await page.waitForSelector('#out[data-ready="1"]');
    expect(results, '支払いを確かめられない番号では、鍵を出さない', (await page.locator('[data-state="not-paid"]').count()) === 1 && (await page.locator('#license-key').count()) === 0);
    await page.goto(`${root}/thanks?session_id=cs_test_CheckSession01`); await page.waitForSelector('#out[data-ready="1"]');
    expect(results, '支払いの後のページに、鍵が出る', (await page.inputValue('#license-key')) === GOOD_KEY);
    await page.goto(`${root}/text-count`); await page.waitForSelector('#app[data-ready="1"]');
    expect(results, '支払いの後は、このブラウザの道具がすぐ有料版になる', (await page.locator('#gate').getAttribute('data-state')) === 'paid');
    await page.goto(`${root}/buy`); await page.waitForURL('https://buy.example.test/pay');
    expect(results, '買うページは、決済のページへ進む', (await page.title()) === 'pay');
    await context.close();
    expect(results, 'どのページにもエラーが出ない', errors.length === 0, errors.join(' / '));
  } finally {
    await browser.close();
  }
  const report = { schema: 'noah.small-tools.site-check/1', base, checkedAt: new Date().toISOString(), passed: results.filter((item) => item.pass).length, failed: results.filter((item) => !item.pass).length, results };
  if (out) writeFileSync(path.join(out, 'site-check.json'), `${JSON.stringify(report, null, 2)}\n`);
  return report;
}

// ---------------------------------------------------------------------------

async function main() {
  const [command, ...rest] = process.argv.slice(2);
  const flags = Object.fromEntries(rest.filter((arg) => arg.startsWith('--')).map((arg) => { const [key, ...value] = arg.slice(2).split('='); return [key, value.join('=') || '1']; }));
  if (command === 'plan') {
    const plans = eveThinkTools({ engines: smallToolEngines() });
    const counts = noahToolCounts(plans);
    console.log(`道具の一覧: ${counts.tools} 個（端末の中だけで動く ${counts.deviceOnly} / サーバーや AI が要る ${counts.needServer}）。今ある中身で作れる物: ${counts.buildableNow} 個。`);
    console.log(`分類: ${counts.families.map((family) => `${family.label} ${family.count}`).join('、')}`);
    console.log('\n今作れる物（点の高い順）:');
    for (const plan of plans.filter((item) => item.buildableNow)) console.log(`  ${String(plan.score).padStart(5)}  ${plan.id}  ${plan.label} → ${plan.readyStores.join('・')}`);
    console.log('\n次に中身を作る物（点の高い順、20 個）:');
    for (const plan of noahToolBacklog(plans)) console.log(`  ${String(plan.score).padStart(5)}  ${plan.id}  ${plan.label}（${plan.reasons.map((reason) => `${reason.rule} ${reason.points > 0 ? '+' : ''}${reason.points}`).join('、')}）`);
    return;
  }
  if (command === 'sources') {
    const next = await smallToolSourcesModule();
    if (flags.write) { writeFileSync(SOURCES_MODULE, next); console.log(`書きました: ${path.relative(ROOT, SOURCES_MODULE)}（${next.length} 文字）`); return; }
    let current = '';
    try { current = readFileSync(SOURCES_MODULE, 'utf8'); } catch { /* まだ無い */ }
    if (current !== next) { console.error('道具の中身の写しが古いです。sources --write で作り直してください。'); process.exit(1); }
    console.log('道具の中身の写しは最新です。');
    return;
  }
  if (command === 'site-check') {
    if (!/^https?:\/\//u.test(flags.base ?? '')) { console.error('--base=<サイトを出しているサーバー。例 http://127.0.0.1:8787> が要ります。'); process.exit(2); }
    const report = await checkToolSite({ base: flags.base, out: flags.out ? path.resolve(flags.out) : null });
    for (const result of report.results) console.log(`${result.pass ? 'OK' : 'NG'}  ${result.name}${result.pass || !result.detail ? '' : `: ${result.detail}`}`);
    console.log(`${report.passed} 件合格、${report.failed} 件不合格`);
    if (report.failed) process.exit(1);
    return;
  }
  if (!flags.out) { console.error('--out=<Git の外の dir> が要ります。'); process.exit(2); }
  const out = path.resolve(flags.out);
  if (out === ROOT || out.startsWith(`${ROOT}${path.sep}`)) { console.error('作った物は、リポジトリの外に置きます（--out に Git の外の dir を渡してください）。'); process.exit(2); }
  if (command === 'build') {
    const mode = flags.mode === 'release' ? 'release' : 'dev';
    const options = {
      ...(flags.version ? { version: flags.version } : {}),
      ...(flags['price-ja'] || flags['price-en'] ? { priceLabel: { ja: flags['price-ja'] ?? '', en: flags['price-en'] ?? '' } } : {}),
      ...(flags.checkout || flags.verify ? { license: { checkoutUrl: flags.checkout ?? '', verifyUrl: flags.verify ?? '' } } : {}),
      ...(flags['store-url'] ? { storeUrl: flags['store-url'] } : {}),
      ...(flags.seller || flags.contact || flags.legal ? { seller: { name: flags.seller ?? '', contactUrl: flags.contact ?? '', legalUrl: flags.legal ?? '' } } : {}),
    };
    const built = await buildSmallTools({ out, mode, only: flags.only?.split(','), options });
    for (const item of built) console.log(`${item.id}: 拡張機能 ${item.extensionFiles} ファイル、入口のページ ${item.sitePages} 枚${item.problems.length ? `、直す事 ${item.problems.length} 件` : ''} → ${item.dir}`);
    return;
  }
  if (command === 'check') {
    const report = await checkSmallTools({ out });
    for (const tool of report.tools) {
      console.log(`${tool.failed ? 'NG' : 'OK'}  ${tool.id}: ${tool.passed} 件合格${tool.failed ? `、${tool.failed} 件不合格` : ''}`);
      for (const result of tool.results.filter((item) => !item.pass)) console.log(`      × ${result.name}: ${result.detail ?? ''}`);
    }
    if (report.tools.some((tool) => tool.failed)) process.exit(1);
    return;
  }
  console.error('使い方: noah-small-tools.mjs plan | sources [--write] | build --out=<dir> | check --out=<dir> | site-check --base=<url>');
  process.exit(2);
}

if (process.argv[1] && path.resolve(process.argv[1]) === fileURLToPath(import.meta.url)) await main();
