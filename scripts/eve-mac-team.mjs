// Mac の Agent モードから、担当に分けて AMC で動かす（作業票 378）。進行の仕組みは作らず、今ある Eve 2 と AMC を呼ぶ。
import { randomUUID } from 'node:crypto';
import { lstatSync, mkdirSync } from 'node:fs';
import { homedir } from 'node:os';
import { join } from 'node:path';
import { earnBrief, earnTeam, earnTeamGoal } from '../lib/eve-earn-brief.ts';
import { CREW_WORK_LABEL, crewEngine, readCrew } from '../lib/eve-crew.ts';
import { engineLabel, handoffChars, unsentCause } from '../lib/eve-handoff.ts';
import { hasPersonalMarks } from '../lib/eve-rules.ts';
import { approveGoalCycle, stopGoalCycle } from './amc-goal-cycle.mjs';
import { readAutonomyControl } from './amc-autonomy-store.mjs';
import { draft, finished, runJobs, status } from './eve-amc.mjs';
import { liveCrewChat } from './eve-crew.mjs';
import { fields, sections, validDesign } from './eve-mac-plan.ts';
import { inventory, outsideReady } from './eve-operation.mjs';
import { loadEveRules, sendLedger } from './eve-rules.mjs';
import { designTeam, writeTeam } from './eve-team-design.mjs';

export const TEAM_GOAL_MAX = 1200;
export const eveJobsRoot = (home = homedir(), platform = process.platform) => platform === 'darwin'
  ? join(home, 'Library', 'Application Support', 'Noah', 'eve-mac', 'jobs')
  : join(home, '.config', 'noah', 'eve-mac', 'jobs');
const shown = message => Object.assign(Error(message), { shown:true });
const STOP_REASON = '本人が停止しました。できた担当の成果を保存できます。';
const ACTIVE_PHASES = new Set(['draft', 'ready', 'executing', 'reviewing', 'retry_pending']);
const RECOVERY_REASONS = new Map([
  ['draft', '本人がこの分担を確認してから開始します。'],
  ['paused', STOP_REASON],
  ['awaiting_owner_acceptance', '担当全員の検査が済みました。本人の最終確認が必要です。'],
  ['accepted', '本人が受け入れた分担です。'],
]);

/** 設計書を、担当が読む 1 行の目標にする。長すぎる時は、短くせずに断る。 */
export function teamGoal(design) {
  if (!validDesign(design)) throw Error('invalid design');
  const goal = fields.map(k => sections[k][0] + ': ' + design[k]).join(' ').replace(/\s+/gu, ' ').trim();
  if (goal.length > TEAM_GOAL_MAX)
    throw shown('設計書が長すぎて、分担できません。目的と起動条件・受け取る情報・合格条件を短くしてください（合計 1,200 文字まで）。');
  return goal;
}

/** 画面で選んだモデルを、役割表にする。設計はいつもこの Mac の中。 */
export function macCrew({ model = 'auto', work = 'mac' } = {}, standing = null) {
  if (work === 'rules') {
    if (!standing) throw shown('決まりのファイルに役割表がありません。');
    return standing;
  }
  const seat = model === 'auto' ? 'qwen' : crewEngine(model) ? model : 'ollama/' + model;
  if (!crewEngine(seat) || crewEngine(seat).external) throw shown('設計に使うモデルを選び直してください。');
  return readCrew(seat === 'qwen' ? 'qwen' + (work === 'codex' ? '+code=codex+write=codex' : '')
    : 'qwen' + ['design', 'code', 'write', 'search', 'chores'].map(kind =>
      '+' + kind + '=' + (work === 'codex' && ['code', 'write'].includes(kind) ? 'codex' : seat)).join(''));
}

export function validTeamRequest(data) {
  return !!data && typeof data === 'object' && Object.keys(data).every(k => ['goal', 'design', 'model', 'work'].includes(k)) &&
    typeof data.goal === 'string' && data.goal.length <= 2800 && !data.goal.includes('\0') && validDesign(data.design) &&
    typeof data.model === 'string' && data.model.length <= 160 && ['mac', 'codex', 'rules'].includes(data.work);
}
export const validJob = data => !!data && typeof data.job === 'string' && /^[0-9a-f]{8}(?:-[0-9a-f]{4}){3}-[0-9a-f]{12}$/u.test(data.job);

const outside = engine => {
  const known = engine.seat && crewEngine(engine.seat);
  if (known?.external) return '依頼と前の担当の成果を ' + engineLabel(engine.model) + ' へ送る';
  return engine.work === 'search' ? '検索の言葉を百科事典へ送る' : '';
};
const view = job => job.agents.filter(a => a.engine.model !== null || a.engine.seat);
const label = engine => engine.model ? engineLabel(engine.model) : '組込み';

const CONFIRM = 'この分担のうち、コードと文章の担当を Codex に送りますか？ 依頼と、前の担当の成果が送られます。ログイン中のアカウントの利用枠を使います。心当たりがない場合はキャンセルしてください。';

export function macTeam({ root = eveJobsRoot(), load = loadEveRules, ledger = sendLedger, confirm, ready = outsideReady,
  list = inventory, chat = liveCrewChat, options = {} } = {}) {
  const running = new Map();
  const folder = job => {
    const path = join(root, job);
    if (!lstatSync(path).isDirectory()) throw Error('job');
    return path;
  };
  const rows = (job, { stopRequested = false } = {}) => view(job).map(a => ({
    role:a.role, goal:a.goal, expect:a.expect, status:a.status, attempts:a.attempts,
    reason:a.reason || (stopRequested && !['done', 'failed', 'blocked'].includes(a.status) ? STOP_REASON : ''),
    work:CREW_WORK_LABEL[a.engine.work] ?? '', model:label(a.engine),
    fallback:a.engine.fallback ? engineLabel(a.engine.fallback.model) : '', outside:outside(a.engine),
    ...(a.switched ? { switched:a.switched } : {}),
  }));
  return {
    running:() => running.size > 0,
    async models(signal) {
      const live = await list({ localOnly:true, huihui:true }, signal);
      const { rules, found } = load();
      const names = live.installed.filter(m => !m.alias && m.size <= live.maxModelBytes && !/embed/iu.test(m.name))
        .map(m => m.name).filter(name => crewEngine(name) || crewEngine('ollama/' + name));
      if (live.installed.some(m => m.consent && m.alias)) names.push('huihui');
      // Only whether this Mac is signed in. Nothing is sent.
      const codex = (await list({ codex:true }, signal).catch(() => null))?.codex === true;
      return { models:[...new Set(names)], rules:!!(found && rules.crew), codex };
    },
    /** 分けるだけ。まだ何も動かさない。 */
    async plan(data, signal) {
      if (!validTeamRequest(data)) throw Error('invalid');
      const { rules } = load();
      const crew = macCrew(data, rules.crew), id = randomUUID(), path = join(root, id);
      // 稼ぐ依頼は、決まった分け方で組む。ほかは、端末の設計の席が分ける。
      const ready = earnTeam(data.goal);
      let designer = null;
      const source = ready ? writeTeam(earnTeamGoal(data.goal), ready, crew)
        : await designTeam(teamGoal(data.design), 'auto', { ...options, list, signal, crew, onEngine:e => { designer = e; } });
      signal.throwIfAborted();
      mkdirSync(root, { recursive:true, mode:0o700 });
      await draft(path, { source, crew, ...(designer ? { designer } : {}) }, { ...options, list, ...(rules.places ? { places:rules.places } : {}) });
      const job = status(path);
      return { job:id, revision:job.revision, agents:rows(job), ...(ready ? { earn:earnBrief(data.goal) } : {}) };
    },
    /** 本人が押した時だけ、採用して動かし始める。待たずに返す。 */
    async approve({ job, revision }, signal) {
      if (running.size) throw shown('先の分担が終わるまでお待ちください。');
      const path = folder(job), plan = status(path);
      if (plan.phase !== 'draft' || plan.revision !== revision) throw shown('この分担は、もう始まっています。');
      const goesOut = plan.agents.some(a => a.engine.provider === 'codex');
      let cause = null;
      if (goesOut) {
        const { rules } = load();
        cause = await unsentCause(each => ready('codex', each), signal);
        const rule = rules.outside.codex;
        const allowed = !cause && rule.ask === 'standing' && !hasPersonalMarks(plan.goal) &&
          ledger().take('codex', rule.perDay, handoffChars([{ content:plan.goal }]), rules.outside.codexCharsPerDay) > 0;
        if (!cause && !allowed) {
          const answer = await confirm(signal, CONFIRM);
          if (answer === 'unanswered' && rules.stops.unanswered !== 'stop') cause = 'unanswered';
          else if (answer !== true && answer !== 'confirmed') return null;
        }
      }
      signal.throwIfAborted();
      await approveGoalCycle({ directory:path, owner:'本人', expectedRevision:revision });
      // 本人の確認が無かった計画は、外へ送らずに、計画に書いた端末のモデルで動かす。
      const crewed = (engine, extra) => chat(engine, { ...options, list, ...extra, ...(cause ? { preflight:() => cause } : {}) });
      running.set(job, runJobs([path], { chat:crewed }).finally(() => running.delete(job)));
      return { phase:'running' };
    },
    status({ job }) {
      const path = folder(job), now = status(path), done = finished(path);
      const stopRequested = readAutonomyControl(path) === 'stop';
      const active = running.has(job);
      const phase = !active && stopRequested && ACTIVE_PHASES.has(now.phase)
        ? 'paused'
        : active ? 'running' : now.phase;
      return {
        phase,
        reason: now.reason || RECOVERY_REASONS.get(phase) || '',
        ...(stopRequested ? { stopRequested:true } : {}),
        agents:rows(now, { stopRequested }).map(a => {
          const text = done.find(d => d.role === a.role)?.text;
          return text ? { ...a, text } : a;
        }),
      };
    },
    async stop({ job }) {
      stopGoalCycle(folder(job));
      return { phase:'stopped' };
    },
    /** 試験と終了の時に、動いている分担が終わるのを待つ。 */
    idle:() => Promise.allSettled(running.values()),
  };
}
