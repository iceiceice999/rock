import { OWNER_SCOPE_HEADER } from './owner-intent.ts';
import { validEveMessages, type EveChatMessage } from './eve-chat.ts';

export const EVE_TELEGRAM_DEVICE_ENDPOINT = '/api/eve/telegram/device';
export const EVE_TELEGRAM_DEVICE_POLL_MS = 7_000;

type TalkResult = { reply?: unknown };
type DeviceAction = 'claim' | 'finish' | 'fail';

export type EveTelegramDeviceJob = {
  ticket: string;
  messages: EveChatMessage[];
};

export type EveTelegramDeviceClient = {
  stop: () => void;
};

export type EveTelegramDeviceStatus =
  | 'waiting' | 'generating' | 'saved' | 'retrying' | 'failed' | 'unconfirmed' | 'disconnected';

export type EveTelegramDeviceClientOptions = {
  onStatus?: (status: EveTelegramDeviceStatus) => void;
  ownerScope: string;
  version: string;
  talk: (messages: EveChatMessage[], options: { signal: AbortSignal }) => Promise<TalkResult>;
  /** Do not claim another job while the page is using the same browser model. */
  canClaim?: () => boolean;
  /** The selected local model can be turned off while a poll is waiting. */
  isReady?: () => boolean;
  onBusy?: (busy: boolean) => void;
  onError?: () => void;
  fetch?: typeof fetch;
  intervalMs?: number;
  setTimeout?: typeof globalThis.setTimeout;
  clearTimeout?: typeof globalThis.clearTimeout;
};

type DeviceResponse = { job: EveTelegramDeviceJob | null };

const isRecord = (value: unknown): value is Record<string, unknown> =>
  !!value && typeof value === 'object';

function readJob(value: unknown): EveTelegramDeviceJob | null | undefined {
  if (!isRecord(value) || !Object.hasOwn(value, 'job')) return undefined;
  if (value.job === null) return null;
  if (!isRecord(value.job) || typeof value.job.ticket !== 'string' ||
    value.job.ticket.length < 1 || value.job.ticket.length > 200 ||
    !validEveMessages(value.job.messages)) return undefined;
  return { ticket: value.job.ticket, messages: value.job.messages };
}

function readReply(value: TalkResult): string | null {
  if (typeof value.reply !== 'string') return null;
  const reply = value.reply.trim();
  return reply && reply.length <= 1600 ? reply : null;
}

async function readJson(response: Response): Promise<unknown> {
  return await response.json().catch(() => null);
}

/**
 * Poll the owner-scoped Telegram local queue from an already-enabled browser
 * model. This client never stores a job or a reply; the server owns the ticket
 * lease, expiry, interruption and duplicate protection.
 */
export function createEveTelegramDeviceClient(options: EveTelegramDeviceClientOptions): EveTelegramDeviceClient {
  const fetcher = options.fetch ?? globalThis.fetch.bind(globalThis);
  const wait = options.setTimeout ?? globalThis.setTimeout;
  const cancelWait = options.clearTimeout ?? globalThis.clearTimeout;
  const intervalMs = Math.min(10_000, Math.max(5_000, options.intervalMs ?? EVE_TELEGRAM_DEVICE_POLL_MS));
  let stopped = false;
  let timer: ReturnType<typeof globalThis.setTimeout> | undefined;
  let active: AbortController | null = null;
  let working = false;
  let retries = 0;
  const report = (status: EveTelegramDeviceStatus) => { if (!stopped) options.onStatus?.(status); };
  // Retain the same one-use receipt only until the claim response arrives.
  // It must not survive a page reload or be reused after starting inference.
  let receipt = crypto.randomUUID();

  const ready = () => options.isReady?.() !== false;
  const allowed = () => options.canClaim?.() !== false;

  function schedule() {
    if (stopped || timer !== undefined) return;
    timer = wait(() => {
      timer = undefined;
      void poll();
    }, Math.min(60_000, intervalMs * 2 ** retries));
  }

  async function post(action: DeviceAction, signal: AbortSignal | undefined, ticket?: string, reply?: string) {
    const body: Record<string, string> = { action, version: options.version };
    if (action === 'claim') body.receipt = receipt;
    if (ticket !== undefined) body.ticket = ticket;
    if (reply !== undefined) body.reply = reply;
    const response = await fetcher(EVE_TELEGRAM_DEVICE_ENDPOINT, {
      method: 'POST',
      cache: 'no-store',
      headers: { 'Content-Type': 'application/json', [OWNER_SCOPE_HEADER]: options.ownerScope },
      body: JSON.stringify(body),
      signal: signal ? AbortSignal.any([signal, AbortSignal.timeout(20_000)]) : AbortSignal.timeout(20_000),
    });
    const data = await readJson(response);
    if (action === 'claim' && [401, 403, 409].includes(response.status)) {
      report('disconnected');
      stopped = true;
    }
    if (!response.ok) throw Error('telegram-device-request-failed');
    return data;
  }

  async function fail(job: EveTelegramDeviceJob) {
    try {
      await post('fail', undefined, job.ticket);
    } catch {
      // The server expiry/interrupt path remains authoritative. Do not retry a
      // failed or unknown ticket from this tab.
    }
  }

  async function poll() {
    if (stopped || working || !ready() || !allowed()) {
      schedule();
      return;
    }
    const controller = new AbortController();
    active = controller;
    try {
      const data = await post('claim', controller.signal);
      const job = readJob(data);
      if (job === undefined) throw Error('telegram-device-invalid-claim');
      if (retries) report('waiting');
      retries = 0;
      // Web may have started using the model while the request was in flight.
      // Keep the receipt so the same tab can recover its job when free.
      if (job && !stopped && ready() && !allowed()) return;
      receipt = crypto.randomUUID();
      if (!job) return;
      let phase: 'talk' | 'finish' = 'talk';
      working = true;
      options.onBusy?.(true);
      try {
        if (stopped || !ready()) {
          await fail(job);
          return;
        }
        report('generating');
        const result = await options.talk(job.messages, { signal: controller.signal });
        controller.signal.throwIfAborted();
        const reply = readReply(result);
        if (!reply) throw Error('telegram-device-empty-answer');
        if (stopped || !ready()) {
          await fail(job);
          return;
        }
        phase = 'finish';
        const finished = await post('finish', controller.signal, job.ticket, reply);
        if (!isRecord(finished) || finished.ok !== true) throw Error('telegram-device-finish-rejected');
        report('saved');
      } catch {
        // A finish response can be lost after the server accepted the reply;
        // never turn that unknown result into an automatic retry or fail.
        if (phase === 'talk') await fail(job);
        report(phase === 'talk' ? 'failed' : 'unconfirmed');
        if (!stopped) options.onError?.();
      } finally {
        working = false;
        options.onBusy?.(false);
      }
    } catch {
      if (!stopped && !controller.signal.aborted) {
        retries = Math.min(4, retries + 1);
        report('retrying');
        options.onError?.();
      }
    } finally {
      if (active === controller) active = null;
      schedule();
    }
  }

  void poll();
  return {
    stop() {
      if (stopped) return;
      stopped = true;
      if (timer !== undefined) {
        cancelWait(timer);
        timer = undefined;
      }
      active?.abort();
      active = null;
    },
  };
}

export function readEveTelegramDeviceResponse(value: unknown): DeviceResponse | null {
  const job = readJob(value);
  return job === undefined ? null : { job };
}
