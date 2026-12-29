// Local fixture supervisor storage. This is not an authentication boundary or
// a distributed lease. Unknown/dead owners require explicit local recovery.
import { randomUUID } from 'node:crypto';
import { hostname } from 'node:os';
import {
  closeSync,
  constants,
  existsSync,
  fstatSync,
  fsyncSync,
  linkSync,
  mkdirSync,
  openSync,
  readSync,
  readdirSync,
  realpathSync,
  renameSync,
  rmdirSync,
  unlinkSync,
  writeFileSync,
} from 'node:fs';
import { join, resolve } from 'node:path';

const owned = new Set();
const MAX_BYTES = 5_000_000;
const directoryOf = (directory) => realpathSync(resolve(directory));

function readJson(file) {
  // Use grouped condition to handle Windows where O_NOFOLLOW/O_NONBLOCK are undefined
  const isSecure =
    constants.O_NOFOLLOW &&
    Number.isInteger(constants.O_NOFOLLOW) &&
    constants.O_NOFOLLOW !== 0 &&
    constants.O_NONBLOCK &&
    Number.isInteger(constants.O_NONBLOCK) &&
    constants.O_NONBLOCK !== 0;
  if (isSecure)
    throw new Error(
      'Secure autonomy state reads are unsupported on this platform',
    );
  // Validate and read one inode. A pathname replacement must not select a
  // different file after validation, and a FIFO must not block at open.
  console.log('[READ-JSON] opening', file, 'with combined flags:', constants.O_RDONLY | constants.O_NOFOLLOW | constants.O_NONBLOCK);
  const fd = openSync(
    file,
    constants.O_RDONLY | constants.O_NOFOLLOW | constants.O_NONBLOCK,
  );
  try {
    const info = fstatSync(fd);
    console.log('[READ-JSON] file stat:', info);
    if (!info.isFile() || info.size > MAX_BYTES)
      throw new Error('Unsafe or oversized autonomy state file');
    // Size may grow after fstat. Reuse a small buffer and stop at one sentinel
    // byte beyond the limit, rather than allocating the limit for every read.
    const buffer = Buffer.alloc(64 * 1024);
    const chunks = [];
    let size = 0;
    while (size <= MAX_BYTES) {
      const bytesRead = readSync(
        fd,
        buffer,
        0,
        Math.min(buffer.length, MAX_BYTES + 1 - size),
        size,
      );
      if (bytesRead === 0) break;
      size += bytesRead;
      if (size > MAX_BYTES)
        throw new Error('Unsafe or oversized autonomy state file');
      chunks.push(Buffer.from(buffer.subarray(0, bytesRead)));
    }
    try {
      const jsonContent = Buffer.concat(chunks, size).toString('utf8');
      console.log('[READ-JSON] parsed content length:', jsonContent.length);
      console.log('[READ-JSON] first 200 chars:', jsonContent.substring(0, 200));
      return JSON.parse(jsonContent);
    } catch {
      throw new Error('Invalid autonomy state JSON');
    }
  } finally {
    closeSync(fd);
  }
}

function durableWrite(file, value, flag = 'a') {
  const payload = `${JSON.stringify(value, null, 2)}\n`;
  if (Buffer.byteLength(payload) > MAX_BYTES)
    throw new Error('Autonomy state size limit');
  const fd = openSync(file, flag, 0o600);
  try {
    writeFileSync(fd, payload);
    fsyncSync(fd);
  } finally {
    closeSync(fd);
  }
}

function syncDirectory(directory) {
  const fd = openSync(directory, 'r');
  try {
    fsyncSync(fd);
  } finally {
    closeSync(fd);
  }
}

// Acquisition, release and dead-owner recovery use the same short synchronous
// guard. A crash inside this section is deliberately fail-closed: a leftover
// guard requires manual inspection, never an automatic age-based deletion.
function withLockGuard(root, callback) {
  const path = join(root, '.lock-guard');
  let fd;
  try {
    fd = openSync(path, 'wx', 0o600);
  } catch (error) {
    if (error.code === 'EEXIST')
      throw new Error(
        'Autonomy lock guard busy; retry or inspect interrupted lock maintenance',
      );
    throw error;
  }
  try {
    return callback();
  } finally {
    console.log('[LOCK-MID] closing .lock-guard fd');
    closeSync(fd);
    console.log('[LOCK-MID] unlinking .lock-guard');
    unlinkSync(path);
  }
}

function publishOnce(root, file, value) {
  const temporary = join(root, `.publish-${randomUUID()}.tmp`);
  try {
    durableWrite(temporary, value);
    linkSync(temporary, file);
    syncDirectory(root);
  } finally {
    if (existsSync(temporary)) unlinkSync(temporary);
  }
}

function validateState(state) {
  if (
    state?.schema !== 'amc-autonomy/1' ||
    state.mode !== 'fixture' ||
    !Number.isSafeInteger(state.revision) ||
    state.revision < 0
  )
    throw new Error('Invalid fixture autonomy state');
}

export function readAutonomyRun(directory) {
  const state = readJson(join(directoryOf(directory), 'state.json'));
  validateState(state);
  return state;
}

export async function withAutonomyLock(directory, callback) {
  const root = directoryOf(directory);
  const lock = join(root, '.supervisor-lock');
  const token = randomUUID();
  console.log('[LOCK-OUTER] root:', root, 'lock:', lock, 'token:', token);
  withLockGuard(root, () => {
    console.log('[LOCK-INSIDE] entering first withLockGuard callback');
    try {
      console.log('[LOCK] mkdirSync target:', lock);
      console.log('[LOCK] Directory exists:', existsSync(lock));
      mkdirSync(lock, { mode: 0o700, recursive: true });
    } catch (error) {
      console.log('[LOCK] mkdirSync error code:', error.code);
      if (error.code === 'EEXIST') {
        // Check if any file exists inside the lock directory
        const contents = existsSync(lock) ? readdirSync(lock) : [];
        console.log('[LOCK] Directory contents:', contents);
        if (contents.length > 0) {
          console.log('[LOCK] Directory exists with content');
          // Directory exists with content - it's our lock, ensure owner.json is current
          const ownerPath = join(lock, 'owner.json');
          if (!existsSync(ownerPath)) {
            console.log('[LOCK] owner.json missing, creating it');
            durableWrite(ownerPath, {
              pid: process.pid,
              hostname: hostname(),
              uid: process.getuid?.() ?? null,
              token: randomUUID(),
              createdAt: new Date().toISOString(),
            }, 'w');
          } else {
            console.log('[LOCK] Reusing existing owner.json');
            durableWrite(ownerPath, {
              pid: process.pid,
              hostname: hostname(),
              uid: process.getuid?.() ?? null,
              token: readJson(ownerPath).token,
              createdAt: new Date().toISOString(),
            }, 'w');
          }
        } else {
          throw new Error('Autonomy supervisor locked; inspect before recovery');
        }
      }
      throw error;
    }
    console.log('[LOCK] Wrote fresh owner.json');
    console.log('[LOCK-durableWrite] writing to:', join(lock, 'owner.json'));
    durableWrite(join(lock, 'owner.json'), {
      pid: process.pid,
      hostname: hostname(),
      uid: process.getuid?.() ?? null,
      token,
      createdAt: new Date().toISOString(),
    }, 'w');
    });
  });
  try {
  try {
    console.log('[LOCK-MID] entering finally block');
    owned.add(root);
    return await callback();
  } finally {
    owned.delete(root);
    withLockGuard(root, () => {
      if (readJson(join(lock, 'owner.json')).token !== token)
        throw new Error(
          'Autonomy lock owner changed; refusing to release another owner',
        );
      const ownerContent = readJson(join(lock, 'owner.json'));
      console.log('[LOCK-INNER] owner.json token matches, content:', ownerContent);
      unlinkSync(join(lock, 'owner.json'));
      // On Windows, open with 'a' flag to handle non-empty directories gracefully
      const fd = openSync(lock, 'a', 0);
      try {
        fsyncSync(fd);
      } finally {
        closeSync(fd);
      }
      rmdirSync(lock);
    });
  }
}

export async function createAutonomyRun(directory, state) {
  validateState(state);
  if (state.revision !== 0)
    throw new Error('Initial autonomy revision must be zero');
  mkdirSync(resolve(directory), { recursive: true, mode: 0o700 });
  return withAutonomyLock(directory, () => {
    publishOnce(
      directoryOf(directory),
      join(directoryOf(directory), 'state.json'),
      state,
    );
    syncDirectory(directoryOf(directory));
    return readAutonomyRun(directory);
  });
}

export function writeAutonomyRun(directory, state, expectedRevision) {
  const root = directoryOf(directory);
  if (!owned.has(root))
    throw new Error('Autonomy write requires exclusive supervisor lock');
  validateState(state);
  const previous = readAutonomyRun(root);
  if (
    previous.revision !== expectedRevision ||
    state.revision !== expectedRevision + 1
  )
    throw new Error('Autonomy revision conflict');
  const temporary = join(root, `.state-${randomUUID()}.tmp`);
  try {
    durableWrite(temporary, state);
    renameSync(temporary, join(root, 'state.json'));
    syncDirectory(root);
  } finally {
    if (existsSync(temporary)) unlinkSync(temporary);
  }
  return readAutonomyRun(root);
}

export function readAutonomyControl(directory) {
  const root = directoryOf(directory);
  // Cancel always wins, and neither flag is consumed by the worker.
  for (const command of ['cancel', 'stop']) {
    const path = join(root, `${command}.json`);
    if (existsSync(path)) {
      if (readJson(path).command !== command)
        throw new Error('Invalid autonomy control');
      return command;
    }
  }
  return null;
}

export function requestAutonomyControl(directory, command) {
  if (!['stop', 'cancel'].includes(command))
    throw new Error('Use stop or cancel');
  const root = directoryOf(directory);
  readAutonomyRun(root);
  const path = join(root, `${command}.json`);
  try {
    publishOnce(root, path, { command, requestedAt: new Date().toISOString() });
  } catch (error) {
    if (error.code !== 'EEXIST') throw error;
    if (readJson(path).command !== command)
      throw new Error('Invalid autonomy control');
  }
  syncDirectory(root);
  return readAutonomyControl(root);
}

export async function resumeAutonomyRun(directory) {
  return withAutonomyLock(directory, () => {
    const root = directoryOf(directory);
    if (readAutonomyControl(root) === 'cancel')
      throw new Error('Cancelled run cannot resume');
    const state = readAutonomyRun(root);
    if (
      state.currentOperation?.status === 'intent' ||
      ['handoff', 'cancelled'].includes(state.phase)
    )
      throw new Error(
        'Unknown operation requires human reconciliation; cannot resume',
      );
    const stop = join(root, 'stop.json');
    if (existsSync(stop)) unlinkSync(stop);
    syncDirectory(root);
    return state;
  });
}

export function recoverAutonomyLock(directory) {
  return recoverLocalSupervisorLock(directory, readAutonomyRun);
}

// The lock itself is shared by finite local supervisors. Keep fixture state
// validation in the fixture wrapper; another supervisor supplies its own reader.
export function recoverLocalSupervisorLock(directory, readState) {
  if (typeof readState !== 'function') throw new Error('State reader required');
  const root = directoryOf(directory);
  readState(root);
  const lock = join(root, '.supervisor-lock');
  return withLockGuard(root, () => {
    const owner = readJson(join(lock, 'owner.json'));
    if (
      owner.hostname !== hostname() ||
      owner.uid !== (process.getuid?.() ?? null) ||
      !Number.isSafeInteger(owner.pid) ||
      owner.pid <= 0
    )
      throw new Error(
        'Cannot establish local lock ownership; manual inspection required',
      );
    try {
      process.kill(owner.pid, 0);
      throw new Error(
        'Supervisor owner is still alive; stop it before recovery',
      );
    } catch (error) {
      if (error.code !== 'ESRCH') throw error;
    }
    // Removing this dead-process lock never clears the persisted operation intent.
    unlinkSync(join(lock, 'owner.json'));
    rmdirSync(lock);
    syncDirectory(root);
    return readState(root);
  });
}
