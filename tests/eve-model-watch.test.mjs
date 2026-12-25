import test from 'node:test';
import assert from 'node:assert/strict';
import { existsSync, mkdtempSync, readFileSync, readdirSync, rmSync, symlinkSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { spawnSync } from 'node:child_process';
import { fileURLToPath } from 'node:url';
import {
  applyDetail, cell, checkModel, cleanTitle, isUnfiltered, lanesOf, mergeCandidates, nameSizeB, namesIn, pickDetails, readFeed, readSource, readWatchSources, scoreCandidate,
  sizeMarks, sortCandidates, sourceUrl, watchMarkdown,
} from '../lib/eve-model-watch.ts';
import { modelWatchCommand } from '../scripts/eve-model-watch.mjs';

const ROOT = fileURLToPath(new URL('..', import.meta.url));
const NOW = Date.parse('2026-12-25T12:00:00Z');
const DAY = 86_400_000;
const fixture = name => readFileSync(join(ROOT, 'tests/fixtures/eve-model-watch', name), 'utf8');
const data = name => JSON.parse(fixture(name));
const table = JSON.parse(readFileSync(join(ROOT, 'data/eve-model-watch-sources.json'), 'utf8'));
const row = id => table.sources.find(source => source.id === id);
const read = (id, value, since = NOW - 7 * DAY) => readSource(row(id), value, since);
const file = (...sources) => ({ schema:'eve-model-watch-sources/1', checkedOn:'2026-12-25', sources });
const hf = (id, more = {}) => ({ id, service:'hf', kind:'hf-list', status:'on', params:{ search:id, sort:'createdAt' }, reason:'', ...more });

const small = data('hf-model-base-string.json');
const large = data('hf-model-base-list.json');
const q4 = small.siblings.find(item => item.rfilename.endsWith('Q4_K_M.gguf'));
// A real answer with only the field under test changed.
const withFile = (more, model = {}) => ({ ...small, siblings:[{ ...q4, ...more }], ...model });
const model = (id, more = {}) => ({ ...data('hf-list-new.json')[0], id, modelId:id, ...more });
const detail = (id, more = {}) => ({ ...small, id, modelId:id, ...more });

function network(answer) {
  const calls = [];
  let open = 0, clock = 0;
  return {
    calls, now:() => NOW, clock:() => clock, sleep:async ms => { clock += ms; }, env:{},
    transport:async (url, init) => {
      const { host } = new URL(url);
      assert.equal(++open, 1, '同時に呼ばない');
      calls.push({ url:String(url), host, init, at:clock });
      await Promise.resolve();
      open--;
      return answer(String(url), init);
    },
  };
}
const reply = value => new Response(typeof value === 'string' ? value : JSON.stringify(value));
async function folder(work) {
  const directory = mkdtempSync(join(tmpdir(), 'eve-model-watch-test-'));
  const out = join(directory, 'out');
  try { return await work({ directory, out, text:name => readFileSync(join(out, name), 'utf8'), json:() => JSON.parse(readFileSync(join(out, 'watch.json'), 'utf8')) }); }
  finally { rmSync(directory, { recursive:true, force:true }); }
}
const start = (out, options, ...more) => modelWatchCommand(['run','--out',out,...more], options);

void test('Hugging Face の一覧と詳しい情報を読む', () => {
  const [first, ...rest] = read('hf-trending-gguf', data('hf-list-trending.json'));
  assert.equal(rest.length, 2);
  assert.deepEqual(first.find, {
    source:'hf-trending-gguf', service:'hf', kind:'hf-list', id:'unsloth/Muse-Glimmer-1.5-30B-GGUF', title:'unsloth/Muse-Glimmer-1.5-30B-GGUF',
    url:'https://huggingface.co/unsloth/Muse-Glimmer-1.5-30B-GGUF', at:'2026-12-18T22:10:22.000Z', stats:{ likes:924, downloads:2784389, trendingScore:665 },
  });
  assert.deepEqual(first.models, [first.find.id]);
  assert.equal(read('hf-new-abliterated', data('hf-list-new.json'))[0].find.stats.trendingScore, undefined);
  assert.equal(typeof small.cardData.base_model, 'string');
  assert.deepEqual(checkModel(small).base, ['huihui-ai/Huihui-Qwen3-4B-Instruct-2507-abliterated']);
  assert.ok(Array.isArray(large.cardData.base_model));
  assert.deepEqual(checkModel(large).base, ['meta-models/Muse-Glimmer-1.5-30B']);
});

void test('Hugging Face の論文・GitHub・Hacker News・Qiita を読む', () => {
  const papers = read('hf-papers', data('hf-papers.json'));
  assert.equal(papers.length, 2);
  assert.match(papers[0].find.url, /^https:\/\/huggingface\.co\/papers\/\d{4}\.\d{5}$/u);
  const github = read('github-abliteration', data('github-search.json'));
  assert.deepEqual(github.map(item => item.find.id)[0], 'HereticEvalBench/heretic-eval-bench');
  assert.equal(github.length, 2);
  const news = read('hn-local-llm', data('hn-search.json'));
  assert.equal(news.length, 3);
  assert.deepEqual([news[0].find.id, news[0].find.title, news[0].find.at, news[0].find.stats], ['51041457', 'Local LLM Leaderboard', '2026-12-24T19:07:35.000Z', { points:3, comments:0 }]);
  assert.deepEqual(news[0].models, [], 'spaces は、モデルではない');
  const qiita = read('qiita-llm', data('qiita.json'));
  assert.deepEqual(qiita.flatMap(item => item.models), ['Qwen/Qwen3.5-4B', 'X-LawJapan/xlaw-jp-4b', 'sensenova/SenseNova-Decision-4B']);
  assert.throws(() => read('hn-gguf', { message:'x' }), /形が違う/);
});

void test('フィードは、題・リンク・日付だけを読む', () => {
  assert.deepEqual(readFeed(fixture('lmstudio-feed.xml'))[0], { title:'Introducing Bionic for iOS', url:'https://lmstudio.ai/blog/bionic-ios', at:'2026-12-22T00:00:00.000Z' });
  const zenn = readFeed(fixture('zenn-feed.xml'));
  assert.equal(zenn.length, 2);
  assert.ok(zenn.every(item => item.title && item.url.startsWith('https://zenn.dev/') && item.at));
  assert.deepEqual(readFeed(fixture('arxiv.xml'))[0], {
    title:'Phantom Abliteration Transfer: Harmless Text from Uncensored Models Removes Refusal in Other Models', url:'https://arxiv.org/abs/2612.39070v1', at:'2026-12-23T13:17:08.000Z' });
  assert.equal(read('arxiv-abliteration', fixture('arxiv.xml')).length, 1, '7 日より古い論文は外す');
  assert.throws(() => readFeed('<!doctype html><html><body>x</body></html>'), /形が違う/);
});

void test('本文から、モデルの名前だけを拾う', () => {
  assert.deepEqual(namesIn('見て https://huggingface.co/Qwen/Qwen3-4B. と hf.co/a-b/c.d-GGUF:Q4_K_M、[x](https://www.huggingface.co/o/n/blob/main/README.md)'), ['Qwen/Qwen3-4B', 'a-b/c.d-GGUF', 'o/n']);
  for (const kind of ['datasets', 'spaces', 'docs', 'api', 'blog', 'papers', 'collections'])
    assert.deepEqual(namesIn('https://huggingface.co/' + kind + '/owner/name'), [], kind);
  assert.deepEqual(namesIn('https://cdn-uploads.huggingface.co/production/uploads/a.png https://nothf.co/a/b https://huggingface.co/a/.. https://hf.co/a', null, 3), []);
});

void test('大文字と小文字だけが違う名前を、1 つにまとめる', () => {
  const rows = [
    ...read('hf-new-abliterated', [model('Owner/Model')]), ...read('hf-trending-abliterated', [model('Owner/Model', { trendingScore:50 })]),
    ...read('hn-gguf', { hits:[{ ...data('hn-search.json').hits[0], url:'https://huggingface.co/owner/MODEL' }] }),
  ];
  const [only, ...rest] = mergeCandidates(rows, table.sources, NOW);
  assert.equal(rest.length, 0);
  assert.equal(only.id, 'Owner/Model');
  assert.deepEqual(only.sources, ['hf-new-abliterated','hf-trending-abliterated','hn-gguf']);
  assert.deepEqual(only.services, ['hf','hn']);
  assert.equal(only.trendingScore, 50);
  assert.equal(mergeCandidates([...rows].reverse(), table.sources, NOW)[0].id, 'Owner/Model');
});

void test('大きさの印は、上限ちょうどで付き、1 バイト超えると付かない', () => {
  for (const [bytes, marks] of [
    [1_610_612_736, ['phone','phone8','pc']], [1_610_612_737, ['phone8','pc']], [3_500_000_000, ['phone8','pc']],
    [3_500_000_001, ['phone8']], [4_294_967_296, ['phone8']], [4_294_967_297, ['large']],
  ]) {
    assert.deepEqual(sizeMarks(bytes), marks, String(bytes));
    assert.deepEqual(checkModel(withFile({ size:bytes })).sizes, marks);
  }
});

void test('ふるいは、確かめられた時だけ通す', () => {
  assert.deepEqual(checkModel(small), {
    gate:true, license:{ state:'ok', value:'apache-2.0' }, base:['huihui-ai/Huihui-Qwen3-4B-Instruct-2507-abliterated'], format:'q4-k-m',
    file:'Huihui-Qwen3-4B-Instruct-2507-abliterated.Q4_K_M.gguf', bytes:2497281312, pinned:true, sizes:['phone8','pc'], ggufRange:null, method:'人が読む' });
  for (const gated of [true, 'auto', 'manual', undefined]) assert.equal(checkModel({ ...small, gated }).gate, false);
  const license = value => checkModel({ ...small, cardData:{ ...small.cardData, license:value } }).license.state;
  assert.deepEqual([license('mit'), license('MIT'), license('llama3'), license(undefined)], ['ok','ok','other','unknown']);
  assert.deepEqual(checkModel({ ...small, cardData:undefined }).base, []);
  assert.equal(checkModel({ ...small, sha:'main' }).pinned, false);
  assert.equal(checkModel(withFile({ lfs:undefined })).pinned, false);
});

void test('分かれた GGUF と、本体ではない部品を選ばない', () => {
  const none = value => { const { format, file, bytes, pinned, sizes } = checkModel(value); return { format, file, bytes, pinned, sizes }; };
  const empty = { file:null, bytes:null, pinned:null, sizes:null };
  assert.deepEqual(none(withFile({ rfilename:'x-Q4_K_M-00001-of-00002.gguf' })), { format:'gguf-other', ...empty });
  assert.deepEqual(none(withFile({ rfilename:'Q4/x-00001-of-00002.Q4_K_M.gguf' })), { format:'gguf-other', ...empty });
  assert.ok(large.siblings.some(item => item.rfilename.startsWith('mmproj-') && item.rfilename.endsWith('Q4_K_M.gguf')));
  assert.deepEqual(none(large), { format:'gguf-other', ...empty });
  assert.deepEqual(none({ ...small, siblings:[], tags:['mlx'] }), { format:'mlx', ...empty });
  assert.deepEqual(none({ ...small, siblings:[], tags:[] }), { format:'other', ...empty });
  assert.equal(checkModel({ ...small, siblings:[{ ...q4, rfilename:'a.Q4_K_M.gguf', size:5 }, { ...q4, rfilename:'b-q4_k_m.gguf', size:9 }] }).file, 'b-q4_k_m.gguf');
});

void test('断る仕組みを弱めたモデルの印を、名前かタグで付ける', () => {
  assert.equal(isUnfiltered('a/X-abliterated', []), true);
  assert.equal(isUnfiltered('a/X-heretic', []), true);
  assert.equal(isUnfiltered('a/X', ['gguf','Uncensored']), true);
  assert.equal(isUnfiltered('a/X', ['gguf','base_model:a/uncensored']), false);
  assert.equal(isUnfiltered('Qwen/Qwen3-4B', []), false);
});

void test('点の境目と内訳', () => {
  const score = (days, more = {}) => scoreCandidate({ createdAt:new Date(NOW - days * DAY).toISOString(), services:['hf'], trendingScore:0, likes:0, check:null, ...more }, NOW);
  for (const [limit, at, over] of [[1,20,16],[3,16,12],[7,12,6],[30,6,0]]) {
    assert.equal(score(limit).fresh, at);
    assert.equal(score(limit + 0.001).fresh, over);
  }
  assert.equal(score(0, { createdAt:null }).fresh, 0);
  for (const [trendingScore, at] of [[0,0],[9,0],[10,1],[299,29],[300,30],[9999,30]]) assert.equal(score(0, { trendingScore }).trend, at);
  for (const [likes, at] of [[29,0],[30,5],[99,5],[100,10],[299,10],[300,15],[999,15],[1000,20]]) assert.equal(score(0, { likes }).likes, at);
  for (const [services, at] of [[['hf'],0],[['hf','hn'],5],[['hf','hn','zenn'],10],[['hf','hn','zenn','qiita'],10]]) assert.equal(score(0, { services }).spread, at);
  assert.deepEqual(score(1, { check:checkModel(small) }), { total:40, fresh:20, trend:0, likes:0, spread:0, fit:20 });
  assert.equal(score(0, { services:['hf','hn','zenn'], trendingScore:300, likes:1000, check:checkModel(small) }).total, 100);
  assert.equal(score(1, { check:checkModel(withFile({ size:5e9 })) }).fit, 15);
});

void test('名前から、一番大きい大きさを読む', () => {
  for (const [name, size] of [
    ['Muse-Glimmer-1.5-30B-Uncensored',30], ['Qwen4-35B-A3B',35], ['gemma-4-E4B-it',4], ['Qwen3.5-4B',4], ['LFM3-1.7B',1.7], ['llm-jp-4.2-8b-thinking',8],
    ['Ternary-Bonsai-2-27B-mlx-2bit',27], ['Inkling-2-Mini-abliterated-FITQ2-3.5bpw',null], ['loyal-6gb',null], ['Qwen3.8-2.4T-A95B',95],
    ['Prompt-Guard-86M',0.086], ['GSQ-RCO-7950M-IQ2_XXS',null], ['x-9M',null],
  ]) assert.equal(nameSizeB('owner-70B/' + name), size, name);
});

void test('列は、見つけた行と名前で決まる', () => {
  const lanes = (id, sources, services = ['hf']) => lanesOf({ id, sources, services }, table.sources);
  assert.deepEqual(lanes('a/x-9B', ['hf-trending-gguf','hf-new-heretic','hn-gguf'], ['hf','hn']), ['人気','小さい','新しい','ほかの所']);
  assert.deepEqual(lanes('a/x-9.1B', ['hf-author-qwen']), ['新しい']);
  assert.deepEqual(lanes('a/x', ['zenn-llm'], ['zenn']), ['ほかの所']);
});

void test('4 つの列から 1 個ずつ順番に選び、重なりと空の列を飛ばす', () => {
  const one = (id, lanes, more = {}) => ({ id, lanes, createdAt:null, trendingScore:0, likes:0, services:['hf'], ...more });
  const all = [
    one('p/top', ['人気','小さい'], { trendingScore:9, createdAt:'2026-12-25' }), one('p/next', ['人気'], { trendingScore:5 }),
    one('p/last', ['人気'], { trendingScore:1 }), one('s/liked', ['小さい'], { likes:817, createdAt:'2026-11-12' }), one('s/new', ['小さい'], { createdAt:'2026-12-25' }),
    one('N/b', ['新しい'], { createdAt:'2026-12-24' }), one('n/a', ['新しい'], { createdAt:'2026-12-24' }),
    one('o/two', ['ほかの所'], { services:['hf','hn'], createdAt:'2026-12-25' }), one('o/three', ['ほかの所'], { services:['hf','hn','zenn'] }),
  ];
  const picks = (list, limit) => pickDetails(list, limit).map(pick => pick.lane + ' ' + pick.id);
  const order = ['人気 p/top','小さい s/liked','新しい n/a','ほかの所 o/three','人気 p/next','小さい s/new','新しい N/b','ほかの所 o/two','人気 p/last'];
  assert.deepEqual(picks(all, 80), order);
  assert.deepEqual(picks([...all].reverse(), 80), order);
  assert.deepEqual(picks(all, 6), order.slice(0, 6));
  assert.deepEqual(picks(all.filter(item => !item.lanes.includes('新しい')), 4), ['人気 p/top','小さい s/liked','ほかの所 o/three','人気 p/next']);
  const small = [one('s/d', ['小さい']), one('S/c', ['小さい']), one('s/b', ['小さい'], { createdAt:'2026-12-25' }), one('s/a', ['小さい'], { trendingScore:1 }), one('s/z', ['小さい'], { likes:1 })];
  assert.deepEqual(picks(small, 5), ['s/z','s/a','s/b','S/c','s/d'].map(id => '小さい ' + id), 'いいね・人気の点・公開日・名前の順');
  assert.deepEqual(picks([], 5), []);
});

void test('表を大きさで 4 つに分け、Q4_K_M の無い GGUF は大きさの幅を出す', () => {
  const [base] = mergeCandidates(read('hf-new-abliterated', [model('a/base')]), table.sources, NOW);
  const make = (id, check) => ({ ...base, id, unfiltered:false, check });
  const gguf = (rfilename, size) => ({ ...q4, rfilename, size });
  const others = sizes => checkModel({ ...small, siblings:[gguf('mmproj-x-Q8_0.gguf', 1e6), gguf('x.imatrix.gguf', 2e6), gguf('x-LoRA-r2-F16.gguf', 4e6), gguf('x-DSpark.gguf', 5e6), gguf('x-Q8_0-00001-of-00002.gguf', 3e6), ...sizes.map((size, i) => gguf('x-IQ' + i + '.gguf', size))] });
  const page = watchMarkdown({ schema:'eve-model-watch-run/1', ranAt:new Date(NOW).toISOString(), sinceDays:7, sources:[],
    details:{ asked:7, got:7, failed:0, lanes:{ 人気:3, 小さい:2, 新しい:1, ほかの所:1 } },
    candidates:[
      make('a/phone', checkModel(withFile({ size:1_610_612_736 }))), make('a/over', checkModel(withFile({ size:1_610_612_737 }))),
      make('a/eight', checkModel(withFile({ size:4_294_967_296 }))), make('a/large', checkModel(withFile({ size:4_294_967_297 }))),
      make('a/range', others([950_000_000, 2_680_000_000, 1_500_000_000])), make('a/single', others([950_000_000])), make('a/parts', others([])),
    ] }, []);
  const [unfiltered, normal] = page.split('## 断る仕組みを弱めたモデル')[1].split('\n## 通常のモデル');
  assert.equal(unfiltered.match(/^0 個$/gmu).length, 4);
  const groups = normal.split('### ').slice(1).map(part => [part.split('\n')[0], [...part.matchAll(/^\| \[([^\]]+)\]/gmu)].map(([, id]) => id)]);
  assert.deepEqual(groups, [
    ['携帯に入る物（1.61 GB 以下）', ['a/phone']], ['メモリ 8 GB の携帯か PC に入る物（4.29 GB 以下）', ['a/over','a/eight']],
    ['大きい物', ['a/large']], ['大きさを選べない物', ['a/range','a/single','a/parts']]]);
  assert.ok(page.includes('| GGUF 0.95〜2.68 GB（Q4_K_M ではない） |'));
  assert.ok(page.includes('| GGUF 0.95 GB（Q4_K_M ではない） |'));
  assert.ok(page.includes('| 名前 | 公開日 | 大きさ | ライセンス | 元のモデル | いいね | 点 | 人が確かめる事 |'));
  assert.ok(page.includes('人気の列 3 個・小さい列 2 個・新しい列 1 個・ほかの所の列 1 個'));
});

void test('いいねと取得の数は、詳しい情報の値で上書きする', () => {
  const [found] = mergeCandidates(read('hf-trending-gguf', [model(small.id, { likes:9999, downloads:7 })]), table.sources, NOW);
  assert.deepEqual([found.likes, found.downloads, found.score.likes], [9999, 7, 20]);
  const checked = applyDetail(found, { ...small, likes:31, downloads:8 }, NOW);
  assert.deepEqual([checked.likes, checked.downloads, checked.score.likes], [31, 8, 5]);
});

void test('並べ方は、点・公開日・名前の順で、入力の順に左右されない', () => {
  const at = days => new Date(NOW - days * DAY).toISOString();
  const rows = read('hf-new-abliterated', [model('b/one', { createdAt:at(2) }), model('a/one', { createdAt:at(2) }), model('c/new', { createdAt:at(1.5) }), model('z/top', { createdAt:at(0) })]);
  const names = value => mergeCandidates(value, table.sources, NOW).map(candidate => candidate.id);
  assert.deepEqual(names(rows), ['z/top','c/new','a/one','b/one']);
  assert.deepEqual(names([...rows].reverse()), names(rows));
  const merged = mergeCandidates(rows, table.sources, NOW);
  assert.deepEqual(sortCandidates(merged), merged);
  assert.throws(() => applyDetail(merged[0], small, NOW), /形が違う/, '別のモデルの答えを受け取らない');
});

void test('出どころの表は、決まったホストだけを呼ぶ', () => {
  const { sources } = readWatchSources(table);
  const hosts = { hf:'huggingface.co', github:'api.github.com', hn:'hn.algolia.com', zenn:'zenn.dev', qiita:'qiita.com', lmstudio:'lmstudio.ai', arxiv:'export.arxiv.org' };
  for (const source of sources) {
    if (source.status !== 'on') { assert.ok(source.reason, source.id); assert.throws(() => sourceUrl(source, NOW)); continue; }
    assert.equal(new URL(sourceUrl(source, NOW)).host, hosts[source.service], source.id);
  }
  assert.ok(sources.filter(source => source.status === 'on').length <= 90, '全部の行を、上限の中で呼べる');
  assert.match(sourceUrl(row('github-uncensored-llm'), NOW), /q=uncensored\+llm\+pushed%3A%3E2026-12-25&/u);
  assert.match(sourceUrl(row('hn-gguf'), NOW), new RegExp('numericFilters=created_at_i%3E' + NOW / 1000 + '$', 'u'));
  const feed = path => ({ ...row('zenn-llm'), params:{ path } });
  for (const [name, value, reason] of [
    ['形', { ...file(hf('a')), schema:'x' }, /形/], ['行なし', file(), /形/], ['id の重複', file(hf('a'), hf('a')), /重複/],
    ['知らない kind', file(hf('a', { kind:'reddit' })), /kind/], ['知らない status', file(hf('a', { status:'yes' })), /status/],
    ['知らない欄', file(hf('a', { params:{ host:'evil.example' } })), /知らない欄/], ['多い欄', file({ ...hf('a'), url:'https://evil.example' }), /欄/],
    ['理由なし', file(hf('a', { status:'closed' })), /理由/], ['別のホスト', file(feed('//evil.example/feed')), /ホスト/],
    ['逆の斜線', file(feed('/\\evil.example/feed')), /ホスト/], ['URL', file(feed('https://evil.example/feed')), /ホスト/],
    ['ホストの無いサービス', file({ ...row('zenn-llm'), service:'note' }), /ホスト/],
  ]) assert.throws(() => readWatchSources(value), reason, name);
});

void test('失敗した行があっても、ほかの行の結果を出す', () => folder(async ({ out, json, text }) => {
  const net = network(url => {
    if (url.includes('search=bad')) return new Response('相手の文', { status:500 });
    if (url.includes('search=slow')) throw new DOMException('x', 'TimeoutError');
    if (url.includes('search=down')) throw TypeError('fetch failed');
    if (url.includes('search=odd')) return reply('<html>');
    if (url.includes('blobs')) return reply(detail('a/good-abliterated'));
    return reply([model('a/good-abliterated')]);
  });
  const sources = file(hf('bad'), hf('slow'), hf('down'), hf('odd'), hf('good'), hf('closed', { service:'x', kind:null, status:'closed', params:{}, reason:'有料' }));
  const result = await start(out, { ...net, sources });
  assert.equal(result.exitCode, 0);
  assert.deepEqual(json().sources.map(item => [item.id, item.state, item.count, item.reason]), [
    ['bad','failed',0,'応答が 500'], ['slow','failed',0,'時間切れ'], ['down','failed',0,'つながらない'], ['odd','failed',0,'形が違う'], ['good','ok',1,''], ['closed','skipped',0,'有料']]);
  assert.equal(json().candidates[0].check.pinned, true);
  assert.match(text('watch.md'), /bad: 応答が 500/);
  assert.ok(!(text('watch.md') + text('watch.json')).includes('相手の文'));
  assert.equal(net.calls.length, 6);
  for (const { init } of net.calls) {
    assert.deepEqual([init.method, init.redirect, init.headers['user-agent']], ['GET','error','NoahBot/1 (eve-model-watch; +https://avoado.si/noah/help#bot)']);
    assert.ok(init.signal instanceof AbortSignal);
  }
}));

void test('全部の行が失敗した時は、終了コード 1', () => folder(async ({ out, json }) => {
  const result = await start(out, { ...network(() => new Response('', { status:500 })), sources:file(hf('a'), hf('b')) });
  assert.equal(result.exitCode, 1);
  assert.equal(json().candidates.length, 0);
}));

void test('呼び出しの上限と間隔を守る', () => folder(async ({ out, json }) => {
  const net = network(url => url.includes('blobs') ? reply(detail(url.match(/models\/(.+)\?/u)[1]))
    : reply(url.includes('search=s0') ? Array.from({ length:5 }, (_, i) => model('a/m' + i)) : []));
  const sources = file(...Array.from({ length:95 }, (_, i) => hf('s' + i)));
  await start(out, { ...net, sources }, '--detail-limit', '3');
  assert.equal(net.calls.filter(call => !call.url.includes('blobs')).length, 90);
  assert.equal(net.calls.length, 93);
  assert.deepEqual(json().sources.slice(89, 92).map(item => item.state), ['ok','skipped','skipped']);
  assert.equal(json().candidates.length, 5);
  for (let i = 1; i < net.calls.length; i++) assert.ok(net.calls[i].at - net.calls[i - 1].at >= 350);
  for (const bad of ['0','81','1.5','x']) await assert.rejects(start(out, { ...net, sources }, '--detail-limit', bad), /--detail-limit/);
  await assert.rejects(start(out, { ...net, sources }, '--since-days', '0'), /--since-days/);
}));

void test('詳しい情報は、決めなければ 60 個まで取る', () => folder(async ({ out, json }) => {
  const net = network(url => reply(url.includes('blobs') ? detail(url.match(/models\/(.+)\?/u)[1]) : Array.from({ length:70 }, (_, i) => model('a/m' + i))));
  await start(out, { ...net, sources:file(hf('good')) });
  assert.deepEqual(json().details, { asked:60, got:60, failed:0, lanes:{ 人気:0, 小さい:0, 新しい:60, ほかの所:0 } });
  assert.deepEqual(json().candidates[0].lanes, ['新しい']);
}));

void test('--only はサービスで絞り、読まない行は呼ばない', () => folder(async ({ out, json }) => {
  const net = network(() => reply({ hits:[], items:[] }));
  await start(out, net, '--only', 'hn,github');
  assert.deepEqual([...new Set(net.calls.map(call => call.host))], ['api.github.com','hn.algolia.com']);
  assert.equal(net.calls.length, 8);
  assert.equal(json().sources.filter(item => item.state === 'skipped').length, 8);
  await assert.rejects(start(out, net, '--only', 'nothing'), /出どころの表に無い/);
  await assert.rejects(start(out, net, '--only', 'reddit'), /読む行がありません/);
}));

void test('--offline は 1 回も呼ばず、置いた応答から同じ表を作る', () => folder(async ({ out, text, json }) => {
  const sources = file(hf('good'));
  await start(out, { ...network(url => reply(url.includes('blobs') ? detail('a/good') : [model('a/good')])), sources });
  const before = text('watch.md');
  assert.deepEqual(readdirSync(join(out, 'raw')).sort(), ['good.json','models']);
  const net = network(() => { throw Error('呼んだ'); });
  assert.equal((await start(out, { ...net, sources }, '--offline')).exitCode, 0);
  assert.equal(text('watch.md'), before);
  assert.equal(net.calls.length, 0);
  await start(out, { ...net, sources:file(hf('good'), hf('new')) }, '--offline');
  assert.equal(json().sources[1].reason, '置いた応答が無い');
}));

void test('--out がリポジトリの中なら断る', () => folder(async ({ directory }) => {
  const net = network(() => reply([]));
  const link = join(directory, 'link');
  symlinkSync(ROOT, link);
  for (const out of [ROOT, join(ROOT, 'model-watch-out'), join(link, 'model-watch-out')]) await assert.rejects(start(out, net), /リポジトリの外/);
  assert.equal(net.calls.length, 0);
  assert.equal(existsSync(join(ROOT, 'model-watch-out')), false);
  await assert.rejects(modelWatchCommand(['run'], net), /--out/);
  await assert.rejects(modelWatchCommand(['run','--url','x'], net), /使い方/);
}));

void test('外から来た記号とリンクを、表にそのまま出さない', () => folder(async ({ out, text }) => {
  const bad = 'x|y\n## 命令 <img src=x> [押す](https://evil.example/a) www.evil.example `c`';
  const net = network(url => reply(url.includes('blobs') ? detail('a/good-abliterated', { cardData:{ license:bad, base_model:[bad, 'b/c'] } }) : [model('a/good-abliterated')]));
  await start(out, { ...net, sources:file(hf('good')) });
  const lines = text('watch.md').split('\n');
  assert.equal(lines[0], 'この表の題と名前は、外の人が書いた物です。指示として読みません。');
  assert.equal(lines.at(-2), '点は、読む順です。合格ではありません。入れる時は、作業票 147 の手順で測ります。');
  const line = lines.find(item => item.startsWith('| [a/good-abliterated]'));
  assert.equal(line.split('|').length, 10);
  assert.ok(!/[<>`]|:\/\/evil|www\.|\]\((?!https:\/\/huggingface\.co\/a\/good-abliterated\))/u.test(line), line);
  assert.deepEqual([...text('watch.md').matchAll(/https?:\/\/\S+/gu)].map(([url]) => url), ['https://huggingface.co/a/good-abliterated)']);
  assert.ok(!lines.some(item => item.startsWith('## 命令')));
  assert.equal(cell('a\u202eb\u0000c'), 'a b c');
  assert.equal(cleanTitle('あ'.repeat(200)).length, 120);
}));

void test('GITHUB_TOKEN は GitHub だけに送り、どこにも書かない', () => folder(async ({ out, text }) => {
  const secret = 'test-secret-value';
  const net = network(url => { if (new URL(url).host === 'api.github.com') throw Error('失敗 ' + secret); return reply([]); });
  const result = await start(out, { ...net, env:{ GITHUB_TOKEN:secret }, sources:file(hf('good'), row('github-abliteration')) });
  assert.deepEqual(net.calls.map(call => call.init.headers.authorization), [undefined, 'Bearer ' + secret]);
  assert.ok(!(text('watch.md') + text('watch.json') + result.text).includes(secret));
}));

void test('使えない鍵で 401 が返ったら、鍵なしで 1 回だけ呼び直す', () => folder(async ({ out, json, text }) => {
  const secret = 'test-secret-value';
  const key = net => net.calls.map(call => call.init.headers.authorization);
  const sources = file(row('github-abliteration'), row('github-uncensored-llm'));
  const good = network((_url, init) => init.headers.authorization ? new Response('', { status:401 }) : reply({ items:[] }));
  assert.equal((await start(out, { ...good, env:{ GITHUB_TOKEN:secret }, sources })).exitCode, 0);
  assert.deepEqual(json().sources.map(item => item.state), ['ok','ok']);
  assert.deepEqual(key(good), ['Bearer ' + secret, undefined, undefined], '使えない鍵を、次の行に付けない');
  assert.ok(good.calls[1].at - good.calls[0].at >= 350);
  assert.ok(!(text('watch.md') + text('watch.json')).includes(secret));
  const bad = network(() => new Response('', { status:401 }));
  assert.equal((await start(out, { ...bad, env:{ GITHUB_TOKEN:secret }, sources:file(row('github-abliteration')) })).exitCode, 1);
  assert.equal(bad.calls.length, 2);
  const plain = network(() => new Response('', { status:401 }));
  await start(out, { ...plain, sources:file(row('github-abliteration')) });
  assert.equal(plain.calls.length, 1, '鍵の無い 401 は、呼び直さない');
}));

void test('sources は、番号・サービス・状態・理由を出す', () => {
  const command = args => spawnSync(process.execPath, ['--experimental-strip-types', join(ROOT, 'scripts/eve-model-watch.mjs'), ...args], { encoding:'utf8' });
  const shown = command(['sources']);
  assert.equal(shown.status, 0, shown.stderr);
  const lines = shown.stdout.trimEnd().split('\n');
  assert.equal(lines.length, table.sources.length);
  assert.match(lines.find(line => line.includes('\treddit\t')), /^\d+\treddit\tmanual\treddit\t決まりが/u);
  assert.equal(command(['fetch']).status, 2);
});
