'use client';

import { useId, type CSSProperties } from 'react';
import { NOAH_PANEL_SCENES, noahPanelLook, noahWorkPanels, type NoahPanelRun, type NoahWorkPanel } from '@/lib/noah-work-panels';
import type { NoahLocale } from '@/lib/noah-i18n';
import { useNoahLocale } from './noah-locale';
import styles from './noah-work-panels.module.css';

const COPY = {
  ja: { character: (label: string) => label + 'の場面のキャラクター', count: (at: number, total: number) => at + ' / 全 ' + total + ' コマ' },
  en: { character: (label: string) => label + ' scene character', count: (at: number, total: number) => at + ' / ' + total + ' panels' },
  'zh-CN': { character: (label: string) => label + '场景的角色', count: (at: number, total: number) => '第 ' + at + ' 格，共 ' + total + ' 格' },
  ko: { character: (label: string) => label + ' 장면의 캐릭터', count: (at: number, total: number) => at + ' / 전체 ' + total + ' 컷' },
  es: { character: (label: string) => 'Personaje de la escena: ' + label, count: (at: number, total: number) => at + ' / ' + total + ' viñetas' },
  ar: { character: (label: string) => 'شخصية المشهد: ' + label, count: (at: number, total: number) => at + ' / ' + total + ' لوحات' },
} satisfies Record<NoahLocale, { character: (label: string) => string; count: (at: number, total: number) => string }>;

function PanelSymbols({ id }: { id: string }) {
  return <svg aria-hidden="true" width="0" height="0" className={styles.symbols}>
    <defs>
      <symbol id={id + "-base-object"} viewBox="0 0 120 140">
        <path d="M38 52 C30 10, 90 10, 82 52" fill="none" stroke="#141414" strokeWidth="13" strokeLinecap="round"/>
        <path d="M38 52 C30 10, 90 10, 82 52" fill="none" stroke="var(--c)" strokeWidth="6" strokeLinecap="round"/>
        <ellipse cx="60" cy="88" rx="44" ry="40" fill="var(--c)" stroke="#141414" strokeWidth="4"/>
        <path d="M28 78 C30 66, 40 58, 50 56" fill="none" stroke="#FFFFFF" strokeWidth="4" strokeLinecap="round"/>
        <use href={"#" + id + "-face"}/>
      </symbol>
      <symbol id={id + "-base-robot"} viewBox="0 0 120 140">
        <path d="M60 30 L60 14" fill="none" stroke="#141414" strokeWidth="4" strokeLinecap="round"/>
        <circle cx="60" cy="11" r="6" fill="var(--c)" stroke="#141414" strokeWidth="4"/>
        <rect x="18" y="30" width="84" height="96" rx="18" fill="var(--c)" stroke="#141414" strokeWidth="4"/>
        <rect x="28" y="66" width="64" height="48" rx="12" fill="#FFFFFF" stroke="#141414" strokeWidth="4"/>
        <path d="M6 82 L18 82 M102 82 L114 82" fill="none" stroke="#141414" strokeWidth="4" strokeLinecap="round"/>
        <use href={"#" + id + "-face"}/>
      </symbol>
      <symbol id={id + "-base-animal"} viewBox="0 0 120 140">
        <path d="M26 58 C2 56, 0 106, 20 110 C34 102, 36 76, 26 58 Z" fill="var(--c)" stroke="#141414" strokeWidth="4" strokeLinejoin="round"/>
        <path d="M94 58 C118 56, 120 106, 100 110 C86 102, 84 76, 94 58 Z" fill="var(--c)" stroke="#141414" strokeWidth="4" strokeLinejoin="round"/>
        <ellipse cx="60" cy="88" rx="42" ry="40" fill="#FFFFFF" stroke="#141414" strokeWidth="4"/>
        <ellipse cx="74" cy="85" rx="14" ry="13" fill="var(--c)"/>
        <ellipse cx="60" cy="97" rx="5" ry="3.5" fill="#141414"/>
        <use href={"#" + id + "-face"}/>
      </symbol>
      <symbol id={id + "-base-human"} viewBox="0 0 120 140">
        <path d="M26 126 C26 92, 94 92, 94 126 Z" fill="var(--c)" stroke="#141414" strokeWidth="4" strokeLinejoin="round"/>
        <circle cx="60" cy="80" r="36" fill="#FFFFFF" stroke="#141414" strokeWidth="4"/>
        <path d="M25 74 C28 40, 92 40, 95 74 C80 60, 44 58, 25 74 Z" fill="#141414"/>
      <use href={"#" + id + "-face"}/>
      </symbol>
      <symbol id={id + "-face"} viewBox="0 0 120 140">
        <circle cx="46" cy="86" r="6" fill="#141414"/><circle cx="74" cy="86" r="6" fill="#141414"/>
        <circle cx="48" cy="84" r="2" fill="#FFFFFF"/><circle cx="76" cy="84" r="2" fill="#FFFFFF"/>
        <ellipse cx="34" cy="99" rx="6" ry="4" fill="#FFB3AD"/><ellipse cx="86" cy="99" rx="6" ry="4" fill="#FFB3AD"/>
        <path d="M52 102 Q60 110 68 102" fill="none" stroke="#141414" strokeWidth="3" strokeLinecap="round"/>
        <path d="M46 126 L44 138 M74 126 L76 138" fill="none" stroke="#141414" strokeWidth="5" strokeLinecap="round"/>
      </symbol>
    </defs>
  </svg>;
}

function Panel({ panel, id, locale, final = false }: {
  panel: NoahWorkPanel; id: string; locale: NoahLocale; final?: boolean;
}) {
  const [label, bubble, sfx] = NOAH_PANEL_SCENES[panel.scene][locale];
  const { base, hex } = noahPanelLook(panel.agent);
  return <figure className={styles.panel} data-surface={panel.index % 3} data-state={panel.state}
    data-final={final || undefined} style={{ '--c': hex } as CSSProperties}>
    <figcaption className={styles.label}>{panel.index + 1} · {label}</figcaption>
    <p className={styles.bubble}>{bubble}</p>
    {sfx && <span className={styles.sfx}>{sfx}</span>}
    {/* oxlint-disable-next-line jsx-a11y/prefer-tag-over-role -- 既存の SVG の形を、一枚の絵として読み上げる。 */}
    <svg className={styles.character} viewBox="0 0 120 140" role="img" aria-label={COPY[locale].character(label)}>
      <use href={"#" + id + "-base-" + base} />
    </svg>
  </figure>;
}

export function NoahWorkPanels({ run }: { run: NoahPanelRun }) {
  const { locale } = useNoahLocale();
  const id = useId();
  const { panels, final, total, currentIndex } = noahWorkPanels(run);
  const current = panels.find((panel) => panel.state === 'now');
  const reached = panels.filter((panel) => panel.state === 'done' || panel.state === 'stopped');
  const count = COPY[locale].count(currentIndex, total);
  const color = noahPanelLook(current?.agent ?? null).hex;
  return <div className={styles.book} data-noah-work-panels>
    <PanelSymbols id={id} />
    {final ? <div className={styles.episode}>
      {panels.map((panel) => <Panel key={panel.index} panel={panel} id={id} locale={locale} />)}
      <Panel panel={final} id={id} locale={locale} final />
    </div> : <>
      {current && <Panel panel={current} id={id} locale={locale} />}
      <div className={styles.progress} style={{ '--c': color } as CSSProperties}>
        <div className={styles.segments} aria-hidden="true">
          {[...panels.map((panel) => panel.state), 'next'].map((state, index) => <span key={index} data-state={state} />)}
        </div>
        <span aria-live="polite">{count}</span>
      </div>
      {reached.length > 0 && <div className={styles.history}>
        {reached.map((panel) => <Panel key={panel.index} panel={panel} id={id} locale={locale} />)}
      </div>}
    </>}
  </div>;
}
