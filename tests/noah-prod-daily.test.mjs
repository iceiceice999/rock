// 作業票 417 の 3.12。毎日の検査は、2 回とも出た物だけを、前の日と違う時だけ、同じ 1 つの Issue に書く。
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import test from 'node:test';
import { NOAH_DAILY_CRASH, NOAH_DAILY_TITLE, noahDailyBoth, noahDailyFindings, noahDailyIssue, noahDailyPlan } from '../scripts/noah-prod-daily.mjs';

const clean = () => ({ ok: true, pages: { ok: true, runs: [{ width: 390, overflow: [], small: [], dead: [], errors: [], notFound: [], wording: [] }] }, firstCard: { ok: true, slow: true }, devices: { ok: true }, probe: { ok: true, broken: [] } });
const when = { date: '2026-12-29', run: 'https://github.com/o/r/actions/runs/1' };

void test('直す所を、日によって変わる数字や誤りの文を落とした、同じ形の行にする', () => {
  const report = clean();
  report.ok = false;
  Object.assign(report.pages.runs[0], { overflow: ['/noah/sell 12px'], errors: ['/noah/sell: TypeError: secret-looking text https://x.test/?token=abc'], notFound: ['/noah/gone'] });
  report.firstCard.ok = report.devices.ok = false;
  report.probe = { ok: false, broken: ['browser 500 /api/noah/x?owner=1'] };
  const got = noahDailyFindings(report);
  assert.deepEqual(new Set(got), new Set(['横にはみ出す · 390px · /noah/sell', '画面の誤り · 390px · /noah/sell', '頁が無い（404） · 390px · /noah/gone',
    'ホームのカードが出ない · 390px · /noah', 'Mac と Linux でメニューが違う · 1280px · /noah', 'API の応答が壊れている · browser 500 /api/noah/x']));
  assert.doesNotMatch(got.join('\n'), /token|TypeError|12px|owner=/u);
  report.pages.runs[0].overflow = ['/noah/sell 14px'];
  assert.deepEqual(noahDailyFindings(report), got);
  assert.deepEqual(noahDailyFindings(clean()), [], '遅いだけ（slow）は、直す所に数えない');
});

void test('結果が無い・欠けた・理由の分からない落ち方を、合格にしない', () => {
  const missing = Object.keys(clean()).filter((key) => key !== 'ok').map((key) => { const report = clean(); delete report[key]; return report; });
  for (const report of [null, 'x', {}, { ...clean(), pages: { runs: [] } }, ...missing]) assert.deepEqual(noahDailyFindings(report), [NOAH_DAILY_CRASH]);
  assert.equal(noahDailyFindings({ ...clean(), ok: false }).length, 1);
  assert.equal(noahDailyFindings({ ...clean(), probe: { ok: false, error: 'x' } }).length, 1);
});

void test('2 回とも出た物だけを数える。片方が動かなかった時は、動いた方を使う', () => {
  assert.deepEqual(noahDailyBoth(['a', 'b'], ['b', 'c']), ['b']);
  assert.deepEqual(noahDailyBoth([NOAH_DAILY_CRASH], ['a']), ['a']);
  assert.deepEqual(noahDailyBoth(['a'], [NOAH_DAILY_CRASH]), ['a']);
  assert.deepEqual(noahDailyBoth([NOAH_DAILY_CRASH], [NOAH_DAILY_CRASH]), [NOAH_DAILY_CRASH]);
});

void test('前の日と同じなら何もしない。直ったら閉じる。人が閉じた後は、中身が変わった日だけ開く', () => {
  assert.equal(noahDailyPlan(null, [], when).action, 'none');
  const made = noahDailyPlan(null, ['a'], when);
  assert.equal(made.action, 'create');
  const issue = { number: 7, state: 'open', body: made.body };
  assert.equal(noahDailyPlan(issue, ['a'], { ...when, date: '2026-12-30' }).action, 'none');
  const more = noahDailyPlan(issue, ['a', 'b'], when);
  assert.deepEqual([more.action, more.number, more.state], ['update', 7, 'open']);
  const fixed = noahDailyPlan(issue, [], when);
  assert.deepEqual([fixed.action, fixed.state], ['update', 'closed']);
  assert.equal(noahDailyPlan({ number: 7, state: 'closed', body: fixed.body }, [], when).action, 'none');
  assert.equal(noahDailyPlan({ number: 7, state: 'closed', body: fixed.body }, ['a'], when).state, 'open');
  assert.equal(noahDailyPlan({ ...issue, state: 'closed' }, ['a'], when).action, 'none');
});

void test('自分が作った 1 つの Issue だけを直す。読めない時は、新しく作らずに落ちる', async () => {
  const run = async (list, findings, status = 200) => {
    const calls = [];
    const fetch = async (url, options) => { calls.push([options.method, url.replace('https://api.github.com/repos/o/r/', '').split('?')[0]]); return new Response(JSON.stringify(options.method === 'GET' ? list : {}), { status }); };
    const action = await noahDailyIssue(findings, { token: 't', repository: 'o/r', when, fetch });
    return { action, writes: calls.filter(([method]) => method !== 'GET') };
  };
  const { body } = noahDailyPlan(null, ['a'], when);
  assert.deepEqual(await run([], ['a']), { action: 'create', writes: [['POST', 'issues']] });
  assert.deepEqual(await run([{ number: 7, title: NOAH_DAILY_TITLE, state: 'open', body }], ['b']), { action: 'update', writes: [['PATCH', 'issues/7']] });
  assert.deepEqual(await run([{ number: 7, title: NOAH_DAILY_TITLE, state: 'open', body }], ['a']), { action: 'none', writes: [] });
  for (const other of [{ number: 1, title: '別の話', state: 'open', body }, { number: 2, title: NOAH_DAILY_TITLE, state: 'open', body: '印なし' }, { number: 3, title: NOAH_DAILY_TITLE, state: 'open', body, pull_request: {} }]) {
    assert.deepEqual((await run([other], ['a'])).writes, [['POST', 'issues']]);
  }
  await assert.rejects(() => run([], ['a'], 500), /GitHub の応答 500/u);
  await assert.rejects(() => noahDailyIssue(['a'], { token: '', repository: 'o/r', when }), /GITHUB_TOKEN/u);
});

void test('workflow は、秘密・書き込みの試しを使わず、main の予定だけで動く', () => {
  const text = readFileSync(new URL('../.github/workflows/noah-prod-daily.yml', import.meta.url), 'utf8');
  assert.doesNotMatch(text, /secrets\.|--write|pull_request|contents: write/u);
  assert.match(text, /github\.ref == 'refs\/heads\/main'/u);
  assert.equal(text.match(/cron:/gu).length, 1);
  for (const line of text.matchAll(/uses: (\S+)/gu)) assert.match(line[1], /@[0-9a-f]{40}$/u);
  assert.doesNotMatch(readFileSync(new URL('../scripts/noah-prod-daily.mjs', import.meta.url), 'utf8'), /'--write'/u);
});
