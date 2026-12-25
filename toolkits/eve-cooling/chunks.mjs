/**
 * 手順 2: 規約の文を、部品（lib/eve-part-terms.ts）と同じ決まりで、かたまりに分ける。
 *   node --experimental-strip-types chunks.mjs --work work/eve-cooling
 */
import { readFileSync } from 'node:fs';
import { pathToFileURL } from 'node:url';
import { EVE_PART_TERMS_SYSTEM, eveTermsChunks } from '../../lib/eve-part-terms.ts';
import { args, readDoc, writeJsonl } from './common.mjs';

/** 部品の 1 かたまりの大きさ（lib/eve-part-terms.ts の CHUNK と同じ）。 */
const CHUNK = 2_000;
const SLICE = 1_500, SLICE_MIN = 500;

/** 文の SHA-256 の最初の 1 文字で分ける（乱数を使わない）。0〜9 が学習用、a〜f が評価用。 */
export const splitOf = (doc) => (/^[0-9]/u.test(doc) ? 'train' : 'eval');

export function rowsOf(doc, text) {
  const split = splitOf(doc), short = text.length <= CHUNK;
  const row = (source, index, chunk) => ({ doc, split, source, index, system: EVE_PART_TERMS_SYSTEM, user: `規約の文:\n${chunk}`, maxTokens: short ? 1_200 : 900 });
  const rows = (short ? [text] : eveTermsChunks(text)).map((c, i) => row('part', i, c));
  if (split === 'train') {
    for (let i = 0; i * SLICE < text.length; i++) {
      const slice = text.slice(i * SLICE, (i + 1) * SLICE);
      if (slice.length >= SLICE_MIN) rows.push(row('slice', i, slice));
    }
  }
  return rows;
}

export function countRows(rows) {
  const count = (split) => {
    const mine = rows.filter((r) => r.split === split);
    return { docs: new Set(mine.map((r) => r.doc)).size, part: mine.filter((r) => r.source === 'part').length, slice: mine.filter((r) => r.source === 'slice').length };
  };
  return { train: count('train'), eval: count('eval') };
}

if (import.meta.url === pathToFileURL(process.argv[1] ?? '').href) {
  const { work } = args(process.argv.slice(2), { work: 'work/eve-cooling' });
  const corpus = JSON.parse(readFileSync(new URL('./corpus.json', import.meta.url), 'utf8'));
  const rows = corpus.flatMap((c) => rowsOf(c.sha256, readDoc(work, c.sha256)));
  writeJsonl(`${work}/chunks.jsonl`, rows);
  console.log(JSON.stringify(countRows(rows)));
}
