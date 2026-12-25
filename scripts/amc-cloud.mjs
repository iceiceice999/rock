// Run only from the default branch. The analysis job never gets a write token.
// A fresh job revalidates the exact edit before any write to main.
import { deepStrictEqual, ok } from 'node:assert/strict';
import { readFileSync, writeFileSync, appendFileSync } from 'node:fs';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { inventory } from './amc-owners.mjs';
import { finish } from './amc-patrol.mjs';
import {
  rev,
  sourceAt,
  eligible,
  excerpt,
  safeChange,
  applyEdit,
  investigate,
  answerDecision,
} from './amc-eve-patrol.mjs';
import { cloudModels, withModel } from './amc-cloud-inference.mjs';
import {
  applyRepair,
  autoEligible,
  findRepair,
  repairKinds,
} from './amc-repair.mjs';
import {
  openPullRequest,
  pullRequestsLeft,
  reservePullRequest,
  settlePullRequests,
} from './amc-repair-pr.mjs';

const repo = 'iceiceice999/rock',
  branch = 'codex/amc-cloud-state';
const e = process.env;
const file = () => join(e.RUNNER_TEMP, 'amc-plan.json');
async function api(path, body, method = 'POST') {
  const res = await fetch('https://api.github.com/repos/' + repo + '/' + path, {
    method: body ? method : 'GET',
    signal: AbortSignal.timeout(30000),
    redirect: 'error',
    headers: {
      Authorization: 'Bearer ' + e.GH_TOKEN,
      Accept: 'application/vnd.github+json',
      'Content-Type': 'application/json',
    },
    ...(body && { body: JSON.stringify(body) }),
  });
  if (!res.ok)
    throw Error('GitHub ' + path.split('/')[0] + ' HTTP ' + res.status);
  return res.status === 204 ? null : res.json();
}
async function readState() {
  const resp = await api(
    'contents/patrol.json?ref=' + encodeURIComponent(branch),
  );
  const state = JSON.parse(Buffer.from(resp.content, 'base64').toString());
  ok(state.schema === 'amc-eve/1' && !state.patrol.active);
  if (state.publishing) {
    const { commit, previous } = state.publishing;
    const { status } = await api('compare/' + commit + '...main');
    // The write may have landed even when the runner lost the final response.
    if (!['ahead', 'identical'].includes(status)) {
      const last = await api('contents/patrol.json?ref=' + previous);
      const prev = JSON.parse(Buffer.from(last.content, 'base64').toString());
      ok(!prev.publishing && !prev.patrol.active);
      return { sha: resp.sha, state: prev, recovered: true };
    }
    delete state.publishing;
    return { sha: resp.sha, state, recovered: true };
  }
  return { sha: resp.sha, state };
}
function summary(state, outcome) {
  const data = outcome.info ?? state.history[0];
  // Only fixed keys and text in an indented block. Never emit model text as a workflow command.
  const text = [
    '## Eve と AMC',
    '',
    '巡回 ' +
      state.patrol.turn +
      ' 回、選択待ち ' +
      state.patrol.decisions.length +
      ' 件。',
    '',
    ...JSON.stringify(
      {
        result: outcome.kind,
        latest: data,
        choices: Object.entries(state.patches).map(([id, p]) => ({
          id,
          path: p.info.path,
          ...p.edit,
          A: '検証して適用',
          B: '見送り',
        })),
        pullRequests: (state.prs ?? [])
          .filter((p) => p.state === 'person' || p.error)
          .map(({ number, path, state, reason, error }) => ({
            number,
            path,
            state,
            reason,
            error,
          })),
      },
      null,
      2,
    )
      .split('\n')
      .map((l) => '    ' + l),
  ];
  appendFileSync(e.GITHUB_STEP_SUMMARY, text.join('\n') + '\n');
}
export async function materialize(outcome, original, op, id) {
  const { info, blob, edit, kind } = outcome;
  const path = info.path,
    source = sourceAt(path);
  ok(info.head === rev() && source && source.blob === blob);
  const { paths } = inventory();
  const row = paths.get(path);
  ok(
    row?.mode === 'assigned' &&
      row.owner === info.owner &&
      row.reviewer === info.reviewer &&
      row.owner !== row.reviewer,
  );
  const task = { ...row, paths: [path] };
  // findRepair applies its own, narrower scope.
  ok((kind === 'auto' && edit.kind) || eligible(task, path));
  if (kind === 'auto') {
    ok(op === 'patrol');
    const kinds = repairKinds(e.AMC_AUTO_REPAIR);
    ok(kinds.includes(edit.kind ?? 'annotation'));
    ok(autoEligible(task, path, edit.kind ?? 'annotation', source.text));
    const window = excerpt(source.text, info.lines[0] - 1);
    const deterministic = edit.kind
      ? await findRepair(
          task,
          path,
          source.text,
          window,
          new Set(paths.keys()),
          [edit.kind],
        )
      : await safeChange(path, source.text, window);
    ok(deterministic);
    deepStrictEqual(edit, deterministic);
    if (edit.kind) return applyRepair(source.text, edit);
  } else {
    ok(op === 'A' && kind === 'accepted' && id === info.selection);
    const approved = answerDecision(structuredClone(original), id, op);
    deepStrictEqual(approved, outcome);
  }
  return applyEdit(source.text, edit);
}
async function prepare(op, id) {
  const { sha, state } = await readState();
  const original = structuredClone(state);
  const result =
    op === 'patrol'
      ? await investigate(
          state,
          {
            models: cloudModels,
            withModel,
            directory: join(e.RUNNER_TEMP, 'amc-models'),
            environment: 'cloud',
            repairs: repairKinds(e.AMC_AUTO_REPAIR),
            repairsFull: !pullRequestsLeft(state, Date.now()),
          },
          e.GITHUB_RUN_ID,
        )
      : answerDecision(state, id, op);
  const verify = ['auto', 'accepted'].includes(result.kind);
  if (verify) {
    const content = await materialize(result, original, op, id);
    writeFileSync(result.info.path, content);
  }
  writeFileSync(file(), JSON.stringify({ head: rev(), sha, state, result }));
  appendFileSync(e.GITHUB_OUTPUT, 'verify=' + verify + '\n');
  summary(state, result);
}

async function stageCommit(path, content, head) {
  const base = await api('git/commits/' + head);
  const tree = await api('git/trees', {
    base_tree: base.tree.sha,
    tree: [{ path, mode: sourceAt(path).mode, type: 'blob', content }],
  });
  const commit = await api('git/commits', {
    message:
      'AMC 検証済みの改善 ' + path + ' (Actions ' + e.GITHUB_RUN_ID + ')',
    tree: tree.sha,
    parents: [head],
  });

  return commit.sha;
}
async function stageMain(path, content, head) {
  const ref = await api('git/ref/heads/main');
  ok(ref.object.sha === head, 'main advanced');
  return stageCommit(path, content, head);
}

async function publish(op, id) {
  const plan = JSON.parse(readFileSync(file(), 'utf8'));
  const { sha, state: original, recovered } = await readState();
  ok(plan.head === rev() && plan.sha === sha, 'Concurrent update');
  const { state, result } = plan;
  let staged, pull;
  ok(state.schema === 'amc-eve/1' && JSON.stringify(state).length < 730000);
  if (['auto', 'accepted'].includes(result.kind)) {
    const content = await materialize(result, original, op, id);
    const task = state.patrol.active;
    const { path, owner, reviewer } = result.info;
    ok(
      task.head === rev() &&
        task.owner === owner &&
        task.reviewer === reviewer &&
        task.paths.includes(path),
    );
    let receipt;
    if (e.VERIFIED === 'success') {
      // Only an edit a person chose (A) may still go to main directly.
      const auto = result.kind === 'auto';
      const commit = await (auto ? stageCommit : stageMain)(
        path,
        content,
        plan.head,
      );
      if (auto)
        pull = reservePullRequest(
          state,
          result.info,
          {
            id: task.id,
            sha: commit,
            blob: result.blob,
            kind: result.edit.kind ?? 'annotation',
          },
          Date.now(),
        );
      else staged = commit;
      receipt = finish(
        state.patrol,
        task.id,
        'reviewed',
        auto
          ? '独立検収と全体試験を通過。PR にして、全部の検査を待つ。'
          : '独立検収と全体試験を通過。',
        [reviewer, commit],
        Date.now(),
        { parent: plan.head, sha: commit, paths: [path] },
      );
    } else {
      if (result.kind === 'accepted') {
        // Preserve the exact original unresolved decision on verification failure.
        throw Error('Verification failed. Original selection remains open.');
      }
      receipt = finish(
        state.patrol,
        task.id,
        'blocked',
        '全体試験未通過。反映を保留。',
        [],
        Date.now(),
      );
    }
    state.history.unshift({
      ...result.info,
      ...receipt,
      runId: e.GITHUB_RUN_ID,
    });
    state.history.length = Math.min(50, state.history.length);
    result.kind = receipt.result;
    delete result.info;
  }
  ok(!state.patrol.active);
  async function save(value, version) {
    const data = Buffer.from(JSON.stringify(value) + '\n');
    ok(data.length < 950000);
    return api(
      'contents/patrol.json',
      {
        message: 'AMC 巡回 ' + state.patrol.turn + ' / ' + e.GITHUB_RUN_ID,
        branch,
        sha: version,
        content: data.toString('base64'),
      },
      'PUT',
    );
  }
  let version = sha;
  if (staged) {
    if (recovered) version = (await save(original, version)).content.sha;
    const previous = (await api('git/ref/heads/' + branch)).object.sha;
    const pending = await save(
      { ...state, publishing: { commit: staged, previous } },
      version,
    );
    version = pending.content.sha;
    await api('git/refs/heads/main', { sha: staged, force: false }, 'PATCH');
  }
  version = (await save(state, version)).content.sha;
  // Closing the switch also stops opening and merging.
  if (repairKinds(e.AMC_AUTO_REPAIR).length && state.prs?.length) {
    const before = JSON.stringify(state.prs);
    try {
      if (pull) await openPullRequest(api, pull);
      else await settlePullRequests(api, state, Date.now());
    } finally {
      if (JSON.stringify(state.prs) !== before) await save(state, version);
    }
  }
  summary(state, result);
  const latest = state.history[0];
  if (latest?.runId === e.GITHUB_RUN_ID && latest.inferenceError)
    throw Error('Inference failed; recorded for retry.');
  if (result.kind === 'blocked' && e.VERIFIED === 'failure')
    throw Error('Verification blocked this change.');
}
if (process.argv[1] === fileURLToPath(import.meta.url)) {
  ok(
    e.GITHUB_REPOSITORY === repo &&
      e.GITHUB_REF === 'refs/heads/main' &&
      e.GITHUB_SHA === rev(),
  );
  const op = e.AMC_OPERATION || 'patrol',
    id = e.AMC_DECISION;
  ok(
    op === 'patrol' ||
      (e.GITHUB_EVENT_NAME === 'workflow_dispatch' &&
        ['A', 'B'].includes(op) &&
        /^[0-9a-f-]{36}$/.test(id)),
  );
  if (process.argv[2] === 'prepare') await prepare(op, id);
  else if (process.argv[2] === 'publish') await publish(op, id);
  else throw Error('Unknown operation');
}
