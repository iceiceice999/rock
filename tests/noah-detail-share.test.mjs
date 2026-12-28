import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { detailShare, xCommentMax, xShareUrl } from "../lib/noah-detail-share.ts";
import { featuredCards, featuredMetadata } from "../lib/noah-featured-cards.ts";

const src = { name: "Example", summary: "Public demo" };
void test("share URLs retain the detail type and a single public identity", () => {
  const id = "project-" + "a".repeat(64);
  for (const [kind, ref, expected] of [
    ["ready", "mcp:x&via=me", "/noah/ready/agent?id=mcp%3Ax%26via%3Dme"],
    ["project", id, "/noah/discover/agent?id=" + id],
    ["project", "market:tool:mr-citations", "/noah/discover/agent?id=market%3Atool%3Amr-citations"],
    ["catalog", "research-demo", "/noah/agents/research-demo"],
  ]) {
    const shared = detailShare({ ...src, id: ref, kind }, "red");
    assert.equal(shared.url, "https://avoado.si" + expected);
    assert.equal(new URL(shared.poster, shared.url).searchParams.get("id"), ref);
    assert.equal(shared.movie, undefined);
  }
  for (const id of ["../a", "asdf?owner=evil", "8ac63aaf-100f-47f6-90cc-a1f9e9e5c001"])
    assert.equal(detailShare({ ...src, id, kind: "catalog" }), null);
  assert.equal(detailShare({ ...src, id: "private", kind: "project" }), null);
});
void test("only ACE-Step accepts the two registered covers, with identical share and crawler artwork", () => {
  for (const card of featuredCards) {
    const target = { kind: "catalog", id: card.id, name: card.name, summary: card.example };
    for (const cover of ["red", "flower", "record", "../file", ["red", "flower"]]) {
      const option = detailShare(target, cover);
      const custom = card.key === "music" && ["red", "flower"].includes(cover);
      assert.equal(option.url, card.url + (custom ? "?cover=" + cover : ""));
      const meta = featuredMetadata(card, cover);
      assert.equal(meta.openGraph.url, option.url);
      assert.equal(meta.alternates.canonical, card.url);
      assert.equal(meta.twitter.images[0].url, "https://avoado.si" + option.poster);
      assert.equal(readFileSync("public" + option.movie).toString("ascii", 4, 8), "ftyp");
      assert.equal(readFileSync("public" + option.poster).readUInt16BE(0), 0xffd8);
    }
    assert.equal(detailShare({ ...target, name: "Changed" }, "red").movie, undefined);
  }
});

void test("the new card changes the title, the picture and the X text only when it is present", () => {
  const target = { ...src, id: "mcp:x", kind: "ready" };
  const old = detailShare(target);
  assert.equal(old.poster, "/api/noah/share-image?id=mcp%3Ax&v=2");
  assert.equal(xShareUrl(target, old.url, "無視"), "https://x.com/intent/post?" + new URLSearchParams({ text: "Example", url: old.url }));
  const card = { title: "Example：探すのが手間", image: { id: "mcp:x", v: "3", h: "0a1b2c3d" } };
  const fresh = detailShare({ ...target, card });
  assert.equal(fresh.title, card.title);
  assert.equal(fresh.url, old.url);
  assert.equal(new URL(fresh.poster, fresh.url).searchParams.get("h"), "0a1b2c3d");
  const text = (comment) => {
    const url = new URL(xShareUrl({ ...target, card }, fresh.url, comment));
    assert.equal(url.origin + url.pathname, "https://x.com/intent/tweet");
    assert.equal(url.searchParams.get("url"), fresh.url);
    return url.searchParams.get("text");
  };
  assert.equal(text("  "), card.title);
  assert.equal(text(" 使ってみた & #便利 "), "使ってみた & #便利\n" + card.title);
  // 一番長くても、X の 280（日本語は 2、住所は 23）に収まる。
  for (const title of [card.title, "あ".repeat(61), "a".repeat(60)]) {
    const url = new URL(xShareUrl({ ...target, card: { ...card, title } }, fresh.url, "あ".repeat(200)));
    const said = url.searchParams.get("text");
    const weight = Array.from(said).reduce((sum, ch) => sum + (ch.codePointAt(0) < 0x1100 ? 1 : 2), 24);
    assert.ok(weight <= 280 && weight > 200, title);
    assert.ok(said.startsWith("あ".repeat(xCommentMax(title)) + "\n"));
  }
});
