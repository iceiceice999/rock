import test from 'node:test';
import assert from 'node:assert/strict';
import { createHash } from 'node:crypto';
import { eveCellBrief } from '../lib/eve-need-cells.ts';
import { createEveNeedShelf, EVE_NEED_SHELF_PREFIX, EVE_NEED_TYPE_OPERATOR_LABEL, eveNeedOperatorType, eveNeedType, eveNeedTypeKey } from '../lib/eve-need-types.ts';

/** R2 の偽物。etag は書くたびに変わり、onlyIf が合わなければ null。get と put の前に 1 拍待ち、ほかの呼び出しが割り込めるようにする。 */
class Bucket {
  objects = new Map();
  writes = 0;
  sequence = 0;
  async get(key) {
    await new Promise(setImmediate);
    const found = this.objects.get(key);
    return found ? { etag: found.etag, text: async () => found.text } : null;
  }
  async put(key, text, { onlyIf }) {
    await new Promise(setImmediate);
    const old = this.objects.get(key);
    if (onlyIf.etagDoesNotMatch === '*' && old) return null;
    if (onlyIf.etagMatches !== undefined && old?.etag !== onlyIf.etagMatches) return null;
    this.objects.set(key, { text, etag: String(++this.sequence) });
    this.writes += 1;
    return { ok: true };
  }
  seed(key, text) { this.objects.set(key, { text, etag: String(++this.sequence) }); }
  all() { return [...this.objects.values()].map((item) => item.text).join('\n'); }
}

const BRIEF = '山田花子は毎週の献立を決めたい';
const WORD = '献立ぎめ';
const NAME = '山田花子';
const coarse = { kind: 'decide', stage: null, domain: 'food', period: 'weekly', bucket: 'evening' };
/** 試験に通った時の手順と、その sha256。 */
const TRIED = '1. 渡された文だけを使う。', PROOF = createHash('sha256').update(TRIED).digest('hex');
const good = { coarse, sensitive: false, roles: ['gather', 'compare'], parts: ['gather:food', 'compare:food'], acceptance: '「候補」と「比べる軸」を含む。40行以内', proof: PROOF };
const clean = (text) => { for (const secret of [BRIEF, WORD, NAME]) assert.equal(text.includes(secret), false, `${secret} が残っている`); };
const part = (key, instructions = '渡された文だけを使う。') => { const { does, accept } = eveCellBrief(key); return { schema: 'eve-need-cell/1', key, does, accept, instructions }; };

void test('型に残るのは、粗い欄・役割・部品の番号・合格条件・例題・手順の sha256 だけ。本人の文・印の言葉・名前は、渡しても入らない', () => {
  const type = eveNeedType({
    ...good, brief: BRIEF, signature: [WORD], name: NAME, owner: NAME, examples: [BRIEF],
    coarse: { ...coarse, brief: BRIEF, signature: [WORD], name: NAME }, roles: [...good.roles, NAME, 'act'], parts: [...good.parts, `make:${WORD}`, BRIEF, 'gather:food:x'],
  });
  assert.deepEqual(Object.keys(type).sort(), ['acceptance', 'coarse', 'examples', 'key', 'parts', 'proof', 'roles', 'schema']);
  assert.deepEqual(type.coarse, { ...coarse, bucket: null });
  assert.deepEqual(type.roles, good.roles);
  assert.deepEqual(type.parts, good.parts);
  assert.ok(type.examples.length > 0);
  clean(JSON.stringify(type));
  assert.deepEqual(type, eveNeedType(good));
});

void test('決まった一覧に無い粗い欄や、機械で読めない合格条件では、型を作らない', () => {
  assert.equal(eveNeedType({ ...good, coarse: { ...coarse, kind: BRIEF } }), null);
  assert.equal(eveNeedType({ ...good, coarse: { ...coarse, stage: WORD } }), null);
  assert.equal(eveNeedType({ ...good, coarse: { ...coarse, kind: null } }), null);
  assert.equal(eveNeedType({ ...good, acceptance: BRIEF }), null);
  for (const proof of [undefined, null, '', BRIEF, TRIED, PROOF.slice(1), PROOF.toUpperCase()]) assert.equal(eveNeedType({ ...good, proof }), null);
  assert.equal(eveNeedType({ ...good, acceptance: `${good.acceptance}。${BRIEF}` }), null);
  assert.equal(eveNeedTypeKey({ ...coarse, kind: null }), null);
  assert.equal(eveNeedTypeKey(null), null);
});

void test('慎重な負の型は、分野も時間帯も持たない。部品の番号からも分野が分からない', () => {
  const type = eveNeedType({ ...good, sensitive: true });
  assert.equal(type.coarse.domain, null);
  assert.equal(type.coarse.bucket, null);
  assert.deepEqual(type.parts, ['gather:any', 'compare:any']);
  assert.equal(JSON.stringify(type).includes('food'), false);
  assert.deepEqual(type.examples, eveNeedType({ ...good, coarse: { ...coarse, domain: null } }).examples);
});

void test('棚へ直に置いても、余分な欄と書き換えた例題は残らない。鍵や分野が合わない型は置かれない', async () => {
  const bucket = new Bucket(), shelf = createEveNeedShelf(bucket), type = eveNeedType(good);
  await shelf.addType({ ...type, brief: BRIEF, signature: [WORD], name: NAME, examples: [BRIEF] });
  assert.equal(bucket.writes, 1);
  clean(bucket.all());
  assert.deepEqual(await shelf.type(coarse), type);
  for (const bad of [{ key: BRIEF }, { roles: [NAME] }, { parts: [BRIEF] }, { parts: ['gather:body'] }, { acceptance: BRIEF }, { proof: BRIEF }, { proof: undefined }, { coarse: { ...type.coarse, name: NAME } }, { coarse }])
    await shelf.addType({ ...type, ...bad });
  assert.equal(bucket.writes, 1);
});

void test('型があれば、頼んだ人の数を聞かずに返す。時間帯の違いは問わず、違う負と読めない負には返さない', async () => {
  const shelf = createEveNeedShelf(new Bucket()), type = eveNeedType(good);
  assert.equal(await shelf.type(coarse), null);
  await shelf.addType(type);
  assert.deepEqual(await shelf.type(coarse), type);
  assert.deepEqual(await shelf.type({ ...coarse, bucket: null }), type);
  assert.equal(await shelf.type({ ...coarse, domain: 'home' }), null);
  assert.equal(await shelf.type(null), null);
});

void test('マスの部品は 1 人でも置ける。並行して置いても、先に書いた 1 つだけが残る', async () => {
  const bucket = new Bucket(), shelf = createEveNeedShelf(bucket);
  assert.equal(await shelf.cell('gather:food'), null);
  const results = await Promise.all(Array.from({ length: 20 }, (_, index) => shelf.addCell(part('gather:food', `手順 ${index}`))));
  assert.equal(bucket.writes, 1);
  assert.equal(new Set(results.map((item) => item.instructions)).size, 1);
  assert.deepEqual(await shelf.addCell(part('gather:food', '後から来た手順')), results[0]);
  assert.deepEqual(await shelf.cell('gather:food'), results[0]);
  assert.equal(bucket.writes, 1);
});

void test('部品も、決まった欄だけを残す', async () => {
  const bucket = new Bucket(), shelf = createEveNeedShelf(bucket);
  assert.deepEqual(await shelf.addCell({ ...part('make:any'), brief: BRIEF, owner: NAME }), part('make:any'));
  clean(bucket.all());
});

void test('決まった一覧に無い鍵や、中身の無い部品は、置かず、読まない', async () => {
  const bucket = new Bucket(), shelf = createEveNeedShelf(bucket);
  for (const key of ['act:food', 'gather:unknown', 'gather', 'gather:food:x', '../v1:food']) {
    const forged = { ...part('gather:food'), key };
    assert.equal(await shelf.addCell(forged), null);
    bucket.seed(`${EVE_NEED_SHELF_PREFIX}cells/${key.replace(':', '.')}.json`, JSON.stringify(forged));
    assert.equal(await shelf.cell(key), null);
  }
  for (const instructions of ['', '  ', 'あ'.repeat(5_000)]) assert.equal(await shelf.addCell(part('gather:food', instructions)), null);
  assert.equal(bucket.writes, 0);
});

void test('壊れた JSON や鍵の違う部品は読まない。壊れた物は、正しい部品 1 つに置き換わる', async () => {
  const at = `${EVE_NEED_SHELF_PREFIX}cells/gather.food.json`;
  for (const broken of ['{', 'null', '[]', JSON.stringify(part('make:food')), JSON.stringify({ ...part('gather:food'), schema: 'other' })]) {
    const bucket = new Bucket(), shelf = createEveNeedShelf(bucket);
    bucket.seed(at, broken);
    assert.equal(await shelf.cell('gather:food'), null);
    const results = await Promise.all(['a', 'b', 'c'].map((text) => shelf.addCell(part('gather:food', text))));
    assert.equal(bucket.writes, 1);
    assert.ok(results.every(Boolean));
    assert.equal(new Set(results.map((item) => item.instructions)).size, 1);
  }
});

void test('壊れた型と、本人の文が書き足された型は、そのままでは出さない', async () => {
  const bucket = new Bucket(), shelf = createEveNeedShelf(bucket), type = eveNeedType(good);
  const at = `${EVE_NEED_SHELF_PREFIX}types/${type.key}.json`;
  for (const broken of ['{', 'null', JSON.stringify({ ...type, key: 'other' }), JSON.stringify({ ...type, parts: ['act:food'] }), JSON.stringify({ ...type, proof: undefined }), JSON.stringify({ ...type, proof: BRIEF }), JSON.stringify({ ...type, coarse: { ...type.coarse, domain: 'home' } })]) {
    bucket.seed(at, broken);
    assert.equal(await shelf.type(coarse), null);
  }
  bucket.seed(at, JSON.stringify({ ...type, brief: BRIEF, examples: [BRIEF] }));
  assert.deepEqual(await shelf.type(coarse), type);
});

void test('運営が先に作った型は、例題が全部 Jev に通った時だけできる。呼ぶ側の「合格した」は見ない', async () => {
  const passed = '候補\n比べる軸', { sensitive: _sensitive, proof: _proof, ...rest } = good, input = { ...rest, instructions: TRIED }, count = eveNeedType(good).examples.length;
  const outputs = Array(count).fill(passed);
  assert.ok(count > 1);
  for (let index = 0; index < count; index += 1) for (const bad of ['候補だけ', '', null, '「候補」と「比べる軸」は作れません'])
    assert.equal(await eveNeedOperatorType({ ...input, passed: true, verdict: 'pass', outputs: outputs.with(index, bad) }), null);
  for (const wrong of [[], outputs.slice(1), [...outputs, passed], Array(count)]) assert.equal(await eveNeedOperatorType({ ...input, outputs: wrong }), null);
  for (const instructions of [undefined, '', ' ', 'あ'.repeat(5_000)]) assert.equal(await eveNeedOperatorType({ ...input, instructions, outputs }), null);
  assert.equal(await eveNeedOperatorType({ ...input, acceptance: 'よくできている', outputs }), null);
  const type = await eveNeedOperatorType({ ...input, brief: BRIEF, signature: [WORD], name: NAME, outputs });
  assert.deepEqual(type, { ...eveNeedType(good), origin: 'operator' });
  clean(JSON.stringify(type));
  assert.equal(EVE_NEED_TYPE_OPERATOR_LABEL, '運営が先に作った');

  const bucket = new Bucket(), shelf = createEveNeedShelf(bucket);
  await shelf.addType(type);
  assert.deepEqual(await shelf.type(coarse), type);
  // 先にある型は、後から来た型で変わらない。逆の順でも同じ。
  await shelf.addType(eveNeedType(good));
  assert.deepEqual(await shelf.type(coarse), type); assert.equal(bucket.writes, 1);
  const other = createEveNeedShelf(new Bucket());
  await other.addType(eveNeedType(good)); await other.addType(type);
  assert.deepEqual(await other.type(coarse), eveNeedType(good));
  // 知らない印は捨てる。
  const forged = createEveNeedShelf(new Bucket());
  await forged.addType({ ...eveNeedType(good), origin: NAME });
  assert.deepEqual(await forged.type(coarse), eveNeedType(good));
});

void test('呼ぶ側が「使えない」と判定した型だけを、新しい型に置き換える。使える型は上書きしない', async () => {
  const bucket = new Bucket(), shelf = createEveNeedShelf(bucket), old = eveNeedType(good), next = eveNeedType({ ...good, proof: 'a'.repeat(64) });
  await shelf.addType(old);
  await shelf.addType(next); await shelf.addType(next, () => true); await shelf.addType(next, async () => true);
  assert.deepEqual(await shelf.type(coarse), old); assert.equal(bucket.writes, 1);
  // 並行して置き換えても、書くのは 1 回だけ。
  const asked = [], stale = async (type) => { asked.push(type); return type.proof !== old.proof; };
  await Promise.all([shelf.addType(next, stale), shelf.addType(next, stale), shelf.addType(next, stale)]);
  assert.deepEqual(await shelf.type(coarse), next); assert.equal(bucket.writes, 2);
  assert.deepEqual(asked[0], old);
  assert.deepEqual(await shelf.typeAt(next.key), next); assert.equal(await shelf.typeAt('other'), null);
});
