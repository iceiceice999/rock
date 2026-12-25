// An unattended repair never goes straight to main. It becomes a pull request,
// and is merged on a later round only after every check on that exact commit.
// `api` is passed in, so tests never reach GitHub.
import { ok } from 'node:assert/strict';
import { autoPlace } from './amc-repair.mjs';

// 候補 (a proposal, not a number the owner chose).
export const dailyPullRequests = 5;
export const waitingDays = 3;
const day = 24 * 60 * 60_000;
const waiting = (item) => ['opening', 'open'].includes(item.state);

// Any 24 hours, so a calendar day in any time zone cannot exceed it either.
export function pullRequestsLeft(state, now) {
  const recent = (state.prs ?? []).filter((item) => now - item.at < day);
  return Math.max(0, dailyPullRequests - recent.length);
}

// Written to the ledger before anything is opened: a run that dies half way
// still counts against the day and the next round can find its branch.
export function reservePullRequest(state, info, { id, sha, blob, kind }, now) {
  const { path, owner, reviewer } = info;
  ok(owner && reviewer && owner !== reviewer, '別の担当の検収が必要です');
  ok(autoPlace(kind, path), '自動で直さないファイルです');
  ok(/^[a-f0-9]{40}$/.test(sha) && /^[\w-]{1,64}$/.test(id));
  ok(pullRequestsLeft(state, now) > 0, '1 日の PR の上限です');
  const item = {
    id,
    branch: 'codex/amc-auto-' + id,
    state: 'opening',
    at: now,
    path,
    kind,
    owner,
    reviewer,
    sha,
    blob,
  };
  const old = state.prs ?? [];
  ok(!old.some((row) => row.id === id), '同じ任務の PR があります');
  state.prs = [
    item,
    ...old.filter((row, i) => i < 49 || waiting(row) || now - row.at < day),
  ];
  return item;
}

export async function openPullRequest(api, item) {
  await api('git/refs', { ref: 'refs/heads/' + item.branch, sha: item.sha });
  const pull = await api('pulls', {
    title: 'AMC の自動の直し（' + item.kind + '）: ' + item.path,
    head: item.branch,
    base: 'main',
    body: [
      '人が見ていない時に、AMC の巡回が 1 か所だけ直しました。',
      '',
      '- ファイル: `' + item.path + '`',
      '- 種類: `' + item.kind + '`',
      '- 作った担当: `' + item.owner + '`',
      '- 検収した担当: `' + item.reviewer + '`',
      '',
      '全部の検査が通った時だけ、次の巡回が main に入れます。',
    ].join('\n'),
  });
  item.number = pull.number;
  item.state = 'open';
  await startChecks(api, item);
}

// GitHub does not start pull_request checks for a pull request opened with
// the workflow's own token. Without this it would wait for ever.
function startChecks(api, item) {
  return api('actions/workflows/ci.yml/dispatches', { ref: item.branch });
}

// Every check that must be there and succeed. Only ci.yml can be started with
// the patrol's own token today (it is the one workflow openPullRequest starts).
// The others (spider, release signing) start on pull_request, which GitHub does
// not fire for that token. Add a name here only once something starts it on the
// branch, otherwise no pull request can ever be merged.
export const requiredChecks = Object.freeze(['verify']);

export function checksPassed({ total_count: total, check_runs: runs }, legacy) {
  return (
    Array.isArray(runs) &&
    runs.length === total &&
    requiredChecks.every((name) => {
      const same = runs.filter((run) => run.name === name);
      return same.length && same.every((run) => run.conclusion === 'success');
    }) &&
    runs.every(
      (run) =>
        run.status === 'completed' &&
        ['success', 'skipped', 'neutral'].includes(run.conclusion),
    ) &&
    (legacy.total_count === 0 || legacy.state === 'success')
  );
}

// 人の確認待ち. AMC does not touch it again: it stays open for a person, and is
// never closed, deleted or brought up to date by the patrol.
function toPerson(item, reason) {
  item.state = 'person';
  item.reason = reason;
}

// One look at one pull request. `at` names the step, for the record of a failure.
async function settleOne(api, item, expired, at) {
  if (!item.number) {
    at('find');
    const found = await api(
      'pulls?state=all&base=main&head=' +
        encodeURIComponent('iceiceice999:' + item.branch),
    );
    if (!found.length) {
      item.state = 'failed';
      return false;
    }
    item.number = found[0].number;
    item.state = 'open';
  }
  at('pull');
  const pull = await api('pulls/' + item.number);
  if (pull.merged || pull.state !== 'open') {
    item.state = pull.merged ? 'merged' : 'closed';
    return false;
  }
  // Someone pushed to it, took it over, or main changed the same file.
  if (
    expired ||
    pull.head.sha !== item.sha ||
    pull.base.ref !== 'main' ||
    pull.draft ||
    pull.mergeable !== true ||
    !item.reviewer ||
    item.owner === item.reviewer ||
    !autoPlace(item.kind, item.path)
  )
    return false;
  at('checks');
  const checks = await api('commits/' + item.sha + '/check-runs?per_page=100');
  const legacy = await api('commits/' + item.sha + '/status');
  if (
    checks.check_runs.length === checks.total_count &&
    !checks.check_runs.some((run) => run.name === 'verify')
  ) {
    // The start that follows opening it was lost.
    at('dispatch');
    await startChecks(api, item);
    return false;
  }
  if (!checksPassed(checks, legacy)) return false;
  at('base');
  const current = await api(
    'contents/' +
      item.path.split('/').map(encodeURIComponent).join('/') +
      '?ref=main',
  );
  // The checks ran on this commit, so its parent is the main they covered.
  // main is read last, right before the merge.
  const commit = await api('git/commits/' + item.sha);
  const main = await api('git/ref/heads/main');
  if (
    commit.parents.length !== 1 ||
    commit.parents[0].sha !== main.object.sha
  ) {
    toPerson(item, 'main が進み、最新の main で検査していない');
    return false;
  }
  if (current.sha !== item.blob) return false;
  at('merge');
  await api(
    'pulls/' + item.number + '/merge',
    { sha: item.sha, merge_method: 'merge' },
    'PUT',
  );
  item.state = 'merged';
  return true;
}

/** Looks at the waiting pull requests once. Returns how many were merged. */
export async function settlePullRequests(api, state, now) {
  let merged = 0;
  for (const item of (state.prs ?? []).filter(waiting)) {
    const expired = now - item.at >= waitingDays * day;
    let step;
    try {
      const done = await settleOne(api, item, expired, (name) => (step = name));
      delete item.error;
      if (done) merged++;
    } catch {
      // Only the step, next to the number. One failure never stops the others.
      item.error = step;
    }
    if (expired && waiting(item))
      toPerson(item, waitingDays + ' 日たっても入らない');
  }
  return merged;
}
