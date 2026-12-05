/**
 * Noah を 300 人に出す試行（task 114）: 経路の札・入口・段の判定・本人の報告。仕様: docs/noah/trial-300.md の 3・4・5・7・9・11 章。
 *
 * 段の判定と式（NOAH_TRIAL・noahTrialGate・noahTrialReach・noahEarnEstimate・noahTrialVia）は、型契約ごと lib/noah-shelf.ts へ移してある。ここは、表の読み書き。
 * 数えるのは、試行に入った人だけ（noah_trial_entries から引く。接続と依頼の表を、端から読まない）。5 人未満の経路とカードの数は、返さない。
 * 成果は、経路に結んだカードの道具で、試行に入った後に成功した依頼だけを数える（2026-12-04 の既定案。カードを結んでいない経路は、どの道具でもよい）。
 * 300 人の到達は、運営が確定する（確定した人と時刻と、その時の数を残す）。数え直しには理由が要る。定期便は、確定した次の月から（lib/noah-trial-reach.ts）。
 * 本人の報告は、本人が自分で入れる 4 つの数だけ（文章は置かない）。「稼ぐ・仕事を省く」の棚のカードで、そのカードの道具を動かして成果が返った本人だけが入れられる。
 * 報告は集計だけに使い、到達の判定にも、定期便の入金にも使わない（定期便の入金は、台帳の受領番号つきの記録だけ）。
 */
import type { IntakeDb } from './noah-intake-db.ts';
import { NoahAgentError } from './noah-agent-upload.ts';
import { NOAH_TRIAL, noahTrialGate, noahTrialVia, type NoahTrialCounts, type NoahTrialFailing } from './noah-shelf.ts';
import { NOAH_TRIAL_REACH_PEOPLE, noahTrialStartMonthOf } from './noah-trial-reach.ts';

export { NOAH_TRIAL, noahEarnEstimate, noahTrialGate, noahTrialReach, noahTrialVia } from './noah-shelf.ts';
export type TrialDependencies = { db: IntakeDb; now?: () => number };
type Wave = 1 | 2 | 3;
/** 5 人未満の経路とカードの数は、出さない（docs/noah-detailed-design.md 18 章「作る人に見せる最小の人数」と同じ）。 */
export const NOAH_TRIAL_MIN_PEOPLE = 5;
/** カードの ID の形（棚のカード。docs/contracts/noah-shelf-v1.ts の noah-package/1）。 */
export const NOAH_TRIAL_PACKAGE_ID = /^pkg:[a-z0-9][a-z0-9-]{1,62}$/u;

/** 運営の画面と、カードの詳細に出す文（サーバーが作る。画面は、そのまま出す）。 */
export const NOAH_TRIAL_TEXT = {
  done: (wave: number) => `段 ${wave} を終えました`,
  failing: (reason: NoahTrialFailing, have: number, need: number): string => ({
    people: `人数が足りません（成果まで行った人 ${have} / ${need}）`,
    connect: `つながる割合が足りません（${Math.round(NOAH_TRIAL.connect * 100)}% 以上）`,
    first_result: `成果まで行く割合が足りません（${Math.round(NOAH_TRIAL.firstResult * 100)}% 以上）`,
    returned: `また使う割合が足りません（${Math.round(NOAH_TRIAL.returned * 100)}% 以上）`,
  })[reason],
  /** 5 人以上が報告したカードの合計。金額は約束ではなく、測った合計。 */
  summary: (row: { people: number; listed: number; sellers: number; orders: number; netYen: number; minutes: number }) => {
    const head = `報告した ${row.people} 人のうち、出品した ${row.listed} 人・売れた ${row.sellers} 人。`;
    if (row.orders < 1) return head;
    return `${head}1 件の手取りの平均 ¥${Math.round(row.netYen / row.orders).toLocaleString('ja-JP')}・掛けた分の平均 ${Math.round(row.minutes / row.orders)} 分`;
  },
} as const;

/** 問い合わせ（docs/contracts/noah-shelf-queries-v1.sql の trial_totals・trial_funnel・trial_reuse・trial_earn。説明の行を除き、:名前 を ? に置き換えただけ）。 */
const TRIAL_TOTALS = `WITH tp AS (
  SELECT e.owner_id, e.created_at, k.package_id FROM noah_trial_entries e LEFT JOIN noah_trial_channel_packages k ON k.via = e.via WHERE e.wave <= ?
),
tf AS (
  SELECT tp.owner_id, tp.package_id,
         (SELECT MIN(a.finished_at) FROM noah_asks a WHERE a.owner_id = tp.owner_id AND a.created_at >= tp.created_at AND a.state = 'succeeded'
             AND (tp.package_id IS NULL OR EXISTS (SELECT 1 FROM noah_connections c JOIN noah_package_steps s ON s.ref = c.family_key
                   WHERE c.id = a.connection_id AND s.package_id = tp.package_id AND s.kind = 'family' AND s.tool = a.tool))) AS at
    FROM tp
)
SELECT
  (SELECT COUNT(*) FROM tp WHERE EXISTS (SELECT 1 FROM noah_connections c WHERE c.owner_id = tp.owner_id
      AND (tp.package_id IS NULL OR EXISTS (SELECT 1 FROM noah_package_steps s WHERE s.package_id = tp.package_id AND s.kind = 'family' AND s.ref = c.family_key)))) AS pressed,
  (SELECT COUNT(*) FROM tp WHERE EXISTS (SELECT 1 FROM noah_connections c WHERE c.owner_id = tp.owner_id AND c.connected_at IS NOT NULL
      AND (tp.package_id IS NULL OR EXISTS (SELECT 1 FROM noah_package_steps s WHERE s.package_id = tp.package_id AND s.kind = 'family' AND s.ref = c.family_key)))) AS connected,
  (SELECT COUNT(*) FROM tf WHERE tf.at IS NOT NULL) AS first_result,
  (SELECT COUNT(*) FROM tf WHERE EXISTS (SELECT 1 FROM noah_asks b WHERE b.owner_id = tf.owner_id AND b.created_at >= (tf.at / 86400000 + 1) * 86400000
      AND (tf.package_id IS NULL OR EXISTS (SELECT 1 FROM noah_connections c JOIN noah_package_steps s ON s.ref = c.family_key
            WHERE c.id = b.connection_id AND s.package_id = tf.package_id AND s.kind = 'family' AND s.tool = b.tool)))) AS returned`;
const TRIAL_FUNNEL = `WITH tp AS (
  SELECT e.owner_id, e.via, e.created_at, k.package_id FROM noah_trial_entries e LEFT JOIN noah_trial_channel_packages k ON k.via = e.via
)
SELECT tp.via, COUNT(*) AS entered,
       SUM(EXISTS (SELECT 1 FROM noah_connections c WHERE c.owner_id = tp.owner_id AND c.connected_at IS NOT NULL
           AND (tp.package_id IS NULL OR EXISTS (SELECT 1 FROM noah_package_steps s WHERE s.package_id = tp.package_id AND s.kind = 'family' AND s.ref = c.family_key)))) AS connected,
       SUM(EXISTS (SELECT 1 FROM noah_asks a WHERE a.owner_id = tp.owner_id AND a.created_at >= tp.created_at AND a.state = 'succeeded'
           AND (tp.package_id IS NULL OR EXISTS (SELECT 1 FROM noah_connections c JOIN noah_package_steps s ON s.ref = c.family_key
                 WHERE c.id = a.connection_id AND s.package_id = tp.package_id AND s.kind = 'family' AND s.tool = a.tool)))) AS first_result
  FROM tp GROUP BY tp.via HAVING COUNT(*) >= 5 ORDER BY tp.via`;
const TRIAL_REUSE = `WITH tp AS (
  SELECT e.owner_id, e.via, e.created_at, k.package_id FROM noah_trial_entries e LEFT JOIN noah_trial_channel_packages k ON k.via = e.via
),
tf AS (
  SELECT tp.owner_id, tp.via, tp.package_id,
         (SELECT MIN(a.finished_at) FROM noah_asks a WHERE a.owner_id = tp.owner_id AND a.created_at >= tp.created_at AND a.state = 'succeeded'
             AND (tp.package_id IS NULL OR EXISTS (SELECT 1 FROM noah_connections c JOIN noah_package_steps s ON s.ref = c.family_key
                   WHERE c.id = a.connection_id AND s.package_id = tp.package_id AND s.kind = 'family' AND s.tool = a.tool))) AS at
    FROM tp
)
SELECT tf.via, COUNT(*) AS entered, COUNT(tf.at) AS first_result,
       SUM(EXISTS (SELECT 1 FROM noah_asks b WHERE b.owner_id = tf.owner_id AND b.created_at >= (tf.at / 86400000 + 1) * 86400000
           AND (tf.package_id IS NULL OR EXISTS (SELECT 1 FROM noah_connections c JOIN noah_package_steps s ON s.ref = c.family_key
                 WHERE c.id = b.connection_id AND s.package_id = tf.package_id AND s.kind = 'family' AND s.tool = b.tool)))) AS returned
  FROM tf GROUP BY tf.via HAVING COUNT(*) >= 5 ORDER BY tf.via`;
const TRIAL_EARN = `SELECT package_id, COUNT(*) AS people, SUM(listed) AS listed, SUM(sold > 0) AS sellers, SUM(sold) AS orders, SUM(net_yen) AS net_yen, SUM(minutes) AS minutes
  FROM noah_trial_reports GROUP BY package_id HAVING COUNT(*) >= 5 ORDER BY package_id`;
const TRIAL_EARN_ONE = `SELECT package_id, COUNT(*) AS people, SUM(listed) AS listed, SUM(sold > 0) AS sellers, SUM(sold) AS orders, SUM(net_yen) AS net_yen, SUM(minutes) AS minutes
  FROM noah_trial_reports WHERE package_id = ? GROUP BY package_id HAVING COUNT(*) >= 5`;
/** そのカードの、相手のサーバーの工程の道具を、本人が動かして成果が返ったか（成果まで行った本人だけが、報告を入れられる）。 */
const RAN_CARD = `SELECT 1 AS ok FROM noah_package_steps s WHERE s.package_id = ? AND s.kind = 'family' AND EXISTS (
  SELECT 1 FROM noah_asks a JOIN noah_connections c ON c.id = a.connection_id
   WHERE a.owner_id = ? AND c.owner_id = ? AND c.family_key = s.ref AND a.tool = s.tool AND a.state = 'succeeded') LIMIT 1`;
/** 経路に結べるカード: 運営が確かめたカード（verified）で、相手のサーバーで動く工程（family）があるもの。成果は、その工程の系列と道具で数える。 */
const BINDABLE_CARDS = `SELECT p.id, p.package_json FROM noah_packages p WHERE p.status = 'verified'
   AND EXISTS (SELECT 1 FROM noah_package_steps s WHERE s.package_id = p.id AND s.kind = 'family') ORDER BY p.shelf, p.position, p.id LIMIT 200`;
const BINDABLE_CARD = `SELECT 1 AS ok FROM noah_packages p WHERE p.id = ? AND p.status = 'verified'
   AND EXISTS (SELECT 1 FROM noah_package_steps s WHERE s.package_id = p.id AND s.kind = 'family')`;
const REACH_ROWS = 'SELECT seq,kind,pressed,connected,first_result,returned,start_month,previous_start_month,reason,decided_by,decided_at FROM noah_trial_reach';

type TotalsRow = { pressed: number; connected: number; first_result: number; returned: number };
type EarnRow = { package_id: string; people: number; listed: number; sellers: number; orders: number; net_yen: number; minutes: number };
type ReachRow = {
  seq: number; kind: 'confirm' | 'recount'; pressed: number; connected: number; first_result: number; returned: number;
  start_month: string | null; previous_start_month: string | null; reason: string | null; decided_by: string; decided_at: number;
};
/** 経路の札。packageId は、経路に結んだカード（結んでいない経路には、項目が無い）。 */
export type NoahTrialChannel = { via: string; label: string; wave: Wave; createdAt: number; closedAt: number | null; packageId?: string };
export type NoahTrialEarn = { packageId: string; people: number; listed: number; sellers: number; orders: number; netYen: number; minutes: number; summary: string };
export type NoahTrialWaveState = { wave: Wave; people: number; counts: NoahTrialCounts; done: boolean; rates: { connect: number; firstResult: number; returned: number }; text: string[] };
export type NoahTrialReport = { listed: boolean; sold: number; netYen: number; minutes: number; reportedAt: number };
/** 300 人の到達の、1 回の決定（確定か数え直し）。counts は決めた時の数（段 3 まで）。decidedBy は、決めた審査者の本人の印。 */
export type NoahTrialReachDecision = {
  seq: number; kind: 'confirm' | 'recount'; counts: NoahTrialCounts; startMonth: string | null; previousStartMonth: string | null;
  reason: string | null; decidedBy: string; decidedAt: number;
};

const hasControl = (value: string) => Array.from(value).some((ch) => { const code = ch.codePointAt(0) ?? 0; return code < 0x20 || code === 0x7f; });
const whole = (value: unknown, label: string, max: number) => {
  if (typeof value !== 'number' || !Number.isSafeInteger(value) || value < 0 || value > max) throw new NoahAgentError(`${label}は 0〜${max.toLocaleString('ja-JP')} の整数で入れてください。`);
  return value;
};
const earnOf = (row: EarnRow): NoahTrialEarn => {
  const out = { packageId: row.package_id, people: row.people, listed: row.listed, sellers: row.sellers, orders: row.orders, netYen: row.net_yen, minutes: row.minutes };
  return { ...out, summary: NOAH_TRIAL_TEXT.summary(out) };
};
const decisionOf = (row: ReachRow): NoahTrialReachDecision => ({
  seq: row.seq, kind: row.kind, counts: { pressed: row.pressed, connected: row.connected, firstResult: row.first_result, returned: row.returned },
  startMonth: row.start_month, previousStartMonth: row.previous_start_month, reason: row.reason, decidedBy: row.decided_by, decidedAt: row.decided_at,
});
/** 決めた理由（1〜200 字。前後の空白を除く。制御文字は受けない）。required が偽の時は、無くてもよい。 */
function reasonOf(value: unknown, required: boolean): string | null {
  if (!required && (value === undefined || value === null || value === '')) return null;
  const text = typeof value === 'string' ? value.normalize('NFKC').trim() : '';
  if (!text || Array.from(text).length > 200 || hasControl(text)) {
    throw new NoahAgentError(required ? '理由を 1〜200 字で書いてください（最初の確定のほかは、理由を残します）。' : '理由は 1〜200 字で書いてください。');
  }
  return text;
}
/** カードの名前（運営の画面に出す）。読めない時は ID。 */
const titleOf = (id: string, json: string) => {
  try {
    const title = (JSON.parse(json) as { title?: unknown }).title;
    return typeof title === 'string' && title.trim() ? title.trim() : id;
  } catch { return id; }
};

/** 定期便の本人の分と有料の差し引きを始める月（最後の決定の開始の月。確定していない・取り消した時は null）。lib/noah-teikibin-server.ts が締めの判定に使う。 */
export async function noahTrialStartMonth(db: IntakeDb): Promise<string | null> {
  const row = await db.prepare(`${REACH_ROWS} ORDER BY seq DESC LIMIT 1`).first<ReachRow>();
  return row?.start_month ?? null;
}

export function createNoahTrialStore(deps: TrialDependencies) {
  const { db } = deps, now = deps.now ?? Date.now;
  const prepare = (sql: string, ...args: (string | number | null)[]) => db.prepare(sql).bind(...args);
  const channelExists = async (via: string) => !!(await prepare('SELECT 1 AS ok FROM noah_trial_channels WHERE via=?', via).first());

  async function channels(): Promise<NoahTrialChannel[]> {
    const rows = (await prepare(`SELECT c.via,c.label,c.wave,c.created_at,c.closed_at,k.package_id FROM noah_trial_channels c
      LEFT JOIN noah_trial_channel_packages k ON k.via = c.via ORDER BY c.wave,c.via LIMIT 200`).all<{ via: string; label: string; wave: Wave; created_at: number; closed_at: number | null; package_id: string | null }>()).results;
    return rows.map((row) => ({ via: row.via, label: row.label, wave: row.wave, createdAt: row.created_at, closedAt: row.closed_at, ...(row.package_id ? { packageId: row.package_id } : {}) }));
  }

  /** 経路に結べるカード（運営の画面の選ぶ欄）。 */
  async function cards(): Promise<{ id: string; title: string }[]> {
    const rows = (await prepare(BINDABLE_CARDS).all<{ id: string; package_json: string }>()).results;
    return rows.map((row) => ({ id: row.id, title: titleOf(row.id, row.package_json) }));
  }

  /**
   * 経路の札を足す（運営）。札は英小文字・数字・ハイフン。名前は運営の画面にだけ出す。
   * packageId を渡すと、経路にカードを結ぶ（後から変えない）。結んだ経路で入った人は、そのカードの道具の成功だけを成果に数える。
   */
  async function addChannel(via: unknown, label: unknown, wave: unknown, packageId?: unknown) {
    if (typeof via !== 'string' || noahTrialVia(via, [via]) === null) throw new NoahAgentError('札は、英小文字か数字で始めて、英小文字・数字・ハイフンを 40 字までで書いてください。');
    if (typeof label !== 'string' || !label.trim() || Array.from(label).length > 60 || hasControl(label)) throw new NoahAgentError('名前は 1〜60 字で書いてください。');
    if (wave !== 1 && wave !== 2 && wave !== 3) throw new NoahAgentError('段は 1・2・3 のどれかです。');
    let card: string | null = null;
    if (packageId !== undefined) {
      if (typeof packageId !== 'string' || !NOAH_TRIAL_PACKAGE_ID.test(packageId)) throw new NoahAgentError('カードの ID を確認してください。');
      if (!(await prepare(BINDABLE_CARD, packageId).first())) throw new NoahAgentError('経路に結べるのは、運営が確かめたカードで、相手のサーバーで動く工程があるものだけです。');
      card = packageId;
    }
    if (await channelExists(via)) throw new NoahAgentError('同じ札があります。', 409);
    const statements = [prepare('INSERT INTO noah_trial_channels(via,label,wave,created_at,closed_at) VALUES(?,?,?,?,NULL)', via, label.trim(), wave, now())];
    if (card) statements.push(prepare('INSERT INTO noah_trial_channel_packages(via,package_id) VALUES(?,?)', via, card));
    // 札とカードは、1 回の batch で書く（札だけが残って、カードを決めない経路にならないように）。
    try { await db.batch(statements); } catch (error) { if (await channelExists(via)) throw new NoahAgentError('同じ札があります。', 409); throw error; }
    return card ? { via, packageId: card } : { via };
  }
  /** 札を閉じる（運営）。閉じた札のリンクでは、もう入口ができない。入った人の行は残る。 */
  async function closeChannel(via: unknown) {
    if (typeof via !== 'string') throw new NoahAgentError('札を確認してください。');
    const written = await prepare('UPDATE noah_trial_channels SET closed_at=? WHERE via=? AND closed_at IS NULL', now(), via).run();
    if (written.meta.changes !== 1) throw new NoahAgentError('開いている札が見つかりません。', 404);
    return { via };
  }

  /** 本人の入口。運営が登録した、開いている札の時だけ、1 行（もう行がある本人には書かない）。段は、その札の段。 */
  async function enter(owner: string, value: unknown): Promise<{ entered: boolean; already: boolean }> {
    const open = (await prepare('SELECT via FROM noah_trial_channels WHERE closed_at IS NULL LIMIT 200').all<{ via: string }>()).results.map((row) => row.via);
    const via = noahTrialVia(value, open);
    const already = !!(await prepare('SELECT 1 AS ok FROM noah_trial_entries WHERE owner_id=?', owner).first());
    if (!via || already) return { entered: false, already };
    const written = await prepare('INSERT OR IGNORE INTO noah_trial_entries(owner_id,via,wave,created_at) SELECT ?,via,wave,? FROM noah_trial_channels WHERE via=? AND closed_at IS NULL', owner, now(), via).run();
    return { entered: written.meta.changes === 1, already: written.meta.changes !== 1 };
  }
  const entered = async (owner: string) => !!(await prepare('SELECT 1 AS ok FROM noah_trial_entries WHERE owner_id=?', owner).first());

  async function totals(wave: Wave): Promise<NoahTrialCounts> {
    const row = await prepare(TRIAL_TOTALS, wave).first<TotalsRow>();
    // 数は前の段を越えない（依頼は接続から、成果は依頼から）。表を直に書かれた時も、判定が投げないように、前の段の数で切る。
    const pressed = row?.pressed ?? 0, connected = Math.min(row?.connected ?? 0, pressed), firstResult = Math.min(row?.first_result ?? 0, connected);
    return { pressed, connected, firstResult, returned: Math.min(row?.returned ?? 0, firstResult) };
  }

  /** 300 人の到達の決定（新しい順に 50 件まで）と、今の開始の月。 */
  async function decisions(): Promise<NoahTrialReachDecision[]> {
    return (await prepare(`${REACH_ROWS} ORDER BY seq DESC LIMIT 50`).all<ReachRow>()).results.map(decisionOf);
  }
  const latest = async () => (await prepare(`${REACH_ROWS} ORDER BY seq DESC LIMIT 1`).first<ReachRow>()) ?? null;
  /** 運営の画面の「300 人の到達」: 成果まで行った人（段 3 まで）、開始の月、押せる操作、決定の一覧。 */
  async function reach(counted: number) {
    const list = await decisions(), startMonth = list[0]?.startMonth ?? null;
    return {
      people: NOAH_TRIAL_REACH_PEOPLE, counted, startMonth,
      canConfirm: startMonth === null && counted >= NOAH_TRIAL_REACH_PEOPLE, canRecount: startMonth !== null, needsReason: list.length > 0, decisions: list,
    };
  }
  async function record(scope: string, kind: 'confirm' | 'recount', last: ReachRow | null, counts: NoahTrialCounts, startMonth: string | null, reason: string | null) {
    const seq = (last?.seq ?? 0) + 1, at = now(), previous = kind === 'recount' ? last?.start_month ?? null : null;
    // seq は前の決定の次の番号だけ。同時に押されても、同じ番号は 1 つだけ書ける（後から押した方は 409）。
    const written = await prepare(`INSERT OR IGNORE INTO noah_trial_reach(seq,kind,pressed,connected,first_result,returned,start_month,previous_start_month,reason,decided_by,decided_at)
      VALUES(?,?,?,?,?,?,?,?,?,?,?)`, seq, kind, counts.pressed, counts.connected, counts.firstResult, counts.returned, startMonth, previous, reason, scope, at).run();
    if (written.meta.changes !== 1) throw new NoahAgentError('別の操作が先に記録しました。更新してから、もう一度押してください。', 409);
    return { decision: decisionOf({ seq, kind, pressed: counts.pressed, connected: counts.connected, first_result: counts.firstResult, returned: counts.returned,
      start_month: startMonth, previous_start_month: previous, reason, decided_by: scope, decided_at: at }) };
  }
  /**
   * 300 人の到達を確定する（運営）。成果まで行った人（段 3 まで。経路のカード・試行に入った後の成功）が 300 人以上の時だけ。
   * 確定した人（本人の印）・時刻・その時の 4 つの数・開始の月（確定した日の次の月）を残す。取り消した後の確定には、理由が要る。
   */
  async function confirmReach(scope: string, reasonInput: unknown) {
    const last = await latest();
    if (last?.start_month) throw new NoahAgentError('もう確定してあります。数を確かめ直す時は「数え直す」を押してください。', 409);
    const reason = reasonOf(reasonInput, last !== null);
    const counts = await totals(3);
    if (counts.firstResult < NOAH_TRIAL_REACH_PEOPLE) {
      throw new NoahAgentError(`まだ ${NOAH_TRIAL_REACH_PEOPLE} 人に届いていません（成果まで行った人 ${counts.firstResult} / ${NOAH_TRIAL_REACH_PEOPLE}）。`, 409);
    }
    return record(scope, 'confirm', last, counts, noahTrialStartMonthOf(now()), reason);
  }
  /**
   * 数え直す（運営。理由が要る）。今の数え方で数え直し、300 人以上なら開始の月を残し、下回ったら取り消す（定期便は、次に確定した次の月から）。
   * 開始の月を変えた時は、前の月（previousStartMonth）と理由が、この行に残る。
   */
  async function recountReach(scope: string, reasonInput: unknown) {
    const last = await latest();
    if (!last?.start_month) throw new NoahAgentError('まだ確定していません。先に「300 人の到達を確定する」を押してください。', 409);
    const reason = reasonOf(reasonInput, true);
    const counts = await totals(3);
    return record(scope, 'recount', last, counts, counts.firstResult >= NOAH_TRIAL_REACH_PEOPLE ? last.start_month : null, reason);
  }

  /** 運営の画面: 段ごとの 4 つの数と判定、今の段、経路ごとの数（5 人以上）、経路ごとの、また使った人、カードごとの報告の合計（5 人以上）、札の一覧（人数は出さない）、結べるカード、300 人の到達。 */
  async function state() {
    const waves: NoahTrialWaveState[] = [];
    for (const item of NOAH_TRIAL.waves) {
      const counts = await totals(item.wave), gate = noahTrialGate(item.wave, counts);
      waves.push({ wave: item.wave, people: item.people, counts, done: gate.done, rates: gate.rates,
        text: gate.done ? [NOAH_TRIAL_TEXT.done(item.wave)] : gate.failing.map((reason) => NOAH_TRIAL_TEXT.failing(reason, counts.firstResult, item.people)) });
    }
    const current = waves.find((wave) => !wave.done)?.wave ?? 3;
    const funnel = (await prepare(TRIAL_FUNNEL).all<{ via: string; entered: number; connected: number; first_result: number }>()).results
      .map((row) => ({ via: row.via, entered: row.entered, connected: row.connected, firstResult: row.first_result }));
    const reuse = (await prepare(TRIAL_REUSE).all<{ via: string; entered: number; first_result: number; returned: number }>()).results
      .map((row) => ({ via: row.via, firstResult: row.first_result, returned: row.returned }));
    const earn = (await prepare(TRIAL_EARN).all<EarnRow>()).results.map(earnOf);
    return { current, waves, funnel, reuse, earn, channels: await channels(), cards: await cards(), reach: await reach(waves[waves.length - 1].counts.firstResult) };
  }

  /** そのカードで、本人が報告を入れられるか（試行に入っていて、「稼ぐ・仕事を省く」の棚の、確かめたカードで、その道具を動かして成果が返った）。 */
  async function eligible(owner: string, packageId: string) {
    const card = await prepare('SELECT shelf,status FROM noah_packages WHERE id=?', packageId).first<{ shelf: string; status: string }>();
    if (!card || card.shelf !== 'earn' || card.status === 'draft') return false;
    if (!(await entered(owner))) return false;
    return !!(await prepare(RAN_CARD, packageId, owner, owner).first());
  }
  /** カードの詳細の下: 5 人以上の報告の合計（誰にでも）と、本人の報告と、入れられるか。 */
  async function card(owner: string | null, packageId: string) {
    if (!(await prepare('SELECT 1 AS ok FROM noah_packages WHERE id=?', packageId).first())) throw new NoahAgentError('カードが見つかりません。', 404);
    const row = await prepare(TRIAL_EARN_ONE, packageId).first<EarnRow>();
    const mine = owner ? await prepare('SELECT listed,sold,net_yen,minutes,reported_at FROM noah_trial_reports WHERE owner_id=? AND package_id=?', owner, packageId).first<{ listed: number; sold: number; net_yen: number; minutes: number; reported_at: number }>() : null;
    return {
      summary: row ? earnOf(row).summary : null,
      eligible: owner ? await eligible(owner, packageId) : false,
      report: mine ? { listed: mine.listed === 1, sold: mine.sold, netYen: mine.net_yen, minutes: mine.minutes, reportedAt: mine.reported_at } satisfies NoahTrialReport : null,
    };
  }
  /** 本人の報告（同じ本人・同じカードは上書き）。4 つの数だけ。 */
  async function report(owner: string, packageId: string, input: Record<string, unknown>) {
    if (typeof input.listed !== 'boolean') throw new NoahAgentError('出品したかを選んでください。');
    const sold = whole(input.sold, '売れた件数', 999), netYen = whole(input.netYen, '手取り', 100_000_000), minutes = whole(input.minutes, '掛けた分', 100_000);
    if (!input.listed && sold > 0) throw new NoahAgentError('出品していない時は、売れた件数は 0 です。');
    if (sold === 0 && netYen > 0) throw new NoahAgentError('売れていない時は、手取りは 0 です。');
    if (!(await eligible(owner, packageId))) throw new NoahAgentError('このカードで成果まで行った、試行の参加者だけが報告できます。', 403);
    const at = now();
    await prepare(`INSERT INTO noah_trial_reports(owner_id,package_id,listed,sold,net_yen,minutes,reported_at) VALUES(?,?,?,?,?,?,?)
      ON CONFLICT(owner_id,package_id) DO UPDATE SET listed=excluded.listed,sold=excluded.sold,net_yen=excluded.net_yen,minutes=excluded.minutes,reported_at=excluded.reported_at`,
    owner, packageId, input.listed ? 1 : 0, sold, netYen, minutes, at).run();
    return { report: { listed: input.listed, sold, netYen, minutes, reportedAt: at } satisfies NoahTrialReport };
  }

  return { channels, cards, addChannel, closeChannel, enter, entered, totals, decisions, confirmReach, recountReach, startMonth: () => noahTrialStartMonth(db), state, card, report };
}
