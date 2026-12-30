// 委任状の範囲と期限の画面（W-noah-job-fetch-16）。手本は tests/noah-hands-ui.test.mjs。
// 確かめる事: scope が届いた時だけ、仕事の種類と金額の上限が出る。同意の body。期限を延ばすボタン。切れた委任状。範囲を選び直す。
import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { screen } from './fixtures/noah/screen.mjs';
import * as intent from '../lib/owner-intent.ts';
import { NOAH_MANDATE_TEXT, NOAH_MANDATE_TEXT_VERSION } from '../lib/noah-hands.ts';

/** 文字と数を、小さい順に並べる。 */
const order = (a, b) => (a < b ? -1 : a > b ? 1 : 0);

const owner = await intent.ownerScopeFor('hand-terms-ui');
const agentId = 'b535ad77-8070-4019-9ed6-ba9ba224cd03';
const NOW = Date.UTC(2026, 11, 14, 3), DAY = 86_400_000;
const scope = (patch = {}) => ({ workKinds: [{ id: 'sheet-automation', label: '表計算の自動化' }, { id: 'csv-cleanup', label: 'CSVの整形・検査' }], priceCapYenDefault: 100_000, priceCapYenMax: 10_000_000, noticeDays: [30, 7], firstDays: 7, firstPerDay: 1, widen: false, ...patch });
const view = (patch = {}) => ({
  open: true, ownerScope: owner,
  ledger: [{ name: 'earn.sources.read', kind: 'read', status: 'ready', label: '公開の募集を読む', summary: '' }, { name: 'earn.proposal.send', kind: 'send', status: 'ready', label: '応募を送る', summary: '' }],
  agentHands: ['earn.sources.read', 'earn.proposal.send'], destinations: [{ id: 'coconala-requests', level: 'none', label: 'ココナラの公開の募集' }],
  mandate: { text: NOAH_MANDATE_TEXT, textVersion: NOAH_MANDATE_TEXT_VERSION, ackText: '' },
  limits: { sendsPerDayDefault: 10, sendsPerDayMax: 30, signupsPerMonthDefault: 5, signupsPerMonthMax: 10, monthsDefault: 12, monthsMax: 12 },
  scope: scope(), mandates: [], calls: [], ...patch,
});
const live = (patch = {}) => ({ id: 'm1', agentId, hands: ['earn.sources.read'], level: 'contact', destinations: ['coconala-requests'], future: 'auto', sendsPerDay: 10, signupsPerMonth: 5, mode: 'auto', expiresAt: NOW + 400 * DAY, revokedAt: null, workKinds: ['csv-cleanup'], priceCapYen: 8000, renewable: false, ...patch });
const button = (page, name) => page.find('button').find((node) => page.text(node) === name);

void test('同意の欄: scope が届いた時だけ、仕事の種類と 1 件の金額の上限が出る。初めは全部の種類と、届いた初めの値。body に 2 つが入る', async () => {
  let state = view();
  const ui = screen({ now: NOW, fetch({ method, body }) { if (method === 'POST' && body.action === 'mandate.agree') state = view({ mandates: [live({ workKinds: body.workKinds, priceCapYen: body.priceCapYen })] }); return { body: state }; } });
  const page = ui.mount('components/noah-hands.tsx', { personalAgentId: agentId });
  await page.tick(0);
  assert.match(page.text(), /任せる仕事の種類/);
  assert.match(page.text(), /表計算の自動化/);
  assert.match(page.text(), /1 件の金額の上限（円）/);
  assert.match(page.text(), /応募は、1 つの売り場で、始めの 7 日は 24 時間に 1 件までです。/);
  assert.equal(page.find('fieldset').filter((node) => 'data-hands-kinds' in node.props).length, 1);
  // 印の並び: 任せる手 2 つ・後から足した相手・期限なし・仕事の種類 2 つ・同意。
  const checks = () => page.find('input').filter((node) => node.props.type === 'checkbox');
  assert.equal(checks().length, 7);
  const boxes = () => checks().slice(4, 6);
  assert.deepEqual(boxes().map((node) => node.props.checked), [true, true]);
  const cap = () => page.find('input').find((node) => 'data-hands-cap' in node.props);
  assert.equal(cap().props.value, 100_000);
  const agree = () => page.find('input').filter((node) => node.props.type === 'checkbox').at(-1);
  // 種類を 1 つも選ばない間・金額が範囲の外の間は、押せない。
  agree().props.onChange({ target: { checked: true } }); page.render();
  assert.equal(button(page, '同意する').props.disabled, false);
  for (const index of [0, 1]) { boxes()[index].props.onChange({ target: { checked: false } }); page.render(); }
  assert.deepEqual(boxes().map((node) => node.props.checked), [false, false]);
  agree().props.onChange({ target: { checked: true } }); page.render();
  assert.equal(button(page, '同意する').props.disabled, true);
  boxes()[1].props.onChange({ target: { checked: true } }); page.render();
  for (const bad of [0, 10_000_001, 1.5]) {
    cap().props.onChange({ target: { value: String(bad) } }); page.render();
    agree().props.onChange({ target: { checked: true } }); page.render();
    assert.equal(button(page, '同意する').props.disabled, true, String(bad));
  }
  cap().props.onChange({ target: { value: '8000' } }); page.render();
  // 範囲を変えたら、同意の印は外れる（読み直してから押す）。
  assert.equal(button(page, '同意する').props.disabled, true);
  agree().props.onChange({ target: { checked: true } }); page.render();
  await page.submit(page.find('form')[0]);
  const post = ui.calls.find((call) => call.method === 'POST');
  assert.deepEqual(post.body, {
    action: 'mandate.agree', agentId, hands: ['earn.sources.read', 'earn.proposal.send'], level: 'contact', destinations: ['coconala-requests'], future: 'auto',
    sendsPerDay: 10, signupsPerMonth: 5, months: 12, permanent: false, mode: 'auto', acks: [], textVersion: NOAH_MANDATE_TEXT_VERSION, workKinds: ['csv-cleanup'], priceCapYen: 8000,
  });
  await page.tick(0);
  assert.match(page.text(), /仕事の種類: CSVの整形・検査。1 件 8,000 円まで。/);
  assert.equal(button(page, '期限を延ばす'), undefined);
});

void test('scope が届かない時（範囲の表が無い時）: 欄は前と同じ。種類と金額の欄も、延ばすボタンも出ない', async () => {
  const { scope: _scope, ...old } = view({ mandates: [] });
  const page = screen({ now: NOW, fetch: () => ({ body: old }) }).mount('components/noah-hands.tsx', { personalAgentId: agentId });
  await page.tick(0);
  assert.doesNotMatch(page.text(), /任せる仕事の種類|1 件の金額の上限|期限を延ばす|範囲を選び直す/);
  assert.equal(page.find('fieldset').some((node) => 'data-hands-kinds' in node.props), false);
});

void test('期限が近い時: 「期限を延ばす」を 1 回押すと、その委任状の ID で mandate.extend を送る。延びた後は、ボタンが消える', async () => {
  let state = view({ mandates: [live({ renewable: true, expiresAt: NOW + 20 * DAY })] });
  const ui = screen({ now: NOW, fetch({ method, body }) {
    if (method === 'POST') { assert.deepEqual(body, { action: 'mandate.extend', agentId, mandateId: 'm1' }); state = view({ mandates: [live({ id: 'm2', expiresAt: NOW + 385 * DAY }), live({ revokedAt: NOW })] }); }
    return { body: state };
  } });
  const page = ui.mount('components/noah-hands.tsx', { personalAgentId: agentId });
  await page.tick(0);
  assert.match(page.text(), /委任状の期限が近づいています。続ける時は、委任状の「期限を延ばす」を 1 回押してください。/);
  button(page, '期限を延ばす').props.onClick();
  await page.tick(0);
  assert.equal(ui.calls.filter((call) => call.method === 'POST').length, 1);
  assert.equal(button(page, '期限を延ばす'), undefined);
  assert.doesNotMatch(page.text(), /期限が近づいています/);
  assert.ok(button(page, '委任状を止める'));
});

void test('期限が切れた時: 止まった事と「期限を延ばす」が出る。同意の欄も出る（出し直しもできる）', async () => {
  const lapsed = live({ renewable: true, expiresAt: NOW - DAY });
  const ui = screen({ now: NOW, fetch: ({ method }) => (method === 'POST' ? { body: view({ mandates: [live({ id: 'm2' }), { ...lapsed, revokedAt: NOW }] }) } : { body: view({ mandates: [lapsed] }) }) });
  const page = ui.mount('components/noah-hands.tsx', { personalAgentId: agentId });
  await page.tick(0);
  assert.match(page.text(), /委任状の期限が切れたので、手を止めました。/);
  assert.ok(button(page, '同意する'));
  button(page, '期限を延ばす').props.onClick();
  await page.tick(0);
  assert.deepEqual(ui.calls.find((call) => call.method === 'POST').body, { action: 'mandate.extend', agentId, mandateId: 'm1' });
  assert.doesNotMatch(page.text(), /期限が切れた/);
  // 範囲の行が無い委任状（renewable が無い）と、本人が止めた委任状には、延ばすボタンを出さない。
  for (const mandate of [{ ...lapsed, renewable: undefined }, { ...lapsed, revokedAt: NOW - 1 }]) {
    const other = screen({ now: NOW, fetch: () => ({ body: view({ mandates: [mandate] }) }) }).mount('components/noah-hands.tsx', { personalAgentId: agentId });
    await other.tick(0);
    assert.equal(button(other, '期限を延ばす'), undefined);
  }
});

void test('出し直しが要る時: 期限の内でも、同意の欄が出る。「期限を延ばす」は出さない。止めるボタンは残る。同意すると元の表示に戻る', async () => {
  // 期限の内（近い時も、遠い時も）。
  for (const expiresAt of [NOW + 20 * DAY, NOW + 400 * DAY]) {
    let state = view({ mandates: [live({ reagree: true, expiresAt })] });
    const ui = screen({ now: NOW, fetch({ method, body }) {
      if (method === 'POST') state = view({ mandates: body.action === 'mandate.agree' ? [live({ id: 'm2' }), live({ revokedAt: NOW })] : [live({ revokedAt: NOW })] });
      return { body: state };
    } });
    const page = ui.mount('components/noah-hands.tsx', { personalAgentId: agentId });
    await page.tick(0);
    assert.match(page.text(), /この委任状は、出し直しが要ります。委任状を読み直して、もう一度同意してください。/);
    assert.doesNotMatch(page.text(), /期限を延ばす/);
    assert.equal(button(page, 'やめる'), undefined);
    assert.ok(button(page, '委任状を止める'));
    page.find('input').filter((node) => node.props.type === 'checkbox').at(-1).props.onChange({ target: { checked: true } }); page.render();
    await page.submit(page.find('form')[0]); await page.tick(0);
    assert.equal(ui.calls.find((call) => call.method === 'POST').body.action, 'mandate.agree');
    assert.doesNotMatch(page.text(), /出し直しが要ります/);
    assert.equal(page.find('form').length, 0);
  }
  // 期限が切れた後: 延ばすボタンは出さず、出し直しの案内と同意の欄だけ。
  const late = screen({ now: NOW, fetch: () => ({ body: view({ mandates: [live({ reagree: true, expiresAt: NOW - DAY })] }) }) }).mount('components/noah-hands.tsx', { personalAgentId: agentId });
  await late.tick(0);
  assert.match(late.text(), /出し直しが要ります/);
  assert.doesNotMatch(late.text(), /期限を延ばす/);
  assert.ok(button(late, '同意する'));
  // 止めた委任状には、案内を出さない。
  const stopped = screen({ now: NOW, fetch: () => ({ body: view({ mandates: [live({ reagree: true, revokedAt: NOW - 1 })] }) }) }).mount('components/noah-hands.tsx', { personalAgentId: agentId });
  await stopped.tick(0);
  assert.doesNotMatch(stopped.text(), /出し直しが要ります/);
  // 仕事の種類の名前は、辞書を通す（同意の欄と、委任状の表示の 2 か所）。
  for (const mandates of [[], [live()]]) {
    const english = screen({ now: NOW, locale: 'en', fetch: () => ({ body: view({ mandates }) }) }).mount('components/noah-hands.tsx', { personalAgentId: agentId });
    await english.tick(0);
    assert.match(english.text(), /CSV cleanup and checks/);
    assert.doesNotMatch(english.text(), /CSVの整形・検査|表計算の自動化/);
  }
});

void test('出し直しの同意の欄は、前の範囲から始まる（種類・金額・手・数・段・進め方）。今は無い手と種類は入れない。書きかけた欄は、読み直しで戻らない', async () => {
  const previous = { hands: ['earn.proposal.send', 'old.hand'], level: 'none', sendsPerDay: 3, signupsPerMonth: 2, mode: 'confirm', future: 'ask', workKinds: ['csv-cleanup', 'old-kind'], priceCapYen: 5000, reagree: true };
  const proposals = [{ callId: 'c1', venue: 'ココナラ', url: 'https://coconala.com/requests/100', message: '文', price: 5000, due: '2026-12-20', expiresAt: NOW + DAY }];
  // 期限の内でも、切れた後でも、同じ。
  for (const expiresAt of [NOW + 200 * DAY, NOW - DAY]) {
    const ui = screen({ now: NOW, fetch: () => ({ body: view({ device: null, proposals, mandates: [live({ ...previous, expiresAt })] }) }) });
    const page = ui.mount('components/noah-hands.tsx', { personalAgentId: agentId });
    await page.tick(0);
    const checks = () => page.find('input').filter((node) => node.props.type === 'checkbox');
    const cap = () => page.find('input').find((node) => 'data-hands-cap' in node.props);
    // 印の並び: 任せる手 2 つ・後から足した相手・期限なし・仕事の種類 2 つ・同意。同意の印は、入っていない。
    assert.deepEqual(checks().map((node) => node.props.checked), [false, true, false, false, false, true, false]);
    assert.equal(cap().props.value, 5000);
    // 金額を書き変えた後に、ほかの操作（送らない）で返事を読み直しても、書いた値のまま。
    cap().props.onChange({ target: { value: '7000' } }); page.render();
    button(page, '送らない').props.onClick(); await page.tick(0);
    assert.equal(cap().props.value, 7000);
    checks().at(-1).props.onChange({ target: { checked: true } }); page.render();
    await page.submit(page.find('form')[0]);
    assert.deepEqual(ui.calls.filter((call) => call.method === 'POST').at(-1).body, {
      action: 'mandate.agree', agentId, hands: ['earn.proposal.send'], level: 'none', destinations: ['coconala-requests'], future: 'ask',
      sendsPerDay: 3, signupsPerMonth: 2, months: 12, permanent: false, mode: 'confirm', acks: [], textVersion: NOAH_MANDATE_TEXT_VERSION, workKinds: ['csv-cleanup'], priceCapYen: 7000,
    });
  }
  // 範囲の行が無い委任状は、前の種類と金額が無いので、届いた初めの値から。止めた委任状・別の Agent の委任状からは始めない。
  for (const mandate of [{ ...previous, hands: ['earn.sources.read'], workKinds: undefined, priceCapYen: undefined }, { ...previous, revokedAt: NOW - 1 }, { ...previous, agentId: 'another' }]) {
    const page = screen({ now: NOW, fetch: () => ({ body: view({ mandates: [live(mandate)] }) }) }).mount('components/noah-hands.tsx', { personalAgentId: agentId });
    await page.tick(0);
    assert.equal(page.find('input').find((node) => 'data-hands-cap' in node.props).props.value, 100_000);
    assert.deepEqual(page.find('input').filter((node) => node.props.type === 'checkbox').slice(4, 6).map((node) => node.props.checked), [true, true]);
  }
});

void test('範囲の外が続いた時: 案を 1 つ出す。「範囲を選び直す」を押すと、同意の欄が出て、同意すると元に戻る', async () => {
  let state = view({ scope: scope({ widen: true }), mandates: [live()] });
  const ui = screen({ now: NOW, fetch({ method, body }) { if (method === 'POST') { assert.equal(body.action, 'mandate.agree'); state = view({ mandates: [live({ id: 'm2', workKinds: body.workKinds, priceCapYen: body.priceCapYen })] }); } return { body: state }; } });
  const page = ui.mount('components/noah-hands.tsx', { personalAgentId: agentId });
  await page.tick(0);
  assert.match(page.text(), /範囲の外の仕事が続きました。範囲を広げる時は、範囲を選び直してください。/);
  assert.equal(button(page, '同意する'), undefined);
  button(page, '範囲を選び直す').props.onClick(); page.render();
  assert.ok(button(page, '同意する'));
  // 欄は、今の委任状の中身から始まる（種類は CSV だけ・金額は 8,000 円）。やめると、元の表示に戻る。
  const checks = () => page.find('input').filter((node) => node.props.type === 'checkbox');
  assert.deepEqual(checks().slice(4, 6).map((node) => node.props.checked), [false, true]);
  assert.equal(page.find('input').find((node) => 'data-hands-cap' in node.props).props.value, 8000);
  button(page, 'やめる').props.onClick(); page.render();
  assert.equal(button(page, '同意する'), undefined);
  assert.equal(ui.calls.filter((call) => call.method === 'POST').length, 0);
  button(page, '範囲を選び直す').props.onClick(); page.render();
  // 種類を 1 つ足して、金額の上限を上げる。
  const [sheet] = checks().slice(4, 6);
  sheet.props.onChange({ target: { checked: true } }); page.render();
  page.find('input').find((node) => 'data-hands-cap' in node.props).props.onChange({ target: { value: '100000' } }); page.render();
  page.find('input').filter((node) => node.props.type === 'checkbox').at(-1).props.onChange({ target: { checked: true } }); page.render();
  await page.submit(page.find('form')[0]); await page.tick(0);
  assert.equal(button(page, '同意する'), undefined);
  assert.doesNotMatch(page.text(), /範囲の外の仕事が続きました/);
  assert.equal(ui.calls.find(call => call.method === 'POST').body.permanent, false);
  assert.deepEqual([state.mandates[0].workKinds.toSorted(order), state.mandates[0].priceCapYen], [['csv-cleanup', 'sheet-automation'], 100_000]);
  assert.match(page.text(), /1 件 100,000 円まで。/);
});

void test('押す所: 足したボタンは、今ある並び（actions）の中に置く。新しいページは足さない', () => {
  const source = readFileSync(new URL('../components/noah-hands.tsx', import.meta.url), 'utf8');
  for (const name of ['期限を延ばす', '範囲を選び直す']) {
    const at = source.indexOf(`{t('${name}')}</button>`);
    assert.ok(at > 0, name);
    assert.ok(source.lastIndexOf('className={styles.actions}', at) > source.lastIndexOf('</div>', at), `${name}: actions の中に無い`);
  }
  // 押す所の高さは、今ある決まり（ボタン・印・入力の欄は 44px 以上）をそのまま使う。新しい決まりは足していない。
  const css = readFileSync(new URL('../components/noah-standing.module.css', import.meta.url), 'utf8');
  assert.match(css, /\.panel button\{[^}]*min-height:44px/);
  assert.match(css, /\.panel \.check\{[^}]*min-height:44px/);
  assert.match(css, /\.panel input:not\(\[type='checkbox'\]\)[^{]*\{[^}]*min-height:44px/);
  assert.match(css, /\.actions\{[^}]*flex-wrap:wrap/);
});
