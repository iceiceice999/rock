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
import {
  NEURONS_WAITING_TEXT,
  REVENUE_CLOUD_NEURONS,
  type NeuronMeter,
} from './noah-compute-neurons.ts';
import {
  runOnOwnDevice,
  type OwnDevices,
  type OwnSkip,
} from './noah-own-device-first.ts';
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
  via: 'own' | 'pool' | 'cloud' | 'waiting';
  /** Set once the computation is finished; absent while waiting. */
  place?: ComputePlace;
  reason: string;
  /** Why the person's own devices did not do it, in one word. */
  ownSkipped?: OwnSkip;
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
  places: {
    /** The person's own devices. They come first, and never touch the pool or any points. */
    own?: OwnDevices;
    /** The person's neurons. Present only while the charge is switched on. */
    neurons?: NeuronMeter;
    /** The cloud computation (tests replace it to make it fail). */
    compute?: typeof runSignature;
  } = {},
) {
  const compute = places.compute ?? runSignature;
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
    const cloud = (reason: string, pairs: number[][]) =>
      order(pairs, { via: 'cloud', place: 'cloud', reason, ...note() });
    let skipped = previous?.via === 'waiting' ? previous.ownSkipped : undefined;
    const note = () => (skipped ? { ownSkipped: skipped } : {});
    if (docs.length < 2) {
      await cancel(previous);
      return cloud('比較対象不足', []);
    }
    // One number for this work, wherever it is computed. It does not depend on the lots.
    const workId = await poolHash({ workload: SIGNATURE_WORKLOAD, docs });
    /**
     * The cloud computes. The person's neurons pay once per work number. Company work (no owner)
     * and work that already used pool points are not charged to the person.
     */
    const fallback = async (reason: string, jobId?: string): Promise<Ranking> => {
      const paid =
        jobId !== undefined &&
        (await db
          .prepare(`SELECT 1 AS paid FROM noah_compute_pool_lots
            WHERE job_id=? AND status='verified' LIMIT 1`)
          .bind(jobId)
          .first()) !== null;
      const meter = owner && !paid ? places.neurons : undefined;
      if (meter && !(await meter.charge(owner!, workId, REVENUE_CLOUD_NEURONS)))
        return {
          cards: [],
          report: { via: 'waiting', reason: NEURONS_WAITING_TEXT, ...note() },
        };
      try {
        return cloud(reason, compute({ docs }).pairs);
      } catch (error) {
        await meter?.refund(owner!, workId);
        throw error;
      }
    };
    /** The person's own device first. Null: the reason is noted, and the next place takes over. */
    const ownFirst = async () => {
      if (!places.own || !owner || !(await active())) return null;
      const done = await runOnOwnDevice(
        places.own,
        owner,
        { jobId: workId, workload: SIGNATURE_WORKLOAD, input: { docs } },
        (answer) => {
          const result = normalizeSignatureResult(answer);
          return result.signatures.length === docs.length ? result.pairs : null;
        },
      );
      if ('reason' in done) {
        skipped = done.reason;
        return null;
      }
      return order(done.result, { via: 'own', place: 'own', reason: '本人の端末' });
    };
    if (!store || !config?.companyEnabled || !config.accepting) {
      await cancel(previous);
      return (await ownFirst()) ?? fallback('会社受付停止');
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
    let job = await read();
    if (previous?.jobId && previous.via === 'waiting' && previous.jobId !== job?.id) {
      await cancel(previous);
      // Work that is already in the pool goes on below. It is never computed in two places.
      if (!job) return (await ownFirst()) ?? fallback('公開一覧の更新');
    }
    let late = false;
    if (job?.status === 'open' && now - job.created >= 120000) {
      late = true;
      await cancel({ via: 'waiting', jobId: job.id, reason: '期限' });
      // The devices may have finished just before the cancel. Then their answer is the one used.
      job = await read();
    }
    if (job) {
      if (job.status === 'open')
        return {
          cards: [],
          report: { via: 'waiting', jobId: job.id, reason: '端末検収待ち', ...note() },
        };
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
            ...note(),
          });
      }
      return fallback(late ? '端末待ち時間切れ' : '検収結果なし', job.id);
    }
    const own = await ownFirst();
    if (own) return own;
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
        ...note(),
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
