import { createServer } from 'node:http';
import { once } from 'node:events';
import { execFile } from 'node:child_process';
import { promisify } from 'node:util';
import {
  operationRunner,
  cliDraft,
  commandWithin,
  outsideReady,
} from './eve-operation.mjs';
import { macTeam, validJob, validTeamRequest } from './eve-mac-team.mjs';
import { earnBrief, earnDesign } from '../lib/eve-earn-brief.ts';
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

const DESIGN_MODELS = new Set(['auto', 'qwen3:4b', 'qwen2.5:1.5b']);

export function designModelFromHeader(value) {
  if (value === undefined) return 'auto';
  return typeof value === 'string' && DESIGN_MODELS.has(value) ? value : null;
}

export async function designAgent(data, signal, runner, designModel = 'auto') {
  if (!validGoal(data)) throw Error('invalid');
  // Validate an explicit model against the live local inventory before the fixed
  // earning design can return without invoking the model.
  if (designModel !== 'auto') await runner.select('plan', signal);
  // Money goals follow the fixed plan. A small model must not invent the sums.
  const earning = earnDesign(data.goal);
  if (earning) return earning;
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
  text = '今、Eveで確認した設計書をCodexに送信し、実装案とテスト案を受け取りますか？ ログイン中のアカウントの利用枠を使います。心当たりがない場合はキャンセルしてください。',
) {
  if (platform !== 'darwin') return 'declined';
  // Fixed sentences only. Nothing typed by the owner or a model reaches AppleScript.
  if (/["\\\n]/u.test(text)) throw Error('dialog text');
  const script =
    'set answerDialog to display dialog "' +
    text +
    '" with title "Eve · 設計書の引き継ぎ" buttons {"キャンセル", "Codexに送る"} default button 1 cancel button 1 giving up after 60\nif gave up of answerDialog then return "unanswered"\nif button returned of answerDialog is "Codexに送る" then return "confirmed"';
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

// Normal mode: the owner's own question goes straight to Codex (2026-12-28, owner:
// 「何々調べたい、なのはもうコーデックス勝手につながる」). Personal details, a rules file
// that says 毎回確認する, or a day over the limit still ask on this Mac first.
export const TALK_PER_DAY = 100;
export const TALK_TIMEOUT_MS = 240000;
const TALK_CONFIRM =
  'この相談を Codex に送りますか？ 個人の情報が入っているか、確認が要る決まりになっています。ログイン中のアカウントの利用枠を使います。心当たりがない場合はキャンセルしてください。';

export function validTalk(data) {
  return (
    !!data &&
    Object.keys(data).length === 1 &&
    Array.isArray(data.messages) &&
    data.messages.length % 2 === 1 &&
    data.messages.length <= 13 &&
    data.messages.every(
      (m, i) =>
        !!m &&
        Object.keys(m).length === 2 &&
        m.role === (i % 2 ? 'assistant' : 'user') &&
        typeof m.content === 'string' &&
        !!m.content.trim() &&
        m.content.length <= (i % 2 ? 6000 : 2800) &&
        !m.content.includes('\0'),
    )
  );
}

export async function liveTalk(
  { messages },
  signal,
  {
    load = loadEveRules,
    ledger = sendLedger,
    confirm = (each) => allowCodex(each, undefined, undefined, TALK_CONFIRM),
    request = cliDraft,
    ready = outsideReady,
    local = () => operationRunner({ localOnly: true }, { trace: () => {} }),
    timeoutMs = TALK_TIMEOUT_MS,
  } = {},
) {
  const { rules, found, error } = load();
  const schema = {
    type: 'object',
    properties: {
      answer: { type: 'string' },
      sources: { type: 'array', items: { type: 'string' } },
    },
    required: ['answer', 'sources'],
    additionalProperties: false,
  };
  const turns = [
    {
      role: 'system',
      content:
        '日本語で、結論から短く答える。確かめられない事は、そう書く。answerは本文、sourcesは使ったページのURL。使っていなければ空。',
    },
    ...messages,
  ];
  let cause = await unsentCause((each) => ready('codex', each), signal);
  const rule = rules.outside.codex;
  const ask =
    (found && !error && rule.ask === 'each') ||
    messages.some((m) => m.role === 'user' && hasPersonalMarks(m.content));
  if (!cause) {
    const free =
      !ask &&
      ledger().take(
        'codex',
        rule.ask === 'standing' ? rule.perDay : TALK_PER_DAY,
        handoffChars(turns, schema),
        rules.outside.codexCharsPerDay,
      ) > 0;
    if (!free) {
      const answer = await confirm(signal);
      if (answer === 'unanswered') {
        if (rules.stops.unanswered === 'stop') return null;
        cause = 'unanswered';
      } else if (answer !== true && answer !== 'confirmed') return null;
    }
  }
  signal.throwIfAborted();
  const { reply, switched } = await handoffStep({
    stepId: 'talk',
    signal,
    timeoutMs,
    first: {
      engine: 'codex',
      run: (each) =>
        request('codex', turns, schema, each, commandWithin(timeoutMs), {
          search: true,
        }),
    },
    preflight: cause ? () => cause : undefined,
    continueOn: (each) => rules.stops[each] !== 'stop',
    async next() {
      const runner = local();
      return {
        engine: (await runner.select('synthesize', signal)).model,
        run: async (each) =>
          JSON.stringify({
            answer: (
              await runner.inferFields(turns, each, ['answer'], 'synthesize')
            ).parts.answer,
            sources: [],
          }),
      };
    },
  });
  signal.throwIfAborted();
  const { answer, sources } = JSON.parse(reply);
  if (typeof answer !== 'string' || !answer.trim() || answer.length > 60000)
    throw Error('incomplete');
  return {
    answer: answer.trim(),
    // Shown as links, so only plain web addresses.
    sources: (Array.isArray(sources) ? sources : [])
      .filter((s) => typeof s === 'string' && /^https?:\/\/[^\s"<>]+$/u.test(s))
      .slice(0, 12),
    engine: switched ? engineLabel(switched.to) : 'Codex',
    ...(switched
      ? {
          note:
            switched.message +
            ' このMacのモデルはネットで調べられないので、古い事や違う事を言う場合があります。',
        }
      : {}),
  };
}

const PATHS = {
  '/design': validGoal,
  '/codex': validDesign,
  '/ready': (data) => data === null,
  '/models': (data) => data === null,
  '/talk': validTalk,
  '/team': validTeamRequest,
  '/team/approve': (data) =>
    validJob(data) &&
    Object.keys(data).length === 2 &&
    Number.isSafeInteger(data.revision),
  '/team/status': (data) => validJob(data) && Object.keys(data).length === 1,
  '/team/stop': (data) => validJob(data) && Object.keys(data).length === 1,
};
// These read or stop. They never wait for the model in use.
const LIGHT = new Set(['/ready', '/models', '/team/status', '/team/stop']);
const WAIT = {
  '/ready': 15000,
  '/models': 15000,
  '/team/status': 15000,
  '/team/stop': 15000,
  '/codex': 290000,
  // One local answer after a silent Codex.
  '/talk': 440000,
  // Dividing the work may take two long local answers.
  '/team': 1200000,
  '/team/approve': 90000,
};

export function eveMacServer(
  assets,
  createRunner = (trace, designModel = 'auto') => operationRunner(
    { localOnly: true, ...(designModel !== 'auto' ? { localModel: designModel } : {}) },
    { trace },
  ),
  send = liveSend,
  talk = liveTalk,
  team = macTeam({
    confirm: (each, text) => allowCodex(each, undefined, undefined, text),
  }),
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
      !Object.hasOwn(PATHS, req.url)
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
        if (size > (req.url === '/talk' ? 120000 : 18000)) return json(413, { error: '入力が長すぎます。' });
        chunks.push(part);
      }
      data = JSON.parse(Buffer.concat(chunks).toString());
    } catch {
      return json(400, { error: '入力を読み取れませんでした。' });
    }
    const check = req.url === '/ready',
      light = LIGHT.has(req.url),
      transfer = req.url === '/codex';
    if (!PATHS[req.url](data))
      return json(400, { error: '入力の形式と文字数を確認してください。' });
    const designModel = req.url === '/design'
      ? designModelFromHeader(req.headers['x-eve-design-model'])
      : 'auto';
    if (designModel === null)
      return json(400, { error: '設計する端末モデルを確認してください。' });
    // A question to Codex may run beside a team. Work on this Mac's model may not.
    if (!light && (busy || (req.url !== '/talk' && team.running())))
      return json(409, { error: '先の依頼が終わるまでお待ちください。' });
    const cancel = new AbortController();
    res.on('close', () => cancel.abort());
    const signal = AbortSignal.any([
      cancel.signal,
      // Sending waits for the owner's click, then Codex, then this Mac's model.
      AbortSignal.timeout(WAIT[req.url] ?? 190000),
    ]);
    let model;
    if (!light) busy = true;
    try {
      if (req.url === '/models') return json(200, await team.models(signal));
      if (req.url === '/talk') {
        const reply = await talk(data, signal);
        return reply
          ? json(200, reply)
          : json(403, {
              error: 'Macで確認されなかったため、送信しませんでした。',
            });
      }
      if (req.url === '/team') return json(200, await team.plan(data, signal));
      if (req.url === '/team/status') return json(200, team.status(data));
      if (req.url === '/team/stop') return json(200, await team.stop(data));
      if (req.url === '/team/approve') {
        const started = await team.approve(data, signal);
        return started
          ? json(200, started)
          : json(403, {
              error: 'Macで確認されなかったため、始めていません。',
            });
      }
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
      }, designModel);
      if (check)
        return json(200, {
          model: (await runner.select('plan', signal)).model,
        });
      const design = await designAgent(data, signal, runner, designModel);
      signal.throwIfAborted();
      const earn = earnBrief(data.goal);
      json(200, { design, model, ...(earn ? { earn } : {}) });
    } catch (error) {
      if (!res.destroyed)
        json(503, {
          error: error?.shown
            ? error.message
            : req.url === '/talk'
            ? error?.held
              ? error.message
              : 'Codexの回答を確認できません。再送していません。ログインと利用状況を確認してください。'
            : req.url === '/team'
            ? '担当に分けられませんでした。設計書を短くするか、設計のモデルを替えてください。'
            : req.url.startsWith('/team/')
            ? '分担の記録を確認できません。'
            : transfer
            ? error?.held
              ? error.message
              : 'Codexの回答を確認できません。Codexには再送していません。ログインと利用状況を確認してください。'
            : !model
              ? 'Ollamaを起動し、端末モデルの準備を確認してください。'
              : '設計書を完成できませんでした。目的を短くしてもう一度お試しください。',
        });
    } finally {
      if (!light) busy = false;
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
