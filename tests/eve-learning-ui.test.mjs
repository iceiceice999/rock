// 成果データの画面の節「専門家の学習に使ってよい」（components/noah-learning-consent.tsx。task 248）。
// 画面の台（tests/fixtures/noah/screen.mjs）で、ブラウザなしに動かす。確かめるのは、出る文・押せる物・送る要求。
import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { NOAH_LEARNING_MESSAGES } from '../lib/noah-i18n-learning.ts';
import { EVE_LEARNING_REASON_LABELS } from '../lib/eve-learning-contract.ts';
import { screen } from './fixtures/noah/screen.mjs';
import {
  EVE_LEARNING_NOTICE, EVE_LEARNING_NOTICE_VERSION, EVE_LEARNING_STEPS, EVE_LEARNING_PERIODS, EVE_LEARNING_THIRD_PARTY_LABEL, EVE_LEARNING_AGREE_LABEL,
} from '../lib/eve-learning-contract.ts';

const scope = 'owner-v1:' + 'a'.repeat(64);
const FILE = 'components/noah-learning-consent.tsx';
const base = (extra = {}) => ({
  ownerScope: scope, ready: true,
  notice: { version: EVE_LEARNING_NOTICE_VERSION, lines: [...EVE_LEARNING_NOTICE], thirdPartyLabel: EVE_LEARNING_THIRD_PARTY_LABEL, agreeLabel: EVE_LEARNING_AGREE_LABEL },
  steps: EVE_LEARNING_STEPS, periods: EVE_LEARNING_PERIODS, consents: [], records: [], ...extra,
});
const active = { id: 'c0ffee00-0000-4000-8000-000000000001', stepRefs: ['extract'], noticeVersion: EVE_LEARNING_NOTICE_VERSION, thirdPartyFree: true, startsAt: Date.UTC(2026, 11, 11), endsAt: Date.UTC(2027, 2, 11), revokedAt: null, createdAt: Date.UTC(2026, 11, 11), state: 'active' };
const label = (p, text) => p.find('label', text)[0];
const check = async (p, text, checked = true) => {
  const node = label(p, text); assert.ok(node, text);
  const input = p.nodes(node).find(n => n.type === 'input'); assert.ok(input, text);
  input.props.onChange({ target: { checked } }); p.render(); await p.flush();
};

void test('設定が閉（API が 404）: 節を何も出さず、書き込みもしない', async () => {
  const ui = screen({ fetch: async () => ({ status: 404, body: { error: '見つかりません。' } }) });
  const p = ui.mount(FILE); await p.flush();
  assert.equal(p.text(), '');
  assert.deepEqual(ui.calls.map(c => [c.method, c.url]), [['GET', '/api/noah/learning']]);
});

void test('表が無い（準備中）: 注意の文は見せ、同意の欄と押す所は出さない', async () => {
  const ui = screen({ fetch: async () => ({ body: base({ ready: false }) }) });
  const p = ui.mount(FILE); await p.flush();
  assert.match(p.text(), /専門家の学習に使ってよい/);
  assert.match(p.text(), /準備中です/);
  assert.equal(p.find('button', '同意する').length, 0);
  assert.equal(p.find('input').length, 0);
});

void test('同意: 工程・期間・確かめる欄・同意の欄が揃うまで押せない。送る要求は版と工程と期間だけ', async () => {
  let consents = [];
  const ui = screen({ fetch: async (request) => {
    if (request.method === 'POST') { consents = [{ ...active, stepRefs: request.body.stepRefs, id: request.body.id }]; return { body: base({ consent: consents[0] }) }; }
    return { body: base({ consents }) };
  } });
  const p = ui.mount(FILE); await p.flush();
  for (const line of EVE_LEARNING_NOTICE) assert.ok(p.text().includes(line), line);
  assert.match(p.text(), /まだ同意はありません/);
  const button = () => p.find('button', '専門家の学習に使う事に同意する')[0];
  assert.equal(button().props.disabled, true);
  await check(p, '分類（'); await check(p, '抽出（');
  assert.equal(button().props.disabled, true);
  const period = p.find('label', '6 か月')[0]; p.nodes(period).find(n => n.type === 'input').props.onChange({}); p.render(); await p.flush();
  assert.equal(button().props.disabled, true);
  // 同意の欄は、確かめる欄（thirdPartyFree）に印を付けるまで押せない。
  assert.equal(p.nodes(label(p, EVE_LEARNING_AGREE_LABEL)).find(n => n.type === 'input').props.disabled, true);
  await check(p, EVE_LEARNING_THIRD_PARTY_LABEL);
  assert.equal(button().props.disabled, true);
  await check(p, EVE_LEARNING_AGREE_LABEL);
  assert.equal(button().props.disabled, false);
  await p.click('専門家の学習に使う事に同意する');
  const write = ui.calls.find(c => c.method === 'POST');
  assert.equal(write.headers['X-Rock-Owner-Scope'], scope);
  assert.deepEqual(Object.keys(write.body).sort(), ['action', 'days', 'id', 'noticeVersion', 'stepRefs', 'thirdPartyFree']);
  assert.deepEqual({ ...write.body, id: undefined }, { action: 'consent', id: undefined, noticeVersion: 'eve-learning-notice/1', stepRefs: ['extract', 'classify'], days: 180, thirdPartyFree: true });
  assert.match(p.text(), /同意を保存しました/);
  assert.match(p.text(), /抽出の工程・分類の工程/);
  // 送った後は、選び直しになる。
  assert.equal(button().props.disabled, true);
});

void test('取り消し: 有効な同意だけに押す所があり、取り消すと次の束に入らない事を伝える', async () => {
  let revoked = false;
  const ui = screen({ fetch: async (request) => {
    if (request.method === 'POST') { assert.deepEqual(request.body, { action: 'revoke', id: active.id }); revoked = true; }
    const consents = [{ ...active, state: revoked ? 'revoked' : 'active', revokedAt: revoked ? 1 : null }, { ...active, id: 'c0ffee00-0000-4000-8000-000000000002', state: 'expired' }];
    return { body: base({ consents, ...(request.method === 'POST' ? { consent: consents[0] } : {}) }) };
  } });
  const p = ui.mount(FILE); await p.flush();
  assert.equal(p.find('button', 'この同意を取り消す').length, 1);
  assert.match(p.text(), /2026-12-11 〜 2027-03-11/);
  await p.click('この同意を取り消す');
  assert.match(p.text(), /同意を取り消しました。このあとに作る学習の束には、あなたの記録は入りません/);
  assert.equal(p.find('button', 'この同意を取り消す').length, 0);
  assert.match(p.text(), /取り消し済み/);
});

void test('自分の記録の結果: 通った記録と、通らなかった理由を全部見せる。無い時は、なぜ無いかを書く', async () => {
  const records = [
    { workId: '11111111-0000-4000-8000-000000000000', stepRef: 'extract', gateVersion: 'eve-learning-gate/1', eligible: true, reasons: [], decidedAt: 1 },
    { workId: '22222222-0000-4000-8000-000000000000', stepRef: 'classify', gateVersion: 'eve-learning-gate/1', eligible: false, reasons: [{ code: 'not-accepted', label: '検収に通っていません' }, { code: 'too-many-fixes', label: '手直しが 2 回以上あります' }], decidedAt: 1 },
  ];
  const ui = screen({ fetch: async () => ({ body: base({ records }) }) });
  const p = ui.mount(FILE); await p.flush();
  assert.match(p.text(), /11111111 · 抽出の工程 · 学習に入ります/);
  assert.match(p.text(), /22222222 · 分類の工程 · 学習に入りません: 検収に通っていません・手直しが 2 回以上あります/);
  const empty = screen({ fetch: async () => ({ body: base() }) }).mount(FILE); await empty.flush();
  assert.match(empty.text(), /判定に要る欄（手直しの回数や、氏名・連絡先などを消す検査の結果など）がまだ無い/);
});

void test('アカウントが変わった・読めない時は、前の人の同意を残さず、同意の欄も出さない', async () => {
  let mode = 'ok';
  const ui = screen({ fetch: async () => mode === 'ok' ? { body: base({ consents: [active] }) } : mode === 'other' ? { body: base({ ownerScope: 'owner-v1:' + 'b'.repeat(64) }) } : { status: 503, body: { error: '同意を確認できません。' } } });
  const p = ui.mount(FILE); await p.flush();
  assert.equal(p.find('button', 'この同意を取り消す').length, 1);
  mode = 'other';
  await p.click('この同意を取り消す');
  assert.equal(p.find('button', 'この同意を取り消す').length, 0);
  assert.equal(p.find('input').length, 0);
  assert.match(p.text(), /アカウントを確認できません|同意を確認できません/);
});

void test('英語の画面: 注意の文と欄が英語で出る', async () => {
  const ui = screen({ locale: 'en', fetch: async () => ({ body: base() }) });
  const p = ui.mount(FILE); await p.flush();
  assert.match(p.text(), /Allow use for specialist training/);
  assert.match(p.text(), /Your records cannot be removed on their own from adapters whose training has already finished/);
  assert.match(p.text(), /I have checked that my inputs contain no text that someone else holds the rights to/);
  assert.doesNotMatch(p.text(), /学習/);
});

void test('成果データの画面に節として入る（新しい見た目の部品は足さない）', () => {
  const saved = readFileSync(new URL('../components/noah-saved.tsx', import.meta.url), 'utf8');
  assert.match(saved, /<NoahResultData embedded learning=\{<NoahLearningConsent \/>\} \/>/);
  const data = readFileSync(new URL('../components/noah-result-data.tsx', import.meta.url), 'utf8');
  assert.match(data, /\{learning\}\n  <\/main>/);
  const component = readFileSync(new URL('../' + FILE, import.meta.url), 'utf8');
  assert.match(component, /import styles from '\.\/noah-result-data\.module\.css'/);
  // 画面は lib の値を直接読まない（型だけ）。文は API の返事から出す。
  assert.doesNotMatch(component, /^import (?!type )[^\n]*@\/lib\/eve-learning/m);
});

// 学習を許可した人への返し（計算枠・お金・物）は作らない（R-eve-own-llm-data-02。本人 2026-12-11「今はいらない」）。
// 同意の文・理由の文・翻訳・画面の部品・API の返事に、返しの約束が無い事を見張る（W-eve-own-llm-data-7）。
const REWARD_JA = /計算枠|もらえ|貰え|報酬|謝礼|特典|ポイント|還元|お礼|プレゼント|クレジット|割引|キャッシュバック/;
const REWARD_OTHER = /\b(?:rewards?|credits?|bonus(?:es)?|compensat\w*|paid|payout|earn\w*|cashback|discounts?|free compute|compute (?:quota|allowance))\b|奖励|报酬|积分|返现|优惠|보상|리워드|포인트|적립|할인|recompensa|crédito|bonificaci|descuento|مكافأ|تعويض|رصيد|خصم/i;

void test('同意の文・理由の文・翻訳に、返し（計算枠・もらえる・お金・物）の約束が無い', () => {
  const japanese = [...EVE_LEARNING_NOTICE, EVE_LEARNING_THIRD_PARTY_LABEL, EVE_LEARNING_AGREE_LABEL, ...Object.values(EVE_LEARNING_REASON_LABELS), ...Object.keys(NOAH_LEARNING_MESSAGES)];
  for (const line of japanese) assert.doesNotMatch(line, REWARD_JA, line);
  for (const [key, lines] of Object.entries(NOAH_LEARNING_MESSAGES)) for (const line of lines) assert.doesNotMatch(line, REWARD_OTHER, `${key}: ${line}`);
  const component = readFileSync(new URL('../' + FILE, import.meta.url), 'utf8');
  assert.doesNotMatch(component, REWARD_JA);
});

void test('同意の画面（同意の前・同意の後・英語）に、返しの約束が出ない', async () => {
  for (const [locale, body, pattern] of [['ja', base(), REWARD_JA], ['ja', base({ consents: [active] }), REWARD_JA], ['en', base(), REWARD_OTHER], ['en', base({ consents: [active] }), REWARD_OTHER]]) {
    const p = screen({ locale, fetch: async () => ({ body }) }).mount(FILE); await p.flush();
    assert.ok(p.text().length > 50);
    assert.doesNotMatch(p.text(), pattern);
  }
});

void test('API の返事（自分の同意の一覧）を作る所に、返しの欄が無い', () => {
  const api = readFileSync(new URL('../lib/eve-learning-api.ts', import.meta.url), 'utf8');
  assert.doesNotMatch(api, REWARD_JA);
  assert.doesNotMatch(api, /reward|credit|bonus|compensat|payout|quota|allowance/i);
});
