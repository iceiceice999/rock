// 使い方は README.md。run（答えを出す）→ recheck（検算する）→ table（表にする）。
import { randomUUID } from 'node:crypto';
import { existsSync, readFileSync, readdirSync, writeFileSync } from 'node:fs';
import { arch, platform, release } from 'node:os';
import { fileURLToPath } from 'node:url';
import { parseArgs } from 'node:util';
import { GROUPS, checkRun, makeSwapped, measure, recheckRun, renderTables } from './bench.mjs';
import { loadQuestions } from './build-questions.mjs';
import { llamaServer, verifyFakeModel, verifyModel } from './llama.mjs';

export const RESULTS = new URL('./results/', import.meta.url);
export const DOC = new URL('../../docs/noah/compute-pool-llm-lot-results.md', import.meta.url);
export const MARKS = ['<!-- llm-lot-table:start -->', '<!-- llm-lot-table:end -->'];

export function readRecord(path) {
  const [header, ...rows] = readFileSync(path, 'utf8').trimEnd().split('\n').map((l) => JSON.parse(l));
  return { header, rows };
}
const writeRecord = (path, { header, rows }) =>
  writeFileSync(path, [header, ...rows].map((x) => JSON.stringify(x)).join('\n') + '\n', { flag: 'wx' });

/** results/ にある記録だけから、表を作る。 */
export function currentTables(dir = RESULTS) {
  const records = existsSync(dir) ? readdirSync(dir).filter((f) => f.endsWith('.jsonl')).sort().map((f) => readRecord(new URL(f, dir))) : [];
  const { questions, sha256 } = loadQuestions();
  return renderTables({
    runs: records.filter((r) => r.header.schema === 'noah-llm-lot-run/1').map(checkRun),
    checks: records.filter((r) => r.header.schema === 'noah-llm-lot-check/1'),
    questions, questionsSha256: sha256,
  });
}

async function main([command, ...args]) {
  const { values: v } = parseArgs({ args, options: Object.fromEntries(
    ['model', 'manifest', 'gguf', 'gguf-sha256', 'server', 'machine', 'group', 'compute', 'role', 'power-wh', 'meter', 'out', 'reference', 'claims']
      .map((k) => [k, { type: 'string' }]).concat([['write', { type: 'boolean' }]])) });
  const need = (...keys) => { for (const k of keys) if (!v[k]) throw new Error(`--${k} を付けてください。`); };
  const { questions, sha256 } = loadQuestions();

  if (command === 'table') {
    const tables = currentTables();
    if (!v.write) return process.stdout.write(tables);
    const doc = readFileSync(DOC, 'utf8');
    const [start, end] = MARKS.map((m) => doc.indexOf(m));
    if (start < 0 || end < start) throw new Error('文書に、表を入れる印がありません。');
    return writeFileSync(DOC, `${doc.slice(0, start)}${MARKS[0]}\n\n${tables}\n${doc.slice(end)}`);
  }
  need('model', 'gguf', 'out');
  if (command === 'run') {
    need('machine', 'group', 'compute');
    if (!GROUPS[v.group] || !['cpu', 'gpu'].includes(v.compute)) throw new Error('--group か --compute の値が違います。');
    const role = v.role ?? 'honest';
    if (!['honest', 'fake-other-model', 'fake-other-quant'].includes(role)) throw new Error('--role の値が違います。');
    need(role === 'honest' ? 'manifest' : 'gguf-sha256');
    const model = role === 'honest'
      ? await verifyModel({ id: v.model, manifestPath: v.manifest, ggufPath: v.gguf })
      : await verifyFakeModel({ id: v.model, ggufPath: v.gguf, expectedSha256: v['gguf-sha256'] });
    const llama = await llamaServer({ origin: v.server, ggufPath: v.gguf });
    const header = {
      source: 'device', runId: randomUUID(), role, model, machine: v.machine, group: v.group, compute: v.compute,
      os: `${platform()} ${release()} ${arch()}`, llamaCpp: llama.version, measuredAt: new Date().toISOString(),
      ...(v['power-wh'] && v.meter ? { powerWh: Number(v['power-wh']), meter: v.meter } : {}),
    };
    return writeRecord(v.out, await measure({ questions, questionsSha256: sha256, header, runner: llama.forModel(v.model) }));
  }
  if (command === 'recheck') {
    need('manifest', 'reference', 'claims');
    const model = await verifyModel({ id: v.model, manifestPath: v.manifest, ggufPath: v.gguf });
    const reference = checkRun(readRecord(v.reference));
    if (reference.header.model.ggufSha256 !== model.ggufSha256) throw new Error('検算するモデルと、比べる元のモデルが違います。');
    const claims = v.claims === 'swapped' ? makeSwapped(reference) : checkRun(readRecord(v.claims));
    const llama = await llamaServer({ origin: v.server, ggufPath: v.gguf });
    return writeRecord(v.out, await recheckRun({ questions, reference, claims, scorer: llama.forModel(v.model) }));
  }
  throw new Error('run・recheck・table のどれかを付けてください。');
}

if (process.argv[1] === fileURLToPath(import.meta.url)) await main(process.argv.slice(2));
