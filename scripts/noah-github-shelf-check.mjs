#!/usr/bin/env node
// 棚の GitHub の物（task 146 の 8 章の 3 の前段）が、今も公開されているか・保存済み（archived）か・最後にいつ更新されたかを読む。
// 読むのは GitHub の検索 API の公開の情報だけ。コードは取らず、動かさない（知らない人のコードを、鍵のある所で動かさない）。
//
//   node scripts/noah-github-shelf-check.mjs --registry=<agent-registry の JSON> --out=<Git の外の dir>
//     registry は本番の /api/noah/agent-registry をそのまま保存した物。gh（この環境の GitHub の鍵）で検索 API を読む。
//
// 分け方（1 回の読み。D にするのは、6 時間以上あけた 2 回目も同じだった時。task 146 の 3 章）:
//   missing   検索で見つからない（消えた・非公開になった・名前が変わった。区別はしていない）
//   unread    読めなかった（通信や鍵の誤り）。見つからないとは数えない
//   archived  保存済み（作者が更新を止めた）
//   stale     公開されているが、最後の更新（push）が 365 日より前
//   active    公開されていて、365 日以内に更新がある
import { execFileSync } from 'node:child_process';
import { mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import { join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';

const STALE_DAYS = 365;

/** 棚の URL から「持ち主/名前」を取り出す（github.com の物だけ。下の階層は捨てる）。 */
export function noahGithubRepository(url) {
  const match = /^https:\/\/github\.com\/([A-Za-z0-9-]{1,39})\/([A-Za-z0-9._-]{1,100})(?:[/?#].*)?$/u.exec(String(url ?? ''));
  if (!match) return null;
  const name = match[2].replace(/\.git$/u, '');
  return name && name !== '.' && name !== '..' ? `${match[1]}/${name}` : null;
}

/** 検索の 1 回に入れる repo: の並びを作る（GitHub の検索は 256 文字まで。余裕を見て maxChars）。 */
export function noahGithubBatches(repositories, maxChars = 230) {
  const batches = [];
  let current = [];
  let length = 0;
  for (const repository of new Set(repositories)) {
    const term = `repo:${repository}`;
    if (current.length && length + term.length + 1 > maxChars) { batches.push(current); current = []; length = 0; }
    current.push(repository);
    length += term.length + 1;
  }
  if (current.length) batches.push(current);
  return batches;
}

/** 1 件の分け方。found は検索の結果の 1 行（見つからなければ null）。 */
export function noahGithubShelfKind(found, checkedAtMs) {
  if (!found) return 'missing';
  if (found.archived) return 'archived';
  const pushed = Date.parse(found.pushed_at ?? '');
  if (!Number.isFinite(pushed) || checkedAtMs - pushed > STALE_DAYS * 86_400_000) return 'stale';
  return 'active';
}

function search(repositories) {
  const query = repositories.map((repository) => `repo:${repository}`).join(' ');
  const raw = execFileSync('gh', ['api', '-X', 'GET', 'search/repositories', '-f', `q=${query}`, '-f', 'per_page=100'], { encoding: 'utf8', maxBuffer: 20 * 1024 * 1024, stdio: ['ignore', 'pipe', 'pipe'] });
  return JSON.parse(raw).items ?? [];
}

/**
 * 1 件ずつ読み直した時の失敗の種類。GitHub が「無い・見えない」と答えた時（HTTP 422）だけを、見つからないと数える。
 * それ以外（502・認証・通信の切れ）は、読めなかった物として残す（2026-12-04 の 2 回目の読みで、通信の失敗を見つからないと数えかけた）。
 */
export function noahGithubSearchFailure(message) {
  return /HTTP 422\b/u.test(String(message ?? '')) ? 'missing' : 'unread';
}

/** 続けて読めなかった回数がこれに届いたら、残りは読まずに止める（読めない時に、全部の件を 1 件ずつ回らない）。 */
const UNREAD_STOP = 5;

const sleep = (ms) => new Promise((done) => setTimeout(done, ms));

if (process.argv[1] && fileURLToPath(import.meta.url) === process.argv[1]) {
  const args = process.argv.slice(2);
  const flag = (name) => args.find((value) => value.startsWith(`--${name}=`))?.slice(name.length + 3);
  if (!flag('registry') || !flag('out')) {
    console.error('使い方: node scripts/noah-github-shelf-check.mjs --registry=<agent-registry の JSON> --out=<Git の外の dir>');
    process.exit(2);
  }
  const registry = JSON.parse(readFileSync(resolve(flag('registry')), 'utf8'));
  const rows = registry.products.map((product) => ({ id: product.id, repository: noahGithubRepository(product.url) })).filter((row) => row.repository);
  const checkedAt = new Date();
  const found = new Map();
  const failed = [];
  // 検索 API は 1 分 30 回まで。1 回ごとに 2.2 秒あける。
  for (const batch of noahGithubBatches(rows.map((row) => row.repository))) {
    try {
      for (const item of search(batch)) found.set(item.full_name.toLowerCase(), item);
    } catch (error) {
      failed.push({ batch, error: String(error.stderr ?? error.message).slice(0, 200) });
    }
    await sleep(2_200);
  }
  // まとめて読んで見つからなかった物は、1 件ずつ読み直す（1 件の誤りで、並び全部を落とさないため）。
  const unread = new Set();
  let unreadInRow = 0;
  for (const row of rows) {
    if (found.has(row.repository.toLowerCase())) continue;
    if (unreadInRow >= UNREAD_STOP) { unread.add(row.repository); continue; }
    try {
      for (const item of search([row.repository])) found.set(item.full_name.toLowerCase(), item);
      unreadInRow = 0;
    } catch (error) {
      if (noahGithubSearchFailure(error.stderr ?? error.message) === 'unread') { unread.add(row.repository); unreadInRow += 1; } else unreadInRow = 0;
    }
    await sleep(2_200);
  }
  const result = rows.map((row) => {
    const item = found.get(row.repository.toLowerCase()) ?? null;
    const kind = !item && unread.has(row.repository) ? 'unread' : noahGithubShelfKind(item, checkedAt.getTime());
    return { id: row.id, repository: row.repository, kind, archived: item?.archived ?? null,
      pushedAt: item?.pushed_at ?? null, stars: item?.stargazers_count ?? null, license: item?.license?.spdx_id ?? null };
  });
  const counts = Object.fromEntries(['active', 'stale', 'archived', 'missing', 'unread'].map((kind) => [kind, result.filter((row) => row.kind === kind).length]));
  const out = resolve(flag('out'));
  mkdirSync(out, { recursive: true });
  writeFileSync(join(out, 'github-shelf.json'), JSON.stringify({ checkedAt: checkedAt.toISOString(), registryAsOf: registry.asOf ?? null, counts, failed, rows: result }, null, 1));
  console.log(JSON.stringify({ checkedAt: checkedAt.toISOString(), total: result.length, counts, failedBatches: failed.length }));
  if (counts.unread > 0) {
    console.error(`読めなかった物が ${counts.unread} 件あります（${failed[0]?.error ?? '1 件ずつの読み直しの失敗'}）。この回の結果で、状態を決めないでください。`);
    process.exitCode = 1;
  }
}
