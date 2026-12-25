// Offline only. No USB/BLE access, activation material, network or device privileges.
import { pathToFileURL } from 'node:url';
import { EsimBootstrap, FixtureEsimProvider } from './core.mjs';

function requireTrace(ok) {
  if (!ok) throw Error('試験用の単一プロファイルで、追加・有効・無効・削除の順に4回分の一覧を確認してください。');
}

// One lpac profile list result per line from an otherwise empty test card.
// Identifiers are compared in memory, never emitted or copied to the fixture.
export async function replayTestEuicc(input) {
  requireTrace(typeof input === 'string' && Buffer.byteLength(input) <= 512 * 1024);
  const rows = input.trim().split(/\r?\n/);
  requireTrace(rows.length === 4);
  let binding;
  const states = ['issued', 'enabled', 'disabled', 'deleted'];
  for (const [i, row] of rows.entries()) {
    let result;
    try { result = JSON.parse(row); } catch { requireTrace(false); }
    const data = result?.payload?.data;
    requireTrace(result?.type === 'lpa' && result.payload?.code === 0 &&
      Array.isArray(data) && data.length === (i === 3 ? 0 : 1));
    if (i === 3) break;
    const profile = data[0];
    requireTrace(typeof profile?.iccid === 'string' && /^\d{18,20}$/.test(profile.iccid) &&
      typeof profile.isdpAid === 'string' && /^(?:[a-fA-F0-9]{2}){5,16}$/.test(profile.isdpAid) &&
      typeof profile.profileState === 'string' && profile.profileState.toLowerCase() === (i === 1 ? 'enabled' : 'disabled'));
    const identity = profile.iccid + '/' + profile.isdpAid.toUpperCase();
    binding ??= identity;
    requireTrace(binding === identity);
  }
  const provider = new FixtureEsimProvider(':memory:');
  const service = new EsimBootstrap({ filename: ':memory:', provider });
  try {
    const owner = 'test-lab';
    const { id } = service.createFixtureEnrollment(owner, 'esp32-test', 'developer');
    const receipt = await service.provision(owner, id);
    const observed = [receipt.state];
    for (const state of states.slice(1)) {
      provider.setState(id, state);
      observed.push((await service.reconcile(owner, id)).state);
    }
    requireTrace(observed.every((state, index) => state === states[index]));
    return { mode: 'host-fixture-only', observed, realEsimIssued: false, installProof: false, entitled: false, charged: false };
  } finally {
    service.close();
    provider.close();
  }
}

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
  try {
    requireTrace(process.argv.length === 3 && process.argv[2] === '--test-card');
    let trace = '';
    for await (const chunk of process.stdin.setEncoding('utf8')) {
      trace += chunk;
      requireTrace(trace.length <= 512 * 1024);
    }
    console.log(JSON.stringify(await replayTestEuicc(trace)));
  } catch {
    console.error('試験専用。--test-card と4件のプロファイル一覧を確認してください。');
    process.exitCode = 1;
  }
}
