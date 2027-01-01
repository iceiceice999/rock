// 本番の確かめの道具（scripts/noah-prod-check.mjs）。本人の頼み（2026-11-27）「本番の確かめの道具を、リポジトリの道具にして毎回使えるようにする」。
// ここでは通信しない。画面の一覧の作り方と、書き込む命令が --write 無しでは動かない事だけを確かめる（本番で動かした結果は PR 本文に書く）。
import test from 'node:test';
import { runInNewContext } from 'node:vm';
import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import { existsSync, readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { watchFirstCard, NOAH_FIRST_CARD_LIMIT, noahFirstCardVerdict, noahDeadPresses, noahFirstPaintDark, noahOpeningResponse, noahPagePaths, noahScreenWording } from '../scripts/noah-prod-check.mjs';
import { measureNoahPage, noahTestAccount } from '../scripts/noah-page-measure.mjs';
import { NOAH_SHORT_PAGES } from '../services/sky-web/noah-page-routes.mjs';

const script = fileURLToPath(new URL('../scripts/noah-prod-check.mjs', import.meta.url));
const root = fileURLToPath(new URL('..', import.meta.url));

void test('画面の一覧: app/noah の全部の画面と、星座名の URL。値の要る画面は入れない', () => {
  const paths = noahPagePaths();
  assert.equal(new Set(paths).size, paths.length, '同じ画面を 2 回入れない');
  for (const path of ['/noah', '/noah/learn?guide=help', '/noah?stats=1', '/noah/registration', '/noah/first-earning', '/noah/shared-compute', '/noah/shared-compute/embed']) assert.ok(paths.includes(path), path);
  for (const [short] of NOAH_SHORT_PAGES) assert.ok(paths.includes(short), short);
  assert.ok(paths.includes('/aries'));
  assert.equal(paths.some((path) => path.includes('[')), false, '値の要る画面（[id] など）は、例の値を入れた物だけ');
  assert.ok(!paths.includes('/noah/account'), '公開終了したページは除外する');
  assert.deepEqual(paths.filter((path) => path.startsWith('/noah/review')), []);
  for (const path of paths.filter((one) => one.startsWith('/noah/'))) {
    const { pathname } = new URL(path, 'https://avoado.si');
    const group = pathname === '/noah/shared-compute/embed' ? '/(noah-embed)' : '';
    assert.ok(existsSync(`${root}app${group}${pathname}/page.tsx`), `${path} の page がある`);
  }
  for (const id of ['coconala', 'mr-citations', 'mr-free-article']) {
    assert.ok(paths.includes(`/noah?project=market%3Atool%3A${id}`));
  }
});

void test('書き込む確かめ（受入・一周）は、--write を付けた時だけ動く。知らない命令は動かない', () => {
  for (const command of ['accept', 'loop']) {
    const run = spawnSync(process.execPath, [script, command, 'https://example.invalid'], { encoding: 'utf8', timeout: 30_000 });
    assert.equal(run.status, 2, `${command}: ${run.stderr}`);
    assert.match(run.stderr, /--write/);
  }
  const unknown = spawnSync(process.execPath, [script, 'deploy', 'https://example.invalid'], { encoding: 'utf8', timeout: 30_000 });
  assert.equal(unknown.status, 2);
  assert.match(unknown.stderr, /知らない命令/);
});

// spec-250 の 4.5: 戻るリンクの言葉・旧名・最初から暗い背景を、画面の誤りとして数える。
void test('言葉の誤り: 使わない戻るリンクと旧名を数え、今の言葉は数えない', () => {
  assert.deepEqual(noahScreenWording({ back: ['ホームへ戻る', 'Noahへ戻る', '戻る', 'ライブラリへ戻る'], text: 'ホームへ戻る 使い方 transmission dismissed' }), []);
  assert.deepEqual(noahScreenWording({ back: ['Noahに戻る', 'マーケットへ戻る', '← タイムラインへ戻る'] }),
    ['戻るリンク「Noahに戻る」', '戻るリンク「マーケットへ戻る」', '戻るリンク「← タイムラインへ戻る」']);
  const names = noahScreenWording({ text: 'ADD SKY TO YOUR TOOL\nこのPCのsmis一覧へ' });
  assert.equal(names.length, 2);
  assert.match(names[0], /^旧名「.*smis一覧/);
  assert.match(names[1], /ADD SKY/);
  assert.equal(noahScreenWording({ text: 'Smis Cloud' }).length, 1, '大文字と小文字を区別しない');
  assert.equal(noahScreenWording({ text: 'add  sky' }).length, 1);
  assert.deepEqual(noahScreenWording(), []);
});

void test('最初から暗い: /noah の最初の HTML に background:#080808 の <style> がある時だけ通す', () => {
  assert.equal(noahFirstPaintDark('<html><body><style>html,body{background:#080808;color-scheme:dark}</style><main></main></body></html>'), true);
  assert.equal(noahFirstPaintDark('<style>html, body { background: #080808 }</style>'), true, '空白があってもよい');
  assert.equal(noahFirstPaintDark('<body style="background:#080808"><p>background:#080808</p></body>'), false, '<style> の外は数えない');
  assert.equal(noahFirstPaintDark(''), false);
  // 本当の layout が出す <style> の中身でも通る。
  const layout = readFileSync(new URL('../app/noah/layout.tsx', import.meta.url), 'utf8');
  const css = layout.match(/const NOAH_FIRST_PAINT_STYLE = '([^']+)'/)[1];
  assert.equal(noahFirstPaintDark(`<style>${css}</style>`), true);
});

void test('Eve へすぐ移っても /noah の最初の本文を判定し、読めない時は検査エラーにする', async () => {
  const url = 'https://example.invalid/noah';
  const dark = '<style>html,body{background:#080808}</style>';
  for (const first of [dark, '<html></html>', new Error('本文の取得失敗')]) {
    let intercept, forwarded, aborted;
    const original = { async text() {
      assert.equal(forwarded, undefined);
      if (first instanceof Error) throw first;
      return first;
    } };
    const page = {
      async route(target, handler, options) {
        assert.equal(target, url);
        assert.equal(options.times, 1);
        intercept = handler;
      },
      async goto(target) {
        assert.equal(target, url);
        await intercept({
          async fetch(options) { assert.equal(options.maxRedirects, 0); return original; },
          async fulfill({ response }) { forwarded = response; },
          async abort() { aborted = true; },
        });
        if (aborted) throw new Error('navigation aborted');
        return { text() { throw new Error('navigated away'); } };
      },
    };
    if (first instanceof Error) {
      await assert.rejects(noahOpeningResponse(page, url), /本文の取得失敗/);
      assert.equal(aborted, true);
    } else {
      const { html } = await noahOpeningResponse(page, url);
      assert.equal(forwarded, original);
      assert.equal(noahFirstPaintDark(html), first === dark);
    }
  }
});

void test('画面を測る関数は、「…戻る」のリンクと見える文字を集め、合否の決まりに渡す（ブラウザの中で動く物は、外の物を使わない）', () => {
  const body = measureNoahPage.toString();
  assert.match(body, /back: \[\.\.\.new Set\(back\)\]/);
  assert.match(body, /text: document\.body\?\.innerText/);
  const check = readFileSync(script, 'utf8');
  assert.match(check, /const wording = noahScreenWording\(found\);/);
  assert.match(check, /if \(path === '\/noah'\) firstPaint = noahFirstPaintDark\(/);
  assert.match(check, /!run\.wording\.length;/);
});

// spec-251 の 2.7: 最初のカードまでの時間。3 回の中央値が 2.5 秒を超えたら「遅い」として別に数え、検査全体は落とさない。
void test('最初のカードまでの時間: 3 回の秒数を残し、中央値が 2.5 秒を超えたら slow。遅くても ok は落とさず、カードが出なかった回がある時だけ落とす', () => {
  assert.equal(NOAH_FIRST_CARD_LIMIT, 2.5);
  assert.deepEqual(noahFirstCardVerdict([1.2, 3.4, 0.9]), { ok: true, seconds: [1.2, 3.4, 0.9], median: 1.2, limit: 2.5, slow: false });
  const slow = noahFirstCardVerdict([2.6, 4, 2.4]);
  assert.equal(slow.median, 2.6); assert.equal(slow.slow, true); assert.equal(slow.ok, true);
  assert.equal(noahFirstCardVerdict([2.5, 2.5, 2.5]).slow, false, 'exactly the limit is not slow');
  const missing = noahFirstCardVerdict([1.1, null, 1.3]);
  assert.equal(missing.ok, false); assert.equal(missing.median, 1.2); assert.deepEqual(missing.seconds, [1.1, null, 1.3]);
  assert.equal(noahFirstCardVerdict([null, null, null]).median, null);
  const known = spawnSync(process.execPath, [script, 'first-card-typo', 'https://example.invalid'], { encoding: 'utf8', timeout: 30_000 });
  assert.match(known.stderr, /first-card/, 'the command list names first-card');
});

// W-eve-sns-extension-13: SNS・受け取り箱・切り抜きの画面と、押しても何も起きない所。
void test('SNS・受け取り箱・切り抜きの画面を、毎回測る', () => {
  const paths = noahPagePaths();
  for (const path of ['/noah/sns', '/noah/inbox', '/noah/clips']) assert.ok(paths.includes(path), path);
  assert.match(readFileSync(script, 'utf8'), /flag\('widths'\) \?\? '390,1280'/);
});

void test('押しても何も起きない所: 行き先も処理も無い物だけを数える', () => {
  const button = (extra) => ({ tag: 'button', label: '押す', href: null, anchor: false, type: 'button', form: false, command: false, native: false, ...extra });
  const link = (href, extra) => button({ tag: 'a', label: '開く', href, type: null, ...extra });
  assert.deepEqual(noahDeadPresses([button(), button({ form: true }), button({ type: 'submit' }), button({ tag: 'div', type: null }), link(null), link(''), link('#'), link('#none'), link('javascript:void(0)')]),
    ['button「押す」', 'div「押す」', 'a「開く」', 'a「開く」 href=""', 'a「開く」 href="#"', 'a「開く」 href="#none"', 'a「開く」 href="javascript:void(0)"']);
  assert.deepEqual(noahDeadPresses([button({ type: 'submit', form: true }), button({ type: 'reset', form: true }), button({ command: true }), button({ tag: 'summary', native: true }), link('/noah'), link('https://example.test/#a'), link('mailto:a@example.test'), link('#here', { anchor: true })]), []);
  assert.deepEqual(noahDeadPresses(), []);
  // 数えた物が合否に入り、確かめは何も押さない。
  const check = readFileSync(script, 'utf8');
  assert.match(check, /dead: noahDeadPresses\(found\.idle\)/);
  assert.match(check, /&& !run\.dead\.length &&/);
  const pages = check.slice(check.indexOf('async function pages()'), check.indexOf('export const NOAH_FIRST_CARD_LIMIT'));
  assert.doesNotMatch(pages + measureNoahPage.toString(), /\.(?:click|tap|press|fill|submit|requestSubmit|dispatchEvent)\(/);
});

void test('サインインした試験の人は、手元のサーバーだけで使える（本番の本人にはなりすまさない）', () => {
  for (const origin of ['http://localhost:3202', 'http://127.0.0.1:3000', 'http://[::1]:3000']) {
    assert.deepEqual(noahTestAccount(origin), { 'oai-authenticated-user-id': 'noah-page-check' });
  }
  for (const origin of ['https://avoado.si', 'https://localhost.example.com', 'https://preview.chatgpt.site', 'http://127.0.0.1.example.com']) {
    assert.throws(() => noahTestAccount(origin), /手元のサーバー/u, origin);
  }
});

void test('初回表示は使い方リンクだけで合格にせず、Agent が操作時にも残っていることを確認する', () => {
  const check = readFileSync(script, 'utf8');
  assert.match(check, /const FIRST_CARD = '#noah-collection \[data-agent-pin-grid\] article a\[href\]'/);
  assert.match(check, /path === NOAH_DISCOVER_HREF\) await page\.locator\(FIRST_CARD\)/);
  assert.match(check, /if \(!await page\.locator\(FIRST_CARD\)\.first\(\)\.isVisible\(\)\) throw/);
});

void test('an invisible streaming template is ignored and a single lost frame is reported even after recovery', () => {
  let next, now, shown;
  const window = {};
  const card = {
    checkVisibility: () => shown,
    getBoundingClientRect: () => ({ width: 125, height: 165 }),
  };
  runInNewContext(`(${watchFirstCard.toString()})('article a')`, {
    window, document: { querySelector: () => card },
    requestAnimationFrame: callback => { next = callback; },
    performance: { now: () => now },
  });
  const frame = (time, visible) => { now = time; shown = visible; next(); };
  frame(300, false);
  frame(316, false);
  assert.equal(window.noahCardSample.first, null);
  frame(580, true);
  frame(596, true);
  assert.equal(window.noahCardSample.first, 580);
  assert.equal(window.noahCardSample.lost, null);
  frame(612, false);
  assert.equal(window.noahCardSample.lost, 612);
});
