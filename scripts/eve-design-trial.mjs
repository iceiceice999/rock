#!/usr/bin/env node
// 設計の席を、役割表どうしで比べるコマンド。--out で渡されたフォルダだけに書く。モデルを呼ぶのは designTeam だけ。
import { createHash, randomBytes } from 'node:crypto';
import { existsSync, mkdirSync, readFileSync, realpathSync, renameSync, rmSync, writeFileSync } from 'node:fs';
import path from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';
import { parseArgs } from 'node:util';
import { crewEngine } from '../lib/eve-crew.ts';
import {
  aggregateTrial, blindDesigns, checkDesign, newTrialRun, packetMarkdown, readTrialCrews, readTrialGoals, readTrialRun, trialReason, trialSummary,
} from '../lib/eve-design-trial.ts';
import { crewChat } from './eve-crew.mjs';
import { designTeam } from './eve-team-design.mjs';

const ROOT = realpathSync(fileURLToPath(new URL('..', import.meta.url)));
const GOALS = path.join(ROOT, 'data/eve-design-trial/goals.json');
const COMMANDS = {
  run: { run, options:['crews','goals','limit','goal'] },
  blind: { run:blind, options:['seed'] },
  aggregate: { run:aggregate, options:['sheet'] },
};
const USAGE = '使い方: node scripts/eve-design-trial.mjs run|blind|aggregate --out <フォルダ>。run は --crews・--goals・--limit・--goal、blind は --seed、aggregate は --sheet も使えます。';

function readText(file) {
  try { return readFileSync(file, 'utf8'); } catch { throw Error(file + ' を読めません。'); }
}
function parse(text, file) {
  try { return JSON.parse(text); } catch { throw Error(file + ' はJSONではありません。'); }
}
const readJson = file => parse(readText(file), file);

// A folder that does not exist yet still resolves through links in its nearest real parent.
function realTarget(file) {
  const target = path.resolve(file);
  if (existsSync(target)) return realpathSync(target);
  const parent = path.dirname(target);
  return parent === target ? target : path.join(realTarget(parent), path.basename(target));
}
function outside(folder) {
  const target = realTarget(folder);
  const relative = path.relative(ROOT, target);
  if (relative !== '..' && !relative.startsWith('..' + path.sep) && !path.isAbsolute(relative))
    throw Error('リポジトリの外のフォルダを指定してください。');
  return target;
}
function save(out, name, value) {
  const file = path.join(out, name);
  const temporary = file + '.' + process.pid + '.tmp';
  try {
    writeFileSync(temporary, typeof value === 'string' ? value : JSON.stringify(value, null, 2) + '\n', { flag:'wx', mode:0o600 });
    renameSync(temporary, file);
  } catch {
    rmSync(temporary, { force:true });
    throw Error(file + ' に書けません。');
  }
}

async function designRow(goal, crew, options) {
  let engine = null, calls = 0, last = null;
  const started = performance.now();
  const row = (state, rest) => ({ goal:goal.id, crew:crew.name, state, calls, ms:Math.round(performance.now() - started),
    engine:engine && { seat:engine.seat, provider:engine.provider, model:engine.model, digest:engine.digest }, ...rest });
  try {
    const source = await designTeam(goal.text, undefined, {
      ...options, crew,
      onEngine:picked => { engine = picked; },
      chat:(picked, given) => {
        const ask = (options.chat ?? crewChat)(picked, given);
        return async (messages, schema) => { calls++; last = await ask(messages, schema); return last; };
      },
    });
    const { agents, ...check } = checkDesign(goal, last);
    return row('designed', { plan:last, source, check:{ agents, firstTry:calls === 1, ...check } });
  } catch (error) {
    // Counted once. A refused goal is never sent to another crew or model.
    return row(error.refused === true ? 'refused' : engine ? 'failed' : 'not-ready',
      { reason:trialReason(error.message, goal.text), plan:null });
  }
}

async function run(out, values, options) {
  const crews = readTrialCrews(values.crews ?? 'qwen,huihui');
  const names = crews.map(crew => crew.name);
  const goalsFile = values.goals ?? GOALS;
  const text = readText(goalsFile);
  const { goals } = readTrialGoals(parse(text, goalsFile));
  if (values.limit !== undefined && !/^[1-9]\d?$/u.test(values.limit)) throw Error('--limit は1〜99の整数にしてください。');
  const chosen = goals.filter(goal => values.goal === undefined || goal.id === values.goal).slice(0, values.limit && Number(values.limit));
  if (!chosen.length) throw Error('--goal のidの目標がありません。');

  const sha = createHash('sha256').update(text).digest('hex');
  const file = path.join(out, 'run.json');
  const state = existsSync(file) ? readTrialRun(readJson(file)) : newTrialRun(sha, names);
  if (state.goalsSha256 !== sha || JSON.stringify(state.crews) !== JSON.stringify(names))
    throw Error('別の条件の結果があります。新しいフォルダを指定してください。');
  try { mkdirSync(out, { recursive:true, mode:0o700 }); } catch { throw Error(out + ' を作れません。'); }
  if (crews.some(crew => crewEngine(crew.seats.design).external))
    (options.warn ?? console.error)('設計の席が Codex の役割表は、目標の文が Codex へ送られます。');

  const order = row => goals.findIndex(goal => goal.id === row.goal) * crews.length + names.indexOf(row.crew);
  for (const goal of chosen) for (const crew of crews) {
    const old = state.rows.findIndex(row => row.goal === goal.id && row.crew === crew.name);
    if (old >= 0 && state.rows[old].state !== 'not-ready') continue;
    const row = await designRow(goal, crew, options);
    if (old >= 0) state.rows[old] = row; else state.rows.push(row);
    state.rows.sort((a, b) => order(a) - order(b));
    save(out, 'run.json', state);
  }
  const lines = ['目標 ' + new Set(state.rows.map(row => row.goal)).size + ' 個。役割表 ' + names.length + ' つ（基準は ' + names[0] + '）。'];
  for (const name of names) {
    const rows = state.rows.filter(row => row.crew === name);
    const count = wanted => rows.filter(row => row.state === wanted).length;
    lines.push(name + ': 設計できた ' + count('designed') + '・1 回で通った ' + rows.filter(row => row.check?.firstTry).length +
      '・断った ' + count('refused') + '・作れなかった ' + count('failed') + '・準備なし ' + count('not-ready'));
    for (const reason of new Set(rows.filter(row => row.state === 'not-ready').map(row => row.reason))) lines.push('  準備なしの理由: ' + reason);
  }
  return lines.join('\n');
}

function blind(out, values) {
  const state = readTrialRun(readJson(path.join(out, 'run.json')));
  if (['packet.json','packet.md','key.json','sheet.json'].some(name => existsSync(path.join(out, name))))
    throw Error('もう作者を隠した物があります。');
  const { packet, key, sheet } = blindDesigns(state, values.seed ?? randomBytes(32).toString('hex'));
  save(out, 'packet.json', packet);
  save(out, 'packet.md', packetMarkdown(packet));
  save(out, 'key.json', key);
  save(out, 'sheet.json', sheet);
  return '目標 ' + packet.goals.length + ' 個の設計の作者を隠しました。packet.md を読み、sheet.json に点を付けてください。key.json は、付け終わるまで開かないでください。';
}

function aggregate(out, values) {
  const result = aggregateTrial(readTrialRun(readJson(path.join(out, 'run.json'))), readJson(path.join(out, 'key.json')),
    values.sheet === undefined ? undefined : readJson(values.sheet));
  save(out, 'result.json', result);
  return trialSummary(result).join('\n');
}

export async function trialCommand(args, options = {}) {
  const [name, ...rest] = args;
  if (!Object.hasOwn(COMMANDS, name ?? '')) throw Error(USAGE);
  const command = COMMANDS[name];
  let values;
  try {
    ({ values } = parseArgs({ args:rest, options:Object.fromEntries(['out', ...command.options].map(key => [key, { type:'string' }])) }));
  } catch { throw Error(USAGE); }
  if (!values.out) throw Error('--out のフォルダを指定してください。');
  return command.run(outside(values.out), values, options);
}

if (process.argv[1] && import.meta.url === pathToFileURL(realpathSync(process.argv[1])).href) {
  try { console.log(await trialCommand(process.argv.slice(2))); } catch (error) {
    console.error(String(error.message).replace(/\s+/gu, ' '));
    process.exitCode = 2;
  }
}
