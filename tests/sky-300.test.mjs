import test from 'node:test';
import assert from 'node:assert/strict';
import { catalog, tools, run } from '../toolkits/sky-mcp-connector/sky300/tools.mjs';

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
