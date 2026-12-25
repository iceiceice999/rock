// 作業 W-noah-data-commons-12（決まり R-noah-data-commons-09）。稼ぎ方の欄を先に埋め、公開の 1 押しは本人に残す。
import test from 'node:test';
import assert from 'node:assert/strict';
import { DatabaseSync } from 'node:sqlite';
import { readFileSync } from 'node:fs';
import { screen } from './fixtures/noah/screen.mjs';
import * as packageApi from '../lib/sky-tool-package.ts';
import * as submission from '../lib/sky-submission.ts';
import * as publication from '../lib/noah-publication-form.ts';
import * as packages from '../lib/noah-agent-package-view.ts';
import * as intent from '../lib/owner-intent.ts';
import { createNoahPublisherApi } from '../lib/noah-publisher.ts';
import { noahMarketplaceHref } from '../lib/noah-marketplace-view.ts';
import { noahTranslate, NOAH_LOCALES } from '../lib/noah-i18n.ts';
import { aniccaAgent, noahAgentTemplate } from '../lib/noah-agent-upload.ts';
import { evePlanDraft } from '../lib/eve-chat.ts';
import { buildEngineeringAgent, engineeringModels } from '../lib/eve-agent-engineering.ts';
import { SUPPORT_TAKE_BPS, USAGE_TAKE_BPS } from '../lib/noah-fee-policy.ts';

const { noahPublicationDraft, noahPublicationEarning, NOAH_PUBLICATION_EARNINGS, NOAH_PUBLICATION_EARNING_REASONS, NOAH_PUBLICATION_PRICE_CANDIDATE, NOAH_PUBLICATION_COSTS } = publication;
const planned = evePlanDraft({ name: '会議の要約', summary: '会議のメモを短くまとめ、決まった事と次にする事を返します。', input: '会議のメモ', outcome: '要約',
  acceptance: '決まった事が入る', steps: [{ role: '要約する', output: '要約', agentId: null }] }, [], '12345678-0000-4000-8000-000000000001').manifest;

const terminal = buildEngineeringAgent({ schema: 'eve-agent-rules/1', id: 'meeting', workload: 'synthesize', name: '会議の要約', purpose: '会議のメモを要約する',
  input: '会議のメモ', output: '要約', rules: '推測しない', examples: [{ prompt: '明日 10 時に集まる', includes: ['10'], excludes: [] }] }, { model: engineeringModels[0].id, reason: '試験' }).manifest;
const bare = { ...noahAgentTemplate, adapter: 'source', endpointUrl: null, permissions: ['read_input'] };

void test('案は 1 つだけ選び、Agent の事実によって変わる。無料に決めつけない', () => {
  const expected = [
    [undefined, 'support', 'unknown'], [bare, 'support', 'unknown'],
    [{ ...bare, sourceUrl: 'https://github.com/example/agent' }, 'support', 'publicSource'],
    [aniccaAgent, 'support', 'publicSource'],
    [{ ...planned, priceNote: '無料。通信料は本人の負担' }, 'support', 'declaredFree'],
    [planned, 'purchase', 'oneResult'], [terminal, 'purchase', 'oneResult'],
    [noahAgentTemplate, 'purchase', 'externalCost'], [{ ...bare, permissions: ['network'] }, 'purchase', 'externalCost'],
    [{ ...planned, priceNote: '無料ではありません' }, 'purchase', 'oneResult'],
  ];
  for (const [source, plan, reason] of expected) {
    const earning = noahPublicationEarning(source);
    assert.equal(earning.plan, plan, reason);
    assert.equal(earning.reason, NOAH_PUBLICATION_EARNING_REASONS[reason].text);
    const byEve = [planned.id, terminal.id].includes(source?.id);
    assert.equal(noahPublicationDraft(source).pricing, byEve ? NOAH_PUBLICATION_EARNINGS[plan].pricing : 'free', '案の形を先に選ぶのは、Eve が作った Agent だけ');
    assert.deepEqual(noahPublicationEarning(source), earning, '同じ Agent からは同じ案');
  }
  assert.equal(noahPublicationDraft(planned).pricing, 'external_contract');
  assert.equal(noahPublicationDraft(terminal).pricing, 'external_contract');
  assert.equal(noahPublicationDraft(noahAgentTemplate).pricing, 'free');
});

void test('理由は 1 文。見込みと約束を書かず、値段の数字には候補と付け、会社の取り分は 0', () => {
  for (const { text } of Object.values(NOAH_PUBLICATION_EARNING_REASONS)) assert.match(text, /^[^。]+。$/u);
  for (const { pricing, ...words } of Object.values(NOAH_PUBLICATION_EARNINGS)) {
    assert.ok(submission.SKY_PRICING.includes(pricing), '今ある料金の形だけ');
    assert.deepEqual(Object.values(words).join('').match(/\d+/g), ['0'], '数字は、会社の取り分の 0 だけ');
    assert.match(words.take, /会社の取り分は 0 円/);
    assert.match(words.receiving, /口座.*本人確認.*無料で公開できます/);
  }
  const all = [...Object.values(NOAH_PUBLICATION_EARNINGS).flatMap(Object.values), ...Object.values(NOAH_PUBLICATION_EARNING_REASONS).map(r => r.text)].join('');
  assert.doesNotMatch(all, /稼げ|儲|見込み|売上|必ず|月収|保証/);
  assert.match(NOAH_PUBLICATION_EARNINGS.purchase.price, /^値段の候補：\{price\} 円/);
  const sales = readFileSync(new URL('../components/sky-commerce.tsx', import.meta.url), 'utf8');
  assert.ok(sales.includes(`placeholder="例：${NOAH_PUBLICATION_PRICE_CANDIDATE.toLocaleString('en-US')}"`), '販売の画面の記入例と同じ数字');
  assert.equal(USAGE_TAKE_BPS, 0); assert.equal(SUPPORT_TAKE_BPS, 0);
});

void test('Eve が作った Agent は、説明・使い方・実費が入る。自分で書いたガイドは、勝手に公開へ入れない', () => {
  const draft = noahPublicationDraft(planned);
  assert.equal(draft.summary, planned.summary);
  assert.equal(draft.guide, planned.guideMarkdown);
  assert.equal(draft.priceNote, NOAH_PUBLICATION_COSTS.undeclared);
  const short = noahPublicationDraft({ ...planned, summary: '要約する' }).summary;
  assert.ok(short.startsWith('要約する') && short.length >= 20);
  assert.equal(noahPublicationDraft(terminal).guide, terminal.guideMarkdown);
  assert.ok(noahPublicationDraft(terminal).priceNote.endsWith(NOAH_PUBLICATION_COSTS.local));
  assert.equal(noahPublicationDraft({ ...noahAgentTemplate, guideMarkdown: '自分用の覚え書き' }).guide, '');
});

void test('実費は定義から決め、ひな型の文・改行・長すぎる文を、そのまま公開へ出さない', () => {
  assert.equal(noahPublicationDraft().priceNote, NOAH_PUBLICATION_COSTS.external);
  assert.equal(noahPublicationDraft(noahAgentTemplate).priceNote, NOAH_PUBLICATION_COSTS.external);
  assert.equal(noahPublicationDraft({ ...planned, permissions: ['network'] }).priceNote, NOAH_PUBLICATION_COSTS.external);
  assert.equal(noahPublicationDraft({ ...planned, priceNote: '無料。\n通信料は\t本人の負担' }).priceNote, '無料。 通信料は 本人の負担');
  const long = noahPublicationDraft({ ...planned, priceNote: 'あ'.repeat(500) });
  assert.equal(long.priceNote.length, 300); assert.equal(long.priceNoteShortened, true);
  assert.equal(noahPublicationDraft({ ...planned, priceNote: 'あ'.repeat(300) }).priceNoteShortened, false);
});

void test('案の文は、対応している言葉の全部にある', () => {
  const words = Object.values(NOAH_PUBLICATION_EARNINGS).flatMap(({ title, receiving, price, take }) => [title, receiving, price, take]).filter(Boolean);
  const reasons = Object.values(NOAH_PUBLICATION_EARNING_REASONS).map(reason => reason.text);
  for (const locale of NOAH_LOCALES.filter(l => l !== 'ja'))
    for (const text of [...words, ...reasons, ...Object.values(NOAH_PUBLICATION_COSTS)])
      assert.notEqual(noahTranslate(locale, text), text, `${locale}: ${text}`);
});

const owner = 'alice', agentId = '00000000-0000-4000-8000-000000000012';
async function publisher(t, manifest) {
  const sqlite = new DatabaseSync(':memory:'); t.after(() => sqlite.close());
  sqlite.exec(readFileSync(new URL('../drizzle/0021_sites_schema_convergence.sql', import.meta.url), 'utf8'));
  const db = { prepare: sql => ({ bind: (...args) => ({ all: async () => ({ results: sqlite.prepare(sql).all(...args) }), first: async () => sqlite.prepare(sql).get(...args) || null }) }) };
  const api = createNoahPublisherApi({ db, authenticate: async () => owner });
  const scope = await intent.ownerScopeFor(owner);
  const agent = { id: agentId, uploadState: 'ready', source: null, manifest };
  const send = (method, body) => api[method === 'GET' ? 'list' : method === 'POST' ? 'create' : 'transition'](new Request('https://noah.example/api/noah/publisher', {
    method, headers: { origin: 'https://noah.example', 'content-type': 'application/json', 'x-rock-owner-scope': scope }, ...(body ? { body: JSON.stringify(body) } : {}) }));
  const ui = screen({ document: { hidden: false }, modules: {
    '@/lib/sky-tool-package': packageApi, '@/lib/noah-publication-form': publication, '@/lib/noah-agent-package-view': packages,
    '@/lib/owner-intent': intent, '@/lib/sky-submission': submission, '@/lib/noah-marketplace-view': { noahMarketplaceHref },
    './noah-guide-editor': { default: ({ value }) => value }, './noah-cover-picker': { default: () => null, coverReady: () => true },
    './noah-agent-pin': { NoahAgentPin: ({ actions }) => actions, NoahAgentPinGrid: ({ children }) => children },
  }, fetch: async r => {
    if (r.url === '/api/noah/agents') return { body: { ownerScope: scope, agents: [agent] } };
    const response = await send(r.method, r.method === 'GET' ? undefined : r.body);
    return { status: response.status, body: await response.json() };
  } });
  const page = ui.mount('components/noah-publisher.tsx', { engineeringAgentId: agentId });
  await page.tick(0);
  const field = (label, type) => page.nodes(page.find('label', label)[0]).find(node => node.type === type);
  const rows = () => sqlite.prepare('SELECT status FROM sky_tool_packages').all().map(row => row.status);
  return { ui, page, field, rows, send };
}

void test('稼ぎ方の欄を書かずに公開の手前まで進め、本人が押すまで 0 件、2 回押しても 1 件', async t => {
  const manifest = { ...planned, author: 'Alice', license: 'MIT', adapter: 'mcp_http', endpointUrl: 'https://tools.example.com/mcp', permissions: ['network'] };
  const { ui, page, field, rows, send } = await publisher(t, manifest);
  assert.equal(page.text().match(/稼ぎ方の案：/g).length, 1);
  assert.match(page.text(), /稼ぎ方の案：買い切りで売る/);
  assert.ok(page.text().includes(NOAH_PUBLICATION_EARNING_REASONS.externalCost.text));
  assert.match(page.text(), /値段の候補：1,000 円/);
  assert.ok(page.text().indexOf('受け取りの口座') < page.text().indexOf('値段の候補'), '受け取りの準備を、値段より先に出す');
  assert.match(page.text(), /会社の取り分は 0 円/);
  assert.match(page.text(), /Eve が作った説明を入れてあります/);
  assert.equal(field('公開時の料金', 'select').props.value, 'external_contract');
  assert.equal(field('料金・外部実費', 'textarea').props.value, NOAH_PUBLICATION_COSTS.external);

  // 料金の 2 つの欄には、一度も触らない。
  await page.change(field('成果を合格とする条件', 'textarea'), '決まった事が要約に入る');
  await page.change(field('正常な入力で確認する試験', 'input'), 'メモを入れると要約を返す');
  await page.change(field('不正な入力で確認する試験', 'input'), '空の入力を拒否する');
  await page.click('入力内容から公開仕様を確認');
  assert.equal(page.find('p').filter(node => node.props.role === 'alert').length, 0, page.text());
  for (const label of ['コード・配布元の権利', '料金・外部サービスの実費', '権限・送信先・副作用', '試験条件と実施結果'])
    assert.equal(field(label, 'input').props.checked, false, '確かめの印は、本人が付ける');
  assert.equal(page.find('button', '公開仕様を保存する')[0].props.disabled, true);
  assert.deepEqual(rows(), []);
  assert.equal(ui.calls.filter(c => c.method !== 'GET').length, 0);

  for (const label of ['コード・配布元の権利', '料金・外部サービスの実費', '権限・送信先・副作用', '試験条件と実施結果']) {
    field(label, 'input').props.onChange({ target: { checked: true } }); page.render(); await page.flush();
  }
  assert.equal(page.find('button', '公開仕様を保存する')[0].props.disabled, false);
  assert.deepEqual(rows(), []);
  await page.click('公開仕様を保存する');
  assert.deepEqual(rows(), ['submitted'], '保存だけでは、審査にも市場にも出ない');
  const saved = ui.calls.find(c => c.method === 'POST').body;
  assert.equal(saved.manifest.pricing.model, 'external_contract');
  assert.equal(saved.manifest.pricing.note, NOAH_PUBLICATION_COSTS.external, '値段の候補を、公開の文に混ぜない');
  assert.equal(saved.manifest.guideMarkdown, planned.guideMarkdown);
  for (const again of await Promise.all([send('POST', saved), send('POST', saved)])) assert.equal(again.status, 200);
  assert.deepEqual(rows(), ['submitted']);

  await page.click('審査へ提出する');
  const pressed = ui.calls.find(c => c.method === 'PATCH').body;
  for (const again of await Promise.all([send('PATCH', pressed), send('PATCH', pressed)])) assert.equal(again.status, 200);
  assert.deepEqual(rows(), ['published_declared']);
});

void test('案は本人が直せる。買い切りの案でも、無料に替えて公開の手前まで進める', async t => {
  const { ui, page, field, rows } = await publisher(t, { ...planned, author: 'Alice', license: 'MIT', adapter: 'mcp_http', endpointUrl: 'https://tools.example.com/mcp', permissions: ['network'] });
  assert.equal(field('公開時の料金', 'select').props.value, 'external_contract');
  await page.change(field('公開時の料金', 'select'), 'free');
  await page.change(field('成果を合格とする条件', 'textarea'), '決まった事が要約に入る');
  await page.change(field('正常な入力で確認する試験', 'input'), 'メモを入れると要約を返す');
  await page.change(field('不正な入力で確認する試験', 'input'), '空の入力を拒否する');
  await page.click('入力内容から公開仕様を確認');
  assert.equal(JSON.parse(field('公開する仕様', 'textarea').props.value).pricing.model, 'free');
  assert.deepEqual(rows(), []);
  assert.equal(ui.calls.filter(c => c.method !== 'GET').length, 0);
});

void test('自分で登録した Agent は、買い切りの案を見せるだけで、料金は無料から始まる。本人が選べば替わる', async t => {
  const { page, field } = await publisher(t, { ...noahAgentTemplate, author: 'Alice', license: 'MIT', adapter: 'mcp_http', endpointUrl: 'https://tools.example.com/mcp', permissions: ['network'] });
  assert.match(page.text(), /稼ぎ方の案：買い切りで売る/);
  assert.ok(page.text().includes(NOAH_PUBLICATION_EARNING_REASONS.externalCost.text));
  assert.equal(field('公開時の料金', 'select').props.value, 'free');
  await page.change(field('公開時の料金', 'select'), 'external_contract');
  assert.equal(field('公開時の料金', 'select').props.value, 'external_contract');
});

void test('応援の案から、本人が値段を付ける形へ替えられる', async t => {
  const { page, field } = await publisher(t, { ...planned, author: 'Alice', license: 'MIT', priceNote: '無料' });
  assert.match(page.text(), /稼ぎ方の案：無料で出して、応援を受け取る/);
  assert.doesNotMatch(page.text(), /値段の候補/);
  assert.equal(field('公開時の料金', 'select').props.value, 'free');
  await page.change(field('公開時の料金', 'select'), 'external_contract');
  assert.equal(field('公開時の料金', 'select').props.value, 'external_contract');
});
