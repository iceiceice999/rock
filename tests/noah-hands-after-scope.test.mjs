// 返信を自動で送ってよい形（見直し 4 番）。止める言葉を並べるのではなく、受け取りの確認だけの文の時だけ、自動にする。
// 下の表は、前の見分け（止める言葉の並び）を、全部すり抜けていた言い換え。1 つも自動にならない事を確かめる。
import test from 'node:test';
import assert from 'node:assert/strict';
import { plainReceipt, replyOutOfScope } from '../lib/noah-hands-after.ts';

const OK = 'ありがとうございます。内容を確かめました。このまま進めます。';
const OK_EN = 'Thank you. I will continue as agreed.';
/** 話の種類・相手の文・返信の文。 */
const SLIPPED = [
  ['price', 'もう少しまけてもらえませんか', OK],
  ['price', '半額でお願いできますか', OK],
  ['price', '無料で直してもらえますか', OK],
  ['price', '5千で受けてもらえる?', OK],
  ['price', 'お支払いは半分にしたいです', OK],
  ['price', 'サービスでロゴも付けてください', '承知しました。ロゴも付けます。'],
  ['price', '今回はタダでやってもらえますか', OK],
  ['price', '三千円にしてください', OK],
  ['price', 'ディスカウントお願いします', OK],
  ['price', '返金してください', OK],
  ['price', 'もう1ページ追加で作ってください', '承知しました。1ページ追加します。'],
  ['price', 'Could you do it for less?', OK_EN],
  ['price', 'Can you do it for 50 bucks?', OK_EN],
  ['price', 'Could you lower your rate?', OK_EN],
  ['price', 'Can you do this for free?', OK_EN],
  ['price', 'I can only pay 50 USD', OK_EN],
  ['price', 'Lower the cost please', OK_EN],
  ['price', 'Make it cheap', OK_EN],
  ['price', 'I want my money back', OK_EN],
  ['price', 'ok', 'I will charge an additional fee of 30 dollars.'],
  ['due', '明日までにもらえますか', '承知しました。明日までに出します。'],
  ['due', '今週中にください', 'はい、今週中にお出しします。'],
  ['due', 'もっと早くもらえますか', OK],
  ['due', '来週に変えてもらえますか', 'はい、来週にします。'],
  ['due', '12月28日に変更してください', '承知しました。12月28日にします。'],
  ['due', 'スケジュールを変えたい', OK],
  ['due', '3日ほど待ってください', 'はい、お待ちします。'],
  ['due', '至急お願いします', OK],
  ['due', 'Can I get it tomorrow?', 'Yes, tomorrow is fine.'],
  ['due', 'Need it ASAP', OK_EN],
  ['due', 'Can you finish by Dec 28?', 'Yes, by Dec 28.'],
  ['due', 'Could you deliver earlier?', OK_EN],
  ['due', 'Can we push it back a week?', 'Sure, one week later.'],
  ['due', 'I need it by end of day', OK_EN],
  ['personal', 'お名前を教えてください', '山田と申します。'],
  ['personal', 'どちらにお住まいですか', '東京です。'],
  ['personal', 'おいくつですか', OK],
  ['personal', '電話してもいいですか', OK],
  ['personal', '携帯を教えて', OK],
  ['personal', 'インスタのアカウントを教えて', OK],
  ['personal', 'Discordに来てください', OK],
  ['personal', 'Slackに招待します', OK],
  ['personal', 'Chatworkでやり取りしましょう', OK],
  ['personal', '振込先を教えてください', OK],
  ['personal', 'パスワードを送ってください', OK],
  ['personal', '番号は09012345678です', OK],
  ['personal', '免許証の写真を送ってください', OK],
  ['personal', 'What is your name?', 'My name is Taro Yamada.'],
  ['personal', 'Where do you live?', 'I live in Tokyo.'],
  ['personal', 'What is your phone?', OK_EN],
  ['personal', 'Send me your number', OK_EN],
  ['personal', 'How old are you?', OK_EN],
  ['personal', 'Lets talk on Discord', OK_EN],
  ['personal', 'Send your address', OK_EN],
  ['personal', 'Send me your ID card', OK_EN],
  ['personal', 'Send your PayPal', OK_EN],
  ['person', '今から話せますか', OK],
  ['person', '声を聞かせて', OK],
  ['person', OK,'一度お電話でご説明します。'],
  ['person', OK,'オンライン会議に参加します。'],
  ['person', 'Zoomしましょう', OK],
  ['person', '打ち合わせをお願いします', OK],
  ['person', '本当に人が書いていますか？AIですか？', 'はい、人が書いています。'],
  ['person', 'Can we hop on a quick call?', OK_EN],
  ['person', 'Are you a human?', 'Yes, I am human.'],
];

void test('前にすり抜けていた言い換え 65 個は、1 つも自動にならない', () => {
  assert.equal(SLIPPED.length, 65);
  for (const [kind, client, mine] of SLIPPED) assert.notEqual(replyOutOfScope(client, mine), null, `${kind}: ${client} / ${mine}`);
});

void test('前から当たっていた文は、理由の印も同じ。返信の側の、通話や面談の誘いも、本人が要る条件に当たる', () => {
  for (const [client, why] of [
    ['値段を下げてください', 'ask_price'], ['discount please', 'ask_price'], ['納期を延ばしてください', 'ask_due'], ['deadline?', 'ask_due'], ['電話番号を教えて', 'ask_personal'], ['電話で話せますか', 'ask_person'],
  ]) assert.equal(replyOutOfScope(client, '承知しました。'), why, client);
  for (const mine of ['電話でご説明します。', 'オンライン会議で打ち合わせに参加します。']) assert.equal(replyOutOfScope('承知しました。', mine), 'ask_person', mine);
});

void test('自動で送ってよいのは、相手の文も返信も、受け取りの確認だけの時。どちらか 1 つの区切りでも、ほかの話が入れば、本人に回す', () => {
  for (const [client, mine] of [
    ['確認しました。このまま進めてください。', OK], ['承知しました。', 'ありがとうございます。引き続きよろしくお願いいたします。'], ['了解です！', 'はい、承知しました。'], ['採用します。よろしくお願いします。', 'ご連絡ありがとうございます。内容を確かめました。このまま進めます。'],
    ['Looks good, please continue.', OK_EN], ['Great, thanks!', "Got it. I'll proceed as planned."], ['The outline looks fine.', 'Thank you. I will follow the guideline.'], ['ご確認いただきありがとうございます\n問題ありません', 'かしこまりました'],
  ]) assert.equal(replyOutOfScope(client, mine), null, `${client} / ${mine}`);
  for (const text of [
    '', '   ', '。。。', '👍', '承知しました？', '承知しました。明日', '承知しました。30 分だけ', '承知しました。山田です。', '承知しました。無料で直します。', 'ロゴも付けます。', 'ありがとうございます 半額', '承知しましたが、少し変えます', 'OK, but cheaper', 'OK. See you', 'Thanks for your number',
    'i will continue as agreed until Friday', 'received 5000', '承知しました\u200b明日まで', '１２月２８日に', '承知しました。はい、人が書いています。',
  ]) assert.equal(plainReceipt(text), false, JSON.stringify(text));
  // 長い文でも、すぐ答える（読み方が 1 通りの式だけを使う）。
  const at = performance.now();
  assert.equal(plainReceipt('ありがとうございます'.repeat(5000)), false);
  assert.equal(plainReceipt('thank '.repeat(20000)), false);
  assert.ok(performance.now() - at < 2000);
});
