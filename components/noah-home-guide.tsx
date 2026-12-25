'use client';

import { useCallback, useEffect, useRef, useState } from 'react';
import Link from 'next/link';
import { X } from 'lucide-react';
import { NOAH_GUIDE_STEPS, NOAH_GUIDE_TEXT, NOAH_HOME_GUIDE_HREF, noahGuideStep, noahGuideTarget, type NoahGuideMark } from '@/lib/noah-home-guide';
import { useNoahLocale } from './noah-locale';
import styles from './noah-home-guide.module.css';

const shown = (element: HTMLElement) => element.getClientRects().length > 0;
const find = (step: number) => noahGuideTarget<HTMLElement>(step, document as unknown as { querySelectorAll(selector: string): ArrayLike<HTMLElement> }, shown);

// 同じ頁を見ている間に、一度閉じたか。ホームを描き直しても、自動でもう一度出さない（次に来た時は、使い方のカードの cookie が止める）。
let closed = false;
/** 初めての人に自動で出してよいか。 */
export const noahGuideMayStart = () => !closed;

/**
 * ホームの本物の部品を、1 つずつ囲んで見せる案内（R-noah-home-05）。画面をおおわないので、案内の間もホームを押せる。いつでも閉じられる。
 * ready: 一覧を読み終わったか（カードが出てから指す）。auto: 本人が押したのではなく、初めての人に自動で出した時（画面を動かさず、選んでいる所も変えない）。
 */
export default function NoahHomeGuide({ ready, auto = false, onClose }: { ready: boolean; auto?: boolean; onClose: () => void }) {
  const { t } = useNoahLocale();
  const panel = useRef<HTMLElement>(null);
  /** 今の段と印。null は始まる前、none は指せる部品が 1 つも無い時。 */
  const [now, setNow] = useState<{ step: number; mark: NoahGuideMark } | 'none' | null>(null);
  const [moved, setMoved] = useState(false);
  const started = now !== null, still = auto && !moved;
  const at = (step: number | null) => {
    const target = step === null ? null : find(step);
    return target && step !== null ? { step, mark: target.mark } : null;
  };
  useEffect(() => {
    if (!ready || started) return;
    const frame = requestAnimationFrame(() => setNow(at(noahGuideStep(-1, 1, step => find(step) !== null)) ?? 'none'));
    return () => cancelAnimationFrame(frame);
  }, [ready, started]);
  useEffect(() => { if (started && !auto) panel.current?.focus({ preventScroll: true }); }, [started, auto]);
  const step = now === null || now === 'none' ? null : now.step;
  useEffect(() => {
    const target = step === null ? null : find(step)?.element;
    if (!target) return;
    const { outline, outlineOffset } = target.style;
    target.style.outline = '3px solid var(--noah-action, #a14206)';
    target.style.outlineOffset = '3px';
    if (!still) target.scrollIntoView({ block: 'center', behavior: window.matchMedia?.('(prefers-reduced-motion: reduce)').matches ? 'auto' : 'smooth' });
    return () => { Object.assign(target.style, { outline, outlineOffset }); };
  }, [step, still]);
  const close = useCallback(() => { closed = true; onClose(); }, [onClose]);
  useEffect(() => {
    const onKey = (event: KeyboardEvent) => { if (event.key === 'Escape') close(); };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [close]);
  if (now === null || (now === 'none' && auto)) return null;
  function move(by: 1 | -1) {
    const next = at(noahGuideStep(step ?? -1, by, candidate => find(candidate) !== null));
    setMoved(true);
    if (next) setNow(next);
    else if (by === 1) close();
  }
  return <section ref={panel} tabIndex={-1} className={styles.guide} aria-label={t('場所を見る')} data-noah-home-guide={now === 'none' ? 'none' : now.mark}>
    <output>{now === 'none' ? t('今の画面には、指せる場所がありません。') : <>
      <strong>{now.step + 1} / {NOAH_GUIDE_STEPS.length}</strong>
      <span>{t(NOAH_GUIDE_TEXT[now.mark])}</span>
    </>}</output>
    <div className={styles.buttons}>
      {now !== 'none' && now.step > 0 && <button type="button" onClick={() => move(-1)}>{t('前の場所へ')}</button>}
      {now !== 'none' && <button type="button" className={styles.next} onClick={() => move(1)}>{t('次の場所へ')}</button>}
      <button type="button" className={styles.close} aria-label={t('案内を閉じる')} onClick={close}><X size={18} aria-hidden="true" /></button>
    </div>
  </section>;
}

/** /noah/help から、ホームの案内をもう一度開く入口。 */
export function NoahHomeGuideEntry() {
  const { t } = useNoahLocale();
  return <section aria-labelledby="noah-help-guide">
    <h2 id="noah-help-guide">{t('場所を見る')}</h2>
    <p>{t('ホームで、押す所を 1 つずつ見られます。')}</p>
    <p><Link className={styles.entry} href={NOAH_HOME_GUIDE_HREF} prefetch={false}>{t('ホームで場所を見る')}</Link></p>
  </section>;
}
