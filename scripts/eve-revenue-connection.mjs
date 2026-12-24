// Noah keeps the browser session. This module never opens the seller's documents
// or signs an order. It checks each connection independently before a run.
import { join } from 'node:path';
import { randomUUID } from 'node:crypto';
import { existsSync, writeFileSync } from 'node:fs';
import { homedir } from 'node:os';
import { readSeller } from '../toolkits/noah-coconala/account.mjs';
import {
  readInput,
  save,
  trustFor,
  day,
  issuer,
  digest,
} from './eve-revenue-orders.mjs';
import { NOAH_ACCOUNTS, noahEarnRule } from '../lib/noah-business.ts';

const here = join(
  homedir(),
  'Library',
  'Application Support',
  'Noah',
  'coconala',
);
const desk = NOAH_ACCOUNTS.find((a) => a.id === 'coconala');
function permitRoute(route, now) {
  return ['apply', 'deliver'].every(
    (op) =>
      !['unknown', 'forbidden'].includes(
        noahEarnRule(desk, op, route, day(now)),
      ),
  );
}

export function connectionRequest(root, ledger) {
  const file = join(root, 'connection-request.json');
  const device = ledger.report(Date.now()).device;
  const request = readInput(file);
  const expected = {
    version: 1,
    site: desk.id,
    device,
    challenge: request?.challenge ?? randomUUID(),
    keyFormat: 'Ed25519 SPKI PEM',
    issuer,
  };
  if (!request)
    writeFileSync(file, JSON.stringify(expected, null, 2) + '\n', {
      mode: 0o600,
      flag: 'wx',
    });
  else if (
    typeof request.challenge !== 'string' ||
    !/^[a-f0-9-]{36}$/.test(request.challenge) ||
    digest(request) !== digest(expected)
  )
    throw Error('初回の接続依頼を確認してください');
  return expected;
}

// Enrollment is an operator action, never performed by scanning an inbox.
// The request identifies the desk. The operator must authenticate the key sources separately.
export async function installConnection(options) {
  const {
    root,
    ledger,
    manifest,
    profile = here,
    inspect = readSeller,
    clock = Date.now,
  } = options;
  const path = join(root, 'keys.json');
  const blocked = () =>
    existsSync(join(root, 'STOP')) || ledger.report(clock()).linked;
  if (blocked()) throw Error('停止中または登録済みです');
  const request = connectionRequest(root, ledger);
  const cfg = readInput(manifest);
  const { device, challenge, site, ...config } = cfg ?? {};
  if (
    device !== request.device ||
    site !== request.site ||
    challenge !== request.challenge ||
    typeof config.scheduled !== 'boolean' ||
    Object.keys(config).length !== 7
  )
    throw Error('このMacの接続依頼と対応しません');
  const trust = trustFor(config);
  for (const [id, key] of Object.entries(trust.keys)) {
    const pem = key.export({ type: 'spki', format: 'pem' });
    if (config[id].trim() !== pem.trim())
      throw Error('各発行元の公開鍵だけを登録してください');
    config[id] = pem;
  }
  if (!permitRoute(trust.route, clock()))
    throw Error('この経路は利用条件を確認できません');
  const account = await inspect(profile, {
    seller: trust.seller,
    rooms: new Set(),
  });
  if (account.session !== 'matched' || blocked())
    throw Error('出品者を確認できないか、接続が停止されました');
  // Resume an interrupted first install only after rechecking the same manifest and account.
  if (existsSync(path)) {
    const previous = readInput(path);
    if (digest(previous) !== digest(config))
      throw Error('初回登録中の設定と異なります');
  } else {
    writeFileSync(path, JSON.stringify(config, null, 2) + '\n', {
      flag: 'wx',
      mode: 0o600,
    });
  }
  ledger.bind(trust);
  return { installed: true, scheduled: config.scheduled, sendEnabled: false };
}

export function configuration(root, ledger) {
  try {
    const config = readInput(join(root, 'keys.json'));
    if (!config) return { keys: 'missing' };
    const trust = trustFor(config);
    if (!ledger.report(Date.now()).linked) return { keys: 'not_enrolled' };
    if (!ledger.identityMatches(trust)) return { keys: 'changed' };
    return { keys: 'configured', trust, scheduled: config.scheduled === true };
  } catch {
    return { keys: 'invalid' };
  }
}

export async function checkConnection({
  root,
  ledger,
  profile = here,
  inspect = readSeller,
  mode = 'check',
  clock = Date.now,
}) {
  const configured = configuration(root, ledger);
  const { keys, trust, scheduled } = configured;
  const rooms = new Set(
    ledger
      .rows()
      .filter((row) => ['delivered', 'accepted'].includes(row.state))
      .map((row) => row.room),
  );
  const stop = () => existsSync(join(root, 'STOP'));
  const result = {
    checkedAt: clock(),
    keys,
    session: 'unchecked',
    identity: 'unknown',
    bank: 'unknown',
    revenue: 'unchecked',
    csv: 'unchecked',
    sales: [],
    sendEnabled: false,
  };
  const stopped = () => {
    const report = {
      ...result,
      sendEnabled: false,
      reason: 'stopped',
      sales: [],
    };
    save(join(root, 'connection.json'), JSON.stringify(report, null, 2) + '\n');
    return { report };
  };
  if (stop()) return stopped();
  if (keys === 'missing' && !ledger.report(clock()).linked)
    connectionRequest(root, ledger);
  const account =
    mode === 'scheduled' && (!trust || !scheduled)
      ? { session: 'unchecked' }
      : await inspect(profile, { seller: trust?.seller, rooms });
  Object.assign(result, account);
  const ok = account.session === 'matched' && keys === 'configured';
  const permitted = ok && permitRoute(trust.route, clock());
  const requested = mode === 'live' || (mode === 'scheduled' && scheduled);
  const proofReader = ok && requested && permitted;
  // Account labels can block a send. They cannot confer authorization or prove a deposit.
  // The broker still has to approve every specific operation, including the final bytes.
  const pause = ledger.paused();
  const reason = stop()
    ? 'stopped'
    : keys !== 'configured'
      ? 'keys_' + keys
      : !ok
        ? account.session
        : !permitted
          ? 'route_unavailable'
          : !requested
            ? 'observation_only'
            : account.identity !== 'approved_displayed'
              ? 'identity_unconfirmed'
              : account.bank !== 'registered_displayed'
                ? 'bank_unconfirmed'
                : pause
                  ? 'unconfirmed_sends'
                  : 'awaiting_signed_actions';
  result.reason = reason;
  result.sendEnabled = reason === 'awaiting_signed_actions';
  if (!ok) result.sales = [];
  if (stop()) return stopped();
  save(join(root, 'connection.json'), JSON.stringify(result, null, 2) + '\n');
  return { report: result, trust: proofReader ? trust : null };
}

export function beforeSending(root, ledger, trust, mode) {
  const current = configuration(root, ledger);
  if (
    current.trust?.pin !== trust.pin ||
    (mode === 'scheduled' && !current.scheduled) ||
    existsSync(join(root, 'STOP'))
  )
    throw Error('Noahの接続または委任が変更されました。');
}
