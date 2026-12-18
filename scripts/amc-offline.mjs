// No remote Git, provider or CLI path. Run on demand or keep the Node process
// open while disconnected. Results stay private and never publish on reconnect.
import {
  mkdirSync,
  readFileSync,
  existsSync,
  renameSync,
  writeFileSync,
  lstatSync,
  realpathSync,
} from 'node:fs';
import { join } from 'node:path';
import { randomUUID } from 'node:crypto';
import { setTimeout as sleep } from 'node:timers/promises';
import { offlineModels, withOfflineModel } from './amc-offline-inference.mjs';
import {
  withAutonomyLock,
  recoverLocalSupervisorLock,
} from './amc-autonomy-store.mjs';
import { startState } from './amc-patrol.mjs';
import { root } from './map.mjs';
import {
  validProposal,
  investigate,
  newCloudState,
  sourceAt,
} from './amc-eve-patrol.mjs';

// A partial checkout must not cause Git to fetch blobs while offline.
process.env.GIT_NO_LAZY_FETCH = '1';
const dir = join(root, 'work', 'amc-offline');
mkdirSync(dir, { recursive: true, mode: 0o700 });
if (realpathSync(dir) !== dir || lstatSync(dir).mode & 0o077)
  throw Error('Use a private local directory');
const file = join(dir, 'patrol.json');
const command = process.argv[2] ?? 'status';
if (
  ![
    'once',
    'watch',
    'status',
    'compare',
    'pause',
    'resume',
    'recover',
  ].includes(command)
)
  throw Error('once | watch | status | compare | pause | resume | recover');
async function step() {
  const state = existsSync(file)
    ? JSON.parse(readFileSync(file, 'utf8'))
    : newCloudState(startState(Date.now()));
  if (command === 'status' || command === 'compare') {
    const proposals = Object.entries(state.patches)
      .filter(([, p]) => validProposal(p.edit))
      .map(([id, { blob, info, edit }]) => ({
        id,
        path: info.path,
        edit,
        sameVersion:
          command === 'compare'
            ? sourceAt(info.path)?.blob === blob
            : undefined,
      }));
    return {
      paused: state.patrol.paused,
      turn: state.patrol.turn,
      latest: state.history[0],
      proposals,
    };
  }
  // Older trial versions could propose import edits. Retain the original
  // inspection receipt but never ask for invalid edits or keep the unit held.
  for (const [id, patch] of Object.entries(state.patches)) {
    if (validProposal(patch.edit)) continue;
    state.patrol.decisions = state.patrol.decisions.filter((d) => d.id !== id);
    delete state.patches[id];
  }
  let event;
  if (command === 'pause' || command === 'resume') {
    state.patrol.paused = command === 'pause';
    event = { paused: state.patrol.paused };
  } else {
    if (state.patrol.paused) return { paused: true };
    const models = await offlineModels();
    if (!models.length)
      throw Error('起動済みのOllamaに利用可能な固定モデルがありません。');
    const result = await investigate(
      state,
      {
        models,
        withModel: withOfflineModel,
        directory: dir,
        environment: 'mac-offline',
      },
      'offline',
    );
    event = {
      kind: result.kind,
      turn: state.patrol.turn,
      latest: state.history[0],
    };
  }
  const tmp = file + '.' + randomUUID();
  writeFileSync(tmp, JSON.stringify(state), { mode: 0o600, flag: 'wx' });
  renameSync(tmp, file);
  return event;
}
// Separate the long-running lease from the short lock on the journal.
// Repeated launches must not multiply the number of inference calls.
const watcher = join(dir, 'watcher');
mkdirSync(watcher, { recursive: true, mode: 0o700 });
if (realpathSync(watcher) !== watcher || lstatSync(watcher).mode & 0o077)
  throw Error('Use a private local directory');
const stop = new AbortController();
function requestStop() {
  if (!stop.signal.aborted) console.log('進行中の確認を記録して終了します。');
  stop.abort();
}
function show(result) {
  if (process.env.AMC_TERMINAL !== '1') {
    console.log(JSON.stringify(result, null, 2));
    return;
  }
  if (typeof result.paused === 'boolean')
    console.log(
      result.paused ? '巡回は一時停止中です。' : '巡回を受け付けています。',
    );
  if (result.latest) {
    const { path, summary, eve, usage, at } = result.latest;
    console.log(
      new Date(at).toLocaleString('ja-JP') + '　' + JSON.stringify(path),
    );
    console.log(summary);
    if (eve) {
      console.log('作業　' + eve.owner.id + '　' + eve.owner.reason);
      console.log('検収　' + eve.reviewer.id + '　' + eve.reviewer.reason);
    }
    const usageOf = (stage) =>
      stage.calls ? String(stage.input + stage.output) : '呼出なし';
    console.log(
      '今回の計測トークン　比較 ' +
        usageOf(usage.exam) +
        '　作業 ' +
        usageOf(usage.work) +
        '　検収 ' +
        usageOf(usage.review),
    );
    if (eve?.reused) console.log('Eve は以前の比較結果を再利用しました。');
  }
  if (result.proposals) {
    console.log('確認待ちの変更案　' + result.proposals.length + '件');
    for (const proposal of result.proposals)
      console.log(JSON.stringify(proposal, null, 2));
  }
}
async function run() {
  if (command === 'recover') {
    for (const base of [watcher, dir]) {
      if (existsSync(join(base, '.supervisor-lock')))
        recoverLocalSupervisorLock(base, () =>
          existsSync(file) ? JSON.parse(readFileSync(file, 'utf8')) : null,
        );
    }
    console.log('終了済みの処理を照合しました。');
    return;
  }
  do {
    try {
      const readonly = command === 'status' || command === 'compare';
      const result = readonly
        ? await step()
        : await withAutonomyLock(dir, step);
      show(result);
      if (command !== 'watch' && result.kind === 'blocked')
        process.exitCode = 1;
    } catch (error) {
      if (command !== 'watch') throw error;
      console.error(
        '巡回を保留しました。Ollamaとモデル、実行中の処理を確認してください。',
      );
    }
    if (command !== 'watch' || stop.signal.aborted) break;
    try {
      await sleep(30 * 60000, undefined, { signal: stop.signal });
    } catch (error) {
      if (error.name !== 'AbortError') throw error;
    }
  } while (!stop.signal.aborted);
}
if (command === 'watch' || command === 'once') {
  for (const event of ['SIGINT', 'SIGTERM', 'SIGHUP'])
    process.on(event, requestStop);
}
try {
  if (command === 'watch') await withAutonomyLock(watcher, run);
  else await run();
} catch (error) {
  if (process.env.AMC_TERMINAL !== '1') throw error;
  if (/locked|guard busy/.test(error.message))
    console.error('巡回はすでに実行中か、前回の停止記録が残っています。');
  else
    console.error(
      '処理を見送りました。Ollama とモデルの状態を確認してください。',
    );
  process.exitCode = 1;
}
