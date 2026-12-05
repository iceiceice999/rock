#!/usr/bin/env node
/**
 * 合体ラボ（Agent の合体を試すページ）を、1 つの HTML にまとめる道具。
 *
 * 本人の指示（2026-12-06）: 「codexでも合体ラボ開けるようにして、12枚の写真を添付するたびに新たに全部それに従って更新されるようなファイルにしてほしい」。
 *
 * 使い方:
 *   npm run noah:lab                                    図形の絵のまま作る
 *   npm run noah:lab -- --set <名前>                     design/noah-creatures/sets/<名前>/ の絵を入れて作る
 *   npm run noah:lab -- --set <名前> --from <フォルダ>    <フォルダ> の絵（十二支の 12 枚）を、新しいセットに取り込んでから作る
 * 足せる物:
 *   --name "<セットの呼び名>"  --rights "<絵の出どころと、使ってよい理由>"  --style "<絵の様子。英語>"  --frame full|head（絵に出す部位。full は全身が動物の絵。head は頭だけが動物で、体は服を着た人の絵）
 *   --by-order   名前で動物を見分けられない絵を、名前の順に、空いている十二支の所へ当てる（十二支の順に並んでいる時だけ使う）
 *   --open       作った後、ブラウザで開く
 *   --check      作った後、390 px と 1280 px の幅で開き、はみ出し・小さい押す所・画面の誤り・読めない絵を数える（Playwright が要る）
 *   --out <フォルダ>   作る場所（既定は out/noah-fusion-lab。Git に入らない）
 *
 * 作る物（--out の下）:
 *   index.html    合体ラボ。この 1 つで動く（式も、絵のセットも、中に入っている。外から読むのは、字の形だけ。つながらなくても動く）。
 *   orders.json   絵の注文書。合体した姿のうち、まだ絵が無い物。上から順に作る（土台の絵が先に来る）。渡す絵のファイルと、指示の文が入っている。
 *   orders.md     同じ物を、人が読む形にした物。
 *   check/        --check の時の、画面の写真。
 *
 * この道具は、画像モデルを呼ばない。絵を描くと、お金がかかる。どの道具で、何枚まで描くかは、本人が決める（codex/tasks/197-noah-creature-art-sets.md）。
 */
import { spawn } from 'node:child_process';
import { copyFileSync, mkdirSync, readFileSync, readdirSync, rmSync, writeFileSync } from 'node:fs';
import { createRequire } from 'node:module';
import { basename, dirname, extname, isAbsolute, join, relative, resolve, sep } from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';
import { parseArgs } from 'node:util';
import { build } from 'esbuild';
import { noahLabDesk } from '../design/noah-creatures/lab/desk.ts';
import {
  NOAH_ART_BASE, NOAH_ART_FRAMES, NOAH_ART_SET_SCHEMA, noahArtAssign, noahArtOrderImages, noahArtShows, noahArtSpeciesOfFile, noahNaturalCompare,
} from '../lib/noah-creature-art.ts';
import { NOAH_SLOTS, NOAH_SLOT_LABELS, noahCreatureSpecies } from '../lib/noah-creature-dex.ts';

const ROOT = resolve(dirname(fileURLToPath(import.meta.url)), '..');
export const NOAH_LAB_SOURCE = join(ROOT, 'design/noah-creatures/lab');
export const NOAH_LAB_SETS = join(ROOT, 'design/noah-creatures/sets');
export const NOAH_LAB_OUT = join(ROOT, 'out/noah-fusion-lab');
export const NOAH_LAB_SET_FOLDER_SCHEMA = 'noah-creature-set-folder/1';
export const NOAH_LAB_ORDERS_SCHEMA = 'noah-creature-orders/1';
/** ラボの画面に入れる絵の、長い辺の上限（px）。元の絵は変えない。画面に入れる写しだけを縮める。 */
export const NOAH_LAB_PICTURE_SIDE = 768;
/** 絵として受け取る拡張子と、その種類。 */
const MIME = { png: 'image/png', jpg: 'image/jpeg', jpeg: 'image/jpeg', webp: 'image/webp', avif: 'image/avif', gif: 'image/gif', svg: 'image/svg+xml' };
const kindOf = (file) => extname(file).slice(1).toLowerCase();
const isPicture = (file) => Object.hasOwn(MIME, kindOf(file)) && !basename(file).startsWith('.');
const fail = (code, message) => Object.assign(new Error(message), { code });
/** リポジトリの中の場所は、リポジトリからの道で書く。外の場所は、そのまま書く。 */
const shown = (file) => { const rel = relative(ROOT, file); return rel && !rel.startsWith('..') && !isAbsolute(rel) ? rel.split(sep).join('/') : file; };
/**
 * フォルダの中の、絵のファイルの名前（名前の順）。フォルダが無い時は null。
 * 「あるか」を先に聞いてから読むと、その間に中身が替わる事がある。だから、読んでみて、無かった時だけ null を返す。
 */
function pictures(dir) {
  let entries;
  try { entries = readdirSync(dir, { withFileTypes: true }); } catch (error) {
    if (error.code === 'ENOENT' || error.code === 'ENOTDIR') return null;
    throw error;
  }
  return entries.filter((entry) => entry.isFile() && isPicture(entry.name)).map((entry) => entry.name).sort(noahNaturalCompare);
}
/** set.json を読む。無い時は null。こわれている時は、止まる。 */
function readSetInfo(dir) {
  const file = join(dir, 'set.json');
  let text;
  try { text = readFileSync(file, 'utf8'); } catch (error) {
    if (error.code === 'ENOENT' || error.code === 'ENOTDIR') return null;
    throw error;
  }
  try { return JSON.parse(text); } catch (error) { throw fail('bad-set-json', `set.json を読めません（${shown(file)}）: ${error.message}`); }
}
const speciesName = (species) => noahCreatureSpecies(species).name;

// ---------------------------------------------------------------- 絵のセット（フォルダ）

/** セットの名前から、フォルダを決める。道（/ を含む・絶対の道）なら、その場所。名前だけなら design/noah-creatures/sets/<名前>。 */
export function noahLabSetDir(set) {
  if (isAbsolute(set) || set.includes('/') || set.includes(sep)) return resolve(set);
  if (!/^[a-z0-9][a-z0-9-]{0,47}$/u.test(set)) throw fail('bad-set-name', `セットの名前は、半角の英小文字・数字・ハイフンだけにしてください（例: suit-animals-20261206）。受け取った名前: ${set}`);
  return join(NOAH_LAB_SETS, set);
}

/**
 * セットのフォルダを読む。
 *   set.json   呼び名・絵の出どころ・絵の様子・絵に出す部位
 *   base/      動物の絵（名前で動物を見分ける。例: 02-ushi.png）
 *   made/      画像モデルが描いた、合体した姿の絵（名前に、姿の鍵 look-… が入っている）
 * 見分けられない絵と、同じ動物・同じ鍵の 2 枚目は、使わない（problems に書く）。
 */
export function noahLabReadSet(dir) {
  if (pictures(dir) === null) throw fail('no-set', `絵のセットのフォルダがありません: ${shown(dir)}`);
  const info = readSetInfo(dir) ?? {};
  const base = {}, made = {}, problems = [];
  for (const name of pictures(join(dir, 'base')) ?? []) {
    const found = noahArtSpeciesOfFile(name);
    if (!found) problems.push(`base/${name}: 名前で動物を見分けられません。使いません。`);
    else if (base[found.species]) problems.push(`base/${name}: ${speciesName(found.species)} の絵は、もうあります（${basename(base[found.species])}）。使いません。`);
    else base[found.species] = join(dir, 'base', name);
  }
  for (const name of pictures(join(dir, 'made')) ?? []) {
    const key = /look-[0-9a-f]{12}/u.exec(name)?.[0];
    if (!key) problems.push(`made/${name}: 名前に姿の鍵（look-…）がありません。使いません。`);
    else if (made[key]) problems.push(`made/${name}: 同じ姿の絵が、もうあります（${basename(made[key])}）。使いません。`);
    else made[key] = join(dir, 'made', name);
  }
  const set = {
    dir, name: String(info.name ?? basename(dir)), style: String(info.style ?? ''), rights: String(info.rights ?? ''),
    frame: info.frame === 'head' ? 'head' : 'full', base, made, problems,
    missing: NOAH_ART_BASE.filter((item) => !base[item.species]).map((item) => item.species),
  };
  // 絵に出す部位を、自分で決めた並び（知らない名前は捨てる）。
  if (Array.isArray(info.shows)) set.shows = NOAH_SLOTS.filter((slot) => info.shows.includes(slot));
  return set;
}

/**
 * フォルダの絵を、セットへ取り込む。名前で動物を見分けて、「02-ushi.png」のような決まった名前で base/ に写す。元のファイルは変えない。
 * - 名前で見分けられない絵がある時は、止まる（byOrder の時だけ、名前の順に、空いている十二支の所へ当てる）。
 * - セットに、同じ動物の絵がもうある時は、止まる（絵を入れ替えると、その絵から描いた合体の絵が合わなくなる。新しい名前のセットにする）。
 */
export function noahLabImportSet({ dir, from, byOrder = false, name, style, rights, frame }) {
  const source = resolve(from);
  const files = pictures(source);
  if (files === null) throw fail('no-from', `--from のフォルダがありません: ${from}`);
  if (!files.length) throw fail('no-pictures', `--from のフォルダに、絵（${Object.keys(MIME).join('・')}）がありません: ${from}`);
  const assignment = noahArtAssign(files);
  if (assignment.guessed.length && !byOrder) {
    throw fail('unknown-names', [
      `名前で動物を見分けられない絵が ${assignment.guessed.length} 枚あります: ${assignment.guessed.join('、')}`,
      '絵を見て、どの動物かを確かめ、名前を「02-ushi.png」のように付け直してください（番号は十二支の順。01 nezumi・02 ushi・03 tora・04 usagi・05 ryu・06 hebi・07 uma・08 hitsuji・09 saru・10 niwatori・11 inu・12 inoshishi）。',
      '絵が、名前の順で十二支の順に並んでいる時だけ、--by-order を付けると、その順に当てます。',
    ].join('\n'));
  }
  // 今のセット（まだ無い時は null）。
  let before = null;
  try { before = noahLabReadSet(dir); } catch (error) { if (error.code !== 'no-set') throw error; }
  const clash = Object.keys(assignment.picks).filter((species) => before?.base[species]);
  if (clash.length) {
    throw fail('set-has-pictures', `このセット（${shown(dir)}）には、もう ${clash.map(speciesName).join('・')} の絵があります。絵を入れ替える時は、新しい名前のセットにしてください（例: ${basename(dir)}-2）。前のセットの絵は、そのまま残ります。`);
  }
  mkdirSync(join(dir, 'base'), { recursive: true });
  const order = new Map(NOAH_ART_BASE.map((item) => [item.species, item.order]));
  const copied = [];
  for (const [species, file] of Object.entries(assignment.picks)) {
    const target = `${order.has(species) ? `${String(order.get(species)).padStart(2, '0')}-` : ''}${species}.${kindOf(file)}`;
    copyFileSync(join(source, file), join(dir, 'base', target));
    copied.push({ species, from: file, to: `base/${target}`, guessed: assignment.guessed.includes(file) });
  }
  noahLabWriteSetInfo(dir, { name, rights, style, frame });
  return { copied, extra: assignment.extra, missing: assignment.missing };
}

/** set.json の言葉（呼び名・絵の出どころ・絵の様子・絵に出す部位）を書く。渡した物だけを直す。無ければ作る。 */
export function noahLabWriteSetInfo(dir, changes) {
  const info = readSetInfo(dir) ?? { schema: NOAH_LAB_SET_FOLDER_SCHEMA, name: basename(dir), rights: '', style: '', frame: 'full' };
  Object.assign(info, Object.fromEntries(Object.entries(changes).filter(([, value]) => value !== undefined)));
  try { writeFileSync(join(dir, 'set.json'), `${JSON.stringify(info, null, 2)}\n`); } catch (error) {
    if (error.code === 'ENOENT' || error.code === 'ENOTDIR') throw fail('no-set', `絵のセットのフォルダがありません: ${shown(dir)}`);
    throw error;
  }
  return info;
}

// ---------------------------------------------------------------- 絵を、ページに入れる形にする

let sharpOnce;
/** 絵を縮める道具（sharp）。入っていない所では null（その時は、絵を縮めずに入れる）。 */
async function loadSharp() {
  if (sharpOnce === undefined) sharpOnce = await import('sharp').then((module) => module.default, () => null);
  return sharpOnce;
}
/** 絵のファイルを、ページに入れる文字列（data:image/…）にする。長い辺が上限より大きい絵は、縮めた写しを入れる。 */
async function pictureData(file) {
  const kind = kindOf(file), bytes = readFileSync(file);
  const sharp = kind === 'svg' ? null : await loadSharp();
  if (!sharp) return `data:${MIME[kind]};base64,${bytes.toString('base64')}`;
  try {
    const small = await sharp(bytes).rotate().resize({ width: NOAH_LAB_PICTURE_SIDE, height: NOAH_LAB_PICTURE_SIDE, fit: 'inside', withoutEnlargement: true }).webp({ quality: 84 }).toBuffer();
    return `data:image/webp;base64,${small.toString('base64')}`;
  } catch (error) {
    throw fail('bad-picture', `絵として読めません: ${shown(file)}（${error.message}）`);
  }
}
/** セットを、ラボの画面が読む形（noah-creature-set/1）にする。 */
export async function noahLabEmbedSet(set) {
  const data = async (map) => Object.fromEntries(await Promise.all(Object.entries(map).map(async ([key, file]) => [key, await pictureData(file)])));
  return { schema: NOAH_ART_SET_SCHEMA, name: set.name, style: set.style, frame: set.frame, shows: set.shows, base: await data(set.base), made: await data(set.made) };
}

// ---------------------------------------------------------------- 絵の注文書

/**
 * 絵の注文書の並び。ラボの見本の机（十二支の 12 体と、その合体）の個体のうち、まだ絵が無い姿。
 * 上から順に作る（土台の絵が先に来る）。1 枚作って made/ に置き、もう一度この道具を回すと、その注文は消えて、次の注文が一番上に来る。
 */
export function noahLabOrders(set) {
  const desk = noahLabDesk();
  desk.seed('zodiac');
  const shows = noahArtShows(set);
  const orders = desk.orders((key) => Boolean(set.made[key]), shows);
  const stepOf = new Map(orders.map((order, index) => [order.key, index + 1]));
  return orders.map((order, index) => {
    const images = noahArtOrderImages(order, (species) => Boolean(set.base[species])).map((item) => {
      if (item.source.kind === 'base') {
        const file = set.base[item.source.species];
        const stand = item.wanted !== item.source.species;
        return { image: item.image, what: stand ? `${speciesName(item.wanted)}（セットに絵が無いので、同じ科の${speciesName(item.source.species)}の絵で代える）` : `${speciesName(item.source.species)}（セットの絵）`, file: file ? shown(file) : null, ready: Boolean(file) };
      }
      const file = set.made[item.source.key];
      return { image: item.image, what: `${order.baseName}（合体の絵。${item.source.key}）`, file: file ? shown(file) : null, ready: Boolean(file), after_step: stepOf.get(item.source.key) ?? null };
    });
    return {
      step: index + 1, key: order.key, name: order.name, generation: order.generation, example: order.ref,
      ready: images.every((item) => item.ready),
      save_as: `${shown(join(set.dir, 'made', order.key))}.png`,
      images, summary: order.summary,
      prompt: set.style ? `${order.prompt}\nArt style: ${set.style}` : order.prompt,
      change: order.change, hidden: order.hidden, tone: order.tone,
    };
  });
}
/** 注文書を、人が読む形（Markdown）にする。 */
export function noahLabOrdersText(set, orders) {
  const lines = [
    `# 絵の注文書（${set.name}）`, '',
    `合体した姿のうち、まだ絵が無い物です。${orders.length} 件。上から順に作ります（土台の絵が先に来る順）。`,
    '1 枚作ったら「保存する名前」で保存して、もう一度 `npm run noah:lab -- --set …` を回します。作った絵の注文は消えて、次の注文が一番上に来ます。',
    `絵に出す部位: ${noahArtShows(set).map((slot) => NOAH_SLOT_LABELS[slot]).join('・')}。`, '',
  ];
  for (const order of orders) {
    lines.push(
      `## ${order.step}. ${order.name}（${order.generation} 代目）`, '',
      `- 今すぐ作れるか: ${order.ready ? 'はい' : 'いいえ（渡す絵が、まだそろっていない）'}`,
      `- ${order.summary}`,
      `- 保存する名前: \`${order.save_as}\`（形式が PNG でない時は、拡張子だけ合わせる。名前の look-… は変えない）`,
      '- 渡す絵（この順に渡す）:',
      ...order.images.map((item) => `  - IMAGE ${item.image}: ${item.what} — ${item.file ? `\`${item.file}\`` : item.after_step ? `まだ無い。先に ${item.after_step} 番の絵を作る` : 'まだ無い（この動物の絵を、セットに足す）'}`),
      '', '画像モデルへの指示:', '', '```text', order.prompt, '```', '',
    );
  }
  return `${lines.join('\n')}\n`;
}

// ---------------------------------------------------------------- ページを組み立てる

/** 式（lib/ と desk.ts）を、ブラウザで動く 1 つの script にまとめる。window.NoahLab に入る。 */
export async function noahLabBundle() {
  const result = await build({
    entryPoints: [join(NOAH_LAB_SOURCE, 'entry.ts')], bundle: true, format: 'iife', globalName: 'NoahLab', target: 'es2020', charset: 'utf8',
    legalComments: 'none', write: false, logLevel: 'warning', footer: { js: 'window.NoahLab = NoahLab;' },
  });
  return result.outputFiles[0].text;
}
/** ページの中に、そのまま書ける script か（途中で script が閉じる並びが無いか）。 */
function inline(code, label) {
  if (/<\/script|<!--/iu.test(code)) throw fail('unsafe-script', `${label} に、script を途中で閉じる字の並び（</script か <!--）があります。ページに入れられません。`);
  return code;
}
/** JSON では書けるが、script の中では行の切れ目になる 2 つの字（番号 0x2028 と 0x2029）。 */
const LINE_BREAKS = [0x2028, 0x2029].map((code) => String.fromCharCode(code));
/** ページの中の script に、そのまま書ける JSON にする（「<」と、上の 2 つの字を、番号の形に直す）。 */
const inlineJson = (value) => ['<', ...LINE_BREAKS].reduce((text, letter) => text.split(letter).join(`\\u${letter.charCodeAt(0).toString(16).padStart(4, '0')}`), JSON.stringify(value));
/**
 * 外枠（shell.html）・式・絵のセット・画面の動き（app.js）を、1 つのページにまとめる。
 * 返す物: document は、そのまま開ける HTML。fragment は、囲み（html・head・body）の無い形（囲みを自分で付ける場所に載せる時に使う）。
 */
export function noahLabPage({ lib, set = null }) {
  const shell = readFileSync(join(NOAH_LAB_SOURCE, 'shell.html'), 'utf8');
  const app = readFileSync(join(NOAH_LAB_SOURCE, 'app.js'), 'utf8');
  const cut = shell.indexOf('<div class="wrap">');
  if (cut < 0) throw fail('bad-shell', 'shell.html に <div class="wrap"> がありません。');
  const scripts = [
    `<script>\n${inline(lib, '式')}\n</script>`,
    set ? `<script>window.NOAH_LAB_SET = ${inlineJson(set)};</script>` : '',
    `<script>\n${inline(app, 'app.js')}</script>`,
  ].filter(Boolean).join('\n');
  const head = shell.slice(0, cut).trim(), body = shell.slice(cut).trim();
  const document = [
    '<!doctype html>', '<html lang="ja">', '<head>', '<meta charset="utf-8">',
    '<meta name="viewport" content="width=device-width, initial-scale=1, viewport-fit=cover">',
    head, '</head>', '<body>', body, scripts, '</body>', '</html>', '',
  ].join('\n');
  return { document, fragment: `${head}\n${body}\n${scripts}\n` };
}

/**
 * 合体ラボを作る。set（セットの名前か、フォルダの道）があれば、その絵を入れる。from があれば、先に、その絵をセットへ取り込む。
 * 返す物: 作ったファイルの場所、ページ、セットの様子、絵の注文書、気を付ける事。
 */
export async function noahLabBuild({ set: setName, from, byOrder, name, rights, style, frame, out = NOAH_LAB_OUT } = {}) {
  if (frame !== undefined && !Object.hasOwn(NOAH_ART_FRAMES, frame)) throw fail('bad-frame', `--frame は ${Object.keys(NOAH_ART_FRAMES).join(' か ')} です。受け取った値: ${frame}`);
  if (!setName && (from || name !== undefined || rights !== undefined || style !== undefined || frame !== undefined)) throw fail('no-set-name', 'セットの名前を --set で決めてください（例: --set suit-animals-20261206）。');
  const notes = [];
  let set = null, imported = null, orders = [];
  if (setName) {
    const dir = noahLabSetDir(setName);
    if (from) imported = noahLabImportSet({ dir, from, byOrder, name, rights, style, frame });
    // 絵は足さずに、set.json の言葉だけを直す時。
    else if (name !== undefined || rights !== undefined || style !== undefined || frame !== undefined) noahLabWriteSetInfo(dir, { name, rights, style, frame });
    set = noahLabReadSet(dir);
    notes.push(...set.problems);
    if (!Object.keys(set.base).length) throw fail('empty-set', `セットに、動物の絵がありません: ${shown(join(dir, 'base'))}`);
    if (set.missing.length) notes.push(`絵が無い十二支の動物: ${set.missing.map(speciesName).join('・')}。ラボでは、図形の絵で代えます。この動物を使う注文は、作れません。`);
    if (!set.rights.trim()) notes.push('set.json の rights（絵の出どころと、使ってよい理由）が空です。Git に入れる前に、必ず書きます。');
    if (!(await loadSharp())) notes.push('絵を縮める道具（sharp）が入っていません。絵を縮めずに入れたので、index.html が大きくなります。');
    orders = noahLabOrders(set);
  }
  const page = noahLabPage({ lib: await noahLabBundle(), set: set ? await noahLabEmbedSet(set) : null });
  mkdirSync(out, { recursive: true });
  const html = join(out, 'index.html'), ordersJson = join(out, 'orders.json'), ordersText = join(out, 'orders.md');
  writeFileSync(html, page.document);
  if (set) {
    writeFileSync(ordersJson, `${JSON.stringify({
      schema: NOAH_LAB_ORDERS_SCHEMA, made_by: 'scripts/noah-fusion-lab.mjs',
      set: { name: set.name, dir: shown(set.dir), rights: set.rights, style: set.style, frame: set.frame, shows: noahArtShows(set) },
      count: orders.length, next: orders.find((order) => order.ready)?.key ?? null, orders,
    }, null, 2)}\n`);
    writeFileSync(ordersText, noahLabOrdersText(set, orders));
  } else {
    // 前に作った注文書は、今のページ（図形の絵）と合わないので、片付ける。
    rmSync(ordersJson, { force: true });
    rmSync(ordersText, { force: true });
  }
  return { out, html, page, set, imported, orders, notes, files: set ? { html, ordersJson, ordersText } : { html } };
}

// ---------------------------------------------------------------- 画面を確かめる（--check）

function playwright() {
  try { return createRequire(import.meta.url)('playwright'); }
  catch { throw fail('no-playwright', 'Playwright が見つかりません。--check は、Playwright（Chromium）がある所で動かしてください。'); }
}
/** ページの中で測る。はみ出し・小さい押す所・読めない絵。 */
function measureLab() {
  const doc = document.documentElement;
  const box = (node) => node.getBoundingClientRect();
  const label = (node) => `${node.tagName.toLowerCase()}「${(node.getAttribute('aria-label') || node.textContent || node.id || '').trim().slice(0, 18)}」${Math.round(box(node).width)}x${Math.round(box(node).height)}`;
  const targets = [...document.querySelectorAll('button, select, a[href], label.file, input[type=range]')].filter((node) => box(node).width > 0 && box(node).height > 0);
  const small = targets.filter((node) => (node.matches('input[type=range]') ? box(node).height < 27.5 : box(node).height < 43.5 || box(node).width < 43.5));
  // ページの横幅からはみ出した物（横に流す盆の中身と、横に流す表の中身は、数えない）。
  const wide = [...document.querySelectorAll('body *')].filter((node) => box(node).width > 0 && box(node).right > doc.clientWidth + 0.5 && !node.closest('.tray-list, .table-wrap'));
  return {
    overflow: Math.max(0, doc.scrollWidth - doc.clientWidth), wide: wide.slice(0, 6).map(label),
    small: small.slice(0, 12).map(label), smallCount: small.length,
    broken: [...document.images].filter((image) => !image.complete || image.naturalWidth === 0).length,
    cards: document.querySelectorAll('.card').length,
    base: document.querySelectorAll('.card .pic:not(.pic-plan)').length, plans: document.querySelectorAll('.card .pic-plan').length, shapes: document.querySelectorAll('.card .art').length,
    title: document.querySelector('#sheet-title')?.textContent ?? '',
  };
}
/**
 * 作ったページを、決めた幅で開いて確かめる。開いた時・絵のセットの箱・1 代目を生む箱・合体の箱・全部の札、を順に測る。
 * 図形の絵で作ったページでは、続けて、見本のセットを入れた時の様子も測る。
 * 返す物: 幅ごとの結果と、ok（はみ出し・小さい押す所・画面の誤り・読めない絵が、全部 0 か）。
 */
export async function noahLabCheck({ html, out, widths = [390, 1280] }) {
  const { chromium } = playwright();
  mkdirSync(join(out, 'check'), { recursive: true });
  const browser = await chromium.launch();
  const results = [];
  try {
    for (const width of widths) {
      const page = await browser.newPage({ viewport: { width, height: width < 600 ? 844 : 900 }, deviceScaleFactor: 1 });
      const errors = [], steps = [];
      page.on('console', (message) => { if (message.type() === 'error' && !/^https?:/u.test(message.location().url ?? '')) errors.push(message.text()); });
      page.on('pageerror', (error) => errors.push(String(error)));
      // 外へは出ない（字の形の読み込みも止める。つながらない所と同じ様子で確かめる）。
      await page.route(/^https?:/u, (route) => route.abort());
      await page.goto(pathToFileURL(html).href);
      const measure = async (step) => { await page.waitForTimeout(250); steps.push({ step, ...(await page.evaluate(measureLab)) }); };
      await measure('開いた時');
      await page.click('#art-open');
      await measure('絵のセットの箱');
      await page.screenshot({ path: join(out, 'check', `${width}-set.png`), fullPage: true });
      await page.click('#spawn-open');
      await measure('1 代目を生む箱');
      await page.click('.card:nth-child(1) .card-pick');
      await page.click('.card:nth-child(2) .card-pick');
      await measure('合体の箱');
      await page.click('#fuse-open');
      await page.click('.fuse-preview .primary');
      for (const tab of ['evolve', 'blood', 'parts', 'grow', 'record', 'art']) {
        await page.click(`#tab-${tab}`);
        await measure(`札: ${await page.textContent(`#tab-${tab}`)}`);
      }
      await page.screenshot({ path: join(out, 'check', `${width}-art.png`), fullPage: true });
      if (!(await page.evaluate(() => Boolean(window.NOAH_LAB_SET)))) {
        // 図形の絵で作ったページ。見本のセット（図形の絵を、12 枚の絵として入れる）で、絵のセットの動きも確かめる。
        await page.click('#art-open');
        await page.getByRole('button', { name: '見本で試す' }).click();
        await measure('見本のセットを入れた時');
        await page.click('.card:has(.pic-plan) .card-face');
        await page.click('#tab-art');
        await measure('見本のセットの、絵の札');
        await page.screenshot({ path: join(out, 'check', `${width}-sample.png`), fullPage: true });
      }
      await page.close();
      results.push({ width, errors, steps });
    }
  } finally {
    await browser.close();
  }
  const bad = results.flatMap((result) => [
    ...result.errors.map((text) => `${result.width}px: 画面の誤り: ${text}`),
    ...result.steps.flatMap((step) => [
      step.overflow ? `${result.width}px「${step.step}」: 横に ${step.overflow}px はみ出している（${step.wide.join('、')}）` : '',
      step.smallCount ? `${result.width}px「${step.step}」: 44px より小さい押す所が ${step.smallCount} つ（${step.small.join('、')}）` : '',
      step.broken ? `${result.width}px「${step.step}」: 読めない絵が ${step.broken} 枚` : '',
    ].filter(Boolean)),
  ]);
  return { ok: !bad.length, bad, results, shots: join(out, 'check') };
}

// ---------------------------------------------------------------- 入口

function openInBrowser(file) {
  // どの OS でも、シェルを通さずに、開く道具へファイルの場所だけを渡す。
  const command = process.platform === 'darwin' ? 'open' : process.platform === 'win32' ? 'explorer.exe' : 'xdg-open';
  const args = [file];
  return new Promise((done) => {
    const child = spawn(command, args, { detached: true, stdio: 'ignore' });
    child.on('error', () => done(false));
    child.on('spawn', () => { child.unref(); done(true); });
  });
}
const megabytes = (bytes) => `${(bytes / 1024 / 1024).toFixed(1)} MB`;

async function main() {
  const { values } = parseArgs({
    options: {
      set: { type: 'string' }, from: { type: 'string' }, 'by-order': { type: 'boolean' }, name: { type: 'string' }, rights: { type: 'string' }, style: { type: 'string' }, frame: { type: 'string' },
      out: { type: 'string' }, open: { type: 'boolean' }, check: { type: 'boolean' }, help: { type: 'boolean', short: 'h' },
    },
  });
  if (values.help) {
    console.log(readFileSync(fileURLToPath(import.meta.url), 'utf8').split('*/')[0].split('\n').slice(2).map((line) => line.replace(/^ \* ?/u, '')).join('\n'));
    return;
  }
  const result = await noahLabBuild({
    set: values.set, from: values.from, byOrder: values['by-order'], name: values.name, rights: values.rights, style: values.style, frame: values.frame,
    out: values.out ? resolve(values.out) : NOAH_LAB_OUT,
  });
  console.log(`合体ラボを作りました: ${shown(result.html)}（${megabytes(Buffer.byteLength(result.page.document))}）`);
  if (result.imported) {
    console.log('取り込んだ絵:');
    for (const item of result.imported.copied) console.log(`  ${speciesName(item.species)} ← ${item.from} → ${item.to}${item.guessed ? '（名前の順で当てた。絵を見て確かめる）' : ''}`);
    if (result.imported.extra.length) console.log(`  使わなかった絵: ${result.imported.extra.join('、')}`);
  }
  if (result.set) {
    const set = result.set;
    console.log(`絵のセット: 「${set.name}」 ${shown(set.dir)}`);
    console.log(`  十二支の絵 ${NOAH_ART_BASE.length - set.missing.length} / ${NOAH_ART_BASE.length} 枚。ほかの動物の絵 ${Object.keys(set.base).length - (NOAH_ART_BASE.length - set.missing.length)} 枚。合体した姿の絵 ${Object.keys(set.made).length} 枚。`);
    console.log(`  絵に出す部位: ${noahArtShows(set).map((slot) => NOAH_SLOT_LABELS[slot]).join('・')}`);
    for (const item of NOAH_ART_BASE) console.log(`  ${String(item.order).padStart(2, '0')} ${item.kanji} ${item.name}: ${set.base[item.species] ? basename(set.base[item.species]) : '絵が無い'}`);
    const next = result.orders.find((order) => order.ready);
    console.log(`絵の注文書: ${result.orders.length} 件（${shown(result.files.ordersText)}）。${next ? `次に作る絵: ${next.step} 番「${next.name}」→ ${next.save_as}` : result.orders.length ? '今すぐ作れる注文は、ありません（渡す絵がそろっていない）。' : '机の上の姿は、全部、絵があります。'}`);
  } else {
    console.log('絵のセットは入れていません（図形の絵）。絵を入れる時は --set <名前> --from <絵のフォルダ>。ページの中の「絵のセット」からも、絵を選べます。');
  }
  for (const note of result.notes) console.log(`注意: ${note}`);
  let failed = false;
  if (values.check) {
    const check = await noahLabCheck({ html: result.html, out: result.out });
    const last = check.results.map((item) => `${item.width}px: 札 ${item.steps[0].cards} 枚（絵 ${item.steps[0].base}・設計図 ${item.steps[0].plans}・図形 ${item.steps[0].shapes}）`).join('、');
    console.log(`確かめた結果: ${check.ok ? '問題なし' : `問題 ${check.bad.length} 件`}（${last}）。画面の写真: ${shown(check.shots)}`);
    for (const line of check.bad) console.log(`  ${line}`);
    failed = !check.ok;
  }
  if (values.open) console.log((await openInBrowser(result.html)) ? 'ブラウザで開きました。' : `ブラウザを開けませんでした。このファイルを、ブラウザで開いてください: ${result.html}`);
  if (failed) process.exitCode = 1;
}

if (process.argv[1] && resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  main().catch((error) => {
    console.error(error.code ? error.message : error);
    process.exitCode = 2;
  });
}
