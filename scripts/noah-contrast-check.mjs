#!/usr/bin/env node
// 読めない字を探す道具。Noah の全部の画面を、暗い表示と明るい表示で開き、字と地の明るさの差（WCAG の対比）を測る。
//   npm run noah:contrast:check -- http://localhost:3000 [--themes=dark,light] [--paths=/noah,/noah/help] [--width=390] [--account]
//   --account は、サインインした試験の人で開く（手元のサーバーだけ）。
// 合格: 差が 4.5 以上（22px 以上の太い字と 24px 以上の字は 3 以上）。1 つでも足りなければ終了コード 1。
// 写真・動画・グラデーションの上の字は、地の色が 1 つに決まらないので測らない（写真で確かめる）。読み取りだけで、何も送らない。
// 2026-12-27 に、暗い表示で「白い箱に白い字」など、読めない字が両方の表示で 431 か所あった事から作った。
import { createRequire } from 'node:module';
import { pathToFileURL } from 'node:url';
import { noahTestAccount } from './noah-page-measure.mjs';

const KEY = 'noah-detail-theme'; // app/noah/layout.tsx の表示の設定

/** 画面の中で動く関数。外の物を使わない。 */
export function measureContrast() {
  const parse = (color) => {
    const rgb = /rgba?\(([^)]+)\)/.exec(color) ?? /color\(srgb ([^)]+)\)/.exec(color);
    if (!rgb) return null;
    const parts = rgb[1].split(/[ ,/]+/).map(Number); const unit = color.startsWith('color') ? 255 : 1;
    return [parts[0] * unit, parts[1] * unit, parts[2] * unit, parts[3] ?? 1];
  };
  const over = (top, under) => [0, 1, 2].map((i) => top[i] * top[3] + under[i] * (1 - top[3])).concat(1);
  const light = (color) => {
    const [r, g, b] = color.slice(0, 3).map((value) => { const v = value / 255; return v <= 0.03928 ? v / 12.92 : ((v + 0.055) / 1.055) ** 2.4; });
    return 0.2126 * r + 0.7152 * g + 0.0722 * b;
  };
  const pictured = (element) => [...element.children].some((child) => child.matches('img, video, canvas, picture') || child.querySelector(':scope > :is(img, video, canvas, picture)'));
  const found = []; const seen = new Set();
  const walker = document.createTreeWalker(document.body, NodeFilter.SHOW_TEXT);
  while (walker.nextNode()) {
    const element = walker.currentNode.parentElement;
    if (!walker.currentNode.textContent.trim() || seen.has(element)) continue;
    seen.add(element);
    const style = getComputedStyle(element);
    if (style.visibility !== 'visible' || element.closest('[aria-hidden="true"], svg, script, style, noscript, option, :disabled, [aria-disabled="true"]')) continue;
    const range = document.createRange(); range.selectNodeContents(walker.currentNode);
    const box = range.getBoundingClientRect();
    if (box.width < 2 || box.height < 2) continue;
    let opacity = 1; let unknown = false; const layers = [];
    for (let node = element; node; node = node.parentElement) {
      const s = getComputedStyle(node); const own = node.getBoundingClientRect();
      if (s.clipPath !== 'none' || s.getPropertyValue('clip') !== 'auto' || (s.overflow !== 'visible' && own.width <= 2)) { unknown = true; break; } // 読み上げだけの字
      opacity *= Number(s.opacity);
      if (s.mixBlendMode !== 'normal' || s.backgroundImage !== 'none' || getComputedStyle(node, '::before').backgroundImage !== 'none') { unknown = true; break; }
      const color = parse(s.backgroundColor);
      if (color && color[3] > 0) { layers.push(color); if (color[3] >= 1) break; }
      if (/absolute|fixed|sticky/.test(s.position) && node.parentElement && pictured(node.parentElement)) { unknown = true; break; }
    }
    if (unknown || opacity < 0.6) continue; // 使えない間の薄い字は、対比の決まりの外
    const ground = layers.reverse().reduce((under, layer) => over(layer, under), [255, 255, 255, 1]);
    const ink = parse(style.color); if (!ink) continue;
    const a = light(over([ink[0], ink[1], ink[2], ink[3] * opacity], ground)); const b = light(ground);
    const ratio = (Math.max(a, b) + 0.05) / (Math.min(a, b) + 0.05);
    const px = parseFloat(style.fontSize); const large = px >= 24 || (px >= 18.66 && Number(style.fontWeight) >= 700);
    if (ratio < (large ? 3 : 4.5)) found.push({ text: walker.currentNode.textContent.trim().slice(0, 32), ratio: Number(ratio.toFixed(2)), color: style.color, ground: ground.slice(0, 3).map(Math.round).join(','), at: `${element.tagName.toLowerCase()}.${String(element.className?.baseVal ?? element.className).split(' ')[0]}` });
  }
  return { theme: document.querySelector('[data-theme]')?.dataset.theme ?? null, found };
}

async function main() {
  const args = process.argv.slice(2);
  const flag = (name) => args.find((value) => value.startsWith(`--${name}=`))?.slice(name.length + 3);
  const origin = (args.find((value) => !value.startsWith('--')) ?? 'https://avoado.si').replace(/\/$/, '');
  const paths = flag('paths')?.split(',') ?? (await import('./noah-prod-check.mjs')).noahPagePaths();
  const themes = (flag('themes') ?? 'dark,light').split(',');
  const { chromium } = createRequire(import.meta.url)('playwright');
  const browser = await chromium.launch(); const rows = [];
  try {
    for (const theme of themes) {
      const context = await browser.newContext({ viewport: { width: Number(flag('width') ?? 390), height: 844 }, locale: 'ja-JP',
        reducedMotion: 'reduce', // 出てくる途中の薄い字を数えないように、動きの終わった形で測る
        ...(args.includes('--account') ? { extraHTTPHeaders: noahTestAccount(origin) } : {}) });
      await context.addInitScript(([key, value]) => { try { localStorage.setItem(key, value); } catch { /* 保存できない所は、初期の表示で測る */ } }, [KEY, theme]);
      const queue = [...paths];
      await Promise.all(Array.from({ length: 3 }, async () => {
        for (let path; (path = queue.shift());) {
          const page = await context.newPage();
          try {
            await page.goto(origin + path, { waitUntil: 'domcontentloaded', timeout: 45_000 });
            await page.waitForTimeout(2500);
            rows.push({ theme, path, ...(await page.evaluate(measureContrast)) });
          } catch (error) { rows.push({ theme, path, error: String(error).slice(0, 120), found: [] }); } finally { await page.close(); }
        }
      }));
      await context.close();
    }
  } finally { await browser.close(); }
  let total = 0;
  for (const { theme, path, error, found } of rows) {
    if (error) console.error(`${theme} ${path}: 開けませんでした（${error}）`);
    for (const { text, ratio, at, color, ground } of found) { total += 1; console.error(`${theme} ${path}: 「${text}」${ratio}:1  ${at}  ${color} / ${ground}`); }
  }
  console.log(`noah contrast: ${paths.length} 画面 × ${themes.join('・')}。読みにくい字 ${total} か所。`);
  if (total || rows.some((row) => row.error)) process.exitCode = 1;
}
if (import.meta.url === pathToFileURL(process.argv[1] ?? '').href) await main();
