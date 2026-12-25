// 生まれの記録（作業票 201。R-noah-gene-01・05、W-noah-gene-6）。
// 合格条件: 台帳に載っている個体は、図鑑に種を足しても、分野の言葉を直しても、同じ姿のまま。行のどこを変えても、点検が見つける。
import test from 'node:test';
import assert from 'node:assert/strict';
import { NOAH_BIRTH_START, noahAgentBirth, noahBirthDate, noahBirthMaker, noahBirthProblems, noahBirthRowHash } from '../lib/noah-agent-birth.ts';
import { NOAH_DEX_FIRST, NOAH_SPECIES_LIST } from '../lib/noah-creature-dex.ts';
import { noahInnate, noahPhenotype } from '../lib/noah-creature.ts';
import { noahGenomeBook } from '../lib/noah-genome.ts';
import { noahAgentGenome, noahAgentLine } from '../lib/noah-genome-lineage.ts';

const row = (seq, prev, change = {}) => {
  const body = { line: `p:agent-${seq}`, born: '2026-12-05', topic: 'media', seed: 'ab'.repeat(16), maker: `agent:agent-${seq}`, seq, prev_sha256: prev, ...change };
  return { ...body, row_sha256: noahBirthRowHash(body), created_at: 1 };
};

void test('行の hash は、同じ行なら同じで、どの 1 つを変えても変わる', () => {
  const base = row(1, NOAH_BIRTH_START);
  assert.match(base.row_sha256, /^[0-9a-f]{64}$/u);
  assert.equal(noahBirthRowHash({ ...base }), base.row_sha256);
  for (const [key, value] of Object.entries({ line: 'p:x', born: '2026-12-06', topic: 'dev', seed: '', maker: 'eve', seq: 2, prev_sha256: 'f'.repeat(64) }))
    assert.notEqual(noahBirthRowHash({ ...base, [key]: value }), base.row_sha256, key);
});

void test('点検は、書き換え・抜け・入れ替えを見つける', () => {
  const a = row(1, NOAH_BIRTH_START), b = row(2, a.row_sha256), c = row(3, b.row_sha256);
  assert.deepEqual(noahBirthProblems([a, b, c]), []);
  assert.deepEqual(noahBirthProblems([a, { ...b, topic: 'dev' }, c]), [{ seq: 2, code: 'ROW' }]);
  assert.ok(noahBirthProblems([a, c]).some((item) => item.code === 'PREV'));
  assert.ok(noahBirthProblems([b, a, c]).length > 0);
  // 中身と hash を一緒に書き換えても、次の行と合わない。
  const forged = row(2, a.row_sha256, { topic: 'dev' });
  assert.deepEqual(noahBirthProblems([a, forged, c]), [{ seq: 3, code: 'PREV' }]);
});

void test('生まれた日は UTC の日付。図鑑を開く前と、分からない日付は、図鑑を開いた日', () => {
  assert.equal(noahBirthDate(Date.UTC(2026, 11, 24, 23, 59)), '2026-12-24');
  for (const value of [null, undefined, NaN, 0, Date.UTC(2026, 10, 1)]) assert.equal(noahBirthDate(value), NOAH_DEX_FIRST);
  assert.equal(noahBirthMaker('a'), 'agent:a');
  assert.ok(noahBirthMaker('x'.repeat(400)).length <= 80);
});

void test('台帳に載っている個体は、図鑑に種を足しても、分野の言葉を直しても、姿が変わらない', () => {
  // 図鑑を直した後（試験の中だけ）: 全部の科に、2027-01-01 に開く種を 1 つずつ足す。
  const later = [...NOAH_SPECIES_LIST, ...[...new Set(NOAH_SPECIES_LIST.map((item) => item.family))].map((family) => ({
    ...NOAH_SPECIES_LIST.find((item) => item.family === family), id: `new-${family}`, name: `アタラシイ${family}`, since: '2027-01-01',
  }))];
  const topics = ['media', 'dev', 'money', 'life', 'work'];
  let withoutLedger = 0;
  for (let i = 0; i < 200; i += 1) {
    const id = `agent-${i}`, topic = topics[i % topics.length];
    const ledger = row(1, NOAH_BIRTH_START, { line: noahAgentLine(id), topic, maker: `agent:${id}`, seed: i % 2 ? '' : i.toString(16).padStart(32, '0') });
    // 前: 載った時のカード。後: 分野の言葉を直して、カードの分野が変わった。
    const before = noahAgentGenome(id, noahAgentBirth({ id, topic }, ledger)), after = noahAgentGenome(id, noahAgentBirth({ id, topic: topics[(i + 1) % topics.length] }, ledger));
    assert.deepEqual(noahInnate(after, later), noahInnate(before));
    assert.deepEqual(noahPhenotype(after, noahGenomeBook([after]).lookup), noahPhenotype(before, noahGenomeBook([before]).lookup));
    const loose = (value) => noahInnate(noahAgentGenome(id, noahAgentBirth({ id, topic: value }))).species;
    if (loose(topic) !== loose(topics[(i + 1) % topics.length])) withoutLedger += 1;
  }
  assert.ok(withoutLedger > 0, '台帳が無いと、分野の言葉を直した時に姿が変わる（この試験が、違いを見つけられる事の確かめ）');
  // 足した後に生まれた個体だけが、新しい種になり得る。
  const born = Array.from({ length: 300 }, (_, i) => noahInnate(noahAgentGenome(`late-${i}`, { born: '2027-02-01', topic: 'media', seed: '' }), later).species);
  assert.ok(born.some((species) => species.startsWith('new-')));
});
