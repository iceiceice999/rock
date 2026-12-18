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
import { withAutonomyLock } from './amc-autonomy-store.mjs';
import { startState } from './amc-patrol.mjs';
import { root } from './map.mjs';
import {
  validProposal,
  investigate,
  newCloudState,
  sourceAt,
} from './amc-eve-patrol.mjs';

const dir = join(root, 'work', 'amc-offline');
mkdirSync(dir, { recursive: true, mode: 0o700 });
if (realpathSync(dir) !== dir || lstatSync(dir).mode & 0o077)
  throw Error('Use a private local directory');
const file = join(dir, 'patrol.json');
const command = process.argv[2] ?? 'status';
if (
  !['once', 'watch', 'status', 'compare', 'pause', 'resume'].includes(command)
)
  throw Error('once | watch | status | compare | pause | resume');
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
do {
  try {
    const result = await withAutonomyLock(dir, step);
    console.log(JSON.stringify(result, null, 2));
    if (command !== 'watch' && result.kind === 'blocked') process.exitCode = 1;
  } catch (error) {
    if (command !== 'watch') throw error;
    console.error('ローカルの巡回を保留。30分後に再確認します。');
  }
  if (command === 'watch') await sleep(30 * 60000);
} while (command === 'watch');
