/**
 * 本人の料金（task 113）。つなげるカードの数を、無料 6・有料 50 にする時に使う（docs/noah/spec-110-shelf.md の 8 章）。
 *
 * 払い方は 2026-11-22 に本人が決めた: 有料の分は、月額ではなく、Agent の利益のうちの本人の分から差し引く（docs/noah/spec-110-shelf.md の 8 章）。
 * 値段と、差し引く仕組み（本人の分の台帳）ができるまで、読み方（NOAH_PLAN_SOURCE）は置かない。
 * 読み方が無い間は、切り替え NOAH_PLAN_LIMITS を開けても、料金ごとの数は使わない（全員を無料に倒さない。今の上限 50 のまま）。
 * 決まったら、ここの 1 か所に、本人の分の台帳から有料かを読む関数を置く（利用者から月額を取る型は作らない）。
 *
 * 2026-12-13（task 279）の本人の決定: 有料は「eSIM（月 800 円）の人」。有料かどうかは、定期便の台帳か、eSIM の利用権の、どちらかが真なら真（noahPlanSourceWithEsim）。
 * 切り替え NOAH_PLAN_LIMITS は、今のまま閉じておく（開けるのは本人）。
 */
import type { IntakeDependencies } from './noah-intake-sync.ts';
import { NOAH_DEVICE_ACTIVE, NOAH_PLAN_CARDS, type NoahDeviceActive, type NoahDeviceKind, type NoahPlan } from './noah-shelf.ts';

/** 本人が有料なら true、無料なら false。今は読めない（台帳が開いていない）なら null で、読み方が無い時と同じに扱う（料金ごとの数を使わない）。 */
export type NoahPlanSource = (owner: string) => Promise<boolean | null>;
/** 料金ごとの数を使うか（切り替え）と、本人の料金の読み方。deviceActive は、試験が仮の数を渡す所（本番は渡さず、NOAH_DEVICE_ACTIVE を使う）。 */
export type NoahPlanLimits = { open: boolean; source: NoahPlanSource | null; deviceActive?: NoahDeviceActive };

/** 本人が決めるまで、置かない。 */
export const NOAH_PLAN_SOURCE: NoahPlanSource | null = null;

/** 料金ごとの数を使うのは、切り替えが開いていて、読み方がある時だけ。 */
export const noahPlanActive = (limits: NoahPlanLimits | undefined): limits is { open: true; source: NoahPlanSource } => !!limits && limits.open && limits.source !== null;

/**
 * 有料の読み方に、eSIM の利用権を足す。どちらかが真なら true。
 * - eSIM の利用権があれば、定期便の台帳が読めなくても（null・読み方なし・失敗しても）true。
 * - eSIM の利用権が無い時は、定期便の台帳の答えをそのまま返す。定期便の台帳が読めない・無い時は null（全員を無料に倒さない。上の決まりのとおり）。
 * - eSIM の利用権を読めなかった時（表が無い・失敗）は、利用権が無い物として扱う（定期便の答えを返す）。
 */
export function noahPlanSourceWithEsim(teikibin: NoahPlanSource | null, hasEsim: (owner: string) => Promise<boolean>): NoahPlanSource {
  return async (owner) => {
    let esim = false;
    try { esim = await hasEsim(owner); } catch { esim = false; }
    if (esim) return true;
    if (!teikibin) return null;
    return teikibin(owner);
  };
}

/** 本人の料金。読み方が今は読めない時は null（呼ぶ側は、料金ごとの数を使わない）。 */
export async function noahPlanOf(source: NoahPlanSource, owner: string): Promise<NoahPlan | null> {
  const paid = await source(owner);
  return paid === null ? null : paid ? 'paid' : 'free';
}

/** 「つながっているもの」の見出しに添える文。 */
export const noahPlanCardsText = (live: number, plan: NoahPlan) => (NOAH_PLAN_CARDS[plan] === null ? `${live} 個（上限なし）` : `${NOAH_PLAN_CARDS[plan]} 個のうち ${live} 個`);

/**
 * つないでいるカードの数（docs/contracts/noah-shelf-queries-v1.sql の live_cards。:owner を ? に置き換えただけ）。同じカードの中の接続は、1 と数える。
 */
export const NOAH_LIVE_CARDS = `SELECT COUNT(DISTINCT COALESCE(p.package_id, c.id)) AS live_cards
  FROM noah_connections c LEFT JOIN noah_package_connections p ON p.connection_id = c.id
 WHERE c.owner_id = ? AND c.disconnected_at IS NULL`;
/** 本人が、そのカードの中で、もう切っていない接続を持っているか（あれば、新しい接続はカードの数を増やさない）。 */
export const NOAH_SAME_PACKAGE = `SELECT 1 AS ok FROM noah_package_connections p JOIN noah_connections c ON c.id = p.connection_id
 WHERE c.owner_id = ? AND c.disconnected_at IS NULL AND p.package_id = ? LIMIT 1`;
/** カードから始めた接続か: そのカードが確かめた物で、この系列を工程に持つ時だけ、カードの中の接続として数える。 */
export const NOAH_CARD_OF_FAMILY = `SELECT 1 AS ok FROM noah_package_steps s JOIN noah_packages p ON p.id = s.package_id
 WHERE s.package_id = ? AND s.kind = 'family' AND s.ref = ? AND p.status = 'verified' LIMIT 1`;

// ---------------------------------------------------------------------------
// 1 台で同時に動かせる Agent の数（端末の種類ごと。W-mii-hardware-4）。切り替えは、料金の数と同じ NOAH_PLAN_LIMITS。
// 数は、実機で測って本人が決めるまで無い（NOAH_DEVICE_ACTIVE が null）。無い間は、数えるだけで、待ちにしない。
// 料金の読み方（source）には依らない。「動いている」は、相手のサーバーで実行中の依頼（noah_asks）を、接続ごとに 1 と数えた物。
// 依頼の行は、どの端末から頼んだかを持たないので、本人の全部の依頼を 1 台の分として数える（仮の決め）。
// ---------------------------------------------------------------------------

/** 登録した端末の記録（取り消していない物）に、マイコンがあるか。種類は、登録の入口が確かめて書く（lib/noah-launch.ts の enroll。今受けるのは Mac だけ）。 */
const NOAH_MAICON_DEVICE = "SELECT 1 AS ok FROM noah_runner_devices WHERE owner_id = ? AND platform = 'maicon' AND revoked_at IS NULL LIMIT 1";
/** 端末の種類と上限。切り替えが閉じている時は null（数えない）。limit が null の時は、数がまだ決まっていない。画面が送った値は使わない。記録が無い時・読めない時は phone。 */
export async function noahDeviceActive(db: IntakeDependencies['db'], limits: NoahPlanLimits | undefined, owner: string): Promise<{ device: NoahDeviceKind; limit: number | null } | null> {
  if (limits?.open !== true) return null;
  let device: NoahDeviceKind = 'phone';
  try { if (await db.prepare(NOAH_MAICON_DEVICE).bind(owner).first()) device = 'maicon'; } catch { /* phone として扱う。 */ }
  return { device, limit: (limits.deviceActive ?? NOAH_DEVICE_ACTIVE)[device] };
}
/** 待ちにする時に使う上限。切り替えが閉じている時と、その端末の数がまだ決まっていない時は null（待ちにしない）。 */
export async function noahDeviceLimit(db: IntakeDependencies['db'], limits: NoahPlanLimits | undefined, owner: string): Promise<number | null> {
  return (await noahDeviceActive(db, limits, owner))?.limit ?? null;
}

/** 今動いている Agent の数。? は、本人・実行の場がまだあると見る lease の下限。 */
export const NOAH_ACTIVE_LIVE = "SELECT COUNT(DISTINCT connection_id) AS live FROM noah_asks WHERE owner_id = ? AND finished_at IS NULL AND state = 'running' AND lease_until >= ?";
// A provider that asked Noah to wait cannot run a queued ask yet.
function providerReady(host: 'o.host' | 'noah_asks.host') {
  return `NOT EXISTS (SELECT 1 FROM noah_probe_hosts h WHERE h.host=${host} AND h.not_before>?)`;
}
export const NOAH_QUEUED_HOST_READY = providerReady('noah_asks.host');

/** ほかの Agent のうち、動いている物と、今動き始められる待ちの数。引数は lease の下限、受付の下限、現在時刻。 */
const others = (owner: string, connection: string, before = '') => `(SELECT COUNT(DISTINCT o.connection_id) FROM noah_asks o
  WHERE o.owner_id = ${owner} AND o.connection_id <> ${connection} AND o.finished_at IS NULL
    AND ((o.state = 'running' AND o.lease_until >= ?) OR (o.state = 'queued' AND o.stop_requested = 0 AND o.created_at >= ?
      AND ${providerReady('o.host')}${before})))`;
/**
 * 先に受け付けた待ちは、提供元が再試行を待つよう指定している間だけ、順番を譲る。
 * その Agent がもう動いている時は 0（動く Agent の数が増えない）。引数は lease の下限、lease の下限、受付の下限、現在時刻。
 */
export const NOAH_ACTIVE_AHEAD = `(CASE WHEN EXISTS (SELECT 1 FROM noah_asks r WHERE r.owner_id = noah_asks.owner_id AND r.connection_id = noah_asks.connection_id
  AND r.finished_at IS NULL AND r.state = 'running' AND r.lease_until >= ?) THEN 0 ELSE ${others('noah_asks.owner_id', 'noah_asks.connection_id', ' AND (o.created_at < noah_asks.created_at OR (o.created_at = noah_asks.created_at AND o.id < noah_asks.id))')} END)`;
/** 行を入れる前に見る、ほかの Agent の数。? の先頭の 2 つは、本人・接続。 */
export const NOAH_ACTIVE_OTHERS = others('?', '?');
