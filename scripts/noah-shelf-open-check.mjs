// 棚を開ける前の確かめ（task 126 の 3.4）。本番の公開の一覧を読み、置くカード（最初の 17 枚と Eve の下書き）が
// 運営の「動かして確かめた」にできるか（工程の Agent が全部一覧にある）と、受入（task 126 の 4 章）に届くかを出す。
//
// 使い方（--experimental-strip-types が要る。lib の .ts を読むため）:
//   node --experimental-strip-types scripts/noah-shelf-open-check.mjs            本番の公開の一覧と、棚の入口の状態を読んで、表で出す
//   --listing <file>（保存した一覧の JSON。{ items: [...] } か配列）・--origin https://avoado.si・--json（結果を JSON で出す）
//
// 決まり: 本番には書かない。読むのは、公開の一覧（GET /api/noah/intake の頁）と、棚の入口（GET /api/noah/shelf。閉じている間は 404）だけ。
// Agent は呼ばない。棚を開けない。開けるのは、本人に見せて答えをもらった後（docs/noah/spec-110-shelf.md の 22 章）。
import { readFileSync } from 'node:fs';
import { dirname, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { readNoahListing } from './noah-shelf-assemble.mjs';

const root = resolve(dirname(fileURLToPath(import.meta.url)), '..');

async function main() {
  const args = process.argv.slice(2);
  const value = (name) => { const at = args.indexOf(name); return at >= 0 ? args[at + 1] : undefined; };
  const origin = value('--origin') ?? 'https://avoado.si';
  const { noahShelfOpenReport, NOAH_SHELF_OPEN_ACCEPTANCE } = await import('../lib/noah-shelf-open.ts');
  const { parseNoahPackage } = await import('../lib/noah-shelf.ts');
  const read = (path) => JSON.parse(readFileSync(resolve(root, path), 'utf8')).map((pkg) => parseNoahPackage(pkg));
  const first = read('data/noah-shelf-first-cards.json'), eve = read('data/noah-shelf-eve-packages.json');
  const listingFile = value('--listing');
  const raw = listingFile ? JSON.parse(readFileSync(resolve(listingFile), 'utf8')) : await readNoahListing(origin);
  const listing = Array.isArray(raw) ? raw : raw.items ?? [];
  // 棚の入口（閉じている間は 404）。保存した一覧で回す時は、読まない。
  let shelf = null;
  if (!listingFile) {
    try { shelf = (await fetch(`${origin}/api/noah/shelf`, { headers: { Accept: 'application/json' }, signal: AbortSignal.timeout(30_000) })).status; } catch { shelf = 'unreachable'; }
  }
  const report = noahShelfOpenReport({ first, eve }, listing);
  if (args.includes('--json')) { console.log(JSON.stringify({ origin, listing: listing.length, shelf, ...report }, null, 2)); return; }
  console.log(`本番の一覧 ${listing.length} 系列。棚の入口: ${shelf === null ? '読んでいない' : shelf === 404 ? '閉じている（404）' : shelf}`);
  for (const card of report.cards) {
    const missing = card.agents.filter((agent) => !agent.listed).map((agent) => agent.familyId);
    console.log(`${card.state === 'ready' ? '○' : '×'} ${card.id}（${card.source === 'first' ? '最初の 17 枚' : 'Eve'}・${card.shelf}・${card.remotes} 工程）${card.title}`
      + `${missing.length ? `  一覧に無い: ${missing.join('、')}` : ''}${card.alternates.total ? `  次の候補 ${card.alternates.listed}/${card.alternates.total} が一覧にある` : ''}`);
  }
  for (const row of report.shelves) console.log(`${row.name}: 置いて確かめられる ${row.ready} 枚（2 工程以上 ${row.multi} 枚）`);
  const { eachShelf, multiStep, multiReady } = report.acceptance;
  console.log(`受入: 棚 3 段にそれぞれ ${NOAH_SHELF_OPEN_ACCEPTANCE.perShelf} 枚以上は${eachShelf ? '届く' : '届かない'}。2 工程以上は ${multiReady} 枚（${NOAH_SHELF_OPEN_ACCEPTANCE.multiStep} 枚以上に${multiStep ? '届く' : '届かない'}）。`
    + '届くのは、運営が全部を置き、1 回ずつ動かして「確かめた」にした時。');
}

if (process.argv[1] && resolve(process.argv[1]) === fileURLToPath(import.meta.url)) await main();
