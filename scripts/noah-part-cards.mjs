#!/usr/bin/env node
// 部品のカード（data/noah-part-cards.json）を作る。
// 材料は 2 つ: 直接の検査の記録（scripts/noah-direct-probe.mjs mcp の direct-mcp.jsonl。道具の一覧と入力の形）と、
// 本番で動かした記録（scripts/noah-prod-check.mjs unverified --write の JSON。どの道具が成果を返したか）。
// カードにするのは、動かして成果が返った道具だけ。新しいカードの pain と evidence は null のまま置き、今あるカードの物は引き継ぐ（推測で埋めない。
// 書くのは人か Claude で、相手の説明と Noah 経由で返った成果を読んでから。2026-12-04 に 140 枚へ書いた）。
//
//   node scripts/noah-part-cards.mjs --probe=<direct-mcp.jsonl> --ran=<report.json>[,<report.json>…] [--date=YYYY-MM-DD] [--keep=<今の data/noah-part-cards.json>]
//   標準出力に、新しい data/noah-part-cards.json の中身を出す。
import { readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';

/** 動いた記録（works）と、道具の一覧から、カードを作る。今あるカードの pain・evidence は引き継ぐ。 */
export function noahBuildPartCards({ probeRows, ranRows, date, keep = [] }) {
  const servers = new Map(probeRows.filter((row) => Array.isArray(row.cards)).map((row) => [row.id, row]));
  const kept = new Map(keep.map((card) => [`${card.server}#${card.tool}`, card]));
  const cards = new Map(kept);
  const skipped = { noToolList: 0, toolGone: 0 };
  for (const ran of ranRows) {
    if (ran.kind !== 'works' || !ran.tool) continue;
    const server = servers.get(ran.id);
    if (!server) { skipped.noToolList += 1; continue; }
    const tool = server.cards.find((card) => card.tool === ran.tool);
    if (!tool) { skipped.toolGone += 1; continue; }
    const key = `${ran.id}#${ran.tool}`;
    const before = kept.get(key);
    cards.set(key, {
      server: ran.id, name: String(server.name ?? ran.name ?? ran.id).slice(0, 200), tool: tool.tool, ranAt: ran.at ?? date,
      consumes: tool.consumes, readOnly: tool.readOnly, description: tool.description,
      pain: before?.pain ?? null, evidence: before?.evidence ?? null,
    });
  }
  const list = [...cards.values()].sort((a, b) => a.server.localeCompare(b.server) || a.tool.localeCompare(b.tool));
  return { cards: list, skipped };
}

if (process.argv[1] && fileURLToPath(import.meta.url) === process.argv[1]) {
  const flag = (name) => process.argv.slice(2).find((value) => value.startsWith(`--${name}=`))?.slice(name.length + 3);
  const probe = flag('probe'), ran = flag('ran');
  if (!probe || !ran) { console.error('使い方: node scripts/noah-part-cards.mjs --probe=<direct-mcp.jsonl> --ran=<report.json>[,…] [--date=YYYY-MM-DD] [--keep=<今のカード>]'); process.exit(2); }
  const date = flag('date') ?? new Date().toISOString().slice(0, 10);
  const probeRows = readFileSync(probe, 'utf8').split('\n').filter(Boolean).map((line) => JSON.parse(line));
  const ranRows = ran.split(',').flatMap((path) => { const report = JSON.parse(readFileSync(path, 'utf8')); return report.unverified?.rows ?? report.rows ?? []; });
  const keepPath = flag('keep');
  const keep = keepPath ? JSON.parse(readFileSync(keepPath, 'utf8')).cards ?? [] : [];
  const built = noahBuildPartCards({ probeRows, ranRows, date, keep });
  console.error(JSON.stringify({ cards: built.cards.length, readOnly: built.cards.filter((card) => card.readOnly).length, skipped: built.skipped }));
  console.log(JSON.stringify({
    schema: 'noah-part-cards/1',
    asOf: date,
    note: JSON.parse(readFileSync(new URL('../data/noah-part-cards.json', import.meta.url), 'utf8')).note,
    cards: built.cards,
  }, null, 1));
}
