import {
  SIGNATURE_WORKLOAD,
  normalizeSignatureResult,
  runSignature,
} from '../public/noah-shared-compute/pool-programs.mjs';
import { POOL_SYSTEM, type PoolConfig } from './noah-compute-pool-config.ts';
import { createComputePoolStore } from './noah-compute-pool-store.ts';
import { poolHash, poolWorkload } from './noah-compute-pool-workloads.ts';
import { decideExecutionPlacement } from './sky-company-order.ts';
import type { CoconalaBoardCard } from './noah-coconala-pages.ts';

// Only literal labels can leave Noah. Never copy a match, identifier, brief or owner preference.
const terms =
  '動画 編集 撮影 字幕 ショート 配信 YouTube TikTok アニメーション ナレーション 音声 音楽 作曲 デザイン ロゴ バナー 制作 イラスト キャラクター 漫画 写真 加工 広告 運用 集客 SNS Instagram Web サイト ホームページ LP HTML CSS WordPress 開発 Python アプリ システム 自動化 データ 分析 AI Excel 資料 スライド 記事 執筆 ライティング 原稿 校正 翻訳 英語 日本語 中国語 文字起こし'.split(
    ' ',
  );
function labels(card: CoconalaBoardCard) {
  const text = (card.category + ' ' + card.title)
    .normalize('NFKC')
    .toLowerCase();
  return terms.filter((t) => text.includes(t.toLowerCase())).join(' ');
}

export type PoolReport = {
  via: 'pool' | 'cloud' | 'waiting';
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
) => Promise<Ranking>;

export function revenuePool(
  db: DB,
  config: PoolConfig | null,
  clock = Date.now,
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
  const rank: RankBoard = async (cards, previous, active) => {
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
    const lots = [{ docs }];
    const hash = await poolHash({ workload: workload.id, lots });
    const requestId = 'eve-board:' + config.cohort + ':' + hash;
    const read = () =>
      db
        .prepare(`SELECT j.id,j.status,j.cost,j.created_at AS created,l.receipt_id AS receipt,
      l.result_json AS result,l.result_hash AS hash,l.status AS lotStatus FROM noah_compute_pool_jobs j
      JOIN noah_compute_pool_lots l ON l.job_id=j.id AND l.seq=0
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
          receipt: string | null;
          result: string | null;
          hash: string | null;
          lotStatus: string;
        }>();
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
      if (
        job.status === 'done' &&
        job.lotStatus === 'verified' &&
        job.receipt &&
        job.result
      ) {
        try {
          const result = normalizeSignatureResult(JSON.parse(job.result));
          if (
            result.signatures.length === docs.length &&
            (await poolHash(result)) === job.hash
          )
            return order(result.pairs, {
              via: 'pool',
              jobId: job.id,
              receiptId: job.receipt,
              cost: job.cost,
              reason: '検収済み',
            });
        } catch {
          /* Discard malformed or expired output. */
        }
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
