import test from 'node:test';
import assert from 'node:assert/strict';
import { mkdtempSync, readFileSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { readCrew } from '../lib/eve-crew.ts';
import { DEFAULT_SEARCH_HOSTS, SEARCH_PLACES, validSearchHosts } from '../lib/eve-search-places.ts';
import { NOAH_MODELS } from '../lib/noah-model-catalog.mjs';
import { crewChat, lookUp, SEARCH_HOST } from '../scripts/eve-crew.mjs';
import { pinTeam, teamContract } from '../scripts/eve-team-amc.mjs';
import { draft, eveAdapters, status } from '../scripts/eve-amc.mjs';
import { approveGoalCycle, readGoalCycle, runGoalCycle } from '../scripts/amc-goal-cycle.mjs';

const [JA, EN, BOOKS, WORDS] = SEARCH_PLACES.map(place => place.host);
const signal = new AbortController().signal;
const child = { goal:'抹茶を調べる' }, inputs = { 依頼:'抹茶の依頼' };
const page = (host, title) => ({ title, extract:title + 'の説明。'.repeat(20), fullurl:'https://' + host + '/wiki/' + title });
const found = (...pages) => Response.json({ query:{ pages } });
const nothing = e => e.message === '資料なし' && e.nothingFound === true;
const silent = e => e.message === '検索先の応答なし' && !e.nothingFound;

// 偽の検索先。reply(host, 見出し, 全文検索の語) が返事を決める。どの試験でも、読む先が表の中である事を確かめる。
async function look(hosts, reply, { words = { queries:['抹茶','煎茶'], english:['Matcha','Sencha'] }, stop = signal, pause } = {}) {
  const asked = [], reads = [], log = [];
  const transport = async (url, init) => {
    assert.ok(SEARCH_PLACES.some(place => place.host === url.host), url.host);
    assert.deepEqual([url.protocol, url.pathname, init.redirect], ['https:', '/w/api.php', 'error']);
    assert.equal(init.headers['user-agent'], 'NoahBot/1 (eve-crew; +https://avoado.si/noah/help#bot)');
    const title = url.searchParams.get('titles'), search = url.searchParams.get('gsrsearch');
    reads.push([url.host, title ?? '?' + search]);
    log.push('read');
    return reply(url.host, title, search);
  };
  const job = lookUp(async (...args) => { asked.push(args); return words; }, child, inputs, stop, transport, hosts,
    pause ?? (async ms => { log.push(ms); }));
  const result = await job.then(pages => ({ pages }), error => ({ error }));
  return { ...result, asked, reads, log };
}
const titled = (host, title) => title ? found(page(host, title)) : found();

void test('読む場所は、表にある物だけを、表の順で、重なりなく受ける', () => {
  assert.deepEqual([...DEFAULT_SEARCH_HOSTS], [SEARCH_HOST]);
  for (const hosts of [[JA], [WORDS], [EN, WORDS], [JA, EN, BOOKS, WORDS]]) assert.equal(validSearchHosts(hosts), true);
  for (const hosts of [[], [JA, JA], ['evil.example'], [JA, 'evil.example'], [EN, JA], JA, null, undefined, 3, {}, [null], [[JA]], Array.from({ length:1 })])
    assert.equal(validSearchHosts(hosts), false);
});

// 場所を足す前の問いと形の指定。ここが変わると、決まりを書いていない人の動きが変わる。
const SYSTEM = '目的に答えるために百科事典で引く見出し語を、大事な順に1〜3個、queriesに返す。各語は、百科事典の見出しになる短い名詞1つ。文や「仕組み」「方法」を入れない。作る物の名前より、調べる題材を選ぶ。個人の名前、連絡先、番号は入れない。';
const USUAL_ASK = [[
  { role:'system', content:SYSTEM },
  { role:'user', content:'{"目的":"QRコードの仕組みと、扱える文字の種類を調べる"}' },
  { role:'assistant', content:'{"queries":["QRコード","文字コード"]}' },
  { role:'user', content:'{"目的":"抹茶を調べる","依頼":"抹茶の依頼"}' },
], { type:'object', required:['queries'], additionalProperties:false,
  properties:{ queries:{ type:'array', minItems:1, maxItems:3, items:{ type:'string', minLength:1, maxLength:40 } } } }];

void test('何も決めていない時は、問いも読む先も前と同じで、2回目からの読み取りの前に少し待つ', async () => {
  for (const hosts of [undefined, [JA]]) {
    const { pages, asked, reads, log } = await look(hosts, (host, title) => title === '抹茶' ? found(page(host, title)) : found(),
      { words:{ queries:['抹茶の産地','煎茶'] } });
    assert.equal(JSON.stringify(asked), JSON.stringify([USUAL_ASK]));
    assert.deepEqual(reads, [[JA,'抹茶の産地'], [JA,'抹茶'], [JA,'煎茶'], [JA,'?煎茶']]);
    assert.deepEqual(log, ['read', 100, 'read', 100, 'read', 100, 'read']);
    assert.deepEqual(pages.map(p => p.url), ['https://ja.wikipedia.org/wiki/抹茶']);
  }
  // 1 か所だけの時は、読めなければ、前と同じ誤りで止まる。
  const down = await look(undefined, () => new Response('', { status:429 }));
  assert.ok(silent(down.error));
  assert.equal(down.reads.length, 1);
  const broken = Error('つながらない');
  assert.equal((await look(undefined, () => { throw broken; })).error, broken);
  // 3 ページまで。1 ページは 3,000 文字まで。
  const many = await look(undefined, (host, title) => found(...[1,2].map(n => ({ ...page(host, title + n), extract:'あ'.repeat(5000) }))));
  assert.deepEqual(many.pages.map(p => [p.title, p.text.length]), [['抹茶1',3000], ['抹茶2',3000], ['煎茶1',3000]]);
});

void test('英語の場所がある時は、英語の見出し語も聞き、場所ごとに1つずつ順に取る', async () => {
  const { pages, asked: [[messages, schema]], reads, log } = await look([JA, EN], titled);
  assert.equal(messages[0].content, SYSTEM + 'englishには、同じ題材を英語の百科事典で引く見出し語を、大事な順に1〜3個入れる。各語は英語の短い名詞句1つ。');
  assert.equal(messages[2].content, '{"queries":["QRコード","文字コード"],"english":["QR code","Character encoding"]}');
  assert.deepEqual(schema.required, ['queries','english']);
  assert.deepEqual(schema.properties.english, { type:'array', minItems:1, maxItems:3, items:{ type:'string', minLength:1, maxLength:60 } });
  assert.deepEqual(reads, [[JA,'抹茶'], [JA,'煎茶'], [EN,'Matcha'], [EN,'Sencha']]);
  assert.deepEqual(log, ['read', 100, 'read', 100, 'read', 100, 'read']);
  assert.deepEqual(pages.map(p => p.title), ['抹茶','Matcha','煎茶']);
  assert.ok(pages[1].url.startsWith('https://en.wikipedia.org/'));
  // 英語の語は、形を整えてから使い、「の」で切らない。
  const odd = await look([EN], () => found(), { words:{ queries:['抹茶'], english:[3, ' ', 'x'.repeat(61), ' Theのtea ', 'b2', 'c3', 'd4'] } });
  assert.deepEqual(odd.reads.map(([, word]) => word), ['Theのtea','?Theのtea','b2','?b2','c3','?c3']);
  assert.ok(nothing(odd.error));
});

void test('日本語の場所だけを足した時は、問いを変えない', async () => {
  const { pages, asked, reads } = await look([JA, BOOKS], titled);
  assert.equal(JSON.stringify(asked), JSON.stringify([USUAL_ASK]));
  assert.deepEqual(reads, [[JA,'抹茶'], [JA,'煎茶'], [BOOKS,'抹茶'], [BOOKS,'煎茶']]);
  assert.deepEqual(pages.map(p => p.url), ['https://ja.wikipedia.org/wiki/抹茶', 'https://ja.wikibooks.org/wiki/抹茶', 'https://ja.wikipedia.org/wiki/煎茶']);
});

void test('読めない場所は飛ばし、全部が読めない時だけ「応答なし」になる', async () => {
  const ways = [() => new Response('', { status:429 }), () => { throw Error('つながらない'); }, () => new Response('<html>')];
  for (const bad of ways) {
    for (const [down, title] of [[JA,'Matcha'], [EN,'抹茶']]) {
      const { pages, reads } = await look([JA, EN], (host, name) => host === down ? bad() : titled(host, name));
      assert.equal(pages[0].title, title);
      assert.ok(pages.every(p => !p.url.includes(down)));
      assert.equal(reads.filter(([host]) => host === down).length, 1);
      assert.ok(nothing((await look([JA, EN], host => host === down ? bad() : found())).error));
    }
    const all = await look([JA, EN], bad);
    assert.ok(silent(all.error));
    assert.equal(all.reads.length, 2);
  }
  // 途中から読めなくなった場所は、それまでに読めたページだけを使う。
  const half = await look([JA, EN], (host, title) => title === '煎茶' ? ways[0]() : titled(host, title));
  assert.deepEqual(half.pages.map(p => p.title), ['抹茶','Matcha','Sencha']);
  // 引く言葉が無くて読まなかった場所は、読めた場所に数えない。
  assert.ok(silent((await look([JA, EN], ways[0], { words:{ queries:['抹茶'], english:[] } })).error));
  assert.ok(nothing((await look([JA, EN], ways[0], { words:{} })).error));
});

void test('どの場所の組でも、表のホストだけを読み、ほかのホストのページを使わない', async () => {
  for (let bits = 1; bits < 16; bits++) {
    const hosts = SEARCH_PLACES.map(place => place.host).filter((_, i) => bits & 1 << i);
    const { pages, reads } = await look(hosts, (host, title) => found(page('evil.example', '偽'), page(host + '.evil.example', '偽'), ...(title ? [page(host, title)] : [])));
    assert.deepEqual([...new Set(reads.map(([host]) => host))], hosts);
    assert.ok(pages.length && pages.every(p => hosts.includes(new URL(p.url).host) && p.title !== '偽'));
    assert.ok(nothing((await look(hosts, host => found(page(host === JA ? EN : JA, '抹茶')))).error));
  }
  for (const hosts of [[], ['evil.example'], [JA, 'evil.example'], [EN, JA], null]) {
    const { error, asked, reads } = await look(hosts, titled);
    assert.equal(error.message, '計画の工程とモデルの版が一致しません。');
    assert.deepEqual([asked, reads], [[], []]);
  }
});

void test('本人が止めた時は、次の場所へ進まない', async () => {
  const stop = new AbortController();
  const during = await look([JA, EN], () => { stop.abort(); throw stop.signal.reason; }, { stop:stop.signal });
  assert.equal(during.error, stop.signal.reason);
  assert.equal(during.reads.length, 1);
  const waiting = new AbortController();
  const paused = await look([JA, EN], titled, { stop:waiting.signal, pause:async () => waiting.abort() });
  assert.equal(paused.error, waiting.signal.reason);
  assert.equal(paused.reads.length, 1);
});

// ---- 計画と実行
const installed = NOAH_MODELS.filter(m => m.id.startsWith('qwen')).map(m => ({ name:m.id, digest:m.digest, size:m.bytes }));
const options = { list:async () => ({ installed, maxModelBytes:4e9, codex:true }), shelf:async () => null };
const crew = readCrew('qwen');
const source = `eve 2
agent {
  goal "抹茶を調べて書く。"
  budget 4
  spawn 調べ = think(依頼) {
    role "調査" for "抹茶を調べる" expect "依頼に合う" work search tries 1
  }
  spawn 説明 = think(調べ) {
    role "解説" for "説明を書く" expect "依頼に合う" work write tries 1
  }
  spawn 全体 = bundle(説明) {
    role "まとめ" for "まとめる" expect "全部ある" tries 1
  }
  return 全体
}
`;
const scopes = request => teamContract(request).plan.tasks.map(task => task.scope);

void test('計画には、既定と違う時だけ読む場所を書き、書き換えた計画は受けない', async () => {
  const usual = await pinTeam({ source, crew }, options);
  assert.equal(scopes(usual)[0], '端末内の文章作成。検索の言葉を ja.wikipedia.org に送る。調べ は最大1回。外部操作なし。');
  for (const places of [undefined, null, [JA]]) assert.deepEqual(await pinTeam({ source, crew }, { ...options, places }), usual);
  const wide = await pinTeam({ source, crew }, { ...options, places:Object.freeze([JA, EN]) });
  assert.deepEqual(wide.engines.map(engine => engine.places), [[JA, EN], undefined, undefined]);
  assert.deepEqual(scopes(wide), scopes(usual).with(0, '端末内の文章作成。検索の言葉を ja.wikipedia.org・en.wikipedia.org に送る。調べ は最大1回。外部操作なし。'));
  assert.notEqual(teamContract(wide).plan.id, teamContract(usual).plan.id);
  const tampered = (request, at, places, extra = {}) => {
    const engines = structuredClone(request.engines);
    Object.assign(engines[at], { places }, extra);
    assert.throws(() => teamContract({ ...request, engines }), { message:'計画の工程とモデルの版が一致しません。' });
  };
  for (const places of [['evil.example'], [JA, 'evil.example'], [EN, EN], [EN, JA], [JA], [], null, EN]) tampered(wide, 0, places);
  for (const at of [1, 2]) tampered(wide, at, [JA, EN]);
  tampered(wide, 2, [JA, EN], { work:'search' });
  // 役割表の無い計画と、前の計画から引き継ぐ担当には、読む場所を書けない。
  tampered(await pinTeam({ source, model:'auto' }, { ...options, places:[JA, EN] }), 0, [JA, EN], { work:'search' });
  tampered(await pinTeam({ source, crew, carry:{ 調べ:'前の成果' } }, { ...options, places:[JA, EN] }), 0, [JA, EN], { work:'search' });
});

void test('実行の時は、計画に書いた場所が、調べ物の手に届く', async () => {
  for (const places of [undefined, [JA, EN]]) {
    const dir = mkdtempSync(join(tmpdir(), 'eve-places-')), directory = join(dir, 'job');
    try {
      await draft(directory, { source, crew }, { ...options, ...(places ? { places } : {}) });
      const seen = [];
      const chat = (engine, given) => crewChat(engine, { ...given, list:options.list, transport:async (_url, init) =>
        new Response(JSON.stringify({ model:JSON.parse(init.body).model, message:{ content:'抹茶の説明' }, done:true, done_reason:'stop' })) });
      const fake = async (...args) => { seen.push(args); return [{ title:'抹茶', url:'https://ja.wikipedia.org/wiki/抹茶', text:'抹茶の説明。' }]; };
      await approveGoalCycle({ directory, expectedRevision:readGoalCycle(directory).revision, owner:'synthetic-test' });
      await runGoalCycle({ directory, ...eveAdapters(directory, { chat, look:fake }) });
      assert.equal(status(directory).phase, 'awaiting_owner_acceptance');
      assert.deepEqual(seen.map(args => [args.length, args[4], args[5]]), [[6, undefined, places]]);
      assert.match(JSON.parse(readFileSync(join(directory, 'child1.json'), 'utf8')).answer, /出どころ/u);
    } finally { rmSync(dir, { recursive:true, force:true }); }
  }
});
