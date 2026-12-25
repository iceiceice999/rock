/**
 * 詳細の「この Agent のデータを取りますか」（W-noah-detail-4。設計: docs/precedents/rulings/noah-detail.md の 7 章）。
 * 入れる物: 詳細の画面に出ている公開の情報（名前・説明・提供元・版・できる事）と、本人がその Agent から受け取った成果。
 * 入れない物: ほかの人の依頼と成果・鍵・送信先（host）・本人の依頼の文・集めたデータの丸ごと・画像とファイルの中身（名前と数だけ）。
 * 読むだけ。記録を増やさない。成果の中身をログに書かない。
 */
import type { NoahStep } from './noah-steps.ts';

/** 1 つのファイルに入れる成果の数と、1 回の読み込みの数（1 件の文は 128KB まであるので、小さく分ける）。 */
export const NOAH_DETAIL_EXPORT_MAX = 200;
export const NOAH_DETAIL_EXPORT_PAGE = 20;
/** 読む回数の上限。空の行が続いても、いつまでも読まない。 */
const PAGES_MAX = NOAH_DETAIL_EXPORT_MAX / NOAH_DETAIL_EXPORT_PAGE + 5;

export type NoahSavedResult = { receivedAt: number; tool: string | null; text: string; textTruncated: boolean; images: number; files: string[] };
export type NoahSavedResultPage = { results: NoahSavedResult[]; next: string | null };

/** 続きの印（`<受け取った時刻>.<仕事の番号>`）。形の違う物は null。 */
export function noahSavedResultCursor(value: string): { at: number; id: string } | null {
  const match = /^(\d{1,15})\.([0-9A-Za-z-]{1,80})$/.exec(value);
  return match ? { at: Number(match[1]), id: match[2] } : null;
}

const names = (value: string | null): string[] => {
  const list = value ? JSON.parse(value) as unknown : [];
  return Array.isArray(list) ? list.filter((name): name is string => typeof name === 'string') : [];
};

/**
 * 本人（owner）が、その Agent（agent）から受け取った成果を、新しい順に 1 回分。
 * どの Agent の仕事かは、詳細の「仕事」の一覧（lib/noah-ask.ts の list・listNoahManagedWork・provider の list）と同じ決まりで選ぶ。
 * 切った接続の分も入る。画像とファイルの中身は、DB から読み出さない。
 */
export async function noahSavedResults(db: Pick<D1Database, 'prepare'>, owner: string, agent: string, before: { at: number; id: string } | null): Promise<NoahSavedResultPage> {
  const rows = (await db.prepare(`WITH saved AS (
      SELECT id, payload, COALESCE(json_extract(payload,'$.noahRemote.completedAt'), CAST(ROUND((julianday(updated_at) - 2440587.5) * 86400000) AS INTEGER)) AS at
      FROM work_jobs WHERE user_id=? AND json_extract(payload,'$.templateId')='noah-agent-remote' AND json_extract(payload,'$.noahRemote.state')='returned'
        AND (COALESCE(json_extract(payload,'$.noahRemote.cloud.personalAgentId'),json_extract(payload,'$.noahRemote.cloud.projectId'),json_extract(payload,'$.noahRemote.provider.projectId'))=?
          OR (json_type(payload,'$.noahRemote.cloud') IS NULL AND json_type(payload,'$.noahRemote.provider') IS NULL
            AND json_extract(payload,'$.noahRemote.connectionId') IN (SELECT id FROM noah_connections WHERE owner_id=? AND family_key=?)))
    ) SELECT id, at, json_extract(payload,'$.noahRemote.tool') AS tool, json_extract(payload,'$.noahRemote.result.text') AS text,
        json_extract(payload,'$.noahRemote.result.truncated') AS truncated,
        COALESCE(json_array_length(payload,'$.noahRemote.result.images'),0) + COALESCE(json_array_length(payload,'$.noahRemote.result.imageUrls'),0) AS images,
        (SELECT json_group_array(json_extract(f.value,'$.name')) FROM json_each(saved.payload,'$.noahRemote.cloud.files') f) AS files
      FROM saved ${before ? 'WHERE at<? OR (at=? AND id<?)' : ''} ORDER BY at DESC, id DESC LIMIT ?`)
    .bind(owner, agent, owner, agent, ...(before ? [before.at, before.at, before.id] : []), NOAH_DETAIL_EXPORT_PAGE + 1)
    .all<{ id: string; at: number; tool: string | null; text: string | null; truncated: number | null; images: number; files: string | null }>()).results;
  const page = rows.slice(0, NOAH_DETAIL_EXPORT_PAGE), last = page.at(-1);
  return {
    results: page.map((row) => ({ receivedAt: row.at, tool: row.tool, text: row.text ?? '', textTruncated: !!row.truncated, images: row.images, files: names(row.files) }))
      .filter((result) => result.text.trim() || result.images || result.files.length),
    next: rows.length > page.length && last ? `${last.at}.${last.id}` : null,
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
        receivedAt: new Date(result.receivedAt).toISOString(), tool: result.tool, text: result.text, textTruncated: result.textTruncated, images: result.images, files: [...result.files],
      })),
    },
  };
}
