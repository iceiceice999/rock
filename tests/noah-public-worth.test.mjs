// 試算の評価額と月ごとの記録を、一般の人が見る詳細に出す（作業票 274 の 1.3・417 の E1）。既定は閉。
import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { akiraFixture } from './fixtures/noah/akira.mjs';
import { screen } from './fixtures/noah/screen.mjs';
import { NOAH_MARKET_DECIDED, parseNoahMarketRules } from '../lib/noah-market-config.ts';
import { noahPublicWorth, noahTitleIncome } from '../lib/noah-title-income.ts';
import { NOAH_WORTH_MESSAGES } from '../lib/noah-i18n-worth.ts';

const AGENT = 'noah.rich-agent', OPEN = JSON.stringify({ titleOpen: true }), PUBLIC = JSON.stringify({ worthPublic: true });
const FACTS = { name: '見本の Agent', topic: 'work', inside: true, onShelf: true, genomeVerified: true, maker: 'maker-1', companyRun: false, genome: null };
const months = (count) => Array.from({ length: count }, (_, i) => { const d = new Date(Date.UTC(2026, 11 - count + i, 1)); return `${d.getUTCFullYear()}-${String(d.getUTCMonth() + 1).padStart(2, '0')}`; });
let seq = 0;
/** 入金になった行と、作者の分の動きを 1 つ書く（tests/noah-akira-title.test.mjs の paid と同じ形）。 */
function paid(f, payer, month, amount) {
  const n = ++seq, at = Date.UTC(2026, 0, 1);
  f.sql.prepare(`INSERT INTO noah_akira_lines (id, realm, owner_id, kind, amount_minor, reference, label, month, creator_owner_id, agent_ref, take_bps, psp_bearer, statement_id, state, created_at)
    VALUES (?, 'test', ?, 'purchase', ?, ?, '買い切り', ?, 'seller', ?, 0, 'company', 'st-x', 'paid', ?)`).run(`line-${n}`, payer, amount, `ref-${n}`, month, AGENT, at);
  f.sql.prepare(`INSERT INTO noah_akira_entries (id, realm, kind, reference, move_count, total_minor, state, plan, actor, created_at)
    VALUES (?, 'test', 'statement_paid', ?, 1, ?, 'posting', '{}', 'akira', ?)`).run(`entry-${n}`, `paid-${n}`, amount, at);
  f.sql.prepare(`INSERT INTO noah_akira_moves (entry_id, seq, realm, kind, from_account, to_account, amount_minor, line_id, created_at)
    VALUES (?, 1, 'test', 'sale', 'company', 'person:seller', ?, ?, ?)`).run(`entry-${n}`, amount, `line-${n}`, at);
  f.sql.prepare("UPDATE noah_akira_entries SET state='posted', posted_at=? WHERE id=?").run(at, `entry-${n}`);
}
function world(t, { market = PUBLIC, rules = OPEN, facts = FACTS, count = 12, ...rest } = {}) {
  const f = akiraFixture(t, { rules, market, agentFacts: { agent: async () => facts }, ...rest });
  f.sql.prepare(`INSERT INTO noah_akira_titles (id, realm, agent_ref, owner_id, cause, trade_id, effective_at, recorded_by, created_at) VALUES ('t', 'test', ?, 'seller', 'first', NULL, 1, 'akira', 1)`).run(AGENT);
  for (const month of months(count)) for (let i = 0; i < 10; i += 1) paid(f, `fan-${i}`, month, 15_000);
  return { f, ask: () => f.call(null, 'GET', `?worth=${AGENT}`) };
}

void test('設定: 既定は閉。形が違う値・知らない鍵がある時も閉', () => {
  assert.equal(NOAH_MARKET_DECIDED.worthPublic, false);
  for (const value of [undefined, '', '{', '[]', '{"worthPublic":"yes"}', '{"worthPublic":true,"other":true}']) assert.equal(parseNoahMarketRules(value).worthPublic, false, String(value));
  assert.deepEqual({ ...parseNoahMarketRules(PUBLIC) }, { marketOpen: false, careOpen: false, worthPublic: true, lockOpen: false, lockDays: 90, invalid: false });
});

void test('入口: 設定・名義・アキラ決済のどれかが閉なら 404。棚に無い物・外の入金がある物も 404', async (t) => {
  for (const options of [{ market: '' }, { market: JSON.stringify({ marketOpen: true }) }, { rules: JSON.stringify({ titleOpen: false }) }, { open: false }, { facts: { ...FACTS, onShelf: false } }, { facts: { ...FACTS, inside: false } }]) {
    const { status, body } = await world(t, options).ask();
    assert.equal(status, 404, JSON.stringify(options));
    assert.doesNotMatch(JSON.stringify(body), /worth|\d{3}/u);
  }
});

void test('入口: サインインしていない人にも、3 つの数と月ごとの記録が出る。利回り・見込み・人の印は出ない。試しの印が付く', async (t) => {
  const { status, body } = await world(t).ask();
  assert.equal(status, 200, JSON.stringify(body));
  assert.equal(body.trial, true);
  const { worth } = body;
  assert.equal(worth.state, 'ok');
  assert.ok(0 < worth.lowYen && worth.lowYen < worth.midYen && worth.midYen < worth.highYen, JSON.stringify(worth));
  assert.deepEqual([worth.months, worth.tenureMonths, worth.topBuyerPercent, worth.record.length], [12, 12, 10, 12]);
  assert.deepEqual(worth.record.at(-1), { month: '2026-11', netYen: 150_000 });
  assert.deepEqual(Object.keys(worth).sort((a, b) => a.localeCompare(b)), ['highYen', 'lowYen', 'midYen', 'months', 'record', 'state', 'tenureMonths', 'topBuyerPercent']);
  assert.doesNotMatch(JSON.stringify(body), /yield|expected|payback|利回り|fan-|seller|maker/u);
});

void test('記録が 3 か月より短い時は、数を出さない。3 か月ちょうどで出る', async (t) => {
  for (const [count, state] of [[0, 'short'], [2, 'short'], [3, 'ok']]) {
    const { worth } = (await world(t, { count }).ask()).body;
    assert.deepEqual([worth.state, worth.months, 'midYen' in worth], [state, count, state === 'ok'], String(count));
  }
});

void test('入金が費用を上回っていない時は、0 円ではなく「出さない」。関係者の入金は数えない', () => {
  const at = (month) => Date.UTC(2026, month - 1, 10), line = (id, kind, amountYen, month, payer = 'u1') => ({ id, kind, amountYen, at: at(month), payer, verified: null });
  const until = Date.UTC(2026, 11, 5);
  const loss = noahPublicWorth(noahTitleIncome([9, 10, 11].flatMap((m) => [line(`s${m}`, 'sale', 1_000, m), line(`u${m}`, 'upkeep', 3_000, m, 'owner')]), new Set(['owner']), until));
  assert.deepEqual([loss.state, 'midYen' in loss, loss.record.map((row) => row.netYen)], ['none', false, [-2_000, -2_000, -2_000]]);
  const own = [9, 10, 11].flatMap((m) => [line(`s${m}`, 'sale', 1_000, m), line(`o${m}`, 'sale', 900_000, m, 'owner')]);
  assert.deepEqual(noahPublicWorth(noahTitleIncome(own, new Set(['owner']), until)).record.map((row) => row.netYen), [1_000, 1_000, 1_000]);
});

const mount = async (body, status = 200) => {
  const ui = screen({ fetch: async () => ({ status, body }) }), view = ui.mount('components/noah-public-worth.tsx', { agentRef: AGENT });
  await view.flush();
  return { ui, text: view.text() };
};
void test('画面: 3 つの数・根拠・目安の文が一緒に出る。足りない時は数が無い。読めない時は何も出ない', async () => {
  const record = [{ month: '2026-11', netYen: 150_000 }], base = { months: 12, tenureMonths: 12, topBuyerPercent: 10, record };
  const { text, ui } = await mount({ trial: true, worth: { state: 'ok', lowYen: 2_100_000, midYen: 3_400_000, highYen: 4_600_000, ...base } });
  assert.match(text, /低い時¥2,100,000中くらい¥3,400,000高い時¥4,600,000/u);
  assert.match(text, /12 か月の記録から計算します[\s\S]*10% です[\s\S]*12 か月続いています[\s\S]*目安です。実際の値段は、売る人と買う人が決めます。/u);
  assert.match(text, /試しの決済の数です/u);
  assert.match(text, /2026-11¥150,000/u);
  assert.equal(ui.calls.length, 1);
  const short = (await mount({ trial: false, worth: { state: 'short', ...base, months: 1, tenureMonths: 0, topBuyerPercent: null, record: [] } })).text;
  assert.match(short, /記録が足りないので、まだ出せません。/u);
  assert.doesNotMatch(short, /¥|試しの決済/u);
  assert.equal((await mount({ error: 'x' }, 404)).text.trim(), '');
});

void test('詳細の画面: 設定が閉の時は、箱も、入口への問い合わせも無い', async () => {
  const source = readFileSync(new URL('../components/noah-market-detail.tsx', import.meta.url), 'utf8');
  assert.match(source, /\{view\?\.worth && <NoahPublicWorthBox /u);
  assert.match(readFileSync(new URL('../lib/noah-point-market-api.ts', import.meta.url), 'utf8'), /\.\.\.\(deps\.worth \? \{ worth: true \} : \{\}\)/u);
});

void test('言葉: 6 言語。差し込む数の名前が同じ。「必ず」「保証」「儲かる」と利回りを書かない', () => {
  const source = readFileSync(new URL('../components/noah-public-worth.tsx', import.meta.url), 'utf8').replace(/\/\*[\s\S]*?\*\/|\/\/.*$/gmu, '');
  const used = [...source.matchAll(/'([^'\n]*[ぁ-んァ-ヶ一-龠][^'\n]*)'/gu)].map((match) => match[1]);
  assert.deepEqual(new Set(used), new Set(Object.keys(NOAH_WORTH_MESSAGES)));
  const slots = (text) => [...text.matchAll(/\{(\w+)\}/gu)].map((match) => match[1]).sort((a, b) => a.localeCompare(b));
  for (const [ja, others] of Object.entries(NOAH_WORTH_MESSAGES)) {
    assert.doesNotMatch(ja, /必ず|保証|儲か|もうか|利回り|元を取/u);
    for (const other of others) { assert.deepEqual(slots(other), slots(ja), other); assert.doesNotMatch(other, /guarantee|profit|garant|保证|보장/iu); }
  }
});
