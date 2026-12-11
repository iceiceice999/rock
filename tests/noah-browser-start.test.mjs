import test from 'node:test';
import assert from 'node:assert/strict';

// 保存先ができるのを待つ約束（docs/noah/spec-251-first-result.md の 2.2）。試験ごとに、新しい状態の部品を読む。
let fresh = 0;
const load = () => import(`../lib/noah-browser-start.ts?fresh=${++fresh}`);

void test('waiting ends after the gate marks the workspace as started, and later waits end at once', async () => {
  const { noahBrowserStarted, markNoahBrowserStarted } = await load();
  let done = false;
  const waiting = noahBrowserStarted().then(() => { done = true; });
  await new Promise(resolve => setTimeout(resolve, 10));
  assert.equal(done, false, 'still waiting before the gate is ready');
  markNoahBrowserStarted();
  await waiting;
  assert.equal(done, true);
  await noahBrowserStarted(1);
});

void test('waiting fails with NOAH_ACCESS_UNAVAILABLE when the workspace does not start in time, and a later success releases new waits', async () => {
  const { noahBrowserStarted, markNoahBrowserStarted } = await load();
  await assert.rejects(noahBrowserStarted(5), /NOAH_ACCESS_UNAVAILABLE/);
  const again = noahBrowserStarted(1000);
  markNoahBrowserStarted();
  await again;
});
