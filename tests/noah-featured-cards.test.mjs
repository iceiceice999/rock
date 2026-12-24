import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { featuredCards, featuredCard, featuredMetadata } from "../lib/noah-featured-cards.ts";

const rows = new Map(
  JSON.parse(readFileSync("data/noah-research-index.json", "utf8")).rows.map((row) => [
    row[0],
    row,
  ]),
);
void test("12 different public catalog listings resolve to their own canonical detail and media", () => {
  assert.equal(featuredCards.length, 12);
  for (const key of ["key", "id", "url", "poster", "movie", "play"]) {
    assert.equal(new Set(featuredCards.map((card) => card[key])).size, 12);
  }
  for (const card of featuredCards) {
    assert.equal(rows.get(card.id)?.[1], card.name);
    assert.equal(featuredCard(card.id), card);
    const meta = featuredMetadata(card);
    assert.equal(meta.openGraph.url, "https://avoado.si/noah/agents/" + card.id);
    assert.equal(meta.alternates.canonical, meta.openGraph.url);
    assert.equal(meta.twitter.card, "summary_large_image");
    assert.deepEqual(meta.twitter.images, meta.openGraph.images);
    assert.equal(meta.openGraph.images[0].url, "https://avoado.si" + card.poster);
    const jpg = readFileSync("public" + card.poster);
    assert.ok(jpg.length < 5000000 && jpg[0] === 255 && jpg[1] === 216);
    assert.equal(readFileSync("public" + card.movie).toString("ascii", 4, 8), "ftyp");
    assert.equal(featuredCard(card.name), undefined);
  }
  assert.equal(featuredCard("__proto__"), undefined);
});
