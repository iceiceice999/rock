// 作り直した設計の合格条件に、前の条件を残す式（lib/jev-trial.ts の jevTrialKeep・jevTrialWrite）。
// 記録 docs/precedents/rulings/eve-search-to-build.md の 8 章の 13（作り直しで、前の条件を落としたまま合格にしない）。
import test from 'node:test';
import assert from 'node:assert/strict';
import { evePersonalPlan } from '../lib/eve-personal-build.ts';
import { NOAH_MESSAGES } from '../lib/noah-i18n.ts';
import { JEV_TRIAL_ACCEPTANCE_MAX, jevTrialJoin, jevTrialKeep, jevTrialNeeds, jevTrialVerdict, jevTrialWrite } from '../lib/jev-trial.ts';

const sorted = needs => needs.map(need => JSON.stringify(need)).sort();

void test('決まった書き方の文は、同じ条件として読み戻せる', () => {
  for (const text of ['「担当者」と「期限」を含む。20行以内', '「合計」を含む。100文字以内。3行以上。5文字以上', 'includes "Owner" and "Deadline"; at most 20 lines', '『「重要」』を含む', '「10行以内」を含む。2行以内', '「ない」と「または」を含む']) {
    const needs = jevTrialNeeds(text);
    assert.ok(needs, text);
    assert.deepEqual(sorted(jevTrialNeeds(jevTrialWrite(needs))), sorted(needs), text);
  }
  assert.equal(jevTrialWrite([{ kind: 'maxLines', count: 3 }]), null, '「〇〇を含む」が無い条件は、書かない');
  assert.equal(jevTrialWrite([{ kind: 'include', word: '期限' }, { kind: 'refused' }]), null);
  assert.equal(jevTrialWrite([{ kind: 'include', word: '「』"“' }]), null, 'どの かぎ でも囲めない語');
});

void test('前の条件が全部残っている時・前の条件が無い時は、1 文字も変えない', () => {
  const before = jevTrialNeeds('「期限」を含む。10行以内');
  for (const text of ['「期限」を含む。10行以内', '10行以内で、「期限」と「担当者」を含む', '「担当者」と「期限」を含む。10行以内。5文字以上'])
    assert.equal(jevTrialKeep(text, before), text, text);
  assert.equal(jevTrialKeep('「一覧」を含む', []), '「一覧」を含む');
});

void test('作り直しで条件が落ちた時は、前の条件と新しい条件の両方が入った文になる', () => {
  const before = jevTrialNeeds('「期限」を含む。10行以内');
  for (const loose of ['「まとめ」を含む', '「期限」を含む', '「期限」を含む。99行以内', '「ません」を含む。20行以内']) {
    const kept = jevTrialKeep(loose, before), needs = jevTrialNeeds(kept);
    assert.ok(needs, loose);
    assert.deepEqual(sorted(needs), sorted(jevTrialJoin(before, jevTrialNeeds(loose))), loose);
    // 保存した文だけで判定しても（後から、サーバーの Jev が見る時）、前の条件で落ちる。
    assert.equal(jevTrialVerdict(kept, 'まとめません').verdict, 'fail', loose);
    assert.equal(jevTrialVerdict(kept, 'まとめ\n'.repeat(11) + '期限').verdict, 'fail', loose + '（行の数）');
  }
  assert.equal(jevTrialVerdict(jevTrialKeep('「まとめ」を含む', before), '期限のまとめ').verdict, 'pass');
});

void test('読めない新しい条件・書き表せない条件は、合格にならないまま', () => {
  const before = jevTrialNeeds('「期限」を含む');
  for (const text of ['10行以内', '何でもよい', '1文字以上']) {
    assert.equal(jevTrialKeep(text, before), text);
    assert.equal(jevTrialVerdict(jevTrialKeep(text, before), '期限').verdict, 'unknown', text);
  }
  const odd = [{ kind: 'include', word: '「』"“' }];
  assert.equal(jevTrialVerdict(jevTrialKeep('「一覧」を含む', odd), '一覧 「』"“').verdict, 'unknown');
});

void test('設計として保存できる合格条件の長さは、設計の決まり（evePersonalPlan）と同じ', () => {
  const plan = { name: 'n', summary: 's', input: 'i', outcome: 'o', steps: [{ role: 'r', output: 'o' }] };
  const line = length => '「' + 'あ'.repeat(length - 5) + '」を含む';
  assert.equal(line(JEV_TRIAL_ACCEPTANCE_MAX).length, JEV_TRIAL_ACCEPTANCE_MAX);
  assert.ok(evePersonalPlan({ ...plan, acceptance: line(JEV_TRIAL_ACCEPTANCE_MAX) }));
  assert.equal(evePersonalPlan({ ...plan, acceptance: line(JEV_TRIAL_ACCEPTANCE_MAX + 1) }), null);
  // 保存できる長さの条件どうしでも、合わせると超える事がある。
  assert.ok(jevTrialKeep(line(245), jevTrialNeeds('「' + 'い'.repeat(240) + '」を含む')).length > JEV_TRIAL_ACCEPTANCE_MAX);
  for (const text of ['前の合格条件と新しい合格条件を合わせると長すぎて、保存できません。', '上の条件を全部残し、足す条件を減らして、合格条件を ' + JEV_TRIAL_ACCEPTANCE_MAX + ' 文字以内で書いてください。', '「{word}」を含む', '{count} 文字以内', '{count} 文字以上', '{count} 行以内', '{count} 行以上'])
    assert.equal(NOAH_MESSAGES[text]?.length, 5, text);
});
