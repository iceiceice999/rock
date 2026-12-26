// 試験に通っていない Agent の頁の「もう一度試す」（W-eve-search-to-build-12。components/eve-trial-retry.tsx）。
// 記録 docs/precedents/rulings/eve-search-to-build.md の 8 章の 4・14 を、画面の側で確かめる。
import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { screen } from './fixtures/noah/screen.mjs';
import * as cloud from '../lib/noah-cloud-contract.ts';
import * as intent from '../lib/owner-intent.ts';
import * as engineering from '../lib/noah-engineering.ts';
import { NOAH_MESSAGES } from '../lib/noah-i18n.ts';
import { eveOneTapCloudReason, eveOneTapTrialInput } from '../lib/eve-one-tap.ts';
import { EVE_MAKE_RUN_KEY } from '../lib/eve-make-run.ts';
import { EVE_RETRIAL_AGAIN, EVE_RETRIAL_NOT_ONE_TAP, EVE_RETRIAL_NO_JOB, EVE_RETRIAL_STOPPED } from '../lib/eve-trial-retry.ts';
import { EVE_RETRIAL_PATH } from '../lib/eve-trial-retry-run.ts';

const owner = await intent.ownerScopeFor('eve-trial-retry-ui');
const id = 'b535ad77-8070-4019-9ed6-ba9ba224cd03', JOB = '00000000-0000-4000-8000-000000000777';
const none = { default: () => null };

function setup({ open = true, trial = 'untested', asks = [{ state: 'start', jobId: JOB }, { state: 'passed' }], result = '期限: 1月10日', locale, hold = {}, startReply, localStorage, lost, fromType = false } = {}) {
  const agent = { id, ...(fromType ? { typeExamplePassed: true, typeTrialOpen: true } : {}), name: '期限一覧', summary: '請求書の期限をまとめる', input: '請求書の文。例：A社 1月10日、B社 1月20日', outcome: '期限の一覧', acceptance: '「期限」を含む。10行以内', ...(trial ? { trial } : {}) };
  const next = list => (list.length > 1 ? list.shift() : list[0]);
  const ui = screen({ locale, localStorage, modules: { '@/lib/noah-cloud-contract': cloud, '@/lib/owner-intent': intent, '@/lib/noah-engineering': engineering, './noah-ready-detail': none,
    './noah-app-icon': none, './noah-art-motion': { NoahPinMotion: () => null }, './noah-appearance': { useNoahAppearance: () => 'dark' }, './noah-adult': { NoahAdultGate: () => null, useNoahAdultAllowed: () => false },
    './noah-agent-feedback': none, './noah-character-line': none, './noah-detail-pending': none,
    '@/components/eve-one-tap': { useEveOneTap: () => ({ open, extensionId: null }) },
  }, fetch({ method, url, body }) {
    if (url === EVE_RETRIAL_PATH) {
      const reply = next(asks);
      if (reply.state === 'passed') agent.trial = 'passed';
      return reply.status ? reply : { body: { ownerScope: owner, ...reply } };
    }
    if (url.startsWith('/api/noah/personal-agents')) return { body: { ownerScope: owner, agent: { ...agent } } };
    if (body?.action === 'connect') return { body: { ownerScope: owner, connection: { id: 'connection', state: 'connected' } } };
    if (body?.action === 'start') return startReply ?? { body: { ownerScope: owner, job: { id: body.jobId, state: 'running' } } };
    if (lost && new URL(url, 'https://noah.test').searchParams.get('jobId')) return { status: 404, body: { error: 'not_found' } };
    if (method === 'GET' && new URL(url, 'https://noah.test').searchParams.get('jobId')) return { body: { ownerScope: owner, job: hold.on ? { id: JOB, state: 'running' } : { id: JOB, state: 'returned', result: { text: result } } } };
    if (method === 'GET') return { body: { ownerScope: owner, connection: { id: 'connection', state: 'connected' }, jobs: [] } };
    throw Error('想定しない通信 ' + method + ' ' + url);
  } });
  const page = ui.mount('components/noah-personal-agents.tsx', { id });
  const posts = path => ui.calls.filter(c => c.method === 'POST' && c.url === path);
  return { ui, page, agent, asksMade: () => posts(EVE_RETRIAL_PATH), starts: () => posts('/api/noah/cloud-agents').filter(c => c.body.action === 'start'),
    retry: () => page.nodes().find(n => n.props['data-eve-trial-retry'])?.props['data-eve-trial-retry'],
    marked: () => page.nodes().some(n => n.props['data-eve-trial'] === 'untested'),
    button: () => page.find('button', 'もう一度試す')[0] };
}

void test('受入 14: 試験に通っていない Agent の頁に「もう一度試す」が 1 つ出る。押すと 1 回試し、通ったら「使える」に替わる', async () => {
  const s = setup(); await s.page.flush();
  assert.equal(s.marked(), true); assert.equal(s.page.find('button', 'もう一度試す').length, 1);
  assert.equal(s.asksMade().length, 0, '開いただけでは、何も送らない');
  await s.page.click('もう一度試す'); await s.page.flush();
  assert.equal(s.retry(), 'busy'); assert.match(s.page.text(), /試しています。このまま待つだけです。/u);
  assert.equal(s.button().props.disabled, true);
  await s.page.tick(1500); await s.page.flush();
  assert.equal(s.starts().length, 1);
  assert.deepEqual([s.starts()[0].body.jobId, s.starts()[0].body.personalAgentId, s.starts()[0].body.prompt], [JOB, id, 'A社 1月10日、B社 1月20日'], 'サーバーが決めた番号で、作った Agent そのものを、設計案の入力例で試す');
  assert.deepEqual(s.asksMade().map(c => c.body), [{ id, confirm: true }, { id, jobId: JOB, confirm: true }]);
  assert.equal(s.marked(), false, '印は、サーバーから読み直した物');
  assert.equal(s.page.find('button', 'もう一度試す').length, 0);
  assert.equal(s.page.find('a').filter(n => n.props.href === '#noah-personal-use' && s.page.text(n) === '使う').length >= 1, true);
});

void test('2 回押しても、この画面から始めるのは 1 回', async () => {
  const s = setup({ hold: { on: true } }); await s.page.flush();
  // 描き直す前に、同じ押す所が 2 回・3 回と呼ばれた時（速い 2 度押し）。
  const button = s.button();
  button.props.onClick(); button.props.onClick(); button.props.onClick();
  s.page.render(); await s.page.flush();
  assert.equal(s.button().props.disabled, true, '試している間は、押せない');
  assert.equal(s.asksMade().length, 1); assert.equal(s.starts().length, 1);
});

void test('受入 14: 落ちた時は「使える」に替わらない。足りない所を出し、もう一度押せる', async () => {
  const s = setup({ asks: [{ state: 'start', jobId: JOB }, { state: 'failed', jobId: JOB, missing: [{ kind: 'include', word: '期限' }, { kind: 'refused' }] }], result: 'まとめました' });
  await s.page.flush(); await s.page.click('もう一度試す'); await s.page.flush(); await s.page.tick(1500); await s.page.flush();
  assert.equal(s.retry(), 'failed'); assert.equal(s.marked(), true);
  assert.match(s.page.text(), /試した結果が、合格条件に届きませんでした。/u); assert.match(s.page.text(), /「期限」が入っていません/u);
  assert.match(s.page.text(), /短い断りの文は、今は機械で見分けられないので、通りません。/u);
  assert.equal(s.button().props.disabled, false);
  assert.equal(s.page.find('a').filter(n => s.page.text(n) === '試しに使う').length >= 1, true);
});

void test('受入 4: クラウドが止まっている時は、印を変えず、理由を出す', async () => {
  // 始める所で断られ、仕事の記録に理由が残った時。
  const full = setup({ asks: [{ state: 'start', jobId: JOB }, { state: 'stopped', jobId: JOB, error: '今日のあなたの無料のクラウドの枠を使い切りました。' }], startReply: { status: 429, body: { error: 'クラウドの利用枠が埋まっています。' } } });
  await full.page.flush(); await full.page.click('もう一度試す'); await full.page.flush();
  assert.equal(full.retry(), 'stopped'); assert.equal(full.marked(), true);
  assert.match(full.page.text(), /今日のあなたの無料のクラウドの枠を使い切りました。/u);
  // 口そのものが落ちた時。
  const down = setup({ asks: [{ status: 503, body: { error: '試した結果を確かめられませんでした。もう一度試してください。' } }] });
  await down.page.flush(); await down.page.click('もう一度試す'); await down.page.flush();
  assert.equal(down.marked(), true); assert.equal(down.starts().length, 0);
  assert.match(down.page.text(), /試した結果を確かめられませんでした。もう一度試してください。/u);
  assert.equal(down.button().props.disabled, false);
});

void test('機械で確かめられない合格条件の時は、試さずに、そう伝える。押す所は出さない', async () => {
  const s = setup({ asks: [{ state: 'unreadable' }] });
  await s.page.flush(); await s.page.click('もう一度試す'); await s.page.flush();
  assert.equal(s.retry(), 'unreadable'); assert.equal(s.starts().length, 0); assert.equal(s.marked(), true);
  assert.match(s.page.text(), /合格条件を、機械で確かめられませんでした。/u);
  assert.equal(s.page.find('button', 'もう一度試す').length, 0);
});

void test('長くかかる時は「まだ試しています」と出す。もう一度押しても、同じ番号を読むだけ', async () => {
  const s = setup({ hold: { on: true }, asks: [{ state: 'start', jobId: JOB }, { state: 'running', jobId: JOB }] });
  await s.page.flush(); await s.page.click('もう一度試す'); await s.page.flush();
  for (let n = 0; n < 90; n++) { await s.page.tick(1500); await s.page.flush(); }
  assert.equal(s.retry(), 'running'); assert.match(s.page.text(), /まだ試しています。少し待ってから、もう一度押してください。/u);
  await s.page.click('もう一度試す'); await s.page.flush();
  assert.equal(s.starts().length, 1, '新しく試さない');
});

void test('通った時は、同じ Agent の番の控えを、この端末から消す。ほかの Agent の控え・落ちた時の控えは残す', async () => {
  for (const [agentId, last, left] of [[id, 'passed', false], [JOB, 'passed', true], [id, 'failed', true]]) {
    const run = { v: 1, owner, chat: JOB, startedAt: 1, done: 3, state: 'stopped', remakes: 0, next: 'remake', designId: JOB, agentId, needs: [] };
    const map = new Map([[EVE_MAKE_RUN_KEY, JSON.stringify(run)]]);
    const s = setup({ asks: [{ state: 'start', jobId: JOB }, { state: last, jobId: JOB }], localStorage: { getItem: key => map.get(key) ?? null, setItem: (key, value) => { map.set(key, value); }, removeItem: key => { map.delete(key); } } });
    await s.page.flush(); await s.page.click('もう一度試す'); await s.page.flush(); await s.page.tick(1500); await s.page.flush();
    assert.equal(map.has(EVE_MAKE_RUN_KEY), left, agentId + last);
  }
});

void test('クラウドにまだ届いていない回を見て、英語の符号（not_found）が返っても、画面には出さない（6 つの言葉）', async () => {
  for (const locale of [undefined, 'en']) {
    const s = setup({ locale, asks: [{ state: 'running', jobId: JOB }], lost: true }); await s.page.flush();
    await s.page.press(s.page.find('button').find(n => /もう一度試す|Test again/u.test(s.page.text(n)))); await s.page.flush();
    assert.doesNotMatch(s.page.text(), /not_found/u); assert.match(s.page.text(), locale ? /The cloud could not run the test/u : /クラウドで試せませんでした/u);
  }
  for (const code of ['not_found', 'method_not_allowed', '', undefined]) assert.equal(eveOneTapCloudReason(code), EVE_RETRIAL_STOPPED);
  assert.equal(eveOneTapCloudReason('今日の枠を使い切りました。'), '今日の枠を使い切りました。');
});

void test('英語の文の理由（通信が切れた時など）は、そのまま画面に出さない。「通信できませんでした」に替える（6 つの言葉）', () => {
  const offline = '通信できませんでした。もう一度試してください。';
  for (const reason of ['Failed to fetch', 'Load failed', 'NetworkError when attempting to fetch resource.', 'Unexpected token \'<\', "<!DOCTYPE "... is not valid JSON', 'The user’s request was aborted.']) assert.equal(eveOneTapCloudReason(reason), offline, reason);
  // Noah の理由の文は、英語の語や数が混ざっていても、そのまま出す。
  for (const reason of ['Agent を作れませんでした。', 'クラウドの枠（12 回）を使い切りました。', '試す Agent を確認してください。']) assert.equal(eveOneTapCloudReason(reason), reason);
  assert.equal(NOAH_MESSAGES[offline]?.length, 5);
});

void test('設定が閉じている時・印の無い Agent・通った Agent には、何も足さない（通信も増えない）', async () => {
  for (const options of [{ open: false }, { trial: 'passed' }, { trial: null }, { open: false, trial: null }]) {
    const s = setup(options); await s.page.flush(); await s.page.tick(0);
    assert.equal(s.page.find('button', 'もう一度試す').length, 0, JSON.stringify(options));
    assert.equal(s.retry(), undefined);
    assert.ok(s.ui.calls.every(c => c.method === 'GET'));
    assert.equal(s.marked(), options.trial === undefined);
  }
});

void test('足した文は、5 つの言葉に訳がある。試す入力の見本は、試運転の見本と同じ', () => {
  for (const text of ['試しています。このまま待つだけです。', '試験に通りました。', 'まだ試しています。少し待ってから、もう一度押してください。', 'Eve で改良版を作ると、合格条件を直せます。', '試す Agent を確認してください。', EVE_RETRIAL_STOPPED, EVE_RETRIAL_NOT_ONE_TAP, EVE_RETRIAL_NO_JOB, EVE_RETRIAL_AGAIN])
    assert.equal(NOAH_MESSAGES[text]?.length, 5, text);
  const studio = readFileSync(new URL('../components/eve-studio.tsx', import.meta.url), 'utf8');
  for (const [name, input] of [['ニュース要約', ''], ['問い合わせの分類', ''], ['比較表', ''], ['議事録', '']]) {
    const sample = eveOneTapTrialInput({ name, summary: '', input });
    assert.ok(studio.includes(`return '${sample.replaceAll('\n', '\\n')}';`), name);
  }
  assert.equal(eveOneTapTrialInput({ name: 'ニュース要約', summary: '', input: '記事。例：A社が発表' }), 'A社が発表', '入力例がある時は、入力例');
});


void test('型から保存した Agent は本人の試運転に通るまで通常の依頼を出さない', async () => {
  const s = setup({ open: false, fromType: true });
  await s.page.flush();
  assert.equal(s.marked(), true);
  assert.equal(s.page.find('button', '試運転する').length, 1);
  assert.equal(s.ui.calls.filter(call => call.url.startsWith('/api/noah/cloud-agents')).length, 0);
  await s.page.click('試運転する'); await s.page.flush(); await s.page.tick(1500); await s.page.flush();
  assert.equal(s.starts().length, 1);
  assert.equal(s.marked(), false);
  assert.equal(s.page.find('a').some(node => node.props.href === '#noah-personal-use' && s.page.text(node) === '使う'), true);
});
