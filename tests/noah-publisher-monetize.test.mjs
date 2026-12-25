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
import { noahAgentTemplate } from '../lib/noah-agent-upload.ts';
import { evePlanDraft } from '../lib/eve-chat.ts';
import { buildEngineeringAgent, engineeringModels } from '../lib/eve-agent-engineering.ts';
import { SUPPORT_TAKE_BPS, USAGE_TAKE_BPS } from '../lib/noah-fee-policy.ts';

const { noahPublicationDraft, NOAH_PUBLICATION_EARNING, NOAH_PUBLICATION_COSTS } = publication;
const planned = evePlanDraft({ name: '会議の要約', summary: '会議のメモを短くまとめ、決まった事と次にする事を返します。', input: '会議のメモ', outcome: '要約',
  acceptance: '決まった事が入る', steps: [{ role: '要約する', output: '要約', agentId: null }] }, [], '12345678-0000-4000-8000-000000000001').manifest;

void test('案は 1 つだけ。初めは無料で、金額と見込みを書かない', () => {
  for (const source of [undefined, planned, noahAgentTemplate, { ...planned, priceNote: '月額 500 円' }])
    assert.equal(noahPublicationDraft(source).pricing, 'free');
  assert.match(NOAH_PUBLICATION_EARNING.title, /無料で出して、応援を受け取る/);
  assert.equal(NOAH_PUBLICATION_EARNING.reason.match(/。/g).length, 1);
  assert.match(NOAH_PUBLICATION_EARNING.receiving, /口座や本人確認.*済むまでは、無料で公開できます/);
  const words = Object.values(NOAH_PUBLICATION_EARNING).join('');
  assert.deepEqual(words.match(/\d+/g), ['0'], '数字は、会社の取り分の 0 だけ');
  assert.doesNotMatch(words, /稼げ|見込み|売上|必ず|月収/);
  assert.equal(USAGE_TAKE_BPS, 0); assert.equal(SUPPORT_TAKE_BPS, 0);
});

void test('Eve が作った Agent は、説明・使い方・実費が入る。自分で書いたガイドは、勝手に公開へ入れない', () => {
  const draft = noahPublicationDraft(planned);
  assert.equal(draft.summary, planned.summary);
  assert.equal(draft.guide, planned.guideMarkdown);
  assert.equal(draft.priceNote, NOAH_PUBLICATION_COSTS.undeclared);
  const short = noahPublicationDraft({ ...planned, summary: '要約する' }).summary;
  assert.ok(short.startsWith('要約する') && short.length >= 20);
  const built = buildEngineeringAgent({ schema: 'eve-agent-rules/1', id: 'meeting', workload: 'synthesize', name: '会議の要約', purpose: '会議のメモを要約する',
    input: '会議のメモ', output: '要約', rules: '推測しない', examples: [{ prompt: '明日 10 時に集まる', includes: ['10'], excludes: [] }] }, { model: engineeringModels[0].id, reason: '試験' }).manifest;
  assert.equal(noahPublicationDraft(built).guide, built.guideMarkdown);
  assert.ok(noahPublicationDraft(built).priceNote.endsWith(NOAH_PUBLICATION_COSTS.local));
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
  const { pricing, ...words } = NOAH_PUBLICATION_EARNING;
  assert.equal(pricing, 'free');
  for (const locale of NOAH_LOCALES.filter(l => l !== 'ja'))
    for (const text of [...Object.values(words), ...Object.values(NOAH_PUBLICATION_COSTS)])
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
  assert.match(page.text(), /無料で出して、応援を受け取る/);
  assert.match(page.text(), /会社の取り分は 0 円/);
  assert.match(page.text(), /Eve が作った説明を入れてあります/);
  assert.equal(field('公開時の料金', 'select').props.value, 'free');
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
  assert.equal(saved.manifest.pricing.model, 'free');
  assert.equal(saved.manifest.pricing.note, NOAH_PUBLICATION_COSTS.external);
  assert.equal(saved.manifest.guideMarkdown, planned.guideMarkdown);
  for (const again of await Promise.all([send('POST', saved), send('POST', saved)])) assert.equal(again.status, 200);
  assert.deepEqual(rows(), ['submitted']);

  await page.click('審査へ提出する');
  const pressed = ui.calls.find(c => c.method === 'PATCH').body;
  for (const again of await Promise.all([send('PATCH', pressed), send('PATCH', pressed)])) assert.equal(again.status, 200);
  assert.deepEqual(rows(), ['published_declared']);
});

void test('値段を付ける形は、本人が選んだ時だけ', async t => {
  const { page, field } = await publisher(t, { ...planned, author: 'Alice', license: 'MIT', priceNote: '無料' });
  await page.change(field('公開時の料金', 'select'), 'external_contract');
  assert.equal(field('公開時の料金', 'select').props.value, 'external_contract');
});
