// 1 回押しで作っている番の控え（W-eve-search-to-build-9。lib/eve-make-run.ts）。
// 画面を閉じても、次に開いた時に、同じ番号で続きから進めるための、この端末だけの記録。言葉は入れない。
import test from 'node:test';
import assert from 'node:assert/strict';
import { EVE_MAKE_BACK_NOTE, EVE_MAKE_CLOSED_NOTE, EVE_MAKE_CLOSE_MS, EVE_MAKE_FIRST_STEP_MS, EVE_MAKE_LONG_MS, EVE_MAKE_RUN_KEY, eveMakeRunBack, eveMakeRunClear, eveMakeRunClosed, eveMakeRunDrop, eveMakeRunLong, eveMakeRunOf, eveMakeRunParse, eveMakeRunPut, eveMakeRunRead } from '../lib/eve-make-run.ts';

const id = n => `00000000-0000-4000-8000-${String(n).padStart(12, '0')}`, now = Date.UTC(2026, 11, 25, 3);
const base = { v: 1, owner: 'scope-a', chat: id(1), startedAt: now, done: 3, state: 'running', remakes: 0, designId: id(2), agentId: id(3), jobId: id(4), needs: [{ kind: 'include', word: '期限' }, { kind: 'maxLines', count: 10 }] };
const device = () => { const map = new Map(); return { map, getItem: key => map.get(key) ?? null, setItem: (key, value) => { map.set(key, String(value)); }, removeItem: key => { map.delete(key); } }; };

void test('数字は記録の候補のとおり（1 秒・10 分・24 時間）', () => {
  assert.deepEqual([EVE_MAKE_FIRST_STEP_MS, EVE_MAKE_LONG_MS, EVE_MAKE_CLOSE_MS], [1000, 600_000, 86_400_000]);
  assert.equal(eveMakeRunLong(now, now + EVE_MAKE_LONG_MS - 1), false); assert.equal(eveMakeRunLong(now, now + EVE_MAKE_LONG_MS), true);
  assert.equal(eveMakeRunClosed(now, now + EVE_MAKE_CLOSE_MS), false); assert.equal(eveMakeRunClosed(now, now + EVE_MAKE_CLOSE_MS + 1), true);
});

void test('控えは、番号・段・合格条件だけ。知らない欄（言葉など）は、書かない・読まない', () => {
  const store = device();
  assert.equal(eveMakeRunPut(store, { ...base, words: '秘密の検索の言葉', plan: { name: '秘密' }, sent: '秘密の依頼の文' }), true);
  const saved = store.map.get(EVE_MAKE_RUN_KEY);
  assert.doesNotMatch(saved, /秘密|words|plan|sent/u);
  assert.deepEqual(Object.keys(JSON.parse(saved)).sort(), ['agentId', 'chat', 'designId', 'done', 'jobId', 'needs', 'owner', 'remakes', 'startedAt', 'state', 'v']);
  assert.deepEqual(eveMakeRunRead(store), base);
  eveMakeRunClear(store); assert.equal(eveMakeRunRead(store), null);
});

void test('会話の番の控えを消す時は、その会話の番の物だけを消す', () => {
  const store = device(); eveMakeRunPut(store, base);
  eveMakeRunDrop(store, id(9)); assert.deepEqual(eveMakeRunRead(store), base, '別の会話の番の控えは残る');
  eveMakeRunDrop(store, base.chat); assert.equal(eveMakeRunRead(store), null);
  eveMakeRunDrop(store, base.chat); eveMakeRunDrop(null, base.chat);
});

void test('形の違う控え・置き場が無い時は、控えが無い時と同じ', () => {
  for (const bad of [null, '', '{', '[]', { ...base, v: 2 }, { ...base, owner: '' }, { ...base, chat: 'x' }, { ...base, startedAt: 'now' }, { ...base, done: 5 }, { ...base, done: 1.5 }, { ...base, state: 'done' }, { ...base, next: 'open' },
    { ...base, remakes: -1 }, { ...base, jobId: '../x' }, { ...base, designId: 7 }, { ...base, needs: 'x' }, { ...base, needs: [{ kind: 'include' }] }, { ...base, needs: [{ kind: 'maxLines', count: 'x' }] }, { ...base, missing: [{ kind: 'weird' }] }, { ...base, acceptance: '' }])
    assert.equal(eveMakeRunParse(typeof bad === 'string' || bad === null ? bad : JSON.stringify(bad)), null, JSON.stringify(bad));
  assert.equal(eveMakeRunRead(null), null); assert.equal(eveMakeRunPut(null, base), false);
  const broken = { getItem() { throw Error('読めない'); }, setItem() { throw Error('書けない'); }, removeItem() { throw Error('消せない'); } };
  assert.equal(eveMakeRunRead(broken), null); assert.equal(eveMakeRunPut(broken, base), false); eveMakeRunClear(broken);
});

void test('今の進み具合から控えを作る。終わった番・番号の無い時は、作らない', () => {
  const at = { owner: 'scope-a', chat: id(1), startedAt: now, designId: id(2), agentId: id(3), jobId: id(4), needs: base.needs };
  assert.deepEqual(eveMakeRunOf({ done: 3, state: 'running', remakes: 0 }, at), base);
  assert.equal(eveMakeRunOf({ done: 4, state: 'running', remakes: 0 }, at), null, '試験に通った番は、残さない');
  assert.equal(eveMakeRunOf(null, at), null);
  assert.equal(eveMakeRunOf({ done: 0, state: 'running', remakes: 0 }, { ...at, chat: null }), null);
  assert.equal(eveMakeRunOf({ done: 0, state: 'running', remakes: 0 }, { ...at, owner: undefined }), null);
  // 合格条件の文は、設計の文と違う時（前の条件を残して書き直した時）だけ持つ。
  assert.equal('acceptance' in eveMakeRunOf({ done: 2, state: 'running', remakes: 1 }, { ...at, acceptance: '「期限」を含む', designAcceptance: '「期限」を含む' }), false);
  assert.equal(eveMakeRunOf({ done: 2, state: 'running', remakes: 1 }, { ...at, acceptance: '「期限」と「一覧」を含む。', designAcceptance: '「一覧」を含む' }).acceptance, '「期限」と「一覧」を含む。');
  const stopped = eveMakeRunOf({ done: 3, state: 'stopped', remakes: 1, next: 'remake', missing: [{ kind: 'include', word: '期限' }], note: '理由' }, at);
  assert.deepEqual([stopped.next, stopped.missing], ['remake', [{ kind: 'include', word: '期限' }]]);
  assert.equal('note' in stopped, false);
});

void test('次に開いた時: 試した回の番号があれば、新しく試さずに結果を読む。それ以外は、止まった段から 1 回押して進む', () => {
  assert.deepEqual(eveMakeRunBack(base, now + 60_000), { kind: 'read', view: { done: 3, remakes: 0, state: 'running' } });
  // 試す前に閉じた（Agent はある・回の番号は無い）。
  assert.deepEqual(eveMakeRunBack({ ...base, jobId: undefined }, now).view, { done: 3, remakes: 0, state: 'stopped', next: 'trial', note: EVE_MAKE_BACK_NOTE });
  // 作っている途中で閉じた（設計はある・Agent はまだ）。
  assert.deepEqual(eveMakeRunBack({ ...base, done: 2, agentId: undefined, jobId: undefined }, now).view, { done: 2, remakes: 0, state: 'stopped', next: 'build', note: EVE_MAKE_BACK_NOTE });
  // 設計が届く前に閉じた。言葉を送る所から。開いただけでは送らない（押す所を 1 つ出す）。
  for (const done of [0, 1]) assert.deepEqual(eveMakeRunBack({ ...base, done, designId: undefined, agentId: undefined, jobId: undefined }, now), { kind: 'view', view: { done, remakes: 0, state: 'stopped', next: 'send', note: EVE_MAKE_BACK_NOTE } });
  // 設計の番号が端末の会話に無い時（呼ぶ側が番号を外す）は、段が進んでいても、言葉を送る所から。
  assert.deepEqual(eveMakeRunBack({ ...base, designId: undefined, agentId: undefined, jobId: undefined }, now).view, { done: 1, remakes: 0, state: 'stopped', next: 'send', note: EVE_MAKE_BACK_NOTE });
  // Eve の質問を待っていた時は、そのまま。
  assert.deepEqual(eveMakeRunBack({ ...base, done: 1, state: 'ask', designId: undefined, agentId: undefined, jobId: undefined }, now), { kind: 'view', view: { done: 1, remakes: 0, state: 'ask' } });
  // 止まっていた時は、同じ「次」を出す。足りなかった所も残す。
  const stopped = eveMakeRunBack({ ...base, state: 'stopped', remakes: 1, next: 'remake', missing: [{ kind: 'include', word: '期限' }] }, now);
  assert.deepEqual(stopped, { kind: 'view', view: { done: 3, remakes: 1, state: 'stopped', next: 'remake', missing: [{ kind: 'include', word: '期限' }], note: EVE_MAKE_BACK_NOTE } });
  assert.equal(eveMakeRunBack({ ...base, state: 'full', next: 'trial', agentId: undefined, jobId: undefined }, now).view.next, 'build', '番号が残っている所までしか、進めない');
  assert.equal(eveMakeRunBack({ ...base, state: 'full', next: 'build', designId: undefined, agentId: undefined, jobId: undefined }, now).view.next, 'send');
});

void test('24 時間（候補）を過ぎた番は、どの段でも「できませんでした」と理由を出して閉じる', () => {
  for (const run of [base, { ...base, done: 0, designId: undefined, agentId: undefined, jobId: undefined }, { ...base, state: 'stopped', next: 'remake' }, { ...base, state: 'ask', done: 1 }]) {
    const back = eveMakeRunBack(run, now + EVE_MAKE_CLOSE_MS + 1);
    assert.equal(back.kind, 'closed'); assert.equal(back.view.note, EVE_MAKE_CLOSED_NOTE); assert.equal(back.view.state, 'stopped');
    assert.equal('next' in back.view, false, '閉じた番には、押す所を出さない');
    assert.match(back.view.note, /できませんでした/u);
  }
  assert.equal(eveMakeRunBack(base, now + EVE_MAKE_CLOSE_MS).kind, 'read');
});
