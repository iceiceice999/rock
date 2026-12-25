'use client';

import { useEffect, useRef, useState } from 'react';
import Link from 'next/link';
import { X } from 'lucide-react';
import { NOAH_GUIDE_COOKIE, NOAH_GUIDE_STEPS, NOAH_GUIDE_TEXT, NOAH_HOME_GUIDE_HREF, noahGuideAutoOnce, noahGuideBoxTop, noahGuideStep, noahGuideTarget, type NoahGuideMark } from '@/lib/noah-home-guide';
import { useNoahLocale } from './noah-locale';
import styles from './noah-home-guide.module.css';

const shown = (element: HTMLElement) => element.getClientRects().length > 0;
const find = (step: number) => noahGuideTarget<HTMLElement>(step, document as unknown as { querySelectorAll(selector: string): ArrayLike<HTMLElement> }, shown);

/** 自動で出す時に 1 回だけ呼ぶ。出してよければ true（同時に「出した」と書く）。 */
function claimAuto() {
  let session: Storage | null = null;
  try { session = window.sessionStorage; } catch { /* 保存先を止めている。 */ }
  return noahGuideAutoOnce({
    readCookie: () => document.cookie,
    writeCookie: () => { document.cookie = `${NOAH_GUIDE_COOKIE}=seen; Path=/noah; Max-Age=31536000; SameSite=Lax${window.location.protocol === 'https:' ? '; Secure' : ''}`; },
    session,
  });
}

/** 箱を置いてよい所。頭の帯（貼り付いている）の下から、スマホは下の 3 つのボタンの上、PC は画面の下まで。 */
function freeArea() {
  const header = document.querySelector('header[data-store-header]')?.getBoundingClientRect().bottom ?? 64;
  const nav = Array.from(document.querySelectorAll('nav')).map(node => ({ style: getComputedStyle(node), rect: node.getBoundingClientRect() }))
    .filter(({ style, rect }) => style.position === 'fixed' && rect.height > 0).map(({ rect }) => rect.top);
  return { top: Math.max(0, header) + 8, bottom: Math.min(window.innerHeight, ...nav) - 8 };
}
/** ほかの窓（子画面・開いている一覧の設定）が手前にあるか。 */
const layerOpen = () => {
  for (const selector of ['dialog[open]', ':popover-open']) try { if (document.querySelector(selector)) return true; } catch { /* 古いブラウザ。 */ }
  return false;
};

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
    const frame = requestAnimationFrame(() => {
      const first = at(noahGuideStep(-1, 1, step => find(step) !== null));
      // 自動の時は、指せる物があって、まだ一度も出していない時だけ。
      setNow(first && (!auto || claimAuto()) ? first : 'none');
    });
    return () => cancelAnimationFrame(frame);
  }, [ready, started, auto]);
  useEffect(() => { if (started && !auto) panel.current?.focus({ preventScroll: true }); }, [started, auto]);
  const step = now === null || now === 'none' ? null : now.step;
  const mark = now === null || now === 'none' ? null : now.mark;
  useEffect(() => {
    const target = step === null ? null : find(step)?.element;
    if (!target) return;
    const { outline, outlineOffset } = target.style;
    target.style.outline = '3px solid var(--noah-action, #a14206)';
    target.style.outlineOffset = '3px';
    // 歩く Eve は、指している間だけ止まる（lib/noah-mascot-walk.ts）。
    target.setAttribute('data-noah-guide-active', '');
    let frame = 0;
    const place = () => {
      frame = 0;
      const box = panel.current;
      if (box) box.style.top = `${Math.round(noahGuideBoxTop(target.getBoundingClientRect(), box.offsetHeight, freeArea()))}px`;
    };
    const later = () => { frame ||= requestAnimationFrame(place); };
    if (!still && mark !== 'eve') window.scrollBy({ top: target.getBoundingClientRect().top - freeArea().top - 8,
      behavior: window.matchMedia?.('(prefers-reduced-motion: reduce)').matches ? 'auto' : 'smooth' });
    place();
    window.addEventListener('scroll', later, { passive: true });
    window.addEventListener('resize', later);
    const resized = typeof ResizeObserver === 'undefined' ? null : new ResizeObserver(later);
    resized?.observe(target);
    resized?.observe(document.body);
    return () => {
      cancelAnimationFrame(frame);
      window.removeEventListener('scroll', later);
      window.removeEventListener('resize', later);
      resized?.disconnect();
      target.removeAttribute('data-noah-guide-active');
      Object.assign(target.style, { outline, outlineOffset });
    };
  }, [step, mark, still]);
  useEffect(() => {
    // 閉じるのは、案内が一番手前の時だけ。ほかの窓は、同じキーで自分が閉じる。それより先に見るため、capture で聞く。
    const onKey = (event: KeyboardEvent) => {
      if (event.key !== 'Escape' || layerOpen()) return;
      const focused = document.activeElement;
      if (!focused || focused === document.body || panel.current?.contains(focused)) onClose();
    };
    window.addEventListener('keydown', onKey, true);
    return () => window.removeEventListener('keydown', onKey, true);
  }, [onClose]);
  if (now === null || (now === 'none' && auto)) return null;
  function move(by: 1 | -1) {
    const next = at(noahGuideStep(step ?? -1, by, candidate => find(candidate) !== null));
    setMoved(true);
    if (next) setNow(next);
    else if (by === 1) onClose();
  }
  return <section ref={panel} tabIndex={-1} className={styles.guide} aria-label={t('場所を見る')} data-noah-home-guide={now === 'none' ? 'none' : now.mark}>
    <output>{now === 'none' ? t('今の画面には、指せる場所がありません。') : <>
      <strong><bdi dir="ltr">{now.step + 1} / {NOAH_GUIDE_STEPS.length}</bdi></strong>
      <span>{t(NOAH_GUIDE_TEXT[now.mark])}</span>
    </>}</output>
    <div className={styles.buttons}>
      {now !== 'none' && now.step > 0 && <button type="button" onClick={() => move(-1)}>{t('前の場所へ')}</button>}
      {now !== 'none' && <button type="button" className={styles.next} onClick={() => move(1)}>{t('次の場所へ')}</button>}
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
