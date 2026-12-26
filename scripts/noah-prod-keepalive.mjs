#!/usr/bin/env node
// 「利用可能」の表示を保つ。仕事の入口を確かめた Agent（data/noah-reviewed-endpoints.json）を、
// 決まった害の無い入力で、知らない人と同じ API から 1 回ずつ頼む。
//
// なぜ要るか: 「利用可能」は、本番で仕事が成功してから 24 時間だけ付く（lib/noah-agent-availability.ts）。
// 誰も使わない日は、動いている Agent も「未確認」に戻る。2026-12-04 の本番は、786 件のうち利用可能が 0 件だった。
// 本人の決定（2026-12-04、任された既定）: 入口を確かめた物だけ、決まった入力で確かめる。回数は 1 日 2 回（12 時間ごと）。
// 1 日 1 回だと、24 時間の窓が次の回の直前に切れ、予定の遅れの分だけ毎日「未確認」に戻るため。
//
// 使い方（origin を省くと https://avoado.si）:
//   node scripts/noah-prod-keepalive.mjs [origin]            頼まない。対象と、今の入力欄を出す（入力欄を読むために、ブラウザだけの本人を 1 人作る）。
//   node scripts/noah-prod-keepalive.mjs [origin] --write    書き込みあり。ブラウザだけの本人を 1 人作り、1 件ずつ頼む。
//   --ids=AG0491,AG0477  その物だけ。
//
// 決まり:
// - 頼むのは、data/noah-reviewed-endpoints.json にある入口だけ。入力もそこに書いた物だけ（公開の値。本人の情報を入れない）。
// - 同じ相手へは 1 回だけ。間を 6.5 秒あける。Noah の上限（1 分 6 件）を守る。
// - 休んでいる相手は、入口の一覧を読み直す事で起きるのを待つ（75 秒 × 2 回まで）。仕事を頼むのは、起きた後の 1 回だけ。
// - Hugging Face が検査の結果を出していない相手は、Spider が止める（正しい動き）。「検査の結果待ち」（scan-waiting）として失敗と分けて数え、
//   警告を出す。印は付かないので、成功にも数えない。Hub に届かない・形が読めない時は、今までどおり失敗。
// - Noah の runtime の中に「持ち主のいない仕事」を作らない。外から、本物の入口を通す。
// - 返った文が期待と違う時は、成功に数えない（終わりの値が 1）。秘密の値・Cookie・成果の全文は出力しない。
import { randomUUID } from 'node:crypto';
import { readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { HUGGING_FACE_SCAN_WAITING } from '../toolkits/spider-guard/huggingface-scan.mjs';

/** 相手の repository を、確かめた入口の表・棚の台帳・稼働の一覧から、頼む先にする。 */
export function noahKeepaliveTargets(reviewed, products, availability, ids = []) {
  const wanted = new Set(ids);
  const repository = (url) => /^https:\/\/huggingface\.co\/spaces\/([^/?#]+\/[^/?#]+)/iu.exec(url ?? '')?.[1]?.toLowerCase() ?? null;
  const byRepository = new Map(products.map((product) => [repository(product.url), product.id]));
  const projectOf = new Map(availability.map((item) => [item.id, item.projectId]));
  const targets = [];
  for (const entry of reviewed) {
    const agentId = byRepository.get(entry.repository.toLowerCase()) ?? null;
    if (wanted.size && !wanted.has(agentId)) continue;
    targets.push({ repository: entry.repository, api: entry.api, agentId, projectId: agentId ? projectOf.get(agentId) ?? null : null, probe: entry.probe });
  }
  return targets;
}

/** 返った仕事を、表の分け方にする。期待の文が入っていない成果は、動いたと数えない。 */
export function noahKeepaliveKind(view, probe) {
  if (!view) return 'no-answer';
  if (view.state === 'succeeded') {
    const text = typeof view.result?.text === 'string' ? view.result.text : JSON.stringify(view.result ?? '');
    return new RegExp(probe.expect, 'iu').test(text) ? 'works' : 'unexpected';
  }
  if (view.state === 'failed') return 'failed';
  return `not-finished-${view.state ?? 'unknown'}`;
}

/** 断られた理由が、検査の結果待ちだけかどうか。理由の文は、門と同じ 1 か所から読む。 */
export function noahKeepaliveStopKind(error, otherwise) {
  return error === HUGGING_FACE_SCAN_WAITING ? 'scan-waiting' : otherwise;
}

/** 赤にするのは、直す所がある時だけ。結果待ちの件数は、別に出す。 */
export function noahKeepaliveVerdict(rows, write) {
  const good = new Set(['no-probe', 'scan-waiting', write ? 'works' : 'planned']);
  return { ok: rows.every((row) => good.has(row.kind)), waiting: rows.filter((row) => row.kind === 'scan-waiting').length };
}

export async function noahProdKeepalive({ origin, write = false, ids = [], reviewed, log = () => undefined, fetcher = fetch,
  sleep = (ms) => new Promise((resolve) => setTimeout(resolve, ms)) }) {
  const person = { cookie: '', scope: null };
  const call = async (path, { method = 'GET', body, raw = false } = {}) => {
    const headers = { Origin: origin, Accept: 'application/json', 'User-Agent': 'Mozilla/5.0 Noah-prod-check' };
    if (person.cookie) headers.Cookie = person.cookie;
    if (body !== undefined) headers['Content-Type'] = 'application/json';
    if (person.scope && method !== 'GET') headers['X-Rock-Owner-Scope'] = person.scope;
    const response = await fetcher(origin + path, { method, headers, ...(body === undefined ? {} : { body: JSON.stringify(body) }), redirect: 'manual', signal: AbortSignal.timeout(300_000) });
    const set = response.headers.get('set-cookie');
    if (set?.startsWith('__Host-noah_access=')) person.cookie = set.split(';')[0];
    const text = await response.text();
    if (raw) return { status: response.status, text };
    let data = null;
    try { data = JSON.parse(text); } catch { /* not json */ }
    return { status: response.status, data };
  };
  const [registry, availability] = await Promise.all([call('/api/noah/agent-registry'), call('/api/noah/agent-availability')]);
  const before = { total: availability.data?.total ?? null, available: availability.data?.available ?? null };
  const targets = noahKeepaliveTargets(reviewed, registry.data?.products ?? [], availability.data?.items ?? [], ids);
  await call('/api/noah/session', { method: 'POST' });
  person.scope = (await call('/api/noah/profile')).data?.ownerScope ?? null;
  const rows = [];
  let last = 0;
  for (const target of targets) {
    const row = { agentId: target.agentId, repository: target.repository, api: target.api };
    try {
      if (!target.projectId) { row.kind = 'not-listed'; rows.push(row); continue; }
      // 相手の計算が大きい入口は、自動では頼まない（probe が null）。利用者の仕事が成功した時だけ「利用可能」になる。
      if (!target.probe) { row.kind = 'no-probe'; rows.push(row); continue; }
      // 休んでいる Space は、最初に読んだ時に入口の一覧を返さない事がある（読みに行った事で起き始める）。
      // 75 秒待って、2 回まで読み直す。それでも返らなければ、動いていないと数える。
      const plan = async () => {
        const answer = await call(`/api/noah/provider?project=${encodeURIComponent(target.projectId)}`);
        return { planned: answer, endpoint: answer.data?.plan?.endpoints?.find((one) => one.name === target.api) };
      };
      let { planned, endpoint } = await plan();
      for (let again = 0; again < 2 && (planned.status !== 200 || !endpoint); again++) {
        row.woke = again + 1;
        log(`  ${target.agentId} の入口の一覧が返らない。75 秒待って読み直す（${again + 1} 回目）`);
        await sleep(75_000);
        ({ planned, endpoint } = await plan());
      }
      if (planned.status !== 200 || !endpoint) { row.error = planned.data?.error ?? `入口 ${target.api} がありません。`; row.kind = noahKeepaliveStopKind(row.error, 'plan-failed'); rows.push(row); continue; }
      row.fields = endpoint.fields.filter((field) => field.kind !== 'fixed').map((field) => `${field.name}:${field.kind}${field.optional ? '?' : ''}`);
      if (!write) { row.kind = 'planned'; rows.push(row); continue; }
      const wait = 6500 - (Date.now() - last);
      if (wait > 0) await sleep(wait);
      last = Date.now();
      const id = randomUUID();
      const accepted = await call('/api/noah/provider', { method: 'POST', body: { id, projectId: target.projectId, api: target.api, digest: endpoint.digest, input: target.probe.input, confirm: true } });
      if (![200, 202].includes(accepted.status)) { row.error = accepted.data?.error ?? `HTTP ${accepted.status}`; row.kind = noahKeepaliveStopKind(row.error, 'refused'); rows.push(row); continue; }
      // 仕事が終わるまで、相手の応答を Noah 経由で待つ（1 行ごとの JSON。最後の行が結果）。
      let view = null;
      for (let attempt = 0; attempt < 4 && !['succeeded', 'failed', 'stopped'].includes(view?.state); attempt++) {
        const waited = await call(`/api/noah/provider?work=${id}`, { raw: true });
        const line = waited.text.split('\n').map((part) => part.trim()).filter(Boolean).at(-1);
        try { view = line ? JSON.parse(line) : view; } catch { /* まだ途中 */ }
        if (!['succeeded', 'failed', 'stopped'].includes(view?.state)) await sleep(5000);
      }
      const read = await call(`/api/noah/ask/${id}`);
      const full = read.status === 200 && read.data?.state ? read.data : view;
      row.kind = noahKeepaliveStopKind(full?.error, noahKeepaliveKind(full, target.probe));
      row.chars = (typeof full?.result?.text === 'string' ? full.result.text : '').length;
      if (row.kind !== 'works') row.error = String(full?.error ?? '').slice(0, 200) || null;
    } catch (error) {
      row.kind = 'script-error';
      row.error = String(error?.message ?? error).slice(0, 200);
    }
    rows.push(row);
    log(`${rows.length}/${targets.length} ${row.kind} ${row.agentId ?? row.repository}`);
  }
  const after = write ? await call('/api/noah/agent-availability') : availability;
  const counts = {};
  for (const row of rows) counts[row.kind] = (counts[row.kind] ?? 0) + 1;
  return {
    ...noahKeepaliveVerdict(rows, write),
    write, before, after: { total: after.data?.total ?? null, available: after.data?.available ?? null }, counts, rows,
  };
}

if (process.argv[1] && fileURLToPath(import.meta.url) === process.argv[1]) {
  const args = process.argv.slice(2);
  const origin = (args.find((value) => /^https?:\/\//u.test(value)) ?? 'https://avoado.si').replace(/\/$/u, '');
  const ids = (args.find((value) => value.startsWith('--ids='))?.slice(6) ?? '').split(',').filter(Boolean);
  const reviewed = JSON.parse(readFileSync(new URL('../data/noah-reviewed-endpoints.json', import.meta.url), 'utf8')).endpoints;
  const report = await noahProdKeepalive({ origin, write: args.includes('--write'), ids, reviewed, log: (line) => console.error(line) });
  console.log(JSON.stringify(report, null, 1));
  // GitHub の画面に、警告として残す。赤にはしない。
  if (report.waiting) console.log(`::warning title=Hugging Face の検査の結果待ち::${report.waiting} 件は、検査の結果が出るまで Spider が止めています。「利用可能」は付きません。`);
  process.exit(report.ok ? 0 : 1);
}
