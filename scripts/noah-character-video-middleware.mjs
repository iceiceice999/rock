/**
 * 本人の Mac の Noah で、Agent を作る時にキャラクターの動画を一緒に作る入口（task 150）。
 * 本人の指示（2026-12-04）「エージェントビルドするときに…それも一緒に生成してほしい」。
 *
 * GET  /__noah/character-video               … 動画モデルが入っているか（ready）と、モデルの名前。
 * POST /__noah/character-video               … { id, name, summary, variation } で 1 本作り始める（同時に 1 本）。202 と job を返す。
 * GET  /__noah/character-video/<job>         … 作る状況（running・done・failed）。
 * GET  /__noah/character-video/<job>/video   … できた mp4（作り始めた本人だけ）。
 * 守りは /__noah/models と同じ: この Mac の localhost から、この Mac の本人だけ。作り始める時は同じ画面から（Origin）・本人の印（X-Rock-Owner-Scope）・JSON・4KB まで。
 */
import { createHash, randomUUID } from 'node:crypto';
import { existsSync, readFileSync, rmSync } from 'node:fs';
import { join } from 'node:path';
import { isLocalRuntimeHost, isLocalRuntimeRequest } from '../lib/sky-private-loopback.mjs';
import { NOAH_CHARACTER_HOME, fastvideoGenerator, makeNoahCharacterClip, readNoahCharacterVideoReady } from './noah-character-video.mjs';

const SCOPE = /^owner-v1:[a-f0-9]{64}$/;
const ROUTE = /^\/__noah\/character-video(?:\/([a-f0-9-]{36})(\/video)?)?$/;
const failure = (status, message) => Object.assign(new Error(message), { status });
const view = (job) => ({ id: job.id, state: job.state, error: job.error });

/** 入力を確かめて、作る Agent の形にする。id が無い下書きは、名前から決まる id にする（同じ名前は同じキャラクター）。 */
export function noahCharacterVideoRequest(value) {
  if (!value || typeof value !== 'object' || Array.isArray(value) || Object.keys(value).some((key) => !['id', 'name', 'summary', 'variation'].includes(key))) throw failure(400, '入力を確かめてください。');
  const text = (item, max) => typeof item === 'string' && item.length <= max && !Array.from(item).some((char) => { const code = char.charCodeAt(0); return (code < 32 && code !== 9 && code !== 10) || code === 127; });
  const { id = '', name, summary = '', variation = 0 } = value;
  if (!text(id, 200) || !text(name, 100) || !name.trim() || !text(summary, 2000) || !Number.isInteger(variation) || variation < 0 || variation > 1000) throw failure(400, '名前・説明・作り直しの回数を確かめてください。');
  const agentId = /^[\w:.@/-]{1,200}$/u.test(id) ? id : `draft:${createHash('sha256').update(name.trim().toLowerCase()).digest('hex').slice(0, 16)}`;
  return { agent: { id: agentId, name: name.trim(), summary: summary.trim() }, variation };
}

/** 作る仕事の置き場（この Mac の中だけ。終わった物は新しい 8 件だけ残す）。 */
export function createNoahCharacterVideoJobs({ home = NOAH_CHARACTER_HOME, readReady = readNoahCharacterVideoReady, generator = fastvideoGenerator, makeClip = makeNoahCharacterClip, keep = 8 } = {}) {
  const jobs = new Map();
  const stop = new AbortController();
  let running = null;
  const forget = () => {
    for (const job of [...jobs.values()].filter((item) => item.state !== 'running').slice(0, Math.max(0, jobs.size - keep))) {
      jobs.delete(job.id);
      rmSync(job.dir, { recursive: true, force: true });
    }
  };
  return {
    ready: () => readReady(home),
    start(owner, { agent, variation }) {
      const ready = readReady(home);
      if (!ready) throw failure(409, 'キャラクターの動画モデルが、この Mac に入っていません。');
      if (running) throw failure(409, 'この Mac でキャラクターの動画を作っています。終わってから、もう一度試してください。');
      const id = randomUUID();
      const job = { id, owner, state: 'running', error: null, file: null, dir: join(home, 'jobs', id) };
      jobs.set(id, job);
      running = Promise.resolve()
        .then(() => makeClip({ agent, outDir: job.dir, generate: generator(ready), model: ready.model, variation, signal: stop.signal }))
        .then(({ clip }) => { job.file = join(job.dir, `${clip.file}.mp4`); job.state = 'done'; })
        .catch((error) => {
          job.state = 'failed';
          job.error = error?.code === 'checks_failed' ? '何回か作りましたが、色や明るさが合いませんでした。もう一度作るか、自分の画像・動画を選んでください。' : `キャラクターの動画を作れませんでした。${error?.message ?? ''}`.trim();
        })
        .finally(() => { running = null; forget(); });
      return view(job);
    },
    get: (owner, id) => { const job = jobs.get(id); return job && job.owner === owner ? job : null; },
    /** 試験と、終わる時の片付け用。 */
    settled: () => running ?? Promise.resolve(),
    close() { stop.abort(); },
  };
}

export function characterVideoMiddleware({ port, getOwner, jobs }) {
  return async (request, response, next) => {
    const match = ROUTE.exec(request.url?.split('?')[0] ?? '');
    if (!match) return next();
    const send = (status, data) => {
      response.writeHead(status, { 'Content-Type': 'application/json', 'Cache-Control': 'no-store', 'X-Content-Type-Options': 'nosniff' });
      response.end(JSON.stringify(data));
    };
    try {
      const post = request.method === 'POST';
      if (!['GET', 'POST'].includes(request.method) || (post && match[1])) throw failure(405, '対応しない操作です。');
      if (!isLocalRuntimeHost(request, port) || request.headers['sec-fetch-site'] === 'cross-site' || (post && !isLocalRuntimeRequest(request, port))) throw failure(403, 'この Mac の Noah から操作してください。');
      const owner = await getOwner(request);
      if (!owner?.localHostOwner || !SCOPE.test(owner.ownerScope ?? '')) throw failure(403, 'この Mac の本人として接続してください。');
      const scope = owner.ownerScope;
      if (post) {
        if (request.headers['x-rock-owner-scope'] !== scope) throw failure(409, 'アカウントが変わりました。画面を開き直してください。');
        if (!request.headers['content-type']?.startsWith('application/json')) throw failure(415, 'JSON で指定してください。');
        const chunks = [];
        let size = 0;
        for await (const chunk of request) { size += chunk.length; if (size > 4096) throw failure(413, '入力が大きすぎます。'); chunks.push(chunk); }
        let value;
        try { value = JSON.parse(Buffer.concat(chunks).toString('utf8')); } catch { throw failure(400, 'JSON を確かめてください。'); }
        return send(202, { ownerScope: scope, job: jobs.start(scope, noahCharacterVideoRequest(value)) });
      }
      if (!match[1]) { const ready = jobs.ready(); return send(200, { ownerScope: scope, ready: Boolean(ready), model: ready?.model ?? null }); }
      const job = jobs.get(scope, match[1]);
      if (!job) throw failure(404, '見つかりません。');
      if (!match[2]) return send(200, { ownerScope: scope, job: view(job) });
      if (job.state !== 'done' || !job.file || !existsSync(job.file)) throw failure(409, 'まだできていません。');
      const bytes = readFileSync(job.file);
      response.writeHead(200, { 'Content-Type': 'video/mp4', 'Content-Length': String(bytes.length), 'Cache-Control': 'no-store', 'X-Content-Type-Options': 'nosniff' });
      response.end(bytes);
    } catch (error) {
      send(error?.status ?? 503, { error: error?.status ? error.message : 'キャラクターの動画の入口を使えません。' });
    }
  };
}
