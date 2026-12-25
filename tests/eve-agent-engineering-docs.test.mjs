// エージェントエンジニアリングの文書が、受入の条件（R-eve-agent-engineering-01・03・05・06）を満たすかを確かめる。
import test from 'node:test';
import assert from 'node:assert/strict';
import { existsSync, readFileSync } from 'node:fs';

const root = new URL('../', import.meta.url);
const read = (path) => readFileSync(new URL(path, root), 'utf8');
const rules = read('docs/services/agent-engineering-rules.md');
const design = read('docs/services/eve-si-design.md');
const order = rules.slice(rules.indexOf('## 18. '), rules.indexOf('## 付録'));
const DEFINITION = 'あるAgentの出力を次のAgentの入力につなぎ、最後に「困りごとが消えた証拠」が出る流れを作る技術です。';

void test('Eve 言語の説明は、冒頭で「試作」と書き、設計書から 1 回で行ける（R-01）', () => {
  const intro = read('docs/services/eve-language.md').split('\n## ')[0];
  assert.match(intro, /試作/u);
  assert.match(intro, /<a id="eve-language-2"><\/a>/u);
  const status = design.slice(design.indexOf('### 実装の状態'));
  assert.match(status, /Eve 言語（2026-12-19 の試作/u);
  assert.ok(status.includes('](eve-language.md#eve-language-2)'));
  // README の定義の項目に Eve 言語の説明がある時は、「試作」と書く（リンクだけの行は見ない）。
  const readme = read('README.md'), start = readme.indexOf('<a name="agent-engineering"></a>');
  for (const line of readme.slice(start, readme.indexOf('\n## ', start)).split('\n').filter((l) => /Eve ?言語/u.test(l)))
    assert.match(line, /試作/u);
});

void test('作る順の 5 つに、調べた日・コード・試験の道筋があり、確かめるまで「未確認」と出る（R-03）', () => {
  assert.match(order, /調べた日は、全部の行が 2026-12-25/u);
  const rows = order.split('\n').filter((line) => /^\| [①②③④]/u.test(line));
  assert.deepEqual(rows.map((row) => row.split('|')[1].trim()), ['① 継続', '① 検収', '② 開発用 MCP', '③ 並列と追跡', '④ 記憶の再利用']);
  for (const row of rows) {
    const [, , code, tests] = row.split('|');
    for (const cell of [code, tests]) {
      const paths = [...cell.matchAll(/`((?:lib|scripts|tests|toolkits)\/[^`]+)`/gu)].map((m) => m[1]);
      assert.ok(paths.length > 0, row);
      for (const path of paths) assert.ok(existsSync(new URL(path, root)), path);
    }
  }
  const ticket = read('codex/tasks/317-noah-durable-work.md');
  const section = ticket.slice(ticket.indexOf('## 本番での確かめ'), ticket.indexOf('## 統合時の確認'));
  const results = section.split('\n').filter((line) => /^\| (?!確かめる事|---)/u.test(line)).map((line) => line.split('|')[4].trim());
  assert.equal(results.length, 3);
  // 結果は「未確認」か、日付のある記録。1 つでも未確認の間は、18 章にも「未確認」と出る。
  for (const result of results) assert.match(result, /^未確認$|\d{4}-\d{2}-\d{2}/u);
  if (results.includes('未確認')) assert.match(order, /\*\*本番の巡回と実機（iPhone）は、未確認。\*\*/u);
});

void test('並列・記憶に触る前に回すコマンドと、5 つの場面の試験が実際にあり、PR に結果を付ける決まりがある（R-06）', () => {
  assert.match(order, /並列・記憶に触る変更は、先に継続と検収の試験を回す/u);
  assert.match(order, /並列・記憶に触る PR は、全部、本文にこのコマンドの結果/u);
  const names = /tests\/\{([^}]+)\}\.test\.mjs/u.exec(order)[1].split(',');
  const sources = new Map(names.map((name) => [name, read(`tests/${name}.test.mjs`)]));
  const table = order.slice(order.indexOf('| 場面 |')).split('\n').filter((line) => line.startsWith('| ')).slice(2);
  assert.deepEqual(table.map((row) => row.split('|')[1].trim()),
    ['途中で止まる', '同じ仕事を 2 人が取りに来る', '返事が分からない', '合格の後に成果が変わる', '本人の返事を待つ']);
  for (const row of table) {
    let current, checked = 0;
    for (const [, name, title] of row.matchAll(/`([a-z-]+)`|「([^」]+(?:」と[^「]*[^「」]*)?)」/gu)) {
      if (name) { current = name; assert.ok(sources.has(name), name); checked++; }
      else assert.ok(sources.get(current).includes(title.replace(/…$/u, '')), `${current}: ${title}`);
    }
    assert.ok(checked > 0, row);
  }
});

void test('README の目次から定義の項目へ 1 回で行け、設計書と同じ定義・3 つの層・公式・他社との違い・詳しい文書への道がある（R-05）', () => {
  const readme = read('README.md');
  assert.ok(readme.includes('[エージェントエンジニアリング](#agent-engineering)'));
  const start = readme.indexOf('<a name="agent-engineering"></a>');
  const item = readme.slice(start, readme.indexOf('\n## ', start));
  for (const words of [DEFINITION, '3つの層', '**つなぐ**', '**作る**', '**決まり**', '**スキーム** ＝', '**Agent** ＝', '同じ言葉は他社も使いますが'])
    assert.ok(item.includes(words), words);
  for (const path of ['docs/services/eve-si-design.md', 'docs/services/agent-engineering-rules.md']) assert.ok(item.includes(`](${path}`), path);
  assert.ok(design.includes(DEFINITION));
});
