// Local rotation only. Goal approval, implementation and independent acceptance
// stay with AMC. No command in the queue or a receipt is executed.
import { execFileSync } from 'node:child_process';
import { randomUUID } from 'node:crypto';
import {
  existsSync,
  mkdirSync,
  realpathSync,
  renameSync,
  lstatSync,
} from 'node:fs';
import { join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import {
  withAutonomyLock,
  recoverLocalSupervisorLock,
} from './amc-autonomy-store.mjs';
import { readCycleJson, writeCycleJson } from './amc-goal-cycle.mjs';
import { inventory, plan } from './amc-owners.mjs';
import {
  nextUnit,
  interval,
  decisionsFor,
  blockedPaths,
} from './amc-patrol-watch.mjs';
import { root } from './map.mjs';

const ensure = (valid, message) => {
  if (!valid) throw new Error(message);
};
const git = (...args) =>
  execFileSync('git', args, {
    cwd: root,
    encoding: 'utf8',
    maxBuffer: 16_000_000,
  }).trimEnd();
const clean = () => !git('status', '--porcelain', '--untracked-files=normal');
const stateDir = join(root, 'work', 'amc-patrol');
const record = (path, value) => {
  const temp = path + '.' + randomUUID();
  writeCycleJson(temp, value);
  renameSync(temp, path);
};
export function startState(now) {
  return {
    schema: 'amc-patrol/1',
    paused: false,
    turn: 0,
    active: null,
    owners: {},
    visits: {},
    decisions: [],
    recent: [],
    lastContact: now,
  };
}
function load(directory) {
  const state = readCycleJson(join(directory, 'patrol.json'));
  ensure(
    state.schema === 'amc-patrol/1' &&
      typeof state.paused === 'boolean' &&
      Number.isSafeInteger(state.turn) &&
      Object.hasOwn(state, 'active') &&
      (state.active === null || typeof state.active?.id === 'string') &&
      Array.isArray(state.decisions) &&
      Array.isArray(state.recent),
    '巡回記録の状態を確認してください',
  );
  return state;
}
export function rotation(index) {
  const units = new Map();
  for (const row of index.paths.values()) {
    if (row.mode !== 'assigned') continue;
    const { unit, roleId, kind, path } = row;
    if (!units.has(unit)) units.set(unit, { unit, roleId, kind, paths: [] });
    units.get(unit).paths.push(path);
  }
  // Sections of large areas (OS, UI, etc.) must not wait hundreds of rounds.
  return [...units.values()].flatMap((item) =>
    Array.from({ length: Math.ceil(item.paths.length / 16) }, (_, i) => ({
      ...item,
      unit: i === 0 ? item.unit : item.unit + '#' + i,
      scope: item.unit,
      paths: item.paths.slice(i * 16, i * 16 + 16),
    })),
  );
}
export function claim(state, index, head, now) {
  const next = nextUnit(state, rotation(index), now);
  if (next.phase !== 'ready') return next;
  const routed = plan(index, next.paths);
  const task = routed.tasks[0];
  ensure(
    task &&
      !routed.handoffs.length &&
      routed.tasks.every((row) => row.owner === task.owner),
    '担当を再照合してください',
  );
  state.lastContact = now;
  state.active = {
    ...task,
    unit: next.unit,
    scope: task.unit,
    id: randomUUID(),
    head,
    started: now,
    ...(next.decision && { decision: next.decision }),
  };
  if (routed.tasks.length > 1)
    extend(state, index, state.active.id, next.paths, now);
  return { phase: 'claimed', task: state.active };
}
export function extend(state, index, id, paths, now = Date.now()) {
  const task = state.active;
  ensure(
    !state.paused && task?.id === id && paths.length,
    '対象の任務を確認してください',
  );
  const assigned = plan(index, paths);
  const held = blockedPaths(state, now);
  ensure(
    !assigned.handoffs.length &&
      assigned.tasks.every(
        (row) =>
          row.owner === task.owner &&
          !row.paths.some((p) => held.has(p)) &&
          !state.decisions.some(
            (d) =>
              d.unit !== task.unit &&
              row.paths.some((path) => d.paths.includes(path)),
          ),
      ),
    '待機中・別担当・共有・保護パスは同じ任務で編集できません',
  );
  for (const row of assigned.tasks) {
    task.paths = [...new Set([...task.paths, ...row.paths])];
    task.checks = [...new Set([...task.checks, ...row.checks])];
    if (row.reviewerRoleId === 'DEV10') {
      task.reviewerRoleId = row.reviewerRoleId;
      task.reviewer = row.reviewer;
    }
  }
  return task;
}
const textField = (s) =>
  typeof s === 'string' && s.trim().length > 0 && s.length <= 600;

export function finish(
  state,
  id,
  result,
  summary,
  details,
  now,
  commit = null,
) {
  const task = state.active;
  ensure(task && task.id === id, '任務ID不一致または報告済み');
  ensure(
    ['checked', 'reviewed', 'blocked', 'choice'].includes(result) &&
      textField(summary),
    '結果と根拠を指定してください',
  );
  ensure(
    !state.paused || result === 'blocked',
    '停止中は中断の記録だけ可能です',
  );
  if (result === 'reviewed') {
    const [reviewer, sha] = details;
    ensure(
      reviewer === task.reviewer &&
        reviewer !== task.owner &&
        details.length === 2,
      '指定された別担当の検収が必要です',
    );
    ensure(
      commit &&
        /^[a-f0-9]{40}$/.test(sha) &&
        commit.sha === sha &&
        commit.parent === task.head &&
        commit.paths.some((path) => task.paths.includes(path)) &&
        commit.paths.every(
          (path) =>
            task.paths.includes(path) &&
            !/^scripts\/(?:amc-|map\.mjs)/.test(path),
        ),
      '検収版または変更範囲が不一致です',
    );
  } else if (result === 'choice') {
    ensure(
      details.length === 2 &&
        details.every(textField) &&
        details[0] !== details[1],
      '選択肢を2つ指定してください',
    );
  } else ensure(details.length === 0, '余分な引数です');

  const { unit, roleId, owner, reviewer, paths, started } = task;
  const path = commit?.paths[0] ?? paths[0];
  if (result !== 'blocked')
    state.decisions = state.decisions.filter((d) => d.unit !== unit);
  if (result === 'choice')
    state.decisions.push({
      id,
      unit,
      roleId,
      path,
      paths,
      summary,
      A: details[0],
      B: details[1],
    });
  state.turn++;
  state.owners[roleId] = state.turn;
  state.visits[unit] = {
    turn: state.turn,
    ...(result === 'blocked' && { paths }),
    retryAfter: result === 'blocked' ? now + interval * 6 : 0,
  };
  const receipt = {
    id,
    unit,
    path,
    owner,
    started,
    ended: now,
    result,
    summary,
    ...(result === 'reviewed' && { reviewer, sha: commit.sha }),
  };
  state.recent = [receipt, ...state.recent.slice(0, 49)];
  state.lastContact = now;
  state.active = null;
  return receipt;
}
export function choose(state, id, answer) {
  const decision = state.decisions.find((d) => d.id === id);
  ensure(
    decision &&
      (!decision.answer || answer === 'skip') &&
      ['A', 'B', 'skip'].includes(answer),
    '未回答の選択と A / B / skip が必要です',
  );
  if (answer === 'skip') {
    state.decisions = state.decisions.filter((d) => d !== decision);
  } else decision.answer = answer;
  return { id, answer };
}

function checkedCommit(sha) {
  ensure(/^[a-f0-9]{40}$/.test(sha), '検収した commit SHA を指定してください');
  ensure(
    git('rev-parse', 'HEAD') === sha,
    '検収したコミットと作業版が異なります',
  );
  return {
    sha,
    parent: git('show', '-s', '--format=%P', sha),
    paths: git(
      'diff-tree',
      '-r',
      '--no-renames',
      '--no-commit-id',
      '--name-only',
      '-z',
      sha,
    )
      .split('\0')
      .filter(Boolean),
  };
}

export async function run([command = 'status', ...args]) {
  const file = join(stateDir, 'patrol.json');
  if (command === 'init') mkdirSync(stateDir, { recursive: true, mode: 0o700 });
  ensure(
    existsSync(stateDir) &&
      realpathSync(stateDir) === stateDir &&
      (lstatSync(stateDir).mode & 0o077) === 0,
    '専用の私有ディレクトリを確認してください。初回は init',
  );
  if (command === 'recover') return recoverLocalSupervisorLock(stateDir, load);
  return withAutonomyLock(stateDir, () => {
    const now = Date.now();
    const state =
      command === 'init' && !existsSync(file)
        ? startState(now)
        : load(stateDir);
    const [id, result, summary, ...details] = args;
    let output;
    if (['pause', 'resume'].includes(command)) {
      state.paused = command === 'pause';
      output = { paused: state.paused, active: state.active?.id ?? null };
    } else if (command === 'choose') output = choose(state, id, result);
    else if (command === 'report') {
      const commit = result === 'reviewed' ? checkedCommit(details[1]) : null;
      if (result !== 'blocked')
        ensure(
          clean() &&
            (commit || git('rev-parse', 'HEAD') === state.active?.head),
          '要照合の変更があります',
        );
      output = finish(state, id, result, summary, details, now, commit);
    } else if (command === 'extend')
      output = extend(state, inventory(), id, args.slice(1));
    else {
      ensure(
        ['status', 'init', 'claim'].includes(command) && !args.length,
        'init | status | claim | extend | report | choose | pause | resume | recover',
      );
      const index = inventory();
      const units = rotation(index);
      const head = git('rev-parse', 'HEAD');
      const next = nextUnit(state, units, now);
      if (command === 'claim') {
        if (next.phase === 'ready')
          ensure(
            clean() && git('rev-parse', 'origin/main') === head,
            '新しい任務の前に作業差分と origin/main を照合してください',
          );
        output = claim(state, index, head, now);
      } else {
        const path = join(stateDir, 'pulse.json');
        const pulse = existsSync(path) ? readCycleJson(path) : null;
        output = {
          head,
          units: units.length,
          turn: state.turn,
          paused: state.paused,
          next,
          active: state.active,
          pending: decisionsFor(state, units),
          recent: state.recent.slice(0, 5),
          monitor: pulse
            ? {
                ...pulse,
                fresh:
                  now - pulse.at < 150_000 &&
                  pulse.head === head &&
                  pulse.turn === state.turn,
              }
            : null,
        };
      }
      if (command === 'status') return output;
      record(join(stateDir, 'units.json'), { units, head });
    }
    record(file, state);
    return output;
  });
}
if (
  process.argv[1] &&
  resolve(process.argv[1]) === fileURLToPath(import.meta.url)
) {
  try {
    console.log(JSON.stringify(await run(process.argv.slice(2)), null, 2));
  } catch (error) {
    console.error(error.message);
    process.exitCode = 1;
  }
}
