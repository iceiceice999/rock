#!/usr/bin/env node
// Noah・Eve の画面の大きさ（余白・字・角・太さ・字の間）を、data/noah-design-scale.json の段だけにそろえる道具。
//   node scripts/noah-design-scale.mjs check          段に無い値を、ファイルと行と「直すとこうなる」で出す。値の無い色の名前も出す（1 つでもあれば終了コード 1）
//   node scripts/noah-design-scale.mjs fix            段に無い値を、いちばん合う段へ書き直す
//   node scripts/noah-design-scale.mjs report         使っている値の数を出す
//   check と fix は、後ろにファイルを並べると、その分だけを見る。
// 段の値を変えたい時は、表の px だけを直して fix を実行する。全部の画面が一度に変わる。
import { execFileSync } from 'node:child_process';
import { existsSync, readFileSync, writeFileSync } from 'node:fs';
import { fileURLToPath, pathToFileURL } from 'node:url';
import { join, relative, resolve } from 'node:path';

const root = fileURLToPath(new URL('..', import.meta.url));
const SHELL = 'components/noah-service-shell.module.css'; // 共通の色（明るい・暗い）を決めている所
export const SCALE = JSON.parse(readFileSync(join(root, 'data/noah-design-scale.json'), 'utf8'));

// scroll-margin・scroll-padding は、固定のヘッダーを避ける位置なので、余白として扱わない。
const SPACE = /^(?:(?:margin|padding)(?:-(?:top|right|bottom|left|block|inline)(?:-(?:start|end))?)?|(?:row-|column-|grid-)?gap)$/;
const SPACE_VARIABLE = /^--[\w-]*(?:gutter|gap|padding|space)$/;
const RADIUS = /^(?:border-(?:(?:top|bottom)-(?:left|right)|(?:start|end)-(?:start|end))-radius|border-radius|--[\w-]*radius)$/;
const LENGTH = /(?<![\w.#-])(-?)(\d*\.?\d+)(px|rem)\b/g;

const pick = (steps, value) => steps.find((step) => value > step.from && value <= step.to);
const multiple = (value, unit) => Math.round(value / unit) * unit;

export function spaceStep(px, scale = SCALE) {
  if (px < scale.space.smallest.below) return px;
  const step = pick(scale.space.steps, px);
  if (step) return step.px;
  return px <= scale.space.large.upTo ? multiple(px, scale.space.large.multipleOf) : px;
}
export function textStep(px, scale = SCALE) {
  if (px === 0) return 0; // 字を隠す時の 0
  return pick(scale.text.steps, px)?.px ?? multiple(px, scale.text.display.multipleOf);
}
export function radiusStep(px, scale = SCALE) {
  return pick(scale.radius.steps, px)?.px ?? px;
}
export function weightStep(weight, scale = SCALE) {
  return pick(scale.weight.steps, weight)?.value ?? weight;
}

/** 元の書き方（単位・先頭の 0 の有無）のまま、数だけを段の値にする。 */
function rewriteLength([whole, sign, digits, unit], step) {
  const px = Number(digits) * (unit === 'rem' ? 16 : 1);
  const next = step(px);
  if (Math.abs(next - px) < 0.001) return whole;
  const number = String(Number((unit === 'rem' ? next / 16 : next).toFixed(4)));
  return `${sign}${digits.startsWith('.') ? number.replace(/^0\./, '.') : number}${unit}`;
}

/**
 * 大きさの段ではない数を、よけて書き直す。
 * - 画面の幅から引く計算: calc(100% - 40px)、calc((100vw - 1152px) / 2)
 * - 変数の代わりの値: var(--noah-detail-header-height, 72px)（ヘッダーの高さなど、別の物の大きさ）
 */
function outsideMeasures(value, rewrite) {
  const kept = [];
  let text = value;
  for (const name of ['var(', 'calc(']) {
    for (let start = text.indexOf(name); start >= 0; start = text.indexOf(name, start + 1)) {
      let depth = 0; let end = start + name.length - 1;
      do { if (text[end] === '(') depth += 1; else if (text[end] === ')') depth -= 1; end += 1; } while (depth && end < text.length);
      const part = text.slice(start, end);
      if (name === 'calc(' && !/100(?:%|[sdl]?v[wh]|cq)/.test(part)) continue;
      text = `${text.slice(0, start)}<${kept.length}>${text.slice(end)}`;
      kept.push(part);
    }
  }
  let next = rewrite(text);
  while (/<\d+>/.test(next)) next = next.replace(/<(\d+)>/g, (_, index) => kept[Number(index)]);
  return next;
}

/** 1 つの宣言の値を、段にそろえた値にして返す。 */
export function scaleValue(property, value, scale = SCALE) {
  const lengths = (text, step) => text.replace(LENGTH, (...match) => rewriteLength(match, step));
  if (SPACE.test(property) || SPACE_VARIABLE.test(property)) {
    // 左右の片側だけにある大きい余白は、重なる部品（「…」や閉じる印）をよける幅。小さくすると重なるので、8 の倍数へ切り上げる。
    const { from, multipleOf } = scale.space.oneSide;
    const clearance = (px) => (px >= from && px <= scale.space.large.upTo ? Math.ceil(px / multipleOf) * multipleOf : spaceStep(px, scale));
    if (/^padding-(?:left|right|inline-start|inline-end)$/.test(property)) return outsideMeasures(value, (text) => lengths(text, clearance));
    const sides = property === 'padding' && !value.includes('(') ? value.split(/(\s+)/) : [];
    if (sides.length === 7 && sides[2] !== sides[6]) return sides.map((side, index) => lengths(side, index === 2 || index === 6 ? clearance : (px) => spaceStep(px, scale))).join('');
    return outsideMeasures(value, (text) => lengths(text, (px) => spaceStep(px, scale)));
  }
  if (property === 'font-size') return outsideMeasures(value, (text) => lengths(text, (px) => textStep(px, scale)));
  if (property === 'font-weight') return value.replace(/^\d+(?=\D|$)/, (weight) => weightStep(Number(weight), scale));
  if (property === 'letter-spacing') {
    const [, digits, unit] = /^(\d*\.?\d+)(em|px)$/.exec(value) ?? [];
    return digits && Number(digits) > scale.tracking[unit] ? 'normal' : value;
  }
  if (property === 'font') {
    const parts = /^((?:[a-z-]+\s+)*)(\d{3})?(\s*)([\s\S]*)$/.exec(value);
    const weight = parts[2] ? weightStep(Number(parts[2]), scale) : '';
    const rest = parts[4];
    const slash = rest.search(/\s*\//);
    const size = slash < 0 ? /^(?:clamp\([^)]*\)|\S+)/.exec(rest)?.[0].length ?? 0 : slash;
    return `${parts[1]}${weight}${parts[3]}${lengths(rest.slice(0, size), (px) => textStep(px, scale))}${rest.slice(size)}`;
  }
  if (RADIUS.test(property)) {
    const all = [...value.matchAll(LENGTH)].map((match) => Number(match[2]) * (match[3] === 'rem' ? 16 : 1));
    const bubble = all.length > 1 && Math.max(...all) > 5.5; // 吹き出しのとがった角は残す
    return lengths(value, (px) => (bubble && px <= 5.5 ? px : radiusStep(px, scale)));
  }
  return value;
}

/** 宣言を 1 つずつ渡す。注釈・文字列・url() の中は読まない。入れ子の規則も読む。 */
export function eachDeclaration(css, visit) {
  const blank = (match) => match.replace(/[^\n]/g, ' ');
  const text = css.replace(/\/\*[\s\S]*?\*\//g, blank).replace(/url\([^)]*\)/g, blank).replace(/"(?:[^"\\\n]|\\.)*"|'(?:[^'\\\n]|\\.)*'/g, blank);
  const selectors = [];
  let start = 0;
  for (let index = 0; index < text.length; index += 1) {
    const mark = text[index];
    if (mark !== '{' && mark !== '}' && mark !== ';') continue;
    const segment = text.slice(start, index);
    if (mark === '{') selectors.push(css.slice(start, index).replace(/\/\*[\s\S]*?\*\//g, '').trim().replace(/\s+/g, ' '));
    else {
      const colon = segment.indexOf(':');
      if (selectors.length && colon > 0) {
        const property = segment.slice(0, colon).trim();
        const raw = segment.slice(colon + 1);
        const lead = raw.length - raw.trimStart().length;
        const from = start + colon + 1 + lead;
        if (/^-{0,2}[a-z][\w-]*$/i.test(property)) visit({ property, value: css.slice(from, from + raw.trim().length), from, selector: selectors.join(' ') });
      }
      if (mark === '}') selectors.pop();
    }
    start = index + 1;
  }
}

export function scopeFiles(scale = SCALE) {
  const include = scale.scope.include.map((pattern) => new RegExp(pattern));
  return execFileSync('git', ['ls-files', '-z', 'components', 'app/noah'], { cwd: root, encoding: 'utf8' })
    .split('\0').filter((path) => include.some((pattern) => pattern.test(path)))
    .concat(scale.scope.shared).sort();
}

const excepted = (exceptions, path, selector) => exceptions.find((item) => item.file === path && (!item.selector || selector.includes(item.selector)));

/** 1 枚の CSS を調べる。返す物: 段に無い値の一覧と、直した後の CSS と、使った例外。 */
export function scaleCss(css, path = '', scale = SCALE) {
  const findings = []; const used = new Set();
  let next = ''; let copied = 0;
  eachDeclaration(css, ({ property, value, from, selector }) => {
    const want = scaleValue(property, value, scale);
    if (want === value) return;
    const reason = excepted(scale.exceptions, path, selector);
    if (reason) { used.add(reason); return; }
    findings.push({ path, line: css.slice(0, from).split('\n').length, selector, property, value, want });
    next += css.slice(copied, from) + want; copied = from + value.length;
  });
  return { findings, css: next + css.slice(copied), used };
}

/**
 * どこにも値が無い色の名前（`--noah-theme-*`・`--os-*`・`--sky-*`）を探す。
 * 無い名前は、予備の色（たいてい片方の表示だけの色）が出て、暗い表示で「白い箱に白い字」になる。
 */
export function unknownColors(files = scopeFiles(), read = (path) => readFileSync(join(root, path), 'utf8')) {
  const names = (css) => [...css.matchAll(/(--(?:noah-theme|os|sky)-[\w-]+)['"]?\]?\s*:/g)].map((match) => match[1]);
  const sources = execFileSync('git', ['ls-files', '-z', '--', 'app/*.css', 'app/*.tsx', 'components/*.css', 'components/*.tsx', 'components/*.ts', 'lib/*.ts'], { cwd: root, encoding: 'utf8' }).split('\0').filter((path) => path && existsSync(join(root, path)));
  // --noah-theme-* は、殻の値だけを数える。1 つの画面の中だけの値は、ほかの画面では使えない。
  const shared = new Set(names(readFileSync(join(root, SHELL), 'utf8')));
  for (const path of sources) for (const name of names(readFileSync(join(root, path), 'utf8'))) if (!name.startsWith('--noah-theme-')) shared.add(name);
  return files.flatMap((path) => {
    const css = read(path); const own = new Set(names(css));
    return [...new Set([...css.matchAll(/var\(\s*(--(?:noah-theme|os|sky)-[\w-]+)/g)].map((match) => match[1]))].filter((name) => !shared.has(name) && !own.has(name)).map((name) => ({ path, name }));
  });
}

function main() {
  const [command = 'check', ...named] = process.argv.slice(2);
  if (!['check', 'fix', 'report'].includes(command)) { console.error('使い方: node scripts/noah-design-scale.mjs check|fix|report [ファイル…]'); process.exit(2); }
  const inScope = scopeFiles();
  const files = named.length ? named.map((path) => relative(root, resolve(path))).filter((path) => inScope.includes(path)) : inScope;
  const used = new Set(); const findings = []; const counts = {};
  for (const path of files) {
    const css = readFileSync(join(root, path), 'utf8');
    const result = scaleCss(css, path);
    findings.push(...result.findings); result.used.forEach((item) => used.add(item));
    if (command === 'fix' && result.css !== css) writeFileSync(join(root, path), result.css);
    if (command === 'report') eachDeclaration(css, ({ property, value }) => {
      const kind = SPACE.test(property) ? '余白' : property === 'font-size' ? '字' : RADIUS.test(property) ? '角' : property === 'font-weight' ? '太さ' : '';
      if (!kind) return;
      for (const token of kind === '太さ' ? [value] : value.match(LENGTH) ?? []) { counts[kind] ??= new Map(); counts[kind].set(token.replace('-', ''), (counts[kind].get(token.replace('-', '')) ?? 0) + 1); }
    });
  }
  if (command === 'report') {
    for (const [kind, map] of Object.entries(counts)) console.log(`${kind}: ${map.size} 種類  ${[...map].sort((a, b) => b[1] - a[1]).slice(0, 24).map(([token, count]) => `${token}×${count}`).join(' ')}`);
    return;
  }
  const stale = named.length ? [] : SCALE.exceptions.filter((item) => !used.has(item));
  if (command === 'fix') console.log(`noah design scale: ${files.length} 枚を見て、${findings.length} か所を段にそろえた。`);
  else {
    for (const { path, line, property, value, want } of findings.slice(0, 80)) console.error(`${path}:${line} ${property}: ${value} → ${want}`);
    if (findings.length) console.error(`noah design scale: 段に無い値が ${findings.length} か所。npm run noah:design:fix で直る（決まりは DESIGN.md）。`);
    for (const item of stale) console.error(`noah design scale: 使われていない例外 ${item.file} ${item.selector ?? ''}。data/noah-design-scale.json から消す。`);
    const unknown = unknownColors(files);
    for (const { path, name } of unknown) console.error(`noah design scale: ${path} の ${name} は、どこにも値が無い。使える名前は DESIGN.md の Colors。`);
    if (findings.length || stale.length || unknown.length) process.exitCode = 1;
    else console.log(`noah design scale: ${files.length} 枚の CSS は、全部の余白・字・角・太さ・字の間が決まりの中。例外 ${SCALE.exceptions.length} 件。`);
  }
}
if (import.meta.url === pathToFileURL(process.argv[1] ?? '').href) main();
