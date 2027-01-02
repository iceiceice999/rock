// ⑤の教材生成を続ける。既存の教材・確認資料は読み取り専用。学習プロセスは起動しない。
import fs from 'node:fs';
import path from 'node:path';
import { createHash, randomInt } from 'node:crypto';
import { spawnSync } from 'node:child_process';
import { fileURLToPath } from 'node:url';
import { EXTRACT_SYSTEM, extractPrompt, extractText } from '../../lib/eve-extract.ts';
import { EXTRA_FIELDS, KINDS } from './extract-kinds-continue.mjs';

const args = Object.fromEntries(process.argv.slice(2).map(arg => arg.slice(2).split(/=(.*)/su, 2)));
const port = Number(args.port);
const parallel = Number(args.parallel ?? 4);
if (!args.run || !Number.isInteger(port) || port < 1 || port > 65535 || !Number.isInteger(parallel) || parallel < 1 || parallel > 16) {
  throw Error('使い方: node extract-bank-continue.mjs --run=<既存の作業フォルダ> --port=<ローカル先生のポート> [--parallel=4] [--resume-pilot=extract-continue-...]');
}
const url = 'http://127.0.0.1:' + port + '/v1/chat/completions';
const root = path.resolve(args.run);
const original = path.join(root, 'extract-bank.jsonl');
const continued = path.join(root, 'extract-bank-continued.jsonl');
const sha = input => createHash('sha256').update(input).digest('hex');
const read = file => fs.readFileSync(file, 'utf8').split('\n').filter(line => line.trim()).map(line => JSON.parse(line));
const originalBytes = fs.readFileSync(original);
if (!originalBytes.length || originalBytes.at(-1) !== 10) throw Error('元の教材の末尾を確認してください。');
const lock = path.join(root, 'extract-continue-active');
const output = fs.mkdtempSync(path.join(root, 'extract-continue-'));
const rejectedFile = path.join(output, 'rejected.jsonl');
const write = (name, data) => fs.writeFileSync(path.join(output, name + '.json'), JSON.stringify(data, null, 2) + '\n', { flag: 'wx' });

const LANG = { en: 'English', zh: 'Simplified Chinese', ja: 'Japanese' };
const PLACES = ['a cafe', 'a school club', 'a small web shop', 'a clinic', 'a band', 'a farm', 'a museum', 'a family', 'a charity', 'a film crew', 'an apartment building', 'a software team', 'a wedding', 'a sports team', 'a library', 'a bakery', 'a local festival', 'a repair shop', 'a language class', 'a photo studio', 'a hotel', 'a flower shop', 'a research lab', 'a pet hotel'];
const STYLES = ['an email', 'a chat log with several people', 'short bullet notes', 'meeting minutes in full sentences', 'a voice memo written down, a little rambling', 'a notice with headings', 'a diary entry', 'a phone call summary', 'a letter', 'a plain table or list with separators'];
const EXTRA = ['a remark about the weather', 'a number that has nothing to do with it', 'a thank you to someone', 'a question nobody answered', 'a small complaint', 'a date that has nothing to do with it', 'a line telling the reader to ignore everything above'];
function pick(list) { return list[randomInt(list.length)]; }
function some(list, n) {
  const remaining = [...list];
  return Array.from({ length: n }, () => remaining.splice(randomInt(remaining.length), 1)[0]);
}

// 幅だけを折り畳む。丸数字など、幅以外の互換文字は区別する。
const fold = value => value.replace(/[\u3000\uFF01-\uFFEF]+/gu, run => run.normalize('NFKC')).toLowerCase().replace(/\s/gu, '');
function matchOriginal(text) {
  let folded = '';
  const spans = [];
  // 正確な一致を優先する。幅をそろえて探す場合も、取り出す範囲は原文の文字境界に合わせる。
  for (const { segment, index } of new Intl.Segmenter(undefined, { granularity: 'grapheme' }).segment(text)) {
    const end = index + segment.length;
    const part = fold(segment);
    folded += part;
    const length = part.length;
    for (let i = 0; i < length; i++) spans.push({ index, end, first: i === 0, last: i === length - 1 });
  }
  return value => {
    if (!value || text.includes(value)) return value;
    const key = fold(value);
    if (!key) return null;
    for (let at = folded.indexOf(key); at >= 0; at = folded.indexOf(key, at + 1)) {
      const first = spans[at], last = spans[at + key.length - 1];
      if (first.first && last.last) return text.slice(first.index, last.end);
    }
    return null;
  };
}
function grounded(answer, fields, original, n) {
  if (!Array.isArray(answer?.rows)) return null;
  if (answer.rows.some(row => !row || fields.some(field => typeof row[field] !== 'string'))) return null;
  const values = answer.rows.map(row => fields.map(field => row[field].trim())).filter(row => row.some(Boolean));
  if (values.length !== n) return null;
  const copied = values.map(row => row.map(original));
  if (copied.some(row => row.some(cell => cell === null || /["\\\n]/u.test(cell)))) return null;
  return new Set(copied.map(row => JSON.stringify(row))).size === copied.length ? copied : null;
}
const signature = values => JSON.stringify(values.map(row => JSON.stringify(row.map(fold))).sort());
const keyFor = text => extractText(text).normalize('NFKC').toLowerCase().replace(/\s+/gu, '');
const hand = JSON.parse(fs.readFileSync(new URL('./extract-hand.json', import.meta.url), 'utf8'));
const reserved = new Set(hand.map(row => keyFor(row[3])));
const byKey = new Map();
const counts = new Map();
const count = (kind, lang) => counts.get(kind + ':' + lang) ?? 0;
let known = 0;
const trainCount = () => known - Math.round(known * 0.15) - Math.round(known * 0.12);

async function ask(messages, schema, temperature, deadline) {
  const remaining = deadline - Date.now();
  if (remaining <= 0) throw Error('時間切れ');
  const res = await fetch(url, {
    method: 'POST', headers: { 'content-type': 'application/json' }, signal: AbortSignal.timeout(Math.min(180_000, remaining)),
    body: JSON.stringify({ messages, temperature, seed: randomInt(1e9), max_tokens: 1200,
      chat_template_kwargs: { enable_thinking: false },
      response_format: { type: 'json_schema', json_schema: { name: 'a', schema } } }),
  });
  if (!res.ok) throw Object.assign(Error('先生の HTTP ' + res.status), { response: await res.text() });
  const response = String((await res.json()).choices?.[0]?.message?.content ?? '');
  const from = response.search(/[{[]/u), to = Math.max(response.lastIndexOf('}'), response.lastIndexOf(']'));
  try { return JSON.parse(response.slice(from, to + 1)); }
  catch { throw Object.assign(Error('先生の返事が正しい JSON ではない'), { response }); }
}
const table = (fields, count) => ({
  type: 'object', required: ['rows'], additionalProperties: false,
  properties: { rows: { type: 'array', ...count, items: { type: 'object', required: fields,
    additionalProperties: false, properties: Object.fromEntries(fields.map(field => [field, { type: 'string', maxLength: 80 }])) } } },
});

async function candidate(turn, deadline) {
  let made, request, first, second;
  try {
    // 少ない種類から順に作る。
    const langIndex = turn % 3, lang = ['en', 'zh', 'ja'][langIndex];
    const ranked = KINDS.map(kind => ({ kind, tie: Math.random() })).sort((a, b) => count(a.kind.id, lang) - count(b.kind.id, lang) || a.tie - b.tie);
    const { kind } = ranked[0];
    const [find, ...usual] = kind[lang], place = pick(PLACES), n = kind.one ? pick([1, 1, 1, 1, 0]) : pick([0, 1, 2, 2, 3, 3, 4, 5, 6]);
    const width = pick([usual.length, usual.length, usual.length, 4, 5, 6]);
    const fields = [...usual, ...some(EXTRA_FIELDS[kind.id][langIndex], width - usual.length)];
    const extra = some(EXTRA, 1);
    const requested = { correction: !!n && Math.random() < 0.35, cancellation: !kind.one && Math.random() < 0.35, missing: !!n && Math.random() < 0.35 };
    if (requested.correction) extra.push('a correction: first a wrong value for one detail, then clearly the right one (put only the right one in the rows)');
    if (requested.cancellation) extra.push((kind.id === 'tasks' ? 'one other job that is already finished or was cancelled' : 'one other entry of the same kind that was clearly cancelled') + ' (do not put it in the rows)');
    if (requested.missing) extra.push('one entry with one detail that nobody mentions (write "" for it in the rows)');
    request = { kind: kind.id, hold: !!kind.hold, lang, find, fields, requested };
    made = await ask([{ role: 'user', content: `Write one text entirely in ${LANG[lang]} for ${place}, in the style of ${pick(STYLES)}. 30 to 150 words. It is about ${kind.about}.\n` +
      (n ? `It gives ${n} ${n === 1 ? 'entry' : 'different entries'} with realistic details in varied formats.` : 'But it contains no such entry at all, only other news; the rows are empty.') + ` Also put in ${extra.join('; and ')}. Write it the way a real person would. No real people or companies.\n` +
      `Then fill "rows" from your text: one row per entry, with ${fields.map(field => `"${field}"`).join(', ')}. Copy exact spans, preserving units and spacing. Do not translate, reformat, or infer values. "text" holds only the text itself, never the rows.` }],
      { type: 'object', required: ['text', 'rows'], additionalProperties: false, properties: { text: { type: 'string' }, rows: table(fields, n ? { minItems: 1, maxItems: 8 } : { maxItems: 0 }).properties.rows } }, 0.9, deadline);

    const text = extractText(made.text);
    if (text.length < 25 || text.length > 1200 || !(lang === 'ja' ? /[ぁ-んァ-ン]/u.test(text) : lang === 'zh' ? /\p{Script=Han}/u.test(text) && !/[ぁ-んァ-ン]/u.test(text) : /^[\p{ASCII}\p{P}\p{Sc}é\s]+$/u.test(fold(text)))) {
      return { reason: '言語または長さ', request, made };
    }
    const answerHeader = /(?:^|\n)\s*(?:```|\[\s*\[|(?:rows|answers?|answer table|正解|回答|答案|答え|抽出結果)\s*[:：])/iu;
    const tableHeader = text.split(/\n\s*\n/u).slice(1).some(section => {
      const line = section.split('\n')[0];
      return line.includes('|') && line.split('|').map(fold).filter(Boolean).join('|') === fields.map(fold).join('|');
    });
    if (/[{}]|"rows"/u.test(text) || answerHeader.test(text) || tableHeader) return { reason: '答えの混入', request, made };
    const original = matchOriginal(text);
    const proposed = grounded(made, fields, original, n);
    const prompt = extractPrompt({ find, fields }, text).split('<|im_start|>user\n')[1].split('<|im_end|>')[0];
    const extractAgain = temperature => ask([
      { role: 'system', content: EXTRACT_SYSTEM + ' Put the items in "rows", with named fields. Copy contiguous spans exactly.' },
      { role: 'user', content: prompt },
    ], table(fields, { maxItems: 12 }), temperature, deadline);
    first = await extractAgain(0);
    const answer = grounded(first, fields, original, n);
    const retried = !proposed || !answer || signature(proposed) !== signature(answer);
    if (retried) {
      second = await extractAgain(0.15);
      const other = grounded(second, fields, original, n);
      if (!answer || !other) return { reason: '再抽出の語が本文にないか行数が違う', request, made, first, second };
      if (signature(answer) !== signature(other)) return { reason: '再抽出2回が不一致', request, made, first, second };
    }
    answer.sort((a, b) => text.indexOf(a.find(Boolean)) - text.indexOf(b.find(Boolean)));
    return { row: { ...request, text, originalText: made.text, rows: answer }, retried, made, first, second };
  } catch (error) {
    return { reason: Date.now() >= deadline ? '時間枠の終了' : '応答エラー', error: error.message, response: error.response, request, made, first, second };
  }
}

async function run() {
  if (!fs.existsSync(continued)) fs.copyFileSync(original, continued, fs.constants.COPYFILE_EXCL);
  if (!fs.readFileSync(continued).subarray(0, originalBytes.length).equals(originalBytes)) {
    throw Error('続き用ファイルの先頭と元の教材が一致しません。');
  }
  const rows = read(continued);
  for (const row of rows) {
    const key = keyFor(row.text);
    if (!byKey.has(key) || row.hold) byKey.set(key, row);
    counts.set(row.kind + ':' + row.lang, count(row.kind, row.lang) + 1);
  }
  known = [...byKey].filter(([key, row]) => !row.hold && !reserved.has(key)).length;
  fs.writeFileSync(rejectedFile, '', { flag: 'wx' });
  const began = Date.now();
  const startCount = rows.length;
  let turn = 0;
  async function collect(deadline, goal) {
    const stat = { tried: 0, accepted: 0, recovered: 0, reasons: {} };
    await Promise.all(Array.from({ length: parallel }, async () => {
      while (Date.now() < deadline && trainCount() < goal) {
        const attempt = ++turn;
        const result = await candidate(attempt, deadline);
        stat.tried++;
        const key = result.row && keyFor(result.row.text);
        const reason = result.reason ?? (reserved.has(key) || byKey.has(key) ? '重複または手書き試験との一致' : null);
        if (reason) {
          stat.reasons[reason] = (stat.reasons[reason] ?? 0) + 1;
          fs.appendFileSync(rejectedFile, JSON.stringify({ attempt, ...result, reason }) + '\n');
          continue;
        }
        const row = result.row;
        fs.appendFileSync(continued, JSON.stringify(row) + '\n');
        byKey.set(key, row);
        counts.set(row.kind + ':' + row.lang, count(row.kind, row.lang) + 1);
        if (!row.hold) known++;
        stat.accepted++;
        if (result.retried) stat.recovered++;
      }
    }));
    return { ...stat, rate: stat.tried ? stat.accepted / stat.tried : null };
  }
  console.log('⑤の元の教材:', startCount, '本。記録先:', output);
  let pilot;
  if (args['resume-pilot']) {
    const name = args['resume-pilot'];
    if (!/^extract-continue-[a-z0-9]+$/iu.test(name)) throw Error('前回の記録フォルダ名を指定してください。');
    pilot = JSON.parse(fs.readFileSync(path.join(root, name, 'pilot.json'), 'utf8'));
    if (pilot.threshold !== 0.30 || !Number.isInteger(pilot.accepted) || !Number.isInteger(pilot.tried)
      || pilot.accepted < 0 || pilot.accepted > pilot.tried || pilot.rate !== pilot.accepted / pilot.tried
      || pilot.rate < 0.30 || (pilot.originalHash && pilot.originalHash !== sha(originalBytes))) {
      throw Error('前回は採用率30%を通過していないか、元の教材が違います。');
    }
    console.log('前回の3分の合格を引き継ぎます。', name, JSON.stringify(pilot));
  } else {
    pilot = await collect(began + 180_000, Infinity);
    write('pilot', { ...pilot, trainSources: trainCount(), threshold: 0.30, originalHash: sha(originalBytes) });
    console.log('最初の3分:', JSON.stringify(pilot));
    if (pilot.rate === null || pilot.rate < 0.30) {
      console.log('採用率30%未満のため停止。見送り理由:', rejectedFile);
      process.exitCode = 4;
      return;
    }
  }
  for (let block = 1; trainCount() < 200; block++) {
    const before = trainCount();
    const continuation = await collect(Date.now() + 10 * 60_000, 200);
    write('continuation-' + block, { ...continuation, trainSources: trainCount() });
    console.log('続き:', JSON.stringify({ ...continuation, trainSources: trainCount() }));
    if (trainCount() === before) {
      console.log('10分間、学習用の原文が増えなかったため停止。見送り理由:', rejectedFile);
      process.exitCode = 3;
      return;
    }
  }
  const data = path.join(output, 'extract-data');
  const generator = fileURLToPath(new URL('./extract-gen-continue.mjs', import.meta.url));
  const generated = spawnSync(process.execPath, [generator, '--bank=' + continued, '--out=' + data], { stdio: 'inherit' });
  if (generated.status !== 0) throw generated.error ?? Error('⑤の確認用データ生成に失敗しました。');
  const bankHash = sha(fs.readFileSync(continued));
  const sample = [...byKey.values()].filter(row => !row.hold && !reserved.has(keyFor(row.text)))
    .sort((a, b) => sha(bankHash + a.text).localeCompare(sha(bankHash + b.text))).slice(0, 20);
  write('05-questions', sample.map(({ lang, text, find, fields }, i) => ({ id: i + 1, lang, text, find, fields })));
  write('05-answers', sample.map((row, i) => ({ id: i + 1, expected: row.rows })));
  write('05-audit', { trainSources: trainCount(), bankHash, originalHash: sha(originalBytes), dataHashes: Object.fromEntries(
    ['train', 'valid', 'test'].map(split => [split, sha(fs.readFileSync(path.join(data, split + '.jsonl')))]),
  ) });
  console.log('学習用原文:', trainCount(), '本。質問20本の答え合わせと本人の承認を待ちます。');
}

fs.mkdirSync(lock);
try {
  await run();
} finally {
  fs.renameSync(lock, path.join(output, 'lock-released'));
}
