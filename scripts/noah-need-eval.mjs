#!/usr/bin/env node
// 部品のカードの選び方を、本番の埋め込みモデルで測る（task 176）。data/noah-need-eval.json の 47 問を使う。
// 測る物: 1 位が正解の数（合うカードがある 35 問）、3 段（確か・近い・無い）に入った数、今の言葉の重なりの照合との比べ。
// 使い方: NOAH_TRANSFORMERS=<@huggingface/transformers の入口> node --experimental-strip-types scripts/noah-need-eval.mjs
import { readFileSync } from 'node:fs';
import { pathToFileURL } from 'node:url';
import { evePainCards } from '../lib/eve-pain-intake.ts';
import { NOAH_RURI_MODEL, noahRuriEmbedder, noahUnpackVectors } from '../lib/noah-need-embed.ts';
import { noahCardProfiles, noahEmbeddingFits, noahLexicalFits } from '../lib/noah-need-route.ts';

const root = new URL('..', import.meta.url);
const target = process.env.NOAH_TRANSFORMERS;
const transformers = await import(target ? pathToFileURL(target).href : '@huggingface/transformers').catch(() => null);
if (!transformers) { console.error('@huggingface/transformers が読めません。'); process.exit(2); }
const cards = JSON.parse(readFileSync(new URL('data/noah-part-cards.json', root), 'utf8')).cards;
const painCards = evePainCards(cards);
const profiles = noahCardProfiles(cards);
const queries = JSON.parse(readFileSync(new URL('data/noah-need-eval.json', root), 'utf8')).queries;
const extractor = await transformers.pipeline('feature-extraction', NOAH_RURI_MODEL.source, { dtype: 'q8' });
const embedder = noahRuriEmbedder((input, options) => extractor(input, options));
const vectors = noahUnpackVectors(JSON.parse(readFileSync(new URL('data/noah-part-card-vectors.json', root), 'utf8')), embedder);
const keyOf = (index) => profiles.find((profile) => profile.card === painCards[index])?.key;
const qv = await embedder.embed(queries.map((query) => query.text), 'query');
const tally = { model: { top1: 0, sure: 0, maybe: 0, none: 0, wrongSure: 0, lost: 0 }, lexical: { top1: 0 } };
queries.forEach((query, i) => {
  const fits = noahEmbeddingFits(qv[i], vectors);
  const expect = query.expect.map(keyOf);
  if (expect.length) {
    if (expect.includes(fits[0].key)) tally.model.top1 += 1;
    if (fits[0].tier === 'none') tally.model.lost += 1;
    const lexical = noahLexicalFits(query.text, profiles);
    if (lexical[0] && expect.includes(lexical[0].key)) tally.lexical.top1 += 1;
  } else if (fits[0].tier === 'sure') tally.model.wrongSure += 1;
  tally.model[fits[0].tier] += 1;
});
const covered = queries.filter((query) => query.expect.length).length;
console.log(`1 位が正解: モデル ${tally.model.top1}/${covered}、言葉の重なり ${tally.lexical.top1}/${covered}`);
console.log(`段: 確か ${tally.model.sure}・近い ${tally.model.maybe}・無い ${tally.model.none}（合う問いが「無い」に落ちた数 ${tally.model.lost}、合わない問いを「確か」とした数 ${tally.model.wrongSure}）`);
