// 売り場の表（1 つだけ）と、人が要る仕事を外す所（docs/precedents/rulings/noah-job-fetch.md の W-1・W-2・W-5・W-9）。通信しない。文は全部作り物。
import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { NOAH_HAND_SOURCES, NOAH_MANDATE_ACK_VERSION, NOAH_VENUES, handArgs, handTarget, noahVenue, readableVenue, venueSendMode } from '../lib/noah-hands.ts';
import { noahHandRule } from '../lib/noah-hands-rule.ts';
import { VENUE_READER_IDS, createSourcesReadExecutor, registrationHandoff } from '../lib/noah-hands-executors.ts';
import { AGENTBOARD_PROVIDER } from '../lib/noah-registration-native.ts';
import { NOAH_ACCOUNTS, noahEarnRule } from '../lib/noah-business.ts';
import { CROWDWORKS_BOARD_URL } from '../lib/noah-crowdworks-pages.ts';
import { COCONALA_BOARD_URL } from '../lib/noah-coconala-pages.ts';
import { ORDER_PERSON_STATE, PERSON_NEED_LABELS, orderPersonHold, personNeed, screenPosting } from '../lib/sky-gig-desk.ts';
import { createNoahHandsApi } from '../lib/noah-hands-api.ts';
import { AGENT, OWNER, handLine, handsFixture, proposal, reply } from './fixtures/noah/hands.mjs';

const TODAY = '2026-12-25';
const venues = Object.values(NOAH_VENUES);

void test('売り場の表: 文書の売り場が全部ある。ID・売り場の印・根拠がそろう', () => {
  assert.deepEqual(venues.map((v) => v.account), ['coconala', 'crowdworks', 'upwork', 'lancers', 'atsoho', 'mercor', 'fiverr', 'agentboard']);
  for (const [id, v] of Object.entries(NOAH_VENUES)) {
    assert.equal(v.id, id);
    assert.ok(NOAH_ACCOUNTS.some((a) => a.id === v.account), `${id}: 売り場の印がある`);
    assert.ok(v.terms.basis.length > 5, id);
    assert.ok(v.terms.checkedOn === null || (/^\d{4}-\d{2}-\d{2}$/u.test(v.terms.checkedOn) && v.terms.checkedOn <= TODAY), id);
    assert.notEqual(v.send, 'api', `${id}: 聞かずにクラウドから送る売り場は、まだ 0`);
  }
  assert.deepEqual(Object.fromEntries(venues.map((v) => [v.account, [v.send, v.terms.state]])), {
    coconala: ['owner-device', 'silent'], crowdworks: ['owner-manual', 'unknown'], upwork: ['api-confirm', 'allowed'], lancers: ['owner-manual', 'unknown'],
    atsoho: ['owner-manual', 'unknown'], mercor: ['owner-manual', 'manual-only'], fiverr: ['owner-manual', 'unknown'], agentboard: ['owner-manual', 'unknown'],
  });
  // 売り場の印は、公式の頁を読んだ所にだけ付く（作業票 352）。確かめていない所（DOSKA）には付けない。どの印も、自動の応募を許していない。
  assert.equal(NOAH_ACCOUNTS.find((x) => x.id === 'doska')?.earn, undefined, 'doska: 確かめていない印は付けない');
  for (const id of ['upwork', 'mercor', 'atsoho', 'fiverr']) {
    const a = NOAH_ACCOUNTS.find((x) => x.id === id);
    assert.ok(a?.earn, `${id}: 読んだ印がある`);
    assert.notEqual(noahEarnRule(a, 'apply', 'own', TODAY), 'allowed', `${id}: 自動の応募を許す印は無い`);
    assert.notEqual(noahHandRule('earn.proposal.send', `${id}-jobs`, TODAY), 'allowed', `${id}: 手は、自動で送らない`);
  }
  // Upwork は、自動で操作する道具を認めないと書いている。表の api-confirm は、本人が 1 件ずつ確かめて押す形だけ。
  assert.equal(noahEarnRule(NOAH_ACCOUNTS.find((x) => x.id === 'upwork'), 'apply', 'own', TODAY), 'forbidden');
  assert.equal(NOAH_VENUES['upwork-jobs'].read, 'api');
  assert.match(NOAH_VENUES['upwork-jobs'].terms.basis, /公式の接続口（MCP）だけ/);
  assert.equal(new Set(NOAH_ACCOUNTS.map((a) => a.id)).size, NOAH_ACCOUNTS.length);
});

void test('出し方: allowed は表のとおり。silent は注意への同意がある時だけ端末。unknown と manual-only は、同意があっても本人が送る', () => {
  for (const send of ['api', 'api-confirm', 'owner-device', 'owner-manual']) for (const acked of [undefined, false, true]) {
    for (const state of ['unknown', 'manual-only']) assert.equal(venueSendMode({ send, terms: { state } }, acked), 'owner-manual', `${state} ${send} ${acked}`);
    assert.equal(venueSendMode({ send, terms: { state: 'silent' } }, acked), send === 'owner-device' && acked ? 'owner-device' : 'owner-manual', `silent ${send} ${acked}`);
    assert.equal(venueSendMode({ send, terms: { state: 'allowed' } }, acked), send);
  }
  const coconala = NOAH_VENUES['coconala-requests'];
  assert.equal(venueSendMode(coconala, true), 'owner-device');
  assert.equal(venueSendMode(coconala), 'owner-manual');
});

void test('表から決めた答えは、箱へ入れる所が今読んでいる答えと同じ（同意の無い silent は、門を通り、本人が送る形になる）', async (t) => {
  for (const [id, source] of Object.entries(NOAH_HAND_SOURCES)) {
    assert.equal(venueSendMode(NOAH_VENUES[id], true) === 'owner-device', source.send === 'device', id);
    // 端末が送り得る売り場は、必ず silent か allowed で門に掛かる。
    if (source.send === 'device') assert.equal(noahHandRule('earn.proposal.send', id, TODAY), 'silent', id);
  }
  for (const acked of [false, true]) {
    const modes = [];
    const f = handsFixture(t, {
      rule: (hand, destination, acked) => noahHandRule(hand, destination, TODAY, undefined, { acked }),
      executors: { 'earn.proposal.send': async (_ctx, args) => { modes.push(venueSendMode(NOAH_VENUES[args.source], acked)); return { state: 'sent', summary: '' }; } },
    });
    await f.entrust(); await f.agree({ acks: acked ? [{ destination: 'coconala-requests', version: NOAH_MANDATE_ACK_VERSION }] : [] }); await f.read(['coconala_100']);
    await f.round(reply(handLine('earn.proposal.send', proposal('coconala_100'))));
    assert.deepEqual(modes, acked ? ['owner-device'] : ['owner-manual']);
    assert.equal(f.rows('noah_hand_calls')[0].reason, null);
  }
});

void test('読む部品: 表の readReady・前からある形・読み手の 3 つが同じ売り場を指す。無い売り場は読まない・応募の引数も通らない', async () => {
  const ready = venues.filter((v) => v.readReady).map((v) => v.id);
  assert.deepEqual(ready, Object.keys(NOAH_HAND_SOURCES));
  assert.deepEqual(ready, [...VENUE_READER_IDS]);
  let reads = 0;
  const read = createSourcesReadExecutor({ readPage: async () => { reads += 1; return ''; } });
  for (const id of [...venues.filter((v) => !v.readReady).map((v) => v.id), 'elsewhere', 'toString', '__proto__']) {
    assert.equal(readableVenue(id), null, id);
    assert.equal((await read({ today: TODAY }, { source: id })).state, 'failed', id);
    assert.equal(handArgs('earn.proposal.send', proposal('coconala_100', { source: id })), null, id);
    assert.equal(noahHandRule('earn.proposal.send', id, TODAY), 'unknown', id);
  }
  assert.equal(reads, 0);
  assert.equal(noahVenue('constructor'), null);
});

void test('2 回出さない鍵は（売り場・募集の番号）。Agent が違っても同じ鍵（表の一意の索引が、本人ごとに 1 つにする）', () => {
  const key = (source, posting) => handTarget('earn.proposal.send', handArgs('earn.proposal.send', proposal(posting, { source })));
  assert.deepEqual(key('coconala-requests', 'coconala_100'), { destination: 'coconala-requests', targetKey: 'coconala_100' });
  assert.notDeepEqual(key('coconala-requests', 'coconala_100'), key('crowdworks-jobs', 'crowdworks_100'));
  for (const same of ['coconala_0100', 'coconala_100 ', 'COCONALA_100']) assert.equal(handArgs('earn.proposal.send', proposal(same)), null, same);
  assert.match(readFileSync(new URL('../drizzle/0094_noah_hands.sql', import.meta.url), 'utf8'), /UNIQUE INDEX IF NOT EXISTS noah_hand_calls_target ON noah_hand_calls\(owner_id, hand, destination, target_key\)/);
});

void test('登録: 本人確認が要らないと確かめた所だけ通る。ほかは、項目の名前をそろえて本人に渡す', () => {
  assert.equal(noahHandRule('registration.start', AGENTBOARD_PROVIDER.id, TODAY, 'contact'), 'allowed');
  assert.equal(noahHandRule('registration.start', AGENTBOARD_PROVIDER.id, TODAY, 'document'), 'person', '書類が要る時は、表に何と書いてあっても本人');
  // 求めるのが身分証の番号だけなら、表の personOnly で決める（R-noah-registration-agent-07）。
  assert.equal(noahHandRule('registration.start', AGENTBOARD_PROVIDER.id, TODAY, 'document', { numberOnly: true }), 'allowed');
  assert.equal(noahHandRule('registration.start', 'elsewhere', TODAY, 'document', { numberOnly: true }), 'person');
  for (const v of venues.filter((x) => x.id !== 'agentboard')) {
    assert.ok(v.personOnly.length > 0, v.id);
    for (const id of [v.id, v.account]) assert.equal(noahHandRule('registration.start', id, TODAY), 'person', id);
  }
  assert.equal(noahHandRule('registration.start', 'elsewhere', TODAY), 'person');
  const provider = { ...AGENTBOARD_PROVIDER, name: '見本', agentIds: ['agent-x'], fields: [{ key: 'n', label: '氏名', type: 'text', profileField: 'name', required: true, maxLength: 80 }, { key: 'p', label: 'パスワード', type: 'password', required: true, maxLength: 80 }, { key: 'f', label: '自由', type: 'text', required: false, maxLength: 80 }] };
  assert.deepEqual(registrationHandoff(provider), { name: '見本', url: '/noah/registration?agent=agent-x', fields: ['氏名'] });
});

void test('登録の手: 確かめた所は 1 回だけ動く。ほかは動かさずに 1 回だけ知らせ、画面に登録の続きが出る', async (t) => {
  const started = [];
  const f = handsFixture(t, {
    rule: (hand, destination) => noahHandRule(hand, destination, TODAY), destination: () => ({ level: 'contact' }),
    executors: { 'registration.start': async (ctx) => { started.push(ctx.destination); return { state: 'sent', summary: '' }; } },
  });
  await f.entrust(); await f.agree({ destinations: ['agentboard', 'coconala'] });
  const ask = (destination) => handLine('registration.start', { destination, level: 'contact' });
  for (let i = 0; i < 2; i += 1) await f.round(reply(ask('agentboard'), ask('coconala')));
  assert.deepEqual(started, ['agentboard']);
  assert.deepEqual(f.rows('noah_hand_calls', "destination = 'coconala'").map((r) => [r.decision, r.reason, r.state]), [['ask', 'person_only', 'skipped'], ['ask', 'person_only', 'skipped']]);
  assert.equal(f.count('noah_standing_messages', "code = 'hands:ask'"), 1);
  const handoff = { name: '見本', url: '/noah/registration?agent=agent-x', fields: ['氏名'] };
  const api = createNoahHandsApi({ open: true, authenticate: async () => OWNER, store: f.handsStore, agents: { get: async () => null }, destinations: () => [], isOperator: async () => false, handoff: (id) => (id === 'coconala' ? handoff : null) });
  const { calls } = await (await api(new Request(`https://noah.test/api/noah/hands?agentId=${AGENT}`))).json();
  assert.deepEqual(calls.filter((c) => c.handoff).map((c) => [c.destination, c.handoff]), [['coconala', handoff], ['coconala', handoff]]);
});

// 7 つの種類ごとの見本（日本語と英語）。
const NEEDS = {
  phone: ['お客様への電話対応をお願いします', '電話での打ち合わせがあります', '日中に電話ができる方', 'テレアポの経験者', 'You will answer the phone for our clients', 'Cold calling required', 'A short phone interview first', 'Please call us before applying'],
  meeting: ['採用前にZoom面談があります', '週に一度オンライン会議があります', 'Teamsで打ち合わせをします', '毎週のミーティングに参加してください', 'We will have a video call every week', 'You must attend our weekly meeting', 'An interview is required', 'Join a Zoom meeting with the team'],
  face: ['顔出しできる方', '音声の収録をお願いします', '自撮りの動画を送ってください', 'You need to show your face', 'Must be comfortable on camera', 'Send a selfie', 'English voice-over needed'],
  onsite: ['現地で写真を撮ってください', '出社できる方', '店舗へ訪問して確認する仕事', '対面で納品してください', 'This is an on-site role', 'Work at our office twice a week', 'In-person training'],
  residence: ['大阪府在住の方限定', '国内にお住まいの方', '東京に居住している方', 'You must be based in Japan', 'US residents only', 'Must be a UK citizen', 'US-based freelancers preferred'],
  licence: ['看護師の方へ', '宅建の資格必須', '有資格者のみ', '運転免許をお持ちの方', 'Licensed attorney wanted', 'Certification is required', 'You must have a valid license'],
  experience: ['あなたの体験談を教えてください', '実際に使った感想を書いてください', '口コミの投稿をお願いします', 'Share your personal experience', 'Write an honest review of our app', 'Based on your own experience'],
};
const FREE = [
  '面談なし。チャットだけで進めます', '電話対応は不要です', '撮影はありません。素材を渡します', 'Zoomの予約を自動で登録するスクリプト', 'インタビューの文字起こしを記事にする', '口コミの件数を集計する表', '面談は必要ありません', '電話番号の書き方をそろえる',
  'No phone calls', 'No video calls, chat only', 'A phone interview is not required', 'You do not need to attend meetings', 'Transcribe interviews into text', 'On-site SEO report', 'Clean up an Excel file of phone numbers', 'Tell us about your experience with Excel', 'Summarize customer reviews', '',
];
void test('人が要る募集: 7 つの種類を、日本語と英語の見本で外す。要らないと書いてある物は、数えない', () => {
  assert.deepEqual(Object.keys(NEEDS), Object.keys(PERSON_NEED_LABELS));
  for (const [kind, samples] of Object.entries(NEEDS)) for (const body of samples) {
    assert.equal(personNeed({ title: 'Excelの集計', body })?.kind, kind, body);
    assert.equal(personNeed({ title: body, body: '集計' })?.kind, kind, `題: ${body}`);
    assert.equal(screenPosting({ title: 'x', body: `${body}`.toUpperCase() }).ok, false, `大文字: ${body}`);
  }
  for (const body of FREE) assert.deepEqual(screenPosting({ title: 'Excel', body }).person, null, body);
  // 要らないと書いた後に、別の「要る」が在れば外す。
  assert.equal(personNeed({ title: '', body: '面談なし。ただし現地で確認があります' })?.kind, 'onsite');
  assert.equal(personNeed({ title: '', body: 'No phone calls. You must be based in Japan.' })?.kind, 'residence');
});

const attr = (v) => JSON.stringify(v).replaceAll('&', '&amp;').replaceAll('"', '&quot;').replaceAll('<', '&lt;');
/** 読む部品がある売り場ごとの、見本の頁（1 件だけの一覧と、本文に extra を足した 1 件）。 */
const PAGES = {
  'coconala-requests': (extra) => {
    const file = (name) => readFileSync(new URL(`./fixtures/noah/work-share/${name}`, import.meta.url), 'utf8');
    const html = file('coconala-request-csv.html');
    return (url) => { if (url === COCONALA_BOARD_URL) return file('coconala-board.html'); if (!url.endsWith('/9000001')) throw Error('no page'); return html.replace(/(class="[^"]*c-detailRowContentText[^"]*"[^>]*>)/u, `$1${extra}<br>`); };
  },
  'crowdworks-jobs': (extra) => (url) => (url === CROWDWORKS_BOARD_URL
    ? `<html><body><div id="vue-container" data="${attr({ searchResult: { job_offers: [{ job_offer: { id: 1, title: 'Excelの集計', description_digest: 'Excelのマクロで集計', status: 'released', expired_on: '2027-01-10', is_login_required: false }, payment: { fixed_price_payment: { min_budget: 10000, max_budget: 30000 } } }] } })}"></div></body></html>`
    : `<table class="job_offer_detail_table"><tr><td>毎週の売上を集計するExcelのマクロを作ってください。<br>${extra}</td></tr></table>`),
};
void test('どの売り場の読み取りの後も、人が要る募集は「出してよい」にならない', async () => {
  assert.deepEqual(Object.keys(PAGES), [...VENUE_READER_IDS]);
  for (const id of VENUE_READER_IDS) {
    const today = id === 'coconala-requests' ? '2026-11-20' : '2026-12-24';
    const read = async (extra) => (await createSourcesReadExecutor({ readPage: async (url) => PAGES[id](extra)(url) })({ today }, { source: id })).postings;
    assert.ok((await read('よろしくお願いします。')).some((p) => p.propose), `${id}: 足さない見本は出してよい`);
    for (const samples of Object.values(NEEDS)) for (const body of samples) {
      const out = await read(body);
      assert.ok(out.length > 0 && out.every((p) => !p.propose), `${id}: ${body}`);
    }
  }
});

void test('受注の後: 本人が要る条件が出たら止める状態になる。知らせに、依頼者の文は入れない', () => {
  assert.equal(orderPersonHold(['片手で開く。主題語「ノート」。']), null);
  assert.equal(orderPersonHold([undefined, null, 3]), null);
  const hold = orderPersonHold(['素材です', '納品の前に山田まで電話で連絡してください']);
  assert.deepEqual([hold.state, hold.kind], [ORDER_PERSON_STATE, 'phone']);
  assert.match(hold.notice, /電話/); assert.doesNotMatch(hold.notice, /山田|納品の前/);
});
