import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import test from 'node:test';
import { NOAH_HARDWARE_FAMILIES } from '../lib/noah-hardware-maintenance.ts';

const ledger = readFileSync(new URL('../docs/noah/device-repair-tools.md', import.meta.url), 'utf8');
const COLUMNS = ['名前', 'URL', 'ライセンス', '最後の更新', '動く OS と条件', '公式か', '人に危険がある操作', '出典'];

function sections() {
  const found = [];
  const pattern = /^## (\d+)\. (.+?)（`([a-z0-9-]+)`）$/gm;
  for (const match of ledger.matchAll(pattern)) found.push({ index: match.index, label: match[2], id: match[3] });
  return found.map((section, position) => {
    const end = found[position + 1]?.index ?? ledger.indexOf('\n## ', section.index + 1);
    const body = ledger.slice(section.index, end < 0 ? undefined : end);
    const lines = body.split('\n').filter((line) => line.startsWith('| '));
    const header = lines[0]?.slice(2, -2).split(' | ');
    const rows = lines.slice(2).map((line) =>
      line
        .slice(2, -2)
        .split(/(?<!\\) \| /)
        .map((cell) => cell.trim()),
    );
    return { ...section, header, rows };
  });
}

void test('the public tool ledger covers the same 12 device families as the maintenance boundary', () => {
  const found = sections();
  assert.deepEqual(
    found.map((section) => section.id).sort((a, b) => a.localeCompare(b)),
    NOAH_HARDWARE_FAMILIES.map((family) => family.id).sort((a, b) => a.localeCompare(b)),
  );
  for (const section of found) {
    assert.deepEqual(section.header, COLUMNS, section.id);
    assert.ok(section.rows.length >= 4, `${section.id} has at least four tools`);
    for (const row of section.rows) {
      assert.equal(row.length, COLUMNS.length, `${section.id}: ${row[0]}`);
      assert.ok(row.every((cell) => cell.length > 0), `${section.id}: ${row[0]} has no empty cell`);
      assert.match(row[1], /^https:\/\//, `${section.id}: ${row[0]} has a URL`);
      assert.match(row[3], /\d{4}-\d{2}|未確認|日付の記載なし/, `${section.id}: ${row[0]} has a date or says it is unverified`);
    }
  }
});

void test('the ledger states what was not read, what was tried and which tools Noah will not use', () => {
  assert.match(ledger, /Reddit[^\n]*読めませんでした/);
  assert.match(ledger, /HTTP 403/);
  const printer = sections().find((section) => section.id === 'printer-scanner');
  assert.ok(printer.rows.some((row) => row[0].startsWith('印刷キューの復旧') && /受入済み/.test(row[4])));
  for (const section of sections())
    for (const row of section.rows)
      if (/非公式/.test(row[5]) && /書き換え|起動しない/.test(`${row[5]} ${row[6]}`))
        assert.match(row[6], /使わない/, `${row[0]} is marked as not used by Noah`);
  assert.match(ledger, /種類ごとに GitHub で探した記録/);
});
