// カードの見本（2026-12-25）を描いた時の、共通の部品（satori の要素を作る・字を折る・顔を描く・工程の棒を作る）。
// 製品のコードではない。作業票 400 で lib/ へ移す時の手本。使い方は、同じフォルダの README.md。
// 本番と同じ道具（satori 0.16.0 + @resvg/resvg-wasm 2.4.0）で描く。リポジトリの本物の関数（顔・色）を読む。
import { existsSync, readFileSync } from 'node:fs';
import { createRequire } from 'node:module';
import { fileURLToPath } from 'node:url';
const require = createRequire(import.meta.url);

/** リポジトリの根（このファイルは docs/noah/assets/agent-card-20261225/reference/ にある）。 */
export const REPO = new URL('../../../../../', import.meta.url);
export const ROOT = new URL('lib/', REPO).href;
const species = await import(ROOT + 'noah-species.ts');
const diagram = await import(ROOT + 'noah-pin-diagram.ts');
/** 日本語を文節で折る道具（BudouX。Apache-2.0）。入っていない時は、字の間で折る（見本とは折れる所が変わる）。 */
let loadDefaultJapaneseParser = null;
try { ({ loadDefaultJapaneseParser } = require('budoux')); } catch { console.error('budoux が入っていません。字の間で折ります（npm i --no-save budoux@0.6.4 で、見本と同じ折り方になります）。'); }

// ---------------------------------------------------------------------------
// 要素
// ---------------------------------------------------------------------------
const clean = (children) => children.flat(Infinity).filter((c) => c !== null && c !== false && c !== undefined && c !== '');
export const el = (type, props = {}, ...children) => { const kids = clean(children); return { type, props: { ...props, ...(kids.length ? { children: kids.length === 1 ? kids[0] : kids } : {}) } }; };
/** 箱。satori は、子が 2 つ以上ある div に display:flex を求めるので、いつも付ける。 */
export const box = (style, ...children) => el('div', { style: { display: 'flex', ...style } }, ...children);
export const col = (style, ...children) => box({ flexDirection: 'column', ...style }, ...children);
export const row = (style, ...children) => box({ flexDirection: 'row', alignItems: 'center', ...style }, ...children);
export const txt = (style, value) => box({ ...style }, String(value));

// ---------------------------------------------------------------------------
// 字の幅と折り方（文節で折る。BudouX）
// ---------------------------------------------------------------------------
const parser = loadDefaultJapaneseParser ? loadDefaultJapaneseParser() : { parse: (text) => Array.from(text) };
/** 見た目の幅（全角 1。英字・数字・記号は細い）。 */
export function width(text) {
  let w = 0;
  for (const ch of text) {
    const code = ch.codePointAt(0);
    if (ch === ' ') w += 0.3;
    else if (code < 128) w += /[A-Z]/.test(ch) ? 0.68 : /[0-9]/.test(ch) ? 0.58 : /[.,:;'|!il]/.test(ch) ? 0.3 : 0.56;
    else if ('、。・「」（）'.includes(ch)) w += 1;
    else w += 1;
  }
  return w;
}
/** 文節の並びを、1 行の幅 max（全角の数）で折る。行の頭に「、。」などを置かない（文節が句読点を後ろに持つので、起きない）。 */
export function wrap(text, max) {
  const phrases = parser.parse(text);
  const lines = [];
  let line = '';
  for (const phrase of phrases) {
    if (line && width(line + phrase) > max) { lines.push(line); line = phrase; }
    else line += phrase;
  }
  if (line) lines.push(line);
  return lines;
}
/** 箱の幅（px）と行の数に収まる、いちばん大きい字の大きさを選ぶ。行の長さが近くなる折り方を選ぶ。 */
export function fit(text, { boxWidth, maxLines, sizes }) {
  for (const size of sizes) {
    const max = boxWidth / size;
    let lines = wrap(text, max);
    if (lines.length > maxLines) continue;
    // 2 行の時は、短い方の幅に寄せて、行の長さをそろえる（上の行だけ長い形を避ける）。
    if (lines.length === 2) {
      let best = lines, bestGap = Math.abs(width(lines[0]) - width(lines[1]));
      for (let m = max - 0.5; m > max * 0.5; m -= 0.5) {
        const tryLines = wrap(text, m);
        if (tryLines.length !== 2) break;
        const gap = Math.abs(width(tryLines[0]) - width(tryLines[1]));
        if (gap < bestGap) { best = tryLines; bestGap = gap; }
      }
      lines = best;
    }
    return { size, lines };
  }
  const size = sizes.at(-1);
  return { size, lines: wrap(text, boxWidth / size).slice(0, maxLines) };
}
export const lines = (fitted, style) => col({}, ...fitted.lines.map((line) => txt({ fontSize: fitted.size, ...style }, line)));

// ---------------------------------------------------------------------------
// 顔（種族の顔。点の絵）と色（ポップな 8 組）
// ---------------------------------------------------------------------------
export function character(id, topic) {
  const ch = species.noahSpeciesCharacterOf(id, topic);
  return { sprite: ch.sprite, ground: ch.colors.ground, color: ch.colors.color, tone: ch.tone, pop: diagram.noahPinColors(ch.tone) };
}
/** 点の絵の SVG。size は、絵の幅（px）。 */
export function face(ch, size, color = ch.color) {
  const w = ch.sprite[0].length, hgt = ch.sprite.length;
  const d = ch.sprite.flatMap((r, y) => r.split('').flatMap((dot, x) => (dot === '#' ? [`M${x} ${y}h1v1h-1z`] : []))).join('');
  return el('svg', { width: size, height: Math.round(size * hgt / w), viewBox: `0 0 ${w} ${hgt}`, style: { display: 'flex' } }, el('path', { d, fill: color, 'shape-rendering': 'crispEdges' }));
}
/** 顔の札（角の丸い四角。面は分野の色）。 */
export function faceTile(ch, size, { radius = Math.round(size * 0.22), ground = ch.ground, color = ch.color, ring = null } = {}) {
  return box({ width: size, height: size, borderRadius: radius, background: ground, alignItems: 'center', justifyContent: 'center', ...(ring ? { border: `${ring.width}px solid ${ring.color}` } : {}) },
    face(ch, Math.round(size * 0.66), color));
}

// ---------------------------------------------------------------------------
// 成果までの工程（棒）
// ---------------------------------------------------------------------------
/**
 * 説明の工程（explanation.steps）から、最初の成果までの道のりを作る。
 * - after をたどって、いちばん長い道を取る。
 * - 同じ工程を待つ道具（依頼の内容で Agent が 1 つ選ぶ物）は、1 つの「Agent が動く」にまとめる。
 * 返す物: [{ kind: 'tap' | 'human' | 'review' | 'auto', label }]
 */
export function pathOf(steps) {
  const SHORT = {}; // 工程の名前は、本番の説明（explanation.steps[].label）のまま出す（サインイン・接続・依頼する）。
  const byId = new Map(steps.map((s) => [s.id, s]));
  const depth = new Map();
  const depthOf = (s) => { if (depth.has(s.id)) return depth.get(s.id); const d = 1 + Math.max(0, ...(s.after ?? []).map((id) => (byId.has(id) ? depthOf(byId.get(id)) : 0))); depth.set(s.id, d); return d; };
  steps.forEach(depthOf);
  let last = steps.reduce((best, s) => (depthOf(s) > depthOf(best) ? s : best), steps[0]);
  const chain = [];
  for (let s = last; s; ) { chain.unshift(s); const prev = (s.after ?? []).map((id) => byId.get(id)).filter(Boolean).sort((a, b) => depthOf(b) - depthOf(a))[0]; s = prev; }
  return chain.map((s) => (s.id.startsWith('tool:')
    ? { kind: 'auto', label: 'Agent が動く' }
    : { kind: s.kind, label: SHORT[s.label] ?? s.labelJa ?? s.label }));
}
export const KIND_LABEL = { tap: '押す', human: '本人がやる', review: '確かめる', auto: 'Agent' };

// ---------------------------------------------------------------------------
// 描く
// ---------------------------------------------------------------------------
const satori = require('satori').default ?? require('satori');
const { Resvg, initWasm } = require('@resvg/resvg-wasm');
await initWasm(readFileSync(require.resolve('@resvg/resvg-wasm/index_bg.wasm')));
/**
 * フォント。細い字（400）は、今の本番と同じ public/fonts/noah-noto-sans-jp-regular.ttf。
 * 太い字（900）は、作業票 400 で足す public/fonts/noah-noto-sans-jp-black.ttf（別の場所にある時は NOAH_CARD_BLACK_FONT で渡す）。
 * 太い字が無い時は、細い字だけで描く（形は同じで、見出しが細くなる）。
 */
const REGULAR = fileURLToPath(new URL('public/fonts/noah-noto-sans-jp-regular.ttf', REPO));
const BLACK = process.env.NOAH_CARD_BLACK_FONT ?? fileURLToPath(new URL('public/fonts/noah-noto-sans-jp-black.ttf', REPO));
if (!existsSync(BLACK)) console.error(`太い字のフォントがありません（${BLACK}）。細い字だけで描きます。`);
export const FONTS = [{ name: 'Noah JP', data: readFileSync(REGULAR), weight: 400, style: 'normal' },
  ...(existsSync(BLACK) ? [{ name: 'Noah JP', data: readFileSync(BLACK), weight: 900, style: 'normal' }] : [])];
/** 絵を書き出す場所（既定は、今いるフォルダの card-out/）。 */
export const OUT = process.env.CARD_OUT ?? 'card-out';
export async function render(element, { width: w = 1200, height: hgt = 630, fonts = FONTS } = {}) {
  const svg = await satori(element, { width: w, height: hgt, fonts });
  const png = new Resvg(svg, { fitTo: { mode: 'width', value: w }, font: { loadSystemFonts: false } }).render().asPng();
  return { svg, png };
}
