// Eve の組み方（task 126 の 3.1）を、本番の一覧の今の事実と、同梱の道具の定義で回し、棚のパッケージの下書きを作る。
//
// 使い方（--experimental-strip-types が要る。lib の .ts を読むため）:
//   node --experimental-strip-types scripts/noah-shelf-assemble.mjs              本番の公開の一覧を読み、組んだ結果を表で出すだけ
//   node --experimental-strip-types scripts/noah-shelf-assemble.mjs --write      data/noah-shelf-eve-packages.json に書く
//   --listing <file>（保存した一覧の JSON。{ items: [...] } か配列）・--save-listing <file>（読んだ一覧を保存）・--origin https://avoado.si
//
// 決まり:
// - 本番には書かない。読むのは公開の一覧（GET /api/noah/intake の頁）だけ。Agent は呼ばない（握手もしない）。
// - 道具の定義は、同梱の写し（data/noah-tool-catalog.json。道具の数が本番と同じ写し）と、日本語の 1 行（data/noah-tool-summary-ja.json）。
//   写しの無い系列は、道具が分からないので当てない（数を出す）。
// - 書く物は下書きだけ。/noah/review の「棚」の「カードを置く」へ、そのまま貼れる（data/noah-shelf-first-cards.json と同じ形）。
//   棚に出すのは、運営が 1 回動かして最後の成果まで返り、「確かめた」を押した後（docs/noah/spec-110-shelf.md の 4 章・19 章）。
import { readFileSync, writeFileSync } from 'node:fs';
import { dirname, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';

export const NOAH_EVE_PACKAGES_PATH = 'data/noah-shelf-eve-packages.json';
const root = resolve(dirname(fileURLToPath(import.meta.url)), '..');

/** 一覧の頁を、終わりまで読む（1 頁 20 件。間を空けて、本番に負担をかけない）。 */
export async function readNoahListing(origin, get = (url) => fetch(url, { headers: { Accept: 'application/json' }, signal: AbortSignal.timeout(60_000) })) {
  const items = [];
  for (let cursor = null, page = 0; page < 200; page++) {
    const response = await get(`${origin}/api/noah/intake${cursor ? `?cursor=${encodeURIComponent(cursor)}` : ''}`);
    if (!response.ok) throw new Error(`掲載の一覧を読めません（${response.status}）。`);
    const json = await response.json();
    items.push(...(json.items ?? []));
    cursor = json.nextCursor;
    if (!cursor) break;
    await new Promise((done) => setTimeout(done, 250));
  }
  return items;
}

/** 下書きを、1 行に 1 枚の配列にする（貼る欄で読みやすく、差分が見やすい）。 */
export const noahEvePackagesJson = (packages) => `[\n${packages.map((pkg) => JSON.stringify(pkg)).join(',\n')}\n]\n`;

async function main() {
  const args = process.argv.slice(2);
  const value = (name) => { const at = args.indexOf(name); return at >= 0 ? args[at + 1] : undefined; };
  const origin = value('--origin') ?? 'https://avoado.si';
  const { assembleNoahPackages, noahAssemblyTools, NOAH_PACKAGE_TYPES } = await import('../lib/noah-shelf-assembly.ts');
  const listingFile = value('--listing');
  const raw = listingFile ? JSON.parse(readFileSync(resolve(listingFile), 'utf8')) : await readNoahListing(origin);
  const listing = Array.isArray(raw) ? raw : raw.items;
  const saveTo = value('--save-listing');
  if (saveTo) writeFileSync(resolve(saveTo), `${JSON.stringify({ origin, readAt: new Date().toISOString(), items: listing })}\n`);
  const catalog = JSON.parse(readFileSync(resolve(root, 'data/noah-tool-catalog.json'), 'utf8')).series;
  const ja = JSON.parse(readFileSync(resolve(root, 'data/noah-tool-summary-ja.json'), 'utf8')).series;
  const { tools, families } = noahAssemblyTools(listing, catalog, ja);
  const { assembled, skipped } = assembleNoahPackages(tools);

  console.log(`本番の一覧 ${families.listed} 系列: 道具の写しあり ${families.withTools}・写し無し ${families.missing}・道具の数が本番と違う ${families.changed}。道具 ${tools.length} 個。`);
  for (const item of assembled) {
    const type = NOAH_PACKAGE_TYPES.find((candidate) => candidate.id === item.typeId);
    console.log(`\n${item.package.id}（${item.package.shelf}・${item.package.steps.length} 工程）${item.package.title}`);
    item.picks.forEach((pick, index) => {
      const alternates = item.alternates[index].map((alt) => `${alt.familyId} ${alt.tool}`).join(' / ') || 'なし';
      console.log(`  ${index + 1}. ${type?.slots[index].role ?? ''}: ${pick.familyId} ${pick.tool}（語 ${pick.toolHits}+${pick.agentHits}・実績 ${pick.people} 人・${pick.oneTap ? '押すだけ' : '入力あり'}）次の候補: ${alternates}`);
    });
  }
  for (const skip of skipped) console.log(`\n組めなかった型: ${skip.typeId}（枠 ${skip.slot === null ? '-' : skip.slot + 1}・${skip.reason}）${skip.detail}`);
  console.log(`\n組めた型 ${assembled.length}（2 工程以上 ${assembled.filter((item) => item.package.steps.length >= 2).length}）・組めなかった型 ${skipped.length}。`);
  if (args.includes('--write')) {
    writeFileSync(resolve(root, NOAH_EVE_PACKAGES_PATH), noahEvePackagesJson(assembled.map((item) => item.package)));
    console.log(`${NOAH_EVE_PACKAGES_PATH} に下書き ${assembled.length} 枚を書きました。`);
  }
}

if (process.argv[1] && resolve(process.argv[1]) === fileURLToPath(import.meta.url)) await main();
