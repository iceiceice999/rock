// 公開への同意の印と、取り消し（W-noah-data-commons-2 の画面の側。決まり R-noah-data-commons-02）。
import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { screen } from './fixtures/noah/screen.mjs';
import * as painIntake from '../lib/eve-pain-intake.ts';
import * as partCards from '../lib/noah-part-cards.ts';
import * as painWords from '../lib/noah-pain-words.ts';
import * as localSpeech from '../lib/mini-local-speech.ts';
import { noahPainInput } from '../lib/noah-pain-ledger.ts';
import { NOAH_OPEN_DATA_LIMITS } from '../lib/noah-open-data.ts';
import { NOAH_OPEN_CONSENT_MESSAGES } from '../lib/noah-i18n-open-consent.ts';
import { noahTranslate } from '../lib/noah-i18n.ts';

const read = (path) => readFileSync(new URL(`../${path}`, import.meta.url), 'utf8');
const cards = painIntake.evePainCards(JSON.parse(read('data/noah-part-cards.json')).cards);
const modules = { '@/lib/eve-pain-intake': painIntake, '@/lib/noah-part-cards': partCards, '@/lib/noah-pain-words': painWords, '@/lib/mini-local-speech': localSpeech };
const SCOPE = 'owner-v1:test';
const MINE = '/api/noah/pain-ledger?view=mine';
const LIMIT = '1 日に記録できるのは 50 道までです。明日また押せます。';

/** 困りごとの見本を押して、「消えた」「消えなかった」が出た所まで進める。 */
async function pain(props, { ledger = { body: { recorded: true, rows: [] } }, mine = { status: 401, body: { error: 'x' } }, locale } = {}) {
  const ui = screen({ modules, locale, fetch: async ({ url }) => (url === '/api/noah/profile' ? { body: { ownerScope: SCOPE } } : url === MINE ? mine : typeof ledger === 'function' ? ledger() : ledger) });
  const page = ui.mount('components/noah-pain-entrance.tsx', { cards, ...props });
  await page.click(painWords.NOAH_PAIN_EXAMPLES[0]);
  const box = () => page.find('input').find((node) => node.props.type === 'checkbox');
  const check = (checked) => { box().props.onChange({ target: { checked } }); page.render(); };
  const sent = () => ui.calls.filter((call) => call.url === '/api/noah/pain-ledger').map((call) => bodyOf(call));
  return { ui, page, box, check, sent };
}
const bodyOf = (call) => (typeof call.body === 'string' ? JSON.parse(call.body) : call.body);

void test('印は初めは入っていない。印なしでも記録でき、同意は送らない', async () => {
  const { page, box, sent } = await pain({ openData: true });
  assert.equal(box().props.checked, false);
  await page.click('消えた');
  assert.equal(sent().length, 1);
  assert.notEqual(sent()[0].openConsent, true);
  assert.equal(noahPainInput(sent()[0]).accepted, true, 'サーバーが受ける形');
  assert.match(page.text(), /「消えた」と記録しました/u);
});

void test('印を入れた時だけ openConsent: true を送る。外せば送らない', async () => {
  const { page, box, check, sent } = await pain({ openData: true });
  check(true);
  assert.equal(box().props.checked, true);
  await page.click('消えなかった');
  check(false);
  await page.click('消えた');
  assert.deepEqual(sent().map((body) => [body.accepted, body.openConsent === true]), [[false, true], [true, false]]);
  assert.equal(noahPainInput(sent()[0]).openConsent, true, 'サーバーが受ける形');
});

void test('別の困りごとに移ったら、印は外れる', async () => {
  const { page, box, check } = await pain({ openData: true });
  check(true);
  await page.click(painWords.NOAH_PAIN_EXAMPLES[1]);
  assert.equal(box().props.checked, false);
});

void test('設定が閉の時は、印も同意の文も出ない。記録は今までどおり', async () => {
  for (const props of [{}, { openData: false }]) {
    const { page, box, sent } = await pain(props);
    assert.equal(box(), undefined);
    assert.doesNotMatch(page.text(), /みんなの表/u);
    await page.click('消えた');
    assert.deepEqual(Object.keys(sent()[0]).sort(), ['accepted', 'expectedMinor', 'routeKey', 'want']);
  }
});

void test('頁は、入口と同じ読み方で設定を読み、開くたびに渡す', () => {
  const page = read('app/noah/pain/page.tsx');
  assert.match(page, /noahOpenDataEnabled\(env /u);
  assert.match(page, /openData=\{openData\}/u);
  assert.match(page, /export const dynamic = 'force-dynamic'/u);
});

void test('同意の前の文: 出る物・人数の下限・外し方・写された表からは消せない事が、印より前にある', async () => {
  const { page, box } = await pain({ openData: true });
  const nodes = page.nodes();
  const note = nodes.find((node) => node.props.id === box().props['aria-describedby']);
  const text = page.text(note);
  assert.match(text, /型・使った道・「消えた」と「消えなかった」の数だけ/u);
  assert.ok(text.includes(`${NOAH_OPEN_DATA_LIMITS.minPeople} 人以上`));
  assert.match(text, /いつでも、「成果データ」の画面から外せます/u);
  assert.match(text, /すでに人が書き写した物からは消せません/u);
  assert.ok(nodes.indexOf(note) < nodes.indexOf(box()));
  // 案内の行き先に、外すボタンの節がある。
  assert.equal(page.find('a', '「成果データ」の画面を開く')[0].props.href, '/noah/saved?tab=results#noah-open-consent');
  assert.match(read('components/noah-open-consent-withdraw.tsx'), /id="noah-open-consent"/u);
  assert.match(read('components/noah-saved.tsx'), /<NoahOpenConsentWithdraw \/>/u);
});

void test('1 日の上限（429）の文を、そのまま出す', async () => {
  const { page } = await pain({ openData: true }, { ledger: { status: 429, body: { error: LIMIT } } });
  await page.click('消えた');
  assert.ok(page.find('p').some((node) => node.props.role === 'alert' && page.text(node) === LIMIT));
});

const withdraw = (fetch, locale) => { const ui = screen({ modules, fetch, locale }); return { ui, page: ui.mount('components/noah-open-consent-withdraw.tsx') }; };

void test('外すボタン: 押すまで通信せず、決まった本文と見出しを送り、済んだ事を出す。もう一度押せる', async () => {
  const { ui, page } = withdraw(async ({ url }) => ({ body: url === '/api/noah/profile' ? { ownerScope: SCOPE } : { withdrawn: true } }));
  await page.flush();
  assert.equal(ui.calls.length, 0);
  await page.click('みんなの表から外す');
  const post = ui.calls.at(-1);
  assert.deepEqual([post.method, post.url, bodyOf(post)], ['POST', '/api/noah/pain-ledger', { action: 'withdraw-open-consent' }]);
  assert.equal(post.headers['X-Rock-Owner-Scope'], SCOPE);
  assert.equal(post.headers['Content-Type'], 'application/json');
  const done = page.text(page.find('output'));
  assert.match(done, /次の読み取りから消えます/u);
  assert.doesNotMatch(page.text(), /10 分|次の集計/u);
  assert.match(done, /すでに人が書き写した物からは消せません/u);
  await page.click('みんなの表から外す');
  assert.equal(ui.calls.filter((call) => call.method === 'POST').length, 2);
});

void test('外せなかった時は、済んだと言わない', async () => {
  const cases = [
    [async ({ url }) => (url === '/api/noah/profile' ? { body: { ownerScope: SCOPE } } : { status: 503, body: { error: '負の台帳を開けません。' } }), /負の台帳を開けません/u, 1],
    [async () => ({ body: { ownerScope: null } }), /Noah を開き直して/u, 0],
    [async () => { throw Error('offline'); }, /通信を確かめて/u, 0],
  ];
  for (const [fetch, message, posts] of cases) {
    const { ui, page } = withdraw(fetch);
    await page.click('みんなの表から外す');
    assert.match(page.text(), message);
    assert.doesNotMatch(page.text(), /外しました/u);
    assert.equal(ui.calls.filter((call) => call.method === 'POST').length, posts);
  }
});

void test('送信に、記録の枠を開いた時の epoch を付ける。読むのは 1 回だけで、返った epoch を次に使う', async () => {
  let next = 4;
  const { ui, page, sent } = await pain({}, { mine: { body: { epoch: 4, records: [] } }, ledger: () => ({ body: { recorded: true, rows: [], epoch: next } }) });
  assert.deepEqual(ui.calls.map((call) => [call.method, call.url]), [['GET', MINE]]);
  await page.click('消えた');
  next = 6;
  await page.click('消えなかった');
  await page.click('消えた');
  assert.deepEqual(sent().map((body) => body.epoch), [4, 4, 6]);
  await page.click(painWords.NOAH_PAIN_EXAMPLES[1]);
  assert.equal(ui.calls.filter((call) => call.url === MINE).length, 1);
});

void test('epoch を読めない時は、付けずに送る', async () => {
  for (const mine of [{ status: 401, body: { error: 'x' } }, { status: 503, body: { epoch: 3 } }, { body: { epoch: 'x' } }]) {
    const { page, sent } = await pain({}, { mine });
    await page.click('消えた');
    assert.equal('epoch' in sent()[0], false);
    assert.match(page.text(), /「消えた」と記録しました/u);
  }
});

void test('epoch の読み取りが返らない時も、2 秒で切れて、epoch を付けずに送る。「記録しています…」で止まらない', async (t) => {
  const timer = new AbortController(), waits = [];
  t.mock.method(AbortSignal, 'timeout', (ms) => { waits.push(ms); return timer.signal; });
  const ui = screen({ modules, fetch: ({ url }) => {
    if (url === MINE) return new Promise((_, reject) => { timer.signal.addEventListener('abort', () => reject(timer.signal.reason)); });
    return Promise.resolve({ body: url === '/api/noah/profile' ? { ownerScope: SCOPE } : { recorded: true, rows: [], epoch: 0 } });
  } });
  const page = ui.mount('components/noah-pain-entrance.tsx', { cards });
  // 返らない通信があるので、落ち着くまで待つ click は使わない。
  const press = async (label) => {
    page.find('button', label)[0].props.onClick();
    page.render();
    for (let i = 0; i < 10; i++) await new Promise((resolve) => { setImmediate(resolve); });
    page.render();
  };
  await press(painWords.NOAH_PAIN_EXAMPLES[0]);
  await press('消えた');
  const posted = () => ui.calls.filter((call) => call.method === 'POST');
  assert.deepEqual(waits, [2_000]);
  assert.match(page.text(), /記録しています…/u);
  assert.equal(posted().length, 0);
  timer.abort();
  await page.flush();
  assert.equal(posted().length, 1);
  assert.equal('epoch' in bodyOf(posted()[0]), false);
  assert.match(page.text(), /「消えた」と記録しました/u);
  assert.doesNotMatch(page.text(), /記録しています…/u);
  // 台の fetch は signal を受け取らないので、読み取りに渡している事は、書いた物で確かめる。
  assert.match(read('components/noah-pain-entrance.tsx'), /fetch\('\/api\/noah\/pain-ledger\?view=mine', \{[^\n]*signal: AbortSignal\.timeout\(EPOCH_TIMEOUT_MS\) \}\)/u);
});

void test('消去の後の古い画面（409 stale）: 記録したと言わず、開き直すよう伝える。もう一度押しても、古い epoch のまま', async () => {
  const { page, sent } = await pain({ openData: true }, { mine: { body: { epoch: 1, records: [] } }, ledger: { status: 409, body: { error: 'x', stale: true, epoch: 2 } } });
  await page.click('消えた');
  assert.ok(page.find('p').some((node) => node.props.role === 'alert' && /この画面は古くなりました。記録していません。開き直してから/u.test(page.text(node))));
  assert.doesNotMatch(page.text(), /と記録しました/u);
  await page.click('消えた');
  assert.deepEqual(sent().map((body) => body.epoch), [1, 1]);
});

void test('取り消しの後の古い画面: 記録はするが、みんなの表には足していないと伝え、印を外す', async () => {
  const { page, box, check } = await pain({ openData: true }, { mine: { body: { epoch: 1, records: [] } }, ledger: { body: { recorded: true, rows: [], epoch: 2 } } });
  check(true);
  await page.click('消えた');
  assert.match(page.text(), /「消えた」と記録しました.*みんなの表には足していません/u);
  assert.equal(box().props.checked, false);
  // epoch が同じなら、足していないとは言わない。
  const same = await pain({ openData: true }, { mine: { body: { epoch: 2, records: [] } }, ledger: { body: { recorded: true, rows: [], epoch: 2 } } });
  same.check(true);
  await same.page.click('消えた');
  assert.doesNotMatch(same.page.text(), /足していません/u);
  assert.equal(same.box().props.checked, true);
});

const RECORDS = [
  { want: 'out-a', routeKey: 'mcp-registry:example/size#find_size', day: '2026-12-24', accepted: true, open: true },
  { want: 'out-a', routeKey: 'mcp-registry:example/size#find_size', day: '2026-12-23', accepted: false, open: false },
];
const own = (reply, locale, records = RECORDS) => withdraw(async ({ url, method }) => (url === '/api/noah/profile' ? { body: { ownerScope: SCOPE } } : method === 'GET' ? { body: { epoch: 3, records } } : reply()), locale);
const posts = (ui) => ui.calls.filter((call) => call.method === 'POST');
const SURE = '元に戻せない事を確かめて、消す';

void test('自分の記録: 押した時だけ読み、道・型・日・結果・みんなの表に足しているかを出す', async () => {
  const { ui, page } = own(() => ({ body: { withdrawn: true, epoch: 4 } }));
  await page.flush();
  assert.equal(ui.calls.length, 0);
  await page.click('自分の記録を見る');
  assert.deepEqual(ui.calls.map((call) => [call.method, call.url]), [['GET', MINE]]);
  const rows = page.find('li').map((row) => page.text(row));
  assert.equal(rows.length, 2);
  assert.match(rows[0], /example\/size（find size）.*out-a.*2026-12-24.*消えた.*みんなの表に足している/u);
  assert.match(rows[1], /2026-12-23.*消えなかった.*みんなの表に足していない/u);
  // 全部を外したら、一覧も「足していない」に変わる。行は残る。
  await page.click('みんなの表から外す');
  assert.equal(page.find('li').length, 2);
  assert.doesNotMatch(page.text(), /みんなの表に足している/u);
});

void test('この記録を消す: 確かめを 1 回出し、その前には消す通信をしない。消した行だけが一覧から外れる', async () => {
  const { ui, page } = own(() => ({ body: { deleted: true, epoch: 4 } }));
  await page.click('自分の記録を見る');
  await page.click('この記録を消す');
  assert.equal(page.find('p', '元に戻せません').length, 1);
  assert.equal(posts(ui).length, 0);
  await page.click('消さない');
  assert.equal(page.find('p', '元に戻せません').length, 0);
  assert.equal(posts(ui).length, 0);
  await page.click('この記録を消す');
  // 描き直しの前に 2 回押しても、送るのは 1 回。
  const [sure] = page.find('button', SURE);
  sure.props.onClick();
  await page.press(sure);
  assert.deepEqual(posts(ui).map((call) => bodyOf(call)), [{ action: 'delete-record', want: 'out-a', routeKey: RECORDS[0].routeKey, day: '2026-12-24' }]);
  assert.equal(posts(ui)[0].headers['X-Rock-Owner-Scope'], SCOPE);
  assert.equal(posts(ui)[0].headers['Content-Type'], 'application/json');
  assert.deepEqual(page.find('li').map((row) => /2026-12-\d\d/u.exec(page.text(row))[0]), ['2026-12-23']);
  assert.match(page.text(page.find('output')), /記録を消しました/u);
});

void test('消している間は、どのボタンも押せない', async () => {
  let finish;
  const waiting = new Promise((resolve) => { finish = resolve; });
  const { page } = own(() => waiting);
  await page.click('自分の記録を見る');
  await page.click('この記録を消す');
  page.find('button', SURE)[0].props.onClick();
  page.render();
  assert.ok(page.find('button').every((button) => button.props.disabled === true));
  finish({ body: { deleted: true, epoch: 4 } });
  await page.flush();
  assert.ok(page.find('button').every((button) => button.props.disabled !== true));
});

void test('消せなかった時は、消したと言わず、行を残す', async () => {
  const cases = [
    [() => ({ status: 503, body: { error: '負の台帳を開けません。' } }), /負の台帳を開けません/u],
    [() => ({ body: {} }), /消せませんでした。少し待ってから/u],
    [() => { throw Error('offline'); }, /消せませんでした。通信を確かめてから/u],
  ];
  for (const [reply, message] of cases) {
    const { page } = own(reply);
    await page.click('自分の記録を見る');
    await page.click('この記録を消す');
    await page.click(SURE);
    assert.match(page.text(), message);
    assert.doesNotMatch(page.text(), /消しました/u);
    assert.equal(page.find('li').length, 2);
  }
});

void test('自分の記録を読めない時は、記録が無いとは言わない。0 件の時だけ、無いと言う', async () => {
  for (const [reply, message] of [[{ status: 401, body: { error: 'x' } }, /Noah を開き直して/u], [{ status: 503, body: {} }, /記録を読めませんでした/u]]) {
    const { page } = withdraw(async () => reply);
    await page.click('自分の記録を見る');
    assert.match(page.text(), message);
    assert.doesNotMatch(page.text(), /記録はありません/u);
  }
  const { page } = own(() => ({ body: {} }), 'ja', []);
  await page.click('自分の記録を見る');
  assert.match(page.text(), /記録はありません/u);
});

void test('保存先がまだ無い時（503）: 消したとも、記録が無いとも言わない。前に 0 件と出ていても消す', async () => {
  const { page } = own(() => ({ status: 503, body: { error: 'まだ消せません。少し待ってから、もう一度押してください。' } }), 'en');
  for (const label of ['Show my records', 'Delete this record', 'Delete permanently']) await page.click(label);
  assert.match(page.text(), /Records cannot be deleted yet/u);
  assert.doesNotMatch(page.text(), /was deleted/u);
  assert.equal(page.find('li').length, 2);
  let reply = { body: { epoch: 0, records: [] } };
  const { page: mine } = withdraw(async () => reply);
  await mine.click('自分の記録を見る');
  assert.match(mine.text(), /記録はありません/u);
  reply = { status: 503, body: { error: '自分の記録は、まだ読めません。' } };
  await mine.click('自分の記録を見る');
  assert.match(mine.text(), /自分の記録は、まだ読めません/u);
  assert.doesNotMatch(mine.text(), /記録はありません/u);
});

void test('続きを見る: まだある時だけ出し、続きを下に足す。読めない時は、前の行とボタンを残す', async () => {
  const older = { ...RECORDS[1], day: '2026-12-01' };
  let more = { status: 503, body: {} };
  const { ui, page } = withdraw(async ({ url, method }) => (url === '/api/noah/profile' ? { body: { ownerScope: SCOPE } } : method === 'POST' ? { body: { deleted: true, epoch: 4 } }
    : url === MINE ? { body: { epoch: 3, records: RECORDS, more: true, next: 77 } } : more));
  const days = () => page.find('li').map((row) => /2026-12-\d\d/u.exec(page.text(row))[0]);
  await page.click('自分の記録を見る');
  await page.click('続きを見る');
  assert.equal(ui.calls.at(-1).url, `${MINE}&before=77`);
  assert.match(page.text(), /記録を読めませんでした/u);
  assert.deepEqual(days(), ['2026-12-24', '2026-12-23']);
  // 出ている行を全部消しても、続きがある間は、無いと言わない。
  for (let i = 0; i < 2; i++) { await page.click('この記録を消す'); await page.click(SURE); }
  assert.deepEqual(days(), []);
  assert.doesNotMatch(page.text(), /記録はありません/u);
  await page.click('自分の記録を見る');
  more = { body: { epoch: 3, records: [older] } };
  await page.click('続きを見る');
  assert.deepEqual(days(), ['2026-12-24', '2026-12-23', '2026-12-01']);
  assert.equal(page.find('button', '続きを見る').length, 0);
});

void test('画面の文は、対応している 5 つの言葉の全部にある', async () => {
  for (const [ja, words] of Object.entries(NOAH_OPEN_CONSENT_MESSAGES)) {
    assert.equal(words.length, 5, ja);
    assert.ok(words.every(Boolean), ja);
    assert.equal(noahTranslate('en', ja), words[0], ja);
  }
  // 画面に書いた文が、辞書に全部ある（書きまちがいで日本語のまま残らない）。
  const { page, box } = await pain({ openData: true }, { locale: 'en' });
  const block = page.find('div').filter((node) => page.nodes(node).includes(box())).at(-1);
  assert.doesNotMatch(page.text(block), /[\u3040-\u30ff]/u);
  const { page: remove } = withdraw(async ({ url }) => ({ body: url === '/api/noah/profile' ? { ownerScope: SCOPE } : { withdrawn: true } }), 'en');
  await remove.click('Remove from the public table');
  assert.doesNotMatch(remove.text(), /[\u3040-\u30ff]/u);
  const { page: mine } = own(() => ({ body: { deleted: true, epoch: 4 } }), 'en');
  for (const label of ['Show my records', 'Delete this record', 'Delete permanently']) {
    await mine.click(label);
    assert.doesNotMatch(mine.text(), /[\u3040-\u30ff]/u, label);
  }
});
