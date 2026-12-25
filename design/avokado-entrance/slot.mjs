#!/usr/bin/env node
// 入口ページの部品を、番号で 1 個ずつ替える道具。使い方は README.md。
//   node design/avokado-entrance/slot.mjs set <番号> <中身> [--href <行き先>] [--alt <説明>] [--still <止まった絵>]
//   node design/avokado-entrance/slot.mjs set <番号> <連絡先> --local <リポジトリの外の index.html>
//   node design/avokado-entrance/slot.mjs undo
//   node design/avokado-entrance/slot.mjs status [--names <リポジトリの外のファイル>]
//   node design/avokado-entrance/slot.mjs status --local <出す直前の写しのフォルダ>
//   node design/avokado-entrance/slot.mjs rebuild [--check]
import { readFileSync, writeFileSync, existsSync, mkdirSync, rmdirSync, renameSync, linkSync, rmSync, realpathSync } from 'node:fs';
import { basename, dirname, join, resolve, sep } from 'node:path';
import { fileURLToPath } from 'node:url';
import { readSlots, slotsText, readParts, mismatches, escText, escAttr, 行き先の形, inspect, inspectLocal, 表の形, 住所を探す, 連絡先を探す, 手本の名前を探す } from './check.mjs';

const HERE = dirname(fileURLToPath(import.meta.url));
const 途中 = '.slot-pending.json';
const readHtml = (dir) => readFileSync(join(dir, 'index.html'), 'utf8');
const readHistory = (dir) => (existsSync(join(dir, 'history.json')) ? JSON.parse(readFileSync(join(dir, 'history.json'), 'utf8')) : []);
const historyText = (h) => (h.length ? `[\n${h.map((x) => JSON.stringify(x)).join(',\n')}\n]\n` : null);

/** 錠を持つ操作が、もう動いていないか。読めない時は、動いている方に倒す。 */
function 切れた錠(lock) {
  let pid;
  try { pid = Number(readFileSync(lock, 'utf8')); } catch { return false; }
  if (!Number.isInteger(pid) || pid <= 0) return false;
  try { process.kill(pid, 0); return false; } catch (e) { return e.code === 'ESRCH'; }
}
/** 同時に 2 つは動かさない。先の操作が終わるまで、後の操作は断る。 */
function locked(dir, fn) {
  const lock = join(dir, '.lock');
  const mine = join(dir, `.lock.${process.pid}`);
  writeFileSync(mine, String(process.pid));
  const take = () => { try { linkSync(mine, lock); return true; } catch { return false; } };
  try {
    let ok = take();
    if (!ok && 切れた錠(lock)) {
      // 前の操作が途中で切れていた。錠を外すのも、同時に 1 つだけ。
      const breaking = join(dir, '.lock.break');
      try {
        mkdirSync(breaking);
        try { if (切れた錠(lock)) rmSync(lock); } finally { rmdirSync(breaking); }
      } catch { /* ほかの操作が、錠を外している */ }
      ok = take();
    }
    if (!ok) throw new Error('ほかの操作が動いている。終わってから、もう一度');
  } finally { rmSync(mine, { force: true }); }
  try { 続きを終える(dir); return fn(); } finally { rmSync(lock, { force: true }); }
}
function put(dir, name, text) {
  if (text === null) { rmSync(join(dir, name), { force: true }); return; }
  writeFileSync(join(dir, `${name}.tmp`), text);
  renameSync(join(dir, `${name}.tmp`), join(dir, name));
}
/** 前の操作が書いている途中で切れていたら、残りを書き終える。 */
function 続きを終える(dir) {
  const f = join(dir, 途中);
  if (!existsSync(f)) return;
  for (const [name, text] of Object.entries(JSON.parse(readFileSync(f, 'utf8')))) put(dir, name, text);
  rmSync(f);
}
/** 全部のファイルの新しい形を、先に 1 つにまとめて書く。どこで切れても、次の操作が残りを書き終える。 */
function save(dir, files) {
  put(dir, 途中, JSON.stringify(files));
  続きを終える(dir);
}

const attrIn = (tag, name, value) => {
  const re = new RegExp(`(\\s${name}=)("[^"]*"|'[^']*')`);
  if (!re.test(tag)) throw new Error(`この部品には ${name} が無い`);
  return tag.replace(re, (_, a) => `${a}"${escAttr(value)}"`);
};
function 道筋(v, ends) {
  if (!/^img\/[^\s"'<>\\?#%:]+$/.test(v) || v.split('/').some((x) => x === '' || x === '.' || x === '..')) throw new Error('画像と動画の道筋は、img/ の下だけ。外の道筋は使えない');
  if (!ends.test(v)) throw new Error(`この種類のファイルは使えない: ${v}`);
}
const 絵 = /\.(webp|png|jpe?g|avif|gif|svg)$/i;

/** 部品 1 個の、新しい HTML を作る。文は字のまま入れる（タグとしては読まない）。 */
function 作り直す(html, p, 中身, opt) {
  const { row, node, holes, source } = p;
  let tag = html.slice(node.start, node.tagEnd);
  let inner = html.slice(node.tagEnd, node.innerEnd);
  const media = row.種類 === '画像' || row.種類 === '動画';
  if (opt.alt !== undefined && !media) throw new Error('--alt は、画像と動画だけ');
  if (opt.still !== undefined && row.種類 !== '動画') throw new Error('--still は、動画だけ');
  if (opt.href !== undefined && row.行き先 === undefined) throw new Error('--href は、行き先のあるボタンだけ');
  if (!中身.trim()) throw new Error('中身が空。空にはできない');
  if (row.種類 === '画像') {
    道筋(中身, 絵);
    tag = attrIn(tag, 'src', 中身);
    if (opt.alt !== undefined) tag = attrIn(tag, 'alt', opt.alt);
  } else if (row.種類 === '動画') {
    道筋(中身, /\.mp4$/i);
    const a = source.start - node.tagEnd;
    const b = source.tagEnd - node.tagEnd;
    inner = inner.slice(0, a) + attrIn(inner.slice(a, b), 'src', 中身) + inner.slice(b);
    if (opt.still !== undefined) { 道筋(opt.still, 絵); tag = attrIn(tag, 'poster', opt.still); }
    if (opt.alt !== undefined) tag = attrIn(tag, 'aria-label', opt.alt);
  } else if (p.名札) {
    tag = attrIn(tag, 'aria-label', 中身);
  } else {
    if ('data-count' in node.attr) {
      if (!/^\d+$/.test(中身)) throw new Error('数え上がる数なので、中身は 0〜9 の数字だけ');
      tag = attrIn(tag, 'data-count', 中身);
    }
    inner = 文を入れる(html, p, 中身, holes);
  }
  if (opt.href !== undefined) {
    if (/^mailto:/i.test(opt.href)) throw new Error('mailto: は使えない。連絡先は、公開のリポジトリに入れない');
    if (!行き先の形.test(opt.href)) throw new Error('この行き先は使えない。https:// か # で始める');
    tag = attrIn(tag, 'href', opt.href);
  }
  tag = tag.replace(/\sdata-draft(?=[\s>])/, '');
  return tag + inner + html.slice(node.innerEnd, node.end);
}
function 文を入れる(html, { row, node }, 中身, holes) {
  if (!holes.length) return escText(中身);
  // 中にある別の部品（{番号}）は、そのまま残す。
  const runs = [];
  let at = node.tagEnd;
  for (const h of holes) { runs.push(html.slice(at, h.start)); at = h.end; }
  runs.push(html.slice(at, node.innerEnd));
  const kept = holes.map((h) => html.slice(h.start, h.end));
  const join = (r) => r.map((x, i) => x + (kept[i] ?? '')).join('');
  if (holes.some((h) => 中身.includes(h.名))) {
    const next = [];
    let rest = 中身;
    for (const h of holes) {
      const i = rest.indexOf(h.名);
      if (i < 0) throw new Error(`中にある部品を、同じ順で全部書く。今の中身: ${row.中身}`);
      next.push(escText(rest.slice(0, i)));
      rest = rest.slice(i + h.名.length);
    }
    if (holes.some((h) => rest.includes(h.名))) throw new Error(`中にある部品は、1 回ずつ書く。今の中身: ${row.中身}`);
    return join([...next, escText(rest)]);
  }
  const full = runs.map((r, i) => (r.trim() ? i : -1)).filter((i) => i >= 0);
  if (full.length !== 1) throw new Error(`文が 2 つ以上に分かれている。中にある部品も書く。今の中身: ${row.中身}`);
  runs[full[0]] = runs[full[0]].replace(/^(\s*)[\s\S]*?(\s*)$/, (_, a, b) => a + escText(中身) + b);
  return join(runs);
}

const 一覧 = (parts) => parts.map(({ row: s }) => `  ${s.番号}（${s.種類}${s.仮 ? '・仮' : ''}）${s.中身.replace(/\s+/g, ' ').slice(0, 60) || (s.印 ?? '')}`).join('\n');
/** 言われた番号の部品を 1 個に決める。箱の番号で、部品が 2 個以上ある時は、替えずに一覧を出す。 */
function 決める(parts, 番号) {
  const one = parts.filter((p) => p.row.番号 === 番号);
  if (one.length === 1) return one[0];
  const box = parts.filter((p) => p.row.箱 === 番号);
  if (box.length === 1) return box[0];
  if (box.length) throw new Error(`${番号} には部品が ${box.length} 個ある。どれを替えるか、下の番号で言う。まだ何も替えていない。\n${一覧(box)}`);
  throw new Error(`部品 ${番号} は、表に無い`);
}
function リポジトリの中(path) {
  for (let d = dirname(path); ; d = dirname(d)) {
    if (existsSync(join(d, '.git'))) return true;
    if (d === dirname(d)) return false;
  }
}

/** 部品 1 個を替える。言われた番号だけが変わる。前の形を history.json に残す。 */
export function setSlot(dir, 番号, 中身, opt = {}) {
  return locked(dir, () => setSlotNow(dir, 番号, 中身, opt));
}
function setSlotNow(dir, 番号, 中身, opt) {
  const html = readHtml(dir);
  const p = 決める(readParts(html).parts, 番号);
  const n = p.row.番号;
  if (中身 === undefined) throw new Error(`新しい中身が無い。まだ何も替えていない。今の中身:\n${一覧([p])}`);
  if (p.row.印 === '手元だけ') throw new Error(`部品 ${n} は連絡先。公開のリポジトリには入れない。手元の写しにだけ入れる（--local <リポジトリの外の index.html>）`);
  const 入れる字 = [中身, opt.alt, opt.href, opt.still].map((v) => String(v ?? ''));
  if (入れる字.some((v) => 連絡先を探す(v).length || /[^\s@]@[^\s@]+\.[a-z]/i.test(v))) throw new Error('連絡先（メールアドレス・電話番号など）は、公開のリポジトリに入れない');
  if (入れる字.some((v) => 住所を探す(v).length)) throw new Error('公開ページの住所は、公開のリポジトリに入れない');
  if (入れる字.some((v) => 手本の名前を探す(v).length)) throw new Error('手本の会社の名前は、入れない');
  const data = readSlots(dir);
  const k = data.部品.findIndex((s) => s.番号 === n);
  const bad = mismatches(html, data.部品).filter((m) => m.startsWith(`${n}:`));
  if (bad.length) throw new Error(`表とページが合っていないので、替えない。\n${bad.join('\n')}`);
  const part = 作り直す(html, p, String(中身), opt);
  const next = html.slice(0, p.node.start) + part + html.slice(p.node.end);
  const 前 = data.部品[k];
  const 後 = { ...readParts(next).parts.find((x) => x.row.番号 === n).row, 替えた: true };
  data.部品[k] = 後;
  const h = [...readHistory(dir), { 時刻: opt.now ?? new Date().toISOString(), 番号: n, 前, 後, 前のHTML: html.slice(p.node.start, p.node.end), 後のHTML: part }];
  save(dir, { 'history.json': historyText(h), 'slots.json': slotsText(data), 'index.html': next });
  return 後;
}

/** 手元だけの、探す言葉の一覧を読む。1 行に 1 つ。リポジトリの中のファイルは断る。 */
export function readNames(file) {
  const real = realpathSync(file);
  if (リポジトリの中(real) || real.startsWith(realpathSync(join(HERE, '..', '..')) + sep)) throw new Error('探す言葉のファイルは、リポジトリの外に置く');
  const words = readFileSync(real, 'utf8').split('\n').map((w) => w.trim()).filter(Boolean);
  if (!words.length) throw new Error('探す言葉が、ファイルに 1 つも無い');
  return words;
}

/** 出す直前の写しを調べる。リポジトリの中のフォルダは断る。 */
export function checkLocal(dir, folder) {
  const real = realpathSync(folder);
  if (リポジトリの中(join(real, 'index.html')) || `${real}${sep}`.startsWith(realpathSync(join(HERE, '..', '..')) + sep)) throw new Error('出す写しは、リポジトリの外に置く');
  return inspectLocal(dir, real);
}

/** 2 つの検査の結果を、分けて書く。 */
export function statusText(dir, words = null) {
  const r = inspect(dir, { words });
  const out = [];
  if (r.公開してよい) out.push('完成。2 つの検査が通った。出すのも、見せる範囲を変えるのも、本人。');
  else out.push(`まだ出せない。残っている物: ${r.残りの数}。「まだ」の動き: ${r.公開前.まだの動き.join('、') || '無い'}。`);
  const list = (o) => Object.entries(o).filter(([, v]) => v.length).map(([k, v]) => `  ${k}（${v.length}）: ${v.slice(0, 8).join('、')}${v.length > 8 ? ' ほか' : ''}`);
  out.push(`リポジトリの写しの検査: ${r.写しは通った ? '通った' : '通っていない'}`, ...list(r.写し));
  out.push(`公開の前の検査: ${r.公開してよい ? '通った' : '通っていない。ページは、本人だけが見られる形のままにする'}`, ...list(r.公開前));
  out.push(`集まりの名前: ${r.集まりの名前 === null ? '手元で探していない' : `${r.集まりの名前.reduce((k, x) => k + x.数, 0)} か所`}`);
  try { out.push(`替えた部品: ${readSlots(dir).部品.filter((s) => s.替えた).length} 個`); } catch { out.push('替えた部品: 分からない（slots.json が読めない）'); }
  return out.join('\n');
}

/** 連絡先を、リポジトリの外にある写しにだけ入れる。表と履歴には何も書かない。 */
export function setLocal(file, 番号, 中身) {
  const real = realpathSync(file);
  if (リポジトリの中(real) || real.startsWith(realpathSync(HERE) + sep)) throw new Error('リポジトリの中のファイルには、連絡先を入れない');
  const html = readFileSync(real, 'utf8');
  const p = 決める(readParts(html).parts, 番号);
  if (p.row.印 !== '手元だけ') throw new Error('--local は、連絡先の部品だけ。ほかの部品は、いつもの set で替える');
  put(dirname(real), basename(real), html.slice(0, p.node.tagEnd) + escText(中身 ?? '') + html.slice(p.node.innerEnd));
  return p.row.番号;
}

/** 1 つ前へ戻す。 */
export function undoSlot(dir) {
  return locked(dir, () => undoSlotNow(dir));
}
function undoSlotNow(dir) {
  const h = readHistory(dir);
  const last = h.pop();
  if (!last) throw new Error('戻す物が無い');
  const html = readHtml(dir);
  const data = readSlots(dir);
  const node = readParts(html).parts.find((p) => p.row.番号 === last.番号)?.node;
  const k = data.部品.findIndex((s) => s.番号 === last.番号);
  if (!node || html.slice(node.start, node.end) !== last.後のHTML || JSON.stringify(data.部品[k]) !== JSON.stringify(last.後)) throw new Error(`部品 ${last.番号} は、道具の外で変わっている。上書きしないように、戻さない`);
  data.部品[k] = last.前;
  save(dir, { 'slots.json': slotsText(data), 'index.html': html.slice(0, node.start) + last.前のHTML + html.slice(node.end), 'history.json': historyText(h) });
  return last.番号;
}

/** 表を、今のページから作り直す。「替えた」は、前の表の同じ番号から引き継ぐ。 */
export function rebuild(dir) {
  return locked(dir, () => {
    const html = readHtml(dir);
    let old = [];
    if (existsSync(join(dir, 'slots.json'))) {
      let data = null;
      try { data = readSlots(dir); } catch { /* 下で止まる */ }
      if (!表の形['slots.json'](data)) throw new Error('slots.json があるのに読めない。「替えた」の印が消えないように、作り直さない。直してから、もう一度');
      old = data.部品;
    }
    const 替えた = new Set(old.filter((s) => s.替えた === true).map((s) => s.番号));
    const 部品 = readParts(html).parts.map(({ row }) => ({ ...row, 替えた: 替えた.has(row.番号) }));
    const bad = mismatches(html, 部品);
    if (bad.length) throw new Error(`ページの番号が正しくないので、表を作らない。\n${bad.join('\n')}`);
    save(dir, { 'slots.json': slotsText({ 説明: '部品 1 個に 1 行。替える時は node design/avokado-entrance/slot.mjs set <番号> <中身>。手で直さない。中身の {S-…} は、文の中にある別の部品。', 版: 2, 部品 }) });
    return 部品.length;
  });
}
/** ページと表が合っているか。違う所を返す（空なら合っている）。 */
export const checkSlots = (dir) => mismatches(readHtml(dir), readSlots(dir).部品);

function main(argv) {
  const [cmd, ...rest] = argv;
  const flags = {};
  const pos = [];
  const known = { set: ['href', 'still', 'alt', 'local'], rebuild: ['check'], status: ['names', 'local'] }[cmd] ?? [];
  for (let i = 0; i < rest.length; i++) {
    if (!rest[i].startsWith('--')) { pos.push(rest[i]); continue; }
    const k = rest[i].slice(2);
    if (!known.includes(k) || (k !== 'check' && rest[i + 1] === undefined)) throw new Error(`知らない指定か、値が無い: ${rest[i]}`);
    flags[k] = k === 'check' ? true : rest[++i];
  }
  if (cmd !== 'set' && pos.length) throw new Error(`余分な言葉がある: ${pos.join(' ')}`);
  if (existsSync(join(HERE, 途中))) locked(HERE, () => {}); // 前の操作が途中で切れていたら、先に書き終える
  if (cmd === 'set') {
    if (!pos.length || pos.length > 2) throw new Error('使い方: set <番号> <中身>（空白のある文は " で囲む）');
    const 番号 = pos[0].toUpperCase();
    if (flags.local !== undefined) {
      if (Object.keys(flags).length > 1 || pos.length < 2) throw new Error('使い方: set <番号> <連絡先> --local <リポジトリの外の index.html>');
      console.log(`手元の写しの、部品 ${setLocal(flags.local, 番号, pos[1])} にだけ入れた。この写しは、リポジトリに入れない。`);
      return;
    }
    const s = setSlot(HERE, 番号, pos[1], flags);
    console.log(`部品 ${s.番号} を替えた。戻す時は undo。`);
    if (s.説明 !== undefined) {
      if (flags.alt === undefined) console.log(`説明は前のまま: ${s.説明 || '（空）'}。絵が変わった時は --alt も付ける。`);
      if (s.種類 === '動画' && flags.still === undefined) console.log(`止まった絵は前のまま: ${s.止まった絵}。替える時は --still も付ける。`);
      if (!existsSync(join(HERE, s.中身))) console.log(`${s.中身} は、このフォルダにまだ無い。`);
    }
  } else if (cmd === 'undo') {
    console.log(`部品 ${undoSlot(HERE)} を、1 つ前へ戻した。`);
  } else if (cmd === 'rebuild' && flags.check) {
    const bad = checkSlots(HERE);
    if (bad.length) throw new Error(`合っていない（${bad.length}）\n${bad.join('\n')}`);
    console.log(`合っている。部品は ${readSlots(HERE).部品.length} 個。`);
  } else if (cmd === 'rebuild') {
    console.log(`表を作り直した。部品は ${rebuild(HERE)} 個。`);
  } else if (cmd === 'status' && flags.local !== undefined) {
    if (flags.names !== undefined) throw new Error('--local と --names は、別々に使う');
    const r = checkLocal(HERE, flags.local);
    console.log(`出す写しの検査: ${r.通った ? '通った。公開の前の検査は、別に見る' : '通っていない。この写しは出さない'}`);
    for (const [k, v] of Object.entries(r.違い)) if (v.length) console.log(`  ${k}（${v.length}）: ${v.join('、')}`);
    if (!r.通った) process.exitCode = 1;
  } else if (cmd === 'status') {
    console.log(statusText(HERE, flags.names === undefined ? null : readNames(flags.names)));
  } else {
    console.log('使い方: set <番号> <中身> ｜ undo ｜ status [--names <ファイル> ｜ --local <フォルダ>] ｜ rebuild [--check]');
  }
}

if (process.argv[1] && resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  try { main(process.argv.slice(2)); } catch (e) { console.error(e.message); process.exit(1); }
}
