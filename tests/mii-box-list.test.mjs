import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';

const ticket = readFileSync(new URL('../codex/tasks/302-mii-box-and-agent-only-network.md', import.meta.url), 'utf8');

void test('the box list says for every item whether it goes in, and why', () => {
  const start = ticket.indexOf('| 物 | 入れるか | 理由 |');
  assert.ok(start >= 0, 'the box list exists');
  const rows = ticket.slice(start).split('\n\n')[0].split('\n').slice(2)
    .map((line) => line.split('|').slice(1, -1).map((cell) => cell.trim()));
  assert.deepEqual(rows.map(([item]) => item), ['端末', '説明書', 'つなぐ線', '現物の鍵']);
  for (const [item, decision, reason] of rows) {
    assert.match(decision, /^(入れる|入れない|候補（今は入れない）)$/, `${item}: decision`);
    assert.ok(reason, `${item}: reason`);
  }
});
