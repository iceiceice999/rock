// Local developer CLI only. A provider or a model never supplies arguments.
import { createHash } from 'node:crypto';
import { spawnSync } from 'node:child_process';
import {
  closeSync,
  constants,
  fstatSync,
  lstatSync,
  mkdirSync,
  mkdtempSync,
  openSync,
  readSync,
  realpathSync,
  rmSync,
  writeFileSync,
} from 'node:fs';
import { homedir } from 'node:os';
import { join } from 'node:path';
import { inspectRockd, inspectDex, inspectAndroid } from '../toolkits/spider-guard/zword-review.mjs';
import { parseEveJson } from '../lib/eve-language-run.ts';

export const toolHash = 'ddbaef7d1cf851e27a991d59facc5b2481ba937944dc65729740bf33bfb4a839';
const sandbox = `(version 1)
(deny default)
(import "system.sb")
(deny network*)
(allow file-read* file-test-existence (literal "/") (literal "/private") (literal "/private/tmp") (literal (param "JOB")))
(allow process-exec file-read* file-map-executable (literal (param "BIN")))
(allow sysctl-read)
(allow file-read* (subpath (param "INPUT")))
(allow file-read* file-write* (subpath (param "STORE")))
(deny process-fork)
`;
export class ReviewUnavailable extends Error {}
function requireReview(value) {
  if (!value) throw new Error('invalid build comparison');
}

const digest = (bytes) => createHash('sha256').update(bytes).digest('hex');

function pinned(path, expected, limit) {
  requireReview(typeof expected === 'string' && /^[a-f0-9]{64}$/.test(expected));
  const fd = openSync(path, constants.O_RDONLY | constants.O_NOFOLLOW | constants.O_NONBLOCK);
  try {
    const s = fstatSync(fd);
    requireReview(s.isFile() && s.nlink === 1 && s.uid === process.getuid() && !(s.mode & 0o022));
    requireReview(s.size > 0 && s.size <= limit);
    const bytes = Buffer.alloc(s.size);
    let offset = 0;
    while (offset < bytes.length) {
      const n = readSync(fd, bytes, offset, bytes.length - offset, offset);
      requireReview(n > 0);
      offset += n;
    }
    requireReview(digest(bytes) === expected);
    return bytes;
  } finally {
    closeSync(fd);
  }
}

export function readBuild(directory, expected) {
  const dir = lstatSync(directory);
  requireReview(dir.isDirectory() && dir.uid === process.getuid() && !(dir.mode & 0o077));
  const root = realpathSync(directory);
  const record = parseEveJson(pinned(join(root, 'build.json'), expected, 2048).toString());
  const { schema, kind, source, files } = record;
  requireReview(schema === 'rock-zword-input/1' && ['rootfs', 'standalone', 'apk'].includes(kind));
  requireReview(typeof source === 'string' && /^[a-f0-9]{64}$/.test(source));
  requireReview(Array.isArray(files) && files.length >= 1 && files.length <= (kind === 'apk' ? 8 : 1));
  if (kind === 'standalone') requireReview(source === files[0]);
  let remaining = 16 << 20;
  const bytes = files.map((id, i) => {
    const name = kind === 'apk' ? 'classes' + (i === 0 ? '' : i + 1) + '.dex' : 'rockd';
    const data = pinned(join(root, name), id, remaining);
    remaining -= data.length;
    if (kind === 'apk') requireReview(data.subarray(0, 4).equals(Buffer.from('dex\n')));
    else
      requireReview(
        data.subarray(0, 6).equals(Buffer.from('7f454c460201', 'hex')) &&
          data.length >= 64 &&
          data.readUInt16LE(18) === 183 &&
          [2, 3].includes(data.readUInt16LE(16)),
      );
    return data;
  });
  return { manifest: expected, source, kind, files, bytes };
}

// The store is the only writable subtree. The trust check opens each ancestor
// directory, but the grant on the ancestor does not include its children.
export function inspectBuilds(old, candidate) {
  if (process.platform !== 'darwin' || process.arch !== 'arm64' || process.getuid() === 0)
    throw new ReviewUnavailable('host_unsupported');
  requireReview(old.kind === candidate.kind);
  let binary;
  try {
    binary = pinned(join(homedir(), '.local/opt/rock-zword-0.2.3/zword'), toolHash, 80 << 20);
  } catch {
    throw new ReviewUnavailable('tool_unverified');
  }
  const job = mkdtempSync('/private/tmp/rock-zword-job-');
  try {
    const bin = join(job, 'zword'),
      input = join(job, 'input'),
      store = join(job, 'store');
    mkdirSync(input, { mode: 0o700 });
    mkdirSync(store, { mode: 0o700 });
    writeFileSync(bin, binary, { mode: 0o500, flag: 'wx' });
    const stage = (build, prefix) =>
      build.bytes.map((buf, i) => {
        const file = join(input, prefix + i);
        writeFileSync(file, buf, { mode: 0o400, flag: 'wx' });
        return file;
      });
    const before = stage(old, 'old'),
      after = stage(candidate, 'new');
    const deadline = performance.now() + 30000;
    let remainingCalls = 96;
    function invoke(args) {
      const timeout = Math.min(8000, Math.floor(deadline - performance.now()));
      if (timeout <= 0 || --remainingCalls < 0) throw new ReviewUnavailable('budget_exhausted');
      const proc = spawnSync(
        '/usr/bin/sandbox-exec',
        [
          '-D',
          'BIN=' + bin,
          '-D',
          'JOB=' + job,
          '-D',
          'INPUT=' + input,
          '-D',
          'STORE=' + store,
          '-p',
          sandbox,
          bin,
          ...args,
        ],
        {
          cwd: job,
          env: { ZWORD_FULL_VERIFY: '1', TMPDIR: store },
          timeout,
          killSignal: 'SIGKILL',
          stdio: ['ignore', 'pipe', 'ignore'],
          maxBuffer: 1 << 20,
        },
      );
      if (proc.error?.code === 'ETIMEDOUT') throw new ReviewUnavailable('timeout');
      if (proc.status !== 0 || proc.error) throw new ReviewUnavailable('tool_failed');
      return parseEveJson(proc.stdout.toString());
    }
    const diff = (view, offset) => {
      requireReview(['summary', 'changed', 'added', 'removed', 'unmatched'].includes(view));
      requireReview(Number.isSafeInteger(offset) && offset >= 0);
      return invoke([
        'diff',
        before[0],
        after[0],
        '--store',
        store,
        '--view',
        view,
        '--offset',
        String(offset),
        '--limit',
        '64',
        '--budget-ms',
        '3000',
        '--max-input-bytes',
        '16777216',
      ]);
    };
    if (old.kind !== 'apk') return inspectRockd(diff, old.files[0], candidate.files[0]);
    function inventory(build, paths) {
      return paths.map((path, i) => {
        const id = build.files[i];
        const info = invoke(['inspect', path, '--limit', '1']);
        requireReview(
          info.kind === 'dex' &&
            info.dex.issue === null &&
            info.size === build.bytes[i].length &&
            info.dex.header.file_size === info.size,
        );
        const copy = invoke(['import', path, '--store', store, '--max-input-bytes', '16777216']);
        requireReview(copy.binary_id === id && copy.size === info.size);
        const plan = invoke(['dex-sweep-prepare', id, '--store', store]);
        const classes = info.dex.header.class_defs.count;
        inspectDex(id, classes, plan);
        let result = plan;
        for (let attempt = 0; result.pending && attempt < 4; attempt++) {
          result = invoke([
            'dex-sweep-run',
            id,
            plan.sweep_id,
            '--max-methods',
            '128',
            '--store',
            store,
          ]);
          requireReview(result.sweep_id === plan.sweep_id && result.method_count === plan.method_count);
          inspectDex(id, classes, result);
        }
        return inspectDex(id, classes, result);
      });
    }
    return inspectAndroid(inventory(old, before), inventory(candidate, after));
  } finally {
    rmSync(job, { recursive: true, force: true });
  }
}
