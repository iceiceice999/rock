// リポジトリの地図（scripts/map.mjs）の、分類・行範囲・検索から外す一覧の作り方を確かめる。
// 設計: docs/structure/09-repo-layout.md。定義は data/repo-areas.json。
import assert from 'node:assert/strict';
import { existsSync } from 'node:fs';
import { resolve } from 'node:path';
import test from 'node:test';
import {
  checkDefinition,
  classify,
  compileDefinition,
  globToRegExp,
  layerOf,
  loadDefinition,
  outlineOf,
  renderAgentsTable,
  renderIgnore,
  renderWhere,
  root,
  summarize,
  trackedFiles,
} from '../scripts/map.mjs';

const sample = compileDefinition({
  schema: 'rock-repo-areas/1',
  skip: [
    {
      id: 'history',
      name: '歴史',
      search: false,
      paths: ['archive/**', 'CHANGELOG.md'],
    },
    {
      id: 'big-data',
      name: '大きいデータ',
      search: false,
      paths: ['**/package-lock.json'],
    },
    {
      id: 'out-of-scope',
      name: '触らない',
      search: true,
      paths: ['app/princeton/**'],
    },
  ],
  areas: [
    {
      id: 'esim',
      name: 'eSIM',
      summary: 'eSIM',
      design: [],
      paths: ['lib/esim-*'],
    },
    {
      id: 'noah',
      name: 'Noah',
      summary: 'Noah',
      design: [],
      paths: [
        'lib/noah-*',
        'app/(noah-embed)/**',
        'app/api/noah/**',
        'docs/noah/**',
        'codex/tasks/*noah*',
      ],
      strip: ['agent'],
      topics: [
        { id: 'teikibin', name: '定期便', words: ['teikibin'] },
        { id: 'repair', name: '機器を直す', words: ['device-repair'] },
        { id: 'device', name: '端末', words: ['device', 'mac'] },
        { id: 'compute', name: 'みんなの計算', words: ['compute', 'shared'] },
        { id: 'ui', name: '画面の殻', words: ['app'] },
      ],
    },
    {
      id: 'rest',
      name: '残り',
      summary: '残り',
      design: [],
      paths: ['lib/**'],
    },
  ],
});

void test('glob は * を 1 段、** を何段でも、かっこをそのままの文字として当てる', () => {
  assert.ok(globToRegExp('lib/noah-*').test('lib/noah-teikibin.ts'));
  assert.ok(!globToRegExp('lib/noah-*').test('lib/sub/noah-teikibin.ts'));
  assert.ok(
    globToRegExp('app/(noah-embed)/**').test('app/(noah-embed)/noah/page.tsx'),
  );
  assert.ok(globToRegExp('**/package-lock.json').test('package-lock.json'));
  assert.ok(
    globToRegExp('**/package-lock.json').test(
      'sites/avocado-mini/package-lock.json',
    ),
  );
  assert.ok(!globToRegExp('docs/*.md').test('docs/noah/README.md'));
});

void test('開かない物を先に当て、役割は上から順に最初に当たった所にする', () => {
  assert.deepEqual(classify('archive/old/lib/noah-x.ts', sample), {
    type: 'skip',
    id: 'history',
  });
  assert.deepEqual(classify('lib/esim-plan.ts', sample), {
    type: 'area',
    id: 'esim',
    topic: null,
  });
  assert.equal(classify('lib/noah-teikibin-store.ts', sample).id, 'noah');
  assert.equal(classify('lib/wallet.ts', sample).id, 'rest');
  assert.deepEqual(classify('README.md', sample), { type: 'none' });
});

void test('話題は、置き場所と役割の名前を飛ばして、左から最初に当たった語で決める', () => {
  const topic = (path) => classify(path, sample).topic;
  assert.equal(topic('lib/noah-teikibin-store.ts'), 'teikibin');
  assert.equal(topic('app/api/noah/teikibin/route.ts'), 'teikibin');
  assert.equal(topic('docs/noah/spec-124-teikibin-ledger.md'), 'teikibin');
  assert.equal(topic('codex/tasks/124-noah-teikibin-ledger.md'), 'teikibin');
  // agent は飛ばす語なので、次の語で決まる。
  assert.equal(topic('lib/noah-agent-compute-view.ts'), 'compute');
  // 左にある語が勝つ。
  assert.equal(topic('lib/noah-shared-compute-teikibin.ts'), 'compute');
  // 2 語の組は 1 語より先に見る。
  assert.equal(topic('docs/noah/device-repair-tools.md'), 'repair');
  assert.equal(topic('lib/noah-device-pairing.ts'), 'device');
  // 先頭の app は置き場所の名前。役割の名前の後ろの app は話題の語。
  assert.equal(topic('lib/noah-app-manifest.ts'), 'ui');
  assert.equal(topic('app/api/noah/unknown/route.ts'), 'other');
  assert.equal(topic('lib/noah-unknown-thing.ts'), 'other');
});

void test('層は置き場所と拡張子で決める', () => {
  assert.equal(layerOf('docs/noah/spec-124-teikibin-ledger.md'), 'design');
  assert.equal(layerOf('codex/tasks/124-noah-teikibin-ledger.md'), 'task');
  assert.equal(layerOf('app/noah/teikibin/page.tsx'), 'page');
  assert.equal(layerOf('app/api/noah/teikibin/route.ts'), 'api');
  assert.equal(layerOf('components/noah-teikibin.tsx'), 'component');
  assert.equal(layerOf('lib/noah-teikibin.ts'), 'lib');
  assert.equal(layerOf('tests/noah-teikibin.test.mjs'), 'test');
  assert.equal(
    layerOf('docs/design-validation/noah/noah-loop.test.mjs'),
    'test',
  );
  assert.equal(layerOf('scripts/noah-prod-check.mjs'), 'script');
  assert.equal(layerOf('data/noah-part-cards.json'), 'data');
  assert.equal(layerOf('public/noah/cover.png'), 'asset');
});

void test('文書の行範囲は、同じ深さ以上の次の見出しの前までで、コードの囲みの中の # は数えない', () => {
  const text = [
    '# 題',
    '',
    '## 1. 表',
    '本文',
    '```',
    '# 見出しではない',
    '```',
    '### 1.1 細部',
    '本文',
    '## 2. 規則',
    '本文',
  ].join('\n');
  const { entries } = outlineOf('docs/x.md', text);
  assert.deepEqual(
    entries.map(({ line, end, title }) => [line, end, title]),
    [
      [1, 11, '題'],
      [3, 9, '1. 表'],
      [8, 9, '1.1 細部'],
      [10, 11, '2. 規則'],
    ],
  );
});

void test('コードの行範囲は、先頭の宣言ごとに出す', () => {
  const text = [
    'import x from "y";',
    'export function first() {',
    '  return 1;',
    '}',
    'export const second = 2;',
    'function helper() {}',
  ].join('\n');
  const { entries } = outlineOf('lib/x.ts', text);
  assert.deepEqual(
    entries.map(({ line, end }) => [line, end]),
    [
      [2, 4],
      [5, 5],
      [6, 6],
    ],
  );
});

void test('1 行の説明は、先頭のコメント、無ければ export の名前、試験は最初の試験の名前', () => {
  assert.equal(
    summarize('lib/a.ts', '/**\n * 定期便の台帳。\n */\nexport const a = 1;\n'),
    '定期便の台帳。',
  );
  assert.equal(
    summarize(
      'lib/b.ts',
      'import x from "y";\nexport function run() {}\nexport const size = 1;\n',
    ),
    'export: run, size',
  );
  assert.equal(
    summarize(
      'tests/c.test.mjs',
      "import test from 'node:test';\nvoid test('締めを計算する', () => {});\n",
    ),
    '試験: 締めを計算する',
  );
  assert.equal(
    summarize('docs/d.md', '\n# 定期便の台帳（task 124）\n本文\n'),
    '定期便の台帳（task 124）',
  );
});

void test('検索から外す一覧には search: false の物だけを書き、フォルダは末尾を / にする', () => {
  const ignore = renderIgnore(sample);
  assert.match(ignore, /^archive\/$/m);
  assert.match(ignore, /^CHANGELOG\.md$/m);
  assert.match(ignore, /^\*\*\/package-lock\.json$/m);
  assert.doesNotMatch(ignore, /princeton/);
});

void test('AGENTS.md に入れる表は、役割 1 つにつき 1 行', () => {
  const rows = renderAgentsTable(sample).split('\n');
  assert.equal(rows.length, 2 + sample.areas.length);
  assert.equal(rows[2], '| `esim` | eSIM |');
});

void test('場所探しは、話題の名前・語・別の呼び名と、パスの一部から答える', () => {
  const withAlias = compileDefinition({
    schema: 'rock-repo-areas/1',
    skip: [],
    areas: [
      {
        id: 'noah',
        name: 'Noah',
        summary: 'Noah',
        design: [],
        paths: ['lib/noah-*'],
        topics: [
          {
            id: 'akira',
            name: 'お金',
            words: ['akira'],
            also: ['決済'],
          },
        ],
      },
    ],
  });
  const files = ['lib/noah-akira.ts', 'lib/noah-akira-config.ts'];
  assert.match(renderWhere(withAlias, files, '決済'), /noah akira {2}お金/);
  assert.match(
    renderWhere(withAlias, files, 'config'),
    /lib\/noah-akira-config\.ts/,
  );
  assert.match(
    renderWhere(withAlias, files, 'lib/noah-akira.ts'),
    /noah \/ akira（中身）/,
  );
});

void test(
  '今の定義が、今のリポジトリで検査を通る',
  { skip: !existsSync(resolve(root, '.git')) },
  () => {
    const { problems } = checkDefinition(loadDefinition(), trackedFiles());
    assert.deepEqual(problems, []);
  },
);
