// 入口ページの、公開の前の検査と、部品の読み書きの道具。
// 使い方は README.md。試験は tests/avokado-entrance.test.mjs。
import { readFileSync, writeFileSync, existsSync } from 'node:fs';
import { createHash } from 'node:crypto';
import { join, resolve } from 'node:path';

export const 種類の一覧 = ['題', '文', '画像', '動画', '数字', 'ボタン'];
export const 決まった文 = ['機械にならないための機械。', 'パソコンの前に、1日15時間。'];
export const 載せない文 = ['2人で始めた会社', '二人で始めた会社'];
export const 書かない言葉 = ['解約しにくい', 'データ無制限'];
// 手本の会社のページだと見える名前。入口のフォルダのどのファイルにも、あってはいけない（このファイルだけは別）。
// 大文字と小文字・全角と半角をそろえてから比べる。書体の名前の -apple-system だけは別。
export const 手本の名前 = ['apple', 'アップル', 'macbook', 'マックブック', 'proled', 'xdr', 'retina'];
const そろえる = (t) => t.normalize('NFKC').toLowerCase().replaceAll('-apple-system', '');
// ボタンの行き先に使える形。
export const 行き先の形 = /^(https:\/\/|mailto:|#)[^\s<>"']*$/;
// 見た人の情報を集めたり、外へ送ったりする呼び出し。動かない 1 枚なので、1 つも要らない。
const 集める呼び出し = ['localStorage', 'sessionStorage', 'document.cookie', 'indexedDB', 'sendBeacon', 'XMLHttpRequest', 'fetch(', 'WebSocket', 'EventSource', 'geolocation', 'import(', '<form', '<input', ' ping='];
const 調べるファイル = ['index.html', 'slots.json', 'motion.json', 'assets.json', 'content-map.json', 'release.json', 'README.md', 'slot.mjs'];

export const escAttr = (s) => String(s ?? '').replace(/&/g, '&amp;').replace(/"/g, '&quot;').replace(/</g, '&lt;').replace(/>/g, '&gt;');
export const escText = (s) => String(s ?? '').replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;');

/** 部品 1 個の、目印の中に入る HTML。画像・動画は、中身（道筋）から作る。 */
export function innerOf(slot) {
  if (slot.種類 === '動画') {
    return `<canvas class="scrub" data-frames="${escAttr(slot.中身)}" data-frames-small="${escAttr(slot.小さい版)}" data-count="${Number(slot.コマ数) || 0}" aria-hidden="true"></canvas>`;
  }
  if (slot.種類 === '画像') {
    const alt = escAttr(slot.説明);
    if (!slot.中身) return `<span class="ph" role="img" aria-label="${alt}"></span>`;
    const img = `<img src="${escAttr(slot.中身)}" alt="${alt}" loading="lazy" decoding="async">`;
    return slot.止まった絵 ? `<picture><source media="(prefers-reduced-motion: reduce)" srcset="${escAttr(slot.止まった絵)}">${img}</picture>` : img;
  }
  return slot.中身;
}

export function readSlots(dir) {
  return JSON.parse(readFileSync(join(dir, 'slots.json'), 'utf8'));
}

/** 部品 1 個を 1 行に書く。1 個を替えた時の違いが、1 行だけになる。 */
export function writeSlots(dir, data) {
  const { 部品, ...head } = data;
  const top = Object.entries(head).map(([k, v]) => `"${k}": ${JSON.stringify(v)},\n`).join('');
  writeFileSync(join(dir, 'slots.json'), `{\n${top}"部品": [\n${部品.map((s) => JSON.stringify(s)).join(',\n')}\n]\n}\n`);
}

export function innerInHtml(html, 番号) {
  const a = `<!--s:${番号}-->`;
  const b = `<!--/s:${番号}-->`;
  const i = html.indexOf(a);
  const j = html.indexOf(b);
  if (i < 0 || j < i || html.indexOf(a, i + 1) >= 0) return null;
  return html.slice(i + a.length, j);
}

export function tagInHtml(html, 番号) {
  const m = html.match(new RegExp(`<[a-z0-9]+\\b[^>]*\\sdata-slot="${番号}"[^>]*>`));
  return m ? m[0] : null;
}

export function readmeMark(readmeText) {
  const lines = readmeText.split('\n');
  const end = lines.findIndex((l) => l.includes('spec-timeline:start'));
  return createHash('sha256').update(lines.slice(0, end < 0 ? lines.length : end).join('\n')).digest('hex').slice(0, 16);
}

/** 外から読み込む物（画像・書体・プログラム・様式）を挙げる。リンク（a の href）は数えない。 */
export function outsideLoads(html) {
  const out = [];
  const add = (kind, v) => out.push(`${kind}: ${v.slice(0, 80)}`);
  const outside = /(^|[\s,=("'])(https?:)?\/\/[a-z0-9]/i;
  const blocks = /<(style|script)\b[^>]*>([\s\S]*?)<\/\1>/gi;
  // 様式とプログラムの中には、外の道筋を 1 つも書かない。
  for (const m of html.matchAll(blocks)) {
    for (const u of m[2].matchAll(/(https?:)?\/\/[a-z0-9][^\s'")]*/gi)) add(m[1].toLowerCase(), u[0]);
    for (const u of m[2].matchAll(/@import\b[^;]*/gi)) add('@import', u[0]);
    if (/@font-face/i.test(m[2])) add('書体', '@font-face');
  }
  // タグの属性。a の href（リンク）だけは数えない。
  for (const m of html.replace(/(<(style|script)\b[^>]*>)[\s\S]*?(<\/\2>)/gi, '$1$3').matchAll(/<([a-z][a-z0-9]*)\b([^>]*)>/gi)) {
    const tag = m[1].toLowerCase();
    if (tag === 'base') add('base', m[0]);
    for (const a of m[2].matchAll(/([a-z:-]+)\s*=\s*("[^"]*"|'[^']*'|[^\s>]+)/gi)) {
      const name = a[1].toLowerCase();
      if (tag === 'a' && name === 'href') continue;
      if (name === 'alt' || name === 'aria-label' || name === 'content') continue;
      if (outside.test(a[2].replace(/^["']|["']$/g, ' '))) add(tag, `${name}=${a[2]}`);
    }
  }
  return out;
}

/** 公開の前の検査。足りない物を、名前ごとの一覧で返す。全部が空の時だけ「公開してよい」。 */
export function inspect(dir) {
  const read = (f) => (existsSync(join(dir, f)) ? readFileSync(join(dir, f), 'utf8') : null);
  const html = read('index.html') ?? '';
  const r = { 無いファイル: [], 手本の名前: [], 外の読み込み: [], 仮の部品: [], まだの動き: [], 無い決まった文: [], 載せない文: [], 書かない言葉: [], 集める呼び出し: [], 部品のずれ: [], 入れていない項目: [], 出どころの無い素材: [], 見ていない手本: [] };
  for (const f of 調べるファイル) {
    const t = read(f);
    if (t === null) { r.無いファイル.push(f); continue; }
    const n = そろえる(t);
    for (const w of 手本の名前) if (n.includes(w)) r.手本の名前.push(`${f}: ${w}`);
    for (const w of 載せない文) if (n.includes(w)) r.載せない文.push(`${f}: ${w}`);
    for (const w of 書かない言葉) if (t.includes(w)) r.書かない言葉.push(`${f}: ${w}`);
  }
  r.外の読み込み = outsideLoads(html);
  for (const w of 決まった文) if (!html.includes(w)) r.無い決まった文.push(w);
  for (const w of 集める呼び出し) if (html.includes(w)) r.集める呼び出し.push(w);

  let slots = [];
  try { slots = readSlots(dir).部品; } catch { r.無いファイル.push('slots.json（読めない）'); }
  const seen = new Set();
  for (const s of slots) {
    if (seen.has(s.番号)) r.部品のずれ.push(`${s.番号}: 番号が重なる`);
    seen.add(s.番号);
    if (!種類の一覧.includes(s.種類)) r.部品のずれ.push(`${s.番号}: 種類が違う`);
    const inner = innerInHtml(html, s.番号);
    const tag = tagInHtml(html, s.番号);
    if (inner === null || tag === null) { r.部品のずれ.push(`${s.番号}: ページに無い`); continue; }
    if (inner !== innerOf(s)) r.部品のずれ.push(`${s.番号}: 中身が表と違う`);
    if (tag.includes('data-kari="1"') !== !!s.仮) r.部品のずれ.push(`${s.番号}: 仮の印が表と違う`);
    if (s.仮) { r.仮の部品.push(s.番号); continue; }
    const media = s.種類 === '画像' || s.種類 === '動画';
    if (!String(s.中身).trim()) r.部品のずれ.push(`${s.番号}: 中身が空なのに、仮の印が無い`);
    else if (s.種類 === '画像' && !existsSync(resolve(dir, s.中身))) r.部品のずれ.push(`${s.番号}: 画像のファイルが無い`);
    else if (s.種類 === '動画' && !(Number(s.コマ数) > 0 && existsSync(resolve(dir, s.中身.replace('{n}', '0001'))))) r.部品のずれ.push(`${s.番号}: 映像のコマが無い`);
    if (!media && s.種類 === 'ボタン') {
      const href = (tag.match(/\shref="([^"]*)"/) || [])[1] ?? '';
      if (href !== escAttr(s.行き先) || !行き先の形.test(s.行き先 ?? '')) r.部品のずれ.push(`${s.番号}: 行き先が表と違うか、使えない形`);
    }
  }
  for (const m of html.matchAll(/data-slot="(\d+)"/g)) if (!seen.has(m[1])) r.部品のずれ.push(`${m[1]}: 表に無い`);

  try {
    const mo = JSON.parse(read('motion.json'));
    // 手本と収録を見て、比を測るまでは、動きの表を「全部」とは言えない。
    for (const k of ['手本のページ', '本人の画面収録', '手本を測った比']) if (!mo.見た物?.[k] || String(mo.見た物[k]).startsWith('まだ')) r.見ていない手本.push(k);
    if (!Array.isArray(mo.動き) || mo.動き.length === 0) r.まだの動き.push('動きの表が空');
    for (const m of mo.動き) {
      if (m.状態 === '入れた') { if (!html.includes(`data-motion="${m.番号}"`)) r.まだの動き.push(`${m.番号} ${m.名前}（ページに印が無い）`); }
      else r.まだの動き.push(`${m.番号} ${m.名前}`);
    }
  } catch { r.無いファイル.push('motion.json（読めない）'); }
  try {
    for (const c of JSON.parse(read('content-map.json')).項目) {
      if (c.状態 !== '入れた' || !c.部品.length || c.部品.some((n) => !seen.has(n))) r.入れていない項目.push(`README ${c.行} 行目: ${c.項目}`);
    }
  } catch { r.無いファイル.push('content-map.json（読めない）'); }
  try {
    const rows = new Map(JSON.parse(read('assets.json')).素材.map((a) => [a.番号, a]));
    for (const s of slots) {
      if (s.種類 !== '画像' && s.種類 !== '動画') continue;
      const a = rows.get(s.番号);
      if (!a || !a.出どころ || !a.分け || (!s.仮 && String(a.出どころ).startsWith('まだ無い'))) r.出どころの無い素材.push(s.番号);
      else if (a.分け === '新しく作る物' && a.画質 !== '一番低い') r.出どころの無い素材.push(`${s.番号}: 画質が一番低くない`);
    }
  } catch { r.無いファイル.push('assets.json（読めない）'); }

  r.公開してよい = Object.entries(r).every(([, v]) => !Array.isArray(v) || v.length === 0);
  return r;
}
