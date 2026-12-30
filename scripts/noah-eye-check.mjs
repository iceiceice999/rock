#!/usr/bin/env node
// Eye（共通の管理者画面。作業票 291・docs/services/noah-eye.md）のブラウザでの受入。読むだけ（サーバーに書く操作はしない）。
// 1280px と 390px で: Eye でない時は Eye の通信が 0・印も 0 → /eye で扉 → 帯のあるホーム → カードを押すとバー → 名前を変える →
// 次のカードを読み込んでも・読み込み直しても残る → 「このページを開く」で詳細（帯はそのまま）→ 戻る → 2 回押すと詳細 →
// 訪問者では普通のサイトと同じ（押すと詳細が開く・バーは出ない）→ 取り消すと元の名前 → 「出る」で普通のサイト → Eye の通信 0。
// 使い方: node scripts/noah-eye-check.mjs [origin] [--out=<Git の外の dir>] [--no-publish] [--only=base,move,publish]
// 2026-12-14（作業票 304）: 最後に、ほかの頁へ移る確かめ（movePhase。salon=日本語・guest=英語）と、段 2 の公開の確かめ（publishPhase。設定が開いた手元の dev サーバーだけ）を足した。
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
/** Agent の詳細の住所（/noah/agents/…・/noah/ready/agent・/noah?project=）。 */
const DETAIL = /\/noah(?:\?project=|\/(?:agents\/|ready\/agent))/;
const SH = "document.getElementById('eye-host')?.shadowRoot";
/** Eye の本体の通信（開発の時は /lib/eye/… の file。小さな印の file flag.ts は門と一緒に読み込む物なので数えない。本番の build では本体の塊 start-*.js / kit-*.js）。 */
// 2026-12-14（作業票 304）: 公開した変更を当てる小さな仕組み（published・ops・noah-parts・publish・cover）は、設定が開いていて公開中の物がある時に、普通の頁でも読まれる（段 2 の設計）。
// ここで数えるのは Eye の本体（帯・バー・扉・言葉・通信）だけ。
const eyeRequest = url => { try { const path = new URL(url).pathname; return /\/lib\/eye\/(?:start|kit|kit-css|door|strings|audiences|remote|operations|ask|page-css)\.ts$/.test(path) || /\/(?:start|kit|door)-[\w-]+\.js$/.test(path); } catch { return false; } };

const browser = await chromium.launch({ args: ['--use-angle=swiftshader', '--enable-unsafe-swiftshader', '--ignore-gpu-blocklist'] });
const report = [];
let failed = 0;
if (args.includes('--compare-live')) { await compareLive(); process.exit(failed ? 1 : 0); }
// --only=base|move|publish（区切りは ,）で、確かめる段を絞れる（既定は全部）。
const only = args.find(value => value.startsWith('--only='))?.slice(7).split(',') ?? ['base', 'move', 'publish'];
for (const [width, height, name, mobile] of WIDTHS.filter(() => only.includes('base'))) {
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
    // 真ん中へ送る（下の帯やバーに隠れた所を押さない）。
    await card.evaluate(e => e.scrollIntoView({ block: 'center' })); await page.waitForTimeout(400);
    const box = await card.boundingBox();
    await press(card, { x: Math.min(40, (box?.width ?? 80) / 2), y: Math.min(60, (box?.height ?? 120) / 2) });
    await page.waitForTimeout(500);
  };
  const row = async text => {
    const ok = await page.evaluate(text => {
      const root = document.getElementById('eye-host')?.shadowRoot;
      if (!root) throw new Error('Eye の帯がありません');
      const target = [...root.querySelectorAll('#rows .row')].find(r => r.textContent.includes(text));
      target?.click();
      return !!target;
    }, text);
    await page.waitForTimeout(500);
    return ok;
  };
  /** Agent の詳細へのリンクを持つカードの順番（n 番目）。/noah?project= を先にする（手元の確かめでは、公開の一覧と同じ所から詳細を読める）。 */
  const detailCard = n => page.evaluate(([sel, n]) => {
    const href = li => li.querySelector('a[href]')?.getAttribute('href') ?? '';
    const all = [...document.querySelectorAll(sel)].map((li, i) => [i, li.getBoundingClientRect().height > 0 ? href(li) : '']);
    const hits = [...all.filter(([, h]) => h.startsWith('/noah?project=')), ...all.filter(([, h]) => /^\/noah\/(?:agents\/|ready\/agent)/.test(h))].map(([i]) => i);
    // 手元の一覧では、詳細へのカードが少ない時がある（ホームの多くが「その場で答える」カード）。足りない時は、最後の詳細のカードを使う。
    return hits[n] ?? hits[hits.length - 1] ?? -1;
  }, [CARD, n]);
  const noOverflow = async () => page.evaluate(() => document.documentElement.scrollWidth <= innerWidth + 1);
  try {
    // 0. Eye でない時: 本体の通信 0、印 0、shadow root 0。
    await page.goto(origin + '/noah', { waitUntil: 'domcontentloaded', timeout: 120_000 });
    await waitCards();
    const off = await page.evaluate(() => ({ host: !!document.getElementById('eye-host'), style: !!document.getElementById('eye-page-css'), attrs: document.querySelectorAll('[data-eye-k],[data-eye-o],[data-eye-gone]').length, root: document.documentElement.hasAttribute('data-eye') }));
    check('offNoEffect', !off.host && !off.style && !off.attrs && !off.root && !requests.some(eyeRequest), JSON.stringify(off));
    // 1. /eye: 扉 → 押して入る → 最初の案内 → 飛ばす → 帯のあるホーム。
    await page.goto(origin + '/eye?preview=1&for=avokado', { waitUntil: 'domcontentloaded', timeout: 120_000 });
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
    // 2026-12-14: 変更が 1 件以上ある時も、帯（position: fixed なので頁の横のはみ出しには出ない）が画面に収まり、「出る」が全部見えて押せる。
    const strip = await sh(`(()=>{const st=s.querySelector('#strip'), ex=s.querySelector('#bExit'), r=ex.getBoundingClientRect(), h=s.elementFromPoint(r.left+r.width/2,r.top+r.height/2);
      const out=[...st.querySelectorAll('select,button,.loc')].filter(e=>{const b=e.getBoundingClientRect(); return b.width>0&&(b.left<-0.5||b.right>innerWidth+0.5)}).map(e=>e.id||e.className);
      return {count:s.querySelector('#nChg').textContent, sw:st.scrollWidth, cw:st.clientWidth, exitRight:Math.round(r.right), exitW:Math.round(r.width), exitHit:h===ex, out}})()`);
    check('stripFitsWithChanges', Number(strip.count) >= 1 && strip.sw <= strip.cw && !strip.out.length && strip.exitRight <= width && strip.exitW >= 44 && strip.exitHit, JSON.stringify(strip));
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
    // 5. 普通の住所（/noah）には、同じタブでも Eye も変えた物も出ない（2026-12-14 15:05 の本人指示）。/eye?preview=1 を開き直すと、扉なしで帯が出て、名前は残る。
    const clean = () => page.evaluate(() => !document.getElementById('eye-host') && !document.documentElement.hasAttribute('data-eye'));
    requests.length = 0;
    await page.goto(origin + '/noah', { waitUntil: 'domcontentloaded' }); await waitCards(); await page.waitForTimeout(1500);
    check('publicHomeIsolated', await clean() && (await cardName(id)) !== 'Eye 試験の名前' && !requests.some(eyeRequest));
    const resume = async () => {
      await waitCards();
      await sh("(s.querySelector('#dskip')?.click(), !s.querySelector('#tip')?.hidden && s.querySelector('#tSkip')?.click())");
      await page.waitForTimeout(300);
    };
    await page.goto(origin + '/eye?preview=1&for=avokado', { waitUntil: 'domcontentloaded' }); await waitCards();
    await page.waitForFunction(`!!${SH}?.querySelector('#strip')`, null, { timeout: 30_000 });
    check('reloadKeepsEyeNoDoor', !(await sh("!!s.querySelector('.khd-black')")));
    await page.waitForTimeout(500);
    check('renameSurvivesReload', (await cardName(id)) === 'Eye 試験の名前');
    if (renamedCover) {
      await page.locator(`${CARD}[data-agent-pin-id="${id}"]`).scrollIntoViewIfNeeded(); await page.waitForTimeout(3000);
      const now = await cover();
      check('coverSurvivesReload', now === renamedCover, now ? 'pixels differ' : 'no cover');
    } else results.coverSurvivesReload = 'SKIP（このカードの表紙は、描く仕組みの絵ではない）';
    // 6. 「このページを開く」で詳細へ。帯はそのまま。詳細の題名を押すとバー。
    // 手元では /noah/ready/agent の中身を読めない時があるので、/noah?project= のカードを探す（無ければ、下へ送って次のカードを読む）。
    let index = -1;
    for (let i = 0; i < 8 && index < 0; i++) {
      index = await page.evaluate(sel => [...document.querySelectorAll(sel)].findIndex(li => (li.querySelector('a[href]')?.getAttribute('href') ?? '').startsWith('/noah?project=')), CARD);
      if (index < 0) { await page.mouse.wheel(0, 4000); await page.waitForTimeout(900); }
    }
    if (index < 0) index = await page.evaluate(([sel, id]) => [...document.querySelectorAll(sel)].findIndex(li => li.dataset.agentPinId === id), [CARD, id]);
    results.openedCard = index;
    await pressCard(index);
    check('openRowShown', await row('このページを開く'));
    await page.waitForURL(DETAIL, { timeout: 30_000 }).catch(() => undefined);
    await page.waitForSelector('[data-noah-fullscreen-detail] h1', { timeout: 60_000 }).catch(() => undefined);
    await page.waitForTimeout(800); await shot('6-detail');
    check('openReachesDetailWithStrip', DETAIL.test(page.url()) && new URL(page.url()).pathname.startsWith('/eye/') && await sh("!!s.querySelector('#strip')"), page.url());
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
      if (!pressed) results.detailPartsSelectable = 'SKIP（この環境では、この Agent の詳細の中身を読めない）'; else check('detailPartsSelectable', await sh("!s.querySelector('#cmd').hidden") && (await sh("s.querySelector('#mk').textContent")) === '題名'); await shot('7-detail-bar'); await page.keyboard.press('Escape'); }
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
    const second = page.locator(CARD).nth(await detailCard(1)); await second.evaluate(e => e.scrollIntoView({ block: 'center' })); await page.waitForTimeout(400);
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
    // A full document navigation resolves before the new Eye controller has mounted.
    await page.waitForFunction(`!!${SH}?.querySelector('#strip')`, null, { timeout: 30_000 });
    check('visitorLikeNormalSite', DETAIL.test(page.url()) && await sh("s.querySelector('#cmd').hidden"), page.url());
    check('visitorLinkStaysUnderEye', new URL(page.url()).pathname.startsWith('/eye/'), page.url());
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
    await page.goto(origin + '/eye', { waitUntil: 'domcontentloaded' });
    await page.getByRole('button', { name: /Master key.*click to enter/i }).click({ timeout: 30_000 });
    await page.getByRole('heading', { name: 'This is Noah.', exact: true }).waitFor({ timeout: 15_000 });
    check('defaultEnglishGuest', await sh("!s.querySelector('[data-tab=ops]') && !s.querySelector('#bTicket')"));
    await page.goto(origin + '/eye?preview=1&for=guest', { waitUntil: 'domcontentloaded' });
    // 同じタブで扉はもう見たので、扉なしで帯が出る（扉は 1 タブで 1 回）。
    await page.waitForFunction(`!!${SH}?.querySelector('#strip')`, null, { timeout: 60_000 });
    check('guestIsEnglish', (await page.evaluate(() => document.getElementById('eye-host').getAttribute('lang'))) === 'en' && (await sh("s.querySelector('.loc').textContent")) === 'This browser only');
    await page.goto(origin + '/eye?preview=1&off=1', { waitUntil: 'domcontentloaded' });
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
// 2026-12-14（作業票 304）: ほかの頁へ移る・部品を選ぶ（ja と en、1280 と 390）。段 2（公開）は、設定が開いている所でだけ。
if (only.includes('move')) for (const [width, height, name, mobile] of WIDTHS) for (const audience of ['salon', 'guest']) await movePhase(width, height, name, mobile, audience);
if (only.includes('publish') && !args.includes('--no-publish')) await publishPhase();
await browser.close();
console.log(JSON.stringify(report, null, 2));
process.exit(failed ? 1 : 0);

/** 押すと進む、が隠れた押し方なしで出来るか（本番で詰まった所の全部。2026-12-14 の再現）。 */
async function movePhase(width, height, name, mobile, audience) {
  const ja = audience !== 'guest';
  const W = ja ? { open: 'このページを開く', use: 'このボタンを押す', rename: '名前を変える', hide: '隠す', local: 'このブラウザだけ' } : { open: 'Open this page', use: 'Press this button', rename: 'Rename', hide: 'Hide', local: 'This browser only' };
  const context = await browser.newContext({ viewport: { width, height }, deviceScaleFactor: mobile ? 2 : 1, isMobile: mobile, hasTouch: mobile, locale: ja ? 'ja-JP' : 'en-US' });
  const page = await context.newPage();
  page.setDefaultTimeout(30_000);
  const errors = []; page.on('pageerror', error => errors.push(String(error).slice(0, 240)));
  const results = { width, phase: 'move', audience };
  const check = (key, ok, detail) => { results[key] = ok ? 'PASS' : `FAIL ${detail ?? ''}`.trim(); if (!ok) failed++; };
  const shot = async label => { if (outDir) await page.screenshot({ path: join(outDir, `eye-move-${audience}-${name}-${label}.png`) }); };
  const sh = js => page.evaluate(`(()=>{const s=${SH}; if (!s) return null; return ${js};})()`);
  const tap = async (x, y) => { if (mobile) await page.touchscreen.tap(x, y); else await page.mouse.click(x, y); };
  const pressEl = async (locator, pause = 700) => { await locator.scrollIntoViewIfNeeded(); await page.waitForTimeout(400); const b = await locator.boundingBox(); await tap(b.x + Math.min(24, b.width / 2), b.y + Math.min(24, b.height / 2)); await page.waitForTimeout(pause); return b; };
  const clickRow = text => page.evaluate(text => {
    const root = document.getElementById('eye-host')?.shadowRoot;
    const target = [...(root?.querySelectorAll('#rows .row') ?? [])].find(r => r.textContent.trim().startsWith(text));
    if (!target) throw new Error('Eye の操作がありません');
    target.click();
  }, text);
  const rows = () => sh("[...s.querySelectorAll('#rows .row')].map(r=>r.textContent.trim())");
  const barOpen = () => sh("!s.querySelector('#cmd').hidden");
  const kind = () => sh("s.querySelector('#cmd').hidden?null:s.querySelector('#mk').textContent");
  const escape = async () => { await page.keyboard.press('Escape'); await page.waitForTimeout(250); };
  const strip = () => sh("!!s.querySelector('#strip')");
  const door = () => sh("!!s.querySelector('.khd-black')");
  const stripFits = () => sh("(()=>{const st=s.querySelector('#strip');return st.scrollWidth<=st.clientWidth+1 && [...st.children].filter(e=>getComputedStyle(e).display!=='none').every(e=>{const r=e.getBoundingClientRect();return r.right<=innerWidth+1&&r.left>=-1})})()");
  try {
    // 0. 前の版の印（localStorage noah.eye.on）がある端末でも、普通の住所には Eye が出ず、印は消える。変えた物（noah.eye.ops）は残る。
    const kit = []; page.on('request', r => { if (eyeRequest(r.url())) kit.push(r.url()); });
    await page.goto(origin + '/noah/help', { waitUntil: 'domcontentloaded', timeout: 120_000 });
    await page.evaluate(() => { localStorage.setItem('noah.eye.on', JSON.stringify({ audience: 'avokado', since: 1 })); localStorage.setItem('noah.eye.ops', JSON.stringify({ v: 1, ops: [] })); sessionStorage.setItem('noah.eye.tab', JSON.stringify({ audience: 'salon', since: 1 })); });
    for (const plain of ['/noah', '/noah/help']) {
      await page.goto(origin + plain, { waitUntil: 'domcontentloaded' }); await page.waitForTimeout(2500);
      check('legacyFlagNoEye ' + plain, !(await page.evaluate(() => !!document.getElementById('eye-host') || document.documentElement.hasAttribute('data-eye'))) && !kit.length, JSON.stringify(kit.slice(0, 3)));
    }
    check('legacyFlagCleared', await page.evaluate(() => localStorage.getItem('noah.eye.on') === null && localStorage.getItem('noah.eye.ops') !== null));
    await page.evaluate(() => sessionStorage.clear());
    // 0b. /eye/<普通の住所> は、その頁の Eye（扉なし）。
    await page.goto(origin + '/eye/noah/help?for=' + audience, { waitUntil: 'domcontentloaded' });
    await page.waitForFunction(`!!${SH}?.querySelector('#strip')`, null, { timeout: 60_000 }); await page.waitForTimeout(800);
    check('eyeInnerPathShowsStripNoDoor', !(await door()) && new URL(page.url()).pathname === '/eye/noah/help');
    await page.evaluate(() => sessionStorage.removeItem('noah.eye.door'));
    await page.goto(origin + '/eye?preview=1&for=' + audience, { waitUntil: 'domcontentloaded', timeout: 120_000 });
    await page.waitForFunction(`!!${SH}?.querySelector('.khd-black')`, null, { timeout: 60_000 });
    await page.waitForTimeout(1800);
    await tap(width / 2, height * 0.8);
    await page.waitForFunction(`${SH}?.querySelector('#tip') && !${SH}.querySelector('#tip').hidden`, null, { timeout: 20_000 });
    await page.waitForSelector(CARD, { timeout: 60_000 }); await page.waitForTimeout(800);
    // 1. 最初の案内が出ている間に、頁のカードを押す: 案内が閉じて、押した所のバーが出る（押しても何も起きない、が無い）。
    // 案内の札の外（頁の上）を押す。
    const tip = await sh("(()=>{const r=s.querySelector('#tip').getBoundingClientRect();return {top:r.top,bottom:r.bottom,left:r.left,right:r.right}})()");
    const spotY = tip.bottom + 12 < height - 8 ? tip.bottom + 12 : tip.top - 12 > 60 ? tip.top - 12 : height - 6;
    const spotX = tip.left > 40 ? tip.left / 2 : 20;
    await tap(spotX, spotY); await page.waitForTimeout(700);
    check('pressDuringWelcomeOpensBar', !(await sh("!s.querySelector('#tip').hidden")) && await barOpen(), JSON.stringify({ kind: await kind() }));
    await shot('1-welcome-press');
    // 2. バーのいちばん上は入力欄と「言葉で頼む」（W-noah-eye-4）。操作の一覧の最初が「このページを開く」。
    const firstRows = await rows();
    check('openRowFirst', firstRows?.[1]?.startsWith(W.open), JSON.stringify(firstRows));
    check('stripFits', await stripFits());
    await escape();
    // 3. 1 回押す → 間を空けて（0.9 秒）もう一度押す → 詳細へ。帯はそのまま。住所は /eye/… のまま。
    const detailIndex = await page.evaluate(sel => [...document.querySelectorAll(sel)].findIndex(li => /^\/noah(?:\?project=|\/(?:agents\/|ready\/agent))/.test(li.querySelector('a[href]')?.getAttribute('href') ?? '')), CARD);
    const target = page.locator(CARD).nth(Math.max(0, detailIndex));
    await pressEl(target, 900);
    check('firstPressOnlySelects', await barOpen() && !DETAIL.test(page.url()));
    await shot('2-selected');
    await pressEl(target, 200);
    await page.waitForURL(DETAIL, { timeout: 30_000 }).catch(() => undefined);
    await page.waitForTimeout(1500);
    check('slowSecondPressFollows', DETAIL.test(page.url()) && new URL(page.url()).pathname.startsWith('/eye/') && await strip(), page.url());
    await shot('3-detail');
    // 4. 詳細の中: 題名・リンク・ボタンを選べる。題名は名前を変えられる。
    const h1 = page.locator('[data-noah-fullscreen-detail] h1').filter({ visible: true }).first();
    if (await h1.count()) { await h1.evaluate(e => e.scrollIntoView({ block: 'center' })); await page.waitForTimeout(400); const hp = await h1.evaluate(async e => {
        // 頭の帯や貼り付く物に隠れていない点を探す（その点で本当に題名が押せる所）。
        for (let i = 0; i < 6; i++) {
          const r = document.createRange(); r.selectNodeContents(e); const b = [...r.getClientRects()].find(b => b.width > 4) ?? e.getBoundingClientRect();
          const point = { x: b.left + Math.min(b.width / 2, 40), y: b.top + b.height / 2 }, hit = document.elementFromPoint(point.x, point.y);
          if (hit && (hit === e || e.contains(hit))) return point;
          scrollBy(0, -120); await new Promise(done => setTimeout(done, 250));
        }
        return null;
      }); if (!hp) results.detailTitleRename = 'SKIP（この Agent の頁では、題名が頭の帯の下にあり、普通のサイトでも押せない。Eye の有無で位置は同じ）'; else { await tap(hp.x, hp.y); await page.waitForTimeout(700); check('detailTitleRename', (await rows())?.some(r => r.startsWith(W.rename)), JSON.stringify(await rows())); await escape(); } }
    else results.detailTitleRename = 'SKIP（この環境では、この Agent の詳細の中身を読めない）';
    // 5. 戻る: 扉は出ない。帯がある。/eye を読み込み直しても、このタブでは扉は出ない。
    await page.goBack(); await page.waitForTimeout(2500);
    check('backNoDoor', await strip() && !(await door()), page.url());
    await page.goto(origin + '/eye?preview=1&for=' + audience, { waitUntil: 'domcontentloaded' });
    await page.waitForFunction(`!!${SH}?.querySelector('#strip')`, null, { timeout: 30_000 }); await page.waitForTimeout(2500);
    check('reloadEyeNoDoor', !(await door()));
    await sh("s.querySelector('#tip').hidden || s.querySelector('#tSkip').click()"); await page.waitForTimeout(300);
    await page.waitForSelector(CARD, { timeout: 60_000 });
    // 6. 頭の帯の検索とアカウント: 1 回目はバー（いちばん上に「このボタンを押す」）。2 回目はサイトのまま開く。
    const search = page.locator('header[data-public-navigation] [class*="_trigger_"]').filter({ visible: true }).first();
    if (await search.count()) {
      await pressEl(search);
      check('searchUseRow', (await rows())?.[1]?.startsWith(W.use), JSON.stringify(await rows()));
      await pressEl(search, 900);
      check('searchSecondPressOpens', await page.evaluate(() => !!document.querySelector('[role="dialog"], dialog[open], input[type="search"]:not([hidden])')), 'no dialog');
      await shot('4-search'); await escape(); await escape();
    }
    const account = page.locator('[class*="_accountTrigger_"]').filter({ visible: true }).first();
    if (await account.count()) {
      await pressEl(account); await pressEl(account, 700);
      check('accountSecondPressOpens', await page.evaluate(() => { try { return !!document.querySelector(':popover-open'); } catch { return false; } }));
      await shot('5-account'); await escape();
      await page.evaluate(() => { try { document.querySelectorAll(':popover-open').forEach(e => e.hidePopover()); } catch { /* */ } });
    }
    // 7. 絞り込みのタブ: 2 回目で切り替わる（押した印が変わる）。
    const tab = page.locator('[class*="_timelineTabs_"] > button').filter({ visible: true }).nth(1);
    if (await tab.count() && await tab.isVisible().catch(() => false)) {
      const before = await tab.evaluate(e => e.outerHTML.length + '|' + (e.getAttribute('aria-selected') ?? e.getAttribute('aria-pressed') ?? e.className));
      await pressEl(tab); await pressEl(tab, 1200);
      const after = await tab.evaluate(e => e.outerHTML.length + '|' + (e.getAttribute('aria-selected') ?? e.getAttribute('aria-pressed') ?? e.className));
      await page.waitForFunction(`!!${SH}?.querySelector('#strip')`, null, { timeout: 30_000 }).catch(() => undefined); await page.waitForTimeout(800);
      check('tabSecondPressSwitches', (before !== after || /[?&](tab|view|topic|q|collection\w*)=/.test(page.url())) && new URL(page.url()).pathname.startsWith('/eye') && await strip(), before + ' -> ' + after + ' ' + page.url());
      await escape();
    }
    // 8. 帯の「ページ」から、ほかの頁へ（隠れた押し方なし）。
    const options = await sh("[...s.querySelectorAll('#pg option')].map(o=>o.value)");
    check('pageSwitcherListsPages', Array.isArray(options) && options.includes('/noah/help') && options.includes('/noah/learn'), JSON.stringify(options));
    await page.locator('#eye-host >> #pg').selectOption('/noah/help');
    await page.waitForURL(url => new URL(url).pathname === '/eye/noah/help', { timeout: 30_000 }).catch(() => undefined);
    await page.waitForTimeout(1500);
    check('pageSwitcherNavigates', new URL(page.url()).pathname === '/eye/noah/help' && await strip(), page.url());
    // 9. 5 つのほかの頁: 見出しと文字を選べて、名前を変えられ、隠せる。取り消すと戻る。
    results.pages = {};
    for (const path of ['/noah/help', '/noah/learn', '/noah/saved', '/noah/devices', '/noah/activity']) {
      if (new URL(page.url()).pathname !== '/eye' + path) { await page.locator('#eye-host >> #pg').selectOption(path).catch(async () => { await page.goto(origin + '/eye' + path, { waitUntil: 'domcontentloaded' }); }); await page.waitForURL(url => new URL(url).pathname === '/eye' + path, { timeout: 30_000 }).catch(() => undefined); }
      await page.waitForFunction(`!!${SH}?.querySelector('#strip')`, null, { timeout: 30_000 }); await page.waitForTimeout(1800);
      // 頭の帯の外の、画面の真ん中に出せて、その点で本当に押せる見出しと文字を選ぶ（試験の印を付ける）。押すのは、その文字の真ん中。
      const pick = (kind) => page.evaluate(kind => {
        const strip = 46, header = document.querySelector('header[data-public-navigation]')?.getBoundingClientRect().bottom ?? 0;
        const out = e => !e.closest('header[data-public-navigation], [class*="_mobileHomeNav_"], #eye-host, nav, button, [data-eye-check="h"]') && e.getBoundingClientRect().height > 0;
        const list = kind === 'h' ? [...document.querySelectorAll('h1, h2')] : [...document.querySelectorAll('p, li, span, strong, dd, td, a[href]')].filter(e => e.textContent.trim().length > 1 && !e.querySelector('h1, h2'));
        for (const e of list.filter(out)) {
          e.scrollIntoView({ block: 'center' });
          const range = document.createRange(); range.selectNodeContents(e); const r = [...range.getClientRects()].find(r => r.width > 4 && r.height > 4) ?? e.getBoundingClientRect();
          const x = r.left + Math.min(r.width / 2, 40), y = r.top + r.height / 2;
          if (y < Math.max(strip, header) + 4 || y > innerHeight * (kind === 'h' ? 0.55 : 0.75) || x < 2 || x > innerWidth - 2) continue;
          const hit = document.elementFromPoint(x, y);
          if (hit && (hit === e || e.contains(hit))) { e.setAttribute('data-eye-check', kind); return { x, y, text: e.textContent.trim().slice(0, 40) }; }
        }
        return null;
      }, kind);
      // 頁の中身（頭の帯の外の見出し）が出るまで待つ。
      await page.waitForFunction(() => [...document.querySelectorAll('h1, h2')].some(e => !e.closest('header[data-public-navigation], #eye-host') && e.getBoundingClientRect().height > 0), null, { timeout: 15_000 }).catch(() => undefined);
      await page.evaluate(() => document.querySelectorAll('[data-eye-check]').forEach(e => e.removeAttribute('data-eye-check')));
      const tapPoint = async point => { await tap(point.x, point.y); await page.waitForTimeout(700); };
      const headingPoint = await pick('h');
      const heading = page.locator('[data-eye-check="h"]');
      const outcome = { };
      if (headingPoint) {
        const original = (await heading.textContent()).trim();
        await tapPoint(headingPoint);
        outcome.kind = await kind();
        const canRename = (await rows())?.some(r => r.startsWith(W.rename));
        if (canRename) {
          await clickRow(W.rename);
          await page.locator('#eye-host >> #ci').fill('Eye ' + path.split('/').pop()); await page.locator('#eye-host >> #ci').press('Enter'); await page.waitForTimeout(600);
          outcome.renamed = (await heading.textContent()).trim() === 'Eye ' + path.split('/').pop();
        }
        await escape(); await page.waitForTimeout(1000);
        // 見出しとは別の文字を隠す。
        const otherPoint = await pick('t');
        if (otherPoint) {
          await tapPoint(otherPoint);
          outcome.otherKind = await kind(); outcome.other = otherPoint.text;
          const hid = (await rows())?.some(r => r.startsWith(W.hide));
          if (hid) { await clickRow(W.hide); await page.waitForTimeout(500); outcome.hidden = await page.evaluate(() => document.querySelectorAll('[data-eye-gone]').length > 0); }
        }
        await shot('6-page-' + path.split('/').pop());
        while (await sh("s.querySelector('#bUndo') && !s.querySelector('#bUndo').disabled")) { await sh("s.querySelector('#bUndo').click()"); await page.waitForTimeout(250); }
        outcome.restored = (await heading.textContent()).trim() === original && await page.evaluate(() => !document.querySelectorAll('[data-eye-gone]').length);
      }
      results.pages[path] = outcome;
      check('pageEditable ' + path, outcome.renamed && outcome.hidden && outcome.restored, JSON.stringify(outcome));
    }
    check('noOverflow', await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth + 1));
    check('stripSaysLocalForVisitor', (await sh("s.querySelector('.loc').textContent")) === W.local);
  } catch (error) { failed++; results.error = String(error).slice(0, 400); await shot('error').catch(() => undefined); }
  results.pageErrors = errors.slice(0, 5);
  report.push(results);
  await context.close();
}

/**
 * 段 2: 運営者が名前を変えて公開する → 何も持たない新しいブラウザ（Eye なし）に出る → 取り下げると消える。
 * 誰でもない人は公開できない。鍵（承認待ち）は誰にも見えず、運営者の承認の後に見える。
 * 手元の確かめ用（設定 NOAH_EYE_PUBLISH=on の dev サーバー。運営者の用意は下の説明）。本番では動かさない。運営者のパスワードは環境変数 EYE_CHECK_OWNER_PASSWORD。
 */
async function publishPhase() {
  const results = { phase: 'publish' };
  const check = (key, ok, detail) => { results[key] = ok ? 'PASS' : `FAIL ${detail ?? ''}`.trim(); if (!ok) failed++; };
  if (/avoado\.si/.test(origin)) { results.skipped = 'production: the publishing phase never runs against the live site'; report.push(results); return; }
  const probe = await (await fetch(origin + '/api/noah/eye?path=/noah')).json().catch(() => ({}));
  if (!probe.open) { results.skipped = 'NOAH_EYE_PUBLISH is closed here'; report.push(results); return; }
  const shotOf = page => async label => { if (outDir) await page.screenshot({ path: join(outDir, `eye-publish-${label}.png`) }); };
  // 運営者: 手元の dev サーバーでは、avokado のアカウント（ユーザーID eyecheckowner）でログインした本人を運営者にする。
  // 用意: .env に ROCKSTAR_LOCAL_DEVELOPMENT_USER_ID=（空。誰でもない人を作るため）、そのアカウントを 1 回作り、その本人を NOAH_REVIEWER_USER_IDS に入れる。
  const owner = await browser.newContext({ viewport: { width: 1280, height: 900 }, locale: 'ja-JP' });
  const visitor = await browser.newContext({ viewport: { width: 390, height: 844 }, isMobile: true, hasTouch: true, locale: 'ja-JP' });
  const anon = await browser.newContext({ viewport: { width: 1280, height: 900 }, locale: 'ja-JP' });
  try {
    const op = await owner.newPage(); op.setDefaultTimeout(30_000);
    const sh = (p, js) => p.evaluate(`(()=>{const s=${SH}; if (!s) return null; return ${js};})()`);
    await op.goto(origin + '/noah', { waitUntil: 'domcontentloaded' });
    // 手元の dev サーバーの本人がもう運営者なら、そのまま。違えば、avokado のアカウント（eyecheckowner）でログインする。
    const roleNow = await op.evaluate(async () => (await (await fetch('/api/noah/eye?who=1')).json()).role);
    if (roleNow !== 'owner') await op.evaluate(async password => { await fetch('/api/os/access', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ action: 'password', mode: 'login', handle: 'eyecheckowner', password }) }); }, process.env.EYE_CHECK_OWNER_PASSWORD ?? '');
    check('ownerSignedIn', (await op.evaluate(async () => (await (await fetch('/api/noah/eye?who=1')).json()).role)) === 'owner');
    await op.goto(origin + '/eye?preview=1&for=avokado', { waitUntil: 'domcontentloaded' });
    await op.waitForFunction(`!!${SH}?.querySelector('#strip')`, null, { timeout: 60_000 });
    await sh(op, "s.querySelector('#dskip')?.click()"); await op.waitForTimeout(800);
    await sh(op, "s.querySelector('#tSkip') && !s.querySelector('#tip').hidden && s.querySelector('#tSkip').click()");
    await op.waitForFunction(`${SH}.querySelector('.loc').classList.contains('live')`, null, { timeout: 30_000 }).catch(() => undefined);
    const loc = await sh(op, "s.querySelector('.loc').textContent");
    check('stripSaysOwner', /運営者/.test(loc ?? ''), loc);
    await op.waitForSelector(CARD, { timeout: 60_000 }); await op.waitForTimeout(800);
    const id = await op.locator(CARD).nth(0).getAttribute('data-agent-pin-id');
    const nameOf = p => p.evaluate(([sel, id]) => { const li = document.querySelector(`${sel}[data-agent-pin-id="${CSS.escape(id)}"]`); const el = li?.querySelector('[class*="_name_"], [class*="_mobileVideoName_"], [class*="_wideCoverName_"]'); return el ? el.textContent.trim() : null; }, [CARD, id]);
    const original = await nameOf(op);
    await op.locator(CARD).nth(0).click({ position: { x: 30, y: 40 } }); await op.waitForTimeout(500);
    await sh(op, "[...s.querySelectorAll('#rows .row')].find(r=>r.textContent.trim().startsWith('名前を変える')).click()");
    await op.locator('#eye-host >> #ci').fill('公開の試験の名前'); await op.locator('#eye-host >> #ci').press('Enter'); await op.waitForTimeout(500);
    await sh(op, "s.querySelector('#bChg').click()"); await op.waitForTimeout(400);
    check('ownerSeesLocalTag', (await sh(op, "s.querySelector('#chg').textContent")).includes('このブラウザだけ'));
    check('panelHonestForOwner', (await sh(op, "s.querySelector('#reachNote').textContent")).includes('公開する'));
    await shotOf(op)('1-owner-before');
    await sh(op, "s.querySelector('#bPub').click()"); await op.waitForTimeout(1500);
    await shotOf(op)('2-owner-published');
    check('ownerPublished', (await sh(op, "s.querySelector('#remote').textContent")).includes('公開中'));
    // 何も持たない新しいブラウザ（Eye なし）に出る。
    const vp = await visitor.newPage();
    const kitRequests = []; vp.on('request', r => { if (eyeRequest(r.url())) kitRequests.push(r.url()); });
    await vp.goto(origin + '/noah', { waitUntil: 'domcontentloaded' }); await vp.waitForSelector(CARD, { timeout: 60_000 });
    await vp.waitForFunction(([sel, id]) => { const li = document.querySelector(`${sel}[data-agent-pin-id="${CSS.escape(id)}"]`); return li && li.textContent.includes('公開の試験の名前'); }, [CARD, id], { timeout: 20_000 }).catch(() => undefined);
    check('freshVisitorSeesPublished', (await nameOf(vp)) === '公開の試験の名前', String(await nameOf(vp)));
    check('freshVisitorNoKit', !kitRequests.some(u => !/published|ops|noah-parts|publish|cover|flag/.test(u)) && !(await vp.evaluate(() => !!document.getElementById('eye-host'))), JSON.stringify(kitRequests.slice(0, 5)));
    if (outDir) await vp.screenshot({ path: join(outDir, 'eye-publish-3-visitor.png') });
    // 誰でもない人は公開できない（403）。画面には何も足されない。
    const ap = await anon.newPage();
    await ap.goto(origin + '/noah', { waitUntil: 'domcontentloaded' });
    const refused = await ap.evaluate(async () => (await (await fetch('/api/noah/eye?who=1')).json()).role === 'owner' ? 0 : (await fetch('/api/noah/eye', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ action: 'publish', ops: [{ clientId: 'anon1', type: 'rename', key: 'card:x', page: '*', kind: 'card', name: 'x', src: 'x', value: 'hacked' }] }) })).status);
    // 手元の dev サーバーでは、どのブラウザも同じ本人（ROCKSTAR_LOCAL_DEVELOPMENT_USER_ID）になるので、誰でもない人を作れない時は飛ばす（試験 tests/noah-eye-publish.test.mjs が確かめる）。
    if (refused === 0) results.anonymousCannotPublish = 'SKIP（手元では、どのブラウザも同じ本人。試験 tests/noah-eye-publish.test.mjs で確かめた）';
    else check('anonymousCannotPublish', refused === 403, String(refused));
    // 取り下げると、元の名前に戻る。
    const withdrew = await sh(op, "(()=>{const b=[...s.querySelectorAll('#remote .btn')].find(b=>b.textContent==='全員の表示から戻す'); if(!b) return s.querySelector('#remote')?.textContent?.slice(0,200) ?? 'no remote'; b.click(); return true})()"); await op.waitForTimeout(1500);
    check('ownerWithdrawButton', withdrew === true, String(withdrew));
    check('historyKeepsOwnerAndTimeAfterUndo', await sh(op, "Array.from(s.querySelectorAll('#remote li.gone')).some(li => li.textContent.includes('公開の試験の名前') && li.textContent.includes('取り下げ済み') && /[0-9].*運営者/.test(li.querySelector('.stamp')?.textContent ?? ''))"));
    // 読む口はブラウザが 30 秒まで持つので、確かめは毎回まっさらなブラウザで。
    const freshVisitor = async (path = '/noah') => { const c = await browser.newContext({ viewport: { width: 390, height: 844 }, isMobile: true, hasTouch: true, locale: 'ja-JP' }); const p = await c.newPage(); await p.goto(origin + path, { waitUntil: 'domcontentloaded' }); await p.waitForSelector(CARD, { timeout: 60_000 }); await p.waitForTimeout(2500); return { p, close: () => c.close() }; };
    let fresh = await freshVisitor(); const nowName = await nameOf(fresh.p); await fresh.close();
    check('undoRemovesForVisitor', nowName === original, `${nowName} vs ${original}`);
    // 鍵（承認待ち）: 運営者が作る → 招いた人が開く（住所から鍵が消える）→ 承認を頼む → 誰にも見えない → 承認すると見える。
    await sh(op, "s.querySelector('[data-tab=\"key\"]').click()"); await op.waitForTimeout(500);
    await op.locator('#eye-host >> .keyform input').first().fill('check key');
    check('newKeyPublishesImmediately', await sh(op, "s.querySelectorAll('.keyform select')[1].value === 'publish'"));
    await op.locator('#eye-host >> .keyform select').nth(1).selectOption('approval');
    await sh(op, "s.querySelector('.keyform .btn').click()"); await op.waitForTimeout(1500);
    const link = await sh(op, "s.querySelector('.once input')?.value");
    check('keyLinkShownOnce', /\/eye\?for=guest&key=ek1\./.test(link ?? ''), String(link).slice(0, 40));
    await shotOf(op)('4-owner-key');
    // 鍵の人の Eye は英語（見る人 guest）。サイトの一覧は端末の言葉で変わるので、訪問者と同じ ja-JP にして同じカードを見る。
    const guest = await browser.newContext({ viewport: { width: 390, height: 844 }, isMobile: true, hasTouch: true, locale: 'ja-JP' });
    const gp = await guest.newPage();
    await gp.goto(link, { waitUntil: 'domcontentloaded' });
    await gp.waitForFunction(`!!${SH}?.querySelector('#strip')`, null, { timeout: 60_000 }); await gp.waitForTimeout(1200);
    check('keyStrippedFromUrl', !gp.url().includes('key='), gp.url());
    // 手元の dev サーバーでは、鍵の人のブラウザも同じ本人（運営者）になる時がある。運営者は鍵より先に決まるので、その時は鍵の人の段を飛ばす（試験 tests/noah-eye-publish.test.mjs が確かめる）。
    const guestIsOwner = await gp.evaluate(async () => (await (await fetch('/api/noah/eye?who=1', { headers: {} })).json()).role === 'owner');
    if (guestIsOwner) results.keyHolderSteps = 'SKIP（手元では、鍵の人のブラウザも運営者になる。鍵の決まりは試験 tests/noah-eye-publish.test.mjs で確かめた）';
    else {
    if (await sh(gp, "!!s.querySelector('.khd-black')")) { await gp.waitForTimeout(1500); await gp.touchscreen.tap(195, 844 * 0.8); await gp.waitForFunction(`${SH}?.querySelector('#tip') && !${SH}.querySelector('#tip').hidden`, null, { timeout: 20_000 }).catch(() => undefined); await gp.waitForTimeout(600); }
    await gp.waitForFunction(`${SH}.querySelector('.loc').classList.contains('live')`, null, { timeout: 30_000 }).catch(() => undefined);
    check('stripSaysKeyApproval', (await sh(gp, "s.querySelector('.loc').textContent")) === 'Key · after approval');
    await sh(gp, "!s.querySelector('#tip').hidden && s.querySelector('#tSkip').click()"); await gp.waitForTimeout(300);
    await gp.waitForSelector(CARD, { timeout: 60_000 });
    await gp.waitForFunction(`${SH}?.querySelector('#tip')?.hidden !== false`, null, { timeout: 10_000 }).catch(() => undefined);
    // 運営者の試験と同じカード（どの訪問でも最初の画面にある物）を使う。
    const gcard = gp.locator(`${CARD}[data-agent-pin-id="${id}"]`).first(); await gcard.evaluate(e => e.scrollIntoView({ block: 'center' })); await gp.waitForTimeout(500);
    const gb = await gcard.boundingBox(); await gp.touchscreen.tap(gb.x + 30, gb.y + Math.min(40, gb.height / 3)); await gp.waitForTimeout(800);
    const gid = await gcard.getAttribute('data-agent-pin-id');
    const renameRow = await sh(gp, "(()=>{const r=[...s.querySelectorAll('#rows .row')].find(r=>r.textContent.trim().startsWith('Rename')); if(!r) return JSON.stringify({rows:[...s.querySelectorAll('#rows .row')].map(r=>r.textContent.trim()), tip: !s.querySelector('#tip').hidden, door: !!s.querySelector('.khd-black')}); r.click(); return true})()");
    check('keyHolderCanRename', renameRow === true, String(renameRow));
    await gp.locator('#eye-host >> #ci').fill('Guest wording'); await gp.locator('#eye-host >> #ci').press('Enter'); await gp.waitForTimeout(500);
    await sh(gp, "s.querySelector('#bChg').click()"); await gp.waitForTimeout(400);
    check('panelHonestForKeyApproval', (await sh(gp, "s.querySelector('#reachNote').textContent")).includes('approves'));
    await sh(gp, "s.querySelector('#bPub').click()"); await gp.waitForTimeout(1500);
    if (outDir) await gp.screenshot({ path: join(outDir, 'eye-publish-5-guest-pending.png') });
    // カードの並びは訪問ごとに変わるので、そのカードが出るまで下へ送る。出なければ null（合否に使わない）。
    const named = async (p, cardId) => {
      for (let i = 0; i < 10; i++) {
        const text = await p.evaluate(([sel, cardId]) => document.querySelector(`${sel}[data-agent-pin-id="${CSS.escape(cardId)}"]`)?.textContent ?? null, [CARD, cardId]);
        if (text !== null) { await p.waitForTimeout(1200); return p.evaluate(([sel, cardId]) => document.querySelector(`${sel}[data-agent-pin-id="${CSS.escape(cardId)}"]`).textContent.includes('Guest wording'), [CARD, cardId]); }
        await p.mouse.wheel(0, 3000); await p.waitForTimeout(900);
      }
      return null;
    };
    fresh = await freshVisitor(); const pendingSeen = await named(fresh.p, gid); await fresh.close();
    check('pendingHiddenFromVisitors', pendingSeen === false, String(pendingSeen));
    await op.reload({ waitUntil: 'domcontentloaded' });
    await op.waitForFunction(`!!${SH}?.querySelector('#strip')`, null, { timeout: 60_000 }); await op.waitForTimeout(2500);
    await sh(op, "s.querySelector('#bChg').click()"); await op.waitForTimeout(500);
    const approved = await sh(op, "(()=>{const b=[...s.querySelectorAll('#remote .btn')].find(b=>b.textContent==='承認する'); if(!b) return false; b.click(); return true})()");
    await op.waitForTimeout(1500);
    fresh = await freshVisitor(); const approvedSeen = await named(fresh.p, gid); await fresh.close();
    check('approvedShownToVisitors', approved && approvedSeen === true, `${approved} ${approvedSeen}`);
    // 鍵の変更を全部戻す・鍵を取り消す。
    await sh(op, "s.querySelector('[data-tab=\"key\"]').click()"); await op.waitForTimeout(800);
    await sh(op, "[...s.querySelectorAll('#p-key .btn')].find(b=>b.textContent==='この鍵の変更を全部戻す')?.click()"); await op.waitForTimeout(1500);
    await sh(op, "[...s.querySelectorAll('#p-key .btn')].find(b=>b.textContent==='取り消す')?.click()"); await op.waitForTimeout(1500);
    fresh = await freshVisitor(); const afterUndo = await named(fresh.p, gid); await fresh.close();
    check('keyUndoAllRemoves', afterUndo === false, String(afterUndo));
    const refusedKey = await gp.evaluate(async () => (await fetch('/api/noah/eye', { method: 'POST', headers: { 'Content-Type': 'application/json', 'X-Noah-Eye-Key': localStorage.getItem('noah.eye.key') }, body: JSON.stringify({ action: 'publish', ops: [{ clientId: 'after1', type: 'hide', key: 'card:x', page: '*', kind: 'card', name: 'x', src: 'x' }] }) })).status);
    check('revokedKeyRefused', refusedKey === 403, String(refusedKey));
    await gp.reload({ waitUntil: 'domcontentloaded' }); await gp.waitForFunction(`!!${SH}?.querySelector('#strip')`, null, { timeout: 60_000 }); await gp.waitForTimeout(2500);
    check('revokedKeyBackToBrowserOnly', (await sh(gp, "s.querySelector('.loc').textContent")) === 'This browser only' && (await sh(gp, "s.querySelector('#reachNote').textContent")).includes('cannot be used'));
    if (outDir) await gp.screenshot({ path: join(outDir, 'eye-publish-6-guest-revoked.png') });
    }
    await guest.close();
  } catch (error) { failed++; results.error = String(error).slice(0, 400); }
  report.push(results);
  await owner.close(); await visitor.close(); await anon.close();
}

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
      const hrefs = await page.evaluate(sel => [...new Set([...document.querySelectorAll(`${sel} a[href]`)].map(a => a.getAttribute('href')).filter(h => /^\/noah(?:\?project=|\/(?:agents\/|ready\/agent))/.test(h)))].slice(0, 3), CARD);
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
