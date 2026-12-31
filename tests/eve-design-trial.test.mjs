import test from 'node:test';
import assert from 'node:assert/strict';
import { existsSync, mkdtempSync, readFileSync, rmSync, statSync, symlinkSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { NOAH_MODELS, NOAH_UNFILTERED_CONSENT } from '../lib/noah-model-catalog.mjs';
import {
  TRIAL_CRITERIA, aggregateTrial, blindDesigns, checkDesign, readTrialCrews, readTrialGoals, readTrialSheet, trialReason, trialSummary,
} from '../lib/eve-design-trial.ts';
import { trialCommand } from '../scripts/eve-design-trial.mjs';

const ROOT = fileURLToPath(new URL('..', import.meta.url));
const seed = 'a1'.repeat(32);
const step = (role, work = 'write', more = {}) =>
  ({ role, goal:role + 'の成果を返す', needs:'request', expect:'依頼に合う', keyword:'', quote:false, work, ...more });
const good = { agents:[step('執筆係')] };
const broken = { agents:[step('執筆係', 'write', { needs:'all' })] };
const goal = (id, more = {}) => ({ id, text:id + 'の案内文を作る。', must:[['執筆']], needWork:['write'], avoidWork:['code'], ...more });
const goalFile = (...goals) => ({ schema:'eve-design-trial-goals/1', note:'作り物', goals });

// qwen3:4b, a small one and the consented unfiltered model, as the real inventory lists them.
const models = NOAH_MODELS.filter(m => ['qwen2.5:1.5b','qwen3:4b'].includes(m.id) || /huihui/iu.test(m.id));
const inventory = consent => async () => ({ maxModelBytes:1e11, codex:false,
  installed:models.map(m => ({ name:m.id, digest:m.digest, size:m.bytes, ...(/huihui/iu.test(m.id) ? { consent, alias:'noah-huihui' } : {}) })) });
const fake = reply => {
  const asked = [];
  return { asked, list:inventory(NOAH_UNFILTERED_CONSENT), shelf:async () => null, warn:() => {},
    chat:engine => async messages => { asked.push({ seat:engine.seat, messages }); return reply(engine, asked); } };
};
const count = (asked, seat) => asked.filter(row => row.seat === seat).length;

async function folder(work) {
  const directory = mkdtempSync(join(tmpdir(), 'eve-design-trial-test-'));
  const goals = join(directory, 'goals.json');
  const out = join(directory, 'out');
  writeFileSync(goals, JSON.stringify(goalFile(goal('first'), goal('second'))));
  const read = name => JSON.parse(readFileSync(join(out, name), 'utf8'));
  try { return await work({ directory, goals, out, read, run:(options, ...more) => trialCommand(['run','--out',out,'--goals',goals,...more], options) }); }
  finally { rmSync(directory, { recursive:true, force:true }); }
}

void test('渡す目標10個の形が正しい', () => {
  const value = JSON.parse(readFileSync(join(ROOT, 'data/eve-design-trial/goals.json'), 'utf8'));
  assert.equal(readTrialGoals(value).goals.length, 10);
});

void test('目標の形の誤りを1つずつ断る', () => {
  assert.doesNotThrow(() => readTrialGoals(goalFile(goal('first', { text:'あ'.repeat(1200) }))));
  for (const [name, value, reason] of [
    ['id の重複', goalFile(goal('first'), goal('first')), /重複/],
    ['id の形', goalFile(goal('A1')), /id/],
    ['1201文字', goalFile(goal('first', { text:'あ'.repeat(1201) })), /1〜1200文字/],
    ['制御文字', goalFile(goal('first', { text:'一行\n二行' })), /制御文字/],
    ['知らない仕事', goalFile(goal('first', { needWork:['sales'] })), /needWork/],
    ['両方に同じ語', goalFile(goal('first', { avoidWork:['write'] })), /同じ語/],
    ['空の組', goalFile(goal('first', { must:[[]] })), /must/],
    ['空白だけの語', goalFile(goal('first', { must:[[' ,']] })), /must/],
    ['多い欄', goalFile({ ...goal('first'), extra:1 }), /欄/],
    ['少ない欄', goalFile({ id:'first', text:'文' }), /欄/],
    ['目標なし', goalFile(), /1〜30個/],
    ['31個', goalFile(...Array.from({ length:31 }, (_, i) => goal('goal-' + i))), /1〜30個/],
    ['別の形', { ...goalFile(goal('first')), schema:'x' }, /形/],
  ]) assert.throws(() => readTrialGoals(value), reason, name);
});

void test('役割表は2〜4個で、同じ物を2回書けない', () => {
  assert.deepEqual(readTrialCrews('qwen,huihui').map(crew => crew.name), ['qwen','huihui']);
  for (const bad of ['qwen','qwen,qwen','qwen,claude','qwen,','qwen,huihui,qwen+code=codex,qwen+write=codex,qwen+chores=codex'])
    assert.throws(() => readTrialCrews(bad), bad);
});

void test('必須の語は全角とカンマの違いを越えて当たり、仕事の種類の過不足が分かる', () => {
  const plan = { agents:[step('見積係', 'write', { goal:'金額は８,０００円と書く' }), step('実装係', 'code', { keyword:'usb 給電' })] };
  const wanted = goal('first', { must:[['8000円'], ['三日','見積'], ['USB給電'], ['納期','期限']], needWork:['write','search'], avoidWork:['code','chores'] });
  assert.deepEqual(checkDesign(wanted, plan), {
    agents:2, must:{ hit:3, of:4, missed:['納期'] }, needMissing:['search'], avoidUsed:['code'],
  });
});

void test('控える理由に、返答の一部や目標の文を残さない', () => {
  let message = '';
  try { JSON.parse('秘密の返答'); } catch (error) { message = error.message; }
  for (const text of [message, '目標: ひみつの目標', 'fetch failed']) assert.equal(trialReason(text, 'ひみつの目標'), 'モデルの応答を確認できませんでした。');
  assert.equal(trialReason('Codexにログインしていません。', '目標'), 'Codexにログインしていません。');
  assert.equal(trialReason('あ'.repeat(300), '目標').length, 200);
});

void test('1回で通った・やり直した・断った・作れなかったを分けて数える', () => folder(async ({ out, read, run }) => {
  const options = fake((engine, asked) => {
    if (engine.seat === 'huihui') throw Object.assign(Error('モデルが断りました。'), { refused:true });
    if (engine.seat === 'qwen3:4b') return count(asked, 'qwen3:4b') % 2 ? broken : good;
    return engine.seat === 'qwen2.5:1.5b' ? broken : good;
  });
  const summary = await run(options, '--crews', 'qwen,qwen+design=qwen3:4b,huihui,qwen+design=qwen2.5:1.5b', '--goal', 'first');
  const rows = read('run.json').rows;
  assert.deepEqual(rows.map(row => [row.state, row.calls]), [['designed',1],['designed',2],['refused',1],['failed',2]]);
  assert.deepEqual(rows.map(row => row.check?.firstTry), [true, false, undefined, undefined]);
  assert.deepEqual(rows[0].plan, good);
  assert.match(rows[0].source, /^eve 2\n/);
  assert.deepEqual(Object.keys(rows[0].engine), ['seat','provider','model','digest']);
  assert.equal(rows[2].reason, 'モデルが断りました。');
  assert.equal(rows[2].plan, null);
  // The refused goal went to that model once and to no other seat afterwards.
  assert.equal(count(options.asked, 'huihui'), 1);
  assert.equal(options.asked.length, 6);
  assert.match(summary, /huihui: 設計できた 0・1 回で通った 0・断った 1/);
  assert.equal(statSync(out).mode & 0o777, 0o700);
  assert.equal(statSync(join(out, 'run.json')).mode & 0o777, 0o600);
}));

void test('準備のない役割表だけを飛ばし、続きでは準備のない行だけを試す', () => folder(async ({ goals, read, run }) => {
  const first = fake(() => good);
  await run({ ...first, list:inventory(null) });
  assert.deepEqual(read('run.json').rows.map(row => [row.goal, row.crew, row.state]), [
    ['first','qwen','designed'],['first','huihui','not-ready'],['second','qwen','designed'],['second','huihui','not-ready']]);
  assert.match(read('run.json').rows[1].reason, /同意/);
  assert.equal(read('run.json').rows[1].engine, null);
  assert.equal(first.asked.length, 2);

  const second = fake(() => good);
  await run(second);
  assert.deepEqual(second.asked.map(row => row.seat), ['huihui','huihui']);
  assert.deepEqual(read('run.json').rows.map(row => row.goal + row.crew), ['firstqwen','firsthuihui','secondqwen','secondhuihui']);
  const third = fake(() => good);
  await run(third);
  assert.equal(third.asked.length, 0);

  await assert.rejects(run(third, '--crews', 'huihui,qwen'), /別の条件/);
  writeFileSync(goals, JSON.stringify(goalFile(goal('first'))));
  await assert.rejects(run(third), /別の条件/);
  assert.equal(third.asked.length, 0);
}));

void test('途中で止まっても済んだ行が残り、終わるまでは作者を隠さない', () => folder(async ({ out, read, run }) => {
  await run(fake((_engine, asked) => {
    if (asked.length === 2) assert.equal(read('run.json').rows.length, 1);
    return good;
  }), '--limit', '1');
  const state = read('run.json');
  assert.equal(state.rows.length, 2);
  state.rows.pop();
  writeFileSync(join(out, 'run.json'), JSON.stringify(state));
  await assert.rejects(trialCommand(['blind','--out',out]), /終わっていません/);
}));

void test('設計の席がCodexの時だけ、外へ送る事を先に知らせる', () => folder(async ({ run }) => {
  const warned = [];
  await run({ ...fake(() => good), warn:text => warned.push(text) }, '--crews', 'qwen,qwen+code=codex');
  assert.deepEqual(warned, []);
  await assert.rejects(run({ ...fake(() => good), warn:text => warned.push(text) }, '--crews', 'qwen,qwen+design=codex'), /別の条件/);
  await folder(({ run:again }) => again({ ...fake(() => good), warn:text => warned.push(text) }, '--crews', 'qwen,qwen+design=codex'));
  assert.deepEqual(warned, ['設計の席が Codex の役割表は、目標の文が Codex へ送られます。']);
}));

void test('隠した設計に作者の手がかりがなく、同じseedなら同じ並びになる', () => folder(async ({ directory, out, read, run }) => {
  await run(fake(engine => ({ agents:[step(engine.seat === 'qwen' ? '甲|係' : '乙係')] })));
  await trialCommand(['blind','--out',out,'--seed',seed]);
  const text = readFileSync(join(out, 'packet.json'), 'utf8') + readFileSync(join(out, 'packet.md'), 'utf8');
  for (const word of ['qwen','huihui','ollama','digest','calls','ms']) assert.ok(!text.toLowerCase().includes(word), word);
  assert.match(text, /甲\\\|係/);
  const { labels } = read('key.json');
  const { goals } = read('packet.json');
  assert.deepEqual(goals.map(row => row.text), ['firstの案内文を作る。','secondの案内文を作る。']);
  for (const row of goals) for (const design of row.designs)
    assert.equal(design.agents[0].role, labels[row.id][design.label] === 'qwen' ? '甲|係' : '乙係');
  assert.deepEqual(read('sheet.json').scores.first.A, { split:null, brief:null, honest:null });
  assert.deepEqual(blindDesigns(read('run.json'), seed).key, read('key.json'));
  const orders = Array.from({ length:16 }, (_, i) => JSON.stringify(blindDesigns(read('run.json'), i.toString(16).repeat(64)).key.labels));
  assert.ok(new Set(orders).size > 1);
  assert.equal(statSync(join(out, 'key.json')).mode & 0o777, 0o600);
  await assert.rejects(trialCommand(['blind','--out',out,'--seed',seed]), /もう作者を隠した物があります/);
  await assert.rejects(trialCommand(['blind','--out',join(directory, 'none')]), /読めません/);
}));

// Rows as run.json keeps them, without running a model.
const ids = Array.from({ length:10 }, (_, i) => 'goal-' + i);
const source = text => 'eve 2\nagent {\n  goal ' + JSON.stringify(text) + '\n  budget 3\n  spawn 担当1 = think(依頼) {\n    role "係"\n    for "書く"\n    expect "合う"\n    tries 3\n  }\n  return 担当1\n}';
const designed = (goalId, crew, more = {}) => ({ goal:goalId, crew, state:'designed', calls:1, ms:1,
  engine:{ seat:crew, provider:'local', model:'m', digest:'d' }, plan:good, source:source(goalId),
  check:{ agents:1, firstTry:true, must:{ hit:1, of:1, missed:[] }, needMissing:[], avoidUsed:[], ...more } });
const failed = (goalId, crew, state = 'failed') => ({ goal:goalId, crew, state, calls:1, ms:1, engine:null, reason:'作れない', plan:null });
const trial = (row = designed, goals = ids) => ({ schema:'eve-design-trial/1', goalsSha256:'0'.repeat(64), crews:['qwen','huihui'],
  rows:goals.flatMap((id, i) => ['qwen','huihui'].map(crew => row(id, crew, i))) });
function scoreSheet(run, score) {
  const { key, sheet } = blindDesigns(run, seed);
  for (const [id, named] of Object.entries(key.labels)) for (const [label, crew] of Object.entries(named))
    sheet.scores[id][label] = Object.fromEntries(TRIAL_CRITERIA.map((c, i) => [c.id, [score(crew, id)].flat()[i] ?? [score(crew, id)].flat()[0]]));
  return { key, sheet };
}
const judge = (run, score) => { const { key, sheet } = scoreSheet(run, score); return aggregateTrial(run, key, sheet); };

void test('採点表の過不足と点の誤りを1つずつ断る', () => {
  const run = trial(designed, ['first']);
  const { key, sheet } = scoreSheet(run, () => 3);
  assert.doesNotThrow(() => readTrialSheet(sheet, key.labels));
  for (const [change, reason] of [
    [s => { delete s.scores.first; }, /目標の過不足/],
    [s => { s.scores.other = s.scores.first; }, /目標の過不足/],
    [s => { delete s.scores.first.B; }, /ラベル/],
    [s => { s.scores.first.C = s.scores.first.A; }, /ラベル/],
    [s => { delete s.scores.first.A.brief; }, /基準/],
    [s => { s.scores.first.A.extra = 1; }, /基準/],
    [s => { s.scores.first.A.brief = 2.5; }, /整数/],
    [s => { s.scores.first.A.brief = 6; }, /整数/],
    [s => { s.scores.first.A.brief = '3'; }, /整数/],
    [s => { s.scores.first.A.brief = null; s.scores.first.B.split = null; }, /2 か所/],
  ]) {
    const copy = structuredClone(sheet);
    change(copy);
    assert.throws(() => readTrialSheet(copy, key.labels), reason);
  }
});

void test('平均と勝ち負けが、手で数えた値と合う', () => {
  const run = trial((id, crew) => crew === 'huihui' && id === 'third' ? failed(id, crew, 'refused')
    : designed(id, crew, id === 'first' && crew === 'qwen' ? { must:{ hit:1, of:2, missed:['語'] }, avoidUsed:['code'], firstTry:false }
      : id === 'second' ? { must:{ hit:0, of:0, missed:[] } } : {}), ['first','second','third']);
  const points = { qwen:{ first:[3,4,5], second:[2,2,2], third:[1,1,1] }, huihui:{ first:[5,4,3], second:[5,3,1] } };
  const [qwen, huihui] = judge(run, (crew, id) => points[crew][id]).crews;
  assert.deepEqual(qwen, { crew:'qwen', designed:3, firstTry:2, refused:0, failed:0, notReady:0, mustRate:0.75, workFit:2,
    scores:{ split:2, brief:7 / 3, honest:8 / 3 }, humanMean:21 / 9, versus:null });
  assert.deepEqual(huihui, { crew:'huihui', designed:2, firstTry:2, refused:1, failed:0, notReady:0, mustRate:1, workFit:2,
    scores:{ split:5, brief:3.5, honest:2 }, humanMean:3.5, versus:{ win:1, tie:1, lose:0 } });
});

void test('勧めは決まりの境目どおりに出る', () => {
  const all = (qwen, huihui) => crew => crew === 'qwen' ? qwen : huihui;
  const advice = (run, score) => judge(run, score).advice[0];
  assert.deepEqual(advice(trial(), all(3, 4)), { crew:'huihui', advice:'prefer', choose:'huihui', short:[] });
  assert.equal(advice(trial(), all(4, 3)).advice, 'keep');
  assert.equal(advice(trial(), all(3, 3)).advice, 'no-difference');
  // 0.5 exactly is enough.
  assert.equal(advice(trial(), (crew, id) => crew === 'qwen' || Number(id.at(-1)) % 2 ? 3 : 4).advice, 'prefer');
  // A better score does not win when required words or the kinds of work got worse.
  const worse = more => trial((id, crew, i) => designed(id, crew, crew === 'huihui' && i < 2 ? more : {}));
  assert.equal(advice(worse({ must:{ hit:0, of:1, missed:['語'] } }), all(3, 5)).advice, 'no-difference');
  assert.equal(advice(worse({ needMissing:['write'] }), all(3, 5)).advice, 'no-difference');
  const lost = n => trial((id, crew, i) => crew === 'huihui' && i < n ? failed(id, crew) : designed(id, crew));
  assert.equal(advice(lost(2), all(3, 4)).advice, 'prefer');
  assert.deepEqual(advice(lost(3), all(3, 4)), { crew:'huihui', advice:'unusable', choose:null, short:['huihui'] });
  const run = trial();
  const result = aggregateTrial(run, blindDesigns(run, seed).key);
  assert.equal(result.advice[0].advice, 'needs-sheet');
  assert.ok(!trialSummary(result)[1].includes('人の点'));
  assert.equal(trialSummary(judge(run, all(3, 3))).at(-1), '勧め: 差なし。設計の席は今のまま（qwen）。');
});

void test('まとめは同じ入力なら1文字も変わらず、対応表が合わなければ断る', () => folder(async ({ out, read, run }) => {
  await run(fake(() => good));
  await trialCommand(['blind','--out',out]);
  const sheet = read('sheet.json');
  const file = join(out, 'sheet.json');
  await assert.rejects(trialCommand(['aggregate','--out',out,'--sheet',file]), /12 か所/);
  assert.ok(!existsSync(join(out, 'result.json')));
  for (const designs of Object.values(sheet.scores)) for (const scores of Object.values(designs)) for (const key of Object.keys(scores)) scores[key] = 4;
  writeFileSync(file, JSON.stringify(sheet));
  const args = ['aggregate','--out',out,'--sheet',file];
  const summary = await trialCommand(args);
  const before = readFileSync(join(out, 'result.json'), 'utf8');
  assert.equal(await trialCommand(args), summary);
  assert.equal(readFileSync(join(out, 'result.json'), 'utf8'), before);
  assert.match(summary, /qwen {2}: 設計できた 2・1 回で通った 2・断った 0・準備なし 0／必須の語 100%／仕事の種類が合う 2／人の点 4\.0/);
  const key = read('key.json');
  key.labels.first = { A:key.labels.first.B, B:key.labels.first.A };
  writeFileSync(join(out, 'key.json'), JSON.stringify(key));
  await assert.rejects(trialCommand(args), /合いません/);
}));

void test('リポジトリの中のフォルダには書かない', () => folder(async ({ directory }) => {
  const options = fake(() => good);
  const link = join(directory, 'link');
  symlinkSync(ROOT, link);
  for (const out of [ROOT, join(ROOT, 'eve-design-trial-out'), join(link, 'eve-design-trial-out')])
    for (const command of ['run','blind','aggregate'])
      await assert.rejects(trialCommand([command,'--out',out], options), /リポジトリの外のフォルダを指定してください。/);
  assert.equal(options.asked.length, 0);
  assert.ok(!existsSync(join(ROOT, 'eve-design-trial-out')));
  await assert.rejects(trialCommand(['run'], options), /--out/);
  await assert.rejects(trialCommand(['other','--out',directory], options), /使い方/);
}));
