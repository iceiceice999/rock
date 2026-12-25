import test from 'node:test';
import assert from 'node:assert/strict';
import { createHash } from 'node:crypto';
import { shoppingList, compareJobs } from '../toolkits/noah-compute-trial/tasks.mjs';
import { buildTrial } from '../toolkits/noah-compute-trial/build.mjs';

await test('買い物メモは先頭順。個数を足さず、分量の違う品物は残す', () => {
  assert.deepEqual(shoppingList(' 牛乳 ２本 \r\n\n卵\n牛乳 ２本\n牛乳 １本'), {
    items: ['牛乳 ２本', '卵', '牛乳 １本'], repeats: 1,
  });
});
await test('記号やHTMLに見える品物も文字列のまま', () => {
  const items = ['=1+2', '+みかん', '-牛乳', '@', 'レタス,大', '"大"', '<img src=x>', '🍎', '__proto__'];
  assert.deepEqual(shoppingList(items.join('\n')).items, items);
});
await test('空の入力と上限超過で不完全なメモを返さない', () => {
  assert.throws(() => shoppingList(' \n'), /一つ/);
  assert.throws(() => shoppingList('水\n'.repeat(61)), /60行/);
  assert.throws(() => shoppingList('水'.repeat(801)), /800文字/);
  assert.equal(shoppingList('水'.repeat(800)).items[0].length, 800);
  assert.equal(shoppingList('水\n'.repeat(60)).repeats, 59);
});
await test('募集の比較は固定した架空の見本の重複を返す', () => {
  assert.deepEqual(compareJobs(), [[1, 3]]);
});
await test('配布ファイルは単体で完結。通信を閉じ、案内と参加だけを外部リンクにする', () => {
  const html = buildTrial();
  const scripts = [...html.matchAll(/<script\b[^>]*>([\s\S]*?)<\/script\b[^>]*>/gi)];
  assert.equal(scripts.length, 1);
  const digest = createHash('sha256').update(scripts[0][1]).digest('base64');
  assert.ok(html.includes("default-src 'none'; script-src 'sha256-" + digest + "'"));
  assert.doesNotMatch(html, /<script[^>]+src=|<iframe|<form\b|<link\b|<img\b/i);
  assert.deepEqual([...html.matchAll(/<a href="([^"]+)"/g)].map(m => m[1]), [
    'https://avoado.si/noah/esim?returnTo=%2Fnoah%2Fshared-compute%23pool-join',
    'https://avoado.si/noah/shared-compute#pool-join',
  ]);
  assert.match(html, /現金には換えられません/);
  assert.match(html, /提供を停止/);
  assert.match(html, /回線の解約/);
  // W-noah-senior-3: 終わりに、感想を紙に書く案内を 1 行だけ出す。
  assert.equal([...html.matchAll(/「できた」か「むずかしかった」を紙に書いて/g)].length, 1);
});

await test('配布はプライベートIPv4に限定し、指定した体験ファイルだけを読み取り可能にする', async () => {
  const { privateAddress, handler } = await import('../toolkits/noah-compute-trial/handout.mjs');
  for (const ip of ['192.168.0.4', '172.16.1.1', '172.31.2.5', '10.0.1.2']) assert.ok(privateAddress(ip));
  for (const ip of ['0.0.0.0', '127.0.0.1', '172.32.1.2', '1.2.3.4', '10.1.no', '::']) assert.ok(!privateAddress(ip));
  const serve = handler('/example', 'trial');
  function request(method, url) {
    const res = { status: 200, headers: {}, setHeader(k, v) { this.headers[k] = v; },
      writeHead(status) { this.status = status; return this; }, end(body) { this.body = body; } };
    serve({ method, url }, res);
    return res;
  }
  assert.equal(request('GET', '/example').body, 'trial');
  assert.equal(request('GET', '/example').headers['Cache-Control'], 'no-store');
  assert.equal(request('HEAD', '/example').body, undefined);
  assert.equal(request('POST', '/example').status, 404);
  for (const path of ['/', '/example?', '/example/../', '/Noah.html']) assert.equal(request('GET', path).status, 404);
});
