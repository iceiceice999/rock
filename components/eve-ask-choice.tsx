'use client';

import { useState } from 'react';
import styles from './eve-ask-choice.module.css';

const userBubble = 'M7 10h14a5 5 0 0 1 5 5v15l-5-4H7a5 5 0 0 1-5-5v-6a5 5 0 0 1 5-5Z';
const questionBubble = 'M8 3h18a6 6 0 0 1 6 6v13a6 6 0 0 1-6 6H9l-7 5V9a6 6 0 0 1 6-6Z';

function QuestionMark({ flipped = false }: { flipped?: boolean }) {
  return <g transform={flipped ? 'translate(34 0) scale(-1 1)' : undefined}>
    <path d="M12 12a5 5 0 1 1 8 4c-2 1-3 2-3 4" strokeWidth="3" />
    <circle cx="17" cy="24" r="1.55" fill="currentColor" stroke="none" />
  </g>;
}

function UserMessage() {
  return <>
    <path d={userBubble} />
    <path d="M8 16h12M8 21h8" />
  </>;
}

function PlanSheet() {
  return <>
    <rect x="2" y="3" width="24" height="32" rx="4" />
    <path d="M13 11h7M13 19h7M13 27h7" />
    <path d="M8 11h.1M8 19h.1M8 27h.1" strokeWidth="2.8" />
  </>;
}

function NextStep({ x }: { x: number }) {
  return <path transform={`translate(${x} 0)`} d="M0 19h8m-4-4 4 4-4 4" />;
}

function ChoicePicture({ ask, rtl, animate }: { ask: boolean; rtl: boolean; animate: boolean }) {
  return <svg aria-hidden="true" className={styles.picture} data-animate={animate || undefined}
    viewBox="0 0 156 38" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round">
    <g transform={rtl ? 'translate(156 0) scale(-1 1)' : undefined}>
      {ask ? <>
        <g className={styles.step} transform="translate(1 0)"><UserMessage /></g>
        <g className={styles.step}>
          <NextStep x={31} />
          <g transform="translate(41 0)">
            <path d={questionBubble} />
            <QuestionMark />
          </g>
        </g>
        <g className={styles.step}>
          <NextStep x={77} />
          <g transform="translate(87 0)"><UserMessage /></g>
        </g>
        <g className={styles.step}>
          <NextStep x={117} />
          <g transform="translate(127 0)"><PlanSheet /></g>
        </g>
      </> : <>
        <g className={styles.step} transform="translate(40 0)"><UserMessage /></g>
        <g className={styles.step}>
          <NextStep x={74} />
          <g transform="translate(88 0)"><PlanSheet /></g>
        </g>
      </>}
    </g>
  </svg>;
}

export function EveAskMark({ rtl }: { rtl: boolean }) {
  return <svg className={styles.mark} viewBox="0 0 34 36" aria-hidden="true"
    stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" fill="none">
    <path d={questionBubble} className={styles.markBubble} transform={rtl ? 'translate(34 0) scale(-1 1)' : undefined} />
    <QuestionMark flipped={rtl} />
  </svg>;
}

type EveAskChoiceProps = {
  ask: boolean;
  disabled: boolean;
  askAvailable: boolean;
  rtl: boolean;
  labels: { group: string; makeNow: string; askFirst: string };
  onChange: (ask: boolean) => void;
};

export function EveAskChoice({ ask, disabled, askAvailable, rtl, labels, onChange }: EveAskChoiceProps) {
  const [activation, setActivation] = useState<{ ask: boolean; count: number }>();

  /* oxlint-disable-next-line jsx-a11y/prefer-tag-over-role -- 作業票414の指定に合わせ、二つのボタンを role="group" でまとめる。 */
  return <div className={styles.choices} role="group" aria-label={labels.group} dir={rtl ? 'rtl' : 'ltr'}>
    {[false, true].map(choice => {
      const selected = ask === choice;
      const animated = selected && activation?.ask === choice ? activation.count : 0;
      const label = choice ? labels.askFirst : labels.makeNow;
      return <button key={String(choice)} type="button" aria-pressed={selected} aria-label={label}
        disabled={disabled || (choice && !selected && !askAvailable)}
        onClick={() => {
          if (selected) return;
          setActivation(previous => ({ ask: choice, count: (previous?.count ?? 0) + 1 }));
          onChange(choice);
        }}>
        <ChoicePicture key={animated} ask={choice} rtl={rtl} animate={animated > 0} />
        {selected && <span className={styles.label} aria-hidden="true">{label}</span>}
      </button>;
    })}
  </div>;
}
