import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { detailShare } from "../lib/noah-detail-share.ts";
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
