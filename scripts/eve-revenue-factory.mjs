// Manual, local inference by default. Public pages in, private Noah ZIPs out.
import {
  existsSync,
  readFileSync,
  mkdirSync,
  mkdtempSync,
  renameSync,
  rmSync,
  writeFileSync,
} from 'node:fs';
import { createInterface } from 'node:readline/promises';
import { homedir } from 'node:os';
import { join } from 'node:path';
import { setTimeout as sleep } from 'node:timers/promises';
import {
  COCONALA_BOARD_URL,
  readCoconalaBoard,
  readCoconalaPublicPage,
  readCoconalaRequest,
} from '../lib/noah-coconala-pages.ts';
import { readableVenue } from '../lib/noah-hands.ts';
import { developmentLeads, draftFromArchive, opportunityType, schemeFor, trial } from './eve-revenue-scheme.mjs';
import { operationOptions, operationRunner } from './eve-operation.mjs';

const day = () => new Date(Date.now() + 9 * 3600000).toISOString().slice(0, 10);
const save = (root, file, value) => writeFileSync(join(root, file), value, { flag: 'wx', mode: 0o600 });
const json = (value) => JSON.stringify(value, null, 2) + '\n';

// No listing text, client identifiers or terms are embedded in a worker.
function report(plan, result) {
  const { source, decision, estimate: e } = plan;
  return [
    '# ' + plan.product,
    '',
    '## 募集の確認',
    '公開募集 ' + source.url + ' （' + source.checkedOn + ' 確認、' + source.closesOn + ' 締切）',
    '案件全体の表示予算　' + source.budget,
    '元の案件　' + decision.status + '　' + decision.reasons.join('。'),
    '応募・契約・納品・入金なし。以下は別のサービスとして検討する案。',
    '',
    '## 誰に何を提供するか',
    plan.buyer + 'に、' + plan.unit + 'を提供する。',
    plan.scope,
    plan.instruction,
    plan.renewal,
    plan.stages.join(' → '),
    plan.payment,
    plan.review,
    '',
    '## 価格を決めるための試算',
    e.basis,
    '仮の販売価格 ' +
      e.price +
      '円から手数料想定 ' +
      e.fee +
      '円、予備費 ' +
      e.reserve +
      '円、作業費 ' +
      e.work +
      '円、確認 ' +
      e.minutes +
      '分 × ' +
      e.minuteYen +
      '円を引くと ' +
      e.balance +
      '円。',
    '',
    '## 試作の確認',
    result.compiled ? '形式検査済み。内容は本人の確認待ち。' : '検査不通過。配布用ZIPなし。',
    ...result.selections.map(s => '試行 ' + s.attempt + '　' + s.operation + '　' + s.model + '　' + s.reason),
    ...result.checks.map(
      (errors, i) => '試行 ' + (i + 1) + '　' + (errors.join('、') || '形式検査を通過'),
    ),
    ...(result.outputs ?? []).flatMap(({ prompt, text }, i) => [
      '',
      '## 架空の入力 ' + (i + 1),
      prompt,
      '',
      '## 子Agentの出力',
      text,
    ]),
    '',
  ].join('\n');
}

function storeResult(root, scheme, result) {
  const name =
    scheme.key + '-' + scheme.variant + (result.compiled ? '' : '-failed-' + scheme.source.id);
  const temp = mkdtempSync(join(root, '.building-'));
  try {
    save(temp, 'scheme.json', json({ ...scheme, checks: result.checks, selections: result.selections }));
    save(temp, 'report.md', report(scheme, result));
    if (result.compiled) {
      save(temp, result.compiled.name, result.compiled.bytes);
      result.outputs.forEach(({ text }, i) => save(temp, 'example-' + (i + 1) + '.txt', text + '\n'));
    }
    renameSync(temp, join(root, name));
  } finally {
    if (existsSync(temp)) rmSync(temp, { recursive: true });
  }
  return name;
}

export async function search({ turn = 0, today = day(), read = readCoconalaPublicPage, signal, prepare = schemeFor }) {
  signal.throwIfAborted();
  // 売り場の表（NOAH_VENUES）で読んでよい所だけ。この道が読めるのは、今はココナラの頁の形だけ。
  if (!readableVenue('coconala-requests')) throw Error('売り場の表で、読んでよい所ではありません。');
  const board = readCoconalaBoard(await read(COCONALA_BOARD_URL));
  if (!board.length) throw Error('募集一覧の形式を確認できません。');
  const candidates = board.filter(opportunityType);
  const start = (turn * 4) % Math.max(1, candidates.length);
  const results = [];
  const failures = [];
  const excluded = [];
  for (const c of [...candidates.slice(start), ...candidates.slice(0, start)].slice(0, 4)) {
    signal.throwIfAborted();
    try {
      const p = readCoconalaRequest(await read(c.url), c.url);
      if (p.title !== c.title || p.requestId !== c.requestId) {
        excluded.push(c.requestId);
        continue;
      }
      const scheme = prepare(p, today);
      if (scheme) results.push(scheme);
      else excluded.push(c.requestId);
    } catch {
      signal.throwIfAborted();
      failures.push(c.requestId);
    }
  }
  return { scanned: board.length, candidates: candidates.length, failures, excluded, development: developmentLeads(board), results };
}

// The queue runs serially. One local opportunity per second at most, never
// one marketplace or model call per second. Reuse the first good worker per type.
export async function pass({ root, signal, model = operationRunner().infer, pause = sleep, ...options }) {
  const { results, ...summary } = await search({ signal, ...options });
  mkdirSync(root, { recursive: true, mode: 0o700 });
  const saved = [];
  const reused = [];
  for (const [index, scheme] of results.entries()) {
    if (index) await pause(1000, undefined, { signal });
    signal.throwIfAborted();
    const id = scheme.key + '-' + scheme.variant;
    if (existsSync(join(root, id, 'eve-service-' + id + '.zip'))) {
      reused.push({ name: id, source: scheme.source.url, decision: scheme.decision.status });
      continue;
    }
    if (existsSync(join(root, id + '-failed-' + scheme.source.id))) continue;
    const result = await trial(scheme, model, signal);
    signal.throwIfAborted();
    const name = storeResult(root, scheme, result);
    saved.push({
      name,
      agent: result.compiled?.name ?? null,
      source: scheme.source.url,
      decision: scheme.decision.status,
    });
  }
  return { ...summary, saved, reused };
}

if (import.meta.main) {
  const { rest: opts, policy } = operationOptions(process.argv.slice(2));
  if (opts[0] === '--watch' && (policy.codex || policy.claude || policy.huihui))
    throw Error('常駐運転では通常のローカルモデルだけを使います。');
  const { infer } = operationRunner(policy);
  const run = opts[0] === '--run' && opts.length === 2 && /^[a-z]{2,12}-[a-z]{2,12}$/.test(opts[1]);
  if (!run && (opts.length > 1 || (opts.length && opts[0] !== '--watch')))
    throw Error('引数は --watch または --run 担当ID。省略すると1回検索。');
  const root = join(homedir(), 'Documents', 'Eve-Cardputer', 'Noah-Agents', 'services');
  const control = new AbortController();
  for (const name of ['SIGINT', 'SIGTERM']) process.once(name, () => control.abort());
  let turn = 0;
  try {
    if (run) {
      const id = opts[1];
      const file = join(root, id, 'eve-service-' + id + '.zip');
      if (!existsSync(file)) throw Error('この担当はまだ作成されていません。');
      const rl = createInterface({ input: process.stdin, output: process.stdout });
      rl.once('SIGINT', () => control.abort());
      let input;
      try {
        input = await rl.question(
          (policy.codex || policy.claude ? '今回許可した外部CLIに入力と担当のルールを送る場合があります。\n' : '') +
          '許可のある資料の要点と希望を1行で入力してください。個人情報や機密の入力は避けてください。\n',
          { signal: control.signal },
        );
      } finally {
        rl.close();
      }
      const draft = await draftFromArchive(id, readFileSync(file), input, infer, control.signal);
      console.log(
        '下書きです。事実・権利・表現は本人が確認してください。応募・公開はしていません。\n' + draft,
      );
    } else
      do {
        const result = await pass({ root, signal: control.signal, turn: turn++, model: infer });
        console.log(json({ root, ...result }));
        if (!opts.length) break;
        await sleep(900000, undefined, { signal: control.signal });
      } while (!control.signal.aborted);
  } catch (error) {
    if (!control.signal.aborted) {
      console.error('停止しました。', error.message);
      process.exitCode = 1;
    }
  }
}
