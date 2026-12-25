// 入口ページの、公開の前の検査と、部品の読み書きの道具。
// 使い方は README.md。試験は tests/avokado-entrance.test.mjs。
import { readFileSync, writeFileSync, existsSync } from 'node:fs';
import { createHash } from 'node:crypto';
import { join } from 'node:path';

export const 種類の一覧 = ['題', '文', '画像', '動画', '数字', 'ボタン'];
export const 決まった文 = ['機械にならないための機械。', 'パソコンの前に、1日15時間。'];
export const 載せない文 = ['2人で始めた会社', '二人で始めた会社'];
export const 書かない言葉 = ['解約しにくい', 'データ無制限'];
// 手本の会社のページだと見える名前。入口のフォルダのどのファイルにも、あってはいけない（このファイルだけは別）。
// 大文字と小文字・全角と半角をそろえてから比べる。書体の名前の -apple-system だけは別。
export const 手本の名前 = ['apple', 'アップル', 'macbook', 'マックブック', 'proled', 'xdr', 'retina'];
const そろえる = (t) => t.normalize('NFKC').toLowerCase().replaceAll('-apple-system', '');
// ボタンの行き先に使える形。連絡先は公開のリポジトリに入れないので、mailto: は使えない。
export const 行き先の形 = /^(https:\/\/|#)[^\s<>"']*$/;
// 見た人の情報を集めたり、外へ送ったりする呼び出し。動かない 1 枚なので、1 つも要らない。
const 集める呼び出し = ['localStorage', 'sessionStorage', 'document.cookie', 'indexedDB', 'sendBeacon', 'XMLHttpRequest', 'fetch(', 'WebSocket', 'EventSource', 'geolocation', 'import(', '<form', '<input', ' ping='];
const 調べるファイル = ['index.html', 'slots.json', 'motion.json', 'assets.json', 'content-map.json', 'release.json', 'README.md', 'slot.mjs'];

export const escAttr = (s) => String(s ?? '').replace(/&/g, '&amp;').replace(/"/g, '&quot;').replace(/</g, '&lt;').replace(/>/g, '&gt;');
export const escText = (s) => String(s ?? '').replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;');

const もどす = (s) => s.replace(/&quot;/g, '"').replace(/&lt;/g, '<').replace(/&gt;/g, '>').replace(/&amp;/g, '&');
const 閉じない = new Set(['area', 'base', 'br', 'col', 'embed', 'hr', 'img', 'input', 'link', 'meta', 'source', 'track', 'wbr']);

/** HTML を、位置の付いた要素と文の並びにする。様式・プログラム・注釈の中は読まない。 */
export function parseHtml(html) {
  const re = /<!--[\s\S]*?-->|<(script|style)\b[\s\S]*?<\/\1\s*>|<\/([a-z][a-z0-9]*)\s*>|<([a-z][a-z0-9]*)((?:\s+[^\s=>\/]+(?:\s*=\s*(?:"[^"]*"|'[^']*'|[^\s>"']+))?)*)\s*\/?>/gi;
  const nodes = [];
  const texts = [];
  const stack = [];
  let at = 0;
  let box = null;
  let note = '';
  const text = (end) => { if (html.slice(at, end).trim()) texts.push({ start: at, end, parent: stack.at(-1) ?? null, box }); };
  for (const m of html.matchAll(re)) {
    text(m.index);
    at = m.index + m[0].length;
    if (m[0].startsWith('<!--')) { if (/═ S-\d+ ｜/.test(m[0])) note = m[0]; continue; }
    if (m[1]) continue;
    if (m[2]) {
      const k = stack.findLastIndex((n) => n.tag === m[2].toLowerCase());
      if (k < 0) continue;
      for (const n of stack.splice(k)) n.innerEnd = m.index;
      continue;
    }
    const attr = {};
    for (const a of m[4].matchAll(/([^\s=]+)(?:\s*=\s*("[^"]*"|'[^']*'|[^\s"']+))?/g)) attr[a[1].toLowerCase()] = もどす((a[2] ?? '').replace(/^(["'])([\s\S]*)\1$/, '$2'));
    const n = { tag: m[3].toLowerCase(), attr, class: (attr.class ?? '').split(/\s+/), start: m.index, tagEnd: at, innerEnd: at, parent: stack.at(-1) ?? null, children: [] };
    if ('data-slot' in attr) box = { 番号: attr['data-slot'], 出どころ: (note.includes(attr['data-slot']) && note.match(/README [0-9０-９〜・行]+/)?.[0]) || '' };
    else if (n.class.includes('tools')) box = null; // ここから下は、ページの道具。部品ではない
    n.box = box;
    n.parent?.children.push(n);
    nodes.push(n);
    if (!閉じない.has(n.tag)) { stack.push(n); n.innerEnd = html.length; }
  }
  for (const n of nodes) n.end = 閉じない.has(n.tag) ? n.tagEnd : html.indexOf('>', n.innerEnd) + 1;
  return { nodes, texts };
}

const 親たち = function* (n) { for (let p = n; p; p = p.parent) yield p; };
/** 押す所の印（‹ › × + など）と、プログラムが書き直す字。部品ではない。 */
export const 操作の印 = (n) => [...親たち(n)].some((p) => p.tag === 'i' || p.class.includes('open') || p.class.includes('steps-ui') || (p.tag === 'button' && p.class.includes('round')));

/** ページの中の部品を、上から順に読む。row が、表に書く 1 行（「替えた」だけは、ページからは分からない）。 */
export function readParts(html) {
  const { nodes, texts } = parseHtml(html);
  const isPart = (n) => 'data-part' in n.attr;
  const parts = nodes.filter(isPart).map((n) => {
    const 番号 = n.attr['data-part'];
    const row = { 番号, 箱: n.box?.番号 ?? '', 種類: '文', 中身: '', 仮: 'data-draft' in n.attr, 替えた: false };
    const p = { row, node: n, holes: [] };
    if (n.tag === 'img') Object.assign(row, { 種類: '画像', 中身: n.attr.src ?? '', 説明: n.attr.alt ?? '' });
    else if (n.tag === 'video') {
      p.source = n.children.find((c) => c.tag === 'source');
      Object.assign(row, { 種類: '動画', 中身: p.source?.attr.src ?? '', 説明: n.attr['aria-label'] ?? '', 止まった絵: n.attr.poster ?? '' });
    } else {
      row.種類 = /^h[1-6]$/.test(n.tag) ? '題' : n.tag === 'a' || n.tag === 'button' ? 'ボタン' : '文';
      // 文の中に別の部品（札・ボタン・数字）がある時は、そこを {番号} と書く。替えても、別の部品は残る。
      for (const c of n.children) {
        const inside = nodes.filter((x) => isPart(x) && x.start >= c.start && x.end <= c.end);
        if (inside.length || c.tag === 'i') p.holes.push({ start: c.start, end: c.end, 名: inside.map((x) => `{${x.attr['data-part']}}`).join('') || '{印}' });
      }
      let at = n.tagEnd;
      for (const h of p.holes) { row.中身 += html.slice(at, h.start) + h.名; at = h.end; }
      row.中身 = (row.中身 + html.slice(at, n.innerEnd)).trim();
      // 大きく見せる数（class が n）・日付（class が d）・数え上がる数（data-count）
      if (row.種類 === '文' && ('data-count' in n.attr || ((n.class.includes('n') || n.class.includes('d')) && /[0-9０-９]/.test(row.中身)))) row.種類 = '数字';
      if (!row.中身 && n.tag === 'button') { row.中身 = n.attr['aria-label'] ?? ''; p.名札 = true; } // 字の無いボタンは、読み上げの名前が中身
      if (n.tag === 'a') row.行き先 = n.attr.href ?? '';
      if ('data-local-only' in n.attr) { p.漏れ = row.中身 !== ''; row.中身 = ''; row.印 = '手元だけ'; }
    }
    const asset = [...親たち(n)].find((x) => 'data-asset' in x.attr);
    if (asset && (row.種類 === '画像' || row.種類 === '動画')) row.素材 = asset.attr['data-asset'].match(/A-\d+/)?.[0] ?? '';
    if (n.box?.出どころ) row.出どころ = n.box.出どころ;
    return p;
  });
  const 番号なし = [
    ...nodes.filter((n) => n.box && !isPart(n) && (n.tag === 'img' || n.tag === 'video')),
    ...texts.filter((t) => t.box && !操作の印(t.parent) && ![...親たち(t.parent)].some(isPart)),
  ].map((n) => `${n.box.番号}: 番号の無い部品がある（${html.slice(n.start, n.end).trim().slice(0, 40)}）`);
  return { parts, 番号なし };
}

/** ページと表が合っているか。違う番号と、違う所を返す。空なら合っている。 */
export function mismatches(html, slots) {
  const { parts, 番号なし } = readParts(html);
  const out = [...番号なし];
  const page = new Map();
  for (const p of parts) {
    const s = p.row;
    if (page.has(s.番号)) out.push(`${s.番号}: 番号が重なる`);
    page.set(s.番号, s);
    if (!/^S-\d{2}-[1-9]\d*$/.test(s.番号) || !s.番号.startsWith(`${s.箱}-`)) out.push(`${s.番号}: 番号が、箱と合わない`);
    if (p.漏れ) out.push(`${s.番号}: 手元だけの部品に、中身が入っている`);
    if (s.行き先 !== undefined && !行き先の形.test(s.行き先)) out.push(`${s.番号}: 使えない形の行き先`);
  }
  const seen = new Set();
  for (const s of slots) {
    if (seen.has(s.番号)) { out.push(`${s.番号}: 表の番号が重なる`); continue; }
    seen.add(s.番号);
    const h = page.get(s.番号);
    if (!h) { out.push(`${s.番号}: ページに無い`); continue; }
    if (typeof s.替えた !== 'boolean') out.push(`${s.番号}: 「替えた」が true か false でない`);
    for (const k of new Set([...Object.keys(h), ...Object.keys(s)])) if (k !== '替えた' && h[k] !== s[k]) out.push(`${s.番号}: ${k} が表と違う`);
  }
  for (const n of page.keys()) if (!seen.has(n)) out.push(`${n}: 表に無い`);
  if (!out.length && slots.some((s, i) => s.番号 !== parts[i].row.番号)) out.push('表の並びが、ページと違う');
  return out;
}

export function readSlots(dir) {
  return JSON.parse(readFileSync(join(dir, 'slots.json'), 'utf8'));
}

/** 部品 1 個を 1 行に書く。1 個を替えた時の違いが、1 行だけになる。 */
export function slotsText(data) {
  const { 部品, ...head } = data;
  const top = Object.entries(head).map(([k, v]) => `"${k}": ${JSON.stringify(v)},\n`).join('');
  return `{\n${top}"部品": [\n${部品.map((s) => JSON.stringify(s)).join(',\n')}\n]\n}\n`;
}
export function writeSlots(dir, data) {
  writeFileSync(join(dir, 'slots.json'), slotsText(data));
}

const partOf = (html, 番号) => readParts(html).parts.find((p) => p.row.番号 === 番号)?.node;
export function innerInHtml(html, 番号) {
  const n = partOf(html, 番号);
  return n ? html.slice(n.tagEnd, n.innerEnd) : null;
}
export function tagInHtml(html, 番号) {
  const n = partOf(html, 番号);
  return n ? html.slice(n.start, n.tagEnd) : null;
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
  const seen = new Set(slots.map((s) => s.番号));
  r.部品のずれ.push(...mismatches(html, slots));
  for (const s of slots) {
    if (!種類の一覧.includes(s.種類)) r.部品のずれ.push(`${s.番号}: 種類が違う`);
    if (s.仮) r.仮の部品.push(s.番号);
  }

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
