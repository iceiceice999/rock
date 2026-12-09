#!/usr/bin/env node
// 部品のカードを、本番の埋め込みモデル（ruri-v3-30m int8）で前もって数にし、data/noah-part-card-vectors.json に書く（task 176）。
// カードが増えた・困りごとの文が変わった時に回す。試験（tests/noah-need-vectors.test.mjs）が、ファイルとカードの食い違いを見つける。
//
// 使い方:
//   NOAH_TRANSFORMERS=<@huggingface/transformers の入口のパス> node --experimental-strip-types scripts/noah-need-card-vectors.mjs
//   （リポジトリの依存に入っていれば NOAH_TRANSFORMERS は要らない）
// モデルは Hugging Face から取り、ファイルの指紋（sha256）が NOAH_RURI_MODEL と同じ時だけ使う。

import { createHash } from 'node:crypto';
import { readFileSync, writeFileSync, existsSync } from 'node:fs';
import { join } from 'node:path';
import { pathToFileURL } from 'node:url';
import { evePainCardKey, evePainCards } from '../lib/eve-pain-intake.ts';
import { NOAH_RURI_MODEL, noahPackVectors, noahRuriEmbedder } from '../lib/noah-need-embed.ts';
import { noahCardEmbedText } from '../lib/noah-need-route.ts';

const root = new URL('..', import.meta.url);
const target = process.env.NOAH_TRANSFORMERS;
let transformers;
try {
  transformers = await import(target ? pathToFileURL(target).href : '@huggingface/transformers');
} catch {
  console.error('@huggingface/transformers が読めません。依存に入れるか、NOAH_TRANSFORMERS に入口のパスを入れてください。');
  process.exit(2);
}
const extractor = await transformers.pipeline('feature-extraction', NOAH_RURI_MODEL.source, { dtype: 'q8' });
const sha = (file) => createHash('sha256').update(readFileSync(file)).digest('hex');
const cacheDir = join(String(transformers.env.cacheDir), NOAH_RURI_MODEL.source);
for (const part of [NOAH_RURI_MODEL.model, NOAH_RURI_MODEL.tokenizer]) {
  const file = join(cacheDir, part.file);
  if (!existsSync(file) || sha(file) !== part.sha256) { console.error(`${part.file} の指紋が合いません（${file}）。使いません。`); process.exit(3); }
}
const cards = evePainCards(JSON.parse(readFileSync(new URL('data/noah-part-cards.json', root), 'utf8')).cards);
const keys = cards.map(evePainCardKey);
const texts = cards.map(noahCardEmbedText);
const embedder = noahRuriEmbedder((input, options) => extractor(input, options));
const vectors = await embedder.embed(texts, 'document');
const file = noahPackVectors(embedder, keys, texts, vectors);
writeFileSync(new URL('data/noah-part-card-vectors.json', root), `${JSON.stringify(file, null, 1)}\n`);
console.log(`wrote data/noah-part-card-vectors.json: ${keys.length} cards × ${file.dims} dims (${file.embedder})`);
