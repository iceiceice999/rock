// Eve agents use the existing AMC local Goal cycle, receipts and stop control.
import catalog from '../data/amc/company-roles.json' with { type:'json' };
import { createHash, randomUUID } from 'node:crypto';
import { mkdirSync, realpathSync, renameSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { pathToFileURL } from 'node:url';
import { isDeepStrictEqual } from 'node:util';
import { compileEve, planEve } from '../lib/eve-language.ts';
import { checkEveAnswer, parseEveJson, runEve } from '../lib/eve-language-run.ts';
import { json, read, replayProposer } from './eve-language-files.mjs';
import { localProposer, selectedModel } from './eve-language-local.mjs';
import { pinTeam, rewriteParts, teamAdapters, teamContract, teamStatus, verifiedOutputs } from './eve-team-amc.mjs';
import { designTeam } from './eve-team-design.mjs';
import { crewStatus, warned } from './eve-crew.mjs';
import { outsideReady } from './eve-operation.mjs';
import { loadEveRules, rulesWarning } from './eve-rules.mjs';
import { crewEngine, readCrew } from '../lib/eve-crew.ts';
import { describeEveRules } from '../lib/eve-rules.ts';
import { PLAN_SCHEMA } from './amc-backward-plan.mjs';
import {
  approveGoalCycle, createGoalCycle, goalCycleStatus, readCycleJson, readGoalCycle,
  resumeGoalCycle, runGoalCycle, stopGoalCycle, writeCycleJson,
} from './amc-goal-cycle.mjs';

const mode = 'eve-local';
const artifact = 'result.json';
const isTeam = source => /^\s*(?:#[^\n]*\n\s*)*eve\s+2\b/u.test(source);
const digest = bytes => createHash('sha256').update(bytes).digest('hex');

function contract(request) {
  const { source, data, replay, model } = request;
  if (request.company !== undefined && (!isTeam(source) || typeof request.company !== 'string' ||
    !request.company.trim() || request.company.length > 100 || /\p{Cc}/u.test(request.company)))
    throw Error('Eve 2 の会社名は1〜100文字の1行で指定してください。');
  if (isTeam(source)) return teamContract(request);
  const p = compileEve(source);
  if (model !== undefined && replay !== undefined) throw Error('モデルと模擬回答は併用できません。');
  if (replay !== undefined) replayProposer(p, replay);
  const version = model === undefined ? null : selectedModel(model).digest;
  checkEveAnswer(source, data, null); // validate the complete input before creating a draft
  const criterion = '全ての' + p.key + 'について ' + p.fields.map(f => f.name).join('、') + ' が資料に一致し、未決がない。';
  const verification = '保存した表をキー別に元資料の全行と照合し、欠落、矛盾、重複、予算超過を調べる。';
  const fingerprint = digest(JSON.stringify({ request, version }));
  const plan = {
    schema: PLAN_SCHEMA, id: 'eve-' + fingerprint.slice(0, 32), instruction: p.goal,
    intent: criterion + ' 資料と実行条件の識別値 ' + fingerprint, deadline: null,
    policy: { maxAttemptsPerTask:2, maxTotalAttempts:2, maxInvocations:4, stepTimeoutMs:200000 },
    successCriteria: [{ id:'complete', criterion, verification, taskIds:['table'] }],
    tasks: [{
      id:'table', title:p.name, roleId:'DEV06', reviewerRoleId:'DEV11', execution:'local',
      scope:'端末内の資料照合。試行枠' + p.budget + '。外部操作なし。',
      dependsOn:[], steps:['Eveで担当を選び、資料の行番号とともに結果を保存する。'], durationMinutes:null,
      deliverables:[{ path:artifact, description:'照合結果、根拠、未決事項と試行履歴' }],
      acceptanceCriteria:[{ id:'evidence', criterion, verification }],
    }],
  };
  return { plan, p };
}

export async function draft(directory, request, options) {
  if (isTeam(request.source)) request = await pinTeam(request, options);
  const { plan } = contract(request);
  mkdirSync(directory, { mode:0o700 });
  if (isTeam(request.source)) writeFileSync(join(directory,'agent.eve'),request.source,{flag:'wx',mode:0o600});
  writeCycleJson(join(directory,'request.json'), request);
  return createGoalCycle({ directory, repo:directory, plan, catalog, mode, eveTeam:isTeam(request.source) });
}

function openJob(directory) {
  const state = readGoalCycle(directory);
  const request = parseEveJson(read(join(directory,'request.json'), 5_000_000));
  const { plan, p } = contract(request);
  if (p.schema === 'eve-language/2' && read(join(directory,'agent.eve')) !== request.source)
    throw Error('Eveの設計案が変更されています。新しい計画として保存してください。');
  if (state.mode !== mode || realpathSync(directory) !== state.repo || !isDeepStrictEqual(state.plan, plan))
    throw Error('AMCの計画と資料、モデル、保存場所が一致しません。');
  return { state, request, p };
}

function inspect({ source, data }, p, report) {
  const check = checkEveAnswer(source, data, report.output);
  const cost = report.trace.reduce((sum, t) => sum + p.skills.find(s => s.name === t.skill)?.cost, 0);
  const accepted = check.matched && !check.doubts.length && report.status === 'matched' &&
    isDeepStrictEqual(check.evidence, report.evidence) && cost === report.spent && cost <= p.budget;
  return { accepted, check };
}

export function eveAdapters(directory, options) {
  const { request, p } = openJob(directory);
  if (p.schema === 'eve-language/2') return teamAdapters(request,p,options);
  const { source, data, replay, model } = request;
  const first = planEve(p);
  const resolve = planEve(p, [], p.skills.filter(s => s.via === 'agent').map(s => s.name));
  const canRepair = (model !== undefined || replay !== undefined) && first?.steps.length === 1 &&
    !!resolve && first.cost + resolve.cost <= p.budget &&
    p.skills.some(s => s.name === first.steps[0] && s.via === 'agent');
  return {
    worker: {
      id:'eve-language-1', kind:mode,
      async run({ repo, attempt, feedback, signal }) {
        let report;
        if (attempt === 1) {
          let propose;
          if (model !== undefined) {
            let ask;
            propose = async req => {
              ask ??= await localProposer(model, { signal });
              return ask(req);
            };
          } else if (replay !== undefined) propose = replayProposer(p, replay);
          report = await runEve(source, data, propose, { deferFirstRepair:canRepair });
        } else {
          if (!canRepair || !feedback?.safeForLocalRework) throw Error('再計画の範囲外です。');
          // Charge the rejected call even across a stop and restart. Never repeat it.
          report = await runEve(source, data);
          report.spent += first.cost;
          report.trace.unshift(feedback.rejected);
        }
        signal.throwIfAborted();
        const tmp = join(repo,'.eve-' + randomUUID());
        writeCycleJson(tmp, report);
        renameSync(tmp, join(repo,artifact));
        return { status:'completed', summary:'照合用の結果を保存。' + report.status + '、試行枠 ' + report.spent + '/' + p.budget };
      },
    },
    reviewer: {
      id:'eve-table-verifier-1', kind:mode,
      async review({ repo, spec, attempt }) {
        const report = parseEveJson(read(join(repo,artifact), 5_000_000));
        const { accepted, check } = inspect(request, p, report);
        const rejected = report.trace[0];
        const safeForLocalRework = !accepted && canRepair && attempt === 1 && !check.doubts.length &&
          report.reason === 'replan' && !!rejected?.issue && rejected.skill === first.steps[0] && report.spent === first.cost;
        const summary = accepted ? '全行の成果と根拠が一致。本人の最終確認待ち。'
          : safeForLocalRework ? '一括回答を差し戻し。残りの枠で ' + resolve.steps.join(' → ') + ' を実行。'
          : check.doubts.length ? '資料に未決の項目が ' + check.doubts.length + ' 件あります。'
          : '照合できません。' + (report.reason || check.issue?.reason || 'evidence');
        return {
          accepted, safeForLocalRework, summary, ...(safeForLocalRework ? { rejected } : {}),
          criteria:spec.acceptanceCriteria.map(c => ({ criterionId:c.id, passed:accepted, detail:summary })),
        };
      },
    },
  };
}

export function status(directory) {
  const { state, request, p } = openJob(directory);
  const result = goalCycleStatus(state);
  if (p.schema === 'eve-language/2') return { ...result, ...teamStatus(state,p,request) };
  if (['accepted','awaiting_owner_acceptance'].includes(state.phase)) {
    const ref = state.goal.tasks[0].review.evidence[0];
    if (!/^operations\/[0-9a-f-]+\.json$/u.test(ref)) throw Error('照合記録を確認できません。');
    const receipt = readCycleJson(join(directory,ref));
    const raw = read(join(directory,artifact), 5_000_000);
    const report = parseEveJson(raw);
    if (receipt.artifacts[0].sha256 !== digest(raw) || !inspect(request, p, report).accepted)
      throw Error('照合後に成果が変更されています。');
    result.output = report.output;
    result.spent = report.spent;
  }
  return result;
}

// What each finished step returned, also when another step stopped the plan. Checked against its receipt.
export function finished(directory) {
  const { state, p } = openJob(directory);
  if (p.schema !== 'eve-language/2') return [];
  const outputs = verifiedOutputs(state,p);
  return p.children.filter(c => c.scheme === 'think' && outputs.has(c.name))
    .map(c => ({ name:c.name, role:c.role, text:outputs.get(c.name) }));
}

const NOT_YET = new Map([
  ['offline', 'この端末がネットにつながっていないので、まだ書き直せません。'],
  ['signed-out', 'Codex のログインを確かめられないので、まだ書き直せません。'],
]);
// A new draft that redoes only the steps a local model took over from Codex. The plan before it never changes.
export async function rewrite(previous, directory, { ready = outsideReady, signal = AbortSignal.timeout(20000), ...options } = {}) {
  const { state, request, p } = openJob(previous);
  if (p.schema !== 'eve-language/2' || !request.crew) throw Error('書き直しは、役割表で作った Eve 2 の計画でだけ使えます。');
  const { redo, carry } = rewriteParts(state, p);
  if (!redo.length) return { created:false, reason:'端末のモデルで続けた担当はありません。', redo:[], carried:[] };
  const carried = Object.keys(carry);
  const reason = NOT_YET.get(await Promise.resolve().then(() => ready('codex', signal)).catch(() => null));
  if (reason) return { created:false, reason, redo, carried };
  await draft(directory, {
    source:request.source, crew:request.crew, carry, rewriteOf:state.plan.id,
    ...(request.designer ? { designer:request.designer } : {}), ...(request.company ? { company:request.company } : {}),
  }, options);
  return { created:true, redo, carried };
}

// A private snapshot for Noah. Re-read each receipt and the final artifact before
// exporting. Never include source material, prompts, owner, paths or engine config.
export function companyReport(directories) {
  const rows = new Map();
  if (!directories.length || directories.length > 100) throw Error('対象は1〜100件です。');
  for (const directory of directories) {
    const { state, request, p } = openJob(directory);
    if (p.schema !== 'eve-language/2') throw Error('会社の記録には Eve 2 の依頼を指定してください。');
    const result = teamStatus(state, p, request);
    const id = state.contractHash;
    rows.set(id, {
      id, company: request.company?.trim() || state.plan.id,
      phase: state.phase, replay: request.replay !== undefined,
      at: state.history.at(-1)?.at ?? state.goal.createdAt,
      roles: result.agents.map(({role, attempts}) => ({role, attempts})),
      ...(typeof result.output === 'string' ? {output:result.output} : {}),
    });
  }
  const report = {schema:'eve-company/1', jobs:[...rows.values()]};
  if (Buffer.byteLength(JSON.stringify(report)) > 4000000) throw Error('成果が大きいため依頼を分けてください。');
  return report;
}

export async function runJobs(directories, options) {
  const results = [];
  // A repeated path or alias in this batch is the same job. Keep one result
  // per argument without competing for the same supervisor lock.
  const jobs = new Map();
  for (const [i, directory] of directories.entries()) {
    try {
      const path = realpathSync(directory);
      if (!jobs.has(path)) jobs.set(path, []);
      jobs.get(path).push(i);
    } catch (error) {
      results[i] = { directory, phase:'error', reason:error.message };
    }
  }
  const queue = [...jobs];
  let next = 0;
  async function dispatch() {
    while (next < queue.length) {
      const [directory, indices] = queue[next++];
      let result;
      try {
        await runGoalCycle({ directory, ...eveAdapters(directory, options) });
        result = status(directory);
      } catch (error) {
        result = { phase:'error', reason:error.message };
      }
      for (const i of indices) results[i] = { directory:directories[i], ...result };
    }
  }
  // Leave a second slot for independent work during inference.
  await Promise.all([dispatch(),dispatch()]);
  return results;
}

// The owner's own file: the crew when the command names none, and the places a search may read,
// and the picture model on this device.
export function standingRules(load = loadEveRules, warn = console.error) {
  const { rules, error } = load();
  if (error) {
    warn(rulesWarning(error));
    warned.add(error); // the same command does not say it again when it calls Codex
  }
  return { crew:rules.crew ?? undefined, places:rules.places, picture:rules.picture };
}
function announced(crew, warn = console.error) {
  if (crew) warn('決まりのファイルの役割表を使います。');
  return crew;
}
export function standingCrew(load = loadEveRules, warn = console.error) {
  return announced(standingRules(load, warn).crew, warn);
}
// What a new plan takes from that file. Nothing is passed when the owner wrote nothing.
const standingOptions = ({ places, picture } = {}) => ({ ...(places ? { places } : {}), ...(picture ? { picture } : {}) });
// The writing seat words the picture, so the designer hears of pictures only when that seat may do it.
export const designsPictures = (crew, picture) => !!crew && !!picture && crewEngine(crew.seats.write)?.provider !== 'huihui';

const help = [
  'node scripts/eve-amc.mjs suggest-role "TASK" [CREW] (local preview only)',
  'node scripts/eve-amc.mjs rules',
  'node scripts/eve-amc.mjs crew [qwen | huihui][+code=ollama/MODEL:TAG ...]',
  'node scripts/eve-amc.mjs goal DIR "GOAL" [--model MODEL | --crew CREW] [--company NAME]',
  'node scripts/eve-amc.mjs init DIR TEAM.eve [--model MODEL | --crew CREW | --replay ANSWERS.json] [--company NAME]',
  'node scripts/eve-amc.mjs init DIR FILE.eve INPUT.json [--model MODEL | --replay ANSWERS.json]',
  'node scripts/eve-amc.mjs rewrite DIR NEW_DIR',
  'node scripts/eve-amc.mjs approve DIR REVISION OWNER',
  'node scripts/eve-amc.mjs run DIR [DIR ...]',
  'node scripts/eve-amc.mjs timeline DIR [DIR ...]',
  'node scripts/eve-amc.mjs status DIR | stop DIR | resume DIR REVISION',
].join('\n');

async function main([command, directory, ...args]) {
  if (command === '--help') return console.log(help);
  if (command === 'suggest-role') {
    if (!directory?.trim() || directory.length > 1200 || args.length > 1) throw Error(help);
    const { readFileSync } = await import('node:fs');
    const { CREW_WORK, CREW_WORK_LABEL } = await import('../lib/eve-crew.ts');
    const file = new URL('../work/eve-role/student.json', import.meta.url);
    const model = JSON.parse(readFileSync(file, 'utf8'));
    if (model.schema !== 'eve-role-preview/1' || !isDeepStrictEqual(model.roles, CREW_WORK))
      throw Error('役割表と学習版が一致しません');
    const crew = readCrew(args[0] ?? 'qwen');
    const text = directory.trim();
    const features = new Set([...text.matchAll(/./gu)].flatMap(({index}) =>
      [1,2,3].map(n => text.slice(index, index+n))));
    const scores = CREW_WORK.map(() => 0);
    for (const word of features) {
      if (!Object.hasOwn(model.weights, word)) continue;
      model.weights[word].forEach((v,i) => { scores[i] += v; });
    }
    const [first,second] = CREW_WORK.map((role,i) => ({role,score:scores[i]})).sort((a,b) => b.score-a.score);
    // Uncalibrated margin for suggestions only. Never dispatch a job.
    const role = first.score - second.score >= 1 ? first.role : null;
    return console.log(JSON.stringify({preview:true, role, label:role ? CREW_WORK_LABEL[role] : '判断保留',
      seat:role ? crew.seats[role] : null, corpus:model.corpus},null,2));
  }
  if (command === 'crew' && !args.length) {
    const rows = await crewStatus(readCrew(directory ?? 'qwen'));
    if (rows.some(row => !row.ready)) process.exitCode = 3;
    return console.log(JSON.stringify(rows,null,2));
  }
  if (command === 'rules' && directory === undefined) {
    const { path, found, error, rules } = loadEveRules();
    if (error) process.exitCode = 2;
    return console.log(JSON.stringify({ path, found, ...(error ? { error } : {}), rules:describeEveRules(rules) },null,2));
  }
  if (!directory || command === 'rules') throw Error(help);
  if (command === 'timeline') return console.log(JSON.stringify(companyReport([directory,...args])));
  let identity = {};
  if (['init','goal'].includes(command) && args.length >= 3 && args.at(-2) === '--company') {
    identity = {company:args.at(-1).trim()};
    args.splice(-2);
  }
  if (command === 'goal') {
    if (args.length !== 1 && !(args.length === 3 && ['--model','--crew'].includes(args[1]))) throw Error(help);
    const chosen = args[1] === '--crew' ? readCrew(args[2]) : undefined;
    // Without a crew no step searches, so --model never needs the file.
    const standing = args[1] === '--model' ? undefined : standingRules();
    const crew = chosen ?? announced(standing?.crew);
    const model = crew ? undefined : args[2] ?? 'auto';
    let designer;
    const source = await designTeam(args[0],model,{crew,picture:designsPictures(crew,standing?.picture),onEngine:e=>{designer=e;},
      onSwitch:row=>{designer={...designer,switched:row.message}; console.error(row.message);}});
    await draft(directory,{source,...(crew ? {crew} : {model}),designer,...identity},standingOptions(standing));
  } else if (command === 'init') {
    if (!args.length) throw Error(help);
    const source = read(args.shift());
    const team = isTeam(source);
    if (!team && !args.length) throw Error(help);
    const request = team ? {source} : {source,data:json(args.shift())};
    if (args.length && !(args.length === 2 && ['--model','--replay',...(team ? ['--crew'] : [])].includes(args[0]))) throw Error(help);
    let standing;
    if (args[0] === '--model') request.model = args[1];
    else if (args[0] === '--crew') {
      request.crew = readCrew(args[1]);
      standing = standingRules();
    }
    else if (args[0] === '--replay') request.replay = json(args[1]);
    else if (team) {
      standing = standingRules();
      const crew = announced(standing.crew);
      if (crew) request.crew = crew;
      else request.model = 'auto';
    }
    await draft(directory, {...request,...identity}, standingOptions(standing));
  } else if (command === 'rewrite') {
    if (args.length !== 1 || !args[0]) throw Error(help);
    const { created, reason, redo, carried } = await rewrite(directory, args[0], standingOptions(standingRules()));
    if (!created) {
      process.exitCode = 3;
      return console.log(JSON.stringify({ created, reason },null,2));
    }
    console.error('書き直しの下書きを作りました。書き直す担当 ' + redo.length + ' 人、引き継ぐ担当 ' + carried.length + ' 人。採用は approve で行います。');
    directory = args[0];
  } else if (command === 'run') {
    const results = await runJobs([directory,...args]);
    if (results.some(r => ['error','handoff'].includes(r.phase))) process.exitCode = 1;
    else if (results.some(r => !['accepted','awaiting_owner_acceptance'].includes(r.phase))) process.exitCode = 3;
    return console.log(JSON.stringify(results,null,2));
  } else {
    openJob(directory);
    if (command === 'approve' && args.length === 2 && /^\d+$/u.test(args[0]))
      await approveGoalCycle({ directory, expectedRevision:Number(args[0]), owner:args[1] });
    else if (command === 'stop' && !args.length) stopGoalCycle(directory);
    else if (command === 'resume' && args.length === 1 && /^\d+$/u.test(args[0]))
      await resumeGoalCycle({ directory, expectedRevision:Number(args[0]) });
    else if (command !== 'status' || args.length) throw Error(help);
  }
  console.log(JSON.stringify(status(directory),null,2));
}

// Bundled into Eve for Mac, import.meta.main is false and the command line stays out.
if (import.meta.main !== false && process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
  main(process.argv.slice(2)).catch(error => { console.error(error.message); process.exitCode = 2; });
}
