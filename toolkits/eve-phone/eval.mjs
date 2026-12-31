// 携帯と同じ指示文・同じ形で答えさせて、合格の線と比べる。
// 使い方: llama-server を 127.0.0.1 で動かした後に
// node --experimental-strip-types eval.mjs --port=8099 --data=hand.json --out=result.json
import fs from 'node:fs';
import { pathToFileURL } from 'node:url';
import { PHONE_WORKS, phoneGrammar, phonePrompt, readPhoneLabels } from '../../lib/eve-phone.ts';

const argsOf = argv => Object.fromEntries(argv.map(a => a.replace(/^--/, '').split('=')));
const lexical = (a, b) => a.localeCompare(b);
export const worksOf = labels => [...new Set((Array.isArray(labels) ? labels : [])
  .flatMap(label => Array.isArray(label) ? label : [label])
  .filter(work => PHONE_WORKS.includes(work)))].sort(lexical).join('+');
const same = (a, b) => JSON.stringify(a) === JSON.stringify(b);
const sameSet = (a, b) => Array.isArray(a) && Array.isArray(b)
  && [...new Set(a)].sort(lexical).join('+') === [...new Set(b)].sort(lexical).join('+');

/** 入力の札は readPhoneLabels で読んだものを使う。 */
export function scorePhone(row, labels) {
  const labelled = Array.isArray(row.labels);
  const want = labelled ? worksOf(row.labels) : worksOf(row.works);
  const got = worksOf(labels);
  const errors = [];
  if (labelled) row.labels.forEach((expected, i) => {
    const actual = labels[i];
    if (same(expected, actual)) return;
    const kind = expected === 'no' ? 'no-mismatch'
      : expected === 'rule' ? 'rule-mismatch'
        : sameSet(expected, actual) ? 'order-mismatch' : 'wrong';
    errors.push({ line: i + 1, kind, expected, actual });
  });
  const works = got === want;
  const strict = labelled && errors.length === 0;
  return {
    want, got, works, strictApplicable: labelled, strict,
    expectedLines: labelled ? row.labels.length : 0,
    lines: labelled ? row.labels.length : 0,
    linesOk: labelled ? row.labels.length - errors.length : 0,
    errors,
    status: works && (!labelled || strict) ? 'correct' : 'wrong',
  };
}

export function scorePhoneAnswer(row, answer) {
  const missing = answer == null || (typeof answer === 'string' && !answer.trim());
  if (missing) return {
    ...scorePhone(row, []), works: false, strict: false, status: 'missing',
    lines: 0, linesOk: 0, errors: [{ kind: 'missing', reason: 'no-output' }],
  };
  try {
    const labels = readPhoneLabels(row.request, answer);
    return scorePhone(row, labels);
  } catch {
    return {
      ...scorePhone(row, []), works: false, strict: false, status: 'malformed',
      lines: 0, linesOk: 0, errors: [{ kind: 'malformed' }],
    };
  }
}

const blank = () => ({
  n: 0, readable: 0, works: 0, worksTotal: 0, lines: 0, linesOk: 0, tokens: 0,
  strict: 0, strictTotal: 0, strictLines: 0, strictLinesTotal: 0,
});

// complete is injected in tests so scoring can run with deterministic offline mocks.
export async function evaluateRows(rows, complete, { model = '', data = '' } = {}) {
  const sum = {}, wrong = [], times = [];
  for (const row of rows) {
    const s = (sum[row.lang] ??= blank());
    s.n++; s.worksTotal++;
    const start = performance.now();
    const body = await complete(row); // 通信に失敗した時は採点を止める。
    times.push(performance.now() - start);
    s.tokens += body.tokens_predicted ?? 0;
    const score = scorePhoneAnswer(row, body.content);
    if (score.status !== 'missing' && score.status !== 'malformed') s.readable++;
    if (score.works) s.works++;
    if (score.strictApplicable) {
      s.strictTotal++; s.strictLinesTotal += score.expectedLines;
      if (score.strict) s.strict++;
      if (score.status !== 'missing' && score.status !== 'malformed') {
        s.lines += score.lines; s.linesOk += score.linesOk;
      }
      s.strictLines += score.linesOk;
    }
    if (!score.works || (score.strictApplicable && !score.strict)) wrong.push({ ...score, request: row.request, answer: body.content });
  }
  times.sort((a, b) => a - b);
  return { model, data, sum, medianMs: times.length ? Math.round(times[times.length >> 1]) : null, wrong };
}

const readRows = file => {
  const raw = fs.readFileSync(file, 'utf8');
  if (file.endsWith('.jsonl')) return raw.split('\n').filter(Boolean).map(line => JSON.parse(line)).map(row => {
    const labels = readPhoneLabels(row.request, row.answer);
    return { lang: row.lang, request: row.request, labels };
  });
  return JSON.parse(raw).map(([lang, request, works]) => ({ lang, request, works }));
};

export async function runCli(argv = process.argv.slice(2)) {
  const arg = argsOf(argv), rows = readRows(arg.data);
  const result = await evaluateRows(rows, async row => {
    const res = await fetch(`http://127.0.0.1:${Number(arg.port)}/completion`, {
      method: 'POST', headers: { 'content-type': 'application/json' },
      body: JSON.stringify({ prompt: phonePrompt(row.request), grammar: phoneGrammar(row.request), temperature: 0, n_predict: 400, cache_prompt: false }),
    });
    if (!res.ok) throw Error('モデルの応答 ' + res.status);
    return res.json();
  }, { model: arg.name ?? '', data: arg.data });
  if (arg.out) fs.writeFileSync(arg.out, JSON.stringify(result, null, 1));
  console.log(JSON.stringify(result.sum), 'median', result.medianMs, 'ms');
  for (const row of result.wrong.slice(0, 40)) console.log(' ', row.want, '->', row.got ?? row.answer?.slice?.(0, 80), '|', row.request.slice(0, 70), '|', row.errors.map(error => error.kind).join(','));
  return result;
}

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) await runCli();
