import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync, readdirSync } from 'node:fs';
import { NOAH_LINEAGE_VERSION, noahLineage } from '../lib/noah-lineage.ts';

const dir = new URL('../data/eve-combinations/', import.meta.url);
const records = readdirSync(dir).filter(f => f.endsWith('.json')).map(f => JSON.parse(readFileSync(new URL(f, dir), 'utf8')));

void test('the real records: a combination shows its agents as parents and its versions; an agent shows its combinations as children', () => {
  const rentracks = noahLineage('affiliate:ai-tools:blog:rentracks', records);
  assert.equal(rentracks.version, NOAH_LINEAGE_VERSION);
  assert.deepEqual(rentracks.versions, [1, 2]);
  assert.equal(rentracks.node.version, 2);
  // レントラックスの記録には、元にした最初の組み合わせ（parents）を書いた（指示書 160 の 4.12。task 149 のやる事 1）。部品の親は Eve の部品だけ。
  assert.deepEqual(rentracks.parents.filter(p => p.kind === 'combination'), [{ id: 'affiliate:ai-tools:blog', kind: 'combination', version: 1 }]);
  assert.ok(rentracks.parents.some(p => p.kind === 'agent') && rentracks.parents.filter(p => p.kind === 'agent').every(p => p.id.startsWith('eve-part:')));
  assert.equal(noahLineage('affiliate:ai-tools:blog:rentracks', records, 1).node.version, 1);
  assert.throws(() => noahLineage('affiliate:ai-tools:blog:rentracks', records, 9), /版/);
  const reader = noahLineage('eve-part:terms-reader', records);
  assert.equal(reader.node.kind, 'agent');
  assert.deepEqual(reader.parents, []);
  // One child per combination id, at its newest version.
  assert.deepEqual(reader.children.map(c => `${c.id}@${c.version}`), ['affiliate:ai-agent-cloud:blog:a8@1', 'affiliate:ai-tools:blog:rentracks@2']);
  const single = noahLineage('eve-part:no-such-part', records);
  assert.deepEqual([single.parents, single.children, single.versions], [[], [], []]);
});

void test('based-on combinations are parents and children; the same records always give the same tree', () => {
  const base = { id: 'c:base', version: 1, steps: [{ agent: { ref: 'eve-part:b' } }, { agent: { ref: 'eve-part:a' } }, {}] };
  const child = { id: 'c:child', version: 3, parents: [{ id: 'c:base', version: 1 }], steps: [{ agent: { ref: 'eve-part:a' } }] };
  const old = { ...child, version: 2, parents: [] };
  const all = [child, base, old];
  const tree = noahLineage('c:base', all);
  assert.deepEqual(tree.parents.map(p => p.id), ['eve-part:a', 'eve-part:b']);
  assert.deepEqual(tree.children, [{ id: 'c:child', kind: 'combination', version: 3 }]);
  assert.deepEqual(noahLineage('c:child', all).parents, [{ id: 'eve-part:a', kind: 'agent' }, { id: 'c:base', kind: 'combination', version: 1 }]);
  for (const id of ['c:base', 'c:child', 'eve-part:a']) assert.deepEqual(noahLineage(id, all), noahLineage(id, [...all].reverse()), id);
});

void test('kind: a based-on combination without a record still has its children, and an id can be read as an agent', () => {
  const child = { id: 'c:child', version: 1, parents: [{ id: 'c:gone', version: 1 }], steps: [{ agent: { ref: 'eve-part:a' } }] };
  const user = { id: 'c:user', version: 1, steps: [{ agent: { ref: 'c:child' } }] };
  // Without kind, an id with no record is read as an agent (unchanged).
  assert.deepEqual(noahLineage('c:gone', [child]).node, { id: 'c:gone', kind: 'agent' });
  assert.deepEqual(noahLineage('c:gone', [child], undefined, 'combination'), {
    version: NOAH_LINEAGE_VERSION, node: { id: 'c:gone', kind: 'combination' }, parents: [], children: [{ id: 'c:child', kind: 'combination', version: 1 }], versions: [],
  });
  assert.throws(() => noahLineage('c:gone', [child], 1, 'combination'), /版/);
  assert.deepEqual(noahLineage('c:child', [child, user], undefined, 'agent').children, [{ id: 'c:user', kind: 'combination', version: 1 }]);
  assert.deepEqual(noahLineage('c:child', [child, user], undefined, 'combination'), noahLineage('c:child', [child, user]));
});
