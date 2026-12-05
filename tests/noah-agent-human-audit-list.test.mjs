// task 128 §3.7: the 200-series checklist is made from the prepared manifest
// alone (no labels, no provider), lists every sampled series once, and points
// at the detail page a reviewer opens at 390px.
import test from 'node:test';
import assert from 'node:assert/strict';
import { auditArguments, auditChecklist, prepareAudit } from '../scripts/noah-agent-human-audit.mjs';

const series = Array.from({ length: 12 }, (_, i) => ({
  id: `mcp-registry:example/agent-${i}`,
  representativeId: `mcp-registry:example/agent-${i}`,
  name: i === 3 ? 'Pipe | name\nwith break' : `Agent ${i}`,
  listed: true,
  level: 2,
  facts: { toolsSha256: String(i % 10).repeat(64), toolCount: 1 },
}));
const definitions = {
  schema: 'noah-label-export/1',
  series: series.slice(0, 6).map(({ id, facts }) => ({ familyId: id, candidateId: id, toolsSha256: facts.toolsSha256, tools: [{ name: 'tool', description: 'd', inputSchema: {} }] })),
};

void test('the checklist lists each sampled series once with its 390px detail page and whether its definition is bound', () => {
  const manifest = prepareAudit({ corpus: { series }, definitions, sampleSize: 10 });
  const text = auditChecklist(manifest, 'https://avoado.si/noah/anything');
  const rows = text.split('\n').filter((line) => /^\| \d+ \|/u.test(line));
  assert.equal(rows.length, 10);
  assert.deepEqual(rows.map((row) => Number(row.split('|')[1])), Array.from({ length: 10 }, (_, i) => i + 1));
  for (const item of manifest.items) {
    const row = rows[item.sampleIndex - 1];
    assert.ok(row.includes(`https://avoado.si/noah/ready/agent?id=${encodeURIComponent(item.familyId)}`), row);
    assert.ok(row.includes(item.definitionEvidenceIds.length ? '| あり |' : '| なし |'), row);
    assert.ok(row.includes(item.auditId), row);
  }
  assert.ok(text.includes(manifest.selection.idsSha256));
  assert.ok(text.includes(`合格: ${manifest.threshold} 系列以上`));
  // Provider names cannot break the table.
  assert.ok(rows.every((row) => row.split('|').length === 7));
});

void test('the checklist refuses a manifest whose rows were edited out of shape', () => {
  const manifest = prepareAudit({ corpus: { series }, sampleSize: 10 });
  assert.throws(() => auditChecklist({ ...manifest, items: manifest.items.slice(1) }), /audit_manifest_items_invalid/u);
  assert.equal(auditArguments(['list', '--manifest', 'm.json']).command, 'list');
  assert.equal(auditArguments(['list', '--manifest', 'm.json']).origin, 'https://avoado.si');
});
