// 投稿の出所の、毎日の記録（日本時間の日ごと。指示書 160 の 4.16「毎日の記録に件数と理由が残る」）。
// 2026-11-27〜12-04 の 1 週間、X・Reddit・Bluesky の投稿の列は毎回「受理 0・却下 0」だった。0 件の回が続いても、
// 「読めなかった」のか「読んだが新しい物が無かった」のかが、どこにも残っていなかった。この記録は、収集機の SQLite（クラウドでは R2 の checkpoint）に、
// 出所ごと・日ごとに、回数・読んだ投稿の数・残した数・新しく載った数・載っている数・落とした理由・最後の状態を残す。
// 実行の要約（GITHUB_STEP_SUMMARY）と結果の JSON に、直近 7 日を出す。数は数えた物だけ。読んでいない出所は、読んでいない事を状態に書く。
import { NOAH_COLLECTION_LABELS } from '../lib/noah-collection.ts';

/** 記録する出所（投稿と、「Noahが読んだ」）。 */
export const NOAH_DAILY_LANES = ['bluesky', 'x', 'reddit', 'hackernews', 'noah-read'];
const DAY = 86_400_000, JST = 9 * 3_600_000;
/** 日本時間の日付（YYYY-MM-DD）。 */
export const jstDay = at => new Date(at + JST).toISOString().slice(0, 10);
/** 前に載せた物を、また載せた時に「新しく載った」と数えない期間（載らなくなってから 8 日で忘れる）。 */
const LISTED_KEEP_MS = 8 * DAY;
/** 日ごとの記録を残す期間。 */
const DAILY_KEEP_DAYS = 90;

export function dailyTables(sql) {
  sql.exec(`CREATE TABLE IF NOT EXISTS _noah_collector_daily(day TEXT NOT NULL, lane TEXT NOT NULL, runs INTEGER NOT NULL DEFAULT 0,
      read INTEGER NOT NULL DEFAULT 0, kept INTEGER NOT NULL DEFAULT 0, new INTEGER NOT NULL DEFAULT 0, listed INTEGER, status TEXT,
      dropped_json TEXT NOT NULL DEFAULT '{}', updated_at INTEGER NOT NULL, PRIMARY KEY(day, lane));
    CREATE TABLE IF NOT EXISTS _noah_collector_listed(lane TEXT NOT NULL, id TEXT NOT NULL, first_at INTEGER NOT NULL, last_at INTEGER NOT NULL, PRIMARY KEY(lane, id));`);
}

const counts = value => Object.fromEntries(Object.entries(value && typeof value === 'object' ? value : {})
  .filter(([code, count]) => /^[a-z_]{1,40}$/u.test(code) && Number.isSafeInteger(count) && count > 0));

/**
 * 1 回分を、その日の記録に足す。
 * snapshots: この回に掲載へ送る出所ごとの紹介（scripts/noah-collector-publish.mjs の collectionSnapshots）。送らない出所は、載っている数を空にする。
 * lanes: 出所ごとの { status, read, kept, dropped }。read・kept・dropped は、初めて読んだ投稿だけを数えた物（同じ投稿を 2 回数えない）。
 * 出所ごとに初めて記録する回は、その時に載っている物を「新しく載った」に数えない（記録を始める前から載っていた物があるため）。
 */
export function recordCollectorDay({ sql, now, snapshots = [], lanes = {} }) {
  dailyTables(sql);
  const day = jstDay(now);
  sql.exec('BEGIN');
  try {
    // 先に、8 日より長く載らなかった物を忘れる（また載ったら、新しく載った物として数える）。
    sql.prepare('DELETE FROM _noah_collector_listed WHERE last_at < ?').run(now - LISTED_KEEP_MS);
    const known = sql.prepare('SELECT 1 FROM _noah_collector_listed WHERE lane=? LIMIT 1');
    const insert = sql.prepare('INSERT OR IGNORE INTO _noah_collector_listed(lane,id,first_at,last_at) VALUES(?,?,?,?)');
    const touch = sql.prepare('UPDATE _noah_collector_listed SET last_at=? WHERE lane=? AND id=?');
    const previous = sql.prepare('SELECT runs,read,kept,new,dropped_json FROM _noah_collector_daily WHERE day=? AND lane=?');
    const save = sql.prepare(`INSERT INTO _noah_collector_daily(day,lane,runs,read,kept,new,listed,status,dropped_json,updated_at) VALUES(?,?,?,?,?,?,?,?,?,?)
      ON CONFLICT(day,lane) DO UPDATE SET runs=excluded.runs,read=excluded.read,kept=excluded.kept,new=excluded.new,listed=excluded.listed,
      status=excluded.status,dropped_json=excluded.dropped_json,updated_at=excluded.updated_at`);
    for (const lane of NOAH_DAILY_LANES) {
      const snapshot = snapshots.find(item => item?.source === lane), info = lanes[lane] ?? {};
      let fresh = 0;
      if (snapshot) {
        const seeding = !known.get(lane);
        for (const item of snapshot.items) {
          if (insert.run(lane, item.id, now, now).changes) { if (!seeding) fresh++; } else touch.run(now, lane, item.id);
        }
      }
      const row = previous.get(day, lane) ?? { runs: 0, read: 0, kept: 0, new: 0, dropped_json: '{}' };
      const dropped = counts(JSON.parse(row.dropped_json));
      for (const [code, count] of Object.entries(counts(info.dropped))) dropped[code] = (dropped[code] ?? 0) + count;
      const add = value => (Number.isSafeInteger(value) && value > 0 ? value : 0);
      save.run(day, lane, row.runs + 1, row.read + add(info.read), row.kept + add(info.kept), row.new + fresh, snapshot ? snapshot.items.length : null,
        typeof info.status === 'string' ? info.status.slice(0, 40) : null, JSON.stringify(dropped), now);
    }
    sql.prepare('DELETE FROM _noah_collector_daily WHERE day < ?').run(jstDay(now - DAILY_KEEP_DAYS * DAY));
    sql.exec('COMMIT');
  } catch (error) { sql.exec('ROLLBACK'); throw error; }
  return collectorDays(sql, now);
}

/** 直近 days 日（今日を含む・日本時間）の記録。新しい日が先、日の中は NOAH_DAILY_LANES の順。 */
export function collectorDays(sql, now, days = 7) {
  dailyTables(sql);
  const order = new Map(NOAH_DAILY_LANES.map((lane, index) => [lane, index]));
  return sql.prepare('SELECT day,lane,runs,read,kept,new,listed,status,dropped_json FROM _noah_collector_daily WHERE day >= ? ORDER BY day DESC').all(jstDay(now - (days - 1) * DAY))
    .map(({ dropped_json, ...row }) => ({ ...row, dropped: counts(JSON.parse(dropped_json)) }))
    .sort((a, b) => b.day.localeCompare(a.day) || (order.get(a.lane) ?? 99) - (order.get(b.lane) ?? 99));
}

/** 1 日を「新しい物が 0 件だった日」と見る、その日の回数の下限（回数が少ない日は、0 件でも判断しない）。 */
export const NOAH_DAILY_QUIET_RUNS = 3;
/**
 * 読んでいる出所で、新しく載った物が 0 件の日が続いたら知らせる（2026-11-27〜12-04 のように、0 件が黙って 1 週間続かないように）。
 * 今日は数えない（途中なので）。昨日から遡って、回数が NOAH_DAILY_QUIET_RUNS 以上で、新しく載った物も残した投稿も 0 件の日が何日続いたか。
 * 1 日なら次の回に任せる失敗（warnings）、2 日以上なら人が見る失敗（alerts。実行を失敗にする）。
 */
export function collectorDailyNotices(rows, now, lanes) {
  const alerts = [], warnings = [];
  for (const lane of lanes) {
    let days = 0;
    for (let back = 1; back <= 7; back++) {
      const row = (rows ?? []).find(item => item.lane === lane && item.day === jstDay(now - back * DAY));
      if (!row || row.runs < NOAH_DAILY_QUIET_RUNS || row.new > 0 || row.kept > 0) break;
      days++;
    }
    if (days) (days >= 2 ? alerts : warnings).push({ source: lane, code: 'no_new_listings', days });
  }
  return { alerts, warnings };
}

/** 状態の符号の、日本語の短い説明。 */
export const NOAH_DAILY_STATUS = {
  updated: '読んだ', not_due: '次の回を待つ', disabled: '止めている', needs_credentials: '鍵が要る', rate_limited: '混雑で待つ', unavailable: '一時的に読めない',
  invalid_response: '応答の形が違う', not_read: '自動では読まない', read: 'ファイルを読んだ', invalid_file: 'ファイルの形が違う', quota_required: '利用枠が要る',
};
/** 落とした理由の符号の、日本語の短い説明。 */
export const NOAH_DAILY_REASONS = {
  post: '投稿の形が違う', labeled: '投稿者や投稿の印（ログインしない人に見せない・spam など）', posted_at: '投稿の時刻が無い', too_old: '期限より前の投稿',
  project: '配布元へのリンクが無い', off_topic: 'Agent の話題でない', blocked: '載せない種類', duplicate: '同じ配布元をもう載せた', author_cap: '同じ投稿者が 3 日に 3 件を超えた',
  contract: '掲載の形に合わない',
};
const cell = value => String(value ?? '—').replace(/[|\r\n]/g, ' ');
/** 実行の要約に出す、毎日の記録の表。 */
export function dailySummary(rows) {
  if (!rows?.length) return [];
  const lines = ['### 毎日の記録（投稿の出所・日本時間）', '',
    '| 日 | 出所 | 回数 | 読んだ投稿（残した） | 新しく載った | 載っている | 落とした理由 | 最後の状態 |', '| --- | --- | ---: | ---: | ---: | ---: | --- | --- |'];
  for (const row of rows) {
    const reasons = Object.entries(row.dropped ?? {}).sort((a, b) => b[1] - a[1] || a[0].localeCompare(b[0])).map(([code, count]) => `${NOAH_DAILY_REASONS[code] ?? code} ${count}`).join('・');
    const read = row.read || row.kept ? `${row.read}（${row.kept}）` : '—';
    lines.push('| ' + [row.day, NOAH_COLLECTION_LABELS[row.lane] ?? row.lane, row.runs, read, row.new, row.listed, reasons || '—',
      row.status ? `${row.status}（${NOAH_DAILY_STATUS[row.status] ?? '—'}）` : '—'].map(cell).join(' | ') + ' |');
  }
  lines.push('', 'X は読まない（2026-12-04、指示書 160 の問い 9 の既定案 b。公式の有料 API の鍵を入れた時だけ読む）。Reddit は自動では読まない（robots.txt が全部の自動の読み取りを断り、公式の Data API には登録が要る）。',
    '「新しく載った」は、その日に初めて掲載へ送った紹介の数。出所ごとに記録を始めた回の物は数えない。「読んだ投稿」は、初めて読んだ投稿だけを数える。', '');
  return lines;
}
