#!/usr/bin/env node
import { createHash, randomBytes, randomUUID } from 'node:crypto';
import { closeSync, fsyncSync, mkdirSync, openSync, readFileSync, renameSync, unlinkSync, writeFileSync } from 'node:fs';
import { homedir } from 'node:os';
import { join } from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';
import { parseArgs } from 'node:util';

const day = /^\d{4}-\d{2}-\d{2}$/u;
const hash = /^[a-f0-9]{64}$/u;
const uuid = /^[a-f0-9]{8}(?:-[a-f0-9]{4}){3}-[a-f0-9]{12}$/u;
const kinds = ['yes-no', 'number'];
const outcomes = ['hit', 'miss', 'void'];
const checksum = value => createHash('sha256').update(value).digest('hex');
const commitment = (nonce, text) => createHash('sha256').update(Buffer.from(nonce, 'hex')).update('\n').update(text).digest('hex');

function validDay(value) {
  if (typeof value !== 'string' || !day.test(value)) return false;
  const date = new Date(value);
  return Number.isFinite(date.getTime()) && date.toISOString().slice(0, 10) === value;
}

function safeText(text, allowEmpty = false) {
  return typeof text === 'string' && (allowEmpty || text.length > 0) && text.length <= 500 &&
    text === text.trim().normalize('NFC') && !/[\p{Cc}\p{Cf}\p{Zl}\p{Zp}]/u.test(text) &&
    !/[@＠]|\p{Nd}{6,}|\b(?:https?|ftp|file|data|mailto):|\b[a-z][a-z\d+.-]*:\/\/|\b(?:[a-z\d-]+\.)+[a-z]{2,}\b/iu.test(text.normalize('NFKC'));
}

function ensure(ok, message) {
  if (!ok) throw new Error(message);
}

function atomicWrite(destination, data, mode) {
  const temporary = `${destination}.${randomUUID()}.tmp`;
  const file = openSync(temporary, 'wx', mode);
  try {
    try {
      writeFileSync(file, JSON.stringify(data, null, 2) + '\n');
      fsyncSync(file);
    } finally {
      closeSync(file);
    }
    renameSync(temporary, destination);
  } catch (error) {
    unlinkSync(temporary);
    throw error;
  }
}

function withLock(path, operation) {
  const lock = `${path}.lock`;
  const file = openSync(lock, 'wx', 0o600);
  try {
    return operation();
  } finally {
    closeSync(file);
    unlinkSync(lock);
  }
}

function chainEntry(entry, prev) {
  const body = { ...entry, prev };
  return { ...body, fingerprint: checksum(JSON.stringify(body)) };
}

function checkLedger(entries) {
  ensure(Array.isArray(entries), '台帳の形式が違います。');
  let prev = null;
  const sealed = new Map();
  const opened = new Set();
  for (const entry of entries) {
    ensure(entry && uuid.test(entry.id) && entry.prev === prev, '台帳の鎖がつながっていません。');
    let expected;
    if (entry.type === 'seal') {
      const { id, due, kind, commitment: proof } = entry;
      ensure(!sealed.has(id) && validDay(due) && kinds.includes(kind) && hash.test(proof), '封の行が正しくありません。');
      expected = chainEntry({ type: 'seal', id, due, kind, commitment: proof }, prev);
      sealed.set(id, expected);
    } else {
      const { id, date, outcome, note, text, nonce } = entry;
      const original = sealed.get(id);
      ensure(entry.type === 'open' && original && !opened.has(id) && validDay(date) && date > original.due &&
        outcomes.includes(outcome) && safeText(note, true) && safeText(text) && hash.test(nonce) &&
        commitment(nonce, text) === original.commitment, '開封の行が正しくありません。');
      expected = chainEntry({ type: 'open', id, date, outcome, note, text, nonce }, prev);
      opened.add(id);
    }
    ensure(Object.keys(entry).length === Object.keys(expected).length &&
      Object.entries(expected).every(([key, value]) => Object.hasOwn(entry, key) && entry[key] === value), '台帳の行の指紋が一致しません。');
    prev = expected.fingerprint;
  }
  return { sealed, opened, prev };
}

export async function forecastCommand(args, { ledger, vault, today, input }) {
  const [command, ...rest] = args;
  const options = command === 'seal' ? { due: { type: 'string' }, kind: { type: 'string' } }
    : command === 'open' ? { id: { type: 'string' }, outcome: { type: 'string' }, note: { type: 'string' } } : {};
  const { values } = parseArgs({ args: rest, options });
  ensure(validDay(today), '日付を確認してください。');
  const read = () => JSON.parse(readFileSync(ledger, 'utf8'));
  if (command === 'check') {
    const entries = read();
    checkLedger(entries);
    return `台帳の検査に合格（${entries.length}行）`;
  }
  if (command === 'report') {
    const entries = read();
    const { sealed, opened } = checkLedger(entries);
    const overdue = [...sealed.values()].filter(entry => entry.due < today && !opened.has(entry.id));
    const report = [
      `開けた数 ${opened.size}、当たり ${entries.filter(entry => entry.outcome === 'hit').length}、外れ ${entries.filter(entry => entry.outcome === 'miss').length}、無効 ${entries.filter(entry => entry.outcome === 'void').length}`,
      `期日を過ぎて開けていない数 ${overdue.length}`,
    ];
    for (const entry of overdue) {
      if (Date.parse(today) - Date.parse(entry.due) >= 14 * 86400000) report.push(`開けていない ${entry.id}（期日 ${entry.due}）`);
    }
    return report.join('\n');
  }
  ensure(command === 'seal' || command === 'open', '命令は seal・open・report・check のいずれかです。');
  let text;
  if (command === 'seal') text = (await input()).trim().normalize('NFC');
  return withLock(ledger, () => {
    const entries = read();
    const { sealed, opened, prev } = checkLedger(entries);
    if (command === 'seal') {
      ensure(validDay(values.due) && values.due >= today && kinds.includes(values.kind), '期日と予測の種類を確認してください。');
      ensure(safeText(text), '入力は個人情報を含まない短い1文にしてください。');
      const id = randomUUID(), nonce = randomBytes(32).toString('hex');
      const proof = commitment(nonce, text);
      mkdirSync(vault, { recursive: true, mode: 0o700 });
      const privateFile = join(vault, `${id}.json`);
      atomicWrite(privateFile, { text, nonce }, 0o600);
      try {
        entries.push(chainEntry({ type: 'seal', id, due: values.due, kind: values.kind, commitment: proof }, prev));
        atomicWrite(ledger, entries, 0o644);
      } catch (error) {
        unlinkSync(privateFile);
        throw error;
      }
      return `${id} ${proof}`;
    }
    const { id, outcome } = values;
    const message = '未開封のID、期日、結果、注記を確認してください。';
    if (typeof id !== 'string' || typeof outcome !== 'string') throw new Error(message);
    const original = sealed.get(id);
    const note = (values.note ?? '').trim().normalize('NFC');
    ensure(original && !opened.has(id) && today > original.due && outcomes.includes(outcome) && safeText(note, true), message);
    const secret = JSON.parse(readFileSync(join(vault, `${id}.json`), 'utf8'));
    ensure(safeText(secret.text) && hash.test(secret.nonce) && commitment(secret.nonce, secret.text) === original.commitment, '手元の予測と封の指紋が一致しません。');
    entries.push(chainEntry({ type: 'open', id, date: today, outcome, note, text: secret.text, nonce: secret.nonce }, prev));
    atomicWrite(ledger, entries, 0o644);
    return `開封 ${id} ${outcome}`;
  });
}

async function readSentence() {
  const chunks = [];
  let bytes = 0;
  for await (const chunk of process.stdin) {
    bytes += chunk.length;
    ensure(bytes <= 2048, '入力が長すぎます。');
    chunks.push(chunk);
  }
  return new TextDecoder('utf-8', { fatal: true }).decode(Buffer.concat(chunks));
}

if (import.meta.url === pathToFileURL(process.argv[1] ?? '').href) {
  try {
    const today = new Intl.DateTimeFormat('sv-SE', { timeZone: 'Asia/Tokyo' }).format(new Date());
    const ledger = fileURLToPath(new URL('../data/sealed-forecasts.json', import.meta.url));
    const vault = join(homedir(), '.avokado', 'forecasts');
    console.log(await forecastCommand(process.argv.slice(2), { ledger, vault, today, input: readSentence }));
  } catch (error) {
    const message = error instanceof Error ? error.message : '';
    const safe = /^[ぁ-んァ-ヶ一-龯]/u.test(message);
    console.error(safe ? message : '操作できませんでした。台帳、手元の控え、引数を確認してください。');
    process.exitCode = 1;
  }
}
