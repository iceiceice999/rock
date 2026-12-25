import test from 'node:test';
import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import { readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { stripTypeScriptTypes } from 'node:module';
import { catalog, tools, run, withExample } from '../toolkits/sky-mcp-connector/sky300/tools.mjs';
import { callable, matchLedger } from '../toolkits/sky-mcp-connector/sky300/search.mjs';
import { LedgerQueryError, searchSky300, withSky300Ledger } from '../lib/sky300-ledger.ts';
import { validEveMessages } from '../lib/eve-chat.ts';

void test('Sky300 covers the upstream order with separate findings and implementation state', () => {
  assert.deepEqual(catalog.map(r=>r.id),Array.from({length:300},(_,i)=>i+1));
  assert.equal(new Set(catalog.map(r=>r.name)).size,300);
  assert.equal(new Set(catalog.map(r=>r.category)).size,19);
  const selected=catalog.filter(r=>r.tools.length);
  assert.deepEqual(selected.map(r=>r.id),[32,33,37,38,43,44,45,54,77,91,94,108,121,141,154,163,169,176,177,190,208,210,211,235]);
  for (const row of catalog) {
    for (const field of ['name','purpose','conditions','api','commercial','automation','checked']) assert.ok(row[field]);
    for (const url of row.sources) assert.equal(new URL(url).protocol,'https:');
    if (!row.sources.length) assert.deepEqual([row.api,row.commercial,row.automation],Array(3).fill('未確認'));
    for (const tool of row.tools) {
      assert.ok(!row.excluded && row.sources.length);
      assert.ok(['対象範囲で可','条件付き'].includes(row.commercial));
      assert.ok(['自前環境のみ','指定API内'].includes(row.automation));
      assert.ok(tools.some(t=>t.name===tool));
    }
  }
});

void test('search keeps blocked sources out and distinguishes research from available actions', () => {
  const find=(query,mode='local',offset=0)=>run('sky300_find',{query,mode,offset});
  assert.deepEqual(find('アイコン').candidates.map(x=>x.id),[32,33,43]);
  assert.ok(find('アイコン','local',3).candidates.length>0);
  assert.equal(find('PDF24').total,0);
  assert.equal(find('PDF24','review').candidates[0].automation,'禁止・非対応');
  assert.equal(find('QuillBot','api').total,0);
  assert.equal(find('Ezgif','review').candidates[0].automation,'制限あり');
  for (const row of catalog.filter(r=>r.tools.length)) {
    const {candidates,eveInput}=find(String(row.id));
    assert.equal(candidates[0].id,row.id);
    const {name,example}=candidates[0].local;
    assert.ok(eveInput.includes(JSON.stringify(candidates)));
    assert.equal(run(name,example).network,false);
  }
  for (const id of [102,149]) assert.equal(find(String(id),'review').total,0);
  for (const row of catalog.filter(r=>!r.excluded)) {
    const result=find(String(row.id).padStart(3,'0'),'review');
    assert.deepEqual(result.candidates.map(r=>r.id),[row.id]);
  }
  assert.equal(find('３００','review').candidates[0].id,300);
});

void test('all four sets return local SVG with their license, not executable markup', () => {
  const {set,key}=tools.find(t=>t.name==='sky300_icon').inputSchema.properties;
  for (const collection of set.enum) for (const name of key.enum) {
    const row=run('sky300_icon',{set:collection,key:name});
    assert.match(row.svg,/^<svg .*<\/svg>$/);
    assert.doesNotMatch(row.svg,/script|href=|on\w+=|<foreignObject|url\(/i);
    assert.match(row.notice,/Copyright/);
    assert.equal(row.network,false);
  }
});
void test('offline public data returns traceable results', () => {
  assert.ok(run('sky300_opening',{eco:'B20'}).matches.length);
  assert.equal(run('sky300_population',{country:'JPN',year:2023}).people,124370947);
  assert.match(run('sky300_manual',{topic:'pwd'}).excerpt,/^# pwd/);
  assert.equal(run('sky300_badge',{label:'unit',message:'ok',color:'blue'}).draft,'https://img.shields.io/badge/unit-ok-blue');
  assert.match(run('sky300_gradient',{number:1}).css,/#091E3A/);
  assert.ok(run('sky300_font',{family:'notosansjp'}).subsets.includes('japanese'));
  assert.ok(run('sky300_books',{query:'design'}).matches.length);
  assert.equal(run('sky300_support',{feature:'WebP'}).chrome.result,'y');
  assert.deepEqual(run('sky300_license',{license:'mit'}).conditions,['include-copyright']);
  assert.match(run('sky300_ignore',{template:'node'}).output,/node_modules/);
  assert.ok(run('sky300_2fa',{domain:'GitHub.com'}).entry.methods.includes('totp'));
  assert.equal(run('sky300_2fa',{domain:'example.invalid'}).entry,null);
});
void test('export only inert text for manual import and keep source conditions attached',()=>{
  assert.match(run('sky300_palette',{colors:'#09C0ff #000000'}).output,/9 192 255\t#09C0ff/);
  assert.equal(run('sky300_card',{front:'a',back:'b'}).output,'#separator:Tab\n#html:false\na\tb\n');
  assert.match(run('sky300_flow',{steps:'確認 > 終了',format:'drawio'}).output,/source="s0" target="s1"/);
  assert.equal(run('sky300_flow',{steps:'確認 > 終了',format:'mermaid'}).output,'flowchart LR\n  s0["確認"] --> s1["終了"]\n');
  for (const format of ['writer','obsidian','pandoc']) {
    const r=run('sky300_report',{id:32,format});
    assert.ok(r.output.includes(catalog[31].conditions) && r.output.includes(catalog[31].sources[0]));
    assert.equal(r.filename,'sky300-32.'+(format==='writer'?'fodt':'md'));
    for (const id of [102,149]) assert.throws(()=>run('sky300_report',{id,format}));
  }
  for(const front of ['[sound:a]','x\ny','<b>x</b>','=2+2','  #deck:x','a\tb']) {
    assert.throws(()=>run('sky300_card',{front,back:'b'}));
  }
  assert.throws(()=>run('sky300_flow',{format:'mermaid',steps:'a > b"]\nclick x'}));
  assert.throws(()=>run('sky300_palette',{colors:'#FF00112'}));
});
void test('reject unknown operations, malformed input and file or network parameters',()=>{
  for (const [name,args] of /** @type {[string, object][]} */ ([
    ['call',{url:'https://example.org'}], ['icon',{set:'__proto__',key:'heart'}],
    ['books',{query:'  '}],['support',{feature:'constructor'}],['gradient',{number:0}],
    ['2fa',{domain:'user@example.org'}],['find',{query:'logo',mode:'unsafe'}],
    ['ignore',{template:'node',path:'/tmp'}],['find',{query:'book',offset:-1}],
  ])) assert.throws(()=>run('sky300_'+name,args));
});

void test('a row with any unconfirmed or refused judgement is never offered as an operation, even if tools are written in', () => {
  const blocked = catalog.filter(row => row.excluded || [row.api, row.commercial, row.automation].includes('未確認')
    || row.api === '公開提供なし' || ['契約・許可を確認', '対象用途不可'].includes(row.commercial) || ['制限あり', '禁止・非対応'].includes(row.automation));
  assert.ok(blocked.length > 150);
  for (const row of blocked) {
    assert.deepEqual(row.tools, []);
    assert.equal(run('sky300_find', { query: String(row.id) }).total, 0);
    assert.equal(run('sky300_find', { query: String(row.id), mode: 'review' }).candidates[0]?.local, undefined);
  }
  const good = catalog[31];
  assert.equal(callable(good), true);
  for (const change of [{ api: '未確認' }, { commercial: '未確認' }, { automation: '未確認' }, { api: '公開提供なし' },
    { commercial: '対象用途不可' }, { automation: '禁止・非対応' }, { excluded: true }, { sources: [] }, { tools: [] }]) {
    const row = { ...good, ...change };
    assert.equal(callable(row), false, JSON.stringify(change));
    assert.equal(withExample(row).local, undefined);
    assert.equal(matchLedger([row], { query: 'アイコン' }).length, 0);
  }
});

void test('the cloud ledger is read-only, bounded and hides the excluded rows', () => {
  const ask = value => searchSky300(new URLSearchParams(value));
  assert.deepEqual(ask({ q: '32' }).candidates.map(r => r.id), [32]);
  assert.equal(ask({ q: '32' }).candidates[0].local, undefined);
  const first = ask({ q: 'アイコン' }), second = ask({ q: 'アイコン', offset: String(first.next) });
  assert.equal(first.candidates.length, 3);
  assert.ok(second.candidates.every(r => !first.candidates.some(f => f.id === r.id)));
  for (const id of ['102', '149']) assert.equal(ask({ q: id }).total, 0);
  for (const bad of [{}, { q: '  ' }, { q: 'a'.repeat(101) }, { q: 'a', mode: 'run' }, { q: 'a', offset: '-1' }, { q: 'a', offset: '1.5' }, { q: 'a', offset: 'x' }])
    assert.throws(() => ask(bad), LedgerQueryError);
});

void test('Eve receives the ledger only when the person names Sky300, within the conversation limit', () => {
  const user = content => [{ role: 'user', content }];
  const plain = user('アイコンを選ぶ Agent を作りたい');
  assert.equal(withSky300Ledger(plain), plain);
  const named = withSky300Ledger(user('Ｓｋｙ３００ で 47番とアイコンを比べたい'));
  const rows = JSON.parse(named[0].content.slice(named[0].content.indexOf('[{')));
  assert.equal(rows[0].id, 47);
  assert.ok(rows.length <= 3 && rows.slice(1).every(r => r.purpose.includes('アイコン')));
  assert.ok(named[0].content.startsWith('Ｓｋｙ３００ で 47番'));
  assert.ok(!withSky300Ledger(user('Sky300 の 102番'))[0].content.includes('pdfdrive'));
  const wrongNumber = user('Sky300 の 1032番');
  assert.equal(withSky300Ledger(wrongNumber), wrongNumber);
  const pasted = user('Sky300調査台帳の抜粋です。[]');
  assert.equal(withSky300Ledger(pasted), pasted);
  const long = user('Sky300 アイコン' + 'x'.repeat(5980));
  assert.equal(withSky300Ledger(long), long);
  const tight = withSky300Ledger(user('Sky300 アイコン' + 'x'.repeat(4900)));
  assert.ok(validEveMessages(tight));
});

void test('all 300 rows carry three known judgements and their own check date, and the cloud shows them unchanged', () => {
  const known = {
    api: ['あり', 'SDK・CLI等', '公開ソース・データ', '公開提供なし', '未確認'],
    commercial: ['対象範囲で可', '条件付き', '契約・許可を確認', '対象用途不可', '未確認'],
    automation: ['指定API内', '自前環境のみ', '制限あり', '禁止・非対応', '未確認'],
  };
  assert.equal(catalog.length, 300);
  for (const row of catalog) {
    for (const [field, values] of Object.entries(known)) assert.ok(values.includes(row[field]), `${row.id} ${field}`);
    assert.match(row.checked, /^\d{4}-\d{2}-\d{2}$/);
    assert.equal(new Date(row.checked + 'T00:00:00Z').toISOString().slice(0, 10), row.checked, String(row.id));
    const { candidates } = searchSky300(new URLSearchParams({ q: String(row.id) }));
    assert.deepEqual(candidates, row.excluded ? [] : [row]);
  }
});

void test('every operation except the search belongs only to rows whose three judgements allow it', () => {
  for (const { name } of tools.filter(tool => tool.name !== 'sky300_find')) {
    const rows = catalog.filter(row => row.tools.includes(name));
    assert.ok(rows.length > 0, name);
    assert.ok(rows.every(callable), name);
  }
});

void test('one failed call or broken line does not stop the calls after it', () => {
  const call = (id, name, args) => JSON.stringify({ jsonrpc: '2.0', id, method: 'tools/call', params: { name, arguments: args } });
  const input = [call(1, 'sky300_icon', { set: 'unknown', key: 'heart' }), '{broken', 'x'.repeat(9000),
    call(2, 'sky300_missing', {}), call(3, 'sky300_icon', { set: 'lucide', key: 'heart' })].join('\n') + '\n';
  const child = spawnSync(process.execPath, [fileURLToPath(new URL('../toolkits/sky-mcp-connector/sky300/server.mjs', import.meta.url))],
    { input, encoding: 'utf8', timeout: 20_000 });
  assert.equal(child.status, 0);
  const replies = child.stdout.trim().split('\n').map(line => JSON.parse(line));
  assert.deepEqual(replies.map(r => r.error?.code ?? r.result.isError), [true, -32700, -32700, true, false]);
  assert.match(replies[4].result.structuredContent.svg, /^<svg/);
});

void test('the cloud route answers only signed-in people, rejects bad input and never calls out', async t => {
  const stub = source => 'data:text/javascript;base64,' + Buffer.from(source).toString('base64');
  const modules = {
    '@/lib/fund-store': stub(`export const requestUser = async request => {
      const user = request.headers.get('x-test-user');
      if (user === 'broken') throw new Error('private detail');
      if (!user) throw new Error('UNAUTHORIZED');
      return user; };`),
    '@/lib/operations-api': stub('export const json = (value, status = 200) => Response.json(value, { status });'),
    '@/lib/sky300-ledger': new URL('../lib/sky300-ledger.ts', import.meta.url).href,
  };
  let source = stripTypeScriptTypes(readFileSync(new URL('../app/api/sky/sky300/route.ts', import.meta.url), 'utf8'));
  for (const [name, url] of Object.entries(modules)) source = source.replace(`'${name}'`, `'${url}'`);
  const route = await import(stub(source));
  assert.deepEqual(Object.keys(route), ['GET']);
  const fetchMock = t.mock.method(globalThis, 'fetch', () => { throw new Error('network'); });
  const get = (query, user) => route.GET(new Request('https://noah.test/api/sky/sky300' + query, { headers: user ? { 'x-test-user': user } : {} }));
  assert.equal((await get('?q=32')).status, 401);
  assert.equal((await get('', 'a')).status, 400);
  assert.equal((await get('?q=' + 'x'.repeat(5000), 'a')).status, 400);
  const broken = await get('?q=32', 'broken');
  assert.equal(broken.status, 503);
  assert.doesNotMatch(await broken.text(), /private detail/);
  const ok = await get('?q=32', 'a');
  assert.equal(ok.status, 200);
  const data = await ok.json();
  assert.equal(data.candidates[0].id, 32);
  assert.equal(data.executionStarted, false);
  assert.equal(fetchMock.mock.callCount(), 0);
});
