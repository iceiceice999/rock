// Eve の SNS 部品は準備と下書き形の検証だけを行う。外部 SNS へは送らない。
import test from 'node:test';
import assert from 'node:assert/strict';
import { EVE_SNS_POST_LIMITS, evePrepareSnsDraft, evePrepareSnsPost, eveSaveSnsDraft } from '../lib/eve-part-sns.ts';
import { noahSnsReplyLength } from '../lib/noah-sns-core.ts';
import { xAdapter } from '../lib/noah-sns-x.ts';
import { threadsAdapter } from '../lib/noah-sns-threads.ts';
import { requireNoahSnsPost } from '../lib/noah-sns-post-draft.ts';
const EVE_SNS_SAMPLE_TEXT = 'PR｜広告を含みます。\n作業を始める前に道具の使い方を公式サイトで確かめてください。\n{{AFFILIATE_URL}}';

const sample = () => ({
  account: 'instagram',
  公開用コンテンツ: EVE_SNS_SAMPLE_TEXT,
  広告表示・表現の確認結果: { ok: true, problems: [] },
  提携承認または申請結果: { affiliateUrl: 'https://px.a8.net/svt/ejp?a8mat=SAMPLE' },
});

void test('fixed SNS sample prepares a safe owner-turn package without exposing URL or HTML in UI text', async () => {
  const result = await evePrepareSnsPost(sample());
  assert.deepEqual([result.status, result.ownerRequired, result.publish], ['prepared', true, 'owner-required']);
  assert.equal(result.provider, 'instagram');
  assert.equal(result.affiliateHost, 'px.a8.net');
  assert.equal(result.officialRules, 'unconfirmed');
  assert.equal(result.connection, 'missing');
  assert.equal(result.instructions.length > 0, true);
  assert.match(result.text, /PR/u);
  assert.doesNotMatch(result.text, /https?:\/\//iu);
  assert.doesNotMatch(result.text, /<[^>]*>/u);
  assert.doesNotMatch(result.text, /AFFILIATE_URL/u);
  assert.equal(result.bodyTemplate, EVE_SNS_SAMPLE_TEXT);
  assert.match(result.instructions.join('\n'), /公式の投稿口を確認できない場合は、自分で投稿/u);
});

void test('preparation rejects failed checks, raw URLs/HTML, secrets, personal data, and estimates', async () => {
  await assert.rejects(() => evePrepareSnsPost({ ...sample(), 広告表示・表現の確認結果: { ok: false, problems: ['x'] } }), /広告.*点検/u);
  await assert.rejects(() => evePrepareSnsPost({ ...sample(), 公開用コンテンツ: `${EVE_SNS_SAMPLE_TEXT}\nhttps://example.test` }), /実 URL/u);
  await assert.rejects(() => evePrepareSnsPost({ ...sample(), 公開用コンテンツ: `${EVE_SNS_SAMPLE_TEXT}\n<b>unsafe</b>` }), /HTML/u);
  await assert.rejects(() => evePrepareSnsPost({ ...sample(), 接続先: { accessToken: 'not-a-real-token' } }), /秘密/u);
  await assert.rejects(() => evePrepareSnsPost({ ...sample(), 接続先: { email: 'person@example.test' } }), /個人情報/u);
  await assert.rejects(() => evePrepareSnsPost({ ...sample(), note: '見込みの報酬 100 円' }), /推定値|金額/u);
});

const handoffInput = () => ({
  ...sample(),
  provider: 'instagram',
  ownerConfirmed: true,
  accountId: 'acct1',
  connection: { provider: 'instagram', accountId: 'acct1', status: 'active', sending: 'on', scopes: ['post'] },
  officialRules: { checkedOn: '2026-12-11', maxChars: 300, maxImages: 0, scope: 'post' },
  localTime: '2026-12-28T12:00',
  timeZone: 'Asia/Tokyo',
  now: Date.parse('2026-12-27T00:00:00Z'),
});

void test('handoff requires explicit owner, official mouth, connected account, and schedule', () => {
  assert.throws(() => evePrepareSnsDraft(sample()), /本人の明示確認/u);
  assert.throws(() => evePrepareSnsDraft({ ...handoffInput(), ownerConfirmed: false }), /本人の明示確認/u);
  assert.throws(() => evePrepareSnsDraft({ ...handoffInput(), officialRules: undefined }), /公式|予約投稿/u);
  assert.throws(() => evePrepareSnsDraft({ ...handoffInput(), connection: { accountId: 'acct1', status: 'revoked', scopes: ['post'] } }), /接続/u);
  assert.throws(() => evePrepareSnsDraft({ ...handoffInput(), localTime: undefined }), /日時/u);
});

void test('explicit handoff returns the existing create shape and leaves schedule/send to existing gates', () => {
  const result = evePrepareSnsDraft(handoffInput());
  assert.deepEqual([result.status, result.ownerRequired, result.handoff, result.confirmation], ['ready', true, 'noah-sns-post/create', 'noah-sns-post/1']);
  assert.deepEqual(result.draft, result.input);
  assert.deepEqual([result.draft.provider, result.draft.accountId, result.draft.imageRefs, result.draft.localTime, result.draft.timeZone], ['instagram', 'acct1', [], '2026-12-28T12:00', 'Asia/Tokyo']);
  assert.match(result.draft.body, /https:\/\/px\.a8\.net\/svt\/ejp\?a8mat=SAMPLE/u);
  assert.doesNotMatch(result.text, /https?:\/\//iu);
  assert.doesNotMatch(result.text, /<[^>]*>/u);
  assert.equal(result.instructions.length > 0, true);
  const checked = requireNoahSnsPost(result.draft, { maxChars: 300, maxImages: 0 }, handoffInput().now);
  assert.equal(checked.publishAt > handoffInput().now, true);
});

void test('handoff refuses unmeasured values rather than turning them into zero', () => {
  assert.throws(() => evePrepareSnsDraft({ ...handoffInput(), imageRefs: ['1'], officialRules: { checkedOn: '2026-12-11', maxChars: 300, maxImages: 0, scope: 'post' } }), /画像の数|文だけ/u);
});

void test('SNS の全掲載先で見本以外の文も通す。予約は本人の指定と公式口の両方が必要', async () => {
  const raw = 'PR\n比較の条件は公式案内で確かめてください。';
  for (const account of ['line-official', 'instagram', 'pinterest', 'x', 'threads']) {
    const result = await evePrepareSnsPost({ ...sample(), account, 公開用コンテンツ: raw });
    assert.equal(result.bodyTemplate, raw + '\n{{AFFILIATE_URL}}');
    assert.equal(result.ownerRequired, true);
    assert.doesNotMatch(result.text, /https|SAMPLE/u);
  }
  for (const account of ['pinterest', 'unknown', 'mail', 'slack']) {
    assert.throws(() => evePrepareSnsDraft({ ...handoffInput(), provider: account, account }));
  }
  const attempts = [];
  const posts = { create: async (...args) => attempts.push(args) };
  for (const patch of [{ account: 'threads' }, { ownerConfirmed: false }, { officialRules: {} },
    { connection: { ...handoffInput().connection, sending: 'off' } }, { connection: { ...handoffInput().connection, scopes: [] } }]) {
    assert.throws(() => eveSaveSnsDraft(posts, 'owner', 'run-step', { ...handoffInput(), ...patch }));
  }
  assert.equal(attempts.length, 0);
  await eveSaveSnsDraft(posts, 'owner', 'run-step', handoffInput());
  assert.deepEqual(attempts, [['owner', 'run-step', evePrepareSnsDraft(handoffInput()).draft]]);
  for (const text of ['PR\n必ず稼げる', 'PR\n完治', 'PR\nメール a@example.test', 'PR\n{{UNKNOWN}}', '広告表示なし']) {
    await assert.rejects(() => evePrepareSnsPost({ ...sample(), 公開用コンテンツ: text }));
  }
});

void test('許可された欄でも埋め込みの秘密・連絡先・置き換えた画像を拒む', async () => {
  for (const connection of [{ accessToken: 'synthetic' }, { email: 'person@example.test' }, { password: 'synthetic' }]) {
    await assert.rejects(() => evePrepareSnsPost({ ...sample(), connection }), /秘密|個人情報/u);
  }
  for (const extra of ['https%3A%2F%2Fexample.test', 'test%2540example.test', 'a&#64;b.test', '口座 1234567', 'api_key=synthetic']) {
    await assert.rejects(() => evePrepareSnsPost({ ...sample(), 公開用コンテンツ: EVE_SNS_SAMPLE_TEXT + extra }));
  }
  for (const suffix of ['?t%6fken=synthetic', '?next=a%2540example.test', '?email=synthetic']) {
    await assert.rejects(() => evePrepareSnsPost({ ...sample(), 提携承認または申請結果: { affiliateUrl: 'https://example.test/' + suffix } }));
  }
  const { default: png } = await import('../data/eve-verifications/415-cover.json', { with: { type: 'json' } });
  for (const account of ['instagram', 'pinterest']) {
    const post = await evePrepareSnsPost({ ...sample(), account, '図・画像素材': png });
    assert.deepEqual(post.image, { path: 'cover.png', sha256: png.sha256 });
    assert.doesNotMatch(JSON.stringify(post), /base64|https/u);
    for (const bad of [{ mime: 'text/html' }, { width: 1 }, { sha256: '0'.repeat(64) }, { base64: 'AAAA' }]) {
      await assert.rejects(() => evePrepareSnsPost({ ...sample(), account, '図・画像素材': { ...png, ...bad } }));
    }
  }
});

const LINK = 'https://px.a8.net/svt/ejp?a8mat=SAMPLE';
const lengthOf = (account, result) => noahSnsReplyLength(result.bodyTemplate.replace('{{AFFILIATE_URL}}', LINK), EVE_SNS_POST_LIMITS[account].weight);

void test('文字数の表は、送る側の値と数え方と同じ', () => {
  for (const [account, adapter] of [['x', xAdapter], ['threads', threadsAdapter]]) {
    assert.equal(EVE_SNS_POST_LIMITS[account].maxChars, adapter.post.maxChars);
    assert.equal(EVE_SNS_POST_LIMITS[account].weight, adapter.post.weight);
  }
});

void test('上限ちょうどの本文は変えず、1 文字超えたら文の区切りで短くする。広告の表示とリンクは残す', async () => {
  for (const [account, limitOf] of [['x', 'x'], ['threads', 'threads'], ['instagram', 'instagram'], ['line-official', 'line']]) {
    const { maxChars, weight } = EVE_SNS_POST_LIMITS[limitOf];
    const make = (fill) => `PR｜広告を含みます。\n道具の使い方を確かめましょう。${fill}\n{{AFFILIATE_URL}}`;
    const used = noahSnsReplyLength(make('').replace('{{AFFILIATE_URL}}', LINK), weight);
    // 半角 1 字は、どの数え方でも 1。最後の 1 字は文の終わり。
    const exact = make('a'.repeat(maxChars - used - 1) + '!');
    const over = make('a'.repeat(maxChars - used) + '!');
    const same = await evePrepareSnsPost({ ...sample(), account, 公開用コンテンツ: exact });
    assert.equal(same.bodyTemplate, exact, account);
    assert.equal(lengthOf(limitOf, same), maxChars, account);
    assert.ok(!same.instructions.join('').includes('省きました'));
    const short = await evePrepareSnsPost({ ...sample(), account, 公開用コンテンツ: over });
    assert.equal(short.bodyTemplate, make(''), account);
    assert.match(short.instructions.join('\n'), /後ろの文を省きました/u);
  }
});

void test('原稿係がいつも書く長さ（4 つの部分・120〜600 字）を X に入る形にする。文の途中では切らず、言葉を足さない', async () => {
  const lines = ['会計ソフトの選び方で迷っていませんか。機能の違いも気になりますよね。',
    '比べる時は、使える端末と、書き出せる形式と、サポートの時間を見てください。無料で試せる期間も大切です。',
    '申し込む前に、公式サイトで料金と解約の方法を確かめましょう。対応している銀行も見ておくと安心です。',
    '実際に試して、自分に合う方を選んでください。'];
  const text = 'PR\n' + lines.join('\n');
  const result = await evePrepareSnsPost({ ...sample(), account: 'x', 公開用コンテンツ: text });
  assert.ok(lengthOf('x', result) <= 280);
  assert.match(result.bodyTemplate, /^PR\n会計ソフト/u);
  const body = result.bodyTemplate.replace('\n{{AFFILIATE_URL}}', '');
  assert.ok(text.startsWith(body));
  assert.match(body, /。$/u);
  assert.ok(body.length > 60, '入る所までは残す');
  assert.equal(result.bodyTemplate.split('{{AFFILIATE_URL}}').length, 2);
  // 長さに余裕がある投稿先では、変えない。
  assert.equal((await evePrepareSnsPost({ ...sample(), 公開用コンテンツ: text })).bodyTemplate, text + '\n{{AFFILIATE_URL}}');
});

void test('広告の表示のほかに 1 文も入らない時は、できた事にしない', async () => {
  for (const head of ['PR\n', 'PR｜広告を含みます。\n']) {
    await assert.rejects(() => evePrepareSnsPost({ ...sample(), account: 'x', 公開用コンテンツ: head + '道具の使い方を順に確かめる'.repeat(20) + '。' }), /文字数に入りません/u);
  }
});
