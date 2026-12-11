import test from 'node:test';
import assert from 'node:assert/strict';
import { NOAH_RURI_MODEL, noahHashEmbedder } from '../lib/noah-need-embed.ts';
import { noahNeedVectors, noahNeedVerifyBytes } from '../lib/noah-need-model.ts';

void test('workerの返り値は固定次元と有限値だけ受け取る', () => {
  const values = Array.from({ length: NOAH_RURI_MODEL.dims }, () => 0);
  assert.equal(noahNeedVectors([values]).length, 1);
  assert.throws(() => noahNeedVectors([[1, 2]]), /形が違います/u);
  assert.throws(() => noahNeedVectors([values.map((value, index) => index === 0 ? Number.NaN : value)]), /形が違います/u);
  assert.equal(noahHashEmbedder().id.startsWith('hash-ngram-'), true);
});
void test('モデルの固定sha256判定は一致だけを通す', async () => {
  const bytes = new TextEncoder().encode('ruri-fixture');
  const digest = await crypto.subtle.digest('SHA-256', bytes);
  const hash = [...new Uint8Array(digest)].map(byte => byte.toString(16).padStart(2, '0')).join('');
  assert.equal(await noahNeedVerifyBytes(bytes.buffer, hash), true);
  assert.equal(await noahNeedVerifyBytes(bytes.buffer, '0'.repeat(64)), false);
});
