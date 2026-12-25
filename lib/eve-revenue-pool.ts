import {
  SIGNATURE_WORKLOAD,
  normalizeSignatureResult,
  runSignature,
} from '../public/noah-shared-compute/pool-programs.mjs';
import { POOL_SYSTEM, type PoolConfig } from './noah-compute-pool-config.ts';
import { createComputePoolStore } from './noah-compute-pool-store.ts';
import { poolHash, poolWorkload } from './noah-compute-pool-workloads.ts';
import { decideExecutionPlacement } from './sky-company-order.ts';
import { ownerScopeFor } from './owner-intent.ts';
import type { CoconalaBoardCard } from './noah-coconala-pages.ts';

// Only literal labels can leave Noah. Never copy a match, identifier, brief or owner preference.
export const REVENUE_POOL_TERMS: readonly string[] =
  '動画 編集 撮影 字幕 ショート 配信 YouTube TikTok アニメーション ナレーション 音声 音楽 作曲 デザイン ロゴ バナー 制作 イラスト キャラクター 漫画 写真 加工 広告 運用 集客 SNS Instagram Web サイト ホームページ LP HTML CSS WordPress 開発 Python アプリ システム 自動化 データ 分析 AI Excel 資料 スライド 記事 執筆 ライティング 原稿 校正 翻訳 英語 日本語 中国語 文字起こし'.split(
    ' ',
  );
function labels(card: CoconalaBoardCard) {
  const text = (card.category + ' ' + card.title)
    .normalize('NFKC')
    .toLowerCase();
  return REVENUE_POOL_TERMS.filter((t) => text.includes(t.toLowerCase())).join(' ');
}

// The place that did the computation: the person's own devices, everyone's devices, or the cloud.
export type ComputePlace = 'own' | 'pool' | 'cloud';
export type PoolReport = {
  via: 'pool' | 'cloud' | 'waiting';
  /** Set once the computation is finished; absent while waiting. */
  place?: ComputePlace;
  reason: string;
  jobId?: string;
  receiptId?: string;
  cost?: number;
};
type Ranking = { cards: CoconalaBoardCard[]; report: PoolReport };
type DB = Pick<D1Database, 'prepare' | 'batch'>;
export type RankBoard = (
  cards: CoconalaBoardCard[],
  previous: PoolReport | undefined,
  active: () => Promise<boolean>,
  owner?: string,
) => Promise<Ranking>;

/**
 * The pairs of the whole board, from signatures made in separate lots. It is the same
 * comparison as runSignature (32 of 64 places, strongest first, 400 pairs), so the order
 * does not depend on how many devices shared the work.
 */
function pairsOf(signatures: string[]) {
  const all = signatures.map((s) => s.match(/.{8}/g)!);
  const pairs: number[][] = [];
  for (let i = 0; i < all.length; i++)
    for (let j = i + 1; j < all.length; j++) {
      const same = all[i].filter((v, k) => v === all[j][k]).length;
      if (same >= 32) pairs.push([i, j, same]);
    }
  return pairs
    .sort((p, q) => q[2] - p[2] || p[0] - q[0] || p[1] - q[1])
    .slice(0, 400);
}

export function revenuePool(
  db: DB,
  config: PoolConfig | null,
  clock = Date.now,
  // How many lots one board may be split into, so that more devices can share it. Every lot
  // costs company points, so it stays 1 until a caller raises it. The company queue limit
  // always wins: the operator pool allows 1 waiting lot, so it never splits.
  maxLots = 1,
) {
  const store = config ? createComputePoolStore(db, config) : null;
  const cancel = async (report?: PoolReport) => {
    if (store && report?.via === 'waiting' && report.jobId)
      await store
        .cancel(POOL_SYSTEM.company, report.jobId, clock())
        .catch((error) => {
          if (error.status !== 404) throw error;
        });
  };
  const rank: RankBoard = async (cards, previous, active, owner) => {
    const tagged = cards
      .map((card, index) => ({ doc: labels(card), index }))
      .filter((x) => x.doc.length >= 5)
      .slice(0, 64);
    const docs = tagged.map((x) => x.doc);
    const order = (pairs: number[][], report: PoolReport) => {
      const later = new Set<number>();
      for (const [i, j] of pairs) {
        if (tagged[i] && tagged[j] && i < j && !later.has(tagged[i].index))
          later.add(tagged[j].index);
      }
      return {
        report,
        cards: [
          ...cards.filter((_, i) => !later.has(i)),
          ...cards.filter((_, i) => later.has(i)),
        ],
      };
    };
    const fallback = (reason: string) =>
      order(docs.length > 1 ? runSignature({ docs }).pairs : [], {
        via: 'cloud',
        place: 'cloud',
        reason,
      });
    if (
      !store ||
      !config?.companyEnabled ||
      !config.accepting ||
      docs.length < 2
    ) {
      await cancel(previous);
      return fallback(docs.length < 2 ? '比較対象不足' : '会社受付停止');
    }
    const now = clock(),
      workload = poolWorkload(SIGNATURE_WORKLOAD);
    const parts = Math.max(
      1,
      Math.min(
        maxLots,
        config.companyBacklogMax,
        config.maxLotsPerJob,
        docs.length,
      ),
    );
    const size = Math.ceil(docs.length / parts);
    const lots: { docs: string[] }[] = [];
    for (let i = 0; i < docs.length; i += size)
      lots.push({ docs: docs.slice(i, i + size) });
    const hash = await poolHash({ workload: workload.id, lots });
    const requestId = 'eve-board:' + config.cohort + ':' + hash;
    const read = () =>
      db
        .prepare(`SELECT j.id,j.status,j.cost,j.created_at AS created FROM noah_compute_pool_jobs j
      WHERE j.request_id=? AND j.owner_scope=? AND j.cohort=? AND j.workload=? AND j.input_hash=? AND j.artifact_hash=?`)
        .bind(
          requestId,
          POOL_SYSTEM.company,
          config.cohort,
          workload.id,
          hash,
          workload.artifactSha256,
        )
        .first<{
          id: string;
          status: string;
          cost: number;
          created: number;
        }>();
    const verified = async (jobId: string) => {
      const { results } = await db
        .prepare(`SELECT receipt_id AS receipt,result_json AS result,result_hash AS hash,status
          FROM noah_compute_pool_lots WHERE job_id=? ORDER BY seq`)
        .bind(jobId)
        .all<{
          receipt: string | null;
          result: string | null;
          hash: string | null;
          status: string;
        }>();
      if (results.length !== lots.length) return null;
      const signatures: string[] = [];
      let pairs: number[][] = [];
      for (const [i, lot] of results.entries()) {
        if (lot.status !== 'verified' || !lot.receipt || !lot.result)
          return null;
        const result = normalizeSignatureResult(JSON.parse(lot.result));
        if (
          result.signatures.length !== lots[i].docs.length ||
          (await poolHash(result)) !== lot.hash
        )
          return null;
        signatures.push(...result.signatures);
        pairs = result.pairs;
      }
      return {
        pairs: lots.length === 1 ? pairs : pairsOf(signatures),
        receiptId: results[0].receipt!,
      };
    };
    // 'own' only when every accepted result came from the devices of the person this work is for.
    const placeOf = async (jobId: string): Promise<ComputePlace> => {
      if (!owner) return 'pool';
      const { results } = await db
        .prepare(`SELECT DISTINCT owner_scope AS owner FROM noah_compute_pool_runs
          WHERE job_id=? AND status='accepted'`)
        .bind(jobId)
        .all<{ owner: string }>();
      const own = await ownerScopeFor(owner);
      return results.length > 0 && results.every((run) => run.owner === own)
        ? 'own'
        : 'pool';
    };
    await store.sweep(now);
    const job = await read();
    if (previous?.via === 'waiting' && previous.jobId !== job?.id) {
      await cancel(previous);
      return fallback('公開一覧の更新');
    }
    if (job) {
      if (job.status === 'open') {
        if (now - job.created < 120000)
          return {
            cards: [],
            report: { via: 'waiting', jobId: job.id, reason: '端末検収待ち' },
          };
        await cancel({ via: 'waiting', jobId: job.id, reason: '期限' });
        return fallback('端末待ち時間切れ');
      }
      if (job.status === 'done') {
        // Malformed or expired output is discarded; the cloud computes instead.
        const result = await verified(job.id).catch(() => null);
        if (result)
          return order(result.pairs, {
            via: 'pool',
            place: await placeOf(job.id),
            jobId: job.id,
            receiptId: result.receiptId,
            cost: job.cost,
            reason: '検収済み',
          });
      }
      return fallback('検収結果なし');
    }
    const hosts = await db
      .prepare(`SELECT count(DISTINCT h.owner_scope) AS n FROM noah_compute_pool_hosts h
      JOIN noah_compute_devices d ON d.id=h.device_id WHERE h.cohort=? AND h.last_claim_at>? AND d.revoked_at IS NULL AND h.quarantined_until<=?`)
      .bind(config.cohort, now - 300000, now)
      .first<{ n: number }>();
    if (!hosts || hosts.n < config.replication) return fallback('参加端末不足');
    if (!(await active())) return fallback('停止');
    try {
      const { jobId } = await store.submitCompany({
        requestId,
        workloadId: workload.id,
        lots,
        now,
        placement: decideExecutionPlacement({
          aiUse: 'allowed',
          dataMayLeaveCompany: true,
          containsPersonalOrSecretData: false,
          humanReviewRequired: false,
        }),
        dataScope: 'public',
        deadlineClass: 'now',
      });
      const report: PoolReport = {
        via: 'waiting',
        jobId,
        reason: '端末検収待ち',
      };
      if (!(await active())) await cancel(report);
      return { cards: [], report };
    } catch (error) {
      if ([409, 429, 503].includes((error as { status?: number }).status ?? 0))
        return fallback('会社の計算枠または受付上限');
      throw error;
    }
  };
  return { rank, cancel };
}
