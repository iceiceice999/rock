#!/usr/bin/env node
// 入口ページの部品を、番号で 1 個ずつ替える道具。使い方は README.md。
//   node design/avokado-entrance/slot.mjs set <番号> <中身> [--href <行き先>] [--count <コマ数>] [--small <小さい版>] [--still <止まった絵>] [--alt <説明>]
//   node design/avokado-entrance/slot.mjs undo
//   node design/avokado-entrance/slot.mjs status
//   node design/avokado-entrance/slot.mjs bundle <書き出す先.html> [--stage 公開]
import { readFileSync, writeFileSync, existsSync, mkdirSync, rmdirSync, renameSync } from 'node:fs';
import { dirname, join, resolve, extname } from 'node:path';
import { fileURLToPath } from 'node:url';
import { readSlots, writeSlots, innerOf, innerInHtml, tagInHtml, escText, escAttr, 行き先の形, inspect, readmeMark } from './check.mjs';

const HERE = dirname(fileURLToPath(import.meta.url));
const readHistory = (dir) => (existsSync(join(dir, 'history.json')) ? JSON.parse(readFileSync(join(dir, 'history.json'), 'utf8')) : []);
const writeHistory = (dir, h) => writeFileSync(join(dir, 'history.json'), `[\n${h.map((x) => JSON.stringify(x)).join(',\n')}\n]\n`);
/** 同時に 2 つは動かさない。先の操作が終わるまで、後の操作は断る。 */
function locked(dir, fn) {
  const lock = join(dir, '.lock');
  try { mkdirSync(lock); } catch { throw new Error('ほかの操作が動いている。終わってから、もう一度'); }
  try { return fn(); } finally { rmdirSync(lock); }
}
/** 途中で切れても半分の形が残らないように、別の名前で書いてから置き換える。 */
function writeIndex(dir, html) {
  const tmp = join(dir, 'index.html.tmp');
  writeFileSync(tmp, html);
  renameSync(tmp, join(dir, 'index.html'));
}

function putInHtml(html, 番号, tag, inner) {
  const oldTag = tagInHtml(html, 番号);
  const oldInner = innerInHtml(html, 番号);
  if (oldTag === null || oldInner === null) throw new Error(`部品 ${番号} が、ページに無い`);
  const a = `<!--s:${番号}-->`;
  const b = `<!--/s:${番号}-->`;
  const at = html.indexOf(oldTag);
  let out = html.slice(0, at) + tag + html.slice(at + oldTag.length);
  const i = out.indexOf(a);
  const j = out.indexOf(b);
  out = out.slice(0, i + a.length) + inner + out.slice(j);
  return out;
}

/** 部品 1 個を替える。言われた番号だけが変わる。1 つ前の形を history.json に残す。 */
export function setSlot(dir, 番号, 中身, opt = {}) {
  return locked(dir, () => setSlotNow(dir, 番号, String(中身 ?? ''), opt));
}
function setSlotNow(dir, 番号, 中身, opt) {
  const data = readSlots(dir);
  const k = data.部品.findIndex((s) => s.番号 === 番号);
  if (k < 0) throw new Error(`部品 ${番号} は、表に無い`);
  const before = data.部品[k];
  const after = { ...before, 替えた: true, 仮: false };
  const media = before.種類 === '画像' || before.種類 === '動画';
  if (media) {
    if (/^\s*(https?:)?\/\//i.test(中身)) throw new Error('外の道筋は使えない。画像は、このフォルダの assets/ かリポジトリの中に置く');
    after.中身 = 中身;
    if (!中身) after.仮 = true;
    if (opt.alt !== undefined) after.説明 = opt.alt;
    if (opt.still !== undefined) after.止まった絵 = opt.still; else delete after.止まった絵;
    if (before.種類 === '動画') { if (opt.count !== undefined && !/^\d+$/.test(String(opt.count))) throw new Error('--count は、コマの数（数字）'); after.コマ数 = Number(opt.count) || 0; if (opt.small) after.小さい版 = opt.small; else delete after.小さい版; if (!after.コマ数) after.仮 = true; }
  } else {
    after.中身 = escText(中身); // 文は、字のまま入れる（タグとしては読まない）
    if (!中身.trim()) after.仮 = true;
  }
  const html = readFileSync(join(dir, 'index.html'), 'utf8');
  const oldTag = tagInHtml(html, 番号);
  let tag = oldTag;
  if (!after.仮) tag = tag.replace(' data-kari="1"', '');
  else if (!tag.includes('data-kari="1"')) tag = tag.replace(/>$/, ' data-kari="1">');
  if (before.種類 === 'ボタン' && opt.href !== undefined) {
    if (!行き先の形.test(opt.href)) throw new Error('この行き先は使えない。https:// か mailto: か # で始める');
    after.行き先 = opt.href;
    tag = tag.replace(/\shref="[^"]*"/, '').replace(' aria-disabled="true"', '').replace(' is-empty', '').replace(/>$/, () => ` href="${escAttr(opt.href)}">`);
  }
  if (before.種類 === 'ボタン' && !after.行き先) { after.仮 = true; if (!tag.includes('data-kari="1"')) tag = tag.replace(/>$/, ' data-kari="1">'); }
  const oldInner = innerInHtml(html, 番号);
  const next = putInHtml(html, 番号, tag, innerOf(after));
  data.部品[k] = after;
  const h = readHistory(dir);
  h.push({ 時刻: opt.now ?? new Date().toISOString(), 番号, 前: before, 前のタグ: oldTag, 前の中: oldInner });
  writeHistory(dir, h); // 履歴を先に書く。途中で切れても、undo で戻せる
  writeSlots(dir, data);
  writeIndex(dir, next);
  return after;
}

/** 1 つ前へ戻す。 */
export function undoSlot(dir) {
  return locked(dir, () => undoSlotNow(dir));
}
function undoSlotNow(dir) {
  const h = readHistory(dir);
  const last = h.pop();
  if (!last) throw new Error('戻す物が無い');
  const data = readSlots(dir);
  const k = data.部品.findIndex((s) => s.番号 === last.番号);
  const html = readFileSync(join(dir, 'index.html'), 'utf8');
  data.部品[k] = last.前;
  writeSlots(dir, data);
  writeIndex(dir, putInHtml(html, last.番号, last.前のタグ, last.前の中));
  writeHistory(dir, h);
  return last.番号;
}

const MIME = { '.webp': 'image/webp', '.png': 'image/png', '.jpg': 'image/jpeg', '.jpeg': 'image/jpeg', '.svg': 'image/svg+xml', '.gif': 'image/gif', '.avif': 'image/avif' };
/** 1 枚で配れる形にする（画像を中へ入れる）。検査が通っていない間は、下書きの版のまま。 */
export function bundle(dir, stage = '下書き') {
  const gate = inspect(dir);
  if (!['下書き', '公開'].includes(stage)) throw new Error('版は「下書き」か「公開」');
  if (stage !== '下書き' && !gate.公開してよい) throw new Error('検査が通っていないので、下書きの版しか作れない');
  if (stage !== '下書き' && JSON.parse(readFileSync(join(dir, 'release.json'), 'utf8')).見せる範囲 === '本人だけ') throw new Error('見せる範囲が「本人だけ」なので、下書きの版しか作れない。範囲を変えるのは本人');
  if (readSlots(dir).部品.some((s) => s.種類 === '動画' && s.中身)) throw new Error('映像のコマを 1 枚の中へ入れる事は、まだできない（作業票の「残っている事」）');
  let html = readFileSync(join(dir, 'index.html'), 'utf8');
  // 画像のタグ（img・source）の道筋だけを、中身に替える。文の中の字は触らない。
  html = html.replace(/<(img|source)\b[^>]*>/g, (tagText) => tagText.replace(/\s(src|srcset)="([^"]+)"/g, (all, attr, u) => {
    if (/^(data:|#)/.test(u)) return all;
    const file = resolve(dir, u);
    const mime = MIME[extname(file).toLowerCase()];
    if (!mime || !existsSync(file)) throw new Error(`画像が読めない: ${u}`);
    return ` ${attr}="data:${mime};base64,${readFileSync(file).toString('base64')}"`;
  }));
  return html.replace('data-stage="下書き"', `data-stage="${stage}"`);
}

function main(argv) {
  const [cmd, ...rest] = argv;
  const flags = {};
  const pos = [];
  const known = ['href', 'count', 'small', 'still', 'alt', 'stage'];
  for (let i = 0; i < rest.length; i++) {
    if (!rest[i].startsWith('--')) { pos.push(rest[i]); continue; }
    const k = rest[i].slice(2);
    if (!known.includes(k) || rest[i + 1] === undefined) throw new Error(`知らない指定か、値が無い: ${rest[i]}`);
    flags[k] = rest[++i];
  }
  if (cmd === 'set') {
    if (pos.length < 2) throw new Error('使い方: set <番号> <中身>');
    const s = setSlot(HERE, pos[0].padStart(3, '0'), pos[1], flags);
    console.log(`部品 ${s.番号} を替えた。戻す時は undo。`);
  } else if (cmd === 'undo') {
    console.log(`部品 ${undoSlot(HERE)} を、1 つ前へ戻した。`);
  } else if (cmd === 'status') {
    const r = inspect(HERE);
    for (const [k, v] of Object.entries(r)) if (Array.isArray(v) && v.length) console.log(`${k}（${v.length}）: ${v.slice(0, 12).join('、')}`);
    const readme = join(HERE, '../../README.md');
    const cm = JSON.parse(readFileSync(join(HERE, 'content-map.json'), 'utf8'));
    if (existsSync(readme) && readmeMark(readFileSync(readme, 'utf8')) !== cm['README の印']) console.log('README が変わった。内容の表（content-map.json）を見直す。');
    console.log(r.公開してよい ? '検査は通った。見せる範囲を変えるのは、本人。' : '検査は通っていない。ページは、本人だけが見られる形のままにする。');
  } else if (cmd === 'bundle') {
    if (!pos[0]) throw new Error('使い方: bundle <書き出す先.html> [--stage 公開]');
    writeFileSync(pos[0], bundle(HERE, flags.stage ?? '下書き'));
    console.log(`書き出した: ${pos[0]}`);
  } else {
    console.log('使い方: set <番号> <中身> ｜ undo ｜ status ｜ bundle <書き出す先.html>');
  }
}

if (process.argv[1] && resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  try { main(process.argv.slice(2)); } catch (e) { console.error(e.message); process.exit(1); }
}
