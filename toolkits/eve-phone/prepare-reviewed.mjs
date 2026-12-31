// ローカルで新しく書いた合成例だけを扱う。権限や利用同意の判定を代行しない。
import { createHash } from 'node:crypto';
import { mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { pathToFileURL } from 'node:url';
import { phoneLines, phonePrompt, readPhoneLabels } from '../../lib/eve-phone.ts';

const digest = text => createHash('sha256').update(text).digest('hex');
const key = text => text.normalize('NFKC').toLowerCase().replace(/[\s\p{P}\p{Cf}]/gu, '');
const familyKey = text => key(text).replace(/\p{N}+/gu, '#');
const hasText = value => typeof value === 'string' && value.trim() && key(value) && !/<\||[\p{Cc}\p{Cf}]/u.test(value);
const slug = text => typeof text === 'string' && /^[a-z0-9][a-z0-9_-]{0,79}$/u.test(text);
const lines = rows => rows.map(row => JSON.stringify(row) + '\n').join('');
const read = path => JSON.parse(readFileSync(new URL(path, import.meta.url), 'utf8'));

function questions() {
  return [...read('./hand.json').map(row => row[1]),
    ...read('../../data/eve-design-trial/goals.json').goals.map(row => row.text)];
}

// 2つの学習先へ別々に出力。同じ題材の翻訳、数字だけを変えた例、共通の文を分割しない。
export function prepareReviewed(rows, heldOut) {
  if (!Array.isArray(heldOut) || !heldOut.length || !heldOut.every(t => typeof t === 'string' && key(t))) {
    throw Error('試験の依頼を1件ずつ指定してください。');
  }
  const owners = new Map(), ids = new Set(), seen = new Set();
  const data = { phone: { train: [], valid: [] }, rank: { train: [], valid: [] } };
  const audit = [];
  const reserve = (k, split, fail) => {
    const before = owners.get(k);
    if (before && before !== split) fail('試験との重複、または分割をまたぐ題材です。');
    owners.set(k, split);
  };
  const reserveText = (text, split, fail) => {
    for (const part of [text, ...phoneLines(text)]) {
      if (key(part)) reserve('text/' + familyKey(part), split, fail);
    }
  };
  for (const text of [...questions(), ...heldOut]) reserveText(text, 'exam');
  for (const [i, row] of rows.entries()) {
    const fail = reason => { throw Error(`入力 ${i + 1} 件目 — ${reason}`); };
    const { id, family, lang, request, split, task, why } = row ?? {};
    if (!slug(id) || ids.has(id) || !slug(family) || !['ja', 'zh', 'en'].includes(lang)
      || !['train', 'valid'].includes(split) || !['phone', 'rank'].includes(task)
      || row.origin !== 'original_synthetic' || row.reviewed !== true || !hasText(why)
      || !hasText(request) || request.length > 1200) fail('出所・確認・理由・ID・依頼・分割を確認してください。');
    ids.add(id);
    reserve('family/' + family, split, fail);
    reserveText(request, split, fail);
    const signature = task + '/' + key(request);
    if (seen.has(signature)) fail('同じ依頼が重複しています。');
    seen.add(signature);
    let disposition = 'include';
    if (task === 'phone') {
      const answer = JSON.stringify(row.labels);
      let labels;
      try { labels = readPhoneLabels(request, answer); } catch { fail('依頼の文と札が対応しません。'); }
      if (JSON.stringify(labels) !== answer) fail('重複した札です。');
      data.phone[split].push({ id, lang, request, prompt: phonePrompt(request), answer });
    } else {
      if (!['propose', 'ask', 'no_fit'].includes(row.action) || !Array.isArray(row.candidates)) fail('候補の判定がありません。');
      const pos = [], neg = [], cards = new Set();
      for (const item of row.candidates) {
        if (!hasText(item?.text) || !['match', 'mismatch', 'unknown', 'unavailable'].includes(item.verdict)
          || cards.has(key(item.text))) fail('候補に重複または未判定があります。');
        cards.add(key(item.text));
        if (item.verdict === 'match') pos.push(item.text);
        if (item.verdict === 'mismatch') neg.push(item.text);
      }
      if (row.action === 'no_fit' && pos.length) fail('該当なしの判定に正例があります。');
      if (row.action !== 'propose') disposition = row.action;
      else if (!pos.length || !neg.length) fail('明示的な正例と誤候補が必要です。');
      else {
        for (const text of [...pos, ...neg]) reserve('card/' + familyKey(text), split, fail);
        data.rank[split].push({ query: request, pos, neg });
      }
    }
    audit.push({ id, task, family, lang, split, disposition, sourceSha256: digest(JSON.stringify(row)) });
  }
  const files = {}, counts = {};
  for (const [task, parts] of Object.entries(data)) {
    if (!parts.train.length && !parts.valid.length) continue;
    if (!parts.train.length || !parts.valid.length) throw Error(task + ' の学習用と検証用が必要です。');
    for (const [part, items] of Object.entries(parts)) {
      const name = task + '/' + part + '.jsonl';
      files[name] = lines(items);
      counts[name] = items.length;
    }
  }
  if (!Object.keys(files).length) throw Error('学習に使える例がありません。');
  const manifest = { version: 1, counts, heldOutSha256: digest(JSON.stringify([...questions(), ...heldOut])),
    hashes: Object.fromEntries(Object.entries(files).map(([name, text]) => [name, digest(text)])), audit };
  return { files, manifest };
}

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
  const [input, exam, out] = process.argv.slice(2);
  if (process.argv.length !== 5) throw Error('prepare-reviewed.mjs <synthetic.jsonl> <held-out.json> <new-directory>');
  const rows = readFileSync(input, 'utf8').split(/\r?\n/u).filter(t => t.trim()).map((line, i) => {
    try { return JSON.parse(line); } catch { throw Error(`入力 ${i + 1} 件目のJSONを読めません。`); }
  });
  const result = prepareReviewed(rows, JSON.parse(readFileSync(exam, 'utf8')));
  mkdirSync(out, { mode: 0o700 }); // 既存の束への追記・上書きは禁止。
  for (const [name, body] of Object.entries(result.files)) {
    mkdirSync(join(out, name.split('/')[0]), { recursive: true });
    writeFileSync(join(out, name), body, { flag: 'wx', mode: 0o600 });
  }
  writeFileSync(join(out, 'manifest.json'), JSON.stringify(result.manifest, null, 2) + '\n', { flag: 'wx', mode: 0o600 });
  console.log(result.manifest.counts);
}
