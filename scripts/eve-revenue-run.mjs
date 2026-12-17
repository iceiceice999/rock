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
import { search } from './eve-revenue-factory.mjs';
import { operationRunner } from './eve-operation.mjs';
import {
  advance,
  day,
  journal,
  offerFor,
  readInput,
  save,
  trustFor,
} from './eve-revenue-orders.mjs';

async function macConnector() {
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
    async send(id, action, file, seller, validate) {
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
  const lock = new DatabaseSync(join(options.root, 'cycle.sqlite'));
  try {
    try {
      lock.exec('BEGIN EXCLUSIVE');
    } catch (e) {
      if (e.errcode === 5) return { busy: true };
      throw e;
    }
    return await runCycle(options);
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
  read = readCoconalaPublicPage,
  clock = Date.now,
}) {
  const refresh = async (url) =>
    offerFor(readCoconalaRequest(await read(url), url), day(clock()));
  const result = { added: [], skipped: [], held: [] };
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
        prepare: offerFor,
      });
      result.discovery = counts;
      for (const offer of results.sort(
        (a, b) => (b.projected ?? 0) - (a.projected ?? 0),
      )) {
        if (offer.skip)
          result.skipped.push({ id: offer.source.id, reasons: offer.skip });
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
      if (applies >= 7 && ['proposal', 'trial'].includes(r.state)) continue;
      const before = r.applied;
      try {
        await advance(r, {
          ledger,
          root,
          signal,
          infer,
          connector,
          trust,
          refresh,
          clock,
        });
      } finally {
        if (!before && r.applied) applies++;
      }
    } catch {
      signal.throwIfAborted();
      result.held.push({ id: r.id, state: r.state });
    }
  }
  const summary = { ...result, ...ledger.report(clock()) };
  save(
    join(root, 'last-run.json'),
    JSON.stringify({ at: clock(), ...summary }, null, 2) + '\n',
  );
  return summary;
}

if (import.meta.main) {
  process.umask(0o077);
  const args = process.argv.slice(2);
  const flags = new Set(args);
  const root = join(
    homedir(),
    'Library',
    'Application Support',
    'Noah',
    'avokado-orders',
  );
  if (
    args.some(
      (a) => !['--watch', '--status', '--live', '--inbox'].includes(a),
    ) ||
    (flags.has('--status') && args.length !== 1)
  )
    throw Error(
      '引数は --status または --watch、--inbox、--live の組合せです。省略時は公開募集を1回確認します。',
    );
  const ledger = journal(root);
  const control = new AbortController();
  const signal = control.signal;
  for (const event of ['SIGINT', 'SIGTERM'])
    process.once(event, () => control.abort());
  let connector;
  try {
    if (flags.has('--status'))
      console.log(JSON.stringify(ledger.report(Date.now()), null, 2));
    else {
      const live = flags.has('--live');
      const trust = live ? trustFor(readInput(join(root, 'keys.json'))) : null;
      if (trust) {
        ledger.bind(trust);
        connector = await macConnector();
      }
      const { infer } = operationRunner({ localOnly: true });
      do {
        const summary = await cycle({
          root,
          ledger,
          signal,
          infer,
          connector,
          trust,
          scan: !flags.has('--inbox'),
        });
        console.log(JSON.stringify(summary));
        if (!flags.has('--watch') || summary.stopped) break;
        await sleep(15 * 60 * 1000, undefined, { signal });
      } while (!signal.aborted);
    }
  } catch (e) {
    if (!signal.aborted) throw e;
  } finally {
    connector?.close();
    ledger.close();
  }
}
