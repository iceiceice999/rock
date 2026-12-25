/**
 * 端末の Agent が、通信の無い間に「外へ送る工程」をためる箱（R-eve-local-llm-05、W-eve-local-llm-4）。
 * 考える・作る・確かめる工程は端末の中で続け、応募・納品・知らせだけを、ここにためる。
 *
 * 決まり（lib/noah-hands-dispatch.ts・lib/noah-outbox.ts と同じ）:
 * - 同じ物の鍵は（本人・工程・送り先・相手の番号）。1 つの鍵は 1 回だけ。終わった後も鍵を残し、同じ物を受け付けない。
 * - 送る直前に、毎回 `gate`（Broker・手の門・本人の許可）を通す。ためた事は、許可の代わりにならない。門が答えられない時は送らない。
 * - 「送っている」と保存してから送る。結果が分からない物（unknown）は送り直さない。送り先が「届いていない」と答えた時だけ、同じ鍵で送る。
 * - 順番は送り先ごとに守る。失敗した物を、同じ送り先の後ろの物が追い越さない。ほかの送り先は続ける。
 * - 本文は持たない。端末の中の成果の場所（ref）と SHA-256 だけを持つ。
 *
 * ここに、外へ送るコードは無い。送り手・門・保存先は、使う側が渡す。クラウドへの「依頼」の送信待ちは components/noah-cloud-offline.ts。
 */

/** 数字は、どれも候補。 */
export const EVE_OFFLINE_OUTBOX_LIMITS = Object.freeze({
  /** ためられる数（本人ごと）。超えた物は断る（古い物を黙って捨てない）。 */
  waiting: 100,
  /** 終わった物も含めた、端末の記録の数と、終わった物の鍵を残す時間（期限がこれより先なら、期限まで残す）。 */
  records: 1000,
  keepMs: 90 * 86_400_000,
  /** 1 回の送信を待つ時間。leaseMs は、これより長くする。 */
  sendMs: 25_000,
  leaseMs: 60_000,
  /** 失敗した後に空ける間（noah-job-fetch: 1 分・5 分・30 分。3 回まで）。 */
  retryMs: Object.freeze([60_000, 5 * 60_000, 30 * 60_000]),
});
const L = EVE_OFFLINE_OUTBOX_LIMITS;

const DEVICE_STEPS = ['think', 'make', 'check'] as const;
const SEND_STEPS = ['apply', 'deliver', 'notify'] as const;
export type EveSendStep = (typeof SEND_STEPS)[number];
/** 端末の中で続ける工程か、外へ送る工程か。知らない工程は、端末の中で勝手に進めないよう send とみなす。 */
export function eveOfflineStep(step: string): 'device' | 'send' {
  return (DEVICE_STEPS as readonly string[]).includes(step) ? 'device' : 'send';
}

export type EveOutboxInput = {
  ownerScope: string;
  step: EveSendStep;
  /** 送り先（売り場など）。 */
  destination: string;
  /** 送り先の中の番号（募集・取引・出来事の番号）。 */
  target: string;
  /** 端末の中の成果の場所と、その中身の SHA-256。送り手は、送る前に中身と照らす。 */
  ref: string;
  sha256: string;
  /** これを過ぎたら送らない時刻（募集の締切など）。 */
  expiresAt: number;
};
export type EveOutboxState = 'waiting' | 'sending' | 'sent' | 'failed' | 'expired' | 'unknown';
export type EveOutboxItem = EveOutboxInput & {
  key: string; seq: number; state: EveOutboxState; attempts: number; nextAt: number; at: number; attemptId?: string; leaseUntil?: number;
};
export type EveOutboxBook = { schema: 'eve-offline-outbox/1'; seq: number; items: EveOutboxItem[]; stopped: { ownerScope: string; destination: string }[] };
/** update は、読む・直す・書くを、ほかの場所と混ざらない 1 つのまとまりで行う。書けなければ投げる。 */
export type EveOutboxStore = { update<T>(edit: (book: EveOutboxBook) => T): Promise<T> };

/** sent: 受け付けられた。rejected: 断られた。retry: 送っていない（一時の失敗）。offline: 送っていない（通信が無い）。投げた時は、結果不明。 */
export type EveSendResult = 'sent' | 'rejected' | 'retry' | 'offline';
export type EveOutboxDeps = {
  store: EveOutboxStore;
  online: () => boolean;
  /** 今ある門。allow の時だけ送る。deny は送らずに閉じる。wait と、投げた時は、送らずに待つ。 */
  gate: (item: EveOutboxItem) => Promise<'allow' | 'deny' | 'wait'>;
  /** item.key を、送り先へ同じ物の鍵として渡す。 */
  send: (item: EveOutboxItem, signal: AbortSignal) => Promise<EveSendResult>;
  /** 結果不明の物が届いたかを読む。分からない間は、その物の期限まで、同じ送り先の後ろの物を待たせる。absent は、送り先が「届いていない」と言い切れる時だけ返す。 */
  check?: (item: EveOutboxItem) => Promise<'sent' | 'absent' | 'unknown'>;
  now?: () => number;
};
export type EveFlushReport = { sent: string[]; failed: string[]; expired: string[]; unknown: string[]; /** この回で止まった送り先（運営と本人に知らせる）。 */ stopped: string[]; offline: boolean; busy: boolean };

export const emptyEveOutboxBook = (): EveOutboxBook => ({ schema: 'eve-offline-outbox/1', seq: 0, items: [], stopped: [] });
export const eveOutboxKey = (input: Pick<EveOutboxInput, 'ownerScope' | 'step' | 'destination' | 'target'>) =>
  JSON.stringify([input.ownerScope, input.step, input.destination, input.target]);

/** 画面に出す数。まだ送っていなくて、期限の前の物だけ。 */
export const eveOutboxWaiting = (book: EveOutboxBook, ownerScope: string, now: number) =>
  book.items.filter(item => item.ownerScope === ownerScope && item.state === 'waiting' && item.expiresAt > now).length;

export function createEveOfflineOutbox(deps: EveOutboxDeps) {
  const { store } = deps, now = deps.now ?? Date.now;
  const finish = (item: EveOutboxItem, state: EveOutboxState) => { item.state = state; item.at = now(); delete item.attemptId; delete item.leaseUntil; };
  const expire = (book: EveOutboxBook, scope: string) => book.items
    .filter(item => item.ownerScope === scope && item.state === 'waiting' && item.expiresAt <= now())
    .map(item => { finish(item, 'expired'); return item.key; });

  /** 間をあけてやり直す。回数を使い切ったら、その送り先を止める。 */
  const again = (item: EveOutboxItem, book: EveOutboxBook, report: EveFlushReport) => {
    finish(item, 'waiting');
    const wait = L.retryMs[item.attempts++];
    if (wait !== undefined) { item.nextAt = now() + wait; return; }
    book.stopped.push({ ownerScope: item.ownerScope, destination: item.destination }); report.stopped.push(item.destination);
  };

  /** 今の状態が from の時だけ直す。ほかの場所が先に進めた物は触らない。 */
  const move = (key: string, from: EveOutboxState, edit: (item: EveOutboxItem, book: EveOutboxBook) => void, attemptId?: string) => store.update(book => {
    const item = book.items.find(entry => entry.key === key);
    if (!item || item.state !== from || (attemptId !== undefined && item.attemptId !== attemptId)) return false;
    edit(item, book); return true;
  });

  async function sendOnce(item: EveOutboxItem): Promise<EveSendResult | 'unknown'> {
    const stop = new AbortController();
    let timer: ReturnType<typeof setTimeout> | undefined;
    try {
      const late = new Promise<'unknown'>(resolve => { timer = setTimeout(() => { stop.abort(); resolve('unknown'); }, L.sendMs); });
      const result = await Promise.race([deps.send(item, stop.signal), late]);
      return ['sent', 'rejected', 'retry', 'offline'].includes(result) ? result : 'unknown';
    } catch { return 'unknown'; } finally { clearTimeout(timer); }
  }

  return {
    /** ためる。same: 同じ物がもうある（state は今の状態。waiting と sending のほかは、もう送る予定が無い）。conflict: 同じ鍵で中身が違う。 */
    async add(input: EveOutboxInput): Promise<'added' | { result: 'same'; state: EveOutboxState } | 'conflict' | 'full' | 'expired'> {
      const text = (value: unknown) => typeof value === 'string' && value.length > 0 && value.length <= 512;
      if (!(SEND_STEPS as readonly string[]).includes(input.step) || ![input.ownerScope, input.destination, input.target, input.ref].every(text)
        || !/^[0-9a-f]{64}$/u.test(input.sha256) || !Number.isSafeInteger(input.expiresAt)) throw Error('外へ送る物を確認できません。');
      return store.update(book => {
        const at = now(), key = eveOutboxKey(input);
        book.items = book.items.filter(item => ['waiting', 'sending', 'unknown'].includes(item.state) || at < Math.max(item.at + L.keepMs, item.expiresAt));
        const old = book.items.find(item => item.key === key);
        if (old) return old.sha256 === input.sha256 ? { result: 'same', state: old.state } : 'conflict';
        if (input.expiresAt <= at) return 'expired';
        if (book.items.length >= L.records || eveOutboxWaiting(book, input.ownerScope, at) >= L.waiting) return 'full';
        const { ownerScope, step, destination, target, ref, sha256, expiresAt } = input;
        book.items.push({ ownerScope, step, destination, target, ref, sha256, expiresAt, key, seq: ++book.seq, state: 'waiting', attempts: 0, nextAt: 0, at });
        return 'added';
      });
    },

    waiting: (ownerScope: string) => store.update(book => eveOutboxWaiting(book, ownerScope, now())),
    list: (ownerScope: string) => store.update(book => structuredClone(book.items.filter(item => item.ownerScope === ownerScope).sort((a, b) => a.seq - b.seq))),

    /** 3 回のやり直しで止まった送り先を、もう一度開ける。 */
    resume: (ownerScope: string, destination: string) => store.update(book => {
      book.stopped = book.stopped.filter(entry => entry.ownerScope !== ownerScope || entry.destination !== destination);
      for (const item of book.items) if (item.ownerScope === ownerScope && item.destination === destination && item.state === 'waiting') { item.attempts = 0; item.nextAt = 0; }
    }),

    /** つながった時に呼ぶ。その本人の物だけを、ためた順に 1 つずつ送る。同時に呼ばれても、送るのは 1 つの場所だけ。 */
    async flush(ownerScope: string): Promise<EveFlushReport> {
      const report: EveFlushReport = { sent: [], failed: [], expired: [], unknown: [], stopped: [], offline: false, busy: false };
      if (!deps.online()) { report.offline = true; return report; }
      const held = new Set<string>();

      // 送っている途中で切れた物は、届いたか分からない。送り直さず、読んで確かめる。
      const doubtful = await store.update(book => {
        for (const item of book.items) if (item.ownerScope === ownerScope && item.state === 'sending' && (item.leaseUntil ?? 0) <= now()) { finish(item, 'unknown'); report.unknown.push(item.key); }
        return structuredClone(book.items.filter(item => item.ownerScope === ownerScope && item.state === 'unknown'));
      });
      if (deps.check) for (const item of doubtful) {
        let answer: 'sent' | 'absent' | 'unknown';
        try { answer = await deps.check(item); } catch { continue; }
        if (answer === 'sent' && await move(item.key, 'unknown', entry => finish(entry, 'sent'))) report.sent.push(item.key);
        if (answer === 'absent') await move(item.key, 'unknown', (entry, book) => again(entry, book, report));
      }

      for (;;) {
        if (!deps.online()) { report.offline = true; return report; }
        const next = await store.update(book => {
          report.expired.push(...expire(book, ownerScope));
          const mine = book.items.filter(item => item.ownerScope === ownerScope);
          if (mine.some(item => item.state === 'sending')) return 'busy';
          for (const entry of book.stopped) if (entry.ownerScope === ownerScope) held.add(entry.destination);
          for (const item of mine.filter(entry => entry.state === 'waiting' || (entry.state === 'unknown' && entry.expiresAt > now())).sort((a, b) => a.seq - b.seq)) {
            if (held.has(item.destination)) continue;
            // 結果不明の物は送らない。届いていなければ先に送り直す物なので、後ろの物に追い越させない。
            if (item.state === 'waiting' && item.nextAt <= now()) return structuredClone(item);
            held.add(item.destination);
          }
          return null;
        });
        if (next === 'busy') { report.busy = true; return report; }
        if (!next) return report;

        let pass: 'allow' | 'deny' | 'wait';
        try { pass = await deps.gate(next); } catch { pass = 'wait'; }
        if (pass === 'deny') { if (await move(next.key, 'waiting', item => finish(item, 'failed'))) report.failed.push(next.key); continue; }
        if (pass !== 'allow') { held.add(next.destination); continue; }

        // 門を待つ間に、期限が過ぎた・ほかの場所が送り始めた時は、取らない。
        const attemptId = crypto.randomUUID();
        const taken = await store.update(book => {
          const item = book.items.find(entry => entry.key === next.key);
          if (!item || item.state !== 'waiting' || item.expiresAt <= now() || book.items.some(entry => entry.ownerScope === ownerScope && entry.state === 'sending')) return null;
          item.state = 'sending'; item.attemptId = attemptId; item.leaseUntil = now() + L.leaseMs; item.at = now();
          return structuredClone(item);
        });
        if (!taken) continue;
        // 保存している間に端末が眠った時は、期限か、送ってよい印が切れている。まだ送っていないので、戻すだけでよい。
        if (now() >= taken.expiresAt || now() >= (taken.leaseUntil ?? 0)) {
          await move(taken.key, 'sending', item => {
            if (item.expiresAt > now()) finish(item, 'waiting'); else { finish(item, 'expired'); report.expired.push(item.key); }
          }, attemptId);
          continue;
        }

        const result = await sendOnce(taken);
        await move(taken.key, 'sending', (item, book) => {
          if (result === 'sent') { finish(item, 'sent'); report.sent.push(item.key); }
          else if (result === 'rejected') { finish(item, 'failed'); report.failed.push(item.key); }
          else if (result === 'unknown') { finish(item, 'unknown'); report.unknown.push(item.key); }
          else if (result === 'retry') again(item, book, report);
          else finish(item, 'waiting');
        }, attemptId);
        if (result === 'retry') held.add(taken.destination);
        if (result === 'offline') { report.offline = true; return report; }
        // 通信が切れたのかもしれない。続けて送ると結果不明が増えるので、この回はここで止める。
        if (result === 'unknown') return report;
      }
    },
  };
}

/** 試験と、保存の要らない場所のための箱。 */
export function memoryEveOutboxStore(book = emptyEveOutboxBook()): EveOutboxStore {
  return { async update(edit) { return edit(book); } };
}

export const EVE_OFFLINE_OUTBOX_KEY = 'eve-offline-outbox-v1';
/** 壊れた記録を「空」と読むと、送った物の鍵を忘れて 2 回送る。読めない時は投げる。 */
export function parseEveOutboxBook(text: string | null): EveOutboxBook {
  if (text === null) return emptyEveOutboxBook();
  const book = JSON.parse(text) as EveOutboxBook;
  if (book?.schema !== 'eve-offline-outbox/1' || !Number.isSafeInteger(book.seq) || !Array.isArray(book.items) || !Array.isArray(book.stopped)) throw Error('送る箱の記録を読めません。');
  return book;
}
type Locks = { request: <T>(name: string, run: () => Promise<T>) => Promise<T> };
/** この端末の保存（localStorage）。別のタブとは Web Locks で 1 つずつ。どちらかが使えない時は、ためたと言わずに投げる。 */
export function deviceEveOutboxStore(env: { storage: () => Pick<Storage, 'getItem' | 'setItem'> | null | undefined; locks: () => Locks | undefined }): EveOutboxStore {
  return {
    async update(edit) {
      const storage = env.storage(), locks = env.locks();
      if (!storage || !locks) throw Error('この端末では、送る箱を使えません。');
      return locks.request(EVE_OFFLINE_OUTBOX_KEY, async () => {
        const before = storage.getItem(EVE_OFFLINE_OUTBOX_KEY), book = parseEveOutboxBook(before);
        const result = edit(book), after = JSON.stringify(book);
        if (after !== before) storage.setItem(EVE_OFFLINE_OUTBOX_KEY, after);
        return result;
      });
    },
  };
}
/** 画面が数だけを読む。読めない時は 0（行を出さない）。 */
export function readEveOutboxWaiting(storage: () => Pick<Storage, 'getItem'> | null | undefined, ownerScope: string, now = Date.now()): number {
  try { return eveOutboxWaiting(parseEveOutboxBook(storage()?.getItem(EVE_OFFLINE_OUTBOX_KEY) ?? null), ownerScope, now); } catch { return 0; }
}
