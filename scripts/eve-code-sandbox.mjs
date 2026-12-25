// Run one generated module and its tests in the existing container runner: no network, no host mount,
// read-only system, bounded time and memory. Nothing here can name a host file.
import { randomBytes, randomUUID } from 'node:crypto';
import { fileURLToPath } from 'node:url';
import {
  containerArgs,
  engineSocket,
  ensureEngine,
  runIsolatedProtocol,
} from './noah-isolated-runtime.mjs';
import { runCommand } from './noah-source-fetch.mjs';

const root = fileURLToPath(new URL('../', import.meta.url));
// The same pinned base as scripts/noah-agent-runtime/Dockerfile.cline.
export const CODE_IMAGE =
  'node:22.16.0-bookworm-slim@sha256:048ed02c5fd52e86fda6fbd2f6a76cf0d4492fd6c6fee9e2c463ed5108da0e34';

// Reads one line of input, writes the two files to its own temporary directory and reports one line.
const guest = `
const { writeFileSync } = require('node:fs');
const { spawnSync } = require('node:child_process');
let input = '';
process.stdin.setEncoding('utf8').on('data', chunk => {
  input += chunk;
  if (!input.includes('\\n')) return;
  process.stdin.pause();
  const { code, test } = JSON.parse(input);
  writeFileSync('main.mjs', code);
  writeFileSync('main.test.mjs', test);
  const done = spawnSync(process.execPath, ['--test', '--test-reporter=tap', 'main.test.mjs'],
    { encoding: 'utf8', timeout: 60000, killSignal: 'SIGKILL', maxBuffer: 262144 });
  const text = (done.error ? done.error.code + '\\n' : '') + done.stdout + done.stderr;
  process.stdout.write(JSON.stringify({ type: 'result', exitCode: done.status ?? 1, text: text.slice(-12000), files: [] }) + '\\n',
    () => process.exit(0));
});
`;

export function codeArgs(name) {
  const args = containerArgs(name, CODE_IMAGE);
  args.splice(args.indexOf('--read-only'), 0, '--pull', 'never', '--workdir', '/workspace', '--entrypoint', 'node');
  return [...args, '--eval', guest];
}

/** Download the pinned runner once. Later runs need no network. */
export async function prepareCodeSandbox(signal) {
  await ensureEngine(root, signal);
  const docker = (args, timeout) =>
    runCommand('docker', ['--host', engineSocket(root), ...args], {
      env: { PATH: process.env.PATH, HOME: process.env.HOME, LANG: 'C.UTF-8' },
      signal,
      timeout,
    });
  try {
    await docker(['image', 'inspect', CODE_IMAGE, '--format', '{{.Id}}'], 10000);
  } catch {
    signal.throwIfAborted();
    await docker(['pull', '--quiet', CODE_IMAGE], 900000);
  }
}

/** passed is true only when every test ran to the end and passed. */
export async function runCode({ code, test }, signal) {
  // The last test carries a number the code cannot know, so leaving early is not a pass.
  const last = 'eve-last-' + randomBytes(16).toString('hex');
  const { exitCode, text } = await runIsolatedProtocol({
    root,
    args: codeArgs('noah-code-' + randomUUID()),
    request: {
      code,
      test: `${test}\nimport { test as eveLast } from 'node:test';\neveLast('${last}', () => {});\n`,
    },
    signal,
    seconds: 90,
    requireModel: false,
  });
  const count = (word) =>
    Number(text.match(new RegExp(`^# ${word} (\\d+)$`, 'mu'))?.[1] ?? NaN);
  const ended = new RegExp(`^ok \\d+ - ${last}$`, 'mu').test(text);
  return {
    passed: exitCode === 0 && ended && count('tests') >= 2 && count('pass') === count('tests'),
    output: (ended ? '' : '試験が最後まで進みませんでした。\n') + text.replaceAll(last, 'end'),
  };
}
