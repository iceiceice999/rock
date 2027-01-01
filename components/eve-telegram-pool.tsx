'use client';

import { useCallback, useEffect, useRef, useState } from 'react';
import { readOwnerScope } from '@/lib/owner-intent';
import {
  estimateTelegramPool,
  failTelegramPool,
  finishTelegramPool,
  finishTelegramPoolLocally,
  readSharedPool,
  readTelegramPool,
  readTelegramPoolResult,
  reconcileTelegramPoolSubmission,
  runTelegramPoolLocally,
  startTelegramPool,
  submitTelegramPool,
  POOL_SUBMISSION_UNKNOWN,
  type PoolEstimate,
  type PoolResult,
  type SharedPoolBoard,
  type TelegramPoolJob,
} from '@/lib/eve-telegram-pool-client';
import common from './noah-unified.module.css';
import base from './noah-shared-compute.module.css';
import styles from './noah-engineering-eve.module.css';

type EveTelegramPoolProps = { version: string; ownerScope: string };
type Phase =
  | 'idle'
  | 'reading'
  | 'empty'
  | 'review'
  | 'closed'
  | 'insufficient'
  | 'starting'
  | 'reconciling'
  | 'waiting'
  | 'done'
  | 'declined'
  | 'failed'
  | 'error';
type Poll = (
  job: TelegramPoolJob,
  controller: AbortController,
  token: number,
) => Promise<void>;

const POLL_MS = 5_000;
const CSV_LABEL = 'CSVを整える';
const CITE_LABEL = '出典を整える';

function messageOf(
  error: unknown,
  fallback = 'みんなの計算を続けられませんでした。',
) {
  return error instanceof Error && error.message ? error.message : fallback;
}

function costOf(quote: PoolEstimate | null) {
  return quote?.normal.total ?? null;
}

function sourceLabel(job: TelegramPoolJob | null) {
  return job?.kind === 'csv'
    ? CSV_LABEL
    : job?.kind === 'cite'
      ? CITE_LABEL
      : '公開本文';
}

function statusLabel(result: PoolResult) {
  if (result.state === 'pending')
    return result.status === 'open'
      ? '参加端末で計算中です。'
      : '計算の状態を確認しています。';
  if (result.state === 'unconfirmed') return result.reason;
  if (result.state === 'unavailable') return result.reason;
  return result.state === 'failed'
    ? result.reason
    : '検収済みの結果を確認できませんでした。';
}

export default function EveTelegramPool({
  version,
  ownerScope,
}: EveTelegramPoolProps) {
  const [expanded, setExpanded] = useState(false);
  const [phase, setPhase] = useState<Phase>('idle');
  const [job, setJob] = useState<TelegramPoolJob | null>(null);
  const [quote, setQuote] = useState<PoolEstimate | null>(null);
  const [board, setBoard] = useState<SharedPoolBoard | null>(null);
  const [publicConsent, setPublicConsent] = useState(false);
  const [localConsent, setLocalConsent] = useState(false);
  const [localAvailable, setLocalAvailable] = useState(false);
  const [needsRecheck, setNeedsRecheck] = useState(false);
  const [busy, setBusy] = useState(false);
  const [notice, setNotice] = useState('');
  const [error, setError] = useState('');
  const controllerRef = useRef<AbortController | null>(null);
  const timerRef = useRef<number | undefined>(undefined);
  const mountedRef = useRef(true);
  const operationRef = useRef(0);
  const submitRef = useRef(new Set<string>());
  const failRef = useRef(new Set<string>());
  const pollRef = useRef<Poll>(async () => undefined);
  const identityRef = useRef({ ownerScope, version });

  const stop = useCallback(() => {
    operationRef.current += 1;
    controllerRef.current?.abort();
    controllerRef.current = null;
    if (timerRef.current !== undefined) window.clearTimeout(timerRef.current);
    timerRef.current = undefined;
  }, []);

  useEffect(() => {
    mountedRef.current = true;
    return () => {
      mountedRef.current = false;
      stop();
    };
  }, [stop]);

  // A changed link or account must never continue a pending request from the old owner.
  useEffect(() => {
    if (
      identityRef.current.ownerScope === ownerScope &&
      identityRef.current.version === version
    )
      return;
    identityRef.current = { ownerScope, version };
    const reset = window.setTimeout(() => {
      stop();
      setExpanded(false);
      setPhase('idle');
      setJob(null);
      setQuote(null);
      setBoard(null);
      setPublicConsent(false);
      setLocalConsent(false);
      setLocalAvailable(false);
      setNeedsRecheck(false);
      setBusy(false);
      setNotice('');
      setError('');
    }, 0);
    return () => window.clearTimeout(reset);
  }, [ownerScope, stop, version]);

  const finish = useCallback(
    async (
      current: TelegramPoolJob,
      controller: AbortController,
      token: number,
      reply: string,
    ) => {
      if (!mountedRef.current || operationRef.current !== token) return;
      try {
        await finishTelegramPool(
          ownerScope,
          version,
          current.ticket,
          reply,
          controller.signal,
        );
        if (mountedRef.current && operationRef.current === token) {
          setPhase('done');
          setBusy(false);
          setNotice('検収済みの結果をTelegramへ返しました。');
        }
      } catch (failure) {
        if (
          mountedRef.current &&
          operationRef.current === token &&
          !controller.signal.aborted
        ) {
          setPhase('error');
          setBusy(false);
          setError(
            messageOf(
              failure,
              'Telegramへの返事を保存できませんでした。状態を更新してください。',
            ),
          );
        }
      }
    },
    [ownerScope, version],
  );

  const fail = useCallback(
    async (
      current: TelegramPoolJob,
      controller: AbortController,
      token: number,
      reason: string,
    ) => {
      if (!mountedRef.current || operationRef.current !== token) return;
      if (failRef.current.has(current.ticket)) {
        setPhase('failed');
        setBusy(false);
        setError(reason);
        return;
      }
      failRef.current.add(current.ticket);
      try {
        await failTelegramPool(
          ownerScope,
          version,
          current.ticket,
          controller.signal,
        );
      } catch {
        // The original failure is more useful than a second network error. The next read can recover.
      }
      if (mountedRef.current && operationRef.current === token) {
        setPhase('failed');
        setBusy(false);
        setError(reason);
      }
    },
    [ownerScope, version],
  );

  const observeResult = useCallback(
    async (
      current: TelegramPoolJob,
      controller: AbortController,
      token: number,
      result: PoolResult,
    ) => {
      if (!mountedRef.current || operationRef.current !== token) return;
      if (result.state === 'done') {
        setNeedsRecheck(false);
        await finish(current, controller, token, result.reply);
        return;
      }
      if (result.state === 'failed') {
        setNeedsRecheck(false);
        await fail(current, controller, token, result.reason);
        return;
      }
      if (result.state === 'unconfirmed') {
        setNeedsRecheck(true);
        setPhase('error');
        setBusy(false);
        setNotice(result.reason);
        setError(POOL_SUBMISSION_UNKNOWN);
        return;
      }
      if (result.state === 'unavailable') {
        setNeedsRecheck(true);
        setPhase('error');
        setBusy(false);
        setNotice(statusLabel(result));
        setError(POOL_SUBMISSION_UNKNOWN);
        return;
      }
      setNeedsRecheck(false);
      setPhase('waiting');
      setBusy(false);
      timerRef.current = window.setTimeout(
        () => void pollRef.current(current, controller, token),
        POLL_MS,
      );
    },
    [fail, finish],
  );

  const poll = useCallback(
    async (
      current: TelegramPoolJob,
      controller: AbortController,
      token: number,
    ) => {
      if (!mountedRef.current || operationRef.current !== token) return;
      try {
        const result = await readTelegramPoolResult(
          ownerScope,
          current.requestId,
          controller.signal,
        );
        if (!mountedRef.current || operationRef.current !== token) return;
        await observeResult(current, controller, token, result);
      } catch (failure) {
        if (
          !controller.signal.aborted &&
          mountedRef.current &&
          operationRef.current === token
        ) {
          setNeedsRecheck(true);
          setPhase('error');
          setBusy(false);
          setNotice(messageOf(failure));
          setError(POOL_SUBMISSION_UNKNOWN);
        }
      }
    },
    [observeResult, ownerScope],
  );

  useEffect(() => {
    pollRef.current = poll;
  }, [poll]);

  const recheck = useCallback(async () => {
    if (busy || !job || !job.submitted) return;
    stop();
    const controller = new AbortController();
    const token = operationRef.current;
    controllerRef.current = controller;
    setBusy(true);
    setPhase('reconciling');
    setNeedsRecheck(false);
    setError('');
    setNotice('同じ依頼番号の状態を再確認しています…');
    try {
      const result = await readTelegramPoolResult(
        ownerScope,
        job.requestId,
        controller.signal,
      );
      if (!mountedRef.current || operationRef.current !== token) return;
      await observeResult(job, controller, token, result);
    } catch {
      if (
        !controller.signal.aborted &&
        mountedRef.current &&
        operationRef.current === token
      ) {
        setNeedsRecheck(true);
        setPhase('error');
        setBusy(false);
        setError(POOL_SUBMISSION_UNKNOWN);
      }
    }
  }, [busy, job, observeResult, ownerScope, stop]);

  const read = useCallback(async () => {
    if (busy) return;
    const expectedOwner = readOwnerScope(ownerScope);
    if (!expectedOwner || !version) {
      setError('本人確認の状態を確認してから、もう一度お試しください。');
      return;
    }
    stop();
    const controller = new AbortController();
    const token = operationRef.current;
    controllerRef.current = controller;
    setExpanded(true);
    setBusy(true);
    setPhase('reading');
    setJob(null);
    setQuote(null);
    setBoard(null);
    setPublicConsent(false);
    setLocalConsent(false);
    setLocalAvailable(false);
    setNeedsRecheck(false);
    setNotice('');
    setError('');
    try {
      const current = await readTelegramPool(
        expectedOwner,
        version,
        controller.signal,
      );
      if (!mountedRef.current || operationRef.current !== token) return;
      if (!current) {
        setPhase('empty');
        setBusy(false);
        setNotice('Telegramに確認待ちの依頼はありません。');
        return;
      }
      setJob(current);
      setLocalAvailable(true);
      if (current.submitted) {
        setLocalAvailable(false);
        setPhase('waiting');
        setNotice('提出済みの依頼を回復しています。');
        setBusy(false);
        void poll(current, controller, token);
        return;
      }
      const currentBoard = await readSharedPool(
        expectedOwner,
        controller.signal,
      );
      if (!mountedRef.current || operationRef.current !== token) return;
      setBoard(currentBoard);
      if (!currentBoard.open || currentBoard.accepting === false) {
        setPhase('closed');
        setBusy(false);
        setNotice('みんなの計算は現在、新しい依頼を受け付けていません。');
        return;
      }
      const currentQuote = await estimateTelegramPool(
        expectedOwner,
        current,
        controller.signal,
      );
      if (!mountedRef.current || operationRef.current !== token) return;
      setQuote(currentQuote);
      if (
        currentBoard.points &&
        currentQuote.normal.total > currentBoard.points.total
      ) {
        setPhase('insufficient');
        setBusy(false);
        setNotice('計算枠が足りないため、提出できません。');
        return;
      }
      setPhase('review');
      setBusy(false);
    } catch (failure) {
      if (
        !controller.signal.aborted &&
        mountedRef.current &&
        operationRef.current === token
      ) {
        setPhase('error');
        setBusy(false);
        setError(messageOf(failure));
      }
    }
  }, [busy, ownerScope, poll, stop, version]);

  const consentVersion = board?.jobConsentVersion;
  const submit = useCallback(async () => {
    if (busy || phase !== 'review' || !job || !consentVersion || !publicConsent)
      return;
    if (submitRef.current.has(job.requestId)) return;
    stop();
    const controller = new AbortController();
    const token = operationRef.current;
    controllerRef.current = controller;
    submitRef.current.add(job.requestId);
    setLocalAvailable(false);
    setBusy(true);
    setPhase('starting');
    setNeedsRecheck(false);
    setError('');
    setNotice('提出を確認しています。');
    let started = false;
    try {
      await startTelegramPool(
        ownerScope,
        version,
        job.ticket,
        controller.signal,
      );
      started = true;
      await submitTelegramPool(
        ownerScope,
        job,
        consentVersion,
        controller.signal,
      );
      if (!mountedRef.current || operationRef.current !== token) return;
      const submitted = { ...job, submitted: true };
      setJob(submitted);
      setNeedsRecheck(false);
      setPhase('waiting');
      setNotice('提出しました。検収済みになるまで状態を確認します。');
      setBusy(false);
      void poll(submitted, controller, token);
    } catch (failure) {
      if (
        !controller.signal.aborted &&
        mountedRef.current &&
        operationRef.current === token
      ) {
        if (!started) {
          setPhase('error');
          setBusy(false);
          setError(
            messageOf(
              failure,
              '共有計算を開始できませんでした。状態を読み直してください。',
            ),
          );
          return;
        }
        setPhase('reconciling');
        setBusy(true);
        setNotice('提出結果を同じ依頼番号で照合しています…');
        const reconciliation = await reconcileTelegramPoolSubmission(
          ownerScope,
          job,
          failure,
          controller.signal,
        );
        if (!mountedRef.current || operationRef.current !== token) return;
        if (reconciliation.state === 'accepted') {
          const submitted = { ...job, submitted: true };
          setJob(submitted);
          await observeResult(
            submitted,
            controller,
            token,
            reconciliation.result,
          );
          return;
        }
        if (reconciliation.state === 'rejected') {
          try {
            await failTelegramPool(
              ownerScope,
              version,
              job.ticket,
              controller.signal,
            );
            if (mountedRef.current && operationRef.current === token) {
              setJob(null);
              setQuote(null);
              setBoard(null);
              setNeedsRecheck(false);
              setPhase('failed');
              setBusy(false);
              setNotice(
                '共有計算には受理されなかったため、依頼を解放しました。再依頼はTelegramで /pool から行ってください。',
              );
              setError('');
            }
          } catch (releaseFailure) {
            if (mountedRef.current && operationRef.current === token) {
              setJob({ ...job, submitted: true });
              setNeedsRecheck(true);
              setPhase('error');
              setBusy(false);
              setError(
                messageOf(
                  releaseFailure,
                  '依頼を解放できませんでした。Telegramで /cancel を送ると結果の受け取りだけを止められます。',
                ),
              );
            }
          }
          return;
        }
        setJob({ ...job, submitted: true });
        setNeedsRecheck(true);
        setPhase('error');
        setBusy(false);
        setError(reconciliation.reason);
      }
    }
  }, [
    busy,
    consentVersion,
    job,
    ownerScope,
    observeResult,
    phase,
    poll,
    publicConsent,
    stop,
    version,
  ]);

  const decline = useCallback(async () => {
    if (busy || !job || job.submitted) return;
    stop();
    const controller = new AbortController();
    const token = operationRef.current;
    controllerRef.current = controller;
    setBusy(true);
    setError('');
    try {
      await failTelegramPool(
        ownerScope,
        version,
        job.ticket,
        controller.signal,
      );
      if (mountedRef.current && operationRef.current === token) {
        setJob(null);
        setQuote(null);
        setBoard(null);
        setPublicConsent(false);
        setLocalConsent(false);
        setLocalAvailable(false);
        setPhase('declined');
        setBusy(false);
        setNotice('Telegramの依頼を取り下げました。');
      }
    } catch (failure) {
      if (
        mountedRef.current &&
        operationRef.current === token &&
        !controller.signal.aborted
      ) {
        setBusy(false);
        setError(messageOf(failure, '依頼を取り下げられませんでした。'));
      }
    }
  }, [busy, job, ownerScope, stop, version]);

  const runLocally = useCallback(async () => {
    if (busy || !localAvailable || !job || job.submitted || !localConsent)
      return;
    stop();
    const controller = new AbortController();
    const token = operationRef.current;
    controllerRef.current = controller;
    setBusy(true);
    setPhase('starting');
    setError('');
    setNotice('このブラウザで固定プログラムを実行しています…');
    try {
      const reply = await Promise.resolve().then(() => {
        controller.signal.throwIfAborted();
        return runTelegramPoolLocally(job);
      });
      controller.signal.throwIfAborted();
      await finishTelegramPoolLocally(
        ownerScope,
        version,
        job.ticket,
        reply,
        controller.signal,
      );
      if (mountedRef.current && operationRef.current === token) {
        setPhase('done');
        setBusy(false);
        setNotice('このブラウザで処理した結果をTelegramへ返しました。');
      }
    } catch (failure) {
      if (
        !controller.signal.aborted &&
        mountedRef.current &&
        operationRef.current === token
      ) {
        setPhase('error');
        setBusy(false);
        setError(messageOf(failure, 'このブラウザで処理できませんでした。'));
      }
    }
  }, [busy, job, localAvailable, localConsent, ownerScope, stop, version]);

  if (!readOwnerScope(ownerScope) || !version) return null;
  const cost = costOf(quote);
  const title = `みんなの計算で依頼を確認`;
  const localChoice =
    job &&
    !job.submitted &&
    localAvailable &&
    ['review', 'closed', 'insufficient', 'error'].includes(phase) ? (
      <div className={styles.confirm}>
        <p className={styles.note}>
          参加端末へ送らず、このブラウザ内の固定プログラムだけで処理できます。共有計算の枠（ポイント）は消費せず、結果の本文だけをTelegramへ返します。
        </p>
        <label className={styles.dispatchConsent}>
          <input
            type="checkbox"
            checked={localConsent}
            disabled={busy}
            onChange={(event) => setLocalConsent(event.target.checked)}
          />
          このブラウザだけで処理し、結果の本文をTelegramへ返すことを確認しました。
        </label>
        <button
          type="button"
          className={common.primary}
          disabled={busy || !localConsent}
          onClick={() => void runLocally()}
        >
          このブラウザで処理する
        </button>
      </div>
    ) : null;

  return (
    <section className={styles.composer} data-eve-telegram-pool="">
      {!expanded ? (
        <button
          type="button"
          className={common.secondary}
          onClick={() => void read()}
          disabled={busy}
        >
          {title}
        </button>
      ) : (
        <>
          <button
            type="button"
            className={common.secondary}
            onClick={() => void read()}
            disabled={busy}
            aria-expanded="true"
          >
            {title}
          </button>
          {phase === 'reading' && (
            <output aria-live="polite">依頼と費用を確認しています…</output>
          )}
          {phase === 'empty' && <p className={styles.note}>{notice}</p>}
          {job && (
            <div className={styles.confirm}>
              <p>
                <strong>{sourceLabel(job)}</strong>
                {job.submitted ? ' · 提出済み' : ''}
              </p>
              <p className={styles.note}>
                Telegramから受け取った公開本文だけを、固定された共有計算プログラムに渡します。一般相談、履歴、資料、認証情報は送信しません。
              </p>
              <pre className={base.chainResult}>{job.source}</pre>
              {quote && (
                <p>
                  <strong>
                    見積り: {cost?.toLocaleString('ja-JP')}{' '}
                    枠（共有計算ポイント）
                  </strong>
                  （標準速度）
                </p>
              )}
              {phase === 'review' && (
                <>
                  <label className={styles.dispatchConsent}>
                    <input
                      type="checkbox"
                      checked={publicConsent}
                      disabled={busy}
                      onChange={(event) =>
                        setPublicConsent(event.target.checked)
                      }
                    />
                    この本文をNoahと第三者の参加端末へ送り、見積りの
                    {cost?.toLocaleString('ja-JP')}
                    枠（共有計算ポイント）を預けることを確認しました。端末の持ち主は本文を読めます。
                  </label>
                  <div className={styles.actions}>
                    <button
                      type="button"
                      className={common.primary}
                      disabled={busy || !publicConsent || cost === null}
                      onClick={() => void submit()}
                    >
                      標準速度で提出する
                    </button>
                    <button
                      type="button"
                      className={common.secondary}
                      disabled={busy}
                      onClick={() => void decline()}
                    >
                      依頼を取り下げる
                    </button>
                  </div>
                </>
              )}
              {phase === 'closed' && (
                <>
                  <p className={styles.note}>{notice}</p>
                  <button
                    type="button"
                    className={common.secondary}
                    disabled={busy}
                    onClick={() => void decline()}
                  >
                    依頼を取り下げる
                  </button>
                </>
              )}
              {phase === 'insufficient' && (
                <p className={styles.note}>{notice}</p>
              )}
              {localChoice}
              {phase === 'starting' && (
                <output aria-live="polite">提出を確認しています…</output>
              )}
              {(phase === 'waiting' ||
                (phase === 'error' && job.submitted)) && (
                <output aria-live="polite">
                  {notice || '検収済みになるまで状態を確認します。'}
                </output>
              )}
              {job.submitted && needsRecheck && (
                <button
                  type="button"
                  className={common.secondary}
                  disabled={busy}
                  onClick={() => void recheck()}
                >
                  状態をもう一度確認
                </button>
              )}
              {phase === 'done' && <output aria-live="polite">{notice}</output>}
            </div>
          )}
          {(phase === 'declined' || phase === 'failed') && (
            <p className={styles.note}>{notice}</p>
          )}
          {error && (
            <p role="alert" className={styles.error}>
              {error}
            </p>
          )}
        </>
      )}
    </section>
  );
}
