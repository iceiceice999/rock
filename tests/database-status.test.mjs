import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import test from 'node:test';
import {
  buildDatabaseStatus,
  renderDatabaseStatus,
  serializeDatabaseStatus,
} from '../scripts/database-status.mjs';

void test('database status inventories every boundary and keeps production readback explicit', () => {
  const report = buildDatabaseStatus();
  const project = JSON.parse(
    readFileSync(
      new URL('../data/project-status.json', import.meta.url),
      'utf8',
    ),
  );
  const taskStatus = Object.fromEntries(
    project.tasks.map(({ id, status }) => [id, status]),
  );
  assert.equal(report.summary.boundaryCount, 6);
  assert.equal(report.summary.tableCount, 422);
  for (const table of ['distribution_assignments','distribution_lots','distribution_addresses','distribution_plans','distribution_occurrences']) {
    assert.deepEqual(report.boundaries.filter(boundary=>boundary.tables.includes(table)).map(b=>b.id),['operator-dock-d1'],table);
  }
  assert.equal(report.summary.sourceVerifiedCount, 6);
  assert.equal(report.summary.currentProductionReadbackCount, 0);
  assert.equal(taskStatus.SKY07, 'in_progress');
  assert.equal(taskStatus.WEB01, 'blocked');
  assert.equal(report.projectProgress.blocked, 1);
  assert.equal(
    report.boundaries.find(({ id }) => id === 'web-d1').deployment
      .deploymentStatus,
    'OWNER_ACCESS_BLOCKED',
  );
  assert.equal(report.webSchema.tableCount, 345);
  assert.equal(report.webSchema.migrationCount, 117);
  for (const name of ['cloud_usage_records', 'cloud_admission_probes', 'cloud_execution_timings']) {
    assert.ok(report.webSchema.tables.includes(name), name);
  }
  assert.ok(report.webSchema.tables.includes('sim_bindings'));
  assert.ok(report.webSchema.tables.includes('noah_agent_availability'));
  assert.ok(report.webSchema.tables.includes('noah_first_earnings'));
  assert.ok(report.webSchema.tables.includes('noah_first_earning_runs'));
  for (const name of ['noah_compute_devices', 'noah_compute_jobs', 'noah_compute_delegation_fences', 'noah_compute_subscriptions', 'noah_compute_review_jobs', 'noah_compute_review_events', 'noah_compute_review_quota_adjustments', 'noah_reward_scenarios',
    'noah_compute_point_ops', 'noah_compute_point_lots', 'noah_compute_point_entries', 'noah_compute_point_gifts',
    'noah_compute_pool_jobs', 'noah_compute_pool_lots', 'noah_compute_pool_runs', 'noah_compute_pool_hosts',
    'noah_work_members', 'noah_work_orders', 'noah_work_lots', 'noah_work_tasks', 'noah_work_decisions', 'noah_work_contributions',
    'eve_fund_forecasts', 'eve_model_shelf', 'eve_step_prices', 'eve_step_shadow', 'eve_telegram_links', 'eve_telegram_turns']) {
    assert.deepEqual(report.boundaries.filter(boundary => boundary.tables.includes(name)).map(boundary => boundary.id), ['web-d1'], name);
    assert.ok(report.webSchema.tables.includes(name), name);
  }
  assert.ok(report.webSchema.tables.includes('esim_go_profile_status_events'));
  assert.ok(report.webSchema.tables.includes('esim_ios_install_declarations'));
  for (const name of ['sky_linux_service_documents','sky_linux_service_receipts','rockstar_service_setups']) { assert.ok(report.webSchema.tables.includes(name)); assert.ok(report.webSchema.sourceOnlyTables.includes(name)); }
  assert.ok(report.webSchema.tables.includes('sky_library_items'));
  assert.ok(report.webSchema.tables.includes('eve_runtime_presence'));
  for (const name of ['noah_agent_uploads', 'noah_instances', 'noah_runner_devices', 'noah_runner_commands', 'noah_intake_sources', 'noah_intake_candidates', 'noah_intake_checks', 'noah_intake_families', 'noah_probe_hosts']) assert.ok(report.webSchema.tables.includes(name), name);
  for (const name of ['noah_agent_comments', 'noah_agent_crowns', 'noah_maintenance_requests']) assert.ok(report.webSchema.tables.includes(name), name);
  assert.ok(report.webSchema.tables.includes('sky_feed_history_events'));
  assert.ok(
    report.webSchema.tables.includes('sky_feed_personalization_settings'),
  );
  assert.ok(report.webSchema.tables.includes('esim_cloud_access_keys'));
  assert.ok(report.webSchema.tables.includes('sky_code_repositories'));
  assert.ok(report.webSchema.tables.includes('sky_code_commits'));
  assert.ok(report.webSchema.tables.includes('rockstar_entitlement_events'));
  assert.ok(report.webSchema.tables.includes('remote_ai_rate_cards'));
  assert.ok(report.webSchema.tables.includes('remote_ai_text_executions'));
  assert.ok(report.webSchema.tables.includes('remote_ai_text_inputs'));
  assert.ok(report.webSchema.tables.includes('remote_ai_text_send_claims'));
  assert.ok(report.webSchema.tables.includes('a2a_live_usage_snapshots'));
  assert.ok(report.webSchema.tables.includes('a2a_price_quote_consent_events'));
  assert.ok(report.webSchema.tables.includes('sky_package_runtime_bindings'));
  assert.ok(report.webSchema.tables.includes('rockstar_device_authorizations'));
  assert.ok(report.webSchema.tables.includes('rockstar_device_sessions'));
  assert.ok(report.webSchema.tables.includes('jennifer_plan_revisions'));
  assert.ok(report.webSchema.tables.includes('jennifer_task_attempts'));
  assert.ok(report.webSchema.tables.includes('jennifer_passkey_credentials'));
  assert.ok(report.webSchema.tables.includes('jennifer_passkey_sessions'));
  // 定期便の有料の同意と、締めた月の訂正（drizzle/0071_noah_teikibin_consents.sql）は、Web D1 の表。
  for (const name of ['noah_teikibin_plan_consents', 'noah_teikibin_corrections']) {
    assert.deepEqual(report.boundaries.filter(boundary => boundary.tables.includes(name)).map(boundary => boundary.id), ['web-d1'], name);
  }
  // 定期便の入金の元と、最初の入金の証拠（drizzle/0102_noah_income_evidence.sql）は、Web D1 の表。
  for (const name of ['noah_teikibin_entry_origins', 'noah_first_earning_receipts']) {
    assert.deepEqual(report.boundaries.filter(boundary => boundary.tables.includes(name)).map(boundary => boundary.id), ['web-d1'], name);
  }
  // 任せ方のまとめを送った印（drizzle/0103_noah_trust_notify.sql）は、Web D1 の表。
  assert.deepEqual(report.boundaries.filter(boundary => boundary.tables.includes('noah_trust_digests')).map(boundary => boundary.id), ['web-d1']);
  // 紹介の番号・記録・お礼（drizzle/0104_noah_referrals.sql）は、Web D1 の表。
  for (const name of ['noah_referral_codes', 'noah_referral_links', 'noah_referral_rewards']) {
    assert.deepEqual(report.boundaries.filter(boundary => boundary.tables.includes(name)).map(boundary => boundary.id), ['web-d1'], name);
  }
  // リンクのページの、二重を防ぐ指紋（drizzle/0107_noah_link_page_uses.sql）は、Web D1 の表。
  assert.deepEqual(report.boundaries.filter(boundary => boundary.tables.includes('noah_link_page_uses')).map(boundary => boundary.id), ['web-d1']);
  // 応援した人の段（drizzle/0108_noah_supporters.sql）は、Web D1 の表。
  for (const name of ['noah_supporter_perks', 'noah_supporter_requests', 'noah_supporter_names']) {
    assert.deepEqual(report.boundaries.filter(boundary => boundary.tables.includes(name)).map(boundary => boundary.id), ['web-d1'], name);
  }
  // 負の台帳の記録と、公開の同意の数（drizzle/0114_noah_pain_records.sql）は、Web D1 の表。
  for (const name of ['noah_pain_records', 'noah_pain_consent_epochs']) {
    assert.deepEqual(report.boundaries.filter(boundary => boundary.tables.includes(name)).map(boundary => boundary.id), ['web-d1'], name);
  }
  // 分身の足し（drizzle/0117_noah_bunshin_scale.sql）は、Web D1 の表。
  for (const name of ['noah_bunshin_source_claims', 'noah_bunshin_model_days', 'noah_bunshin_gate_openings', 'noah_bunshin_statement_points', 'noah_bunshin_question_askers', 'noah_bunshin_source_speakers']) {
    assert.deepEqual(report.boundaries.filter(boundary => boundary.tables.includes(name)).map(boundary => boundary.id), ['web-d1'], name);
  }
  // 「仕事を作る」の仕事・予約・返事の印は、まだ並びに入れない（drizzle-pending/0119_noah_create.sql）。
  for (const name of ['noah_create_runs', 'noah_create_posts', 'noah_create_replies']) {
    assert.deepEqual(report.boundaries.filter(boundary => boundary.tables.includes(name)).map(boundary => boundary.id), [], name);
  }
  // 登録エージェントの続き（drizzle/0120_noah_registration_agent.sql）は、Web D1 の表。
  for (const name of ['noah_identity_seal_notices', 'noah_identity_permits']) {
    assert.deepEqual(report.boundaries.filter(boundary => boundary.tables.includes(name)).map(boundary => boundary.id), ['web-d1'], name);
  }
  // 定期便の「送った」の印と、戻ってきた振込（drizzle/0144_noah_teikibin_sent.sql）は、Web D1 の表。
  // 銀行で送る前に置く「送る予定」と、その終わり（drizzle/0145_noah_teikibin_send_claims.sql）も、同じ。
  for (const name of ['noah_teikibin_sent_marks', 'noah_teikibin_sent_returns', 'noah_teikibin_send_claims', 'noah_teikibin_send_claim_ends']) {
    assert.deepEqual(report.boundaries.filter(boundary => boundary.tables.includes(name)).map(boundary => boundary.id), ['web-d1'], name);
  }
  // Dove の箱と端末（drizzle/0095_noah_hand_dispatches.sql）は、Web D1 の表。
  // Eve が作り終えた Agent の成績（drizzle/0109_eve_build_results.sql）は、Web D1 の表。
  assert.deepEqual(report.boundaries.filter(boundary => boundary.tables.includes('eve_build_results')).map(boundary => boundary.id), ['web-d1']);
  // 学習の入口の同意・判定・束（drizzle/0074_eve_learning_gate.sql）は、Web D1 の表。
  for (const name of ['eve_learning_consents', 'eve_learning_decisions', 'eve_learning_batches']) {
    assert.deepEqual(report.boundaries.filter(boundary => boundary.tables.includes(name)).map(boundary => boundary.id), ['web-d1'], name);
  }
  // Eye で変えたカードのアイコン（drizzle/0105_noah_eye_icons.sql）は、Web D1 の表。
  for (const name of ['noah_eye_icons']) {
    assert.deepEqual(report.boundaries.filter(boundary => boundary.tables.includes(name)).map(boundary => boundary.id), ['web-d1'], name);
  }
  // 自分たちが作って一般へ出す Agent の段（drizzle/0106_noah_agent_stages.sql）は、Web D1 の表。
  assert.deepEqual(report.boundaries.filter(boundary => boundary.tables.includes('noah_agent_stages')).map(boundary => boundary.id), ['web-d1']);
  // Eye の言葉の頼みの数と前の返事（drizzle/0118_noah_eye_asks.sql）は、Web D1 の表。
  assert.deepEqual(report.boundaries.filter(boundary => boundary.tables.includes('noah_eye_asks')).map(boundary => boundary.id), ['web-d1']);
  for (const name of ['noah_inbox_items', 'noah_inbox_keys', 'noah_sns_provider_quota', 'noah_sns_x_opt_outs']) {
    assert.deepEqual(report.boundaries.filter(boundary => boundary.tables.includes(name)).map(boundary => boundary.id), ['web-d1'], name);
  }
  // 合わせて生んだ記録（0122）・生まれの記録の台帳（0123）・今いる個体の表（0124）・作者が「親にしてよい」と決めた印（0125）は、Web D1 の表。
  // 応募の採点の途中の仕事と台帳（drizzle/0121_noah_proposal_scoring.sql）は、Web D1 の表。
  for (const name of ['noah_proposal_scorings', 'noah_proposal_ledger']) {
    assert.deepEqual(report.boundaries.filter(boundary => boundary.tables.includes(name)).map(boundary => boundary.id), ['web-d1'], name);
  }
  for (const name of ['noah_gene_births', 'noah_agent_births', 'noah_agent_census', 'noah_gene_permissions']) {
    assert.deepEqual(report.boundaries.filter(boundary => boundary.tables.includes(name)).map(boundary => boundary.id), ['web-d1'], name);
  }
  // SNS の予約投稿（drizzle/0126_noah_sns_posts.sql）は、Web D1 の表。
  assert.deepEqual(report.boundaries.filter(boundary => boundary.tables.includes('noah_sns_posts')).map(boundary => boundary.id), ['web-d1']);
  // ホームの並び「ランキング」の集計（drizzle/0143_noah_rank_counts.sql）は、Web D1 の表。
  for (const name of ['noah_rank_counts', 'noah_rank_rollups']) {
    assert.deepEqual(report.boundaries.filter(boundary => boundary.tables.includes(name)).map(boundary => boundary.id), ['web-d1'], name);
  }
  // 応募の鍵・委任状の範囲・期限の知らせの印（drizzle/0140_noah_hand_applications.sql）は、Web D1 の表。
  for (const name of ['noah_hand_applications', 'noah_hand_mandate_scopes', 'noah_hand_mandate_notices']) {
    assert.deepEqual(report.boundaries.filter(boundary => boundary.tables.includes(name)).map(boundary => boundary.id), ['web-d1'], name);
  }
  // 受注の後の手（drizzle/0141_noah_hand_after.sql）は、Web D1 の表。
  for (const name of ['noah_hand_after_items', 'noah_hand_payments']) {
    assert.deepEqual(report.boundaries.filter(boundary => boundary.tables.includes(name)).map(boundary => boundary.id), ['web-d1'], name);
  }
  // 稼ぐボタンの紙への同意（drizzle/0147_eve_earn_consents.sql）は、Web D1 の表。
  assert.deepEqual(report.boundaries.filter(boundary => boundary.tables.includes('eve_earn_consents')).map(boundary => boundary.id), ['web-d1']);
  // 作業票415。既存の運転に従属する回と出来事だけを追加する。
  for (const name of ['noah_standing_blueprint_runs', 'noah_standing_blueprint_events']) {
    assert.ok(report.webSchema.tables.includes(name), name);
    assert.deepEqual(report.boundaries.filter((b) => b.tables.includes(name)).map((b) => b.id), ['web-d1'], name);
  }
  assert.equal(report.webSchema.latestMigration, '0153_eve_telegram.sql');
  assert.equal(report.webSchema.accidentalDuplicateCount, 0);
  assert.equal(report.webSchema.publishedConvergenceDeclarations, 25);
  assert.equal(report.webSchema.marketplaceRelationGuardCount, 8);
  assert.deepEqual(
    report.webSchema.domains.map(({ id, tableCount }) => [id, tableCount]),
    [
      ['core', 46],
      ['sky', 261],
      ['marketplace', 7],
      ['csv', 5],
      ['business', 26],
    ],
  );
  assert.equal(
    report.boundaries.flatMap(({ tables }) => tables).length,
    report.summary.tableCount,
  );
});

void test('generated database status files match their canonical inputs', () => {
  const report = buildDatabaseStatus();
  assert.equal(
    readFileSync(
      new URL('../data/database-status.json', import.meta.url),
      'utf8',
    ),
    serializeDatabaseStatus(report),
  );
  assert.equal(
    readFileSync(
      new URL('../docs/database-status.md', import.meta.url),
      'utf8',
    ),
    renderDatabaseStatus(report),
  );
});
