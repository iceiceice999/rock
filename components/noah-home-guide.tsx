'use client';

import { useEffect, useRef, useState } from 'react';
import Link from 'next/link';
import { X } from 'lucide-react';
import { NOAH_GUIDE_PARTS, NOAH_GUIDE_TEXT, NOAH_HOME_GUIDE_HREF, noahGuideStep, noahGuideTarget, type NoahGuidePart } from '@/lib/noah-home-guide';
import { NOAH_FIRST_STEPS } from './noah-howto-card';
import { useNoahLocale } from './noah-locale';
import styles from './noah-home-guide.module.css';

const shown = (element: HTMLElement) => element.getClientRects().length > 0;
const find = (part: NoahGuidePart) => noahGuideTarget<HTMLElement>(part, document as unknown as { querySelectorAll(selector: string): ArrayLike<HTMLElement> }, shown);

/**
 * ホームの本物の部品を、1 つずつ囲んで見せる案内（R-noah-home-05）。画面をおおわないので、案内の間もホームを押せる。いつでも閉じられる。
 * ready: 一覧を読み終わったか（カードが出てから指す）。
 */
export default function NoahHomeGuide({ ready, onClose }: { ready: boolean; onClose: () => void }) {
  const { t } = useNoahLocale();
  const panel = useRef<HTMLElement>(null);
  /** 今の段。null は始まる前、-1 は指せる部品が 1 つも無い時。 */
  const [index, setIndex] = useState<number | null>(null);
  const started = index !== null;
  useEffect(() => {
    if (!ready || started) return;
    const frame = requestAnimationFrame(() => setIndex(noahGuideStep(-1, 1, part => find(part) !== null) ?? -1));
    return () => cancelAnimationFrame(frame);
  }, [ready, started]);
  useEffect(() => { if (started) panel.current?.focus({ preventScroll: true }); }, [started]);
  useEffect(() => {
    const target = index === null || index < 0 ? null : find(NOAH_GUIDE_PARTS[index]);
    if (!target) return;
    const { outline, outlineOffset } = target.style;
    target.style.outline = '3px solid var(--noah-action, #a14206)';
    target.style.outlineOffset = '3px';
    target.scrollIntoView({ block: 'center', behavior: window.matchMedia?.('(prefers-reduced-motion: reduce)').matches ? 'auto' : 'smooth' });
    return () => { Object.assign(target.style, { outline, outlineOffset }); };
  }, [index]);
  useEffect(() => {
    const onKey = (event: KeyboardEvent) => { if (event.key === 'Escape') onClose(); };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [onClose]);
  if (index === null) return null;
  const has = (part: NoahGuidePart) => find(part) !== null;
  function move(step: 1 | -1) {
    const next = noahGuideStep(index!, step, has);
    if (next !== null) setIndex(next);
    else if (step === 1) onClose();
  }
  return <section ref={panel} tabIndex={-1} className={styles.guide} aria-label={t('場所を見る')} data-noah-home-guide={index < 0 ? 'none' : NOAH_GUIDE_PARTS[index]}>
    <output>{index < 0 ? t('今の画面には、指せる場所がありません。') : <>
      <strong>{index + 1} / {NOAH_GUIDE_PARTS.length} · {t(NOAH_FIRST_STEPS[index][0])}</strong>
      <span>{t(NOAH_GUIDE_TEXT[NOAH_GUIDE_PARTS[index]])}</span>
    </>}</output>
    <div className={styles.buttons}>
      {index > 0 && <button type="button" onClick={() => move(-1)}>{t('前の場所へ')}</button>}
      {index >= 0 && <button type="button" className={styles.next} onClick={() => move(1)}>{t('次の場所へ')}</button>}
      <button type="button" className={styles.close} aria-label={t('案内を閉じる')} onClick={onClose}><X size={18} aria-hidden="true" /></button>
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
