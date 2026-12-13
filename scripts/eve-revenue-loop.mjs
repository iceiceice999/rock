import { NOAH_EVE_HERMES_PROJECT } from '../lib/noah-cloud-contract.ts';
import { DatabaseSync } from 'node:sqlite';
import { spawn, execFile } from 'node:child_process';
import { randomUUID } from 'node:crypto';
import { existsSync, mkdirSync } from 'node:fs';
import { homedir } from 'node:os';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { setTimeout as sleep } from 'node:timers/promises';
import { createRequire } from 'node:module';
import { engineeringModels } from '../lib/eve-agent-engineering.ts';
import { cycle, registration, setup } from './eve-revenue-cycle.mjs';

const connector = new URL('../toolkits/noah-coconala/', import.meta.url);
export function discover(seen, turn, signal) {
  return new Promise((resolve, reject) => {
    const child = execFile(
      'python3',
      [
        '-B',
        '-c',
        'import read_only,json,sys; seen,turn=json.load(sys.stdin); print(json.dumps(read_only.discover(set(seen),turn)))',
      ],
      {
        cwd: new URL('anicca/', connector),
        signal,
        timeout: 90000,
        env: { PATH: process.env.PATH, PYTHONUTF8: '1' },
      },
      (err, stdout) => {
        try {
          if (err) throw err;
          resolve(JSON.parse(stdout));
        } catch {
          reject(Error('公開募集の取得待ち'));
        }
      },
    );
    child.stdin.on('error', () => {});
    child.stdin.end(JSON.stringify([seen, turn]));
  });
}

export async function infer(model, messages, signal) {
  const local = async (path, body) => {
    const res = await fetch('http://127.0.0.1:11434/api/' + path, {
      signal: AbortSignal.any([signal, AbortSignal.timeout(180000)]),
      redirect: 'error',
      ...(body && {
        method: 'POST',
        headers: { 'content-type': 'application/json' },
        body: JSON.stringify(body),
      }),
    });
    if (!res.ok) throw Error('モデルの応答待ち');
    return res.json();
  };
  const expected = engineeringModels.find((m) => m.id === model);
  if (
    !expected ||
    !(await local('tags')).models.some(
      (m) => m.name === model && m.digest === expected.digest,
    )
  )
    throw Error('固定モデル待ち');
  const fields = ['課題', '試作', '検収', '提案', '確認事項'];
  const reply = await local('chat', {
    model,
    messages,
    stream: false,
    think: false,
    format: {
      type: 'object',
      properties: Object.fromEntries(
        fields.map((field) => [field, { type: 'string' }]),
      ),
      required: fields,
      additionalProperties: false,
    },
    options: { temperature: 0.15, num_ctx: 8192, num_predict: 1600 },
  });
  if (!reply.done || reply.done_reason !== 'stop' || !reply.message?.content)
    throw Error('モデルの応答待ち');
  const parts = JSON.parse(reply.message.content);
  return fields
    .map((field) =>
      typeof parts[field] === 'string' && parts[field].trim()
        ? field + '　' + parts[field].trim()
        : '',
    )
    .join('\n');
}

const root = join(
  homedir(),
  'Library',
  'Application Support',
  'Noah',
  'eve-revenue',
);
const endpoint = 'https://avoado.si/api/noah/profile';
async function openBrowser(visible) {
  const { chromium } = createRequire(new URL('package.json', connector))(
    'playwright-core',
  );
  return chromium.launchPersistentContext(join(root, 'browser'), {
    channel: 'chrome',
    headless: !visible,
    acceptDownloads: false,
    chromiumSandbox: true,
    timeout: 20000,
  });
}
async function profileOf(browser) {
  const response = await browser.request.get(endpoint, {
    maxRedirects: 0,
    timeout: 12000,
  });
  try {
    if (response.status() === 401 || response.status() === 403)
      throw Error('サインイン待ち');
    if (!response.ok()) throw Error('登録情報の取得待ち');
    const view = await response.json();
    if (view.browserOwned) throw Error('サインイン待ち');
    return registration(view);
  } finally {
    await response.dispose();
  }
}

async function worker(db, token) {
  const controller = new AbortController();
  const { signal } = controller;
  const stop = () => controller.abort();
  process.on('SIGTERM', stop);
  process.on('SIGINT', stop);
  const lease = db.prepare('UPDATE runner SET heartbeat=? WHERE token=?');
  function heartbeat() {
    if (!lease.run(Date.now(), token).changes) stop();
  }
  heartbeat();
  let browser;
  let reviewing = false;
  const timer = setInterval(async () => {
    heartbeat();
    if (!browser || reviewing || signal.aborted) return;
    const request = db
      .prepare('SELECT nonce FROM reviews WHERE expires>? AND allowed=0')
      .get(Date.now());
    if (!request) return;
    reviewing = true;
    try {
      const { owner } = await profileOf(browser);
      db.prepare(
        'UPDATE reviews SET allowed=1 WHERE nonce=? AND EXISTS (SELECT 1 FROM runner WHERE owner=? AND token=?)',
      ).run(request.nonce, owner, token);
    } catch {
      /* No disclosure on failed authentication. */
    } finally {
      reviewing = false;
    }
  }, 500);
  let visible = false;
  const update = (state) =>
    db.prepare('UPDATE runner SET state=? WHERE token=?').run(state, token);
  try {
    while (!signal.aborted) {
      let delay = 900000;
      try {
        if (!browser) {
          browser = await openBrowser(visible);
          browser.once('close', () => {
            browser = undefined;
            visible = false;
          });
          if (visible)
            await browser.pages()[0].goto('https://avoado.si/noah', {
              waitUntil: 'domcontentloaded',
            });
        }
        const profile = async () => {
          heartbeat();
          signal.throwIfAborted();
          return profileOf(browser);
        };
        const current = await profile();
        heartbeat();
        signal.throwIfAborted();
        db.prepare(
          'UPDATE runner SET owner=coalesce(owner,?) WHERE token=?',
        ).run(current.owner, token);
        const { owner, turn } = db
          .prepare('SELECT owner,turn FROM runner')
          .get();
        update('探索中');
        const { scanned, saved } = await cycle({
          db,
          profile,
          signal,
          discover,
          assertActive: () => {
            if (!db.prepare('SELECT 1 FROM runner WHERE token=?').get(token))
              stop();
            signal.throwIfAborted();
          },
          infer,
          owner,
          turn,
        });
        db.prepare(
          'UPDATE runner SET turn=turn+1,state=?,last=? WHERE token=?',
        ).run(
          '次回待ち',
          JSON.stringify({ scanned, saved, at: new Date().toISOString() }),
          token,
        );
      } catch (error) {
        if (signal.aborted) break;
        const known = [
          'サインイン待ち',
          '登録情報の利用待ち',
          '対応スキル待ち',
          '本人の変更',
          '登録情報の変更',
          '公開募集の取得待ち',
          '固定モデル待ち',
          'モデルの応答待ち',
          '登録情報の取得待ち',
        ];
        const state = known.includes(error.message)
          ? error.message
          : '接続または実行エラー';
        update(state);
        if (
          ['本人の変更', '登録情報の利用待ち', '対応スキル待ち'].includes(state)
        )
          break;
        if (state === 'サインイン待ち' && !visible) {
          await browser?.close();
          visible = true;
          delay = 1000;
        } else delay = state === 'サインイン待ち' ? 15000 : 300000;
      }
      await sleep(delay, undefined, { signal }).catch(() => {});
    }
  } finally {
    clearInterval(timer);
    await browser?.close();
    db.prepare('UPDATE runner SET token=NULL WHERE token=?').run(token);
  }
}

async function cloudControl(action) {
  const browser = await openBrowser(true);
  const origin = 'https://avoado.si';
  const path = '/api/noah/eve-revenue';
  let scope;
  async function call(url, data) {
    const response = await browser.request.fetch(origin + url, {
      method: data ? 'POST' : 'GET',
      maxRedirects: 0,
      timeout: 75000,
      ...(data && {
        data,
        headers: { Origin: origin, 'X-Rock-Owner-Scope': scope },
      }),
    });
    try {
      if (response.status() === 403 || response.status() === 401)
        throw Error('Noahの運営本人でサインインしてください');
      if (!response.ok())
        throw Error('Noah ' + url.split('?')[0] + ' HTTP ' + response.status());
      return await response.json();
    } finally {
      await response.dispose();
    }
  }
  try {
    await browser
      .pages()[0]
      .goto(origin + '/noah', { waitUntil: 'domcontentloaded' });
    let state;
    for (let attempt = 0; attempt < 120; attempt++) {
      try {
        state = await call(path);
        break;
      } catch (error) {
        if (!error.message.includes('サインイン')) throw error;
        if (!attempt) console.log(error.message);
        await sleep(5000);
      }
    }
    if (!state) throw Error('サインイン待ちのため操作は未実施です');
    scope = state.ownerScope;
    if (action === 'cloud-stop') state = await call(path, { action: 'stop' });
    if (action === 'cloud-start' && !state.running) {
      const view = await call('/api/noah/profile');
      if (view.ownerScope !== scope) throw Error('本人が変わりました');
      registration(view);
      const id = '203eabfb-9025-45a1-9b99-4143f2b41d0d';
      const projectId = NOAH_EVE_HERMES_PROJECT;
      const plan = {
        name: 'Eve 公開募集の試作',
        summary: '有償募集を読み、試作と提案を本人用に準備する。',
        input: '公開募集の概要',
        outcome: '課題・試作・検収・提案・確認事項',
        acceptance: '外部へ送らず募集の課題に応えた試作がある。',
        steps: [
          { role: '依頼を読む', output: '課題と検収条件' },
          { role: '試作する', output: '成果案と提案文' },
        ],
      };
      const agents = await call('/api/noah/personal-agents');
      const found = agents.agents.find((a) => a.id === id);
      if (found && found.name !== plan.name)
        throw Error('登録済みAgentを確認してください');
      if (!found)
        await call('/api/noah/personal-agents', { id, plan, confirm: true });
      const endpoint = '/api/noah/cloud-agents';
      const connection = await call(
        endpoint +
          '?' +
          new URLSearchParams({ projectId, personalAgentId: id }),
      );
      if (connection.connection?.state !== 'connected')
        await call(endpoint, {
          action: 'connect',
          id: randomUUID(),
          projectId,
          personalAgentId: id,
          confirm: false,
        });
      state = await call(path, { action: 'start', agentId: id, confirm: true });
    }
    console.log({
      running: state.running,
      state: state.state,
      turns: state.turns,
      due: state.due,
    });
    if (action === 'cloud-review') console.log(state.results);
  } finally {
    await browser.close();
  }
}

async function main(action, arg) {
  process.umask(0o077);
  const path = join(root, 'work.sqlite');
  if (action === 'status' && !existsSync(path))
    return console.log({ running: false, state: '停止中' });
  if (action !== 'status') mkdirSync(root, { recursive: true, mode: 0o700 });
  const db = new DatabaseSync(path, { readOnly: action === 'status' });
  const status = () => {
    const { token, heartbeat, state, turn, last } = db
      .prepare('SELECT * FROM runner')
      .get();
    console.log({
      running: Boolean(token && Date.now() - heartbeat < 30000),
      state,
      turn,
      last: JSON.parse(last),
    });
  };
  if (action === 'status') return status();
  setup(db);
  db.exec(`CREATE TABLE IF NOT EXISTS reviews(nonce TEXT PRIMARY KEY,expires INTEGER,allowed INTEGER);
    DELETE FROM reviews WHERE expires<unixepoch()*1000;
    CREATE TABLE IF NOT EXISTS runner(id INTEGER PRIMARY KEY,token TEXT,heartbeat INTEGER,state TEXT,owner TEXT,turn INTEGER,last TEXT);
    INSERT OR IGNORE INTO runner VALUES(1,NULL,0,'停止中',NULL,0,NULL);`);
  if (
    ['cloud-start', 'cloud-stop', 'cloud-status', 'cloud-review'].includes(
      action,
    )
  ) {
    if (
      db
        .prepare('SELECT 1 FROM runner WHERE token IS NOT NULL AND heartbeat>?')
        .get(Date.now() - 30000)
    )
      throw Error('先にMacの運転をstopで停止してください');
    return cloudControl(action);
  }
  if (action === 'worker' && arg) return worker(db, arg);
  if (action === 'start') {
    const token = randomUUID();
    const claimed = db
      .prepare(
        "UPDATE runner SET token=?,heartbeat=?,state='起動中' WHERE token IS NULL OR heartbeat<?",
      )
      .run(token, Date.now(), Date.now() - 30000);
    if (claimed.changes) {
      const child = spawn(
        process.execPath,
        [fileURLToPath(import.meta.url), 'worker', token],
        { detached: true, stdio: 'ignore' },
      );
      child.unref();
      await sleep(1500);
    }
  } else if (action === 'stop') {
    db.exec("UPDATE runner SET token=NULL,state='停止中'");
  } else if (action === 'review') {
    const nonce = randomUUID();
    const until = Date.now() + 15000;
    db.prepare('INSERT INTO reviews VALUES(?,?,0)').run(nonce, until);
    try {
      while (Date.now() < until) {
        const auth = db
          .prepare(
            'SELECT owner FROM runner,reviews WHERE token IS NOT NULL AND allowed=1 AND nonce=? AND expires>?',
          )
          .get(nonce, Date.now());
        if (auth) {
          console.log(
            db
              .prepare(
                'SELECT id,title,budget,state,version,result FROM work WHERE owner=? ORDER BY created DESC LIMIT 20',
              )
              .all(auth.owner),
          );
          return;
        }
        await sleep(300);
      }
      console.error('起動中のNoahで本人を確認できませんでした。');
      process.exitCode = 1;
    } finally {
      db.prepare('DELETE FROM reviews WHERE nonce=?').run(nonce);
    }
    return;
  } else if (action !== 'status') throw Error('start | status | stop | review');
  status();
}

if (import.meta.main) await main(...process.argv.slice(2));
