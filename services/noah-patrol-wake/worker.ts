import { NOAH_WAKE, noahWakeOutcome, noahWakeSignature, type NoahWakeOutcome } from '../../lib/noah-intake-wake';
// This worker knows only a fixed origin and the wake key. No HTTP entry point or Agent calls.
// Every run writes one line: {"event":"noah-wake","at":<scheduled ms>,"status":<HTTP or 0>,"outcome":"ok"|"closed"|"failed","reason":<code or null>}.
// G4 counts these lines (docs/noah/launch-record.md): a 200 {"disabled":true} run is "closed", never a success, although the run itself does not fail.
const record = (at: number, status: number, outcome: NoahWakeOutcome, reason: 'config' | 'network' | 'http' | 'body' | null) =>
  console.info(JSON.stringify({ event: 'noah-wake', at, status, outcome, reason }));
export default {
  async scheduled(event: ScheduledController, env: { NOAH_ORIGIN?: string; NOAH_PATROL_WAKE_KEY?: string }) {
    const at = typeof event?.scheduledTime === 'number' ? event.scheduledTime : Date.now();
    // The secret may not be installed yet (deployed before `wrangler secret put`): fail with the same clear message, and send nothing.
    if (typeof env.NOAH_ORIGIN !== 'string' || !/^(?:[a-z0-9](?:[a-z0-9-]*[a-z0-9])?\.)+[a-z]{2,}$/i.test(env.NOAH_ORIGIN) || typeof env.NOAH_PATROL_WAKE_KEY !== 'string' || env.NOAH_PATROL_WAKE_KEY.length < NOAH_WAKE.minKeyChars) {
      record(at, 0, 'failed', 'config');
      throw new Error('Invalid Noah wake configuration');
    }
    const timestamp = String(Date.now());
    let response: Response;
    try {
      response = await fetch(`https://${env.NOAH_ORIGIN}${NOAH_WAKE.path}`, {
        method: 'POST', redirect: 'manual', body: '{}', signal: AbortSignal.timeout(55000),
        headers: { 'Content-Type': 'application/json', 'x-noah-time': timestamp, 'x-noah-signature': await noahWakeSignature(env.NOAH_PATROL_WAKE_KEY, timestamp) },
      });
    } catch (error) {
      record(at, 0, 'failed', 'network');
      throw error;
    }
    if (!response.ok) {
      await response.body?.cancel();
      record(at, response.status, 'failed', 'http');
      throw new Error(`Noah wake HTTP ${response.status}`);
    }
    // The web side answers with a few hundred bytes. Anything longer is not its answer (for example a page served at the wrong origin).
    const text = await response.text();
    let body: unknown = null;
    if (text.length <= 4096) {
      try { body = JSON.parse(text); } catch { body = null; }
    }
    const outcome = noahWakeOutcome(response.status, body);
    record(at, response.status, outcome, outcome === 'failed' ? 'body' : null);
    if (outcome === 'failed') throw new Error('Noah wake unexpected response');
  },
};
