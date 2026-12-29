import { test } from "node:test";
import assert from "node:assert/strict";
import { existsSync, readFileSync } from "node:fs";
import { featuredCards, featuredCard, featuredMetadata } from "../lib/noah-featured-cards.ts";
import { screen } from "./fixtures/noah/screen.mjs";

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
    assert.equal(card.play, "/noah/learn#" + card.key);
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

const examples = "components/noah-featured-cards.tsx#NoahCardExamples";
void test("examples share the learn screen and mount just one local demo on demand", async () => {
  assert.equal(existsSync("app/noah/cards/page.tsx"), false);
  assert.equal(existsSync("public/noah/cards/play.html"), false);
  const ui = screen();
  const panel = ui.mount(examples);
  assert.equal(panel.find("iframe").length, 0);
  assert.equal(panel.find("video").length, 0);
  ui.location().hash = "#agent-examples";
  ui.dispatch(new Event("hashchange"));
  await panel.flush();
  assert.equal(panel.find("option").length, featuredCards.length);
  for (const card of featuredCards) {
    await panel.change(panel.find("select")[0], card.key);
    assert.equal(panel.find("a")[0].props.href, card.path);
    assert.equal(panel.find("iframe").length, 1);
    const frame = panel.find("iframe")[0].props;
    assert.equal(frame["data-example"], card.key);
    assert.equal(frame.src, undefined);
    for (const [, path] of frame.srcDoc.matchAll(/<(?:script|link) [^>]*?(?:src|href)="([^"]+)"/g)) {
      assert.match(path, /^\/noah\/cards\/\w+\.(js|css)$/);
      assert.ok(existsSync("public" + path));
    }
  }
  panel.find("details")[0].props.onToggle({ currentTarget: { open: false } });
  await panel.flush();
  assert.equal(panel.find("iframe").length, 0);
});

void test("legacy fragments select known examples only, and never become HTML", () => {
  const ui = screen();
  ui.location().hash = "#music";
  assert.equal(ui.mount(examples).find("iframe")[0].props["data-example"], "music");
  ui.location().hash = "#read";
  assert.equal(ui.mount(examples).find("iframe")[0].props["data-example"], "read");
  ui.location().hash = "#unrelated-section";
  assert.equal(ui.mount(examples).find("iframe").length, 0);
});

void test("the Agent detail opens and closes its example in place", async () => {
  const ui = screen({
    modules: { "./noah-agent-share": { default: () => null } },
    matchMedia: () => ({ matches: true, addEventListener() {}, removeEventListener() {} }),
  });
  const card = featuredCards[0];
  const media = ui.mount("components/noah-featured-cards.tsx#NoahFeaturedMedia", { card });
  assert.equal(media.find("video").length, 1);
  await media.click("操作例を試す");
  assert.equal(media.find("iframe")[0].props["data-example"], card.key);
  assert.equal(media.find("video").length, 0);
  await media.click("操作例を閉じる");
  assert.equal(media.find("iframe").length, 0);
  assert.equal(media.find("video").length, 1);
  assert.equal(ui.visits.length, 0);
});
