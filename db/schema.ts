import {
  sqliteTable,
  text,
  integer,
  real,
  index,
  uniqueIndex,
  unique,
  check,
  primaryKey,
  foreignKey,
} from 'drizzle-orm/sqlite-core';
import { sql } from 'drizzle-orm';

export const cloudUsageRecords = sqliteTable('cloud_usage_records', {
  id: text('id').primaryKey().notNull(),
  userId: text('user_id'),
  observedAt: integer('observed_at').notNull(),
  usageJson: text('usage_json').notNull(),
  priceVersion: text('price_version').notNull(),
  costUsd: real('cost_usd'),
}, (t) => [
  index('idx_cloud_usage_observed_at').on(t.observedAt),
  check('cloud_usage_observed_at_check', sql`${t.observedAt} >= 0`),
  check('cloud_usage_json_check', sql`json_valid(${t.usageJson})`),
  check('cloud_usage_cost_check', sql`${t.costUsd} >= 0`),
]);

export const cloudAdmissionProbes = sqliteTable('cloud_admission_probes', {
  slotAt: integer('slot_at').primaryKey().notNull(),
  observedAt: integer('observed_at').notNull(),
  statusCode: integer('status_code'),
  latencyMs: integer('latency_ms').notNull(),
  ok: integer('ok').notNull(),
}, (t) => [
  check('cloud_probe_slot_check', sql`${t.slotAt} >= 0 AND ${t.slotAt} % 300000 = 0`),
  check('cloud_probe_observed_check', sql`${t.observedAt} >= ${t.slotAt} AND ${t.observedAt} < ${t.slotAt} + 300000`),
  check('cloud_probe_status_check', sql`${t.statusCode} BETWEEN 100 AND 599`),
  check('cloud_probe_latency_check', sql`${t.latencyMs} >= 0`),
  check('cloud_probe_ok_check', sql`${t.ok} IN (0, 1)`),
]);

export const cloudExecutionTimings = sqliteTable('cloud_execution_timings', {
  source: text('source').notNull(),
  executionId: text('execution_id').notNull(),
  admittedAt: integer('admitted_at').notNull(),
  firstResultAt: integer('first_result_at'),
}, (t) => [
  primaryKey({ columns: [t.source, t.executionId] }),
  index('idx_cloud_execution_admitted_at').on(t.admittedAt),
  check('cloud_execution_source_check', sql`${t.source} IN ('remote_text', 'a2a', 'free_cloud')`),
  check('cloud_execution_result_check', sql`${t.firstResultAt} >= ${t.admittedAt}`),
]);

export const noahDiscoverySources = sqliteTable('noah_discovery_sources', {
  id: text('id').primaryKey(), leaseId: text('lease_id'), leaseUntil: integer('lease_until').notNull().default(0),
  nextRunAt: integer('next_run_at').notNull().default(0), lastAttemptAt: integer('last_attempt_at'), lastSuccessAt: integer('last_success_at'),
  etag: text('etag'), cursorKey: text('cursor_key'), errorCode: text('error_code'), failureCount: integer('failure_count').notNull().default(0),
  observed: integer('observed').notNull().default(0), withdrawn: integer('withdrawn').notNull().default(0), requestCount: integer('request_count').notNull().default(0),
}, t => [check('noah_discovery_source_provider', sql`${t.id} IN ('github','huggingface')`)]);
export const noahDiscoveryCandidates = sqliteTable('noah_discovery_candidates', {
  id: text('id').primaryKey(), provider: text('provider').notNull(), externalId: text('external_id').notNull(), repository: text('repository').notNull(), digest: text('digest').notNull(),
  state: text('state').notNull(), revision: integer('revision').notNull(), firstSeenAt: integer('first_seen_at').notNull(), changedAt: integer('changed_at').notNull(), checkedAt: integer('checked_at').notNull(),
}, t => [uniqueIndex('noah_discovery_candidates_provider_id').on(t.provider,t.externalId),index('noah_discovery_candidates_refresh').on(t.provider,t.state,t.checkedAt,t.id),index('noah_discovery_candidates_latest').on(t.state,t.changedAt,t.id),check('noah_discovery_candidate_provider',sql`${t.provider} IN ('github','huggingface')`),check('noah_discovery_candidate_state',sql`${t.state} IN ('active','withdrawn')`)]);
export const noahDiscoveryVersions = sqliteTable('noah_discovery_versions', {
  candidateId: text('candidate_id').notNull().references(()=>noahDiscoveryCandidates.id), revision: integer('revision').notNull(), digest: text('digest').notNull(),
  metadataJson: text('metadata_json').notNull(), state: text('state').notNull(), observedAt: integer('observed_at').notNull(),
}, t => [primaryKey({columns:[t.candidateId,t.revision]}),index('noah_discovery_versions_snapshot').on(t.candidateId,t.observedAt,t.revision),check('noah_discovery_version_state',sql`${t.state} IN ('active','withdrawn')`)]);

export const noahRecommendationSettings = sqliteTable('noah_recommendation_settings', {
  ownerId: text('owner_id').primaryKey(), revision: integer('revision').notNull(),
  historyEnabled: integer('history_enabled').notNull().default(0), historySince: integer('history_since').notNull().default(0),
  runtime: text('runtime').notNull().default('any'), updatedAt: integer('updated_at').notNull(),
}, t => [check('noah_recommendation_revision',sql`${t.revision}>=1`),check('noah_recommendation_history',sql`${t.historyEnabled} IN (0,1)`),check('noah_recommendation_runtime',sql`${t.runtime} IN ('any','headless','local-model','codex')`)]);

export const noahFeedPreferences = sqliteTable('noah_feed_preferences', {
  ownerId: text('owner_id').notNull(),
  kind: text('kind').notNull(),
  subject: text('subject').notNull(),
  createdAt: integer('created_at').notNull(),
}, table => [primaryKey({ columns: [table.ownerId, table.kind, table.subject] }),
  check('noah_feed_preference_kind', sql`${table.kind} IN ('follow','hide','interest','personalize')`),
  check('noah_feed_preference_subject', sql`length(${table.subject}) BETWEEN 1 AND 160`)]);

export const skyLibraryItems = sqliteTable('sky_library_items', {
  userId: text('user_id').notNull(),
  tool: text('tool').notNull(),
  savedAt: integer('saved_at').notNull(),
}, (table) => [uniqueIndex('idx_sky_library_owner_tool').on(table.userId, table.tool)]);

export const skyFeedPersonalizationSettings = sqliteTable(
  'sky_feed_personalization_settings',
  {
    userId: text('user_id').primaryKey(),
    enabled: integer('enabled', { mode: 'boolean' }).notNull().default(false),
    consentVersion: text('consent_version').notNull(),
    algorithmVersion: text('algorithm_version').notNull(),
    updatedAt: integer('updated_at').notNull(),
  },
);

export const skyFeedHistoryEvents = sqliteTable(
  'sky_feed_history_events',
  {
    id: text('id').notNull(),
    userId: text('user_id').notNull(),
    sessionId: text('session_id').notNull(),
    tool: text('tool').notNull(),
    eventType: text('event_type').notNull(),
    occurredAt: integer('occurred_at').notNull(),
    dwellMs: integer('dwell_ms'),
    position: integer('position'),
    createdAt: integer('created_at').notNull(),
  },
  (table) => [
    primaryKey({ columns: [table.userId, table.id] }),
    index('idx_sky_feed_history_owner_time').on(table.userId, table.occurredAt),
    index('idx_sky_feed_history_owner_tool').on(
      table.userId,
      table.tool,
      table.occurredAt,
    ),
  ],
);

export const skyCommerceSellers = sqliteTable('sky_commerce_sellers', {
  id: text('id').primaryKey(),
  userId: text('user_id').notNull(),
  mode: text('mode').notNull(),
  accountId: text('account_id'),
  createdAt: integer('created_at').notNull(),
}, (table) => [
  uniqueIndex('idx_sky_commerce_seller_owner').on(table.userId, table.mode),
  uniqueIndex('idx_sky_commerce_seller_account').on(table.accountId),
]);

export const skyCommerceOffers = sqliteTable('sky_commerce_offers', {
  packageKey: text('package_key').notNull(),
  sellerUserId: text('seller_user_id').notNull(),
  mode: text('mode').notNull(),
  manifestSha256: text('manifest_sha256').notNull(),
  amountMinor: integer('amount_minor').notNull(),
  currency: text('currency').notNull(),
  revision: integer('revision').notNull(),
  active: integer('active').notNull(),
  termsUrl: text('terms_url').notNull(),
  refundPolicy: text('refund_policy').notNull(),
  updatedAt: integer('updated_at').notNull(),
}, (table) => [uniqueIndex('idx_sky_commerce_offer_package').on(table.packageKey, table.mode)]);

export const skyCommerceOrders = sqliteTable('sky_commerce_orders', {
  id: text('id').primaryKey(),
  buyerUserId: text('buyer_user_id').notNull(),
  sellerUserId: text('seller_user_id').notNull(),
  mode: text('mode').notNull(),
  packageKey: text('package_key').notNull(),
  manifestSha256: text('manifest_sha256').notNull(),
  name: text('name').notNull(),
  amountMinor: integer('amount_minor').notNull(),
  commissionMinor: integer('commission_minor').notNull(),
  refundedMinor: integer('refunded_minor').notNull().default(0),
  currency: text('currency').notNull(),
  accountId: text('account_id').notNull(),
  offerRevision: integer('offer_revision').notNull(),
  termsUrl: text('terms_url').notNull(),
  refundPolicy: text('refund_policy').notNull(),
  status: text('status').notNull(),
  activeKey: text('active_key'),
  sessionId: text('session_id'),
  paymentIntentId: text('payment_intent_id'),
  checkoutUrl: text('checkout_url'),
  receiptUrl: text('receipt_url'),
  createdAt: integer('created_at').notNull(),
  updatedAt: integer('updated_at').notNull(),
}, (table) => [
  uniqueIndex('idx_sky_commerce_order_active').on(table.activeKey),
  uniqueIndex('idx_sky_commerce_order_session').on(table.sessionId),
  uniqueIndex('idx_sky_commerce_order_payment').on(table.paymentIntentId),
  index('idx_sky_commerce_order_buyer').on(table.buyerUserId, table.mode, table.createdAt),
  index('idx_sky_commerce_order_seller').on(table.sellerUserId, table.mode, table.createdAt),
]);

export const skyCommerceEvents = sqliteTable('sky_commerce_events', {
  id: text('id').primaryKey(),
  orderId: text('order_id').notNull(),
  status: text('status').notNull(),
  createdAt: integer('created_at').notNull(),
}, (table) => [index('idx_sky_commerce_event_order').on(table.orderId, table.createdAt)]);

export const fundPlans = sqliteTable('fund_plans', {
  userId: text('user_id').primaryKey(),
  plan: text('plan').notNull(),
  updatedAt: text('updated_at').notNull(),
});
export const toolRuns = sqliteTable(
  'tool_runs',
  {
    id: text('id').primaryKey(),
    userId: text('user_id').notNull(),
    tool: text('tool').notNull(),
    sample: integer('sample', { mode: 'boolean' }).notNull().default(false),
    transport: text('transport').notNull(),
    status: text('status').notNull(),
    durationMs: integer('duration_ms').notNull(),
    createdAt: text('created_at').notNull(),
  },
  (table) => [
    index('idx_tool_runs_user_created').on(table.userId, table.createdAt),
  ],
);

export const jobs = sqliteTable(
  'jobs',
  {
    id: text('id').primaryKey(),
    userId: text('user_id').notNull(),
    tool: text('tool').notNull(),
    transport: text('transport').notNull(),
    sample: integer('sample').notNull(),
    status: text('status').notNull(),
    inputBytes: integer('input_bytes').notNull(),
    outputBytes: integer('output_bytes'),
    durationMs: integer('duration_ms'),
    errorCode: text('error_code'),
    deviceId: text('device_id'),
    createdAt: integer('created_at').notNull(),
    startedAt: integer('started_at'),
    finishedAt: integer('finished_at'),
    deadline: integer('deadline').notNull(),
  },
  (table) => [
    index('idx_jobs_user_created').on(table.userId, table.createdAt),
    uniqueIndex('idx_jobs_one_active_user')
      .on(table.userId)
      .where(sql`${table.status} IN ('queued', 'running')`),
  ],
);
export const jobEvents = sqliteTable(
  'job_events',
  {
    id: integer('id').primaryKey({ autoIncrement: true }),
    jobId: text('job_id').notNull(),
    userId: text('user_id').notNull(),
    status: text('status').notNull(),
    createdAt: integer('created_at').notNull(),
  },
  (table) => [
    uniqueIndex('idx_events_job_status').on(table.jobId, table.status),
    index('idx_events_user').on(table.userId, table.id),
  ],
);
export const devices = sqliteTable(
  'devices',
  {
    id: text('id').primaryKey(),
    userId: text('user_id').notNull(),
    name: text('name').notNull(),
    status: text('status').notNull(),
    lastSeenAt: integer('last_seen_at').notNull(),
    createdAt: integer('created_at').notNull(),
  },
  (table) => [
    index('idx_devices_user_seen').on(table.userId, table.lastSeenAt),
  ],
);
export const toolControls = sqliteTable(
  'tool_controls',
  {
    userId: text('user_id').notNull(),
    tool: text('tool').notNull(),
    enabled: integer('enabled').notNull(),
    updatedAt: integer('updated_at').notNull(),
  },
  (table) => [
    uniqueIndex('idx_controls_user_tool').on(table.userId, table.tool),
  ],
);
export const bookRecords = sqliteTable(
  'book_records',
  {
    id: text('id').primaryKey(),
    userId: text('user_id').notNull(),
    kind: text('kind').notNull(),
    amount: integer('amount').notNull(),
    source: text('source').notNull(),
    occurredOn: text('occurred_on').notNull(),
    reversesId: text('reverses_id'),
    createdAt: integer('created_at').notNull(),
  },
  (table) => [
    index('idx_book_user_created').on(table.userId, table.createdAt),
    uniqueIndex('idx_book_reversal').on(table.reversesId),
  ],
);

export const workJobs = sqliteTable(
  'work_jobs',
  {
    id: text('id').primaryKey(),
    userId: text('user_id').notNull(),
    payload: text('payload').notNull(),
    revision: integer('revision').notNull().default(0),
    updatedAt: text('updated_at').notNull(),
  },
  (table) => [
    index('idx_work_jobs_user_updated').on(table.userId, table.updatedAt),
  ],
);

export const jenniferPlanRevisions = sqliteTable(
  'jennifer_plan_revisions',
  {
    id: text('id').primaryKey(),
    ownerUserId: text('owner_user_id').notNull(),
    rootJobId: text('root_job_id').notNull(),
    planId: text('plan_id').notNull(),
    revision: integer('revision').notNull(),
    planDigest: text('plan_digest').notNull(),
    parentPlanDigest: text('parent_plan_digest'),
    planJson: text('plan_json').notNull(),
    diffJson: text('diff_json').notNull().default('[]'),
    resolutionJson: text('resolution_json').notNull().default('[]'),
    state: text('state').notNull(),
    approvedBy: text('approved_by'),
    createdAt: integer('created_at').notNull(),
    updatedAt: integer('updated_at').notNull(),
  },
  (table) => [
    uniqueIndex('idx_jennifer_plan_root_revision').on(
      table.ownerUserId,
      table.rootJobId,
      table.revision,
    ),
    uniqueIndex('idx_jennifer_plan_digest').on(
      table.ownerUserId,
      table.planDigest,
    ),
    index('idx_jennifer_plan_owner_updated').on(table.ownerUserId, table.updatedAt),
  ],
);

export const jenniferPasskeyChallenges = sqliteTable(
  'jennifer_passkey_challenges',
  {
    id: text('id').primaryKey(),
    kind: text('kind').notNull(),
    userId: text('user_id'),
    challengeSha256: text('challenge_sha256').notNull(),
    requestKeySha256: text('request_key_sha256').notNull(),
    rpId: text('rp_id').notNull(),
    origin: text('origin').notNull(),
    createdAt: integer('created_at').notNull(),
    expiresAt: integer('expires_at').notNull(),
    consumedAt: integer('consumed_at'),
  },
  (table) => [
    uniqueIndex('idx_jennifer_passkey_challenge_hash').on(table.challengeSha256),
    index('idx_jennifer_passkey_challenge_expiry').on(table.expiresAt),
    check('jennifer_passkey_challenge_kind_check', sql`${table.kind} IN ('registration','authentication')`),
    check('jennifer_passkey_challenge_hash_check', sql`length(${table.challengeSha256}) = 64`),
    check('jennifer_passkey_challenge_request_key_check', sql`length(${table.requestKeySha256}) = 64`),
    index('idx_jennifer_passkey_challenge_rate').on(table.requestKeySha256, table.createdAt),
  ],
);

export const jenniferPasskeyCredentials = sqliteTable(
  'jennifer_passkey_credentials',
  {
    credentialId: text('credential_id').primaryKey(),
    userId: text('user_id').notNull(),
    publicKeyCose: text('public_key_cose').notNull(),
    signCount: integer('sign_count').notNull(),
    transportsJson: text('transports_json').notNull().default('[]'),
    label: text('label').notNull(),
    deviceType: text('device_type').notNull(),
    backedUp: integer('backed_up').notNull(),
    rpId: text('rp_id').notNull(),
    createdAt: integer('created_at').notNull(),
    lastUsedAt: integer('last_used_at'),
    revokedAt: integer('revoked_at'),
  },
  (table) => [
    index('idx_jennifer_passkey_owner').on(table.userId, table.createdAt),
    check('jennifer_passkey_counter_check', sql`${table.signCount} >= 0`),
    check('jennifer_passkey_transports_check', sql`json_valid(${table.transportsJson})`),
    check('jennifer_passkey_device_type_check', sql`${table.deviceType} IN ('singleDevice','multiDevice')`),
    check('jennifer_passkey_backed_up_check', sql`${table.backedUp} IN (0,1)`),
  ],
);

export const jenniferPasskeySessions = sqliteTable(
  'jennifer_passkey_sessions',
  {
    id: text('id').primaryKey(),
    userId: text('user_id').notNull(),
    credentialId: text('credential_id').notNull(),
    authMethod: text('auth_method').notNull(),
    tokenSha256: text('token_sha256').notNull(),
    createdAt: integer('created_at').notNull(),
    expiresAt: integer('expires_at').notNull(),
    lastUsedAt: integer('last_used_at'),
    revokedAt: integer('revoked_at'),
  },
  (table) => [
    uniqueIndex('idx_jennifer_passkey_session_token').on(table.tokenSha256),
    index('idx_jennifer_passkey_session_owner').on(table.userId, table.createdAt),
    index('idx_jennifer_passkey_session_credential').on(table.credentialId, table.createdAt),
    check('jennifer_passkey_session_hash_check', sql`length(${table.tokenSha256}) = 64`),
    check('jennifer_passkey_session_method_check', sql`${table.authMethod} = 'passkey'`),
  ],
);

export const jenniferPasskeyEvents = sqliteTable(
  'jennifer_passkey_events',
  {
    id: text('id').primaryKey(),
    userId: text('user_id').notNull(),
    eventType: text('event_type').notNull(),
    credentialId: text('credential_id').notNull(),
    detailsJson: text('details_json').notNull().default('{}'),
    createdAt: integer('created_at').notNull(),
  },
  (table) => [
    index('idx_jennifer_passkey_event_owner').on(table.userId, table.createdAt),
    check('jennifer_passkey_event_details_check', sql`json_valid(${table.detailsJson})`),
  ],
);

export const jenniferTaskAttempts = sqliteTable(
  'jennifer_task_attempts',
  {
    id: text('id').primaryKey(),
    ownerUserId: text('owner_user_id').notNull(),
    rootJobId: text('root_job_id').notNull(),
    planRevision: integer('plan_revision').notNull(),
    taskId: text('task_id').notNull(),
    attempt: integer('attempt').notNull(),
    role: text('role').notNull(),
    childJobId: text('child_job_id').notNull(),
    delegationId: text('delegation_id').notNull(),
    principal: text('principal').notNull(),
    inputDigest: text('input_digest').notNull(),
    artifactSetDigest: text('artifact_set_digest'),
    usageReceiptDigest: text('usage_receipt_digest'),
    reportDigest: text('report_digest'),
    reportJson: text('report_json'),
    state: text('state').notNull(),
    createdAt: integer('created_at').notNull(),
    updatedAt: integer('updated_at').notNull(),
  },
  (table) => [
    uniqueIndex('idx_jennifer_attempt_identity').on(
      table.ownerUserId,
      table.rootJobId,
      table.planRevision,
      table.taskId,
      table.attempt,
      table.role,
    ),
    uniqueIndex('idx_jennifer_attempt_delegation').on(table.ownerUserId, table.delegationId),
    index('idx_jennifer_attempt_root').on(table.ownerUserId, table.rootJobId, table.updatedAt),
  ],
);

export const agentDelegations = sqliteTable(
  'agent_delegations',
  {
    id: text('id').primaryKey(),
    ownerUserId: text('owner_user_id').notNull(),
    parentJobId: text('parent_job_id').notNull(),
    predecessorDelegationId: text('predecessor_delegation_id'),
    idempotencyKey: text('idempotency_key').notNull(),
    messageId: text('message_id').notNull(),
    targetOrigin: text('target_origin').notNull(),
    targetAgentName: text('target_agent_name').notNull(),
    targetAgentVersion: text('target_agent_version').notNull(),
    protocolVersion: text('protocol_version').notNull(),
    inputSha256: text('input_sha256').notNull(),
    authorizationSha256: text('authorization_sha256').notNull(),
    priceQuoteDigest: text('price_quote_digest').notNull().default(''),
    priceQuoteJson: text('price_quote_json'),
    packageRuntimeBindingId: text('package_runtime_binding_id').notNull().default(''),
    packageRuntimeBindingDigest: text('package_runtime_binding_digest').notNull().default(''),
    budgetCurrency: text('budget_currency').notNull(),
    budgetLimitMinor: integer('budget_limit_minor').notNull(),
    parentBudgetLimitMinor: integer('parent_budget_limit_minor').notNull().default(0),
    continueWhileDeviceOffline: integer('continue_while_device_offline').notNull().default(0),
    deadlineAt: integer('deadline_at').notNull(),
    state: text('state').notNull(),
    remoteTaskId: text('remote_task_id'),
    remoteContextId: text('remote_context_id'),
    remoteState: text('remote_state'),
    artifactsCaptured: integer('artifacts_captured').notNull().default(0),
    revision: integer('revision').notNull().default(0),
    createdAt: integer('created_at').notNull(),
    updatedAt: integer('updated_at').notNull(),
  },
  (table) => [
    uniqueIndex('idx_agent_delegation_owner_key').on(table.ownerUserId, table.idempotencyKey),
    uniqueIndex('idx_agent_delegation_owner_message').on(table.ownerUserId, table.messageId),
    uniqueIndex('idx_agent_delegation_price_quote_digest').on(table.priceQuoteDigest).where(sql`${table.priceQuoteDigest} <> ''`),
    index('idx_agent_delegation_package_binding').on(table.packageRuntimeBindingId, table.packageRuntimeBindingDigest),
    uniqueIndex('idx_agent_delegation_predecessor').on(table.predecessorDelegationId).where(sql`${table.predecessorDelegationId} IS NOT NULL`),
    index('idx_agent_delegation_parent_created').on(table.ownerUserId, table.parentJobId, table.createdAt),
    index('idx_agent_delegation_reconcile').on(table.state, table.updatedAt),
  ],
);

export const agentDelegationBudgetPools = sqliteTable(
  'agent_delegation_budget_pools',
  {
    ownerUserId: text('owner_user_id').notNull(),
    parentJobId: text('parent_job_id').notNull(),
    currency: text('currency').notNull(),
    budgetLimitMinor: integer('budget_limit_minor').notNull(),
    reservedMinor: integer('reserved_minor').notNull().default(0),
    settledMinor: integer('settled_minor').notNull().default(0),
    revision: integer('revision').notNull().default(0),
    createdAt: integer('created_at').notNull(),
    updatedAt: integer('updated_at').notNull(),
  },
  (table) => [
    uniqueIndex('idx_a2a_budget_pool_owner_parent').on(
      table.ownerUserId,
      table.parentJobId,
    ),
  ],
);

export const agentDelegationBudgetReservations = sqliteTable(
  'agent_delegation_budget_reservations',
  {
    delegationId: text('delegation_id').primaryKey(),
    ownerUserId: text('owner_user_id').notNull(),
    parentJobId: text('parent_job_id').notNull(),
    currency: text('currency').notNull(),
    reservedMinor: integer('reserved_minor').notNull(),
    settledMinor: integer('settled_minor'),
    state: text('state').notNull(),
    createdAt: integer('created_at').notNull(),
    updatedAt: integer('updated_at').notNull(),
  },
  (table) => [
    index('idx_a2a_budget_reservation_parent').on(
      table.ownerUserId,
      table.parentJobId,
      table.state,
    ),
  ],
);

export const agentDelegationBrokerAuthorizations = sqliteTable(
  'agent_delegation_broker_authorizations',
  {
    delegationId: text('delegation_id').primaryKey(),
    ownerUserId: text('owner_user_id').notNull(),
    deviceRef: text('device_ref').notNull(),
    authorityId: text('authority_id').notNull(),
    keyId: text('key_id').notNull(),
    proofJson: text('proof_json').notNull(),
    expiresAt: integer('expires_at').notNull(),
    createdAt: integer('created_at').notNull(),
  },
  (table) => [
    index('idx_a2a_broker_auth_owner').on(table.ownerUserId, table.delegationId),
    index('idx_a2a_broker_auth_expiry').on(table.expiresAt),
  ],
);

export const agentDelegationEvents = sqliteTable(
  'agent_delegation_events',
  {
    id: text('id').primaryKey(),
    delegationId: text('delegation_id').notNull(),
    ownerUserId: text('owner_user_id').notNull(),
    revision: integer('revision').notNull(),
    eventType: text('event_type').notNull(),
    fromState: text('from_state'),
    toState: text('to_state').notNull(),
    remoteState: text('remote_state'),
    createdAt: integer('created_at').notNull(),
  },
  (table) => [
    uniqueIndex('idx_agent_delegation_event_revision').on(table.delegationId, table.revision),
    index('idx_agent_delegation_event_owner').on(table.ownerUserId, table.delegationId, table.createdAt),
  ],
);

export const agentDelegationInputs = sqliteTable(
  'agent_delegation_inputs',
  {
    delegationId: text('delegation_id').primaryKey(),
    ownerUserId: text('owner_user_id').notNull(),
    payloadCiphertext: text('payload_ciphertext').notNull(),
    nonce: text('nonce').notNull(),
    inputSha256: text('input_sha256').notNull(),
    keyVersion: text('key_version').notNull(),
    expiresAt: integer('expires_at').notNull(),
    createdAt: integer('created_at').notNull(),
  },
  (table) => [
    index('idx_agent_delegation_input_owner_expiry').on(
      table.ownerUserId,
      table.expiresAt,
    ),
  ],
);

export const agentDelegationArtifacts = sqliteTable(
  'agent_delegation_artifacts',
  {
    id: text('id').primaryKey(),
    delegationId: text('delegation_id').notNull(),
    ownerUserId: text('owner_user_id').notNull(),
    remoteTaskId: text('remote_task_id').notNull(),
    artifactSha256: text('artifact_sha256').notNull(),
    payloadCiphertext: text('payload_ciphertext').notNull(),
    nonce: text('nonce').notNull(),
    keyVersion: text('key_version').notNull(),
    byteLength: integer('byte_length').notNull(),
    createdAt: integer('created_at').notNull(),
  },
  (table) => [
    uniqueIndex('idx_agent_delegation_artifact_identity').on(
      table.ownerUserId,
      table.delegationId,
      table.remoteTaskId,
      table.artifactSha256,
    ),
    index('idx_agent_delegation_artifact_owner').on(
      table.ownerUserId,
      table.delegationId,
      table.createdAt,
    ),
  ],
);

export const coconalaTeamCases = sqliteTable(
  'coconala_team_cases',
  {
    id: text('id').primaryKey(),
    userId: text('user_id').notNull(),
    payload: text('payload').notNull(),
    revision: integer('revision').notNull().default(0),
    updatedAt: text('updated_at').notNull(),
  },
  (table) => [
    index('idx_coconala_team_user_updated').on(table.userId, table.updatedAt),
  ],
);

export const skyToolSubmissions = sqliteTable(
  'sky_tool_submissions',
  {
    id: text('id').primaryKey(),
    userId: text('user_id').notNull(),
    payload: text('payload').notNull(),
    status: text('status').notNull().default('submitted'),
    createdAt: integer('created_at').notNull(),
    updatedAt: integer('updated_at').notNull(),
  },
  (table) => [
    index('idx_sky_submissions_user_created').on(table.userId, table.createdAt),
  ],
);

export const skyConnections = sqliteTable(
  'sky_connections',
  {
    userId: text('user_id').notNull(),
    tool: text('tool').notNull(),
    scope: text('scope').notNull().default('execute'),
    consentVersion: text('consent_version').notNull(),
    connectedAt: integer('connected_at').notNull(),
  },
  (table) => [
    uniqueIndex('idx_sky_connections_user_tool').on(table.userId, table.tool),
    index('idx_sky_connections_user_connected').on(
      table.userId,
      table.connectedAt,
    ),
  ],
);

export const skyProviderConnections = sqliteTable(
  'sky_provider_connections',
  {
    userId: text('user_id').notNull(),
    provider: text('provider').notNull(),
    revision: integer('revision').notNull().default(1),
    status: text('status').notNull().default('setup_required'),
    config: text('config').notNull().default('{}'),
    secretRef: text('secret_ref'),
    connectedAt: integer('connected_at'),
    updatedAt: integer('updated_at').notNull(),
  },
  (table) => [
    check('sky_provider_revision_positive', sql`typeof(${table.revision}) = 'integer' AND ${table.revision} >= 1`),
    uniqueIndex('idx_sky_provider_connections_user_provider').on(
      table.userId,
      table.provider,
    ),
    index('idx_sky_provider_connections_user_updated').on(
      table.userId,
      table.updatedAt,
    ),
  ],
);

export const remoteAiRateLimits = sqliteTable(
  'sky_remote_ai_rate_limits',
  {
    userId: text('user_id').notNull(),
    route: text('route').notNull(),
    windowStartedAt: integer('window_started_at').notNull(),
    requestCount: integer('request_count').notNull(),
  },
  (table) => [
    uniqueIndex('idx_remote_ai_rate_limits_user_route').on(
      table.userId,
      table.route,
    ),
    index('idx_remote_ai_rate_limits_window').on(table.windowStartedAt),
  ],
);

export const remoteAiRateCards = sqliteTable(
  'remote_ai_rate_cards',
  {
    providerId: text('provider_id').notNull(),
    cardId: text('card_id').notNull(),
    keyId: text('key_id').notNull(),
    modelId: text('model_id').notNull(),
    currency: text('currency').notNull(),
    pricingVersion: text('pricing_version').notNull(),
    effectiveAt: integer('effective_at').notNull(),
    expiresAt: integer('expires_at').notNull(),
    digest: text('digest').notNull(),
    cardJson: text('card_json').notNull(),
    status: text('status').notNull().default('active'),
    createdAt: integer('created_at').notNull(),
    createdBy: text('created_by').notNull(),
    revokedAt: integer('revoked_at'),
    revokedBy: text('revoked_by'),
  },
  (table) => [
    primaryKey({ columns: [table.providerId, table.cardId], name: 'pk_remote_ai_rate_cards' }),
    index('idx_remote_ai_rate_card_lookup').on(
      table.providerId, table.modelId, table.currency, table.status, table.effectiveAt,
    ),
    uniqueIndex('idx_remote_ai_rate_card_digest').on(table.digest),
    check('remote_ai_rate_card_digest_check', sql`length(${table.digest}) = 64`),
    check('remote_ai_rate_card_currency_check', sql`${table.currency} GLOB '[A-Z][A-Z][A-Z]'`),
    check('remote_ai_rate_card_validity_check', sql`${table.expiresAt} > ${table.effectiveAt}`),
    check('remote_ai_rate_card_status_check', sql`${table.status} IN ('active', 'revoked')`),
    check('remote_ai_rate_card_revocation_check', sql`(${table.status} = 'active' AND ${table.revokedAt} IS NULL AND ${table.revokedBy} IS NULL) OR (${table.status} = 'revoked' AND ${table.revokedAt} IS NOT NULL AND ${table.revokedBy} IS NOT NULL)`),
  ],
);

export const remoteAiTextExecutions = sqliteTable(
  'remote_ai_text_executions',
  {
    id: text('id').primaryKey(),
    ownerUserId: text('owner_user_id').notNull(),
    requestId: text('request_id').notNull(),
    parentJobId: text('parent_job_id').notNull(),
    modelId: text('model_id').notNull(),
    cardId: text('card_id').notNull(),
    rateCardDigest: text('rate_card_digest').notNull(),
    quoteDigest: text('quote_digest').notNull(),
    approvalDigest: text('approval_digest').notNull(),
    quoteJson: text('quote_json').notNull(),
    rateCardJson: text('rate_card_json').notNull(),
    currency: text('currency').notNull(),
    maximumChargeMinor: integer('maximum_charge_minor').notNull(),
    approvedCapMinor: integer('approved_cap_minor').notNull(),
    parentBudgetLimitMinor: integer('parent_budget_limit_minor').notNull(),
    saveResult: integer('save_result').notNull().default(0),
    state: text('state').notNull().default('quoted'),
    settledMinor: integer('settled_minor'),
    usageJson: text('usage_json'),
    observationJson: text('observation_json'),
    priceJson: text('price_json'),
    providerResponseId: text('provider_response_id'),
    resultText: text('result_text'),
    durationMs: integer('duration_ms'),
    errorCode: text('error_code'),
    revision: integer('revision').notNull().default(0),
    createdAt: integer('created_at').notNull(),
    updatedAt: integer('updated_at').notNull(),
    expiresAt: integer('expires_at').notNull(),
  },
  (table) => [
    uniqueIndex('idx_remote_ai_text_owner_request').on(table.ownerUserId, table.requestId),
    uniqueIndex('idx_remote_ai_text_quote').on(table.quoteDigest),
    uniqueIndex('idx_remote_ai_text_response').on(table.providerResponseId),
    index('idx_remote_ai_text_owner_parent').on(table.ownerUserId, table.parentJobId, table.createdAt),
    check('remote_ai_text_budget_check', sql`${table.maximumChargeMinor} >= 0 AND ${table.maximumChargeMinor} <= ${table.approvedCapMinor} AND ${table.approvedCapMinor} <= ${table.parentBudgetLimitMinor}`),
    check('remote_ai_text_state_check', sql`${table.state} IN ('quoted','reserved','sending','completed','unreconciled','cancelled','expired')`),
    check('remote_ai_text_save_check', sql`${table.saveResult} IN (0,1) AND (${table.saveResult} = 1 OR ${table.resultText} IS NULL)`),
  ],
);

export const remoteAiTextInputs = sqliteTable(
  'remote_ai_text_inputs',
  {
    executionId: text('execution_id').primaryKey().references(() => remoteAiTextExecutions.id),
    ownerUserId: text('owner_user_id').notNull(),
    ciphertext: text('ciphertext').notNull(),
    nonce: text('nonce').notNull(),
    inputSha256: text('input_sha256').notNull(),
    keyVersion: text('key_version').notNull(),
    expiresAt: integer('expires_at').notNull(),
    createdAt: integer('created_at').notNull(),
  },
  (table) => [
    uniqueIndex('idx_remote_ai_text_input_owner_execution').on(table.ownerUserId, table.executionId),
    check('remote_ai_text_input_digest_check', sql`length(${table.inputSha256}) = 64`),
    check('remote_ai_text_input_key_version_check', sql`${table.keyVersion} = 'aes-256-gcm-v1'`),
  ],
);

export const remoteAiTextSendClaims = sqliteTable(
  'remote_ai_text_send_claims',
  {
    executionId: text('execution_id').primaryKey().references(() => remoteAiTextExecutions.id),
    ownerUserId: text('owner_user_id').notNull(),
    claimedAt: integer('claimed_at').notNull(),
  },
  (table) => [
    uniqueIndex('idx_remote_ai_text_send_claim_owner_execution').on(table.ownerUserId, table.executionId),
  ],
);

export const mercariRevenuePlans = sqliteTable(
  'mercari_revenue_plans',
  {
    id: text('id').primaryKey(),
    userId: text('user_id').notNull(),
    payload: text('payload').notNull(),
    revision: integer('revision').notNull().default(0),
    updatedAt: text('updated_at').notNull(),
  },
  (table) => [
    index('idx_mercari_revenue_user_updated').on(table.userId, table.updatedAt),
  ],
);

export const automationFunds = sqliteTable(
  'automation_funds',
  {
    id: text('id').primaryKey(),
    userId: text('user_id').notNull(),
    name: text('name').notNull(),
    strategy: text('strategy').notNull(),
    targetToolCount: integer('target_tool_count').notNull(),
    payload: text('payload').notNull(),
    status: text('status').notNull(),
    revision: integer('revision').notNull().default(0),
    idempotencyKey: text('idempotency_key').notNull(),
    createdAt: text('created_at').notNull(),
    updatedAt: text('updated_at').notNull(),
  },
  (table) => [
    index('idx_automation_funds_user_updated').on(
      table.userId,
      table.updatedAt,
    ),
    uniqueIndex('idx_automation_funds_user_idempotency').on(
      table.userId,
      table.idempotencyKey,
    ),
  ],
);

export const automationFundMemberships = sqliteTable(
  'automation_fund_memberships',
  {
    userId: text('user_id').primaryKey(),
    fundId: text('fund_id').notNull(),
    revision: integer('revision').notNull().default(0),
    joinedAt: text('joined_at').notNull(),
    updatedAt: text('updated_at').notNull(),
  },
  (table) => [index('idx_automation_fund_memberships_fund').on(table.fundId)],
);

export const marketplaceAssets = sqliteTable(
  'marketplace_assets',
  {
    id: text('id').primaryKey(),
    userId: text('user_id').notNull(),
    title: text('title').notNull(),
    description: text('description').notNull(),
    category: text('category').notNull(),
    unit: text('unit').notNull(),
    referencePriceMinor: integer('reference_price_minor').notNull(),
    status: text('status').notNull(),
    createdAt: text('created_at').notNull(),
    updatedAt: text('updated_at').notNull(),
  },
  (table) => [
    index('idx_marketplace_assets_created').on(table.createdAt),
    index('idx_marketplace_assets_user').on(table.userId, table.createdAt),
  ],
);

export const marketplaceProposals = sqliteTable(
  'marketplace_proposals',
  {
    id: text('id').primaryKey(),
    userId: text('user_id').notNull(),
    assetId: text('asset_id').notNull(),
    side: text('side').notNull(),
    priceMinor: integer('price_minor').notNull(),
    quantity: integer('quantity').notNull(),
    mode: text('mode').notNull(),
    expiresAt: text('expires_at').notNull(),
    notionalMinor: integer('notional_minor').notNull(),
    requestJson: text('request_json').notNull(),
    proposalDigest: text('proposal_digest').notNull(),
    riskJson: text('risk_json').notNull(),
    status: text('status').notNull(),
    idempotencyKey: text('idempotency_key').notNull(),
    createdAt: text('created_at').notNull(),
    updatedAt: text('updated_at').notNull(),
  },
  (table) => [
    uniqueIndex('idx_marketplace_proposal_idempotency').on(
      table.userId,
      table.idempotencyKey,
    ),
    uniqueIndex('idx_marketplace_proposal_digest').on(table.proposalDigest),
    index('idx_marketplace_proposal_user').on(table.userId, table.updatedAt),
  ],
);

export const marketplaceApprovals = sqliteTable(
  'marketplace_approvals',
  {
    id: text('id').primaryKey(),
    proposalId: text('proposal_id').notNull(),
    userId: text('user_id').notNull(),
    proposalDigest: text('proposal_digest').notNull(),
    decision: text('decision').notNull(),
    createdAt: text('created_at').notNull(),
  },
  (table) => [
    uniqueIndex('idx_marketplace_approval_proposal').on(table.proposalId),
    index('idx_marketplace_approval_user').on(table.userId, table.createdAt),
  ],
);

export const marketplaceReservations = sqliteTable(
  'marketplace_reservations',
  {
    proposalId: text('proposal_id').primaryKey(),
    userId: text('user_id').notNull(),
    heldMinor: integer('held_minor').notNull(),
    state: text('state').notNull(),
    createdAt: text('created_at').notNull(),
    updatedAt: text('updated_at').notNull(),
  },
  (table) => [
    index('idx_marketplace_reservation_user').on(table.userId, table.updatedAt),
  ],
);

export const marketplaceReceipts = sqliteTable(
  'marketplace_receipts',
  {
    proposalId: text('proposal_id').primaryKey(),
    receiptId: text('receipt_id').notNull(),
    userId: text('user_id').notNull(),
    executionKey: text('execution_key').notNull(),
    receiptJson: text('receipt_json').notNull(),
    createdAt: text('created_at').notNull(),
  },
  (table) => [
    uniqueIndex('idx_marketplace_receipt_id').on(table.receiptId),
    uniqueIndex('idx_marketplace_execution_key').on(
      table.userId,
      table.executionKey,
    ),
  ],
);

export const marketplacePositions = sqliteTable(
  'marketplace_positions',
  {
    id: text('id').primaryKey(),
    proposalId: text('proposal_id').notNull(),
    userId: text('user_id').notNull(),
    assetId: text('asset_id').notNull(),
    side: text('side').notNull(),
    quantity: integer('quantity').notNull(),
    entryPriceMinor: integer('entry_price_minor').notNull(),
    notionalMinor: integer('notional_minor').notNull(),
    status: text('status').notNull(),
    createdAt: text('created_at').notNull(),
  },
  (table) => [
    uniqueIndex('idx_marketplace_position_proposal').on(table.proposalId),
    index('idx_marketplace_position_user').on(table.userId, table.createdAt),
  ],
);

export const marketplaceEvents = sqliteTable(
  'marketplace_events',
  {
    id: text('id').primaryKey(),
    userId: text('user_id').notNull(),
    name: text('name').notNull(),
    subjectId: text('subject_id').notNull(),
    payload: text('payload').notNull(),
    createdAt: text('created_at').notNull(),
  },
  (table) => [
    index('idx_marketplace_events_user').on(table.userId, table.createdAt),
    index('idx_marketplace_events_subject').on(
      table.subjectId,
      table.createdAt,
    ),
  ],
);

export const csvJobs = sqliteTable(
  'csv_jobs',
  {
    id: text('id').primaryKey(),
    userId: text('user_id').notNull(),
    status: text('status').notNull(),
    paymentStatus: text('payment_status').notNull(),
    paymentMethod: text('payment_method'),
    paymentReference: text('payment_reference'),
    inputName: text('input_name').notNull(),
    inputKey: text('input_key').notNull(),
    inputBytes: integer('input_bytes').notNull(),
    inputSha256: text('input_sha256').notNull(),
    inputEncoding: text('input_encoding').notNull(),
    specificationJson: text('specification_json').notNull(),
    quoteMinor: integer('quote_minor').notNull(),
    currency: text('currency').notNull(),
    resultKey: text('result_key'),
    safeResultKey: text('safe_result_key'),
    reportJsonKey: text('report_json_key'),
    reportHtmlKey: text('report_html_key'),
    outputSha256: text('output_sha256'),
    validationJson: text('validation_json'),
    attempt: integer('attempt').notNull().default(0),
    revision: integer('revision').notNull().default(0),
    errorCode: text('error_code'),
    expiresAt: integer('expires_at').notNull(),
    createdAt: integer('created_at').notNull(),
    updatedAt: integer('updated_at').notNull(),
    acceptedAt: integer('accepted_at'),
    completedAt: integer('completed_at'),
  },
  (table) => [
    index('idx_csv_jobs_user_updated').on(table.userId, table.updatedAt),
    index('idx_csv_jobs_status_updated').on(table.status, table.updatedAt),
    uniqueIndex('idx_csv_jobs_input_key').on(table.inputKey),
  ],
);

export const csvJobEvents = sqliteTable(
  'csv_job_events',
  {
    id: integer('id').primaryKey({ autoIncrement: true }),
    jobId: text('job_id').notNull(),
    userId: text('user_id').notNull(),
    event: text('event').notNull(),
    detailJson: text('detail_json').notNull(),
    createdAt: integer('created_at').notNull(),
  },
  (table) => [
    index('idx_csv_events_job').on(table.jobId, table.id),
    index('idx_csv_events_user').on(table.userId, table.id),
  ],
);

export const csvBillingAccounts = sqliteTable('csv_billing_accounts', {
  userId: text('user_id').primaryKey(),
  billingAccountId: text('billing_account_id').notNull(),
  contractId: text('contract_id').notNull(),
  policyVersion: text('policy_version').notNull(),
  status: text('status').notNull(),
  createdAt: integer('created_at').notNull(),
  updatedAt: integer('updated_at').notNull(),
});

export const csvMonthlyFees = sqliteTable(
  'csv_monthly_fees',
  {
    id: text('id').primaryKey(),
    billingAccountId: text('billing_account_id').notNull(),
    monthJst: text('month_jst').notNull(),
    verifiedNetUsdMinor: integer('verified_net_usd_minor').notNull(),
    feeDueUsdMinor: integer('fee_due_usd_minor').notNull(),
    status: text('status').notNull(),
    providerEvidence: text('provider_evidence').notNull(),
    createdAt: integer('created_at').notNull(),
    updatedAt: integer('updated_at').notNull(),
  },
  (table) => [
    uniqueIndex('idx_csv_fee_account_month').on(
      table.billingAccountId,
      table.monthJst,
    ),
  ],
);

export const skyDeveloperTokens = sqliteTable(
  'sky_developer_tokens',
  {
    id: text('id').primaryKey(),
    userId: text('user_id').notNull(),
    label: text('label').notNull(),
    tokenSha256: text('token_sha256').notNull(),
    createdAt: integer('created_at').notNull(),
    lastUsedAt: integer('last_used_at'),
    revokedAt: integer('revoked_at'),
  },
  (table) => [
    uniqueIndex('idx_sky_developer_token_hash').on(table.tokenSha256),
    index('idx_sky_developer_token_owner').on(table.userId, table.createdAt),
  ],
);

export const rockstarDeviceAuthorizations = sqliteTable(
  'rockstar_device_authorizations',
  {
    id: text('id').primaryKey(),
    userCodeSha256: text('user_code_sha256').notNull(),
    deviceCodeSha256: text('device_code_sha256').notNull(),
    clientName: text('client_name').notNull(),
    status: text('status').notNull(),
    userId: text('user_id'),
    createdAt: integer('created_at').notNull(),
    expiresAt: integer('expires_at').notNull(),
    lastPolledAt: integer('last_polled_at'),
    approvedAt: integer('approved_at'),
    consumedAt: integer('consumed_at'),
  },
  (table) => [
    uniqueIndex('idx_rockstar_device_auth_user_code').on(table.userCodeSha256),
    uniqueIndex('idx_rockstar_device_auth_device_code').on(table.deviceCodeSha256),
    index('idx_rockstar_device_auth_expiry').on(table.status, table.expiresAt),
  ],
);

export const rockstarDeviceSessions = sqliteTable(
  'rockstar_device_sessions',
  {
    id: text('id').primaryKey(),
    userId: text('user_id').notNull(),
    deviceName: text('device_name').notNull(),
    tokenSha256: text('token_sha256').notNull(),
    createdAt: integer('created_at').notNull(),
    expiresAt: integer('expires_at').notNull(),
    lastUsedAt: integer('last_used_at'),
    revokedAt: integer('revoked_at'),
  },
  (table) => [
    uniqueIndex('idx_rockstar_device_session_token').on(table.tokenSha256),
    index('idx_rockstar_device_session_owner').on(table.userId, table.revokedAt, table.expiresAt),
  ],
);

export const rockstarA2ABrokerEnrollmentChallenges = sqliteTable(
  'rockstar_a2a_broker_enrollment_challenges',
  {
    id: text('id').primaryKey(),
    ownerUserId: text('owner_user_id').notNull(),
    deviceRef: text('device_ref').notNull(),
    nonceSha256: text('nonce_sha256').notNull(),
    createdAt: integer('created_at').notNull(),
    expiresAt: integer('expires_at').notNull(),
    consumedAt: integer('consumed_at'),
  },
  (table) => [
    index('idx_rockstar_a2a_broker_challenge_owner').on(table.ownerUserId, table.deviceRef, table.createdAt),
    index('idx_rockstar_a2a_broker_challenge_expiry').on(table.consumedAt, table.expiresAt),
    check('rockstar_a2a_broker_challenge_nonce_check', sql`length(${table.nonceSha256}) = 64`),
    check('rockstar_a2a_broker_challenge_expiry_check', sql`${table.expiresAt} > ${table.createdAt} AND ${table.expiresAt} <= ${table.createdAt} + 300000`),
  ],
);

export const rockstarA2ABrokerDevices = sqliteTable(
  'rockstar_a2a_broker_devices',
  {
    authorityId: text('authority_id').notNull(),
    ownerUserId: text('owner_user_id').notNull(),
    deviceRef: text('device_ref').notNull(),
    keyId: text('key_id').notNull(),
    algorithm: text('algorithm').notNull(),
    publicKeyHex: text('public_key_hex').notNull(),
    publicKeySha256: text('public_key_sha256').notNull(),
    applicationPackage: text('application_package').notNull(),
    minimumApplicationVersion: text('minimum_application_version').notNull(),
    signingCertificateSha256: text('signing_certificate_sha256').notNull(),
    securityLevel: text('security_level').notNull(),
    verifiedBootState: text('verified_boot_state').notNull(),
    attestedAt: integer('attested_at').notNull(),
    registeredAt: integer('registered_at').notNull(),
    status: text('status').notNull().default('active'),
    revokedAt: integer('revoked_at'),
  },
  (table) => [
    primaryKey({ columns: [table.ownerUserId, table.deviceRef, table.keyId], name: 'pk_rockstar_a2a_broker_devices' }),
    uniqueIndex('idx_rockstar_a2a_broker_device_fingerprint').on(table.authorityId, table.keyId),
    index('idx_rockstar_a2a_broker_device_owner').on(table.ownerUserId, table.deviceRef, table.status),
    check('rockstar_a2a_broker_device_algorithm_check', sql`${table.algorithm} = 'ES256'`),
    check('rockstar_a2a_broker_device_public_check', sql`length(${table.publicKeyHex}) = 130 AND substr(${table.publicKeyHex}, 1, 2) = '04'`),
    check('rockstar_a2a_broker_device_fingerprint_check', sql`length(${table.publicKeySha256}) = 64 AND ${table.keyId} = ${table.publicKeySha256}`),
    check('rockstar_a2a_broker_device_signer_check', sql`${table.applicationPackage} = 'dev.rock.automation' AND length(${table.signingCertificateSha256}) = 64`),
    check('rockstar_a2a_broker_device_version_check', sql`${table.minimumApplicationVersion} <> '' AND ${table.minimumApplicationVersion} NOT GLOB '*[^0-9]*' AND length(${table.minimumApplicationVersion}) <= 9`),
    check('rockstar_a2a_broker_device_security_check', sql`${table.securityLevel} IN ('TRUSTED_ENVIRONMENT', 'STRONG_BOX')`),
    check('rockstar_a2a_broker_device_boot_check', sql`${table.verifiedBootState} = 'VERIFIED'`),
    check('rockstar_a2a_broker_device_status_check', sql`${table.status} IN ('active', 'revoked')`),
    check('rockstar_a2a_broker_device_revoked_check', sql`(${table.status} = 'active' AND ${table.revokedAt} IS NULL) OR (${table.status} = 'revoked' AND ${table.revokedAt} IS NOT NULL)`),
  ],
);

export const skyToolPackages = sqliteTable(
  'sky_tool_packages',
  {
    packageKey: text('package_key').primaryKey(),
    toolId: text('tool_id').notNull(),
    version: text('version').notNull(),
    userId: text('user_id').notNull(),
    manifest: text('manifest').notNull(),
    manifestSha256: text('manifest_sha256').notNull(),
    status: text('status').notNull().default('submitted'),
    createdAt: integer('created_at').notNull(),
    updatedAt: integer('updated_at').notNull(),
    publishedAt: integer('published_at'),
  },
  (table) => [
    uniqueIndex('idx_sky_tool_id_version').on(table.toolId, table.version),
    index('idx_sky_tool_owner_created').on(table.userId, table.createdAt),
    index('idx_sky_tool_registry_published').on(table.status, table.publishedAt),
  ],
);

export const skyToolPackageReviews = sqliteTable(
  'sky_tool_package_reviews',
  {
    id: text('id').primaryKey(),
    packageKey: text('package_key').notNull(),
    manifestSha256: text('manifest_sha256').notNull(),
    reviewerId: text('reviewer_id').notNull(),
    decision: text('decision').notNull(),
    sourceRevision: text('source_revision'),
    sourceSha256: text('source_sha256'),
    checksJson: text('checks_json').notNull(),
    evidenceJson: text('evidence_json').notNull(),
    notes: text('notes').notNull(),
    reviewedAt: integer('reviewed_at').notNull(),
    expiresAt: integer('expires_at'),
  },
  (table) => [
    index('idx_sky_tool_reviews_package_time').on(
      table.packageKey,
      table.reviewedAt,
    ),
    index('idx_sky_tool_reviews_decision_expiry').on(
      table.decision,
      table.expiresAt,
    ),
  ],
);

export const skyToolEvents = sqliteTable(
  'sky_tool_events',
  {
    id: text('id').primaryKey(),
    packageKey: text('package_key').notNull(),
    ownerUserId: text('owner_user_id').notNull(),
    toolName: text('tool_name').notNull(),
    installationId: text('installation_id').notNull(),
    outcome: text('outcome').notNull(),
    durationMs: integer('duration_ms').notNull(),
    occurredAt: text('occurred_at').notNull(),
    createdAt: integer('created_at').notNull(),
  },
  (table) => [
    index('idx_sky_tool_events_owner_time').on(table.ownerUserId, table.occurredAt),
    index('idx_sky_tool_events_package_time').on(table.packageKey, table.occurredAt),
  ],
);

export const skyActivationCodes = sqliteTable(
  'sky_activation_codes',
  {
    id: text('id').primaryKey(),
    packageKey: text('package_key').notNull(),
    userId: text('user_id').notNull(),
    label: text('label').notNull(),
    codeSha256: text('code_sha256').notNull(),
    maxUses: integer('max_uses').notNull(),
    usedCount: integer('used_count').notNull().default(0),
    status: text('status').notNull().default('active'),
    createdAt: integer('created_at').notNull(),
    expiresAt: integer('expires_at'),
    revokedAt: integer('revoked_at'),
  },
  (table) => [
    uniqueIndex('idx_sky_activation_code_hash').on(table.codeSha256),
    index('idx_sky_activation_owner_created').on(table.userId, table.createdAt),
    index('idx_sky_activation_package_status').on(table.packageKey, table.status),
  ],
);

export const skyToolGrants = sqliteTable(
  'sky_tool_grants',
  {
    id: text('id').primaryKey(),
    packageKey: text('package_key').notNull(),
    activationCodeId: text('activation_code_id').notNull(),
    telegramUserId: text('telegram_user_id').notNull(),
    telegramChatId: text('telegram_chat_id').notNull(),
    botUsername: text('bot_username'),
    status: text('status').notNull().default('active'),
    grantedAt: integer('granted_at').notNull(),
    expiresAt: integer('expires_at'),
  },
  (table) => [
    uniqueIndex('idx_sky_grant_package_telegram').on(
      table.packageKey,
      table.telegramUserId,
    ),
    index('idx_sky_grant_telegram_status').on(
      table.telegramUserId,
      table.status,
    ),
    index('idx_sky_grant_code').on(table.activationCodeId),
  ],
);

export const skyA2aAgentConnections = sqliteTable(
  'sky_a2a_agent_connections',
  {
    id: text('id').primaryKey(),
    ownerUserId: text('owner_user_id').notNull(),
    origin: text('origin').notNull(),
    cardUrl: text('card_url').notNull(),
    agentName: text('agent_name').notNull(),
    agentVersion: text('agent_version').notNull(),
    cardSha256: text('card_sha256').notNull(),
    cardJson: text('card_json').notNull(),
    discoveredAt: integer('discovered_at').notNull(),
  },
  (table) => [
    uniqueIndex('idx_sky_a2a_agent_owner_origin_name').on(
      table.ownerUserId,
      table.origin,
      table.agentName,
    ),
    index('idx_sky_a2a_agent_owner_discovered').on(
      table.ownerUserId,
      table.discoveredAt,
    ),
  ],
);

export const skyPackageRuntimeBindings = sqliteTable(
  'sky_package_runtime_bindings',
  {
    bindingId: text('binding_id').primaryKey(),
    providerId: text('provider_id').notNull(),
    keyId: text('key_id').notNull(),
    agentOrigin: text('agent_origin').notNull(),
    packageKey: text('package_key').notNull(),
    manifestSha256: text('manifest_sha256').notNull(),
    digest: text('digest').notNull(),
    bindingJson: text('binding_json').notNull(),
    status: text('status').notNull().default('active'),
    createdAt: integer('created_at').notNull(),
    createdBy: text('created_by').notNull(),
    revokedAt: integer('revoked_at'),
    revokedBy: text('revoked_by'),
  },
  (table) => [
    uniqueIndex('idx_sky_package_runtime_binding_digest').on(table.digest),
    index('idx_sky_package_runtime_binding_lookup').on(
      table.agentOrigin, table.packageKey, table.manifestSha256, table.status,
    ),
    check('sky_package_runtime_binding_hash_check', sql`length(${table.manifestSha256}) = 64 AND length(${table.digest}) = 64`),
    check('sky_package_runtime_binding_json_check', sql`json_valid(${table.bindingJson})`),
    check('sky_package_runtime_binding_status_check', sql`${table.status} IN ('active', 'revoked')`),
    check('sky_package_runtime_binding_revocation_check', sql`(${table.status} = 'active' AND ${table.revokedAt} IS NULL AND ${table.revokedBy} IS NULL) OR (${table.status} = 'revoked' AND ${table.revokedAt} IS NOT NULL AND ${table.revokedBy} IS NOT NULL)`),
  ],
);

export const a2aUsageReceipts = sqliteTable(
  'a2a_usage_receipts',
  {
    delegationId: text('delegation_id').primaryKey(),
    ownerUserId: text('owner_user_id').notNull(),
    parentJobId: text('parent_job_id').notNull(),
    providerId: text('provider_id').notNull(),
    providerReference: text('provider_reference').notNull(),
    receiptJson: text('receipt_json').notNull(),
    currency: text('currency').notNull(),
    amountMinor: integer('amount_minor').notNull(),
    issuedAt: integer('issued_at').notNull(),
    receivedAt: integer('received_at').notNull(),
  },
  (table) => [
    uniqueIndex('idx_a2a_usage_provider_reference').on(
      table.providerId,
      table.providerReference,
    ),
    index('idx_a2a_usage_owner_parent').on(
      table.ownerUserId,
      table.parentJobId,
      table.receivedAt,
    ),
  ],
);

export const a2aLiveUsageSnapshots = sqliteTable(
  'a2a_live_usage_snapshots',
  {
    delegationId: text('delegation_id').notNull(),
    sequence: integer('sequence').notNull(),
    ownerUserId: text('owner_user_id').notNull(),
    parentJobId: text('parent_job_id').notNull(),
    providerId: text('provider_id').notNull(),
    providerEventId: text('provider_event_id').notNull(),
    snapshotJson: text('snapshot_json').notNull(),
    currency: text('currency').notNull(),
    cumulativeAmountMinor: integer('cumulative_amount_minor').notNull(),
    pricingVersion: text('pricing_version').notNull(),
    issuedAt: integer('issued_at').notNull(),
    receivedAt: integer('received_at').notNull(),
  },
  (table) => [
    primaryKey({ columns: [table.delegationId, table.sequence] }),
    uniqueIndex('idx_a2a_live_usage_event').on(table.providerId, table.providerEventId),
    index('idx_a2a_live_usage_owner_parent').on(
      table.ownerUserId, table.parentJobId, table.delegationId, table.sequence,
    ),
  ],
);

export const a2aPriceQuoteConsentEvents = sqliteTable(
  'a2a_price_quote_consent_events',
  {
    id: text('id').primaryKey(),
    ownerUserId: text('owner_user_id').notNull(),
    quoteRequestId: text('quote_request_id').notNull(),
    agentConnectionId: text('agent_connection_id').notNull(),
    agentOrigin: text('agent_origin').notNull(),
    agentName: text('agent_name').notNull(),
    agentVersion: text('agent_version').notNull(),
    agentCardSha256: text('agent_card_sha256').notNull(),
    promptSha256: text('prompt_sha256').notNull(),
    currency: text('currency').notNull(),
    maximumBudgetMinor: integer('maximum_budget_minor').notNull(),
    expiresAt: integer('expires_at').notNull(),
    consentVersion: text('consent_version').notNull(),
    consentedAt: integer('consented_at').notNull(),
  },
  (table) => [
    uniqueIndex('idx_a2a_quote_consent_owner_request').on(table.ownerUserId, table.quoteRequestId),
    index('idx_a2a_quote_consent_owner_time').on(table.ownerUserId, table.consentedAt),
    check('a2a_quote_consent_hash_check', sql`length(${table.agentCardSha256}) = 64 AND length(${table.promptSha256}) = 64`),
    check('a2a_quote_consent_currency_check', sql`${table.currency} GLOB '[A-Z][A-Z][A-Z]'`),
    check('a2a_quote_consent_budget_check', sql`${table.maximumBudgetMinor} > 0 AND ${table.maximumBudgetMinor} <= 100000000`),
    check('a2a_quote_consent_version_check', sql`${table.consentVersion} = 'a2a-price-quote-prompt-disclosure-v1'`),
  ],
);

export const esimProviderWebhookInbox = sqliteTable(
  'esim_provider_webhook_inbox',
  {
    callbackDigest: text('callback_digest').primaryKey(),
    provider: text('provider').notNull(),
    eventType: text('event_type').notNull(),
    receivedAt: integer('received_at').notNull(),
    state: text('state').notNull(),
    profileDigest: text('profile_digest'),
    installMaterialCiphertext: text('install_material_ciphertext'),
    installMaterialNonce: text('install_material_nonce'),
    installMaterialDeliveryKeyHash: text('install_material_delivery_key_hash'),
    installMaterialDeliveredAt: integer('install_material_delivered_at'),
    ownerUserId: text('owner_user_id'),
    skyOrderId: text('sky_order_id'),
  },
  (table) => [
    index('idx_esim_webhook_inbox_state_received').on(table.state, table.receivedAt),
    index('idx_esim_webhook_inbox_order').on(table.skyOrderId, table.receivedAt),
    check('esim_webhook_provider_check', sql`${table.provider} = 'esim-go-v3'`),
    check('esim_webhook_state_check', sql`${table.state} IN ('received', 'reconciliation_required')`),
    check('esim_webhook_digest_check', sql`length(${table.callbackDigest}) = 64`),
    check('esim_webhook_profile_digest_check', sql`${table.profileDigest} IS NULL OR length(${table.profileDigest}) = 64`),
    check('esim_webhook_owner_order_pair_check', sql`(${table.ownerUserId} IS NULL) = (${table.skyOrderId} IS NULL)`),
  ],
);

export const esimProviderProfileBindings = sqliteTable(
  'esim_provider_profile_bindings',
  {
    profileDigest: text('profile_digest').primaryKey(),
    provider: text('provider').notNull(),
    ownerUserId: text('owner_user_id').notNull(),
    skyOrderId: text('sky_order_id').notNull(),
    packageKey: text('package_key').notNull(),
    manifestSha256: text('manifest_sha256').notNull(),
    createdAt: integer('created_at').notNull(),
  },
  (table) => [
    uniqueIndex('idx_esim_profile_binding_order').on(table.provider, table.skyOrderId),
    index('idx_esim_profile_binding_owner').on(table.ownerUserId, table.createdAt),
    check('esim_profile_binding_provider_check', sql`${table.provider} = 'esim-go-v3'`),
    check('esim_profile_binding_digest_check', sql`length(${table.profileDigest}) = 64`),
    check('esim_profile_binding_manifest_check', sql`length(${table.manifestSha256}) = 64`),
  ],
);

export const esimProviderOrders = sqliteTable(
  'esim_provider_orders',
  {
    skyOrderId: text('sky_order_id').primaryKey(),
    provider: text('provider').notNull(),
    ownerUserId: text('owner_user_id').notNull(),
    packageKey: text('package_key').notNull(),
    manifestSha256: text('manifest_sha256').notNull(),
    pricingSnapshotJson: text('pricing_snapshot_json').notNull(),
    pricingSnapshotSha256: text('pricing_snapshot_sha256').notNull(),
    providerBundleName: text('provider_bundle_name').notNull(),
    quoteDigest: text('quote_digest').notNull(),
    quoteTotal: text('quote_total').notNull(),
    quoteCurrency: text('quote_currency').notNull(),
    state: text('state').notNull(),
    providerOrderReference: text('provider_order_reference'),
    profileDigest: text('profile_digest'),
    installMaterialCiphertext: text('install_material_ciphertext'),
    installMaterialNonce: text('install_material_nonce'),
    installMaterialDeliveryKeyHash: text('install_material_delivery_key_hash'),
    installMaterialDeliveredAt: integer('install_material_delivered_at'),
    createdAt: integer('created_at').notNull(),
    updatedAt: integer('updated_at').notNull(),
  },
  (table) => [
    uniqueIndex('idx_esim_provider_order_reference').on(table.provider, table.providerOrderReference),
    index('idx_esim_provider_orders_owner').on(table.ownerUserId, table.updatedAt),
    check('esim_provider_orders_provider_check', sql`${table.provider} = 'esim-go-v3'`),
    check('esim_provider_orders_manifest_check', sql`length(${table.manifestSha256}) = 64`),
    check('esim_provider_orders_quote_check', sql`length(${table.quoteDigest}) = 64`),
    check('esim_provider_orders_state_check', sql`${table.state} IN ('dispatch_started', 'reconciliation_required', 'provider_completed', 'profile_bound')`),
    check('esim_provider_orders_profile_digest_check', sql`${table.profileDigest} IS NULL OR length(${table.profileDigest}) = 64`),
  ],
);

export const esimIosInstallDeclarations = sqliteTable(
  'esim_ios_install_declarations',
  {
    skyOrderId: text('sky_order_id').notNull().references(() => skyCommerceOrders.id),
    ownerUserId: text('owner_user_id').notNull(),
    profileDigest: text('profile_digest').notNull().references(() => esimProviderProfileBindings.profileDigest),
    declaredAt: integer('declared_at').notNull(),
  },
  (table) => [primaryKey({ columns: [table.skyOrderId, table.ownerUserId, table.profileDigest] })],
);

export const esimGoProfileStatusEvents = sqliteTable(
  'esim_go_profile_status_events',
  {
    callbackDigest: text('callback_digest').primaryKey().notNull().references(() => esimProviderWebhookInbox.callbackDigest),
    profileStatus: text('profile_status', { enum: ['Downloaded', 'Installed', 'Released'] }).notNull(),
    eventAt: integer('event_at').notNull(),
  },
  (table) => [
    check('esim_go_profile_status_check', sql`${table.profileStatus} IN ('Downloaded', 'Installed', 'Released')`),
    check('esim_go_profile_event_time_check', sql`${table.eventAt} >= 0`),
  ],
);

export const simBindings = sqliteTable('sim_bindings', {
  id: text('id').primaryKey().notNull(),
  ownerUserId: text('owner_user_id').notNull(),
  simDigest: text('sim_digest').notNull(),
  deviceDigest: text('device_digest').notNull(),
  boundAt: integer('bound_at').notNull(),
  revokedAt: integer('revoked_at'),
}, (table) => [
  uniqueIndex('sim_bindings_active_sim').on(table.simDigest).where(sql`${table.revokedAt} IS NULL`),
  index('sim_bindings_sim_revoked').on(table.simDigest, table.revokedAt),
  check('sim_bindings_sim_digest_check', sql`length(${table.simDigest}) = 64`),
  check('sim_bindings_device_digest_check', sql`length(${table.deviceDigest}) = 64`),
  check('sim_bindings_revoke_time_check', sql`${table.revokedAt} IS NULL OR ${table.revokedAt} >= ${table.boundAt}`),
]);

export const esimDeviceInstallChallenges = sqliteTable(
  'esim_device_install_challenges',
  {
    id: text('id').primaryKey(),
    skyOrderId: text('sky_order_id').notNull(),
    ownerUserId: text('owner_user_id').notNull(),
    profileDigest: text('profile_digest').notNull(),
    deviceRef: text('device_ref').notNull(),
    nonceSha256: text('nonce_sha256').notNull(),
    createdAt: integer('created_at').notNull(),
    expiresAt: integer('expires_at').notNull(),
    consumedAt: integer('consumed_at'),
  },
  (table) => [
    index('idx_esim_install_challenges_order').on(table.ownerUserId, table.skyOrderId, table.createdAt),
    check('esim_install_challenge_profile_digest_check', sql`length(${table.profileDigest}) = 64`),
    check('esim_install_challenge_nonce_check', sql`length(${table.nonceSha256}) = 64`),
    check('esim_install_challenge_expiry_check', sql`${table.expiresAt} > ${table.createdAt}`),
  ],
);

export const esimDeviceInstallReceipts = sqliteTable(
  'esim_device_install_receipts',
  {
    challengeId: text('challenge_id').primaryKey(),
    skyOrderId: text('sky_order_id').notNull(),
    ownerUserId: text('owner_user_id').notNull(),
    profileDigest: text('profile_digest').notNull(),
    deviceRef: text('device_ref').notNull(),
    issuerId: text('issuer_id').notNull(),
    keyId: text('key_id').notNull(),
    receiptSha256: text('receipt_sha256').notNull(),
    evidenceSource: text('evidence_source').notNull(),
    observedAt: integer('observed_at').notNull(),
    verifiedAt: integer('verified_at').notNull(),
  },
  (table) => [
    uniqueIndex('idx_esim_install_receipt_order').on(table.skyOrderId),
    index('idx_esim_install_receipt_owner').on(table.ownerUserId, table.verifiedAt),
    check('esim_install_receipt_profile_digest_check', sql`length(${table.profileDigest}) = 64`),
    check('esim_install_receipt_hash_check', sql`length(${table.receiptSha256}) = 64`),
    check('esim_install_receipt_source_check', sql`${table.evidenceSource} IN ('carrier_privileged', 'oem_euicc_controller')`),
  ],
);

export const esimDeviceGatewayChallenges = sqliteTable(
  'esim_device_gateway_challenges',
  {
    id: text('id').primaryKey(),
    skyOrderId: text('sky_order_id').notNull(),
    ownerUserId: text('owner_user_id').notNull(),
    profileDigest: text('profile_digest').notNull(),
    deviceRef: text('device_ref').notNull(),
    installReceiptSha256: text('install_receipt_sha256').notNull(),
    starterPackId: text('starter_pack_id').notNull(),
    starterPackVersion: text('starter_pack_version').notNull(),
    starterPackManifestSha256: text('starter_pack_manifest_sha256').notNull(),
    nonceSha256: text('nonce_sha256').notNull(),
    createdAt: integer('created_at').notNull(),
    expiresAt: integer('expires_at').notNull(),
    consumedAt: integer('consumed_at'),
  },
  (table) => [
    index('idx_esim_gateway_challenge_order').on(table.ownerUserId, table.skyOrderId, table.createdAt),
    check('esim_gateway_challenge_profile_check', sql`length(${table.profileDigest}) = 64`),
    check('esim_gateway_challenge_install_receipt_check', sql`length(${table.installReceiptSha256}) = 64`),
    check('esim_gateway_challenge_pack_hash_check', sql`length(${table.starterPackManifestSha256}) = 64`),
    check('esim_gateway_challenge_nonce_check', sql`length(${table.nonceSha256}) = 64`),
    check('esim_gateway_challenge_expiry_check', sql`${table.expiresAt} > ${table.createdAt}`),
  ],
);

export const esimDeviceGatewayKeys = sqliteTable(
  'esim_device_gateway_keys',
  {
    authorityId: text('authority_id').notNull(),
    ownerUserId: text('owner_user_id').notNull(),
    deviceRef: text('device_ref').notNull(),
    keyId: text('key_id').notNull(),
    algorithm: text('algorithm').notNull(),
    publicKeyHex: text('public_key_hex').notNull(),
    publicKeySha256: text('public_key_sha256').notNull(),
    applicationPackage: text('application_package').notNull(),
    minimumApplicationVersion: text('minimum_application_version').notNull(),
    signingCertificateSha256: text('signing_certificate_sha256').notNull(),
    securityLevel: text('security_level').notNull(),
    verifiedBootState: text('verified_boot_state').notNull(),
    attestedAt: integer('attested_at').notNull(),
    status: text('status').notNull().default('active'),
    revokedAt: integer('revoked_at'),
  },
  (table) => [
    primaryKey({ columns: [table.ownerUserId, table.deviceRef, table.keyId], name: 'pk_esim_device_gateway_keys' }),
    uniqueIndex('idx_esim_device_gateway_key_fingerprint').on(table.authorityId, table.keyId),
    index('idx_esim_device_gateway_key_owner').on(table.ownerUserId, table.deviceRef, table.status),
    check('esim_device_gateway_key_algorithm_check', sql`${table.algorithm} = 'ES256'`),
    check('esim_device_gateway_key_public_check', sql`length(${table.publicKeyHex}) = 130 AND substr(${table.publicKeyHex}, 1, 2) = '04'`),
    check('esim_device_gateway_key_fingerprint_check', sql`length(${table.publicKeySha256}) = 64 AND ${table.keyId} = ${table.publicKeySha256}`),
    check('esim_device_gateway_key_signer_check', sql`length(${table.signingCertificateSha256}) = 64`),
    check('esim_device_gateway_key_security_check', sql`${table.securityLevel} IN ('TRUSTED_ENVIRONMENT', 'STRONG_BOX')`),
    check('esim_device_gateway_key_boot_check', sql`${table.verifiedBootState} = 'VERIFIED'`),
    check('esim_device_gateway_key_status_check', sql`${table.status} IN ('active', 'revoked')`),
    check('esim_device_gateway_key_revoked_check', sql`(${table.status} = 'active' AND ${table.revokedAt} IS NULL) OR (${table.status} = 'revoked' AND ${table.revokedAt} IS NOT NULL)`),
  ],
);

export const esimDeviceEntitlements = sqliteTable(
  'esim_device_entitlements',
  {
    challengeId: text('challenge_id').primaryKey(),
    skyOrderId: text('sky_order_id').notNull(),
    ownerUserId: text('owner_user_id').notNull(),
    profileDigest: text('profile_digest').notNull(),
    deviceRef: text('device_ref').notNull(),
    installReceiptSha256: text('install_receipt_sha256').notNull(),
    authorityId: text('authority_id').notNull(),
    keyId: text('key_id').notNull(),
    signatureAlgorithm: text('signature_algorithm'),
    devicePublicKeySha256: text('device_public_key_sha256'),
    starterPackId: text('starter_pack_id').notNull(),
    starterPackVersion: text('starter_pack_version').notNull(),
    starterPackManifestSha256: text('starter_pack_manifest_sha256').notNull(),
    receiptSha256: text('receipt_sha256').notNull(),
    observedAt: integer('observed_at').notNull(),
    activatedAt: integer('activated_at').notNull(),
  },
  (table) => [
    uniqueIndex('idx_esim_device_entitlement_order').on(table.skyOrderId),
    index('idx_esim_device_entitlement_owner').on(table.ownerUserId, table.activatedAt),
    check('esim_device_entitlement_profile_check', sql`length(${table.profileDigest}) = 64`),
    check('esim_device_entitlement_install_receipt_check', sql`length(${table.installReceiptSha256}) = 64`),
    check('esim_device_entitlement_pack_hash_check', sql`length(${table.starterPackManifestSha256}) = 64`),
    check('esim_device_entitlement_receipt_check', sql`length(${table.receiptSha256}) = 64`),
  ],
);

export const esimCloudAccessKeys = sqliteTable('esim_cloud_access_keys', {
  id: text('id').primaryKey(),
  skyOrderId: text('sky_order_id').notNull(),
  ownerUserId: text('owner_user_id').notNull(),
  deviceRef: text('device_ref').notNull(),
  entitlementReceiptSha256: text('entitlement_receipt_sha256').notNull(),
  tokenSha256: text('token_sha256').notNull(),
  scopesJson: text('scopes_json').notNull(),
  createdAt: integer('created_at').notNull(),
  expiresAt: integer('expires_at').notNull(),
  revokedAt: integer('revoked_at'),
  activeSlot: text('active_slot'),
  replacedById: text('replaced_by_id'),
}, (table) => [
  uniqueIndex('idx_esim_cloud_token').on(table.tokenSha256),
  uniqueIndex('idx_esim_cloud_active_order').on(table.activeSlot),
  index('idx_esim_cloud_owner').on(table.ownerUserId, table.skyOrderId, table.createdAt),
  check('esim_cloud_hash_check', sql`length(${table.tokenSha256})=64 AND length(${table.entitlementReceiptSha256})=64`),
  check('esim_cloud_expiry_check', sql`${table.expiresAt}>${table.createdAt}`),
  check('esim_cloud_active_check', sql`(${table.revokedAt} IS NULL AND ${table.activeSlot} IS NOT NULL AND ${table.activeSlot}=${table.skyOrderId}) OR (${table.revokedAt} IS NOT NULL AND ${table.activeSlot} IS NULL)`),
]);

export const csvTrialPayments = sqliteTable('csv_trial_payments', {
  id: text('id').primaryKey(),
  jobId: text('job_id').notNull(),
  mode: text('mode').notNull(),
  sessionId: text('session_id'),
  createdAt: integer('created_at').notNull(),
}, (table) => [uniqueIndex('idx_csv_trial_session').on(table.sessionId)]);

export const rockstarServiceEntitlements = sqliteTable('rockstar_service_entitlements', {
  issuerId: text('issuer_id').notNull(),
  claimId: text('claim_id').notNull(),
  ownerUserId: text('owner_user_id').notNull(),
  offerId: text('offer_id').notNull(),
  purchaseReferenceSha256: text('purchase_reference_sha256').notNull(),
  claimCodeSha256: text('claim_code_sha256').notNull(),
  formFactor: text('form_factor').notNull(),
  scopesJson: text('scopes_json').notNull(),
  issuerKeyId: text('issuer_key_id').notNull(),
  claimSignature: text('claim_signature').notNull(),
  status: text('status').notNull().default('active'),
  claimedAt: integer('claimed_at').notNull(),
  expiresAt: integer('expires_at'),
  revokedAt: integer('revoked_at'),
}, (table) => [
  primaryKey({ columns: [table.issuerId, table.claimId] }),
  index('idx_rockstar_entitlement_owner_status').on(table.ownerUserId, table.status, table.claimedAt),
  uniqueIndex('idx_rockstar_entitlement_code').on(table.claimCodeSha256),
  uniqueIndex('idx_rockstar_entitlement_purchase_ref').on(table.issuerId, table.purchaseReferenceSha256),
  check('rockstar_entitlement_form_factor_check', sql`${table.formFactor} IN ('physical_sim', 'esim', 'service_only')`),
  check('rockstar_entitlement_status_check', sql`${table.status} IN ('active', 'refunded', 'revoked', 'expired')`),
  check('rockstar_entitlement_purchase_hash_check', sql`length(${table.purchaseReferenceSha256}) = 64`),
  check('rockstar_entitlement_code_hash_check', sql`length(${table.claimCodeSha256}) = 64`),
]);

export const rockstarEntitlementEvents = sqliteTable('rockstar_entitlement_events', {
  issuerId: text('issuer_id').notNull(),
  eventId: text('event_id').notNull(),
  claimId: text('claim_id').notNull(),
  purchaseReferenceSha256: text('purchase_reference_sha256').notNull(),
  eventType: text('event_type').notNull(),
  issuerKeyId: text('issuer_key_id').notNull(),
  eventSha256: text('event_sha256').notNull(),
  signature: text('signature').notNull(),
  receivedAt: integer('received_at').notNull(),
  appliedAt: integer('applied_at'),
}, (table) => [
  primaryKey({ columns: [table.issuerId, table.eventId] }),
  index('idx_rockstar_entitlement_event_claim').on(table.issuerId, table.claimId, table.receivedAt),
  check('rockstar_entitlement_event_hash_check', sql`length(${table.purchaseReferenceSha256}) = 64 AND length(${table.eventSha256}) = 64`),
  check('rockstar_entitlement_event_type_check', sql`${table.eventType} IN ('refunded', 'revoked')`),
]);

export const rockstarEntitlementIssuerDeliveries = sqliteTable('rockstar_entitlement_issuer_deliveries', {
  issuerId: text('issuer_id').notNull(),
  idempotencyKeySha256: text('idempotency_key_sha256').notNull(),
  requestSha256: text('request_sha256').notNull(),
  purchaseReferenceSha256: text('purchase_reference_sha256').notNull(),
  claimId: text('claim_id').notNull(),
  claimJson: text('claim_json').notNull(),
  claimJsonSha256: text('claim_json_sha256').notNull(),
  codeEncryptionKeyId: text('code_encryption_key_id').notNull().default('legacy'),
  claimCodeCiphertext: text('claim_code_ciphertext'),
  claimCodeNonce: text('claim_code_nonce'),
  state: text('state').notNull().default('prepared'),
  createdAt: integer('created_at').notNull(),
  updatedAt: integer('updated_at').notNull(),
  deliveredAt: integer('delivered_at'),
}, (table) => [
  primaryKey({ columns: [table.issuerId, table.idempotencyKeySha256] }),
  uniqueIndex('idx_rockstar_entitlement_issuer_delivery_claim').on(table.issuerId, table.claimId),
  index('idx_rockstar_entitlement_issuer_delivery_purchase').on(table.issuerId, table.purchaseReferenceSha256, table.createdAt),
  check('rockstar_entitlement_issuer_delivery_hashes_check', sql`length(${table.idempotencyKeySha256}) = 64 AND length(${table.requestSha256}) = 64 AND length(${table.purchaseReferenceSha256}) = 64 AND length(${table.claimJsonSha256}) = 64`),
  check('rockstar_entitlement_issuer_delivery_claim_json_check', sql`json_valid(${table.claimJson})`),
  check('rockstar_entitlement_issuer_delivery_state_check', sql`(${table.state} = 'prepared' AND ${table.claimCodeCiphertext} IS NOT NULL AND ${table.claimCodeNonce} IS NOT NULL AND ${table.deliveredAt} IS NULL) OR (${table.state} = 'delivered' AND ${table.claimCodeCiphertext} IS NULL AND ${table.claimCodeNonce} IS NULL AND ${table.deliveredAt} IS NOT NULL)`),
]);

export const rockstarEntitlementIssuerRateLimits = sqliteTable('rockstar_entitlement_issuer_rate_limits', {
  issuerId: text('issuer_id').primaryKey(),
  windowStartedAt: integer('window_started_at').notNull(),
  requestCount: integer('request_count').notNull(),
  updatedAt: integer('updated_at').notNull(),
}, (table) => [
  check('rockstar_entitlement_issuer_rate_limit_count_check', sql`${table.requestCount} >= 0`),
]);


export const skyCampusProfiles = sqliteTable(
  'sky_campus_profiles',
  {
    id: text('id').primaryKey(),
    userId: text('user_id').notNull(),
    campusId: text('campus_id').notNull(),
    handle: text('handle').notNull(),
    displayName: text('display_name').notNull(),
    affiliation: text('affiliation').notNull(),
    affiliationStatus: text('affiliation_status').notNull(),
    headline: text('headline').notNull().default(''),
    bio: text('bio').notNull().default(''),
    skillsJson: text('skills_json').notNull().default('[]'),
    interestsJson: text('interests_json').notNull().default('[]'),
    lookingForJson: text('looking_for_json').notNull().default('[]'),
    linksJson: text('links_json').notNull().default('[]'),
    isPublic: integer('is_public').notNull().default(1),
    createdAt: text('created_at').notNull(),
    updatedAt: text('updated_at').notNull(),
  },
  (table) => [
    uniqueIndex('idx_sky_campus_profile_user_campus').on(table.userId, table.campusId),
    uniqueIndex('idx_sky_campus_profile_handle').on(table.campusId, table.handle),
    index('idx_sky_campus_profile_public').on(table.campusId, table.isPublic, table.updatedAt),
  ],
);

export const skyCampusItems = sqliteTable(
  'sky_campus_items',
  {
    id: text('id').primaryKey(),
    ownerUserId: text('owner_user_id').notNull(),
    campusId: text('campus_id').notNull(),
    kind: text('kind').notNull(),
    title: text('title').notNull(),
    summary: text('summary').notNull(),
    tagsJson: text('tags_json').notNull().default('[]'),
    detailsJson: text('details_json').notNull().default('{}'),
    status: text('status').notNull().default('active'),
    visibility: text('visibility').notNull().default('campus'),
    startsAt: text('starts_at'),
    endsAt: text('ends_at'),
    createdAt: text('created_at').notNull(),
    updatedAt: text('updated_at').notNull(),
  },
  (table) => [
    index('idx_sky_campus_items_feed').on(table.campusId, table.kind, table.status, table.updatedAt),
    index('idx_sky_campus_items_owner').on(table.ownerUserId, table.updatedAt),
  ],
);

export const skyCampusEdges = sqliteTable(
  'sky_campus_edges',
  {
    id: text('id').primaryKey(),
    actorUserId: text('actor_user_id').notNull(),
    campusId: text('campus_id').notNull(),
    edgeType: text('edge_type').notNull(),
    targetType: text('target_type').notNull(),
    targetId: text('target_id').notNull(),
    note: text('note').notNull().default(''),
    status: text('status').notNull(),
    createdAt: text('created_at').notNull(),
    updatedAt: text('updated_at').notNull(),
  },
  (table) => [
    uniqueIndex('idx_sky_campus_edge_unique').on(
      table.actorUserId,
      table.edgeType,
      table.targetType,
      table.targetId,
    ),
    index('idx_sky_campus_edge_target').on(table.campusId, table.targetType, table.targetId, table.status),
  ],
);

export const skyCampusTags = sqliteTable(
  'sky_campus_tags',
  {
    tagId: text('tag_id').primaryKey(),
    ownerUserId: text('owner_user_id').notNull(),
    campusId: text('campus_id').notNull(),
    mode: text('mode').notNull(),
    destination: text('destination').notNull(),
    label: text('label').notNull().default(''),
    placement: text('placement').notNull().default(''),
    active: integer('active').notNull().default(1),
    createdAt: text('created_at').notNull(),
    updatedAt: text('updated_at').notNull(),
  },
  (table) => [
    index('idx_sky_campus_tags_owner').on(table.ownerUserId, table.campusId, table.createdAt),
    index('idx_sky_campus_tags_active').on(table.campusId, table.active),
  ],
);

export const skyCampusTagEvents = sqliteTable(
  'sky_campus_tag_events',
  {
    id: text('id').primaryKey(),
    tagId: text('tag_id').notNull(),
    source: text('source').notNull(),
    occurredAt: text('occurred_at').notNull(),
  },
  (table) => [
    index('idx_sky_campus_tag_events_tag').on(table.tagId, table.occurredAt),
    index('idx_sky_campus_tag_events_source').on(table.source, table.occurredAt),
  ],
);

export const skyCampusReports = sqliteTable(
  'sky_campus_reports',
  {
    id: text('id').primaryKey(),
    reporterUserId: text('reporter_user_id').notNull(),
    campusId: text('campus_id').notNull(),
    targetType: text('target_type').notNull(),
    targetId: text('target_id').notNull(),
    reason: text('reason').notNull(),
    detail: text('detail').notNull().default(''),
    status: text('status').notNull().default('open'),
    createdAt: text('created_at').notNull(),
    updatedAt: text('updated_at').notNull(),
  },
  (table) => [
    uniqueIndex('idx_sky_campus_report_unique').on(
      table.reporterUserId,
      table.targetType,
      table.targetId,
    ),
    index('idx_sky_campus_reports_target').on(table.campusId, table.targetType, table.targetId, table.status),
  ],
);


export const skyCodeRepositories = sqliteTable('sky_code_repositories', {
  id: text('id').primaryKey(), userId: text('user_id').notNull(),
  revision: integer('revision').notNull().default(0), headId: text('head_id'),
  hidden: integer('hidden').notNull().default(0), updatedAt: integer('updated_at').notNull(),
}, table => [index('idx_sky_code_owner').on(table.userId)]);
export const skyCodeCommits = sqliteTable('sky_code_commits', {
  id: text('id').primaryKey(), repoId: text('repo_id').notNull().references(() => skyCodeRepositories.id),
  revision: integer('revision').notNull(), parentId: text('parent_id'),
  payload: text('payload').notNull(), createdAt: integer('created_at').notNull(),
}, table => [uniqueIndex('idx_sky_code_repo_revision').on(table.repoId, table.revision)]);

// Local monthly billing fixtures; never a real funded balance or payment authority.
export const skyMonthlySandboxInvoices = sqliteTable('sky_monthly_sandbox_invoices', {
  id: text('id').primaryKey(), ownerId: text('owner_id').notNull(), period: text('period').notNull(),
  currency: text('currency').notNull().default('JPY'), status: text('status').notNull().default('draft'),
  totalMinor: integer('total_minor').notNull().default(0), capMinor: integer('cap_minor').notNull().default(1000),
  providerReceipt: text('provider_receipt'), createdAt: integer('created_at').notNull(),
}, t => [uniqueIndex('idx_sky_monthly_sandbox_owner_period').on(t.ownerId,t.period),
  check('monthly_sandbox_currency',sql`${t.currency}='JPY'`),
  check('monthly_sandbox_status',sql`${t.status} IN ('draft','issued','paid')`),
  check('monthly_sandbox_total',sql`${t.totalMinor} BETWEEN 0 AND 1000`),
  check('monthly_sandbox_cap',sql`${t.capMinor}=1000`)]);
export const skyMonthlySandboxQuotes = sqliteTable('sky_monthly_sandbox_quotes', {
  id: text('id').primaryKey(), ownerId: text('owner_id').notNull(), invoiceId: text('invoice_id').notNull(),
  inputJson: text('input_json').notNull(), inputHash: text('input_hash').notNull(), rateVersion: text('rate_version').notNull(),
  quantity: integer('quantity').notNull(), amountMinor: integer('amount_minor').notNull(),
  expiresAt: integer('expires_at').notNull(), createdAt: integer('created_at').notNull(),
}, t => [check('monthly_sandbox_quantity',sql`${t.quantity} BETWEEN 1 AND 20`),check('monthly_sandbox_amount',sql`${t.amountMinor} BETWEEN 10 AND 200`)]);
export const skyMonthlySandboxUsage = sqliteTable('sky_monthly_sandbox_usage', {
  quoteId: text('quote_id').primaryKey(), ownerId: text('owner_id').notNull(),
  invoiceId: text('invoice_id').notNull().references(() => skyMonthlySandboxInvoices.id),
  jobId: text('job_id').notNull(), amountMinor: integer('amount_minor').notNull(), createdAt: integer('created_at').notNull(),
}, t => [uniqueIndex('idx_sky_monthly_sandbox_job').on(t.jobId)]);

export const skyCloudMonthlyInvoices = sqliteTable('sky_cloud_monthly_invoices', {
 id:text('id').primaryKey(),ownerId:text('owner_id').notNull(),period:text('period').notNull(),currency:text('currency').notNull(),
 stripeAccountId:text('stripe_account_id').notNull(),status:text('status').notNull().default('draft'),totalMinor:integer('total_minor').notNull().default(0),
 stripeCustomerId:text('stripe_customer_id'),stripeInvoiceId:text('stripe_invoice_id'),stripeItemId:text('stripe_item_id'),
 hostedInvoiceUrl:text('hosted_invoice_url'),submissionStartedAt:integer('submission_started_at'),createdAt:integer('created_at').notNull(),updatedAt:integer('updated_at').notNull(),
},t=>[uniqueIndex('idx_sky_cloud_monthly_contract').on(t.ownerId,t.period,t.currency,t.stripeAccountId),uniqueIndex('idx_sky_cloud_monthly_stripe_invoice').on(t.stripeInvoiceId),check('sky_cloud_monthly_total',sql`${t.totalMinor} BETWEEN 0 AND 1000000`),check('sky_cloud_monthly_state',sql`${t.status} IN ('draft','submitting','open','paid','attention')`)]);
export const skyCloudMonthlyItems = sqliteTable('sky_cloud_monthly_items',{
 sourceKind:text('source_kind').notNull(),sourceId:text('source_id').notNull(),invoiceId:text('invoice_id').notNull().references(()=>skyCloudMonthlyInvoices.id),ownerId:text('owner_id').notNull(),providerId:text('provider_id').notNull(),providerReference:text('provider_reference').notNull(),amountMinor:integer('amount_minor').notNull(),currency:text('currency').notNull(),pricingVersion:text('pricing_version').notNull(),usageJson:text('usage_json').notNull(),sourceDigest:text('source_digest').notNull(),occurredAt:integer('occurred_at').notNull(),
},t=>[primaryKey({columns:[t.sourceKind,t.sourceId]}),uniqueIndex('idx_sky_cloud_monthly_provider_reference').on(t.providerId,t.providerReference),check('sky_cloud_monthly_source_kind',sql`${t.sourceKind} IN ('a2a','remote_llm')`),check('sky_cloud_monthly_item_amount',sql`${t.amountMinor}>=0`)]);
export const skyCloudMonthlyEvents = sqliteTable('sky_cloud_monthly_events',{
 eventId:text('event_id').primaryKey(),invoiceId:text('invoice_id').notNull(),type:text('type').notNull(),processedAt:integer('processed_at').notNull(),
});

// Sandbox-only, opt-in monthly collection and atomic execution restrictions.
export const skyRecurringContracts = sqliteTable('sky_recurring_contracts', {
 id:text('id').primaryKey(), ownerId:text('owner_id').notNull().unique(), stripeAccountId:text('stripe_account_id').notNull(),
 customerId:text('customer_id').notNull(), paymentMethodId:text('payment_method_id').notNull(), paymentRevision:integer('payment_revision').notNull().default(0),
 consentVersion:text('consent_version').notNull(), creditMinor:integer('credit_minor').notNull(), periodStart:integer('period_start').notNull(),periodEnd:integer('period_end').notNull(),
 status:text('status').notNull(),accessUntil:integer('access_until').notNull(),lease:text('lease'),leaseUntil:integer('lease_until').notNull().default(0),createdAt:integer('created_at').notNull(),updatedAt:integer('updated_at').notNull(),
},t=>[check('sky_recurring_credit',sql`${t.creditMinor}=14000`),check('sky_recurring_period',sql`${t.periodEnd}>${t.periodStart}`),check('sky_recurring_state',sql`${t.status} IN ('active','collecting','past_due','cancelled','disputed')`)]);
export const skyRecurringCharges = sqliteTable('sky_recurring_charges', {
 id:text('id').primaryKey(),contractId:text('contract_id').notNull().references(()=>skyRecurringContracts.id),periodStart:integer('period_start').notNull(),periodEnd:integer('period_end').notNull(),status:text('status').notNull(),
 invoiceId:text('invoice_id').unique(),itemId:text('item_id'),startedAt:integer('started_at').notNull(),attemptRevision:integer('attempt_revision').notNull().default(-1),attemptKeyRevision:integer('attempt_key_revision').notNull().default(-1),attemptStartedAt:integer('attempt_started_at'),paidAt:integer('paid_at'),
},t=>[uniqueIndex('sky_recurring_charge_period').on(t.contractId,t.periodStart),check('sky_recurring_charge_state',sql`${t.status} IN ('creating','open','paid','attention')`)]);

// Owner-only hosted monthly Sandbox acceptance; prior contract snapshot is retained.
export const skyHostedMonthlyTests = sqliteTable('sky_hosted_monthly_tests', {
 ownerId:text('owner_id').primaryKey(),id:text('id').notNull().unique(),contractId:text('contract_id').notNull(),oldContractJson:text('old_contract_json').notNull(),
 stripeAccountId:text('stripe_account_id').notNull(),createdAt:integer('created_at').notNull(),periodStart:integer('period_start').notNull(),periodEnd:integer('period_end').notNull(),
 phase:text('phase').notNull().default('migrating'),fixtureMinor:integer('fixture_minor').notNull().default(0),customerId:text('customer_id'),failMethodId:text('fail_method_id'),goodMethodId:text('good_method_id'),
 lease:text('lease'),leaseUntil:integer('lease_until').notNull().default(0),
},t=>[check('sky_hosted_fixture',sql`${t.fixtureMinor} IN (0,10000)`),check('sky_hosted_phase',sql`${t.phase} IN ('migrating','active','capped','unpaid','restored')`)]);
export const skyHostedMonthlyEvents=sqliteTable('sky_hosted_monthly_events',{
 id:text('id').primaryKey(),type:text('type').notNull(),invoiceId:text('invoice_id').notNull(),processedAt:integer('processed_at').notNull(),
});

// Sky Home, community OS and connected source persistence.
export const skyLinuxServiceDocuments = sqliteTable('sky_linux_service_documents', {
  id:text('id').primaryKey(),ownerUserId:text('owner_user_id').notNull(),kind:text('kind').notNull(),
  revision:integer('revision').notNull().default(0),payload:text('payload').notNull(),updatedAt:integer('updated_at').notNull(),
}, table=>[index('idx_sky_linux_service_owner').on(table.ownerUserId,table.kind,table.updatedAt)]);
export const skyLinuxServiceReceipts = sqliteTable('sky_linux_service_receipts', {
  id:text('id').primaryKey(),workspaceId:text('workspace_id').notNull(),digest:text('digest').notNull(),
  kind:text('kind').notNull(),payload:text('payload').notNull(),createdAt:integer('created_at').notNull(),
}, table=>[index('idx_sky_linux_receipt_workspace').on(table.workspaceId,table.createdAt)]);

export const rockstarServiceSetups = sqliteTable('rockstar_service_setups', {
  id: text('id').primaryKey(),
  ownerUserId: text('owner_user_id').notNull().unique(),
  revision: integer('revision').notNull().default(0),
  payload: text('payload').notNull(),
  updatedAt: integer('updated_at').notNull(),
}, table => [
  uniqueIndex('idx_rockstar_service_setup_session').on(sql`json_extract(${table.payload},'$.billing.sessionId')`),
]);

export const skyAgentSettings = sqliteTable('sky_agent_settings', {
  ownerUserId: text('owner_user_id').notNull(),
  id: text('id').notNull(),
  sourceTool: text('source_tool'),
  settings: text('settings').notNull(),
  revision: integer('revision').notNull(),
  createdAt: integer('created_at').notNull(),
  updatedAt: integer('updated_at').notNull(),
}, table => [uniqueIndex('idx_sky_agent_settings_owner_id').on(table.ownerUserId,table.id),
  index('idx_sky_agent_settings_owner_updated').on(table.ownerUserId,table.updatedAt)]);

export const skyFeatureAdditions = sqliteTable('sky_feature_additions', {
  ownerUserId: text('owner_user_id').notNull(),
  feature: text('feature').notNull(),
  enabled: integer('enabled').notNull(),
  purpose: text('purpose').notNull(),
  revision: integer('revision').notNull(),
  updatedAt: integer('updated_at').notNull(),
}, table => [uniqueIndex('idx_sky_feature_additions_owner_feature').on(table.ownerUserId, table.feature)]);

export const skyHubPlugins = sqliteTable('sky_hub_plugins', {
  ownerUserId: text('owner_user_id').notNull(),
  pluginKey: text('plugin_key').notNull(),
  kind: text('kind').notNull(),
  resource: text('resource').notNull(),
  enabled: integer('enabled').notNull(),
  revision: integer('revision').notNull(),
  metadata: text('metadata').notNull(),
  consentVersion: text('consent_version'),
  updatedAt: integer('updated_at').notNull(),
}, table=>[uniqueIndex('idx_sky_hub_plugins_owner_key').on(table.ownerUserId,table.pluginKey)]);

// Public X post cache and a global API request window; never stores credentials.
export const eveConversations = sqliteTable('eve_conversations', {
  ownerId: text('owner_id').notNull(), id: text('id').notNull(),
  revision: integer('revision').notNull(), remember: integer('remember').notNull(),
  envelope: text('envelope').notNull(), updatedAt: integer('updated_at').notNull(),
  saveToken: text('save_token').notNull(),
  deletedAt: integer('deleted_at').notNull().default(0),
}, table => [primaryKey({columns:[table.ownerId,table.id]})]);
export const eveMessages = sqliteTable('eve_messages', {
  seq: integer('seq').primaryKey({autoIncrement:true}),ownerId:text('owner_id').notNull(),
  threadId:text('thread_id').notNull(),messageId:text('message_id').notNull(),
  envelope:text('envelope').notNull(),updatedAt:integer('updated_at').notNull(),
}, table => [uniqueIndex('eve_messages_identity').on(table.ownerId,table.threadId,table.messageId)]);
export const eveMemoryTerms = sqliteTable('eve_memory_terms', {
  ownerId:text('owner_id').notNull(),token:text('token').notNull(),threadId:text('thread_id').notNull(),messageId:text('message_id').notNull(),
}, table => [primaryKey({columns:[table.ownerId,table.token,table.threadId,table.messageId]})]);

export const skyXFeedState = sqliteTable('sky_x_feed_state', {
  key: text('key').primaryKey(),
  payload: text('payload').notNull().default('[]'),
  remoteUserId: text('remote_user_id'),
  fetchedAt: integer('fetched_at').notNull().default(0),
  nextRefreshAt: integer('next_refresh_at').notNull().default(0),
  retryAfter: integer('retry_after').notNull().default(0),
  leaseId: text('lease_id'),
  leaseUntil: integer('lease_until').notNull().default(0),
  windowDay: text('window_day').notNull().default(''),
  requestCount: integer('request_count').notNull().default(0),
  errorCode: text('error_code'),
});

export const skySocialProfiles = sqliteTable('sky_social_profiles', {
  id:text('id').primaryKey(), ownerId:text('owner_id').notNull().unique(),
  name:text('name').notNull(), createdAt:integer('created_at').notNull(),
});
export const skyCommunities = sqliteTable('sky_communities', {
  id:text('id').primaryKey(), ownerId:text('owner_id').notNull(), name:text('name').notNull(),
  description:text('description').notNull(), rules:text('rules').notNull(),
  visibility:text('visibility').notNull(), inviteHash:text('invite_hash'),
  recoveryHash:text('recovery_hash'), osRevision:integer('os_revision').notNull().default(0),
  postMode:text('post_mode').notNull().default('members'),
  createdAt:integer('created_at').notNull(), archivedAt:integer('archived_at').notNull().default(0),
});
export const skyCommunityMembers = sqliteTable('sky_community_members', {
  communityId:text('community_id').notNull(), profileId:text('profile_id').notNull(),
  joinedAt:integer('joined_at').notNull(),
}, table=>[primaryKey({columns:[table.communityId,table.profileId]})]);
export const skySocialFollows = sqliteTable('sky_social_follows', {
  followerId:text('follower_id').notNull(), followingId:text('following_id').notNull(), createdAt:integer('created_at').notNull(),
}, table=>[primaryKey({columns:[table.followerId,table.followingId]})]);
export const skySocialPosts = sqliteTable('sky_social_posts', {
  id:text('id').primaryKey(), authorId:text('author_id').notNull(), communityId:text('community_id'),
  content:text('content').notNull(), attachment:text('attachment'), createdAt:integer('created_at').notNull(),
  replyTo:text('reply_to'),
}, table=>[index('sky_social_posts_created').on(table.createdAt,table.id),index('sky_social_posts_community').on(table.communityId,table.createdAt),index('sky_social_posts_reply').on(table.replyTo,table.createdAt)]);

export const skySocialReactions = sqliteTable('sky_social_reactions', {
  profileId:text('profile_id').notNull(),postId:text('post_id').notNull(),
  kind:text('kind').notNull(),createdAt:integer('created_at').notNull(),
},t=>[primaryKey({columns:[t.profileId,t.postId,t.kind]}),index('sky_social_reactions_post').on(t.postId,t.kind)]);

export const skyCommunityKeys = sqliteTable('sky_community_keys', {
  communityId:text('community_id').notNull(),profileId:text('profile_id').notNull(),keyHash:text('key_hash').notNull(),
  revokedAt:integer('revoked_at').notNull().default(0),createdAt:integer('created_at').notNull(),
},t=>[primaryKey({columns:[t.communityId,t.profileId]})]);
export const skyCommunityEditions = sqliteTable('sky_community_editions', {
  communityId:text('community_id').notNull(),version:integer('version').notNull(),
  manifest:text('manifest').notNull(),digest:text('digest').notNull(),createdAt:integer('created_at').notNull(),
},t=>[primaryKey({columns:[t.communityId,t.version]})]);
export const skyCommunityInstalls = sqliteTable('sky_community_installs', {
  ownerId:text('owner_id').notNull(),communityId:text('community_id').notNull(),version:integer('version').notNull(),
  revision:integer('revision').notNull(),manifest:text('manifest').notNull(),agentRefs:text('agent_refs').notNull(),
  active:integer('active').notNull().default(0),saveToken:text('save_token').notNull(),updatedAt:integer('updated_at').notNull(),
},t=>[primaryKey({columns:[t.ownerId,t.communityId]}),uniqueIndex('sky_community_install_active').on(t.ownerId).where(sql`${t.active}=1`)]);

export const skyXAccounts = sqliteTable('sky_x_accounts', {
  ownerId:text('owner_id').primaryKey(),remoteId:text('remote_id'),username:text('username'),displayName:text('display_name'),tokens:text('tokens'),cache:text('cache'),
  status:text('status').notNull().default('disconnected'),revision:integer('revision').notNull().default(0),
  fetchedAt:integer('fetched_at').notNull().default(0),nextRefreshAt:integer('next_refresh_at').notNull().default(0),retryAt:integer('retry_at').notNull().default(0),
  leaseId:text('lease_id'),leaseUntil:integer('lease_until').notNull().default(0),windowDay:text('window_day').notNull().default(''),requestCount:integer('request_count').notNull().default(0),errorCode:text('error_code'),
});
export const noahAgentUploads = sqliteTable('noah_agent_uploads', {
  id: text('id').primaryKey(), ownerId: text('owner_id').notNull(), manifest: text('manifest').notNull(),
  manifestSha256: text('manifest_sha256').notNull(), sourceKey: text('source_key'), sourceName: text('source_name'),
  sourceBytes: integer('source_bytes'), sourceSha256: text('source_sha256'), uploadState: text('upload_state').notNull().default('pending'),
  originalKey: text('original_key'), originalName: text('original_name'), originalBytes: integer('original_bytes'),
  originalSha256: text('original_sha256'), processingJson: text('processing_json'),
  createdAt: integer('created_at').notNull(), deletedAt: integer('deleted_at'),
}, t => [index('noah_agent_uploads_owner_created').on(t.ownerId, t.createdAt, t.id)]);

export const skyXOAuthStates = sqliteTable('sky_x_oauth_states', {
  stateHash:text('state_hash').primaryKey(),ownerId:text('owner_id').notNull(),cookieHash:text('cookie_hash').notNull(),verifier:text('verifier').notNull(),accountRevision:integer('account_revision').notNull(),expiresAt:integer('expires_at').notNull(),usedAt:integer('used_at').notNull().default(0),
}, t=>[index('sky_x_oauth_owner_expiry').on(t.ownerId,t.expiresAt)]);

export const eveDeviceJobs = sqliteTable('eve_device_jobs', {
  ownerId:text('owner_id').notNull(),jobId:text('job_id').notNull(),threadId:text('thread_id').notNull(),deviceId:text('device_id').notNull(),
  revision:integer('revision').notNull(),digest:text('digest').notNull(),envelope:text('envelope').notNull(),updatedAt:integer('updated_at').notNull(),
},table=>[uniqueIndex('idx_eve_device_job_owner_id').on(table.ownerId,table.jobId),index('idx_eve_device_jobs_thread').on(table.ownerId,table.threadId,table.updatedAt)]);

export const eveDevicePresence = sqliteTable('eve_device_presence', {
  ownerId:text('owner_id').notNull(),deviceId:text('device_id').notNull(),envelope:text('envelope').notNull(),updatedAt:integer('updated_at').notNull(),
},t=>[uniqueIndex('idx_eve_device_presence_owner_id').on(t.ownerId,t.deviceId)]);
// Common runtime observations coexist with legacy Pixel sync; neither is an execution grant.

export const eveRuntimePresence = sqliteTable('eve_runtime_presence', {
  ownerId:text('owner_id').notNull(),deviceId:text('device_id').notNull(),envelope:text('envelope').notNull(),updatedAt:integer('updated_at').notNull(),
},t=>[uniqueIndex('idx_eve_runtime_presence_owner_id').on(t.ownerId,t.deviceId)]);

export const eveDeviceCommands = sqliteTable('eve_device_commands', {
  ownerId:text('owner_id').notNull(),id:text('id').notNull(),deviceId:text('device_id').notNull(),threadId:text('thread_id').notNull(),
  digest:text('digest').notNull(),envelope:text('envelope').notNull(),state:text('state').notNull(),createdAt:integer('created_at').notNull(),expiresAt:integer('expires_at').notNull(),
},t=>[uniqueIndex('idx_eve_device_command_owner_id').on(t.ownerId,t.id),index('idx_eve_device_command_pending').on(t.ownerId,t.deviceId,t.state)]);



export const rockstarAccounts = sqliteTable('rockstar_accounts', {
  userId: text('user_id').primaryKey(),
  recoverySha256: text('recovery_sha256').notNull().unique(),
  revision: integer('revision').notNull(),
  createdAt: integer('created_at').notNull(),
  updatedAt: integer('updated_at').notNull(),
}, t => [check('rockstar_account_recovery_hash', sql`length(${t.recoverySha256}) = 64`), check('rockstar_account_revision', sql`${t.revision} >= 1`)]);


export const rockstarAccountEnrollments = sqliteTable('rockstar_account_enrollments', {
  id: text('id').primaryKey(), userId: text('user_id'), mode: text('mode').notNull(),
  bindingSha256: text('binding_sha256').notNull(), origin: text('origin').notNull(),
  recoverySha256: text('recovery_sha256'), expectedRevision: integer('expected_revision').notNull().default(0), createdAt: integer('created_at').notNull(),
  expiresAt: integer('expires_at').notNull(), consumedAt: integer('consumed_at'), completionNonce: text('completion_nonce'),
}, t => [check('rockstar_account_enrollment_mode', sql`${t.mode} IN ('signup','add','recover','login')`),
  check('rockstar_account_enrollment_binding', sql`length(${t.bindingSha256}) = 64`), index('idx_rockstar_account_enrollment_expiry').on(t.expiresAt)]);


export const rockstarAccountRateLimits = sqliteTable('rockstar_account_rate_limits', {
  requestKey: text('request_key').notNull(), window: integer('window').notNull(), attempts: integer('attempts').notNull(),
}, t => [primaryKey({ columns: [t.requestKey, t.window] }), check('rockstar_account_rate_attempts', sql`${t.attempts} > 0`)]);


export const rockstarAccountPasswords = sqliteTable('rockstar_account_passwords', {
  userId: text('user_id').primaryKey(), handle: text('handle').notNull().unique(),
  salt: text('salt').notNull(), verifier: text('verifier').notNull(), accountRevision: integer('account_revision').notNull(),
  createdAt: integer('created_at').notNull(), updatedAt: integer('updated_at').notNull(),
}, t => [check('rockstar_password_verifier', sql`length(${t.verifier}) = 64`), check('rockstar_password_revision', sql`${t.accountRevision} >= 1`)]);


export const rockstarAccountSessions = sqliteTable('rockstar_account_sessions', {
  id: text('id').primaryKey(), userId: text('user_id').notNull(), accountRevision: integer('account_revision').notNull(),
  tokenSha256: text('token_sha256').notNull().unique(), createdAt: integer('created_at').notNull(),
  expiresAt: integer('expires_at').notNull(), lastUsedAt: integer('last_used_at').notNull(), revokedAt: integer('revoked_at'),
}, t => [index('idx_rockstar_account_session_owner').on(t.userId), check('rockstar_account_session_hash', sql`length(${t.tokenSha256}) = 64`)]);
export const noahAgentDrafts = sqliteTable('noah_agent_drafts', {
  registeredUploadId: text('registered_upload_id'), registeredDraftRevision: integer('registered_draft_revision'), restoredFromRevision: integer('restored_from_revision'), purgedAt: integer('purged_at'),
  id: text('id').primaryKey(), ownerId: text('owner_id').notNull(), content: text('content').notNull(),
  revision: integer('revision').notNull(), commandId: text('command_id').notNull(), inputSha256: text('input_sha256').notNull(),
  sourceKey: text('source_key'), sourceName: text('source_name'), sourceBytes: integer('source_bytes'), sourceSha256: text('source_sha256'),
  createdAt: integer('created_at').notNull(), updatedAt: integer('updated_at').notNull(), deletedAt: integer('deleted_at'),
}, t => [index('noah_agent_drafts_owner_updated').on(t.ownerId, t.updatedAt, t.id)]);

export const noahAgentInvites = sqliteTable('noah_agent_invites', {
  executionAllowed: integer('execution_allowed').notNull().default(0),
  id: text('id').primaryKey(), ownerId: text('owner_id').notNull(), uploadId: text('upload_id').notNull().references(() => noahAgentUploads.id),
  manifestSha256: text('manifest_sha256').notNull(), sourceSha256: text('source_sha256'), tokenSha256: text('token_sha256').notNull().unique(),
  inputSha256: text('input_sha256').notNull(), recipientId: text('recipient_id'), accessScope: text('access_scope').notNull(), expiresAt: integer('expires_at').notNull(),
  maxUses: integer('max_uses').notNull(), revision: integer('revision').notNull().default(1), revokedAt: integer('revoked_at'), createdAt: integer('created_at').notNull(),
}, t => [index('noah_invites_owner_created').on(t.ownerId,t.createdAt,t.id)]);
export const noahAgentInviteClaims = sqliteTable('noah_agent_invite_claims', {
  inviteId: text('invite_id').notNull().references(() => noahAgentInvites.id), recipientId: text('recipient_id').notNull(), claimedAt: integer('claimed_at').notNull(),
}, t => [primaryKey({columns:[t.inviteId,t.recipientId]}),index('noah_invite_claims_recipient').on(t.recipientId,t.inviteId)]);

export const noahInstances = sqliteTable('noah_instances', {
  id: text('id').primaryKey(), ownerId: text('owner_id').notNull(), familyKey: text('family_key').notNull(),
  payload: text('payload').notNull(), revision: integer('revision').notNull(),
  createdAt: integer('created_at').notNull(), updatedAt: integer('updated_at').notNull(),
}, t => [uniqueIndex('noah_instances_owner_family').on(t.ownerId,t.familyKey), index('noah_instances_owner_updated').on(t.ownerId,t.updatedAt,t.id)]);

export const noahDraftObjects = sqliteTable('noah_draft_objects', {
  objectKey: text('object_key').primaryKey(), ownerId: text('owner_id').notNull(), draftId: text('draft_id').notNull(),
  bytes: integer('bytes').notNull(), sha256: text('sha256').notNull(), state: text('state').notNull(),
  writeExpiresAt: integer('write_expires_at').notNull(), orphanedAt: integer('orphaned_at'),
  createdAt: integer('created_at').notNull(), updatedAt: integer('updated_at').notNull(),
}, t => [index('noah_draft_objects_owner_state').on(t.ownerId,t.state,t.orphanedAt)]);
export const noahDraftStorageScans = sqliteTable('noah_draft_storage_scans', {
  ownerId: text('owner_id').primaryKey(), cursor: text('cursor'), lastScanAt: integer('last_scan_at'), revision: integer('revision').notNull().default(0),
});

export const noahRunnerDevices = sqliteTable('noah_runner_devices', {
  id: text('id').primaryKey(), ownerId: text('owner_id').notNull(), credentialSha256: text('credential_sha256').notNull().unique(),
  bootId: text('boot_id').notNull(), name: text('name').notNull(), platform: text('platform').notNull(),
  createdAt: integer('created_at').notNull(), lastSeenAt: integer('last_seen_at').notNull(), revokedAt: integer('revoked_at'),
}, t => [index('noah_runner_owner').on(t.ownerId,t.lastSeenAt)]);
export const noahRunnerCommands = sqliteTable('noah_runner_commands', {
  id: text('id').primaryKey(), ownerId: text('owner_id').notNull(), deviceId: text('device_id').notNull().references(() => noahRunnerDevices.id),
  bootId: text('boot_id').notNull(), kind: text('kind').notNull(), state: text('state').notNull(), requestSha256: text('request_sha256').notNull(),
  payload: text('payload').notNull(), leaseSha256: text('lease_sha256'), leaseUntil: integer('lease_until').notNull().default(0),
  stopRequested: integer('stop_requested').notNull().default(0), result: text('result'), createdAt: integer('created_at').notNull(), updatedAt: integer('updated_at').notNull(),
}, t => [index('noah_runner_queue').on(t.deviceId,t.state,t.createdAt),index('noah_runner_history').on(t.ownerId,t.updatedAt),
  index('noah_runner_usage').on(sql`json_extract(${t.payload},'$.pin.agentId')`,t.ownerId).where(sql`${t.kind}='run' AND ${t.state}='succeeded'`),
  uniqueIndex('noah_runner_one_claim').on(t.deviceId).where(sql`${t.state}='claimed'`),
  check('noah_runner_kind',sql`${t.kind} IN ('connect','run')`),check('noah_runner_state',sql`${t.state} IN ('queued','claimed','succeeded','failed','cancelled','unknown')`)]);

// Noah launch L3: isolated intake ledger (0044_noah_intake.sql).
export const noahIntakeSources = sqliteTable('noah_intake_sources', {
  id: text('id').primaryKey(),
  leaseId: text('lease_id'),
  leaseUntil: integer('lease_until').notNull().default(0),
  nextRunAt: integer('next_run_at').notNull().default(0),
  lastAttemptAt: integer('last_attempt_at'),
  lastSuccessAt: integer('last_success_at'),
  cursor: text('cursor'),
  updatedSince: text('updated_since'),
  sweepStartedAt: integer('sweep_started_at'),
  checkpointAt: integer('checkpoint_at'),
  lastFullAt: integer('last_full_at'),
  errorCode: text('error_code'),
  failureCount: integer('failure_count').notNull().default(0),
  observed: integer('observed').notNull().default(0),
  withdrawn: integer('withdrawn').notNull().default(0),
  requestCount: integer('request_count').notNull().default(0),
}, t => [
  check('noah_intake_sources_check_1', sql`${t.id} IN ('mcp-registry','hf-mcp-space','acp-registry')`),
]);
export const noahIntakeCandidates = sqliteTable('noah_intake_candidates', {
  id: text('id').primaryKey(),
  source: text('source').notNull().references(() => noahIntakeSources.id),
  externalKey: text('external_key').notNull(),
  familyId: text('family_id').notNull(),
  groupKey: text('group_key').notNull(),
  name: text('name').notNull(),
  summary: text('summary').notNull().default(''),
  summaryJa: text('summary_ja'),
  repository: text('repository'),
  host: text('host'),
  recordSha256: text('record_sha256').notNull(),
  recordJson: text('record_json').notNull(),
  state: text('state').notNull(),
  reason: text('reason'),
  running: integer('running').notNull().default(1),
  likes: integer('likes').notNull().default(0),
  sourceUpdatedAt: integer('source_updated_at'),
  firstSeenAt: integer('first_seen_at').notNull(),
  changedAt: integer('changed_at').notNull(),
  seenAt: integer('seen_at').notNull(),
  revision: integer('revision').notNull(),
  pinJson: text('pin_json'),
  pinSourceSha256: text('pin_source_sha256'),
  pinModel: text('pin_model'),
  pinAt: integer('pin_at'),
  pinSkip: text('pin_skip'),
}, t => [
  check('noah_intake_candidates_check_1', sql`length(${t.id}) BETWEEN 3 AND 300`),
  check('noah_intake_candidates_pin_json', sql`${t.pinJson} IS NULL OR (length(CAST(${t.pinJson} AS BLOB)) <= 2048 AND json_valid(${t.pinJson}))`),
  check('noah_intake_candidates_pin_source', sql`${t.pinSourceSha256} IS NULL OR (length(${t.pinSourceSha256}) = 64 AND ${t.pinSourceSha256} NOT GLOB '*[^0-9a-f]*')`),
  check('noah_intake_candidates_pin_model', sql`${t.pinModel} IS NULL OR length(${t.pinModel}) BETWEEN 1 AND 128`),
  check('noah_intake_candidates_pin_at', sql`${t.pinAt} IS NULL OR (typeof(${t.pinAt}) = 'integer' AND ${t.pinAt} > 0)`),
  check('noah_intake_candidates_pin_skip', sql`${t.pinSkip} IS NULL OR (${t.pinJson} IS NULL AND ${t.pinSkip} IN ('unclear', 'no_template', 'not_for_people', 'invalid'))`),
  check('noah_intake_candidates_check_2', sql`length(${t.name}) BETWEEN 1 AND 200`),
  check('noah_intake_candidates_check_3', sql`length(${t.summary}) <= 500`),
  check('noah_intake_candidates_check_4', sql`${t.summaryJa} IS NULL OR length(${t.summaryJa}) <= 200`),
  check('noah_intake_candidates_check_5', sql`length(${t.recordSha256}) = 64`),
  check('noah_intake_candidates_check_6', sql`json_valid(${t.recordJson}) AND length(${t.recordJson}) <= 65536`),
  check('noah_intake_candidates_check_7', sql`${t.state} IN ('active','unsupported','withdrawn')`),
  check('noah_intake_candidates_check_8', sql`${t.running} IN (0,1)`),
  check('noah_intake_candidates_check_9', sql`${t.likes} >= 0`),
  check('noah_intake_candidates_check_10', sql`${t.revision} >= 1`),
  check('noah_intake_candidates_check_11', sql`(${t.state} = 'unsupported') = (${t.reason} IS NOT NULL)`),
  uniqueIndex('noah_intake_candidates_key').on(t.source, t.externalKey),
  index('noah_intake_candidates_family').on(t.familyId, t.state),
  index('noah_intake_candidates_sweep').on(t.source, t.state, t.seenAt),
  index('noah_intake_candidates_repository').on(t.repository).where(sql`${t.repository} IS NOT NULL`),
  index('noah_intake_candidates_group').on(t.source, t.groupKey, t.host),
]);
export const noahIntakeChecks = sqliteTable('noah_intake_checks', {
  candidateId: text('candidate_id').primaryKey().references(() => noahIntakeCandidates.id),
  mouth: text('mouth').notNull(),
  surface: text('surface').notNull(),
  auth: text('auth').notNull(),
  connectJson: text('connect_json').notNull(),
  connectSha256: text('connect_sha256').notNull(),
  setup: integer('setup').notNull(),
  oauthJson: text('oauth_json'),
  toolsSha256: text('tools_sha256'),
  toolCount: integer('tool_count'),
  readOnly: integer('read_only'),
  formTools: integer('form_tools'),
  oneTapTools: integer('one_tap_tools'),
  level: integer('level').notNull(),
  result: text('result').notNull(),
  latencyMs: integer('latency_ms'),
  sampleJson: text('sample_json'),
  checkedAt: integer('checked_at'),
  l1At: integer('l1_at'),
  l2At: integer('l2_at'),
  nextCheckAt: integer('next_check_at').notNull(),
  failures: integer('failures').notNull().default(0),
  firstFailureAt: integer('first_failure_at'),
  leaseUntil: integer('lease_until').notNull().default(0),
}, t => [
  check('noah_intake_checks_check_1', sql`${t.mouth} IN ('mcp-remote','space-mcp','a2a','mcp-package','acp','source')`),
  check('noah_intake_checks_check_2', sql`${t.surface} IN ('none','terminal','browser','screen','own-device')`),
  check('noah_intake_checks_check_3', sql`${t.auth} IN ('none','oauth','key','payment','unknown')`),
  check('noah_intake_checks_check_4', sql`json_valid(${t.connectJson}) AND length(${t.connectJson}) <= 16384`),
  check('noah_intake_checks_check_5', sql`length(${t.connectSha256}) = 64`),
  check('noah_intake_checks_check_6', sql`${t.setup} IN (0,1)`),
  check('noah_intake_checks_check_7', sql`${t.oauthJson} IS NULL OR json_valid(${t.oauthJson})`),
  check('noah_intake_checks_check_8', sql`${t.toolsSha256} IS NULL OR length(${t.toolsSha256}) = 64`),
  check('noah_intake_checks_check_9', sql`${t.toolCount} IS NULL OR ${t.toolCount} >= 0`),
  check('noah_intake_checks_check_10', sql`${t.readOnly} IS NULL OR ${t.readOnly} IN (0,1)`),
  check('noah_intake_checks_check_11', sql`${t.formTools} IS NULL OR ${t.formTools} >= 0`),
  check('noah_intake_checks_check_12', sql`${t.oneTapTools} IS NULL OR ${t.oneTapTools} >= 0`),
  check('noah_intake_checks_check_13', sql`${t.level} IN (0,1,2)`),
  check('noah_intake_checks_check_14', sql`${t.result} IN ('unchecked','ok','auth_required','payment_required','forbidden','rate_limited','unreachable','incompatible','too_large','blocked')`),
  check('noah_intake_checks_check_15', sql`${t.latencyMs} IS NULL OR ${t.latencyMs} >= 0`),
  check('noah_intake_checks_check_16', sql`${t.sampleJson} IS NULL OR (json_valid(${t.sampleJson}) AND length(${t.sampleJson}) <= 4096)`),
  check('noah_intake_checks_check_17', sql`${t.failures} >= 0`),
  check('noah_intake_checks_check_18', sql`${t.level} = 0 OR (${t.toolsSha256} IS NOT NULL AND ${t.l1At} IS NOT NULL)`),
  check('noah_intake_checks_check_19', sql`${t.level} < 2 OR ${t.l2At} IS NOT NULL`),
  check('noah_intake_checks_check_20', sql`(${t.failures} = 0) = (${t.firstFailureAt} IS NULL)`),
  index('noah_intake_checks_due').on(t.nextCheckAt, t.leaseUntil).where(sql`${t.setup} = 0 AND ${t.mouth} IN ('mcp-remote','space-mcp','a2a')`),
  index('noah_intake_checks_level').on(t.level, t.l2At),
]);
export const noahIntakeFamilies = sqliteTable('noah_intake_families', {
  id: text('id').primaryKey(),
  representativeId: text('representative_id').notNull().references(() => noahIntakeCandidates.id),
  members: integer('members').notNull(),
  level: integer('level').notNull(),
  l2At: integer('l2_at'),
  badgeHint: text('badge_hint').notNull(),
  connections: integer('connections').notNull().default(0),
  listed: integer('listed').notNull().default(0),
  oneTap: integer('one_tap').notNull().default(0),
  shuffle: integer('shuffle').notNull().default(0),
  claimedBy: text('claimed_by'),
  claimedAt: integer('claimed_at'),
  withdrawnAt: integer('withdrawn_at'),
  hiddenAt: integer('hidden_at'),
  updatedAt: integer('updated_at').notNull(),
  revision: integer('revision').notNull(),
}, t => [
  check('noah_intake_families_check_1', sql`length(${t.id}) BETWEEN 3 AND 400`),
  check('noah_intake_families_check_2', sql`${t.members} >= 1`),
  check('noah_intake_families_check_3', sql`${t.level} IN (0,1,2)`),
  check('noah_intake_families_check_4', sql`${t.badgeHint} IN ('one_click','taps','setup','unverified','blocked')`),
  check('noah_intake_families_check_5', sql`${t.connections} >= 0`),
  check('noah_intake_families_check_6', sql`${t.listed} IN (0,1)`),
  check('noah_intake_families_check_7', sql`${t.oneTap} IN (0,1)`),
  check('noah_intake_families_check_8', sql`${t.shuffle} >= 0`),
  check('noah_intake_families_check_9', sql`${t.revision} >= 1`),
  check('noah_intake_families_check_10', sql`(${t.claimedBy} IS NULL) = (${t.claimedAt} IS NULL)`),
  index('noah_intake_families_timeline').on(t.l2At, t.id).where(sql`${t.level} = 2 AND ${t.withdrawnAt} IS NULL AND ${t.hiddenAt} IS NULL`),
  index('noah_intake_families_listed').on(t.shuffle, t.id).where(sql`${t.listed} = 1 AND ${t.level} = 1 AND ${t.withdrawnAt} IS NULL AND ${t.hiddenAt} IS NULL`),
  index('noah_intake_families_representative').on(t.representativeId),
  index('noah_intake_families_claimed').on(t.claimedBy).where(sql`${t.claimedBy} IS NOT NULL`),
]);
export const noahProbeHosts = sqliteTable('noah_probe_hosts', {
  host: text('host').primaryKey(),
  lastProbeAt: integer('last_probe_at').notNull(),
  notBefore: integer('not_before').notNull().default(0),
  userWindowAt: integer('user_window_at').notNull().default(0),
  userCount: integer('user_count').notNull().default(0),
}, t => [
  check('noah_probe_hosts_check_1', sql`${t.userCount} >= 0`),
]);

// Explicit user-selected output contributions. Withdrawal removes the snapshot.
export const noahResultContributions = sqliteTable('noah_result_contributions', {
  id: text('id').primaryKey(), ownerId: text('owner_id').notNull(), workId: text('work_id').notNull(),
  workRevision: integer('work_revision').notNull(), requestSha256: text('request_sha256').notNull(),
  sourceSha256: text('source_sha256').notNull(), policyVersion: text('policy_version').notNull(),
  state: text('state').notNull(), snapshot: text('snapshot'), createdAt: integer('created_at').notNull(), revokedAt: integer('revoked_at'),
}, t => [
  uniqueIndex('noah_result_one_work').on(t.ownerId, t.workId),
  index('noah_result_operator').on(t.state, t.createdAt, t.id),
  check('noah_result_revision', sql`${t.workRevision} >= 0`),
  check('noah_result_request_hash', sql`length(${t.requestSha256}) = 64`),
  check('noah_result_source_hash', sql`length(${t.sourceSha256}) = 64`),
  check('noah_result_policy', sql`${t.policyVersion} = 'noah-quality-v1'`),
  check('noah_result_state', sql`${t.state} IN ('active','revoked')`),
  check('noah_result_snapshot', sql`${t.snapshot} IS NULL OR (json_valid(${t.snapshot}) AND length(CAST(${t.snapshot} AS BLOB)) <= 196608)`),
  check('noah_result_withdrawal', sql`(${t.state} = 'active' AND ${t.snapshot} IS NOT NULL AND ${t.revokedAt} IS NULL) OR (${t.state} = 'revoked' AND ${t.snapshot} IS NULL AND ${t.revokedAt} IS NOT NULL)`),
]);

export const noahAgentCrowns = sqliteTable('noah_agent_crowns', {
  agentId:text('agent_id').notNull(), ownerId:text('owner_id').notNull(), enabled:integer('enabled').notNull(),
  revision:integer('revision').notNull(), requestId:text('request_id').notNull(), updatedAt:integer('updated_at').notNull(),
}, t=>[primaryKey({columns:[t.agentId,t.ownerId]}),index('noah_crowns_count').on(t.agentId,t.enabled),check('noah_crown_enabled',sql`${t.enabled} IN (0,1)`),check('noah_crown_revision',sql`${t.revision}>=1`)]);
export const noahAgentComments = sqliteTable('noah_agent_comments', {
  id:text('id').primaryKey(), agentId:text('agent_id').notNull(), ownerId:text('owner_id').notNull(), profileId:text('profile_id').notNull().references(()=>skySocialProfiles.id),
  parentId:text('parent_id'), content:text('content').notNull(), contentSha256:text('content_sha256').notNull(), createdAt:integer('created_at').notNull(), deletedAt:integer('deleted_at'),
}, t=>[index('noah_comments_feed').on(t.agentId,t.createdAt,t.id),index('noah_comments_rate').on(t.ownerId,t.createdAt),check('noah_comment_length',sql`length(${t.content})<=1000`),check('noah_comment_parent',sql`${t.parentId} IS NULL OR ${t.parentId}<>${t.id}`)]);
export const noahMaintenanceRequests = sqliteTable('noah_maintenance_requests', {
  id:text('id').primaryKey(), ownerId:text('owner_id').notNull(), agentId:text('agent_id').notNull(), objective:text('objective').notNull(), repository:text('repository').notNull(), requestSha256:text('request_sha256').notNull(),
  state:text('state').notNull(), scopeVersion:text('scope_version').notNull(), createdAt:integer('created_at').notNull(),
}, t=>[index('noah_maintenance_owner').on(t.ownerId,t.createdAt),check('noah_maintenance_state',sql`${t.state}='requested'`),check('noah_maintenance_scope',sql`${t.scopeVersion}='noah-maintenance-v1'`)]);

// 接続（Passport）。account が正本。DDL は drizzle/0047_noah_connections.sql と、索引を 1 つ足す 0049_noah_connections_connecting.sql（docs/contracts/noah-v1.sql から移した）。
export const noahConnections = sqliteTable('noah_connections', {
  id: text('id').primaryKey(),
  ownerId: text('owner_id').notNull(),
  familyKey: text('family_key').notNull(),
  agentId: text('agent_id').notNull(),
  digest: text('digest').notNull(),
  requestSha256: text('request_sha256').notNull(),
  connectJson: text('connect_json').notNull(),
  connectSha256: text('connect_sha256').notNull(),
  planSha256: text('plan_sha256').notNull(),
  toolsSha256: text('tools_sha256'),
  confirmedToolsJson: text('confirmed_tools_json').notNull().default('[]'),
  egressGrantedJson: text('egress_granted_json').notNull().default('[]'),
  place: text('place').notNull(),
  deviceId: text('device_id').references(() => noahRunnerDevices.id),
  runnerCommandId: text('runner_command_id'),
  state: text('state').notNull(),
  needsJson: text('needs_json'),
  consentJson: text('consent_json').notNull(),
  priceJson: text('price_json').notNull(),
  costTaps: integer('cost_taps').notNull(),
  costTyped: integer('cost_typed').notNull(),
  probeMs: integer('probe_ms'),
  error: text('error'),
  revision: integer('revision').notNull(),
  createdAt: integer('created_at').notNull(),
  updatedAt: integer('updated_at').notNull(),
  connectedAt: integer('connected_at'),
  lastUsedAt: integer('last_used_at'),
  disconnectedAt: integer('disconnected_at'),
}, t => [
  check('noah_connections_check_1', sql`length(${t.id}) = 36`),
  check('noah_connections_check_2', sql`length(${t.requestSha256}) = 64`),
  check('noah_connections_check_3', sql`json_valid(${t.connectJson}) AND length(${t.connectJson}) <= 16384`),
  check('noah_connections_check_4', sql`length(${t.connectSha256}) = 64`),
  check('noah_connections_check_5', sql`length(${t.planSha256}) = 64`),
  check('noah_connections_check_6', sql`${t.toolsSha256} IS NULL OR length(${t.toolsSha256}) = 64`),
  check('noah_connections_check_7', sql`json_valid(${t.confirmedToolsJson})`),
  check('noah_connections_check_8', sql`json_valid(${t.egressGrantedJson})`),
  check('noah_connections_check_9', sql`${t.place} IN ('provider','home','cloud','pocket')`),
  check('noah_connections_check_10', sql`${t.state} IN ('planned','entitling','preparing','probing','needs_action','connected','failed','unknown','blocked','disconnected')`),
  check('noah_connections_check_11', sql`${t.needsJson} IS NULL OR json_valid(${t.needsJson})`),
  check('noah_connections_check_12', sql`json_valid(${t.consentJson})`),
  check('noah_connections_check_13', sql`json_valid(${t.priceJson})`),
  check('noah_connections_check_14', sql`${t.costTaps} >= 0`),
  check('noah_connections_check_15', sql`${t.costTyped} >= 0`),
  check('noah_connections_check_16', sql`${t.probeMs} IS NULL OR ${t.probeMs} >= 0`),
  check('noah_connections_check_17', sql`${t.error} IS NULL OR length(${t.error}) <= 300`),
  check('noah_connections_check_18', sql`${t.revision} >= 1`),
  check('noah_connections_check_19', sql`(${t.place} IN ('home','pocket')) = (${t.deviceId} IS NOT NULL)`),
  check('noah_connections_check_20', sql`(${t.state} = 'disconnected') = (${t.disconnectedAt} IS NOT NULL)`),
  check('noah_connections_check_21', sql`${t.state} <> 'needs_action' OR ${t.needsJson} IS NOT NULL`),
  check('noah_connections_check_22', sql`${t.state} <> 'connected' OR ${t.connectedAt} IS NOT NULL`),
  uniqueIndex('noah_connections_one_live').on(t.ownerId, t.familyKey).where(sql`${t.disconnectedAt} IS NULL`),
  index('noah_connections_owner').on(t.ownerId, t.updatedAt, t.id),
  index('noah_connections_device').on(t.deviceId, t.state).where(sql`${t.deviceId} IS NOT NULL`),
  index('noah_connections_family').on(t.familyKey, t.state),
  // つなぐ途中のまま止まった接続を、巡回の後始末が拾う（drizzle/0049_noah_connections_connecting.sql）。
  index('noah_connections_connecting').on(t.updatedAt).where(sql`${t.disconnectedAt} IS NULL AND ${t.state} IN ('planned','entitling','preparing','probing')`),
]);

// 頼む（入力欄から、相手のサーバーの道具を 1 回呼ぶ仕事）。依頼と成果の本文は Work にだけ置く。DDL は drizzle/0048_noah_asks.sql（docs/contracts/noah-v1.sql から移した）。
export const noahAsks = sqliteTable('noah_asks', {
  id: text('id').primaryKey(),
  ownerId: text('owner_id').notNull(),
  connectionId: text('connection_id').notNull().references(() => noahConnections.id),
  workId: text('work_id').notNull(),
  requestSha256: text('request_sha256').notNull(),
  mode: text('mode').notNull(),
  host: text('host'),
  tool: text('tool'),
  toolSha256: text('tool_sha256'),
  screen: text('screen'),
  state: text('state').notNull(),
  stopRequested: integer('stop_requested').notNull().default(0),
  pendingJson: text('pending_json'),
  step: integer('step').notNull().default(0),
  leaseUntil: integer('lease_until').notNull().default(0),
  modelCalls: integer('model_calls').notNull().default(0),
  toolCalls: integer('tool_calls').notNull().default(0),
  inputTokens: integer('input_tokens').notNull().default(0),
  outputTokens: integer('output_tokens').notNull().default(0),
  error: text('error'),
  revision: integer('revision').notNull(),
  createdAt: integer('created_at').notNull(),
  updatedAt: integer('updated_at').notNull(),
  finishedAt: integer('finished_at'),
}, t => [
  check('noah_asks_check_1', sql`length(${t.id}) = 36`),
  check('noah_asks_check_2', sql`length(${t.requestSha256}) = 64`),
  check('noah_asks_check_3', sql`${t.mode} IN ('agent','form')`),
  check('noah_asks_check_4', sql`${t.tool} IS NULL OR length(${t.tool}) BETWEEN 1 AND 128`),
  check('noah_asks_check_5', sql`${t.toolSha256} IS NULL OR length(${t.toolSha256}) = 64`),
  check('noah_asks_check_6', sql`${t.screen} IS NULL OR ${t.screen} IN ('narrow','wide')`),
  check('noah_asks_check_7', sql`${t.state} IN ('queued','running','your_turn','succeeded','failed','stopped','limit','unknown')`),
  check('noah_asks_check_8', sql`${t.stopRequested} IN (0,1)`),
  check('noah_asks_check_9', sql`${t.pendingJson} IS NULL OR json_valid(${t.pendingJson})`),
  check('noah_asks_check_10', sql`${t.step} >= 0`),
  check('noah_asks_check_11', sql`${t.error} IS NULL OR length(${t.error}) <= 300`),
  check('noah_asks_check_12', sql`${t.revision} >= 1`),
  check('noah_asks_check_13', sql`(${t.state} = 'your_turn') = (${t.pendingJson} IS NOT NULL)`),
  check('noah_asks_check_14', sql`(${t.state} IN ('succeeded','failed','stopped','limit','unknown')) = (${t.finishedAt} IS NOT NULL)`),
  check('noah_asks_check_15', sql`${t.mode} <> 'form' OR (${t.tool} IS NOT NULL AND ${t.toolSha256} IS NOT NULL AND ${t.host} IS NOT NULL)`),
  index('noah_asks_owner').on(t.ownerId, t.updatedAt, t.id),
  index('noah_asks_open').on(t.state, t.leaseUntil).where(sql`${t.finishedAt} IS NULL`),
  index('noah_asks_owner_created').on(t.ownerId, t.createdAt),
  index('noah_asks_host_created').on(t.host, t.createdAt).where(sql`${t.host} IS NOT NULL`),
]);

// 棚のカード（パッケージ）と、その工程の先。DDL は drizzle/0050_noah_shelf.sql（docs/contracts/noah-shelf-v1.sql から移した。task 110）。
export const noahPackages = sqliteTable('noah_packages', {
  id: text('id').primaryKey(),
  shelf: text('shelf').notNull(),
  topic: text('topic').notNull(),
  position: integer('position').notNull(),
  status: text('status').notNull(),
  packageJson: text('package_json').notNull(),
  packageSha256: text('package_sha256').notNull(),
  listed: integer('listed').notNull().default(0),
  reason: text('reason'),
  reasonStep: integer('reason_step'),
  checkedAt: integer('checked_at'),
  createdAt: integer('created_at').notNull(),
  updatedAt: integer('updated_at').notNull(),
  revision: integer('revision').notNull(),
}, t => [
  check('noah_packages_check_1', sql`${t.id} GLOB 'pkg:[a-z0-9]*' AND ${t.id} NOT GLOB '*[^a-z0-9:-]*' AND length(${t.id}) BETWEEN 6 AND 67`),
  check('noah_packages_check_2', sql`${t.shelf} IN ('earn','learn','life')`),
  check('noah_packages_check_3', sql`${t.topic} IN ('dev','research','support','office','study','home','health')`),
  check('noah_packages_check_4', sql`${t.position} BETWEEN 0 AND 9999`),
  check('noah_packages_check_5', sql`${t.status} IN ('draft','verified','retired')`),
  check('noah_packages_check_6', sql`json_valid(${t.packageJson}) AND length(${t.packageJson}) <= 8192`),
  check('noah_packages_check_7', sql`length(${t.packageSha256}) = 64`),
  check('noah_packages_check_8', sql`${t.listed} IN (0,1)`),
  check('noah_packages_check_9', sql`${t.reason} IS NULL OR ${t.reason} IN ('retired','draft','advice_unreviewed','later_chain','later_home','step_missing','step_not_running','step_changed')`),
  check('noah_packages_check_10', sql`${t.reasonStep} IS NULL OR ${t.reasonStep} BETWEEN 0 AND 5`),
  check('noah_packages_check_11', sql`${t.revision} >= 1`),
  check('noah_packages_check_12', sql`(${t.listed} = 1) = (${t.reason} IS NULL)`),
  check('noah_packages_check_13', sql`${t.listed} = 0 OR ${t.status} = 'verified'`),
  check('noah_packages_check_14', sql`${t.reasonStep} IS NULL OR ${t.reason} IS NOT NULL`),
  index('noah_packages_shelf').on(t.shelf, t.position, t.id).where(sql`${t.listed} = 1`),
]);
export const noahPackageSteps = sqliteTable('noah_package_steps', {
  packageId: text('package_id').notNull().references(() => noahPackages.id),
  step: integer('step').notNull(),
  kind: text('kind').notNull(),
  ref: text('ref').notNull(),
  tool: text('tool'),
}, t => [
  primaryKey({ columns: [t.packageId, t.step] }),
  check('noah_package_steps_check_1', sql`${t.step} BETWEEN 0 AND 5`),
  check('noah_package_steps_check_2', sql`${t.kind} IN ('family','home','builtin','owner','gap')`),
  check('noah_package_steps_check_3', sql`length(${t.ref}) <= 400`),
  check('noah_package_steps_check_4', sql`${t.tool} IS NULL OR length(${t.tool}) BETWEEN 1 AND 128`),
  check('noah_package_steps_check_5', sql`(${t.kind} = 'family') = (${t.tool} IS NOT NULL)`),
  check('noah_package_steps_check_6', sql`(${t.kind} IN ('owner','gap')) = (${t.ref} = '')`),
  index('noah_package_steps_ref').on(t.kind, t.ref),
]);
// 接続が、どのカードの中でつながれたか。DDL は drizzle/0053_noah_package_connections.sql（docs/contracts/noah-shelf-v1.sql から移した。task 113）。
// 同じカードの中の接続は、つなげる数を 1 と数える。カードの外の接続は、行を持たない。
export const noahPackageConnections = sqliteTable('noah_package_connections', {
  connectionId: text('connection_id').primaryKey().references(() => noahConnections.id),
  packageId: text('package_id').notNull().references(() => noahPackages.id),
}, t => [
  index('noah_package_connections_package').on(t.packageId),
]);
// ピンタレスト風の一覧のボード・フォロー・数えた実績・「表示しない」。DDL は drizzle/0054_noah_boards.sql（task 115。docs/noah/spec-115-pin-grid.md の 4 章）。
// 実績（noah_pin_stats）は全員の合計で、本人の ID は無い。本人ごとの行は、本人が作ったボード・保存・フォロー・「表示しない」だけ。
export const noahBoards = sqliteTable('noah_boards', {
  id: text('id').primaryKey(),
  ownerId: text('owner_id').notNull(),
  name: text('name').notNull(),
  visibility: text('visibility').notNull().default('private'),
  pins: integer('pins').notNull().default(0),
  followers: integer('followers').notNull().default(0),
  createdAt: integer('created_at').notNull(),
  updatedAt: integer('updated_at').notNull(),
  revision: integer('revision').notNull().default(1),
}, t => [
  index('noah_boards_owner').on(t.ownerId, sql`${t.updatedAt} DESC`),
  check('noah_boards_name', sql`length(${t.name}) BETWEEN 1 AND 40`),
  check('noah_boards_visibility', sql`${t.visibility} IN ('private', 'public')`),
  check('noah_boards_pins', sql`${t.pins} >= 0`),
  check('noah_boards_followers', sql`${t.followers} >= 0`),
  check('noah_boards_revision', sql`${t.revision} >= 1`),
]);
export const noahBoardPins = sqliteTable('noah_board_pins', {
  boardId: text('board_id').notNull().references(() => noahBoards.id),
  familyId: text('family_id').notNull().references(() => noahIntakeFamilies.id),
  ownerId: text('owner_id').notNull(),
  createdAt: integer('created_at').notNull(),
}, t => [
  primaryKey({ columns: [t.boardId, t.familyId] }),
  index('noah_board_pins_family').on(t.familyId, t.boardId),
  index('noah_board_pins_owner').on(t.ownerId, sql`${t.createdAt} DESC`),
  index('noah_board_pins_board').on(t.boardId, sql`${t.createdAt} DESC`),
]);
export const noahBoardFollows = sqliteTable('noah_board_follows', {
  boardId: text('board_id').notNull().references(() => noahBoards.id),
  followerId: text('follower_id').notNull(),
  createdAt: integer('created_at').notNull(),
}, t => [
  primaryKey({ columns: [t.boardId, t.followerId] }),
  index('noah_board_follows_follower').on(t.followerId, sql`${t.createdAt} DESC`),
]);
export const noahPinStats = sqliteTable('noah_pin_stats', {
  familyId: text('family_id').primaryKey().references(() => noahIntakeFamilies.id),
  savers: integer('savers').notNull().default(0),
  succeeded: integer('succeeded').notNull().default(0),
  hides: integer('hides').notNull().default(0),
  votes: integer('votes').notNull().default(0),
  hot: real('hot').notNull().default(0),
  anchorAt: integer('anchor_at').notNull(),
  updatedAt: integer('updated_at').notNull(),
}, t => [
  index('noah_pin_stats_hot').on(sql`${t.hot} DESC`, t.familyId).where(sql`${t.votes} > 0`),
  check('noah_pin_stats_savers', sql`${t.savers} >= 0`),
  check('noah_pin_stats_succeeded', sql`${t.succeeded} >= 0`),
  check('noah_pin_stats_hides', sql`${t.hides} >= 0`),
]);
export const noahPinHidden = sqliteTable('noah_pin_hidden', {
  ownerId: text('owner_id').notNull(),
  familyId: text('family_id').notNull().references(() => noahIntakeFamilies.id),
  createdAt: integer('created_at').notNull(),
}, t => [
  primaryKey({ columns: [t.ownerId, t.familyId] }),
  index('noah_pin_hidden_family').on(t.familyId),
]);
export const noahPinRollups = sqliteTable('noah_pin_rollups', {
  id: text('id').primaryKey(),
  day: text('day').notNull(),
  startedAt: integer('started_at').notNull(),
}, t => [
  check('noah_pin_rollups_id', sql`${t.id} = 'succeeded'`),
]);
// ホームの並び「ランキング」の集計。DDL は drizzle/0143_noah_rank_counts.sql（数え方は lib/noah-directory-rank.ts）。人の ID は持たない。
export const noahRankCounts = sqliteTable('noah_rank_counts', {
  slot: text('slot').notNull(),
  familyKey: text('family_key').notNull(),
  people: integer('people').notNull(),
}, t => [
  primaryKey({ columns: [t.slot, t.familyKey] }),
  check('noah_rank_counts_slot', sql`length(${t.slot}) BETWEEN 1 AND 32`),
  check('noah_rank_counts_family', sql`length(${t.familyKey}) BETWEEN 1 AND 400`),
  check('noah_rank_counts_people', sql`${t.people} >= 1`),
]);
export const noahRankRollups = sqliteTable('noah_rank_rollups', {
  id: text('id').primaryKey().notNull(),
  slot: text('slot').notNull(),
  startedAt: integer('started_at').notNull(),
  readySlot: text('ready_slot'),
}, t => [
  check('noah_rank_rollups_id', sql`${t.id} = 'connected'`),
  check('noah_rank_rollups_slot', sql`length(${t.slot}) BETWEEN 1 AND 32`),
  check('noah_rank_rollups_ready', sql`${t.readySlot} IS NULL OR length(${t.readySlot}) BETWEEN 1 AND 32`),
]);
// 棚の実績の集計と、見せた記録。DDL は drizzle/0052_noah_shelf_evidence.sql（docs/contracts/noah-shelf-v1.sql から移した。task 111）。
// 集計と、全員を合わせた見せた記録に、本人の ID は無い。本人ごとの行は、履歴の利用に同意した本人の分と、本人が頼んだ「非表示」だけ。
export const noahPackageEvidence = sqliteTable('noah_package_evidence', {
  packageId: text('package_id').primaryKey().references(() => noahPackages.id),
  people: integer('people').notNull(),
  connects: integer('connects').notNull(),
  connected: integer('connected').notNull(),
  asks: integer('asks').notNull(),
  succeeded: integer('succeeded').notNull(),
  reviewed: integer('reviewed').notNull().default(0),
  accepted: integer('accepted').notNull().default(0),
  firstUsers: integer('first_users').notNull(),
  returned: integer('returned').notNull(),
  medianSeconds: integer('median_seconds'),
  sinceAt: integer('since_at').notNull(),
  computedAt: integer('computed_at').notNull(),
}, t => [
  check('noah_package_evidence_check_1', sql`${t.people} >= 0`),
  check('noah_package_evidence_check_2', sql`${t.connects} >= 0`),
  check('noah_package_evidence_check_3', sql`${t.connected} >= 0`),
  check('noah_package_evidence_check_4', sql`${t.asks} >= 0`),
  check('noah_package_evidence_check_5', sql`${t.succeeded} >= 0`),
  check('noah_package_evidence_check_6', sql`${t.reviewed} >= 0`),
  check('noah_package_evidence_check_7', sql`${t.accepted} >= 0`),
  check('noah_package_evidence_check_8', sql`${t.firstUsers} >= 0`),
  check('noah_package_evidence_check_9', sql`${t.returned} >= 0`),
  check('noah_package_evidence_check_10', sql`${t.medianSeconds} IS NULL OR ${t.medianSeconds} >= 0`),
  check('noah_package_evidence_check_11', sql`${t.connected} <= ${t.connects} AND ${t.succeeded} <= ${t.asks} AND ${t.accepted} <= ${t.reviewed} AND ${t.returned} <= ${t.firstUsers}`),
]);
export const noahShelfDaily = sqliteTable('noah_shelf_daily', {
  day: integer('day').notNull(),
  packageId: text('package_id').notNull().references(() => noahPackages.id),
  band: text('band').notNull(),
  shown: integer('shown').notNull().default(0),
  opened: integer('opened').notNull().default(0),
}, t => [
  primaryKey({ columns: [t.day, t.packageId, t.band] }),
  check('noah_shelf_daily_check_1', sql`${t.day} BETWEEN 20260101 AND 99991231`),
  check('noah_shelf_daily_check_2', sql`${t.band} IN ('top','mid','low')`),
  check('noah_shelf_daily_check_3', sql`${t.shown} >= 0`),
  check('noah_shelf_daily_check_4', sql`${t.opened} >= 0`),
]);
export const noahShelfSeen = sqliteTable('noah_shelf_seen', {
  ownerId: text('owner_id').notNull(),
  packageId: text('package_id').notNull().references(() => noahPackages.id),
  shown: integer('shown').notNull().default(0),
  opened: integer('opened').notNull().default(0),
  hidden: integer('hidden').notNull().default(0),
  firstAt: integer('first_at').notNull(),
  lastAt: integer('last_at').notNull(),
}, t => [
  primaryKey({ columns: [t.ownerId, t.packageId] }),
  check('noah_shelf_seen_check_1', sql`${t.shown} >= 0`),
  check('noah_shelf_seen_check_2', sql`${t.opened} >= 0`),
  check('noah_shelf_seen_check_3', sql`${t.hidden} IN (0,1)`),
  check('noah_shelf_seen_check_4', sql`${t.lastAt} >= ${t.firstAt}`),
]);
// 300 人の試行（docs/noah/trial-300.md）。DDL は drizzle/0051_noah_trial.sql（docs/contracts/noah-shelf-v1.sql から移した。task 114）。
// 経路の札は、運営が登録した物だけ。入口は、本人 1 人につき 1 行。報告は、本人が自分で入れる数だけ（文章は置かない）。
export const noahTrialChannels = sqliteTable('noah_trial_channels', {
  via: text('via').primaryKey(),
  label: text('label').notNull(),
  wave: integer('wave').notNull(),
  createdAt: integer('created_at').notNull(),
  closedAt: integer('closed_at'),
}, t => [
  check('noah_trial_channels_check_1', sql`${t.via} GLOB '[a-z0-9]*' AND ${t.via} NOT GLOB '*[^a-z0-9-]*' AND length(${t.via}) BETWEEN 1 AND 40`),
  check('noah_trial_channels_check_2', sql`length(${t.label}) BETWEEN 1 AND 60`),
  check('noah_trial_channels_check_3', sql`${t.wave} IN (1,2,3)`),
]);
export const noahTrialEntries = sqliteTable('noah_trial_entries', {
  ownerId: text('owner_id').primaryKey(),
  via: text('via').notNull().references(() => noahTrialChannels.via),
  wave: integer('wave').notNull(),
  createdAt: integer('created_at').notNull(),
}, t => [
  check('noah_trial_entries_check_1', sql`${t.wave} IN (1,2,3)`),
  index('noah_trial_entries_via').on(t.via, t.wave),
]);
export const noahTrialReports = sqliteTable('noah_trial_reports', {
  ownerId: text('owner_id').notNull().references(() => noahTrialEntries.ownerId),
  packageId: text('package_id').notNull().references(() => noahPackages.id),
  listed: integer('listed').notNull(),
  sold: integer('sold').notNull(),
  netYen: integer('net_yen').notNull(),
  minutes: integer('minutes').notNull(),
  reportedAt: integer('reported_at').notNull(),
}, t => [
  primaryKey({ columns: [t.ownerId, t.packageId] }),
  check('noah_trial_reports_check_1', sql`${t.listed} IN (0,1)`),
  check('noah_trial_reports_check_2', sql`${t.sold} BETWEEN 0 AND 999`),
  check('noah_trial_reports_check_3', sql`${t.netYen} BETWEEN 0 AND 100000000`),
  check('noah_trial_reports_check_4', sql`${t.minutes} BETWEEN 0 AND 100000`),
  check('noah_trial_reports_check_5', sql`${t.sold} = 0 OR ${t.listed} = 1`),
  check('noah_trial_reports_check_6', sql`${t.netYen} = 0 OR ${t.sold} > 0`),
  index('noah_trial_reports_package').on(t.packageId),
]);
// 300 人の試行の続き（docs/noah/trial-300.md の 11 章。2026-12-04）。DDL は drizzle/0068_noah_trial_reach.sql。
// 経路に結んだカード（経路を足す時に 1 回だけ書く）。行の無い経路は、どのカードの成果も数える。
export const noahTrialChannelPackages = sqliteTable('noah_trial_channel_packages', {
  via: text('via').primaryKey().references(() => noahTrialChannels.via),
  packageId: text('package_id').notNull().references(() => noahPackages.id),
});
// 300 人の到達の確定と数え直し。1 行が 1 回の決定（消さない・書き換えない）。確定した人は本人の印（owner-v1:…）で残す。
export const noahTrialReach = sqliteTable('noah_trial_reach', {
  seq: integer('seq').primaryKey(),
  kind: text('kind').notNull(),
  pressed: integer('pressed').notNull(),
  connected: integer('connected').notNull(),
  firstResult: integer('first_result').notNull(),
  returned: integer('returned').notNull(),
  startMonth: text('start_month'),
  previousStartMonth: text('previous_start_month'),
  reason: text('reason'),
  decidedBy: text('decided_by').notNull(),
  decidedAt: integer('decided_at').notNull(),
}, t => [
  check('noah_trial_reach_seq', sql`${t.seq} >= 1`),
  check('noah_trial_reach_kind', sql`${t.kind} IN ('confirm','recount')`),
  check('noah_trial_reach_counts', sql`${t.pressed} >= 0 AND ${t.connected} BETWEEN 0 AND ${t.pressed} AND ${t.firstResult} BETWEEN 0 AND ${t.connected} AND ${t.returned} BETWEEN 0 AND ${t.firstResult}`),
  check('noah_trial_reach_reason', sql`${t.reason} IS NULL OR length(${t.reason}) BETWEEN 1 AND 200`),
  check('noah_trial_reach_confirm', sql`${t.kind} = 'recount' OR (${t.startMonth} IS NOT NULL AND ${t.previousStartMonth} IS NULL)`),
  check('noah_trial_reach_recount', sql`${t.kind} = 'confirm' OR (${t.seq} > 1 AND ${t.previousStartMonth} IS NOT NULL AND (${t.startMonth} IS NULL OR ${t.startMonth} = ${t.previousStartMonth}))`),
  check('noah_trial_reach_later_reason', sql`${t.seq} = 1 OR ${t.reason} IS NOT NULL`),
]);

// The comparison preference has no payment authority.
export const noahRewardScenarios = sqliteTable('noah_reward_scenarios', {
  ownerId: text('owner_id').primaryKey().notNull(),
  mode: text('mode'),
  revision: integer('revision').notNull(),
}, t => [
  check('noah_reward_scenarios_mode', sql`${t.mode} IS NULL OR ${t.mode} IN ('reward','card')`),
  check('noah_reward_scenarios_revision', sql`${t.revision} > 0`),
]);

// Eve のファンドの、お金を賭けない予測（PAPER。指示書 4.11）。DDL は drizzle/0070_eve_fund_forecasts.sql。
// 賭け金・景品・換金・持分は無い。記録した後は直せず、答え合わせの欄だけを 1 回書く（trigger）。人の ID は持たず owner scope だけ。
export const eveFundForecasts = sqliteTable('eve_fund_forecasts', {
  id: text('id').primaryKey().notNull(),
  agentId: text('agent_id').notNull(),
  agentVersion: integer('agent_version').notNull(),
  rule: text('rule').notNull(),
  basis: text('basis').notNull(),
  forecaster: text('forecaster').notNull(),
  recordedBy: text('recorded_by').notNull(),
  p10Yen: integer('p10_yen').notNull(),
  p50Yen: integer('p50_yen').notNull(),
  p90Yen: integer('p90_yen').notNull(),
  windowStart: integer('window_start').notNull(),
  windowEnd: integer('window_end').notNull(),
  judgeAt: integer('judge_at').notNull(),
  note: text('note').notNull().default(''),
  createdAt: integer('created_at').notNull(),
  state: text('state').notNull().default('open'),
  actualYen: integer('actual_yen'),
  hit: integer('hit'),
  errorYen: integer('error_yen'),
  pinballYen: integer('pinball_yen'),
  countedWorks: integer('counted_works'),
  pendingWorks: integer('pending_works'),
  resolvedAt: integer('resolved_at'),
}, t => [
  uniqueIndex('eve_fund_forecasts_open').on(t.agentId, t.agentVersion, t.forecaster).where(sql`${t.state} = 'open'`),
  index('eve_fund_forecasts_due').on(t.state, t.judgeAt),
  check('eve_fund_forecasts_id', sql`length(${t.id}) = 36`),
  check('eve_fund_forecasts_agent', sql`length(${t.agentId}) BETWEEN 1 AND 160 AND ${t.agentVersion} >= 1`),
  check('eve_fund_forecasts_rule', sql`${t.rule} IN ('eve-fund-revenue/1')`),
  check('eve_fund_forecasts_basis', sql`${t.basis} IN ('expectation', 'person')`),
  check('eve_fund_forecasts_quantiles', sql`${t.p10Yen} <= ${t.p50Yen} AND ${t.p50Yen} <= ${t.p90Yen}`),
  check('eve_fund_forecasts_window', sql`${t.windowStart} > ${t.createdAt} AND ${t.windowEnd} > ${t.windowStart} AND ${t.judgeAt} >= ${t.windowEnd}`),
  check('eve_fund_forecasts_state', sql`${t.state} IN ('open', 'resolved')`),
  check('eve_fund_forecasts_note', sql`length(${t.note}) <= 200`),
]);

// Eve の学習の入口（task 248。設計: docs/noah/model-shelf-design-20261211.md の 3 章）。DDL は drizzle/0074_eve_learning_gate.sql。
// 同意は、成果データの提供（noah_result_contributions）とは別の表。判定と束は本文を持たない（hash と R2 の置き場の鍵だけ）。
export const eveLearningConsents = sqliteTable('eve_learning_consents', {
  id: text('id').primaryKey().notNull(),
  ownerScope: text('owner_scope').notNull(),
  purpose: text('purpose').notNull(),
  stepRefsJson: text('step_refs_json').notNull(),
  noticeVersion: text('notice_version').notNull(),
  thirdPartyFree: integer('third_party_free').notNull(),
  startsAt: integer('starts_at').notNull(),
  endsAt: integer('ends_at').notNull(),
  revokedAt: integer('revoked_at'),
  createdAt: integer('created_at').notNull(),
}, t => [
  index('eve_learning_consents_owner').on(t.ownerScope, t.revokedAt),
  check('eve_learning_consents_id', sql`length(${t.id}) = 36`),
  check('eve_learning_consents_owner_scope', sql`length(${t.ownerScope}) = 73`),
  check('eve_learning_consents_purpose', sql`${t.purpose} = 'specialist-training'`),
  check('eve_learning_consents_steps', sql`json_valid(${t.stepRefsJson})`),
  check('eve_learning_consents_third_party', sql`${t.thirdPartyFree} IN (0, 1)`),
  check('eve_learning_consents_period', sql`${t.endsAt} > ${t.startsAt}`),
]);
export const eveLearningDecisions = sqliteTable('eve_learning_decisions', {
  workId: text('work_id').notNull(),
  stepRef: text('step_ref').notNull(),
  ownerScope: text('owner_scope').notNull(),
  gateVersion: text('gate_version').notNull(),
  eligible: integer('eligible').notNull(),
  reasonsJson: text('reasons_json').notNull(),
  consentId: text('consent_id'),
  textSha256: text('text_sha256').notNull(),
  objectKey: text('object_key'),
  decidedAt: integer('decided_at').notNull(),
  removedAt: integer('removed_at'),
}, t => [
  primaryKey({ columns: [t.workId, t.stepRef, t.gateVersion] }),
  check('eve_learning_decisions_owner_scope', sql`length(${t.ownerScope}) = 73`),
  check('eve_learning_decisions_eligible', sql`${t.eligible} IN (0, 1)`),
  check('eve_learning_decisions_reasons', sql`json_valid(${t.reasonsJson})`),
  check('eve_learning_decisions_text', sql`length(${t.textSha256}) = 64`),
  check('eve_learning_decisions_consent', sql`(${t.eligible} = 1) = (${t.consentId} IS NOT NULL)`),
  check('eve_learning_decisions_object', sql`(${t.eligible} = 1) OR (${t.objectKey} IS NULL)`),
]);
export const eveLearningBatches = sqliteTable('eve_learning_batches', {
  id: text('id').primaryKey().notNull(),
  stepRef: text('step_ref').notNull(),
  gateVersion: text('gate_version').notNull(),
  recordCount: integer('record_count').notNull(),
  recordsSha256: text('records_sha256').notNull(),
  baseRef: text('base_ref').notNull(),
  adapterSha256: text('adapter_sha256'),
  jevAccepted: integer('jev_accepted'),
  createdAt: integer('created_at').notNull(),
}, t => [
  check('eve_learning_batches_id', sql`length(${t.id}) = 36`),
  check('eve_learning_batches_count', sql`${t.recordCount} >= 1`),
  check('eve_learning_batches_records', sql`length(${t.recordsSha256}) = 64`),
  check('eve_learning_batches_jev', sql`${t.jevAccepted} IS NULL OR ${t.jevAccepted} IN (0, 1)`),
]);

// Eve のモデルの棚の台帳・月ごとの工程 1 件の値段・影の計算の記録（task 247）。DDL は drizzle/0073_eve_model_shelf.sql。
// 本文と人の ID は持たない。例題・検収の結果は Jev の結果の写しで、Eve は合格を書かない。影の記録は請求を変えない。
export const eveModelShelf = sqliteTable('eve_model_shelf', {
  modelRef: text('model_ref').notNull(),
  stepRef: text('step_ref').notNull(),
  ownerKind: text('owner_kind').notNull(),
  examPassed: integer('exam_passed').notNull(),
  examScoreBps: integer('exam_score_bps').notNull(),
  examMeasuredAt: integer('exam_measured_at'),
  examDevice: text('exam_device'),
  accepted30d: integer('accepted_30d').notNull().default(0),
  attempts30d: integer('attempts_30d').notNull().default(0),
  costMilliYen30d: integer('cost_milli_yen_30d').notNull().default(0),
  medianSeconds: integer('median_seconds').notNull().default(0),
  onTimeBps: integer('on_time_bps'),
  sponsorTier: integer('sponsor_tier').notNull().default(0),
  sponsorStartsAt: integer('sponsor_starts_at'),
  sponsorEndsAt: integer('sponsor_ends_at'),
  trainingManifest: text('training_manifest'),
  updatedAt: integer('updated_at').notNull(),
}, t => [
  primaryKey({ columns: [t.modelRef, t.stepRef] }),
  index('eve_model_shelf_step').on(t.stepRef, t.examPassed),
  check('eve_model_shelf_owner', sql`${t.ownerKind} IN ('own', 'provider', 'user')`),
  check('eve_model_shelf_sponsor', sql`${t.sponsorTier} IN (0, 30, 50, 100) AND (${t.ownerKind} <> 'own' OR ${t.sponsorTier} = 0)`),
  check('eve_model_shelf_counts', sql`${t.accepted30d} >= 0 AND ${t.attempts30d} >= ${t.accepted30d}`),
]);
export const eveStepPrices = sqliteTable('eve_step_prices', {
  stepRef: text('step_ref').notNull(),
  bucket: text('bucket').notNull(),
  month: text('month').notNull(),
  referenceModelRef: text('reference_model_ref').notNull(),
  baselineMilliYen: integer('baseline_milli_yen').notNull(),
  accepted: integer('accepted').notNull(),
  attempts: integer('attempts').notNull(),
  markupBps: integer('markup_bps').notNull(),
  priceMilliYen: integer('price_milli_yen').notNull(),
  ownPriceMilliYen: integer('own_price_milli_yen').notNull(),
  decidedAt: integer('decided_at').notNull(),
}, t => [
  primaryKey({ columns: [t.stepRef, t.bucket, t.month] }),
  check('eve_step_prices_bucket', sql`${t.bucket} IN ('S', 'M', 'L')`),
  check('eve_step_prices_accepted', sql`${t.accepted} >= 20 AND ${t.attempts} >= ${t.accepted}`),
  check('eve_step_prices_unit', sql`${t.priceMilliYen} % 100 = 0 AND ${t.ownPriceMilliYen} % 100 = 0 AND ${t.ownPriceMilliYen} <= ${t.priceMilliYen}`),
]);
export const eveStepShadow = sqliteTable('eve_step_shadow', {
  workId: text('work_id').primaryKey().notNull(),
  stepRef: text('step_ref'),
  bucket: text('bucket'),
  runState: text('run_state').notNull(),
  modelRef: text('model_ref'),
  ownerKind: text('owner_kind').notNull(),
  inputTokens: integer('input_tokens'),
  outputTokens: integer('output_tokens'),
  neurons: integer('neurons'),
  costMilliYen: integer('cost_milli_yen'),
  chargedMilliYen: integer('charged_milli_yen').notNull(),
  markupBps: integer('markup_bps').notNull(),
  baselineMilliYen: integer('baseline_milli_yen'),
  stepPriceMilliYen: integer('step_price_milli_yen'),
  reason: text('reason'),
  accepted: integer('accepted'),
  createdAt: integer('created_at').notNull(),
}, t => [
  index('eve_step_shadow_samples').on(t.stepRef, t.bucket, t.ownerKind, t.createdAt),
  index('eve_step_shadow_created').on(t.createdAt),
  check('eve_step_shadow_work', sql`length(${t.workId}) = 36`),
  check('eve_step_shadow_state', sql`${t.runState} IN ('returned', 'failed', 'cancelled', 'unknown')`),
  check('eve_step_shadow_reason', sql`(${t.stepPriceMilliYen} IS NULL) = (${t.reason} IS NOT NULL)`),
]);

// 定期便の台帳（受け取る人・入金と費用・寄与・月の締め・人ごとの結果）。DDL は drizzle/0055_noah_teikibin.sql（task 124。docs/noah/spec-124-teikibin-ledger.md の 4 章）。
// 生の口座番号・回線番号は持たない（identity_key は HMAC）。お金は送らない（振込は運営が行い、結果だけを書く）。
export const noahTeikibinPeople = sqliteTable('noah_teikibin_people', {
  id: text('id').primaryKey(),
  ownerId: text('owner_id').notNull(),
  code: text('code').notNull(),
  identityKey: text('identity_key'),
  method: text('method'),
  verifiedBy: text('verified_by'),
  verifiedAt: integer('verified_at'),
  revokedAt: integer('revoked_at'),
  revokedBy: text('revoked_by'),
  revokeReason: text('revoke_reason'),
  planOptIn: integer('plan_opt_in').notNull().default(0),
  createdAt: integer('created_at').notNull(),
}, t => [
  uniqueIndex('noah_teikibin_people_owner').on(t.ownerId),
  uniqueIndex('noah_teikibin_people_code').on(t.code),
  uniqueIndex('noah_teikibin_people_identity').on(t.identityKey).where(sql`${t.identityKey} IS NOT NULL AND ${t.revokedAt} IS NULL`),
  check('noah_teikibin_people_code_length', sql`length(${t.code}) = 9`),
  check('noah_teikibin_people_identity_length', sql`${t.identityKey} IS NULL OR length(${t.identityKey}) = 64`),
  check('noah_teikibin_people_method', sql`${t.method} IS NULL OR ${t.method} IN ('bank_account', 'esim_line')`),
  check('noah_teikibin_people_plan', sql`${t.planOptIn} IN (0, 1)`),
  check('noah_teikibin_people_verified', sql`(${t.identityKey} IS NULL) = (${t.verifiedAt} IS NULL) AND (${t.identityKey} IS NULL) = (${t.method} IS NULL)`),
]);
export const noahTeikibinEntries = sqliteTable('noah_teikibin_entries', {
  id: text('id').primaryKey(),
  month: text('month').notNull(),
  kind: text('kind').notNull(),
  amountMinor: integer('amount_minor').notNull(),
  source: text('source').notNull(),
  reference: text('reference').notNull(),
  note: text('note').notNull().default(''),
  recordedBy: text('recorded_by').notNull(),
  createdAt: integer('created_at').notNull(),
  voidedAt: integer('voided_at'),
  voidedBy: text('voided_by'),
  voidReason: text('void_reason'),
}, t => [
  uniqueIndex('noah_teikibin_entries_reference').on(t.kind, t.reference).where(sql`${t.voidedAt} IS NULL`),
  index('noah_teikibin_entries_month').on(t.month, t.createdAt),
  check('noah_teikibin_entries_month_length', sql`length(${t.month}) = 7`),
  check('noah_teikibin_entries_kind', sql`${t.kind} IN ('income', 'refund', 'platform_fee', 'direct_cost', 'creator_share')`),
  check('noah_teikibin_entries_amount', sql`${t.amountMinor} BETWEEN 1 AND 1000000000`),
  check('noah_teikibin_entries_source', sql`${t.source} IN ('coconala', 'noah', 'cloud', 'ai', 'bank', 'other')`),
  check('noah_teikibin_entries_reference_length', sql`length(${t.reference}) BETWEEN 3 AND 120`),
  check('noah_teikibin_entries_note', sql`length(${t.note}) <= 200`),
]);
export const noahTeikibinContributions = sqliteTable('noah_teikibin_contributions', {
  id: text('id').primaryKey(),
  month: text('month').notNull(),
  personId: text('person_id').notNull().references(() => noahTeikibinPeople.id),
  kind: text('kind').notNull(),
  acceptedUnits: integer('accepted_units').notNull(),
  unitRateMinor: integer('unit_rate_minor').notNull(),
  reference: text('reference').notNull(),
  recordedBy: text('recorded_by').notNull(),
  createdAt: integer('created_at').notNull(),
  voidedAt: integer('voided_at'),
  voidedBy: text('voided_by'),
  voidReason: text('void_reason'),
}, t => [
  uniqueIndex('noah_teikibin_contributions_reference').on(t.reference).where(sql`${t.voidedAt} IS NULL`),
  index('noah_teikibin_contributions_month').on(t.month, t.personId),
  check('noah_teikibin_contributions_month_length', sql`length(${t.month}) = 7`),
  check('noah_teikibin_contributions_kind', sql`${t.kind} IN ('compute', 'judgment', 'referral')`),
  check('noah_teikibin_contributions_units', sql`${t.acceptedUnits} BETWEEN 0 AND 100000000`),
  check('noah_teikibin_contributions_rate', sql`${t.unitRateMinor} BETWEEN 0 AND 1000000`),
  check('noah_teikibin_contributions_reference_length', sql`length(${t.reference}) BETWEEN 3 AND 120`),
]);
export const noahTeikibinMonths = sqliteTable('noah_teikibin_months', {
  month: text('month').primaryKey(),
  state: text('state').notNull(),
  form: text('form').notNull(),
  reserveBps: integer('reserve_bps').notNull(),
  dividendBps: integer('dividend_bps').notNull(),
  planPriceMinor: integer('plan_price_minor'),
  people: integer('people').notNull(),
  lines: integer('lines').notNull(),
  netCashMinor: integer('net_cash_minor').notNull(),
  feesMinor: integer('fees_minor').notNull(),
  reserveMinor: integer('reserve_minor').notNull(),
  surplusMinor: integer('surplus_minor').notNull(),
  poolMinor: integer('pool_minor').notNull(),
  companyMinor: integer('company_minor').notNull(),
  shortfallMinor: integer('shortfall_minor').notNull(),
  settlement: text('settlement').notNull(),
  digest: text('digest').notNull(),
  closedBy: text('closed_by').notNull(),
  startedAt: integer('started_at').notNull(),
  closedAt: integer('closed_at'),
}, t => [
  check('noah_teikibin_months_month_length', sql`length(${t.month}) = 7`),
  check('noah_teikibin_months_state', sql`${t.state} IN ('closing', 'closed')`),
  check('noah_teikibin_months_form', sql`${t.form} IN ('cash', 'goods')`),
  check('noah_teikibin_months_reserve', sql`${t.reserveBps} BETWEEN 0 AND 10000`),
  check('noah_teikibin_months_dividend', sql`${t.dividendBps} BETWEEN 0 AND 10000`),
  check('noah_teikibin_months_price', sql`${t.planPriceMinor} IS NULL OR ${t.planPriceMinor} BETWEEN 1 AND 1000000`),
  check('noah_teikibin_months_people', sql`${t.people} BETWEEN 0 AND 5000`),
  check('noah_teikibin_months_lines', sql`${t.lines} BETWEEN 0 AND 10000`),
  check('noah_teikibin_months_fees', sql`${t.feesMinor} >= 0`),
  check('noah_teikibin_months_reserve_minor', sql`${t.reserveMinor} >= 0`),
  check('noah_teikibin_months_pool', sql`${t.poolMinor} >= 0`),
  check('noah_teikibin_months_shortfall', sql`${t.shortfallMinor} >= 0`),
  check('noah_teikibin_months_digest', sql`length(${t.digest}) = 64`),
  check('noah_teikibin_months_closed', sql`(${t.state} = 'closed') = (${t.closedAt} IS NOT NULL)`),
]);
export const noahTeikibinLines = sqliteTable('noah_teikibin_lines', {
  month: text('month').notNull().references(() => noahTeikibinMonths.month),
  personId: text('person_id').notNull().references(() => noahTeikibinPeople.id),
  feeMinor: integer('fee_minor').notNull(),
  dividendMinor: integer('dividend_minor').notNull(),
  deductionMinor: integer('deduction_minor').notNull(),
  cashMinor: integer('cash_minor').notNull(),
  goodsMinor: integer('goods_minor').notNull(),
  paidPlan: integer('paid_plan').notNull(),
  payoutState: text('payout_state').notNull(),
  payoutRef: text('payout_ref'),
  paidBy: text('paid_by'),
  paidAt: integer('paid_at'),
  goodsState: text('goods_state').notNull(),
  goodsRef: text('goods_ref'),
  assignedBy: text('assigned_by'),
  assignedAt: integer('assigned_at'),
}, t => [
  primaryKey({ columns: [t.month, t.personId] }),
  uniqueIndex('noah_teikibin_lines_payout_ref').on(t.payoutRef).where(sql`${t.payoutRef} IS NOT NULL`),
  index('noah_teikibin_lines_person').on(t.personId, t.month),
  check('noah_teikibin_lines_amounts', sql`${t.feeMinor} >= 0 AND ${t.dividendMinor} >= 0 AND ${t.deductionMinor} >= 0 AND ${t.cashMinor} >= 0 AND ${t.goodsMinor} >= 0`),
  check('noah_teikibin_lines_paid_plan', sql`${t.paidPlan} IN (0, 1)`),
  check('noah_teikibin_lines_payout_state', sql`${t.payoutState} IN ('none', 'pending', 'held', 'paid')`),
  check('noah_teikibin_lines_goods_state', sql`${t.goodsState} IN ('none', 'pending', 'assigned')`),
  check('noah_teikibin_lines_balance', sql`${t.feeMinor} + ${t.dividendMinor} - ${t.deductionMinor} = ${t.cashMinor} + ${t.goodsMinor}`),
  check('noah_teikibin_lines_payout_none', sql`(${t.payoutState} = 'none') = (${t.cashMinor} = 0)`),
  check('noah_teikibin_lines_goods_none', sql`(${t.goodsState} = 'none') = (${t.goodsMinor} = 0)`),
  check('noah_teikibin_lines_paid_ref', sql`(${t.payoutState} = 'paid') = (${t.payoutRef} IS NOT NULL)`),
  check('noah_teikibin_lines_goods_ref', sql`(${t.goodsState} = 'assigned') = (${t.goodsRef} IS NOT NULL)`),
]);
// 定期便の有料の同意（同意した金額・適用する月・文面の版・同意と撤回の時刻）と、締めた月の記録の訂正（元の明細・元の月・理由・承認した人・反映する月）。
// DDL は drizzle/0071_noah_teikibin_consents.sql（docs/noah/spec-124-teikibin-ledger.md の 4.6・4.7 章）。撤回と訂正は、行を足すか時刻を入れるだけで、前の行は残す。
export const noahTeikibinPlanConsents = sqliteTable('noah_teikibin_plan_consents', {
  id: text('id').primaryKey(),
  personId: text('person_id').notNull().references(() => noahTeikibinPeople.id),
  priceMinor: integer('price_minor'),
  fromMonth: text('from_month').notNull(),
  termsVersion: text('terms_version').notNull(),
  consentedAt: integer('consented_at').notNull(),
  withdrawnAt: integer('withdrawn_at'),
}, t => [
  uniqueIndex('noah_teikibin_plan_consents_active').on(t.personId).where(sql`${t.withdrawnAt} IS NULL`),
  index('noah_teikibin_plan_consents_person').on(t.personId, t.consentedAt),
  check('noah_teikibin_plan_consents_price', sql`${t.priceMinor} IS NULL OR ${t.priceMinor} BETWEEN 1 AND 1000000`),
  check('noah_teikibin_plan_consents_month_length', sql`length(${t.fromMonth}) = 7`),
  check('noah_teikibin_plan_consents_terms', sql`length(${t.termsVersion}) BETWEEN 1 AND 40`),
  check('noah_teikibin_plan_consents_withdrawn', sql`${t.withdrawnAt} IS NULL OR ${t.withdrawnAt} >= ${t.consentedAt}`),
]);
export const noahTeikibinCorrections = sqliteTable('noah_teikibin_corrections', {
  entryId: text('entry_id').primaryKey().references(() => noahTeikibinEntries.id),
  originalEntryId: text('original_entry_id').notNull().references(() => noahTeikibinEntries.id),
  originalMonth: text('original_month').notNull(),
  appliedMonth: text('applied_month').notNull(),
  reason: text('reason').notNull(),
  approvedBy: text('approved_by').notNull(),
  approvedAt: integer('approved_at').notNull(),
}, t => [
  index('noah_teikibin_corrections_original').on(t.originalMonth, t.originalEntryId),
  index('noah_teikibin_corrections_applied').on(t.appliedMonth),
  check('noah_teikibin_corrections_original_length', sql`length(${t.originalMonth}) = 7`),
  check('noah_teikibin_corrections_applied_length', sql`length(${t.appliedMonth}) = 7`),
  check('noah_teikibin_corrections_reason', sql`length(${t.reason}) BETWEEN 1 AND 200`),
  check('noah_teikibin_corrections_later', sql`${t.appliedMonth} > ${t.originalMonth}`),
  check('noah_teikibin_corrections_distinct', sql`${t.entryId} <> ${t.originalEntryId}`),
]);
// リンクのページ（/u/<名前>）の日ごとの数（task 233。DDL は drizzle/0075_noah_link_page_stats.sql）。数だけを置き、人を特定する物は置かない。
export const noahLinkPageStats = sqliteTable('noah_link_page_stats', {
  ownerHash: text('owner_hash').notNull(),
  day: text('day').notNull(),
  item: text('item').notNull(),
  count: integer('count').notNull().default(0),
}, t => [
  primaryKey({ columns: [t.ownerHash, t.day, t.item] }),
  check('noah_link_page_stats_owner_hash', sql`length(${t.ownerHash}) = 64`),
  check('noah_link_page_stats_day', sql`length(${t.day}) = 10`),
  check('noah_link_page_stats_item', sql`length(${t.item}) BETWEEN 1 AND 300`),
  check('noah_link_page_stats_count', sql`${t.count} >= 0`),
]);
// リンクのページから来た依頼を 1 回だけ数えるための指紋（DDL は drizzle/0107_noah_link_page_uses.sql）。使った人・ページ・Agent の番号は置かない。
export const noahLinkPageUses = sqliteTable('noah_link_page_uses', {
  useHash: text('use_hash').primaryKey().notNull(),
  day: text('day').notNull(),
}, t => [
  index('noah_link_page_uses_day').on(t.day),
  check('noah_link_page_uses_hash', sql`length(${t.useHash}) = 64`),
  check('noah_link_page_uses_day_shape', sql`length(${t.day}) = 10`),
]);

// Public operational evidence for catalog projects; never includes owner or task content.
export const noahAgentAvailability = sqliteTable('noah_agent_availability', {
  projectId: text('project_id').primaryKey(),
  protocol: text('protocol').notNull(),
  manifestHash: text('manifest_hash').notNull(),
  endpointsJson: text('endpoints_json').notNull(),
  state: text('state').notNull(),
  checkedAt: integer('checked_at').notNull(),
  successAt: integer('success_at'),
  successDigest: text('success_digest'),
  failureAt: integer('failure_at'),
  nextCheckAt: integer('next_check_at').notNull(),
  leaseUntil: integer('lease_until').notNull().default(0),
  revision: integer('revision').notNull().default(1),
}, t => [
  index('noah_agent_availability_due').on(t.nextCheckAt, t.leaseUntil),
  check('noah_agent_availability_state', sql`${t.state} IN ('connected','verified','unavailable')`),
  check('noah_agent_availability_protocol', sql`${t.protocol} IN ('gradio','mcp')`),
  check('noah_agent_availability_manifest', sql`length(${t.manifestHash}) = 64`),
  check('noah_agent_availability_endpoints', sql`json_valid(${t.endpointsJson})`),
]);

export const noahFirstEarnings = sqliteTable('noah_first_earnings', {
  ownerScope: text('owner_scope').primaryKey().notNull(),
  stage: text('stage').notNull(),
  revision: integer('revision').notNull().default(1),
  updatedAt: integer('updated_at').notNull(),
  reviewedBy: text('reviewed_by').notNull(),
  orderDigest: text('order_digest').unique(),
  payoutDigest: text('payout_digest').unique(),
  amountYen: integer('amount_yen'),
  bankDate: text('bank_date'),
}, t => [
  check('noah_first_earnings_scope', sql`length(${t.ownerScope}) = 73`),
  check('noah_first_earnings_stage', sql`${t.stage} IN ('preparing','contracted','delivered','payout_pending','bank_reported','bank_confirmed','cancelled')`),
  check('noah_first_earnings_revision', sql`${t.revision} >= 1`),
  check('noah_first_earnings_order', sql`${t.orderDigest} IS NULL OR length(${t.orderDigest}) = 64`),
  check('noah_first_earnings_payout', sql`${t.payoutDigest} IS NULL OR length(${t.payoutDigest}) = 64`),
  check('noah_first_earnings_amount', sql`${t.amountYen} IS NULL OR ${t.amountYen} BETWEEN 1 AND 1000000000`),
  check('noah_first_earnings_date', sql`${t.bankDate} IS NULL OR length(${t.bankDate}) = 10`),
  check('noah_first_earnings_order_stage', sql`${t.stage} NOT IN ('contracted','delivered','payout_pending','bank_reported','bank_confirmed') OR ${t.orderDigest} IS NOT NULL`),
  check('noah_first_earnings_report_stage', sql`(${t.stage} IN ('bank_reported','bank_confirmed')) = (${t.amountYen} IS NOT NULL AND ${t.bankDate} IS NOT NULL)`),
  check('noah_first_earnings_confirmed', sql`(${t.stage} = 'bank_confirmed') = (${t.payoutDigest} IS NOT NULL)`),
]);

export const noahFirstEarningRuns = sqliteTable('noah_first_earning_runs', {
  ownerScope: text('owner_scope').notNull().references(() => noahFirstEarnings.ownerScope),
  jobId: text('job_id').notNull(),
  runtime: text('runtime').notNull(),
  reservedMs: integer('reserved_ms').notNull(),
  expiresAt: integer('expires_at').notNull(),
  chargedMs: integer('charged_ms'),
}, t => [
  primaryKey({ columns: [t.ownerScope, t.jobId] }),
  check('noah_first_earning_runs_runtime', sql`${t.runtime} IN ('free', 'managed')`),
  check('noah_first_earning_runs_reserved', sql`${t.reservedMs} BETWEEN 1 AND 240000`),
  check('noah_first_earning_runs_charged', sql`${t.chargedMs} >= 0 AND ${t.chargedMs} <= ${t.reservedMs}`),
]);

export const noahComputeDevices = sqliteTable('noah_compute_devices', {
  id: text('id').primaryKey().notNull(),
  ownerScope: text('owner_scope').notNull(),
  tokenHash: text('token_hash').notNull(),
  mode: text('mode').notNull(),
  stripeAccount: text('stripe_account').notNull(),
  consentVersion: text('consent_version').notNull(),
  profileRevision: integer('profile_revision').notNull(),
  enrolledAt: integer('enrolled_at').notNull(),
  revokedAt: integer('revoked_at'),
}, t => [index('noah_compute_devices_owner').on(t.ownerScope, t.enrolledAt)]);

export const noahComputeJobs = sqliteTable('noah_compute_jobs', {
  id: text('id').primaryKey().notNull(),
  ownerScope: text('owner_scope').notNull(),
  requestId: text('request_id').notNull(),
  sampleId: text('sample_id').notNull(),
  contractAttempt: text('contract_attempt').notNull(),
  workload: text('workload').notNull(),
  artifactHash: text('artifact_hash').notNull(),
  consentVersion: text('consent_version').notNull(),
  profileRevision: integer('profile_revision').notNull(),
  periodStart: integer('period_start').notNull(),
  createdAt: integer('created_at').notNull(),
  deadline: integer('deadline').notNull(),
  status: text('status').notNull(),
  attempts: integer('attempts').notNull().default(0),
  deviceId: text('device_id').references(() => noahComputeDevices.id),
  leaseId: text('lease_id'),
  leaseStart: integer('lease_start'),
  leaseUntil: integer('lease_until'),
  finishedAt: integer('finished_at'),
  elapsedMs: integer('elapsed_ms'),
  resultLabel: text('result_label'),
  resultScore: integer('result_score'),
  receiptId: text('receipt_id').unique(),
}, t => [
  unique().on(t.ownerScope, t.requestId),
  index('noah_compute_jobs_budget').on(t.ownerScope, t.periodStart, t.status),
  index('noah_compute_jobs_history').on(t.ownerScope, t.createdAt),
  index('noah_compute_jobs_queue').on(t.status, t.createdAt),
  index('noah_compute_jobs_device').on(t.deviceId, t.status, t.leaseUntil),
  check('noah_compute_jobs_status', sql`${t.status} IN ('queued','leased','completed','cancelled','expired')`),
  check('noah_compute_jobs_attempts', sql`${t.attempts} BETWEEN 0 AND 3`),
  check('noah_compute_jobs_elapsed', sql`${t.elapsedMs} BETWEEN 0 AND 750`),
  check('noah_compute_jobs_receipt', sql`(${t.status}='completed') = (${t.receiptId} IS NOT NULL)`),
  check('noah_compute_jobs_verified', sql`${t.status} <> 'completed' OR (${t.resultScore} IS NOT NULL AND ${t.resultLabel} IS NOT NULL AND ${t.finishedAt} IS NOT NULL AND ${t.elapsedMs} IS NOT NULL AND ${t.leaseId} IS NOT NULL)`),
]);

export const noahComputeSubscriptions = sqliteTable('noah_compute_subscriptions', {
  attempt: text('attempt').primaryKey().notNull(),
  ownerScope: text('owner_scope').notNull(),
  mode: text('mode').notNull(),
  stripeAccount: text('stripe_account').notNull(),
  createdAt: integer('created_at').notNull(),
  priceId: text('price_id').notNull(),
  termsVersion: text('terms_version').notNull(),
  merchant: text('merchant').notNull(),
  amountMinor: integer('amount_minor').notNull(),
  currency: text('currency').notNull(),
  monthlyJobs: integer('monthly_jobs').notNull(),
  stripeCustomerId: text('stripe_customer_id').unique(),
  sessionId: text('session_id').unique(),
  subscriptionId: text('subscription_id').unique(),
  chargeId: text('charge_id'),
  status: text('status').notNull().default('pending'),
  closed: integer('closed').notNull().default(0),
  renewalStopped: integer('renewal_stopped').notNull().default(0),
  checkedAt: integer('checked_at').notNull().default(0),
  periodStart: integer('period_start'),
  periodEnd: integer('period_end'),
  revision: integer('revision').notNull().default(0),
}, t => [
  uniqueIndex('noah_compute_open_contract').on(t.ownerScope,t.mode,t.stripeAccount).where(sql`${t.closed} = 0`),
  index('noah_compute_charge').on(t.chargeId).where(sql`${t.chargeId} IS NOT NULL`),
  check('noah_compute_subscription_mode', sql`${t.mode} IN ('test','live')`),
  check('noah_compute_price_positive', sql`${t.amountMinor} > 0`),
  check('noah_compute_quota_positive', sql`${t.monthlyJobs} > 0`),
  check('noah_compute_subscription_status', sql`${t.status} IN ('pending','active','ending','inactive')`),
  check('noah_compute_renewal_stopped', sql`${t.renewalStopped} IN (0,1)`),
  check('noah_compute_subscription_closed', sql`${t.closed} IN (0,1)`),
  check('noah_compute_paid_access', sql`${t.status} NOT IN ('active','ending') OR (${t.closed}=0 AND ${t.subscriptionId} IS NOT NULL AND ${t.chargeId} IS NOT NULL AND ${t.periodStart} IS NOT NULL AND ${t.periodEnd} IS NOT NULL AND ${t.periodEnd} > ${t.periodStart})`),
]);

export const noahComputeDelegationFences = sqliteTable('noah_compute_delegation_fences', {
  ownerScope: text('owner_scope').notNull(),
  action: text('action').notNull(),
  minRevision: integer('min_revision').notNull(),
}, t => [
  primaryKey({ columns: [t.ownerScope,t.action] }),
  check('noah_compute_delegation_fences_action', sql`${t.action} IN ('run','connect')`),
]);

export const noahComputeChainPayloads = sqliteTable('noah_compute_chain_payloads', {
  jobId: text('job_id').primaryKey().notNull().references(() => noahComputeJobs.id, { onDelete: 'cascade' }),
  recipeJson: text('recipe_json'),
  expiresAt: integer('expires_at').notNull(),
  resultJson: text('result_json'),
}, t => [index('noah_compute_chain_expiry').on(t.expiresAt).where(sql`${t.recipeJson} IS NOT NULL`)]);

export const noahComputeReviewJobs = sqliteTable('noah_compute_review_jobs', {
  jobId: text('job_id').primaryKey().notNull().references(() => noahComputeJobs.id, { onDelete: 'cascade' }),
  ownerScope: text('owner_scope').notNull(),
  environment: text('environment').notNull(),
  taskKind: text('task_kind').notNull(),
  agentVersion: text('agent_version').notNull(),
  periodEnd: integer('period_end').notNull(),
  providerSubscription: text('provider_subscription'),
  mode: text('mode').notNull(),
  requestConfirmation: integer('request_confirmation').notNull(),
  revision: integer('revision').notNull().default(0),
  lastOperation: text('last_operation'),
  forgotten: integer('forgotten').notNull().default(0),
  needsRevision: integer('needs_revision').notNull().default(0),
  quotaReleased: integer('quota_released').notNull().default(0),
}, t => [index('noah_compute_review_group').on(t.ownerScope, t.environment, t.taskKind, t.agentVersion)]);

export const noahComputeReviewEvents = sqliteTable('noah_compute_review_events', {
  operationId: text('operation_id').primaryKey().notNull(),
  jobId: text('job_id').notNull().references(() => noahComputeReviewJobs.jobId, { onDelete: 'cascade' }),
  priorOperation: text('prior_operation'),
  decision: text('decision').notNull(),
  reason: text('reason'),
  editedHash: text('edited_hash'),
  outputHash: text('output_hash').notNull(),
  requireNumbers: integer('require_numbers').notNull(),
  recordedAt: integer('recorded_at').notNull(),
}, t => [index('noah_compute_review_history').on(t.jobId, t.recordedAt)]);

export const noahComputeReviewQuotaAdjustments = sqliteTable('noah_compute_review_quota_adjustments', {
  operationId: text('operation_id').primaryKey().notNull(),
  jobId: text('job_id').notNull().references(() => noahComputeReviewJobs.jobId, { onDelete: 'cascade' }),
  contractAttempt: text('contract_attempt').notNull(),
  providerSubscription: text('provider_subscription').notNull(),
  delta: integer('delta').notNull(),
  recordedAt: integer('recorded_at').notNull(),
  periodStart: integer('period_start'),
}, t => [index('noah_compute_review_quota_period').on(t.contractAttempt,t.providerSubscription,t.periodStart),index('noah_compute_review_quota_source').on(t.jobId)]);

// Shared compute pool (0067): points ledger, gift codes, lot-based work with cross-owner verification.
export const noahComputePointOps = sqliteTable('noah_compute_point_ops', {
  id: text('id').primaryKey().notNull(),
  cohort: text('cohort').notNull(),
  ownerScope: text('owner_scope').notNull(),
  kind: text('kind').notNull(),
  amount: integer('amount').notNull(),
  ref: text('ref').notNull(),
  counterparty: text('counterparty'),
  createdAt: integer('created_at').notNull(),
}, t => [
  unique().on(t.cohort, t.ownerScope, t.kind, t.ref),
  index('noah_compute_point_ops_history').on(t.cohort, t.ownerScope, t.createdAt),
  check('noah_compute_point_ops_kind', sql`${t.kind} IN ('grant','mint','spend','earn','fee','refund','gift','redeem','gift_return','tank_in','tank_out','expire')`),
  check('noah_compute_point_ops_amount', sql`${t.amount} > 0`),
]);

export const noahComputePointLots = sqliteTable('noah_compute_point_lots', {
  id: text('id').primaryKey().notNull(),
  cohort: text('cohort').notNull(),
  ownerScope: text('owner_scope').notNull(),
  source: text('source').notNull(),
  amount: integer('amount').notNull(),
  remaining: integer('remaining').notNull(),
  giftable: integer('giftable').notNull(),
  expiresAt: integer('expires_at').notNull(),
  createdAt: integer('created_at').notNull(),
}, t => [
  index('noah_compute_point_lots_owner').on(t.cohort, t.ownerScope, t.expiresAt, t.id),
  check('noah_compute_point_lots_source', sql`${t.source} IN ('base','starter','earned','gift','tank','refund','escrow','pool')`),
  check('noah_compute_point_lots_amount', sql`${t.amount} > 0`),
  check('noah_compute_point_lots_remaining', sql`${t.remaining} >= 0 AND ${t.remaining} <= ${t.amount}`),
  check('noah_compute_point_lots_giftable', sql`${t.giftable} IN (0,1)`),
]);

export const noahComputePointEntries = sqliteTable('noah_compute_point_entries', {
  opId: text('op_id').notNull().references(() => noahComputePointOps.id),
  lotId: text('lot_id').notNull().references(() => noahComputePointLots.id),
  delta: integer('delta').notNull(),
}, t => [
  primaryKey({ columns: [t.opId, t.lotId] }),
  index('noah_compute_point_entries_lot').on(t.lotId),
  check('noah_compute_point_entries_delta', sql`${t.delta} <> 0`),
]);

export const noahComputePointGifts = sqliteTable('noah_compute_point_gifts', {
  id: text('id').primaryKey().notNull(),
  cohort: text('cohort').notNull(),
  senderScope: text('sender_scope').notNull(),
  codeHash: text('code_hash').notNull().unique(),
  amount: integer('amount').notNull(),
  createdAt: integer('created_at').notNull(),
  codeExpiresAt: integer('code_expires_at').notNull(),
  status: text('status').notNull(),
  receiverScope: text('receiver_scope'),
  closedAt: integer('closed_at'),
}, t => [
  index('noah_compute_point_gifts_sender').on(t.cohort, t.senderScope, t.createdAt),
  index('noah_compute_point_gifts_open').on(t.status, t.codeExpiresAt),
  check('noah_compute_point_gifts_amount', sql`${t.amount} > 0`),
  check('noah_compute_point_gifts_status', sql`${t.status} IN ('open','redeemed','returned')`),
  check('noah_compute_point_gifts_closed', sql`(${t.status} = 'open') = (${t.closedAt} IS NULL)`),
  check('noah_compute_point_gifts_receiver', sql`${t.status} <> 'redeemed' OR ${t.receiverScope} IS NOT NULL`),
]);

export const noahComputePoolJobs = sqliteTable('noah_compute_pool_jobs', {
  id: text('id').primaryKey().notNull(),
  cohort: text('cohort').notNull(),
  ownerScope: text('owner_scope').notNull(),
  requestId: text('request_id').notNull(),
  workload: text('workload').notNull(),
  artifactHash: text('artifact_hash').notNull(),
  inputHash: text('input_hash').notNull(),
  lotCount: integer('lot_count').notNull(),
  cost: integer('cost').notNull(),
  verifiedLots: integer('verified_lots').notNull().default(0),
  paid: integer('paid').notNull().default(0),
  consentVersion: text('consent_version').notNull(),
  profileRevision: integer('profile_revision').notNull(),
  canary: integer('canary').notNull().default(0),
  createdAt: integer('created_at').notNull(),
  deadline: integer('deadline').notNull(),
  status: text('status').notNull(),
  settled: integer('settled').notNull().default(0),
  finishedAt: integer('finished_at'),
  // 速い便（drizzle/0098_noah_compute_express.sql、作業票 300）。
  speed: text('speed').notNull().default('normal'),
  surchargeBps: integer('surcharge_bps').notNull().default(0),
}, t => [
  unique().on(t.ownerScope, t.requestId),
  index('noah_compute_pool_jobs_owner').on(t.ownerScope, t.createdAt),
  index('noah_compute_pool_jobs_open').on(t.cohort, t.status, t.deadline),
  check('noah_compute_pool_jobs_lots', sql`${t.lotCount} BETWEEN 1 AND 100`),
  check('noah_compute_pool_jobs_cost', sql`${t.cost} >= 0`),
  check('noah_compute_pool_jobs_verified', sql`${t.verifiedLots} >= 0 AND ${t.verifiedLots} <= ${t.lotCount}`),
  check('noah_compute_pool_jobs_paid', sql`${t.paid} >= 0 AND ${t.paid} <= ${t.cost}`),
  check('noah_compute_pool_jobs_canary', sql`${t.canary} IN (0,1)`),
  check('noah_compute_pool_jobs_status', sql`${t.status} IN ('open','done','failed','cancelled','expired')`),
  check('noah_compute_pool_jobs_settled', sql`${t.settled} IN (0,1)`),
  check('noah_compute_pool_jobs_finished', sql`(${t.status} = 'open') = (${t.finishedAt} IS NULL)`),
  check('noah_compute_pool_jobs_speed', sql`${t.speed} IN ('normal','express','express-wide')`),
  check('noah_compute_pool_jobs_surcharge', sql`typeof(${t.surchargeBps}) = 'integer' AND ${t.surchargeBps} BETWEEN 0 AND 100000`),
]);

export const noahComputePoolLots = sqliteTable('noah_compute_pool_lots', {
  jobId: text('job_id').notNull().references(() => noahComputePoolJobs.id),
  seq: integer('seq').notNull(),
  cost: integer('cost').notNull(),
  inputJson: text('input_json'),
  inputHash: text('input_hash').notNull(),
  replication: integer('replication').notNull(),
  status: text('status').notNull(),
  expectedHash: text('expected_hash'),
  resultHash: text('result_hash'),
  resultJson: text('result_json'),
  receiptId: text('receipt_id').unique(),
  verifiedBy: text('verified_by'),
  verifiedAt: integer('verified_at'),
  createdAt: integer('created_at').notNull(),
}, t => [
  primaryKey({ columns: [t.jobId, t.seq] }),
  index('noah_compute_pool_lots_open').on(t.status, t.seq, t.createdAt),
  check('noah_compute_pool_lots_seq', sql`${t.seq} >= 0`),
  check('noah_compute_pool_lots_cost', sql`${t.cost} >= 0`),
  check('noah_compute_pool_lots_replication', sql`${t.replication} BETWEEN 1 AND 5`),
  check('noah_compute_pool_lots_status', sql`${t.status} IN ('open','verified','failed')`),
  check('noah_compute_pool_lots_verified_by', sql`${t.verifiedBy} IS NULL OR ${t.verifiedBy} IN ('quorum','referee','canary')`),
  check('noah_compute_pool_lots_receipt', sql`(${t.status} = 'verified') = (${t.receiptId} IS NOT NULL)`),
  check('noah_compute_pool_lots_verified', sql`${t.status} <> 'verified' OR (${t.resultHash} IS NOT NULL AND ${t.verifiedBy} IS NOT NULL AND ${t.verifiedAt} IS NOT NULL)`),
]);

export const noahComputePoolRuns = sqliteTable('noah_compute_pool_runs', {
  id: text('id').primaryKey().notNull(),
  jobId: text('job_id').notNull(),
  seq: integer('seq').notNull(),
  deviceId: text('device_id').notNull().references(() => noahComputeDevices.id),
  ownerScope: text('owner_scope').notNull(),
  leaseId: text('lease_id').notNull(),
  leasedAt: integer('leased_at').notNull(),
  leaseUntil: integer('lease_until').notNull(),
  status: text('status').notNull(),
  resultHash: text('result_hash'),
  resultJson: text('result_json'),
  elapsedMs: integer('elapsed_ms'),
  finishedAt: integer('finished_at'),
}, t => [
  foreignKey({ columns: [t.jobId, t.seq], foreignColumns: [noahComputePoolLots.jobId, noahComputePoolLots.seq] }),
  uniqueIndex('noah_compute_pool_runs_owner').on(t.jobId, t.seq, t.ownerScope).where(sql`${t.status} IN ('leased','returned','accepted','rejected')`),
  index('noah_compute_pool_runs_lot').on(t.jobId, t.seq, t.status),
  index('noah_compute_pool_runs_device').on(t.deviceId, t.status, t.leaseUntil),
  check('noah_compute_pool_runs_status', sql`${t.status} IN ('leased','returned','accepted','rejected','released','expired')`),
  check('noah_compute_pool_runs_elapsed', sql`${t.elapsedMs} IS NULL OR ${t.elapsedMs} >= 0`),
  check('noah_compute_pool_runs_result', sql`${t.status} NOT IN ('returned','accepted','rejected') OR ${t.resultHash} IS NOT NULL`),
]);

export const noahComputePoolHosts = sqliteTable('noah_compute_pool_hosts', {
  deviceId: text('device_id').primaryKey().notNull().references(() => noahComputeDevices.id),
  cohort: text('cohort').notNull(),
  ownerScope: text('owner_scope').notNull(),
  kind: text('kind').notNull(),
  validStreak: integer('valid_streak').notNull().default(0),
  validTotal: integer('valid_total').notNull().default(0),
  invalidTotal: integer('invalid_total').notNull().default(0),
  lapsedTotal: integer('lapsed_total').notNull().default(0),
  canaryTotal: integer('canary_total').notNull().default(0),
  quarantinedUntil: integer('quarantined_until').notNull().default(0),
  lastClaimAt: integer('last_claim_at').notNull().default(0),
  createdAt: integer('created_at').notNull(),
}, t => [
  index('noah_compute_pool_hosts_owner').on(t.cohort, t.ownerScope),
  index('noah_compute_pool_hosts_seen').on(t.cohort, t.lastClaimAt),
  check('noah_compute_pool_hosts_kind', sql`${t.kind} IN ('node','browser','android')`),
  check('noah_compute_pool_hosts_counts', sql`${t.validStreak} >= 0 AND ${t.validTotal} >= 0 AND ${t.invalidTotal} >= 0 AND ${t.lapsedTotal} >= 0 AND ${t.canaryTotal} >= 0`),
]);

// 仕事・配給の台帳（指示書 160 の 4.10）。DDL は drizzle/0069_noah_work_share.sql（docs/services/noah-work-share.md）。
// 参加者の空き容量・受けた仕事（計画は受けた時に固定）・端末へ回す塊（みんなの計算の依頼とロット）・人の確認・会社が決めた問い・1 単位 1 行の貢献。
// お金は動かさない。単価（unit_rate_minor）は配給の決め事の後（今は NULL）。依頼者の資料の本文は、塊が検証を通るまでだけ持つ。
export const noahWorkMembers = sqliteTable('noah_work_members', {
  ownerScope: text('owner_scope').primaryKey().notNull(),
  consentVersion: text('consent_version').notNull(),
  humanCapacity: integer('human_capacity').notNull(),
  joinedAt: integer('joined_at').notNull(),
  updatedAt: integer('updated_at').notNull(),
  leftAt: integer('left_at'),
}, t => [
  check('noah_work_members_scope', sql`length(${t.ownerScope}) = 73`),
  check('noah_work_members_human', sql`${t.humanCapacity} BETWEEN 0 AND 50`),
]);
export const noahWorkOrders = sqliteTable('noah_work_orders', {
  id: text('id').primaryKey().notNull(),
  channel: text('channel').notNull(),
  orderRef: text('order_ref').notNull(),
  title: text('title').notNull(),
  offerId: text('offer_id').notNull(),
  state: text('state').notNull(),
  planJson: text('plan_json').notNull(),
  acceptedBy: text('accepted_by').notNull(),
  acceptedAt: integer('accepted_at').notNull(),
  reviewedBy: text('reviewed_by'),
  reviewedAt: integer('reviewed_at'),
  outputDigest: text('output_digest'),
  deliveredBy: text('delivered_by'),
  deliveredAt: integer('delivered_at'),
  cancelledBy: text('cancelled_by'),
  cancelledAt: integer('cancelled_at'),
  cancelReason: text('cancel_reason'),
  revision: integer('revision').notNull().default(1),
}, t => [
  uniqueIndex('noah_work_orders_ref').on(t.channel, t.orderRef).where(sql`${t.state} <> 'cancelled'`),
  index('noah_work_orders_state').on(t.state, t.acceptedAt),
  check('noah_work_orders_id', sql`length(${t.id}) = 36`),
  check('noah_work_orders_ref_length', sql`length(${t.orderRef}) BETWEEN 3 AND 60`),
  check('noah_work_orders_title', sql`length(${t.title}) BETWEEN 2 AND 200`),
  check('noah_work_orders_state_value', sql`${t.state} IN ('accepted', 'reviewed', 'delivered', 'cancelled')`),
  check('noah_work_orders_output', sql`${t.outputDigest} IS NULL OR length(${t.outputDigest}) = 64`),
  check('noah_work_orders_reason', sql`${t.cancelReason} IS NULL OR length(${t.cancelReason}) BETWEEN 2 AND 200`),
  check('noah_work_orders_revision', sql`${t.revision} >= 1`),
  check('noah_work_orders_reviewed', sql`${t.state} NOT IN ('reviewed', 'delivered') OR (${t.reviewedBy} IS NOT NULL AND ${t.reviewedAt} IS NOT NULL AND ${t.outputDigest} IS NOT NULL)`),
  check('noah_work_orders_delivered', sql`(${t.state} = 'delivered') = (${t.deliveredBy} IS NOT NULL AND ${t.deliveredAt} IS NOT NULL)`),
  check('noah_work_orders_cancelled', sql`(${t.state} = 'cancelled') = (${t.cancelledBy} IS NOT NULL AND ${t.cancelledAt} IS NOT NULL AND ${t.cancelReason} IS NOT NULL)`),
]);
export const noahWorkLots = sqliteTable('noah_work_lots', {
  orderId: text('order_id').notNull().references(() => noahWorkOrders.id),
  lot: integer('lot').notNull(),
  attempt: integer('attempt').notNull().default(1),
  requestId: text('request_id').notNull(),
  jobId: text('job_id'),
  seq: integer('seq'),
  source: text('source'),
}, t => [
  primaryKey({ columns: [t.orderId, t.lot] }),
  uniqueIndex('noah_work_lots_pool').on(t.jobId, t.seq).where(sql`${t.jobId} IS NOT NULL`),
  check('noah_work_lots_lot', sql`${t.lot} BETWEEN 1 AND 30`),
  check('noah_work_lots_attempt', sql`${t.attempt} BETWEEN 1 AND 20`),
  check('noah_work_lots_request', sql`length(${t.requestId}) = 36`),
  check('noah_work_lots_job', sql`${t.jobId} IS NULL OR length(${t.jobId}) = 36`),
  check('noah_work_lots_seq', sql`${t.seq} IS NULL OR ${t.seq} BETWEEN 0 AND 99`),
  check('noah_work_lots_pool_pair', sql`(${t.jobId} IS NULL) = (${t.seq} IS NULL)`),
  check('noah_work_lots_source', sql`${t.source} IS NULL OR length(${t.source}) BETWEEN 1 AND 4096`),
]);
export const noahWorkTasks = sqliteTable('noah_work_tasks', {
  taskId: text('task_id').notNull(),
  memberScope: text('member_scope').notNull(),
  orderId: text('order_id').notNull().references(() => noahWorkOrders.id),
  itemId: text('item_id').notNull(),
  answer: text('answer'),
  answeredAt: integer('answered_at'),
}, t => [
  primaryKey({ columns: [t.taskId, t.memberScope] }),
  index('noah_work_tasks_member').on(t.memberScope, t.answeredAt),
  index('noah_work_tasks_order').on(t.orderId),
  check('noah_work_tasks_member_length', sql`length(${t.memberScope}) = 73`),
  check('noah_work_tasks_answer', sql`(${t.answer} IS NULL) = (${t.answeredAt} IS NULL)`),
]);
export const noahWorkDecisions = sqliteTable('noah_work_decisions', {
  taskId: text('task_id').primaryKey().notNull(),
  orderId: text('order_id').notNull().references(() => noahWorkOrders.id),
  option: text('option').notNull(),
  decidedBy: text('decided_by').notNull(),
  decidedAt: integer('decided_at').notNull(),
}, t => [
  check('noah_work_decisions_option', sql`length(${t.option}) BETWEEN 1 AND 80`),
  check('noah_work_decisions_by', sql`length(${t.decidedBy}) = 73`),
]);
export const noahWorkContributions = sqliteTable('noah_work_contributions', {
  reference: text('reference').primaryKey().notNull(),
  orderId: text('order_id').notNull().references(() => noahWorkOrders.id),
  kind: text('kind').notNull(),
  memberScope: text('member_scope').notNull(),
  deviceId: text('device_id'),
  units: integer('units').notNull(),
  unitRateMinor: integer('unit_rate_minor'),
  recordedAt: integer('recorded_at').notNull(),
}, t => [
  index('noah_work_contributions_member').on(t.memberScope, t.recordedAt),
  index('noah_work_contributions_order').on(t.orderId),
  check('noah_work_contributions_reference', sql`length(${t.reference}) BETWEEN 8 AND 200`),
  check('noah_work_contributions_kind', sql`${t.kind} IN ('compute', 'human', 'referral', 'judgment')`),
  check('noah_work_contributions_member_length', sql`length(${t.memberScope}) = 73`),
  check('noah_work_contributions_units', sql`${t.units} BETWEEN 1 AND 100000`),
  check('noah_work_contributions_rate', sql`${t.unitRateMinor} IS NULL OR ${t.unitRateMinor} BETWEEN 0 AND 1000000`),
  check('noah_work_contributions_device', sql`(${t.kind} = 'compute') = (${t.deviceId} IS NOT NULL)`),
]);

// SNS の拡張（task 231）。DDL は drizzle/0076_noah_sns.sql（docs/services/noah-sns-extension.md）。
// つないだアカウント（トークンは暗号）・ルール（承認したルールの写しの SHA-256）・出来事の記録・モデルの 1 日の枠。
// 他の人のコメント・DM の本文は pending_cipher の他には持たない（処理が終わった時と 24 時間後に消す）。
export const noahSnsAccounts = sqliteTable('noah_sns_accounts', {
  ownerId: text('owner_id').notNull(),
  provider: text('provider').notNull(),
  accountId: text('account_id').notNull(),
  username: text('username').notNull().default(''),
  tokenCipher: text('token_cipher'),
  tokenExpiresAt: integer('token_expires_at'),
  scopes: text('scopes').notNull().default('[]'),
  consentVersion: text('consent_version').notNull(),
  status: text('status').notNull(),
  sending: text('sending').notNull().default('on'),
  selfTest: integer('self_test').notNull().default(0),
  lastPollAt: integer('last_poll_at'),
  errorCode: text('error_code'),
  createdAt: integer('created_at').notNull(),
  revision: integer('revision').notNull().default(1),
}, t => [
  primaryKey({ columns: [t.ownerId, t.provider, t.accountId] }),
  uniqueIndex('noah_sns_accounts_external').on(t.provider, t.accountId).where(sql`${t.status} <> 'revoked'`),
  check('noah_sns_accounts_status', sql`${t.status} IN ('active', 'revoked', 'error')`),
  check('noah_sns_accounts_sending', sql`${t.sending} IN ('on', 'off')`),
  check('noah_sns_accounts_self_test', sql`${t.selfTest} IN (0, 1)`),
]);
export const noahSnsRules = sqliteTable('noah_sns_rules', {
  id: text('id').primaryKey().notNull(),
  ownerId: text('owner_id').notNull(),
  provider: text('provider').notNull(),
  accountId: text('account_id').notNull().default(''),
  specJson: text('spec_json').notNull(),
  state: text('state').notNull(),
  pauseReason: text('pause_reason'),
  snapshotSha256: text('snapshot_sha256').notNull(),
  approvalJson: text('approval_json'),
  sentCount: integer('sent_count').notNull().default(0),
  createdAt: integer('created_at').notNull(),
  updatedAt: integer('updated_at').notNull(),
  revision: integer('revision').notNull().default(1),
}, t => [
  index('noah_sns_rules_owner').on(t.ownerId, t.createdAt),
  index('noah_sns_rules_account').on(t.provider, t.accountId, t.state, t.createdAt),
  check('noah_sns_rules_state', sql`${t.state} IN ('draft', 'approved', 'paused', 'stopped', 'expired')`),
  check('noah_sns_rules_approved', sql`${t.state} <> 'approved' OR (${t.approvalJson} IS NOT NULL AND ${t.accountId} <> '')`),
]);
export const noahSnsEvents = sqliteTable('noah_sns_events', {
  id: text('id').primaryKey().notNull(),
  ownerId: text('owner_id').notNull(),
  provider: text('provider').notNull(),
  accountId: text('account_id').notNull(),
  eventKey: text('event_key').notNull(),
  kind: text('kind').notNull(),
  actorId: text('actor_id').notNull(),
  targetRef: text('target_ref').notNull(),
  occurredAt: integer('occurred_at').notNull(),
  receivedAt: integer('received_at').notNull(),
  processedAt: integer('processed_at'),
  claimedAt: integer('claimed_at'),
  ruleId: text('rule_id'),
  status: text('status').notNull(),
  skipReason: text('skip_reason'),
  sentReplyText: text('sent_reply_text'),
  sentDmText: text('sent_dm_text'),
  replyExternalId: text('reply_external_id'),
  dmExternalId: text('dm_external_id'),
  inboxRef: text('inbox_ref'),
  errorCode: text('error_code'),
  pendingCipher: text('pending_cipher'),
}, t => [
  uniqueIndex('noah_sns_events_key').on(t.provider, t.eventKey),
  index('noah_sns_events_owner').on(t.ownerId, t.receivedAt),
  index('noah_sns_events_status').on(t.status, t.receivedAt),
  index('noah_sns_events_rule').on(t.ruleId, t.processedAt),
  check('noah_sns_events_status_values', sql`${t.status} IN ('received', 'no_account', 'no_rule', 'skipped', 'sending', 'sent', 'inbox', 'notified', 'failed')`),
  check('noah_sns_events_pending', sql`${t.status} = 'received' OR ${t.pendingCipher} IS NULL`),
]);
export const noahSnsModelUsage = sqliteTable('noah_sns_model_usage', {
  day: text('day').notNull(),
  ownerId: text('owner_id').notNull(),
  calls: integer('calls').notNull().default(0),
}, t => [primaryKey({ columns: [t.day, t.ownerId] })]);
// 予約投稿（R-eve-sns-extension-03）。返信とは別の仕組み。DDL は drizzle/0126_noah_sns_posts.sql。
export const noahSnsPosts = sqliteTable('noah_sns_posts', {
  id: text('id').primaryKey().notNull(),
  ownerId: text('owner_id').notNull(),
  provider: text('provider').notNull(),
  accountId: text('account_id').notNull(),
  body: text('body').notNull(),
  imageRefs: text('image_refs').notNull().default('[]'),
  publishAt: integer('publish_at').notNull(),
  localTime: text('local_time').notNull(),
  timeZone: text('time_zone').notNull(),
  state: text('state').notNull(),
  snapshotSha256: text('snapshot_sha256').notNull(),
  approvalSha256: text('approval_sha256'),
  approvedAt: integer('approved_at'),
  claimedAt: integer('claimed_at'),
  externalId: text('external_id'),
  errorCode: text('error_code'),
  createdAt: integer('created_at').notNull(),
  updatedAt: integer('updated_at').notNull(),
  revision: integer('revision').notNull().default(1),
}, t => [
  index('noah_sns_posts_due').on(t.state, t.provider, t.publishAt),
  index('noah_sns_posts_owner').on(t.ownerId, t.createdAt),
  index('noah_sns_posts_account').on(t.provider, t.accountId, t.publishAt),
  check('noah_sns_posts_id', sql`length(${t.id}) = 36`),
  check('noah_sns_posts_local', sql`length(${t.localTime}) = 16`),
  check('noah_sns_posts_zone', sql`length(${t.timeZone}) BETWEEN 1 AND 64`),
  check('noah_sns_posts_state', sql`${t.state} IN ('draft', 'scheduled', 'sending', 'posted', 'unknown', 'failed', 'cancelled')`),
  check('noah_sns_posts_snapshot', sql`length(${t.snapshotSha256}) = 64`),
  check('noah_sns_posts_approved', sql`${t.state} IN ('draft', 'cancelled') OR (${t.approvalSha256} IS NOT NULL AND ${t.approvedAt} IS NOT NULL)`),
  check('noah_sns_posts_posted', sql`${t.state} <> 'posted' OR ${t.externalId} IS NOT NULL`),
]);

// X いいね係（task 230 / S）。購読は本人の追加同意で作り、本文はジョブ処理中だけ扱う。
export const noahXLikeSubscriptions = sqliteTable('noah_x_like_subscriptions', {
  ownerId: text('owner_id').primaryKey().notNull(), xUserId: text('x_user_id').notNull(), subscriptionId: text('subscription_id').notNull(),
  consentedAt: integer('consented_at').notNull(), lastEventAt: integer('last_event_at').notNull().default(0), lastBackfillAt: integer('last_backfill_at').notNull().default(0),
  backfillDay: text('backfill_day').notNull().default(''), backfillCount: integer('backfill_count').notNull().default(0), status: text('status').notNull().default('active'),
  errorCode: text('error_code'), revision: integer('revision').notNull().default(1),
}, t => [index('noah_x_like_subscriptions_event').on(t.status, t.lastEventAt),
  check('noah_x_like_subscriptions_status', sql`${t.status} IN ('active','revoked','error')`),
  check('noah_x_like_subscriptions_backfill', sql`${t.backfillCount} BETWEEN 0 AND 3`)]);
export const noahXLikeJobs = sqliteTable('noah_x_like_jobs', {
  id: text('id').primaryKey().notNull(), ownerId: text('owner_id').notNull(), likeId: text('like_id').notNull(), postId: text('post_id').notNull(), postUrl: text('post_url').notNull().default(''),
  likedAt: integer('liked_at').notNull(), readAt: integer('read_at'), understanding: text('understanding').notNull().default(''), route: text('route').notNull().default('wish'), routeReason: text('route_reason').notNull().default(''),
  status: text('status').notNull().default('received'), resultRef: text('result_ref'), xCostMicroUsd: integer('x_cost_micro_usd').notNull().default(0), modelTokens: integer('model_tokens').notNull().default(0),
  errorCode: text('error_code'), createdAt: integer('created_at').notNull(), updatedAt: integer('updated_at').notNull(),
}, t => [uniqueIndex('noah_x_like_jobs_owner_post').on(t.ownerId, t.postId), index('noah_x_like_jobs_owner_created').on(t.ownerId, t.createdAt, t.id), index('noah_x_like_jobs_status').on(t.status, t.updatedAt, t.id),
  check('noah_x_like_jobs_route', sql`${t.route} IN ('ingest','work','wish')`),
  check('noah_x_like_jobs_status', sql`${t.status} IN ('received','read','routed','running','done','failed','skipped')`),
  check('noah_x_like_jobs_costs', sql`${t.xCostMicroUsd} >= 0 AND ${t.modelTokens} >= 0`)]);

export const noahSnsProviderQuota = sqliteTable('noah_sns_provider_quota', {
  provider: text('provider').notNull(),
  day: text('day').notNull(),
  scope: text('scope').notNull(),
  used: integer('used').notNull(),
}, t => [
  primaryKey({ columns: [t.provider, t.day, t.scope] }),
  check('noah_sns_provider_quota_provider_values', sql`${t.provider} IN ('x', 'youtube')`),
  check('noah_sns_provider_quota_day_length', sql`length(${t.day}) = 10`),
  check('noah_sns_provider_quota_used_nonnegative', sql`${t.used} >= 0`),
]);
export const noahSnsXOptOuts = sqliteTable('noah_sns_x_opt_outs', {
  ownerId: text('owner_id').notNull(),
  accountId: text('account_id').notNull(),
  actorMark: text('actor_mark').notNull(),
  stoppedAt: integer('stopped_at').notNull(),
}, t => [
  primaryKey({ columns: [t.ownerId, t.accountId, t.actorMark] }),
  check('noah_sns_x_opt_outs_mark_length', sql`length(${t.actorMark}) = 64`),
]);

// スマホ共有の受け取り箱（task 234）。DDL は drizzle/0077_noah_inbox.sql。
// 写真本体は R2、ここには本人の箱の参照と、写真から読んだ資料だけを置く。ショートカットの鍵はハッシュだけ。
export const noahInboxItems = sqliteTable('noah_inbox_items', {
  id: text('id').primaryKey().notNull(),
  ownerId: text('owner_id').notNull(),
  source: text('source').notNull(),
  url: text('url').notNull().default(''),
  title: text('title').notNull().default(''),
  note: text('note').notNull().default(''),
  host: text('host').notNull().default(''),
  imageKey: text('image_key'),
  imageType: text('image_type').notNull().default(''),
  imageText: text('image_text').notNull().default(''),
  state: text('state').notNull().default('new'),
  createdAt: integer('created_at').notNull(),
  updatedAt: integer('updated_at').notNull(),
  revision: integer('revision').notNull().default(1),
  deletePending: integer('delete_pending').notNull().default(0),
}, t => [
  index('noah_inbox_items_owner').on(t.ownerId, t.createdAt),
  check('noah_inbox_items_source', sql`${t.source} IN ('paste', 'share', 'shortcut') OR ${t.source} LIKE 'sns:%'`),
  check('noah_inbox_items_state', sql`${t.state} IN ('new', 'kept', 'done')`),
  check('noah_inbox_items_delete_pending', sql`${t.deletePending} IN (0, 1)`),
]);
export const noahInboxKeys = sqliteTable('noah_inbox_keys', {
  ownerId: text('owner_id').notNull(),
  keyHash: text('key_hash').primaryKey().notNull(),
  keyRef: text('key_ref').notNull(),
  label: text('label').notNull().default(''),
  createdAt: integer('created_at').notNull(),
  lastUsedAt: integer('last_used_at'),
  revokedAt: integer('revoked_at'),
  rateWindowStartedAt: integer('rate_window_started_at'),
  rateCount: integer('rate_count').notNull().default(0),
}, t => [
  uniqueIndex('noah_inbox_keys_owner_hash').on(t.ownerId, t.keyHash),
  uniqueIndex('noah_inbox_keys_ref').on(t.keyRef),
  index('noah_inbox_keys_owner').on(t.ownerId, t.createdAt),
]);

// アキラ決済の帳簿・名義・名義の売り場・手入れの選び方（codex/tasks/211〜217・221〜223）と、予測リーグ（task 224 の段 2）。DDL は drizzle/0072_noah_akira_market.sql。
// この file には列と主キーだけを書く。CHECK・UNIQUE の索引・直せない／消せない trigger は、DDL（と下書き docs/contracts/noah-akira-v1.sql・docs/contracts/noah-forecast-league-v1.sql）が正。
// 口座の番号・カードの番号は持たない。代金は預からない。予測リーグに賭け金・景品・換金の列は無い。
export const noahAkiraPeople = sqliteTable('noah_akira_people', {
  realm: text('realm').notNull(),
  ownerId: text('owner_id').notNull(),
  offsetOpt: integer('offset_opt').notNull().default(1),
  monthlyCapMinor: integer('monthly_cap_minor').notNull().default(0),
  payerRef: text('payer_ref'),
  methodRef: text('method_ref'),
  methodLabel: text('method_label'),
  payerTerms: text('payer_terms'),
  payerAgreedAt: integer('payer_agreed_at'),
  payoutMinMinor: integer('payout_min_minor'),
  manualPayout: integer('manual_payout').notNull().default(0),
  payoutTerms: text('payout_terms'),
  payoutAgreedAt: integer('payout_agreed_at'),
  restrictedAt: integer('restricted_at'),
  restrictedReason: text('restricted_reason'),
  createdAt: integer('created_at').notNull(),
  updatedAt: integer('updated_at').notNull(),
}, t => [
  primaryKey({ columns: [t.realm, t.ownerId] }),
]);

export const noahAkiraPartyMarks = sqliteTable('noah_akira_party_marks', {
  realm: text('realm').notNull(),
  ownerId: text('owner_id').notNull(),
  lineId: text('line_id').notNull(),
  kind: text('kind').notNull(),
  mark: text('mark').notNull(),
  active: integer('active').notNull().default(1),
  observedAt: integer('observed_at').notNull(),
}, t => [
  primaryKey({ columns: [t.realm, t.ownerId, t.lineId, t.kind, t.mark] }),
  index('noah_akira_party_marks_owner').on(t.realm, t.ownerId, t.kind, t.active),
  index('noah_akira_party_marks_line').on(t.realm, t.lineId, t.kind),
]);

export const noahAkiraLines = sqliteTable('noah_akira_lines', {
  id: text('id').primaryKey(),
  realm: text('realm').notNull(),
  ownerId: text('owner_id').notNull(),
  kind: text('kind').notNull(),
  amountMinor: integer('amount_minor').notNull(),
  currency: text('currency').notNull().default('jpy'),
  reference: text('reference').notNull(),
  label: text('label').notNull(),
  month: text('month').notNull(),
  creatorOwnerId: text('creator_owner_id'),
  agentRef: text('agent_ref'),
  titleTradeId: text('title_trade_id'),
  takeBps: integer('take_bps').notNull(),
  pspBearer: text('psp_bearer').notNull(),
  detail: text('detail').notNull().default('{}'),
  statementId: text('statement_id'),
  state: text('state').notNull().default('open'),
  createdAt: integer('created_at').notNull(),
  closedAt: integer('closed_at'),
  closeReason: text('close_reason'),
});

export const noahAkiraStatements = sqliteTable('noah_akira_statements', {
  id: text('id').primaryKey(),
  realm: text('realm').notNull(),
  ownerId: text('owner_id').notNull(),
  cause: text('cause').notNull(),
  month: text('month'),
  lineCount: integer('line_count').notNull(),
  totalMinor: integer('total_minor').notNull(),
  offsetMinor: integer('offset_minor').notNull(),
  collectMinor: integer('collect_minor').notNull(),
  state: text('state').notNull(),
  dueAt: integer('due_at').notNull(),
  attempts: integer('attempts').notNull().default(0),
  digest: text('digest').notNull(),
  createdAt: integer('created_at').notNull(),
  paidAt: integer('paid_at'),
  closedAt: integer('closed_at'),
  closeReason: text('close_reason'),
});

export const noahAkiraCollections = sqliteTable('noah_akira_collections', {
  id: text('id').primaryKey(),
  realm: text('realm').notNull(),
  statementId: text('statement_id').notNull(),
  attempt: integer('attempt').notNull(),
  rail: text('rail').notNull(),
  presence: text('presence').notNull(),
  amountMinor: integer('amount_minor').notNull(),
  state: text('state').notNull(),
  providerRef: text('provider_ref'),
  sessionRef: text('session_ref'),
  feeMinor: integer('fee_minor'),
  failure: text('failure'),
  requestedAt: integer('requested_at').notNull(),
  settledAt: integer('settled_at'),
});

export const noahAkiraEntries = sqliteTable('noah_akira_entries', {
  id: text('id').primaryKey(),
  realm: text('realm').notNull(),
  kind: text('kind').notNull(),
  reference: text('reference').notNull(),
  moveCount: integer('move_count').notNull(),
  totalMinor: integer('total_minor').notNull(),
  state: text('state').notNull(),
  plan: text('plan').notNull(),
  note: text('note').notNull().default(''),
  actor: text('actor').notNull(),
  createdAt: integer('created_at').notNull(),
  postedAt: integer('posted_at'),
});

export const noahAkiraMoves = sqliteTable('noah_akira_moves', {
  entryId: text('entry_id').notNull(),
  seq: integer('seq').notNull(),
  realm: text('realm').notNull(),
  kind: text('kind').notNull(),
  fromAccount: text('from_account').notNull(),
  toAccount: text('to_account').notNull(),
  amountMinor: integer('amount_minor').notNull(),
  lineId: text('line_id'),
  createdAt: integer('created_at').notNull(),
}, t => [
  primaryKey({ columns: [t.entryId, t.seq] }),
]);

export const noahAkiraPayouts = sqliteTable('noah_akira_payouts', {
  id: text('id').primaryKey(),
  realm: text('realm').notNull(),
  ownerId: text('owner_id').notNull(),
  month: text('month').notNull(),
  amountMinor: integer('amount_minor').notNull(),
  costShareMinor: integer('cost_share_minor').notNull(),
  netMinor: integer('net_minor').notNull(),
  rail: text('rail').notNull(),
  destinationRef: text('destination_ref'),
  state: text('state').notNull(),
  attempt: integer('attempt').notNull().default(1),
  providerRef: text('provider_ref'),
  paidBy: text('paid_by'),
  note: text('note').notNull().default(''),
  consentTerms: text('consent_terms'),
  actualFeeMinor: integer('actual_fee_minor'),
  createdAt: integer('created_at').notNull(),
  settledAt: integer('settled_at'),
});

export const noahAkiraTitles = sqliteTable('noah_akira_titles', {
  id: text('id').primaryKey(),
  realm: text('realm').notNull(),
  agentRef: text('agent_ref').notNull(),
  ownerId: text('owner_id').notNull(),
  cause: text('cause').notNull(),
  tradeId: text('trade_id'),
  effectiveAt: integer('effective_at').notNull(),
  recordedBy: text('recorded_by').notNull(),
  createdAt: integer('created_at').notNull(),
});

export const noahAkiraTrades = sqliteTable('noah_akira_trades', {
  id: text('id').primaryKey(),
  realm: text('realm').notNull(),
  agentRef: text('agent_ref').notNull(),
  sellerOwnerId: text('seller_owner_id').notNull(),
  buyerOwnerId: text('buyer_owner_id'),
  priceMinor: integer('price_minor').notNull(),
  depositMinor: integer('deposit_minor').notNull(),
  feeMinor: integer('fee_minor').notNull(),
  feePayer: text('fee_payer').notNull(),
  feeLineId: text('fee_line_id'),
  factsDigest: text('facts_digest'),
  facts: text('facts'),
  termsVersion: text('terms_version').notNull(),
  state: text('state').notNull(),
  createdAt: integer('created_at').notNull(),
  updatedAt: integer('updated_at').notNull(),
  closedAt: integer('closed_at'),
  closeReason: text('close_reason'),
  frozenFrom: text('frozen_from'),
  invitedOwnerId: text('invited_owner_id'),
  handover: text('handover'),
});

export const noahAkiraListings = sqliteTable('noah_akira_listings', {
  id: text('id').primaryKey(),
  realm: text('realm').notNull(),
  agentRef: text('agent_ref').notNull(),
  ownerId: text('owner_id').notNull(),
  mode: text('mode').notNull(),
  askMinor: integer('ask_minor'),
  depositMinor: integer('deposit_minor'),
  handover: text('handover'),
  state: text('state').notNull(),
  createdAt: integer('created_at').notNull(),
  closedAt: integer('closed_at'),
  closeReason: text('close_reason'),
});

export const noahAkiraWants = sqliteTable('noah_akira_wants', {
  id: text('id').primaryKey(),
  realm: text('realm').notNull(),
  agentRef: text('agent_ref').notNull(),
  ownerId: text('owner_id').notNull(),
  priceMinor: integer('price_minor').notNull(),
  state: text('state').notNull(),
  tradeId: text('trade_id'),
  createdAt: integer('created_at').notNull(),
  expiresAt: integer('expires_at').notNull(),
  closedAt: integer('closed_at'),
});

export const noahAkiraCare = sqliteTable('noah_akira_care', {
  realm: text('realm').notNull(),
  agentRef: text('agent_ref').notNull(),
  ownerId: text('owner_id').notNull(),
  mode: text('mode').notNull(),
  capMinor: integer('cap_minor').notNull(),
  updatedAt: integer('updated_at').notNull(),
}, t => [
  primaryKey({ columns: [t.realm, t.agentRef] }),
]);

export const noahAkiraCareLog = sqliteTable('noah_akira_care_log', {
  id: text('id').primaryKey(),
  realm: text('realm').notNull(),
  agentRef: text('agent_ref').notNull(),
  ownerId: text('owner_id').notNull(),
  kind: text('kind').notNull(),
  mode: text('mode'),
  capMinor: integer('cap_minor'),
  amountMinor: integer('amount_minor'),
  lineId: text('line_id'),
  note: text('note').notNull().default(''),
  actor: text('actor').notNull(),
  createdAt: integer('created_at').notNull(),
});

export const noahLeagueForecasts = sqliteTable('noah_league_forecasts', {
  id: text('id').primaryKey().notNull(),
  agentRef: text('agent_ref').notNull(),
  month: text('month').notNull(),
  forecaster: text('forecaster').notNull(),
  choice: text('choice').notNull(),
  p10Yen: integer('p10_yen').notNull(),
  p50Yen: integer('p50_yen').notNull(),
  p90Yen: integer('p90_yen').notNull(),
  baseP10Yen: integer('base_p10_yen').notNull(),
  baseP50Yen: integer('base_p50_yen').notNull(),
  baseP90Yen: integer('base_p90_yen').notNull(),
  counted: integer('counted').notNull(),
  createdAt: integer('created_at').notNull(),
  state: text('state').notNull().default('open'),
  actualYen: integer('actual_yen'),
  hit: integer('hit'),
  errorYen: integer('error_yen'),
  pinballYen: integer('pinball_yen'),
  basePinballYen: integer('base_pinball_yen'),
  resolvedAt: integer('resolved_at'),
});


export const noahPointMarkets = sqliteTable('noah_point_markets', {
  agentRef: text('agent_ref').notNull(),
  month: text('month').notNull(),
  opensAt: integer('opens_at').notNull(),
  closesAt: integer('closes_at').notNull(),
  resolvesAt: integer('resolves_at').notNull(),
  outcome: text('outcome'),
  resolvedAt: integer('resolved_at'),
}, (t) => [primaryKey({ columns: [t.agentRef, t.month] })]);

export const noahPointAccounts = sqliteTable('noah_point_accounts', {
  ownerScope: text('owner_scope').primaryKey().notNull(),
  lineScope: text('line_scope').notNull().unique(),
  grantMilli: integer('grant_milli').notNull(),
});

export const noahPointOrders = sqliteTable('noah_point_orders', {
  id: text('id').notNull(),
  ownerScope: text('owner_scope').notNull().references(() => noahPointAccounts.ownerScope),
  agentRef: text('agent_ref').notNull(),
  month: text('month').notNull(),
  side: text('side').notNull(),
  quantity: integer('quantity').notNull(),
  costMilli: integer('cost_milli').notNull(),
  placedAt: integer('placed_at').notNull(),
}, (t) => [
  primaryKey({ columns: [t.ownerScope, t.id] }),
  foreignKey({ columns: [t.agentRef, t.month], foreignColumns: [noahPointMarkets.agentRef, noahPointMarkets.month] }),
  index('noah_point_orders_market').on(t.agentRef, t.month, t.side),
]);

// キャラクターのたまごと、毎日のパズル（作業票 281）。DDL は drizzle/0082_noah_characters.sql。
export const noahCharacterItems = sqliteTable('noah_character_items', {
  ownerId: text('owner_id').notNull(),
  characterId: text('character_id').notNull(),
  source: text('source').notNull(),
  obtainedAt: integer('obtained_at').notNull(),
  /** しまった時刻（drizzle/0110）。空なら、しまっていない。 */
  storedAt: integer('stored_at'),
}, (t) => [primaryKey({ columns: [t.ownerId, t.characterId] })]);

export const noahCharacterWorn = sqliteTable('noah_character_worn', {
  ownerId: text('owner_id').notNull(),
  slot: text('slot').notNull(),
  characterId: text('character_id').notNull(),
  updatedAt: integer('updated_at').notNull(),
}, (t) => [primaryKey({ columns: [t.ownerId, t.slot] })]);

export const noahEggTickets = sqliteTable('noah_egg_tickets', {
  ownerId: text('owner_id').primaryKey().notNull(),
  tickets: integer('tickets').notNull(),
  updatedAt: integer('updated_at').notNull(),
});

export const noahEggPity = sqliteTable('noah_egg_pity', {
  ownerId: text('owner_id').notNull(),
  bannerId: text('banner_id').notNull(),
  misses: integer('misses').notNull(),
}, (t) => [primaryKey({ columns: [t.ownerId, t.bannerId] })]);

export const noahEggDraws = sqliteTable('noah_egg_draws', {
  id: text('id').primaryKey().notNull(),
  ownerId: text('owner_id').notNull(),
  bannerId: text('banner_id').notNull(),
  characterId: text('character_id').notNull(),
  rarity: integer('rarity').notNull(),
  duplicate: integer('duplicate').notNull(),
  paidWith: text('paid_with').notNull(),
  priceMinor: integer('price_minor').notNull(),
  missesBefore: integer('misses_before').notNull(),
  createdAt: integer('created_at').notNull(),
}, (t) => [index('noah_egg_draws_owner').on(t.ownerId, t.createdAt)]);

export const noahPuzzleProgress = sqliteTable('noah_puzzle_progress', {
  ownerId: text('owner_id').notNull(),
  periodIndex: integer('period_index').notNull(),
  characterId: text('character_id').notNull(),
  pieces: integer('pieces').notNull(),
  duplicates: integer('duplicates').notNull(),
  lastDay: text('last_day').notNull(),
  completedAt: integer('completed_at'),
}, (t) => [primaryKey({ columns: [t.ownerId, t.periodIndex] })]);

// こどもの Ark と年輪（作業票 286）。DDL は drizzle/0084_noah_ark_children.sql。
export const noahArkChildren = sqliteTable('noah_ark_children', {
  id: text('id').primaryKey().notNull(),
  parentOwnerId: text('parent_owner_id'),
  label: text('label'),
  birthMonth: text('birth_month'),
  registeredAt: integer('registered_at').notNull(),
  state: text('state').notNull(),
  removedAt: integer('removed_at'),
}, (t) => [index('noah_ark_children_parent').on(t.parentOwnerId, t.state)]);

export const noahArkRings = sqliteTable('noah_ark_rings', {
  childId: text('child_id').notNull(),
  month: text('month').notNull(),
}, (t) => [primaryKey({ columns: [t.childId, t.month] })]);

// 18 歳になった本人へ渡した記録（作業票 417 の E9。drizzle/0149_noah_ark_handovers.sql）。
export const noahArkHandovers = sqliteTable('noah_ark_handovers', {
  childId: text('child_id').primaryKey().notNull(),
  codeSha256: text('code_sha256'),
  codeUntil: integer('code_until'),
  receiverOwnerId: text('receiver_owner_id'),
  rings: integer('rings'),
  receivedAt: integer('received_at'),
}, (t) => [uniqueIndex('noah_ark_handovers_code').on(t.codeSha256).where(sql`${t.codeSha256} IS NOT NULL`),
  index('noah_ark_handovers_receiver').on(t.receiverOwnerId, t.receivedAt).where(sql`${t.receiverOwnerId} IS NOT NULL`)]);

// 期間を決めて Agent を貸した記録（作業票 417 の E5。drizzle/0152_noah_agent_rentals.sql）。お金の動きは無い。
export const noahAgentRentals = sqliteTable('noah_agent_rentals', {
  id: text('id').primaryKey().notNull(),
  toolId: text('tool_id').notNull(),
  lenderId: text('lender_id').notNull(),
  borrowerId: text('borrower_id'),
  pay: text('pay').notNull(),
  amount: integer('amount').notNull(),
  days: integer('days').notNull(),
  codeSha256: text('code_sha256'),
  codeUntil: integer('code_until'),
  createdAt: integer('created_at').notNull(),
  startedAt: integer('started_at'),
  endsAt: integer('ends_at'),
  noticeAt: integer('notice_at'),
  closedAt: integer('closed_at'),
}, (t) => [uniqueIndex('noah_agent_rentals_code').on(t.codeSha256).where(sql`${t.codeSha256} IS NOT NULL`),
  index('noah_agent_rentals_tool').on(t.toolId, t.createdAt),
  index('noah_agent_rentals_borrower').on(t.borrowerId, t.toolId, t.endsAt).where(sql`${t.borrowerId} IS NOT NULL`)]);

// Agent の通し番号の台帳（作業票 417 の E4。drizzle/0150_noah_agent_serials.sql）。足すだけ。消せない・書き換えられない trigger 付き。
export const noahAgentSerials = sqliteTable('noah_agent_serials', {
  serial: integer('serial').primaryKey().notNull(),
  toolId: text('tool_id').notNull(),
  takenAt: integer('taken_at').notNull(),
}, (t) => [uniqueIndex('noah_agent_serials_tool').on(t.toolId)]);

// 続けて任せる Agent（作業票 290。drizzle/0083_noah_standing.sql）。本人の文は *_cipher（暗号）の中にだけ置く。
export const noahStandingAgents = sqliteTable('noah_standing_agents', {
  ownerId: text('owner_id').notNull(),
  agentId: text('agent_id').notNull(),
  state: text('state').notNull(),
  reason: text('reason'),
  connectionId: text('connection_id').notNull(),
  profileDigest: text('profile_digest').notNull(),
  agentRevision: integer('agent_revision').notNull(),
  timeZone: text('time_zone').notNull(),
  dailyRuns: integer('daily_runs').notNull(),
  runningRunId: text('running_run_id'),
  runningSince: integer('running_since'),
  runDay: text('run_day').notNull().default(''),
  runCount: integer('run_count').notNull().default(0),
  failStreak: integer('fail_streak').notNull().default(0),
  lastRunAt: integer('last_run_at'),
  lastOpenedAt: integer('last_opened_at').notNull(),
  pumpedAt: integer('pumped_at').notNull().default(0),
  approvedAt: integer('approved_at').notNull(),
  createdAt: integer('created_at').notNull(),
  updatedAt: integer('updated_at').notNull(),
  revision: integer('revision').notNull().default(1),
  // drizzle/0115_noah_standing_turns.sql（W-noah-standing-1・2）
  closedOk: integer('closed_ok').notNull().default(0),
  closedCheckedAt: integer('closed_checked_at').notNull().default(0),
  polledAt: integer('polled_at').notNull().default(0),
  // drizzle/0116_noah_standing_digest.sql（W-noah-standing-9）
  digest: text('digest').notNull().default('day'),
  pauseWhenUnseen: integer('pause_when_unseen').notNull().default(0),
  // 「稼ぐ」の印（drizzle/0142_noah_standing_purpose.sql。W-eve-earn-phrase-3）。空か 'earn'。今ある行は空のまま。
  purpose: text('purpose'),
}, t => [
  primaryKey({ columns: [t.ownerId, t.agentId] }),
  index('noah_standing_agents_running').on(t.runningRunId).where(sql`${t.runningRunId} IS NOT NULL`),
  index('noah_standing_agents_state').on(t.state, t.updatedAt),
  index('noah_standing_agents_closed').on(t.closedOk, t.state, t.closedCheckedAt),
  check('noah_standing_agents_closed_ok', sql`${t.closedOk} IN (0, 1)`),
  check('noah_standing_agents_digest', sql`${t.digest} IN ('day', 'month')`),
  check('noah_standing_agents_pause_when_unseen', sql`${t.pauseWhenUnseen} IN (0, 1)`),
  check('noah_standing_agents_state_values', sql`${t.state} IN ('on', 'paused', 'attention')`),
  check('noah_standing_agents_daily_runs', sql`${t.dailyRuns} BETWEEN 1 AND 12`),
  check('noah_standing_agents_running_pair', sql`(${t.runningRunId} IS NULL) = (${t.runningSince} IS NULL)`),
  // 「稼ぐ」の印の Agent は、本人 1 人に 1 つ（R-eve-goal-agent-07）。
  uniqueIndex('noah_standing_agents_earn').on(t.ownerId).where(sql`${t.purpose} = 'earn'`),
  check('noah_standing_agents_purpose', sql`${t.purpose} IS NULL OR ${t.purpose} = 'earn'`),
]);
export const noahStandingEvents = sqliteTable('noah_standing_events', {
  id: text('id').primaryKey().notNull(),
  ownerId: text('owner_id').notNull(),
  agentId: text('agent_id').notNull(),
  source: text('source').notNull(),
  eventKey: text('event_key').notNull(),
  payloadCipher: text('payload_cipher'),
  status: text('status').notNull(),
  reason: text('reason'),
  runId: text('run_id'),
  attempts: integer('attempts').notNull().default(0),
  notBefore: integer('not_before').notNull().default(0),
  createdAt: integer('created_at').notNull(),
  claimedAt: integer('claimed_at'),
  finishedAt: integer('finished_at'),
}, t => [
  uniqueIndex('noah_standing_events_key').on(t.ownerId, t.agentId, t.eventKey),
  index('noah_standing_events_due').on(t.status, t.notBefore, t.createdAt),
  index('noah_standing_events_run').on(t.runId),
  check('noah_standing_events_source_values', sql`${t.source} IN ('schedule', 'follow_up', 'owner_reply', 'owner_message', 'work_returned', 'sns', 'x_like', 'share')`),
  check('noah_standing_events_status_values', sql`${t.status} IN ('pending', 'claimed', 'done', 'skipped', 'failed', 'unknown')`),
  check('noah_standing_events_payload', sql`${t.status} IN ('pending', 'claimed') OR ${t.payloadCipher} IS NULL`),
  check('noah_standing_events_claimed_run', sql`${t.status} <> 'claimed' OR ${t.runId} IS NOT NULL`),
]);
export const noahStandingTimers = sqliteTable('noah_standing_timers', {
  id: text('id').primaryKey().notNull(),
  ownerId: text('owner_id').notNull(),
  agentId: text('agent_id').notNull(),
  kind: text('kind').notNull(),
  setBy: text('set_by').notNull(),
  dueAt: integer('due_at').notNull(),
  everyMs: integer('every_ms').notNull(),
  untilAt: integer('until_at'),
  note: text('note').notNull().default(''),
  requestCipher: text('request_cipher'),
  state: text('state').notNull(),
  firedCount: integer('fired_count').notNull().default(0),
  createdRunId: text('created_run_id'),
  createdAt: integer('created_at').notNull(),
  updatedAt: integer('updated_at').notNull(),
  revision: integer('revision').notNull().default(1),
}, t => [
  index('noah_standing_timers_due').on(t.state, t.dueAt),
  index('noah_standing_timers_agent').on(t.ownerId, t.agentId, t.state),
  uniqueIndex('noah_standing_timers_run').on(t.createdRunId).where(sql`${t.createdRunId} IS NOT NULL`),
  uniqueIndex('noah_standing_timers_owner_schedule').on(t.ownerId, t.agentId).where(sql`${t.kind} = 'schedule' AND ${t.setBy} = 'owner' AND ${t.state} <> 'done'`),
  check('noah_standing_timers_kind_values', sql`${t.kind} IN ('schedule', 'follow_up')`),
  check('noah_standing_timers_every_values', sql`${t.everyMs} IN (0, 3600000, 86400000, 604800000)`),
  check('noah_standing_timers_state_values', sql`${t.state} IN ('active', 'paused', 'done')`),
  check('noah_standing_timers_follow_up_once', sql`${t.kind} <> 'follow_up' OR ${t.everyMs} = 0`),
  check('noah_standing_timers_agent_follow_up', sql`${t.setBy} <> 'agent' OR (${t.kind} = 'follow_up' AND ${t.createdRunId} IS NOT NULL)`),
]);
export const noahStandingMemory = sqliteTable('noah_standing_memory', {
  ownerId: text('owner_id').notNull(),
  agentId: text('agent_id').notNull(),
  path: text('path').notNull(),
  bodyCipher: text('body_cipher').notNull(),
  bytes: integer('bytes').notNull(),
  writtenBy: text('written_by').notNull(),
  confirmed: integer('confirmed').notNull().default(1),
  runId: text('run_id'),
  updatedAt: integer('updated_at').notNull(),
  revision: integer('revision').notNull().default(1),
}, t => [
  primaryKey({ columns: [t.ownerId, t.agentId, t.path] }),
  check('noah_standing_memory_written_by_values', sql`${t.writtenBy} IN ('owner', 'agent', 'system')`),
  check('noah_standing_memory_bytes', sql`${t.bytes} BETWEEN 0 AND 8192`),
]);
export const noahStandingMessages = sqliteTable('noah_standing_messages', {
  id: text('id').primaryKey().notNull(),
  ownerId: text('owner_id').notNull(),
  agentId: text('agent_id').notNull(),
  runId: text('run_id'),
  dedupeKey: text('dedupe_key').notNull(),
  kind: text('kind').notNull(),
  code: text('code'),
  contentCipher: text('content_cipher'),
  bodySha256: text('body_sha256'),
  answerCipher: text('answer_cipher'),
  usedRunId: text('used_run_id'),
  askExpiresAt: integer('ask_expires_at'),
  state: text('state').notNull(),
  push: text('push').notNull(),
  pushAfter: integer('push_after').notNull().default(0),
  createdAt: integer('created_at').notNull(),
  readAt: integer('read_at'),
  answeredAt: integer('answered_at'),
  revision: integer('revision').notNull().default(1),
  follows: text('follows'),
}, t => [
  uniqueIndex('noah_standing_messages_key').on(t.ownerId, t.agentId, t.dedupeKey),
  index('noah_standing_messages_owner').on(t.ownerId, t.createdAt),
  index('noah_standing_messages_push').on(t.push, t.pushAfter),
  check('noah_standing_messages_kind_values', sql`${t.kind} IN ('report', 'ask', 'notice')`),
  check('noah_standing_messages_state_values', sql`${t.state} IN ('new', 'read', 'answered', 'expired', 'dropped')`),
  check('noah_standing_messages_push_values', sql`${t.push} IN ('none', 'pending', 'sent', 'skipped')`),
  check('noah_standing_messages_notice_code', sql`${t.kind} <> 'notice' OR ${t.code} IS NOT NULL`),
  check('noah_standing_messages_content', sql`${t.kind} = 'notice' OR ${t.contentCipher} IS NOT NULL`),
]);

// 親と子を結ぶ表（作業票 290。祖先の作者を引く）。DDL は drizzle/0085_noah_agent_parents.sql。読み書きは lib/noah-lineage-creators.ts。
export const noahAgentParents = sqliteTable('noah_agent_parents', {
  familyKey: text('family_key').notNull(),
  parentFamilyKey: text('parent_family_key').notNull(),
  weightNum: integer('weight_num').notNull(),
  weightDen: integer('weight_den').notNull(),
  parentOwnerId: text('parent_owner_id'),
  createdAt: integer('created_at').notNull(),
}, (t) => [
  primaryKey({ columns: [t.familyKey, t.parentFamilyKey] }),
  index('noah_agent_parents_parent').on(t.parentFamilyKey),
]);

// 応援（作業票 284）。DDL は drizzle/0086_noah_supports.sql。お金の行は noah_akira_lines。
export const noahSupports = sqliteTable('noah_supports', {
  id: text('id').primaryKey().notNull(),
  ownerId: text('owner_id').notNull(),
  familyKey: text('family_key').notNull(),
  creatorOwnerId: text('creator_owner_id').notNull(),
  amountMinor: integer('amount_minor').notNull(),
  lineId: text('line_id').notNull().unique(),
  state: text('state').notNull(),
  thanksNeurons: integer('thanks_neurons').notNull(),
  thanksGiven: integer('thanks_given').notNull().default(0),
  thanksAt: integer('thanks_at'),
  createdAt: integer('created_at').notNull(),
  settledAt: integer('settled_at'),
}, (t) => [
  index('noah_supports_family').on(t.familyKey, t.state),
  index('noah_supports_owner').on(t.ownerId, t.createdAt),
]);

// 予測の賞（作業票 287）。DDL は drizzle/0087_noah_forecast_prizes.sql。
export const noahForecastPrizes = sqliteTable('noah_forecast_prizes', {
  month: text('month').notNull(),
  ownerScope: text('owner_scope').notNull(),
  rank: integer('rank').notNull(),
  gainMilli: integer('gain_milli').notNull(),
  neurons: integer('neurons').notNull(),
  eggTickets: integer('egg_tickets').notNull(),
  valueMinor: integer('value_minor').notNull(),
  createdAt: integer('created_at').notNull(),
  grantedAt: integer('granted_at'),
}, (t) => [primaryKey({ columns: [t.month, t.ownerScope] }), uniqueIndex('noah_forecast_prizes_month_rank').on(t.month, t.rank)]);

export const noahEggTicketGrants = sqliteTable('noah_egg_ticket_grants', {
  ownerId: text('owner_id').notNull(),
  ref: text('ref').notNull(),
  tickets: integer('tickets').notNull(),
  nonce: text('nonce').notNull(),
  grantedAt: integer('granted_at').notNull(),
}, (t) => [primaryKey({ columns: [t.ownerId, t.ref] })]);

// Cabin（数に限りのある席。ニューロンで売り買い。現金に替えない。作業票 285）。DDL は drizzle/0088_noah_cabins.sql。
export const noahCabinSeries = sqliteTable('noah_cabin_series', {
  familyKey: text('family_key').primaryKey().notNull(),
  creatorOwnerId: text('creator_owner_id').notNull(),
  supply: integer('supply').notNull(),
  priceNeurons: integer('price_neurons').notNull(),
  perks: text('perks').notNull(),
  state: text('state').notNull(),
  createdAt: integer('created_at').notNull(),
});

export const noahCabins = sqliteTable('noah_cabins', {
  id: text('id').primaryKey().notNull(),
  familyKey: text('family_key').notNull(),
  serial: integer('serial').notNull(),
  ownerId: text('owner_id'),
  acquiredAt: integer('acquired_at'),
}, (t) => [
  uniqueIndex('noah_cabins_family_serial').on(t.familyKey, t.serial),
  uniqueIndex('noah_cabins_family_owner').on(t.familyKey, t.ownerId),
  index('noah_cabins_owner').on(t.ownerId),
]);

export const noahCabinListings = sqliteTable('noah_cabin_listings', {
  cabinId: text('cabin_id').primaryKey().notNull(),
  sellerOwnerId: text('seller_owner_id').notNull(),
  priceNeurons: integer('price_neurons').notNull(),
  listedAt: integer('listed_at').notNull(),
});

export const noahCabinTrades = sqliteTable('noah_cabin_trades', {
  id: text('id').primaryKey().notNull(),
  cabinId: text('cabin_id').notNull(),
  familyKey: text('family_key').notNull(),
  sellerOwnerId: text('seller_owner_id').notNull(),
  buyerOwnerId: text('buyer_owner_id').notNull(),
  priceNeurons: integer('price_neurons').notNull(),
  creatorNeurons: integer('creator_neurons').notNull(),
  lineageNeurons: integer('lineage_neurons').notNull(),
  firstSale: integer('first_sale').notNull(),
  createdAt: integer('created_at').notNull(),
}, (t) => [index('noah_cabin_trades_family').on(t.familyKey, t.createdAt)]);

// 任せ方（種類ごとに、たずねる・知らせる・任せる。作業票 298）。DDL は drizzle/0090_noah_trust.sql。値そのものは入れない。
export const noahTrustSettings = sqliteTable('noah_trust_settings', {
  ownerId: text('owner_id').notNull(),
  category: text('category').notNull(),
  level: text('level').notNull(),
  capMinor: integer('cap_minor'),
  revision: integer('revision').notNull().default(1),
  updatedAt: integer('updated_at').notNull(),
  quiet: integer('quiet').notNull().default(0),
}, (t) => [primaryKey({ columns: [t.ownerId, t.category] })]);

export const noahTrustRequests = sqliteTable('noah_trust_requests', {
  id: text('id').primaryKey().notNull(),
  ownerId: text('owner_id').notNull(),
  category: text('category').notNull(),
  kind: text('kind').notNull(),
  state: text('state').notNull(),
  source: text('source').notNull(),
  sourceRef: text('source_ref').notNull(),
  actionKey: text('action_key').notNull(),
  target: text('target').notNull(),
  items: text('items').notNull().default('[]'),
  amountMinor: integer('amount_minor'),
  currency: text('currency'),
  decidedVia: text('decided_via'),
  createdAt: integer('created_at').notNull(),
  expiresAt: integer('expires_at').notNull(),
  decidedAt: integer('decided_at'),
  usedAt: integer('used_at'),
  revision: integer('revision').notNull().default(1),
  quiet: integer('quiet').notNull().default(0),
  digest: integer('digest').notNull().default(0),
  notifiedAt: integer('notified_at'),
}, (t) => [
  uniqueIndex('noah_trust_requests_owner_action').on(t.ownerId, t.actionKey),
  index('noah_trust_requests_owner_state').on(t.ownerId, t.state, t.createdAt),
  index('noah_trust_requests_owner_created').on(t.ownerId, t.createdAt),
  index('noah_trust_requests_kind_created').on(t.kind, t.createdAt),
  index('noah_trust_requests_unrung').on(t.createdAt).where(sql`notified_at IS NULL AND quiet = 0 AND digest = 0`),
]);

// 1 日のまとめを送り終えた本人と日。DDL は drizzle/0103_noah_trust_notify.sql。
export const noahTrustDigests = sqliteTable('noah_trust_digests', {
  ownerId: text('owner_id').notNull(),
  day: text('day').notNull(),
  moreCount: integer('more_count').notNull(),
  sentAt: integer('sent_at').notNull(),
}, (t) => [primaryKey({ columns: [t.ownerId, t.day] })]);

// Eye（共通の管理者画面）の段 2。押して変えた物を本番へ出す（作業票 304）。DDL は drizzle/0093_noah_eye.sql。行は消さず、state を変えるだけ。鍵そのものは入れない。
export const noahEyeKeys = sqliteTable('noah_eye_keys', {
  id: text('id').primaryKey().notNull(),
  keyHash: text('key_hash').notNull().unique(),
  label: text('label').notNull(),
  audience: text('audience').notNull(),
  mode: text('mode').notNull(),
  createdBy: text('created_by').notNull(),
  createdAt: integer('created_at').notNull(),
  expiresAt: integer('expires_at').notNull(),
  revokedAt: integer('revoked_at'),
  revokedBy: text('revoked_by'),
  lastUsedAt: integer('last_used_at'),
});
export const noahEyeOps = sqliteTable('noah_eye_ops', {
  id: text('id').primaryKey().notNull(),
  clientId: text('client_id').notNull(),
  page: text('page').notNull(),
  partKey: text('part_key').notNull(),
  type: text('type').notNull(),
  kind: text('kind').notNull(),
  name: text('name').notNull(),
  src: text('src').notNull(),
  value: text('value'),
  beforeValue: text('before_value'),
  state: text('state').notNull(),
  author: text('author').notNull(),
  authorId: text('author_id'),
  keyId: text('key_id').references(() => noahEyeKeys.id),
  createdAt: integer('created_at').notNull(),
  decidedAt: integer('decided_at'),
  decidedBy: text('decided_by'),
}, (t) => [
  index('noah_eye_ops_page_state').on(t.page, t.state, t.createdAt),
  index('noah_eye_ops_key_created').on(t.keyId, t.createdAt),
  index('noah_eye_ops_state_created').on(t.state, t.createdAt),
]);
// Eye で変えたカードのアイコン（W-noah-eye-5）。noah_eye_ops の type は 7 つに限っているので、足した表に入れる。DDL は drizzle/0105_noah_eye_icons.sql。
export const noahEyeIcons = sqliteTable('noah_eye_icons', {
  id: text('id').primaryKey().notNull(),
  clientId: text('client_id').notNull(),
  page: text('page').notNull(),
  partKey: text('part_key').notNull(),
  kind: text('kind').notNull(),
  name: text('name').notNull(),
  src: text('src').notNull(),
  value: text('value').notNull(),
  beforeValue: text('before_value'),
  state: text('state').notNull(),
  author: text('author').notNull(),
  authorId: text('author_id'),
  keyId: text('key_id').references(() => noahEyeKeys.id),
  createdAt: integer('created_at').notNull(),
  decidedAt: integer('decided_at'),
  decidedBy: text('decided_by'),
}, (t) => [
  uniqueIndex('noah_eye_icons_owner_client').on(t.authorId, t.clientId).where(sql`${t.author} = 'owner'`),
  uniqueIndex('noah_eye_icons_key_client').on(t.keyId, t.clientId).where(sql`${t.author} = 'key'`),
  index('noah_eye_icons_key_created').on(t.keyId, t.createdAt),
  index('noah_eye_icons_state_created').on(t.state, t.createdAt),
]);

// Agent の「手」（委任状・手の記録・ブレーキ・手を持つ実行。作業票 293）。DDL は drizzle/0094_noah_hands.sql（消せない・書き換えられない守りは trigger）。
export const noahMandates = sqliteTable('noah_mandates', {
  id: text('id').primaryKey().notNull(),
  ownerId: text('owner_id').notNull(),
  agentId: text('agent_id').notNull(),
  designDigest: text('design_digest').notNull(),
  hands: text('hands').notNull(),
  level: text('level').notNull(),
  destinations: text('destinations').notNull(),
  future: text('future').notNull(),
  sendsPerDay: integer('sends_per_day').notNull(),
  signupsPerMonth: integer('signups_per_month').notNull(),
  mode: text('mode').notNull(),
  acks: text('acks').notNull().default('[]'),
  textVersion: text('text_version').notNull(),
  agreedAt: integer('agreed_at').notNull(),
  expiresAt: integer('expires_at').notNull(),
  revokedAt: integer('revoked_at'),
}, (t) => [
  uniqueIndex('noah_mandates_live').on(t.ownerId, t.agentId).where(sql`${t.revokedAt} IS NULL`),
  index('noah_mandates_owner').on(t.ownerId, t.agentId, t.agreedAt),
  index('noah_mandates_due').on(t.expiresAt).where(sql`${t.revokedAt} IS NULL`),
  check('noah_mandates_level', sql`${t.level} IN ('none', 'contact', 'payout', 'document')`),
  check('noah_mandates_mode', sql`${t.mode} IN ('auto', 'confirm')`),
  check('noah_mandates_future', sql`${t.future} IN ('ask', 'auto')`),
]);

export const noahHandCalls = sqliteTable('noah_hand_calls', {
  id: text('id').primaryKey().notNull(),
  ownerId: text('owner_id').notNull(),
  agentId: text('agent_id').notNull(),
  runId: text('run_id').notNull(),
  seq: integer('seq').notNull(),
  hand: text('hand').notNull(),
  destination: text('destination').notNull(),
  targetKey: text('target_key'),
  argsDigest: text('args_digest').notNull(),
  mandateId: text('mandate_id'),
  decision: text('decision').notNull(),
  reason: text('reason'),
  state: text('state').notNull(),
  createdAt: integer('created_at').notNull(),
  settledAt: integer('settled_at'),
}, (t) => [
  uniqueIndex('noah_hand_calls_run_seq').on(t.runId, t.seq),
  uniqueIndex('noah_hand_calls_target').on(t.ownerId, t.hand, t.destination, t.targetKey).where(sql`${t.targetKey} IS NOT NULL AND ${t.state} <> 'skipped'`),
  index('noah_hand_calls_owner').on(t.ownerId, t.createdAt),
  index('noah_hand_calls_claimed').on(t.state, t.ownerId).where(sql`${t.state} = 'claimed'`),
  check('noah_hand_calls_decision', sql`${t.decision} IN ('run', 'skip', 'ask')`),
  check('noah_hand_calls_state', sql`${t.state} IN ('claimed', 'sent', 'failed', 'unknown', 'skipped')`),
]);

export const noahHandBrakes = sqliteTable('noah_hand_brakes', {
  id: text('id').primaryKey().notNull(),
  scope: text('scope').notNull(),
  reason: text('reason').notNull(),
  setBy: text('set_by').notNull(),
  setAt: integer('set_at').notNull(),
  clearedAt: integer('cleared_at'),
}, (t) => [
  uniqueIndex('noah_hand_brakes_active').on(t.scope).where(sql`${t.clearedAt} IS NULL`),
  check('noah_hand_brakes_set_by', sql`${t.setBy} IN ('operator', 'auto')`),
]);

export const noahHandRuns = sqliteTable('noah_hand_runs', {
  runId: text('run_id').primaryKey().notNull(),
  ownerId: text('owner_id').notNull(),
  agentId: text('agent_id').notNull(),
  mandateId: text('mandate_id').notNull(),
  designDigest: text('design_digest').notNull(),
  createdAt: integer('created_at').notNull(),
});

// 読んだ募集（作業票 293 の直し 1.7）。応募の手は、ここに「出してよい」で在る募集にだけ出る。依頼者の名前と本文は置かない。
export const noahHandPostings = sqliteTable('noah_hand_postings', {
  ownerId: text('owner_id').notNull(),
  agentId: text('agent_id').notNull(),
  source: text('source').notNull(),
  posting: text('posting').notNull(),
  decision: text('decision').notNull(),
  floorYen: integer('floor_yen'),
  readAt: integer('read_at').notNull(),
}, (t) => [
  primaryKey({ columns: [t.ownerId, t.agentId, t.source, t.posting] }),
  check('noah_hand_postings_decision', sql`${t.decision} IN ('propose', 'skip')`),
]);

// Dove の応募を本人のパソコンへ 1 回だけ渡す箱と端末（作業票 350）。DDL は drizzle/0095_noah_hand_dispatches.sql。
export const noahHandDevices = sqliteTable('noah_hand_devices', {
  id: text('id').primaryKey().notNull(),
  ownerId: text('owner_id').notNull(),
  name: text('name').notNull(),
  keySha256: text('key_sha256').notNull(),
  createdAt: integer('created_at').notNull(),
  lastSeenAt: integer('last_seen_at'),
  revokedAt: integer('revoked_at'),
}, (t) => [
  uniqueIndex('noah_hand_devices_key').on(t.keySha256),
  uniqueIndex('noah_hand_devices_live').on(t.ownerId).where(sql`${t.revokedAt} IS NULL`),
]);

export const noahHandDispatches = sqliteTable('noah_hand_dispatches', {
  callId: text('call_id').primaryKey().notNull(),
  ownerId: text('owner_id').notNull(),
  agentId: text('agent_id').notNull(),
  runId: text('run_id').notNull(),
  seq: integer('seq').notNull(),
  hand: text('hand').notNull(),
  payloadCipher: text('payload_cipher'),
  payloadSha256: text('payload_sha256').notNull(),
  state: text('state').notNull(),
  deviceId: text('device_id'),
  createdAt: integer('created_at').notNull(),
  expiresAt: integer('expires_at').notNull(),
  takenAt: integer('taken_at'),
  leaseUntil: integer('lease_until'),
  finishedAt: integer('finished_at'),
}, (t) => [
  index('noah_hand_dispatches_owner').on(t.ownerId, t.state, t.createdAt),
  index('noah_hand_dispatches_due').on(t.state, t.expiresAt),
  check('noah_hand_dispatches_state', sql`${t.state} IN ('waiting', 'taken', 'done', 'expired')`),
]);

// 応募の採点の途中の仕事と、送った応募の台帳（作業票 361）。中身は暗号だけ。台帳に応募文と募集の文は無い。DDL は drizzle/0121_noah_proposal_scoring.sql。
export const noahProposalScorings = sqliteTable('noah_proposal_scorings', {
  callId: text('call_id').primaryKey().notNull(),
  ownerId: text('owner_id').notNull(),
  agentId: text('agent_id').notNull(),
  runId: text('run_id').notNull(),
  seq: integer('seq').notNull(),
  source: text('source').notNull(),
  posting: text('posting').notNull(),
  state: text('state').notNull(),
  payloadCipher: text('payload_cipher'),
  leaseUntil: integer('lease_until'),
  createdAt: integer('created_at').notNull(),
  updatedAt: integer('updated_at').notNull(),
  finishedAt: integer('finished_at'),
}, (t) => [
  index('noah_proposal_scorings_due').on(t.state, t.createdAt),
  index('noah_proposal_scorings_owner').on(t.ownerId, t.agentId, t.state),
  check('noah_proposal_scorings_state', sql`${t.state} IN ('drafting', 'judging', 'choosing', 'done', 'failed')`),
]);

export const noahProposalLedger = sqliteTable('noah_proposal_ledger', {
  ownerId: text('owner_id').notNull(),
  agentId: text('agent_id').notNull(),
  runId: text('run_id').notNull(),
  date: text('date').notNull(),
  venue: text('venue').notNull(),
  postingRef: text('posting_ref').notNull(),
  category: text('category').notNull(),
  rubricVersion: integer('rubric_version').notNull(),
  candidateId: text('candidate_id').notNull(),
  approach: text('approach').notNull(),
  author: text('author').notNull(),
  meanWeighted: real('mean_weighted').notNull(),
  criteria: text('criteria').notNull(),
  baselineMeanWeighted: real('baseline_mean_weighted'),
  uplift: real('uplift'),
  agreement: real('agreement'),
  judges: text('judges').notNull(),
  split: integer('split').notNull(),
  chosenBy: text('chosen_by').notNull(),
  sentAt: text('sent_at'),
  outcome: text('outcome').notNull(),
  outcomeAt: text('outcome_at'),
  incomeMinor: integer('income_minor'),
  currency: text('currency'),
}, (t) => [
  primaryKey({ columns: [t.ownerId, t.runId] }),
  index('noah_proposal_ledger_sent').on(t.outcome, t.sentAt),
]);

// 応募の鍵（本人・売り場・募集の番号は 1 行だけ。同じ募集に 2 回応募しない）と、委任状の範囲（仕事の種類・1 件の金額の上限・延ばした時のつながり）と、
// 期限の知らせを送った印。DDL は drizzle/0140_noah_hand_applications.sql。数字（上限）は lib/noah-hand-caps.ts の表（候補）。
export const noahHandApplications = sqliteTable('noah_hand_applications', {
  ownerId: text('owner_id').notNull(),
  venue: text('venue').notNull(),
  posting: text('posting').notNull(),
  callId: text('call_id').notNull(),
  takenAt: integer('taken_at').notNull(),
}, (t) => [
  primaryKey({ columns: [t.ownerId, t.venue, t.posting] }),
  index('noah_hand_applications_posting').on(t.venue, t.posting),
  index('noah_hand_applications_venue').on(t.ownerId, t.venue, t.takenAt),
  uniqueIndex('noah_hand_applications_call').on(t.callId),
]);

export const noahHandMandateScopes = sqliteTable('noah_hand_mandate_scopes', {
  mandateId: text('mandate_id').primaryKey().notNull(),
  rootId: text('root_id').notNull(),
  term: integer('term').notNull(),
  months: integer('months').notNull(),
  workKinds: text('work_kinds').notNull(),
  priceCapYen: integer('price_cap_yen').notNull(),
  createdAt: integer('created_at').notNull(),
}, (t) => [
  uniqueIndex('noah_hand_mandate_scopes_term').on(t.rootId, t.term),
  check('noah_hand_mandate_scopes_first', sql`(${t.term} = 1) = (${t.rootId} = ${t.mandateId})`),
]);

export const noahHandMandateNotices = sqliteTable('noah_hand_mandate_notices', {
  mandateId: text('mandate_id').notNull(),
  kind: text('kind').notNull(),
  sentAt: integer('sent_at').notNull(),
}, (t) => [
  primaryKey({ columns: [t.mandateId, t.kind] }),
]);

// 本人確認の書類の「投函口の箱」（作業票 292）。封をした中身は R2。表は、種類・国・期限・大きさだけ。DDL は drizzle/0096_noah_identity_seals.sql。
export const noahIdentitySeals = sqliteTable('noah_identity_seals', {
  id: text('id').primaryKey().notNull(),
  ownerId: text('owner_id').notNull(),
  kid: text('kid').notNull(),
  kind: text('kind').notNull(),
  country: text('country').notNull(),
  bytes: integer('bytes').notNull(),
  expiresOn: text('expires_on').notNull(),
  createdAt: integer('created_at').notNull(),
  deletedAt: integer('deleted_at'),
}, (t) => [index('noah_identity_seals_owner').on(t.ownerId, t.deletedAt)]);

// 渡した記録（足すだけ。値は入れない。state は started からだけ変えられる）。
export const noahIdentityHandovers = sqliteTable('noah_identity_handovers', {
  id: text('id').primaryKey().notNull(),
  ownerId: text('owner_id').notNull(),
  sealId: text('seal_id'),
  destination: text('destination').notNull(),
  destinationRevision: integer('destination_revision').notNull(),
  level: text('level').notNull(),
  fields: text('fields').notNull(),
  mandateId: text('mandate_id'),
  state: text('state').notNull(),
  createdAt: integer('created_at').notNull(),
  settledAt: integer('settled_at'),
}, (t) => [
  index('noah_identity_handovers_owner').on(t.ownerId, t.createdAt),
  index('noah_identity_handovers_seal').on(t.ownerId, t.destination, t.sealId),
]);

// 登録エージェントの続き（期限の知らせの印・本人の署名の許可）。値は入れない。DDL は drizzle/0120_noah_registration_agent.sql。
export const noahIdentitySealNotices = sqliteTable('noah_identity_seal_notices', {
  sealId: text('seal_id').primaryKey().notNull(),
  ownerId: text('owner_id').notNull(),
  expiresOn: text('expires_on').notNull(),
  notifiedAt: integer('notified_at').notNull(),
});
export const noahIdentityPermits = sqliteTable('noah_identity_permits', {
  nonce: text('nonce').primaryKey().notNull(),
  ownerId: text('owner_id').notNull(),
  sealId: text('seal_id').notNull(),
  destination: text('destination').notNull(),
  destinationRevision: integer('destination_revision').notNull(),
  signature: text('signature').notNull(),
  expiresAt: integer('expires_at').notNull(),
  createdAt: integer('created_at').notNull(),
  usedJob: text('used_job'),
  usedAt: integer('used_at'),
}, (t) => [index('noah_identity_permits_owner').on(t.ownerId, t.sealId, t.destination, t.expiresAt)]);

// Eve の精度の記録（作業票 295）。中身は入れない。DDL は drizzle/0097_eve_build_events.sql。
export const eveBuildEvents = sqliteTable('eve_build_events', {
  id: text('id').primaryKey().notNull(),
  ownerDigest: text('owner_digest').notNull(),
  designId: text('design_id').notNull(),
  kind: text('kind').notNull(),
  model: text('model'),
  reason: text('reason'),
  hands: integer('hands').notNull().default(0),
  note: text('note'),
  at: integer('at').notNull(),
}, (t) => [
  uniqueIndex('eve_build_events_once').on(t.designId, t.kind).where(sql`${t.kind} IN ('started','built','first_result')`),
  index('eve_build_events_at').on(t.at),
  index('eve_build_events_design').on(t.designId, t.kind, t.at),
]);

// Eve が作り終えた Agent の成績（W-company-role-4）。中身と人の番号は入れない。DDL は drizzle/0109_eve_build_results.sql。
export const eveBuildResults = sqliteTable('eve_build_results', {
  buildId: text('build_id').primaryKey().notNull(),
  agentRef: text('agent_ref').notNull(),
  stepRef: text('step_ref'),
  modelRef: text('model_ref').notNull(),
  place: text('place').notNull(),
  passed: integer('passed').notNull(),
  costMilliYen: integer('cost_milli_yen'),
  durationMs: integer('duration_ms'),
  recordedAt: integer('recorded_at').notNull(),
}, t => [
  index('eve_build_results_agent').on(t.agentRef, t.recordedAt),
  index('eve_build_results_month').on(t.recordedAt, t.stepRef, t.modelRef),
  check('eve_build_results_id', sql`length(${t.buildId}) = 36`),
  check('eve_build_results_agent_ref', sql`length(${t.agentRef}) BETWEEN 3 AND 300`),
  check('eve_build_results_step', sql`${t.stepRef} IS NULL OR length(${t.stepRef}) BETWEEN 1 AND 64`),
  check('eve_build_results_model', sql`length(${t.modelRef}) BETWEEN 1 AND 200`),
  check('eve_build_results_place', sql`${t.place} IN ('cloud', 'device')`),
  check('eve_build_results_passed', sql`${t.passed} IN (0, 1)`),
  check('eve_build_results_cost', sql`${t.costMilliYen} IS NULL OR ${t.costMilliYen} BETWEEN 0 AND 1000000000000`),
  check('eve_build_results_duration', sql`${t.durationMs} IS NULL OR ${t.durationMs} >= 0`),
]);

// 寄港日の控え（W-noah-port-day-1）。知らせた月の日だけを残す。DDL は drizzle/0101_noah_port_days.sql。
export const noahPortDays = sqliteTable('noah_port_days', {
  month: text('month').primaryKey().notNull(),
  day: integer('day').notNull(),
  announcedAt: integer('announced_at').notNull(),
});

// 分身の保存形式（作業票 328）。
export const noahBunshinOwners = sqliteTable('noah_bunshin_owners', {
  ownerId: text('owner_id').primaryKey().notNull(),
  state: text('state').notNull(),
  restReason: text('rest_reason'),
  answerDecided: integer('answer_decided').notNull().default(0),
  answerProvisional: integer('answer_provisional').notNull().default(0),
  revokeWindowMs: integer('revoke_window_ms').notNull().default(86400000),
  minRate: integer('min_rate').notNull().default(90),
  defaultAudience: text('default_audience').notNull().default('[]'),
  consentVersion: text('consent_version').notNull(),
  consentedAt: integer('consented_at').notNull(),
  lastSeenAt: integer('last_seen_at').notNull(),
  createdAt: integer('created_at').notNull(),
  updatedAt: integer('updated_at').notNull(),
  revision: integer('revision').notNull().default(1),
}, (t) => [
  index('noah_bunshin_owners_state').on(t.state, t.lastSeenAt),
  check('noah_bunshin_owners_rule_1', sql`length(owner_id) BETWEEN 1 AND 200`),
  check('noah_bunshin_owners_rule_2', sql`state IN ('on', 'resting', 'frozen')`),
  check('noah_bunshin_owners_rule_3', sql`rest_reason IS NULL OR rest_reason IN ('owner', 'idle', 'panic')`),
  check('noah_bunshin_owners_rule_4', sql`answer_decided IN (0, 1)`),
  check('noah_bunshin_owners_rule_5', sql`answer_provisional IN (0, 1)`),
  check('noah_bunshin_owners_rule_6', sql`revoke_window_ms BETWEEN 3600000 AND 259200000`),
  check('noah_bunshin_owners_rule_7', sql`min_rate BETWEEN 80 AND 100`),
  check('noah_bunshin_owners_rule_8', sql`json_valid(default_audience) AND json_type(default_audience) = 'array'`),
  check('noah_bunshin_owners_rule_9', sql`length(consent_version) BETWEEN 1 AND 40`),
  check('noah_bunshin_owners_rule_10', sql`revision >= 1`),
  check('noah_bunshin_owners_rule_11', sql`(state = 'resting') = (rest_reason IS NOT NULL)`),
  check('noah_bunshin_owners_rule_12', sql`answer_provisional = 0 OR answer_decided = 1`),
]);

export const noahBunshinPairs = sqliteTable('noah_bunshin_pairs', {
  id: text('id').primaryKey().notNull(),
  ownerId: text('owner_id').notNull(),
  askerId: text('asker_id'),
  state: text('state').notNull(),
  endReason: text('end_reason'),
  inviteSha256: text('invite_sha256'),
  ownerLabelCipher: text('owner_label_cipher').notNull(),
  askerLabelCipher: text('asker_label_cipher'),
  invitedAt: integer('invited_at').notNull(),
  acceptedAt: integer('accepted_at'),
  expiresAt: integer('expires_at').notNull(),
  endedAt: integer('ended_at'),
  revision: integer('revision').notNull().default(1),
}, (t) => [
  uniqueIndex('noah_bunshin_pairs_active').on(t.ownerId, t.askerId).where(sql`state = 'active'`),
  uniqueIndex('noah_bunshin_pairs_invite').on(t.inviteSha256).where(sql`invite_sha256 IS NOT NULL`),
  index('noah_bunshin_pairs_owner').on(t.ownerId, t.state),
  index('noah_bunshin_pairs_asker').on(t.askerId, t.state),
  index('noah_bunshin_pairs_expiry').on(t.state, t.expiresAt),
  check('noah_bunshin_pairs_rule_1', sql`length(id) = 36`),
  check('noah_bunshin_pairs_rule_2', sql`length(owner_id) BETWEEN 1 AND 200`),
  check('noah_bunshin_pairs_rule_3', sql`asker_id IS NULL OR length(asker_id) BETWEEN 1 AND 200`),
  check('noah_bunshin_pairs_rule_4', sql`state IN ('invited', 'active', 'ended')`),
  check('noah_bunshin_pairs_rule_5', sql`end_reason IS NULL OR end_reason IN ('owner', 'asker', 'expired', 'panic', 'operator')`),
  check('noah_bunshin_pairs_rule_6', sql`invite_sha256 IS NULL OR length(invite_sha256) = 64`),
  check('noah_bunshin_pairs_rule_7', sql`length(owner_label_cipher) <= 2048`),
  check('noah_bunshin_pairs_rule_8', sql`asker_label_cipher IS NULL OR length(asker_label_cipher) <= 2048`),
  check('noah_bunshin_pairs_rule_9', sql`revision >= 1`),
  check('noah_bunshin_pairs_rule_10', sql`asker_id IS NULL OR asker_id <> owner_id`),
  check('noah_bunshin_pairs_rule_11', sql`state <> 'invited' OR (asker_id IS NULL AND invite_sha256 IS NOT NULL)`),
  check('noah_bunshin_pairs_rule_12', sql`state <> 'active' OR (asker_id IS NOT NULL AND invite_sha256 IS NULL AND accepted_at IS NOT NULL)`),
  check('noah_bunshin_pairs_rule_13', sql`(state = 'ended') = (end_reason IS NOT NULL)`),
]);

export const noahBunshinSources = sqliteTable('noah_bunshin_sources', {
  id: text('id').primaryKey().notNull(),
  ownerId: text('owner_id').notNull(),
  kind: text('kind').notNull(),
  givenKind: text('given_kind'),
  questionId: text('question_id'),
  bodyCipher: text('body_cipher'),
  bodySha256: text('body_sha256').notNull(),
  audience: text('audience').notNull().default('[]'),
  consent: integer('consent').notNull(),
  recordedAt: integer('recorded_at').notNull(),
  receivedAt: integer('received_at').notNull(),
  state: text('state').notNull(),
  attempts: integer('attempts').notNull().default(0),
  processedAt: integer('processed_at'),
  statements: integer('statements').notNull().default(0),
  droppedLines: integer('dropped_lines').notNull().default(0),
}, (t) => [
  uniqueIndex('noah_bunshin_sources_body').on(t.ownerId, t.bodySha256),
  index('noah_bunshin_sources_due').on(t.state, t.receivedAt),
  index('noah_bunshin_sources_owner').on(t.ownerId, t.receivedAt),
  check('noah_bunshin_sources_rule_1', sql`length(id) = 36`),
  check('noah_bunshin_sources_rule_2', sql`length(owner_id) BETWEEN 1 AND 200`),
  check('noah_bunshin_sources_rule_3', sql`kind IN ('typed', 'transcript', 'conversation', 'answer')`),
  check('noah_bunshin_sources_rule_4', sql`given_kind IS NULL OR given_kind IN ('decision', 'boundary', 'preference')`),
  check('noah_bunshin_sources_rule_5', sql`question_id IS NULL OR length(question_id) = 36`),
  check('noah_bunshin_sources_rule_6', sql`body_cipher IS NULL OR length(body_cipher) <= 131072`),
  check('noah_bunshin_sources_rule_7', sql`length(body_sha256) = 64`),
  check('noah_bunshin_sources_rule_8', sql`json_valid(audience) AND json_type(audience) = 'array'`),
  check('noah_bunshin_sources_rule_9', sql`consent = 1`),
  check('noah_bunshin_sources_rule_10', sql`state IN ('pending', 'done', 'empty', 'failed')`),
  check('noah_bunshin_sources_rule_11', sql`attempts >= 0`),
  check('noah_bunshin_sources_rule_12', sql`statements >= 0`),
  check('noah_bunshin_sources_rule_13', sql`dropped_lines >= 0`),
  check('noah_bunshin_sources_rule_14', sql`state = 'pending' OR body_cipher IS NULL`),
  check('noah_bunshin_sources_rule_15', sql`(state = 'pending') = (processed_at IS NULL)`),
  check('noah_bunshin_sources_rule_16', sql`kind <> 'answer' OR (given_kind IS NOT NULL AND question_id IS NOT NULL)`),
]);

export const noahBunshinStatements = sqliteTable('noah_bunshin_statements', {
  id: text('id').primaryKey().notNull(),
  ownerId: text('owner_id').notNull(),
  sourceId: text('source_id').notNull(),
  kind: text('kind').notNull(),
  textCipher: text('text_cipher'),
  saidAt: integer('said_at').notNull(),
  confirmedAt: integer('confirmed_at'),
  state: text('state').notNull(),
  otherId: text('other_id'),
  audience: text('audience').notNull().default('[]'),
  privateForced: integer('private_forced').notNull().default(0),
  usableAt: integer('usable_at'),
  createdAt: integer('created_at').notNull(),
  updatedAt: integer('updated_at').notNull(),
  revision: integer('revision').notNull().default(1),
}, (t) => [
  index('noah_bunshin_statements_owner').on(t.ownerId, t.state, t.saidAt),
  index('noah_bunshin_statements_source').on(t.sourceId),
  check('noah_bunshin_statements_rule_1', sql`length(id) = 36`),
  check('noah_bunshin_statements_rule_2', sql`length(owner_id) BETWEEN 1 AND 200`),
  check('noah_bunshin_statements_rule_3', sql`length(source_id) = 36`),
  check('noah_bunshin_statements_rule_4', sql`kind IN ('decision', 'boundary', 'preference')`),
  check('noah_bunshin_statements_rule_5', sql`text_cipher IS NULL OR length(text_cipher) <= 4096`),
  check('noah_bunshin_statements_rule_6', sql`state IN ('candidate', 'new', 'active', 'held', 'superseded', 'withdrawn', 'rejected')`),
  check('noah_bunshin_statements_rule_7', sql`other_id IS NULL OR length(other_id) = 36`),
  check('noah_bunshin_statements_rule_8', sql`json_valid(audience) AND json_type(audience) = 'array'`),
  check('noah_bunshin_statements_rule_9', sql`private_forced IN (0, 1)`),
  check('noah_bunshin_statements_rule_10', sql`revision >= 1`),
  check('noah_bunshin_statements_rule_11', sql`state IN ('withdrawn', 'rejected') OR text_cipher IS NOT NULL`),
  check('noah_bunshin_statements_rule_12', sql`state <> 'held' OR other_id IS NOT NULL`),
]);

export const noahBunshinQuestions = sqliteTable('noah_bunshin_questions', {
  id: text('id').primaryKey().notNull(),
  pairId: text('pair_id').notNull(),
  ownerId: text('owner_id').notNull(),
  askerId: text('asker_id').notNull(),
  topicAsked: text('topic_asked').notNull(),
  topicEffective: text('topic_effective').notNull(),
  questionCipher: text('question_cipher').notNull(),
  undoCipher: text('undo_cipher'),
  reversibleClaim: integer('reversible_claim').notNull().default(0),
  shadow: integer('shadow').notNull(),
  predictedKind: text('predicted_kind').notNull(),
  predictedValue: text('predicted_value'),
  predictedReason: text('predicted_reason'),
  answerKind: text('answer_kind').notNull(),
  answerValue: text('answer_value'),
  answerReason: text('answer_reason'),
  evidence: text('evidence').notNull().default('[]'),
  quotesCipher: text('quotes_cipher'),
  state: text('state').notNull(),
  ownerVerdict: text('owner_verdict'),
  ownerNoteCipher: text('owner_note_cipher'),
  verdictAt: integer('verdict_at'),
  outcome: text('outcome'),
  askExpiresAt: integer('ask_expires_at'),
  validUntil: integer('valid_until'),
  revokeUntil: integer('revoke_until'),
  seenAt: integer('seen_at'),
  undoState: text('undo_state'),
  undoAt: integer('undo_at'),
  undoNoteCipher: text('undo_note_cipher'),
  createdAt: integer('created_at').notNull(),
  updatedAt: integer('updated_at').notNull(),
  revision: integer('revision').notNull().default(1),
}, (t) => [
  index('noah_bunshin_questions_owner').on(t.ownerId, t.state, t.createdAt),
  index('noah_bunshin_questions_asker').on(t.askerId, t.createdAt),
  index('noah_bunshin_questions_pair').on(t.pairId, t.createdAt),
  index('noah_bunshin_questions_rate').on(t.ownerId, t.topicEffective, t.predictedKind, t.verdictAt),
  index('noah_bunshin_questions_due').on(t.state, t.revokeUntil),
  check('noah_bunshin_questions_rule_1', sql`length(id) = 36`),
  check('noah_bunshin_questions_rule_2', sql`length(pair_id) = 36`),
  check('noah_bunshin_questions_rule_3', sql`length(owner_id) BETWEEN 1 AND 200`),
  check('noah_bunshin_questions_rule_4', sql`length(asker_id) BETWEEN 1 AND 200`),
  check('noah_bunshin_questions_rule_5', sql`topic_asked IN ('work', 'plan', 'publish', 'money', 'contract', 'irreversible')`),
  check('noah_bunshin_questions_rule_6', sql`topic_effective IN ('work', 'plan', 'publish', 'money', 'contract', 'irreversible')`),
  check('noah_bunshin_questions_rule_7', sql`length(question_cipher) <= 8192`),
  check('noah_bunshin_questions_rule_8', sql`undo_cipher IS NULL OR length(undo_cipher) <= 4096`),
  check('noah_bunshin_questions_rule_9', sql`reversible_claim IN (0, 1)`),
  check('noah_bunshin_questions_rule_10', sql`shadow IN (0, 1)`),
  check('noah_bunshin_questions_rule_11', sql`predicted_kind IN ('decided', 'provisional', 'ask')`),
  check('noah_bunshin_questions_rule_12', sql`predicted_value IS NULL OR predicted_value IN ('ok', 'no')`),
  check('noah_bunshin_questions_rule_13', sql`predicted_reason IS NULL OR length(predicted_reason) BETWEEN 1 AND 20`),
  check('noah_bunshin_questions_rule_14', sql`answer_kind IN ('decided', 'provisional', 'ask')`),
  check('noah_bunshin_questions_rule_15', sql`answer_value IS NULL OR answer_value IN ('ok', 'no')`),
  check('noah_bunshin_questions_rule_16', sql`answer_reason IS NULL OR length(answer_reason) BETWEEN 1 AND 20`),
  check('noah_bunshin_questions_rule_17', sql`json_valid(evidence) AND json_type(evidence) = 'array'`),
  check('noah_bunshin_questions_rule_18', sql`quotes_cipher IS NULL OR length(quotes_cipher) <= 8192`),
  check('noah_bunshin_questions_rule_19', sql`state IN ('waiting', 'answered', 'expired', 'given', 'provisional', 'confirmed', 'revoked', 'settled', 'unseen', 'withdrawn')`),
  check('noah_bunshin_questions_rule_20', sql`owner_verdict IS NULL OR owner_verdict IN ('ok', 'no', 'conditional')`),
  check('noah_bunshin_questions_rule_21', sql`owner_note_cipher IS NULL OR length(owner_note_cipher) <= 4096`),
  check('noah_bunshin_questions_rule_22', sql`outcome IS NULL OR outcome IN ('hit', 'miss', 'over_ask', 'right_ask')`),
  check('noah_bunshin_questions_rule_23', sql`undo_state IS NULL OR undo_state IN ('needed', 'undone', 'cannot')`),
  check('noah_bunshin_questions_rule_24', sql`undo_note_cipher IS NULL OR length(undo_note_cipher) <= 4096`),
  check('noah_bunshin_questions_rule_25', sql`revision >= 1`),
  check('noah_bunshin_questions_rule_26', sql`(predicted_kind = 'decided') = (predicted_value IS NOT NULL)`),
  check('noah_bunshin_questions_rule_27', sql`(answer_kind = 'decided') = (answer_value IS NOT NULL)`),
  check('noah_bunshin_questions_rule_28', sql`shadow = 0 OR answer_kind = 'ask'`),
  check('noah_bunshin_questions_rule_29', sql`answer_kind <> 'provisional' OR (undo_cipher IS NOT NULL AND reversible_claim = 1 AND revoke_until IS NOT NULL)`),
  check('noah_bunshin_questions_rule_30', sql`answer_kind <> 'provisional' OR topic_effective IN ('work', 'plan')`),
  check('noah_bunshin_questions_rule_31', sql`answer_kind = 'ask' OR topic_effective IN ('work', 'plan', 'publish')`),
  check('noah_bunshin_questions_rule_32', sql`(owner_verdict IS NULL) = (verdict_at IS NULL)`),
  check('noah_bunshin_questions_rule_33', sql`outcome IS NULL OR owner_verdict IS NOT NULL`),
]);

export const noahBunshinGates = sqliteTable('noah_bunshin_gates', {
  ownerId: text('owner_id').notNull(),
  topic: text('topic').notNull(),
  decidedOpen: integer('decided_open').notNull().default(0),
  provisionalOpen: integer('provisional_open').notNull().default(0),
  decidedClosedReason: text('decided_closed_reason'),
  provisionalClosedReason: text('provisional_closed_reason'),
  updatedAt: integer('updated_at').notNull(),
  revision: integer('revision').notNull().default(1),
}, (t) => [
  primaryKey({ columns: [t.ownerId, t.topic] }),
  check('noah_bunshin_gates_rule_1', sql`length(owner_id) BETWEEN 1 AND 200`),
  check('noah_bunshin_gates_rule_2', sql`topic IN ('work', 'plan', 'publish')`),
  check('noah_bunshin_gates_rule_3', sql`decided_open IN (0, 1)`),
  check('noah_bunshin_gates_rule_4', sql`provisional_open IN (0, 1)`),
  check('noah_bunshin_gates_rule_5', sql`decided_closed_reason IS NULL OR decided_closed_reason IN ('owner', 'auto_miss')`),
  check('noah_bunshin_gates_rule_6', sql`provisional_closed_reason IS NULL OR provisional_closed_reason IN ('owner', 'auto_miss', 'auto_undo')`),
  check('noah_bunshin_gates_rule_7', sql`revision >= 1`),
  check('noah_bunshin_gates_rule_8', sql`provisional_open = 0 OR topic IN ('work', 'plan')`),
]);

export const noahBunshinChecks = sqliteTable('noah_bunshin_checks', {
  id: text('id').primaryKey().notNull(),
  ownerId: text('owner_id').notNull(),
  day: text('day').notNull(),
  auto: integer('auto').notNull(),
  kind: text('kind').notNull(),
  statementId: text('statement_id').notNull(),
  otherId: text('other_id'),
  state: text('state').notNull(),
  answer: text('answer'),
  createdAt: integer('created_at').notNull(),
  answeredAt: integer('answered_at'),
  revision: integer('revision').notNull().default(1),
}, (t) => [
  uniqueIndex('noah_bunshin_checks_open').on(t.ownerId).where(sql`state = 'open'`),
  uniqueIndex('noah_bunshin_checks_auto').on(t.ownerId, t.day).where(sql`auto = 1`),
  check('noah_bunshin_checks_rule_1', sql`length(id) = 36`),
  check('noah_bunshin_checks_rule_2', sql`length(owner_id) BETWEEN 1 AND 200`),
  check('noah_bunshin_checks_rule_3', sql`length(day) = 10`),
  check('noah_bunshin_checks_rule_4', sql`auto IN (0, 1)`),
  check('noah_bunshin_checks_rule_5', sql`kind IN ('aging', 'conflict')`),
  check('noah_bunshin_checks_rule_6', sql`length(statement_id) = 36`),
  check('noah_bunshin_checks_rule_7', sql`other_id IS NULL OR length(other_id) = 36`),
  check('noah_bunshin_checks_rule_8', sql`state IN ('open', 'answered', 'skipped')`),
  check('noah_bunshin_checks_rule_9', sql`answer IS NULL OR answer IN ('same', 'gone', 'new', 'old', 'neither')`),
  check('noah_bunshin_checks_rule_10', sql`revision >= 1`),
  check('noah_bunshin_checks_rule_11', sql`(kind = 'conflict') = (other_id IS NOT NULL)`),
  check('noah_bunshin_checks_rule_12', sql`(state = 'answered') = (answer IS NOT NULL)`),
]);

// 分身の足し（取り込みの印・モデルの回数・仮の OK を開けた理由・聞いた物の種類・辞書の論点の欄）。文は暗号の列にだけ置く。DDL は drizzle/0117_noah_bunshin_scale.sql。
export const noahBunshinSourceClaims = sqliteTable('noah_bunshin_source_claims', {
  sourceId: text('source_id').primaryKey().notNull(),
  claimUntil: integer('claim_until').notNull(),
  claimedAt: integer('claimed_at').notNull(),
}, (t) => [
  index('noah_bunshin_source_claims_until').on(t.claimUntil),
  check('noah_bunshin_source_claims_rule_1', sql`length(source_id) = 36`),
  check('noah_bunshin_source_claims_rule_2', sql`claim_until > 0`),
]);

export const noahBunshinModelDays = sqliteTable('noah_bunshin_model_days', {
  day: text('day').primaryKey().notNull(),
  calls: integer('calls').notNull().default(0),
  updatedAt: integer('updated_at').notNull(),
}, () => [
  check('noah_bunshin_model_days_rule_1', sql`length(day) = 10`),
  check('noah_bunshin_model_days_rule_2', sql`calls >= 0`),
]);

export const noahBunshinGateOpenings = sqliteTable('noah_bunshin_gate_openings', {
  ownerId: text('owner_id').notNull(),
  topic: text('topic').notNull(),
  openedBy: text('opened_by').notNull(),
  openedAt: integer('opened_at').notNull(),
}, (t) => [
  primaryKey({ columns: [t.ownerId, t.topic] }),
  check('noah_bunshin_gate_openings_rule_1', sql`length(owner_id) BETWEEN 1 AND 200`),
  check('noah_bunshin_gate_openings_rule_2', sql`topic IN ('work', 'plan')`),
  check('noah_bunshin_gate_openings_rule_3', sql`opened_by IN ('rate', 'owner_early')`),
]);

export const noahBunshinQuestionAskers = sqliteTable('noah_bunshin_question_askers', {
  questionId: text('question_id').primaryKey().notNull(),
  askerKind: text('asker_kind').notNull(),
}, () => [
  check('noah_bunshin_question_askers_rule_1', sql`length(question_id) = 36`),
  check('noah_bunshin_question_askers_rule_2', sql`asker_kind IN ('person', 'agent')`),
]);

export const noahBunshinStatementPoints = sqliteTable('noah_bunshin_statement_points', {
  statementId: text('statement_id').primaryKey().notNull(),
  ownerId: text('owner_id').notNull(),
  pointId: text('point_id').notNull(),
  speaker: text('speaker').notNull().default('unknown'),
  pointKind: text('point_kind').notNull(),
  readingCipher: text('reading_cipher'),
  replaces: text('replaces').notNull().default('[]'),
  madeAt: integer('made_at').notNull(),
  updatedAt: integer('updated_at').notNull(),
}, (t) => [
  uniqueIndex('noah_bunshin_statement_points_point').on(t.ownerId, t.pointId),
  check('noah_bunshin_statement_points_rule_1', sql`length(statement_id) = 36`),
  check('noah_bunshin_statement_points_rule_2', sql`length(owner_id) BETWEEN 1 AND 200`),
  check('noah_bunshin_statement_points_rule_3', sql`length(point_id) BETWEEN 1 AND 100`),
  check('noah_bunshin_statement_points_rule_4', sql`speaker IN ('unknown', 'owner', 'other')`),
  check('noah_bunshin_statement_points_rule_5', sql`point_kind IN ('decision', 'instruction', 'rejection')`),
  check('noah_bunshin_statement_points_rule_6', sql`reading_cipher IS NULL OR length(reading_cipher) <= 8192`),
  check('noah_bunshin_statement_points_rule_7', sql`json_valid(replaces) AND json_type(replaces) = 'array'`),
  check('noah_bunshin_statement_points_rule_8', sql`made_at >= 0`),
]);

export const noahBunshinSourceSpeakers = sqliteTable('noah_bunshin_source_speakers', {
  sourceId: text('source_id').primaryKey().notNull(),
  speakers: integer('speakers').notNull(),
}, () => [
  check('noah_bunshin_source_speakers_rule_1', sql`length(source_id) = 36`),
  check('noah_bunshin_source_speakers_rule_2', sql`speakers >= 0`),
]);

// 入ったお金の出どころ（定期便の入金の元）と、「最初の入金」の証拠（売り場を問わない）。DDL は drizzle/0102_noah_income_evidence.sql。
export const noahTeikibinEntryOrigins = sqliteTable('noah_teikibin_entry_origins', {
  entryId: text('entry_id').primaryKey().notNull().references(() => noahTeikibinEntries.id),
  origin: text('origin').notNull(),
  confirmedBy: text('confirmed_by').notNull(),
  recordedAt: integer('recorded_at').notNull(),
}, t => [
  check('noah_teikibin_entry_origins_confirmed', sql`length(${t.confirmedBy}) BETWEEN 1 AND 256`),
  check('noah_teikibin_entry_origins_origin', sql`${t.origin} IN ('product_price', 'esim_fee', 'title_sale_fee')`),
]);

export const noahFirstEarningReceipts = sqliteTable('noah_first_earning_receipts', {
  id: text('id').primaryKey().notNull(),
  ownerScope: text('owner_scope').notNull().references(() => noahFirstEarnings.ownerScope),
  venue: text('venue').notNull(),
  kind: text('kind').notNull(),
  externalDigest: text('external_digest').notNull(),
  amountYen: integer('amount_yen'),
  receivedOn: text('received_on'),
  verifiedBy: text('verified_by').notNull(),
  verifiedAt: integer('verified_at').notNull(),
  fromStage: text('from_stage').notNull(),
  voidedAt: integer('voided_at'),
}, t => [
  check('noah_first_earning_receipts_from', sql`${t.fromStage} IN ('preparing','contracted','delivered','payout_pending','bank_reported')`),
  uniqueIndex('noah_first_earning_receipts_external').on(t.venue, t.externalDigest).where(sql`${t.voidedAt} IS NULL`),
  index('noah_first_earning_receipts_owner').on(t.ownerScope, t.verifiedAt),
  check('noah_first_earning_receipts_id', sql`length(${t.id}) BETWEEN 1 AND 64`),
  check('noah_first_earning_receipts_venue', sql`length(${t.venue}) BETWEEN 2 AND 40`),
  check('noah_first_earning_receipts_kind', sql`${t.kind} IN ('order', 'payout', 'bank')`),
  check('noah_first_earning_receipts_digest', sql`length(${t.externalDigest}) = 64`),
  check('noah_first_earning_receipts_amount', sql`${t.amountYen} IS NULL OR ${t.amountYen} BETWEEN 1 AND 1000000000`),
  check('noah_first_earning_receipts_date', sql`${t.receivedOn} IS NULL OR length(${t.receivedOn}) = 10`),
  check('noah_first_earning_receipts_verifier', sql`length(${t.verifiedBy}) BETWEEN 1 AND 256`),
  check('noah_first_earning_receipts_amount_kind', sql`(${t.kind} = 'order') = (${t.amountYen} IS NULL)`),
  check('noah_first_earning_receipts_date_kind', sql`(${t.kind} = 'order') = (${t.receivedOn} IS NULL)`),
]);

// 生まれの記録の台帳（作業票 201）。直せない・消せない（trigger は SQL の側だけにある）。DDL は drizzle/0123_noah_agent_births.sql。
export const noahAgentBirths = sqliteTable('noah_agent_births', {
  line: text('line').primaryKey().notNull(),
  born: text('born').notNull(),
  topic: text('topic').notNull(),
  seed: text('seed').notNull(),
  maker: text('maker').notNull(),
  seq: integer('seq').notNull(),
  prevSha256: text('prev_sha256').notNull(),
  rowSha256: text('row_sha256').notNull(),
  createdAt: integer('created_at').notNull(),
}, t => [
  check('noah_agent_births_line', sql`length(${t.line}) BETWEEN 1 AND 402`),
  check('noah_agent_births_born', sql`${t.born} GLOB '[0-9][0-9][0-9][0-9]-[0-1][0-9]-[0-3][0-9]'`),
  check('noah_agent_births_topic', sql`length(${t.topic}) BETWEEN 1 AND 40`),
  check('noah_agent_births_seed', sql`${t.seed} = '' OR (length(${t.seed}) = 32 AND ${t.seed} NOT GLOB '*[^0-9a-f]*')`),
  check('noah_agent_births_maker', sql`length(${t.maker}) BETWEEN 1 AND 80`),
  check('noah_agent_births_seq_value', sql`typeof(${t.seq}) = 'integer' AND ${t.seq} >= 1`),
  check('noah_agent_births_prev', sql`length(${t.prevSha256}) = 64`),
  check('noah_agent_births_sha', sql`length(${t.rowSha256}) = 64`),
  uniqueIndex('noah_agent_births_seq').on(t.seq),
  uniqueIndex('noah_agent_births_row').on(t.rowSha256),
]);

// 今いる個体の表（作業票 201 の 3.8）。台帳から 1 日に 1 回数え直す写しで、行は 1 つだけ。DDL は drizzle/0124_noah_agent_census.sql。
export const noahAgentCensus = sqliteTable('noah_agent_census', {
  id: text('id').primaryKey().notNull(),
  day: text('day').notNull(),
  computedAt: integer('computed_at').notNull(),
  censusJson: text('census_json').notNull(),
}, t => [
  check('noah_agent_census_id', sql`${t.id} = 'births'`),
  check('noah_agent_census_day', sql`${t.day} GLOB '[0-9][0-9][0-9][0-9]-[0-1][0-9]-[0-3][0-9]'`),
  check('noah_agent_census_json', sql`json_valid(${t.censusJson}) AND length(${t.censusJson}) <= 1500000`),
]);

// 2 つの Agent を合わせて生んだ記録（W-noah-gene-3）。1 行が 1 回の「生む」。DDL は drizzle/0122_noah_gene_births.sql。読み書きは lib/noah-gene-store.ts。
export const noahGeneBirths = sqliteTable('noah_gene_births', {
  id: text('id').primaryKey().notNull(),
  ownerId: text('owner_id').notNull(),
  state: text('state').notNull(),
  childName: text('child_name').notNull(),
  parentAKey: text('parent_a_key').notNull(),
  parentAName: text('parent_a_name').notNull(),
  parentAOwnerId: text('parent_a_owner_id'),
  parentANum: integer('parent_a_num').notNull(),
  parentADen: integer('parent_a_den').notNull(),
  parentBKey: text('parent_b_key').notNull(),
  parentBName: text('parent_b_name').notNull(),
  parentBOwnerId: text('parent_b_owner_id'),
  parentBNum: integer('parent_b_num').notNull(),
  parentBDen: integer('parent_b_den').notNull(),
  startedAt: integer('started_at').notNull(),
  bornAt: integer('born_at'),
}, (t) => [
  uniqueIndex('noah_gene_births_making').on(t.ownerId).where(sql`${t.state} = 'making'`),
]);

// 作者が「ほかの Agent の親にしてよい」と決めた印（W-noah-gene-3）。DDL は drizzle/0125_noah_gene_permissions.sql。読み書きは lib/noah-gene-permission.ts。
export const noahGenePermissions = sqliteTable('noah_gene_permissions', {
  toolId: text('tool_id').primaryKey().notNull(),
  ownerId: text('owner_id').notNull(),
  allowed: integer('allowed').notNull().default(0),
  createdAt: integer('created_at').notNull(),
  updatedAt: integer('updated_at').notNull(),
}, (t) => [
  check('noah_gene_permissions_allowed', sql`${t.allowed} IN (0, 1)`),
]);

// 定期便の「送った」の印と、戻ってきた振込の記録（W-noah-distribution-5）。DDL は drizzle/0144_noah_teikibin_sent.sql。
// どちらも足すだけで、行は変えられず、消せない（DDL の trigger）。口座の番号・本人の確かめの情報は持たない。
export const noahTeikibinSentMarks = sqliteTable('noah_teikibin_sent_marks', {
  id: text('id').primaryKey().notNull(),
  month: text('month').notNull(),
  personId: text('person_id').notNull(),
  attempt: integer('attempt').notNull(),
  amountMinor: integer('amount_minor').notNull(),
  transferRef: text('transfer_ref').notNull(),
  markedBy: text('marked_by').notNull(),
  markedAt: integer('marked_at').notNull(),
}, t => [
  foreignKey({ columns: [t.month, t.personId], foreignColumns: [noahTeikibinLines.month, noahTeikibinLines.personId] }),
  uniqueIndex('noah_teikibin_sent_marks_attempt').on(t.month, t.personId, t.attempt),
  uniqueIndex('noah_teikibin_sent_marks_ref').on(t.transferRef),
  check('noah_teikibin_sent_marks_id', sql`length(${t.id}) BETWEEN 1 AND 64`),
  check('noah_teikibin_sent_marks_month', sql`${t.month} GLOB '[0-9][0-9][0-9][0-9]-[0-9][0-9]'`),
  check('noah_teikibin_sent_marks_attempt_range', sql`typeof(${t.attempt}) = 'integer' AND ${t.attempt} BETWEEN 1 AND 1000`),
  check('noah_teikibin_sent_marks_amount', sql`typeof(${t.amountMinor}) = 'integer' AND ${t.amountMinor} BETWEEN 1 AND 1000000000`),
  check('noah_teikibin_sent_marks_ref_length', sql`length(${t.transferRef}) BETWEEN 3 AND 120`),
  check('noah_teikibin_sent_marks_by', sql`length(${t.markedBy}) BETWEEN 1 AND 256`),
  check('noah_teikibin_sent_marks_at', sql`typeof(${t.markedAt}) = 'integer' AND ${t.markedAt} > 0`),
]);

export const noahTeikibinSentReturns = sqliteTable('noah_teikibin_sent_returns', {
  markId: text('mark_id').primaryKey().notNull().references(() => noahTeikibinSentMarks.id),
  returnedBy: text('returned_by').notNull(),
  returnedAt: integer('returned_at').notNull(),
  returnRef: text('return_ref').notNull(),
}, t => [
  uniqueIndex('noah_teikibin_sent_returns_ref').on(t.returnRef),
  check('noah_teikibin_sent_returns_ref_length', sql`length(${t.returnRef}) BETWEEN 3 AND 64`),
  check('noah_teikibin_sent_returns_by', sql`length(${t.returnedBy}) BETWEEN 1 AND 256`),
  check('noah_teikibin_sent_returns_at', sql`typeof(${t.returnedAt}) = 'integer' AND ${t.returnedAt} > 0`),
]);

// 定期便を銀行で送る前に置く「送る予定」と、その終わり。DDL は drizzle/0145_noah_teikibin_send_claims.sql（足すだけ。行は変えられず、消せない）。
export const noahTeikibinSendClaims = sqliteTable('noah_teikibin_send_claims', {
  id: text('id').primaryKey().notNull(),
  month: text('month').notNull(),
  personId: text('person_id').notNull(),
  attempt: integer('attempt').notNull(),
  claimedBy: text('claimed_by').notNull(),
  claimedAt: integer('claimed_at').notNull(),
}, t => [
  foreignKey({ columns: [t.month, t.personId], foreignColumns: [noahTeikibinLines.month, noahTeikibinLines.personId] }),
  uniqueIndex('noah_teikibin_send_claims_attempt').on(t.month, t.personId, t.attempt),
  check('noah_teikibin_send_claims_id', sql`length(${t.id}) BETWEEN 1 AND 64`),
  check('noah_teikibin_send_claims_month', sql`${t.month} GLOB '[0-9][0-9][0-9][0-9]-[0-9][0-9]'`),
  check('noah_teikibin_send_claims_attempt_range', sql`typeof(${t.attempt}) = 'integer' AND ${t.attempt} BETWEEN 1 AND 1000`),
  check('noah_teikibin_send_claims_by', sql`length(${t.claimedBy}) BETWEEN 1 AND 256`),
  check('noah_teikibin_send_claims_at', sql`typeof(${t.claimedAt}) = 'integer' AND ${t.claimedAt} > 0`),
]);

export const noahTeikibinSendClaimEnds = sqliteTable('noah_teikibin_send_claim_ends', {
  claimId: text('claim_id').primaryKey().notNull().references(() => noahTeikibinSendClaims.id),
  endedBy: text('ended_by').notNull(),
  endedAt: integer('ended_at').notNull(),
  reason: text('reason').notNull(),
}, t => [
  check('noah_teikibin_send_claim_ends_by', sql`length(${t.endedBy}) BETWEEN 1 AND 256`),
  check('noah_teikibin_send_claim_ends_at', sql`typeof(${t.endedAt}) = 'integer' AND ${t.endedAt} > 0`),
  check('noah_teikibin_send_claim_ends_reason', sql`${t.reason} IN ('marked', 'released')`),
]);

// 稼ぐボタンの「任せる事の紙」への同意（作業票 412 の D5）。DDL は drizzle/0147_eve_earn_consents.sql（足すだけ。行は変えられず、消せない）。
export const eveEarnConsents = sqliteTable('eve_earn_consents', {
  ownerId: text('owner_id').notNull(),
  sheetVersion: text('sheet_version').notNull(),
  sheet: text('sheet').notNull(),
  agreedAt: integer('agreed_at').notNull(),
}, t => [
  primaryKey({ columns: [t.ownerId, t.sheetVersion] }),
  check('eve_earn_consents_owner', sql`length(${t.ownerId}) BETWEEN 1 AND 200`),
  check('eve_earn_consents_version', sql`length(${t.sheetVersion}) = 64`),
  check('eve_earn_consents_sheet', sql`json_valid(${t.sheet}) AND json_type(${t.sheet}) = 'object' AND length(${t.sheet}) <= 20000`),
  check('eve_earn_consents_at', sql`typeof(${t.agreedAt}) = 'integer' AND ${t.agreedAt} > 0`),
]);

export const noahRewardLensSets = sqliteTable('noah_reward_lens_sets', {
  id: text('id').primaryKey().notNull(),
  ownerId: text('owner_id').notNull(),
  name: text('name').notNull(),
  weights: text('weights').notNull(),
  parentA: text('parent_a'),
  parentB: text('parent_b'),
  active: integer('active').notNull().default(0),
  revision: integer('revision').notNull().default(1),
  createdAt: integer('created_at').notNull(),
  updatedAt: integer('updated_at').notNull(),
}, (t) => [
  index('noah_reward_lens_owner_idx').on(t.ownerId, t.id),
  uniqueIndex('noah_reward_lens_active_idx').on(t.ownerId).where(sql`${t.active} <> 0`),
  check('noah_reward_lens_active_check', sql`${t.active} BETWEEN 0 AND 1`),
]);

// 紹介リンク（作業票 402）。DDL は drizzle/0151_noah_referral_link.sql。数える表に、人の ID は無い。
export const noahReferralLinkStats = sqliteTable('noah_referral_link_stats', {
  code: text('code').notNull(),
  day: text('day').notNull(),
  agentId: text('agent_id').notNull(),
  kind: text('kind').notNull(),
  count: integer('count').notNull().default(0),
}, (t) => [primaryKey({ columns: [t.code, t.day, t.agentId, t.kind] })]);
export const noahReferralLinkConsents = sqliteTable('noah_referral_link_consents', {
  ownerId: text('owner_id').primaryKey().notNull(),
  version: text('version').notNull(),
  agreedAt: integer('agreed_at').notNull(),
});
export const noahReferralCodeStops = sqliteTable('noah_referral_code_stops', {
  code: text('code').primaryKey().notNull(),
  stoppedAt: integer('stopped_at').notNull(),
});
// 友だちの紹介（W-noah-launch-6）。DDL は drizzle/0104_noah_referrals.sql。
export const noahReferralCodes = sqliteTable('noah_referral_codes', {
  ownerId: text('owner_id').primaryKey().notNull(),
  code: text('code').notNull().unique(),
  createdAt: integer('created_at').notNull(),
}, (t) => [
  check('noah_referral_codes_owner', sql`length(${t.ownerId}) BETWEEN 1 AND 256`),
  check('noah_referral_codes_code', sql`length(${t.code}) = 10`),
]);

export const noahReferralLinks = sqliteTable('noah_referral_links', {
  referredId: text('referred_id').primaryKey().notNull(),
  referrerId: text('referrer_id').notNull().references(() => noahReferralCodes.ownerId),
  linkedAt: integer('linked_at').notNull(),
}, (t) => [
  index('noah_referral_links_referrer').on(t.referrerId, t.linkedAt),
  check('noah_referral_links_referred', sql`length(${t.referredId}) BETWEEN 1 AND 256`),
  check('noah_referral_links_self', sql`${t.referredId} <> ${t.referrerId}`),
]);

export const noahReferralRewards = sqliteTable('noah_referral_rewards', {
  id: text('id').primaryKey().notNull(),
  referredId: text('referred_id').notNull().references(() => noahReferralLinks.referredId),
  side: text('side').notNull(),
  ownerId: text('owner_id').notNull(),
  lineDigest: text('line_digest'),
  month: text('month').notNull(),
  points: integer('points').notNull(),
  createdAt: integer('created_at').notNull(),
}, (t) => [
  uniqueIndex('noah_referral_rewards_once').on(t.referredId, t.side),
  uniqueIndex('noah_referral_rewards_line').on(t.lineDigest).where(sql`${t.lineDigest} IS NOT NULL`),
  index('noah_referral_rewards_owner').on(t.ownerId, t.side, t.month),
  check('noah_referral_rewards_id', sql`length(${t.id}) = 36`),
  check('noah_referral_rewards_side', sql`${t.side} IN ('referred', 'referrer')`),
  check('noah_referral_rewards_line_length', sql`${t.lineDigest} IS NULL OR length(${t.lineDigest}) = 64`),
  check('noah_referral_rewards_month', sql`length(${t.month}) = 7`),
  check('noah_referral_rewards_points', sql`${t.points} >= 0`),
  check('noah_referral_rewards_line_side', sql`(${t.side} = 'referred') = (${t.lineDigest} IS NOT NULL)`),
  check('noah_referral_rewards_referred', sql`${t.side} = 'referrer' OR (${t.ownerId} = ${t.referredId} AND ${t.points} > 0)`),
]);

// 自分たちが作って一般へ出す Agent の段（W-noah-eye-9）。利用者が掲載した Agent の行は入れない。行が無ければ「自分たちだけ」。1 段につき 1 行で、書き換えない。DDL は drizzle/0106_noah_agent_stages.sql。
export const noahAgentStages = sqliteTable('noah_agent_stages', {
  agentId: text('agent_id').notNull(),
  stage: text('stage').notNull(),
  listingKey: text('listing_key'),
  raisedBy: text('raised_by').notNull(),
  raisedAt: integer('raised_at').notNull(),
}, (t) => [
  primaryKey({ columns: [t.agentId, t.stage] }),
  check('noah_agent_stages_agent', sql`length(${t.agentId}) BETWEEN 1 AND 80`),
  check('noah_agent_stages_stage', sql`${t.stage} IN ('invited','public')`),
  check('noah_agent_stages_listing', sql`${t.listingKey} IS NULL OR length(${t.listingKey}) BETWEEN 1 AND 300`),
  check('noah_agent_stages_raised_by', sql`length(${t.raisedBy}) = 73`),
  check('noah_agent_stages_raised_at', sql`${t.raisedAt} > 0`),
  check('noah_agent_stages_listing_stage', sql`(${t.stage} = 'public') = (${t.listingKey} IS NOT NULL)`),
]);

// 応援した人に開く物（W-company-capital-4）。DDL は drizzle/0108_noah_supporters.sql。応援した人かどうかは保存しない（照合済みの応援から、読むたびに決める）。字数の上限は、コードで見る。
export const noahSupporterPerks = sqliteTable('noah_supporter_perks', {
  familyKey: text('family_key').primaryKey().notNull(),
  creatorOwnerId: text('creator_owner_id').notNull(),
  monthlyRequest: integer('monthly_request').notNull(),
  nameListed: integer('name_listed').notNull(),
  updatedAt: integer('updated_at').notNull(),
}, (t) => [
  check('noah_supporter_perks_request', sql`${t.monthlyRequest} IN (0, 1)`),
  check('noah_supporter_perks_name', sql`${t.nameListed} IN (0, 1)`),
]);

export const noahSupporterRequests = sqliteTable('noah_supporter_requests', {
  id: text('id').primaryKey().notNull(),
  ownerId: text('owner_id').notNull(),
  familyKey: text('family_key').notNull(),
  creatorOwnerId: text('creator_owner_id').notNull(),
  month: text('month').notNull(),
  body: text('body').notNull(),
  createdAt: integer('created_at').notNull(),
}, (t) => [
  uniqueIndex('noah_supporter_requests_month').on(t.ownerId, t.familyKey, t.month),
  index('noah_supporter_requests_inbox').on(t.creatorOwnerId, t.familyKey, t.createdAt),
  check('noah_supporter_requests_month_length', sql`length(${t.month}) = 7`),
  check('noah_supporter_requests_people', sql`${t.ownerId} <> ${t.creatorOwnerId}`),
]);

export const noahSupporterNames = sqliteTable('noah_supporter_names', {
  ownerId: text('owner_id').notNull(),
  familyKey: text('family_key').notNull(),
  name: text('name').notNull(),
  createdAt: integer('created_at').notNull(),
}, (t) => [
  primaryKey({ columns: [t.ownerId, t.familyKey] }),
  index('noah_supporter_names_family').on(t.familyKey, t.createdAt),
]);

// Eve が作る列（W-eve-need-resolution-2）。本人の 1 文は書かない。DDL は drizzle/0111_eve_need_builds.sql。
export const eveNeedBuilds = sqliteTable('eve_need_builds', {
  id: text('id').primaryKey().notNull(),
  ownerId: text('owner_id').notNull(),
  signatureHash: text('signature_hash').notNull(),
  day: text('day').notNull(),
  requestKey: text('request_key').notNull(),
  typeKey: text('type_key'),
  state: text('state').notNull().default('queued'),
  via: text('via'),
  agentId: text('agent_id'),
  people: integer('people').notNull().default(1),
  attempts: integer('attempts').notNull().default(0),
  runNo: integer('run_no').notNull().default(0),
  reason: text('reason'),
  leaseUntil: integer('lease_until'),
  offeredAt: integer('offered_at'),
  presses: integer('presses').notNull().default(1),
  solvedAt: integer('solved_at'),
  createdAt: integer('created_at').notNull(),
  updatedAt: integer('updated_at').notNull(),
}, (t) => [
  uniqueIndex('eve_need_builds_once').on(t.ownerId, t.signatureHash, t.day),
  index('eve_need_builds_turn').on(t.state, t.leaseUntil, t.updatedAt),
  index('eve_need_builds_owner').on(t.ownerId, t.createdAt),
  index('eve_need_builds_type').on(t.typeKey, t.createdAt),
]);

// 本人の鍵: 包んだデータの鍵だけ（作業票 104）。DEK・PRF の値・復旧コードは置かない。
export const noahOwnerKeyWraps = sqliteTable('noah_owner_key_wraps', {
  ownerId: text('owner_id').notNull(),
  method: text('method').notNull(),
  credentialId: text('credential_id').notNull(),
  keyId: text('key_id').notNull(),
  version: integer('version').notNull(),
  salt: text('salt').notNull(),
  nonce: text('nonce').notNull(),
  wrappedKey: text('wrapped_key').notNull(),
  revision: integer('revision').notNull().default(1),
  createdAt: integer('created_at').notNull(),
  updatedAt: integer('updated_at').notNull(),
}, t => [
  primaryKey({ columns: [t.ownerId, t.method, t.credentialId] }),
  check('noah_owner_key_wraps_owner', sql`length(${t.ownerId}) BETWEEN 1 AND 256`),
  check('noah_owner_key_wraps_method', sql`${t.method} IN ('passkey_prf', 'recovery_code')`),
  check('noah_owner_key_wraps_credential', sql`length(${t.credentialId}) <= 1366`),
  check('noah_owner_key_wraps_key', sql`length(${t.keyId}) = 36`),
  check('noah_owner_key_wraps_version', sql`${t.version} >= 1`),
  check('noah_owner_key_wraps_salt', sql`length(${t.salt}) = 44`),
  check('noah_owner_key_wraps_nonce', sql`length(${t.nonce}) = 16`),
  check('noah_owner_key_wraps_wrapped', sql`length(${t.wrappedKey}) = 64`),
  check('noah_owner_key_wraps_revision', sql`${t.revision} >= 1`),
  check('noah_owner_key_wraps_recovery', sql`(${t.method} = 'recovery_code') = (${t.credentialId} = '')`),
]);

// eSIM の解約の受け付け（R-esim-design-12）。注文ごとに 1 行。請求の側は、この行を読んで次の請求を作らない。
export const esimCancellations = sqliteTable('esim_cancellations', {
  skyOrderId: text('sky_order_id').primaryKey().notNull(),
  ownerUserId: text('owner_user_id').notNull(),
  cancelledAt: integer('cancelled_at').notNull(),
  usableUntil: integer('usable_until'),
  carrierNoticeState: text('carrier_notice_state').notNull().default('pending'),
  carrierNotifiedAt: integer('carrier_notified_at'),
}, t => [
  check('esim_cancellations_order', sql`length(${t.skyOrderId}) = 36`),
  check('esim_cancellations_owner', sql`length(${t.ownerUserId}) BETWEEN 1 AND 256`),
  check('esim_cancellations_carrier_state', sql`${t.carrierNoticeState} IN ('pending', 'sent')`),
  check('esim_cancellations_carrier_time', sql`(${t.carrierNoticeState} = 'sent') = (${t.carrierNotifiedAt} IS NOT NULL)`),
]);

// 負の台帳の記録（W-noah-data-commons-1）。1 人・1 日・1 つの道につき 1 行。DDL は drizzle/0114_noah_pain_records.sql。
export const noahPainRecords = sqliteTable('noah_pain_records', {
  person: text('person').notNull(),
  want: text('want').notNull(),
  routeKey: text('route_key').notNull(),
  day: text('day').notNull(),
  accepted: integer('accepted').notNull(),
  evidence: text('evidence').notNull(),
  expectedMinor: integer('expected_minor').notNull(),
  at: integer('at').notNull(),
  openConsentVersion: text('open_consent_version'),
}, (t) => [
  primaryKey({ columns: [t.person, t.want, t.routeKey, t.day] }),
  index('noah_pain_records_person_day').on(t.person, t.day),
  index('noah_pain_records_want_at').on(t.want, t.at),
  index('noah_pain_records_at').on(t.at),
  index('noah_pain_records_open').on(t.want, t.routeKey).where(sql`${t.openConsentVersion} IS NOT NULL`),
  check('noah_pain_records_person', sql`length(${t.person}) = 64`),
  check('noah_pain_records_want', sql`length(${t.want}) BETWEEN 1 AND 48`),
  check('noah_pain_records_route', sql`length(${t.routeKey}) BETWEEN 3 AND 400`),
  check('noah_pain_records_day', sql`${t.day} GLOB '[0-9][0-9][0-9][0-9]-[0-9][0-9]-[0-9][0-9]'`),
  check('noah_pain_records_accepted', sql`${t.accepted} IN (0, 1)`),
  check('noah_pain_records_evidence', sql`${t.evidence} IN ('external-record', 'machine-check', 'owner-accept')`),
  check('noah_pain_records_expected', sql`typeof(${t.expectedMinor}) = 'integer' AND ${t.expectedMinor} >= 0`),
  check('noah_pain_records_at_check', sql`typeof(${t.at}) = 'integer' AND ${t.at} >= 0`),
  check('noah_pain_records_consent', sql`${t.openConsentVersion} IS NULL OR length(${t.openConsentVersion}) BETWEEN 1 AND 64`),
]);

// 公開の同意の数（W-noah-data-commons-2）。epoch は同意が減るたびに増え、erase_epoch は最後に自分の記録を消した時の epoch。DDL は同じ 0114。
export const noahPainConsentEpochs = sqliteTable('noah_pain_consent_epochs', {
  person: text('person').primaryKey().notNull(),
  epoch: integer('epoch').notNull().default(0),
  eraseEpoch: integer('erase_epoch').notNull().default(0),
}, (t) => [
  check('noah_pain_consent_epochs_person', sql`length(${t.person}) = 64`),
  check('noah_pain_consent_epochs_epoch', sql`typeof(${t.epoch}) = 'integer' AND ${t.epoch} >= 0`),
  check('noah_pain_consent_epochs_erase', sql`typeof(${t.eraseEpoch}) = 'integer' AND ${t.eraseEpoch} BETWEEN 0 AND ${t.epoch}`),
]);

// Eye の言葉の頼みの数と、前の返事（W-noah-eye-4）。頼みの文と人の番号は入れない。DDL は drizzle/0118_noah_eye_asks.sql。
export const noahEyeAsks = sqliteTable('noah_eye_asks', {
  askedBy: text('asked_by').notNull(),
  askId: text('ask_id').notNull(),
  day: integer('day').notNull(),
  state: text('state').notNull(),
  reply: text('reply'),
  askedAt: integer('asked_at').notNull(),
}, (t) => [
  primaryKey({ columns: [t.askedBy, t.askId] }),
  index('noah_eye_asks_day').on(t.day, t.askedBy),
  check('noah_eye_asks_asked_by', sql`length(${t.askedBy}) = 73`),
  check('noah_eye_asks_ask_id', sql`length(${t.askId}) = 32`),
  check('noah_eye_asks_day_value', sql`${t.day} > 0`),
  check('noah_eye_asks_state', sql`${t.state} IN ('waiting','done','down')`),
  check('noah_eye_asks_reply', sql`${t.reply} IS NULL OR length(${t.reply}) <= 2000`),
  check('noah_eye_asks_asked_at', sql`${t.askedAt} > 0`),
  check('noah_eye_asks_reply_state', sql`${t.reply} IS NULL OR ${t.state} = 'done'`),
]);

// 受注の後の手（入金を読み戻す・返信・納品。W-noah-job-fetch-3）。DDL は drizzle/0141_noah_hand_after.sql。文は暗号だけ、番号は HMAC だけを置く。
export const noahHandAfterItems = sqliteTable('noah_hand_after_items', {
  callId: text('call_id').primaryKey().notNull(),
  ownerId: text('owner_id').notNull(),
  agentId: text('agent_id').notNull(),
  kind: text('kind').notNull(),
  source: text('source').notNull(),
  orderKey: text('order_key').notNull(),
  itemKey: text('item_key').notNull(),
  way: text('way').notNull(),
  why: text('why'),
  payloadCipher: text('payload_cipher'),
  payloadSha256: text('payload_sha256').notNull(),
  state: text('state').notNull(),
  checks: integer('checks').notNull().default(0),
  checkAfter: integer('check_after'),
  createdAt: integer('created_at').notNull(),
  expiresAt: integer('expires_at').notNull(),
  finishedAt: integer('finished_at'),
}, (t) => [
  uniqueIndex('noah_hand_after_items_key').on(t.ownerId, t.kind, t.source, t.orderKey, t.itemKey),
  index('noah_hand_after_items_owner').on(t.ownerId, t.agentId, t.state, t.createdAt),
  index('noah_hand_after_items_due').on(t.state, t.expiresAt),
  check('noah_hand_after_items_kind', sql`${t.kind} IN ('reply', 'delivery')`),
  check('noah_hand_after_items_way', sql`${t.way} IN ('auto', 'owner')`),
  check('noah_hand_after_items_state', sql`${t.state} IN ('sending', 'waiting_owner', 'sent', 'failed', 'unknown', 'declined', 'expired')`),
  check('noah_hand_after_items_checks', sql`${t.checks} BETWEEN 0 AND 3`),
]);

export const noahHandPayments = sqliteTable('noah_hand_payments', {
  id: text('id').primaryKey().notNull(),
  ownerId: text('owner_id').notNull(),
  agentId: text('agent_id').notNull(),
  source: text('source').notNull(),
  orderKey: text('order_key').notNull(),
  payoutDigest: text('payout_digest').notNull(),
  depositDigest: text('deposit_digest').notNull(),
  grossYen: integer('gross_yen').notNull(),
  feeYen: integer('fee_yen').notNull(),
  bankYen: integer('bank_yen').notNull(),
  paidOn: text('paid_on').notNull(),
  postedOn: text('posted_on').notNull(),
  callId: text('call_id').notNull(),
  reconciledAt: integer('reconciled_at').notNull(),
}, (t) => [
  uniqueIndex('noah_hand_payments_order').on(t.ownerId, t.source, t.orderKey),
  uniqueIndex('noah_hand_payments_deposit').on(t.ownerId, t.depositDigest),
  uniqueIndex('noah_hand_payments_payout').on(t.ownerId, t.source, t.payoutDigest),
  index('noah_hand_payments_owner').on(t.ownerId, t.reconciledAt),
  check('noah_hand_payments_sum', sql`${t.grossYen} = ${t.feeYen} + ${t.bankYen}`),
  check('noah_hand_payments_days', sql`${t.postedOn} >= ${t.paidOn}`),
]);

// Eve の日次 earn 実行台帳（作業票 415）。本文は暗号文だけを保持し、
// 部品呼び出しの直前に inFlight を印して lease/版 CAS で進める。
export const eveEarnRuns = sqliteTable('noah_standing_blueprint_runs', {
  id: text('id').primaryKey().notNull(),
  ownerId: text('owner_id').notNull(),
  agentId: text('agent_id').notNull(),
  blueprintId: text('blueprint_id').notNull(),
  combinationVersion: integer('combination_version').notNull(),
  state: text('state').notNull(),
  nextAt: integer('next_at').notNull(),
  leaseUntil: integer('lease_until'),
  revision: integer('revision').notNull(),
  payloadCipher: text('payload_cipher').notNull(),
  createdAt: integer('created_at').notNull(),
  updatedAt: integer('updated_at').notNull(),
  inFlight: text('in_flight'),
  pendingNoticeAt: integer('pending_notice_at'),
}, (t) => [
  foreignKey({ columns: [t.ownerId, t.agentId], foreignColumns: [noahStandingAgents.ownerId, noahStandingAgents.agentId] }).onDelete('cascade'),
  uniqueIndex('noah_standing_blueprint_runs_live_blueprint').on(t.ownerId, t.blueprintId)
    .where(sql`${t.state} NOT IN ('finished', 'stopped')`),
  index('noah_standing_blueprint_runs_due').on(t.ownerId, t.agentId, t.nextAt, t.leaseUntil, t.createdAt),
  check('noah_standing_blueprint_runs_id', sql`length(${t.id}) BETWEEN 3 AND 160`),
  check('noah_standing_blueprint_runs_combination_version', sql`${t.combinationVersion} >= 1`),
  check('noah_standing_blueprint_runs_state', sql`${t.state} IN ('running', 'owner', 'preparing', 'finished', 'stopped')`),
  check('noah_standing_blueprint_runs_revision', sql`${t.revision} >= 1`),
  check('noah_standing_blueprint_runs_payload_cipher', sql`length(${t.payloadCipher}) BETWEEN 1 AND 10000000`),
]);

export const eveEarnEvents = sqliteTable('noah_standing_blueprint_events', {
  id: text('id').primaryKey().notNull(),
  runId: text('run_id').notNull().references(() => eveEarnRuns.id, { onDelete: 'cascade' }),
  ownerId: text('owner_id').notNull(),
  agentId: text('agent_id').notNull(),
  revision: integer('revision').notNull(),
  event: text('event').notNull(),
  stepId: text('step_id'),
  reason: text('reason').notNull(),
  createdAt: integer('created_at').notNull(),
}, (t) => [
  uniqueIndex('noah_standing_blueprint_events_once').on(t.runId, t.revision),
  index('noah_standing_blueprint_events_run').on(t.runId, t.createdAt, t.id),
  check('noah_standing_blueprint_events_revision', sql`${t.revision} >= 1`),
  check('noah_standing_blueprint_events_type', sql`${t.event} IN ('started', 'advanced', 'owner', 'preparing', 'submitted', 'stopped', 'finished')`),
]);

// Telegram DM は端末内の会話と別。解除は申請番号単位で、待機中の相談にも及ぶ。
export const eveTelegramLinks = sqliteTable('eve_telegram_links', {
  id: text('id').primaryKey().notNull(),
  owner: text('owner').notNull().unique(),
  bot: text('bot').notNull(),
  tokenHash: text('token_hash').unique(),
  untilMs: integer('until_ms').notNull(),
  userId: text('user_id'),
  chatId: text('chat_id'),
  codeHash: text('code_hash'),
  attempts: integer('attempts').notNull().default(0),
  sinceMs: integer('since_ms'),
}, (t) => [
  unique().on(t.bot, t.userId),
  check('eve_telegram_private', sql`${t.userId} IS ${t.chatId}`),
  check('eve_telegram_bound', sql`${t.sinceMs} IS NULL OR (${t.userId} IS NOT NULL AND ${t.tokenHash} IS NULL AND ${t.codeHash} IS NULL)`),
]);

export const eveTelegramTurns = sqliteTable('eve_telegram_turns', {
  seq: integer('seq').primaryKey({ autoIncrement: true }),
  link: text('link').notNull().references(() => eveTelegramLinks.id, { onDelete: 'cascade' }),
  bot: text('bot').notNull(),
  updateId: integer('update_id').notNull(),
  messageId: integer('message_id'),
  replyId: integer('reply_id'),
  thread: text('thread'),
  job: text('job').notNull(),
  phase: text('phase').notNull(),
  leaseMs: integer('lease_ms').notNull().default(0),
  expiresMs: integer('expires_ms').notNull(),
  input: text('input'),
  result: text('result'),
}, (t) => [
  unique().on(t.bot, t.updateId), unique().on(t.link, t.messageId), unique().on(t.link, t.replyId),
  index('eve_telegram_pending').on(t.phase, t.leaseMs, t.seq),
  index('eve_telegram_thread').on(t.link, t.thread, t.seq),
  index('eve_telegram_retention').on(t.expiresMs),
]);
