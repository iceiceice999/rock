import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { entryPoint, inventory, plan } from '../scripts/amc-owners.mjs';
import { loadDefinition, trackedFiles } from '../scripts/map.mjs';
import { launchArgs } from '../scripts/amc-agent.mjs';
import {
  autoEligible,
  findRepair,
  neverAuto,
  repairKindNames,
} from '../scripts/amc-repair.mjs';
import { safeChange } from '../scripts/amc-eve-patrol.mjs';

const files = trackedFiles();
const index = inventory(files);
const tasks = (...targets) => plan(index, targets).tasks;

await test('核融合エネルギー研究部門の文献評価を全社役割台帳どおりに分担する', () => {
  const company = JSON.parse(
    readFileSync(new URL('../data/company-role-map.json', import.meta.url), 'utf8'),
  );
  const departments = company.companyFunctions.filter(
    (row) => row.area === '核融合エネルギー研究部門',
  );
  assert.equal(departments.length, 1);
  const { charter, lead, reviewer, support, accountable } = departments[0];
  assert.equal(accountable, 'CEO');
  assert.equal(lead, 'DEV20');
  assert.equal(reviewer, 'DEV11');
  assert.deepEqual(
    tasks(charter).map((task) => [task.roleId, task.reviewerRoleId]),
    [[lead, reviewer]],
  );
  const catalog = JSON.parse(
    readFileSync(new URL('../data/amc/company-roles.json', import.meta.url), 'utf8'),
  );
  for (const id of support) assert.ok(catalog.roles.some((role) => role.id === id), id);
});

await test('Git の全パスを一度だけ数え、保全・対象外を除く全件に実在する担当と別の検収者を付ける', () => {
  assert.equal(files.length, index.paths.size);
  for (const row of index.paths.values()) {
    if (['preserve', 'excluded'].includes(row.mode)) {
      assert.equal(row.owner, undefined);
      continue;
    }
    assert.ok(row.owner && row.unit && row.checks.length, row.path);
    assert.notEqual(row.owner, row.reviewer, row.path);
    assert.ok(['DEV10', 'DEV11'].includes(row.reviewerRoleId), row.path);
  }
  assert.match(
    launchArgs({ goal: '担当の照合' }).join('\n'),
    /amc-owners\.mjs plan/,
  );
});

await test('ページと HTML を API、レイアウト、テスト資料から区別する', () => {
  assert.deepEqual(entryPoint('app/page.tsx'), { kind: 'page', route: '/' });
  assert.equal(
    entryPoint('app/(embed)/noah/(public)/x/page.tsx').route,
    '/noah/x',
  );
  assert.equal(entryPoint('app/noah/profile/page.module.css').kind, 'file');
  assert.equal(entryPoint('app/landingpage.tsx').kind, 'file');
  assert.equal(entryPoint('app/api/foo/route.tsx').kind, 'route');
  assert.equal(
    entryPoint('sites/s/src/pages/guide/index.astro').route,
    's:/guide',
  );
  assert.equal(entryPoint('sites/s/src/pages/index.astro').route, 's:/');
  assert.equal(entryPoint('public/offline.html').route, '/offline.html');
  assert.equal(entryPoint('tests/fixtures/index.html').kind, 'file');
});

await test('具体的な URL、ルートグループ、固定リンク、可変長ルートを解決し同じパスの重複を除く', () => {
  const result = tasks(
    '/noah/agents/verified',
    '/noah/agents/alice/?from=home',
    '/noah/agents/[id]',
    'app/noah/agents/[id]/page.tsx',
    '/noah/shared-compute/embed',
    '/api/noah/cloud-work',
    '/api/noah/cloud-work/start/job',
    '/tools/a/b',
  );
  assert.deepEqual(
    result.flatMap((row) => row.paths),
    [
      'app/noah/agents/verified/page.tsx',
      'app/noah/agents/[id]/page.tsx',
      'app/(noah-embed)/noah/shared-compute/embed/page.tsx',
      'app/api/noah/cloud-work/[[...action]]/route.ts',
      'app/tools/[...path]/route.ts',
    ],
  );
  assert.deepEqual(tasks('/noah?stats=1')[0].paths, ['app/noah/page.tsx']);
  assert.deepEqual(tasks('/tools')[0].paths, ['app/tools/route.ts']);
  assert.throws(() => tasks('/noah/agents/..'));
  assert.throws(() => tasks('/not-an-existing-page'));
  assert.throws(() => tasks());
});

await test('URL の先頭に近い固定の節を優先し、同順位なら担当を確定しない', () => {
  assert.deepEqual(tasks('/api/noah/sns/rules/callback')[0].paths, [
    'app/api/noah/sns/rules/[id]/route.ts',
  ]);
  assert.deepEqual(tasks('/api/noah/sns/example/callback')[0].paths, [
    'app/api/noah/sns/[provider]/callback/route.ts',
  ]);
  const routes = [
    'app/noah/[id]/page.tsx',
    'app/noah/[...rest]/page.tsx',
    'app/noah/[id]/[[...more]]/page.tsx',
  ];
  for (const paths of [routes, [...routes].reverse()]) {
    assert.deepEqual(plan(inventory(paths), ['/noah/example']).tasks[0].paths, [
      'app/noah/[id]/page.tsx',
    ]);
  }
  const ambiguous = inventory([...routes, 'app/noah/[slug]/page.tsx']);
  assert.throws(() => plan(ambiguous, ['/noah/example']), /正確なパス/);
});

await test('AMC はページ別・機能別の編集範囲を分け、料金・権限の検収は DEV10 に回す', () => {
  const draft = plan(index, [
    '/noah/profile',
    'components/noah-profile.tsx',
    'lib/noah-profile-agent-view.ts',
    'components/noah-profile.module.css',
    '/noah/billing',
    '/api/noah/oauth',
    '/eye',
    '/u/kai',
  ]);
  assert.equal(draft.status, 'draft');
  assert.equal(draft.coordinator, 'amc');
  assert.equal(draft.tasks[0].roleId, 'DEV08');
  assert.equal(draft.tasks[1].paths.length, 2);
  assert.equal(draft.tasks[2].roleId, 'DEV02');
  assert.equal(draft.tasks[3].roleId, 'DEV15');
  assert.ok(draft.tasks[3].checks.includes('npm run billing:check'));
  assert.equal(draft.tasks[3].reviewerRoleId, 'DEV10');
  assert.equal(draft.tasks[4].reviewerRoleId, 'DEV10');
  assert.equal(draft.tasks[5].roleId, 'DEV08');
  assert.equal(draft.tasks[6].roleId, 'DEV08');
});

await test('現担当への引継ぎ、原本、履歴、対象外を編集依頼に含めない', () => {
  const input = [
    'README.md',
    'CHANGELOG.md',
    'db/schema.ts',
    'drizzle/001.sql',
    '.github/workflows/ci.yml',
    'data/mission-control.json',
    'components/ui/button.tsx',
    '.codex/agents/amc.toml',
    'package-lock.json',
    'docs/evidence/a.md',
    'archive/a.md',
    'app/account/import/pro/page.tsx',
    'app/princeton/page.tsx',
  ];
  const draft = plan(inventory(input), input);
  assert.deepEqual(draft.tasks, []);
  assert.deepEqual(
    draft.handoffs.map((item) => item.mode),
    [
      ...Array(7).fill('shared'),
      'protected',
      'source-only',
      'preserve',
      'preserve',
      'excluded',
      'excluded',
    ],
  );
});

await test('担当なし、二重のパス・URL、未知の役割、自己検収を拒否する', () => {
  assert.throws(() => inventory(['unclassified/path']), /担当未定/);
  assert.throws(() => inventory(['app/page.tsx', 'app/page.tsx']), /重複パス/);
  assert.throws(
    () => inventory(['app/noah/page.tsx', 'app/noah/(public)/page.tsx']),
    /重複ルート/,
  );
  const map = loadDefinition();
  const core = map.areas.find((area) => area.id === 'core');
  core.ownerRole = 'DEV99';
  assert.throws(() => inventory(['app/page.tsx'], map), /未定義/);
  core.ownerRole = 'DEV11';
  assert.throws(() => inventory(['app/page.tsx'], map), /分離/);
});

await test('一覧の全ルートをクエリ付きで再照会し、元ファイルに一意に戻れる', () => {
  for (const [route, row] of index.routes) {
    const draft = plan(index, [route + '?utm_source=test#here']);
    const selected = [
      ...draft.tasks.flatMap((task) => task.paths),
      ...draft.handoffs.map((item) => item.path),
    ];
    assert.deepEqual(selected, [row.path], route);
  }
});

await test('共用の移行ファイルと開発進捗は現担当へ。権限と決済は専門検収へ', () => {
  const shared = [
    'services/sky-web/migrations/0002_work_jobs.sql',
    'services/sky-billing/migrations/0001_billing.sql',
    'sites/avocado-mini/db/schema.ts',
    'data/development-source-handoff.json',
    'data/development-unit-progress.json',
  ];
  const result = plan(index, shared);
  assert.equal(result.tasks.length, 0);
  assert.ok(result.handoffs.every((item) => item.mode === 'shared'));
  const sensitive = tasks(
    '/api/sky/developer-tokens',
    '/api/noah/inbox/keys',
    '/noah/esim',
    '/sky/esim',
    '/api/sky/linux/payments',
    '/api/csv-jobs/payment-webhook',
  );
  assert.ok(sensitive.every((task) => task.reviewerRoleId === 'DEV10'));
  assert.ok(sensitive.slice(-2).every((task) => task.roleId === 'DEV15'));
});

await test('触ってはいけないファイルは、どの種類の自動の直しの候補にも入らない', async () => {
  const fenced = [
    'lib/noah-wallet.ts',
    'lib/noah-billing-plan.ts',
    'components/checkout.tsx',
    'docs/services/payments.md',
    'lib/request-auth.ts',
    'lib/owner-intent.ts',
    'app/account/page.tsx',
    'docs/noah/passkey.md',
    'lib/noah-push.ts',
    'lib/mail/send.ts',
    'app/api/noah/tools/route.ts',
    'lib/noah-broker.ts',
    'db/schema.ts',
    'drizzle/0083_noah_standing.sql',
    'docs/noah/migration-notes.md',
    'next.config.ts',
    'lib/settings.ts',
    'package.json',
    '.github/workflows/ci.yml',
    'docs/AGENTS.md',
    'docs/evidence/a.md',
    'archive/docs/a.md',
    'docs/precedents/a.md',
    'scripts/amc-repair.mjs',
  ];
  // どの種類でも直せる形の中身を渡しても、出ない。
  const code =
    "import { used, gone } from './m';\nexport function f() {\n  let n: number = 0;\n  return used(++n);\n}\n";
  const prose = '[切](moved.md)\n';
  const tracked = new Set([...fenced, 'docs/b/moved.md']);
  const window = { first: 0, end: 99 };
  for (const path of fenced) {
    assert.ok(neverAuto(path), path);
    const job = {
      paths: [path],
      owner: 'rock-a',
      reviewer: 'rock-b',
      reviewerRoleId: 'DEV11',
    };
    for (const text of [code, prose]) {
      assert.equal(await safeChange(path, text, window), null, path);
      for (const kind of repairKindNames) {
        assert.equal(autoEligible(job, path, kind, text), false, path);
        assert.equal(
          await findRepair(job, path, text, window, tracked, [kind]),
          null,
          path,
        );
      }
    }
  }
  // 名前が普通でも、中身が送信や設定に触れるコードは入らない。
  for (const line of [
    'void fetch(url);',
    'navigator.sendBeacon(url);',
    'const v = process.env.X;',
    "'use server';",
  ])
    assert.ok(neverAuto('lib/compute.ts', line), line);
  assert.equal(neverAuto('lib/compute.ts', code), null);
  assert.equal(neverAuto('docs/noah/guide.md', prose), null);
});

// 検収（2026-12-25）で、名前の柵を抜けていた実在のファイル。
const slipped = [
  'lib/noah-forecast-prize-api.ts',
  'lib/noah-forecast-prize.ts',
  'lib/noah-resale.ts',
  'lib/noah-agent-valuation.ts',
  'lib/noah-cabin-api.ts',
  'lib/noah-reward-lens.ts',
  'lib/noah-device-pairing.ts',
  'lib/noah-cloud-receipt.ts',
  'lib/receipt-signature.ts',
  'lib/rockstar-entitlement-issuer.ts',
  'lib/noah-profile-store.ts',
  'lib/noah-invites-server.ts',
  'lib/noah-outbox-server.ts',
  'lib/noah-x-likes-runner.ts',
  'lib/noah-hands-executors.ts',
  'lib/noah-registration-server.ts',
];
const read = (path) => readFileSync(new URL('../' + path, import.meta.url), 'utf8');

await test('お金・本人確認・外への送信の実在のファイルは、どの種類の候補にも入らない', () => {
  assert.equal(slipped.length, 16);
  const job = (path) => ({
    paths: [path],
    owner: 'rock-a',
    reviewer: 'rock-b',
    reviewerRoleId: 'DEV11',
  });
  for (const path of slipped) {
    assert.ok(files.includes(path), path);
    assert.ok(neverAuto(path), path);
    for (const kind of repairKindNames)
      for (const text of ['', read(path)])
        assert.equal(autoEligible(job(path), path, kind, text), false, path);
  }
  // 名前がどれだけ普通でも、許す場所の一覧に無ければ、どの種類でも入らない。
  for (const path of [
    'lib/compute.ts',
    'lib/noah-i18n.ts',
    'app/noah/page.tsx',
    'components/helper.ts',
    'services/a/b.tsx',
    'codex/tasks/309-a.md',
    'docs/structure/01-mii.md',
    'docs/product-baseline.md',
    'docs/evidence/a.md',
    'docs/archive/a.md',
    'docs/precedents/a.md',
    'docs/noah/legal-questions.md',
    'docs/noah/terms-compute-sharing.md',
    'docs/preview-legal-notice.md',
    'README.md',
  ])
    for (const kind of repairKindNames)
      assert.equal(autoEligible(job(path), path, kind, ''), false, path);
  // 許す場所の中でも、中身が本人確認・鍵・保存に触れれば入らない。
  const screen = 'components/compute.tsx';
  assert.equal(autoEligible(job(screen), screen, 'unused-import', ''), true);
  for (const text of [
    'await requestUser(request);',
    'crypto.subtle.sign(a, b, c);',
    'let db: D1Database;',
  ])
    assert.equal(autoEligible(job(screen), screen, 'unused-import', text), false);
});

await test('実際のリポジトリの候補は、全部、許す場所の一覧の中にある', () => {
  const places = {
    annotation: /^(?:components\/.+\.tsx|lib\/noah-i18n-[^/]+\.ts)$/,
    'doc-link': /^docs\/(?!structure\/|evidence\/|precedents\/).+\.md$/,
    'unused-import': /^(?:components\/.+\.tsx|lib\/noah-i18n-[^/]+\.ts)$/,
  };
  for (const kind of repairKindNames) {
    const found = [...index.paths.values()]
      .filter((row) => {
        const job = { ...row, paths: [row.path] };
        return (
          autoEligible(job, row.path, kind, '') &&
          autoEligible(job, row.path, kind, read(row.path))
        );
      })
      .map((row) => row.path);
    assert.ok(found.length > 0, kind);
    for (const path of found) {
      assert.match(path, places[kind], kind);
      assert.ok(!slipped.includes(path), path);
    }
  }
});

await test('全件で、自動の直しの候補は担当と検収者が別で、保全・共有・migration・お金の担当を含まない', () => {
  let count = 0;
  for (const row of index.paths.values())
    for (const kind of repairKindNames) {
      if (!autoEligible({ ...row, paths: [row.path] }, row.path, kind, ''))
        continue;
      count++;
      assert.equal(row.mode, 'assigned', row.path);
      assert.notEqual(row.owner, row.reviewer, row.path);
      assert.ok(!['DEV12', 'DEV14', 'DEV15', 'DEV16'].includes(row.roleId), row.path);
      assert.doesNotMatch(
        row.path,
        /^(?:archive|docs\/evidence|drizzle|drizzle-main|db|\.github)\//,
      );
    }
  assert.ok(count > 0);
});
