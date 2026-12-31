import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync, readdirSync } from 'node:fs';
import { createHash } from 'node:crypto';
import { join } from 'node:path';
import { spawnSync } from 'node:child_process';
import { DatabaseSync } from 'node:sqlite';
import { localStartFixture } from './local-start-fixture.mjs';
import { Miniflare, convertV4MiniflareOptions } from 'miniflare';
import { drizzle } from 'drizzle-orm/d1';
import { migrate } from 'drizzle-orm/d1/migrator';

// The main Site package intentionally replaces root drizzle with drizzle-main.
// Keep all historical Columbia assertions against the exact published fixture;
// current main migration bytes/upgrade behavior remain separately exercised below.
const folder = new URL('../tests/fixtures/sites-columbia-migrations/', import.meta.url).pathname;
const mainFolder = new URL('../drizzle-main/', import.meta.url).pathname;
const legacyFolder = new URL('../drizzle-legacy/pre-site-bridge/', import.meta.url).pathname;
const names = readdirSync(folder)
  .filter((name) => name.endsWith('.sql'))
  .sort();
const read = (name) => readFileSync(folder + name, 'utf8');
const readMain = (name) => readFileSync(mainFolder + name, 'utf8');
const readLegacy = (name) => readFileSync(legacyFolder + name, 'utf8');
const hashLegacy = (name) => createHash('sha256').update(readLegacy(name)).digest('hex');
const journal = JSON.parse(
  readFileSync(folder + 'meta/_journal.json', 'utf8'),
).entries;
await test('the historical lineage fixture matches every pinned published byte and cannot be regenerated in a main package',()=>{
  const proof=JSON.parse(readFileSync(folder+'provenance.json','utf8'));
  assert.equal(proof.sourceCommit,'686fd5ab78015f6d8dc29030bfd4f76fb912a920');
  assert.equal(Object.keys(proof.filesSha256).length,10);
  for(const [name,sha] of Object.entries(proof.filesSha256))
    assert.equal(createHash('sha256').update(readFileSync(folder+name)).digest('hex'),sha,name);
  const actual=JSON.parse(readFileSync(mainFolder+'meta/_journal.json','utf8'));
  const blocked=spawnSync(process.execPath,['scripts/generate-site-d1-bridge.mjs','--write'],{cwd:new URL('..',import.meta.url),encoding:'utf8'});
  assert.equal(blocked.status,1); assert.match(blocked.stderr,/must not rewrite the immutable Columbia/);
  assert.deepEqual(JSON.parse(readFileSync(mainFolder+'meta/_journal.json','utf8')),actual);
  for(const [name,sha] of Object.entries(proof.filesSha256))
    assert.equal(createHash('sha256').update(readFileSync(folder+name)).digest('hex'),sha,name);
});

const original = {
  '0000_previous_havok.sql':
    '7372800f2fef3867abfdb3775079f39cbda1502e14ffa2265e4fedb102916c63',
  '0001_wealthy_shinko_yamashiro.sql':
    'dd7a0e05ff9d67b14f09c60addc4f27f689d68eead3d17102f31e898bb3218d9',
  '0002_operations_backend.sql':
    '83f1c3ced5eb396775926940fc73dc96e0fc9e2f3bb7991bd5a665b228e9d2eb',
  '0002_work_jobs.sql':
    '3aa55ef1a17c960808c953ef51fad24a800126ec1a0dd424bf85197e8b3b7eb9',
};

await test('local production start applies the published migrations before serving', (t) => {
  const f = localStartFixture(t);
  const viteConfig = readFileSync(new URL('../vite.config.ts', import.meta.url), 'utf8');
  assert.match(viteConfig, /siteMigrationsDirectoryFor\(siteProjectId\)/);
  assert.match(viteConfig, /migrations_dir: siteMigrationsDirectory/);
  const packageJson = JSON.parse(readFileSync(new URL('../package.json', import.meta.url), 'utf8'));
  assert.match(packageJson.scripts.build, /stage-sky-domain-router\.mjs && node scripts\/stage-sites-migration-lineage\.mjs(?: && node scripts\/stage-public-asset-retirements\.mjs)? && node scripts\/stage-secure-assets\.mjs$/);
  assert.equal(packageJson.scripts['site:prepare-package'], 'node scripts/prepare-sites-package-lineage.mjs');
  const agentRuntimeConfig = readFileSync(
    new URL('../services/sky-agent-runtime/wrangler.jsonc', import.meta.url),
    'utf8',
  );
  assert.doesNotMatch(agentRuntimeConfig, /migrations_dir/);
  const localConfig = readFileSync(
    new URL('../wrangler.local.jsonc', import.meta.url),
    'utf8',
  );
  assert.match(localConfig, /"migrations_dir": "drizzle"/);
  // Execute the same runner as npm start; failure and signal boundaries live
  // in start-local-web.test.mjs using this shared fixture.
  assert.equal(packageJson.scripts.start, 'node scripts/start-local-web.mjs');
  const result = spawnSync(process.execPath, [...f.command, '--port', '8788', '--ip', '127.0.0.1'], {
    cwd: f.root, env: f.env, encoding: 'utf8', timeout: 5000,
  });
  assert.equal(result.status, 0, result.stderr);
  assert.deepEqual(f.calls(), [
    { stage: 'd1', args: ['d1', 'migrations', 'apply', 'site-creator-d1', '--local', '--config', 'dist/server/wrangler.json', '--persist-to', join(f.root, '.wrangler/state')], ci: '1' },
    { stage: 'dev', args: ['dev', '--config', 'dist/server/wrangler.json', '--port', '8788', '--ip', '127.0.0.1', '--persist-to', join(f.root, '.wrangler/state')], ci: 'fixture-dev-env' },
  ]);
});

await test('Sky Web preserves its deployed migration lineage separately from Agent Runtime', () => {
  const webMigrations = new URL('../services/sky-web/migrations/', import.meta.url);
  const expected = {
    '0000_previous_havok.sql': '7372800f2fef3867abfdb3775079f39cbda1502e14ffa2265e4fedb102916c63',
    '0001_wealthy_shinko_yamashiro.sql': 'dd7a0e05ff9d67b14f09c60addc4f27f689d68eead3d17102f31e898bb3218d9',
    '0002_operations_backend.sql': '83f1c3ced5eb396775926940fc73dc96e0fc9e2f3bb7991bd5a665b228e9d2eb',
    '0002_work_jobs.sql': '3aa55ef1a17c960808c953ef51fad24a800126ec1a0dd424bf85197e8b3b7eb9',
    '0004_union_bridge.sql': 'e183bc5778f03886bcd03d0a1548121e06252acde6565769043c3b660dc151af',
    '0005_early_the_enforcers.sql': '711ed2bc635f5145be84fc953d06d9f2704a874d160275129842df9e4affd1b9',
    '0006_married_scream.sql': '6294d5c0f810962647d15bb739f9ca35d6914e3647f211c11381f5afd5a8ede4',
    '0007_yielding_giant_man.sql': 'ceeb23872f9d88652a936f6f7f1a09d9f0f7dd096dc5ce191412374de22b8cc2',
    '0008_wooden_avengers.sql': '542c4e4356ec26b0afb8c55afb46341719ccce91f9c3c449422a7bad0165df70',
    '0009_sad_giant_girl.sql': '1f167394b9c8fe4fcff2c297c2058c6d1d697daf4cda07066ce4c227af2c91fc',
    '0010_gray_fat_cobra.sql': '3af98875ff3d2f07b2c5ae4e2d2badf91834c180647c5013fa3659eb575797af',
    '0011_overrated_skaar.sql': '0cbdb7330ccc5862e16ef35f211fa9a03338369a64a9aae19db1fc86044d9736',
    '0012_melodic_malcolm_colcord.sql': '420b6364465027b5ffce7b8cf6b3c143eea0b62b51268f60655dc7301d660a9c',
    '0013_csv_review_fixes.sql': '9fe19477e037bd5bed67ebd8d17448d938c7424184204aed179d1efdedc9e46f',
    '0014_csv_review_fixes.sql': 'c9473cb18102517c5a6d2c5f5f3daa345150087b544fbc5349ca56267d863527',
    '0015_csv_billing_account_events.sql': '9c53b391c35b9f9f226f6a4a0cc53d0f2a8c36664bfbaa3de62b3c07c1f2ba0c',
    '0016_sky_code_timeline.sql': '5151b91f2bb2d6a0c9329b4e066ccdc1632a0d48309d693e63fd1cbaa96f6c95',
    '0017_primary_quality_compatibility.sql': 'a4f8747b03f3da54a0b93755bf61a8075de600daccf153bc2e72ea59e293b43d',
    '0018_sky_feed_personalization.sql': 'ed7c6c5203f196a387647a3dfc1cd40f7b8a63209c7eece598b43bbf4a1e071d',
  };
  const actual = readdirSync(webMigrations)
    .filter((name) => name.endsWith('.sql'))
    .sort();
  assert.deepEqual(actual, Object.keys(expected));
  for (const [name, digest] of Object.entries(expected)) {
    assert.equal(
      createHash('sha256')
        .update(readFileSync(new URL(name, webMigrations)))
        .digest('hex'),
      digest,
      name,
    );
  }
});

await test('the shared production D1 has exactly one migration owner', () => {
  const webConfig = readFileSync(new URL('../vite.config.ts', import.meta.url), 'utf8');
  const runtimeConfig = readFileSync(
    new URL('../services/sky-agent-runtime/wrangler.jsonc', import.meta.url),
    'utf8',
  );
  assert.match(webConfig, /migrations_dir: siteMigrationsDirectory/);
  assert.doesNotMatch(runtimeConfig, /migrations_dir/);
  assert.match(runtimeConfig, /"database_name": "site-creator-d1"/);
});

await test('the forward Web bridge tolerates objects left by an earlier partial attempt', () => {
  const sqlite = new DatabaseSync(':memory:');
  const webMigrations = new URL('../services/sky-web/migrations/', import.meta.url);
  const split = (sql) => sql
    .split('--> statement-breakpoint')
    .filter((statement) => statement.trim());
  for (const name of readdirSync(webMigrations)
    .filter((entry) => entry.endsWith('.sql') && !entry.startsWith('0017_'))
    .sort()) {
    for (const statement of split(readFileSync(new URL(name, webMigrations), 'utf8')))
      sqlite.exec(statement);
  }
  const bridge = split(readFileSync(
    new URL('0017_primary_quality_compatibility.sql', webMigrations),
    'utf8',
  ));
  for (const statement of bridge) sqlite.exec(statement);
  for (const statement of bridge) sqlite.exec(statement);
  assert.equal(
    sqlite.prepare("SELECT COUNT(*) AS count FROM sqlite_master WHERE type = 'table' AND name NOT LIKE 'sqlite_%'").get().count,
    92,
  );
  assert.ok(sqlite.prepare(
    "SELECT name FROM sqlite_master WHERE type = 'trigger' AND name = 'a2a_usage_receipt_immutable_update'",
  ).get());
});

await test('the immutable published Columbia fixture keeps its consolidated bridge after the recorded history', () => {
  assert.deepEqual(names, [
    '0013_sky_provider_connections.sql',
    '0014_jennifer_execution_integrity.sql',
    '0015_jennifer_passkey_access.sql',
    '0016_sky_monthly_sandbox.sql',
    '0017_sky_cloud_monthly_test.sql',
    '0018_sky_recurring_sandbox.sql',
    '0019_sky_hosted_monthly.sql',
    '0020_sites_schema_convergence.sql',
    '0021_sky_recurring_send_guard.sql',
  ]);
  assert.match(read('0013_sky_provider_connections.sql'), /CREATE TABLE IF NOT EXISTS `sky_provider_connections`/);
  assert.doesNotMatch(read('0013_sky_provider_connections.sql'), /^ALTER TABLE/m);
  assert.match(read('0014_jennifer_execution_integrity.sql'), /CREATE TABLE `jennifer_plan_revisions`/);
  assert.match(read('0014_jennifer_execution_integrity.sql'), /CREATE TABLE `jennifer_task_attempts`/);
  assert.match(read('0015_jennifer_passkey_access.sql'), /CREATE TABLE `jennifer_passkey_credentials`/);
  assert.match(read('0015_jennifer_passkey_access.sql'), /CREATE TABLE `jennifer_passkey_sessions`/);
  assert.match(read('0018_sky_recurring_sandbox.sql'), /CREATE TABLE IF NOT EXISTS sky_recurring_contracts/);
  assert.match(read('0018_sky_recurring_sandbox.sql'), /CREATE TRIGGER IF NOT EXISTS sky_recurring_a2a_send/);
  assert.match(read('0019_sky_hosted_monthly.sql'), /CREATE TABLE IF NOT EXISTS `sky_hosted_monthly_events`/);
  assert.match(read('0019_sky_hosted_monthly.sql'), /CREATE UNIQUE INDEX IF NOT EXISTS `sky_hosted_monthly_tests_id_unique`/);
  assert.match(read('0020_sites_schema_convergence.sql'), /CREATE TABLE IF NOT EXISTS `remote_ai_text_send_claims`/);
  assert.doesNotMatch(read('0018_sky_recurring_sandbox.sql'), /sky_recurring_llm_send/);
  assert.match(read('0021_sky_recurring_send_guard.sql'), /CREATE TRIGGER IF NOT EXISTS sky_recurring_llm_send/);
  assert.deepEqual(
    journal.map((entry) => entry.tag + '.sql'),
    names,
  );
  const generated = spawnSync(process.execPath, ['scripts/generate-site-d1-bridge.mjs'], {
    cwd: new URL('..', import.meta.url),
    encoding: 'utf8',
  });
  assert.equal(generated.status, 0, generated.stderr);
});

await test('late Sites migrations tolerate objects left by an earlier deployment attempt', () => {
  const sqlite = new DatabaseSync(':memory:');
  const execute = (name) => {
    for (const statement of read(name)
      .split('--> statement-breakpoint')
      .filter((sql) => sql.trim()))
      sqlite.exec(statement);
  };
  try {
    for (const name of names) execute(name);
    execute('0018_sky_recurring_sandbox.sql');
    execute('0019_sky_hosted_monthly.sql');
    execute('0020_sites_schema_convergence.sql');
    execute('0021_sky_recurring_send_guard.sql');
    assert.ok(sqlite.prepare(
      "SELECT name FROM sqlite_master WHERE type = 'table' AND name = 'sky_recurring_contracts'",
    ).get());
    assert.ok(sqlite.prepare(
      "SELECT name FROM sqlite_master WHERE type = 'table' AND name = 'sky_hosted_monthly_events'",
    ).get());
  } finally {
    sqlite.close();
  }
});

await test('the canonical main Site uses its live-D1 additive lineage without losing legacy rows', () => {
  const mainNames = readdirSync(mainFolder)
    .filter((name) => name.endsWith('.sql'))
    .sort();
  assert.deepEqual(mainNames, [
    '0020_main_legacy_columns.sql',
    '0021_sites_schema_convergence.sql',
    '0022_sky_recurring_send_guard.sql',
    '0023_jennifer_schema_guard.sql',
    '0024_remote_ai_send_claims_recovery.sql',
    '0025_remote_ai_send_claims_watermark.sql',
    '0026_eve_account_sync.sql',
    '0027_os_timeline.sql',
    '0028_rockstar_accounts.sql',
    '0029_rockstar_password_accounts.sql',
    '0030_sky_agent_settings.sql',
    '0031_owner_workspace_schema_recovery.sql',
    '0032_eve_runtime_presence.sql',
    '0033_noah_agent_uploads.sql',
    '0034_noah_upload_refactor.sql',
    '0035_noah_agent_drafts.sql',
    '0036_noah_feed_preferences.sql',
    '0037_noah_agent_invites.sql',
    '0038_noah_instances.sql',
    '0039_noah_invite_execution.sql',
    '0040_noah_draft_storage.sql',
    '0041_noah_discovery.sql',
    '0042_noah_recommendations.sql',
    '0043_noah_runner.sql',
    '0044_noah_intake.sql',
    '0045_noah_result_data.sql',
    '0046_noah_feedback.sql',
    '0047_noah_connections.sql',
    '0048_noah_asks.sql',
    '0049_noah_connections_connecting.sql',
    '0050_noah_shelf.sql',
    '0051_noah_trial.sql',
    '0052_noah_shelf_evidence.sql',
    '0053_noah_package_connections.sql',
    '0054_noah_boards.sql',
    '0055_noah_teikibin.sql',
    '0056_sim_bindings.sql',
    '0057_esim_ios_install.sql',
    '0058_cloud_operations.sql', '0059_noah_agent_availability.sql', '0060_noah_first_earning.sql', '0061_noah_intake_pins.sql',
    '0062_noah_shared_compute.sql', '0063_noah_compute_subscriptions.sql', '0064_noah_eve_participant.sql',
    '0065_noah_compute_review_book.sql', '0066_noah_reward_scenarios.sql',
    '0067_noah_compute_pool.sql', '0068_noah_trial_reach.sql',
    '0069_noah_work_share.sql',
    '0070_eve_fund_forecasts.sql', '0071_noah_teikibin_consents.sql',
    '0072_noah_akira_market.sql', '0073_eve_model_shelf.sql', '0074_eve_learning_gate.sql',
    '0075_noah_link_page_stats.sql', '0076_noah_sns.sql', '0077_noah_inbox.sql', '0078_noah_market_related_marks.sql',
    '0079_noah_sns_provider_controls.sql', '0080_noah_x_likes.sql', '0081_noah_point_market.sql', '0082_noah_characters.sql', '0083_noah_standing.sql',
    '0084_noah_ark_children.sql', '0085_noah_agent_parents.sql', '0086_noah_supports.sql', '0087_noah_forecast_prizes.sql', '0088_noah_cabins.sql', '0090_noah_trust.sql', '0093_noah_eye.sql', '0094_noah_hands.sql', '0095_noah_hand_dispatches.sql', '0096_noah_identity_seals.sql', '0097_eve_build_events.sql', '0098_noah_compute_express.sql', '0099_noah_bunshin.sql', '0100_noah_reward_lens_sets.sql', '0101_noah_port_days.sql', '0102_noah_income_evidence.sql', '0103_noah_trust_notify.sql', '0104_noah_referrals.sql', '0105_noah_eye_icons.sql', '0106_noah_agent_stages.sql', '0107_noah_link_page_uses.sql', '0108_noah_supporters.sql', '0109_eve_build_results.sql', '0110_noah_character_stored.sql', '0111_eve_need_builds.sql', '0112_noah_owner_key_wraps.sql',
    '0113_esim_cancellations.sql', '0114_noah_pain_records.sql', '0115_noah_standing_turns.sql', '0116_noah_standing_digest.sql', '0117_noah_bunshin_scale.sql', '0118_noah_eye_asks.sql', '0120_noah_registration_agent.sql', '0121_noah_proposal_scoring.sql', '0122_noah_gene_births.sql', '0123_noah_agent_births.sql', '0124_noah_agent_census.sql', '0125_noah_gene_permissions.sql', '0126_noah_sns_posts.sql', '0140_noah_hand_applications.sql', '0141_noah_hand_after.sql', '0142_noah_standing_purpose.sql', '0143_noah_rank_counts.sql', '0144_noah_teikibin_sent.sql', '0145_noah_teikibin_send_claims.sql', '0146_noah_hand_dispatches_ensure.sql', '0147_eve_earn_consents.sql', '0148_noah_standing_blueprint_runs.sql', '0149_noah_ark_handovers.sql', '0150_noah_agent_serials.sql', '0151_noah_referral_link.sql', '0152_noah_agent_rentals.sql',
    '0153_eve_telegram.sql',
  ]);
  const sqlite = new DatabaseSync(':memory:');
  const split = (sql) => sql
    .split('--> statement-breakpoint')
    .map((statement) => statement.trim())
    .filter(Boolean);
  try {
    for (let statement of split(read('0013_sky_provider_connections.sql'))) {
      if (!/^CREATE TABLE/i.test(statement)) continue;
      if (/CREATE TABLE IF NOT EXISTS `agent_delegations`/.test(statement))
        statement = statement.replace(/, `parent_budget_limit_minor`[\s\S]*, `predecessor_delegation_id` text\);$/, ');');
      if (/CREATE TABLE IF NOT EXISTS `csv_billing_accounts`/.test(statement))
        statement = statement.replace(/\n, `cancel_at_month` text\);$/, '\n);');
      if (/CREATE TABLE IF NOT EXISTS `csv_jobs`/.test(statement))
        statement = statement.replace(/\n, `product_version`[\s\S]*, `files_purged_at` integer\);$/, '\n);');
      sqlite.exec(statement);
    }
    for (const name of names.filter((name) => name >= '0014_' && name <= '0019_'))
      for (const statement of split(read(name))) sqlite.exec(statement);
    // The main guard must also repair a deployment where the Jennifer tables
    // were not committed before an earlier Sites build failed.
    sqlite.exec('DROP INDEX idx_work_jobs_jennifer_coordination');
    sqlite.exec('DROP TABLE jennifer_plan_revisions');
    sqlite.exec('DROP TABLE jennifer_task_attempts');
    sqlite.exec('DROP TABLE jennifer_passkey_challenges');
    sqlite.exec('DROP TABLE jennifer_passkey_credentials');
    sqlite.exec('DROP TABLE jennifer_passkey_sessions');
    sqlite.exec('DROP TABLE jennifer_passkey_events');
    sqlite.exec('DROP TABLE remote_ai_text_send_claims');
    sqlite.exec(`INSERT INTO agent_delegations (
      id, owner_user_id, parent_job_id, idempotency_key, message_id,
      target_origin, target_agent_name, target_agent_version, protocol_version,
      input_sha256, authorization_sha256, budget_currency, budget_limit_minor,
      deadline_at, state, revision, created_at, updated_at, artifacts_captured
    ) VALUES (
      'saved-delegation', 'owner', 'job', 'key', 'message',
      'https://provider.example', 'worker', '1', 'a2a/1',
      'input', 'authorization', 'USD', 100,
      200, 'draft', 0, 100, 100, 0
    )`);
    sqlite.exec(`INSERT INTO csv_billing_accounts (
      user_id, billing_account_id, contract_id, policy_version, status,
      created_at, updated_at
    ) VALUES ('saved-owner', 'billing', 'contract', 'v1', 'active', 100, 100)`);
    sqlite.exec(`INSERT INTO csv_jobs (
      id, user_id, status, payment_status, input_name, input_key, input_bytes,
      input_sha256, input_encoding, specification_json, quote_minor, currency,
      expires_at, created_at, updated_at
    ) VALUES (
      'saved-csv', 'saved-owner', 'queued', 'paid', 'input.csv', 'input-key', 12,
      'sha256', 'utf-8', '{}', 100, 'USD', 200, 100, 100
    )`);
    assert.ok(!sqlite.prepare("PRAGMA table_info(agent_delegations)").all()
      .some(({ name }) => name === 'package_runtime_binding_id'));
    for (const name of mainNames)
      for (const statement of split(readMain(name))) sqlite.exec(statement);
    const delegationColumns = new Set(sqlite
      .prepare('PRAGMA table_info(agent_delegations)')
      .all()
      .map(({ name }) => name));
    const csvColumns = new Set(sqlite
      .prepare('PRAGMA table_info(csv_jobs)')
      .all()
      .map(({ name }) => name));
    const billingColumns = new Set(sqlite
      .prepare('PRAGMA table_info(csv_billing_accounts)')
      .all()
      .map(({ name }) => name));
    for (const column of [
      'parent_budget_limit_minor',
      'continue_while_device_offline',
      'price_quote_digest',
      'price_quote_json',
      'package_runtime_binding_id',
      'package_runtime_binding_digest',
      'predecessor_delegation_id',
    ]) assert.ok(delegationColumns.has(column), column);
    for (const column of [
      'product_version',
      'seller_id',
      'channel',
      'terms_version',
      'available_at',
      'lease_id',
      'lease_expires_at',
      'delivery_revision',
      'approved_at',
      'revision_requested_at',
      'revision_reason',
      'canceled_at',
      'cancellation_reason',
      'files_purged_at',
    ]) assert.ok(csvColumns.has(column), column);
    assert.ok(billingColumns.has('cancel_at_month'));
    for (const table of [
      'jennifer_plan_revisions',
      'jennifer_task_attempts',
      'jennifer_passkey_challenges',
      'jennifer_passkey_credentials',
      'jennifer_passkey_sessions',
      'jennifer_passkey_events',
      'remote_ai_text_send_claims',
      'noah_compute_devices', 'noah_compute_jobs', 'noah_compute_delegation_fences', 'noah_compute_subscriptions', 'noah_compute_chain_payloads',
    ]) assert.ok(sqlite.prepare(
      "SELECT name FROM sqlite_master WHERE type = 'table' AND name = ?",
    ).get(table), table);
    // Reproduce the exact live-D1 partial-migration state: the earlier
    // convergence migration is already recorded, but its send-claim table is
    // absent. Only the fresh recovery number is available on the next deploy.
    sqlite.exec('DROP TABLE remote_ai_text_send_claims');
    for (const statement of split(readMain('0024_remote_ai_send_claims_recovery.sql')))
      sqlite.exec(statement);
    assert.ok(sqlite.prepare(
      "SELECT name FROM sqlite_master WHERE type = 'table' AND name = 'remote_ai_text_send_claims'",
    ).get());
    assert.ok(sqlite.prepare(
      "SELECT name FROM sqlite_master WHERE type = 'trigger' AND name = 'remote_ai_text_send_claim_binding_guard'",
    ).get());
    assert.equal(
      sqlite.prepare("SELECT owner_user_id FROM agent_delegations WHERE id = 'saved-delegation'").get().owner_user_id,
      'owner',
    );
    assert.equal(
      sqlite.prepare("SELECT package_runtime_binding_id FROM agent_delegations WHERE id = 'saved-delegation'").get().package_runtime_binding_id,
      '',
    );
    assert.equal(
      sqlite.prepare("SELECT status FROM csv_billing_accounts WHERE user_id = 'saved-owner'").get().status,
      'active',
    );
    assert.equal(
      sqlite.prepare("SELECT cancel_at_month FROM csv_billing_accounts WHERE user_id = 'saved-owner'").get().cancel_at_month,
      null,
    );
    const savedCsv = sqlite.prepare(
      "SELECT status, product_version, delivery_revision FROM csv_jobs WHERE id = 'saved-csv'",
    ).get();
    assert.equal(savedCsv.status, 'queued');
    assert.equal(savedCsv.product_version, 'catalog-csv-clean@0.1.0');
    assert.equal(savedCsv.delivery_revision, 0);
  } finally {
    sqlite.close();
  }
});

await test('both published migration filenames and exact SQL bytes stay intact', () => {
  for (const [name, expected] of Object.entries(original))
    assert.equal(hashLegacy(name), expected);
});

// Exercise real workerd/D1, including Drizzle's timestamp-based migrator. The
// bridge must converge both an empty database and the production lineage.
await test('fresh and current production D1 databases converge without losing records', async (t) => {
  const worker = new Miniflare(
    convertV4MiniflareOptions({
      modules: true,
      script:
        'export default {fetch(){return new Response("migration fixture")}}',
      compatibilityDate: '2026-08-18',
      d1Databases: ['DB'],
      host: '127.0.0.1',
      port: 0,
    }),
  );
  t.after(() => worker.dispose());
  const db = await worker.getD1Database('DB');
  const executeSql = async (sql) => {
    for (const statement of sql
      .split('--> statement-breakpoint')
      .filter((s) => s.trim()))
      await db.prepare(statement).run();
  };
  const execute = async (name) => executeSql(read(name));
  const webMigrations = new URL('../services/sky-web/migrations/', import.meta.url);
  const executeProductionLineage = async () => {
    for (const name of readdirSync(webMigrations)
      .filter((entry) => entry.endsWith('.sql'))
      .sort())
      await executeSql(readFileSync(new URL(name, webMigrations), 'utf8'));
  };
  let expectedSchema;
  for (const mode of ['filename', 'drizzle']) {
    for (const history of ['fresh', 'current']) {
      await t.test(`${mode}: ${history}`, async () => {
        const tables = (
          await db
            .prepare(
              "SELECT name FROM sqlite_master WHERE type = 'table' AND name NOT LIKE 'sqlite_%' AND name NOT LIKE '_cf_%'",
            )
            .all()
        ).results;
        for (const { name } of tables)
          await db.prepare(`DROP TABLE "${String(name)}"`).run();
        if (history === 'current') {
          await executeProductionLineage();
          await db
            .prepare(
              "INSERT INTO fund_plans VALUES ('owner', '{\"saved\":true}', '2026-09-01')",
            )
            .run();
          await db
            .prepare(
              "INSERT INTO work_jobs VALUES ('saved-job','owner','{\"steps\":[\"keep\"]}',7,'2026-09-01')",
            )
            .run();
          await db
            .prepare(
              "INSERT INTO book_records VALUES ('saved-book','owner','revenue',888,'manual','2026-09-01',NULL,1)",
            )
            .run();
        }
        if (mode === 'drizzle') {
          await migrate(drizzle(db), { migrationsFolder: folder });
          await migrate(drizzle(db), { migrationsFolder: folder });
        } else {
          await db
            .prepare(
              'CREATE TABLE d1_migrations (id INTEGER PRIMARY KEY, name TEXT UNIQUE, applied_at TEXT DEFAULT CURRENT_TIMESTAMP)',
            )
            .run();
          for (let pass = 0; pass < 2; pass++) {
            for (const name of names) {
              if (
                await db
                  .prepare('SELECT name FROM d1_migrations WHERE name = ?')
                  .bind(name)
                  .first()
              )
                continue;
              await execute(name);
              await db
                .prepare('INSERT INTO d1_migrations (name) VALUES (?)')
                .bind(name)
                .run();
            }
          }
        }
        const schema = (
          await db
            .prepare(
              "SELECT type, name, tbl_name, sql FROM sqlite_master WHERE name NOT LIKE 'sqlite_%' AND name NOT LIKE '_cf_%' AND name NOT IN ('__drizzle_migrations','d1_migrations') ORDER BY name",
            )
            .all()
        ).results;
        // SQLite normalizes IF NOT EXISTS away in sqlite_master.
        expectedSchema ??= schema;
        assert.deepEqual(schema, expectedSchema);
        assert.equal(schema.filter((item) => item.type === 'table').length, 108);
        // D1 intentionally disallows PRAGMA integrity_check; compare all table/index
        // definitions and retained values instead of claiming that pragma ran.
        if (history === 'current') {
          assert.equal(
            (
              await db
                .prepare("SELECT plan FROM fund_plans WHERE user_id = 'owner'")
                .first()
            ).plan,
            '{"saved":true}',
          );
          assert.equal(
            (
              await db
                .prepare(
                  "SELECT revision FROM work_jobs WHERE id = 'saved-job'",
                )
                .first()
            ).revision,
            7,
          );
          assert.equal(
            (
              await db
                .prepare(
                  "SELECT amount FROM book_records WHERE id = 'saved-book'",
                )
                .first()
            ).amount,
            888,
          );
        }
      });
    }
  }
  const tables = (
    await db
      .prepare(
        "SELECT name FROM sqlite_master WHERE type = 'table' AND name NOT LIKE 'sqlite_%' AND name NOT LIKE '_cf_%' AND name != '__drizzle_migrations'",
      )
      .all()
  ).results;
  for (const { name } of tables)
    await db.prepare(`DROP TABLE "${String(name)}"`).run();
  await db.prepare('DELETE FROM __drizzle_migrations').run();
  // Include the baseline execution tables referenced by later triggers.
  const baseline = readMain('0021_sites_schema_convergence.sql').split('--> statement-breakpoint');
  for (const name of ['remote_ai_text_executions', 'agent_delegation_events', 'work_jobs', 'sky_tool_packages', 'sky_tool_package_reviews']) {
    const create = baseline.find(statement => statement.trim().startsWith(`CREATE TABLE IF NOT EXISTS \`${name}\` (`));
    assert.ok(create, name);
    await db.prepare(create).run();
  }
  await db.prepare(
    'CREATE TABLE sky_recurring_contracts (owner_id text NOT NULL, status text NOT NULL, access_until integer NOT NULL, period_start integer NOT NULL, period_end integer NOT NULL)',
  ).run();
  await db.prepare(
    "INSERT INTO __drizzle_migrations (hash, created_at) VALUES ('newer-than-midnight', 1792558068000)",
  ).run();
  await migrate(drizzle(db), { migrationsFolder: mainFolder });
  assert.ok(await db.prepare(
    "SELECT name FROM sqlite_master WHERE type = 'table' AND name = 'remote_ai_text_send_claims'",
  ).first());
  // Verify every added Noah, SIM and iOS eSIM table/index through the real D1 migrator, not only
  // its journal watermark. Each prepared statement must reach the database.
  for (const name of readdirSync(mainFolder).filter(n => /^00\d+_(noah.*|sim_bindings|esim_ios_install)\.sql$/.test(n))) {
    const sql = readMain(name);
    if (name === '0064_noah_eve_participant.sql') {
      // Only future terminal status changes may scrub the staging table. The
      // migration itself creates schema and cannot alter existing queue rows.
      const [table, index, trigger, ...extra] = sql.split('--> statement-breakpoint');
      assert.deepEqual(extra, []);
      assert.match(table.trim(), /^CREATE TABLE IF NOT EXISTS noah_compute_chain_payloads \([^;]+\);$/);
      assert.match(index.trim(), /^CREATE INDEX IF NOT EXISTS noah_compute_chain_expiry [^;]+;$/);
      assert.match(trigger.trim(), /^CREATE TRIGGER IF NOT EXISTS noah_compute_chain_clear_input AFTER UPDATE OF status ON noah_compute_jobs\s+WHEN NEW.status IN \('completed','cancelled','expired'\) BEGIN\s+UPDATE noah_compute_chain_payloads SET recipe_json=NULL WHERE job_id=NEW.id AND recipe_json IS NOT NULL;\s+END;$/);
    } else if (name === '0065_noah_compute_review_book.sql') {
      const statements = sql.replace(/^--(?!>).*$/gm, '').split('--> statement-breakpoint').map(part => part.trim());
      const trigger = statements.pop();
      const schemaObjects = [
        'TABLE IF NOT EXISTS noah_compute_review_jobs',
        'INDEX IF NOT EXISTS noah_compute_review_group',
        'TABLE IF NOT EXISTS noah_compute_review_events',
        'INDEX IF NOT EXISTS noah_compute_review_history',
        'TABLE IF NOT EXISTS noah_compute_review_quota_adjustments',
        'INDEX IF NOT EXISTS noah_compute_review_quota_period',
        'INDEX IF NOT EXISTS noah_compute_review_quota_source',
      ];
      assert.equal(statements.length, schemaObjects.length);
      for (const [index, statement] of statements.entries()) {
        assert.ok(statement.startsWith(`CREATE ${schemaObjects[index]} `));
        assert.match(statement, /^[^;]+;$/);
        assert.doesNotMatch(statement.replaceAll('ON DELETE CASCADE', ''), /\b(?:INSERT|UPDATE|DELETE|DROP)\b/i);
      }
      // Only a later matching contract renewal may attach a pending quota adjustment.
      const expectedTrigger = `CREATE TRIGGER IF NOT EXISTS noah_compute_review_quota_renewal
        AFTER UPDATE OF period_start,period_end,status,closed,subscription_id,checked_at ON noah_compute_subscriptions
        WHEN NEW.closed=0 AND NEW.status IN ('active','ending') AND NEW.checked_at>=NEW.period_start AND NEW.checked_at<NEW.period_end
        BEGIN
          UPDATE noah_compute_review_quota_adjustments SET period_start=NEW.period_start
          WHERE period_start IS NULL AND contract_attempt=NEW.attempt AND provider_subscription=NEW.subscription_id
            AND recorded_at<NEW.period_end AND EXISTS (SELECT 1 FROM noah_compute_review_jobs b
            WHERE b.job_id=noah_compute_review_quota_adjustments.job_id AND b.owner_scope=NEW.owner_scope AND b.period_end<=NEW.period_start
            AND b.environment=json_array(NEW.mode,NEW.stripe_account));
        END;`;
      assert.equal(trigger.replace(/\s+/g, ' '), expectedTrigger.replace(/\s+/g, ' '));
    } else if (name === '0099_noah_bunshin.sql') {
      assert.equal([...sql.matchAll(/^CREATE (?:UNIQUE )?(?:TABLE|INDEX) IF NOT EXISTS /gm)].length, 25);
      assert.doesNotMatch(sql, /\b(?:ALTER TABLE|CREATE TRIGGER|DROP TABLE)\b/i);
    } else if (name === '0072_noah_akira_market.sql' || name === '0081_noah_point_market.sql' || name === '0082_noah_characters.sql' || name === '0086_noah_supports.sql' || name === '0087_noah_forecast_prizes.sql' || name === '0088_noah_cabins.sql' || name === '0094_noah_hands.sql' || name === '0096_noah_identity_seals.sql') {
      // The Akira ledger, title and forecast-league migration only adds schema. Its triggers
      // guard its own rows: the trigger body may only refuse a write (RAISE) and never changes data.
      const created = [...sql.matchAll(/CREATE (?:UNIQUE )?(?:TABLE|INDEX|TRIGGER)( IF NOT EXISTS)? [a-z0-9_]+/g)];
      assert.equal(created.length, { '0081_noah_point_market.sql': 8, '0082_noah_characters.sql': 9, '0086_noah_supports.sql': 3, '0087_noah_forecast_prizes.sql': 6, '0088_noah_cabins.sql': 8, '0094_noah_hands.sql': 20, '0096_noah_identity_seals.sql': 13 }[name] ?? 55);
      for (const match of created) assert.equal(match[1], ' IF NOT EXISTS', match[0]);
      const bodies = [...sql.matchAll(/\bBEGIN\b([\s\S]*?)\bEND;/g)].map(match => match[1].trim());
      assert.equal(bodies.length, { '0081_noah_point_market.sql': 4, '0082_noah_characters.sql': 2, '0086_noah_supports.sql': 0, '0087_noah_forecast_prizes.sql': 4, '0088_noah_cabins.sql': 2, '0094_noah_hands.sql': 8, '0096_noah_identity_seals.sql': 8 }[name] ?? 11);
      // 0090 は、一意の索引に当たる行を、REPLACE の前に黙って捨てる trigger（RAISE(IGNORE)）も持つ。どちらも行を変えない。
      for (const body of bodies) assert.match(body, name === '0094_noah_hands.sql' ? /^SELECT RAISE\((?:ABORT, ?'[^']+'|IGNORE)\);$/ : /^SELECT RAISE\(ABORT, ?'[^']+'\);$/);
      assert.doesNotMatch(
        sql.replace(/^\s*--(?!>).*$/gm, '').replace(/BEFORE (?:INSERT|UPDATE|DELETE) ON [a-z0-9_]+/g, ''),
        /\b(?:INSERT|UPDATE|DELETE|DROP)\b/i,
      );
    } else {
      assert.doesNotMatch(sql, /\b(?:INSERT|UPDATE|DELETE|DROP)\b/i);
    }
    for (const match of sql.matchAll(/CREATE (?:UNIQUE )?(TABLE|INDEX|TRIGGER)(?: IF NOT EXISTS)? ([a-z_]+)/g)) {
      assert.ok(await db.prepare('SELECT 1 FROM sqlite_master WHERE type=? AND name=?').bind(match[1].toLowerCase(), match[2]).first(), match[2]);
    }
  }
  // The cloud operations migration guards writes with triggers, so it is checked
  // separately: every table, index and trigger it creates must reach the database.
  {
    const sql = readMain('0058_cloud_operations.sql');
    const created = [...sql.matchAll(/CREATE (?:UNIQUE )?(TABLE|INDEX|TRIGGER)(?: IF NOT EXISTS)? ([a-z0-9_]+)/g)];
    assert.ok(created.some(match => match[1] === 'TRIGGER'));
    for (const match of created) {
      assert.ok(await db.prepare('SELECT 1 FROM sqlite_master WHERE type=? AND name=?').bind(match[1].toLowerCase(), match[2]).first(), match[2]);
    }
  }
  // The Eve fund forecast migration (0070) protects its own rows with triggers. Every object it creates
  // must reach the database, and the triggers may only refuse a write (RAISE); they never change data.
  {
    const sql = readMain('0070_eve_fund_forecasts.sql');
    const created = [...sql.matchAll(/CREATE (?:UNIQUE )?(TABLE|INDEX|TRIGGER)(?: IF NOT EXISTS)? ([a-z0-9_]+)/g)];
    assert.deepEqual(created.map(match => match[2]), ['eve_fund_forecasts', 'eve_fund_forecasts_open', 'eve_fund_forecasts_due', 'eve_fund_forecasts_no_delete', 'eve_fund_forecasts_frozen']);
    for (const match of created) {
      assert.ok(await db.prepare('SELECT 1 FROM sqlite_master WHERE type=? AND name=?').bind(match[1].toLowerCase(), match[2]).first(), match[2]);
    }
    const bodies = [...sql.matchAll(/\bBEGIN\b([\s\S]*?)\bEND;/g)].map(match => match[1].trim());
    assert.equal(bodies.length, 2);
    for (const body of bodies) assert.match(body, /^SELECT RAISE\(ABORT, ?'[^']+'\);$/);
    assert.doesNotMatch(sql.replace(/BEFORE (?:UPDATE|DELETE) ON eve_fund_forecasts/g, ''), /\b(?:INSERT|UPDATE|DELETE|DROP)\b/i);
  }
  // The Eve learning gate migration (0072) only adds its three tables and one index. It never writes or drops.
  {
    const sql = readMain('0074_eve_learning_gate.sql');
    const created = [...sql.matchAll(/CREATE (?:UNIQUE )?(TABLE|INDEX|TRIGGER)(?: IF NOT EXISTS)? ([a-z0-9_]+)/g)];
    assert.deepEqual(created.map(match => match[2]), ['eve_learning_consents', 'eve_learning_consents_owner', 'eve_learning_decisions', 'eve_learning_batches']);
    for (const match of created) {
      assert.ok(await db.prepare('SELECT 1 FROM sqlite_master WHERE type=? AND name=?').bind(match[1].toLowerCase(), match[2]).first(), match[2]);
    }
    assert.doesNotMatch(sql.replace(/^--.*$/gm, ''), /\b(?:INSERT|UPDATE|DELETE|DROP|ALTER)\b/i);
  }
  // The referral migration (0104) only adds its tables, indexes and two triggers. The triggers may only refuse a write.
  {
    const sql = readMain('0104_noah_referrals.sql').replace(/^--(?!>).*$/gm, '');
    const created = [...sql.matchAll(/CREATE (?:UNIQUE )?(TABLE|INDEX|TRIGGER) IF NOT EXISTS ([a-z0-9_]+)/g)];
    assert.deepEqual(created.map(match => match[2]), ['noah_referral_codes', 'noah_referral_links', 'noah_referral_links_referrer', 'noah_referral_links_fixed',
      'noah_referral_rewards', 'noah_referral_rewards_once', 'noah_referral_rewards_line', 'noah_referral_rewards_owner', 'noah_referral_rewards_direct']);
    for (const match of created) {
      assert.ok(await db.prepare('SELECT 1 FROM sqlite_master WHERE type=? AND name=?').bind(match[1].toLowerCase(), match[2]).first(), match[2]);
    }
    const bodies = [...sql.matchAll(/\bBEGIN\b([\s\S]*?)\bEND;/g)].map(match => match[1].trim());
    assert.equal(bodies.length, 2);
    for (const body of bodies) assert.match(body, /^SELECT RAISE\(ABORT, ?'[^']+'\);$/);
    assert.doesNotMatch(sql.replace(/BEFORE (?:INSERT|UPDATE) ON noah_referral_[a-z]+/g, ''), /\b(?:INSERT|UPDATE|DELETE|DROP|ALTER)\b/i);
  }
  assert.equal(Number((await db.prepare(
    'SELECT created_at FROM __drizzle_migrations ORDER BY created_at DESC LIMIT 1',
  ).first()).created_at), 4102444800108);
  // 速い便（0098）は noah_compute_pool_jobs に 2 列を足すだけ。既定は今のまま（ふつう・上乗せ 0）。
  {
    const columns = (await db.prepare('PRAGMA table_info(noah_compute_pool_jobs)').all()).results;
    const speed = columns.find((column) => column.name === 'speed');
    const surcharge = columns.find((column) => column.name === 'surcharge_bps');
    assert.equal(speed?.dflt_value, "'normal'");
    assert.equal(speed?.notnull, 1);
    assert.equal(surcharge?.dflt_value, '0');
    assert.equal(surcharge?.notnull, 1);
    const sql = readMain('0098_noah_compute_express.sql');
    assert.deepEqual(sql.split('--> statement-breakpoint').map((part) => part.trim().split(/\s+/).slice(0, 6).join(' ')), [
      'ALTER TABLE noah_compute_pool_jobs ADD COLUMN speed', 'ALTER TABLE noah_compute_pool_jobs ADD COLUMN surcharge_bps',
    ]);
    // Applying the lineage again changes nothing: the migrator records 0098 and skips it.
    const before = (await db.prepare("SELECT sql FROM sqlite_master WHERE name='noah_compute_pool_jobs'").first()).sql;
    await migrate(drizzle(db), { migrationsFolder: mainFolder });
    assert.equal((await db.prepare("SELECT sql FROM sqlite_master WHERE name='noah_compute_pool_jobs'").first()).sql, before);
  }
  // 任せ方の知らせ（0103）は、列 4 つ・索引 1 つ・表 1 つを足すだけ。もう一度流しても、定義は変わらない。
  {
    const sql = readMain('0103_noah_trust_notify.sql');
    assert.deepEqual(sql.replace(/^--(?!>).*$/gm, '').split('--> statement-breakpoint').map((part) => part.trim().split(/\s+/).slice(0, 6).join(' ')), [
      'ALTER TABLE noah_trust_settings ADD COLUMN quiet', 'ALTER TABLE noah_trust_requests ADD COLUMN quiet', 'ALTER TABLE noah_trust_requests ADD COLUMN digest', 'ALTER TABLE noah_trust_requests ADD COLUMN notified_at',
      'CREATE INDEX IF NOT EXISTS noah_trust_requests_unrung', 'CREATE TABLE IF NOT EXISTS noah_trust_digests',
    ]);
    const definitions = async () => (await db.prepare("SELECT type, name, sql FROM sqlite_master WHERE name LIKE 'noah_trust_%' ORDER BY name").all()).results;
    const before = await definitions();
    assert.ok(before.some((row) => row.name === 'noah_trust_digests') && before.some((row) => row.name === 'noah_trust_requests_unrung'));
    await migrate(drizzle(db), { migrationsFolder: mainFolder });
    assert.deepEqual(await definitions(), before);
  }
  // しまう・戻す（0110）は noah_character_items に、空でもよい列を 1 つ足すだけ。もう一度流しても、定義は変わらない。
  {
    const stored = (await db.prepare('PRAGMA table_info(noah_character_items)').all()).results.find((column) => column.name === 'stored_at');
    assert.deepEqual([stored?.type, stored?.notnull, stored?.dflt_value], ['INTEGER', 0, null]);
    assert.equal(readMain('0110_noah_character_stored.sql').replace(/^--.*$/gm, '').trim(), 'ALTER TABLE noah_character_items ADD COLUMN stored_at INTEGER;');
    const schema = async () => (await db.prepare('SELECT type,name,sql FROM sqlite_master ORDER BY type,name').all()).results;
    const before = await schema();
    await migrate(drizzle(db), { migrationsFolder: mainFolder });
    assert.deepEqual(await schema(), before);
  }
  // 続けて任せる Agent の順番（0115）は、4 列と 1 つの索引を足すだけ。もう一度流しても、定義は変わらない。
  {
    const sql = readMain('0115_noah_standing_turns.sql').replace(/^--(?!>).*$/gm, '');
    assert.deepEqual(sql.split('--> statement-breakpoint').map((part) => part.trim().split(/\s+/).slice(0, 6).join(' ')), [
      'ALTER TABLE noah_standing_agents ADD COLUMN closed_ok', 'ALTER TABLE noah_standing_agents ADD COLUMN closed_checked_at',
      'ALTER TABLE noah_standing_agents ADD COLUMN polled_at', 'ALTER TABLE noah_standing_messages ADD COLUMN follows',
      'CREATE INDEX IF NOT EXISTS noah_standing_agents_closed',
    ]);
    const shape = async () => (await db.prepare("SELECT name, sql FROM sqlite_master WHERE tbl_name IN ('noah_standing_agents','noah_standing_messages') ORDER BY name").all()).results;
    const before = await shape();
    await migrate(drizzle(db), { migrationsFolder: mainFolder });
    assert.deepEqual(await shape(), before);
  }
  // 開かれない時の知らせ方（0116）は、2 列を足すだけ。初めは day と 0。
  {
    const sql = readMain('0116_noah_standing_digest.sql').replace(/^--(?!>).*$/gm, '');
    assert.deepEqual(sql.split('--> statement-breakpoint').map((part) => part.trim().split(/\s+/).slice(0, 6).join(' ')), [
      'ALTER TABLE noah_standing_agents ADD COLUMN digest', 'ALTER TABLE noah_standing_agents ADD COLUMN pause_when_unseen',
    ]);
    const columns = (await db.prepare('PRAGMA table_info(noah_standing_agents)').all()).results;
    assert.deepEqual(['digest', 'pause_when_unseen'].map((name) => columns.find((column) => column.name === name)).map((c) => [c?.dflt_value, c?.notnull]), [["'day'", 1], ['0', 1]]);
  }
  assert.equal(JSON.parse(readFileSync(mainFolder+'meta/_journal.json', 'utf8')).entries.find(e=>e.tag==='0031_owner_workspace_schema_recovery').when,4102444800003);
});
