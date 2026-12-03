// The repository copy of the task-128 label ledger (data/noah-tool-labels.json):
// only verified, current-version rows; a partial family never draws a diagram;
// and a real row is readable through the production detail path.
import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import {
  NOAH_LABEL_UPSERT_SQL,
  NOAH_LABEL_VERIFIER_VERSION,
  NOAH_LABEL_VERSION,
  noahLabelRequestId,
  readNoahAgentLabels,
} from '../lib/noah-agent-labels.ts';
import { NOAH_LABEL_OPERATOR_REVISION } from '../lib/noah-label-operator.ts';
import { NOAH_LABEL_RULE_VERIFIER_VERSION } from '../lib/noah-label-rule-verifier.ts';
import { NOAH_MATERIALS, parseNoahCardProposal } from '../lib/noah-shelf.ts';
import { readNoahAgentExplanation } from '../lib/noah-explanation-source.ts';
import { noahBlueprintLevels } from '../lib/noah-steps.ts';
import { entry, fixture, NOW, page } from './fixtures/noah/intake.mjs';
import { renderNoahExplanationFixture } from './fixtures/noah/explanation-markup.mjs';

const data = JSON.parse(readFileSync(new URL('../data/noah-tool-labels.json', import.meta.url), 'utf8'));
const HEX64 = /^[0-9a-f]{64}$/u;
const levelNames = (flow) => noahBlueprintLevels(flow.steps).map((level) => level.map(({ label }) => label));

void test('the repository copy holds only accepted rows that pass the card parser at the current versions', () => {
  assert.equal(data.schema, 'noah-tool-labels/1');
  assert.deepEqual(data.versions, { label: NOAH_LABEL_VERSION, evidenceGate: NOAH_LABEL_VERIFIER_VERSION, ruleVerifier: NOAH_LABEL_RULE_VERIFIER_VERSION, operatorRevision: NOAH_LABEL_OPERATOR_REVISION });
  const families = Object.entries(data.families);
  const rows = families.flatMap(([, family]) => family.rows);
  assert.equal(data.counts.labeledFamilies, families.length);
  assert.equal(data.counts.acceptedTools, rows.length);
  assert.ok(data.counts.labeledFamilies <= data.counts.families && data.counts.acceptedTools <= data.counts.tools);
  // The population lists every family of the run, labelled or not, once and in order.
  assert.equal(data.population.length, data.counts.families);
  assert.equal(data.population.reduce((sum, { toolCount }) => sum + toolCount, 0), data.counts.tools);
  assert.deepEqual(data.population.map(({ familyId }) => familyId), [...data.population.map(({ familyId }) => familyId)].sort((a, b) => a.localeCompare(b)));
  const population = new Map(data.population.map((row) => [row.familyId, row]));
  assert.equal(population.size, data.population.length);
  for (const [familyId, family] of families) {
    assert.deepEqual(population.get(familyId), { familyId, candidateId: family.candidateId, toolsSha256: family.toolsSha256, toolCount: family.toolCount }, familyId);
  }
  for (const [familyId, family] of families) {
    assert.ok(HEX64.test(family.toolsSha256) && HEX64.test(family.manifestSha256), familyId);
    assert.ok(family.rows.length >= 1 && family.rows.length <= family.toolCount, familyId);
    assert.equal(new Set(family.rows.map(({ toolName }) => toolName)).size, family.rows.length, familyId);
    for (const row of family.rows) {
      assert.deepEqual([row.familyId, row.candidateId, row.toolsSha256, row.manifestSha256], [familyId, family.candidateId, family.toolsSha256, family.manifestSha256]);
      assert.deepEqual([row.schema, row.status, row.reason, row.labelVersion, row.verifierVersion], ['noah-label-row/1', 'accepted', 'accepted', NOAH_LABEL_VERSION, NOAH_LABEL_VERIFIER_VERSION]);
      assert.equal(row.requestId, noahLabelRequestId(row));
      assert.deepEqual(parseNoahCardProposal(JSON.stringify({ schema: 'noah-card/1', consumes: row.consumes, produces: [row.produces] })), { consumes: row.consumes, produces: row.produces });
      // Ports only name declared schema fields of the card's own materials.
      for (const port of row.inputs) assert.ok(row.consumes.includes(port.material) && Object.hasOwn(NOAH_MATERIALS, port.material), `${familyId} ${row.toolName}`);
      for (const port of row.outputs) assert.equal(port.material, row.produces, `${familyId} ${row.toolName}`);
      // Every card word has literal evidence recorded as a JSON path and token, never provider prose.
      for (const material of row.consumes) assert.ok(row.evidence.consumes[material].length > 0, `${familyId} ${row.toolName} ${material}`);
      assert.ok(row.evidence.produces.length > 0, `${familyId} ${row.toolName}`);
      for (const match of [...Object.values(row.evidence.consumes).flat(), ...row.evidence.produces]) assert.match(match.path, /^\$\.(?:description|inputSchema|outputSchema)/u);
    }
  }
});

void test('a family is complete only when every tool has a row, so the copy cannot make a partial family draw a diagram', () => {
  let complete = 0;
  for (const [familyId, family] of Object.entries(data.families)) {
    const read = readNoahAgentLabels(family.rows, { familyId, candidateId: family.candidateId, toolsSha256: family.toolsSha256, manifestSha256: family.manifestSha256 });
    // The detail page's own condition (lib/noah-explanation-source.ts): ready and as many labelled tools as the handshake has.
    const drawn = read.status === 'ready' && read.tools.length === family.toolCount;
    assert.equal(drawn, family.rows.length === family.toolCount, familyId);
    if (drawn) complete++;
  }
  assert.equal(complete, data.counts.readyFamilies);
});

void test('a real accepted row is read through the production detail path, and draws only when it is the whole family', async (t) => {
  const id = 'mcp-registry:ac.tandem/docs-mcp';
  const family = data.families[id];
  assert.ok(family, 'the copy keeps this family');
  const f = fixture(t, async () => page([entry(1, { name: 'ac.tandem/docs-mcp' })]));
  await f.store.sync();
  // List the family as the patrol does, with the real handshake hash and tool count.
  f.sql.prepare("UPDATE noah_intake_checks SET auth='none',level=2,result='ok',tools_sha256=?,l1_at=?,l2_at=?,form_tools=1,one_tap_tools=1,tool_count=?,checked_at=? WHERE candidate_id=?")
    .run(family.toolsSha256, NOW, NOW, family.toolCount, NOW, id);
  f.sql.prepare("UPDATE noah_intake_families SET listed=1,level=2,l2_at=?,one_tap=1,shuffle=1,badge_hint='unverified' WHERE id=?").run(NOW, id);
  f.sql.exec(readFileSync(new URL('../docs/noah/migrations/0060_noah_intake_tool_labels.sql', import.meta.url), 'utf8'));
  const upsert = f.sql.prepare(NOAH_LABEL_UPSERT_SQL);
  for (const row of family.rows) upsert.run(row.schema, row.requestId, row.manifestSha256, row.familyId, row.candidateId, row.toolsSha256, row.toolDefinitionSha256, row.toolName, row.labelVersion, row.verifierVersion, row.status, JSON.stringify(row.consumes), row.produces, JSON.stringify(row.inputs), JSON.stringify(row.outputs), JSON.stringify(row.evidence), row.reason, row.createdAt);
  const read = () => readNoahAgentExplanation(f.db, { id, owner: null, reviewer: true });
  assert.ok(family.rows.length < family.toolCount);
  assert.equal(await read(), null, 'one labelled tool of many does not draw a diagram');

  // Test assembly only: if this one tool were the whole family, the stored row alone would draw the diagram.
  f.sql.prepare('UPDATE noah_intake_checks SET tool_count=? WHERE candidate_id=?').run(family.rows.length, id);
  const { explanation } = await read();
  assert.deepEqual(levelNames(explanation), [['サインイン'], family.rows.map(({ toolName }) => toolName)]);
  assert.deepEqual(explanation.consumes, ['topic']);
  assert.deepEqual(explanation.produces, ['guide']);
  const markup = await renderNoahExplanationFixture('single', { explanation });
  assert.match(markup, /調べたいテーマ/u);
  assert.match(markup, /案内・よくある質問/u);
  assert.match(markup, /get_tandem_guide/u);
});
