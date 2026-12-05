#!/usr/bin/env node
import { resolve, join } from 'node:path';
import { existsSync } from 'node:fs';
import { pathToFileURL } from 'node:url';
import { parseArgs } from 'node:util';
import { setTimeout as sleep } from 'node:timers/promises';
import { createIntakeStore } from '../lib/noah-intake-store.ts';
import { createDiscoveryStore } from '../lib/noah-discovery-store.ts';
import { noahIntakeExport } from '../lib/noah-intake-import.ts';
import { NOAH_PATROL_BUDGET } from '../lib/noah-intake-wake.ts';
import { createCollectorNetwork } from './noah-collector-network.mjs';
import { openCollectorStore, writeCollectorJson, collectorCounts, collectorSources, readCollectorStatus } from './noah-collector-store.mjs';
import { collectXAgents } from './noah-collector-x.mjs';
import { collectionSnapshots, publishCollection } from './noah-collector-publish.mjs';
import { collectFeeds, feedLeads, feedStatus } from './noah-collector-feeds.mjs';
import { importFamilies, importedFamilies } from './noah-collector-import.mjs';
import { readScoutFile } from './noah-collector-social.mjs';
import { addCollectorPins, collectorPinFilter, prepareCollectorPins, writeCollectorPins } from './noah-collector-pins.mjs';
import { addCollectorSummariesJa, writeCollectorSummariesJa } from './noah-collector-summary-ja.mjs';
import { recordCollectorDay } from './noah-collector-daily.mjs';
import { fileURLToPath } from 'node:url';

/** 読んだ紹介のファイル data/noah-scout/leads.json（task 125）。Codex・Claude が読んで理解した紹介を書き、収集機が毎回まとめて載せる。 */
export const NOAH_SCOUT_LEADS_PATH = fileURLToPath(new URL('../data/noah-scout/leads.json', import.meta.url));
const NOAH_HARVEST_SCOUT_PATH = fileURLToPath(new URL('../data/noah-scout/harvest-leads.json', import.meta.url));

/**
 * One bounded pass. Provider failures retain their own checkpoints and retry deadlines.
 * blueskySearch: Bluesky の公開検索で、Agent を紹介した投稿を読む（--bluesky。2026-12-04、指示書 160 の問い 9 の既定案 b）。
 */
export async function collectAgents({ local, directory, fetcher, now = Date.now, budget = NOAH_PATROL_BUDGET, signal, xToken, publishOrigin, publishKey, importOrigin, smitheryKey, githubToken, pinWriter, pinEnabled = !!pinWriter, pinImportEnabled = false, summaryJaWriter, summaryJaEnabled = !!summaryJaWriter, scoutPath = NOAH_SCOUT_LEADS_PATH, harvestScoutPath = NOAH_HARVEST_SCOUT_PATH, retryDiscovery = false, blueskySearch = false }) {
  const startedAt = now(), steps = {}, errors = [];
  const capture = pinWriter ? prepareCollectorPins(local) : undefined;
  const intake = createIntakeStore({ db: local.db, fetcher, now, budget, onCommittedRepresentativeHandshake: capture });
  const discovery = createDiscoveryStore({ db: local.db, fetcher, now });
  // Each source fails independently. Database/lease failures remain fatal.
  // 手で回した実行は、失敗の後で待っている発見の源を今試す（直した後に、最大 24 時間の backoff を待たずに確かめる）。
  if (retryDiscovery && !signal?.aborted) steps.discoveryRetried = await discovery.retryFailed();
  if (!signal?.aborted) steps.discovery = await discovery.sync();
  if (!signal?.aborted) steps.registry = await intake.sync();
  if (!signal?.aborted) steps.probe = await intake.probeDue(now() + budget.seconds * 1000);
  // 足した出所（task 121）。出所ごとに失敗を分け、形が変わった時（invalid_response）だけを、人が見る失敗にする。
  if (!signal?.aborted) steps.feeds = await collectFeeds({ local, fetcher, now, signal, keys: { smithery: smitheryKey, github: githubToken, bluesky: blueskySearch } });
  const x = !signal?.aborted ? await collectXAgents({ local, fetcher, token: xToken, now }) : { status: 'stopped', items: [] };
  steps.x = { status: x.status, collected: x.items.length, nextAt: x.nextAt ?? null };
  local.assertLease();
  const candidates = local.sql.prepare(`SELECT c.id,c.provider,c.repository,c.revision,c.checked_at,c.first_seen_at,v.metadata_json FROM noah_discovery_candidates c
    JOIN noah_discovery_versions v ON v.candidate_id=c.id AND v.revision=c.revision WHERE c.state='active' ORDER BY c.provider,c.id`).all()
    .map(({ metadata_json, ...row }) => ({ ...row, metadata: JSON.parse(metadata_json), verified: false }));
  const at = now(), scout = readScoutFile(scoutPath, at), leads = feedLeads(local, at);
  steps.scout = { collected: scout.items.length, rejected: scout.rejected };
  const harvest = readScoutFile(harvestScoutPath, at);
  steps.harvest = { collected: harvest.items.length, rejected: harvest.rejected };
  if (harvest.rejected.file) errors.push({ source: 'harvest', code: 'invalid_file' });
  // A valid empty Harvest file is a withdrawal. Only replace the public lane if
  // both input files are available and well-formed.
  const replaceEmptyScout = existsSync(harvestScoutPath) && existsSync(scoutPath)
    && !harvest.rejected.file && !scout.rejected.file;
  const scoutItems = [...harvest.items, ...scout.items].filter(item =>
    item.source !== 'noah-read' || (!harvest.rejected.file && !scout.rejected.file));
  if (scout.rejected.file) errors.push({ source: 'scout', code: 'invalid_file' });
  const snapshotsFor = (exported, now, onUseCaseSelected) => collectionSnapshots({ exported, discoveries: candidates, x, now, leads, onUseCaseSelected,
    sent: importedFamilies(local.sql), xConfigured: !!xToken, blueskyConfigured: !!blueskySearch, scout: scoutItems, replaceEmptyScout });
  if (pinEnabled && !pinWriter) steps.pins = { status: 'needs_credentials' };
  if (pinWriter && !signal?.aborted) {
    const preview = snapshotsFor(await noahIntakeExport(local.db, at, { includePins: false }), at);
    steps.pins = await writeCollectorPins({ local, snapshots: preview, writer: pinWriter, now, signal });
  }
  // 説明の日本語の 1 行（summary_ja）。書き出しの前に書く。説明が変わった系列の古い訳は、変数が無効でも消す。
  if (!signal?.aborted) {
    steps.summaryJa = await writeCollectorSummariesJa({ local, writer: summaryJaWriter, now, signal });
    if (summaryJaEnabled && !summaryJaWriter) steps.summaryJa.status = 'needs_credentials';
  }
  const exportedAt = now();
  const includePinFor = pinWriter ? collectorPinFilter(local) : undefined;
  const exported = await noahIntakeExport(local.db, exportedAt, { includePins: !!pinWriter, includePinFor });
  if (importOrigin && !signal?.aborted) {
    try { steps.import = await importFamilies({ local, origin: importOrigin, key: publishKey, fetcher, now, includePins: !!pinWriter && pinImportEnabled, includePinFor }); }
    catch (error) { steps.import = { status: 'failed' }; errors.push({ source: 'import', code: error.message.startsWith('collector_') ? error.message : 'unavailable' }); }
    if (steps.import?.status?.startsWith('http_')) errors.push({ source: 'import', code: steps.import.status, ...(steps.import.category ? { category: steps.import.category } : {}) });
  }
  writeCollectorJson(join(directory, 'discovery.json'), { schema: 'noah-discovery-export/1', exportedAt, candidates });
  writeCollectorJson(join(directory, 'import.json'), exported);
  const selectedUseCases = {};
  const snapshots = snapshotsFor(exported, exportedAt, (source, category, url) => {
    const categories = selectedUseCases[source] ??= {};
    const row = categories[category] ??= { count: 0, examples: [] };
    row.count++;
    if (row.examples.length < 3) row.examples.push(url);
  });
  steps.selectedUseCases = selectedUseCases;
  if (pinWriter) addCollectorPins(local, snapshots, exported);
  // 見つかった物の説明の日本語の 1 行。公開する束に付ける（前に訳した物は、変数が無効でも付け直す）。
  if (!signal?.aborted) {
    steps.summaryJaItems = await addCollectorSummariesJa({ local, snapshots, writer: summaryJaWriter, now, signal });
    if (summaryJaEnabled && !summaryJaWriter) steps.summaryJaItems.status = 'needs_credentials';
  }
  writeCollectorJson(join(directory, 'collection.json'), { snapshots });
  // 毎日の記録（投稿の出所ごとの、読んだ数・新しく載った数・落とした理由・状態）。読んでいない出所も、読んでいない事を残す。
  if (!signal?.aborted) {
    local.assertLease();
    const feeds = steps.feeds ?? {}, read = feed => ({ status: feed?.status, ...feed?.tally });
    steps.daily = recordCollectorDay({ sql: local.sql, now: exportedAt, snapshots, lanes: {
      bluesky: read(feeds.bluesky), hackernews: read(feeds.hackernews), x: { status: x.status }, reddit: { status: 'not_read' },
      'noah-read': { status: scout.rejected.file || harvest.rejected.file ? 'invalid_file' : 'read' },
    } });
  }
  if (pinEnabled && ['needs_credentials', 'unavailable'].includes(steps.pins?.status)) errors.push({ source: 'pins', code: steps.pins.status });
  if (summaryJaEnabled && ['needs_credentials', 'unavailable'].includes(steps.summaryJa?.status)) errors.push({ source: 'summary_ja', code: steps.summaryJa.status });
  else if (summaryJaEnabled && steps.summaryJaItems?.status === 'unavailable') errors.push({ source: 'summary_ja', code: 'unavailable' });
  const sources = [...collectorSources(local.sql), ...feedStatus(local.sql)];
  for (const source of collectorSources(local.sql)) if (source.error_code) errors.push({ source: source.id, code: source.error_code });
  for (const [id, feed] of Object.entries(steps.feeds ?? {})) if (feed.status === 'invalid_response') errors.push({ source: id, code: feed.status });
  if (xToken && !['updated', 'not_due', 'stopped'].includes(x.status)) errors.push({ source: 'x', code: x.status });
  if (publishOrigin && !signal?.aborted) {
    try { steps.publish = await publishCollection({ snapshots, origin: publishOrigin, key: publishKey, fetcher, now }); }
    catch (error) { errors.push({ source: 'publication', code: error.message.startsWith('collector_publish_') ? error.message : 'unavailable' }); }
  }
  const state = { schema: 'noah-agent-collector/1', startedAt, updatedAt: now(), state: signal?.aborted ? 'stopped' : errors.length ? 'degraded' : 'ready',
    counts: collectorCounts(local.sql), sources, steps, errors, export: { at: exportedAt, families: exported.families.length, file: 'import.json' } };
  writeCollectorJson(join(directory, 'status.json'), state);
  return state;
}

export async function runCollector({ directory, watch = false, signal, fetcher, now = Date.now, budget = NOAH_PATROL_BUDGET, onStatus = () => {}, wait = sleep, xToken, publishOrigin, publishKey, importOrigin, smitheryKey, githubToken, pinEnabled, pinImportEnabled, pinWriter, summaryJaEnabled, summaryJaWriter, retryDiscovery = false, blueskySearch = false }) {
  const local = openCollectorStore(directory, { now });
  const network = fetcher ? null : createCollectorNetwork();
  const controller = new AbortController();
  const stop = signal ? AbortSignal.any([signal, controller.signal]) : controller.signal;
  let leaseError, last, first = true;
  const heartbeat = setInterval(() => {
    try { local.renew(); } catch (error) { leaseError = error; controller.abort(); }
  }, 15_000);
  const transport = async (input, init = {}) => (fetcher ?? network.fetch)(input, { ...init,
    signal: AbortSignal.any([stop, ...(init.signal ? [init.signal] : [])]),
  });
  try {
    do {
      if (stop.aborted) break;
      // 待っている源を今試すのは、最初の 1 回だけ（watch の 2 回目からは、いつもの backoff に戻す）。
      last = await collectAgents({ local, directory, fetcher: transport, now, budget, signal: stop, xToken, publishOrigin, publishKey, importOrigin, smitheryKey, githubToken, pinEnabled, pinImportEnabled, pinWriter, summaryJaEnabled, summaryJaWriter, retryDiscovery: retryDiscovery && first, blueskySearch });
      first = false;
      if (leaseError) throw leaseError;
      onStatus(last);
      if (!watch || stop.aborted) break;
      // No busy loop while a provider is in backoff or has no due work.
      await wait(60_000, undefined, { signal: stop }).catch(error => { if (!stop.aborted) throw error; });
    } while (!stop.aborted);
    if (leaseError) throw leaseError;
    return last;
  } finally {
    clearInterval(heartbeat);
    await network?.close();
    local.close();
  }
}

export function collectorArguments(args) {
  const { values } = parseArgs({ args, options: { dir: { type: 'string' }, publish: { type: 'string' }, watch: { type: 'boolean' }, once: { type: 'boolean' }, status: { type: 'boolean' }, help: { type: 'boolean' }, bluesky: { type: 'boolean' } } });
  if ([values.watch, values.once, values.status].filter(Boolean).length > 1) throw Error('choose_once_watch_or_status');
  return { directory: resolve(values.dir ?? 'work/noah-collector'), publishOrigin: values.publish, watch: !!values.watch, status: !!values.status, help: !!values.help, blueskySearch: !!values.bluesky };
}

async function main() {
  const options = collectorArguments(process.argv.slice(2));
  if (options.help) {
    console.log('Noah Agent収集: --once（1巡・既定） / --watch（継続） / --status（状態） [--dir 保存先] [--publish https://avoado.si] [--bluesky（Blueskyの公開検索も読む）]\n停止はCtrl-C。同じ保存先で再開。掲載にはNOAH_COLLECTION_KEY、XにはNOAH_X_BEARER_TOKENを環境変数で設定。');
    return;
  }
  if (options.status) { console.log(JSON.stringify(readCollectorStatus(options.directory), null, 2)); return; }
  const controller = new AbortController(), stop = () => controller.abort();
  process.once('SIGINT', stop); process.once('SIGTERM', stop);
  try {
    const result = await runCollector({ ...options, xToken: process.env.NOAH_X_BEARER_TOKEN, publishKey: process.env.NOAH_COLLECTION_KEY, smitheryKey: process.env.SMITHERY_API_KEY || undefined, githubToken: process.env.GITHUB_TOKEN || undefined, signal: controller.signal, onStatus: state => console.log(JSON.stringify(state)) });
    if (!options.watch && result?.errors.length) process.exitCode = 1;
  } finally { process.off('SIGINT', stop); process.off('SIGTERM', stop); }
}

if (process.argv[1] && import.meta.url === pathToFileURL(resolve(process.argv[1])).href) main().catch(error => {
  // Provider bodies/URLs can contain secrets. Only our fixed error codes are printable.
  console.error(/^collector_|^choose_/.test(error.message) ? error.message : 'collector_failed'); process.exitCode = 1;
});
