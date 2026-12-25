#!/usr/bin/env node
import { pathToFileURL } from 'node:url';

const base = 'https://g.api.soracom.io';
const operations = {
  status: { name: 'getSim', method: 'GET', suffix: '' },
  suspend: { name: 'suspendSim', method: 'POST', suffix: '/suspend' },
  resume: { name: 'activateSim', method: 'POST', suffix: '/activate' },
};
const statuses = new Set(['ready', 'testing', 'active', 'inactive', 'standby', 'suspended', 'terminated', 'shipped']);

function failure(reason, info = {}) {
  return { code: 1, output: { ok: false, reason, ...info } };
}

async function apiFailure(response, info) {
  const body = await response.json().catch(() => null);
  const errorCode = typeof body?.code === 'string' && /^[A-Z]{3}[0-9]{4}$/.test(body.code) ? body.code : undefined;
  return failure('http_error', { ...info, httpStatus: response.status, errorCode });
}

export async function soracomLine(args, { env = process.env, fetcher = globalThis.fetch } = {}) {
  const [action, option, sim, confirm, ...extra] = args;
  if (!Object.hasOwn(operations, action) || option !== '--sim' || !/^\d{18,22}$/.test(sim ?? '') || extra.length ||
    (confirm !== undefined && (confirm !== '--yes-change-line' || action === 'status'))) {
    return { code: 2, output: { ok: false, reason: 'usage' } };
  }

  const operation = operations[action];
  const maskedSim = sim.slice(0, 4) + '…' + sim.slice(-2);
  const info = { operation: operation.name, sim: maskedSim };
  const path = `/v1/sims/${sim}${operation.suffix}`;
  if (operation.method === 'POST' && confirm === undefined) {
    return { code: 0, output: { ok: true, dryRun: true, ...info, method: operation.method, path: `/v1/sims/{sim_id}${operation.suffix}` } };
  }

  const { SORACOM_AUTH_KEY_ID: authKeyId, SORACOM_AUTH_KEY: authKey } = env;
  const missing = authKeyId ? (authKey ? null : 'SORACOM_AUTH_KEY') : 'SORACOM_AUTH_KEY_ID';
  if (missing) return { code: 2, output: { ok: false, reason: 'configuration', field: missing } };
  const request = (url, init) => fetcher(base + url, {
    ...init, redirect: 'error', signal: AbortSignal.timeout(15_000),
  });
  try {
    const auth = await request('/v1/auth', {
      method: 'POST', headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ authKeyId, authKey, tokenTimeoutSeconds: 180 }),
    });
    if (!auth.ok) return apiFailure(auth, { ...info, step: 'auth' });
    const credentials = await auth.json().catch(() => null);
    if (typeof credentials?.apiKey !== 'string' || !credentials.apiKey || typeof credentials?.token !== 'string' || !credentials.token) {
      return failure('invalid_auth_response', info);
    }
    const response = await request(path, {
      method: operation.method,
      headers: { 'X-Soracom-API-Key': credentials.apiKey, 'X-Soracom-Token': credentials.token },
    });
    if (!response.ok) return apiFailure(response, info);
    const body = await response.json().catch(() => null);
    if (!statuses.has(body?.status)) return failure('invalid_status_response', info);
    return { code: 0, output: { ok: true, ...info, status: body.status } };
  } catch {
    return failure('request_failed', info);
  }
}

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
  const { code, output } = await soracomLine(process.argv.slice(2));
  process.exitCode = code;
  process.stdout.write(JSON.stringify(output) + '\n');
}
