/**
 * カードの「書いた言葉」を作る道具（作業票 401）。通信しない。モデルを呼ばない。
 *   node scripts/noah-card-lines.mjs sources                  元の文を 1 行に 1 つの JSON で出す
 *   node scripts/noah-card-lines.mjs check <下書き.json>       規則に当て、落ちた行と理由を全部出す
 *   node scripts/noah-card-lines.mjs merge <下書き.json> [--reviewed <ID>]…   通った行だけを data/noah-card-lines.json に入れる
 *   node scripts/noah-card-lines.mjs sample <数> --seed <数>   人が見るための表を Markdown で出す
 * 下書きの形: { "<ID>": { "tool", "pain", "give", "get" } }
 */
import { readFileSync, writeFileSync } from 'node:fs';
import { pathToFileURL } from 'node:url';
import { noahCardLineProblem, noahCardLineSensitive } from '../lib/noah-card-line-rules.ts';
import { noahPinTopic } from '../lib/noah-pins.ts';

const at = (path) => new URL(`../${path}`, import.meta.url);
const json = (path) => JSON.parse(readFileSync(at(path), 'utf8'));
const FILE = 'data/noah-card-lines.json';

/** 最初の束: 本番で動き、困りごとが書いてある部品のカードの Agent。 */
export function cardLineSources() {
  const summaries = json('data/noah-summary-ja.json').series, tools = json('data/noah-tool-plain-ja.json').series;
  return new Map(json('data/noah-part-cards.json').cards.filter((card) => card.pain && summaries[card.server]).map((card) => {
    const { summary, ja } = summaries[card.server], base = { name: card.name, summary, summaryJa: ja, topic: noahPinTopic(card.name, summary) };
    const plain = Object.entries(tools[card.server] ?? {}).flatMap(([label, entries]) => entries.map((entry) => ({ label, name: entry.name, line: entry.line, description: entry.summary })));
    const list = plain.some((tool) => tool.label === card.tool) ? plain : [{ label: card.tool, name: null, line: null, description: card.description }, ...plain];
    return [card.server, { ...base, pain: card.pain, partTool: card.tool, tools: list, sensitive: noahCardLineSensitive(base) }];
  }));
}
export function cardLineCheck(draft, sources) {
  return Object.entries(draft).flatMap(([id, line]) => {
    const source = sources.get(id), why = source ? noahCardLineProblem({ ...line, summary: source.summary }, source) : '最初の束に無い Agent';
    return why ? [{ id, why }] : [];
  });
}
/** 規則に通り、分野が人の確かめの要らない物だけ。今ある行は、下書きにある物だけ替える。 */
export function cardLineMerge(now, draft, sources, reviewed = []) {
  const failed = new Set(cardLineCheck(draft, sources).map(({ id }) => id)), held = [], lines = { ...now };
  for (const [id, { pain, give, get, tool }] of Object.entries(draft)) {
    if (failed.has(id)) continue;
    if (sources.get(id).sensitive && !reviewed.includes(id)) { held.push(id); continue; }
    lines[id] = { summary: sources.get(id).summary, pain, give, get, tool };
  }
  return { lines: Object.fromEntries(Object.entries(lines).sort(([a], [b]) => (a < b ? -1 : 1))), held };
}
/** 同じ seed なら、同じ行。 */
export function cardLineSample(lines, count, seed) {
  let state = seed >>> 0;
  const random = () => { state = (state + 0x6d2b79f5) >>> 0; let t = state; t = Math.imul(t ^ (t >>> 15), t | 1); t ^= t + Math.imul(t ^ (t >>> 7), t | 61); return ((t ^ (t >>> 14)) >>> 0) / 4294967296; };
  const ids = Object.keys(lines).sort();
  for (let i = ids.length - 1; i > 0; i--) { const j = Math.floor(random() * (i + 1)); [ids[i], ids[j]] = [ids[j], ids[i]]; }
  return ids.slice(0, count).sort();
}
const cell = (text) => String(text ?? '').replace(/\|/gu, '｜').replace(/\s+/gu, ' ');

function main([command, ...args]) {
  const sources = cardLineSources();
  if (command === 'sources') { for (const [id, source] of sources) console.log(JSON.stringify({ id, ...source })); return 0; }
  if (command === 'check') {
    const draft = JSON.parse(readFileSync(args[0], 'utf8')), problems = cardLineCheck(draft, sources);
    for (const { id, why } of problems) console.error(`${id}: ${why}`);
    console.log(`${Object.keys(draft).length} 行のうち、落ちた行 ${problems.length}`);
    return problems.length ? 1 : 0;
  }
  if (command === 'merge') {
    const data = json(FILE), draft = JSON.parse(readFileSync(args[0], 'utf8'));
    const { lines, held } = cardLineMerge(data.lines, draft, sources, args.flatMap((arg, i) => args[i - 1] === '--reviewed' ? [arg] : []));
    writeFileSync(at(FILE), `${JSON.stringify({ ...data, lines }, null, 2)}\n`);
    console.log(`入っている行 ${Object.keys(lines).length}。人が見るまで入れない行 ${held.length}`);
    return 0;
  }
  if (command === 'sample') {
    const { lines } = json(FILE), seed = Number(args[args.indexOf('--seed') + 1]);
    if (!Number.isSafeInteger(Number(args[0])) || !args.includes('--seed') || !Number.isSafeInteger(seed)) { console.error('sample <数> --seed <数>'); return 1; }
    console.log('| Agent | 困りごと | 入れる物 | 返る物 | 元の文 |\n| --- | --- | --- | --- | --- |');
    for (const id of cardLineSample(lines, Number(args[0]), seed)) {
      const source = sources.get(id), line = lines[id], tool = source?.tools.find((one) => one.label === line.tool);
      console.log(`| ${[source?.name ?? id, line.pain, line.give, line.get, tool?.line ?? tool?.description].map(cell).join(' | ')} |`);
    }
    return 0;
  }
  console.error('sources・check・merge・sample のどれかを付けてください。');
  return 1;
}
if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) process.exitCode = main(process.argv.slice(2));
