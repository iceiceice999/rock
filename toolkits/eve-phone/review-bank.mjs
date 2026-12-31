// Build a deterministic five-sentence sample for each of task 420's 39 language/label groups.
import fs from 'node:fs';
import { createHash } from 'node:crypto';

const arg = Object.fromEntries(process.argv.slice(2).map(a => a.replace(/^--/, '').split('=')));
if (!arg.bank || !arg.out) throw Error('Use --bank=<bank.jsonl> --out=<review.jsonl>');
const rows = fs.readFileSync(arg.bank, 'utf8').split('\n').filter(Boolean).map(line => JSON.parse(line));
const groups = new Map();
for (const row of rows) {
  if (!row.lang || !row.label || !row.text) throw Error('Invalid bank row; expected lang, label and text.');
  const key = `${row.lang}\t${row.label}`;
  if (!groups.has(key)) groups.set(key, []);
  groups.get(key).push(row);
}
if (groups.size !== 39) throw Error(`Expected 39 language/label groups; found ${groups.size}.`);
const sample = [];
for (const [key, group] of [...groups].sort(([a], [b]) => a.localeCompare(b))) {
  if (group.length !== 150) throw Error(`${key.replace('\t', '/')} has ${group.length} rows; expected 150.`);
  const chosen = group.map(row => ({
    row,
    digest: createHash('sha256').update(`${key}\n${row.text}`).digest('hex'),
  })).sort((a, b) => a.digest.localeCompare(b.digest)).slice(0, 5);
  for (const item of chosen) sample.push({ lang: item.row.lang, label: item.row.label, text: item.row.text, reviewed_ok: null });
}
fs.writeFileSync(arg.out, sample.map(row => JSON.stringify(row)).join('\n') + '\n');
console.log(`Wrote ${sample.length} rows (5 for each of 39 groups) to ${arg.out}. Review labels before generating training data.`);
