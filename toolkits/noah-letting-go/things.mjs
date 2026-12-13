/**
 * Things in the room, from a photo (codex/tasks/277 H, philosophy 9 章).
 * The main work of this agent is the files on the PC; this part stays small.
 *
 * A photo shows what a thing is, not what it means to the person. So the
 * model reads only "what is it", "can it be had again" (q4) and "is it a
 * duty" (q5) from the photo, then asks the person one question. Medicine,
 * papers, money or valuables, other people's things and dangerous things
 * are 守る at once. The agent cannot move things in a room: the result is a
 * note ("手放す物のメモ"); the person lets go of the thing.
 *
 * The photo is seen only by the model on this PC. The big photo is never
 * saved; a 240 px picture is kept with the note (owner-only).
 */
import { execFile } from 'node:child_process';
import { randomUUID } from 'node:crypto';
import { chmod, mkdir, readFile, rm, writeFile } from 'node:fs/promises';
import { join } from 'node:path';
import { promisify } from 'node:util';
import { CATEGORIES, QUESTIONS, classify, cutText, hexToLetters, normaliseAnswers, normaliseProfile, questionFor, reasonFor, shortText } from './record.mjs';
import { SYSTEM_PROMPT, parseReply, profileText } from './model.mjs';
import { ensureState, loadProfile, readLines, stateDirectory, tmpDirectory, writePrivate } from './state.mjs';

const run = promisify(execFile);
export const THING_ID_PATTERN = /^thing-[a-p]{20}$/;
export const THUMB_SIZE = 240;

/** The file prompt, said for a photo of a thing in the room, with two more rules. */
export const THING_PROMPT = `${SYSTEM_PROMPT.replace('本人のパソコンにある 1 つのファイルについて', '本人の部屋にある 1 つの物の写真について').replace('画像が付いている時は、そのファイルの 1 ページ目か、その画像そのものです。画像と「中身」の両方を見て答えます。', '画像は、部屋の物の写真です。写っている物だけを見て答えます。')}
- 写真に写っていない事（いつ買ったか、誰の物か）を推測で書かない。
- 値段を見積もらない。`;

const LOOK_SCHEMA = Object.freeze({
  type: 'object',
  properties: {
    what: { type: 'string' },
    seen: { type: 'string' },
    q4: { type: 'string', enum: ['yes', 'no', 'unknown'] },
    q5: { type: 'string', enum: ['yes', 'no', 'unknown'] },
    ask: { type: 'string' },
  },
  required: ['what', 'seen', 'q4', 'q5', 'ask'],
});
const ANSWER_SCHEMA = Object.freeze({
  type: 'object',
  properties: {
    q1: { type: 'string', enum: ['yes', 'no', 'unknown'] },
    q2: { type: 'string', enum: ['lived', 'not-taken', 'neither', 'unknown'] },
    q3: { type: 'string', enum: ['yes', 'no', 'unknown'] },
    q5: { type: 'string', enum: ['yes', 'no', 'unknown'] },
    q8: { type: 'string', enum: ['keep', 'discard', 'unknown'] },
  },
  required: ['q1', 'q2', 'q3', 'q5', 'q8'],
});

const LOOK_TEXT = `この写真の物について、次を書いてください。
- what: これは何かを、名詞で終わる 40 字までの日本語で。
- seen: そう読んだ手がかり（写っている物）を 40 字まで。
- q4: ${QUESTIONS.q4} → "yes" | "no" | "unknown"
- q5: ${QUESTIONS.q5} → "yes" | "no" | "unknown"。薬・書類・お金や貴重品・他の人の物・危ない物（刃物・電池・薬品）に見える時は "yes"。
- ask: この物と本人の関係を知るために、本人に聞く日本語の 1 文（60 字まで。例:「最後に使ったのはいつですか」「誰かにもらった物ですか」）。`;

function thingsFile(dir) {
  return join(dir, 'things.jsonl');
}

async function readThings(dir) {
  return (await readLines(thingsFile(dir))).filter((row) => row && THING_ID_PATTERN.test(row.thingId));
}

async function saveThings(dir, rows) {
  await ensureState(dir);
  await writePrivate(thingsFile(dir), rows.map((row) => JSON.stringify(row)).join('\n') + (rows.length ? '\n' : ''));
}

/**
 * A 240 px picture of the photo, made on this machine: `sips` on a Mac,
 * ImageMagick `convert` where it exists. Returns a Buffer or null.
 */
export async function makeThumb(imageBase64, { dir, platform = process.platform, exec = run } = {}) {
  const work = join(tmpDirectory(dir), randomUUID());
  try {
    await mkdir(work, { recursive: true, mode: 0o700 });
    const source = join(work, 'photo.jpg');
    const target = join(work, 'thumb.jpg');
    await writeFile(source, Buffer.from(imageBase64, 'base64'), { mode: 0o600 });
    if (platform === 'darwin') await exec('/usr/bin/sips', ['-s', 'format', 'jpeg', '-s', 'formatOptions', '70', '-Z', String(THUMB_SIZE), source, '--out', target], { timeout: 20_000 });
    else await exec('convert', [source, '-resize', `${THUMB_SIZE}x${THUMB_SIZE}`, '-quality', '70', target], { timeout: 20_000 });
    return await readFile(target);
  } catch {
    return null;
  } finally {
    // Only this agent's own work folder is removed (the big photo is never kept).
    await rm(work, { recursive: true, force: true }).catch(() => {});
  }
}

/** The room things: look at a photo, take the person's answer, keep the note. */
export function createThings({ dir = stateDirectory(), platform = process.platform, exec, now = () => new Date() } = {}) {
  const pending = new Map();

  async function keep(row, thumb) {
    const rows = await readThings(dir);
    await saveThings(dir, [...rows, row]);
    if (thumb) {
      await ensureState(dir, 'things');
      const path = join(dir, 'things', `${row.thingId}.jpg`);
      await writeFile(path, thumb, { mode: 0o600 });
      await chmod(path, 0o600).catch(() => {});
    }
    return row;
  }

  async function look({ imageBase64, note, client }) {
    if (!client?.vision) return { status: 'needs-vision-model', writes: 'none', message: '写真を見るには、画像を読める判定の AI が要ります。' };
    if (typeof imageBase64 !== 'string' || !imageBase64 || !/^[A-Za-z0-9+/]+=*$/.test(imageBase64)) return { status: 'image-invalid', writes: 'none', message: '写真を読めませんでした。' };
    const card = await loadProfile({ dir });
    const extra = cutText(typeof note === 'string' ? note : '', 80);
    const messages = [
      { role: 'system', content: THING_PROMPT },
      { role: 'user', content: `今のわたし:\n${profileText(card)}\n\n${LOOK_TEXT}${extra ? `\n本人のメモ: ${extra}` : ''}` },
    ];
    let raw;
    try {
      raw = JSON.parse((await client.ask(messages, { schema: LOOK_SCHEMA, images: [imageBase64] })).match(/\{[\s\S]*\}/)?.[0] ?? 'null');
    } catch {
      raw = null;
    }
    if (!raw || typeof raw !== 'object') return { status: 'model-failed', writes: 'none', message: '判定の AI が答えを返しませんでした。もう一度撮ってください。' };
    const first = normaliseAnswers({ q4: raw.q4, q5: raw.q5 });
    const what = cutText(raw.what, 40) || '写真の物';
    const seen = cutText(raw.seen, 40);
    const ask = shortText(typeof raw.ask === 'string' ? raw.ask : '', 80) || 'この物を最後に使ったのはいつですか。';
    const thingId = `thing-${hexToLetters(randomUUID().replace(/-/g, '')).slice(0, 20)}`;
    const thumb = await makeThumb(imageBase64, { dir, platform, ...(exec ? { exec } : {}) });
    if (first.q5 === 'yes') {
      const row = { thingId, at: now().toISOString(), what, category: CATEGORIES.protect, basis: 'model-obligation', reason: '', answer: '', done: null };
      row.reason = reasonFor(row);
      await keep(row, thumb);
      return { status: 'protected', writes: 'note', thingId, what, category: row.category, reason: row.reason };
    }
    pending.set(thingId, { what, seen, q4: first.q4, thumb });
    return { status: 'asked', writes: 'none', thingId, what, ask };
  }

  async function answer({ thingId, answer: words, client }) {
    const asked = pending.get(thingId);
    if (!asked) return { status: 'unknown-thing', writes: 'none', message: 'その写真は見つかりません。もう一度撮ってください。' };
    if (!client) return { status: 'needs-vision-model', writes: 'none', message: '判定の AI が要ります。' };
    const said = cutText(typeof words === 'string' ? words : '', 200);
    const card = normaliseProfile(await loadProfile({ dir }));
    const messages = [
      { role: 'system', content: THING_PROMPT },
      {
        role: 'user',
        content: `今のわたし:\n${profileText(card)}\n\n部屋の物:\nこれは何か: ${asked.what}\n写っていた手がかり: ${asked.seen || '（なし）'}\n本人の答え: ${said || '（答えなし）'}\n\n問い q1・q2・q3・q5・q8 に、決まった値だけで答えてください。本人の答えから、他の人の物・借りた物・預かり物と分かる時は、q5 を "yes" にします。`,
      },
    ];
    let answers = null;
    for (let attempt = 0; attempt < 2 && !answers; attempt++) {
      try {
        answers = parseReply(await client.ask(messages, { schema: ANSWER_SCHEMA }))?.answers ?? null;
      } catch {
        answers = null;
      }
    }
    if (!answers) return { status: 'model-failed', writes: 'none', message: '判定の AI が答えを返しませんでした。もう一度答えてください。' };
    // The person's answer can show it is someone else's (borrowed, kept for someone): then it is 守る (277 J-2).
    const full = { ...answers, q4: asked.q4, q5: answers.q5, q6: 'unknown', what: asked.what };
    const split = classify({ answers: full, readable: true });
    const row = { thingId, at: now().toISOString(), what: asked.what, category: split.category, basis: split.basis, reason: '', answer: said, done: null };
    row.reason = reasonFor(row);
    pending.delete(thingId);
    await keep(row, asked.thumb);
    if (row.category === CATEGORIES.protect) return { status: 'protected', writes: 'note', thingId, what: row.what, category: row.category, reason: row.reason };
    return { status: 'judged', writes: 'note', thingId, what: row.what, category: row.category, reason: row.reason, question: row.category === CATEGORIES.unsure ? questionFor({ basis: row.basis, answers: full }) : '' };
  }

  async function update(thingId, change) {
    const rows = await readThings(dir);
    const index = rows.findIndex((row) => row.thingId === thingId);
    if (index < 0) return null;
    const row = { ...rows[index], ...change(rows[index]) };
    row.reason = reasonFor(row);
    rows[index] = row;
    await saveThings(dir, rows);
    return row;
  }

  async function decide({ thingId, decision }) {
    const rows = await readThings(dir);
    const found = rows.find((row) => row.thingId === thingId);
    if (!found) return { status: 'unknown-thing', writes: 'none', message: 'そのメモは見つかりません。' };
    if (found.category === CATEGORIES.protect) return { status: 'protected', writes: 'none', message: '薬・書類・貴重品・他の人の物などは、守る物として残します。' };
    if (decision === 'later') return { status: 'later', writes: 'none', message: 'まだ決めずに置いておきます。', thing: found };
    const row = await update(thingId, () => (decision === 'keep' ? { category: CATEGORIES.keep, basis: 'person-keep' } : { category: CATEGORIES.letGo, basis: 'person-let-go' }));
    return { status: 'decided', writes: 'note', thing: row, message: `「${row.what}」を「${decision === 'keep' ? '残す' : '手放す'}」にしました。` };
  }

  async function done({ thingId, done: mark }) {
    const row = await update(thingId, () => ({ done: mark === 'let-go' ? 'let-go' : 'kept' }));
    if (!row) return { status: 'unknown-thing', writes: 'none', message: 'そのメモは見つかりません。' };
    return { status: 'marked', writes: 'note', thing: row, message: mark === 'let-go' ? `「${row.what}」を手放しました。役目を終えた物を、送ります。` : `「${row.what}」は、やめて残しました。` };
  }

  /** The notes, newest first (100 at most), with the small pictures while the reply stays small. */
  async function list({ maxThumbBytes = 350_000 } = {}) {
    const rows = (await readThings(dir)).reverse().slice(0, 100);
    let bytes = 0;
    const things = [];
    for (const row of rows) {
      let thumbBase64 = null;
      try {
        const data = (await readFile(join(dir, 'things', `${row.thingId}.jpg`))).toString('base64');
        if (bytes + data.length <= maxThumbBytes) {
          thumbBase64 = data;
          bytes += data.length;
        }
      } catch {
        thumbBase64 = null;
      }
      things.push({ ...row, thumbBase64 });
    }
    return { status: 'listed', writes: 'none', message: `手放す物のメモは ${things.length} 件です。`, things };
  }

  return { look, answer, decide, done, list, pending };
}
