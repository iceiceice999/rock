// 「手放す物を見分ける」の画面（審議の記録 noah-letting-go の W-7・受入 4）。
// 画面の部品を、ブラウザなしで動かす（tests/fixtures/noah/screen.mjs）。画面のコードを読んで確かめる物は、下の半分。
// 390 px・1280 px の見え方は、ブラウザで確かめる。
import assert from 'node:assert/strict';
import { existsSync, mkdirSync, readFileSync, readdirSync, realpathSync, statSync, writeFileSync } from 'node:fs';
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
import { driveNotice, isGoogleDrivePath } from '../toolkits/noah-letting-go/drive.mjs';
import { writeMove } from '../toolkits/noah-letting-go/journal.mjs';
import { allowedFolder } from '../toolkits/noah-letting-go/places.mjs';
import { modelProblem } from '../toolkits/noah-letting-go/tools/files.mjs';
import { addMoveTools } from '../toolkits/noah-letting-go/tools/move.mjs';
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
async function openPage({ items = ITEMS, answer = {}, look = true } = {}) {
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
  if (look) await page.click('見分ける（');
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
  await saveProfile({ doingNow: ['今の仕事'], finished: ['集まり選び'] }, { dir: state });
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

const BATCHES = [
  { root: '/Users/n/Documents', batch: '2026-12-01_10-00-00', movedAt: '2026-12-01T10:00:00.000Z', count: 2, askToEmpty: false, items: [{ id: id('a'), rel: 'places/a.pdf' }, { id: id('b'), rel: 'b.pdf' }] },
  { root: '/Volumes/Backup/2019', batch: '2026-12-02_10-00-00', movedAt: '2026-12-02T10:00:00.000Z', count: 201, askToEmpty: false, items: [{ id: id('c'), rel: 'c.pdf' }] },
];
const withBatches = { [TOOL_NAMES.moves]: () => ({ status: 'listed', batches: BATCHES }), [TOOL_NAMES.scan]: () => ({ status: 'ollama-not-running', message: 'AI が動いていません。' }) };
const movedList = (page) => page.nodes().find((node) => node.props['aria-label'] === '移した物');

void test('R-05: connecting reads the moved files, so they can be moved back with no look and no AI', async () => {
  const { page, sent } = await openPage({ look: false, answer: withBatches });
  assert.equal(sent.filter((call) => call.tool === TOOL_NAMES.moves).length, 1);
  assert.ok(!sent.some((call) => call.tool === TOOL_NAMES.scan));
  const text = page.text(movedList(page));
  // Also a folder that is not chosen now.
  for (const part of ['/Users/n/Documents/', '/Volumes/Backup/2019/', '全部戻す', 'ほか 200 件']) assert.ok(text.includes(part), part);
  await page.click('見分ける（');
  assert.match(page.text(), /AI が動いていません。/u);
  assert.ok(movedList(page), 'the list stays when the AI is not running');
});

void test('a list of moved files that cannot be read does not stop the connection, and the page says so', async () => {
  const { page, sent } = await openPage({ look: false, answer: { [TOOL_NAMES.moves]: () => ({ status: 'folder-not-allowed', message: '一覧を読めません。' }) } });
  assert.match(page.text(), /一覧を読めません。/u);
  assert.ok(sent.some((call) => call.tool === TOOL_NAMES.doctor));
  assert.ok(page.nodes().some((node) => node.props['aria-label'] === '見る場所'));
});

void test('W-6: one file and all files are each moved back after one approval', async () => {
  const answer = { ...withBatches, [TOOL_NAMES.restore]: () => ({ status: 'restored', message: '1 件を戻しました。', restored: [], skipped: [] }), [TOOL_NAMES.restoreAll]: () => ({ status: 'restored', message: '全部を戻しました。', restored: [], skipped: [] }) };
  const { page, sent } = await openPage({ look: false, answer });
  const ones = page.nodes(movedList(page)).filter((node) => node.type === 'button' && page.text(node) === '元に戻す');
  assert.equal(ones.length, 3, 'one button for every listed file');
  await page.press(ones[1]);
  assert.ok(!sent.some((call) => call.tool === TOOL_NAMES.restore), 'nothing moves before the approval');
  await page.click('承認して実行');
  // The page runs in its own realm, so the values are compared as text.
  assert.equal(JSON.stringify(sent.find((call) => call.tool === TOOL_NAMES.restore).args), JSON.stringify({ folder: BATCHES[0].root, batch: BATCHES[0].batch, itemIds: [id('b')] }));
  await page.click('全部戻す');
  await page.click('承認して実行');
  assert.equal(JSON.stringify(sent.find((call) => call.tool === TOOL_NAMES.restoreAll).args), JSON.stringify({ folders: BATCHES.map((batch) => batch.root) }));
  assert.equal(sent.filter((call) => call.tool === TOOL_NAMES.moves).length, 3, 'the list is read again after each');
});

void test('on the Mac, the list holds every folder in the record, each once, and never a folder that is not allowed', async (t) => {
  const { home: made, state } = await fixture(t);
  const home = realpathSync(made);
  const tools = new Map();
  const sky = { tool: (value) => (tools.set(value.name, value), sky) };
  addMoveTools(sky, { dir: state, folderOptions: { home, platform: 'linux' } });
  const roots = [join(home, 'Documents'), join(home, 'old', 'by-hand'), ...Array.from({ length: 12 }, (_, index) => join(home, `place-${index}`)), join(home, 'Library', 'Mail')];
  const batch = '2026-12-01_10-00-00';
  for (const [index, root] of roots.entries()) {
    const to = join(root, record.CANDIDATE_DIR, batch, 'x.txt');
    mkdirSync(join(to, '..'), { recursive: true });
    writeFileSync(to, 'x');
    await writeMove({ moveId: `move-${index}`, id: id('a'), root, batch, from: join(root, 'x.txt'), to, size: 1, reason: '', basis: 'expired' }, 'done', { dir: state });
  }
  const allowed = roots.slice(0, -1);
  const moves = tools.get(TOOL_NAMES.moves);
  assert.ok(!moves.inputSchema.required?.length);
  assert.deepEqual((await moves.handler({})).batches.map((entry) => entry.root), allowed);
  assert.deepEqual((await moves.handler({ folders: ['~/Documents'] })).batches.map((entry) => entry.root), allowed);
  assert.equal((await moves.handler({ folders: ['/etc'] })).status, 'folder-not-allowed');
  // Everything in the list fits in one 「全部戻す」.
  const all = tools.get(TOOL_NAMES.restoreAll);
  assert.ok(all.inputSchema.properties.folders.maxItems > allowed.length);
  assert.equal((await all.handler({ folders: allowed })).restored.length, allowed.length);
  for (const root of allowed) assert.ok(existsSync(join(root, 'x.txt')), root);
  assert.deepEqual((await moves.handler({})).batches, []);
});

const DRIVE = '~/Library/CloudStorage/GoogleDrive-sample/My Drive';
/** Connected with Google Drive among the places, and Google Drive chosen (with or without the usual folder). */
async function openDrive({ permission, items, answer = {}, alsoDocuments = true }) {
  const notice = driveNotice(permission);
  const places = () => ({ status: 'listed', drive: notice, places: [{ label: '書類', kind: 'home', folder: '~/Documents' }, { label: 'Google ドライブ（sample）', kind: 'cloud', folder: DRIVE }] });
  const opened = await openPage({ look: false, items, answer: { [TOOL_NAMES.places]: places, [TOOL_NAMES.scan]: () => ({ status: 'started', jobId: `job-${'a'.repeat(24)}`, model: 'fake:judge', drive: notice }), ...answer } });
  const { page } = opened;
  assert.ok(!page.text().includes(notice.message), 'not shown when Google Drive is not chosen');
  const box = (index) => page.nodes().filter((node) => node.type === 'input' && node.props.type === 'checkbox')[index];
  box(1).props.onChange({ target: { checked: true } });
  await page.flush();
  if (!alsoDocuments) {
    box(0).props.onChange({ target: { checked: false } });
    await page.flush();
  }
  return { ...opened, notice };
}
const checkbox = (page, row) => page.nodes(row).find((node) => node.type === 'input' && node.props.type === 'checkbox');
const buttons = (page, part) => page.nodes(part).filter((node) => node.type === 'button').map((node) => page.text(node));

void test('R-10: without any permission, what is in Google Drive is only listed, with the words of the Mac and what the permission is for', async () => {
  const items = [item('a', CATEGORIES.letGo, { rootName: 'My Drive', fixed: true, inDrive: true }), item('b', CATEGORIES.letGo)];
  const { page, row, notice } = await openDrive({ permission: 'none', items });
  assert.ok(page.text().includes(notice.message));
  assert.ok(page.text().includes(notice.why), 'what the next permission is used for');
  await page.click('見分ける（');
  assert.equal(checkbox(page, row('a')).props.disabled, true);
  assert.equal(checkbox(page, row('a')).props.checked, false);
  assert.match(page.text(row('a')), /一覧に出すだけで移しません/u);
  assert.equal(checkbox(page, row('b')).props.disabled, false);
  assert.doesNotMatch(page.text(row('b')), /Google/u);
  assert.ok(buttons(page).includes('選んだ 1 件を移す内容を確かめる'));
  // There is no way in that gets a permission yet (canAsk is false).
  assert.equal(notice.canAsk, false);
  assert.ok(!buttons(page).some((text) => text.includes('許可')));

  const only = await openDrive({ permission: 'none', items: items.slice(0, 1), alsoDocuments: false });
  await only.page.click('見分ける（');
  assert.ok(only.row('a'), 'the candidate is listed');
  assert.ok(!buttons(only.page).some((text) => text.includes('移す')), 'and there is nothing to move');
});

// That nothing is asked of Google and no file changes place here is checked on the side of the tool: (g) in noah-letting-go-drive.test.mjs.
void test('R-10: with the permission to read only, a file in Google Drive can be chosen; pressing the button to move shows why the permission to write is needed, and the list stays', async () => {
  const notice = driveNotice('read');
  const refused = () => ({ status: 'drive-write-needed', message: `0 件を移しました。${notice.message}`, moved: [], skipped: [{ id: id('a'), rel: 'places/a.pdf', reason: 'drive-write-needed' }], drive: { ...notice, status: 'drive-write-needed', waiting: 1, needsFolder: [] } });
  const { page, row, sent } = await openDrive({ permission: 'read', items: [item('a', CATEGORIES.letGo, { rootName: 'cloud copy', inDrive: true })], answer: { [TOOL_NAMES.move]: refused } });
  await page.click('見分ける（');
  assert.equal(checkbox(page, row('a')).props.disabled, false);
  assert.equal(checkbox(page, row('a')).props.checked, true);
  await page.click('選んだ 1 件を移す内容を確かめる');
  const confirm = page.nodes().find((node) => node.type === 'fieldset' && page.text(node).includes('1 回だけ実行します'));
  assert.ok(page.text(confirm).includes(`Google ドライブの 1 件: ${notice.message}`), 'the page does not promise a move that will not happen');
  assert.ok(!sent.some((call) => call.tool === TOOL_NAMES.move));
  await page.click('承認して実行');
  assert.equal(JSON.stringify(sent.filter((call) => call.tool === TOOL_NAMES.move).map((call) => call.args.itemIds)), JSON.stringify([[id('a')]]));
  const said = page.text(page.nodes().find((node) => node.type === 'output' && page.text(node).includes('移していない')));
  assert.ok(said.includes(notice.message));
  assert.match(said, /候補フォルダへ移すためだけに使います/u);
  assert.match(said, /許可を受け取る入口は、まだありません/u);
  assert.ok(row('a'), 'the list stays as it was');
  assert.equal(checkbox(page, row('a')).props.disabled, false);
  assert.ok(!buttons(page).some((text) => text.includes('許可')));
});

void test('the size in the cloud is not shown when it is not known', async () => {
  for (const [cloudOnlyBytes, words] of [[0, '雲の上だけにある 2 件は、'], [42_000, '雲の上だけにある 2 件（約 42 KB）は、']]) {
    const { page, results } = await openPage({ answer: { [TOOL_NAMES.scanStatus]: () => ({ status: 'judged', done: 1, total: 1, items: ITEMS.slice(0, 1), next: 1, more: false, reportId: 'a'.repeat(24), message: '', cloudOnlyCount: 2, cloudOnlyBytes }) } });
    assert.ok(page.text(results()).includes(words), words);
  }
});

void test('R-10: with the permission to write, a file in Google Drive can be chosen; one Google could not confirm cannot', async () => {
  const { page, row } = await openDrive({ permission: 'write', items: [item('a', CATEGORIES.letGo, { rootName: 'My Drive' }), item('b', CATEGORIES.letGo, { rootName: 'My Drive', fixed: true })] });
  await page.click('見分ける（');
  assert.equal(checkbox(page, row('a')).props.disabled, false);
  assert.equal(checkbox(page, row('b')).props.disabled, true);
  assert.match(page.text(row('b')), /確かめられなかった/u);
  assert.ok(buttons(page).includes('選んだ 1 件を移す内容を確かめる'));
});

void test('when the candidate folder is not in Google Drive yet, the page says where to make it', async () => {
  const message = '0 件を移しました。フォルダを作ってから、もう一度押してください。';
  const drive = { ...driveNotice('write'), status: 'drive-folder-needed', waiting: 0, needsFolder: ['/Users/n/My Drive'], message };
  const { page } = await openPage({ answer: { [TOOL_NAMES.move]: () => ({ status: 'drive-folder-needed', message, moved: [], skipped: [{ id: id('a'), rel: 'a.pdf', reason: 'drive-no-folder' }], drive }) } });
  await page.click('選んだ 1 件を移す内容');
  await page.click('承認して実行');
  assert.match(page.text(), /フォルダを作る場所: \/Users\/n\/My Drive/u);
});

void test('a batch in Google Drive has no Finder button, and can still be moved back', async () => {
  const batches = [{ ...BATCHES[0], root: '/Users/n/My Drive', drive: true, askToEmpty: true }, BATCHES[1]];
  const { page } = await openPage({ look: false, answer: { [TOOL_NAMES.moves]: () => ({ status: 'listed', batches }) } });
  const rows = page.nodes(movedList(page)).filter((node) => node.type === 'li' && buttons(page, node).includes('このまとまりを元に戻す'));
  assert.equal(rows.length, 2);
  assert.doesNotMatch(page.text(rows[0]), /Finder/u);
  assert.ok(!page.text(rows[0]).includes(batches[0].batch), 'there is no folder of the batch');
  assert.ok(buttons(page, rows[1]).includes('Finder で開く'));
});

const ON_THIS_MAC = '中身は、この Mac の中だけで読みます。外の会社の AI は、その会社の機械の中で動くので、使うと中身を送る事になります。だから使いません。';
void test('W-7: the start says the content is read only in this Mac and why, before and after connecting; the results say no mail box was opened', async () => {
  const { page, results } = await openPage();
  assert.ok(page.text().includes(ON_THIS_MAC), 'after connecting');
  assert.ok(page.text(results()).includes('メールの箱の中は見ていません'));
  const before = screen({ fetch: async () => ({ status: 500 }), modules: { [RECORD_ID]: record, '@/lib/device': {}, '@/lib/mcp-hub': {} } }).mount('components/noah-letting-go.tsx');
  await before.flush();
  assert.ok(before.text().includes(ON_THIS_MAC), 'before connecting');
});

void test('R-11: no code of the tools opens a mail box: no mail server, and the folders of mail apps are refused', () => {
  for (const folder of ['toolkits/noah-letting-go/', 'toolkits/noah-letting-go/tools/'])
    for (const name of readdirSync(new URL(folder, ROOT)).filter((file) => file.endsWith('.mjs')))
      assert.doesNotMatch(read(`${folder}${name}`), /\bimaps?\b|\bpop3s?\b|node:(net|tls)\b|gmail|Library\/Mail|com\.apple\.mail|\.emlx|Envelope Index/iu, `${folder}${name}`);
  const home = '/Users/n';
  for (const path of ['Library/Mail', 'Library/Mail/V10', 'Library/Containers/com.apple.mail', 'Library/Group Containers/mail']) assert.equal(allowedFolder(`${home}/${path}`, { home, platform: 'darwin' }), false, path);
});

const doctorModel = (extra) => ({ running: true, version: '1', installed: [], use: null, recommend: null, better: null, sizeGB: null, vision: false, status: 'ready', message: null, hint: null, compared: false, note: null, smaller: [], usingSmaller: false, memoryTight: false, ...extra });
const radio = (page, label) => page.nodes(page.nodes().find((node) => node.type === 'label' && page.text(node).startsWith(label))).find((node) => node.type === 'input');

void test('R-03: when no 7B model runs here, the page says so, and a small one is used only after the person picks it', async () => {
  const smaller = [{ tag: 'own:4b', sizeGB: 3, installed: true }, { tag: 'own:2b', sizeGB: 2, installed: false }];
  const insufficient = 'この Mac では、足りるモデルが動きません。小さいモデルを使うかどうかは、あなたが選べます。';
  const doctor = () => ({ status: 'checked', rows: [], model: doctorModel({ status: 'insufficient', message: 'この Mac では、足りるモデルが動きません', hint: '小さいモデルを使うかどうかは、あなたが選べます。', installed: ['own:4b'], smaller }) });
  const scan = (args) => (args.model === 'auto' ? { status: 'model-insufficient', message: insufficient, smaller } : { status: 'started', jobId: `job-${'a'.repeat(24)}`, model: args.model });
  const { page, sent, results } = await openPage({ look: false, answer: { [TOOL_NAMES.doctor]: doctor, [TOOL_NAMES.scan]: scan } });
  assert.ok(page.text().includes(insufficient));
  assert.ok(page.text().includes('まだ入っていません。ターミナルで「ollama pull own:2b」'));
  assert.equal(page.nodes().filter((node) => node.type === 'label' && page.text(node).includes('own:4b')).length, 1, 'listed once');
  assert.equal(radio(page, '自動').props.checked, true);
  assert.equal(radio(page, 'own:4b').props.checked, false, 'nothing is picked for the person');
  await page.click('見分ける（');
  assert.equal(results(), undefined);
  assert.equal(radio(page, 'own:4b').props.checked, false);
  assert.ok(page.text().includes(insufficient));
  await page.change(radio(page, 'own:4b'), 'on');
  await page.click('見分ける（');
  assert.deepEqual(sent.filter((call) => call.tool === TOOL_NAMES.scan).map((call) => call.args.model), ['auto', 'ollama:own:4b']);
  assert.ok(results());
  assert.match(page.text(), /判定の AI: own:4b（この PC の中）/u);
});

void test('R-03: when the AI of this Mac is not running, the page says so and no look starts', async () => {
  const message = 'この Mac の AI を起動してください';
  const { page, sent, results } = await openPage({ look: false, answer: {
    [TOOL_NAMES.doctor]: () => ({ status: 'checked', rows: [], model: doctorModel({ running: false, status: 'not-running', message }) }),
    [TOOL_NAMES.scan]: () => ({ status: 'ollama-not-running', message: `${message}。` }),
  } });
  assert.ok(page.text().includes(message));
  await page.click('見分ける（');
  assert.ok(page.text().includes(message));
  assert.equal(results(), undefined);
  assert.ok(!sent.some((call) => call.tool === TOOL_NAMES.scanStatus));
});

void test('the automatic choice says how it is made, and that nothing was compared yet', async () => {
  const { page } = await openPage({ look: false, answer: { [TOOL_NAMES.doctor]: () => ({ status: 'checked', rows: [], model: doctorModel({ use: 'own:9b', installed: ['own:9b'], note: 'まだ比べていません', memoryTight: true }) }) } });
  assert.match(page.text(), /この PC で動く物の中から、比べて一番当たった物を使います。/u);
  assert.match(page.text(), /今使う物: own:9b（まだ比べていません）。今空いているメモリーより大きい/u);
  assert.doesNotMatch(page.text(), /小さいモデル（あなたが選んだ時/u);
});

void test('the scan tool answers model-insufficient with the small ones, and starts nothing', () => {
  const smaller = [{ tag: 'own:4b', sizeGB: 3, installed: true }];
  assert.deepEqual(modelProblem(Object.assign(new Error('足りるモデルが動きません。'), { code: 'MODEL_INSUFFICIENT', smaller })), { status: 'model-insufficient', writes: 'none', smaller, message: '足りるモデルが動きません。' });
});

void test('the page knows the same Google Drive folders as the Mac', () => {
  const unit = { exports: {} };
  const code = ts.transpileModule(read('components/noah-letting-go-types.ts'), { compilerOptions: { target: ts.ScriptTarget.ES2022, module: ts.ModuleKind.CommonJS } }).outputText;
  compileFunction(code, ['exports', 'require', 'module'])(unit.exports, () => record, unit);
  const home = '/Users/n';
  for (const rest of ['Documents', 'Library/CloudStorage/GoogleDrive-a/My Drive/x', 'Library/CloudStorage/Dropbox', 'My Drive', 'My Drive (sample)/x', 'マイドライブ'.normalize('NFD'), 'Google Drive', 'My Driveway', 'Documents/My Drive'])
    for (const path of [`~/${rest}`, `${home}/${rest}`]) assert.equal(unit.exports.inGoogleDrive(path), isGoogleDrivePath(`${home}/${rest}`, { home }), path);
  for (const path of ['/Volumes/GoogleDrive/My Drive', '/Volumes/Backup/2019']) assert.equal(unit.exports.inGoogleDrive(path), isGoogleDrivePath(path, { home }), path);
});

void test('every reason the Mac gives for not moving a file has words on the page', async () => {
  const reasons = new Set(read('toolkits/noah-letting-go/move.mjs').split('\n').filter((line) => /\breason:/u.test(line)).flatMap((line) => [...line.slice(line.indexOf('reason:')).matchAll(/(?<!=== )'([a-z]+(?:-[a-z]+)*)'/gu)].map((match) => match[1])));
  for (const known of ['missing', 'drive-not-confirmed', 'drive-shared', 'place-gone', 'original-place-taken', 'other-disk']) assert.ok(reasons.has(known), known);
  for (const reason of ['drive-write-needed', 'drive-no-folder', 'drive-folder-shared', 'drive-refused', 'drive-no-answer', 'original-folder-gone', 'person-kept']) reasons.add(reason);
  for (const category of Object.values(CATEGORIES)) if (category !== CATEGORIES.letGo) reasons.add(`category-${category}`);
  for (const reason of reasons) {
    const { page } = await openPage({ answer: { [TOOL_NAMES.move]: () => ({ status: 'nothing-moved', message: '0 件。', moved: [], skipped: [{ id: id('a'), rel: 'a.pdf', reason }] }) } });
    await page.click('選んだ 1 件を移す内容');
    await page.click('承認して実行');
    assert.match(page.text(), /移していない: a\.pdf（[^）]*[ぁ-ん][^）]*）/u, reason);
    assert.ok(!page.text().includes(reason), reason);
  }
});
