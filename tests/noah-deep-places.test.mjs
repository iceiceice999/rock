// 奥の入口の「場所の一覧」と「届き方」（task 260。lib/noah-deep-places.ts、spec-260 の 1・3 章）。通信はしない。
import test from 'node:test';
import assert from 'node:assert/strict';
import {
  NOAH_DEEP_KIND_LABEL, NOAH_DEEP_KIND_ORDER, NOAH_DEEP_LADDER, NOAH_DEEP_PLACES, noahDeepDoorUrl, noahDeepPlace, noahDeepPlaceProblems, noahDeepPlan, noahDeepQuery,
} from '../lib/noah-deep-places.ts';
import { NOAH_DEEP_CONNECTORS } from '../lib/noah-deep-connectors.ts';

const BOTH = { ja: ['少子化', '財源'], latin: ['birth rate', 'Japan'] };
const JA = { ja: ['少子化'], latin: [] };
const EN = { ja: [], latin: ['fertility'] };
const NONE = { ja: [], latin: [] };

void test('場所の一覧の形: id が重ならない・URL は全部 https:・door は {q} がちょうど 1 回・checkedAt は YYYY-MM-DD・holds と why が空でない', () => {
  assert.equal(NOAH_DEEP_PLACES.length, 16);
  assert.equal(new Set(NOAH_DEEP_PLACES.map((p) => p.id)).size, NOAH_DEEP_PLACES.length);
  for (const place of NOAH_DEEP_PLACES) {
    assert.deepEqual(noahDeepPlaceProblems(place), [], place.id);
    for (const url of [place.home, place.rules, place.door].filter(Boolean)) assert.match(url, /^https:\/\//u, place.id);
    if (place.door) assert.equal(place.door.split('{q}').length, 2, place.id);
    assert.match(place.checkedAt, /^\d{4}-\d{2}-\d{2}$/u);
    assert.ok(place.why.trim() && place.holds.trim());
    assert.equal(place.maker, 'Noah（運営）');
    assert.equal(place.credit, null);
  }
});

void test('届き方と door: door の場所は door がある。guide の場所は door が無い', () => {
  for (const place of NOAH_DEEP_PLACES) {
    if (place.reach === 'door') assert.ok(place.door, place.id);
    if (place.reach === 'guide') assert.equal(place.door, null, place.id);
  }
  assert.deepEqual(NOAH_DEEP_PLACES.filter((p) => p.reach === 'direct').map((p) => p.id), ['egov-law', 'kokkai', 'pubmed', 'crossref']);
  assert.deepEqual(NOAH_DEEP_PLACES.filter((p) => p.reach === 'extension').map((p) => p.id), ['arxiv']);
  assert.deepEqual(NOAH_DEEP_PLACES.filter((p) => p.reach === 'guide').map((p) => p.id), ['edinet', 'courts', 'jplatpat', 'kanpo', 'warp']);
});

void test('direct と extension の場所は接続口がある。接続口がある場所は direct か extension', () => {
  for (const place of NOAH_DEEP_PLACES) if (place.reach === 'direct' || place.reach === 'extension') assert.ok(NOAH_DEEP_CONNECTORS[place.id], place.id);
  for (const [id, connector] of Object.entries(NOAH_DEEP_CONNECTORS)) {
    assert.equal(connector.place, id);
    assert.ok(['direct', 'extension'].includes(noahDeepPlace(id)?.reach), id);
  }
});

void test('spec の数と文が、そのまま入っている（間隔・種類の呼び名・深さの段）', () => {
  assert.deepEqual(Object.fromEntries(NOAH_DEEP_PLACES.map((p) => [p.id, p.spacingMs])), {
    'egov-law': 1000, kokkai: 3000, pubmed: 1000, crossref: 1100, arxiv: 3000, cinii: 0, jstage: 0, estat: 0, 'egov-data': 0, 'ndl-search': 0, 'ndl-digital': 0,
    edinet: 0, courts: 0, jplatpat: 0, kanpo: 0, warp: 0,
  });
  assert.equal(noahDeepPlace('kokkai').why, '検索用 API は、手続きなしで使えます。続けてたずねる時は、数秒空ける決まりです。発言の著作権は発言した人にあるので、短い抜粋と、元の頁へのリンクだけを出します。');
  assert.equal(noahDeepPlace('estat').next, '本人が、利用の登録をする。その後、サーバーを通る形の設計が要る');
  assert.deepEqual(NOAH_DEEP_KIND_ORDER.map((k) => NOAH_DEEP_KIND_LABEL[k]), ['法令', '国会の発言', '論文', '統計', '国のデータ', '図書館', '会社の届け出', '判決', '特許', '官報', '保存された頁']);
  assert.deepEqual(NOAH_DEEP_LADDER.map((s) => [s.depth, s.name, s.noah]), [[0, '表', 'start'], [1, '閉じた集まり', 'no'], [2, '検索に出ない正規の場所', 'reach'], [3, '専用のソフトが要る所', 'no']]);
  assert.equal(noahDeepPlace('nope'), null);
  assert.equal(noahDeepPlace(null), null);
  assert.equal(noahDeepPlace('__proto__'), null);
});

const actions = (terms, extension) => Object.fromEntries(noahDeepPlan(terms, { extension }).map((row) => [row.place.id, row.action]));

void test('noahDeepPlan: 日本語だけ・英語だけ・両方・どちらも無い × 拡張がある・無い', () => {
  const guide = { edinet: 'guide', courts: 'guide', jplatpat: 'guide', kanpo: 'guide', warp: 'guide' };
  const doors = (value) => ({ cinii: value, jstage: value, estat: value, 'egov-data': value, 'ndl-search': value, 'ndl-digital': value });
  for (const extension of [true, false]) {
    assert.deepEqual(actions(BOTH, extension), { 'egov-law': 'ask', kokkai: 'ask', pubmed: 'ask', crossref: 'ask', arxiv: extension ? 'ask-extension' : 'door', ...doors('door'), ...guide });
    assert.deepEqual(actions(JA, extension), { 'egov-law': 'ask', kokkai: 'ask', pubmed: 'needs-terms', crossref: 'needs-terms', arxiv: 'needs-terms', ...doors('door'), ...guide });
    assert.deepEqual(actions(EN, extension), { 'egov-law': 'ask', kokkai: 'ask', pubmed: 'ask', crossref: 'ask', arxiv: extension ? 'ask-extension' : 'door', ...doors('door'), ...guide }, '英語だけの時、日本語の direct の場所は英語の言葉でたずねる');
    assert.deepEqual(actions(NONE, extension), { 'egov-law': 'needs-terms', kokkai: 'needs-terms', pubmed: 'needs-terms', crossref: 'needs-terms', arxiv: 'needs-terms', ...doors('needs-terms'), ...guide });
  }
  assert.deepEqual(actions(null, true), actions(NONE, true), '変な型は言葉が無い扱い');
  assert.deepEqual(actions({ ja: 'x', latin: [1, '', 'https://x.jp'] }, true), actions(NONE, true));
});

void test('noahDeepPlan: 並びが種類の順（同じ種類は一覧の順）。guide の doorUrl は null', () => {
  const rows = noahDeepPlan(BOTH, { extension: false });
  assert.deepEqual(rows.map((r) => r.place.id), ['egov-law', 'kokkai', 'pubmed', 'crossref', 'arxiv', 'cinii', 'jstage', 'estat', 'egov-data', 'ndl-search', 'ndl-digital', 'edinet', 'courts', 'jplatpat', 'kanpo', 'warp']);
  const ranks = rows.map((r) => NOAH_DEEP_KIND_ORDER.indexOf(r.place.kind));
  assert.deepEqual(ranks, [...ranks].sort((a, b) => a - b));
  for (const row of rows.filter((r) => r.action === 'guide')) assert.equal(row.doorUrl, null);
  assert.equal(rows.find((r) => r.place.id === 'arxiv').doorUrl, 'https://arxiv.org/search/?query=birth%20rate%20Japan&searchtype=all');
  assert.equal(rows.find((r) => r.place.id === 'kokkai').doorUrl, null, 'door が無い場所');
});

void test('noahDeepDoorUrl: 日本語と空白と & を含む言葉が、正しく encodeURIComponent される', () => {
  const ndl = noahDeepPlace('ndl-search');
  assert.equal(noahDeepDoorUrl(ndl, { ja: ['少子化', 'R&D'], latin: [] }), 'https://ndlsearch.ndl.go.jp/search?cs=bib&keyword=%E5%B0%91%E5%AD%90%E5%8C%96%20R%26D');
  assert.equal(new URL(noahDeepDoorUrl(ndl, { ja: ['少子化', 'R&D'], latin: [] })).searchParams.get('keyword'), '少子化 R&D');
  assert.equal(noahDeepDoorUrl(noahDeepPlace('pubmed'), EN), 'https://pubmed.ncbi.nlm.nih.gov/?term=fertility');
  assert.equal(noahDeepDoorUrl(noahDeepPlace('pubmed'), JA), null, '英語の場所に日本語だけ');
  assert.equal(noahDeepDoorUrl(ndl, NONE), null);
  assert.equal(noahDeepDoorUrl(noahDeepPlace('kokkai'), JA), null);
  assert.equal(noahDeepDoorUrl({ ...ndl, door: 'http://x.jp/?q={q}' }, JA), null, 'https: でない');
  assert.equal(noahDeepDoorUrl({ ...ndl, door: 'https://x.jp/?q={q}&r={q}' }, JA), null, '{q} が 2 回');
  assert.equal(noahDeepDoorUrl({ ...ndl, door: 'https://x.jp/' }, JA), null, '{q} が無い');
  assert.equal(noahDeepDoorUrl({ ...ndl, door: 'https://x.jp/?q={q}' }, { ja: ['$&'], latin: [] }), 'https://x.jp/?q=%24%26', '置き換えの特別な字も、そのまま');
});

void test('noahDeepQuery: 日本語の場所は、日本語の言葉に続けて英語の言葉（合わせて 3 つまで・同じ言葉は 1 回）。英語の場所は英語だけ（4 つまで）', () => {
  const kokkai = noahDeepPlace('kokkai');
  const pubmed = noahDeepPlace('pubmed');
  assert.deepEqual(noahDeepQuery(kokkai, BOTH), ['少子化', '財源', 'birth rate']);
  assert.deepEqual(noahDeepQuery(kokkai, { ja: ['規制'], latin: ['AI'] }), ['規制', 'AI'], '「AIの規制」で AI も送る');
  assert.deepEqual(noahDeepQuery(kokkai, { ja: ['少子化', '財源', '消費税'], latin: ['AI'] }), ['少子化', '財源', '消費税'], '日本語の言葉が 3 つある時は、英語の言葉は入らない');
  assert.deepEqual(noahDeepQuery(kokkai, { ja: [], latin: ['AI', 'WHO', 'NHK', 'GLP-1'] }), ['AI', 'WHO', 'NHK'], '英語だけの時は、英語の言葉を 3 つまで');
  assert.deepEqual(noahDeepQuery(noahDeepPlace('cinii'), { ja: ['AI'], latin: ['ai', 'GPU'] }), ['AI', 'GPU'], '同じ言葉は、大文字小文字を比べずに 1 回');
  assert.deepEqual(noahDeepQuery(pubmed, { ja: ['少子化'], latin: ['a1', 'b2', 'c3', 'd4', 'e5'] }), ['a1', 'b2', 'c3', 'd4'], '英語の場所は 4 つまで');
  assert.deepEqual(noahDeepQuery(pubmed, JA), [], '英語の場所に、日本語の言葉は送らない');
  assert.deepEqual(noahDeepQuery(noahDeepPlace('crossref'), BOTH), ['birth rate', 'Japan']);
  assert.deepEqual(noahDeepQuery(noahDeepPlace('cinii'), { ja: [' 少子化 ', 'a\nb', 'あ'.repeat(41)], latin: [] }), ['少子化'], '言葉は確かめてそろえる');
  assert.deepEqual(noahDeepQuery(kokkai, null), []);
});

void test('noahDeepPlaceProblems: 形の違う場所を見つける', () => {
  const base = noahDeepPlace('cinii');
  assert.ok(noahDeepPlaceProblems({ ...base, door: null }).length >= 1);
  assert.ok(noahDeepPlaceProblems({ ...base, reach: 'guide' }).length >= 1);
  assert.ok(noahDeepPlaceProblems({ ...base, home: 'http://x.jp/' }).length >= 1);
  assert.ok(noahDeepPlaceProblems({ ...base, checkedAt: '2026/12/11' }).length >= 1);
  assert.ok(noahDeepPlaceProblems({ ...base, why: ' ' }).length >= 1);
  assert.ok(noahDeepPlaceProblems({ ...base, kind: 'darkweb' }).length >= 1);
  assert.ok(noahDeepPlaceProblems({ ...base, spacingMs: -1 }).length >= 1);
  assert.ok(noahDeepPlaceProblems(null).length >= 5);
});
