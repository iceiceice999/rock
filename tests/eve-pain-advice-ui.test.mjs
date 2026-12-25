// 1 回押しで作る流れ（EVE_MAKE_ONE_TAP）で、作る前に負の台帳を待つ間の画面（W-noah-data-commons-5。R-noah-data-commons-03）。
// データのために、開発を止めない。待つ間に本人が押しても、作るのは 1 回で、最後まで進む。通信は作り物。
import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { screen } from './fixtures/noah/screen.mjs';
import * as chatProtocol from '../lib/eve-chat.ts';
import * as eveLocal from '../lib/eve-chat-local.ts';
import * as painAdvice from '../lib/eve-pain-advice.ts';
import * as intent from '../lib/owner-intent.ts';
import { EVE_MAKE_KEY, EVE_MAKE_TTL_MS } from '../lib/eve-make-handoff.ts';
import { evePainCardKey } from '../lib/eve-pain-intake.ts';
import { NOAH_MESSAGES } from '../lib/noah-i18n.ts';
import { noahPartCapability } from '../lib/noah-part-cards.ts';

const NOW = Date.parse('2026-12-25T00:00:00Z'), scope = await intent.ownerScopeFor('eve-pain-advice-ui');
const NEED = 'ネットでシャツを買う時、サイズが合うか分からない';
const card = JSON.parse(readFileSync(new URL('../data/noah-part-cards.json', import.meta.url), 'utf8')).cards.find((item) => item.name === 'FitCard');
const want = noahPartCapability(card).produces;
const reuse = { want, action: 'reuse', route: { key: evePainCardKey(card), runs: 4, accepted: 4, evidence: 'owner-accept', expectedMinor: 0 }, people: 4, solvedPeople: 4 };
const plan = { name: 'サイズ確認', summary: '寸法を比べる', input: '寸法。例：胸囲 90', outcome: '一覧', acceptance: '「寸法」を含む', steps: [{ agentId: null, role: '整理', output: '一覧' }] };
const ONLY_WAIT = 'このまま待つだけです。ほかに押す物はありません。';
const WITH_NOTE = 'このまま待てば、作り終わります。上の「先に試す」は、押さなくてもかまいません。';
const BUILD = 'この設計で自分用Agentを作る', SAVE = '設計案をNoahの下書きに保存';

/** 札で来た画面を、台帳の返事を待っている所で止める。release(body) で、台帳が答える。 */
async function waiting({ holdBuild = false } = {}) {
  const store = new Map(), order = [];
  let release;
  const reply = new Promise((resolve) => { release = resolve; });
  const lib = { ...painAdvice, evePainAdvice: (asked) => { order.push('ledger'); return reply.then((body) => painAdvice.evePainAdvice(asked, { fetch: async () => Response.json(body) })); } };
  const ui = screen({ now: NOW, search: '?make=1', storage: { [EVE_MAKE_KEY]: JSON.stringify({ token: '11111111-1111-4111-8111-111111111111', words: NEED, expiresAt: NOW + EVE_MAKE_TTL_MS }) }, modules: {
    '@/lib/eve-chat': chatProtocol, '@/lib/eve-pain-advice': lib, '@/components/eve-one-tap': { useEveOneTap: () => ({ open: true, extensionId: null }) },
    '@/lib/eve-chat-local': { ...eveLocal, eveLocalStore: () => ({ list: async () => [...store.values()], get: async (_owner, id) => store.get(id) ?? null, save: async (value) => { const row = { ...value, revision: value.revision + 1 }; store.set(value.id, structuredClone(row)); return row; } }) },
  }, fetch({ method, url, body }) {
    if (url.startsWith('/api/noah/eve-chat')) { if (method === 'POST') order.push('chat'); return { body: method === 'GET' ? { ownerScope: scope, available: true } : { ownerScope: scope, reply: '案です。', plan, candidates: [] } }; }
    if (url === '/api/noah/personal-agents') { if (!body.trialJobId) order.push('build'); return { body: { ownerScope: scope, agent: { id: body.id } } }; }
    // 保存は、少し長くかかる。鍵が無いと、この間に台帳が答えて、作る所が止まる。
    if (url.startsWith('/api/noah/drafts/')) { order.push('save'); return new Promise((resolve) => { setTimeout(() => resolve({ body: {} }), 50); }); }
    if (body?.action === 'connect') return { body: { ownerScope: scope, connection: { id: 'c', state: 'connected' } } };
    // 試す所で止めると、作っている間の文が見える。
    const state = holdBuild ? { state: 'running' } : { state: 'returned', result: { text: '寸法の一覧' } };
    if (url.startsWith('/api/noah/cloud-agents')) return { body: { ownerScope: scope, job: { id: body?.jobId ?? new URL(url, 'https://avoado.si').searchParams.get('job'), ...state } } };
    throw Error('想定しない通信 ' + method + ' ' + url);
  } });
  const page = ui.mount('components/noah-engineering-eve.tsx', { emptyDraft: true });
  await page.flush();
  assert.deepEqual(order, ['chat', 'ledger'], '台帳を待っていて、まだ作っていない');
  return { ui, page, order, release };
}

/** 待つ間に、作るボタン・送信・下書きの保存を押す。描き直す前の 1 押しも、押せない印に頼らず確かめる。 */
async function pressAll({ page }) {
  const build = page.find('button', BUILD)[0];
  assert.equal(build.props.disabled, true, '作るボタンは押せない');
  assert.equal(page.find('textarea').at(-1).props.disabled, true, '言葉の欄も閉じている');
  await assert.rejects(page.click(BUILD), /押せません/u);
  await assert.rejects(page.click(SAVE), /押せません/u);
  build.props.onClick(); await page.flush();
  // 欄が空だと、鍵が無くても送られない。言葉が入った形で、送信も確かめる。
  page.find('textarea').at(-1).props.onChange({ target: { value: '短くして' } }); await page.flush();
  assert.equal(page.find('textarea').at(-1).props.value, '短くして');
  await page.submit(page.find('form').at(-1));
  // 作るボタンと送信は「進行中」の印でも閉じる。保存は busy だけを見るので、ここが空いていた。最後に押し、終わるのを待たずに戻る。
  page.find('button', SAVE)[0].props.onClick();
}
function finished({ ui, page, order }) {
  assert.deepEqual(order, ['chat', 'ledger', 'build'], '相談も作るのも 1 回だけ');
  assert.equal(ui.visits.length, 1); assert.match(ui.visits[0], /^\/noah\/engineering\?personal=/u);
  assert.equal(page.nodes().filter((node) => node.props.role === 'alert').length, 0);
  assert.doesNotMatch(page.text(), /返答を受け取れませんでした/u);
}

void test('台帳を待つ間に作るボタン・送信・保存を押しても、作るのは 1 回で、最後まで進む', async () => {
  const s = await waiting();
  await pressAll(s);
  s.release(reuse); await s.page.flush();
  finished(s);
});

void test('台帳が 2 秒返事をしない時も、待つ間に押した分で止まらず、鍵を解いて作る', async () => {
  const s = await waiting();
  await pressAll(s);
  await s.page.tick(2_000);
  finished(s);
  assert.equal(s.page.nodes().filter((node) => 'data-eve-pain-advice' in node.props).length, 0);
});

void test('知らせが出ている時だけ、進み具合の文は「ほかに押す物はありません」と言わない', async () => {
  for (const [body, shown, hidden, notes] of [[reuse, WITH_NOTE, ONLY_WAIT, 1], [{ want, action: 'build', row: null }, ONLY_WAIT, WITH_NOTE, 0]]) {
    const s = await waiting({ holdBuild: true });
    assert.ok(s.page.text().includes(ONLY_WAIT), '待つ間は、まだ知らせが無い');
    s.release(body); await s.page.flush();
    assert.equal(s.page.nodes().filter((node) => 'data-eve-pain-advice' in node.props).length, notes);
    assert.ok(s.page.text().includes(shown)); assert.equal(s.page.text().includes(hidden), false);
  }
  assert.equal(NOAH_MESSAGES[WITH_NOTE]?.length, 5); assert.ok(NOAH_MESSAGES[WITH_NOTE].every((value) => value.trim()));
});
