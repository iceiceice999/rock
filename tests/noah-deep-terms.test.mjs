// 奥の入口の「探す言葉」（task 260。lib/noah-deep-terms.ts、spec-260 の 2 章）。通信はしない。
import test from 'node:test';
import assert from 'node:assert/strict';
import {
  NOAH_DEEP_CHIPS, NOAH_DEEP_TEXT_MAX, noahDeepClean, noahDeepPick, noahDeepRead, noahDeepSegmenter, noahDeepTermOk,
} from '../lib/noah-deep-terms.ts';

const read = (text, segment = null) => noahDeepRead(text, { segment });
const words = (reading) => reading.candidates.map((candidate) => candidate.text);

void test('続けて書いたカタカナと漢字の名詞は一語にする', () => {
  for (const segment of [null, noahDeepSegmenter()]) {
    const result = read('マイナ保険証の利用とインボイス制度の見直し', segment);
    for (const word of ['マイナ保険証', 'インボイス制度']) assert.ok(words(result).includes(word), word);
    for (const word of ['マイナ', '保険証', 'インボイス', '制度']) assert.ok(!words(result).includes(word), word);
  }
  assert.ok(words(read('マイナ 保険証')).includes('マイナ'));
  assert.ok(words(read('マイナ 保険証')).includes('保険証'));
});

void test('税収上振れの途中で切らず、賃金が上振れる文では賃金を維持する', () => {
  const tax = '税収上振れを見込む';
  const splitTax = (text) => text === tax ? ['税収', '上', '振', 'れ', 'を', '見込む'] : null;
  for (const segment of [null, splitTax, noahDeepSegmenter()]) {
    assert.equal(read(tax, segment).terms.ja[0], '税収上振れ');
    assert.ok(!words(read(tax, segment)).includes('税収上'));
  }
  assert.equal(read('賃金が上振れると税収が増える', noahDeepSegmenter()).terms.ja[0], '賃金');
});

void test('整える: NFKC・制御文字・続く空白・2,000 字で切る。文字列でない物は空', () => {
  assert.equal(noahDeepClean('ＡＢＣ　１２３\t\n\u0007x'), 'ABC 123 x');
  assert.equal(noahDeepClean('  ｲﾝﾎﾞｲｽ  '), 'インボイス');
  assert.equal(Array.from(noahDeepClean('あ'.repeat(5000))).length, NOAH_DEEP_TEXT_MAX);
  assert.equal(Array.from(noahDeepClean('😀'.repeat(2500))).length, NOAH_DEEP_TEXT_MAX, '字はコードポイントで数える');
  for (const value of [null, undefined, 1, {}, ['少子化']]) assert.equal(noahDeepClean(value), '');
  assert.deepEqual(noahDeepRead(null, { segment: null }), { text: '', urls: [], candidates: [], terms: { ja: [], latin: [] } });
});

void test('URL は 3 つまで取り出し、末尾の句読点と # より後ろを落とす。名前とパスワードが入った物は捨てる。URL の中の語は言葉にならない', () => {
  const reading = read('見て https://www.example.com/a/report.html#top。と http://example.org/x?y=1、と https://user:pass@example.net/z と https://a.jp/1 と https://b.jp/2');
  assert.deepEqual(reading.urls, ['https://www.example.com/a/report.html', 'http://example.org/x?y=1', 'https://a.jp/1']);
  for (const word of ['https', 'com', 'www', 'example', 'report.html', 'user', 'pass']) assert.equal(words(reading).some((w) => w.toLowerCase().includes(word)), false, word);
  assert.deepEqual(read('「https://x.jp/a」（https://y.jp/b）').urls, ['https://x.jp/a', 'https://y.jp/b'], 'かぎかっこ・丸かっこの手前まで');
  assert.deepEqual(read('「ftp://x.jp/a」と mailto:a@b.jp').urls, [], 'http と https だけ');
  assert.deepEqual(read('https://x.jp/a https://x.jp/a#b').urls, ['https://x.jp/a'], '同じ URL は 1 回');
});

void test('宛名（@name）は消える。#少子化 は「少子化」が残る', () => {
  const reading = read('@tanaka_123 さんへ #少子化 ＃財源 の話 @Bob');
  assert.equal(words(reading).some((w) => /tanaka|bob/iu.test(w)), false);
  assert.deepEqual(reading.terms.ja, ['少子化', '財源']);
});

/** 決まった語の並びを返す偽の関数（文の全体を受け取る。「・」で区切った並びを返す）。 */
const fake = (dotted) => () => dotted.split('・');
const partsOf = (reading) => reading.candidates.filter((c) => c.part).map((c) => c.text);

void test('語に分ける関数は、URL と宛名を抜いた後の文の全体を受け取る', () => {
  const seen = [];
  read('少子化 https://x.jp/a @bob の話', (text) => { seen.push(text); return null; });
  assert.deepEqual(seen, ['少子化     の話'], 'URL と宛名は、それぞれ空白 1 つになる');
});

void test('「日本の若者の投票率は年々下がり続けている」→ 日本語の言葉は「若者」「投票率」（偽の関数でも null でも同じ）', () => {
  const text = '日本の若者の投票率は年々下がり続けている';
  assert.deepEqual(read(text, fake('日本・の・若者・の・投票・率・は・年々・下がり・続・け・て・いる')).terms.ja, ['若者', '投票率']);
  assert.deepEqual(read(text, null).terms.ja, ['若者', '投票率']);
});

void test('「少子化対策の財源として、消費税を上げるべきだ」→ どちらの時も「少子化対策」「財源」「消費税」。部分の候補は偽の関数の時だけ', () => {
  const text = '少子化対策の財源として、消費税を上げるべきだ';
  const words = fake('少子化・対策・の・財源・として・、・消費・税・を・上げる・べ・きだ');
  const a = read(text, words);
  assert.deepEqual(a.terms.ja, ['少子化対策', '財源', '消費税']);
  assert.deepEqual(partsOf(a), ['少子化', '対策']);
  assert.deepEqual(a.candidates.slice(-2).map((c) => [c.text, c.part]), [['少子化', true], ['対策', true]], '部分の候補は最後');
  assert.equal(a.candidates[0].part, false);
  assert.deepEqual(partsOf(read(text, fake('少子・化・対策・の・財源・として・、・消費・税・を・上げる・べ・きだ'))), ['少子化', '対策'], '後ろに付く字は前の語に付く');
  const plain = read(text, null);
  assert.deepEqual(plain.terms.ja, ['少子化対策', '財源', '消費税']);
  assert.deepEqual(partsOf(plain), [], 'null の時は、部分の候補が無い');
});

void test('「賃上げを求める声が広がっている」→ 偽の関数の時「賃上げ」（かな混じりの語）。null の時「賃上」', () => {
  const text = '賃上げを求める声が広がっている';
  assert.deepEqual(read(text, fake('賃上げ・を・求める・声・が・広・が・って・いる')).terms.ja, ['賃上げ']);
  assert.deepEqual(read(text, null).terms.ja, ['賃上']);
});

void test('「税収増えても賃金上がらない」→ 偽の関数でも null でも「税収」「賃金」（動詞の頭の 1 字を外す）', () => {
  const text = '税収増えても賃金上がらない';
  assert.deepEqual(read(text, fake('税収・増え・て・も・賃金・上・が・ら・ない')).terms.ja, ['税収', '賃金']);
  assert.deepEqual(read(text, null).terms.ja, ['税収', '賃金']);
});

void test('「人口減少続く地方」→ 偽の関数でも null でも「人口減少」「地方」', () => {
  const text = '人口減少続く地方';
  assert.deepEqual(read(text, fake('人口・減少・続く・地方')).terms.ja, ['人口減少', '地方']);
  assert.deepEqual(read(text, null).terms.ja, ['人口減少', '地方']);
});

void test('「子育て支援金の負担」→ 偽の関数の時「子育て」「支援金」「負担」', () => {
  assert.deepEqual(read('子育て支援金の負担', fake('子育て・支援・金・の・負担')).terms.ja, ['子育て', '支援金', '負担']);
});

void test('「個人情報保護委員会」はそのまま 1 つの言葉。部分の候補は「個人」「保護」「委員会」。「新型出生前診断」もそのまま', () => {
  const reading = read('個人情報保護委員会', fake('個人・情報・保護・委員・会'));
  assert.deepEqual(reading.terms.ja, ['個人情報保護委員会']);
  assert.deepEqual(partsOf(reading), ['個人', '保護', '委員会']);
  assert.deepEqual(read('個人情報保護委員会', null).terms.ja, ['個人情報保護委員会']);
  assert.deepEqual(read('新型出生前診断', fake('新型・出生・前・診断')).terms.ja, ['新型出生前診断']);
});

void test('11 字以上の漢字の並びは、そのままでは候補にならず、並びの中の語が普通の候補になる。null の時は 4 字ずつ', () => {
  const run = '独立行政法人国立印刷局';
  const reading = read(run, fake('独立・行政・法人・国立・印刷・局'));
  assert.deepEqual(reading.candidates.map((c) => [c.text, c.part]), [['独立', false], ['行政', false], ['法人', false], ['国立', false], ['印刷局', false]]);
  assert.deepEqual(reading.terms.ja, ['独立', '行政', '法人']);
  assert.deepEqual(words(read(run, null)), ['独立行政', '法人国立', '印刷局']);
  assert.deepEqual(words(read('東京都千代田区永田町一丁目', null)), ['東京都千', '代田区永', '田町一丁目'], '最後の 1 字は前に付く');
  assert.deepEqual(words(read('東京都千代田区永田町', null)), ['東京都千代田区永田町'], '10 字までは 1 つ');
});

void test('「日本経済」は「日本経済」のまま。「日本」だけの時は候補にならない', () => {
  assert.deepEqual(read('日本経済', null).terms.ja, ['日本経済']);
  assert.deepEqual(read('日本経済', fake('日本・経済')).terms.ja, ['日本経済']);
  assert.deepEqual(read('日本', null).candidates, []);
  assert.deepEqual(read('日本', fake('日本')).candidates, []);
});

void test('偽の関数が、例外を投げる・配列でない物を返す・つなげても元に戻らない配列を返す時は、null の時と同じ答え', () => {
  const text = '少子化対策の財源として、消費税を上げるべきだ。賃上げを求める';
  const expected = read(text, null);
  const broken = [() => { throw new Error('x'); }, () => 'x', () => ({}), () => null, () => [1, 2], () => ['少子化', '対策'], fake('少子化対策の財源として、消費税を上げるべきだ。賃上げを求める・')];
  for (const segment of broken) assert.deepEqual(read(text, segment), expected);
});

void test('同じ言葉が別の所に普通の候補としてある時は、普通の候補だけを残す', () => {
  const reading = read('少子化対策と少子化', fake('少子化・対策・と・少子化'));
  const row = reading.candidates.find((c) => c.text === '少子化');
  assert.equal(row.part, false);
  assert.equal(row.count, 2);
  assert.deepEqual(reading.terms.ja, ['少子化', '少子化対策']);
});

void test('助詞の前の 1 字は外さない。送りがなの前の 1 字だけを外す', () => {
  assert.ok(words(read('マイナ保険証のトラブル', fake('マイ・ナ・保険・証・の・トラブル'))).includes('マイナ保険証'));
  assert.deepEqual(read('保険証って何', fake('保険・証・って・何')).terms.ja, ['保険証']);
  assert.deepEqual(read('東京都の合計特殊出生率', fake('東京・都・の・合計・特殊・出生率')).terms.ja, ['東京都', '合計特殊出生率']);
  assert.deepEqual(read('最高裁が判断した', fake('最高・裁・が・判断・した')).terms.ja, ['最高裁', '判断']);
  assert.deepEqual(read('税収上振れ', fake('税収・上・振・れ')).terms.ja, ['税収上振れ']);
  assert.deepEqual(read('賃金上がらない', fake('賃金・上・が・ら・ない')).terms.ja, ['賃金'], '「が」の後ろに「ら」の時は外す');
  assert.deepEqual(read('賃金上がる', fake('賃金・上・が・る')).terms.ja, ['賃金']);
  assert.deepEqual(read('年金減続く', fake('年金・減・続・く')).terms.ja, ['年金減'], '外すのは 1 回だけ（続けては外さない）');
});

void test('数字のすぐ後ろの、数える字を外す（偽の関数でも null でも）。漢数字の後ろでは外さない', () => {
  const text = '給付金10万円を配る。2024年度予算、30代女性、月500円徴収、18歳選挙権、1人当たり';
  const segmented = read(text, fake('給付・金・10・万・円・を・配る・。・2024・年度・予算・、・30・代・女性・、・月・500・円・徴収・、・18・歳・選挙・権・、・1・人当たり'));
  assert.deepEqual(words(segmented), ['給付金', '予算', '女性', '徴収', '選挙権']);
  const plain = words(read(text, null));
  for (const good of ['給付金', '予算', '女性', '徴収', '選挙権']) assert.ok(plain.includes(good), good);
  for (const bad of ['万円', '年度予算', '代女性', '円徴収', '歳選挙権', '人当']) assert.ok(!plain.includes(bad), bad);
  assert.deepEqual(read('三権分立', null).terms.ja, ['三権分立']);
  assert.deepEqual(read('三権分立', fake('三権・分立')).terms.ja, ['三権分立']);
  assert.deepEqual(read('100年安心', null).terms.ja, ['安心']);
  assert.deepEqual(read('10万円', null).candidates, [], '外した後に 2 字に足りなければ候補にしない');
  assert.deepEqual(read('100年安心', fake('100・年・安心')).terms.ja, ['安心']);
});

void test('足した数えない言葉（政府・批判・反対、英語の is・to・according）は入らない。全部が大文字の WHO・IT・US は入る', () => {
  assert.deepEqual(read('政府の方針に批判と反対が集まる', null).candidates, []);
  assert.deepEqual(read('it is to according who us', null).candidates, []);
  assert.deepEqual(read('WHO IT US AI who it us', null).terms.latin, ['WHO', 'IT', 'US', 'AI']);
  assert.deepEqual(read('WHOのパンデミック条約', null).terms, { ja: ['パンデミック条約'], latin: ['WHO'] });
});

void test('部分の候補は、noahDeepPick で自動では選ばれない。added に入れた時だけ選ばれる', () => {
  const { candidates } = read('少子化対策', fake('少子化・対策'));
  assert.deepEqual(noahDeepPick(candidates).ja, ['少子化対策']);
  assert.deepEqual(noahDeepPick(candidates, [], ['対策']).ja, ['対策', '少子化対策']);
});

void test('かぎかっこの中は先に来る。英語の引用符の中の、空白を含む句は 1 つの英語の言葉になる', () => {
  const reading = read('財源の話。財源と財源。「子ども家庭庁」と "declining birth rate" について');
  assert.equal(reading.candidates[0].text, '子ども家庭庁');
  assert.equal(reading.candidates[0].quoted, true);
  assert.equal(reading.candidates[1].text, 'declining birth rate');
  assert.equal(reading.candidates[1].script, 'latin');
  assert.equal(reading.candidates[2].text, '財源');
  assert.equal(reading.candidates[2].count, 3);
  assert.deepEqual(reading.terms.latin[0], 'declining birth rate');
  assert.deepEqual(words(read('“birth rate” と『少子 化』')).includes('少子 化'), false, '日本語の候補は空白を含まない');
  assert.ok(words(read('“birth rate”')).includes('birth rate'));
  assert.equal(words(read('「あいうえお」')).length, 0, 'ひらがなだけの物は、かぎかっこの中でも入らない');
  assert.equal(words(read(`「${'漢'.repeat(21)}」`)).includes('漢'.repeat(21)), false, '日本語は 20 字まで');
});

void test('カタカナの続きは候補になる。半角カタカナは全角になる', () => {
  assert.deepEqual(read('インボイス制度が始まった').terms.ja, ['インボイス制度']);
  assert.deepEqual(read('ｲﾝﾎﾞｲｽ制度').terms.ja, ['インボイス制度']);
  assert.equal(words(read('ーー と ー')).length, 0, '長音だけは入らない');
});

void test('英語: GLP-1・COVID-19・C2PA は 1 つの言葉。the・and は入らない。大文字と小文字が違う同じ語は 1 回で、最初の形を残す', () => {
  const reading = read('The GLP-1 and COVID-19 and C2PA. glp-1 again, 2024 3D');
  assert.deepEqual(reading.terms.latin, ['GLP-1', 'COVID-19', 'C2PA', 'again']);
  assert.equal(reading.candidates.find((c) => c.text === 'GLP-1').count, 2);
  assert.equal(words(reading).some((w) => /^(the|and|2024|D|3D)$/iu.test(w)), false);
});

void test('数えない言葉（日本・問題・拡散）と、ひらがなだけの語は入らない', () => {
  const reading = read('日本 問題 拡散 の ことば 「ほんとう」');
  assert.deepEqual(reading.candidates, []);
  assert.deepEqual(read('問題が拡散').candidates, []);
});

void test('候補は 12 個まで。選ぶ言葉は日本語 3 つ・英語 4 つまで', () => {
  const ja = ['医療', '介護', '年金', '教育', '保育', '住宅', '雇用', '賃金'].join('、');
  const en = 'alpha beta gamma delta epsilon zeta eta theta';
  const reading = read(`${ja} ${en}`);
  assert.equal(reading.candidates.length, NOAH_DEEP_CHIPS);
  assert.deepEqual(reading.terms.ja, ['医療', '介護', '年金']);
  assert.deepEqual(reading.terms.latin, ['alpha', 'beta', 'gamma', 'delta']);
});

void test('noahDeepPick: 足した言葉が先。外した言葉は入らない。上限を超えたら後ろの候補が落ちる', () => {
  const { candidates } = read('少子化対策の財源として、消費税を上げるべきだ birth rate', null);
  assert.deepEqual(noahDeepPick(candidates, ['財源'], ['出生率', 'fertility']), { ja: ['出生率', '少子化対策', '消費税'], latin: ['fertility', 'birth', 'rate'] });
  assert.deepEqual(noahDeepPick(candidates, [], ['  ＧＤＰ  ', 'https://x.jp', '', 'a\nb']), { ja: ['少子化対策', '財源', '消費税'], latin: ['GDP', 'birth', 'rate'] });
  assert.deepEqual(noahDeepPick(candidates, [], ['年金', '医療', '介護', '保育']).ja, ['年金', '医療', '介護'], '足した言葉も上限まで。候補は全部落ちる');
  assert.deepEqual(noahDeepPick(candidates, ['BIRTH'], []).latin, ['rate'], '外す時は大文字と小文字を比べない');
  assert.deepEqual(noahDeepPick(candidates, [], ['財源']).ja, ['財源', '少子化対策', '消費税'], '同じ言葉は 1 回');
  assert.deepEqual(noahDeepPick(null, null, null), { ja: [], latin: [] }, '変な型は空');
  assert.deepEqual(noahDeepPick([{ text: 42 }, null], [], []), { ja: [], latin: [] });
});

void test('noahDeepTermOk: 空・41 字・改行・:// を断る。1 字（癌）と 40 字は通す', () => {
  for (const bad of ['', '   ', 'あ'.repeat(41), 'a\nb', 'a\u0000b', 'https://x.jp', null, 3, ['癌']]) assert.equal(noahDeepTermOk(bad), false, String(bad));
  for (const good of ['癌', 'あ'.repeat(40), ' COVID-19 ', 'birth rate']) assert.equal(noahDeepTermOk(good), true, good);
});

void test('同じ文を 2 回読むと、同じ答え', () => {
  const text = '「少子化」と出生率の話。The birth rate declining in Japan. https://example.com/x 少子化 出生率';
  assert.deepEqual(read(text), read(text));
  assert.deepEqual(noahDeepRead(text), noahDeepRead(text));
});

void test('本物の Intl.Segmenter を使う（Node にある時だけ。端末で分かれ方が違う事があるので、ゆるく確かめる）', { skip: typeof Intl.Segmenter !== 'function' }, () => {
  const segment = noahDeepSegmenter();
  assert.equal(typeof segment, 'function');
  assert.match(noahDeepRead('賃上げを求める声が広がっている', { segment }).terms.ja[0] ?? '', /^賃上/u);
  assert.deepEqual(noahDeepRead('少子化対策の財源として、消費税を上げるべきだ', { segment }).terms.ja, ['少子化対策', '財源', '消費税']);
  assert.deepEqual(noahDeepRead('少子化対策の財源として、消費税を上げるべきだ').terms.ja, ['少子化対策', '財源', '消費税'], 'segment を渡さなければ端末の関数');
  const texts = noahDeepRead('マイナ保険証のトラブルが5年間で3割増えた。2024年度予算', { segment }).candidates.map((c) => c.text);
  assert.ok(texts.includes('マイナ保険証') && texts.includes('予算'), texts.join(','));
  assert.ok(!texts.includes('年間') && !texts.includes('年度予算'), texts.join(','));
});

void test('とても長い文でも、2,000 字の所までだけ読む', () => {
  const reading = read(`${'あ'.repeat(1999)}少子化`);
  assert.equal(reading.text.length, 2000);
  assert.deepEqual(reading.terms.ja, [], '2,000 字の外の言葉は読まない');
});
