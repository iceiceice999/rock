/**
 * 詳細の「この Agent のデータを取りますか」（W-noah-detail-4。設計: docs/precedents/rulings/noah-detail.md の 7 章）。
 * 入れる物: 詳細の画面に出ている公開の情報（名前・説明・提供元・版・できる事）と、本人がその Agent から受け取った成果。
 * 入れない物: ほかの人の依頼と成果・鍵・送信先（host）・本人の依頼の文・集めたデータの丸ごと・画像とファイルの中身（数だけ）。
 * 成果の文は、届いたまま。中に何が書いてあるかは、Noah は確かめない（画面でも、そう知らせる）。
 * 読むだけ。記録を増やさない。成果の中身をログに書かない。
 */
import type { NoahStep } from './noah-steps.ts';

/** 1 つのファイルに入れる成果の数と、1 回の読み込みの数（1 件の文は 128KB まであるので、小さく分ける）。 */
export const NOAH_DETAIL_EXPORT_MAX = 200;
export const NOAH_DETAIL_EXPORT_PAGE = 20;
/** 読む回数の上限。空の行が続いても、いつまでも読まない。 */
const PAGES_MAX = NOAH_DETAIL_EXPORT_MAX / NOAH_DETAIL_EXPORT_PAGE + 5;

export type NoahSavedResult = { receivedAt: number; tool: string | null; text: string; textTruncated: boolean; attachments: number };
export type NoahSavedResultPage = { results: NoahSavedResult[]; next: string | null };

/** 続きの印（`<受け取った時刻>.<依頼の番号>`）。形の違う物は null。 */
export function noahSavedResultCursor(value: string): { at: number; id: string } | null {
  const match = /^(\d{1,15})\.([0-9A-Za-z-]{1,80})$/.exec(value);
  return match ? { at: Number(match[1]), id: match[2] } : null;
}

type Db = Pick<D1Database, 'prepare'>;

/**
 * 設定 NOAH_DETAIL_EXPORT。`on` の時だけ開く。ほかの値・空・未設定は閉（既定）。開けるのは本人。
 * 閉じている間は、詳細に節もボタンも出さず、入口も `results` を見ない（この読み方が無いのと同じ返事）。
 */
export const noahDetailExportOpen = (value: unknown): boolean => value === 'on';

/** 1 人が 1 分に読める回数（候補）。200 件の書き出し 1 回は 10〜15 回なので、続けて 2 回できる。 */
export const NOAH_DETAIL_EXPORT_PER_MINUTE = 30;
/**
 * 本人ごとの、1 分の回数。足せたら true。今ある回数の表（lib/noah-browser-quota.ts と同じ rockstar_account_rate_limits）に、
 * 分ごとに 1 行だけ持つ。古い行は、アカウントの側の掃除が消す。数えるのと書くのは 1 つの文なので、同時に来ても越えない。
 */
export async function takeNoahDetailExport(db: Db, ownerScope: string, now: number): Promise<boolean> {
  try {
    return await db.prepare(`INSERT INTO rockstar_account_rate_limits(request_key, window, attempts) VALUES(?, ?, 1)
      ON CONFLICT(request_key, window) DO UPDATE SET attempts = attempts + 1 WHERE rockstar_account_rate_limits.attempts < ? RETURNING attempts`)
      .bind(`noah-detail-export:${ownerScope}`, Math.floor(now / 60_000), NOAH_DETAIL_EXPORT_PER_MINUTE).first() !== null;
  } catch (error) {
    // 表が無い D1（Noah の表だけの所）では、上限を掛けずに通す（lib/noah-browser-quota.ts と同じ決まり）。
    if (error instanceof Error && /no such table: rockstar_account_rate_limits/i.test(error.message)) return true;
    throw error;
  }
}

/**
 * 本人（owner）が、その Agent（agent。掲載の番号）から受け取った成果を、新しい順に 1 回分。切った接続の分も入る。
 * 先に、小さい依頼の表（noah_asks）から番号と時刻だけを選ぶ。本文（work_jobs の payload）は、選んだ 20 件だけを番号で読む。
 * 画像とファイルの中身は、返事に入れない（数だけ）。
 */
export async function noahSavedResults(db: Db, owner: string, agent: string, before: { at: number; id: string } | null): Promise<NoahSavedResultPage> {
  const picked = (await db.prepare(`SELECT a.id, a.work_id, a.finished_at AS at FROM noah_asks a JOIN noah_connections c ON c.id=a.connection_id
      WHERE a.owner_id=? AND c.owner_id=? AND c.family_key=? AND a.state='succeeded' AND a.finished_at IS NOT NULL
        ${before ? 'AND (a.finished_at<? OR (a.finished_at=? AND a.id<?))' : ''}
      ORDER BY a.finished_at DESC, a.id DESC LIMIT ?`)
    .bind(owner, owner, agent, ...(before ? [before.at, before.at, before.id] : []), NOAH_DETAIL_EXPORT_PAGE + 1)
    .all<{ id: string; work_id: string; at: number }>()).results;
  const page = picked.slice(0, NOAH_DETAIL_EXPORT_PAGE), last = page.at(-1);
  if (!last) return { results: [], next: null };
  const bodies = (await db.prepare(`SELECT id, json_extract(payload,'$.noahRemote.tool') AS tool, json_extract(payload,'$.noahRemote.result.text') AS text,
        json_extract(payload,'$.noahRemote.result.truncated') AS truncated, json_extract(payload,'$.noahRemote.result.attachments') AS attachments
      FROM work_jobs WHERE user_id=? AND id IN (${page.map(() => '?').join(',')}) AND json_extract(payload,'$.noahRemote.state')='returned'`)
    .bind(owner, ...page.map((row) => row.work_id))
    .all<{ id: string; tool: string | null; text: string | null; truncated: number | null; attachments: number | null }>()).results;
  const byId = new Map(bodies.map((row) => [row.id, row]));
  return {
    results: page.flatMap((row) => {
      const body = byId.get(row.work_id);
      return body && (body.text?.trim() || body.attachments) ? [{ receivedAt: row.at, tool: body.tool, text: body.text ?? '', textTruncated: !!body.truncated, attachments: body.attachments ?? 0 }] : [];
    }),
    next: picked.length > page.length ? `${last.at}.${last.id}` : null,
  };
}

/** 続きが無くなるか、上限を越えるまで読む。上限で切った時は more が真。 */
export async function collectNoahSavedResults(read: (before: string | null) => Promise<NoahSavedResultPage>): Promise<{ results: NoahSavedResult[]; more: boolean }> {
  const results: NoahSavedResult[] = [];
  let before: string | null = null;
  for (let page = 0; page < PAGES_MAX; page++) {
    const got = await read(before);
    results.push(...got.results);
    before = got.next;
    if (!before || results.length > NOAH_DETAIL_EXPORT_MAX) break;
  }
  return { results: results.slice(0, NOAH_DETAIL_EXPORT_MAX), more: before !== null || results.length > NOAH_DETAIL_EXPORT_MAX };
}

export type NoahDetailExportAgent = { id: string; name: string; summary: string; originalSummary: string | null; provider: string | null; version: number | null; steps: readonly NoahStep[] };

/** 保存する 1 ファイルの中身。渡された物から、決めた項目だけを写す（ほかの項目が増えても、ファイルには入らない）。 */
export function noahDetailExport(agent: NoahDetailExportAgent, saved: { results: readonly NoahSavedResult[]; more: boolean }, at: number) {
  return {
    format: 'noah-agent-data/1',
    exportedAt: new Date(at).toISOString(),
    agent: {
      id: agent.id, name: agent.name, summary: agent.summary,
      ...(agent.originalSummary && agent.originalSummary !== agent.summary ? { originalSummary: agent.originalSummary } : {}),
      provider: agent.provider, version: agent.version,
      abilities: agent.steps.map((step) => ({
        name: step.label, ...(step.labelJa ? { nameJa: step.labelJa } : {}),
        description: step.note ?? null, ...(step.plainJa || step.noteJa ? { descriptionJa: step.plainJa || step.noteJa } : {}),
        inputs: [...step.flow?.inputs ?? []], outputs: [...step.flow?.outputs ?? []],
      })),
    },
    results: {
      count: saved.results.length, limit: NOAH_DETAIL_EXPORT_MAX,
      /** 真の時は、ここに入っていない古い成果が、まだある。 */
      more: saved.more,
      items: saved.results.map((result) => ({
        receivedAt: new Date(result.receivedAt).toISOString(), tool: result.tool, text: result.text, textTruncated: result.textTruncated, attachments: result.attachments,
      })),
    },
  };
}
