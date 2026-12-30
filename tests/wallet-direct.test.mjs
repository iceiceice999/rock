import { test } from "node:test";
import assert from "node:assert/strict";
import { ledger, serve } from "../scripts/wallet-direct.mjs";
import { mkdtempSync, rmSync, readFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
const password = "fixture-only-key";
const setup = {
  name: "Demo",
  routing: "000000013",
  account: "000011112222",
  repeat: "000011112222",
  password,
  confirm: password,
  verified: true,
};
test("private registration, reopen, instructions, manual reconciliation and duplicate defense", (t) => {
  const dir = mkdtempSync(join(tmpdir(), "direct-")),
    path = join(dir, "test.db");
  let db = ledger(path);
  t.after(() => {
    db.close();
    rmSync(dir, { recursive: true });
  });
  assert.throws(() => db.run("issue", {}));
  for (const change of [
    { verified: false },
    { repeat: "1" },
    { account: "2222", repeat: "2222" },
    { routing: "000000012" },
    { confirm: "bad" },
  ])
    assert.throws(() => db.run("setup", { ...setup, ...change }));
  db.run("setup", setup);
  db.close();
  assert(!readFileSync(path).includes(setup.account));
  db = ledger(path);
  assert.throws(() => db.run("setup", setup));
  const issue = (
    amount = "1.01",
    request = "AV" +
      crypto.randomUUID().replaceAll("-", "").slice(0, 12).toUpperCase(),
  ) => db.run("issue", { request, customer: "Test", item: "Sale", amount }).ref;
  for (const value of ["0", "-2", "1.000", "1e6"])
    assert.throws(() => issue(value));
  const ref = issue(),
    other = issue();
  assert.equal(issue("1.01", ref), ref);
  assert.equal(db.run("list").rows.length, 2);
  assert.throws(() => issue("1.02", ref));
  assert.throws(() =>
    db.run("instructions", { ref, password: "wrong-password" }),
  );
  assert.match(
    db.run("instructions", { ref, password }).text,
    /USD 1.01[\s\S]+000011112222/,
  );
  assert(!JSON.stringify(db.run("list")).includes(setup.account));
  const match = {
    ref,
    memo: ref,
    posted: true,
    trace: "demo1234",
    amount: "1.01",
  };
  for (const change of [{ posted: false }, { amount: "1.02" }, { memo: other }])
    assert.throws(() => db.run("match", { ...match, ...change }));
  db.run("match", match);
  assert.throws(() =>
    db.run("match", { ...match, ref: other, memo: other, trace: "DE-MO 1234" }),
  );
  assert.throws(() => db.run("cancel", { ref }));
  db.run("cancel", { ref: other });
  assert.throws(() => db.run("instructions", { ref: other, password }));
  assert.equal(db.run("list").rows.filter((x) => x.checked).length, 1);
});
test("local API requires both a launch secret and same origin", async (t) => {
  const db = ledger(":memory:"),
    { server, token } = serve(db);
  await new Promise((resolve) => server.listen(0, "127.0.0.1", resolve));
  t.after(() => {
    server.close();
    db.close();
  });
  const url = "http://127.0.0.1:" + server.address().port;
  const call = (origin, key) =>
    fetch(url, {
      method: "POST",
      headers: { origin, authorization: "Bearer " + key },
      body: JSON.stringify({ action: "list" }),
    });
  assert.equal((await call(url, "bad")).status, 403);
  assert.equal((await call("https://example.org", token)).status, 403);
  assert.equal((await call(url, token)).status, 200);
});
