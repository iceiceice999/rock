// 任せ方の決め方の式（作業票 298・docs/services/noah-trust.md の「決め方」）。通信しない式だけを、全部の組み合わせで確かめる。
import test from 'node:test';
import assert from 'node:assert/strict';
import {
  NOAH_TRUST_CATEGORIES, NOAH_TRUST_CATEGORY_CODES, NOAH_TRUST_LEVELS, NOAH_TRUST_WAIT_MS, NOAH_TRUST_TELL_PUSHES_PER_DAY,
  noahTrustDecide, noahTrustLevelProblem, noahTrustCapProblem, noahTrustDisabledLevels, noahTrustClosedDecision, noahTrustDelegationOf,
  noahTrustStored, noahTrustChosen, noahTrustEased, noahTrustTarget, noahTrustItems, noahTrustNoticeText, noahTrustPushSource, noahTrustMoreSource, noahTrustRule,
} from '../lib/noah-trust.ts';

void test('種類の表は設計書 6.1 のとおり（符号・名前・既定・床）', () => {
  assert.deepEqual(NOAH_TRUST_CATEGORY_CODES, ['money_out', 'payout_account', 'identity', 'personal', 'signup', 'send', 'publish', 'work']);
  assert.deepEqual(NOAH_TRUST_CATEGORIES.map(r => [r.category, r.label, r.example, r.defaultLevel, r.floor, r.trustNeedsCap]), [
    ['money_out', 'お金を払う・送る', '購入・広告費・送金', 'ask', 'tell', true],
    ['payout_account', '受け取り口座を出す・変える', '報酬の受け取り口座の登録', 'tell', 'tell', false],
    ['identity', '身分証・本人確認の書類を出す', '身分証の画像の提出', 'tell', 'tell', false],
    ['personal', '名前・住所・電話・メールを出す', '会員登録の欄', 'trust', null, false],
    ['signup', '新しいサービスに登録する・規約に同意する', '仕事のサイトへの登録', 'tell', null, false],
    ['send', '応募・返信・納品を送る', '案件への応募', 'trust', null, false],
    ['publish', '人に見える所へ出す', '記事・投稿・出品', 'tell', null, false],
    ['work', '下ごしらえ', '調べる・下書き・加工', 'trust', null, false],
  ]);
  assert.equal(NOAH_TRUST_WAIT_MS, 24 * 3_600_000);
  assert.equal(NOAH_TRUST_TELL_PUSHES_PER_DAY, 20);
});

// 式とは別の書き方の、答えの表（いちばん厳しい物）。
const ORDER = ['trust', 'tell', 'ask', 'deny'];
function oracle({ category, level, capMinor, delegation, amountMinor }) {
  const rule = noahTrustRule(category);
  const found = [level ?? rule.defaultLevel];
  if (rule.floor) found.push(rule.floor);
  if (delegation === 'deny') found.push('deny');
  if (delegation === 'confirm') found.push('ask');
  if (category === 'money_out' && capMinor != null && (amountMinor == null || amountMinor > capMinor)) found.push('ask');
  if (category === 'money_out' && capMinor == null && level === 'trust') found.push('ask');
  return found.sort((a, b) => ORDER.indexOf(b) - ORDER.indexOf(a))[0];
}

void test('決め方: 種類 × 段 × 床 × 接続ごとの範囲 × 上限額 × 額の、全部の組み合わせ', () => {
  let cases = 0;
  for (const category of NOAH_TRUST_CATEGORY_CODES)
    for (const level of [null, ...NOAH_TRUST_LEVELS])
      for (const delegation of [null, 'allow', 'confirm', 'deny'])
        for (const capMinor of [null, 1000])
          for (const amountMinor of [null, 0, 999, 1000, 1001]) {
            const input = { category, level, capMinor, delegation, amountMinor };
            const got = noahTrustDecide(input);
            assert.equal(got, oracle(input), JSON.stringify(input));
            const rule = noahTrustRule(category);
            // 床より下へは決して下がらない。
            if (rule.floor) assert.ok(ORDER.indexOf(got) >= ORDER.indexOf(rule.floor), JSON.stringify(input));
            // 接続ごとの「任せない」は、種類の「任せる」より強い。
            if (delegation === 'deny') assert.equal(got, 'deny', JSON.stringify(input));
            if (delegation === 'confirm') assert.ok(ORDER.indexOf(got) >= ORDER.indexOf('ask'));
            // 上限額を超える支払いは、たずねずに進まない。
            if (category === 'money_out' && capMinor !== null && (amountMinor === null || amountMinor > capMinor)) assert.ok(['ask', 'deny'].includes(got));
            cases += 1;
          }
  assert.equal(cases, 8 * 4 * 4 * 2 * 5);
});

void test('決め方: 手で書いた代表の答え', () => {
  assert.equal(noahTrustDecide({ category: 'work' }), 'trust');
  assert.equal(noahTrustDecide({ category: 'work', delegation: 'deny' }), 'deny');
  assert.equal(noahTrustDecide({ category: 'work', delegation: 'confirm' }), 'ask');
  assert.equal(noahTrustDecide({ category: 'work', delegation: 'allow' }), 'trust');
  assert.equal(noahTrustDecide({ category: 'identity', level: 'trust' }), 'tell', '保存されていなくても床が効く');
  assert.equal(noahTrustDecide({ category: 'payout_account' }), 'tell');
  assert.equal(noahTrustDecide({ category: 'money_out' }), 'ask', '支払いだけは既定でたずねる');
  assert.deepEqual(NOAH_TRUST_CATEGORIES.filter(r => noahTrustDecide({ category: r.category }) === 'ask').map(r => r.category), ['money_out'], '既定は待たずに進める段（K7）');
  assert.equal(noahTrustDecide({ category: 'money_out', level: 'trust', capMinor: 5000, amountMinor: 5000 }), 'tell', '上限の中でも知らせは届く');
  assert.equal(noahTrustDecide({ category: 'money_out', level: 'trust', capMinor: 5000, amountMinor: 5001 }), 'ask');
  assert.equal(noahTrustDecide({ category: 'money_out', level: 'trust', capMinor: 5000 }), 'ask', '額が分からない時はたずねる');
  assert.equal(noahTrustDecide({ category: 'money_out', level: 'trust', capMinor: null, amountMinor: 1 }), 'ask', '上限の無い任せるは無い物と同じ');
  assert.equal(noahTrustDecide({ category: 'money_out', level: 'tell', capMinor: null, amountMinor: 99999 }), 'tell');
  assert.equal(noahTrustDecide({ category: 'signup', level: 'trust' }), 'trust');
  assert.equal(noahTrustDecide({ category: 'publish', level: 'bogus' }), 'tell', '知らない段は既定');
});

void test('保存してよい段: 全部の種類で 3 つとも選べる。money_out の任せるは上限額がある時だけ', () => {
  for (const category of NOAH_TRUST_CATEGORY_CODES)
    for (const level of NOAH_TRUST_LEVELS)
      for (const cap of [null, 100]) {
        const problem = noahTrustLevelProblem(category, level, cap);
        const moneyTrustNoCap = category === 'money_out' && level === 'trust' && cap === null;
        assert.equal(problem !== null, moneyTrustNoCap, `${category} ${level} ${cap}`);
        // 口座・身分証・支払いの「任せる」は、「知らせる」と「鳴らさない」の組。行を書かない段（trust）では、決して保存しない。
        const floored = ['money_out', 'payout_account', 'identity'].includes(category), stored = noahTrustStored(category, level);
        assert.deepEqual(stored, floored && level === 'trust' ? { level: 'tell', quiet: true } : { level, quiet: false });
        assert.equal(noahTrustChosen(stored), level, '開き直しても、選んだ段に戻る');
      }
  assert.equal(noahTrustCapProblem('money_out', 1), null);
  assert.equal(noahTrustCapProblem('money_out', null), null);
  assert.ok(noahTrustCapProblem('money_out', 0));
  assert.ok(noahTrustCapProblem('money_out', 1.5));
  assert.ok(noahTrustCapProblem('money_out', 10_000_001));
  assert.ok(noahTrustCapProblem('send', 100), 'ほかの種類は上限額を持てない');
  for (const category of NOAH_TRUST_CATEGORY_CODES) assert.deepEqual(noahTrustDisabledLevels(category), {}, category);
});

void test('守りを軽くしたか: 口座・身分証・支払いで、段が下がった時と、聞かずに進む額が増えた時だけ', () => {
  const at = (level, capMinor = null) => ({ level, capMinor });
  for (const category of NOAH_TRUST_CATEGORY_CODES)
    for (const [i, before] of NOAH_TRUST_LEVELS.entries())
      for (const [j, after] of NOAH_TRUST_LEVELS.entries())
        assert.equal(noahTrustEased(category, at(before), at(after)), ['money_out', 'payout_account', 'identity'].includes(category) && j > i, `${category} ${before} ${after}`);
  assert.equal(noahTrustEased('money_out', at('trust', 100), at('trust', 200)), true, '上限額を上げた');
  assert.equal(noahTrustEased('money_out', at('trust', 100), at('tell')), true, '上限額を外した');
  assert.equal(noahTrustEased('money_out', at('trust', 200), at('trust', 100)), false);
  assert.equal(noahTrustEased('money_out', at('ask', 100), at('ask', 200)), false, 'たずねるのままなら、軽くならない');
});

void test('閉じている時: work は trust、ほかは ask（screen-only）', () => {
  for (const category of NOAH_TRUST_CATEGORY_CODES)
    assert.deepEqual(noahTrustClosedDecision(category), category === 'work' ? { decision: 'trust' } : { decision: 'ask', via: 'screen-only' });
});

void test('接続ごとの任せる範囲の読み方は、lib/noah-profile-store.ts の authorizeRevision と同じ', () => {
  const d = 'a'.repeat(64), e = 'b'.repeat(64);
  const c = { target: 'svc', action: 'register', digest: d };
  const g = (mode, digest = d, target = 'svc', action = 'register') => ({ target, action, digest, mode });
  assert.equal(noahTrustDelegationOf({ paused: false, grants: [] }, c), null);
  assert.equal(noahTrustDelegationOf({ paused: true, grants: [] }, c), 'deny');
  assert.equal(noahTrustDelegationOf({ paused: false, grants: [g('allow')] }, c), 'allow');
  assert.equal(noahTrustDelegationOf({ paused: false, grants: [g('confirm')] }, c), 'confirm');
  assert.equal(noahTrustDelegationOf({ paused: false, grants: [g('allow', e)] }, c), 'confirm', '版が違う範囲は確認');
  assert.equal(noahTrustDelegationOf({ paused: false, grants: [g('allow'), g('deny', e)] }, c), 'deny', '任せないが 1 つでもあれば実行しない');
  assert.equal(noahTrustDelegationOf({ paused: false, grants: [g('deny', d, 'other')] }, c), null, '別の接続の範囲は見ない');
});

void test('値を入れない門: 送り先の名前と項目の種類', () => {
  assert.equal(noahTrustTarget('lancers.jp'), 'lancers.jp');
  assert.equal(noahTrustTarget('  クラウドワークス  '), 'クラウドワークス');
  for (const bad of ['taro@example.com', '1234567', '口座 1234567', '090-1234-5678', 'a'.repeat(81), '', 'x\ny', '<script>', 42, null])
    assert.equal(noahTrustTarget(bad), null, String(bad));
  assert.deepEqual(noahTrustItems(['name', 'email', 'name']), ['email', 'name']);
  assert.deepEqual(noahTrustItems(undefined), []);
  assert.equal(noahTrustItems(['山田太郎']), null);
  assert.equal(noahTrustItems('name'), null);
  assert.equal(noahTrustNoticeText('identity', 'lancers.jp'), '身分証・本人確認の書類を出す: lancers.jp');
  assert.equal(noahTrustPushSource('00000000-0000-4000-8000-000000000001'), 'noah-trust:00000000-0000-4000-8000-000000000001');
  assert.equal(noahTrustMoreSource('2026-12-14', 3), 'noah-trust:more:2026-12-14:3');
});
