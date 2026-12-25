// 本人の決まりのファイル（EVE.md）と、確認なしで渡した回数を、本人の端末の中だけで読み書きする。
import { randomUUID } from 'node:crypto';
import { closeSync, constants, fstatSync, lstatSync, mkdirSync, openSync, readFileSync, renameSync, rmSync, writeFileSync } from 'node:fs';
import { homedir } from 'node:os';
import { dirname, isAbsolute, join } from 'node:path';
import { EVE_RULES_DEFAULT, EVE_RULES_MAX_CHARS, EVE_RULES_NAME, readEveRules } from '../lib/eve-rules.ts';

export function eveRulesPath(env = process.env, platform = process.platform, home = homedir()) {
  const chosen = env.EVE_RULES_FILE;
  if (chosen) {
    if (!isAbsolute(chosen)) throw Error('EVE_RULES_FILE は絶対パスで書いてください。');
    return chosen;
  }
  return platform === 'darwin' ? join(home, 'Library', 'Application Support', 'Noah', EVE_RULES_NAME)
    : join(home, '.config', 'noah', EVE_RULES_NAME);
}

// Refuses a link, and does not wait for a writer when the path is a pipe.
const openRules = file => openSync(file, constants.O_RDONLY | (constants.O_NOFOLLOW ?? 0) | (constants.O_NONBLOCK ?? 0));

// Never throws: without a usable file Eve keeps its defaults, and the caller shows why.
// The checks and the read share one descriptor, so the file cannot be swapped between them.
export function loadEveRules({ path, open = openRules, stat = fstatSync, read = readFileSync, close = closeSync, uid = process.getuid?.() } = {}) {
  if (path === undefined) {
    try { path = eveRulesPath(); }
    catch (error) { return { path:null, found:false, rules:EVE_RULES_DEFAULT, error:error.message }; }
  }
  const failed = error => ({ path, found:true, rules:EVE_RULES_DEFAULT, error });
  const cannotOpen = '決まりのファイルを開けません。', notFile = '決まりのファイルは、ふつうのファイルにしてください（リンクは使えません）。';
  let fd, text;
  try { fd = open(path); }
  catch (error) {
    if (error?.code === 'ENOENT') return { path, found:false, rules:EVE_RULES_DEFAULT };
    return failed(error?.code === 'ELOOP' || error?.code === 'EMLINK' ? notFile : cannotOpen);
  }
  try {
    // Without O_NOFOLLOW the open above went through a link.
    if (constants.O_NOFOLLOW === undefined && lstatSync(path).isSymbolicLink()) return failed(notFile);
    const info = stat(fd);
    if (!info.isFile()) return failed(notFile);
    if (info.size > EVE_RULES_MAX_CHARS) return failed('決まりのファイルが大きすぎます（64KB まで）。');
    if (typeof uid === 'number' && info.uid !== uid) return failed('この決まりのファイルは、ほかの人の持ち物です。');
    if ((info.mode & 0o022) !== 0) return failed('この決まりのファイルは、ほかの人が書き換えられます。chmod 600 で直してください。');
    text = read(fd, 'utf8');
  } catch { return failed(cannotOpen); }
  finally { try { close(fd); } catch { /* Only read; nothing is lost. */ } }
  try { return { path, found:true, rules:readEveRules(text) }; }
  catch (error) { return failed(error.message); }
}

export const rulesWarning = error => error + ' 直すまで、既定の決まりで動きます。';

const SCHEMA = 'eve-sends/1';
const LOCK_STALE_MS = 10000;

/** 確認なしで外へ渡した回数を、日ごとに数える。依頼の文は残さない。 */
export function sendLedger({ path, now = () => new Date() } = {}) {
  function today() {
    const at = now(), two = n => String(n).padStart(2, '0');
    return at.getFullYear() + '-' + two(at.getMonth() + 1) + '-' + two(at.getDate());
  }
  function count(file, day) {
    let row;
    try { row = JSON.parse(readFileSync(file, 'utf8')); }
    catch (error) {
      if (error?.code === 'ENOENT') return 0;
      throw error;
    }
    if (row?.schema !== SCHEMA || typeof row.day !== 'string' || !/^\d{4}-\d\d-\d\d$/u.test(row.day) ||
        !Number.isSafeInteger(row.sends?.codex) || row.sends.codex < 0) throw Error('unreadable');
    return row.day === day ? row.sends.codex : 0;
  }
  function acquire(lock, id) {
    const create = () => writeFileSync(lock, id, { flag:'wx', mode:0o600 });
    try { create(); }
    catch (error) {
      if (error?.code !== 'EEXIST' || now().getTime() - lstatSync(lock).mtimeMs < LOCK_STALE_MS) throw error;
      // Left behind by an Eve that stopped. One retry only.
      rmSync(lock, { force:true });
      create();
    }
  }
  return {
    // Reserves one send and returns the new count. 0 means: go back to asking the owner.
    take(provider, perDay) {
      if (provider !== 'codex') throw Error('回数を数えるのは codex だけです。');
      if (!Number.isInteger(perDay) || perDay < 1 || perDay > 200) throw Error('回数の上限を確かめてください。');
      const id = randomUUID();
      let lock, tmp;
      // Another Eve may have cleared this lock as stale. Never touch or trust a lock that is not ours.
      const ours = () => readFileSync(lock, 'utf8') === id;
      try {
        // Resolved here, so a bad EVE_RULES_FILE only means asking the owner.
        const file = path ?? join(dirname(eveRulesPath()), 'eve-sends.json');
        mkdirSync(dirname(file), { recursive:true, mode:0o700 });
        acquire(file + '.lock', id);
        lock = file + '.lock';
        const day = today();
        const codex = count(file, day) + 1;
        if (codex > perDay) return 0;
        tmp = join(dirname(file), '.eve-sends-' + id);
        writeFileSync(tmp, JSON.stringify({ schema:SCHEMA, day, sends:{ codex } }) + '\n', { flag:'wx', mode:0o600 });
        if (!ours()) return 0;
        renameSync(tmp, file);
        return codex;
      } catch { return 0; }
      finally {
        try { if (tmp) rmSync(tmp, { force:true }); } catch { /* Not counted twice; only a leftover file. */ }
        try { if (lock && ours()) rmSync(lock); } catch { /* It goes stale and is cleared later. */ }
      }
    },
  };
}
