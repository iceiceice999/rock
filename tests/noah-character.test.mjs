// 係の顔・めぐり・たまった物（docs/noah/wish-design-20261204.md の 5・6 章、docs/services/noah-wish.md の 4 章）。
import assert from 'node:assert/strict';
import test from 'node:test';
import { NOAH_CHARACTER_H, NOAH_CHARACTER_W, NOAH_DOOR_SPRITE, NOAH_TEMPERS, NOAH_TEMPER_VIEW, noahCharacter, noahCharacterOf, noahGenes, noahStage, noahTemperOf } from '../lib/noah-character.ts';
import { NOAH_LIFE_DAYS, NOAH_SHELF_SLOTS, noahLifeState, noahShelfSlots } from '../lib/noah-life.ts';
import { NOAH_WISH_EMPTY, NOAH_WISH_KEEP_LIMIT, noahWishCheck, noahWishDemand, noahWishDone, noahWishHabits, noahWishKeep, noahWishLoad, noahWishOpen, noahWishParse, noahWishRemove, noahWishSave, noahWishUse } from '../lib/noah-wish-store.ts';
import { noahReadWish } from '../lib/noah-wish.ts';
import { NOAH_INSTANT_IDS, NOAH_INSTANT_PARENTS } from '../lib/noah-wish-instant.ts';

const DAY = 86_400_000;

void test('係の顔は 12 × 11 点。同じ ID は同じ顔で、目は必ず体の中の穴', () => {
  const ids = Array.from({ length: 400 }, (_, index) => `mcp-registry:agent-${index}`);
  const looks = new Set();
  for (const id of ids) {
    const character = noahCharacterOf(id);
    assert.deepEqual(character, noahCharacterOf(id));
    assert.equal(character.sprite.length, NOAH_CHARACTER_H);
    for (const row of character.sprite) { assert.equal(row.length, NOAH_CHARACTER_W); assert.match(row, /^[#o.]+$/); }
    assert.ok(character.eyes.length >= 2);
    for (const [x, y] of [...character.eyes, ...character.mouth]) {
      assert.equal(character.sprite[y][x], 'o');
      assert.equal(character.sprite[y][x - 1] === '.' || character.sprite[y][x + 1] === '.', false, `${id} の穴が体の外に出ている`);
    }
    assert.ok(character.tone >= 0 && character.tone < 8);
    looks.add(character.sprite.join('\n') + character.tone);
  }
  assert.ok(looks.size >= 150, `400 体で ${looks.size} 種類`);
  assert.equal(NOAH_DOOR_SPRITE.length, NOAH_CHARACTER_H);
  assert.ok(NOAH_DOOR_SPRITE.every((row) => row.length === NOAH_CHARACTER_W));
});

void test('親のある係は、体を 1 人目の親から、耳を最後の親から受け継ぐ', () => {
  const genes = Object.fromEntries(NOAH_INSTANT_IDS.filter((id) => !NOAH_INSTANT_PARENTS[id]).map((id) => [id, noahGenes(id)]));
  for (const [child, parents] of Object.entries(NOAH_INSTANT_PARENTS)) {
    const inherited = noahGenes(child, parents.map((id) => genes[id]));
    assert.equal(inherited.body, genes[parents[0]].body, child);
    const last = genes[parents.at(-1)].ears;
    if (!(inherited.body === 'drop' && last !== 'none' && last !== 'knot')) assert.equal(inherited.ears, last, child);
    assert.doesNotThrow(() => noahCharacter(inherited));
  }
});

void test('性格は、事実から決まる。作り話の性格は付けない', () => {
  assert.deepEqual(noahTemperOf({ users: 5, tools: 20, section: 'ran', oneTap: true }), { temper: 'popular', fact: { text: '{count} 人が接続しています', count: 5 } });
  assert.deepEqual(noahTemperOf({ users: 1, tools: 12, section: 'ran', oneTap: true }), { temper: 'handy', fact: { text: '道具が {count} 個あります', count: 12 } });
  assert.equal(noahTemperOf({ users: 1, tools: 7, section: 'ran', oneTap: true }).temper, 'quick');
  assert.equal(noahTemperOf({ section: 'ran', oneTap: false }).temper, 'steady');
  assert.equal(noahTemperOf({ run: 'space', external: true }).temper, 'open');
  assert.equal(noahTemperOf({ run: 'key' }).temper, 'careful');
  assert.equal(noahTemperOf({ run: 'mac' }).temper, 'homebody');
  assert.deepEqual(noahTemperOf({ section: 'new' }), { temper: 'rookie', fact: { text: 'Noah では、まだ動かしていません' } });
  assert.equal(NOAH_TEMPERS.length, 10);
  for (const temper of NOAH_TEMPERS) assert.ok(NOAH_TEMPER_VIEW[temper].label && NOAH_TEMPER_VIEW[temper].line.endsWith('。'));
  assert.deepEqual([0, 1, 3, 10].map(noahStage), ['egg', 'kid', 'grown', 'veteran']);
});

void test('めぐり: 使われない係は眠るだけで、消えない。生まれて 7 日と、動いている組み合わせの部品は守る', () => {
  const now = Date.UTC(2026, 11, 4);
  const used = (firstDaysAgo, lastDaysAgo) => ({ uses: 3, first: now - firstDaysAgo * DAY, last: now - lastDaysAgo * DAY });
  assert.equal(noahLifeState(undefined, now), 'new');
  assert.equal(noahLifeState(used(100, 3), now), 'active');
  assert.equal(noahLifeState(used(100, NOAH_LIFE_DAYS.drowsy), now), 'drowsy');
  assert.equal(noahLifeState(used(100, NOAH_LIFE_DAYS.asleep), now), 'asleep');
  assert.equal(noahLifeState(used(200, NOAH_LIFE_DAYS.fossil), now), 'fossil');
  assert.equal(noahLifeState(used(5, 5), now), 'active');
  assert.equal(noahLifeState(used(200, 150), now, true), 'active');
  // 使えば、その場で起きる。
  assert.equal(noahLifeState({ ...used(200, 150), last: now }, now), 'active');
});

void test('棚の場所は 7 つ（常連 5 ＋ 新人 2）。新人は実績が無くても出る。眠っている係は出ない', () => {
  assert.deepEqual(NOAH_SHELF_SLOTS, { regular: 5, rookie: 2 });
  const proven = Array.from({ length: 9 }, (_, index) => ({ id: `p${index}`, proven: true, score: 100 - index }));
  const rookies = Array.from({ length: 4 }, (_, index) => ({ id: `r${index}`, proven: false, score: 10 - index }));
  const { shown, resting } = noahShelfSlots([...proven, ...rookies]);
  assert.deepEqual(shown, ['p0', 'p1', 'p2', 'p3', 'p4', 'r0', 'r1']);
  assert.equal(shown.length + resting.length, 13);
  assert.deepEqual(noahShelfSlots([...proven.slice(0, 2), ...rookies]).shown, ['p0', 'p1', 'r0', 'r1', 'r2', 'r3']);
  assert.deepEqual(noahShelfSlots(proven).shown.length, 7);
  const sleepy = noahShelfSlots([{ id: 'a', proven: true, score: 9, state: 'asleep' }, { id: 'b', proven: true, score: 1 }, { id: 'c', proven: true, score: 5, state: 'fossil' }]);
  assert.deepEqual(sleepy, { shown: ['b'], resting: ['a', 'c'] });
  assert.deepEqual(noahShelfSlots([{ id: 'x', proven: true, score: 1 }, { id: 'y', proven: false, score: 1 }, { id: 'z', proven: true, score: 1 }], { regular: 1, rookie: 1 }).shown, ['x', 'y']);
});

void test('たまった物: 願いをとっておき、同じ日の同じ言葉は増やさない。つらい気持ち・体調・お金の相談は、とっておかない', () => {
  const at = new Date(2026, 11, 4, 15, 30);
  let state = NOAH_WISH_EMPTY;
  state = noahWishKeep(state, noahReadWish('3日分の献立', at), at);
  state = noahWishKeep(state, noahReadWish('宇宙に行きたい', at), at);
  state = noahWishKeep(state, noahReadWish('３日分の献立', new Date(2026, 11, 4, 18, 0)), new Date(2026, 11, 4, 18, 0));
  assert.equal(state.kept.length, 2);
  assert.equal(state.kept[0].text, '3日分の献立');
  assert.equal(state.kept[0].first, 'menu');
  assert.deepEqual(state.kept[0].days, ['2026-12-04']);
  assert.deepEqual(noahWishDemand(state).map((item) => item.text), ['宇宙に行きたい']);
  assert.deepEqual(noahWishOpen(state).map((item) => item.text), ['3日分の献立']);
  for (const text of ['死にたい', '頭が痛い', '眠れない', '確定申告どうしよう', '   ']) assert.equal(noahWishKeep(state, noahReadWish(text, at), at), state, text);
  const id = state.kept[0].id;
  state = noahWishCheck(state, id, '鶏もも肉', true);
  state = noahWishCheck(state, id, '卵', true);
  state = noahWishCheck(state, id, '卵', false);
  assert.deepEqual(state.kept[0].checks, ['鶏もも肉']);
  state = noahWishKeep(state, noahReadWish('3日分の献立', at), at);
  assert.deepEqual(state.kept[0].checks, ['鶏もも肉'], '言い直しても、印は残る');
  state = noahWishDone(state, id, true);
  assert.deepEqual(noahWishOpen(state), []);
  assert.equal(noahWishRemove(state, id).kept.length, 1);
  // 次の日に同じ言葉を言うと、増えずに上へ移り、済みの印と一覧の印は外れる（今日の分として、もう一度出す）。
  const tomorrow = new Date(2026, 11, 5, 16, 0);
  const again = noahWishKeep(state, noahReadWish('3日分の献立', tomorrow), tomorrow);
  assert.equal(again.kept.length, 2);
  assert.deepEqual([again.kept[0].days, again.kept[0].done, again.kept[0].checks], [['2026-12-04', '2026-12-05'], false, undefined]);
  state = noahWishUse(noahWishUse(state, 'menu', 1000), 'menu', 5000);
  assert.deepEqual(state.uses.menu, { uses: 2, first: 1000, last: 5000 });
});

void test('たまった物: 上限は 60 件。壊れた保存は空から始める。保存できないブラウザでも止まらない', () => {
  let state = NOAH_WISH_EMPTY;
  for (let index = 0; index < NOAH_WISH_KEEP_LIMIT + 5; index++) {
    const at = new Date(2026, 0, 1 + index, 12, 0);
    state = noahWishKeep(state, noahReadWish(`近くのカフェ ${index}`, at), at);
    if (index === 0) state = noahWishDone(state, state.kept[0].id, true);
  }
  assert.equal(state.kept.length, NOAH_WISH_KEEP_LIMIT);
  assert.ok(!state.kept.some((item) => item.text === '近くのカフェ 0'), '済んだ古い物から外す');
  assert.deepEqual(noahWishParse(JSON.stringify(state)), state);
  for (const raw of [null, '', '{', '[]', '{"version":2,"kept":[],"uses":{}}', '{"version":1,"kept":"x","uses":{}}']) assert.equal(noahWishParse(raw), NOAH_WISH_EMPTY);
  assert.deepEqual(noahWishParse('{"version":1,"kept":[{"id":1}],"uses":{"a":{"uses":"x"}}}'), NOAH_WISH_EMPTY);
  assert.deepEqual(noahWishParse('{"version":1,"kept":[{"id":"a","text":"x","at":1,"need":null,"first":null,"done":false,"unmet":false}],"uses":{}}').kept, [], '言った日の無い記録は読まない');
  const broken = { getItem() { throw Error('blocked'); }, setItem() { throw Error('blocked'); } };
  assert.equal(noahWishLoad(broken), NOAH_WISH_EMPTY);
  assert.equal(noahWishSave(broken, state), false);
  assert.equal(noahWishSave(undefined, state), false);
  const memory = new Map(), storage = { getItem: (key) => memory.get(key) ?? null, setItem: (key, value) => void memory.set(key, value) };
  assert.equal(noahWishSave(storage, state), true);
  assert.deepEqual(noahWishLoad(storage), state);
});

void test('いつもの願い: 近い時間に、別の日に 2 回以上言った言葉だけを、先に出す', () => {
  let state = NOAH_WISH_EMPTY;
  const say = (text, day, hour) => { const at = new Date(2026, 10, day, hour, 0); state = noahWishKeep(state, noahReadWish(text, at), at); };
  say('3日分の献立', 20, 17); say('3日分の献立', 27, 18); say('甘いもの食べたい', 28, 15); say('近くのカフェ', 21, 9); say('近くのカフェ', 22, 9);
  assert.deepEqual(noahWishHabits(state, new Date(2026, 11, 4, 17, 30)), ['3日分の献立']);
  assert.deepEqual(noahWishHabits(state, new Date(2026, 11, 4, 9, 30)), ['近くのカフェ']);
  assert.deepEqual(noahWishHabits(state, new Date(2026, 11, 4, 15, 0)), []);
  assert.deepEqual(noahWishHabits(state, new Date(2026, 11, 4, 3, 0)), []);
});

void test('Noah の小さな Agent 12 個は、名前・性格・例・顔を持ち、例の言葉はそのまま頼める', async () => {
  const { NOAH_WISH_CAST, noahCastCharacter, noahCastOrder } = await import('../lib/noah-wish-cast.ts');
  const { noahInstant } = await import('../lib/noah-wish-instant.ts');
  const now = new Date(2026, 11, 4, 15, 30);
  const faces = new Set();
  for (const id of NOAH_INSTANT_IDS) {
    const member = NOAH_WISH_CAST[id];
    assert.ok(member.name && member.does.endsWith('。') && NOAH_TEMPERS.includes(member.temper), id);
    assert.ok(!noahInstant(id, member.example, now).ask, `${id} の例「${member.example}」は答えを作れる`);
    if (member.auto) assert.ok(!noahInstant(id, '', now).ask, `${id} は言葉が無くても答えを出せる`);
    else assert.ok(noahInstant(id, '', now).ask, `${id} は、足りない事を 1 問だけ聞く`);
    const face = noahCastCharacter(id);
    faces.add(face.sprite.join('\n'));
    assert.deepEqual(face, noahCastCharacter(id));
  }
  assert.equal(faces.size, 12, '12 個の顔は全部違う');
  // 子は、親の体を受け継ぐ。
  assert.equal(noahCastCharacter('menu').genes.body, noahCastCharacter('pick').genes.body);
  assert.equal(noahCastCharacter('clean').genes.ears, noahCastCharacter('timer').genes.ears);
  for (const hour of [6, 11, 15, 18, 23]) {
    const order = noahCastOrder(new Date(2026, 11, 4, hour));
    assert.deepEqual([...order].sort(), [...NOAH_INSTANT_IDS].sort(), `${hour} 時`);
  }
  assert.equal(noahCastOrder(now)[0], 'snack');
});
