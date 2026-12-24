/**
 * Dove の応募を、本人のパソコンが受け取って 1 回だけ送る（作業票 351。使い方は README.md の「Dove」）。
 * 売り場へ送るのは store.run に渡す execute（runBrowserJob）だけ。標準出力と記録に、鍵と提案文を出さない。
 */
import { createInterface } from 'node:readline';
import { constants } from 'node:fs';
import { access, mkdir, open, readFile, rename, rm, writeFile } from 'node:fs/promises';
import { join } from 'node:path';
import { pathToFileURL } from 'node:url';
import { setTimeout as pause } from 'node:timers/promises';
import { actionInput, jobStore, sha, validId } from './jobs.mjs';
import { stateDirectory } from './server.mjs';

const BASE_WAIT = 60_000, MAX_WAIT = 15 * 60_000;
const exists = (path) => access(path).then(() => true, () => false);
export class DoveKeyRevoked extends Error {
  constructor() { super('鍵が外されました。Noah の画面でつなぎ直してください。'); }
}
export function doveOrigin(value) {
  const url = new URL(value || 'https://avoado.si');
  const local = ['localhost', '127.0.0.1'].includes(url.hostname);
  if ((url.protocol !== 'https:' && !(local && url.protocol === 'http:')) || url.username || url.password || url.pathname !== '/' || url.search || url.hash)
    throw Error('Noah の場所は https の URL にしてください。');
  return url.origin;
}
async function privateWrite(path, value) {
  const next = `${path}.${process.pid}.tmp`;
  await writeFile(next, JSON.stringify(value), { mode: 0o600 });
  await rename(next, path);
}
export async function saveDoveConfig(root, origin, key) {
  if (!/^[0-9a-f]{64}$/.test(key)) throw Error('鍵の形が違います。Noah の画面の鍵を、そのまま貼ってください。');
  await mkdir(root, { recursive: true, mode: 0o700 });
  await privateWrite(join(root, 'dove.json'), { origin: doveOrigin(origin), key });
}
export async function readDoveConfig(root) {
  let file;
  try { file = await open(join(root, 'dove.json'), constants.O_RDONLY | constants.O_NOFOLLOW); }
  catch { throw Error('設定がありません。先に --setup を動かしてください。'); }
  try {
    const info = await file.stat();
    if (!info.isFile() || info.uid !== process.getuid() || info.mode & 0o077) throw Error('設定のファイルを、ほかの人も読めます。--setup をやり直してください。');
    const value = JSON.parse(await file.readFile('utf8'));
    if (!/^[0-9a-f]{64}$/.test(value.key)) throw Error('設定の鍵を確認してください。');
    return { origin: doveOrigin(value.origin), key: value.key };
  } finally { await file.close(); }
}
/** 同じパソコンで 2 つ動かさない。前の持ち主がもういない時だけ、取り直す。 */
export async function doveLock(root) {
  const path = join(root, 'dove.lock');
  for (let i = 0; i < 2; i += 1) {
    try {
      const file = await open(path, 'wx', 0o600);
      await file.writeFile(String(process.pid));
      await file.close();
      return () => rm(path, { force: true });
    } catch (error) {
      if (error.code !== 'EEXIST') throw error;
      const pid = Number(await readFile(path, 'utf8').catch(() => ''));
      // 作った直後で、まだ番号が無い物は、動いていると見る。
      if (!Number.isSafeInteger(pid) || pid < 1) break;
      try { process.kill(pid, 0); break; } catch (e) { if (e.code !== 'ESRCH') break; }
      await rm(path, { force: true });
    }
  }
  throw Error('Dove は、もう動いています。');
}
const RESULT = { completed: 'sent', owner_confirmed: 'sent', blocked: 'failed', unknown: 'unknown' };

/** 1 回だけ取りに行く。返事は、した事の名前だけ（中身は入れない）。 */
export async function doveOnce({ root, execute, config, fetch: call = fetch, now = Date.now }) {
  if (await exists(join(root, 'STOP'))) return { did: 'stopped' };
  const settings = config ?? await readDoveConfig(root);
  const pendingPath = join(root, 'dove-pending.json');
  const post = async (body) => {
    const response = await call(`${settings.origin}/api/noah/hands/device`, {
      method: 'POST', redirect: 'error', signal: AbortSignal.timeout(30_000),
      headers: { Authorization: `Bearer ${settings.key}`, 'Content-Type': 'application/json' }, body: JSON.stringify(body),
    });
    if (response.status === 401) throw new DoveKeyRevoked();
    return response;
  };
  const note = (did) => privateWrite(join(root, 'dove-status.json'), { at: now(), did });
  const store = await jobStore(root);
  try {
    store.recover();
    /** この番号の結果。記録が無ければ、送る所まで進んでいない（failed）。 */
    const settled = (callId) => {
      let state;
      try { state = store.status(callId).state; } catch { return 'failed'; }
      return RESULT[state] ?? null; // preparing・sending は、まだ動いている
    };
    const report = async (callId, result) => {
      const response = await post({ action: 'report', callId, result });
      // 409・404 は、Noah 側でもう閉じている。送り直しても変わらない。
      if (!response.ok && ![404, 409].includes(response.status)) throw Error(`Noah に結果を渡せませんでした（${response.status}）。`);
      await rm(pendingPath, { force: true });
      const did = response.ok ? result : 'closed';
      await note(did);
      return { did, callId };
    };
    if (await exists(pendingPath)) {
      const callId = validId(JSON.parse(await readFile(pendingPath, 'utf8')).callId);
      const result = settled(callId);
      return result ? await report(callId, result) : { did: 'busy', callId };
    }
    const response = await post({ action: 'take' });
    if (!response.ok) throw Error(`Noah から受け取れませんでした（${response.status}）。`);
    const { job } = await response.json();
    if (!job) { await note('none'); return { did: 'none' }; }
    const callId = validId(job.callId);
    let action;
    try {
      const { kind, target, message, price, due } = job.action ?? {};
      if (kind !== 'apply') throw Error();
      action = actionInput('apply', { requestId: callId, target, message, price, due });
      if (sha(JSON.stringify(action)) !== job.sha256) throw Error();
    } catch { await privateWrite(pendingPath, { callId }); return await report(callId, 'failed'); }
    await privateWrite(pendingPath, { callId });
    // 受け取ってから止められた時も、送らない。
    if (await exists(join(root, 'STOP'))) return await report(callId, 'failed');
    let result;
    try { result = RESULT[(await store.run(callId, action, execute)).state] ?? 'unknown'; }
    catch { result = settled(callId) ?? 'unknown'; }
    return await report(callId, result);
  } finally { store.close(); }
}

/** 60 秒ごとに doveOnce。失敗が続いたら、最長 15 分まで間を空ける。鍵が外されたら止まる。 */
export async function doveWatch(options, { wait = pause, log = console.log, signal } = {}) {
  let delay = BASE_WAIT;
  while (!signal?.aborted) {
    try {
      const { did } = await doveOnce(options);
      if (did !== 'none') log(TEXT[did] ?? did);
      if (did === 'stopped') return;
      delay = BASE_WAIT;
    } catch (error) {
      log(error instanceof DoveKeyRevoked ? error.message : 'Noah とやり取りできませんでした。間を空けて、もう一度試します。');
      if (error instanceof DoveKeyRevoked) return;
      delay = Math.min(delay * 2, MAX_WAIT);
    }
    await wait(delay);
  }
}
const TEXT = {
  stopped: 'STOP のファイルがあるので、止まっています。', none: '待っている応募は、ありません。', busy: '前の応募が、まだ動いています。',
  sent: '応募を 1 件送り、売り場の一覧で確かめました。', failed: '送る前に止まりました。応募は出ていません。',
  unknown: '結果が分かりません。送り直していません。売り場の応募の一覧を見てください。', closed: 'この応募は、Noah でもう閉じています。',
};

async function ask(questions) {
  const io = createInterface({ input: process.stdin });
  const lines = io[Symbol.asyncIterator]();
  try {
    const answers = [];
    for (const question of questions) { process.stdout.write(`${question}\n`); answers.push(((await lines.next()).value ?? '').trim()); }
    return answers;
  } finally { io.close(); }
}
export async function main(argv, { root = stateDirectory(), execute } = {}) {
  process.umask(0o077);
  if (argv.length !== 1) throw Error('node dove.mjs --setup | --once | --watch | --status | --dry-run');
  const [command] = argv;
  if (command === '--setup') {
    const [origin, key] = await ask(['Noah の場所（そのまま Enter で https://avoado.si）:', 'Noah の画面に出た鍵:']);
    await saveDoveConfig(root, origin, key);
    return console.log('つなぐ準備ができました。次は --once です。');
  }
  if (command === '--dry-run') { await readDoveConfig(root); return console.log('設定の形は合っています。Noah にも売り場にも、つないでいません。'); }
  if (command === '--status') {
    const last = await readFile(join(root, 'dove-status.json'), 'utf8').then(JSON.parse, () => null);
    console.log(`最後に取りに行った時刻: ${last ? new Date(last.at).toLocaleString('ja-JP') : 'まだありません'}`);
    if (last) console.log(TEXT[last.did] ?? '');
    console.log(`報告を待つ応募: ${await exists(join(root, 'dove-pending.json')) ? 1 : 0} 件`);
    return console.log(`止まっているか: ${await exists(join(root, 'STOP')) ? 'はい（STOP のファイル）' : 'いいえ'}`);
  }
  if (!['--once', '--watch'].includes(command)) throw Error('node dove.mjs --setup | --once | --watch | --status | --dry-run');
  const run = execute ?? (await import('./browser.mjs').then(({ runBrowserJob }) => (job, begin) => runBrowserJob(root, job, begin)));
  await readDoveConfig(root);
  const release = await doveLock(root);
  const stop = () => { void release().finally(() => process.exit(0)); };
  process.once('SIGINT', stop); process.once('SIGTERM', stop);
  try {
    if (command === '--watch') await doveWatch({ root, execute: run });
    else console.log(TEXT[(await doveOnce({ root, execute: run })).did]);
  } finally { await release(); }
}
if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href)
  await main(process.argv.slice(2)).catch((error) => { console.error(error.message); process.exitCode = 1; });
