import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import { mkdtempSync, readFileSync, rmSync, statSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import test from 'node:test';
import { fileURLToPath } from 'node:url';
import { createPilot, summarizePilot } from '../scripts/noah-training-pilot.mjs';

const cli = fileURLToPath(new URL('../scripts/noah-training-pilot.mjs', import.meta.url));

function temporaryBallot(t, filename = 'pilot.json') {
  const directory = mkdtempSync(join(tmpdir(), 'noah-training-pilot-'));
  t.after(() => rmSync(directory, { recursive: true, force: true }));
  return join(directory, filename);
}

function command(...args) {
  const result = spawnSync(process.execPath, [cli, ...args], {
    encoding: 'utf8',
    env: {},
    timeout: 10000,
  });
  assert.ifError(result.error);
  return result;
}

function finishedSession(changes = {}) {
  return {
    consented: true,
    firstUse: true,
    targetUser: true,
    status: 'finished',
    selectedPurpose: true,
    submitted: true,
    monthlyCount: 12,
    minutesPerRun: 25,
    reportedMonthlyHours: 5,
    candidateWork: true,
    questions: true,
    draft: true,
    takenAway: true,
    reopened: true,
    assisted: false,
    easeScore: 70,
    referralIntent: false,
    baselineCompleted: true,
    baselineMinutes: 20,
    noahMinutes: 10,
    ...changes,
  };
}

function fullFixture() {
  const record = createPilot('fixture');
  for (const slot of record.slots) slot.session = finishedSession();
  return record;
}

void test('初期化時の5枠は出所別の匿名番号で、未参加の入力を補わない', () => {
  for (const source of ['fixture', 'field']) {
    const record = createPilot(source);
    assert.equal(record.schema, 'noah-training-pilot/1');
    assert.equal(record.source, source);
    assert.deepEqual(record.slots, ['01', '02', '03', '04', '05'].map(number => ({
      id: source + '-' + number, session: null, followUp: null,
    })));
  }
});

void test('匿名番号の重複・不足・追加、出所の入れ替えを拒否する', () => {
  const repeated = fullFixture();
  repeated.slots[4].id = repeated.slots[0].id;
  assert.throws(() => summarizePilot(repeated, 'fixture'));

  const missing = fullFixture();
  missing.slots.pop();
  assert.throws(() => summarizePilot(missing, 'fixture'));

  const extra = fullFixture();
  extra.slots.push({ id: 'fixture-06', session: null, followUp: null });
  assert.throws(() => summarizePilot(extra, 'fixture'));

  const wrongSlot = fullFixture();
  wrongSlot.slots[0].id = 'field-01';
  assert.throws(() => summarizePilot(wrongSlot, 'fixture'));
  assert.throws(() => summarizePilot(fullFixture(), 'field'));
  assert.throws(() => summarizePilot(createPilot('field'), 'fixture'));

  for (const eligibility of ['consented', 'firstUse', 'targetUser']) {
    const ineligible = fullFixture();
    ineligible.slots[0].session[eligibility] = false;
    assert.throws(() => summarizePilot(ineligible, 'fixture'), eligibility);
  }

  const noSession = createPilot('fixture');
  noSession.slots[0].followUp = { responseDay: 7, sharedOnDay: 5 };
  assert.throws(() => summarizePilot(noSession, 'fixture'));
});

void test('initは既存の匿名票を上書きしない', t => {
  const path = temporaryBallot(t);
  const initial = command('init', 'fixture', path);
  assert.equal(initial.status, 0, initial.stderr);
  const saved = readFileSync(path, 'utf8');
  assert.ok(saved.length > 0);
  const existing = saved + '\n';
  writeFileSync(path, existing);
  const second = command('init', 'fixture', path);
  assert.notEqual(second.status, 0);
  assert.equal(readFileSync(path, 'utf8'), existing);
});

void test('共有した日で7日の境界を判定し、早期の「まだ」、最終の「なし」、未回答を区別する', () => {
  const record = fullFixture();
  const responses = [
    { responseDay: 7, sharedOnDay: 7 },
    { responseDay: 9, sharedOnDay: 6 },
    { responseDay: 8, sharedOnDay: 8 },
    { responseDay: 6, sharedOnDay: null },
    null,
  ];
  record.slots.forEach((slot, i) => { slot.followUp = responses[i]; });
  assert.deepEqual(summarizePilot(record, 'fixture').followUp, {
    withinSevenDays: 2, outsideSevenDays: 1, no: 0, notYet: 1, unanswered: 1,
  });
  record.slots[3].followUp = { responseDay: 7, sharedOnDay: null };
  assert.deepEqual(summarizePilot(record, 'fixture').followUp, {
    withinSevenDays: 2, outsideSevenDays: 1, no: 1, notYet: 0, unanswered: 1,
  });
  record.slots[4].followUp = { responseDay: 7, sharedOnDay: 8 };
  assert.throws(() => summarizePilot(record, 'fixture'));
});

void test('初回結果の再表示と集計の再実行で、人数や回答は増えない', () => {
  const record = fullFixture();
  record.slots[2].session.reopened = false;
  const beforeReopen = summarizePilot(record, 'fixture');
  assert.equal(beforeReopen.participants, 5);
  assert.equal(beforeReopen.freeResults, 4);
  record.slots[2].session.reopened = true;
  const beforeSummary = structuredClone(record);
  const summary = summarizePilot(record, 'fixture');
  assert.equal(summary.freeResults, 5);
  assert.equal(summary.participants, 5);
  assert.deepEqual(summarizePilot(record, 'fixture'), summary);
  assert.deepEqual(record, beforeSummary);
});

void test('研修紹介の希望・辞退・未回答は無料成果の成立や時短の条件にならない', () => {
  const record = fullFixture();
  record.slots[0].session.assisted = true;
  const noReferrals = summarizePilot(record, 'fixture');
  for (const slot of record.slots) slot.session.referralIntent = true;
  record.slots[1].session.referralIntent = null;
  record.slots[2].session.referralIntent = false;
  const mixed = summarizePilot(record, 'fixture');
  assert.deepEqual(noReferrals.referralIntent, { yes: 0, no: 5, unanswered: 0 });
  assert.deepEqual(mixed.referralIntent, { yes: 3, no: 1, unanswered: 1 });
  const { referralIntent: _oldIntent, ...before } = noReferrals;
  const { referralIntent: _newIntent, ...after } = mixed;
  assert.deepEqual(before, after);
  assert.equal(mixed.freeResults, 5);
  assert.equal(mixed.unassistedResults, 4);
});

void test('未知の欄や自由記述を拒否し、CLIの出力に入力内容を残さない', t => {
  const path = temporaryBallot(t);
  const marker = 'private-address@example.invalid';
  for (const section of ['record', 'slot', 'session', 'followUp']) {
    const record = fullFixture();
    const slot = record.slots[0];
    slot.followUp = { responseDay: 7, sharedOnDay: null };
    const level = { record, slot, session: slot.session, followUp: slot.followUp }[section];
    level.unexpectedPrivateNote = marker;
    writeFileSync(path, JSON.stringify(record));
    const result = command('summary', 'fixture', path);
    assert.notEqual(result.status, 0, section);
    assert.ok(!result.stdout.includes(marker) && !result.stderr.includes(marker), section);
  }
  const invalid = fullFixture();
  invalid.slots[0].session.referralIntent = marker;
  assert.throws(() => summarizePilot(invalid, 'fixture'));
});

void test('未完了の比較や未回答の片側時間を0分で補わない', () => {
  for (const incomplete of [
    { baselineCompleted: false, baselineMinutes: null },
    { baselineCompleted: null, baselineMinutes: null },
    { noahMinutes: null },
  ]) {
    const record = fullFixture();
    Object.assign(record.slots[0].session, incomplete);
    const { timing, gates } = summarizePilot(record, 'fixture');
    assert.deepEqual(timing, {
      pairs: 4, baselineMedianMinutes: null, noahMedianMinutes: null, medianRatio: null,
    });
    assert.equal(gates.time, 'undetermined');
  }
  for (const field of ['baselineMinutes', 'noahMinutes']) {
    const record = fullFixture();
    record.slots[0].session[field] = 0;
    assert.throws(() => summarizePilot(record, 'fixture'));
  }
});

void test('5人の同じ試行で4人の無補助完遂、3人の7日以内共有、中央値比70%を境界で合格にする', () => {
  const record = fullFixture();
  const baseline = [10, 15, 20, 80, 100];
  const noah = [10, 14, 50, 8, 20];
  record.slots.forEach((slot, i) => {
    slot.session.assisted = i === 4;
    slot.session.baselineMinutes = baseline[i];
    slot.session.noahMinutes = noah[i];
    slot.followUp = { responseDay: 7, sharedOnDay: i < 3 ? 7 : null };
  });
  const summary = summarizePilot(record, 'fixture');
  assert.equal(summary.slotCount, 5);
  assert.equal(summary.source, 'fixture');
  assert.equal(summary.participants, 5);
  assert.equal(summary.freeResults, 5);
  assert.equal(summary.unassistedResults, 4);
  assert.equal(summary.unassistedWithScore70, 4);
  assert.equal(summary.followUp.withinSevenDays, 3);
  assert.deepEqual(summary.timing, {
    pairs: 5, baselineMedianMinutes: 20, noahMedianMinutes: 14, medianRatio: 0.7,
  });
  assert.deepEqual(summary.gates, {
    unassisted: 'pass', unassistedWithScore70: 'pass', shared: 'pass', meetingUse: 'undetermined', time: 'pass',
  });

  record.slots[1].session.noahMinutes = 14.2;
  record.slots[2].followUp.sharedOnDay = null;
  record.slots[3].session.assisted = true;
  const below = summarizePilot(record, 'fixture');
  assert.ok(below.timing.medianRatio > 0.7);
  assert.deepEqual(below.gates, {
    unassisted: 'fail', unassistedWithScore70: 'fail', shared: 'fail', meetingUse: 'undetermined', time: 'fail',
  });
});

void test('評点は無補助で完遂した本人と突き合わせ、異なる4人の集計で合格にしない', () => {
  const record = fullFixture();
  record.slots[0].session.assisted = true;
  record.slots[4].session.easeScore = 69;
  const summary = summarizePilot(record, 'fixture');
  assert.equal(summary.unassistedResults, 4);
  assert.equal(summary.unassistedWithScore70, 3);
  assert.deepEqual(summary.easeScore, { answered: 5, unanswered: 0 });
  assert.equal(summary.gates.unassisted, 'pass');
  assert.equal(summary.gates.unassistedWithScore70, 'fail');

  record.slots[4].session.easeScore = 0;
  record.slots[2].session.easeScore = null;
  const missing = summarizePilot(record, 'fixture');
  assert.equal(missing.unassistedWithScore70, 2);
  assert.deepEqual(missing.easeScore, { answered: 4, unanswered: 1 });
  assert.equal(missing.gates.time, summary.gates.time);
  assert.equal(missing.gates.shared, summary.gates.shared);
  record.slots[0].session.assisted = false;
  record.slots[0].session.easeScore = 100;
  const stillPossible = summarizePilot(record, 'fixture');
  assert.equal(stillPossible.unassistedWithScore70, 3);
  assert.equal(stillPossible.gates.unassistedWithScore70, 'undetermined');
  for (const invalid of [-1, 70.1, 101, '70']) {
    record.slots[2].session.easeScore = invalid;
    assert.throws(() => summarizePilot(record, 'fixture'));
  }
});

void test('目標人数に届くまで、先着4人が全員成功しても最終判定を出さない', () => {
  const record = fullFixture();
  for (const slot of record.slots) slot.followUp = { responseDay: 7, sharedOnDay: 1, usedOnDay: 1 };
  record.slots[4].session = null;
  record.slots[4].followUp = null;
  const result = summarizePilot(record, 'fixture');
  assert.equal(result.participants, 4);
  assert.equal(result.unassistedWithScore70, 4);
  assert.equal(result.followUp.withinSevenDays, 4);
  assert.equal(result.meetingUse.withinSevenDays, 4);
  assert.equal(result.followUp.unanswered, 0);
  assert.deepEqual(result.gates, {
    unassisted: 'undetermined', unassistedWithScore70: 'undetermined',
    shared: 'undetermined', meetingUse: 'undetermined', time: 'undetermined',
  });
});

void test('作業を中断した人と月の作業時間を誤算した人は、完遂や時短に含めない', () => {
  const record = fullFixture();
  record.slots[2].session.status = 'stopped';
  record.slots[2].session.reopened = false;
  record.slots[3].session.reportedMonthlyHours = 15; // 12回×25分は5時間。関係者数を掛けない。
  const result = summarizePilot(record, 'fixture');
  assert.equal(result.participants, 5);
  assert.equal(result.freeResults, 3);
  assert.equal(result.timing.pairs, 3);
  assert.equal(result.gates.time, 'undetermined');
});

void test('fieldの空票を非公開用パスにだけ初期化し、fixtureの成績が実地集計に入らない', t => {
  const path = temporaryBallot(t, 'pilot.private.json');
  const initial = command('init', 'field', path);
  assert.equal(initial.status, 0, initial.stderr);
  assert.equal(statSync(path).mode & 0o777, 0o600);
  const result = command('summary', 'field', path);
  assert.equal(result.status, 0, result.stderr);
  const empty = JSON.parse(result.stdout);
  assert.equal(empty.participants, 0);
  assert.ok(!result.stdout.includes('field-01'));
  assert.deepEqual(empty.referralIntent, { yes: 0, no: 0, unanswered: 0 });
  assert.deepEqual(empty.easeScore, { answered: 0, unanswered: 0 });
  assert.equal(empty.followUp.unanswered, 0);
  assert.equal(empty.meetingUse.unanswered, 0);
  assert.notEqual(command('summary', 'fixture', path).status, 0);
  assert.notEqual(command('init', 'field', temporaryBallot(t)).status, 0);

  writeFileSync(path, JSON.stringify(fullFixture()));
  const mixed = command('summary', 'field', path);
  assert.notEqual(mixed.status, 0);
  assert.ok(!mixed.stdout.includes('fixture-01') && !mixed.stderr.includes('fixture-01'));
});

void test('準備票を手元に持ち帰り共有した回答は、Noah上での再表示に失敗しても残す', () => {
  const record = fullFixture();
  record.slots[0].session.reopened = false;
  record.slots[0].followUp = { responseDay: 8, sharedOnDay: 5 };
  const result = summarizePilot(record, 'fixture');
  assert.equal(result.freeResults, 4);
  assert.equal(result.timing.pairs, 4);
  assert.equal(result.followUp.withinSevenDays, 1);
  assert.equal(result.followUp.unanswered, 4);
});

void test('分数の中央値が小数でも70%ちょうどを通し、わずかに超過したら通さない', () => {
  const record = fullFixture();
  for (const { session } of record.slots) {
    session.baselineMinutes = 5.6;
    session.noahMinutes = 3.92;
  }
  assert.equal(summarizePilot(record, 'fixture').gates.time, 'pass');
  for (const { session } of record.slots) session.noahMinutes = 3.920001;
  assert.equal(summarizePilot(record, 'fixture').gates.time, 'fail');
});

void test('旧v1票に共有日の回答しかなければ、無料成果や紹介希望があっても会議での実利用は未回答', t => {
  const path = temporaryBallot(t);
  const record = fullFixture();
  for (const slot of record.slots) {
    slot.session.referralIntent = true;
    slot.followUp = { responseDay: 8, sharedOnDay: 7 };
  }
  writeFileSync(path, JSON.stringify(record));
  const response = command('summary', 'fixture', path);
  assert.equal(response.status, 0, response.stderr);
  const summary = JSON.parse(response.stdout);
  assert.equal(summary.freeResults, 5);
  assert.equal(summary.referralIntent.yes, 5);
  assert.equal(summary.followUp.withinSevenDays, 5);
  assert.equal(summary.gates.shared, 'pass');
  assert.deepEqual(summary.meetingUse, {
    withinSevenDays: 0, outsideSevenDays: 0, no: 0, notYet: 0, unanswered: 5,
  });
  assert.equal(summary.gates.meetingUse, 'undetermined');
});

void test('会議・同僚確認での初利用日を0日・7日まで数え、遅延回答、8日目の利用、早期の「まだ」を区別する', () => {
  const record = fullFixture();
  const responses = [
    { responseDay: 0, usedOnDay: 0 },
    { responseDay: 7, usedOnDay: 7 },
    { responseDay: 11, usedOnDay: 6 },
    { responseDay: 9, usedOnDay: 8 },
    { responseDay: 6, usedOnDay: null },
  ];
  record.slots.forEach((slot, i) => { slot.followUp = responses[i]; });
  const result = summarizePilot(record, 'fixture');
  assert.deepEqual(result.meetingUse, {
    withinSevenDays: 3, outsideSevenDays: 1, no: 0, notYet: 1, unanswered: 0,
  });
  assert.equal(result.gates.meetingUse, 'pass');
  assert.equal(result.followUp.unanswered, 5);
  assert.equal(result.gates.shared, 'undetermined');

  record.slots[2].followUp.usedOnDay = 8;
  assert.equal(summarizePilot(record, 'fixture').gates.meetingUse, 'undetermined');
  record.slots[4].followUp.responseDay = 7;
  const pastWindow = summarizePilot(record, 'fixture');
  assert.deepEqual(pastWindow.meetingUse, {
    withinSevenDays: 2, outsideSevenDays: 2, no: 1, notYet: 0, unanswered: 0,
  });
  assert.equal(pastWindow.gates.meetingUse, 'fail');
  for (const invalidDay of [-1, 1.5, 8]) {
    record.slots[4].followUp.usedOnDay = invalidDay;
    assert.throws(() => summarizePilot(record, 'fixture'));
  }
});

void test('共有せず項目を会議で使った人と、共有したが未使用の人を別々に数える', () => {
  const record = fullFixture();
  record.slots[0].session.reopened = false;
  record.slots[0].followUp = { responseDay: 7, sharedOnDay: null, usedOnDay: 3 };
  record.slots[1].followUp = { responseDay: 9, sharedOnDay: 8, usedOnDay: null };
  record.slots[2].followUp = { responseDay: 7 };
  const result = summarizePilot(record, 'fixture');
  assert.equal(result.freeResults, 4);
  assert.equal(result.referralIntent.no, 5);
  assert.deepEqual(result.meetingUse, {
    withinSevenDays: 1, outsideSevenDays: 0, no: 1, notYet: 0, unanswered: 3,
  });
  assert.deepEqual(result.followUp, {
    withinSevenDays: 0, outsideSevenDays: 1, no: 1, notYet: 0, unanswered: 3,
  });
});
