'use client';
/**
 * 詳細の「この Agent のデータを取りますか」（W-noah-detail-4）。子画面で中身を見せてから、1 つのファイル（JSON の形）を渡す。設定 NOAH_DETAIL_EXPORT が開いている時だけ描く。
 * 読むだけ（GET だけ）。押すまで成果を読まない。子画面を閉じると、読んだ成果を捨てる。
 * 本人の印が合わない時・読めない時は、保存させない（「成果 0 件」のファイルを、間違って渡さない）。
 */
import { useEffect, useRef, useState } from 'react';
import { Download, X } from 'lucide-react';
import { collectNoahSavedResults, noahDetailExport, type NoahDetailExportAgent, type NoahSavedResult, type NoahSavedResultPage } from '@/lib/noah-detail-export';
import { noahOperationLabel } from '@/lib/noah-operation-labels';
import { OWNER_SCOPE_HEADER } from '@/lib/owner-intent';
import { useNoahLocale } from './noah-locale';
import sheet from './noah-registration.module.css';
import styles from './noah-detail-export.module.css';

type Props = NoahDetailExportAgent & { ownerScope: string | null };
type Saved = { results: NoahSavedResult[]; more: boolean };

/** 回数の上限（429）に当たった時。1 分たつまで、読み直すボタンを押せなくする。 */
class TooManyReads extends Error {}
const RETRY_AFTER_MS = 60_000;

/** 今の本人が、この画面を開いた本人のままか（成果は読まない）。 */
async function sameOwner(agent: string, ownerScope: string, signal: AbortSignal): Promise<boolean> {
  const response = await fetch(`/api/noah/ask?${new URLSearchParams({ agent, results: 'check' })}`, { cache: 'no-store', headers: { [OWNER_SCOPE_HEADER]: ownerScope }, signal });
  return response.ok && (await response.json() as { ownerScope?: string }).ownerScope === ownerScope;
}

async function readPage(agent: string, ownerScope: string, before: string | null, signal: AbortSignal): Promise<NoahSavedResultPage> {
  const response = await fetch(`/api/noah/ask?${new URLSearchParams({ agent, results: 'saved', ...(before ? { before } : {}) })}`, {
    cache: 'no-store', headers: { [OWNER_SCOPE_HEADER]: ownerScope }, signal,
  });
  if (response.status === 429) throw new TooManyReads();
  const body = await response.json() as Partial<NoahSavedResultPage> & { ownerScope?: string };
  if (!response.ok || body.ownerScope !== ownerScope || !Array.isArray(body.results)) throw Error('unavailable');
  return { results: body.results, next: body.next ?? null };
}

/** 1 つの JSON のファイルを、端末に渡す。 */
function download(agent: NoahDetailExportAgent, saved: Saved) {
  const url = URL.createObjectURL(new Blob([JSON.stringify(noahDetailExport(agent, saved, Date.now()), null, 2)], { type: 'application/json' }));
  const link = document.createElement('a');
  link.href = url;
  link.download = `noah-agent-${agent.id.replace(/[^a-zA-Z0-9]+/gu, '-').slice(0, 80)}.json`;
  link.click();
  setTimeout(() => URL.revokeObjectURL(url), 1000);
}

function Sheet({ ownerScope, onClose, ...agent }: Props & { onClose: () => void }) {
  const { t, locale } = useNoahLocale();
  const dialog = useRef<HTMLDialogElement>(null), saving = useRef(false), alive = useRef<AbortController | null>(null);
  const [saved, setSaved] = useState<Saved | null>(ownerScope ? null : { results: [], more: false });
  const [failed, setFailed] = useState<false | 'error' | 'busy'>(false), [waiting, setWaiting] = useState(false), [attempt, setAttempt] = useState(0), [done, setDone] = useState(false), [busy, setBusy] = useState(false);
  const agentId = agent.id;
  useEffect(() => { dialog.current?.showModal?.(); }, []);
  useEffect(() => {
    const controller = new AbortController();
    alive.current = controller;
    if (ownerScope) void collectNoahSavedResults((before) => readPage(agentId, ownerScope, before, controller.signal))
      .then((value) => { if (!controller.signal.aborted) setSaved(value); })
      .catch((error: unknown) => {
        if (controller.signal.aborted) return;
        const busy = error instanceof TooManyReads;
        setFailed(busy ? 'busy' : 'error'); setWaiting(busy);
      });
    return () => controller.abort();
  }, [agentId, ownerScope, attempt]);

  useEffect(() => {
    if (!waiting) return;
    const timer = setTimeout(() => setWaiting(false), RETRY_AFTER_MS);
    return () => clearTimeout(timer);
  }, [waiting]);

  async function save() {
    const controller = alive.current;
    if (!saved || saving.current || !controller) return;
    saving.current = true; setBusy(true); setDone(false);
    try {
      // 開いた後に本人が替わっていないかを、渡す直前にもう一度確かめる。
      if (ownerScope && !await sameOwner(agentId, ownerScope, controller.signal)) throw Error('changed');
      if (controller.signal.aborted) return;
      download(agent, saved);
      setDone(true);
    } catch {
      if (!controller.signal.aborted) { setSaved(null); setFailed('error'); }
    } finally { saving.current = false; setBusy(false); }
  }
  const number = new Intl.NumberFormat(locale);
  return <dialog ref={dialog} className={sheet.sheet} aria-label={t('この Agent のデータを取りますか')} onClose={onClose}>
    <button type="button" className={sheet.sheetClose} aria-label={t('閉じる')} onClick={() => dialog.current?.close()}><X size={20} /></button>
    <div className={styles.body}>
      <h2>{t('この Agent のデータを取りますか')}</h2>
      <section data-noah-export="agent">
        <h3>{t('公開されている情報')}</h3>
        <p><strong>{agent.name}</strong></p>
        {agent.provider && <p>{t('提供:')} {agent.provider}</p>}
        {agent.version !== null && <p>{t('版 {version}', { version: number.format(agent.version) })}</p>}
        {agent.summary && <p>{agent.summary}</p>}
        {agent.steps.length > 0 && <details><summary>{t('できる事 {count} 件', { count: number.format(agent.steps.length) })}</summary>
          <ul>{agent.steps.map((step) => <li key={step.id}>{(locale === 'ja' && step.labelJa) || step.label}</li>)}</ul>
        </details>}
      </section>
      <section data-noah-export="results" aria-live="polite">
        <h3>{saved ? t('あなたが受け取った成果 {count} 件', { count: number.format(saved.results.length) }) : t('成果')}</h3>
        {failed ? <div role="alert"><p>{failed === 'busy' ? t('1 分ほど待ってから、もう一度お試しください。') : t('成果を読み込めませんでした。もう一度お試しください。')}</p>
          <button type="button" className={styles.secondary} disabled={waiting} onClick={() => { setFailed(false); setAttempt((n) => n + 1); }}>{t('読み直す')}</button></div>
          : !saved ? <p>{t('読み込んでいます…')}</p>
            : saved.results.length === 0 ? <p>{t('まだ、受け取った成果はありません。')}</p>
              : <ol className={styles.results}>{saved.results.map((result, index) => <li key={index}>
                <strong>{result.tool ? t(noahOperationLabel(result.tool)) : t('成果')}</strong> <time dateTime={new Date(result.receivedAt).toISOString()}>{new Date(result.receivedAt).toLocaleString(locale)}</time>
                <p dir="auto">{result.text.slice(0, 160)}</p>
              </li>)}</ol>}
        {saved?.more && <p data-noah-export-more="">{t('新しい順に {count} 件までを入れます。続きがあります。', { count: number.format(saved.results.length) })}</p>}
      </section>
      <p className={styles.note}>{t('画像とファイルの中身は入りません。数だけが入ります。')}</p>
      <p className={styles.note}>{t('Noah は、ほかの人の記録と、保存している鍵を入れません。成果の文は、届いたままです。渡す前に確かめてください。')}</p>
      <button type="button" className={styles.save} disabled={!saved || busy} onClick={() => void save()}><Download size={18} aria-hidden="true" />{t('ファイルを保存')}</button>
      <output aria-live="polite">{done && t('保存しました')}</output>
    </div>
  </dialog>;
}

/** compact: 見出しと説明を付けず、「データを取る」のボタンだけを出す（「この Agent のデータ」の枠から、同じ子画面を開く。W-noah-data-commons-11）。 */
export default function NoahDetailExport({ compact = false, ...props }: Props & { compact?: boolean }) {
  const { t } = useNoahLocale();
  const [open, setOpen] = useState(false);
  const dialog = open && <Sheet key={props.ownerScope ?? ''} {...props} onClose={() => setOpen(false)} />;
  if (compact) return <><button type="button" className={styles.secondary} aria-haspopup="dialog" data-noah-detail-export-open="" onClick={() => setOpen(true)}>{t('データを取る')}</button>{dialog}</>;
  return <section className={styles.entry} data-noah-detail-export="">
    <h2>{t('この Agent のデータを取りますか')}</h2>
    <p>{t('入る物を先に見てから、1 つのファイルで保存できます。')}</p>
    <button type="button" className={sheet.sheetTrigger} aria-haspopup="dialog" onClick={() => setOpen(true)}>{t('中身を見る')}</button>
    {dialog}
  </section>;
}
