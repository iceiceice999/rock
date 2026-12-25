// An unattended repair never goes straight to main. It becomes a pull request,
// and is merged on a later round only after every check on that exact commit.
// `api` is passed in, so tests never reach GitHub.
import { ok } from 'node:assert/strict';
import { neverAuto } from './amc-repair.mjs';

// 候補 (a proposal, not a number the owner chose).
export const dailyPullRequests = 5;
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
  ok(!neverAuto(path), '自動で直さないファイルです');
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
  // GitHub does not start pull_request checks for a pull request opened with
  // the workflow's own token. Without this it would wait for ever.
  await api('actions/workflows/ci.yml/dispatches', { ref: item.branch });
}

export function checksPassed({ total_count: total, check_runs: runs }, legacy) {
  return (
    Array.isArray(runs) &&
    runs.length === total &&
    runs.some((run) => run.name === 'verify' && run.conclusion === 'success') &&
    runs.every(
      (run) =>
        run.status === 'completed' &&
        ['success', 'skipped', 'neutral'].includes(run.conclusion),
    ) &&
    (legacy.total_count === 0 || legacy.state === 'success')
  );
}

/** Looks at the waiting pull requests once. Returns how many were merged. */
export async function settlePullRequests(api, state) {
  let merged = 0;
  for (const item of (state.prs ?? []).filter(waiting)) {
    if (!item.number) {
      const found = await api(
        'pulls?state=all&base=main&head=' +
          encodeURIComponent('iceiceice999:' + item.branch),
      );
      if (!found.length) {
        item.state = 'failed';
        continue;
      }
      item.number = found[0].number;
      item.state = 'open';
    }
    const pull = await api('pulls/' + item.number);
    if (pull.merged || pull.state !== 'open') {
      item.state = pull.merged ? 'merged' : 'closed';
      continue;
    }
    // Someone pushed to it, took it over, or main changed the same file.
    if (
      pull.head.sha !== item.sha ||
      pull.base.ref !== 'main' ||
      pull.draft ||
      pull.mergeable !== true ||
      !item.reviewer ||
      item.owner === item.reviewer ||
      neverAuto(item.path)
    )
      continue;
    const checks = await api(
      'commits/' + item.sha + '/check-runs?per_page=100',
    );
    const legacy = await api('commits/' + item.sha + '/status');
    if (!checksPassed(checks, legacy)) continue;
    const current = await api(
      'contents/' +
        item.path.split('/').map(encodeURIComponent).join('/') +
        '?ref=main',
    );
    if (current.sha !== item.blob) continue;
    await api(
      'pulls/' + item.number + '/merge',
      { sha: item.sha, merge_method: 'merge' },
      'PUT',
    );
    item.state = 'merged';
    merged++;
  }
  return merged;
}
