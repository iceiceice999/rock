import test from 'node:test';
import assert from 'node:assert/strict';
import { eveCombinationFile } from '../lib/eve-combination-catalog.ts';
import { eveEarnAnswer, withoutEstimates } from '../lib/eve-earn-engine.ts';

const combination = eveCombinationFile('affiliate:ai-agent-cloud:blog:a8');
const signup = combination.steps.find((step) => step.id === 'signup:asp-a8');
const publish = combination.steps.find((step) => step.id === 'publish:blog');

void test('URL query と fragment は多重decode後の秘密ラベルと値を拒否する', () => {
  for (const label of ['cardNumber', 'accountNumber', '暗証番号', '銀行情報', 'session_token', 'myPassword']) {
    const encoded = encodeURIComponent(encodeURIComponent(`${label}=opaque`));
    assert.throws(() => eveEarnAnswer(publish, { url: `https://example.com/page?q=${encoded}` }), /invalid-answer/u, label);
    assert.throws(() => eveEarnAnswer(publish, { url: `https://example.com/page#${encoded}` }), /invalid-answer/u, `${label} fragment`);
  }
  assert.throws(() => eveEarnAnswer(publish, { url: 'https://example.com/page?value=4111-1111-1111-1111' }), /invalid-answer/u);
  assert.throws(() => eveEarnAnswer(publish, { url: 'https://example.com/page?value=%E0%A4%A' }), /invalid-answer/u);
  assert.throws(() => eveEarnAnswer(publish, { url: 'https://example.com/page?token=opaque' }), /invalid-answer/u);
});

void test('秘密値のない正当なURLと本人完了回答は保つ', () => {
  const url = 'https://example.com/shopping/postcard?ref=campaign-415#section-2';
  assert.deepEqual(eveEarnAnswer(publish, { url }), { url });
  assert.deepEqual(eveEarnAnswer(signup, { note: '済んだ' }), { note: '済んだ' });
});

void test('推定額の別名フィールドと明確な推定金額の自由文を再帰的に除去する', () => {
  const clean = withoutEstimates({
    expectedYen: 100,
    expectedPriceYen: 200,
    estimatedAmountYen: 300,
    forecastRevenue: 400,
    estimate: { amountYen: 500 },
    basis: '見込みの単価から算出',
    description: 'Estimated revenue: ¥1,200',
    nested: [{ projectedProfit: 600 }, { actualYen: 1200, text: '承認済みの実績は1200円です。' }],
    measuredYen: 1200,
  });
  assert.deepEqual(clean, {
    nested: [{ actualYen: 1200, text: '承認済みの実績は1200円です。' }],
    measuredYen: 1200,
  });
  assert.doesNotMatch(JSON.stringify(clean), /expected|estimated|forecast|projected|見込み|推定|予想|想定|概算|見積|予測|¥1,200/u);
});

void test('推定語を含まない実測・確定の自由文は保持する', () => {
  const value = { summary: '承認済みの実績は1200円、件数は3件です。', approvedYen: 1200, actualAmount: 1200 };
  assert.deepEqual(withoutEstimates(value), value);
});

void test('415.9 本人の連絡先や見込み金額を URL の中にも残さない', () => {
  for (const field of ['email=sample%40example.org', 'address=example', 'phone=09000000000',
    'ref=sample%40example.org', 'ref=090-0000-0000', 'expectedYen=100', '見込み額=100', 'forecastRevenue=10']) {
    for (const suffix of ['?' + field, '#' + field, '?next=' + encodeURIComponent(encodeURIComponent('https://example.org/?' + field))]) {
      assert.throws(() => eveEarnAnswer(publish, { url: 'https://example.com/' + suffix }), /invalid-answer/u);
    }
  }
});

void test('公開読み取りは固定の規約URLとWikipedia検索だけに制限し、転送・大きな応答・停止を拒否する', async () => {
  const { eveEarnPublicRead, EVE_EARN_TERMS_URL, EVE_PUBLIC_READ_MAX_BYTES: cap } = await import('../lib/eve-earn-public-read.ts');
  const { eveWikipediaHits } = await import('../lib/eve-part-research.ts');
  const calls = [];
  let live = true, big = false, redirect = false;
  const read = eveEarnPublicRead({ live: async () => live, until: Date.now() + 60_000, fetcher: async (url, init) => {
    calls.push({ url: url.href, init });
    if (redirect) return new Response(null, { status: 302, headers: { Location: 'https://private.invalid' } });
    if (big) return new Response(new Uint8Array(cap + 1), { headers: { 'content-type': 'text/html' } });
    return new Response(url.hostname === 'ja.wikipedia.org' ? '{"query":{"searchinfo":{"totalhits":12}}}' : '規約本文', {
      headers: { 'content-type': url.hostname === 'ja.wikipedia.org' ? 'application/json' : 'text/plain' },
    });
  }});
  for (const url of ['http://www.a8.net/compliance/media-userpolicy.php', 'https://www.a8.net.evil.invalid/compliance/media-userpolicy.php',
    'https://www.a8.net/compliance/media-userpolicy.php?secret=1', 'https://ja.wikipedia.org/w/api.php?action=edit', 'https://127.0.0.1/']) {
    await assert.rejects(read(url));
  }
  assert.equal(calls.length, 0);
  assert.equal((await eveWikipediaHits('猫', read)).hits, 12);
  assert.equal(await (await read(EVE_EARN_TERMS_URL['asp-a8'], { headers: { Cookie: 'fake', Authorization: 'fake' } })).text(), '規約本文');
  assert.ok(calls.every(({ init }) => init.redirect === 'error' && init.credentials === 'omit' && !init.headers.Cookie && !init.headers.Authorization));
  big = true;
  await assert.rejects(read(EVE_EARN_TERMS_URL['asp-a8']));
  big = false; redirect = true;
  await assert.rejects(read(EVE_EARN_TERMS_URL['asp-a8']));
  live = false;
  const before = calls.length;
  await assert.rejects(read(EVE_EARN_TERMS_URL['asp-a8']));
  assert.equal(calls.length, before);
});
