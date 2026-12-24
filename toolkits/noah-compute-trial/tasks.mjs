import { runEveAgents } from '../../public/noah-shared-compute/eve-agents.mjs';
import { runSignature } from '../../public/noah-shared-compute/pool-programs.mjs';

// Keep the same one-column CSV exercise and work-list comparison as the phone
// workers. No account, remote lot, device registration, receipt or points here.
export function shoppingList(text) {
  const lines = text.split(/\r\n?|\n/).map(s => s.trim()).filter(Boolean);
  if (!lines.length) throw new Error('品物を一つ書いてください。');
  if (lines.length > 60 || text.length > 800) throw new Error('一度に60行、800文字までにしてください。');
  // A fixed prefix keeps leading formula characters literal. Each input is one line.
  const source = ['品名', ...lines.map(s => '"品' + s.replaceAll('"', '""') + '"')].join('\n');
  const { text: csv } = runEveAgents({ agents: ['market:tool:rockstar-csv-cleanup'], source });
  const items = csv.trimEnd().split('\r\n').slice(1).map(row => {
    const cell = row.startsWith('"') ? row.slice(1, -1).replaceAll('""', '"') : row;
    if (!cell.startsWith('品')) throw new Error('品物を読み取れませんでした。');
    return cell.slice(1);
  });
  return { items, repeats: lines.length - items.length };
}

// Only fictional labels. Do not insert the shopping note into a company task.
export const jobs = ['動画 編集 字幕 日本語', '写真 加工 広告', '動画 編集 字幕 日本語'];
export function compareJobs() {
  const { pairs } = runSignature({ docs: jobs });
  return pairs.map(([a, b]) => [a + 1, b + 1]);
}
