// Mac worker. Default execution can prepare proposals but cannot open an authenticated page.
import { DatabaseSync } from 'node:sqlite';
import { homedir } from 'node:os';
import { join } from 'node:path';
import { existsSync } from 'node:fs';
import { setTimeout as sleep } from 'node:timers/promises';
import { jobStore, stageFile } from '../toolkits/noah-coconala/jobs.mjs';
import {
  readCoconalaPublicPage,
  readCoconalaRequest,
} from '../lib/noah-coconala-pages.ts';
import { proposalHold } from './eve-revenue-unattended.mjs';
import { relay } from './eve-revenue-cardputer.mjs';
import { rememberLeads, monthlyText } from './eve-revenue-plan.mjs';
import { search } from './eve-revenue-factory.mjs';
import {
  checkConnection,
  configuration,
  beforeSending,
  installConnection,
} from './eve-revenue-connection.mjs';
import { registerBuild } from './noah-registration-local.mjs';
import { operationRunner } from './eve-operation.mjs';
import {
  advance,
  day,
  journal,
  offerFor,
  save,
} from './eve-revenue-orders.mjs';

async function macConnector(guard, enabled) {
  const { stateDirectory } =
    await import('../toolkits/noah-coconala/server.mjs');
  const { runBrowserJob } =
    await import('../toolkits/noah-coconala/browser.mjs');
  const profile = stateDirectory();
  const store = await jobStore(profile);
  store.recover();
  return {
    close: () => store.close(),
    status: (id) => store.status(id),
    enabled,
    async transact(id, action, file, seller, validate) {
      if (!enabled) throw Error('接続待ち');
      guard();
      if (file) {
        const staged = await stageFile(profile, file);
        if (
          staged.sha256 !== action.sha256 ||
          staged.filename !== action.filename
        )
          throw Error('納品物の変更');
      }
      return store.run(id, action, (job, begin) =>
        runBrowserJob(
          profile,
          job,
          () => {
            guard();
            validate();
            begin();
          },
          undefined,
          seller,
        ),
      );
    },
  };
}

// An OS-backed lock is released even when a process is killed during a send.
// Use a separate database so status and crash recovery can still read the ledger.
export async function cycle(options) {
  if (options.unattended && options.mode !== 'scheduled')
    throw Error('自動運転には定期実行の接続照合が必要です');
  const lock = new DatabaseSync(join(options.root, 'cycle.sqlite'));
  try {
    try {
      lock.exec('BEGIN EXCLUSIVE');
    } catch (e) {
      if (e.errcode === 5) return { busy: true };
      throw e;
    }
    if (!options.mode) return await runCycle(options);
    const { root, ledger, mode, open = macConnector } = options;
    if (mode === 'install') return await installConnection(options);
    const fallback = (connection) => runCycle({
      ...options, connector: undefined, trust: undefined, connection,
    });
    let checked;
    try {
      checked = await checkConnection(options);
    } catch (error) {
      if (!options.unattended) throw error;
      return await fallback('connection_unavailable');
    }
    const { report, trust } = checked;
    if (options.unattended && trust && trust.route !== 'own')
      return await fallback('owner_required');
    if (mode === 'check') return report;
    let connector;
    try {
      if (trust) {
        ledger.bind(trust);
        try {
          connector = await open(
            () => beforeSending(root, ledger, trust, mode),
            report.sendEnabled,
          );
        } catch (error) {
          if (!options.unattended) throw error;
          return await fallback('connector_unavailable');
        }
      }
      return await runCycle({ ...options, connector, trust, connection: report.reason });
    } finally {
      connector?.close();
    }
  } finally {
    lock.close();
  }
}

async function runCycle({
  root,
  ledger,
  signal,
  infer,
  connector,
  trust,
  scan = true,
  cardputer,
  register,
  unattended = false,
  connection,
  read = readCoconalaPublicPage,
  clock = Date.now,
}) {
  const prepare = (page, today) => offerFor(page, today, unattended);
  const refresh = async (url) =>
    prepare(readCoconalaRequest(await read(url), url), day(clock()));
  const result = {
    added: [], skipped: [], held: [],
    ...(connection ? { connection } : {}),
    ...(unattended ? { unattended } : {}),
  };
  const stopped = () => existsSync(join(root, 'STOP'));
  if (stopped()) return { stopped: true };
  if (trust) ledger.bind(trust);
  if (scan) {
    try {
      const { results, ...counts } = await search({
        turn: ledger.nextTurn(),
        signal,
        today: day(clock()),
        read,
        prepare,
      });
      result.discovery = counts;
      for (const offer of results.sort(
        (a, b) => (b.projected ?? 0) - (a.projected ?? 0),
      )) {
        if (offer.skip)
          result.skipped.push({ id: offer.source.id, reasons: offer.skip });
        else if (unattended && proposalHold(offer))
          result.skipped.push({ id: offer.source.id, reasons: [proposalHold(offer)] });
        else if (ledger.add(offer))
          result.added.push({
            id: offer.source.id,
            price: offer.price,
            projected: offer.projected,
            jobsForTarget: offer.jobsForTarget,
          });
      }
    } catch {
      signal.throwIfAborted();
      result.discovery = {
        error: '募集一覧の読み取りを保留。進行中の取引は別に確認します。',
      };
    }
  }
  // Never expose client material, private paths or provider exception text in the run log.
  const active = ledger
    .rows()
    .filter(
      (r) => !['paid', 'failed_trial', 'expired', 'declined'].includes(r.state),
    );
  // The hourly worker can reconcile signed outcomes already on disk, even
  // with no signed-in browser. Never give those keys to a sending operation.
  const receipts = !trust && active.some(r => ['applied', 'delivered', 'accepted'].includes(r.state))
    ? configuration(root, ledger).trust : null;
  active.sort(
    (a, b) =>
      Number(a.state === 'trial') - Number(b.state === 'trial') ||
      a.offer.due.localeCompare(b.offer.due),
  );
  let applies = 0;
  for (const r of active) {
    if (stopped()) break;
    signal.throwIfAborted();
    try {
      if (unattended && ['proposal', 'trial'].includes(r.state) && proposalHold(r.offer)) {
        if (day(clock()) > r.offer.source.closesOn) ledger.update(r, 'expired');
        else result.held.push({ id: r.id, state: r.state, reason: proposalHold(r.offer) });
        continue;
      }
      if (applies >= 7 && ['proposal', 'trial'].includes(r.state)) continue;
      const before = r.applied;
      try {
        const settleOnly = !!receipts && ['applied', 'delivered', 'accepted'].includes(r.state);
        await advance(r, {
          ledger,
          root,
          signal,
          infer,
          connector: settleOnly ? undefined : connector,
          trust: settleOnly ? receipts : trust,
          settleOnly,
          unattended,
          refresh,
          clock,
        });
        if (register && r.state === 'proposal' && r.agent) {
          result.registration = register('coconala', r.agent);
        }
      } finally {
        if (!before && r.applied) applies++;
      }
    } catch {
      signal.throwIfAborted();
      result.held.push({ id: r.id, state: r.state });
    }
  }
  // Deliver at most one new, public opportunity. Never open a transaction connector here.
  const development = result.discovery?.development ?? [];
  const firstSeen = new Set();
  if (development.length && !stopped()) {
    try {
      for (const id of rememberLeads(root, development, clock())) firstSeen.add(id);
    } catch {
      result.leadHistoryHeld = true;
    }
  }
  const lead = result.added[0]?.id ?? development.find(d => d.ceiling && firstSeen.has(d.id))?.id;
  if (cardputer && lead && !stopped()) {
    try {
      result.cardputer = await cardputer(lead, root);
    } catch {
      result.cardputer = 'held';
    }
  }
  const at = clock();
  const summary = { ...result, ...ledger.report(at), feedback: ledger.feedback(at).report };
  save(join(root, 'monthly.txt'), monthlyText(summary, at));
  save(
    join(root, 'last-run.json'),
    JSON.stringify({ at, ...summary }, null, 2) + '\n',
  );
  return summary;
}

if (import.meta.main) {
  process.umask(0o077);
  const args = process.argv.slice(2);
  const install =
    args[0] === '--install-connection' &&
    args.length === 2 &&
    !args[1].startsWith('-');
  const flags = new Set(install ? [] : args);
  const root = join(
    homedir(),
    'Library',
    'Application Support',
    'Noah',
    'avokado-orders',
  );
  if (
    (!install &&
      args.some(
        (a) =>
          ![
            '--watch',
            '--cardputer',
            '--unattended',
            '--status',
            '--live',
            '--inbox',
            '--scheduled',
            '--connection',
          ].includes(a),
      )) ||
    (!install &&
      args.some((a) =>
        ['--status', '--connection', '--scheduled', '--cardputer', '--unattended'].includes(a),
      ) &&
      args.length !== 1)
  )
    throw Error(
      '引数は --unattended、--cardputer、--install-connection <file>、--status、--connection、--scheduled または --watch、--inbox、--live の組合せです。省略時は公開募集を1回確認します。',
    );
  const ledger = journal(root, { readOnly: flags.has('--status') });
  const control = new AbortController();
  const signal = control.signal;
  for (const event of ['SIGINT', 'SIGTERM'])
    process.once(event, () => control.abort());
  try {
    if (flags.has('--status')) {
      const now = Date.now();
      console.log(JSON.stringify({ ...ledger.report(now), feedback: ledger.feedback(now).report }, null, 2));
    }
    else {
      const mode = install
        ? 'install'
        : flags.has('--live')
          ? 'live'
          : flags.has('--scheduled') || flags.has('--unattended')
            ? 'scheduled'
            : flags.has('--connection')
              ? 'check'
              : null;
      const { infer } = operationRunner({ localOnly: true });
      do {
        const summary = await cycle({
          root,
          ledger,
          signal,
          infer,
          mode,
          register: registerBuild,
          unattended: flags.has('--unattended'),
          cardputer: flags.has('--cardputer') || flags.has('--unattended') ? relay : null,
          manifest: install ? args[1] : undefined,
          scan: !flags.has('--inbox'),
        });
        console.log(
          JSON.stringify(summary, null, mode === 'check' ? 2 : undefined),
        );
        if (!flags.has('--watch') || summary.stopped) break;
        await sleep(15 * 60 * 1000, undefined, { signal });
      } while (!signal.aborted);
    }
  } catch (e) {
    if (!signal.aborted) throw e;
  } finally {
    ledger.close();
  }
}
