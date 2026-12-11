// 奥の入口の「接続口」（task 260。lib/noah-deep-connectors.ts、spec-260 の 4 章）。
// 見本（tests/fixtures/noah-deep/）は 2026-12-11 の実際の応答を短くした物。本物の通信はしない。
import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import {
  NOAH_DEEP_CONNECTORS, NOAH_DEEP_WAYBACK_HOSTS, NoahDeepShapeError, NoahDeepStatusError,
  noahDeepArxivParse, noahDeepArxivUrl, noahDeepCrossrefParse, noahDeepCrossrefUrl, noahDeepEgovLawParse, noahDeepEgovLawUrl, noahDeepExcerpt,
  noahDeepKokkaiParse, noahDeepKokkaiUrl, noahDeepLinkOk, noahDeepPlain, noahDeepPubmedDate, noahDeepPubmedIds, noahDeepPubmedParse,
  noahDeepPubmedSearchUrl, noahDeepPubmedSummaryUrl, noahDeepRecordProblems, noahDeepWaybackParse, noahDeepWaybackUrl,
} from '../lib/noah-deep-connectors.ts';

const fixture = (name) => readFileSync(new URL(`./fixtures/noah-deep/${name}`, import.meta.url), 'utf8');
/** 決まった答えを返す偽の get。呼ばれた URL を覚える。 */
const fakeGet = (answers) => {
  const calls = [];
  const get = async (url, accept) => {
    calls.push({ url, accept });
    const answer = answers.shift();
    if (!answer) throw new Error('答えがありません');
    return answer;
  };
  return { get, calls };
};

void test('5 つの場所の URL: 言葉の空白・日本語・& ・" の扱い', () => {
  assert.equal(noahDeepKokkaiUrl(['少子化', '出生率']), 'https://kokkai.ndl.go.jp/api/speech?any=%E5%B0%91%E5%AD%90%E5%8C%96%20%E5%87%BA%E7%94%9F%E7%8E%87&maximumRecords=5&recordPacking=json');
  assert.equal(new URL(noahDeepEgovLawUrl(['少子化', 'R&D'])).searchParams.get('keyword'), '少子化 R&D');
  assert.equal(new URL(noahDeepEgovLawUrl(['少子化', 'R&D'])).searchParams.get('limit'), '5');
  assert.equal(noahDeepPubmedSearchUrl(['birth rate', 'Japan']), 'https://eutils.ncbi.nlm.nih.gov/entrez/eutils/esearch.fcgi?db=pubmed&retmode=json&retmax=5&sort=relevance&term=birth%20rate%20Japan');
  assert.equal(noahDeepPubmedSummaryUrl(['38484753', '41876466', 'x1', '12345678901']), 'https://eutils.ncbi.nlm.nih.gov/entrez/eutils/esummary.fcgi?db=pubmed&retmode=json&id=38484753,41876466');
  assert.equal(new URL(noahDeepCrossrefUrl(['R&D', '"quoted"'])).searchParams.get('query.bibliographic'), 'R&D "quoted"');
  assert.equal(new URL(noahDeepArxivUrl(['declining birth rate', 'Japan', 'a"b:c', '""'])).searchParams.get('search_query'), 'all:"declining birth rate" AND all:Japan AND all:abc');
  assert.match(noahDeepArxivUrl(['x']), /^https:\/\/export\.arxiv\.org\/api\/query\?start=0&max_results=5&search_query=/u);
  assert.equal(noahDeepWaybackUrl('https://www.stat.go.jp/a?b=1&c=2'), 'https://archive.org/wayback/available?url=https%3A%2F%2Fwww.stat.go.jp%2Fa%3Fb%3D1%26c%3D2');
  assert.deepEqual(NOAH_DEEP_WAYBACK_HOSTS, ['archive.org']);
  for (const id of Object.keys(NOAH_DEEP_CONNECTORS)) for (const host of NOAH_DEEP_CONNECTORS[id].hosts) assert.match(host, /^[a-z0-9.-]+$/u);
});

void test('国会会議録の見本を読む: 全部の欄。発言の頭の「○…　」は抜粋に入らない', () => {
  const [first, second] = noahDeepKokkaiParse(fixture('kokkai-speech.json'), ['少子化']);
  assert.deepEqual({ ...first, excerpt: undefined }, {
    place: 'kokkai', kind: 'minutes', title: '参議院 外交防衛委員会 第4号', by: '広田一（立憲民主・無所属）', where: '第222回国会', date: '2026-11-12', excerpt: undefined,
    url: 'https://kokkai.ndl.go.jp/txt/122213950X00420261112/35', ref: '122213950X00420261112_035',
  });
  assert.ok(first.excerpt.includes('少子化'));
  assert.ok(!first.excerpt.includes('○'), first.excerpt);
  assert.ok(!first.excerpt.includes('広田一君'));
  assert.ok(Array.from(first.excerpt).length <= 140);
  assert.equal(second.by, '上田幸司（防衛省人事教育局長）', '役職があれば役職');
  assert.ok(!second.excerpt.includes('政府参考人'));
  assert.deepEqual(noahDeepRecordProblems(first), []);
});

void test('国会会議録: 0 件（speechRecord が無い）と「会議録情報」は飛ばす', () => {
  assert.deepEqual(noahDeepKokkaiParse(fixture('kokkai-empty.json')), []);
  const body = JSON.parse(fixture('kokkai-speech.json'));
  body.speechRecord.unshift({ ...body.speechRecord[0], speaker: '会議録情報', speechID: 'head' });
  assert.deepEqual(noahDeepKokkaiParse(JSON.stringify(body)).map((r) => r.ref), ['122213950X00420261112_035', '122213950X00420261112_051']);
});

void test('法令の見本を読む: 全部の欄。抜粋に <span> が残らない', () => {
  const [law] = noahDeepEgovLawParse(fixture('egov-keyword.json'));
  assert.equal(law.title, '健康保険法');
  assert.equal(law.by, null);
  assert.equal(law.where, '大正十一年法律第七十号');
  assert.equal(law.date, '2026-10-01');
  assert.equal(law.url, 'https://laws.e-gov.go.jp/law/211AC0000000070');
  assert.equal(law.ref, '211AC0000000070_20261001_507AC0000000087');
  assert.ok(!/<|span/u.test(law.excerpt));
  assert.ok(law.excerpt.startsWith('政府は、この法律の公布後速やかに'));
  assert.ok(Array.from(law.excerpt).length <= 140);
  const noAmend = JSON.parse(fixture('egov-keyword.json'));
  noAmend.items[0].revision_info.amendment_enforcement_date = null;
  assert.equal(noahDeepEgovLawParse(JSON.stringify(noAmend))[0].date, '1922-04-22', '改正の施行日が無ければ公布日');
  noAmend.items[0].law_info.law_id = '../evil';
  assert.deepEqual(noahDeepEgovLawParse(JSON.stringify(noAmend)), [], 'law_id の形が違う物は飛ばす');
});

void test('法令: 404 と 404001 は 0 件。404001 でない 404 と 500 は NoahDeepStatusError', async () => {
  const run = (status, text) => NOAH_DEEP_CONNECTORS['egov-law'].run(['少子化'], fakeGet([{ status, text }]).get);
  assert.deepEqual(await run(404, fixture('egov-empty.json')), []);
  await assert.rejects(run(404, '{"code":"404002","message":"x"}'), (error) => error instanceof NoahDeepStatusError && error.status === 404);
  await assert.rejects(run(404, 'not json'), NoahDeepStatusError);
  await assert.rejects(run(500, fixture('egov-empty.json')), (error) => error instanceof NoahDeepStatusError && error.status === 500);
  assert.equal((await run(200, fixture('egov-keyword.json'))).length, 1);
});

void test('PubMed の見本を、番号を探す → 中身を読む の 2 回で読む', async () => {
  const ids = noahDeepPubmedIds(fixture('pubmed-esearch.json'));
  assert.deepEqual(ids, ['38484753', '41876466']);
  const [a, b] = noahDeepPubmedParse(fixture('pubmed-esummary.json'), ids);
  assert.deepEqual(a, {
    place: 'pubmed', kind: 'paper',
    title: noahDeepPlain('Global age-sex-specific mortality, life expectancy, and population estimates in 204 countries and territories and 811 subnational locations, 1950-2021, and the impact of the COVID-19 pandemic: a comprehensive demographic analysis for the Global Burden of Disease Study 2021.', 160),
    by: 'GBD 2021 Demographics Collaborators', where: 'Lancet (London, England)', date: '2024-05-18', excerpt: null,
    url: 'https://pubmed.ncbi.nlm.nih.gov/38484753/', ref: 'PMID:38484753',
  });
  assert.equal(Array.from(a.title).length, 160);
  assert.equal(b.by, 'Wakayama S ほか');
  assert.equal(b.where, 'Nature communications');
  const { get, calls } = fakeGet([{ status: 200, text: fixture('pubmed-esearch.json') }, { status: 200, text: fixture('pubmed-esummary.json') }]);
  assert.equal((await NOAH_DEEP_CONNECTORS.pubmed.run(['birth rate'], get)).length, 2);
  assert.equal(calls.length, 2);
  assert.match(calls[1].url, /id=38484753,41876466$/u);
});

void test('PubMed: 番号が 0 個なら 0 件で、2 回目はたずねない', async () => {
  const { get, calls } = fakeGet([{ status: 200, text: JSON.stringify({ esearchresult: { count: '0', idlist: [] } }) }]);
  assert.deepEqual(await NOAH_DEEP_CONNECTORS.pubmed.run(['zzz'], get), []);
  assert.equal(calls.length, 1);
  assert.deepEqual(noahDeepPubmedIds(JSON.stringify({ esearchresult: { idlist: ['1', 'abc', '12345678901', '2', '3', '4', '5', '6'] } })), ['1', '2', '3', '4', '5']);
  assert.throws(() => noahDeepPubmedIds('{"header":{}}'), NoahDeepShapeError);
});

void test('noahDeepPubmedDate の 6 つの形', () => {
  assert.equal(noahDeepPubmedDate('2024 May 18'), '2024-05-18');
  assert.equal(noahDeepPubmedDate('2024 May'), '2024-05');
  assert.equal(noahDeepPubmedDate('2024'), '2024');
  assert.equal(noahDeepPubmedDate('2024 Spring'), '2024');
  assert.equal(noahDeepPubmedDate('2024 Jan-Feb'), '2024');
  assert.equal(noahDeepPubmedDate('Spring'), null);
  assert.equal(noahDeepPubmedDate('2024 Mar 5'), '2024-03-05');
  for (const bad of [null, undefined, 2024, '', '24 May']) assert.equal(noahDeepPubmedDate(bad), null);
});

void test('Crossref の見本を読む。[[null]] の日付は null', () => {
  const [a, b] = noahDeepCrossrefParse(fixture('crossref-works.json'));
  assert.deepEqual(a, {
    place: 'crossref', kind: 'paper', title: 'Chapter Fifty-One. Economic factors in the declining birth rate', by: 'Yashiro Naohiro',
    where: 'The Demographic Challenge: A Handbook about Japan', date: '2008-01-01', excerpt: null,
    url: 'https://doi.org/10.1163/ej.9789004154773.i-1199.387', ref: 'doi:10.1163/ej.9789004154773.i-1199.387',
  });
  assert.equal(b.date, null);
  assert.equal(b.by, 'Smith T. Lynn');
  const body = JSON.parse(fixture('crossref-works.json'));
  body.message.items[0].issued = { 'date-parts': [[2008]] };
  body.message.items[0].author.push({ family: 'Other' });
  body.message.items[0]['container-title'] = [];
  body.message.items[1].DOI = 'javascript:alert(1)';
  const [only, ...rest] = noahDeepCrossrefParse(JSON.stringify(body));
  assert.equal(only.date, '2008');
  assert.equal(only.by, 'Yashiro Naohiro ほか');
  assert.equal(only.where, 'BRILL', '掲載誌が無ければ出版社');
  assert.deepEqual(rest, [], 'DOI の形が違う物は飛ばす');
  body.message.items[0].DOI = '10.1000/a b';
  assert.deepEqual(noahDeepCrossrefParse(JSON.stringify(body)), []);
});

void test('arXiv の見本の 2 件を読む。<id> の形が違う物は飛ばす', () => {
  const [a, b] = noahDeepArxivParse(fixture('arxiv-query.xml'));
  assert.deepEqual({ ...a, excerpt: undefined }, {
    place: 'arxiv', kind: 'paper', title: 'Toward Fully Automated Robotic Platform for Remote Auscultation', by: 'Ryosuke Tsumura ほか', where: null,
    date: '2022-01-14', excerpt: undefined, url: 'https://arxiv.org/abs/2201.05272v1', ref: 'arXiv:2201.05272v1',
  });
  assert.ok(a.excerpt.startsWith('Since most developed countries'));
  assert.ok(Array.from(a.excerpt).length <= 140);
  assert.equal(b.ref, 'arXiv:2506.02877v1');
  const bad = fixture('arxiv-query.xml').replace('http://arxiv.org/abs/2201.05272v1', 'https://evil.example/abs/2201.05272v1');
  assert.deepEqual(noahDeepArxivParse(bad).map((r) => r.ref), ['arXiv:2506.02877v1']);
  assert.deepEqual(noahDeepArxivParse('<feed></feed>'), []);
  assert.throws(() => noahDeepArxivParse('<html>no</html>'), NoahDeepShapeError);
  assert.throws(() => noahDeepArxivParse(null), NoahDeepShapeError);
});

void test('読めない JSON・要る欄が無い物は NoahDeepShapeError。1 件だけ形が違う時は、その 1 件を飛ばす', () => {
  for (const parse of [noahDeepKokkaiParse, noahDeepEgovLawParse, noahDeepCrossrefParse, (b) => noahDeepPubmedParse(b, ['1']), noahDeepPubmedIds]) {
    assert.throws(() => parse('{not json'), NoahDeepShapeError);
    assert.throws(() => parse('[]'), NoahDeepShapeError);
    assert.throws(() => parse(''), NoahDeepShapeError);
  }
  assert.throws(() => noahDeepKokkaiParse('{"numberOfRecords":"3"}'), NoahDeepShapeError);
  assert.throws(() => noahDeepKokkaiParse('{"numberOfRecords":3,"speechRecord":{}}'), NoahDeepShapeError);
  const body = JSON.parse(fixture('kokkai-speech.json'));
  body.speechRecord[0].speechURL = 'javascript:alert(1)';
  body.speechRecord.push(null, 'x');
  assert.deepEqual(noahDeepKokkaiParse(JSON.stringify(body)).map((r) => r.ref), ['122213950X00420261112_051']);
  const summary = JSON.parse(fixture('pubmed-esummary.json'));
  summary.result['38484753'].title = '';
  assert.deepEqual(noahDeepPubmedParse(JSON.stringify(summary), ['38484753', '41876466']).map((r) => r.ref), ['PMID:41876466'], '題が空の物は飛ばす');
});

void test('相手の文に <script> や <img onerror> が入っていても、タグが消える。javascript: やほかの host の URL は資料にならない', () => {
  const body = JSON.parse(fixture('kokkai-speech.json'));
  body.speechRecord[0].nameOfMeeting = '<script>alert(1)</script>委員会';
  body.speechRecord[0].speaker = '<img src=x onerror=alert(1)>山田';
  body.speechRecord[1].speechURL = 'https://evil.example/txt/1';
  const records = noahDeepKokkaiParse(JSON.stringify(body), ['少子化']);
  assert.equal(records.length, 1);
  assert.equal(records[0].title, '参議院 alert(1)委員会 第4号');
  assert.equal(records[0].by, '山田（立憲民主・無所属）');
  assert.equal(noahDeepPlain('&lt;b&gt;太&lt;/b&gt; &amp;lt; &quot;x&quot; &#39;y&apos;', 100), '<b>太</b> &lt; "x" \'y\'', '文字参照は 1 回だけ戻す');
  assert.equal(noahDeepPlain('a\u0000b\r\n  c', 100), 'a b c');
  assert.equal(noahDeepPlain('😀😀😀', 2), '😀😀');
  assert.equal(noahDeepPlain(null, 10), '');
  assert.equal(noahDeepPlain({ toString: () => 'x' }, 10), '');
});

void test('noahDeepLinkOk: https: で、host が一覧にあり、名前とパスワードが無い物だけ', () => {
  const hosts = ['kokkai.ndl.go.jp'];
  assert.equal(noahDeepLinkOk('https://kokkai.ndl.go.jp/txt/1', hosts), true);
  for (const bad of ['http://kokkai.ndl.go.jp/txt/1', 'javascript:alert(1)', 'https://kokkai.ndl.go.jp.evil.example/', 'https://a:b@kokkai.ndl.go.jp/', 'https://kokkai.ndl.go.jp:8443/', '//kokkai.ndl.go.jp/', 'not a url', null, 3])
    assert.equal(noahDeepLinkOk(bad, hosts), false, String(bad));
  assert.equal(noahDeepLinkOk('https://kokkai.ndl.go.jp/', null), false);
});

void test('保存された写し: 見本を読む。写しが無い・available が false・host が違う時は null', () => {
  assert.deepEqual(noahDeepWaybackParse(fixture('wayback-available.json')), { url: 'https://web.archive.org/web/20261202215952/https://www.stat.go.jp/', date: '2026-12-02' });
  const base = JSON.parse(fixture('wayback-available.json'));
  assert.equal(noahDeepWaybackParse(JSON.stringify({ ...base, archived_snapshots: {} })), null);
  assert.equal(noahDeepWaybackParse(JSON.stringify({ archived_snapshots: { closest: { ...base.archived_snapshots.closest, available: false } } })), null);
  assert.equal(noahDeepWaybackParse(JSON.stringify({ archived_snapshots: { closest: { ...base.archived_snapshots.closest, status: '302' } } })), null);
  assert.equal(noahDeepWaybackParse(JSON.stringify({ archived_snapshots: { closest: { ...base.archived_snapshots.closest, url: 'http://evil.example/web/20261202215952/https://x/' } } })), null);
  assert.equal(noahDeepWaybackParse(JSON.stringify({ archived_snapshots: { closest: { ...base.archived_snapshots.closest, url: 'http://web.archive.org/web/2026/https://x/' } } })), null);
  for (const bad of ['not json', '', null, 42, '[]']) assert.equal(noahDeepWaybackParse(bad), null);
});

void test('noahDeepExcerpt: 言葉の前後を取り、「…」を付け、140 字を超えない。言葉が無ければ頭から', () => {
  const long = `${'あ'.repeat(200)}少子化${'い'.repeat(200)}`;
  const excerpt = noahDeepExcerpt(long, ['少子化']);
  assert.equal(Array.from(excerpt).length, 140);
  assert.ok(excerpt.startsWith('…'));
  assert.ok(excerpt.endsWith('…'));
  assert.equal(excerpt.indexOf('少子化'), 51, '50 字前から');
  const head = noahDeepExcerpt(long, ['無い言葉']);
  assert.ok(!head.startsWith('…') && head.endsWith('…') && Array.from(head).length === 140);
  assert.equal(noahDeepExcerpt('短い文', ['文']), '短い文');
  assert.equal(noahDeepExcerpt(`${'x'.repeat(30)}Birth${'y'.repeat(300)}`, ['birth']).slice(0, 5), 'xxxxx', '大文字と小文字は比べない。前を切らない時は「…」が無い');
  assert.equal(Array.from(noahDeepExcerpt(`${'a'.repeat(300)}KEY${'b'.repeat(10)}`, ['key'])).length, 64, '後ろが短い時は、後ろの「…」を付けない');
  assert.equal(noahDeepExcerpt(null, ['x']), '');
  assert.equal(Array.from(noahDeepExcerpt('😀'.repeat(500), [], 20)).length, 20);
});

void test('noahDeepRecordProblems: 長すぎる欄・http: の URL・空の番号・ほかの host を見つける', () => {
  const good = noahDeepCrossrefParse(fixture('crossref-works.json'))[0];
  assert.deepEqual(noahDeepRecordProblems(good), []);
  assert.ok(noahDeepRecordProblems({ ...good, title: 'x'.repeat(161) }).length);
  assert.ok(noahDeepRecordProblems({ ...good, by: 'x'.repeat(81) }).length);
  assert.ok(noahDeepRecordProblems({ ...good, where: 'x'.repeat(121) }).length);
  assert.ok(noahDeepRecordProblems({ ...good, excerpt: 'x'.repeat(141) }).length);
  assert.ok(noahDeepRecordProblems({ ...good, url: 'http://doi.org/10.1/x' }).length);
  assert.ok(noahDeepRecordProblems({ ...good, url: 'https://evil.example/' }).length);
  assert.ok(noahDeepRecordProblems({ ...good, ref: '' }).length);
  assert.ok(noahDeepRecordProblems({ ...good, date: '2008-13' }).length);
  assert.ok(noahDeepRecordProblems({ ...good, kind: 'law' }).length);
  assert.ok(noahDeepRecordProblems({ ...good, place: 'cinii' }).length, '接続口の無い場所');
  assert.ok(noahDeepRecordProblems({ ...good, place: '__proto__' }).length);
  for (const bad of [null, 'x', [], 3]) assert.deepEqual(noahDeepRecordProblems(bad), ['資料の形が違います。']);
});

void test('接続口は、言葉の配列を受け取ってたずね、Accept を渡す', async () => {
  const { get, calls } = fakeGet([{ status: 200, text: fixture('arxiv-query.xml') }]);
  assert.equal((await NOAH_DEEP_CONNECTORS.arxiv.run(['declining birth rate'], get)).length, 2);
  assert.equal(calls[0].accept, 'application/atom+xml');
  const kokkai = fakeGet([{ status: 200, text: fixture('kokkai-speech.json') }]);
  assert.equal((await NOAH_DEEP_CONNECTORS.kokkai.run(['少子化'], kokkai.get)).length, 2);
  assert.equal(kokkai.calls[0].accept, 'application/json');
  await assert.rejects(NOAH_DEEP_CONNECTORS.crossref.run(['x'], fakeGet([{ status: 503, text: '' }]).get), NoahDeepStatusError);
});
