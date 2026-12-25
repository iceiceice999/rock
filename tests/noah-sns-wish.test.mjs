import test from 'node:test';
import assert from 'node:assert/strict';
import { noahSnsAdapters, noahSnsProviderViews } from '../lib/noah-sns-adapters.ts';
import { validateNoahSnsRule } from '../lib/noah-sns-core.ts';
import { NOAH_SNS_MESSAGES } from '../lib/noah-i18n-sns.ts';
import { noahSnsEveDraft, noahSnsEveRequest, noahSnsProvidersInWish, noahSnsTemplateForWish, noahSnsTemplateSpec, noahSnsWishLinks, noahSnsWishPlan } from '../lib/noah-sns-wish.ts';
import { noahXRuleProblem } from '../lib/noah-sns-x-policy.ts';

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
    assert.equal(checked.ok, true, `${wish}: ${checked.message}`);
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
