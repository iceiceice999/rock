import assert from 'node:assert/strict';
import { test } from 'node:test';
import {
  MII_CAPTURE_SCHEMA, MII_SENSOR_TEMPLATE, miiSensorJobHref, miiSensorJobId,
  miiSensorObjective, parseMiiSensorCapture,
} from '../lib/mii-sensor-work.ts';
import { applyWorkCommand, createWorkJob, workflowTemplates } from '../lib/workflow.ts';

const observedAt = '2026-12-12T04:30:00.000Z';
const capture = { schema: MII_CAPTURE_SCHEMA, observedAt, samples: [104, 104, 103, 103, 103, 103, 103, 102] };

void test('mii accepts only a bounded capture with a valid timestamp and 8 byte samples', () => {
  assert.deepEqual(parseMiiSensorCapture(JSON.stringify(capture)), capture);
  for (const input of [
    { ...capture, samples: capture.samples.slice(1) },
    { ...capture, samples: [256, ...capture.samples.slice(1)] },
    { ...capture, samples: ['104', ...capture.samples.slice(1)] },
    { ...capture, observedAt: '2026-02-30T00:00:00.000Z' },
    { ...capture, schema: 'other' },
  ]) assert.throws(() => parseMiiSensorCapture(JSON.stringify(input)));
  assert.throws(() => parseMiiSensorCapture(' '.repeat(1025)));
});

void test('Eve saves a measurement in the shared plan; Noah opens its ID and can stop it', () => {
  const id = '6e113689-c29b-48f8-9fb0-16f431d2eb6f';
  const objective = miiSensorObjective('確認して保存', capture);
  const job = createWorkJob({ id, title: 'mii のセンサー測定', templateId: MII_SENSOR_TEMPLATE,
    plan: { schemaVersion: 1, objective } }, observedAt);
  assert.equal(job.status, 'active');
  assert.equal(job.plan.objective, objective);
  assert.equal(workflowTemplates[0].id, 'noah-eve-text');
  assert.equal(miiSensorJobId(new URL(miiSensorJobHref(id), 'https://example.test').searchParams.get('miiJob')), id);
  assert.equal(miiSensorJobId('//example.test'), null);
  const stop = { id: 'c424b86d-1fbb-49f6-9a9c-ca606b65e923', action: 'cancel' };
  const stopped = applyWorkCommand(job, stop, job.revision, observedAt);
  assert.equal(stopped.id, job.id);
  assert.equal(stopped.revision, job.revision + 1);
  assert.equal(stopped.status, 'cancelled');
  assert.equal(stopped.plan.objective, objective);
  assert.equal(stopped.events.at(-1).command.id, stop.id);
});
