/**
 * 手順 4: 基準の返事から、部品の確かめに通った項目だけを取り出し、学習用の例にする。
 *   node --experimental-strip-types make_train.mjs --work work/eve-cooling
 * 学習用のかたまりの返事が全部そろっていない時は止まる。途中までで作る時だけ --partial yes を付ける。
 */
import { pathToFileURL } from 'node:url';
import { eveGroundTerms } from '../../lib/eve-part-terms.ts';
import { args, readDoc, readJsonl, writeJsonl } from './common.mjs';

/** 学習に進むのに要る例の数（作業票 241 の手順 4）。 */
export const MIN_EXAMPLES = 80;

/** 1 つの返事を学習の答えにする。確かめに通った項目が無ければ null。 */
export function answerOf(reply, text) {
  try {
    const { kept } = eveGroundTerms(reply, text);
    return kept.length ? JSON.stringify(kept.map(({ kind, item, quote }) => ({ kind, item, quote }))) : null;
  } catch {
    return null;
  }
}

if (import.meta.url === pathToFileURL(process.argv[1] ?? '').href) {
  const { work, partial } = args(process.argv.slice(2), { work: 'work/eve-cooling', partial: 'no' });
  const key = (r) => `${r.doc}/${r.source}/${r.index}`;
  const chunks = new Map(readJsonl(`${work}/chunks.jsonl`).filter((r) => r.split === 'train').map((r) => [key(r), r]));
  const replies = readJsonl(`${work}/replies/ref-train.jsonl`);
  const answered = new Set(replies.map(key));
  const missing = [...chunks.keys()].filter((k) => !answered.has(k)).length;
  if (missing && partial !== 'yes') throw new Error(`返事が ${missing} 個足りません（${chunks.size} 個のうち）。`);
  const examples = replies.flatMap((r) => {
    const chunk = chunks.get(key(r));
    if (!chunk) throw new Error(`学習用のかたまりに無い返事です: ${key(r)}`);
    const assistant = answerOf(r.reply, readDoc(work, r.doc));
    return assistant ? [{ system: chunk.system, user: chunk.user, assistant }] : [];
  });
  writeJsonl(`${work}/train.jsonl`, examples);
  console.log(JSON.stringify({ used: examples.length, discarded: replies.length - examples.length, missingChunks: missing }));
  if (examples.length < MIN_EXAMPLES) {
    console.error(`使える例が ${MIN_EXAMPLES} 個より少ないので、学習に進みません。`);
    process.exitCode = 1;
  }
}
