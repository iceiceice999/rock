// 「手放す物を見分ける」の画面（審議の記録 noah-letting-go の W-7・受入 4）。
// 画面の部品を、ブラウザなしで動かす（tests/fixtures/noah/screen.mjs）。画面のコードを読んで確かめる物は、下の半分。
// 390 px・1280 px の見え方は、ブラウザで確かめる。
import assert from 'node:assert/strict';
import { readFileSync, readdirSync, statSync } from 'node:fs';
import { join } from 'node:path';
import test from 'node:test';
import { compileFunction } from 'node:vm';
import ts from 'typescript';
import * as record from '../toolkits/noah-letting-go/record.mjs';
import { lettingGoOpen } from '../lib/noah-letting-go-switch.mjs';
import { NOAH_FILE_JUDGE_MODELS, NOAH_MODELS } from '../lib/noah-model-catalog.mjs';
import { createLettingGoApp } from '../toolkits/noah-letting-go/app.mjs';
import { lookOver, saveProfile } from '../toolkits/noah-letting-go/judge.mjs';
import { decide } from '../toolkits/noah-letting-go/decide.mjs';
import { screen } from './fixtures/noah/screen.mjs';
import { byName, fakeModel, fixture } from './noah-letting-go-fixtures.mjs';

const ROOT = new URL('../', import.meta.url);
const read = (file) => readFileSync(new URL(file, ROOT), 'utf8');
const { CATEGORIES, TOOL_NAMES, LOCAL_SERVER_ID } = record;
const UI = readdirSync(new URL('components/', ROOT)).filter((name) => /^noah-letting-go.*\.tsx?$/.test(name)).map((name) => `components/${name}`);
const PAGE = 'app/noah/tools/[toolId]/page.tsx';
const SCREEN = [...UI, PAGE, 'lib/noah-letting-go-switch.mjs'];
const RECORD_ID = '@/toolkits/noah-letting-go/record.mjs';

const id = (letter) => letter.repeat(16);
const item = (letter, category, extra = {}) => ({
  id: id(letter), rel: `places/${letter}.pdf`, rootName: 'Documents', name: `${letter}.pdf`, ext: 'pdf', size: 10, modifiedAt: '2020-01-01T00:00:00.000Z', lastOpenedAt: null,
  category, basis: 'model', what: `物${letter}`, evidence: '', reason: `理由の文${letter}。`, question: category === CATEGORIES.unsure ? 'これは今も使いますか。' : '',
  verdict: record.VERDICTS[category], fixed: false, later: false, cloudOnly: false, readable: category !== CATEGORIES.unjudged, ...extra,
});
const ITEMS = [
  item('a', CATEGORIES.letGo),
  item('b', CATEGORIES.unsure),
  item('c', CATEGORIES.unjudged),
  item('d', CATEGORIES.keep),
  item('e', CATEGORIES.protect),
  item('f', CATEGORIES.protect, { basis: 'shared-drive' }),
  item('g', CATEGORIES.unsure, { later: true }),
];

/** The page connected to a fake Mac: every call to the tools is recorded in `sent`. */
async function openPage({ items = ITEMS, answer = {} } = {}) {
  const sent = [];
  const replies = {
    [TOOL_NAMES.places]: () => ({ status: 'listed', places: [{ label: '書類', kind: 'home', folder: '~/Documents' }], features: { things: false } }),
    [TOOL_NAMES.profile]: () => ({ status: 'read', profile: { ...record.normaliseProfile({ name: '見本', doingNow: ['研究'] }), updatedAt: '2026-11-20T00:00:00.000Z' } }),
    [TOOL_NAMES.doctor]: () => ({ status: 'checked', rows: [], model: null }),
    [TOOL_NAMES.scan]: () => ({ status: 'started', jobId: `job-${'a'.repeat(24)}`, model: 'fake:judge' }),
    [TOOL_NAMES.scanStatus]: () => ({ status: 'judged', done: items.length, total: items.length, items, next: items.length, more: false, reportId: 'a'.repeat(24), message: '見ました。' }),
    [TOOL_NAMES.moves]: () => ({ status: 'listed', batches: [] }),
    [TOOL_NAMES.preview]: () => ({ status: 'no-preview' }),
    [TOOL_NAMES.decide]: (args) => ({ status: 'decided', message: '「残す」にしました。', reportId: 'b'.repeat(24), item: { ...items.find((entry) => entry.id === args.itemId), category: CATEGORIES.keep, basis: 'person-keep' } }),
    ...answer,
  };
  const ui = screen({
    fetch: async () => ({ status: 500 }),
    modules: {
      [RECORD_ID]: record,
      '@/lib/device': { deviceToken: () => 'token', connectDevice: async () => undefined },
      '@/lib/mcp-hub': {
        listMcpConnections: async () => [{ id: LOCAL_SERVER_ID, state: 'connected', passport: { server: { version: '1' } } }],
        connectMcp: async () => ({ server: { version: '1' } }),
        prepareMcpTool: async () => ({ approvalToken: 'once' }),
        executeApprovedMcpTool: async (server, tool, args) => {
          sent.push({ server, tool, args: { ...args } });
          return { structuredContent: { writes: 'none', ...replies[tool](args) } };
        },
      },
    },
  });
  const page = ui.mount('components/noah-letting-go.tsx');
  await page.click('このPCを接続');
  await page.click('見分ける（');
  const results = () => page.nodes().find((node) => node.props['aria-label'] === '見分けた結果');
  const groups = () => page.nodes(results()).filter((node) => node.type === 'details' && page.nodes(node).some((child) => child.type === 'li' && child.props['data-category']));
  const row = (letter) => groups().flatMap((group) => page.nodes(group)).find((node) => node.type === 'li' && page.text(node).includes(`物${letter}`));
  const keepButton = (letter) => page.nodes(row(letter)).find((node) => node.type === 'button' && page.text(node) === '残す');
  return { ui, page, sent, results, groups, row, keepButton };
}

void test('the list has exactly three groups: 候補・迷った・読めなかった, and what stays is only counted', async () => {
  const { page, groups, results, row } = await openPage();
  assert.deepEqual(groups().map((group) => page.text(page.nodes(group).find((node) => node.type === 'summary'))), ['候補（1 件）', '迷った（2 件）', '読めなかった（1 件）']);
  assert.equal(row('d'), undefined);
  assert.equal(row('e'), undefined);
  const counts = page.nodes(results()).find((node) => node.type === 'ul' && page.text(node).includes('そのまま残す'));
  assert.deepEqual(page.nodes(counts).filter((node) => node.type === 'li').map((node) => page.text(node)), ['1 候補', '2 迷った', '1 読めなかった', '3 そのまま残す']);
  // W-5: a file shared with other people is named, and has no button.
  const shared = page.nodes(results()).find((node) => node.type === 'details' && page.text(node).includes('共有している物 1 件'));
  assert.match(page.text(shared), /Documents\/places\/f\.pdf/u);
  assert.equal(page.nodes(shared).filter((node) => node.type === 'button').length, 0);
});

void test('every row in the three groups shows its reason and one 残す button', async () => {
  const { page, row } = await openPage();
  for (const letter of ['a', 'b', 'c', 'g']) {
    assert.ok(page.text(row(letter)).includes(`理由の文${letter}。`), letter);
    const keeps = page.nodes(row(letter)).filter((node) => node.type === 'button' && page.text(node) === '残す');
    assert.equal(keeps.length, 1, letter);
    assert.notEqual(keeps[0].props.disabled, true, letter);
  }
});

void test('残す calls decide on the Mac with keep, and the row leaves the list', async () => {
  for (const letter of ['a', 'b', 'c', 'g']) {
    const { ui, page, sent, row, keepButton } = await openPage();
    await page.press(keepButton(letter));
    const calls = sent.filter((call) => call.tool === TOOL_NAMES.decide);
    assert.deepEqual(calls, [{ server: LOCAL_SERVER_ID, tool: TOOL_NAMES.decide, args: { reportId: 'a'.repeat(24), itemId: id(letter), decision: 'keep' } }]);
    assert.equal(row(letter), undefined, `${letter} is no longer listed`);
    assert.equal(ui.calls.length, 0, 'the page itself sent nothing over fetch');
  }
});

void test('when the Mac refuses 残す, the row stays and the page says why', async () => {
  const { page, row, keepButton } = await openPage({ answer: { [TOOL_NAMES.decide]: () => ({ status: 'unknown-report', message: 'もう一度見分けてください。' }) } });
  await page.press(keepButton('a'));
  assert.ok(row('a'));
  assert.match(page.text(), /もう一度見分けてください。/u);
});

void test('a file kept with 残す is not a candidate in the next look, and the record is only in the folder on the Mac', async (t) => {
  const { docs, state } = await fixture(t);
  await saveProfile({ doingNow: ['avokado'], finished: ['大学のサークル選び'] }, { dir: state });
  // The files were made just now; look 60 days later so that "opened within 30 days" does not hide them.
  const now = new Date(Date.now() + 60 * 86_400_000);
  const look = () => lookOver({ roots: [docs], client: fakeModel().client, dir: state, now, deps: { facts: async () => ({}) } });
  const first = await look();
  const before = byName(first, 'tennis.docx');
  assert.equal(before.category, CATEGORIES.letGo);
  assert.equal((await decide({ reportId: first.reportId, itemId: before.id, decision: 'keep', dir: state })).status, 'decided');
  assert.equal(byName(await look(), 'tennis.docx').category, CATEGORIES.keep);
  assert.match(readFileSync(join(state, 'decisions.jsonl'), 'utf8'), /"decision":"keep"/u);
});

void test('acceptance 4: the screen has no deleting operation, button or words that ask to delete', async () => {
  for (const file of SCREEN) {
    const source = read(file);
    assert.doesNotMatch(source, /削除|ゴミ箱|消去|捨て|消すのは|消しますか/u, file);
    assert.doesNotMatch(source, /\b(unlink|rmSync|rmdir|rimraf|removeEntry|DELETE)\b|\.(rm|delete|remove)\(/u, file);
  }
  assert.ok(!Object.values(TOOL_NAMES).some((name) => /delete|remove|trash|erase/u.test(name)));
  const { page } = await openPage();
  for (const button of page.nodes().filter((node) => node.type === 'button')) assert.doesNotMatch(page.text(button), /消|削除|ゴミ箱|捨て/u);
});

void test('the screen promises no money and none of the forbidden words', () => {
  for (const file of SCREEN) assert.doesNotMatch(read(file), /解約しにくい|データ無制限|[0-9,]+ ?円|[¥$￥][0-9]/u, file);
});

void test('no new page: only the existing detail page shows this agent', () => {
  const found = [];
  const walk = (folder) => {
    for (const name of readdirSync(new URL(folder, ROOT))) {
      const path = `${folder}${name}`;
      if (statSync(new URL(path.replaceAll('[', '%5B').replaceAll(']', '%5D'), ROOT)).isDirectory()) walk(`${path}/`);
      else if (/\.(tsx?|mjs)$/.test(name) && /noah-letting-go/.test(`${path}\n${read(path)}`)) found.push(path);
    }
  };
  walk('app/');
  assert.deepEqual(found, [PAGE]);
});

void test('the switch is closed by default; only "1" opens it, and the detail page shows this agent only when open', async () => {
  for (const value of [undefined, '', '0', 'true', 'on', ' 1']) assert.equal(lettingGoOpen(value === undefined ? {} : { NOAH_LETTING_GO_ENABLED: value }), false, String(value));
  assert.equal(lettingGoOpen(undefined), false);
  assert.equal(lettingGoOpen({ NOAH_LETTING_GO_ENABLED: '1' }), true);
  // The real page, with its parts replaced by names: which part does it return?
  const code = ts.transpileModule(read(PAGE), { compilerOptions: { target: ts.ScriptTarget.ES2022, jsx: ts.JsxEmit.ReactJSX, module: ts.ModuleKind.CommonJS } }).outputText;
  const shown = async (toolId, env) => {
    const parts = {
      'react/jsx-runtime': { jsx: (type) => type },
      'next/navigation': { permanentRedirect: () => assert.fail('no redirect') },
      '@/components/sky-tool-workspace': { default: 'workspace' },
      '@/components/noah-print-queue-detail': { default: 'print-queue' },
      '@/components/noah-letting-go-detail': { default: 'letting-go' },
      '@/toolkits/noah-print-queue/record.mjs': { AGENT_ID: 'noah-print-queue' },
      [RECORD_ID]: record,
      'cloudflare:workers': { env },
      '@/lib/noah-letting-go-switch.mjs': { lettingGoOpen },
      '@/lib/noah-page-routes': { noahExternalToolHref: () => null },
    };
    const unit = { exports: {} };
    compileFunction(code, ['exports', 'require', 'module'])(unit.exports, (name) => parts[name] ?? assert.fail(name), unit);
    return unit.exports.default({ params: Promise.resolve({ toolId }), searchParams: Promise.resolve({}) });
  };
  const open = { NOAH_LETTING_GO_ENABLED: '1' };
  assert.equal(await shown(record.AGENT_ID, {}), 'workspace');
  assert.equal(await shown(record.AGENT_ID, open), 'letting-go');
  // The other agents' details are the same, open or closed.
  for (const env of [{}, open]) {
    assert.equal(await shown('noah-print-queue', env), 'print-queue');
    assert.equal(await shown('another-tool', env), 'workspace');
  }
});

void test('the room photos (W-8) are closed by default, on the Mac and on the page', async (t) => {
  const { NOAH_LETTING_GO_THINGS: before } = process.env;
  delete process.env.NOAH_LETTING_GO_THINGS;
  t.after(() => { if (before !== undefined) process.env.NOAH_LETTING_GO_THINGS = before; });
  const { state } = await fixture(t);
  const toolCount = async (options) => {
    const runtime = await createLettingGoApp({ options: { dir: state, ...options }, localToolDirectory: join(state, 'discovery'), logger: { warn() {} } }).start();
    try {
      return (await (await fetch(`http://127.0.0.1:${runtime.port}/health`)).json()).tools;
    } finally {
      await runtime.close();
    }
  };
  const all = Object.values(TOOL_NAMES).length;
  const photos = Object.keys(TOOL_NAMES).filter((name) => name.startsWith('thing')).length;
  assert.ok(photos > 0);
  assert.equal(await toolCount({}), all - photos);
  assert.equal(await toolCount({ things: true }), all);
  const { page } = await openPage();
  assert.doesNotMatch(page.text(), /部屋の物/u);
});

void test('no model name is written in the screen; the names come from the Mac', () => {
  const families = new Set([...NOAH_FILE_JUDGE_MODELS, ...NOAH_MODELS].map((model) => model.id.split(/[:.\d]/u)[0]));
  assert.ok(families.size > 0);
  for (const file of SCREEN) {
    const source = read(file);
    for (const family of families) assert.ok(!source.toLowerCase().includes(family), `${file}: ${family}`);
    assert.doesNotMatch(source, /\b(gemma|qwen|llama|mistral|phi|gpt|claude|gemini)[-\s]?\d/iu, file);
  }
});

void test('the screen talks only to the tools on this PC: no fetch, no Noah API, no storage', () => {
  for (const file of SCREEN) {
    const source = read(file);
    assert.doesNotMatch(source, /\bfetch\s*\(|XMLHttpRequest|sendBeacon|WebSocket|EventSource|\/api\/|'use server'|localStorage|sessionStorage|document\.cookie|console\./u, file);
  }
  const imports = new Set(UI.flatMap((file) => [...read(file).matchAll(/from '(@\/[^']+)'/gu)].map((match) => match[1])));
  assert.deepEqual(imports, new Set(['@/lib/device', '@/lib/mcp-hub', RECORD_ID]));
  // Every tool call goes to this agent on the PC, through the connector on the loopback address.
  const main = read('components/noah-letting-go.tsx');
  assert.equal(main.match(/(?:prepareMcpTool|executeApprovedMcpTool)\(/gu).length, main.match(/(?:prepareMcpTool|executeApprovedMcpTool)\(LOCAL_SERVER_ID,/gu).length);
  assert.match(read('lib/device.ts'), /DEVICE_URL = 'http:\/\/127\.0\.0\.1:\d+'/u);
  assert.match(read('lib/mcp-hub.ts'), /fetch\(`\$\{DEVICE_URL\}\$\{path\}`/u);
});
