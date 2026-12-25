// R-noah-character-14 / W-noah-character-12: シルバの物語は、案が 3 つ（候補）。1 つは 200 字まで。
// 本人が 1 つを選ぶまで、画面（辞書・部品）には出さない。
import assert from "node:assert/strict";
import { readFileSync, readdirSync } from "node:fs";
import { test } from "node:test";

const doc = readFileSync(new URL("../docs/noah/byakko-and-eve-character-20261213.md", import.meta.url), "utf8");
const stories = [...doc.matchAll(/<!-- silva-story:([a-z]) -->\n\*\*案 [A-Z]（[^）]+）\*\*: (.+)\n/g)].map((m) => ({ id: m[1], text: m[2] }));

void test("silva story: three candidates, each within 200 characters, each says where from and what it does", () => {
  assert.deepEqual(stories.map((s) => s.id), ["a", "b", "c"]);
  for (const s of stories) {
    assert.ok([...s.text].length <= 200, `案 ${s.id} は ${[...s.text].length} 字`);
    assert.ok(s.text.includes("シルバ"));
    assert.ok(s.text.split("。").filter(Boolean).length >= 4, "来た所と、する事の両方を書く");
  }
  assert.equal(new Set(stories.map((s) => s.text)).size, 3);
});

void test("silva story: no candidate is on a screen until the owner picks one", () => {
  const sentences = stories.flatMap((s) => s.text.split("。").map((x) => x.trim()).filter((x) => x.length >= 12));
  assert.ok(sentences.length >= 12);
  for (const dir of ["lib", "components"]) {
    const base = new URL(`../${dir}/`, import.meta.url);
    for (const name of readdirSync(base)) {
      if (!/^noah-.*\.(ts|tsx)$/.test(name)) continue;
      const body = readFileSync(new URL(name, base), "utf8");
      for (const line of sentences) assert.ok(!body.includes(line), `${dir}/${name} に物語の文がある`);
    }
  }
});
