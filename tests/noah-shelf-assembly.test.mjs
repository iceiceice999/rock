// Eve の組み方（task 126 の 3.1。lib/noah-shelf-assembly.ts）と、組んだ下書き（data/noah-shelf-eve-packages.json）の試験。
// task 126 の 4 章の試験: 枠が埋まらない型はパッケージにならない・札がつながる。あわせて、当てる順・今動かせる物だけ・入力の決まり・同じ入力なら同じ結果・下書きだけ。
// 道具が今も動くか（相手のサーバー）は、ここでは確かめない。本番で運営が動かして「確かめた」を押す時に確かめる（docs/noah/spec-110-shelf.md の 4 章・19 章）。
import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import {
  NOAH_ASSEMBLY_ALTERNATES, NOAH_PACKAGE_TYPES, assembleNoahPackages, noahAssemblyTools, noahFieldKind, noahPackageType, noahPackageTypeProblem,
  noahRankSlotTools, noahToolFitsSlot, noahToolWords,
} from '../lib/noah-shelf-assembly.ts';
import { NOAH_CAPABILITIES, noahAgentsFor, noahCapabilityHits } from '../lib/noah-business.ts';
import { NOAH_PROMISE_BLOCKLIST, NOAH_SHELVES, noahPackageChainProblem, noahPackageListing, parseNoahPackage } from '../lib/noah-shelf.ts';

const H = 'a'.repeat(64);
/** 道具 1 つ（既定は、本番の一覧に載っていて、人が動かして成果が返った物）。 */
const tool = (familyId, name, extra = {}) => ({
  familyId, tool: name, description: '', agent: '', listed: true, level: 2, people: 0, oneTap: false, required: [], ...extra,
});
const query = [{ field: 'query', type: 'string' }];
const url = [{ field: 'url', type: 'string' }];
/** 9 つの型を全部埋める、最小の道具の組。 */
function fullSet() {
  return [
    tool('mcp-registry:t.web/search', 'search_web_pages', { description: 'Search the live web with a search engine.', required: query }),
    tool('mcp-registry:t.audit/ai', 'check_ai_readiness', { description: 'AI readiness check: robots.txt and llms.txt for AI search.', required: [{ field: 'domain', type: 'string' }] }),
    tool('mcp-registry:t.mail/dns', 'checkDomain', { description: 'SPF, DKIM and DMARC results for a domain.', required: [{ field: 'domain', type: 'string' }] }),
    tool('mcp-registry:t.read/md', 'convert_url', { description: 'Fetch any URL and convert the web page to Markdown.', required: url }),
    tool('mcp-registry:t.math/tools', 'generate_exercises', { description: 'Verified math exercises for tutors.', required: [] }),
    tool('mcp-registry:t.math/tools', 'explain_principle', { description: 'Explain why a math principle holds, with a proof figure.', required: [{ field: 'principle', type: 'string' }] }),
    tool('mcp-registry:t.care/mcp', 'search_facilities', { description: '保育施設を名前で探します。', required: query }),
    tool('mcp-registry:t.care/mcp', 'get_facility', { description: '施設を 1 つ取ります。', agent: '日本の保育施設のデータ', required: [{ field: 'facility_id', type: 'string' }] }),
    tool('mcp-registry:t.welfare/dic', 'search_articles', { description: '障害福祉の記事を検索します。', required: query }),
    tool('mcp-registry:t.welfare/dic', 'get_article', { description: '記事の全文を取ります。', agent: '障害福祉の参考', required: [{ field: 'slug', type: 'string' }] }),
    tool('mcp-registry:t.pay/calc', 'calc_take_home_pay', { description: '会社員の手取りを計算します。', required: [] }),
  ];
}

void test('仕事の型は、どれも規則に合い、棚 3 段に 3 つ以上、2 工程以上の型が 3 つ以上ある', () => {
  assert.equal(new Set(NOAH_PACKAGE_TYPES.map((type) => type.id)).size, NOAH_PACKAGE_TYPES.length, 'ID が重ならない');
  for (const type of NOAH_PACKAGE_TYPES) {
    assert.equal(noahPackageTypeProblem(type), null, type.id);
    assert.match(type.id, /^pkg:eve-[a-z0-9-]+$/u, type.id);
    assert.notEqual(type.topic, 'health', `${type.id}: 健康の助言は入れない`);
    for (const word of NOAH_PROMISE_BLOCKLIST) assert.ok(![type.title, type.promise, type.give, type.get].some((line) => line.includes(word)), `${type.id}: ${word}`);
    for (const slot of type.slots) assert.ok(NOAH_CAPABILITIES[slot.capability]?.keywords.length > 0, `${type.id}: ${slot.capability}`);
    assert.equal(noahPackageType(type.id), type);
  }
  for (const shelf of NOAH_SHELVES) {
    const mine = NOAH_PACKAGE_TYPES.filter((type) => type.shelf === shelf.id);
    assert.ok(mine.length >= 3, `${shelf.name}に 3 つ以上`);
    assert.equal(new Set(mine.map((type) => type.position)).size, mine.length, `${shelf.name}の並びが重ならない`);
  }
  assert.ok(NOAH_PACKAGE_TYPES.filter((type) => type.slots.length >= 2).length >= 3, '2 工程以上の型が 3 つ以上');
  assert.equal(noahPackageType('pkg:keihi-kamoku'), null);
});

void test('型の誤り: 2 つ目の枠が本人から受け取る・使えない入力・札がつながらない型は、理由が返る', () => {
  const base = NOAH_PACKAGE_TYPES.find((type) => type.slots.length === 2);
  assert.match(noahPackageTypeProblem({ ...base, slots: [base.slots[0], { ...base.slots[1], from: 'person' }] }), /前の工程/u);
  assert.match(noahPackageTypeProblem({ ...base, slots: [{ ...base.slots[0], input: 'key' }, base.slots[1]] }), /使えません/u);
  assert.match(noahPackageTypeProblem({ ...base, slots: [base.slots[0], { ...base.slots[1], consumes: ['csv'] }] }), /持っていません/u);
  assert.match(noahPackageTypeProblem({ ...base, title: '稼げる仕事' }), /稼げ/u);
  assert.match(noahPackageTypeProblem({ ...base, slots: [] }), /枠/u);
});

void test('枠が 1 つでも埋まらない型は、パッケージにしない（どの枠かと理由を返す）', () => {
  const tools = fullSet().filter((item) => item.tool !== 'get_facility' && item.tool !== 'convert_url');
  const { assembled, skipped } = assembleNoahPackages(tools);
  const made = new Set(assembled.map((item) => item.typeId));
  assert.ok(!made.has('pkg:eve-hoikuen-kuwashiku'), '読む枠が埋まらない');
  assert.ok(!made.has('pkg:eve-shirabe-gakushu'), '読む枠が埋まらない');
  assert.deepEqual(skipped.find((item) => item.typeId === 'pkg:eve-hoikuen-kuwashiku'), { typeId: 'pkg:eve-hoikuen-kuwashiku', slot: 1, reason: 'no_candidate', detail: '「読む」に当てられる道具がありません。' });
  assert.equal(skipped.find((item) => item.typeId === 'pkg:eve-shirabe-gakushu')?.slot, 1);
  // 埋まる型は、そのまま組める。
  assert.ok(made.has('pkg:eve-fukushi-seido') && made.has('pkg:eve-tedori-keisan'));
  // 道具が無ければ、1 枚も組まない。
  const empty = assembleNoahPackages([]);
  assert.deepEqual(empty.assembled, []);
  assert.equal(empty.skipped.length, NOAH_PACKAGE_TYPES.length);
  assert.ok(empty.skipped.every((item) => item.reason === 'no_candidate' && item.slot === 0));
});

void test('組んだパッケージは、札がつながり（noahPackageChainProblem が null）、規則を通る下書きで、確かめるまで棚に載らない', () => {
  const { assembled, skipped } = assembleNoahPackages(fullSet());
  assert.deepEqual(skipped, []);
  assert.equal(assembled.length, NOAH_PACKAGE_TYPES.length);
  for (const { package: pkg, picks, alternates, typeId } of assembled) {
    assert.equal(pkg.id, typeId);
    assert.equal(noahPackageChainProblem(pkg.have, pkg.want, pkg.steps), null, pkg.id);
    assert.deepEqual(parseNoahPackage(pkg), pkg, pkg.id);
    assert.equal(pkg.status, 'draft');
    assert.equal(pkg.revision, 1);
    assert.equal(pkg.verified, undefined, 'Eve は自分が組んだ物を確かめた事にしない');
    assert.equal(picks.length, pkg.steps.length);
    assert.equal(alternates.length, pkg.steps.length);
    // 同じ道具を 1 つのパッケージで 2 回使わない。
    assert.equal(new Set(pkg.steps.map((step) => `${step.ref.familyId} ${step.ref.tool}`)).size, pkg.steps.length, pkg.id);
    const facts = pkg.steps.map(() => ({ kind: 'family', listed: true, level: 2, formTool: true, toolSha256: H }));
    assert.equal(noahPackageListing(pkg, facts, { chains: true, home: false }).reason, 'draft', pkg.id);
    // 運営が確かめた後: 複数工程は、つなぐ切り替え（NOAH_SHELF_CHAINS）が開いている時だけ載る。
    const verified = parseNoahPackage({ ...pkg, status: 'verified', verified: { at: 1, runs: 1, fingerprints: facts.map(() => H) }, revision: 2 });
    assert.equal(noahPackageListing(verified, facts, { chains: true, home: false }).listed, true, pkg.id);
    assert.equal(noahPackageListing(verified, facts, { chains: false, home: false }).listed, pkg.steps.length === 1, pkg.id);
  }
});

void test('札がつながる: 運営が確かめた札が枠の札と違う道具は飛ばし、次の道具を当てる。どれもつながらなければ、型を組まない', () => {
  const type = noahPackageType('pkg:eve-shirabe-gakushu');
  const reader = (name, labels, extra = {}) => tool(`mcp-registry:t.${name}/md`, 'convert_url', { description: 'Convert any URL web page to Markdown.', required: url, labels, ...extra });
  const tools = [
    tool('mcp-registry:t.web/search', 'search_web_pages', { description: 'Search the live web.', required: query }),
    // 語が多く当たる道具でも、確かめた札が違えば使わない。
    reader('a', { consumes: ['cited-report'], produces: 'summary' }, { description: 'Convert any URL web page to Markdown; url to markdown and html to markdown.' }),
    reader('b', { consumes: ['cited-report'], produces: 'cited-text' }),
    reader('c', null),
  ];
  const { assembled } = assembleNoahPackages(tools, [type]);
  assert.equal(assembled[0].package.steps[1].ref.familyId, 'mcp-registry:t.b/md');
  assert.deepEqual(assembled[0].alternates[1].map((item) => item.familyId), ['mcp-registry:t.c/md']);
  const none = assembleNoahPackages([tools[0], reader('a', { consumes: ['topic'], produces: 'cited-text' })], [type]);
  assert.deepEqual(none.assembled, []);
  assert.equal(none.skipped[0].reason, 'chain');
  assert.equal(none.skipped[0].slot, 1);
});

void test('当てる順: ① 道具の説明に当たった語の数 → Agent の説明 ② 成果が返った人数 ③ 押すだけ ④ 系列の ID・道具の名前', () => {
  const slot = noahPackageType('pkg:eve-jisha-ai-shindan').slots[0];
  const audit = (familyId, extra) => tool(familyId, 'scan', { required: url, ...extra });
  const tools = [
    audit('mcp-registry:z.one/a', { description: 'AI readiness for AI search', people: 0 }),
    audit('mcp-registry:y.two/a', { description: 'AI readiness', agent: 'AEO and GEO', people: 9 }),
    audit('mcp-registry:x.three/a', { description: 'AI readiness', agent: 'AEO and GEO', people: 9, oneTap: true }),
    audit('mcp-registry:w.four/a', { description: 'AI readiness', agent: 'AEO and GEO', people: 3, oneTap: true }),
    audit('mcp-registry:b.five/a', { description: 'AI readiness', agent: 'AEO' }),
    audit('mcp-registry:a.six/a', { description: 'AI readiness', agent: 'AEO' }),
    audit('mcp-registry:c.none/a', { description: 'weather', agent: 'forecast' }),
  ];
  assert.deepEqual(noahRankSlotTools(tools, slot).map((item) => item.familyId), [
    'mcp-registry:z.one/a',   // 道具の説明に 2 語
    'mcp-registry:x.three/a', // 1 語 + Agent に 2 語・9 人・押すだけ
    'mcp-registry:y.two/a',   // 1 語 + 2 語・9 人
    'mcp-registry:w.four/a',  // 1 語 + 2 語・3 人
    'mcp-registry:a.six/a',   // 1 語 + 1 語。同じなら系列の ID の順
    'mcp-registry:b.five/a',
  ]);
  const pick = assembleNoahPackages(tools, [noahPackageType('pkg:eve-jisha-ai-shindan')]).assembled[0];
  assert.equal(pick.picks[0].familyId, 'mcp-registry:z.one/a');
  assert.equal(pick.alternates[0].length, NOAH_ASSEMBLY_ALTERNATES);
});

void test('今動かせる物だけ: 一覧に無い・握手が通っていない・相手に何かを起こす・呼ぶたびにお金が要る道具は当てない', () => {
  const type = noahPackageType('pkg:eve-mail-settei');
  const mail = (familyId, extra) => tool(familyId, 'check_domain', { description: 'SPF DKIM DMARC check', required: [{ field: 'domain', type: 'string' }], ...extra });
  const cases = [
    mail('mcp-registry:a.unlisted/m', { listed: false, people: 99 }),
    mail('mcp-registry:b.nohandshake/m', { level: 0, people: 99 }),
    mail('mcp-registry:c.paid/m', { description: 'SPF DKIM DMARC check ($1 per domain, from the balance)', people: 99 }),
    mail('mcp-registry:d.paidagent/m', { agent: '前払いの残高で使います', people: 99 }),
    tool('mcp-registry:e.writes/m', 'send_dmarc_report', { description: 'SPF DKIM DMARC', required: [{ field: 'domain', type: 'string' }], people: 99 }),
    tool('mcp-registry:f.writes/m', 'configureDomain', { description: 'SPF DKIM DMARC', required: [{ field: 'domain', type: 'string' }], people: 99 }),
  ];
  assert.deepEqual(assembleNoahPackages(cases, [type]).assembled, []);
  const ok = mail('mcp-registry:g.ok/m', { level: 1 });
  assert.equal(assembleNoahPackages([...cases, ok], [type]).assembled[0].package.steps[0].ref.familyId, 'mcp-registry:g.ok/m');
});

void test('入力の決まり: 項目の名前の種類と、必須の数で、枠の入力に合う道具だけを当てる', () => {
  assert.deepEqual(['url', 'website', 'domain', 'dominio', 'facility_id', 'recordId', 'slug', 'id', 'query', 'q', 'name', 'text', 'texto', 'markdown', 'principle'].map(noahFieldKind),
    ['url', 'url', 'domain', 'domain', 'key', 'key', 'key', 'key', 'query', 'query', 'query', 'text', 'text', 'text', null]);
  const person = (input) => ({ from: 'person', input }), previous = (input) => ({ from: 'previous', input });
  const fits = (required, slot) => noahToolFitsSlot({ required }, slot);
  // 本人の入力欄: 必須は 3 つまで、ID は求めない。
  assert.equal(fits([], person('form')), true);
  assert.equal(fits([{ field: 'principle', type: 'string' }, { field: 'level', type: 'integer' }], person('form')), true);
  assert.equal(fits([{ field: 'facility_id', type: 'string' }], person('form')), false);
  assert.equal(fits([{ field: 'a', type: 'string' }, { field: 'b', type: 'string' }, { field: 'c', type: 'string' }, { field: 'd', type: 'string' }], person('form')), false);
  assert.equal(fits([{ field: 'filters', type: 'object' }], person('form')), false);
  assert.equal(fits([{ field: 'image', type: null }], person('form')), false);
  // 本人の調べる語・URL。
  assert.equal(fits(query, person('query')), true);
  assert.equal(fits([{ field: 'url', type: 'string' }], person('query')), false);
  assert.equal(fits([{ field: 'domain', type: 'string' }], person('url')), true);
  assert.equal(fits([...query, { field: 'site', type: 'string' }], person('query')), false);
  // 前の工程から: URL・同じ名前の値・文。
  assert.equal(fits(url, previous('url')), true);
  assert.equal(fits([{ field: 'facility_id', type: 'string' }], previous('key')), true);
  assert.equal(fits([{ field: 'business_id', type: 'integer' }], previous('key')), true);
  assert.equal(fits([{ field: 'facility_id', type: 'string' }], person('key')), false);
  assert.equal(fits([{ field: 'texto', type: 'string' }], previous('text')), true);
  assert.equal(fits([{ field: 'count', type: 'integer' }], previous('text')), false);
  assert.equal(noahToolWords('calc_take_home_pay'), 'calc take home pay');
  assert.equal(noahToolWords('checkDomain'), 'check Domain');
});

void test('同じ入力なら、並べ替えても同じ結果（乱数・学習なし）', () => {
  const tools = [...fullSet(), tool('mcp-registry:t.read2/md', 'fetch_page', { description: 'Read a public web page as Markdown.', required: url })];
  const first = assembleNoahPackages(tools);
  const reversed = assembleNoahPackages([...tools].reverse());
  const rotated = assembleNoahPackages([...tools.slice(5), ...tools.slice(0, 5)]);
  assert.deepEqual(reversed, first);
  assert.deepEqual(rotated, first);
});

void test('能力の語の数（noahCapabilityHits）は、今の当て方（noahAgentsFor）と同じ語で数える', () => {
  const agents = [
    { id: 'a', name: 'Happy app maker', summary: 'builds things' },
    { id: 'b', name: 'Live web index', summary: 'search engine for agents' },
    { id: 'c', name: 'ウェブ検索', summary: '' },
  ];
  assert.deepEqual(noahAgentsFor('research.web', agents).map((agent) => agent.id), ['b', 'c']);
  assert.equal(noahCapabilityHits('research.web', 'Live web index; search engine for agents'), 3);
  assert.equal(noahCapabilityHits('research.web', 'websearch'), 0, '英数字の語は前後が英数字でない所だけ');
  assert.equal(noahCapabilityHits('optimize.rules', 'anything'), 0);
});

void test('本番の一覧と同梱の写しから当てる対象を作る: 写しが無い・道具の数が合わない系列は入れない', () => {
  const listing = [
    { id: 'mcp-registry:a/x', name: 'A', summary: 'Alpha', summaryJa: 'アルファ', section: 'ran', users: 2, oneTap: true, tools: 2 },
    { id: 'mcp-registry:b/x', name: 'B', section: 'new', users: 0, oneTap: false, tools: 1 },
    { id: 'mcp-registry:c/x', name: 'C', section: 'ran', users: 1, oneTap: false, tools: 3 },
    { id: 'mcp-registry:d/x', name: 'D', section: 'ran', users: 1, oneTap: false, tools: 1 },
  ];
  const input = (field, required) => ({ field, type: 'string', required });
  const catalog = {
    'mcp-registry:a/x': [
      { toolsSha256: H, tools: [{ name: 'one', summary: 'First.', inputs: [input('query', true), input('lang', false)] }, { name: 'two', summary: 'Second.', inputs: [] }] },
      { toolsSha256: 'b'.repeat(64), tools: [{ name: 'old', summary: 'Old.', inputs: [] }] },
    ],
    'mcp-registry:b/x': { toolsSha256: H, tools: [{ name: 'only', inputs: [input('url', true)] }] },
    'mcp-registry:c/x': [{ toolsSha256: H, tools: [{ name: 'x', inputs: [] }] }],
  };
  const ja = { 'mcp-registry:a/x': { one: [{ summary: 'Older.', ja: '古い訳' }, { summary: 'First.', ja: '一つ目' }] } };
  const { tools, families } = noahAssemblyTools(listing, catalog, ja);
  assert.deepEqual(families, { listed: 4, withTools: 2, missing: 1, changed: 1 });
  assert.deepEqual(tools.map((item) => `${item.familyId} ${item.tool}`), ['mcp-registry:a/x one', 'mcp-registry:a/x two', 'mcp-registry:b/x only']);
  assert.deepEqual(tools[0], {
    familyId: 'mcp-registry:a/x', tool: 'one', description: 'First. 一つ目', agent: 'A Alpha アルファ', listed: true, level: 2, people: 2, oneTap: true,
    required: [{ field: 'query', type: 'string' }],
  });
  assert.equal(tools[2].level, 1, '握手までの系列は level 1');
  assert.equal(tools[2].description, '');
});

void test('組んだ下書き（data/noah-shelf-eve-packages.json）は、規則を通る下書きで、型と同じ工程と札を持ち、運営の画面へ貼れる', () => {
  const text = readFileSync(new URL('../data/noah-shelf-eve-packages.json', import.meta.url), 'utf8');
  const packages = JSON.parse(text);
  assert.ok(text.length <= 16_000, `${text.length} 文字（カードを置く欄は 16,000 文字まで）`);
  for (const pkg of packages) {
    assert.deepEqual(parseNoahPackage(pkg), pkg, pkg.id);
    assert.equal(pkg.status, 'draft', pkg.id);
    assert.equal(pkg.verified, undefined, pkg.id);
    const type = noahPackageType(pkg.id);
    assert.ok(type, pkg.id);
    assert.deepEqual([pkg.shelf, pkg.topic, pkg.position, pkg.title, pkg.promise, pkg.give, pkg.get], [type.shelf, type.topic, type.position, type.title, type.promise, type.give, type.get], pkg.id);
    assert.deepEqual(pkg.steps.map(({ consumes, produces, ownerMinutes }) => ({ consumes, produces, ownerMinutes })),
      type.slots.map(({ consumes, produces, ownerMinutes }) => ({ consumes: [...consumes], produces, ownerMinutes })), pkg.id);
    for (const step of pkg.steps) {
      assert.equal(step.ref.kind, 'family', pkg.id);
      assert.match(step.ref.familyId, /^mcp-registry:[a-z0-9.-]+\/[A-Za-z0-9._-]+$/u, pkg.id);
    }
  }
  for (const shelf of NOAH_SHELVES) assert.ok(packages.filter((pkg) => pkg.shelf === shelf.id).length >= 3, `${shelf.name}に 3 枚以上`);
  assert.ok(packages.filter((pkg) => pkg.steps.length >= 2).length >= 3, '2 工程以上が 3 枚以上');
});
