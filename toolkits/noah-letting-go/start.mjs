#!/usr/bin/env node
/**
 * One double-click start for the Noah "letting go" agent (codex/tasks/277 F).
 * "Noah 手放す物を見分ける.command" runs this file. In order, saying each step
 * in one Japanese line:
 *
 *   1. Node 20 or newer?
 *   2. Sky MCP 接続 on 127.0.0.1:38479? If not, start the one in this pack.
 *   3. Ollama on 127.0.0.1:11434? On a Mac with Ollama, wake it (20 s).
 *      Never installs Ollama.
 *   4. The model for this PC (model.mjs chooseModel). If it is missing and the
 *      terminal can ask, say its size and ask before `ollama pull`. If this PC
 *      cannot run a 7B model, ask before a small one is used.
 *   5. Start the agent.
 *   6. Open the agent's page in the browser.
 *   7. Keep running. Ctrl+C stops what this file started (the connector and
 *      the agent), never Ollama.
 *
 * Only loopback addresses are asked (the connector and Ollama).
 */
import { execFile, spawn } from 'node:child_process';
import { lstat } from 'node:fs/promises';
import { dirname, join, resolve } from 'node:path';
import { createInterface } from 'node:readline/promises';
import { fileURLToPath, pathToFileURL } from 'node:url';
import { promisify } from 'node:util';
import { APP_NAME, modelSizeGB } from './record.mjs';
import { chooseSavedModel, memoryForModels, memoryGB, ollamaStatus, saveSmallerChoice } from './model.mjs';
import { stateDirectory } from './state.mjs';

const here = dirname(fileURLToPath(import.meta.url));
const run = promisify(execFile);
export const CONNECTOR_URL = 'http://127.0.0.1:38479';
export const DEFAULT_ORIGIN = 'https://avoado.si';
export const AGENT_PATH = '/noah/tools/noah-letting-go';

async function existsOnDisk(path) {
  try {
    await lstat(path);
    return true;
  } catch {
    return false;
  }
}

/** Any answer from the connector's port means it is running (it answers 403 to an unknown origin). */
export async function connectorRunning({ fetchImpl = fetch } = {}) {
  try {
    await fetchImpl(`${CONNECTOR_URL}/health`, { headers: { Origin: DEFAULT_ORIGIN }, signal: AbortSignal.timeout(2_000) });
    return true;
  } catch {
    return false;
  }
}

/** The agent page on Noah. NOAH_ORIGIN changes the site (for a test server). */
export function agentUrl(env = process.env) {
  return new URL(AGENT_PATH, env.NOAH_ORIGIN || DEFAULT_ORIGIN).href;
}

function waitForExit(child) {
  return new Promise((done) => {
    child.once('exit', (code) => done(code));
    child.once('error', () => done(-1));
  });
}

/**
 * Runs steps 1-6 and returns what it started, for step 7.
 * Every outside effect can be replaced (tests use fakes).
 */
export async function runStart({
  env = process.env,
  platform = process.platform,
  nodeVersion = process.versions.node,
  fetchImpl = fetch,
  spawnImpl = spawn,
  execImpl = run,
  exists = existsOnDisk,
  isTTY = Boolean(process.stdin.isTTY),
  prompt,
  totalGB,
  availableGB,
  createApp,
  packRoot = resolve(here, '..'),
  dir = stateDirectory(env),
  sleep = (ms) => new Promise((done) => setTimeout(done, ms)),
  say = (line) => process.stdout.write(`${line}\n`),
} = {}) {
  const started = { connector: null, runtime: null, url: null, model: null, status: 'started' };
  const mac = platform === 'darwin';

  // 1. Node
  const major = Number(String(nodeVersion).split('.')[0]);
  if (!(major >= 20)) {
    say(`Node.js ${nodeVersion} は古いです。20 以上を https://nodejs.org から入れてください。`);
    return { ...started, status: 'node-too-old' };
  }
  say(`1/6 Node.js ${nodeVersion} を使います。`);

  // 2. Sky MCP 接続
  if (await connectorRunning({ fetchImpl })) say('2/6 Sky MCP 接続は、もう動いています。');
  else {
    const server = join(packRoot, 'sky-mcp-connector', 'server.mjs');
    if (await exists(server)) {
      say('2/6 Sky MCP 接続を起動します。');
      started.connector = spawnImpl(process.execPath, [server], { cwd: packRoot, stdio: 'inherit' });
      let up = false;
      for (let i = 0; i < 20 && !up; i++) {
        await sleep(500);
        up = await connectorRunning({ fetchImpl });
      }
      say(up ? '    Sky MCP 接続が動きました。' : '    Sky MCP 接続が動きません。配布パックの「Sky MCP接続.command」を開いてください。');
    } else say('2/6 Sky MCP 接続が、この配布パックに見つかりません。「Sky MCP接続.command」を別に開いてください。');
  }

  // 3. Ollama
  let status = await ollamaStatus({ env, fetchImpl });
  if (status.running) say(`3/6 判定の AI（Ollama ${status.version}）は動いています。`);
  else {
    const hasApp = mac && ((await exists('/Applications/Ollama.app')) || (await execImpl('/usr/bin/which', ['ollama']).then(() => true, () => false)));
    if (hasApp) {
      say('3/6 判定の AI（Ollama）を起こします。');
      await execImpl('/usr/bin/open', ['-a', 'Ollama']).catch(() => {});
      for (let i = 0; i < 20 && !status.running; i++) {
        await sleep(1_000);
        status = await ollamaStatus({ env, fetchImpl });
      }
      say(status.running ? '    Ollama が動きました。' : '    Ollama が 20 秒で動きませんでした。Ollama を開いてから、もう一度このファイルを開いてください。');
    } else say('3/6 判定の AI を動かす Ollama が入っていません。https://ollama.com/download から入れてください。AI が無い間は、見分けません。');
  }

  // 4. The model for this PC
  if (status.running) {
    const free = availableGB ?? (totalGB === undefined ? await memoryForModels({ env, fetchImpl, platform }) : null);
    const ask = prompt ?? (async (question) => {
      const line = createInterface({ input: process.stdin, output: process.stdout });
      try {
        return await line.question(question);
      } finally {
        line.close();
      }
    });
    const memory = { dir, totalGB: totalGB ?? memoryGB(), availableGB: free, installed: status.installed };
    let pick = await chooseSavedModel(memory);
    if (pick.status === 'insufficient') {
      say(`4/6 ${pick.message}。${pick.hint ?? ''}`);
      if (isTTY && pick.smaller.length) {
        const names = pick.smaller.map((model) => `${model.tag}、約 ${model.sizeGB} GB`).join(' / ');
        // Only a clear "y" counts: a small model is never used by a bare Enter.
        const answer = String(await ask(`    小さいモデル（${names}）でも使いますか？見分けの間違いが増えます。[y/N] `)).trim().toLowerCase();
        if (answer === 'y' || answer === 'yes') {
          await saveSmallerChoice(true, { dir });
          pick = await chooseSavedModel(memory);
        }
      }
    }
    if (pick.status === 'insufficient') say('    AI を決めるまで、見分けは始まりません。');
    else if (pick.use) {
      started.model = pick.use;
      say(`4/6 判定の AI は ${pick.use} です（この PC の中で動きます）。${pick.better ? `もっと合う ${pick.better}（約 ${modelSizeGB(pick.better)} GB）も入れられます。` : ''}${pick.note ? `${pick.note}。「node bench.mjs」で比べられます。` : ''}`);
    } else {
      const size = modelSizeGB(pick.recommend);
      if (isTTY) {
        const answer = String(await ask(`4/6 判定の AI（${pick.recommend}、約 ${size} GB）を、この Mac に入れますか？中身は外へ出ません。[Y/n] `)).trim().toLowerCase();
        if (answer === '' || answer === 'y' || answer === 'yes') {
          const code = await waitForExit(spawnImpl('ollama', ['pull', pick.recommend], { stdio: 'inherit' }));
          if (code === 0) started.model = pick.recommend;
          say(code === 0 ? `    ${pick.recommend} を入れました。` : `    入れられませんでした。ターミナルで「ollama pull ${pick.recommend}」を動かしてください。`);
        } else say(`    入れませんでした。後で「ollama pull ${pick.recommend}」で入れられます。`);
      } else say(`4/6 この PC には ${pick.recommend}（約 ${size} GB）が合います。ターミナルで「ollama pull ${pick.recommend}」を動かしてください。`);
    }
  } else say('4/6 この Mac の AI を起動してください。AI が動くまで、見分けは始まりません。');

  // 5. The agent
  const build = createApp ?? (async () => (await import('./app.mjs')).createLettingGoApp());
  started.runtime = await (await build()).start();
  say(`5/6 ${APP_NAME}を起動しました。`);

  // 6. The page
  started.url = agentUrl(env);
  const opener = mac ? ['/usr/bin/open', [started.url]] : platform === 'linux' ? ['xdg-open', [started.url]] : null;
  const opened = opener ? await execImpl(...opener).then(() => true, () => false) : false;
  say(opened ? `6/6 ブラウザで開きました: ${started.url}` : `6/6 ブラウザで次を開いてください: ${started.url}`);
  say('    ページで「このPCを接続」を押してください。終わる時は、この窓で Ctrl+C を押します。');
  return started;
}

/** Stops only what runStart started (the connector it spawned and the agent). Ollama keeps running. */
export async function stopStarted(started) {
  await started.runtime?.close().catch(() => {});
  if (started.connector && started.connector.exitCode === null) started.connector.kill('SIGTERM');
}

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
  const started = await runStart();
  if (started.status !== 'started') process.exit(1);
  const close = () => {
    void stopStarted(started).finally(() => process.exit(0));
  };
  process.once('SIGINT', close);
  process.once('SIGTERM', close);
}
