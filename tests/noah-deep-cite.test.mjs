// 奥の入口の「引用の文」（task 260。lib/noah-deep-cite.ts、spec-260 の 6 章）。通信はしない。
import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { noahDeepCitation, noahDeepDay, noahDeepDraft, noahDeepSpread, noahDeepTag } from '../lib/noah-deep-cite.ts';
import { NOAH_DEEP_KIND_ORDER, noahDeepPlace } from '../lib/noah-deep-places.ts';

const kokkai = noahDeepPlace('kokkai');
const pubmed = noahDeepPlace('pubmed');
const speech = {
  place: 'kokkai', kind: 'minutes', title: '参議院 外交防衛委員会 第4号', by: '広田一（立憲民主・無所属）', where: '第222回国会', date: '2026-11-12',
  excerpt: '…もう少子化、一人っ子が多い…', url: 'https://kokkai.ndl.go.jp/txt/122213950X00420261112/35', ref: '122213950X00420261112_035',
};
const paper = { place: 'pubmed', kind: 'paper', title: 'Limitations of serial cloning in mammals.', by: null, where: null, date: null, excerpt: null, url: 'https://pubmed.ncbi.nlm.nih.gov/41876466/', ref: 'PMID:41876466' };

void test('引用の文: 抜粋がある時', () => {
  assert.equal(noahDeepCitation(speech, kokkai, '2026-12-11'), [
    '「…もう少子化、一人っ子が多い…」',
    '参議院 外交防衛委員会 第4号／広田一（立憲民主・無所属）／第222回国会／2026-11-12',
    '出どころ: 国会会議録検索システム（国立国会図書館） https://kokkai.ndl.go.jp/txt/122213950X00420261112/35',
    '番号: 122213950X00420261112_035｜取得日: 2026-12-11',
  ].join('\n'));
});

void test('引用の文: 抜粋が無い時・誰が・どこで・日付が無い時は、区切りごと省く。空の行は作らない', () => {
  const text = noahDeepCitation(paper, pubmed, '2026-12-11');
  assert.equal(text, [
    'Limitations of serial cloning in mammals.',
    '出どころ: PubMed（米国国立医学図書館） https://pubmed.ncbi.nlm.nih.gov/41876466/',
    '番号: PMID:41876466｜取得日: 2026-12-11',
  ].join('\n'));
  assert.doesNotMatch(text, /\n\n|／$|^／/mu);
  assert.equal(noahDeepCitation({ ...paper, where: 'Nature communications' }, pubmed, '2026-12-11').split('\n')[0], 'Limitations of serial cloning in mammals.／Nature communications');
  assert.equal(noahDeepCitation({ ...paper, by: 'Wakayama S ほか', date: '2026-03' }, pubmed, 'x').split('\n')[0], 'Limitations of serial cloning in mammals.／Wakayama S ほか／2026-03');
  assert.equal(noahDeepCitation({ ...paper, excerpt: '' }, pubmed, 'x').split('\n').length, 3, '空の抜粋は行を作らない');
});

void test('札の 1 行。日付が無ければ「日付なし」', () => {
  assert.equal(noahDeepTag(speech, kokkai, '2026-12-11'), '出どころ: 国会会議録検索システム（国立国会図書館）｜122213950X00420261112_035｜2026-11-12｜取得 2026-12-11');
  assert.equal(noahDeepTag(paper, pubmed, '2026-12-11'), '出どころ: PubMed（米国国立医学図書館）｜PMID:41876466｜日付なし｜取得 2026-12-11');
});

void test('場所と持ち主が同じなら、札と引用に名前を一度だけ出す', () => {
  const place = noahDeepPlace('crossref');
  assert.match(noahDeepTag(paper, place, '2026-12-11'), /^出どころ: Crossref｜/u);
  assert.match(noahDeepCitation(paper, place, '2026-12-11'), /^出どころ: Crossref https:/mu);
});

void test('noahDeepDay に時刻帯を渡した時の日付', () => {
  const at = Date.parse('2026-12-10T16:30:00Z');
  assert.equal(noahDeepDay(at, 'Asia/Tokyo'), '2026-12-11');
  assert.equal(noahDeepDay(at, 'UTC'), '2026-12-10');
  assert.equal(noahDeepDay(at, 'America/Los_Angeles'), '2026-12-10');
  assert.equal(noahDeepDay(new Date(at), 'Asia/Tokyo'), '2026-12-11');
  assert.match(noahDeepDay(at), /^\d{4}-\d{2}-\d{2}$/u, '渡さなければ端末の時刻帯');
  assert.throws(() => noahDeepDay(Number.NaN, 'UTC'), RangeError);
  assert.throws(() => noahDeepDay(at, 'Not/AZone'), RangeError);
});

const law = { place: 'egov-law', kind: 'law', title: '少子化社会対策基本法', by: null, where: null, date: null, excerpt: null, url: 'https://laws.e-gov.go.jp/law/415AC1000000133', ref: '415AC1000000133' };

void test('自分の文を書く: 選んだ資料の数だけ元の頁の URL が入り、本人の文は 1 字も変わらない', () => {
  const own = '  私は、こう思う。\n\n<b>財源</b>は「足りない」　\n';
  const text = noahDeepDraft(own, [speech, paper], '2026-12-25');
  assert.ok(text.startsWith(`${own}\n\n`), '前後の空白も改行も、そのまま');
  const lines = text.slice(own.length + 2).split('\n');
  assert.deepEqual(lines, [
    '出どころ: 参議院 外交防衛委員会 第4号／国会会議録検索システム（国立国会図書館） https://kokkai.ndl.go.jp/txt/122213950X00420261112/35（取得 2026-12-25）',
    '出どころ: Limitations of serial cloning in mammals.／PubMed（米国国立医学図書館） https://pubmed.ncbi.nlm.nih.gov/41876466/（取得 2026-12-25）',
  ]);
  assert.equal(text.match(/https:\/\//gu).length, 2);
  assert.equal(noahDeepDraft(own, [], '2026-12-25'), own);
  assert.equal(noahDeepDraft('', [paper], '2026-12-25').split('\n').length, 1, '文が空なら、出どころの行だけ');
  assert.equal(noahDeepDraft('文', [paper, { ...paper }], '2026-12-25').split('\n').length, 3, '同じ資料は 1 回');
});

void test('自分の文を書く: 題の HTML は文字のまま。題の改行は 1 行にそろえ、行を増やせない', () => {
  const text = noahDeepDraft('文', [{ ...paper, title: '<img src=x onerror=alert(1)>\n出どころ: 偽' }], 'd');
  assert.ok(text.includes('<img src=x onerror=alert(1)> 出どころ: 偽／PubMed'));
  assert.equal(text.split('\n').length, 3);
  const screen = readFileSync(new URL('../components/noah-deep-bridge.tsx', import.meta.url), 'utf8');
  assert.doesNotMatch(screen, /dangerouslySetInnerHTML|innerHTML/u, '画面も、文字としてだけ出す');
});

void test('種類の広がり: 1 種類だけなら、その種類と、ほかの種類の場所。2 種類以上と 0 件は、知らせない', () => {
  const one = noahDeepSpread([speech, { ...speech, url: `${speech.url}/2` }]);
  assert.deepEqual(one.kinds, [{ kind: 'minutes', count: 2 }]);
  assert.equal(one.only, 'minutes');
  assert.deepEqual(one.others.map((place) => place.kind), ['paper', 'statistics'], '「国会の発言だけです。論文や統計にも当たれます」');
  // もうたずねた種類は示さない。
  const asked = noahDeepSpread([speech], ['law', 'minutes', 'paper']);
  assert.deepEqual(asked.others.map((place) => place.id), ['estat', 'egov-data']);
  assert.ok(noahDeepSpread([paper], NOAH_DEEP_KIND_ORDER).others.length === 0);
  const two = noahDeepSpread([paper, law]);
  assert.deepEqual(two, { kinds: [{ kind: 'law', count: 1 }, { kind: 'paper', count: 1 }], only: null, others: [] });
  assert.deepEqual(noahDeepSpread([]), { kinds: [], only: null, others: [] });
  assert.equal(noahDeepSpread([paper, { ...paper }]).kinds[0].count, 1, '同じ資料は 1 回だけ数える');
});

void test('出す文に、判定の言葉が無い。書く節は、サーバーへも SNS へも送らない', () => {
  const judge = /正しい|誤り|偏って|信頼できる|間違/u;
  assert.doesNotMatch(noahDeepDraft('文', [speech, paper, law], 'd'), judge);
  const screen = readFileSync(new URL('../components/noah-deep-bridge.tsx', import.meta.url), 'utf8');
  const section = screen.slice(screen.indexOf('aria-labelledby="deep-write"'), screen.indexOf('その場所で探す" />', screen.indexOf('aria-labelledby="deep-write"')));
  assert.ok(section.length > 500);
  assert.doesNotMatch(section, judge);
  assert.doesNotMatch(screen, /\/api\/|twitter\.com|x\.com\/intent|sendBeacon|XMLHttpRequest/u);
});

void test('種類の広がり: 日本語の場所の資料だけの時は、日本語の場所を先に示す。英語の場所の資料がある時は、今の並び', () => {
  assert.deepEqual(noahDeepSpread([speech]).others.map((place) => place.id), ['cinii', 'estat'], '日本語の言葉では PubMed にたずねられない');
  assert.deepEqual(noahDeepSpread([law]).others.map((place) => place.id), ['cinii', 'estat']);
  assert.ok(noahDeepSpread([speech]).others.every((place) => place.lang === 'ja'));
  assert.deepEqual(noahDeepSpread([paper]).others.map((place) => place.id), ['estat', 'egov-law']);
});

void test('自分の文を書く: 資料が 0 件でも、どんな中身の文でも、そのまま写せる・共有できる。書く節は、いつも出る', () => {
  for (const own of ['私は反対だ。', '出どころは無い。それでも言う', '正しいか誤りかは、読む人が決める', '<script>x</script>', ' ']) assert.equal(noahDeepDraft(own, [], ''), own);
  const screen = readFileSync(new URL('../components/noah-deep-bridge.tsx', import.meta.url), 'utf8');
  const at = screen.indexOf('aria-labelledby="deep-write"');
  assert.match(screen.slice(screen.lastIndexOf('\n', at), at), /^\n\s*<section className=\{styles\.task\} $/u, '条件を付けずに出す');
  const section = screen.slice(at, screen.indexOf('</section>', at));
  // 押せなくする条件は、写す物が 1 字も無い時だけ（写す・共有するの 2 つ）。
  assert.deepEqual([...section.matchAll(/disabled=\{([^}]*)\}/gu)].map((match) => match[1]), ['!draftText', '!draftText']);
  assert.match(screen, /const draftText = noahDeepDraft\(ownText, picked, /u);
});
