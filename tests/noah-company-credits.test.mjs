// 会社の支援枠（W-company-credits-1〜4）。設定の読み方、運営だけに出る事、知らせの条件、申込の文書に個人の事が無い事を確かめる。
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import test from 'node:test';
import { runInNewContext } from 'node:vm';
import ts from 'typescript';
import { NoahAgentError } from '../lib/noah-agent-upload.ts';
import { noahCompanyCredits } from '../lib/noah-company-credits.ts';
import { NOAH_USAGE_DASHBOARD_MESSAGES } from '../lib/noah-i18n-usage-dashboard.ts';
import { noahTranslate } from '../lib/noah-i18n.ts';
import { noahManagementHref } from '../lib/noah-management-routes.ts';
import * as usage from '../lib/noah-usage.ts';
import { openMonthlySandboxDatabase } from '../scripts/sky-monthly-sandbox-db.mjs';
import { loadRouteFixture } from './route-fixture.mjs';

const now = Date.UTC(2026, 11, 25, 5);
const row = (extra = {}) => ({ company: 'aws', grantedUsd: 1000, usedUsd: 100, expiresOn: '2027-12-01', checkedOn: '2026-12-25', ...extra });
const read = (...rows) => noahCompanyCredits(JSON.stringify(rows), now);

void test('an empty setting shows nothing', () => {
  for (const value of [undefined, null, '', ' \n']) assert.equal(noahCompanyCredits(value, now), null);
  assert.deepEqual(noahCompanyCredits('[]', now), []);
});

void test('the low notice starts only below 20 percent', () => {
  assert.equal(read(row({ usedUsd: 800 }))[0].low, false);
  const low = read(row({ usedUsd: 800.01 }))[0];
  assert.equal(low.low, true);
  assert.equal(low.remainingUsd, 199.99);
  assert.equal(read(row({ usedUsd: 1200 }))[0].remainingUsd, 0);
  for (const grantedUsd of [3, 6, 7, 2500]) assert.equal(read(row({ grantedUsd, usedUsd: grantedUsd * 0.8 }))[0].low, false, String(grantedUsd));
});

void test('the expiry notice starts 14 days before and the last day is still usable', () => {
  const expiry = expiresOn => read(row({ expiresOn }))[0].expiry;
  assert.equal(expiry('2027-01-09'), 'ok');
  assert.equal(expiry('2027-01-08'), 'soon');
  assert.equal(expiry('2026-12-25'), 'soon');
  assert.equal(expiry('2026-12-24'), 'expired');
});

void test('one company has one row and a broken setting is refused as a whole', () => {
  const broken = ['{', '{}', [], {}, 'null', '[null]', '["aws"]', JSON.stringify([row(), row()]),
    ...[{ company: 'other' }, { company: 'toString' }, { grantedUsd: 0 }, { grantedUsd: '1000' }, { usedUsd: -1 }, { usedUsd: null },
      { expiresOn: '2027-02-30' }, { expiresOn: '' }, { checkedOn: undefined }, { checkedOn: '2027-01-30' }, { stopsAtEnd: 'yes' }].map(x => JSON.stringify([row(x)]))];
  for (const value of broken) assert.throws(() => noahCompanyCredits(value, now), { status: 503 }, value);
});

void test('a company that was not checked for automatic billing is never shown as safe', () => {
  assert.equal(read(row())[0].stopsAtEnd, null);
  assert.equal(read(row({ stopsAtEnd: false }))[0].stopsAtEnd, false);
});

void test('the route returns the rows only to an operator without an agent filter', async t => {
  const db = openMonthlySandboxDatabase();
  t.after(() => db.close());
  let owner = 'operator-fixture';
  const env = { NOAH_USAGE_ADMIN_USER_IDS: JSON.stringify([owner]) };
  const route = loadRouteFixture(new URL('../app/api/noah/usage/route.ts', import.meta.url), new Map([
    ['cloudflare:workers', { env }],
    ['@/lib/fund-store', { database: () => db, requestUser: async () => owner }],
    ['@/lib/noah-agent-upload', { NoahAgentError }],
    ['@/lib/noah-usage', usage],
    ['@/lib/noah-cloud-contract', {}],
    ['@/lib/noah-cloud-api', {}],
  ]));
  const get = async query => { const r = await route.GET(new Request(`https://fixture.test/api/noah/usage?${query}`)); return { status: r.status, body: await r.json() }; };
  const closed = await get('scope=operator');
  assert.equal(closed.status, 200);
  assert.equal('companyCredits' in closed.body, false);
  env.NOAH_COMPANY_CREDITS = JSON.stringify([row({ checkedOn: '2026-12-01' })]);
  assert.equal((await get('scope=operator')).body.companyCredits[0].name, 'AWS');
  assert.equal('companyCredits' in (await get('scope=personal')).body, false);
  assert.equal('companyCredits' in (await get('scope=operator&agent=model%3Atest')).body, false);
  env.NOAH_COMPANY_CREDITS = '{';
  const broken = await get('scope=operator');
  assert.equal(broken.status, 200);
  assert.equal(broken.body.companyCreditsError, '支援枠の設定を確認してください。');
  assert.ok(broken.body.cloud);
  owner = 'ordinary-fixture';
  const denied = await get('scope=operator');
  assert.equal(denied.status, 403);
  assert.doesNotMatch(JSON.stringify(denied.body), /companyCredits/);
});

function screen(credits) {
  const code = ts.transpileModule(readFileSync(new URL('../components/noah-usage-dashboard.tsx', import.meta.url), 'utf8') + '\nexport { CompanyCredits };', {
    compilerOptions: { target: ts.ScriptTarget.ES2022, jsx: ts.JsxEmit.ReactJSX, module: ts.ModuleKind.CommonJS },
  }).outputText;
  const exports = {}, jsx = (type, props) => ({ type, props });
  runInNewContext(code, { exports, Intl, require: id => id === 'react' ? {}
    : id === 'react/jsx-runtime' ? { jsx, jsxs: jsx, Fragment: 'fragment' }
      : id === './noah-locale' ? { useNoahLocale: () => ({ locale: 'ja', t: (source, values) => noahTranslate('ja', source, values) }) }
        : id === '@/lib/noah-management-routes' ? { noahManagementHref } : { default: {} } });
  return exports.CompanyCredits({ credits });
}
const walk = n => Array.isArray(n) ? n.flatMap(walk) : n && typeof n === 'object' ? [n, ...walk(n.props?.children)] : [];
const text = n => Array.isArray(n) ? n.map(text).join('') : n && typeof n === 'object' ? text(n.props?.children) : ['string', 'number'].includes(typeof n) ? String(n) : '';

void test('the operator screen shows one row per company and notices only what needs attention', () => {
  const tree = screen(read(row({ usedUsd: 900, expiresOn: '2026-12-30', stopsAtEnd: false }), row({ company: 'azure', stopsAtEnd: true }), row({ company: 'cloudflare' })));
  assert.equal(walk(tree).filter(n => n.type === 'tr').length, 4);
  const notice = text(walk(tree).find(n => n.props?.role === 'alert'));
  assert.match(notice, /AWS の支援枠の残りが少なく/);
  assert.match(notice, /AWS の支援枠の期限まで、あと 5 日/);
  assert.match(notice, /AWS は、枠が切れると有料の請求に替わります/);
  assert.match(notice, /Cloudflare は、枠が切れた時に止まるかを確かめていません/);
  assert.doesNotMatch(notice, /Azure/);
  assert.equal(walk(screen(read(row({ stopsAtEnd: true })))).some(n => n.props?.role === 'alert'), false);
});

void test('every sentence on the credits section has five translations with the same slots', () => {
  const source = readFileSync(new URL('../components/noah-usage-dashboard.tsx', import.meta.url), 'utf8');
  const section = source.slice(source.indexOf('function CompanyCredits'), source.indexOf('export default function'));
  const lines = [...section.matchAll(/\bt\('([^']+)'/gu)].map(m => m[1]);
  assert.ok(lines.length >= 10);
  const slots = value => (value.match(/\{\w+\}/gu) ?? []).sort().join();
  for (const line of [...lines, '支援枠の設定を確認してください。']) {
    const translations = NOAH_USAGE_DASHBOARD_MESSAGES[line];
    assert.equal(translations?.length, 5, line);
    for (const value of translations) assert.equal(slots(value), slots(line), line);
  }
});

const applicationRows = doc => doc.slice(doc.indexOf('## 5.'), doc.indexOf('## 6.')).split('\n').filter(l => l.startsWith('| ')).slice(2).map(l => l.split('|').slice(1, -1).map(c => c.trim()));
/** 申込の記録の 1 行の誤り（R-company-credits-04）。誤りが無ければ null。 */
function applicationProblem([, state, allowed, sent, receipt, result, ...extra]) {
  const date = value => /^\d{4}-\d{2}-\d{2}$/u.test(value);
  if (extra.length || !['まだ', '作業中', '送った', '送れたか不明', '条件に合わない'].includes(state)) return '状態の言葉';
  if (![allowed, sent].every(value => value === '—' || date(value))) return '日付の形';
  if (!result || result === '—') return '結果か理由が無い';
  if (state !== '送った' && state !== '送れたか不明') return sent === '—' && receipt === '—' ? null : '送っていないのに送った記録がある';
  if (!date(allowed)) return '許可の日が無い';
  if (!date(sent) || sent < allowed) return '送った日が無いか、許可の日より前';
  return ['有', '無'].includes(receipt) ? null : '受付の番号は、有るか無いかだけを書く';
}

void test('an application without permission, a sent date or a reason is refused', () => {
  assert.equal(applicationProblem(['AWS', '送った', '2027-01-02', '2027-01-03', '有', '審査中']), null);
  assert.equal(applicationProblem(['AWS', '条件に合わない', '—', '—', '—', '有料の段のアカウントが無い']), null);
  for (const row of [
    ['AWS', '送った', '—', '2027-01-03', '有', '審査中'],
    ['AWS', '送った', '2027-01-04', '2027-01-03', '有', '審査中'],
    ['AWS', '送った', '2027-01-02', '—', '有', '審査中'],
    ['AWS', '送れたか不明', '—', '2027-01-03', '無', '確かめ中'],
    ['AWS', '送った', '2027-01-02', '2027-01-03', 'ABC-123', '審査中'],
    ['AWS', '条件に合わない', '—', '—', '—', '—'],
    ['AWS', 'まだ', '—', '2027-01-03', '—', '理由'],
    ['AWS', '済み', '—', '—', '—', '理由'],
  ]) assert.notEqual(applicationProblem(row), null, row.join());
});

void test('the application record keeps one row per company and no personal details', () => {
  const doc = readFileSync(new URL('../docs/noah/startup-credits-applications-20261211.md', import.meta.url), 'utf8');
  const record = applicationRows(doc);
  assert.deepEqual(record.map(r => r[0]), ['Cloudflare', 'AWS', 'Azure']);
  for (const row of record) assert.equal(applicationProblem(row), null, row[0]);
  assert.doesNotMatch(doc, /[\w.+-]+@[\w-]+\.[a-z]{2,}/iu);
  assert.doesNotMatch(doc, /linkedin\.\w+\/(in|company)\//iu);
  const facts = doc.slice(doc.indexOf('## 1.'), doc.indexOf('## 2.')).split('\n').filter(l => /^\| A\d \|/u.test(l));
  assert.equal(facts.length, 8);
  for (const line of facts) assert.match(line, /\| (そろった|まだ) \|$/u);
});

void test('company facts that are not confirmed stay in brackets outside chapter 1', () => {
  const doc = readFileSync(new URL('../docs/noah/startup-credits-applications-20261211.md', import.meta.url), 'utf8');
  const start = doc.indexOf('## 1. '), end = doc.indexOf('## 1b.');
  assert.ok(start > 0 && end > start);
  const facts = doc.slice(start, end), rest = doc.slice(0, start) + doc.slice(end);
  if (/^\| A[127] \|.*\| まだ \|$/mu.test(facts)) assert.doesNotMatch(rest.replace(/〔[^〕]*〕/gu, ''), /avocado LL[CM]|New York|ニューヨーク|Self-funded|2026年8月/iu);
  // 申込の文の会社の欄は、どれも 1 章の番号のかっこを使う。
  const company = rest.split('\n').filter(l => l.startsWith('> **Company**'));
  assert.equal(company.length, 3);
  for (const line of company) assert.match(line, /〔A1[^〕]*〕.*〔A2[^〕]*〕/u);
});
