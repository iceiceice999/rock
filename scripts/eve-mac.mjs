import { createServer } from 'node:http';
import { once } from 'node:events';
import { execFile } from 'node:child_process';
import { promisify } from 'node:util';
import { operationRunner, cliDraft, outsideReady } from './eve-operation.mjs';
import { loadEveRules, rulesWarning, sendLedger } from './eve-rules.mjs';
import { readEveExportPlan } from '../lib/eve-personal-build.ts';
import {
  engineLabel,
  handoffChars,
  handoffStep,
  handoffTimeoutMs,
  unsentCause,
} from '../lib/eve-handoff.ts';
import { hasPersonalMarks } from '../lib/eve-rules.ts';
import { validDesign, handoff } from './eve-mac-plan.ts';

export function validGoal(data) {
  return (
    !!data &&
    Object.keys(data).length === 1 &&
    typeof data.goal === 'string' &&
    !!data.goal.trim() &&
    data.goal.length <= 2800 &&
    !data.goal.includes('\0')
  );
}

export async function designAgent(data, signal, runner) {
  if (!validGoal(data)) throw Error('invalid');
  const request =
    data.goal.trim() +
    '\n設計のみ。日本語で、依頼の数値、起動条件、除外条件、禁止事項を変えずに記載。outcomeには成果物と受取先を明記し、受取先が未指定なら「本人に確認」とする。acceptanceには依頼の条件と期待動作を原文の表現で列挙。指定のない実装方式は追加しない。';
  const plan = readEveExportPlan(await runner.designAgent(request, signal));
  if (!plan || plan.steps.length !== 1) throw Error('invalid plan');
  const { name, summary, input, outcome, acceptance } = plan;
  const design = {
    name,
    summary,
    input,
    role: plan.steps[0].role,
    outcome,
    acceptance,
  };
  if (!validDesign(design)) throw Error('invalid design');
  return design;
}

// A web request cannot authorize the use of the owner's CLI account. No design
// text in process arguments, no interpolation in AppleScript and no retries.
export async function allowCodex(
  signal,
  run = promisify(execFile),
  platform = process.platform,
) {
  if (platform !== 'darwin') return 'declined';
  const script =
    'set answerDialog to display dialog "今、Eveで確認した設計書をCodexに送信し、実装案とテスト案を受け取りますか？ ログイン中のアカウントの利用枠を使います。心当たりがない場合はキャンセルしてください。" with title "Eve · 設計書の引き継ぎ" buttons {"キャンセル", "Codexに送る"} default button 1 cancel button 1 giving up after 60\nif gave up of answerDialog then return "unanswered"\nif button returned of answerDialog is "Codexに送る" then return "confirmed"';
  try {
    const { stdout } = await run('/usr/bin/osascript', ['-e', script], {
      signal,
    });
    const answer = stdout.trim();
    return ['confirmed', 'unanswered'].includes(answer) ? answer : 'declined';
  } catch {
    return 'declined';
  }
}

export async function sendDesign(
  design,
  signal,
  confirm = allowCodex,
  request = cliDraft,
  {
    // Codex stays silent: the same design goes to this Mac's own model once.
    local = () => operationRunner({ localOnly: true }, { trace: () => {} }),
    timeoutMs = handoffTimeoutMs('code'),
    preflight,
    rules,
    sends,
  } = {},
) {
  const content = handoff(design);
  // Nothing leaves this Mac when Codex cannot be used, so there is nothing to allow.
  let cause = preflight ? await unsentCause(preflight, signal) : null;
  const messages = [{ role: 'user', content }];
  const schema = {
    type: 'object',
    properties: { proposal: { type: 'string' }, tests: { type: 'string' } },
    required: ['proposal', 'tests'],
    additionalProperties: false,
  };
  // The owner's file may stand in for the dialog, up to a daily limit. A design
  // that seems to hold personal details always goes through the dialog.
  const codexRule = rules?.outside.codex;
  const perDay =
    codexRule?.ask === 'standing' && !hasPersonalMarks(content)
      ? codexRule.perDay
      : 0;
  let count = 0;
  if (!cause) {
    if (perDay && sends)
      count = sends.take(
        'codex',
        perDay,
        handoffChars(messages, schema),
        rules.outside.codexCharsPerDay,
      );
    const answer = count > 0 ? 'confirmed' : await confirm(signal);
    if (answer === 'unanswered') {
      if (rules?.stops.unanswered === 'stop') return null;
      cause = 'unanswered';
    } else if (answer !== true && answer !== 'confirmed') return null;
  }
  signal.throwIfAborted();
  const { reply: raw, switched } = await handoffStep({
    stepId: 'implementation',
    signal,
    timeoutMs,
    first: {
      engine: 'codex',
      run: (each) => request('codex', messages, schema, each),
    },
    preflight: cause ? () => cause : undefined,
    continueOn: rules && ((cause) => rules.stops[cause] !== 'stop'),
    async next() {
      const runner = local();
      return {
        engine: (await runner.select('code', signal)).model,
        run: async (each) =>
          JSON.stringify(
            (
              await runner.inferFields(
                messages,
                each,
                ['proposal', 'tests'],
                'code',
              )
            ).parts,
          ),
      };
    },
  });
  signal.throwIfAborted();
  const { proposal, tests } = JSON.parse(raw);
  if (
    ![proposal, tests].every(
      (s) =>
        typeof s === 'string' &&
        s.trim() &&
        s.length <= 60000 &&
        !/<\/?think>/i.test(s),
    )
  )
    throw Error('incomplete');
  if (switched)
    return {
      proposal,
      tests,
      engine: engineLabel(switched.to),
      note: switched.message,
    };
  return count > 0
    ? {
        proposal,
        tests,
        note:
          '決まりのファイルのとおり、確認なしで Codex に送りました（今日 ' +
          count +
          ' 回目。1 日 ' +
          perDay +
          ' 回まで）。',
      }
    : { proposal, tests };
}

// What the running app uses: the check before sending and the owner's rules.
export async function liveSend(
  design,
  signal,
  {
    load = loadEveRules,
    ledger = sendLedger,
    confirm = allowCodex,
    request = cliDraft,
    ready = outsideReady,
    local,
  } = {},
) {
  const { rules, error } = load();
  const reply = await sendDesign(design, signal, confirm, request, {
    preflight: (each) => ready('codex', each),
    rules,
    sends: ledger(),
    ...(local ? { local } : {}),
  });
  if (!reply) return reply;
  const note = [
    error && rulesWarning(error),
    reply.note,
    // Only an answer from this Mac's own model carries an engine name.
    reply.engine &&
      'Codex を使えるようになったら、もう一度「Codexに渡す」を押すと、Codex の案を受け取れます。',
  ]
    .filter(Boolean)
    .join(' ');
  return note ? { ...reply, note } : reply;
}

export function eveMacServer(
  assets,
  createRunner = (trace) => operationRunner({ localOnly: true }, { trace }),
  send = liveSend,
) {
  let busy = false;
  const server = createServer(async (req, res) => {
    const host = '127.0.0.1:' + server.address().port;
    const json = (status, value) => {
      res.writeHead(status, {
        'Content-Type': 'application/json; charset=utf-8',
      });
      res.end(JSON.stringify(value));
    };
    res.setHeader('Cache-Control', 'no-store');
    res.setHeader(
      'Content-Security-Policy',
      "default-src 'none'; script-src 'self'; style-src 'self'; connect-src 'self'; base-uri 'none'; frame-ancestors 'none'; form-action 'none'",
    );
    res.setHeader('Referrer-Policy', 'no-referrer');
    res.setHeader('X-Content-Type-Options', 'nosniff');
    res.setHeader('Cross-Origin-Resource-Policy', 'same-origin');
    if (req.headers.host !== host) return json(403, { error: 'host' });
    if (req.method === 'GET' && Object.hasOwn(assets, req.url)) {
      const [mime, bytes] = assets[req.url];
      res.writeHead(200, { 'Content-Type': mime + '; charset=utf-8' });
      res.end(bytes);
      return;
    }
    if (
      req.method !== 'POST' ||
      !['/design', '/ready', '/codex'].includes(req.url)
    )
      return json(404, { error: 'path' });
    if (
      req.headers.origin !== 'http://' + host ||
      req.headers['content-type'] !== 'application/json' ||
      req.headers['x-eve-local'] !== '1'
    )
      return json(403, { error: 'origin' });
    let data;
    try {
      const chunks = [];
      let size = 0;
      for await (const part of req) {
        size += part.length;
        if (size > 18000) return json(413, { error: '入力が長すぎます。' });
        chunks.push(part);
      }
      data = JSON.parse(Buffer.concat(chunks).toString());
    } catch {
      return json(400, { error: '入力を読み取れませんでした。' });
    }
    const check = req.url === '/ready',
      transfer = req.url === '/codex';
    if (
      check ? data !== null : transfer ? !validDesign(data) : !validGoal(data)
    )
      return json(400, { error: '入力の形式と文字数を確認してください。' });
    if (!check && busy)
      return json(409, { error: '先の依頼が終わるまでお待ちください。' });
    const cancel = new AbortController();
    res.on('close', () => cancel.abort());
    const signal = AbortSignal.any([
      cancel.signal,
      // Sending waits for the owner's click, then Codex, then this Mac's model.
      AbortSignal.timeout(check ? 15000 : transfer ? 290000 : 190000),
    ]);
    let model;
    if (!check) busy = true;
    try {
      if (transfer) {
        const reply = await send(data, signal);
        return reply
          ? json(200, reply)
          : json(403, {
              error: 'Macで確認されなかったため、送信しませんでした。',
            });
      }
      const runner = createRunner((selection) => {
        model = selection.model;
      });
      if (check)
        return json(200, {
          model: (await runner.select('plan', signal)).model,
        });
      const design = await designAgent(data, signal, runner);
      signal.throwIfAborted();
      json(200, { design, model });
    } catch (error) {
      if (!res.destroyed)
        json(503, {
          error: transfer
            ? error?.held
              ? error.message
              : 'Codexの回答を確認できません。Codexには再送していません。ログインと利用状況を確認してください。'
            : !model
              ? 'Ollamaを起動し、端末モデルの準備を確認してください。'
              : '設計書を完成できませんでした。目的を短くしてもう一度お試しください。',
        });
    } finally {
      if (!check) busy = false;
    }
  });
  server.requestTimeout = 20000;
  return server;
}

export async function launchEve(assets) {
  const server = eveMacServer(assets);
  server.listen(0, '127.0.0.1');
  await once(server, 'listening');
  const url = 'http://127.0.0.1:' + server.address().port + '/';
  console.log(
    'Eve　' +
      url +
      '\nこのウインドウを開いたまま使えます。終了は control + C です。',
  );
  if (process.argv.includes('--open') && process.platform === 'darwin')
    execFile('/usr/bin/open', [url], (err) => {
      if (err) console.error('上のURLを開いてください。');
    });
}
