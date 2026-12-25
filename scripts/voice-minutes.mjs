#!/usr/bin/env node
import { createHash, randomUUID } from 'node:crypto';
import { createReadStream, existsSync, readFileSync, renameSync, unlinkSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';
import { parseArgs } from 'node:util';

const firstNewDate = '2026-12-24';
const unknownText = '文字は手元に無い';
const destinations = ['timeline', 'ticket', 'hold', 'drop', 'private'];
const ticketPath = /^codex\/tasks\/[0-9]{2,}-[a-z0-9-]+\.md$/u;

export class MinutesError extends Error {}
function requireValue(ok, message) {
  if (!ok) throw new MinutesError(message);
}

function validDate(date) {
  if (typeof date !== 'string' || !/^\d{4}-\d{2}-\d{2}$/u.test(date)) return false;
  const value = new Date(date);
  return Number.isFinite(value.getTime()) && value.toISOString().slice(0, 10) === date;
}

const validTime = time => typeof time === 'string' && /^(?:[01]\d|2[0-3]):[0-5]\d$/u.test(time);
const safeLabel = (value, maximum) => typeof value === 'string' && value === value.trim() &&
  !!value && Array.from(value).length <= maximum &&
  !/[\p{Cc}\p{Cf}\p{Zl}\p{Zp}]|@|\p{Nd}{6,}|[a-z][a-z\d+.-]*:\/\/|\bwww\./iu.test(value.normalize('NFKC'));
const entryId = (date, time) => `${date}-${time === null ? 'unknown' : time.replace(':', '')}`;
const hasOnly = (value, keys) => !!value && typeof value === 'object' && !Array.isArray(value) &&
  Object.keys(value).every(key => keys.includes(key));

export function checkMinutes(entries, { timeline, ticketExists, allowEmpty = false }) {
  requireValue(Array.isArray(entries), '録音の控えの形式を確認してください。');
  const ids = new Set(), hashes = new Set();
  const areas = new Set(timeline.areas.map(area => typeof area === 'string' ? area : area.id));
  const points = new Set(timeline.points.map(point => point.id));

  for (const recording of entries) {
    requireValue(hasOnly(recording, ['id', 'date', 'time', 'sha256', 'why', 'topics']), '録音の欄を確認してください。');
    const { id, date, time, sha256, why, topics } = recording;
    requireValue(validDate(date) && (validTime(time) || (time === null && date < firstNewDate && sha256 === null)) &&
      id === entryId(date, time) && !ids.has(id), '録音の日付・時刻・番号を確認してください。');
    ids.add(id);
    if (sha256 === null) {
      requireValue(date < firstNewDate && why === unknownText, '指紋がない録音は対象日と理由を確認してください。');
    } else {
      requireValue(typeof sha256 === 'string' && /^[0-9a-f]{64}$/u.test(sha256) && !hashes.has(sha256) && why === undefined,
        '録音の指紋を確認してください。');
      hashes.add(sha256);
    }
    requireValue(Array.isArray(topics) && (allowEmpty || topics.length > 0), '話題を分類していない録音があります。');
    for (const [index, topic] of topics.entries()) {
      requireValue(hasOnly(topic, ['n', 'title', 'area', 'to', 'ref', 'why']) && topic.n === index + 1 && destinations.includes(topic.to),
        '話題の番号または行き先を確認してください。');
      const { title, area, to, ref = '', why: topicWhy = '' } = topic;
      if (to === 'private') {
        requireValue(title === '私的な話' && area === '' && ref === '' && topicWhy === '', '私的な話の欄を確認してください。');
        continue;
      }
      requireValue(safeLabel(title, 40) && areas.has(area), '公開する題または分野を確認してください。');
      if (to === 'timeline') {
        requireValue(points.has(ref) && topicWhy === '', '年表の参照先を確認してください。');
      } else if (to === 'ticket') {
        requireValue(typeof ref === 'string' && ticketPath.test(ref) && ticketExists(ref) && topicWhy === '', '作業票の参照先を確認してください。');
      } else {
        requireValue(ref === '' && safeLabel(topicWhy, 80), '保留・除外の理由を確認してください。');
      }
    }
  }
  return entries;
}

const readJson = file => JSON.parse(readFileSync(file, 'utf8'));

function save(file, entries) {
  const temporary = `${file}.${randomUUID()}.tmp`;
  try {
    writeFileSync(temporary, JSON.stringify(entries, null, 2) + '\n', { flag: 'wx', mode: 0o644 });
    renameSync(temporary, file);
  } finally {
    if (existsSync(temporary)) unlinkSync(temporary);
  }
}

export async function minutesCommand(args, root) {
  const [command, ...rest] = args;
  const options = command === 'add' ? { file: { type: 'string' }, date: { type: 'string' }, time: { type: 'string' } } :
    command === 'topic' ? { id: { type: 'string' }, title: { type: 'string' }, area: { type: 'string' }, to: { type: 'string' }, ref: { type: 'string' }, why: { type: 'string' } } : {};
  const { values } = parseArgs({ args: rest, options });
  const file = join(root, 'data/voice-minutes.json');
  const timeline = readJson(join(root, 'data/spec-timeline.json'));
  const ticketExists = ref => existsSync(join(root, ref));
  const check = (entries, allowEmpty = false) => checkMinutes(entries, { timeline, ticketExists, allowEmpty });
  if (command === 'check') return `録音の控え ${check(readJson(file)).length} 本を検査しました。`;
  if (command === 'open') {
    return check(readJson(file)).slice().sort((a, b) => b.id.localeCompare(a.id))
      .flatMap(recording => recording.topics.filter(topic => topic.to === 'hold')
        .map(topic => `${recording.id} ${topic.title}｜${topic.why}`)).join('\n') || '保留の話題はありません。';
  }
  requireValue(command === 'add' || command === 'topic', '命令は add・topic・check・open のいずれかです。');
  let sha256;
  if (command === 'add') {
    requireValue(values.file && validDate(values.date) && validTime(values.time), '録音のファイル・日付・時刻を確認してください。');
    const digest = createHash('sha256');
    for await (const chunk of createReadStream(values.file)) digest.update(chunk);
    sha256 = digest.digest('hex');
  }
  const lock = `${file}.lock`;
  writeFileSync(lock, '', { flag: 'wx', mode: 0o600 });
  try {
    const entries = check(readJson(file), true);
    if (command === 'add') {
      if (entries.some(recording => recording.sha256 === sha256)) return '同じ指紋の録音は追加済みです。';
      entries.push({ id: entryId(values.date, values.time), date: values.date, time: values.time, sha256, topics: [] });
    } else {
      const recording = entries.find(row => row.id === values.id);
      requireValue(recording, '録音の番号を確認してください。');
      const { title = '', area = '', to, ref = '', why = '' } = values;
      recording.topics.push({ n: recording.topics.length + 1, title: to === 'private' && !title ? '私的な話' : title, area, to, ref, why });
    }
    save(file, check(entries, true));
    return command === 'add' ? '録音の指紋を追加しました。' : '話題の行き先を追加しました。';
  } finally {
    unlinkSync(lock);
  }
}

if (import.meta.url === pathToFileURL(process.argv[1] ?? '').href) {
  try {
    console.log(await minutesCommand(process.argv.slice(2), fileURLToPath(new URL('..', import.meta.url))));
  } catch (error) {
    console.error(error instanceof MinutesError ? error.message : '控えを更新・検査できませんでした。ファイルや引数を確認してください。');
    process.exitCode = 1;
  }
}
