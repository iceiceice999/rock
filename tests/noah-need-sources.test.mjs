// 負を読む辞書と入口（task 176。lib/noah-need-concepts.ts・lib/noah-need-sources.ts）。ここでは通信しない。
import test from 'node:test';
import assert from 'node:assert/strict';
import { noahCardRoles, noahNeedConcepts, noahRegions } from '../lib/noah-need-concepts.ts';
import {
  NOAH_NEED_EVENT_SOURCES, NOAH_NEED_REFUSED_SOURCES, NoahNeedSourceError, noahDateInText, noahItemSeries, noahNeedEvents, noahNeedEventSensitive,
  noahNeedFromBrowserHistory, noahNeedFromCalendar, noahNeedFromHealth, noahNeedFromMail, noahNeedFromMoney, noahNeedFromOwnPosts,
  noahNeedFromPurchases, noahNeedFromReminders, noahNeedFromScreenTime, noahYen,
} from '../lib/noah-need-sources.ts';

const DAY = 86_400_000;
const NOW = Date.parse('2026-12-08T15:00:00Z'); // 日本時間の 12/9 0:00
const ALL = Object.fromEntries(NOAH_NEED_EVENT_SOURCES.map((source) => [source, true]));
const day = (d) => new Date(NOW - d * DAY).toISOString();

void test('辞書: 種類・段階・分野・繰り返し・期日・強さを、当たった言葉と一緒に読む', () => {
  const menu = noahNeedConcepts('毎週日曜の夜に献立が決まらなくて本当につらい');
  assert.deepEqual(Object.keys(menu.kinds), ['decide'], '「つらい」は種類にしない（気持ちの強さに数える）');
  assert.deepEqual(Object.keys(menu.stages), ['compare'], '「毎週」は段階にしない');
  assert.equal(menu.recurrence, 'weekly');
  assert.ok(menu.emotion > 0);
  assert.deepEqual(Object.keys(menu.domains), ['food']);
  const tax = noahNeedConcepts('確定申告のやり方がわからない、期限が今週中');
  assert.deepEqual([tax.kinds.unknown, tax.stages.research, tax.domains.money, tax.dueInDays, tax.urgent, tax.recurrence], [1, 1, 1, 5, true, 'yearly']);
  const price = noahNeedConcepts('ドバイ 不動産 相場');
  assert.ok((price.kinds.find ?? 0) > (price.kinds.money ?? 0), '「相場」は調べ物として読み、お金の負は弱く');
  assert.equal(noahNeedConcepts('サブスクの解約を忘れて損した').stages.act, 1);
  assert.equal(noahNeedConcepts('今日まで').dueInDays, 0);
});

void test('辞書: 命に関わる言葉と慎重な言葉、地域、カードの役割', () => {
  assert.equal(noahNeedConcepts('もう消えたい').crisis, true);
  assert.equal(noahNeedConcepts('借金の返済が苦しい').sensitive, true);
  assert.equal(noahNeedConcepts('献立が決まらない').sensitive, false);
  assert.deepEqual(noahRegions('米国やカナダの州で、売上税の登録'), ['us', 'ca']);
  assert.deepEqual(noahRegions('ドバイの不動産'), ['ae']);
  assert.deepEqual(noahRegions('HotAPI のつなぎ方'), []);
  assert.deepEqual(noahCardRoles({ tool: 'compare_prices', description: 'Compare prices across stores', readOnly: true }), ['gather', 'compare']);
  assert.deepEqual(noahCardRoles({ tool: 'book_table', description: 'Book a table', readOnly: true }), ['gather'], '読み取りだけの道具は、申し込む役にしない');
  assert.deepEqual(noahCardRoles({ tool: 'x', description: '', readOnly: true }), ['gather']);
});

void test('入口: 読まない入口と知らない入口は止め、許可の無い入口・90 日より前・先の時刻・命に関わる文は捨てる', () => {
  for (const source of NOAH_NEED_REFUSED_SOURCES) assert.throws(() => noahNeedEvents([{ source, text: 'x', at: NOW }], { ...ALL, [source]: true }, NOW), NoahNeedSourceError);
  assert.throws(() => noahNeedEvents([{ source: 'clipboard', text: 'x', at: NOW }], ALL, NOW), NoahNeedSourceError);
  const raw = [
    { source: 'eve-talk', text: '献立が決まらない', at: NOW - DAY },
    { source: 'eve-talk', text: '献立が決まらない', at: NOW - DAY + 60_000 },
    { source: 'noah-search', text: '古い', at: NOW - 91 * DAY },
    { source: 'noah-search', text: '先', at: NOW + 1 },
    { source: 'pain-entrance', text: '死にたいくらい忙しい', at: NOW - DAY },
    { source: 'mail', text: '件名', at: NOW - DAY },
  ];
  const events = noahNeedEvents(raw, { 'eve-talk': true, 'noah-search': true, 'pain-entrance': true }, NOW);
  assert.deepEqual(events.map((event) => [event.source, event.text, event.at]), [['eve-talk', '献立が決まらない', NOW - DAY + 60_000]]);
  assert.deepEqual(noahNeedEvents(raw, {}, NOW), [], '初めは全部オフ');
  assert.equal(noahNeedEventSensitive({ source: 'money', text: 'NETFLIX の毎月の支払い' }), true, '家計の入口は、言葉に関係なく慎重');
});

void test('閲覧の履歴: 検索の言葉と、頁の題名だけを取る（URL は残さない）', () => {
  const chrome = JSON.stringify({ 'Browser History': [
    { url: 'https://www.google.com/search?q=%E7%8C%AB+%E5%A4%9C%E9%B3%B4%E3%81%8D', title: '猫 夜鳴き - Google 検索', time_usec: (NOW - DAY) * 1000 },
    { url: 'https://example.com/blog/cat-night?id=secret', title: '猫の夜鳴きの原因と対策', time_usec: (NOW - DAY) * 1000 },
    { url: 'https://example.com/a', title: 'https://example.com/a', time_usec: (NOW - DAY) * 1000 },
    { url: 'https://example.com/old', title: '古い頁の題名', time_usec: (NOW - 31 * DAY) * 1000 },
  ] });
  const events = noahNeedFromBrowserHistory(chrome, NOW);
  assert.deepEqual(events.map((event) => [event.source, event.text]), [['history-search', '猫 夜鳴き'], ['history-visit', '猫の夜鳴きの原因と対策']]);
  assert.equal(JSON.stringify(events).includes('secret'), false);
  const takeout = JSON.stringify([{ title: 'Searched for 献立 簡単', time: day(2) }, { title: '確定申告 を検索しました', time: day(3) }]);
  assert.deepEqual(noahNeedFromBrowserHistory(takeout, NOW).map((event) => event.text), ['献立 簡単', '確定申告']);
});

void test('予定: iCalendar と Google カレンダーの形を読み、繰り返しと先の予定の期日を取る', () => {
  const ics = ['BEGIN:VCALENDAR', 'BEGIN:VEVENT', 'UID:abc', 'SUMMARY:英会話レッスン', 'DTSTART:20261201T100000Z', 'RRULE:FREQ=WEEKLY;BYDAY=TU', 'LOCATION:秘密の場所', 'END:VEVENT',
    'BEGIN:VEVENT', 'SUMMARY:保育園の面談', 'DTSTART:20261210T010000Z', 'END:VEVENT', 'END:VCALENDAR'].join('\r\n');
  const events = noahNeedFromCalendar(ics, NOW);
  assert.deepEqual(events.map((event) => [event.text, event.recurrence, event.series, event.due !== null]), [['英会話レッスン', 'weekly', 'abc', false], ['保育園の面談', null, null, true]]);
  assert.equal(JSON.stringify(events).includes('秘密'), false, '場所は読まない');
  assert.equal(events[1].at, NOW, '先の予定は「今」の出来事');
  const google = JSON.stringify({ items: [{ summary: '歯医者', start: { dateTime: day(-3) }, id: 'x' }, { summary: 'ジム', start: { date: '2026-12-01' }, recurrence: ['RRULE:FREQ=DAILY'], id: 'g' }] });
  assert.deepEqual(noahNeedFromCalendar(google, NOW).map((event) => [event.text, event.recurrence]), [['歯医者', null], ['ジム', 'daily']]);
});

void test('メール: 件名と日付だけを読み、件名の期日と金額を取る', () => {
  const mail = JSON.stringify([{ subject: 'Re: 【重要】12月20日までにお支払いください ¥3,300', date: day(1), body: '本文の秘密', from: 'a@b.example' }]);
  const [event] = noahNeedFromMail(mail, NOW);
  assert.equal(event.text, '【重要】12月20日までにお支払いください ¥3,300');
  assert.equal(event.amountYen, 3300);
  assert.equal(new Date(event.due).toISOString().slice(0, 10), '2026-12-20');
  assert.equal(JSON.stringify(event).includes('秘密') || JSON.stringify(event).includes('b.example'), false);
  assert.equal(noahDateInText('3/4 締め', NOW) !== null, true);
  assert.equal(noahYen('1,280円'), 1280);
});

void test('買った記録: Amazon の書き出しと JSON を読み、品名を繰り返しの印にする', () => {
  const csv = ['Order Date,Product Name,Total Owed,Shipping Address', `${day(14).slice(0, 10)},"明治おいしい牛乳 1000ml","268","東京都"`, `${day(7).slice(0, 10)},"明治おいしい牛乳 1000ml","268","東京都"`].join('\n');
  const events = noahNeedFromPurchases(csv, NOW);
  assert.deepEqual(events.map((event) => [event.text, event.amountYen, event.series]), [['明治おいしい牛乳 1000ml', 268, '明治おいしい牛乳'], ['明治おいしい牛乳 1000ml', 268, '明治おいしい牛乳']]);
  assert.equal(JSON.stringify(events).includes('東京都'), false, '住所の列は読まない');
  assert.equal(noahItemSeries('洗剤（詰め替え）2袋セット'), '洗剤');
  assert.equal(noahNeedFromPurchases(JSON.stringify([{ item: '電池', at: day(3), amountYen: '¥500' }]), NOW)[0].amountYen, 500);
});

void test('リマインダー: 済んでいない物は「今」の出来事にし、期日を過ぎた物に印を付ける', () => {
  const events = noahNeedFromReminders(JSON.stringify([
    { title: '住民税の支払い', due: day(2), done: false, at: day(40) },
    { title: '済んだ用事', due: day(5), status: 'completed', updated: day(4) },
  ]), NOW);
  assert.deepEqual(events.map((event) => [event.text, event.at === NOW, event.overdue]), [['住民税の支払い', true, true], ['済んだ用事', false, false]]);
});

void test('自分の投稿・画面の時間・健康・家計は、要る分だけを作る', () => {
  const posts = 'window.YTD.tweets.part0 = ' + JSON.stringify([
    { tweet: { full_text: '@friend 献立が決まらない https://t.co/x', created_at: new Date(NOW - DAY).toUTCString() } },
    { tweet: { full_text: 'RT @other: 人の投稿', created_at: new Date(NOW - DAY).toUTCString() } },
  ]);
  assert.deepEqual(noahNeedFromOwnPosts(posts, NOW).map((event) => event.text), ['献立が決まらない']);
  const screen = noahNeedFromScreenTime(JSON.stringify([{ category: 'SNS', minutesPerWeek: 900, weekStart: day(7) }, { category: '仕事効率化', minutesPerWeek: 60, weekStart: day(7) }]), NOW);
  assert.deepEqual(screen.map((event) => [event.text, event.minutes]), [['SNS に週 15 時間 時間がかかる', 900]]);
  const health = noahNeedFromHealth(JSON.stringify(Array.from({ length: 7 }, (_, i) => ({ date: day(i).slice(0, 10), sleepMinutes: 300, steps: 9000 }))), NOW);
  assert.deepEqual(health.map((event) => event.text), ['睡眠が短い週が続いて、眠れない']);
  assert.equal(/\d/u.test(health[0].text), false, '数字そのものは残さない');
  const money = ['date,description,amount', `${day(60).slice(0, 10)},NETFLIX.COM,1490`, `${day(30).slice(0, 10)},NETFLIX.COM,1490`, `${day(5).slice(0, 10)},振込手数料,440`, `${day(6).slice(0, 10)},スーパー山田,3210`].join('\n');
  const lines = noahNeedFromMoney(money, NOW);
  const byText = (a, b) => String(a[0]).localeCompare(String(b[0]));
  assert.deepEqual(lines.map((event) => [event.text, event.amountYen, event.recurrence ?? null]).sort(byText), [['NETFLIX.COM の毎月の支払い', 1490, 'monthly'], ['NETFLIX.COM の毎月の支払い', 1490, 'monthly'], ['振込手数料 の手数料', 440, null]].sort(byText));
  assert.equal(JSON.stringify(lines).includes('スーパー'), false, '1 回だけの買い物は残さない');
});
