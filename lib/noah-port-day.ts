// 寄港日（お金が実際に動く日）の計算。設計: docs/noah/pass-cabin-ark-20261213.md の 5.1。
// 寄港日は、月ごとに、運営だけが知る種（環境の秘密の値 NOAH_PORT_DAY_SEED）と「年-月」から、鍵つきのハッシュで決める 1 日。
// その日の UTC の 0 時から 48 時間。種を知らない人は、前もって計算できない（理由は 2026-12-11 の本人の言葉「16日に固定しとったら…やられる」）。
// 最初に日を知らせる時に、その月の日を表 noah_port_days に 1 行で残す。その後は、種を替えても、その月の日は変わらない。
// 種が無い・弱い時と、表がまだ無い時は、寄港日が来ない。払い出しは閉じたまま（固定の日などには戻さない）。
// 開く 72 時間前までは、日を外へ返さない。画面・API・運営の返事に出す時は、必ず notice か closedReason を通す。
// このファイルは秘密を扱うので、画面の部品（components/）からは、型と数だけを使う。

/** 寄港日の長さ。候補の数なので、ここ 1 か所で変えられる。 */
export const NOAH_PORT_DAY_HOURS = 48;
/** 日を知らせ始める時（開く何時間前か）。候補の数。 */
export const NOAH_PORT_DAY_NOTICE_HOURS = 72;
/** 2 回目の知らせを出す時（開く何時間前か）。候補の数。 */
export const NOAH_PORT_DAY_REMIND_HOURS = 24;
/** 知らせを出す時刻から、最初の判定がこれより遅れたら、その日にはせず、後の日へ回す（毎分の合図の遅れだけを許す）。候補の数。 */
export const NOAH_PORT_DAY_LATE_HOURS = 1;
/** 表の day がこの数の行は、「この月の寄港日は無し」。 */
const NONE_DAY = 1;
/** 寄港日にできる、月の中の最初の日と最後の日（UTC）。月の初めと終わりを避けるのは、締めと重ねないため。候補の数。 */
export const NOAH_PORT_DAY_FIRST = 5;
export const NOAH_PORT_DAY_LAST = 25;
/** 種の、一番短い字数と、使われている文字の種類の、一番少ない数（同じ文字のくり返しを断る）。作り方: openssl rand -hex 32 */
export const NOAH_PORT_DAY_SEED_MIN = 32;
export const NOAH_PORT_DAY_SEED_KINDS = 8;

const HOUR_MS = 3_600_000;
const DAY_MS = 24 * HOUR_MS;
const TABLE_MISSING = /no such table: (?:main\.)?noah_port_days/iu;

export type NoahPortDayWindow = { opensAt: number; closesAt: number };
/** 外へ返してよい形。知らせる前は、日を入れない。 */
export type NoahPortDayNotice = { announced: false } | ({ announced: true } & NoahPortDayWindow);

function checkMs(ms: number) {
  if (!Number.isFinite(ms)) throw new RangeError('時刻が数ではありません');
}

/** 'YYYY-MM' の次の月の、UTC の 1 日 0 時。 */
function afterMonth(month: string) {
  const match = /^(\d{4})-(0[1-9]|1[0-2])$/.exec(month);
  if (!match) throw new RangeError('月は YYYY-MM の形で渡してください');
  return Date.UTC(Number(match[1]), Number(match[2]), 1);
}

const nextMonth = (ms: number) => {
  const date = new Date(ms);
  return Date.UTC(date.getUTCFullYear(), date.getUTCMonth() + 1, 1);
};

/** ハッシュの値を、最初の日から最後の日までの 1 日に、かたよりなく割り当てる（割り切れない端の値は使わず、次の 4 バイトを見る）。 */
export function noahPortDayOfDigest(digest: Uint8Array): number {
  const days = NOAH_PORT_DAY_LAST - NOAH_PORT_DAY_FIRST + 1;
  const limit = Math.floor(2 ** 32 / days) * days;
  const view = new DataView(digest.buffer, digest.byteOffset, digest.byteLength);
  let value = 0;
  for (let at = 0; at + 4 <= digest.byteLength; at += 4) {
    value = view.getUint32(at);
    if (value < limit) break;
  }
  return NOAH_PORT_DAY_FIRST + (value % days);
}

/** その月（'YYYY-MM'）を締めた後の寄港日が、いちばん遅い時に開く時刻。種を使わないので、寄港日の手がかりにならない。 */
export function noahPortDayLatestOpen(month: string): number {
  return afterMonth(month) + (NOAH_PORT_DAY_LAST - 1) * DAY_MS;
}

/** 使える種だけを返す。無い・短い・同じ文字のくり返しは null。 */
export function noahPortDaySeed(value: unknown): string | null {
  if (typeof value !== 'string') return null;
  const seed = value.trim();
  return seed.length >= NOAH_PORT_DAY_SEED_MIN && new Set(seed).size >= NOAH_PORT_DAY_SEED_KINDS ? seed : null;
}

/** 寄港日を使えない時に、お金を出す操作を断る文。 */
const notReadyText = {
  no_seed: '寄港日の種（NOAH_PORT_DAY_SEED）が設定されていないため、お金を出す操作は閉じています。',
  no_table: '寄港日の表（noah_port_days）を準備中のため、お金を出す操作は閉じています。',
} as const;
const windowOf = (opensAt: number): NoahPortDayWindow => ({ opensAt, closesAt: opensAt + NOAH_PORT_DAY_HOURS * HOUR_MS });
const monthName = (ms: number) => new Date(ms).toISOString().slice(0, 7);
const monthStart = (ms: number) => Date.UTC(new Date(ms).getUTCFullYear(), new Date(ms).getUTCMonth(), 1);

/** 寄港日の口を作る。seed は環境の値 NOAH_PORT_DAY_SEED。環境の値を読むのは、呼ぶ側（*-server.ts）。 */
export function createNoahPortDay(deps: { seed: unknown; db: Pick<D1Database, 'prepare'> }) {
  const seed = noahPortDaySeed(deps.seed);
  let key: Promise<CryptoKey> | null = null;

  /** 種から決めた、その月（UTC の 1 日 0 時で渡す）の寄港日。 */
  async function seeded(start: number, secret: string): Promise<NoahPortDayWindow> {
    key ??= crypto.subtle.importKey('raw', new TextEncoder().encode(secret), { name: 'HMAC', hash: 'SHA-256' }, false, ['sign']);
    const digest = new Uint8Array(await crypto.subtle.sign('HMAC', await key, new TextEncoder().encode(`noah-port-day|${monthName(start)}`)));
    return windowOf(start + (noahPortDayOfDigest(digest) - 1) * DAY_MS);
  }

  /** 残した行。行が無ければ null、表が無ければ 'missing'。 */
  async function kept(start: number): Promise<NoahPortDayWindow | null | 'missing'> {
    try {
      const row = await deps.db.prepare('SELECT day FROM noah_port_days WHERE month=?').bind(monthName(start)).first<{ day: number }>();
      return row ? windowOf(start + (Number(row.day) - 1) * DAY_MS) : null;
    } catch (error) {
      if (error instanceof Error && TABLE_MISSING.test(error.message)) return 'missing';
      throw error;
    }
  }

  /**
   * その月の寄港日。残した行が勝つ。行が無ければ種から決め、もう知らせる時なら、行に残してから返す（同時に来ても、先に入った 1 行だけ）。
   * まだ知らせていないのに、残りが 72 時間を切っていた時（知らせる前に種を替えた・その月の途中で開けた）は、今から 72 時間以上あとの日に回す。
   * 短い知らせのまま開く事は無い。月の中に窓の 48 時間が入らなければ、「この月は無し」の行を残して、次の月へ回す。
   */
  async function resolve(start: number, ms: number): Promise<NoahPortDayWindow | null> {
    if (seed === null) return null;
    const row = await kept(start);
    if (row === 'missing') return null;
    if (row) return row;
    let day = await seeded(start, seed);
    if (monthStart(ms) !== start || ms < day.opensAt - NOAH_PORT_DAY_NOTICE_HOURS * HOUR_MS) return day;
    if (ms > day.opensAt - (NOAH_PORT_DAY_NOTICE_HOURS - NOAH_PORT_DAY_LATE_HOURS) * HOUR_MS) {
      day = windowOf(Math.ceil((ms + NOAH_PORT_DAY_NOTICE_HOURS * HOUR_MS) / DAY_MS) * DAY_MS);
      if (day.closesAt > nextMonth(start)) day = windowOf(start + (NONE_DAY - 1) * DAY_MS);
    }
    await deps.db.prepare('INSERT INTO noah_port_days (month, day, announced_at) VALUES (?, ?, ?) ON CONFLICT(month) DO NOTHING')
      .bind(monthName(start), new Date(day.opensAt).getUTCDate(), ms).run();
    const written = await kept(start);
    return written === 'missing' ? null : written;
  }

  /** 使えるか。使えない時は理由（種が無い・表がまだ無い）。 */
  async function state(): Promise<'ready' | 'no_seed' | 'no_table'> {
    if (seed === null) return 'no_seed';
    return (await kept(Date.UTC(2000, 0, 1))) === 'missing' ? 'no_table' : 'ready';
  }

  /** ms を含む寄港日。含む寄港日が無ければ、ms より後の最初の寄港日。使えない時は null。日を外へ返す時は、これでなく notice を使う。 */
  async function next(ms: number): Promise<NoahPortDayWindow | null> {
    checkMs(ms);
    const start = monthStart(ms);
    const day = await resolve(start, ms);
    return day && day.closesAt <= ms ? resolve(nextMonth(start), ms) : day;
  }

  /** 今が寄港日の中なら、その寄港日。外なら null。 */
  async function today(ms: number): Promise<NoahPortDayWindow | null> {
    const day = await next(ms);
    return day && day.opensAt <= ms ? day : null;
  }
  const isOpen = async (ms: number) => (await today(ms)) !== null;

  /** その月（'YYYY-MM'）を締めた後の、最初の寄港日（次の月の寄港日）。使えない時は null。 */
  async function forMonth(month: string, ms: number): Promise<NoahPortDayWindow | null> {
    return resolve(afterMonth(month), ms);
  }

  const reveal = (day: NoahPortDayWindow | null, ms: number): NoahPortDayNotice => (
    day && new Date(day.opensAt).getUTCDate() !== NONE_DAY && ms >= day.opensAt - NOAH_PORT_DAY_NOTICE_HOURS * HOUR_MS ? { announced: true, ...day } : { announced: false }
  );
  /** 次の（または今の）寄港日を、外へ返してよい形で。 */
  const notice = async (ms: number) => reveal(await next(ms), ms);
  /** その月を締めた後の寄港日を、外へ返してよい形で。 */
  const noticeForMonth = async (month: string, ms: number) => reveal(await forMonth(month, ms), ms);

  /**
   * 会社からお金を出してよいか。よければ null、だめなら断る文と番号。
   * 種が無い・表がまだ無い時は 503、寄港日の外は 409。知らせる前は、文にも日を入れない。
   */
  async function closedReason(ms: number, text: string): Promise<{ message: string; status: 409 | 503 } | null> {
    const ready = await state();
    if (ready !== 'ready') return { message: notReadyText[ready], status: 503 };
    if (await isOpen(ms)) return null;
    const day = await notice(ms);
    const when = day.announced
      ? `次の寄港日: ${new Date(day.opensAt).toISOString().slice(0, 10)}（UTC）から ${NOAH_PORT_DAY_HOURS} 時間`
      : `次の寄港日は、開く ${NOAH_PORT_DAY_NOTICE_HOURS} 時間前に知らせます。`;
    return { message: `${text}${when}`, status: 409 };
  }

  /**
   * ms を含む寄港日を、残した行だけから読む（書かない）。その月の行が無い時・「この月は無し」の時・使えない時は null。
   * 日を決めて書くのは、知らせの処理（lib/noah-port-day-notify.ts）の側。ほかの道の確かめが、最初の 1 回になって日を決めないための読み方。
   */
  async function keptToday(ms: number): Promise<NoahPortDayWindow | null> {
    checkMs(ms);
    if (seed === null) return null;
    const day = await kept(monthStart(ms));
    if (day === null || day === 'missing' || new Date(day.opensAt).getUTCDate() === NONE_DAY) return null;
    return day.opensAt <= ms && ms < day.closesAt ? day : null;
  }

  /** closedReason と同じ形の答えを、書かずに返す。その月の行がまだ無い時は「閉じている」。日は、文に入れない。 */
  async function keptClosedReason(ms: number, text: string): Promise<{ message: string; status: 409 | 503 } | null> {
    const ready = await state();
    if (ready !== 'ready') return { message: notReadyText[ready], status: 503 };
    if (await keptToday(ms)) return null;
    return { message: `${text}寄港日は、開く ${NOAH_PORT_DAY_NOTICE_HOURS} 時間前に知らせます。`, status: 409 };
  }

  return { seeded: seed !== null, state, next, today, isOpen, forMonth, notice, noticeForMonth, closedReason, keptToday, keptClosedReason };
}

export type NoahPortDay = ReturnType<typeof createNoahPortDay>;
