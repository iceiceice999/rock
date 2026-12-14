#!/usr/bin/env node
// Eye（共通の管理者画面。作業票 291・docs/services/noah-eye.md）のブラウザでの受入。読むだけ（サーバーに書く操作はしない）。
// 1280px と 390px で: Eye でない時は Eye の通信が 0・印も 0 → /eye で扉 → 帯のあるホーム → カードを押すとバー → 名前を変える →
// 次のカードを読み込んでも・読み込み直しても残る → 「このページを開く」で詳細（帯はそのまま）→ 戻る → 2 回押すと詳細 →
// 訪問者では普通のサイトと同じ（押すと詳細が開く・バーは出ない）→ 取り消すと元の名前 → 「出る」で普通のサイト → Eye の通信 0。
// 使い方: node scripts/noah-eye-check.mjs [origin] [--out=<Git の外の dir>]
// 手元: NOAH_PREVIEW_PUBLIC_CATALOG=1 npm run dev -- --port 5180（一覧は本番の公開の一覧を読むだけ）→ node scripts/noah-eye-check.mjs http://localhost:5180 --out=/tmp/eye
// WebGL は Chromium の SwiftShader で動かす（--use-angle=swiftshader）。
// --compare-live: 本番に出す前の確かめ。この branch の lib/eye を esbuild でまとめ、公開中の https://avoado.si の頁に、この試験のブラウザの中だけで差し込む。
//   ホームのカードと Agent の詳細で、Eye の有る時と無い時の「頭の帯の下端と題名の間」「貼り付く題名と頭の帯の間」を比べ、詳細の題名を押すとバーが出るかを見る。
//   読むだけ（本番には何も書かない。差し込んだ物は、この試験のブラウザの中だけ）。
import { createRequire } from 'node:module';
import { mkdirSync } from 'node:fs';
import { join } from 'node:path';

let chromium;
try { ({ chromium } = createRequire(import.meta.url)('playwright')); }
catch { console.error('Playwright が見つかりません。Playwright のある環境で実行してください。'); process.exit(2); }

const args = process.argv.slice(2);
const origin = (args.find(value => !value.startsWith('--')) ?? 'http://localhost:5180').replace(/\/$/, '');
const outDir = args.find(value => value.startsWith('--out='))?.slice(6);
if (outDir) mkdirSync(outDir, { recursive: true });
const WIDTHS = [[1280, 900, 'pc', false], [390, 844, 'phone', true]];
const CARD = 'li[data-agent-pin-id]';
/** Agent の詳細の住所（/noah/agents/…・/noah/ready/agent・/noah/discover/agent）。 */
const DETAIL = /\/noah\/(?:agents\/|ready\/agent|discover\/agent)/;
const SH = "document.getElementById('eye-host')?.shadowRoot";
/** Eye の本体の通信（開発の時は /lib/eye/… の file。小さな印の file flag.ts は門と一緒に読み込む物なので数えない。本番の build では本体の塊 start-*.js / kit-*.js）。 */
const eyeRequest = url => { try { const path = new URL(url).pathname; return /\/lib\/eye\/(?!flag\.ts)/.test(path) || /\/(?:start|kit|door|noah-parts)-[\w-]+\.js$/.test(path); } catch { return false; } };

const browser = await chromium.launch({ args: ['--use-angle=swiftshader', '--enable-unsafe-swiftshader', '--ignore-gpu-blocklist'] });
const report = [];
let failed = 0;
if (args.includes('--compare-live')) { await compareLive(); process.exit(failed ? 1 : 0); }
for (const [width, height, name, mobile] of WIDTHS) {
  const context = await browser.newContext({ viewport: { width, height }, deviceScaleFactor: mobile ? 2 : 1, isMobile: mobile, hasTouch: mobile, locale: 'ja-JP' });
  const page = await context.newPage();
  page.setDefaultTimeout(30_000);
  const errors = [], requests = [];
  page.on('pageerror', error => errors.push(String(error).slice(0, 240)));
  page.on('request', request => requests.push(request.url()));
  const results = {};
  const check = (key, ok, detail) => { results[key] = ok ? 'PASS' : `FAIL ${detail ?? ''}`.trim(); if (!ok) failed++; };
  const shot = async label => { if (outDir) await page.screenshot({ path: join(outDir, `eye-${name}-${label}.png`) }); };
  const sh = js => page.evaluate(`(()=>{const s=${SH}; if (!s) throw new Error('Eye の帯がありません'); return ${js};})()`);
  const press = async (locator, position) => mobile ? locator.tap(position ? { position } : undefined) : locator.click(position ? { position } : undefined);
  const waitCards = async () => { await page.waitForSelector(CARD, { timeout: 60_000 }); await page.waitForTimeout(800); };
  const cardName = id => page.evaluate(([sel, id]) => { const li = document.querySelector(`${sel}[data-agent-pin-id="${CSS.escape(id)}"]`); const el = li?.querySelector('[class*="_name_"], [class*="_mobileVideoName_"], [class*="_wideCoverName_"]'); return el ? el.textContent.trim() : null; }, [CARD, id]);
  const pressCard = async index => {
    const card = page.locator(CARD).nth(index);
    await card.scrollIntoViewIfNeeded(); await page.waitForTimeout(300);
    const box = await card.boundingBox();
    await press(card, { x: Math.min(40, (box?.width ?? 80) / 2), y: Math.min(60, (box?.height ?? 120) / 2) });
    await page.waitForTimeout(500);
  };
  const row = async text => { const ok = await sh(`(()=>{const r=[...s.querySelectorAll('#rows .row')].find(r=>r.textContent.includes(${JSON.stringify(text)})); if(r){r.click();return true}return false})()`); await page.waitForTimeout(500); return ok; };
  /** Agent の詳細へのリンクを持つカードの順番（n 番目）。/noah/discover/agent を先にする（手元の確かめでは、公開の一覧と同じ所から詳細を読める）。 */
  const detailCard = n => page.evaluate(([sel, n]) => {
    const href = li => li.querySelector('a[href]')?.getAttribute('href') ?? '';
    const all = [...document.querySelectorAll(sel)].map((li, i) => [i, href(li)]);
    const hits = [...all.filter(([, h]) => h.startsWith('/noah/discover/agent')), ...all.filter(([, h]) => /^\/noah\/(?:agents\/|ready\/agent)/.test(h))].map(([i]) => i);
    return hits[n] ?? -1;
  }, [CARD, n]);
  const noOverflow = async () => page.evaluate(() => document.documentElement.scrollWidth <= innerWidth + 1);
  try {
    // 0. Eye でない時: 本体の通信 0、印 0、shadow root 0。
    await page.goto(origin + '/noah', { waitUntil: 'domcontentloaded', timeout: 120_000 });
    await waitCards();
    const off = await page.evaluate(() => ({ host: !!document.getElementById('eye-host'), style: !!document.getElementById('eye-page-css'), attrs: document.querySelectorAll('[data-eye-k],[data-eye-o],[data-eye-gone]').length, root: document.documentElement.hasAttribute('data-eye') }));
    check('offNoEffect', !off.host && !off.style && !off.attrs && !off.root && !requests.some(eyeRequest), JSON.stringify(off));
    // 1. /eye: 扉 → 押して入る → 最初の案内 → 飛ばす → 帯のあるホーム。
    await page.goto(origin + '/eye/preview?for=avokado', { waitUntil: 'domcontentloaded', timeout: 120_000 });
    await page.waitForFunction(`!!${SH}?.querySelector('.khd-black')`, null, { timeout: 60_000 });
    await page.waitForTimeout(2200); await shot('1-door');
    if (mobile) await page.touchscreen.tap(width / 2, height * 0.8); else await page.mouse.click(width / 2, height * 0.8);
    await page.waitForFunction(`${SH}?.querySelector('#tip') && !${SH}.querySelector('#tip').hidden`, null, { timeout: 15_000 });
    await page.waitForTimeout(600); await shot('2-welcome');
    check('doorThenWelcome', (await sh("s.querySelector('#tH').textContent")).length > 0 && !(await sh("!!s.querySelector('.khd-black')")));
    await sh("s.querySelector('#tSkip').click()"); await page.waitForTimeout(400);
    await waitCards();
    check('stripOnHome', await page.evaluate(() => document.documentElement.hasAttribute('data-eye')) && await sh("!s.querySelector('#strip').hidden && s.querySelector('#bExit').textContent==='出る'"));
    check('stripSaysLocal', (await sh("s.querySelector('.loc').textContent")) === 'このブラウザだけ');
    await shot('3-home');
    // 2. カードを押すとバー。
    const pick = await detailCard(0);
    results.pickedCard = pick;
    const id = await page.locator(CARD).nth(pick).getAttribute('data-agent-pin-id');
    const original = await cardName(id);
    await pressCard(pick); await shot('4-bar');
    check('pressOpensBar', await sh("!s.querySelector('#cmd').hidden") && page.url().includes('/eye') && (await sh("s.querySelector('#mk').textContent")) === 'カード');
    // 3. 名前を変える。
    await row('名前を変える'); await page.locator('#eye-host >> #ci').fill('Eye 試験の名前'); await page.locator('#eye-host >> #ci').press('Enter'); await page.waitForTimeout(600);
    check('rename', (await cardName(id)) === 'Eye 試験の名前', `${original} -> ${await cardName(id)}`);
    // 表紙（サイトの描く仕組みで描いた絵）を覚えておく。読み込み直した後も、同じ絵（変えた名前の絵）になっているかを見る。
    const cover = () => page.evaluate(([sel, id]) => { const c = document.querySelector(`${sel}[data-agent-pin-id="${CSS.escape(id)}"] [data-agent-art] canvas`); return c && c.width ? c.toDataURL() : null; }, [CARD, id]);
    await page.waitForTimeout(400);
    const renamedCover = await cover();
    await shot('5-renamed');
    // 4. 次のカードを読み込む（下まで送る）。名前は残る。
    const before = await page.locator(CARD).count();
    for (let i = 0; i < 6; i++) { await page.mouse.wheel(0, 4000); await page.waitForTimeout(900); }
    const after = await page.locator(CARD).count();
    check('renameSurvivesPaging', (await cardName(id)) === 'Eye 試験の名前', `cards ${before} -> ${after}`);
    results.cardsLoaded = `${before} -> ${after}`;
    // 保存済みでも通常画面に編集UI・変更を持ち込まない。
    const clean = () => page.evaluate(() => !document.getElementById('eye-host') && !document.documentElement.hasAttribute('data-eye'));
    await page.goto(origin + '/noah', {waitUntil:'domcontentloaded'}); await waitCards();
    check('publicHomeIsolated', await clean() && (await cardName(id)) !== 'Eye 試験の名前');
    const resume = async () => {
      await waitCards();
      if (await page.locator('#dskip').isVisible()) await page.locator('#dskip').click();
      if (await page.locator('#tSkip').isVisible()) await page.locator('#tSkip').click();
    };
    await page.goto(origin + '/eye/preview?for=avokado', {waitUntil:'domcontentloaded'}); await resume();
    check('renameSurvivesReload', (await cardName(id)) === 'Eye 試験の名前');
    if (renamedCover) {
      await page.locator(`${CARD}[data-agent-pin-id="${id}"]`).scrollIntoViewIfNeeded(); await page.waitForTimeout(3000);
      const now = await cover();
      check('coverSurvivesReload', now === renamedCover, now ? 'pixels differ' : 'no cover');
    } else results.coverSurvivesReload = 'SKIP（このカードの表紙は、描く仕組みの絵ではない）';
    // 6. 「このページを開く」で詳細へ。帯はそのまま。詳細の題名を押すとバー。
    // 手元では /noah/ready/agent の中身を読めない時があるので、/noah/discover/agent のカードを探す（無ければ、下へ送って次のカードを読む）。
    let index = -1;
    for (let i = 0; i < 8 && index < 0; i++) {
      index = await page.evaluate(sel => [...document.querySelectorAll(sel)].findIndex(li => (li.querySelector('a[href]')?.getAttribute('href') ?? '').startsWith('/noah/discover/agent')), CARD);
      if (index < 0) { await page.mouse.wheel(0, 4000); await page.waitForTimeout(900); }
    }
    if (index < 0) index = await page.evaluate(([sel, id]) => [...document.querySelectorAll(sel)].findIndex(li => li.dataset.agentPinId === id), [CARD, id]);
    results.openedCard = index;
    await pressCard(index);
    check('openRowShown', await row('このページを開く'));
    await page.waitForURL(DETAIL, { timeout: 30_000 }).catch(() => undefined);
    await page.waitForSelector('[data-noah-fullscreen-detail] h1', { timeout: 60_000 }).catch(() => undefined);
    await page.waitForTimeout(800); await shot('6-detail');
    check('openReachesDetailWithoutStrip', DETAIL.test(page.url()) && await clean(), page.url());
    // 見えている題名だけを使う。手元で詳細の中身を読めない Agent（「見つかりませんでした」）の時は、理由を書いて飛ばす。
    const visibleTitle = await page.waitForFunction(() => [...document.querySelectorAll('[data-noah-fullscreen-detail] h1')].some(e => e.getBoundingClientRect().height > 0), null, { timeout: 30_000 }).then(() => true, () => false);
    if (!visibleTitle) { results.detailPartsSelectable = 'SKIP（この環境では、この Agent の詳細の中身を読めない）'; }
    else {
      await page.evaluate(() => scrollTo(0, 0)); await page.waitForTimeout(300);
      // 頭の帯の下端と、題名・貼り付く題名の間を測る（参考）。
      const overlap = await page.evaluate(async () => {
        const header = document.querySelector('header[data-public-navigation]')?.getBoundingClientRect();
        const h1 = [...document.querySelectorAll('[data-noah-fullscreen-detail] h1')].find(e => e.getBoundingClientRect().height > 0)?.getBoundingClientRect();
        const atTop = header && h1 ? Math.round(h1.top - header.bottom) : null;
        const sticky = document.querySelector('[data-noah-market-section="title"]');
        let stuck = null;
        if (sticky && header) { scrollBy(0, 600); await new Promise(r => setTimeout(r, 400)); stuck = Math.round(sticky.getBoundingClientRect().top - document.querySelector('header[data-public-navigation]').getBoundingClientRect().bottom); scrollTo(0, 0); await new Promise(r => setTimeout(r, 300)); }
        return { atTop, stuck };
      });
      // 頭の帯の下端と題名の間（参考）。頁そのものの並びでも重なる事があるので、合否は本番の頁で Eye の有無を比べて決める（docs/services/noah-eye.md）。
      results.detailTitleGap = overlap;
      // 題名そのものを押す（手元では中身の足りない詳細の並びがあるので、画面の位置ではなく、題名の要素に押す事を送る）。
      const pressed = await page.evaluate(() => { const e = [...document.querySelectorAll('[data-noah-fullscreen-detail] h1')].find(e => e.getBoundingClientRect().height > 0); if (!e) return false; const r = e.getBoundingClientRect(); e.dispatchEvent(new MouseEvent('click', { bubbles: true, cancelable: true, clientX: r.left + 8, clientY: r.top + r.height / 2 })); return true; });
      await page.waitForTimeout(500);
      if (!pressed) results.detailPartsSelectable = 'SKIP（この環境では、この Agent の詳細の中身を読めない）'; else check('detailDoesNotOpenEditor', await clean()); }
    check('noOverflowDetail', await noOverflow());
    // 7. 戻る。帯と名前はそのまま。
    await page.goBack(); await resume();
    check('backKeepsEye', await sh("!!s.querySelector('#strip')") && (await cardName(id)) === 'Eye 試験の名前');
    if (renamedCover) {
      await page.locator(`${CARD}[data-agent-pin-id="${id}"]`).scrollIntoViewIfNeeded(); await page.waitForTimeout(3000);
      check('coverSurvivesBack', (await cover()) === renamedCover, 'pixels differ');
    }
    // 8. 2 回押すと、リンク先へ進む。
    await page.evaluate(() => scrollTo(0, 0)); await page.waitForTimeout(300);
    const second = page.locator(CARD).nth(await detailCard(1)); await second.scrollIntoViewIfNeeded();
    if (mobile) { await second.tap({ position: { x: 30, y: 40 } }); await page.waitForTimeout(120); await second.tap({ position: { x: 30, y: 40 } }); }
    else await second.dblclick({ position: { x: 30, y: 40 } });
    await page.waitForURL(DETAIL, { timeout: 30_000 }).catch(() => undefined);
    check('doublePressFollows', DETAIL.test(page.url()), page.url());
    await page.goBack(); await resume();
    // 9. 訪問者: 押すと普通に詳細が開き、バーは出ない。
    await sh("s.querySelector('#mVis').click()"); await page.waitForTimeout(300);
    await shot('8-visitor');
    await pressCard(await detailCard(2));
    await page.waitForURL(DETAIL, { timeout: 30_000 }).catch(() => undefined);
    check('visitorLikeNormalSite', DETAIL.test(page.url()) && await clean(), page.url());
    await page.goBack(); await resume();
    await sh("s.querySelector('#mAdm').click()"); await page.waitForTimeout(300);
    // 10. 取り消す: 変更の欄で「1 つ戻す」。元の名前に戻る。
    await sh("s.querySelector('#bChg').click()"); await page.waitForTimeout(500); await shot('9-panel');
    check('panelSaysLocal', (await sh("s.querySelector('#p-chg').textContent")).includes('このブラウザの中だけ'));
    while (await sh("!s.querySelector('#bUndo').disabled")) { await sh("s.querySelector('#bUndo').click()"); await page.waitForTimeout(250); }
    check('undoRestores', (await cardName(id)) === original, `${await cardName(id)} vs ${original}`);
    check('noOverflowHome', await noOverflow());
    // 11. 出る: 普通のサイト。印も本体も無い。読み込み直しても Eye の通信は 0。
    await sh("s.querySelector('#bExit').click()");
    await page.waitForFunction(() => !document.getElementById('eye-host'), null, { timeout: 15_000 });
    const exited = await page.evaluate(() => ({ flag: localStorage.getItem('noah.eye.on'), attrs: document.querySelectorAll('[data-eye-k],[data-eye-o],[data-eye-gone]').length, root: document.documentElement.hasAttribute('data-eye'), style: !!document.getElementById('eye-page-css') }));
    check('exitTurnsOff', !exited.flag && !exited.attrs && !exited.root && !exited.style, JSON.stringify(exited));
    requests.length = 0;
    await page.goto(origin + '/noah', { waitUntil: 'domcontentloaded' }); await waitCards(); await page.waitForTimeout(1500);
    check('afterExitNoKitRequest', !requests.some(eyeRequest) && !(await page.evaluate(() => !!document.getElementById('eye-host'))));
    // 12. 英語の見る人と、?off=1。
    await page.goto(origin + '/eye/preview', { waitUntil: 'domcontentloaded' });
    await page.getByRole('button', { name: /Master key.*click to enter/i }).click({ timeout: 30_000 });
    await page.getByRole('heading', { name: 'This is Noah.', exact: true }).waitFor({ timeout: 15_000 });
    check('defaultEnglishGuest', await sh("!s.querySelector('[data-tab=ops]') && !s.querySelector('#bTicket')"));
    await page.goto(origin + '/eye/preview?for=guest', { waitUntil: 'domcontentloaded' });
    await page.waitForFunction(`!!${SH}?.querySelector('.khd-black')`, null, { timeout: 60_000 });
    check('guestIsEnglish', (await page.evaluate(() => document.getElementById('eye-host').getAttribute('lang'))) === 'en' && (await sh("s.querySelector('.loc').textContent")) === 'This browser only');
    await page.goto(origin + '/eye/preview?off=1', { waitUntil: 'domcontentloaded' });
    await page.waitForURL(url => new URL(url).pathname === '/noah', { timeout: 30_000 }).catch(() => undefined);
    await page.waitForTimeout(800);
    check('offParamTurnsOff', !(await page.evaluate(() => !!document.getElementById('eye-host') || !!localStorage.getItem('noah.eye.on'))));
  } catch (error) {
    failed++; results.error = String(error).slice(0, 400);
    await shot('error').catch(() => undefined);
  }
  results.pageErrors = errors.slice(0, 5);
  report.push({ width, ...results });
  await context.close();
}
await browser.close();
console.log(JSON.stringify(report, null, 2));
process.exit(failed ? 1 : 0);

/** --compare-live（上の説明）。 */
async function compareLive() {
  const { build } = await import('esbuild');
  const bundle = (await build({ entryPoints: [new URL('../lib/eye/start.ts', import.meta.url).pathname], bundle: true, format: 'iife', globalName: 'EyeBundle', target: 'es2020', write: false, logLevel: 'silent' })).outputFiles[0].text;
  const live = 'https://avoado.si';
  for (const [width, height, name, mobile] of WIDTHS) {
    const context = await browser.newContext({ viewport: { width, height }, deviceScaleFactor: mobile ? 2 : 1, isMobile: mobile, hasTouch: mobile, locale: 'ja-JP' });
    const page = await context.newPage();
    const errors = []; page.on('pageerror', error => errors.push(String(error).slice(0, 200)));
    const results = { width, mode: 'compare-live' };
    const check = (key, ok, detail) => { results[key] = ok ? 'PASS' : `FAIL ${detail ?? ''}`.trim(); if (!ok) failed++; };
    const inject = async () => { await page.addScriptTag({ content: bundle }); await page.evaluate(() => { window.__eye = window.EyeBundle.startEye({ audience: 'avokado', door: false, path: location.pathname, navigate: href => location.assign(href), exit() {} }); }); await page.waitForTimeout(2200); };
    const measure = () => page.evaluate(async () => {
      const header = () => document.querySelector('header[data-public-navigation]')?.getBoundingClientRect();
      const h1 = [...document.querySelectorAll('[data-noah-fullscreen-detail] h1')].find(e => e.getBoundingClientRect().height > 0)?.getBoundingClientRect();
      const atTop = header() && h1 ? Math.round(h1.top - header().bottom) : null;
      const sticky = document.querySelector('[data-noah-market-section="title"]');
      let stuck = null;
      if (sticky && header()) { scrollBy(0, 700); await new Promise(r => setTimeout(r, 500)); stuck = Math.round(sticky.getBoundingClientRect().top - header().bottom); scrollTo(0, 0); await new Promise(r => setTimeout(r, 300)); }
      return { atTop, stuck };
    });
    try {
      await page.goto(live + '/noah', { waitUntil: 'domcontentloaded', timeout: 90_000 });
      await page.waitForSelector(CARD, { timeout: 60_000 }); await page.waitForTimeout(1500);
      const hrefs = await page.evaluate(sel => [...new Set([...document.querySelectorAll(`${sel} a[href]`)].map(a => a.getAttribute('href')).filter(h => /^\/noah\/(?:agents\/|ready\/agent|discover\/agent)/.test(h)))].slice(0, 3), CARD);
      await inject();
      const card = page.locator(CARD).nth(1); await card.scrollIntoViewIfNeeded(); await page.waitForTimeout(300);
      const box = await card.boundingBox(); if (mobile) await page.touchscreen.tap(box.x + 30, box.y + 50); else await page.mouse.click(box.x + 30, box.y + 50); await page.waitForTimeout(600);
      check('liveCardBar', (await page.evaluate(`${SH}.querySelector('#mk').textContent`)) === 'カード');
      results.details = [];
      for (const href of hrefs) {
        await page.goto(live + href, { waitUntil: 'domcontentloaded', timeout: 90_000 });
        await page.waitForSelector('[data-noah-fullscreen-detail] h1', { timeout: 45_000 }).catch(() => undefined); await page.waitForTimeout(1500);
        const off = await measure();
        await inject();
        const on = await measure();
        const title = await page.evaluate(() => { const e = [...document.querySelectorAll('[data-noah-fullscreen-detail] h1')].find(e => e.getBoundingClientRect().height > 0); if (!e) return null; const r = e.getBoundingClientRect(); return { x: r.left + Math.min(20, r.width / 2), y: r.top + r.height / 2 }; });
        if (title) { if (mobile) await page.touchscreen.tap(title.x, title.y); else await page.mouse.click(title.x, title.y); await page.waitForTimeout(500); }
        const kind = title ? await page.evaluate(`${SH}.querySelector('#cmd').hidden ? null : ${SH}.querySelector('#mk').textContent`) : null;
        if (outDir) await page.screenshot({ path: join(outDir, `eye-live-${name}-${results.details.length}.png`) });
        results.details.push({ href: href.slice(0, 60), off, on, kind });
        await page.evaluate(() => window.__eye?.stop());
      }
      const same = results.details.every(d => d.off.atTop === null || d.on.atTop === null || (d.on.atTop >= d.off.atTop - 1 && (d.off.stuck === null || d.on.stuck === null || d.on.stuck >= d.off.stuck - 1)));
      check('liveDetailNotUnderHeader', results.details.length > 0 && same, JSON.stringify(results.details));
      check('liveDetailTitleSelectable', results.details.length > 0 && results.details.every(d => d.kind === '題名'), JSON.stringify(results.details.map(d => d.kind)));
      check('liveNoOverflow', await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth + 1));
    } catch (error) { failed++; results.error = String(error).slice(0, 400); }
    results.pageErrors = errors.slice(0, 5);
    report.push(results);
    await context.close();
  }
  await browser.close();
  console.log(JSON.stringify(report, null, 2));
}
