import test from 'node:test';
import assert from 'node:assert/strict';
import { launchFixture, buyer, credential, outcome } from './helpers/noah-launch-fixture.mjs';
import { noahTerminalTemplate } from '../lib/noah-terminal-template.ts';

for (const desktop of [false, true]) void test(`Work finishes without page polling (${desktop ? 'guest screen' : 'terminal'})`, async t => {
  const template = noahTerminalTemplate('python');
  if (desktop) template.manifest.runtime.schema = 'noah-desktop/1';
  const f = await launchFixture(t, { sourceTemplate: template });
  f.service.overview = () => { throw new Error('The closed page must not be polled'); };
  assert.equal((await f.approved()).status, 200);
  const connection = await f.connect();
  await f.enqueue({ action: 'run', connectionId: connection.id, prompt: 'Return a result after the page closes' });
  const { command } = await f.poll();
  await f.service.start(buyer, credential, { ...f.base, id: command.id, lease: command.lease });
  await f.finish(command, { state: 'succeeded', result: outcome, calls: 0 });
  const job = await f.jobs.get(buyer, command.id);
  assert.deepEqual(job.noahExecution.result, outcome);
  assert.equal(job.noahExecution.state, 'returned');
  assert.equal(job.noahExecution.release.runtime.schema, desktop ? 'noah-desktop/1' : 'noah-terminal/1');
  assert.equal(job.steps[0].passed, false);
  assert.equal(await f.jobs.get('other', command.id), null);
});
