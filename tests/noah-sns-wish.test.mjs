import test from 'node:test';
import assert from 'node:assert/strict';
import { noahSnsAdapters, noahSnsProviderViews } from '../lib/noah-sns-adapters.ts';
import { validateNoahSnsRule } from '../lib/noah-sns-core.ts';
import { NOAH_SNS_MESSAGES } from '../lib/noah-i18n-sns.ts';
import * as wishLib from '../lib/noah-sns-wish.ts';
import { ownerScopeFor } from '../lib/owner-intent.ts';
import { screen } from './fixtures/noah/screen.mjs';
import { noahXRuleProblem } from '../lib/noah-sns-x-policy.ts';

const {
  noahSnsEveDraft, noahSnsEveRequest, noahSnsProvidersInWish, noahSnsTemplateForWish, noahSnsTemplateSpec, noahSnsWishDraft, noahSnsWishLinks, noahSnsWishNext, noahSnsWishPlan, noahSnsWishTriesOnOpen,
  NOAH_SNS_SAMPLE_LINK, NOAH_SNS_WISH_PRESSES, NOAH_SNS_WISH_PRESSES_MAX,
} = wishLib;

void test('SNS の一言は既存テンプレートへだけローカルに寄せる', () => {
  assert.equal(noahSnsTemplateForWish('詳しくとコメントされたらリンクを送りたい'), 'link-dm');
  assert.equal(noahSnsTemplateForWish('営業時間の質問に返事したい'), 'faq');
  assert.equal(noahSnsTemplateForWish('DM を受け取ったら返事したい'), 'dm-ack');
  assert.equal(noahSnsTemplateForWish('@ で呼ばれたら知らせて'), 'mention');
  assert.equal(noahSnsTemplateForWish('共有した投稿を受け取り箱へ'), 'inbox');
  assert.equal(noahSnsTemplateForWish('夜のDMには朝に返したい'), 'after-hours');
});

void test('一致しない一言は作成済み型を装わず null にする', () => {
  assert.equal(noahSnsTemplateForWish('自分だけの複雑な相談を自動で処理したい'), null);
  assert.equal(noahSnsTemplateForWish('   '), null);
});

const adapters = noahSnsAdapters();
const views = noahSnsProviderViews({});
const view = (provider) => views.find((item) => item.provider === provider);
const providersOf = (plan) => plan.choices.map((choice) => choice.provider);

void test('SNS の名前を言うと、その SNS の、検査に通る下書きになる', () => {
  for (const [wish, provider, card, kind] of [
    ['LINE で営業時間を聞かれたら返して', 'line', 'line-faq', 'dm'],
    ['メールが届いたら、まず受け取りの返事をしたい', 'mail', 'mail-ack', 'mail'],
    ['メールで料金を聞かれたら返して', 'mail', 'faq', 'mail'],
    ['Slack の DM に戻る日を返して', 'slack', 'slack-away', 'dm'],
    ['Slack で呼ばれたら知らせて', 'slack', 'mention', 'mention'],
    ['X で「詳しく」と返信した人にリンクを返したい', 'x', 'x-link', 'reply'],
    ['YouTube の動画の質問に返して', 'youtube', 'youtube-questions', 'comment'],
    ['YouTube で「詳しく」とコメントした人にリンクを返したい', 'youtube', 'link-dm', 'comment'],
    ['インスタで「詳しく」とコメントされたらリンクを送りたい', 'instagram', 'link-dm', 'comment'],
    ['Threads で値段を聞かれたら返して', 'threads', 'faq', 'reply'],
  ]) {
    // ほかの SNS をつないでいても、言った名前が勝つ。
    const plan = noahSnsWishPlan(wish, views, ['instagram', 'line']);
    assert.deepEqual(plan.choices, [{ provider, card }], wish);
    assert.deepEqual([plan.blocked, plan.eve], [[], []], wish);
    const spec = noahSnsTemplateSpec(card, view(provider));
    assert.deepEqual(spec.trigger.kinds, [kind], wish);
    const checked = validateNoahSnsRule(spec, adapters[provider]);
    assert.equal(checked.ok, true, `${wish}: ${String(checked.message)}`);
    if (provider === 'x') assert.equal(noahXRuleProblem(checked.spec, {}), null);
  }
});

void test('どの型とどの SNS の組も、検査に通る下書きか、null のどちらかになる', () => {
  for (const card of ['link-dm', 'faq', 'dm-ack', 'mention', 'comment-notify', 'inbox', 'after-hours', 'line-faq', 'mail-ack', 'slack-away', 'x-link', 'youtube-questions']) for (const item of views) {
    const spec = noahSnsTemplateSpec(card, item);
    if (!spec) continue;
    const checked = validateNoahSnsRule(spec, adapters[item.provider]);
    assert.equal(checked.ok, true, `${card}/${item.provider}: ${checked.message}`);
    if (item.provider === 'x') assert.equal(noahXRuleProblem(checked.spec, {}), null, card);
  }
});

void test('SNS の名前が無い時は、つないでいる 1 つを使い、2 つ以上なら選ばせる', () => {
  const wish = '営業時間の質問に返事したい';
  assert.deepEqual(noahSnsWishPlan(wish, views, ['line']).choices, [{ provider: 'line', card: 'line-faq' }]);
  assert.deepEqual(providersOf(noahSnsWishPlan(wish, views, ['instagram', 'line'])), ['instagram', 'line']);
  // つないでいない時に、インスタと決めつけない。TikTok は受けられないので出さない。
  const none = providersOf(noahSnsWishPlan(wish, views, []));
  assert.ok(none.length > 1 && !none.includes('tiktok'));
  assert.deepEqual(providersOf(noahSnsWishPlan('LINE と Slack の DM に返事したい', views, [])).sort(), ['line', 'slack']);
});

void test('SNS の名前を、ほかの言葉やリンクの中の字と取り違えない', () => {
  assert.deepEqual(noahSnsProvidersInWish('オンラインのガイドラインを送りたい'), []);
  assert.deepEqual(noahSnsProvidersInWish('メールアドレスを聞かれたら返して'), []);
  assert.deepEqual(noahSnsProvidersInWish('https://x.com/a と https://line.me/b を送りたい'), []);
  assert.deepEqual(noahSnsProvidersInWish('ＬＩＮＥで返して'), ['line']);
  assert.deepEqual(noahSnsProvidersInWish('ラインで返して'), ['line']);
  assert.deepEqual(noahSnsProvidersInWish('Twitter で返して'), ['x']);
});

void test('インスタの @ を、コメントの知らせに黙って替えない', () => {
  const plan = noahSnsWishPlan('インスタで @ で呼ばれたら知らせて', views, ['instagram']);
  assert.deepEqual(plan, { template: 'mention', choices: [], blocked: ['instagram'], eve: [] });
  assert.equal(noahSnsTemplateSpec('mention', view('instagram')), null);
  assert.deepEqual(noahSnsTemplateSpec('comment-notify', view('instagram')).trigger.kinds, ['comment']);
  assert.equal(noahSnsTemplateForWish('コメントが来たら知らせて'), 'comment-notify');
  assert.deepEqual(noahSnsWishPlan('TikTok のコメントに返事して', views, []), { template: 'dm-ack', choices: [], blocked: ['tiktok'], eve: [] });
});

void test('合う型が無い時は、Eve に頼める SNS を返す', () => {
  const wish = '常連さんにだけ、お礼を伝えたい';
  assert.deepEqual(noahSnsWishPlan(wish, views, ['line']), { template: null, choices: [], blocked: [], eve: ['line'] });
  assert.deepEqual(noahSnsWishPlan(`Slack で${wish}`, views, ['line']).eve, ['slack']);
  assert.ok(!noahSnsWishPlan(wish, views, []).eve.includes('tiktok'));
});

const eve = (over = {}) => JSON.stringify({ name: '常連さんへのお礼', kinds: ['dm'], keywords: ['ありがとう'], match: 'any', from: ['hanako'], hours: null, action: 'dm', replyTexts: [], dmTexts: ['{name}さん、いつもありがとうございます。'], ...over });
const line = { wish: '常連さんにお礼を伝えたい', provider: 'line', capabilities: adapters.line.capabilities };

void test('Eve の下書きは、core の検査を通った物だけが開く', () => {
  const checked = noahSnsEveDraft(eve(), line);
  assert.equal(checked.ok, true, checked.message);
  assert.deepEqual([checked.spec.condition.from, checked.spec.writing.mode, checked.spec.writing.links], [['hanako'], 'fixed', []]);
  assert.equal(noahSnsEveDraft(`\`\`\`json\n${eve()}\n\`\`\``, line).ok, true);
  assert.equal(noahSnsEveDraft(eve({ hours: { start: 18, end: 9 } }), line).spec.condition.hours.timeZone, 'Asia/Tokyo');
  for (const bad of [null, {}, '', 'だれが使いますか？', '[]', 'null', eve({ state: 'approved' }), eve({ kinds: ['comment'] }), eve({ action: 'reply' }), eve({ dmTexts: ['連絡は a@example.com へ'] }), eve({ name: '' }), 'x'.repeat(5000)]) {
    const refused = noahSnsEveDraft(bad, line);
    assert.equal(refused.ok, false, (JSON.stringify(bad) ?? '').slice(0, 80));
    assert.ok(refused.message);
  }
  // X の決まり（返事を求める言葉）も通す。
  const x = { wish: 'X で返して', provider: 'x', capabilities: adapters.x.capabilities };
  assert.equal(noahSnsEveDraft(eve({ kinds: ['reply'], keywords: [], action: 'reply', replyTexts: ['ありがとうございます。'], dmTexts: [] }), x).ok, false);
  assert.equal(noahSnsEveDraft(eve({ kinds: ['reply'], action: 'reply', replyTexts: ['ありがとうございます。'], dmTexts: [] }), x).ok, true);
});

void test('Eve の下書きが、願いに書いたリンク以外を入れたら断る', () => {
  const wish = 'LINE でお礼と https://example.com/menuを送りたい';
  assert.deepEqual(noahSnsWishLinks(wish), ['https://example.com/menu']);
  const input = { ...line, wish };
  const ok = noahSnsEveDraft(eve({ dmTexts: ['こちらです https://example.com/menu'] }), input);
  assert.equal(ok.ok, true, ok.message);
  assert.deepEqual(ok.spec.writing.links, ['https://example.com/menu']);
  for (const over of [
    { dmTexts: ['こちらです https://evil.example.net/a'] }, { dmTexts: ['https://example.com/menu と evil.com を見て'] },
    { dmTexts: ['ｅｖｉｌ．ｃｏｍ へ'] }, { name: 'evil.com' }, { keywords: ['www.evil.com'] }, { dmTexts: ['https://example.com/other'] },
  ]) assert.equal(noahSnsEveDraft(eve(over), input).field, 'writing.links', JSON.stringify(over));
  assert.equal(noahSnsEveDraft(eve({ links: ['https://evil.example.net'] }), input).ok, false);
  assert.equal(noahSnsEveDraft(eve({ dmTexts: ['こちらです https://example.com/menu'] }), line).ok, false);
});

void test('Eve の下書きの、見つけにくい形のリンクも断る。普通の文は止めない', () => {
  const draft = (text, wish = line.wish) => noahSnsEveDraft(eve({ dmTexts: [text] }), { ...line, wish });
  for (const text of ['evil.xyz を見て', '詳しくはevil.xyzへ', '例え.jp/x を見て', '例え.jp', 'evil。com を見て', 'evil。xyz', 'EVIL。COM', '例え。jp', 'evil．xyz を見て', 'ｅｖｉｌ．ｘｙｚ', 'evil｡com', 'пример.рф へ', '例え.みんな へ', '例え.xn--q9jyb4c',
    '{name}.xyz', '1.evil.xyz', 'evil.\u200bxyz', 'sub.evil.cafe/a']) {
    const refused = draft(text);
    assert.equal(refused.ok, false, text);
    assert.equal(refused.field, 'writing.links', `${text}: ${refused.message}`);
  }
  assert.equal(noahSnsEveDraft(eve({ name: 'evil.xyz' }), line).field, 'writing.links');
  assert.equal(noahSnsEveDraft(eve({ keywords: ['evil。com'] }), line).field, 'writing.links');
  for (const text of ['アプリの ver.2 を使っています。', '通常の 3.5 倍です。', '営業時間は 9.00 から 18.30 までです。', 'ありがとうございます。LINE でお返事します。', '受け付けました。AI が書いています。', '営業中は OK。LINE へどうぞ。',
    'ありがとうございます．また来てください．', '1.LINE で連絡 2.店で受け取り', '１．メニュー　２．予約', '重さは 3.5kg です。', '午前は a.m. と書きます。', 'えっと…OK です。', 'はい。\nよろしくお願いします。']) {
    const ok = draft(text);
    assert.equal(ok.ok, true, `${text}: ${ok.message}`);
  }
  // 願いに書いた物は、使える。名前の条件の「.」は、リンクではない。
  assert.equal(draft('my.cafe を見てください。', 'お礼と my.cafe を送りたい').ok, true);
  assert.equal(draft('your.cafe を見てください。', 'お礼と my.cafe を送りたい').ok, false);
  assert.equal(draft('こちらです https://example.com/menu.html', 'お礼と https://example.com/menu.html を送りたい').ok, true);
  assert.equal(noahSnsEveDraft(eve({ from: ['hanako.sato'] }), line).ok, true);
});

void test('Eve へ送る文は、使えるきっかけと入れてよいリンクだけを渡す', () => {
  const text = noahSnsEveRequest('お礼と https://example.com/menu を送りたい', view('line'));
  assert.match(text, /kinds に使える物: dm。action に使える物: dm, inbox, notify。/u);
  assert.match(text, /これだけです: https:\/\/example\.com\/menu\n/u);
  assert.match(noahSnsEveRequest('お礼', view('slack')), /使える物: dm, mention。.*\n.*\nリンクを入れないで/u);
  assert.ok(noahSnsEveRequest('あ'.repeat(5000), view('x')).length < 6000);
  for (const message of ['Eve の返事を、ルールの下書きとして読めませんでした。もう一度頼むか、型から選んでください。', 'Eve の下書きに、願いに無いリンクがあったので、開きませんでした。']) assert.equal(NOAH_SNS_MESSAGES[message]?.length, 5);
});

void test('5 つの SNS の一言は、本人が自分で埋める欄 0 で、検査に通る下書きになる', () => {
  for (const [wish, provider, keywords, link] of [
    ['LINE で営業時間を聞かれたら返して', 'line', ['営業時間']],
    ['メールで料金を聞かれたら返して', 'mail', ['値段', '料金']],
    ['Slack の DM に「休み」と書かれたら返して', 'slack', ['休み']],
    ['X で「カタログ」と返信した人に https://shop.example.org/c を返したい', 'x', ['カタログ'], 'https://shop.example.org/c'],
    ['YouTube の動画で「教えて」とコメントされたら返して', 'youtube', ['教えて']],
  ]) {
    const plan = noahSnsWishPlan(wish, views, [provider]);
    assert.deepEqual(noahSnsWishNext(plan, views, wish), { kind: 'open', missing: [] }, wish);
    const { spec, gaps } = noahSnsWishDraft(plan.choices[0].card, view(provider), wish);
    assert.deepEqual(gaps, [], wish);
    assert.deepEqual(spec.condition.keywords, keywords, wish);
    assert.deepEqual(spec.writing.links, link ? [link] : [], wish);
    const texts = [...spec.writing.replyTexts, ...spec.writing.dmTexts];
    assert.ok(texts.length && texts.every((text) => text.trim() && !text.includes(NOAH_SNS_SAMPLE_LINK)), wish);
    if (link) assert.ok(texts.some((text) => text.includes(link)), wish);
    const checked = validateNoahSnsRule(spec, adapters[provider]);
    assert.equal(checked.ok, true, `${String(wish)}: ${String(checked.message)}`);
  }
});

void test('一言にある言葉・返す文・時間帯を、それぞれの欄に入れる', () => {
  const draft = (wish) => { const [choice] = noahSnsWishPlan(wish, views, ['line']).choices; return noahSnsWishDraft(choice.card, view(choice.provider), wish); };
  const both = draft('LINE で「予約したい」と送られたら「承りました」と返して');
  assert.deepEqual([both.spec.condition.keywords, both.spec.writing.dmTexts], [['予約したい'], ['承りました']]);
  const open = draft('LINE で営業時間（10時〜19時）の外に返して');
  assert.deepEqual([open.spec.condition.hours.start, open.spec.condition.hours.end], [19, 10]);
  assert.match(open.spec.writing.dmTexts[0], /10 時〜19 時/u);
  // 言っていない営業時間を、相手への文に書かない。
  assert.doesNotMatch(draft('夜の DM に返したい').spec.writing.dmTexts[0], /\d/u);
  // 分のある時刻を、黙って丸めない。
  assert.deepEqual(draft('LINE で営業時間の外、19時半から10時に返して').gaps, ['hours']);
});

void test('一言の返す文は、下書きのどこかの欄に、本人が書いた字のまま入る', () => {
  const said = '承りました！　①番の席です㊗️ﾖﾛｼｸ〜';
  for (const [wish, provider, field] of [
    [`インスタで「詳しく」とコメントされたら「${said}」と返して https://shop.example.org/c も送って`, 'instagram', 'dmTexts'],
    [`インスタで「席」とコメントされたら「${said}」と返して`, 'instagram', 'replyTexts'],
    [`インスタで営業時間を聞かれたら「${said}」と返して`, 'instagram', 'replyTexts'],
    [`ＬＩＮＥ㈱で、か\u3099く「予約」と送られたら「${said}」と返して`, 'line', 'dmTexts'],
    [`LINE で夜の DM に「${said}」と返して`, 'line', 'dmTexts'],
    [`メールが届いたら「${said}」と返して`, 'mail', 'replyTexts'],
    [`X で「カタログ」と返信した人に「${said}」と返して、リンク https://shop.example.org/c も送って`, 'x', 'replyTexts'],
    [`Threads で呼ばれたら「${said}」と返して`, 'threads', 'replyTexts'],
  ]) {
    const { spec } = noahSnsWishDraft(noahSnsWishPlan(wish, views, [provider]).choices[0].card, view(provider), wish);
    assert.ok(spec.writing[field].some((text) => text.includes(said)), wish);
    const checked = validateNoahSnsRule(spec, adapters[provider]);
    assert.equal(checked.ok, true, `${wish}: ${checked.message}`);
  }
  // DM を送った事を伝える文は、DM ではなく、コメントへの返事に入れる。
  const told = noahSnsWishDraft('link-dm', view('instagram'), 'インスタで「詳しく」とコメントされたら「DM を送りました」と返して https://shop.example.org/c を送って').spec.writing;
  assert.deepEqual(told.replyTexts, ['DM を送りました']);
  assert.ok(told.dmTexts[0].split(/\s+/u).some((word) => word === 'https://shop.example.org/c'), told.dmTexts[0]);
});

void test('決められない欄が 1 つの時だけ、その 1 つを聞く。2 つ以上なら、下書きを開かない', () => {
  const wish = 'X で「カタログ」と返信した人にリンクを返したい', plan = noahSnsWishPlan(wish, views, ['x']);
  assert.deepEqual(noahSnsWishNext(plan, views, wish), { kind: 'answer', missing: ['link'] });
  assert.deepEqual(noahSnsWishDraft('x-link', view('x'), wish, { link: 'これです' }).gaps, ['link']);
  const answered = noahSnsWishDraft('x-link', view('x'), wish, { link: 'https://shop.example.org/c' });
  assert.deepEqual([answered.gaps, answered.spec.writing.links], [[], ['https://shop.example.org/c']]);
  const hours = 'LINE で営業時間の外に返して';
  assert.deepEqual(noahSnsWishNext(noahSnsWishPlan(hours, views, ['line']), views, hours), { kind: 'answer', missing: ['hours'] });
  assert.equal(noahSnsWishDraft('after-hours', view('line'), hours, { hours: '20時から8時' }).spec.condition.hours.start, 20);
  const two = '詳しくとコメントされたらリンクを送りたい';
  assert.deepEqual(noahSnsWishNext(noahSnsWishPlan(two, views, ['instagram', 'line']), views, two), { kind: 'consult', missing: ['sns', 'link'] });
  const sns = '営業時間の質問に返事したい';
  assert.deepEqual(noahSnsWishNext(noahSnsWishPlan(sns, views, ['instagram', 'line']), views, sns), { kind: 'choose', missing: ['sns'] });
});

void test('どの道でも、動くまでに押すのは 3 回まで（候補）。最後の「動かす」は本人が押す', () => {
  assert.equal(NOAH_SNS_WISH_PRESSES_MAX, 3);
  for (const [kind, presses] of Object.entries(NOAH_SNS_WISH_PRESSES)) {
    assert.ok(presses.length <= NOAH_SNS_WISH_PRESSES_MAX, kind);
    assert.equal(presses.at(-1), 'run', kind);
    assert.equal(noahSnsWishTriesOnOpen(kind), !presses.includes('try'), kind);
  }
});

/** 画面そのもの（components/noah-sns.tsx）を動かし、口は偽物にする。 */
async function snsScreen(connected, { search = '', extra, agentWriter = true } = {}) {
  const scope = await ownerScopeFor('owner-1'), rules = [], writes = [];
  const lib = async (name) => [`@/lib/${name}`, await import(`../lib/${name}.ts`)];
  const names = ['noah-sns-post-draft', 'noah-sns-stages', 'noah-sns-wish', 'noah-sns-core', 'noah-sns-x-policy', 'noah-wish-store', 'owner-intent', 'noah-navigation', 'noah-engineering-eve', 'noah-make-entry'];
  const ui = screen({ search, modules: Object.fromEntries(await Promise.all(names.map(lib))), fetch: async ({ url, method, body }) => {
    const path = url.split('?')[0];
    if (body) writes.push({ path, method, body });
    const special = extra?.({ url, path, body, rules, scope });
    if (special) return special;
    const reply = (value) => ({ status: 200, body: { ownerScope: scope, ...value } });
    if (path.endsWith('/accounts')) return reply({ signedIn: true, available: true, modelAvailable: true, agentWriter, providers: views, accounts: connected.map((provider) => ({ provider, accountId: `${provider}-1`, username: 'shop', status: 'active', sending: 'on', selfTest: false, errorCode: null, scopes: ['https://www.googleapis.com/auth/gmail.send'], revision: 1 })) });
    if (path.endsWith('/events')) return reply({ events: [] });
    if (path.endsWith('/posts')) return reply({ open: false, posts: [] });
    if (path.endsWith('/preview')) return reply({ ok: true, matched: true, outputs: [], modelAvailable: true });
    if (path.endsWith('/rules')) {
      if (!body) return reply({ rules });
      rules.push({ id: `r${rules.length + 1}`, ...body, state: 'draft', pauseReason: null, snapshotSha256: 'a'.repeat(64), expiresAt: null, sentToday: 0, renewable: false, revision: 1 });
      return reply({ rule: rules.at(-1) });
    }
    const rule = rules.find((item) => path.endsWith(`/${item.id}`));
    if (rule && body?.action === 'approve') { rule.state = 'approved'; rule.revision += 1; return reply({ rule }); }
    return { status: 404, body: { error: 'not found' } };
  } });
  const page = ui.mount('components/noah-sns.tsx');
  await page.flush();
  return { page, rules, writes };
}

void test('画面: 一言を打ってから、探す・試す・動かすの 3 回で動く。続けて 2 回押しても、ルールは 1 つ', async () => {
  const { page, rules, writes } = await snsScreen(['line']);
  await page.change(page.find('textarea')[0], 'LINE で営業時間を聞かれたら返して');
  await page.submit(page.find('form').find((node) => node.props.className === 'wishForm')); await page.flush(); // 1 回目
  await page.click('試す'); await page.flush(); // 2 回目
  assert.equal(rules.length, 0, '試すだけでは保存しない');
  const [go] = page.find('button', 'このルールで自動に送る');
  assert.equal(go.props.disabled, false);
  assert.match(page.text(), /1 日の上限/u, '動かす前に、中身が見えている');
  go.props.onClick(); go.props.onClick(); await page.flush(); // 3 回目（2 度押し）
  assert.deepEqual(rules.map((rule) => [rule.state, rule.provider, rule.accountId]), [['approved', 'line', 'line-1']]);
  assert.deepEqual(writes.map((write) => write.path.split('/').at(-1)), ['preview', 'rules', 'r1']);
});

void test('画面: SNS を選ぶ時と、欄を 1 つ聞く時は、開く時に試しまで済ませるので、3 回で動く', async () => {
  const choose = await snsScreen(['instagram', 'line']);
  await choose.page.change(choose.page.find('textarea')[0], '営業時間の質問に返事したい');
  await choose.page.submit(choose.page.find('form').find((node) => node.props.className === 'wishForm')); await choose.page.flush();
  await choose.page.press(choose.page.find('button').find((node) => node.props['data-provider'] === 'line')); await choose.page.flush();
  assert.match(choose.page.text(), /当たります/u);
  await choose.page.click('このルールで自動に送る'); await choose.page.flush();
  assert.equal(choose.rules[0].state, 'approved');

  const ask = await snsScreen(['x']);
  await ask.page.change(ask.page.find('textarea')[0], 'X で「カタログ」と返信した人にリンクを返したい');
  await ask.page.submit(ask.page.find('form').find((node) => node.props.className === 'wishForm')); await ask.page.flush();
  const form = ask.page.find('form').find((node) => node.props['data-noah-wish-gap'] === 'link');
  await ask.page.change(ask.page.find('input').find((node) => node.props.placeholder === 'https://'), 'https://shop.example.org/c');
  await ask.page.submit(ask.page.find('form').find((node) => node.props['data-noah-wish-gap'] === 'link') ?? form); await ask.page.flush();
  await ask.page.click('このルールで自動に送る'); await ask.page.flush();
  assert.deepEqual([ask.rules[0].state, ask.rules[0].spec.writing.links], ['approved', ['https://shop.example.org/c']]);
});

void test('画面: 見本のリンクが残っている下書きは、動かせない', async () => {
  const { page } = await snsScreen(['x']);
  await page.press(page.find('button').find((node) => node.props.className === 'template' && !node.props.disabled && JSON.stringify(node.props.children).includes('「詳しく」と返信した人'))); await page.flush();
  assert.equal(page.find('button', 'このルールで自動に送る')[0].props.disabled, true);
});

const cameAgent = { source: 'personal', id: '11111111-1111-4111-8111-111111111111', name: '返事の係', purpose: 'お店の質問に答える' };
const fromAgent = (over = {}) => snsScreen(['line'], { search: `agent=personal:${cameAgent.id}`, extra: ({ url, body, scope }) => url.includes('agent=') && !body ? { status: 200, body: { agent: cameAgent, draft: null, ownerScope: scope } } : null, ...over });

void test('画面: Agent の詳細から来たら、その Agent の入った下書きが開き、試して、本人が 1 回押すと動く', async () => {
  const { page, rules, writes } = await fromAgent();
  assert.match(page.text(), /文を書く Agent/u); assert.match(page.text(), /返事の係/u);
  assert.equal(writes.length, 0, '開くだけでは保存しない');
  await page.press(page.find('button', '試す').at(-1)); await page.flush();
  assert.equal(rules.length, 0, '試すだけでは保存しない');
  await page.click('このルールで自動に送る'); await page.flush();
  assert.deepEqual([rules.length, rules[0].state, rules[0].spec.writing.agent], [1, 'approved', { source: cameAgent.source, id: cameAgent.id, name: cameAgent.name }]);
  assert.deepEqual(writes.map((write) => write.path.split('/').at(-1)), ['preview', 'rules', 'r1']);
});

void test('画面: 文を書くモデルが無い間は、Agent の下書きに理由を出し、試しも「動かす」も押せない', async () => {
  const { page } = await fromAgent({ agentWriter: false });
  assert.match(page.text(), /今はモデルが使えないので、この Agent は文を書けません/u);
  assert.equal(page.find('button', '試す').at(-1).props.disabled, true);
  assert.equal(page.find('button', 'このルールで自動に送る')[0].props.disabled, true);
});
