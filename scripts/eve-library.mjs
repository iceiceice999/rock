// 全部を端末の中で動かす時の「調べ物」。本人が置いた資料のフォルダだけを読む。通信しない。
import { closeSync, constants, fstatSync, lstatSync, openSync, readdirSync, readFileSync } from 'node:fs';
import { dirname, isAbsolute, join, relative, sep } from 'node:path';
import { eveRulesPath } from './eve-rules.mjs';

const MAX_FILES = 2000, MAX_BYTES = 2_000_000, PART = 1200;
const held = text => Object.assign(Error(text), { held:true });

export function eveLibraryPath(env = process.env) {
  if (env.EVE_LIBRARY) {
    if (!isAbsolute(env.EVE_LIBRARY)) throw held('EVE_LIBRARY は絶対パスで書いてください。');
    return env.EVE_LIBRARY;
  }
  return join(dirname(eveRulesPath(env)), 'library');
}

const plain = text => text.normalize('NFKC').toLowerCase();

function* documents(root, folder = root, state = { files:0 }) {
  for (const row of readdirSync(folder, { withFileTypes:true }).sort((a, b) => a.name < b.name ? -1 : 1)) {
    if (state.files >= MAX_FILES || row.name.startsWith('.')) continue;
    const path = join(folder, row.name);
    // A link could lead out of the folder, so only real folders and files are followed.
    if (row.isDirectory()) yield* documents(root, path, state);
    else if (row.isFile() && /\.(?:txt|md)$/iu.test(row.name)) { state.files++; yield { path, name:relative(root, path).split(sep).join('/') }; }
  }
}

function readDocument(path) {
  if (constants.O_NOFOLLOW === undefined && lstatSync(path).isSymbolicLink()) return '';
  const fd = openSync(path, constants.O_RDONLY | (constants.O_NOFOLLOW ?? 0) | (constants.O_NONBLOCK ?? 0));
  try {
    const info = fstatSync(fd);
    return info.isFile() && info.size <= MAX_BYTES ? readFileSync(fd, 'utf8') : '';
  } finally { closeSync(fd); }
}

function parts(text) {
  const out = [];
  for (const block of text.replace(/\r/gu, '').split(/\n{2,}/u)) {
    const last = out.at(-1);
    if (last !== undefined && last.length + block.length < PART) out[out.length - 1] = last + '\n\n' + block;
    else for (let i = 0; i < Math.max(1, block.length); i += PART) out.push(block.slice(i, i + PART));
  }
  return out.filter(part => part.trim());
}

const COMMON = new Set(['the', 'and', 'for', 'with', 'from', 'what', 'how', 'about', 'between', 'difference']);
/** 「煎茶と抹茶の違い」のような長い言葉を、中の語（煎茶・抹茶）に分ける。漢字が続く所は2文字ずつにも分ける。 */
export function libraryTerms(words) {
  const terms = new Set();
  for (const word of words) {
    const text = plain(word).trim();
    for (const [run] of text.matchAll(/\p{Script=Han}{2,}|[\p{Script=Katakana}ー]{2,}|[\p{Script=Latin}\p{N}]{3,}/gu)) {
      if (COMMON.has(run)) continue;
      terms.add(run);
      if (/^\p{Script=Han}{4,}$/u.test(run)) for (let i = 0; i < run.length - 1; i++) terms.add(run.slice(i, i + 2));
    }
    if (text.length > 1 && text.length <= 12 && !COMMON.has(text)) terms.add(text);
  }
  return [...terms].slice(0, 40);
}

/** 引く言葉をモデルが決め、プログラムが資料のフォルダから、合う所を3つまで選ぶ。 */
export async function readLibrary(ask, child, inputs, signal, root = eveLibraryPath()) {
  const reply = await ask([
    { role:'system', content:'目的に答えるために資料から探す言葉を、大事な順に1〜5個、wordsに返す。各語は、題材になる物の短い名前。「調査」「比較」「資料」「紹介」のような作業の言葉は入れない。依頼と同じ言語で書く。' },
    { role:'user', content:'{"目的":"QRコードの仕組みと、扱える文字の種類を調べて比較資料を作る"}' },
    { role:'assistant', content:'{"words":["QRコード","文字の種類"]}' },
    { role:'user', content:'{"目的":"Research how solar panels work and write a short guide"}' },
    { role:'assistant', content:'{"words":["solar panel"]}' },
    { role:'user', content:JSON.stringify({ 目的:child.goal, 依頼:inputs.依頼 ?? '' }) },
  ], { type:'object', required:['words'], additionalProperties:false,
    properties:{ words:{ type:'array', minItems:1, maxItems:5, items:{ type:'string' } } } });
  const words = libraryTerms((Array.isArray(reply?.words) ? reply.words : []).filter(w => typeof w === 'string').slice(0, 5));
  let files;
  try { files = [...documents(root)]; }
  catch (error) {
    if (error?.code !== 'ENOENT') throw error;
    throw held('調べる資料のフォルダがありません。' + root + ' を作り、読ませたい文書（.txt か .md）を入れてください。');
  }
  const pages = [];
  for (const file of files) {
    signal?.throwIfAborted();
    for (const text of parts(readDocument(file.path))) pages.push({ title:file.name, url:'（端末の資料）', text, body:plain(file.name + '\n' + text) });
  }
  const match = (terms, least) => pages.map(page => ({ ...page, hits:terms.filter(w => page.body.includes(w)).length })).filter(page => page.hits >= least);
  // A small model may name the job instead of the subject. Then the owner's own words are used, and two of them must agree.
  let found = match(words, 1);
  if (!found.length) found = match(libraryTerms([child.goal, inputs.依頼 ?? '']), 2);
  const picked = found.sort((a, b) => b.hits - a.hits || (a.title < b.title ? -1 : a.title > b.title ? 1 : 0)).slice(0, 3)
    .map(({ title, url, text }) => ({ title, url, text }));
  if (!picked.length) throw held('端末の資料に、この話の文書がありません。資料のフォルダに足すか、目標の言葉を変えてください。');
  return picked;
}
