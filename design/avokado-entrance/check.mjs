// 入口ページの 2 つの検査（リポジトリの写しの検査・公開の前の検査）と、部品の読み書きの道具。
// 使い方は README.md。試験は tests/avokado-entrance.test.mjs。
import { readFileSync, writeFileSync, existsSync, readdirSync } from 'node:fs';
import { createHash } from 'node:crypto';
import { basename, join } from 'node:path';

export const 種類の一覧 = ['題', '文', '画像', '動画', '数字', 'ボタン'];
export const 箱の番号 = Array.from({ length: 24 }, (_, i) => `S-${String(i + 1).padStart(2, '0')}`);
export const 決まった文 = ['機械にならないための機械。', 'パソコンの前に、1日15時間。'];
export const 載せない文 = ['2人で始めた会社', '二人で始めた会社'];
export const 書かない言葉 = ['解約しにくい', 'データ無制限'];
// 手本の会社のページだと見える名前。このファイルのほかの、どのファイルにも書かない。
// 大文字と小文字・全角と半角をそろえてから比べる。
export const 手本の名前 = ['apple', 'アップル', 'macbook', 'マックブック', 'proled', 'xdr', 'retina'];
// 手本の会社の端末の名前。英字の 1 語として出た時だけ数える。「許す言葉」にある物は数えない。
export const 端末の名前 = ['mac', 'iphone', 'ipad'];
// 仮の決め。README にある、対応する端末の事実の名前だけを許す。
export const 許す言葉 = [
  { 言葉: 'mac', 理由: '自分のパソコンで Agent を動かす時の、対応する端末の名前。README にある' },
  { 言葉: 'iphone', 理由: '回線を使う端末の名前。README にある' },
];
// ページからリンクしてよい所。今の index.html にある物だけ。ほかへのリンクを足す時は、ここにも足す。
export const 許すリンク = ['https://avoado.si', 'https://avocadomini.si', 'https://github.com/iceiceice999/rock'];
const 例のリンク = 'https://example.com'; // 使い方と試験の例。ページの中では許さない
// ボタンの行き先に使える形。連絡先は公開のリポジトリに入れないので、mailto: は使えない。
export const 行き先の形 = /^(https:\/\/|#)[^\s<>"']*$/;
// 見た人の情報を集める・外へ送る・人ごとに中身を変える・地図を出す時に要る呼び出し。1 つも要らない。
const 集める呼び出し = ['sessionStorage', 'document.cookie', 'cookieStore', 'indexedDB', 'sendBeacon', 'XMLHttpRequest', 'fetch(', 'WebSocket', 'EventSource', 'RTCPeerConnection', 'serviceWorker', 'geolocation', 'document.referrer', 'location.search', 'URLSearchParams', 'import(', '<form', '<input', '<iframe', '<object', '<embed', 'http-equiv', ' ping=', 'gtag(', 'dataLayer'];
// 番号と動きの切り替えを覚えるためだけの保存。この形のほかの使い方は、数える。
const 覚える道具 = 'const store = { get(k) { try { return localStorage.getItem(k); } catch (e) { return null; } }, set(k, v) { try { localStorage.setItem(k, v); } catch (e) {} } };';
const 覚える使い方 = /\bstore\.(?:get\('front2\.(?:motionOff|slots)'\)|set\('front2\.(?:motionOff|slots)', \w+ \? '1' : '0'\))/g;
const 入口のファイル = ['index.html', 'slots.json', 'motion.json', 'assets.json', 'content-map.json', 'release.json', 'README.md', 'slot.mjs', 'check.mjs'];
const 素材のファイル = /\.(webp|png|jpe?g|gif|avif|svg|ico|mp4|webm|mov|mp3|wav|woff2?|ttf|otf)$/i;

export const escAttr = (s) => String(s ?? '').replace(/&/g, '&amp;').replace(/"/g, '&quot;').replace(/</g, '&lt;').replace(/>/g, '&gt;');
export const escText = (s) => String(s ?? '').replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;');

const もどす = (s) => s.replace(/&quot;/g, '"').replace(/&lt;/g, '<').replace(/&gt;/g, '>').replace(/&amp;/g, '&');
const 閉じない = new Set(['area', 'base', 'br', 'col', 'embed', 'hr', 'img', 'input', 'link', 'meta', 'source', 'track', 'wbr']);

/** HTML を、位置の付いた要素と文の並びにする。様式・プログラム・注釈の中は読まない。 */
export function parseHtml(html) {
  const re = /<!--[\s\S]*?-->|<(script|style)\b[\s\S]*?<\/\1\s*>|<\/([a-z][a-z0-9]*)\s*>|<([a-z][a-z0-9]*)((?:\s+[^\s=>/]+(?:\s*=\s*(?:"[^"]*"|'[^']*'|[^\s>"']+))?)*)\s*\/?>/gi;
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

/** ページの中へ読み込む物のうち、img/ の下でない物を挙げる。リンク（a の href）は数えない。 */
export function outsideLoads(html) {
  const out = [];
  const add = (kind, v) => out.push(`${kind}: ${v.slice(0, 80)}`);
  const outside = /(^|[\s,=("'])(https?:)?\/\/[a-z0-9]/i;
  const 中の物 = (v) => /^img\/[^\s:\\]+$/.test(v) && !v.includes('..');
  const blocks = /<(style|script)\b[^>]*>([\s\S]*?)<\/\1>/gi;
  // 様式とプログラムの中には、外の道筋を 1 つも書かない。
  for (const m of html.matchAll(blocks)) {
    for (const u of m[2].matchAll(/(https?:)?\/\/[a-z0-9][^\s'")]*/gi)) add(m[1].toLowerCase(), u[0]);
    for (const u of m[2].matchAll(/@import\b[^;]*/gi)) add('@import', u[0]);
    if (/@font-face/i.test(m[2])) add('書体', '@font-face');
    if (m[1].toLowerCase() === 'script') for (const u of m[2].matchAll(/\.src(set)?\s*=(?!=)[^;]*/g)) add('script', u[0]);
  }
  for (const u of html.matchAll(/\burl\(\s*["']?([^"')]*)/gi)) if (!u[1].startsWith('#') && !中の物(u[1].trim())) add('url', u[1]);
  // タグの属性。a の href（リンク）だけは数えない。
  for (const m of html.replace(/(<(style|script)\b[^>]*>)[\s\S]*?(<\/\2>)/gi, '$1$3').matchAll(/<([a-z][a-z0-9]*)\b([^>]*)>/gi)) {
    const tag = m[1].toLowerCase();
    if (tag === 'base' || tag === 'link') add(tag, m[0]);
    for (const a of m[2].matchAll(/([a-z:-]+)\s*=\s*("[^"]*"|'[^']*'|[^\s>]+)/gi)) {
      const name = a[1].toLowerCase();
      if (tag === 'a' && name === 'href') continue;
      if (name === 'alt' || name === 'aria-label' || name === 'content') continue;
      const v = a[2].replace(/^["']|["']$/g, '').trim();
      if (name === 'src' && tag === 'script') add('script', v);
      else if (name === 'src' || name === 'poster') { if (!中の物(v)) add(tag, `${name}=${v}`); }
      else if (name === 'srcset') { for (const s of v.split(',')) if (!中の物(s.trim().split(/\s+/)[0])) add(tag, `${name}=${s.trim()}`); }
      else if (outside.test(` ${v}`)) add(tag, `${name}=${v}`);
    }
  }
  return out;
}

const そろえる = (t) => t.normalize('NFKC').toLowerCase();
/** 様式・プログラム・注釈・タグを外した、読める字だけ。 */
const 読める字 = (html) => もどす(html.replace(/<!--[\s\S]*?-->|<(style|script)\b[\s\S]*?<\/\1\s*>/gi, ' ').replace(/<[^>]*>/g, ''));
const 日付か = (v) => typeof v === 'string' && /^\d{4}-\d{2}-\d{2}$/.test(v) && !Number.isNaN(Date.parse(v)) && new Date(v).toISOString().startsWith(v);

/** 手本の会社の名前と、許していない端末の名前。 */
export function 手本の名前を探す(text) {
  const n = そろえる(text);
  const 許す = new Set(許す言葉.map((x) => x.言葉));
  return [...手本の名前.filter((w) => n.includes(w)), ...端末の名前.filter((w) => !許す.has(w) && new RegExp(`(?<![a-z])${w}(?![a-z])`).test(n))];
}

/** 公開ページの住所の形。見つけた字は、記録に残さないように返さない。 */
export function 住所を探す(text) {
  const n = そろえる(text);
  return [
    ['公開ページの住所', /claude\.ai\/[a-z0-9]/],
    ['公開の仕組みの住所', /claudeusercontent\.com|claude\.site/],
    ['公開ページの番号', /(?<![0-9a-f-])[0-9a-f]{8}(?:-[0-9a-f]{4}){3}-[0-9a-f]{12}(?![0-9a-f-])/],
  ].filter(([, re]) => re.test(n)).map(([k]) => k);
}

/** 連絡先の形（メールアドレス・mailto・tel・電話番号）。見つけた字は返さない。 */
export function 連絡先を探す(text) {
  const n = そろえる(text).replace(/&#(?:64|x40);|&commat;|%40/g, '@').replace(/[‐‑‒–—−]/g, '-');
  return [
    ['メールアドレス', /[a-z0-9._%+-]+@[a-z0-9-]+(?:\.[a-z0-9-]+)*\.[a-z]{2,}/],
    ['メールのリンク', /mailto:[a-z0-9%?]/],
    ['電話のリンク', /tel:[+0-9(]/],
    ['電話番号', /(?<![\w.+-])(?:\+\d{1,3}[- ]?\(?\d{1,4}\)?[- ]?\d{2,4}[- ]?\d{3,4}|0\d{1,4}[- ]\d{1,4}[- ]\d{3,4}|\(0\d{1,4}\) ?\d{1,4}-\d{3,4}|0\d{1,4}\(\d{1,4}\)\d{3,4}|0\d{9,10})(?![\w-])/],
  ].filter(([, re]) => re.test(n)).map(([k]) => k);
}

/** 許していない所への、https:// などのリンク。 */
export function 知らないリンク(text, 例も許す = false) {
  const 許す = 例も許す ? [...許すリンク, 例のリンク] : 許すリンク;
  return [...text.matchAll(/https?:\/\/[a-z0-9][^\s"'`<>)）」、。]*/gi)].map((m) => m[0]).filter((u) => !許す.some((a) => u === a || ['/', '?', '#'].some((c) => u.startsWith(a + c))));
}

/** 手元だけの言葉の一覧で、探す。言葉そのものは返さず、ファイルの名前と数だけを返す。 */
export function 言葉を数える(files, words) {
  const out = [];
  for (const [f, t] of files) {
    const n = そろえる(t);
    const c = words.reduce((k, w) => k + n.split(そろえる(w)).length - 1, 0);
    if (c) out.push({ ファイル: f, 数: c });
  }
  return out;
}

/** 入口のフォルダの全部と、試験と、作業票。 */
function 公開するファイル(dir) {
  const files = new Map();
  const 素材 = [];
  for (const e of readdirSync(dir, { recursive: true, withFileTypes: true })) {
    if (!e.isFile()) continue;
    const path = join(e.parentPath, e.name);
    const name = path.slice(join(dir, '/').length);
    if (素材のファイル.test(name)) 素材.push(name);
    else files.set(name, readFileSync(path, 'utf8'));
  }
  const root = join(dir, '..', '..');
  const 無い = 入口のファイル.filter((f) => !files.has(f));
  const test = join(root, 'tests', 'avokado-entrance.test.mjs');
  if (existsSync(test)) files.set(basename(test), readFileSync(test, 'utf8')); else 無い.push('試験');
  // 作業票の番号は、付け直す事がある。名前の後ろで探す。
  const tasks = join(root, 'codex', 'tasks');
  const 票 = existsSync(tasks) ? readdirSync(tasks).filter((f) => f.endsWith('-avokado-entrance.md')) : [];
  if (!票.length) 無い.push('作業票');
  for (const f of 票) files.set(f, readFileSync(join(tasks, f), 'utf8'));
  return { files, 素材, 無い };
}

function 箱を調べる(html, 並び) {
  const boxes = parseHtml(html).nodes.filter((n) => 'data-slot' in n.attr).map((n) => `${n.attr['data-slot']} ${n.attr['data-kind']}`);
  const out = [];
  if (boxes.map((b) => b.split(' ')[0]).join() !== 箱の番号.join()) out.push('箱が、S-01〜S-24 の順に 1 個ずつ並んでいない');
  if (boxes.join() !== (並び ?? []).map((r) => `${r.箱} ${r['data-kind']}`).join()) out.push('箱の並びか種類が、content-map.json の「並び」と違う');
  return out;
}

const 分けの一覧 = ['リポジトリの公開済みの物', '履歴の物', '新しく作る物', '本人に頼む物'];
function 素材を調べる(html, a) {
  const 出どころの無い素材 = [];
  const 素材のずれ = [];
  const 作る決まり = [];
  const rows = new Map(a.素材.map((r) => [r.ファイル, r]));
  if (rows.size !== a.素材.length) 素材のずれ.push('同じファイルの行が 2 つある');
  for (const r of a.素材) if (!r.出どころ || !分けの一覧.includes(r.分け)) 出どころの無い素材.push(r.ファイル);
  for (const f of new Set([...html.matchAll(/\bimg\/[^\s"'<>),]+/g)].map((m) => m[0]))) if (!rows.has(f)) 出どころの無い素材.push(`${f}（表に無い）`);
  for (const { tag, attr } of parseHtml(html).nodes) {
    if (tag !== 'img') continue;
    const w = Number(attr.width);
    const h = Number(attr.height);
    const r = rows.get(attr.src);
    if (!(w > 0 && h > 0)) 素材のずれ.push(`${attr.src}: 幅と高さが書いていない`);
    else if (r?.元の幅 && r.元の高さ && Math.abs(w * r.元の高さ - h * r.元の幅) > Math.max(r.元の幅, r.元の高さ)) 素材のずれ.push(`${attr.src}: 縦横の比が、元の絵と違う`);
  }
  const 記録 = a.作った記録;
  const 前 = a.前の会話で使った分;
  const 上限 = a.本人が確かめた === true ? Math.min(a.上限.合計, 1000) : Math.min(a.上限.本人が確かめる前, 500);
  const 数か = (v) => typeof v === 'number' && Number.isFinite(v) && v >= 0;
  if (前 !== null && !数か(前)) 作る決まり.push('前の会話で使った分が、数でない');
  if (記録.length) {
    if (前 === null) 作る決まり.push('前の会話で使った分が分からないのに、作った記録がある');
    if (a.始める前に読む辞書?.読んだ !== true) 作る決まり.push('辞書を読んだ印が無い');
    if (!a.作る担当) 作る決まり.push('作る担当の印が無い');
  }
  if (記録.some((r) => !数か(r.使った量))) 作る決まり.push('使った量が、数でない記録がある');
  const 使った = 記録.reduce((k, r) => k + (Number(r.使った量) || 0), Number(前) || 0);
  if (!(使った <= 上限)) 作る決まり.push(`使った量が、上限 ${上限} を超えた`);
  if (記録.some((r) => !r.素材の番号 || !r.作った物の番号)) 作る決まり.push('番号の無い記録がある');
  const 番号たち = new Map();
  const 足す = (s, n) => 番号たち.set(s, (番号たち.get(s) ?? new Set()).add(n));
  for (const r of 記録) 足す(r.素材の番号, r.作った物の番号);
  for (const k of a.作る物) if (k.作った物の番号) 足す(k.素材, k.作った物の番号);
  for (const [s, n] of 番号たち) if (n.size > 1 || 記録.filter((r) => r.素材の番号 === s).length > 1) 作る決まり.push(`${s}: 2 回作っている`);
  for (const k of a.作る物) {
    if (k.作った物の番号 && !記録.some((r) => r.作った物の番号 === k.作った物の番号)) 作る決まり.push(`${k.番号}: 作った記録が無い`);
    if (k.分け === '新しく作る物' ? k.画質 !== '一番低い' : k.画質 !== null && k.画質 !== '一番低い') 作る決まり.push(`${k.番号}: 画質が一番低くない`);
  }
  for (const r of 記録) if (r.画質 !== '一番低い') 作る決まり.push(`${r.作った物の番号}: 画質が一番低くない`);
  return { 出どころの無い素材, 素材のずれ, 作る決まり };
}

/** 始まりの { から、対になる } までの中身。 */
function 囲みの中(css, at) {
  const start = css.indexOf('{', at);
  for (let i = start, k = 0; i < css.length && start >= 0; i++) {
    if (css[i] === '{') k++;
    else if (css[i] === '}' && --k === 0) return css.slice(start + 1, i);
  }
  return '';
}
const きっかけの一覧 = ['スクロール', '画面に入る', 'カーソル', '押す'];
const 動きの鍵 = ['番号', '動きの種類', 'きっかけ', '受ける感じ', '箱', '状態', '確かめ', '一言'];
/** 「入れた」と書いた動きが、ページに本当にあるか。 */
const 動きの印 = {
  M27: (html, nodes) => ['S-02', 'S-11'].every((b) => nodes.some((n) => n.box?.番号 === b && 'data-scrub' in n.attr)) && nodes.every((n) => !('data-scrub' in n.attr) || n.attr.preload === 'none'),
  M28: (html) => [...html.matchAll(/@media \(hover: none\)/g)].some((m) => /:active[^{}]*\{[^}]*transform/.test(囲みの中(html, m.index))),
  M29: (html) => [...html.matchAll(/:root:not\(\.m\) \*[^{}]*(?=\{)/g)].some((m) => /animation: none !important/.test(囲みの中(html, m.index)) && /transition: none !important/.test(囲みの中(html, m.index))),
};
const 見ていない物 = (mo) => ['手本のページ', '本人の画面収録'].filter((k) => !mo.見た物?.[k] || String(mo.見た物[k]).startsWith('まだ'));
function 動きを調べる(html, mo) {
  const out = [];
  const { nodes } = parseHtml(html);
  const seen = new Set();
  if (!Array.isArray(mo.動き) || !mo.動き.length) return ['動きの表が空'];
  for (const r of mo.動き) {
    const bad = (t) => out.push(`${r.番号}: ${t}`);
    if (Object.keys(r).join() !== 動きの鍵.join()) bad('鍵が、決めた 8 つと違う');
    if (seen.has(r.番号) || !/^M\d{2}$/.test(r.番号)) bad('番号が重なるか、形が違う');
    seen.add(r.番号);
    if (!r.動きの種類) bad('動きの種類が空');
    if (!r.きっかけ?.length || r.きっかけ.some((k) => !きっかけの一覧.includes(k))) bad('きっかけが、4 種類のどれでもない');
    if (!r.箱?.length || r.箱.some((b) => !箱の番号.includes(b))) bad('箱の番号が違う');
    if (r.状態 !== '入れた' && r.状態 !== 'まだ') bad('状態が「入れた」か「まだ」でない');
    if (!r.確かめ) bad('確かめが空');
    if (r.状態 === '入れた' && 動きの印[r.番号] && !動きの印[r.番号](html, nodes)) bad('「入れた」と書いてあるが、ページに無い');
  }
  if (!mo.動き.some((r) => /映像/.test(r.動きの種類) && /進む/.test(r.動きの種類))) out.push('「映像が進む」の行が無い');
  if (!mo.動き.some((r) => /画像が拡大/.test(r.動きの種類))) out.push('「画像が拡大」の行が無い');
  if (!mo.動き.some((r) => /箱/.test(r.動きの種類) && r.きっかけ?.includes('カーソル'))) out.push('「箱の動き」の行が無い');
  if (見ていない物(mo).length && mo.動き.find((r) => r.番号 === 'M90')?.状態 !== 'まだ') out.push('M90: 手本か収録を見ていない間は、「まだ」の行として残す');
  if (mo.画面を録って確かめた日 !== null && !日付か(mo.画面を録って確かめた日)) out.push('画面を録って確かめた日が、日付でも null でもない');
  return out;
}

const 項目の状態 = ['入れた', 'まだ入れていない', '本人が外した'];
function 内容を調べる(cm, 部品の番号) {
  const out = [];
  for (const c of cm.項目) {
    const bad = (t) => out.push(`README ${c.行} 行目: ${t}`);
    if (!項目の状態.includes(c.状態)) bad('状態の言葉が違う');
    if (c.状態 === '入れた' && (!c.部品?.length || c.部品.some((n) => !部品の番号.has(n)))) bad('「入れた」なのに、部品がページに無い');
    if (c.状態 === '本人が外した' && !日付か(c.外した日)) bad('「本人が外した」なのに、外した日が無い');
  }
  if (cm.数.項目 !== cm.項目.length || 項目の状態.some((s) => (cm.数[s] ?? 0) !== cm.項目.filter((c) => c.状態 === s).length)) out.push('「数」が、項目の数と違う');
  return out;
}

function 記録の形を調べる(rel, a, cm) {
  const out = [];
  if (!rel.選べる物?.includes(rel.見せる範囲)) out.push('release.json: 見せる範囲が、選べる物に無い');
  if (!rel.選べる物?.includes(rel.今の公開ページ?.見せる範囲) || !日付か(rel.今の公開ページ?.確かめた日)) out.push('release.json: 今の公開ページを確かめた結果が無い');
  for (const [k, v] of [['release.json: 本人が見せてよいと確かめた日', rel.本人が見せてよいと確かめた日], ['content-map.json: 連絡先の確かめた日', cm.連絡先.確かめた日], ...Object.entries(a.本人が見て確かめた日 ?? {})]) if (v !== null && !日付か(v)) out.push(`${k} が、日付でも null でもない`);
  if (!Array.isArray(rel.出した記録) || rel.出した記録.some((r) => !日付か(r.日付) || typeof r.読み直した版が前と同じ !== 'boolean')) out.push('release.json: 出した記録に、日付か、読み直した結果が無い');
  for (const f of Object.keys(a.本人が見て確かめた日 ?? {})) if (!a.素材.some((r) => r.ファイル === f)) out.push(`assets.json: 確かめた日の ${f} が、素材の表に無い`);
  return out;
}

const 数える = (lists) => Object.values(lists).reduce((k, v) => k + v.length, 0);

/**
 * 2 つの検査。写し＝リポジトリの写しの検査（いつも 0）。公開前＝公開の前に、残っている物。
 * 集まりの名前は、words（手元だけの一覧）を渡された時だけ探す。
 */
export function inspect(dir, { words = null } = {}) {
  const { files, 素材, 無い } = 公開するファイル(dir);
  const html = files.get('index.html') ?? '';
  const 写し = { 無いファイル: 無い, 住所: [], 連絡先: [], 手本の名前: [], 外の読み込み: outsideLoads(html), 知らないリンク: [], 置けないファイル: 素材, 無い決まった文: [], 載せない文: [], 書かない言葉: [], 集める呼び出し: [], 部品のずれ: [], 箱のずれ: [], 出どころの無い素材: [], 素材のずれ: [], 作る決まり: [], 動きの表のずれ: [], 内容の表のずれ: [], 記録の形: [], 見せる範囲: [] };
  const 公開前 = { 仮の部品: [], まだの動き: [], 見ていない手本: [], 録っていない動き: [], 入れていない項目: [], 変わったREADME: [], 確かめていない素材: [], 確かめていない連絡先: [], 確かめていない見せ方: [], 探していない名前: [] };

  for (const [f, t] of files) {
    const all = f === 'index.html' ? `${t}\n${読める字(t)}` : t;
    写し.住所.push(...住所を探す(all).map((x) => `${f}: ${x}`));
    写し.連絡先.push(...連絡先を探す(all).map((x) => `${f}: ${x}`));
    写し.知らないリンク.push(...知らないリンク(t, f !== 'index.html' && f !== 'slots.json').map((x) => `${f}: ${x}`));
    if (f === 'check.mjs') continue; // 探す言葉の一覧を持つのは、このファイルだけ
    写し.手本の名前.push(...手本の名前を探す(all).map((w) => `${f}: ${w}`));
    const n = そろえる(all).replace(/\s+/g, '');
    写し.載せない文.push(...載せない文.filter((w) => n.includes(w)).map((w) => `${f}: ${w}`));
    写し.書かない言葉.push(...書かない言葉.filter((w) => n.includes(そろえる(w))).map((w) => `${f}: ${w}`));
  }
  for (const n of parseHtml(html).nodes) if ('data-local-only' in n.attr && html.slice(n.tagEnd, n.innerEnd) !== '') 写し.連絡先.push(`index.html: ${n.attr['data-part']} の入れ物が空でない`);

  const { parts } = readParts(html);
  const 文たち = parts.map((p) => 読める字(html.slice(p.node.tagEnd, p.node.innerEnd)).trim());
  写し.無い決まった文 = 決まった文.filter((w) => !文たち.includes(w));
  const lower = html.toLowerCase();
  写し.集める呼び出し = 集める呼び出し.filter((w) => lower.includes(w.toLowerCase()));
  if (/localStorage|\bstore\b/.test(html.replace(覚える道具, '').replace(覚える使い方, ''))) 写し.集める呼び出し.push('localStorage（切り替えを覚える 2 つの鍵のほか）');

  const json = (f) => { try { return JSON.parse(files.get(f)); } catch { if (files.has(f)) 写し.無いファイル.push(`${f}（読めない）`); return null; } };
  const slots = json('slots.json')?.部品 ?? [];
  const mo = json('motion.json');
  const a = json('assets.json');
  const cm = json('content-map.json');
  const rel = json('release.json');
  写し.部品のずれ = [...mismatches(html, slots), ...slots.filter((s) => !種類の一覧.includes(s.種類)).map((s) => `${s.番号}: 種類が違う`)];
  if (cm) {
    写し.箱のずれ = 箱を調べる(html, cm.並び);
    写し.内容の表のずれ = 内容を調べる(cm, new Set(slots.map((s) => s.番号)));
  }
  if (a) Object.assign(写し, 素材を調べる(html, a));
  if (mo) 写し.動きの表のずれ = 動きを調べる(html, mo);
  if (rel && a && cm) 写し.記録の形 = 記録の形を調べる(rel, a, cm);

  公開前.仮の部品 = slots.filter((s) => s.仮).map((s) => s.番号);
  公開前.まだの動き = (mo?.動き ?? []).filter((m) => m.状態 !== '入れた').map((m) => `${m.番号} ${m.動きの種類}`);
  公開前.見ていない手本 = 見ていない物(mo ?? {});
  if (!日付か(mo?.画面を録って確かめた日)) 公開前.録っていない動き.push('画面を録って、動きを 1 つずつ確かめた日が無い');
  公開前.入れていない項目 = (cm?.項目 ?? []).filter((c) => c.状態 !== '入れた' && c.状態 !== '本人が外した').map((c) => `README ${c.行.replace(/（|$/, ' 行目$&')}`);
  const readme = join(dir, '..', '..', 'README.md');
  if (!existsSync(readme) || readmeMark(readFileSync(readme, 'utf8')) !== cm?.['README の印']) 公開前.変わったREADME.push('README が変わった。内容の表（content-map.json）を見直す');
  公開前.確かめていない素材 = (a?.素材 ?? []).filter((r) => r.公開してよいか !== 'よい' && !日付か(a.本人が見て確かめた日?.[r.ファイル])).map((r) => r.ファイル);
  if (!日付か(cm?.連絡先.確かめた日) || cm.連絡先.本人が確かめた連絡先 === 'まだ') 公開前.確かめていない連絡先.push('連絡先を、本人が確かめた日が無い');
  if (!日付か(rel?.本人が見せてよいと確かめた日)) 公開前.確かめていない見せ方.push('読む人へ見せてよい形かを、本人が確かめた日が無い');

  const 集まりの名前 = words === null ? null : 言葉を数える(files, words);
  if (集まりの名前 === null) 公開前.探していない名前.push('集まりの名前を、手元で探していない（--names）');
  else if (集まりの名前.length) 写し.集まりの名前 = 集まりの名前.map((x) => `${x.ファイル}: ${x.数} か所`);

  // 本人だけでない形は、残りが 0 で、本人が確かめた後だけ。名前は、渡された時だけ探すので、ここでは数えない。
  const 残り = { ...公開前, 探していない名前: [] };
  const 広い = rel && (rel.見せる範囲 !== '本人だけ' || rel.今の公開ページ?.見せる範囲 !== '本人だけ');
  if (広い && 数える(写し) + 数える(残り) > 0) 写し.見せる範囲.push('検査が通っていないか、本人が確かめた日が無いのに、「本人だけ」でない');

  const 写しは通った = 数える(写し) === 0;
  const 残りの数 = 数える(写し) + 数える(公開前);
  return { 写し, 公開前, 集まりの名前, 写しは通った, 残りの数, 公開してよい: 残りの数 === 0 };
}
