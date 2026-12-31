import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import test from 'node:test';
import * as benefit from '../lib/noah-benefit-finder.ts';
import { screen } from './fixtures/noah/screen.mjs';

const catalogData = JSON.parse(readFileSync(new URL('../data/noah-benefits/jp-national.json', import.meta.url), 'utf8'));
const catalog = benefit.parseBenefitCatalog(catalogData);
const pageFile = 'app/noah/benefits/page.tsx';
const componentFile = 'components/noah-benefit-finder.tsx';
const keepLabel = 'この端末に答えと記録を残す';
const forbidden = /もらえます|受け取れます|必ず|確実/u;

function browser(flag, { stored = new Map(), refuse = () => false } = {}) {
  const reads = [];
  const ui = screen({
    now: Date.UTC(2026, 11, 24),
    modules: {
      '@/lib/noah-benefit-finder': benefit,
      '@/components/noah-benefit-finder': { default: () => 'benefits open' },
      'cloudflare:workers': { env: { NOAH_BENEFIT_FINDER: flag } },
      '@/data/noah-benefits/jp-national.json': { default: catalogData },
      '@/data/noah-benefits/jp-local-pilot.json': { default: { ...catalogData, items: [] } },
    },
    localStorage: {
      getItem: key => { reads.push(key); return stored.get(key) ?? null; },
      setItem: (key, value) => { if (refuse(key)) throw Error('QuotaExceededError'); stored.set(key, value); },
      removeItem: key => stored.delete(key),
    },
  });
  return { ui, stored, reads };
}

void test('325: the closed route offers help and navigation without opening the finder or accessing answers', () => {
  for (const flag of [undefined, '', 'off', 'ON', 'true']) {
    const { ui, stored, reads } = browser(flag);
    const page = ui.mount(pageFile);
    assert.match(page.text(), /給付の検索は現在ご利用いただけません/u);
    assert.match(page.text(), /市区町村の公式サイト/u);
    assert.doesNotMatch(page.text(), /benefits open|はじめる/u);
    assert.doesNotMatch(page.text(), forbidden);
    assert.deepEqual(page.find('a').map(link => link.props.href), ['/noah?view=discover', '/noah/engineering']);
    assert.equal(page.find('input').length + page.find('button').length, 0);
    assert.deepEqual(reads, []);
    assert.equal(stored.size, 0);
    assert.equal(ui.calls.length, 0);
  }
});

void test('325: only the exact on flag opens the finder', () => {
  assert.match(browser('on').ui.mount(pageFile).text(), /benefits open/u);
});

void test('325: unknown for all nine, browser-only matches, receipt/memo and complete deletion', async () => {
  const { ui, stored } = browser('on');
  const page = ui.mount(componentFile, { catalog });
  assert.doesNotMatch(page.text(), forbidden);
  const click = label => page.press(page.find('button', label).find(node => page.text(node) === label));
  await click('はじめる');
  for (const question of benefit.BENEFIT_QUESTIONS) {
    assert.equal(page.nodes().find(node => node.props['data-benefit-question'])?.props['data-benefit-question'], question.key);
    assert.doesNotMatch(page.text(), forbidden);
    await click('わからない');
    await click('つぎへ');
  }
  assert.match(page.text(), /相談の候補/u);
  assert.doesNotMatch(page.text(), forbidden);
  assert.equal(page.nodes().filter(node => node.props['data-benefit-match'] === 'likely').length, 0);
  // 2026-12-25: 残すのは本人が選んだ時だけ（施設の共用の端末）。選ぶまでは何も書かれない。
  assert.equal(stored.size, 0);
  await click(keepLabel);
  await click('受け取った');
  // 点検の後（R-noah-senior-11）: 通帳や通知で確かめたかを答えるまで、記録に入れられない。
  await click('確かめた');
  await click('本人の記録に入れる');
  assert.equal(JSON.parse(stored.get('noah.benefit.received.v1')).length, 1);
  await click('窓口に持って行くメモ');
  assert.match(page.text(), /窓口に持って行くメモ/u);
  assert.doesNotMatch(page.text(), forbidden);
  assert.equal(ui.calls.length, 0);
  assert.ok(stored.has('noah.benefit.answers.v1'));
  await click('答えを消す');
  assert.equal(stored.size, 0);
  assert.match(page.text(), /はじめる/u);
  const code = readFileSync(new URL('../' + componentFile, import.meta.url), 'utf8');
  assert.doesNotMatch(code, /\bfetch\s*\(|XMLHttpRequest|sendBeacon|<form\b/u);
});

const clicker = page => label => page.press(page.find('button', label).find(node => page.text(node) === label));
async function toResults(page) {
  const click = clicker(page);
  await click('はじめる');
  for (let index = 0; index < benefit.BENEFIT_QUESTIONS.length; index++) {
    if (page.find('button', 'はい').some(node => page.text(node) === 'はい')) await click('はい');
    await click('つぎへ');
  }
  assert.match(page.text(), /相談の候補/u);
  return click;
}

void test('W-noah-senior-1: a shared device keeps nothing unless the person chooses it, and the choice can be undone', async () => {
  const { ui, stored } = browser('on');
  const click = await toResults(ui.mount(componentFile, { catalog }));
  await click('受け取った');
  await click('確かめた');
  await click('本人の記録に入れる');
  await click('窓口に持って行くメモ');
  assert.equal(stored.size, 0);

  // 次の人が同じ端末で開いても、前の人の答えは出ない。
  const next = browser('on', { stored });
  const nextPage = next.ui.mount(componentFile, { catalog });
  await clicker(nextPage)('はじめる');
  for (let index = 0; index < 4; index++) await clicker(nextPage)('つぎへ');
  assert.equal(nextPage.find('button', 'わからない')[0].props['aria-pressed'], true);

  const chosen = browser('on');
  const page = chosen.ui.mount(componentFile, { catalog });
  const press = await toResults(page);
  await press(keepLabel);
  assert.equal(JSON.parse(chosen.stored.get('noah.benefit.answers.v1')).taxExempt, true);
  assert.match(page.text(), /この端末に残しています/u);

  // 残すと選んだ本人が開き直すと続きが使え、もう一度押すと全部消える。
  const again = browser('on', { stored: chosen.stored });
  const againPage = again.ui.mount(componentFile, { catalog });
  const pressAgain = await toResults(againPage);
  assert.equal(againPage.find('button', keepLabel)[0].props['aria-pressed'], true);
  await pressAgain(keepLabel);
  assert.equal(chosen.stored.size, 0);
  assert.equal(ui.calls.length + next.ui.calls.length + chosen.ui.calls.length + again.ui.calls.length, 0);
});

void test('W-noah-senior-1: a half-refused save leaves nothing behind and says so', async () => {
  const { ui, stored } = browser('on', { refuse: key => key.includes('received') });
  const page = ui.mount(componentFile, { catalog });
  await (await toResults(page))(keepLabel);
  assert.equal(stored.size, 0);
  assert.match(page.text(), /この端末には残せませんでした/u);
  assert.equal(page.find('button', keepLabel)[0].props['aria-pressed'], false);
});

void test('W-noah-senior-1: no copy promises a payout, and no control applies or consents for the person', async () => {
  const read = file => readFileSync(new URL('../' + file, import.meta.url), 'utf8');
  for (const file of [componentFile, 'lib/noah-benefit-finder.ts', 'data/noah-benefits/jp-national.json', 'data/noah-benefits/jp-local-pilot.json']) {
    assert.doesNotMatch(read(file), forbidden, file);
    assert.doesNotMatch(read(file), /職員が楽|(?:30|50|70|200)\s*万/u, file);
  }
  const { ui } = browser('on');
  const page = ui.mount(componentFile, { catalog });
  await toResults(page);
  assert.doesNotMatch(page.text(), forbidden);
  assert.ok(page.nodes().some(node => node.props['data-benefit-match']));
  for (const button of page.find('button')) assert.doesNotMatch(page.text(button), /申し込|申請する|同意|送金|口座|取り分|手数料/u);
});

const confirmedCount = page => page.nodes().find(node => node.props['data-benefit-confirmed-count'] !== undefined)?.props['data-benefit-confirmed-count'];
const firstButton = (page, label) => page.find('button', label).find(node => page.text(node) === label);

void test('W-noah-senior-1 (R-11): only a receipt the person confirmed by passbook or notice enters the count', async () => {
  const { ui, stored } = browser('on');
  const page = ui.mount(componentFile, { catalog });
  const click = await toResults(page);
  await click(keepLabel);

  // 確かめたかを答えるまで、記録に入れる所は押せない。
  await click('受け取った');
  assert.match(page.text(), /通帳や通知で、入金を確かめましたか/u);
  assert.equal(firstButton(page, '本人の記録に入れる').props.disabled, true);
  assert.equal(page.find('input').length, 0);

  // 確かめていない物は、記録に残っても、数に入らない。金額も聞かない。
  await click('まだ確かめていない');
  assert.equal(page.find('input').length, 0);
  await click('本人の記録に入れる');
  assert.equal(confirmedCount(page), 0);
  assert.match(page.text(), /入金の数に入れていません/u);
  let saved = JSON.parse(stored.get('noah.benefit.received.v1'));
  assert.deepEqual(saved.map(record => [record.confirmed, record.amount]), [[false, null]]);

  // 同じ給付をもう一度押して確かめたと答えると、2 件にならずに 1 件のまま数に入る。金額は空でもよい。
  await click('受け取った');
  await click('確かめた');
  await click('本人の記録に入れる');
  assert.equal(confirmedCount(page), 1);
  saved = JSON.parse(stored.get('noah.benefit.received.v1'));
  assert.deepEqual(saved.map(record => [record.confirmed, record.amount]), [[true, null]]);

  // 3 回目に金額を入れても、1 件のまま。
  await click('受け取った');
  await click('確かめた');
  await page.change(page.find('input')[0], '12000');
  await click('本人の記録に入れる');
  assert.equal(confirmedCount(page), 1);
  saved = JSON.parse(stored.get('noah.benefit.received.v1'));
  assert.deepEqual(saved.map(record => [record.confirmed, record.amount]), [[true, 12000]]);
  // 確かめた後に「まだ」と入れ直しても、確かめた記録と金額は消えない。
  await click('受け取った');
  await click('まだ確かめていない');
  await click('本人の記録に入れる');
  assert.equal(confirmedCount(page), 1);
  saved = JSON.parse(stored.get('noah.benefit.received.v1'));
  assert.deepEqual(saved.map(record => [record.confirmed, record.amount]), [[true, 12000]]);
  assert.equal(ui.calls.length, 0);
  assert.doesNotMatch(page.text(), forbidden);
});

void test('W-noah-senior-1 (R-11): a device that kept the earlier record shape opens with nothing counted', async () => {
  const stored = new Map([['noah.benefit.received.v1', JSON.stringify([
    { id: catalog.items[0].id, date: '2026-12-24', amount: 30000 }, { id: catalog.items[0].id, date: '2026-12-25', amount: null },
  ])]]);
  const { ui } = browser('on', { stored });
  const page = ui.mount(componentFile, { catalog });
  await toResults(page);
  assert.equal(confirmedCount(page), 0);
  assert.equal(page.nodes().filter(node => node.props['data-benefit-receipt-confirmed'] === false).length, 1);
  assert.doesNotMatch(page.text(), /30,000/u);
});

void test('W-noah-senior-1 (R-11): an invalid amount cannot be recorded', async () => {
  const { ui } = browser('on');
  const page = ui.mount(componentFile, { catalog });
  const click = await toResults(page);
  await click('受け取った');
  await click('確かめた');
  for (const bad of ['-1', '0', '1.5', '1e400']) {
    await page.change(page.find('input')[0], bad);
    assert.equal(firstButton(page, '本人の記録に入れる').props.disabled, true, bad);
  }
});
