/**
 * 手順 6: 保存した返事を、部品（lib/eve-part-terms.ts）の確かめで採点する。モデルは呼ばない。
 *   node --experimental-strip-types grade.mjs --work work/eve-cooling --replies <返事> --out <結果>
 * 評価用のかたまりの返事が全部そろっていない時は止まる。途中までを数える時だけ --partial yes を付ける。
 */
import { pathToFileURL } from 'node:url';
import { eveGroundTerms, eveReadTerms } from '../../lib/eve-part-terms.ts';
import { args, readDoc, readJsonl, writeText } from './common.mjs';

/** 割合の 95% の区間（Wilson の式）。 */
export function wilson(passed, total, z = 1.959963984540054) {
  if (!total) return null;
  const p = passed / total, z2 = z * z, d = 1 + z2 / total;
  const mid = (p + z2 / (2 * total)) / d, half = (z / d) * Math.sqrt((p * (1 - p)) / total + z2 / (4 * total * total));
  return { low: Math.max(0, mid - half), high: Math.min(1, mid + half) };
}

export function gradeChunk(reply, text) {
  try {
    const { kept, dropped } = eveGroundTerms(reply, text);
    return { jsonOk: true, kept: kept.length, dropped, pass: kept.length >= 1 };
  } catch {
    return { jsonOk: false, kept: 0, dropped: 0, pass: false };
  }
}

/** 部品そのものを、保存した返事を順に返す偽の呼び出し役で動かす。 */
export async function gradeDoc(replies, text) {
  let i = 0, exhausted = false;
  const llm = async () => {
    if (i >= replies.length) { exhausted = true; throw new Error('保存した返事が足りません。'); }
    return { text: replies[i++], model: 'replay' };
  };
  try {
    const { requirements } = await eveReadTerms({ terms: text }, { llm });
    return { pass: true, kept: requirements.length };
  } catch (e) {
    if (exhausted) throw e;
    return { pass: false, error: e.message };
  }
}

const rate = (rows) => {
  const passed = rows.filter((r) => r.pass).length;
  return { passed, total: rows.length, rate: rows.length ? passed / rows.length : null, ci95: wilson(passed, rows.length) };
};
const mean = (values) => (values.length ? values.reduce((a, b) => a + b, 0) / values.length : null);

/** expected は評価用（part）のかたまり、replies は保存した返事、docText は文を返す関数。 */
export async function grade(expected, replies, docText, { partial = false } = {}) {
  const found = new Map(replies.filter((r) => r.source === 'part').map((r) => [`${r.doc}/${r.index}`, r]));
  const rows = expected.map((e) => ({ doc: e.doc, index: e.index, reply: found.get(`${e.doc}/${e.index}`) }));
  const missing = rows.filter((r) => !r.reply).length;
  if (missing && !partial) throw new Error(`返事が ${missing} 個足りません（${rows.length} 個のうち）。`);
  const chunks = rows.filter((r) => r.reply).map((r) => ({ doc: r.doc, index: r.index, seconds: r.reply.seconds, newTokens: r.reply.newTokens, ...gradeChunk(r.reply.reply, docText(r.doc)) }));
  const docs = [];
  for (const doc of new Set(rows.map((r) => r.doc))) {
    const mine = rows.filter((r) => r.doc === doc).sort((a, b) => a.index - b.index);
    if (mine.every((r) => r.reply)) docs.push({ doc, ...(await gradeDoc(mine.map((r) => r.reply.reply), docText(doc))) });
  }
  return {
    summary: { complete: missing === 0, missingChunks: missing, chunk: rate(chunks), jsonOk: chunks.filter((c) => c.jsonOk).length, kept: chunks.reduce((a, c) => a + c.kept, 0), dropped: chunks.reduce((a, c) => a + c.dropped, 0), doc: rate(docs), meanSeconds: mean(chunks.map((c) => c.seconds)), meanNewTokens: mean(chunks.map((c) => c.newTokens)) },
    chunks, docs,
  };
}

if (import.meta.url === pathToFileURL(process.argv[1] ?? '').href) {
  const { work, replies, out, partial } = args(process.argv.slice(2), { work: 'work/eve-cooling', partial: 'no' });
  if (!replies || !out) throw new Error('--replies と --out が要ります。');
  const expected = readJsonl(`${work}/chunks.jsonl`).filter((r) => r.split === 'eval' && r.source === 'part');
  const result = await grade(expected, readJsonl(replies), (doc) => readDoc(work, doc), { partial: partial === 'yes' });
  writeText(out, `${JSON.stringify(result, null, 2)}\n`);
  console.log(JSON.stringify(result.summary));
}
