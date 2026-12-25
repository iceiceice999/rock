// 願いの入口（docs/services/noah-wish.md）の合格条件。通信しない計算だけを確かめる。
import assert from 'node:assert/strict';
import test from 'node:test';
import { noahFindNumber, noahReadNumber, noahWishChoices, noahWishDay, noahWishFold, noahWishHash } from '../lib/noah-wish-text.ts';
import { NOAH_INSTANT_IDS, NOAH_INSTANT_PARENTS, noahCraving, noahInstant, noahMenuPlan } from '../lib/noah-wish-instant.ts';
import { NOAH_DOORS, NOAH_DOOR_IDS, NOAH_WISH_HELPER_LIMIT, NOAH_WISH_NEED_IDS, noahIsEarnPhrase, noahReadWish, noahWishChips, noahWishObject } from '../lib/noah-wish.ts';

const friday = new Date(2026, 11, 4, 15, 30);
const first = (text, now = friday) => noahReadWish(text, now).helpers[0];

void test('言葉の下ごしらえ: かな・全角・数の書き方の違いをそろえる', () => {
  assert.equal(noahWishFold('ケーキ　食べたい！'), 'けーき食べたい');
  assert.equal(noahWishHash('a'), noahWishHash('a'));
  assert.notEqual(noahWishHash('a'), noahWishHash('b'));
  assert.equal(noahWishDay(friday), '2026-12-04');
  for (const [text, value] of [['1万2千', 12000], ['１２，０００', 12000], ['一万五千', 15000], ['1.2万', 12000], ['3千', 3000], ['二十', 20], ['2千5百', 2500], ['十五', 15]]) {
    assert.equal(noahReadNumber(text), value, text);
  }
  assert.equal(noahReadNumber('abc'), null);
  assert.equal(noahFindNumber('1万2千円を4人で', '円'), 12000);
  assert.equal(noahFindNumber('1万2千円を4人で', '人|名'), 4);
  assert.equal(noahFindNumber('みんなで', '人|名'), null);
});

void test('迷っている候補を取り出す: 言葉の中の「か」「と」では割らない', () => {
  const cases = [
    ['カレーかラーメンかどっちにしよう', ['カレー', 'ラーメン']], ['カレーとラーメンどっちがいい？', ['カレー', 'ラーメン']], ['赤か青か緑', ['赤', '青', '緑']],
    ['おかしかケーキ', ['おかし', 'ケーキ']], ['とんかつかカレー', ['とんかつ', 'カレー']], ['映画、カフェ、散歩 で迷ってる', ['映画', 'カフェ', '散歩']],
    ['お昼はパスタかうどんか', ['パスタ', 'うどん']], ['ハワイ or 沖縄', ['ハワイ', '沖縄']], ['行くか行かないか', ['行く', '行かない']],
    ['ラーメンかおにぎり', ['ラーメン', 'おにぎり']], ['うどんかそばかパスタ', ['うどん', 'そば', 'パスタ']], ['みかんかりんご', ['みかん', 'りんご']],
  ];
  for (const [text, expected] of cases) assert.deepEqual(noahWishChoices(text), expected, text);
  assert.deepEqual(noahWishChoices('カレー'), []);
});

void test('その場で答える Agent は 12 個。どれも、同じ日に同じ言葉なら同じ答えを返す', () => {
  assert.equal(NOAH_INSTANT_IDS.length, 12);
  const samples = { pick: 'カレーかラーメンかどっち', list: '洗濯、買い物、メールの返事', split: '1万2千円を4人で', days: 'クリスマスまであと何日', menu: '3日分の献立',
    snack: '甘いもの食べたい', letter: '田中さんに飲み会を断る', breath: '落ち着きたい', pack: '2泊3日の温泉旅行', cards: 'apple りんご、river 川', clean: '掃除', timer: '3分' };
  for (const id of NOAH_INSTANT_IDS) {
    const a = noahInstant(id, samples[id], friday), b = noahInstant(id, samples[id], new Date(2026, 11, 4, 9, 0));
    assert.ok(a && !a.ask, `${id} は答えを作れる`);
    assert.ok(a.blocks.length > 0 && a.title && a.speak, id);
    assert.ok(a.speak.split('。').filter(Boolean).length <= 2, `${id} の声は 2 文以内`);
    if (id !== 'snack') assert.deepEqual(a, b, `${id} は、同じ日なら同じ答え`);
  }
  assert.equal(noahInstant('unknown', 'x', friday), null);
  for (const [child, parents] of Object.entries(NOAH_INSTANT_PARENTS)) for (const parent of parents) assert.ok(NOAH_INSTANT_IDS.includes(parent) && parent !== child);
});

void test('わりかん: 割り切れる時、端数が出る時、足りない言葉を 1 問だけ聞く時', () => {
  assert.equal(noahInstant('split', '1万2千円を4人で割り勘', friday).blocks[0].text, '1人 3,000円');
  const odd = noahInstant('split', '9800円を3人で', friday);
  assert.equal(odd.blocks[0].text, '1人 3,300円');
  assert.match(odd.copy, /100円 あまります/);
  assert.match(odd.copy, /1人 3,266円 ずつ。足りない 2円/);
  assert.equal(noahInstant('split', '5000円わりかん', friday).ask, '何人で分けますか？');
  assert.match(noahInstant('split', '4人でわりかん', friday).ask, /合計はいくら/);
});

void test('あと何日: 日付・祝い事・曜日を読み、過ぎた日付は次の年にする', () => {
  assert.match(noahInstant('days', 'クリスマスまであと何日', friday).speak, /あと21日/);
  assert.equal(noahInstant('days', '3月14日は何曜日', friday).blocks[0].text, '日曜日');
  assert.match(noahInstant('days', '来週の金曜まで何日', friday).speak, /あと7日/);
  assert.match(noahInstant('days', '2027年1月1日まで', friday).speak, /あと28日/);
  assert.match(noahInstant('days', '11月3日まで', friday).blocks[0].note, /2027年11月3日/);
  assert.match(noahInstant('days', '今日は何日', friday).speak, /12月4日（金）/);
});

void test('こんだて: 日数と条件を守り、同じ種類の主菜を続けない', () => {
  const week = noahMenuPlan('一週間の献立 魚なし 時短', friday);
  assert.equal(week.length, 7);
  assert.ok(week.every((day) => day.main.kind !== 'fish' && day.main.minutes <= 20));
  assert.equal(new Set(week.map((day) => day.main.name)).size, 7);
  for (let index = 1; index < week.length; index++) assert.notEqual(week[index].main.kind, week[index - 1].main.kind);
  assert.ok(noahMenuPlan('子どもと食べる3日分', friday).every((day) => !day.main.spicy));
  assert.equal(noahMenuPlan('献立', friday).length, 3);
  const result = noahInstant('menu', '3日分の献立', friday);
  assert.ok(result.blocks.some((block) => block.kind === 'list' && block.check && /買い物/.test(block.title)));
});

void test('たべたい: 言葉の向きを読み、無ければ時間で決める。季節に合わない物は出さない', () => {
  assert.equal(noahCraving('甘いもの食べたい', friday).craving, 'sweet');
  assert.equal(noahCraving('なんか食べたい', new Date(2026, 11, 4, 23, 30)).craving, 'light');
  const winter = noahInstant('snack', '甘いもの食べたい', friday);
  assert.doesNotMatch(winter.copy, /かき氷|アイスクリーム/);
  assert.equal(winter.blocks[1].items.length, 2);
});

void test('てがみ・やること・もちもの・タイマー・たんごカード', () => {
  const letter = noahInstant('letter', '田中さんに飲み会を断る', friday);
  assert.match(letter.blocks[0].text, /^田中さん\n\n飲み会の件/);
  assert.match(letter.copy, /Noah は送信しません/);
  assert.ok(noahInstant('letter', '手紙', friday).ask);
  assert.deepEqual(noahInstant('list', '洗濯して、買い物行って、あとメールの返事、それから請求書を出す', friday).blocks[0].items, ['洗濯する', '買い物行って', 'メールの返事', '請求書を出す']);
  assert.deepEqual(noahInstant('list', '今日やることは洗濯と買い物', friday).blocks[0].items, ['洗濯', '買い物']);
  assert.match(noahInstant('pack', '2泊3日の温泉旅行の持ち物', friday).copy, /下着 2 組[\s\S]*■ 温泉/);
  assert.equal(noahInstant('pack', '日帰り 海', friday).title, '日帰りのもちもの');
  assert.equal(noahInstant('timer', '1時間半', friday).blocks[0].seconds, 5400);
  assert.equal(noahInstant('timer', 'カップラーメン', friday).blocks[0].seconds, 180);
  assert.ok(noahInstant('timer', 'タイマー', friday).ask);
  assert.deepEqual(noahInstant('cards', '単語カードにして apple=りんご, river=川', friday).blocks[0].cards, [{ front: 'apple', back: 'りんご' }, { front: 'river', back: '川' }]);
});

void test('願いを読む: 暮らしの言葉から、答えの近い係が 1 番目に名乗り出る', () => {
  const instant = [
    ['甘いもの食べたい', 'snack'], ['お腹すいた', 'snack'], ['なんか食べたい', 'snack'], ['カレーかラーメンかどっちにしよう', 'pick'], ['カレーかラーメンか', 'pick'],
    ['1万2千円を4人で割り勘', 'split'], ['1万2千円を4人で', 'split'], ['3分タイマー', 'timer'], ['クリスマスまであと何日', 'days'], ['3日分の献立', 'menu'], ['晩ごはん何にしよう', 'menu'],
    ['眠れない', 'breath'], ['疲れた', 'breath'], ['2泊3日の温泉旅行の持ち物', 'pack'], ['掃除したい', 'clean'], ['田中さんに飲み会を断る', 'letter'], ['先生にお礼のメール', 'letter'],
    ['やること、洗濯と買い物とメールの返事', 'list'], ['洗濯して、買い物行って、あとメールの返事', 'list'], ['apple りんご、river 川を覚えたい', 'cards'],
  ];
  for (const [text, id] of instant) assert.deepEqual(first(text), { kind: 'instant', id }, text);
  const doors = [
    ['カレー食べたい', 'map', 'カレー'], ['近くのカフェ', 'map', 'カフェ'], ['渋谷のカフェ行きたい', 'map', '渋谷のカフェ'], ['この辺でランチ', 'map', 'ランチ'], ['トイレどこ', 'map', 'トイレ'],
    ['東京駅までの行き方', 'route', '東京駅'], ['新宿まで何分', 'route', '新宿'], ['今日の天気', 'search', '今日の天気'], ['傘いる？', 'search', '今日の天気'],
    ['ワイヤレスイヤホンが欲しい', 'shop', 'ワイヤレスイヤホン'], ['母の日のプレゼント', 'shop', '母の日のプレゼント'], ['ジャズ聞きたい', 'video', 'ジャズ'], ['猫の動画見たい', 'video', '猫の動画'],
    ['「お疲れ様です」を英語で何て言う', 'translate', 'お疲れ様です'], ['ありがとうを英語で', 'translate', 'ありがとう'], ['インボイス制度って何', 'search', 'インボイス制度って何'], ['頭が痛い', 'map', '内科'], ['歯が痛い', 'map', '歯医者'],
  ];
  for (const [text, id, query] of doors) {
    const helper = first(text);
    assert.equal(helper.kind, 'door', text);
    assert.equal(helper.id, id, text);
    assert.equal(helper.query, query, text);
    assert.ok(helper.href.startsWith('https://'), text);
  }
  assert.match(first('ありがとうを韓国語で').href, /tl=ko/);
});

void test('願いを読む: 仕事と学びは棚へ。係がいない願いは「作ってほしい物」に入る', () => {
  for (const [text, query] of [['長い記事を要約したい', '要約'], ['プレゼンの資料を作りたい', 'スライド'], ['会議の議事録を作りたい', '議事録'], ['ロゴを作りたい', '画像'],
    ['動画を編集したい', '動画'], ['競合を調査したい', '調査'], ['副業で稼ぎたい', '稼げる'], ['お金が欲しい', '稼げる'], ['確定申告どうしよう', '税']]) {
    const reading = noahReadWish(text, friday);
    assert.deepEqual(reading.helpers[0], { kind: 'shelf', query }, text);
    assert.deepEqual(reading.helpers.at(-1), { kind: 'eve' }, text);
  }
  for (const text of ['彼女が欲しい', '時間が欲しい', 'うちの犬がかわいい', '宇宙に行きたい']) {
    const reading = noahReadWish(text, friday);
    assert.equal(reading.need, null, text);
    assert.equal(reading.unmet, true, text);
    assert.deepEqual(reading.helpers.map((helper) => helper.kind), ['shelf', 'door', 'eve'], text);
  }
  assert.deepEqual(noahReadWish('自分のエージェントを作りたい', friday).helpers, [{ kind: 'eve' }]);
  assert.equal(noahReadWish('毎朝ニュースをまとめて送って', friday).need, 'make');
  const keep = noahReadWish('牛乳買うの覚えておいて', friday);
  assert.equal(keep.keep, true);
  assert.deepEqual(keep.helpers, []);
  assert.deepEqual(noahReadWish('   ', friday).helpers, []);
});

void test('願いを読む: つらい気持ちと体調は、遊びの答えを出さず、公式の窓口と注意だけを出す', () => {
  for (const text of ['死にたい', 'もう消えたい', '生きるのがつらい']) {
    const reading = noahReadWish(text, friday);
    assert.equal(reading.need, 'crisis', text);
    assert.equal(reading.helpers.length, 1);
    assert.equal(reading.helpers[0].href, 'https://www.mhlw.go.jp/mamorouyokokoro/');
    assert.match(reading.note, /119 か 110/);
  }
  const sick = noahReadWish('頭が痛い', friday);
  assert.match(sick.note, /体調の助言をしません/);
  assert.ok(sick.helpers.every((helper) => helper.kind !== 'instant'));
  assert.match(noahReadWish('確定申告どうしよう', friday).note, /お金の助言をしません/);
});

void test('願いを読む: 係は 7 つまで。同じ言葉と同じ時刻なら、同じ並び。外の入口は 9 種類の公式の頁だけ', () => {
  const texts = ['英語を勉強したい', '2泊3日の温泉旅行の持ち物', 'やること、洗濯と買い物とメールの返事', '晩ごはん何にしよう', 'カレー食べたい'];
  for (const text of texts) {
    const reading = noahReadWish(text, friday);
    assert.ok(reading.helpers.length >= 1 && reading.helpers.length <= NOAH_WISH_HELPER_LIMIT, text);
    assert.deepEqual(reading, noahReadWish(text, friday), text);
    assert.equal(new Set(reading.helpers.map((helper) => JSON.stringify(helper))).size, reading.helpers.length, text);
  }
  assert.equal(NOAH_DOOR_IDS.length, 9);
  const hosts = new Set(NOAH_DOOR_IDS.map((id) => new URL(NOAH_DOORS[id].href('テスト 1')).hostname));
  assert.deepEqual([...hosts].sort(), ['ja.wikipedia.org', 'search.rakuten.co.jp', 'translate.google.com', 'www.amazon.co.jp', 'www.google.com', 'www.mhlw.go.jp', 'www.youtube.com']);
  for (const id of NOAH_DOOR_IDS) assert.doesNotMatch(NOAH_DOORS[id].href('テスト'), /tag=|affiliate|scid=|utm_/, `${id} に紹介料の印を付けない`);
  assert.ok(NOAH_WISH_NEED_IDS.length >= 40);
  assert.equal(new Set(NOAH_WISH_NEED_IDS).size, NOAH_WISH_NEED_IDS.length);
});

void test('願いの言葉から、物の名前を取り出す', () => {
  for (const [text, object] of [['ワイヤレスイヤホンが欲しいな', 'ワイヤレスイヤホン'], ['ねえ、ジャズ聞きたい', 'ジャズ'], ['甘いもの食べたい', '甘いもの'], ['数学の宿題がわからない', '数学の宿題がわからない'], ['トイレどこ', 'トイレ']]) {
    assert.equal(noahWishObject(text), object, text);
  }
});

void test('今の時間の例は、朝・昼・午後・夕方・夜のどれも 5 つで、押せばその場で叶う', () => {
  for (const hour of [6, 11, 15, 18, 23, 2]) {
    const now = new Date(2026, 11, 4, hour, 0);
    const chips = noahWishChips(now);
    assert.equal(chips.length, 5, `${hour} 時`);
    assert.equal(new Set(chips).size, 5, `${hour} 時`);
    for (const chip of chips) {
      const reading = noahReadWish(chip, now), helper = reading.helpers[0];
      assert.ok(helper && (helper.kind === 'door' || (helper.kind === 'instant' && !noahInstant(helper.id, chip, now).ask)), `${hour} 時「${chip}」`);
      assert.equal(reading.unmet, false, chip);
    }
  }
});

void test('声: 端末の中だけで聞き取る。外の音声認識には切り替えず、使えない時は理由を返す', async () => {
  const { NOAH_VOICE_TEXT, startNoahWishVoice } = await import('../lib/noah-wish-voice.ts');
  const none = { heard() {}, ended() {} };
  await assert.rejects(() => startNoahWishVoice(undefined, none), { message: NOAH_VOICE_TEXT.unsupported });
  // 古い作りのブラウザ（端末の中で処理する印が無い）は、始めない。
  let remoteStarted = false;
  class Remote { static available = async () => 'available'; start() { remoteStarted = true; } abort() {} }
  await assert.rejects(() => startNoahWishVoice(Remote, none), { message: NOAH_VOICE_TEXT.unsupported });
  assert.equal(remoteStarted, false);
  const engines = [];
  const make = (availability) => class Local {
    static asked = [];
    static available = async (options) => { Local.asked.push(options); return availability; };
    processLocally = false; lang = ''; continuous = true; interimResults = false; onresult = null; onerror = null; onend = null; started = 0; aborted = 0;
    constructor() { engines.push(this); }
    start() { this.started++; } abort() { this.aborted++; }
  };
  // 言葉のデータが無い時は、勝手に落とさずに、始めない。
  await assert.rejects(() => startNoahWishVoice(make('downloadable'), none), { message: NOAH_VOICE_TEXT.unprepared });
  assert.equal(engines.at(-1).started, 0);
  const Ready = make('available');
  const heard = [], ended = [];
  const stop = await startNoahWishVoice(Ready, { heard: (text, final) => heard.push([text, final]), ended: (message) => ended.push(message) });
  const engine = engines.at(-1);
  assert.deepEqual(Ready.asked, [{ langs: ['ja-JP'], processLocally: true }]);
  assert.deepEqual([engine.processLocally, engine.lang, engine.continuous, engine.started], [true, 'ja-JP', false, 1]);
  engine.onresult({ resultIndex: 0, results: [{ isFinal: false, 0: { transcript: '甘いもの' } }] });
  engine.onresult({ resultIndex: 0, results: [{ isFinal: true, 0: { transcript: '甘いもの食べたい' } }] });
  assert.deepEqual(heard, [['甘いもの', false], ['甘いもの食べたい', true]]);
  engine.onend();
  assert.deepEqual(ended, [undefined]);
  stop();
  assert.equal(ended.length, 1, '終わりは 1 回だけ知らせる');
  // 何も聞き取れずに終わった時は、理由を知らせる。
  const quiet = [];
  await startNoahWishVoice(Ready, { heard() {}, ended: (message) => quiet.push(message) });
  engines.at(-1).onerror({ error: 'no-speech' });
  assert.deepEqual(quiet, [NOAH_VOICE_TEXT.failed]);
});

void test('Eve への受け渡し: 願いの言葉は、新しい会話の下書きに 1 回だけ入り、何も送らない', async () => {
  const { screen } = await import('./fixtures/noah/screen.mjs');
  const { NOAH_WISH_EVE_KEY } = await import('../lib/noah-wish-store.ts');
  const local = await import('../lib/eve-chat-local.ts');
  const modules = {
    '@/lib/eve-chat': await import('../lib/eve-chat.ts'), '@/lib/noah-engineering-eve': await import('../lib/noah-engineering-eve.ts'),
    '@/lib/eve-engineering-navigation': await import('../lib/eve-engineering-navigation.ts'), '@/lib/noah-cloud-contract': await import('../lib/noah-cloud-contract.ts'),
    '@/lib/owner-intent': await import('../lib/owner-intent.ts'), './noah-ready-detail': { default: () => null },
    // 会話の保存先（IndexedDB）だけを、空の物に差し替える。前の会話があっても、願いの時は新しい会話にする。
    '@/lib/eve-chat-local': { ...local, eveLocalStore: () => ({ list: async () => [{ id: 'old', title: '前の会話', updatedAt: 1 }], get: async (owner) => ({ ...local.newEveChat(owner), id: 'old', draft: '前の下書き' }), save: async (chat) => chat }) },
  };
  const wish = '「宇宙に行きたい」を叶える Agent を作りたいです。';
  const ui = screen({ storage: { [NOAH_WISH_EVE_KEY]: wish }, modules,
    fetch: async ({ url }) => (url === '/api/noah/eve-chat' ? { body: { ownerScope: `owner-v1:${'a'.repeat(64)}`, available: true } } : { status: 404, body: {} }) });
  const page = ui.mount('components/noah-engineering-eve.tsx', {});
  await page.flush();
  assert.equal(page.find('textarea')[0].props.value, wish);
  assert.equal(ui.storage.has(NOAH_WISH_EVE_KEY), false, '入れた後で消す');
  assert.deepEqual(ui.calls.filter((call) => call.method !== 'GET'), []);
  // 次に開いた時は、前の会話の下書きに戻る。
  const again = ui.mount('components/noah-engineering-eve.tsx', {});
  await again.flush();
  assert.equal(again.find('textarea')[0].props.value, '前の下書き');
});

void test('「稼ぎたい」の一言: 開いている時だけ、登録情報でできる事（earn）が 1 つ目、棚の検索が 2 つ目に来る', () => {
  for (const text of ['稼ぎたい', '副業したい', 'お金ほしい', '副業で稼ぎたい', 'お金が欲しい', '収入を増やしたい', '月に少しでも稼ぎたい', '収入増やしたい', 'お金もっとほしい', '稼ぎたい？', '稼ぎたいんだけど', '副業がしたい', '楽して稼ぎたいな', 'Eve、稼ぎたい', 'お金ない', 'お金がない']) {
    const open = noahReadWish(text, friday, { earn: 'ready' });
    assert.deepEqual(open.helpers.slice(0, 2), [{ kind: 'earn' }, { kind: 'shelf', query: '稼げる' }], text);
    assert.equal(open.unmet, false, text);
    // 閉じている時は、今までと同じ。earn のほかの並びも変わらない。
    const closed = noahReadWish(text, friday);
    assert.deepEqual(closed, noahReadWish(text, friday, { earn: undefined }), text);
    assert.equal(open.say, 'あなたの登録情報でできる事を、選びました。', text);
    assert.equal(noahReadWish(text, friday, { earn: 'start' }).say, '今、始められる事を選びました。', text);
    assert.deepEqual(closed.helpers[0], { kind: 'shelf', query: '稼げる' }, text);
    assert.equal(closed.say, '稼ぐ仕事を手伝う Agent を探します。', text);
    assert.equal(closed.unmet, true, text);
    assert.deepEqual(open.helpers.slice(1), closed.helpers, text);
    assert.equal(noahIsEarnPhrase(text), true, text);
  }
});

void test('「稼ぎたい」の一言: ほかの行き先がある言葉は、開いていても今の行き先のまま', () => {
  for (const text of ['転職したい', '求人を探して', '履歴書を書きたい', '節約したい', '確定申告どうしよう', '甘いもの食べたい', 'ワイヤレスイヤホンが欲しい', '死にたい', '彼女が欲しい', '']) {
    assert.deepEqual(noahReadWish(text, friday, { earn: 'ready' }), noahReadWish(text, friday), text);
    assert.ok(noahReadWish(text, friday, { earn: 'ready' }).helpers.every((helper) => helper.kind !== 'earn'), text);
    assert.equal(noahIsEarnPhrase(text), false, text);
  }
  // 型（棚の検索の行き先）は今のまま。稼ぎ方の部品を出す条件だけを狭くする（2026-12-25 の見直しで流した文）。
  for (const text of ['副業したくない', '副業は禁止されてる', 'もう稼ぎたいとは思わない', '副業がばれた時どうする？', 'メルカリに出品したい', '出品の説明文を直して', '集客したい', 'お客さんが増えない', '収入が減った',
    'お金ほしいって言う子どもへの返事', '商品を売りたいお客さん向けのアプリ', '稼ぎたくない', '稼ぎたいけど不安', '稼ぎたい人を集めたい', '子どもが稼ぎたい']) {
    assert.equal(noahIsEarnPhrase(text), false, text);
    assert.deepEqual(noahReadWish(text, friday, { earn: 'ready' }), noahReadWish(text, friday), text);
  }
  for (const text of ['稼ぎたい', '副業したい', 'お金がほしい', '月に少しでも稼ぎたい', '稼ぎたいです。', '  稼ぎたい！ ', '月５万円くらい稼ぎたい', '家で稼ぎたいな', 'AIで稼ぎたい', '稼ぎたいんだけど何からやればいい', 'お金をもっと欲しい', '収入をもっと増やしたい', '収入もっと増やしたい']) assert.equal(noahIsEarnPhrase(text), true, text);
  // ほかの型の言葉が混ざっても、開いている時は earn。閉じている時は、今までの型（やる事の一覧）のまま。
  const start = '稼ぎたいんだけど何からやればいい';
  assert.deepEqual(noahReadWish(start, friday, { earn: 'ready' }).helpers.slice(0, 2), [{ kind: 'earn' }, { kind: 'shelf', query: '稼げる' }]);
  assert.equal(noahReadWish(start, friday).need, 'list');
  // 40 字の意地悪な言葉でも、10 ミリ秒以内（混んだ機械の揺れを除くため、5 回のうち一番速い回で見る）。
  for (const piece of ['㋀に', '月に1', '1', '1,', '少しでも', 'お金', '副業で', '、', 'もっと', '稼ぎたい', '〜', '私も1万円']) {
    const text = piece.repeat(40).slice(0, 39);
    for (const word of [text, `${text}x`]) {
      const best = Math.min(...Array.from({ length: 5 }, () => { const started = performance.now(); noahIsEarnPhrase(word); return performance.now() - started; }));
      assert.ok(best < 10, `${piece}: ${best}`);
    }
  }
  assert.equal(noahIsEarnPhrase(`稼ぎたい。${'店の在庫と注文を毎朝まとめる係がほしい。'.repeat(3)}`), false, '長い相談は、一言ではない');
});
