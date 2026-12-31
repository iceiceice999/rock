import catalog from '../data/noah-card-lines.json' with { type: 'json' };
import type { NoahCardLine } from './noah-agent-card.ts';

/**
 * カードの「書いた言葉」の読み手（作業票 401）。サーバーだけで読む。
 * 今の提供者の説明が、書いた時と 1 字でも違う時と、指している道具が今の一覧に無い時は、使わない（部品のカードの困りごとか、説明の 1 文で出る）。
 */
type Entry = NoahCardLine & { summary: string; tool: string };
const LINES = (catalog as { lines: Record<string, Entry> }).lines;

export function noahBundledCardLine(id: string, summary: string, tools: readonly string[], lines: Readonly<Record<string, Entry>> = LINES): NoahCardLine | null {
  const entry = Object.hasOwn(lines, id) ? lines[id] : null;
  return entry && entry.summary === summary && tools.includes(entry.tool) ? { pain: entry.pain, give: entry.give, get: entry.get } : null;
}
