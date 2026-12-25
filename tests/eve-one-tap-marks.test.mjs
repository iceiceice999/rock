// 進み方の印を 1 組にそろえる（W-eve-search-to-build-10。R-eve-search-to-build-10）。
// 記録 docs/precedents/rulings/eve-search-to-build.md の 8 章の 11 と、Agent を作る画面の記録の W-4 の表を確かめる。
import test from 'node:test';
import assert from 'node:assert/strict';
import { screen } from './fixtures/noah/screen.mjs';
import * as chatProtocol from '../lib/eve-chat.ts';
import * as local from '../lib/eve-chat-local.ts';
import * as guidance from '../lib/noah-engineering-eve.ts';
import * as intent from '../lib/owner-intent.ts';
import { EVE_MAKE_KEY, EVE_MAKE_TTL_MS } from '../lib/eve-make-handoff.ts';
import { EVE_ONE_TAP_STEPS, eveOneTapMarks } from '../lib/eve-one-tap.ts';
import { NOAH_MESSAGES } from '../lib/noah-i18n.ts';

const scope = await intent.ownerScopeFor('eve-one-tap-marks'), now = Date.UTC(2026, 11, 25);
const plan = { name: '期限一覧', summary: '請求書の期限をまとめる', input: '請求書の文。例：A社 1月10日', outcome: '期限の一覧', acceptance: '「期限」を含む。10行以内', steps: [{ agentId: null, role: '整理', output: '一覧' }] };

void test('印は 4 つで、名前は「聞く・確かめ方・部品・作って試す」。5 つの言葉に訳がある', () => {
  assert.deepEqual([...EVE_ONE_TAP_STEPS], ['聞く', '確かめ方', '部品', '作って試す']);
  for (const step of EVE_ONE_TAP_STEPS) assert.equal(NOAH_MESSAGES[step]?.length, 5, step);
});

void test('光らせるのは、本当に終わった工程だけ（Agent を作る画面の記録の W-4 の表のとおり）', () => {
  // 流れの段: 0=まだ・1=言葉を送った（Eve が質問を返した）・2=設計した・3=作った・4=試して通った。
  assert.deepEqual([0, 1, 2, 3, 4].map(eveOneTapMarks), [0, 0, 3, 3, 4]);
  for (const done of [0, 1, 2, 3, 4]) {
    const ui = screen({ now }), page = ui.mount('components/eve-one-tap-progress.tsx', { view: { done, state: 'running', remakes: 0 }, refusal: null, disabled: false, onNext() {} });
    const items = page.find('li');
    assert.deepEqual(items.map(node => page.text(node).split(' · ')[0]), ['聞く', '確かめ方', '部品', '作って試す']);
    assert.equal(items.filter(node => node.props['data-done'] === true).length, eveOneTapMarks(done), String(done));
    // 印は、前から順に付く。今の工程は、最初の「まだ」の 1 つ。
    assert.deepEqual(items.map(node => node.props['data-done']), [0, 1, 2, 3].map(index => index < eveOneTapMarks(done)));
    assert.deepEqual(items.map(node => node.props['aria-current']).filter(Boolean), done >= 4 ? [] : ['step']);
    assert.equal(items.findIndex(node => node.props['aria-current'] === 'step'), done >= 4 ? -1 : eveOneTapMarks(done));
  }
  // 作っただけ・試しただけ（通っていない）では、「作って試す」は光らない。
  assert.equal(eveOneTapMarks(3), 3);
});

function eve({ open = true, ticket = true, trial = 'まとめました' } = {}) {
  const store = new Map();
  const ui = screen({ now, search: '?step=create&lang=ja' + (ticket ? '&make=1' : ''), storage: ticket ? { [EVE_MAKE_KEY]: JSON.stringify({ token: '11111111-1111-4111-8111-111111111111', words: '請求書の期限を一覧にしたい', expiresAt: now + EVE_MAKE_TTL_MS }) } : {},
    modules: { '@/lib/noah-engineering-eve': guidance, '@/lib/owner-intent': intent, '@/lib/eve-chat': chatProtocol,
      '@/components/eve-one-tap': { useEveOneTap: () => ({ open, extensionId: null }) },
      '@/lib/eve-chat-local': { ...local, eveLocalStore: () => ({ list: async owner => [...store.values()].filter(c => c.owner === owner), get: async (_owner, id) => store.get(id) ?? null, save: async value => { const row = { ...value, revision: value.revision + 1 }; store.set(value.id, structuredClone(row)); return row; } }) } },
    fetch({ method, url, body }) {
      if (url.startsWith('/api/noah/eve-chat')) return method === 'GET' ? { body: { ownerScope: scope, available: true } } : { body: { ownerScope: scope, reply: '案です。', plan, candidates: [] } };
      if (url === '/api/noah/personal-agents') return { body: { ownerScope: scope, agent: { id: body.id } } };
      if (body?.action === 'connect') return { body: { ownerScope: scope, connection: { id: 'connection', state: 'connected' } } };
      if (body?.action === 'start') return { body: { ownerScope: scope, job: { id: body.jobId, state: 'returned', result: { text: trial } } } };
      throw Error('想定しない通信 ' + method + ' ' + url);
    } });
  const page = ui.mount('components/noah-engineering-eve.tsx', { emptyDraft: true });
  return { ui, page, sets: () => page.nodes().filter(node => node.props['data-eve-one-tap']).length, strips: () => page.nodes().filter(node => node.props['aria-label'] === '開発の流れ').length,
    designs: () => page.nodes().filter(node => node.props['data-eve-proposal'] !== undefined).length };
}

void test('受入 11: 1 回押しで作っている間、Eve の画面に出る進み方の印は 1 組だけ', async () => {
  const s = eve(); await s.page.flush();
  // 設計案が 2 つ（最初の設計と、作り直した設計）会話に出ていても、印は下の 1 組だけ。
  assert.equal(s.designs(), 2); assert.equal(s.sets(), 1); assert.equal(s.strips(), 0);
  const set = s.page.nodes().find(node => node.props['data-eve-one-tap']);
  assert.deepEqual(s.page.nodes(set).filter(node => node.type === 'li' && 'data-done' in node.props).map(node => s.page.text(node).split(' · ')[0]), ['聞く', '確かめ方', '部品', '作って試す']);
  assert.equal(s.page.nodes().filter(node => node.type === 'li' && 'data-done' in node.props).length, 4, '画面の全部で、印は 4 つ');
});

void test('1 回押しの流れが出ていない時（ふつうの相談・設定が閉じている時）は、今の画面のまま', async () => {
  for (const options of [{ open: false }, { open: true, ticket: false }]) {
    const s = eve(options); await s.page.flush();
    assert.equal(s.sets(), 0, JSON.stringify(options));
    await s.page.change(s.page.find('textarea').at(-1), '請求書の期限を一覧にしたい');
    await s.page.submit(s.page.find('form')[0]);
    assert.equal(s.designs(), 1); assert.equal(s.strips(), 1, '設計案の中の「開発の流れ」は、今のまま出る');
    assert.equal(s.sets(), 0);
    assert.equal(s.page.text(s.page.nodes().find(node => node.props['aria-label'] === '開発の流れ')), '相談設計接続テストBuild稼働');
  }
});
