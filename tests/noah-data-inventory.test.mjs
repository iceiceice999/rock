// Eye の「データ」の欄と、集めているデータの台帳（R-noah-eye-14・W-noah-eye-7）の試験。偽の R2 と、手元の記憶の中の D1 だけで確かめる。
import test from 'node:test';
import assert from 'node:assert/strict';
import { DatabaseSync } from 'node:sqlite';
import { readFileSync, readdirSync } from 'node:fs';
import { d1 } from './fixtures/noah/sns.mjs';
import { NOAH_DATA_FEW, NOAH_DATA_INVENTORY, loadNoahDataView, noahDataMissing, noahDataView } from '../lib/noah-data-inventory.ts';
import { noahHomeSignalKey } from '../lib/noah-home-signals.ts';
import { closedNoahEye, createNoahEyeService } from '../lib/noah-eye-api.ts';
import { createNoahEyeStore } from '../lib/noah-eye-store.ts';
import { drawEyeData, eyeDataLines } from '../lib/eye/data-panel.ts';
import { noahReviewerAccess } from '../lib/noah-reviewer.ts';
import { startEyeKit } from '../lib/eye/kit.ts';
import { eyeKeyHash, eyeNewKey } from '../lib/eye/publish.ts';
import { eyeShown, installEyeDom } from './fixtures/noah/eye-dom.mjs';

const NOW = Date.UTC(2026, 11, 25, 5, 0, 0); // 日本の 14 時
const ROOT = new URL('../', import.meta.url), source = path => readFileSync(new URL(path, ROOT), 'utf8');
const row = (rows, id) => rows.find(item => item.id === id);
function bucket(files) {
  const object = key => key in files ? { uploaded: new Date(NOW), text: async () => typeof files[key] === 'string' ? files[key] : JSON.stringify(files[key]) } : null;
  return { get: async key => object(key), head: async key => object(key) };
}
const people = (n, extra = {}) => Array.from({ length: n }, (_, i) => ({ person: `secret-person-${i}`, want: 'secret-want', routeKey: 'secret-route', accepted: true, at: NOW - i, ...extra }));

void test('台帳: 全部の行に 7 つの項目があり、最初の 4 つの仕組みが入っている', () => {
  for (const item of NOAH_DATA_INVENTORY) {
    assert.deepEqual(Object.keys(item).sort(), ['consent', 'expires', 'id', 'item', 'places', 'purpose', 'source']);
    for (const key of ['id', 'source', 'item', 'purpose', 'expires']) assert.ok(item[key].trim(), `${item.id}.${key}`);
    assert.equal(typeof item.consent, 'boolean');
    assert.ok(item.places.length > 0);
    for (const place of item.places) assert.ok(['R2', 'D1'].includes(place.store) && place.name);
  }
  assert.equal(new Set(NOAH_DATA_INVENTORY.map(item => item.id)).size, NOAH_DATA_INVENTORY.length);
  assert.deepEqual([...new Set(NOAH_DATA_INVENTORY.map(item => item.source))], ['ホームの数', '収益 Agent', '困りごとの台帳', '集めた Agent の一覧', 'Eve が頼みを作る列', '友だちの紹介', 'Agent の応援', '仕事を作る', 'SNS の予約投稿', '稼ぐボタン', 'こどもの Ark', 'Agent を貸す', 'Eve の Telegram 相談']);
});

void test('出す形: 5 より少ない件数・人数は「少ない」。数えていない物は null。余計な項目は写さない', () => {
  const at = (measure) => row(noahDataView({ 'pain-records': measure }), 'pain-records');
  assert.equal(NOAH_DATA_FEW, 5);
  for (const count of [0, 1, 4]) assert.equal(at({ count, last: NOW }).count, 'few');
  assert.equal(at({ count: 5, last: NOW }).count, 5);
  assert.equal(at({ count: 100, people: 4, last: NOW }).count, 'few', '件数が多くても、人が 4 人なら少ない');
  assert.equal(at({ count: 100, people: 5, last: NOW }).count, 100);
  assert.equal(at({ count: 5, last: NOW }).last, '2026-12-25 14:00');
  for (const bad of [null, undefined, { count: null, last: null }, { count: Number.NaN, last: null }, { count: -1, last: null }, { count: 9, people: 'x', last: null }]) assert.equal(at(bad).count, null);
  assert.equal(at({ count: 9, last: 'secret-text' }).last, null);
  const all = noahDataView({ 'pain-records': { count: 9, last: NOW, person: 'secret-person', body: 'secret-body', query: 'secret-query' } });
  assert.equal(all.length, NOAH_DATA_INVENTORY.length, '台帳の全部の行が出る');
  assert.doesNotMatch(JSON.stringify(all), /secret/);
  for (const item of all) assert.deepEqual(Object.keys(item).sort(), ['consent', 'count', 'expires', 'id', 'item', 'last', 'places', 'purpose', 'source']);
});

void test('数える: 今ある置き場所から件数と最後の時刻だけを出し、人の番号・本文・検索した言葉は 0', async () => {
  const rows = await loadNoahDataView({ now: NOW, db: null, bucket: bucket({
    [noahHomeSignalKey('2026-12-25')]: { homeOpen: 3, homeCard: 1, search: 0, searchZero: 0, zeroTopics: {}, query: 'secret-query' },
    [noahHomeSignalKey('2026-12-24')]: { homeOpen: 7, homeCard: 1, search: 8, searchZero: 2, zeroTopics: {} },
    'noah/pain-ledger/v1.json': { records: people(6) },
    'noah/collection/v1/github.json': { collectedAt: NOW - 60_000, items: Array.from({ length: 12 }, () => ({ name: 'secret-name', author: 'secret-author' })) },
    'noah-private/eve-revenue/v1/operation': { key: 'k', body: 'secret-body' },
  }) });
  assert.deepEqual([row(rows, 'home-open').count, row(rows, 'home-open').last], [10, '2026-12-25']);
  assert.deepEqual([row(rows, 'home-card').count, row(rows, 'home-card').last], ['few', '2026-12-25']);
  assert.deepEqual([row(rows, 'home-search').count, row(rows, 'home-search').last], [8, '2026-12-24']);
  assert.equal(row(rows, 'home-search-zero').count, 'few');
  assert.deepEqual([row(rows, 'pain-records').count, row(rows, 'pain-records').last], [6, '2026-12-25 14:00']);
  assert.deepEqual([row(rows, 'collected-agents').count, row(rows, 'collected-agents').last], [12, '2026-12-25 13:59']);
  assert.deepEqual([row(rows, 'revenue-operation').count, row(rows, 'revenue-operation').last], [null, '2026-12-25 14:00'], '暗号の中は開かない');
  assert.doesNotMatch(JSON.stringify(rows), /secret/);
});

void test('困りごとの台帳: D1 に行があれば D1、表が無い・空の時は R2。足し合わせない', async t => {
  const sql = new DatabaseSync(':memory:'); t.after(() => sql.close());
  const { db } = d1(sql), r2 = bucket({ 'noah/pain-ledger/v1.json': { records: people(6) } });
  const pain = async () => row(await loadNoahDataView({ now: NOW, db, bucket: r2 }), 'pain-records');
  assert.equal((await pain()).count, 6);
  sql.exec('CREATE TABLE noah_pain_records (person TEXT, want TEXT, route_key TEXT, day TEXT, accepted INTEGER, evidence TEXT, expected_minor INTEGER, at INTEGER, open_consent_version TEXT)');
  assert.equal((await pain()).count, 6);
  const insert = sql.prepare("INSERT INTO noah_pain_records (person, want, route_key, day, at) VALUES (?, 'w', ?, 'd', ?)");
  for (let i = 0; i < 9; i++) insert.run(`p${i % 4}`, `r${i}`, NOW + i);
  assert.equal((await pain()).count, 'few', '9 件でも 4 人');
  insert.run('p9', 'r9', NOW);
  assert.equal((await pain()).count, 10);
  const failing = { prepare: () => ({ first: async () => { throw new Error('D1 is busy'); } }) };
  assert.equal(row(await loadNoahDataView({ now: NOW, db: failing, bucket: r2 }), 'pain-records').count, null, 'D1 が読めない時に、R2 の古い数を出さない');
});

void test('読めない・壊れた物があっても、全部の行を出し、数を作らない', async () => {
  const broken = { get: async () => { throw new Error('R2'); }, head: async () => { throw new Error('R2'); } };
  for (const from of [{ bucket: null, db: null }, { bucket: broken, db: null }, { bucket: bucket({ 'noah/pain-ledger/v1.json': '{', 'noah/collection/v1/x.json': 'null' }) }]) {
    const rows = await loadNoahDataView({ now: NOW, ...from });
    assert.equal(rows.length, NOAH_DATA_INVENTORY.length);
    for (const id of ['pain-records', 'collected-agents', 'revenue-operation']) assert.equal(row(rows, id).count, null);
  }
});

/**
 * 台帳を作る前からある R2 の置き場所（まだ台帳に入れていない。2026-12-25）。
 * 新しい置き場所は、ここではなく lib/noah-data-inventory.ts に足す。
 */
const BEFORE = [
  'eve/need-requests/', 'noah-external/v1/', 'noah-private/inbox/', 'noah-private/profile-handle/', 'noah-private/profile-link/', 'noah-private/profile-share/',
  'noah-private/v1/', 'noah-public-activity/v1/', 'noah-seal/v1/', 'noah/covers/', 'noah/drafts/', 'noah/pin-review/', 'noah/private/', 'noah/releases/',
];
/**
 * 台帳を作る前からある D1 の表（db/schema.ts。まだ台帳に入れていない。2026-12-25）。
 * 新しい表が人のデータを集める物なら、ここではなく lib/noah-data-inventory.ts の台帳に足す。そうでない表だけ、ここに足す。
 */
const BEFORE_D1 = new Set(`
  a2a_live_usage_snapshots a2a_price_quote_consent_events a2a_usage_receipts agent_delegation_artifacts agent_delegation_broker_authorizations
  agent_delegation_budget_pools agent_delegation_budget_reservations agent_delegation_events agent_delegation_inputs agent_delegations
  automation_fund_memberships automation_funds book_records cloud_admission_probes cloud_execution_timings cloud_usage_records coconala_team_cases
  csv_billing_accounts csv_job_events csv_jobs csv_monthly_fees csv_trial_payments devices esim_cloud_access_keys esim_device_entitlements
  esim_device_gateway_challenges esim_device_gateway_keys esim_device_install_challenges esim_device_install_receipts esim_go_profile_status_events
  esim_ios_install_declarations esim_provider_orders esim_provider_profile_bindings esim_provider_webhook_inbox eve_build_events eve_conversations
  eve_device_commands eve_device_jobs eve_device_presence eve_fund_forecasts eve_learning_batches eve_learning_consents eve_learning_decisions
  eve_memory_terms eve_messages eve_model_shelf eve_runtime_presence eve_step_prices eve_step_shadow fund_plans jennifer_passkey_challenges
  jennifer_passkey_credentials jennifer_passkey_events jennifer_passkey_sessions jennifer_plan_revisions jennifer_task_attempts job_events jobs
  marketplace_approvals marketplace_assets marketplace_events marketplace_positions marketplace_proposals marketplace_receipts marketplace_reservations
  mercari_revenue_plans noah_agent_availability noah_agent_comments noah_agent_crowns noah_agent_drafts noah_agent_invite_claims noah_agent_invites
  noah_agent_parents noah_agent_uploads noah_akira_care noah_akira_care_log noah_akira_collections noah_akira_entries noah_akira_lines
  noah_akira_listings noah_akira_moves noah_akira_party_marks noah_akira_payouts noah_akira_people noah_akira_statements noah_akira_titles
  noah_akira_trades noah_akira_wants noah_ark_children noah_ark_rings noah_asks noah_board_follows noah_board_pins noah_boards noah_bunshin_checks
  noah_bunshin_gates noah_bunshin_owners noah_bunshin_pairs noah_bunshin_questions noah_bunshin_sources noah_bunshin_statements noah_cabin_listings
  noah_cabin_series noah_cabin_trades noah_cabins noah_character_items noah_character_worn noah_compute_chain_payloads noah_compute_delegation_fences
  noah_compute_devices noah_compute_jobs noah_compute_point_entries noah_compute_point_gifts noah_compute_point_lots noah_compute_point_ops
  noah_compute_pool_hosts noah_compute_pool_jobs noah_compute_pool_lots noah_compute_pool_runs noah_compute_review_events noah_compute_review_jobs
  noah_compute_review_quota_adjustments noah_compute_subscriptions noah_connections noah_discovery_candidates noah_discovery_sources
  noah_discovery_versions noah_draft_objects noah_draft_storage_scans noah_egg_draws noah_egg_pity noah_egg_ticket_grants noah_egg_tickets noah_eye_keys
  noah_eye_ops noah_feed_preferences noah_first_earning_receipts noah_first_earning_runs noah_first_earnings noah_forecast_prizes noah_hand_brakes
  noah_hand_calls noah_hand_devices noah_hand_dispatches noah_hand_postings noah_hand_runs noah_identity_handovers noah_identity_seals noah_inbox_items
  noah_inbox_keys noah_instances noah_intake_candidates noah_intake_checks noah_intake_families noah_intake_sources noah_league_forecasts
  noah_link_page_stats noah_maintenance_requests noah_mandates noah_package_connections noah_package_evidence noah_package_steps noah_packages
  noah_pin_hidden noah_pin_rollups noah_pin_stats noah_point_accounts noah_point_markets noah_point_orders noah_port_days noah_probe_hosts
  noah_puzzle_progress noah_recommendation_settings noah_result_contributions noah_reward_lens_sets noah_reward_scenarios noah_runner_commands
  noah_runner_devices noah_shelf_daily noah_shelf_seen noah_sns_accounts noah_sns_events noah_sns_model_usage noah_sns_provider_quota noah_sns_rules
  noah_sns_x_opt_outs noah_standing_agents noah_standing_events noah_standing_memory noah_standing_messages noah_standing_timers noah_supports
  noah_teikibin_contributions noah_teikibin_corrections noah_teikibin_entries noah_teikibin_entry_origins noah_teikibin_lines noah_teikibin_months
  noah_teikibin_people noah_teikibin_plan_consents noah_trial_channel_packages noah_trial_channels noah_trial_entries noah_trial_reach
  noah_trial_reports noah_trust_requests noah_trust_settings noah_work_contributions noah_work_decisions noah_work_lots noah_work_members
  noah_work_orders noah_work_tasks noah_x_like_jobs noah_x_like_subscriptions remote_ai_rate_cards remote_ai_text_executions remote_ai_text_inputs
  remote_ai_text_send_claims rockstar_a2a_broker_devices rockstar_a2a_broker_enrollment_challenges rockstar_account_enrollments
  rockstar_account_passwords rockstar_account_rate_limits rockstar_account_sessions rockstar_accounts rockstar_device_authorizations
  rockstar_device_sessions rockstar_entitlement_events rockstar_entitlement_issuer_deliveries rockstar_entitlement_issuer_rate_limits
  rockstar_service_entitlements rockstar_service_setups sim_bindings sky_a2a_agent_connections sky_activation_codes sky_agent_settings sky_campus_edges
  sky_campus_items sky_campus_profiles sky_campus_reports sky_campus_tag_events sky_campus_tags sky_cloud_monthly_events sky_cloud_monthly_invoices
  sky_cloud_monthly_items sky_code_commits sky_code_repositories sky_commerce_events sky_commerce_offers sky_commerce_orders sky_commerce_sellers
  sky_communities sky_community_editions sky_community_installs sky_community_keys sky_community_members sky_connections sky_developer_tokens
  sky_feature_additions sky_feed_history_events sky_feed_personalization_settings sky_hosted_monthly_events sky_hosted_monthly_tests sky_hub_plugins
  sky_library_items sky_linux_service_documents sky_linux_service_receipts sky_monthly_sandbox_invoices sky_monthly_sandbox_quotes
  sky_monthly_sandbox_usage sky_package_runtime_bindings sky_provider_connections sky_recurring_charges sky_recurring_contracts
  sky_remote_ai_rate_limits sky_social_follows sky_social_posts sky_social_profiles sky_social_reactions sky_tool_events sky_tool_grants
  sky_tool_package_reviews sky_tool_packages sky_tool_submissions sky_x_accounts sky_x_feed_state sky_x_oauth_states tool_controls tool_runs work_jobs
`.trim().split(/\s+/u));
/**
 * 台帳と同じ日（2026-12-25）に、ほかの作業が足した表。上の表の仲間で、上と同じく、まだ台帳に入れていない。
 * 仲間: 解約の受け付け（esim_*）・作り終えた物の成績（人の番号は無い）・出す段・分身・Eye・投函口・リンクのページ（人を示す物は無い）・包んだ鍵・まとめを送った印・遺伝子の生まれの記録と作者の印（0122〜0125）・ホームのランキングの集計（0143。Agent ごとの人数だけで、人を示す物は無い）・定期便の送った印と、戻ってきた振込と、送る予定（0144・0145。人の番号を持つ。定期便のほかの表と同じ扱い）・応募の鍵と委任状の範囲と期限の知らせの印（0140。noah_mandates と noah_hand_calls の仲間。応募の文と相手の名前は無い）・受注の後の返信と納品の 1 件と、照合が済んだ着金（0141。noah_hand_dispatches と noah_first_earning_receipts の仲間。文は暗号だけ、着金の番号は鍵つきの印だけ）。
 */
for (const name of `
  esim_cancellations eve_build_results noah_agent_stages noah_bunshin_gate_openings noah_bunshin_model_days noah_bunshin_question_askers
  noah_bunshin_source_claims noah_bunshin_source_speakers noah_bunshin_statement_points noah_eye_asks noah_eye_icons noah_identity_permits
  noah_identity_seal_notices noah_link_page_uses noah_owner_key_wraps noah_proposal_ledger noah_proposal_scorings noah_trust_digests
  noah_agent_births noah_agent_census noah_gene_births noah_gene_permissions noah_rank_counts noah_rank_rollups
  noah_teikibin_sent_marks noah_teikibin_sent_returns noah_teikibin_send_claims noah_teikibin_send_claim_ends
  noah_hand_applications noah_hand_mandate_notices noah_hand_mandate_scopes noah_hand_after_items noah_hand_payments noah_agent_serials noah_referral_link_stats noah_referral_code_stops
`.trim().split(/\s+/u)) BEFORE_D1.add(name);
/** コードにある R2 の鍵の頭（「noah…/名前/」「eve…/名前/」で始まる文字。鍵の版などは、その後ろ）。 */
const r2Places = text => [...text.matchAll(/['"`]((?:noah|eve)[a-z-]*\/[a-z0-9-]+\/)([^'"`$\s]*)/gu)].map(([, head, rest]) => ({ store: 'R2', name: head + rest }));
/** D1 の表の全部。名前では絞らない（絞ると、新しい名前の表を見落とす）。 */
const d1Places = text => [...text.matchAll(/sqliteTable\(\s*(?:['"`]([^'"`]+)['"`])?/gu)].map(([, name]) => ({ store: 'D1', name: name ?? '（名前を読み取れない表）' }));
const unlisted = places => noahDataMissing(places).filter(place => place.store === 'R2' ? !BEFORE.some(name => place.name.startsWith(name)) : !BEFORE_D1.has(place.name));

void test('置き場所の一覧と台帳: 台帳に無い置き場所が増えたら気づく', () => {
  const files = ['lib', 'app/api'].flatMap(dir => readdirSync(new URL(dir, ROOT), { recursive: true }).filter(name => /\.tsx?$/u.test(name)).map(name => `${dir}/${String(name)}`));
  const found = files.filter(file => file !== 'lib/noah-data-inventory.ts').flatMap(file => r2Places(source(file)));
  for (const name of ['noah/home-signals/', 'noah/collection/', 'noah-private/eve-revenue/']) assert.ok(found.some(place => place.name.startsWith(name)), `読み取り方が ${name} を見つける`);
  assert.deepEqual(unlisted(found), [], '新しい R2 の置き場所があります。lib/noah-data-inventory.ts の NOAH_DATA_INVENTORY に 1 行足してください');
  const tables = d1Places(source('db/schema.ts'));
  for (const name of ['noah_pain_records', 'noah_eye_ops', 'tool_runs']) assert.ok(tables.some(place => place.name === name), `読み取り方が ${name} を見つける`);
  assert.deepEqual(unlisted(tables).map(place => place.name), [], '新しい D1 の表があります。人のデータを集める表なら、lib/noah-data-inventory.ts の NOAH_DATA_INVENTORY に 1 行足す。そうでなければ、この試験の BEFORE_D1 に足す');
  const revenuePlaces = row(NOAH_DATA_INVENTORY, 'revenue-operation').places;
  for (const name of ['noah_standing_blueprint_runs', 'noah_standing_blueprint_events'])
    assert.ok(revenuePlaces.some(place => place.store === 'D1' && place.name === name), `収益 Agent の運転記録に ${name} を登録する`);
  // 気づける事そのもの
  assert.deepEqual(unlisted(r2Places("put(`noah/voice-notes/v1/${id}.json`)")), [{ store: 'R2', name: 'noah/voice-notes/v1/' }]);
  assert.deepEqual(unlisted(d1Places("sqliteTable('noah_pain_records', {}) sqliteTable(\n  'noah_pain_notes', {})")), [{ store: 'D1', name: 'noah_pain_notes' }]);
  assert.deepEqual(unlisted(d1Places("sqliteTable('noah_voice_notes', {}) sqliteTable(NAME, {}) sqliteTable('noah_eye_ops', {})")).map(place => place.name),
    ['noah_voice_notes', '（名前を読み取れない表）'], '今までに無い名前の表も、名前を式で書いた表も、素通りさせない');
});

void test('運営者だけ: 運営者には行、鍵を持つ人・だれでもない人・閉じている時は、数える前に断る', async () => {
  let signedIn = null, counted = 0;
  const store = new Proxy({}, { get() { throw new Error('store'); } });
  const deps = { open: true, store, owner: async () => signedIn, data: async () => { counted++; return noahDataView({}); } };
  const call = (service, headers = {}) => service.handle(new Request('https://noah.test/api/noah/eye?data=1', { headers }));
  for (const headers of [{}, { 'X-Noah-Eye-Key': 'ek1.' + 'k'.repeat(43) }]) assert.equal((await call(createNoahEyeService(deps), headers)).status, 404);
  assert.equal('rows' in await (await call(closedNoahEye())).json(), false);
  assert.equal('rows' in await (await call(createNoahEyeService({ ...deps, open: false }))).json(), false);
  assert.equal(counted, 0);
  signedIn = { owner: 'secret-owner', name: 'secret-name' };
  const response = await call(createNoahEyeService(deps)), body = await response.json();
  assert.equal(response.status, 200);
  assert.match(response.headers.get('cache-control'), /private, no-store/);
  assert.equal(body.rows.length, NOAH_DATA_INVENTORY.length);
  assert.doesNotMatch(JSON.stringify(body), /secret/);
});

void test('運営者でない人: サインインなし・ふつうの利用者・鍵を持つ人の、どの読み方の答えにも、データの行・件数・最後に入った時刻・人数が無い', async t => {
  const sql = new DatabaseSync(':memory:'); t.after(() => sql.close()); sql.exec(source('drizzle/0093_noah_eye.sql'));
  const store = createNoahEyeStore({ db: d1(sql).db }), key = eyeNewKey();
  await store.insertKey({ id: '00000000-0000-4000-8000-000000000002', keyHash: await eyeKeyHash(key), label: 'Invited', audience: 'guest', mode: 'publish', createdBy: 'operator', createdAt: NOW, expiresAt: NOW + 86_400_000, revokedAt: null, lastUsedAt: null });
  const rows = noahDataView(Object.fromEntries(NOAH_DATA_INVENTORY.map((item, i) => [item.id, { count: 987_001 + i, people: 987_101, last: NOW }])));
  let account = '', counted = 0;
  // 運営者かどうかは、本番の lib/noah-operator.ts と同じく、登録した人の一覧（lib/noah-reviewer.ts）で決める。
  const owner = async request => {
    const access = noahReviewerAccess(async () => account, 'operator'); await access.authenticate(request);
    return account && access.reviewers.includes(account) ? { owner: account, name: null } : null;
  };
  const service = createNoahEyeService({ open: true, store, now: () => NOW, owner, data: async () => { counted++; return rows; } });
  const ask = (query, headers = {}) => service.handle(new Request('https://noah.test/api/noah/eye' + query, { headers }));
  account = 'operator';
  assert.deepEqual((await (await ask('?data=1')).json()).rows, rows, '運営者には出る（見張る相手が、本当に入っている）');
  assert.equal(counted, 1);
  const kept = NOAH_DATA_INVENTORY.flatMap(item => [item.id, item.item, item.purpose, ...item.places.map(place => place.name)]);
  for (const [who, id, headers] of [['サインインなし', '', {}], ['ふつうの利用者', 'member', {}], ['ブラウザだけの本人', 'noah-browser:x', {}], ['鍵を持つ人', '', { 'X-Noah-Eye-Key': key }]]) {
    account = id;
    for (const query of ['', '?data=1', '?data=1&who=1', '?who=1', '?who=1&data=0', '?page=/noah', '?page=/noah&data=1', '?path=/eye&data=1']) {
      const response = await ask(query, headers), text = await response.text(), at = `${JSON.stringify(who)} ${query}`;
      if (query.startsWith('?data=1')) assert.deepEqual([response.status, JSON.parse(text)], [404, { error: 'not_found' }], at);
      for (const word of kept) assert.equal(text.includes(word), false, `${at}: ${word}`);
      assert.doesNotMatch(text, /987\d{3}|2026-12-25|"(?:count|people|last|places|purpose)"/u, at);
    }
  }
  assert.equal(counted, 1, '運営者でない人の時は、数える所まで行かない');
});

/** 欄を描くのに要る所だけの、偽の要素。 */
function pane() {
  const make = () => ({ kids: [], text: '', className: '', setAttribute() {}, appendChild(kid) { this.kids.push(kid); }, get textContent() { return this.text + this.kids.map(kid => kid.textContent).join('\n'); }, set textContent(value) { this.text = value; this.kids = []; } });
  const node = make(); node.ownerDocument = { createElement: make }; return node;
}

void test('欄: 台帳の全部の行を描く。運営者でなくなった後に届いた行は描かない。読めない時はそう出す', async () => {
  const node = pane(), rows = noahDataView({ 'home-open': { count: 1234, last: '2026-12-25' }, 'home-card': { count: 2, last: null } });
  await drawEyeData(node, () => true, async () => rows);
  for (const item of NOAH_DATA_INVENTORY) for (const text of [item.source, item.item, item.purpose, item.expires, item.places[0].name]) assert.ok(node.textContent.includes(text), text);
  assert.match(eyeDataLines(rows[0])[0], /^1,234 件・最後に入った時: 2026-12-25$/);
  assert.match(eyeDataLines(rows[1])[0], /^少ない・/);
  assert.match(eyeDataLines(rows[2])[0], /^まだ数えていません・/);
  const late = pane(); await drawEyeData(late, () => false, async () => rows);
  assert.doesNotMatch(late.textContent, /ホームの数/);
  const failed = pane(); await drawEyeData(failed, () => true, async () => null);
  assert.match(failed.textContent, /読めませんでした/);
});

/* ── Eye の本体（lib/eye/kit.ts）を丸ごと動かす。通信の先は、本物の入口（lib/noah-eye-api.ts）と、記憶の中の D1。 ── */
const EYE_DDL = source('drizzle/0093_noah_eye.sql');
const SECRET_BUCKET = {
  [noahHomeSignalKey('2026-12-25')]: { homeOpen: 1234, homeCard: 1, search: 8, searchZero: 2, zeroTopics: {}, query: 'secret-query' },
  'noah/pain-ledger/v1.json': { records: people(6, { body: 'secret-body' }) },
  'noah/collection/v1/github.json': { collectedAt: NOW, items: Array.from({ length: 12 }, () => ({ name: 'secret-name', author: 'secret-author' })) },
};
async function eye(t, { signedIn = false, keyMode = null, key = '', open = true, publish = true, audience = 'guest' } = {}) {
  const sql = new DatabaseSync(':memory:'); t.after(() => sql.close()); sql.exec(EYE_DDL);
  const store = createNoahEyeStore({ db: d1(sql).db });
  if (keyMode) {
    key = eyeNewKey();
    await store.insertKey({ id: '00000000-0000-4000-8000-000000000001', keyHash: await eyeKeyHash(key), label: 'Invited', audience, mode: keyMode, createdBy: 'secret-owner', createdAt: NOW, expiresAt: NOW + 86_400_000, revokedAt: null, lastUsedAt: null });
  }
  const world = { signedIn, dataAsked: 0, hold: /** @type {Promise<void> | null} */ (null) };
  const service = createNoahEyeService({
    open, store, now: () => NOW, owner: async () => world.signedIn ? { owner: 'secret-owner', name: 'Sample' } : null,
    data: () => loadNoahDataView({ now: NOW, db: null, bucket: bucket(SECRET_BUCKET) }),
  });
  let waiting = 0;
  const dom = installEyeDom({ url: 'https://noah.test/eye', fetch: async (path, init) => {
    const url = new URL(path, 'https://noah.test'), data = url.searchParams.has('data');
    waiting++;
    try {
      if (data) world.dataAsked++;
      const answer = await service.handle(new Request(url, { method: init.method, headers: init.headers, body: init.body }));
      if (data && world.hold) { waiting--; try { await world.hold; } finally { waiting++; } } // 答えが遅れて届く時
      return answer;
    } finally { waiting--; }
  } });
  t.after(() => dom.restore());
  const kit = startEyeKit({ audience, door: false, path: '/noah', publish, key, navigate() {}, exit() {} });
  t.after(() => kit.stop());
  const root = dom.document.querySelector('#eye-host').shadowRoot, $ = text => root.querySelector(text);
  /** 通信が全部終わって、描き終わるまで待つ。 */
  const settle = async () => { for (let calm = 0; calm < 10; calm++) { await new Promise(done => setImmediate(done)); if (waiting) calm = 0; } };
  const press = node => { assert.ok(eyeShown(node), '見えている物だけを押せる'); node.click(); };
  const tab = () => root.querySelectorAll('#panel [data-tab]').find(node => node.textContent === 'データ');
  /** 横の欄のうち、見えている物。 */
  const panes = () => root.querySelectorAll('#panel .pane').filter(eyeShown);
  /** 隠れている物も入れた、横の欄の全部の文字。 */
  const everything = () => root.querySelectorAll('.pane').map(node => node.textContent).join('\n');
  return { world, root, $, settle, press, tab, panes, everything };
}
const hasRows = text => NOAH_DATA_INVENTORY.some(item => text.includes(item.item) || text.includes(item.purpose));

void test('Eye の本体: 運営者には「データ」が鍵の欄の前に出て、押すと台帳の全部の行が出る', async t => {
  const { world, root, $, settle, press, tab, panes, everything } = await eye(t, { signedIn: true });
  assert.ok(tab(), '押す所がある');
  assert.equal(tab().hidden, true, '立場が分かるまでは隠れている');
  await settle();
  press($('#bChg')); await settle();
  const order = root.querySelectorAll('#panel [data-tab]').filter(eyeShown), keyTab = $('[data-tab="key"]');
  assert.ok(order.includes(tab()), '「データ」が出ている');
  assert.ok(order.includes(keyTab), '鍵の欄も出ている');
  assert.equal(order.indexOf(tab()), order.indexOf(keyTab) - 1, '「データ」は鍵の欄のすぐ前');
  assert.equal(world.dataAsked, 0, '押すまでは、台帳を取りに行かない');
  assert.equal(hasRows(everything()), false);

  press(tab()); await settle();
  assert.equal(world.dataAsked, 1);
  assert.equal(tab().getAttribute('aria-pressed'), 'true');
  assert.equal(panes().length, 1, 'ほかの欄は隠れる');
  const text = panes()[0].textContent;
  for (const item of NOAH_DATA_INVENTORY) for (const part of [item.source, item.item, item.purpose, item.expires, ...item.places.map(place => place.name)]) assert.ok(text.includes(part), part);
  assert.match(text, /1,234 件・最後に入った時: 2026-12-25/);
  assert.match(text, /12 件・最後に入った時: 2026-12-25 14:00/);
  assert.doesNotMatch(root.textContent, /secret/, '人の番号・本文・検索した言葉は、Eye のどこにも無い');

  press(keyTab); await settle();
  assert.equal(panes().length, 1);
  assert.equal(hasRows(panes()[0].textContent), false, 'ほかの欄を開くと、台帳は見えない');
});

for (const [who, options, loc] of /** @type {[string, object, boolean][]} */ ([
  ['訪問者', {}, false], ['すぐ公開の鍵の人', { keyMode: 'publish' }, true], ['承認待ちの鍵の人', { keyMode: 'approval' }, true], ['違う鍵の人', { key: `ek1.${'k'.repeat(43)}` }, false],
  ['公開の設定が閉じている時の運営者', { signedIn: true, open: false }, false], ['頁に公開の印が無い時の運営者', { signedIn: true, publish: false }, false],
])) void test(`Eye の本体: ${who}には「データ」が出ず、無理に押しても、台帳を取りに行かず、行も出ない`, async t => {
  const { world, root, $, settle, press, tab, panes, everything } = await eye(t, options);
  await settle();
  assert.equal($('.loc').classList.contains('live'), loc, '立場が、思った通りに読めている');
  press($('#bChg')); await settle();
  assert.equal(panes().length, 1, '横の欄は開いている');
  assert.equal(eyeShown(tab()), false);
  tab().click(); await settle();
  assert.equal(eyeShown(tab()), false);
  assert.equal(panes().length, 0);
  assert.equal(world.dataAsked, 0);
  assert.equal(hasRows(everything()), false);
  assert.doesNotMatch(root.textContent, /secret/);
});

void test('Eye の本体: 運営者でなくなったら、押す所が隠れ、出ていた行も消える', async t => {
  const { world, $, settle, press, tab, everything } = await eye(t, { signedIn: true });
  await settle(); press($('#bChg')); await settle(); press(tab()); await settle();
  assert.equal(hasRows(everything()), true);
  world.signedIn = false;
  press($('[data-tab="chg"]')); await settle(); // 「変更」の欄を開くと、立場を読み直す
  assert.equal(eyeShown(tab()), false);
  assert.equal(hasRows(everything()), false, '隠すだけでなく、行そのものを消す');
});

void test('Eye の本体: 台帳の答えが、運営者でなくなった後に届いても、行を出さない', async t => {
  const { world, $, settle, press, tab, everything } = await eye(t, { signedIn: true });
  await settle(); press($('#bChg')); await settle();
  let release; world.hold = new Promise(done => { release = done; });
  press(tab()); await settle();
  assert.equal(world.dataAsked, 1);
  world.signedIn = false;
  press($('[data-tab="chg"]')); await settle();
  assert.equal(eyeShown(tab()), false);
  release(); await settle();
  assert.equal(hasRows(everything()), false);
});

void test('Eye の本体: 台帳の中身は、ブラウザへ配る file に入れない（型だけを読む）', () => {
  assert.doesNotMatch(source('lib/eye/data-panel.ts'), /^import (?!type)/mu);
});
