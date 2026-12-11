import { readFile, writeFile } from 'node:fs/promises';
import { resolve } from 'node:path';
import { pathToFileURL } from 'node:url';

const schema = 'noah-training-pilot/1';
const cohortSize = 5;
const resultChecks = ['selectedPurpose', 'submitted', 'candidateWork', 'questions', 'draft', 'takenAway', 'reopened'];
const observations = [...resultChecks, 'assisted', 'referralIntent', 'baselineCompleted'];
const sessionKeys = [
  'consented', 'firstUse', 'targetUser', 'status', ...observations, 'monthlyCount',
  'minutesPerRun', 'reportedMonthlyHours', 'baselineMinutes', 'noahMinutes', 'easeScore',
];
const statuses = ['in_progress', 'finished', 'stopped'];
const invalid = message => { throw new Error(message); };

function requireKeys(object, required, optional = []) {
  if (!object || typeof object !== 'object' || Array.isArray(object) ||
      !required.every(key => Object.hasOwn(object, key)) ||
      Object.keys(object).some(key => !required.includes(key) && !optional.includes(key))) {
    invalid('記録票の項目が一致しません。余分な項目や欠けた項目を確認してください。');
  }
}

function validateSource(source) {
  if (source !== 'fixture' && source !== 'field') invalid('記録の種類は fixture または field を指定してください。');
}

export function createPilot(source) {
  validateSource(source);
  const slots = Array.from({ length: cohortSize }, (_, index) => ({
    id: source + '-' + String(index + 1).padStart(2, '0'),
    session: null,
    followUp: null,
  }));
  return { schema, source, slots };
}

function optionalNumber(value, min, max, integer = false) {
  return value === null || (Number.isFinite(value) && value >= min && value <= max &&
    (!integer || Number.isSafeInteger(value)));
}

function validateSession(session) {
  requireKeys(session, sessionKeys);
  if (session.consented !== true || session.firstUse !== true || session.targetUser !== true) {
    invalid('対象となる初見の参加者が同意した後に記録してください。');
  }
  if (!statuses.includes(session.status)) invalid('試行の状態を確認してください。');
  if (!observations.every(key => session[key] === null || typeof session[key] === 'boolean')) {
    invalid('観察項目は true、false、未確認の null で記録してください。');
  }
  if (!optionalNumber(session.monthlyCount, 1, 100000, true) ||
      !optionalNumber(session.minutesPerRun, 1, 10000, true) ||
      !optionalNumber(session.reportedMonthlyHours, 0, Number.MAX_SAFE_INTEGER) ||
      !optionalNumber(session.easeScore, 0, 100, true)) invalid('業務条件・時間・評点の値を確認してください。');
  for (const key of ['baselineMinutes', 'noahMinutes']) {
    if (!(session[key] === null || (Number.isFinite(session[key]) && session[key] > 0 && session[key] <= Number.MAX_SAFE_INTEGER))) {
      invalid('計測した時間は正の分数、未計測は null で記録してください。');
    }
  }
}

function validateFollowUp(followUp) {
  const dayFields = ['sharedOnDay', 'usedOnDay'];
  requireKeys(followUp, ['responseDay'], dayFields);
  if (!Number.isSafeInteger(followUp.responseDay) || followUp.responseDay < 0 ||
      dayFields.some(key => Object.hasOwn(followUp, key) && !optionalNumber(followUp[key], 0, followUp.responseDay, true))) {
    invalid('回答日・初共有日・初使用日は試行日を0とする整数で、初共有日・初使用日は回答日までを指定してください。');
  }
}

// An observed failure is decisive. A missing observation does not become a failure.
function allObserved(values) {
  if (values.includes(false)) return false;
  return values.includes(null) ? null : true;
}

function freeResult(session) {
  if (session.status === 'stopped') return false;
  if (session.status === 'in_progress') return null;
  const { monthlyCount, minutesPerRun, reportedMonthlyHours } = session;
  const correctHours = [monthlyCount, minutesPerRun, reportedMonthlyHours].includes(null) ? null :
    reportedMonthlyHours === Math.round((monthlyCount * minutesPerRun / 60) * 100) / 100;
  return allObserved([...resultChecks.map(key => session[key]), correctHours]);
}

function summarizeFollowUp(responses, dayField) {
  const counts = { withinSevenDays: 0, outsideSevenDays: 0, no: 0, notYet: 0, unanswered: 0 };
  const observations = responses.map(response => {
    const day = response?.[dayField];
    if (day === undefined) { counts.unanswered++; return null; }
    if (day === null && response.responseDay < 7) { counts.notYet++; return null; }
    if (day === null) { counts.no++; return false; }
    if (day > 7) { counts.outsideSevenDays++; return false; }
    counts.withinSevenDays++;
    return true;
  });
  return { counts, gate: threshold(responses.length, observations, 3) };
}

function threshold(participants, observations, needed) {
  if (participants < cohortSize) return 'undetermined';
  if (observations.filter(value => value === true).length >= needed) return 'pass';
  if (observations.filter(value => value !== false).length < needed) return 'fail';
  return 'undetermined';
}

// Compare the decimal minutes as recorded. Binary products can put 3.92 / 5.6 just above 70%.
function decimalMinutes(value) {
  const [coefficient, exponent = '0'] = String(value).split('e');
  const [whole, fraction = ''] = coefficient.split('.');
  return { units: BigInt(whole + fraction), power: Number(exponent) - fraction.length };
}

function compareToSeventyPercent(noah, baseline) {
  const a = decimalMinutes(noah), b = decimalMinutes(baseline);
  const commonPower = Math.min(a.power, b.power);
  return 10n * a.units * 10n ** BigInt(a.power - commonPower) -
    7n * b.units * 10n ** BigInt(b.power - commonPower);
}

function medianOfFive(values) {
  return values.toSorted((a, b) => a - b)[2];
}

export function summarizePilot(record, expectedSource) {
  const template = createPilot(expectedSource);
  requireKeys(record, ['schema', 'source', 'slots']);
  if (record.schema !== schema || record.source !== expectedSource || !Array.isArray(record.slots) ||
      record.slots.length !== cohortSize) invalid('記録票の版・種類・枠数が一致しません。');
  const remaining = new Set(template.slots.map(slot => slot.id));
  const responses = [];
  const referralIntent = { yes: 0, no: 0, unanswered: 0 };
  const easeScore = { answered: 0, unanswered: 0 };
  const unassisted = [], scored = [], baselineTimes = [], noahTimes = [];
  let participants = 0, freeResults = 0;
  for (const row of record.slots) {
    requireKeys(row, ['id', 'session', 'followUp']);
    if (!remaining.delete(row.id)) invalid('枠番号に重複、または別の記録票の番号があります。');
    if (row.session === null) {
      if (row.followUp !== null) invalid('未参加の枠には共有・利用の回答を記録できません。');
      continue;
    }
    const session = row.session;
    validateSession(session);
    if (row.followUp !== null) validateFollowUp(row.followUp);
    participants++;
    const result = freeResult(session);
    if (result === true) freeResults++;
    const independent = allObserved([result, session.assisted === null ? null : !session.assisted]);
    unassisted.push(independent);
    scored.push(allObserved([independent, session.easeScore === null ? null : session.easeScore >= 70]));
    easeScore[session.easeScore === null ? 'unanswered' : 'answered']++;
    referralIntent[session.referralIntent === null ? 'unanswered' : session.referralIntent ? 'yes' : 'no']++;
    responses.push(row.followUp);
    if (result === true && session.baselineCompleted === true && session.baselineMinutes !== null && session.noahMinutes !== null) {
      baselineTimes.push(session.baselineMinutes);
      noahTimes.push(session.noahMinutes);
    }
  }
  const pairs = baselineTimes.length;
  const timing = { pairs, baselineMedianMinutes: null, noahMedianMinutes: null, medianRatio: null };
  let time = 'undetermined';
  if (pairs === cohortSize) {
    timing.baselineMedianMinutes = medianOfFive(baselineTimes);
    timing.noahMedianMinutes = medianOfFive(noahTimes);
    const comparison = compareToSeventyPercent(timing.noahMedianMinutes, timing.baselineMedianMinutes);
    timing.medianRatio = comparison === 0n ? 0.7 : timing.noahMedianMinutes / timing.baselineMedianMinutes;
    if (!Number.isFinite(timing.medianRatio)) invalid('時間の比率を表せません。入力した分数を確認してください。');
    time = comparison <= 0n ? 'pass' : 'fail';
  }
  const sharing = summarizeFollowUp(responses, 'sharedOnDay');
  const use = summarizeFollowUp(responses, 'usedOnDay');
  return {
    source: expectedSource, slotCount: cohortSize, participants, freeResults,
    unassistedResults: unassisted.filter(value => value === true).length,
    unassistedWithScore70: scored.filter(value => value === true).length,
    easeScore, referralIntent, followUp: sharing.counts, meetingUse: use.counts, timing,
    gates: {
      unassisted: threshold(participants, unassisted, 4),
      unassistedWithScore70: threshold(participants, scored, 4),
      shared: sharing.gate,
      meetingUse: use.gate,
      time,
    },
  };
}

async function cli(args) {
  const [command, source, path] = args;
  if (args.length !== 3 || !['init', 'summary'].includes(command) || !path) {
    invalid('使い方: node scripts/noah-training-pilot.mjs init|summary fixture|field <path>');
  }
  validateSource(source);
  if (source === 'field' && !path.endsWith('.private.json')) invalid('実地票は .private.json で終わるファイル名を使ってください。');
  if (command === 'init') {
    const template = createPilot(source);
    await writeFile(path, JSON.stringify(template, null, 2) + '\n', { flag: 'wx', mode: 0o600 });
    return { created: true, source, slotCount: cohortSize };
  }
  const data = await readFile(path, 'utf8');
  let record;
  try { record = JSON.parse(data); }
  catch { invalid('記録票をJSONとして読み取れません。'); }
  return summarizePilot(record, source);
}

if (process.argv[1] && pathToFileURL(resolve(process.argv[1])).href === import.meta.url) {
  try {
    console.log(JSON.stringify(await cli(process.argv.slice(2)), null, 2));
  } catch (error) {
    const message = error.code === 'EEXIST' ? '同名の記録票があります。上書きしません。' :
      error.code ? '記録票を読み書きできません。' : error.message;
    console.error(message);
    process.exitCode = 1;
  }
}
