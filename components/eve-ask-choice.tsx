'use client';

import { MessageCircle, Bot } from 'lucide-react';
import { useState } from 'react';
import styles from './eve-ask-choice.module.css';

const userBubble = 'M7 10h14a5 5 0 0 1 5 5v15l-5-4H7a5 5 0 0 1-5-5v-6a5 5 0 0 1 5-5Z';
const eveBubble = 'M7 3h20a6 6 0 0 1 6 6v13a6 6 0 0 1-6 6H8l-7 5V9a6 6 0 0 1 6-6Z';

function UserMessage() {
  return <>
    <path d={userBubble} />
    <path d="M8 16h12M8 21h8" />
  </>;
}

/** Eve の答え。中の文が多いほど、その場で答えが返る事が見て分かる。 */
function EveAnswer() {
  return <>
    <path d={eveBubble} />
    <path d="M9 10h16M9 16h16M9 22h9" />
  </>;
}

function PlanSheet() {
  return <>
    <rect x="2" y="3" width="24" height="32" rx="4" />
    <path d="M13 11h7M13 19h7M13 27h7" />
    <path d="M8 11h.1M8 19h.1M8 27h.1" strokeWidth="2.8" />
  </>;
}

/** できた Agent。頭・目・体・手だけの、小さい 1 人。 */
function NewAgent() {
  return <>
    <path d="M17 1v4" />
    <rect x="6" y="5" width="22" height="16" rx="8" />
    <path d="M13 12v2M21 12v2" strokeWidth="2.8" />
    <path d="M9 35v-4a8 8 0 0 1 16 0v4ZM9 30l-6-4M25 30l6-4" />
  </>;
}

function NextStep({ x }: { x: number }) {
  return <path transform={`translate(${x} 0)`} d="M0 19h8m-4-4 4 4-4 4" />;
}

function ChoicePicture({ build, rtl, animate }: { build: boolean; rtl: boolean; animate: boolean }) {
  return <svg aria-hidden="true" className={styles.picture} data-animate={animate || undefined}
    viewBox="0 0 156 38" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round">
    <g transform={rtl ? 'translate(156 0) scale(-1 1)' : undefined}>
      {build ? <>
        <g className={styles.step} transform="translate(14 0)"><UserMessage /></g>
        <g className={styles.step}>
          <NextStep x={45} />
          <g transform="translate(58 0)"><PlanSheet /></g>
        </g>
        <g className={styles.step}>
          <NextStep x={91} />
          <g transform="translate(106 1)"><NewAgent /></g>
        </g>
      </> : <>
        <g className={styles.step} transform="translate(37 0)"><UserMessage /></g>
        <g className={styles.step}>
          <NextStep x={69} />
          <g transform="translate(84 0)"><EveAnswer /></g>
        </g>
      </>}
    </g>
  </svg>;
}

/** 「Agentを作る」を選んでいる間、入力欄の角に付く印。 */
export function EveBuildMark({ rtl }: { rtl: boolean }) {
  return <svg className={styles.mark} viewBox="0 0 34 37" aria-hidden="true"
    stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" fill="none">
    <g className={styles.markBody} transform={rtl ? 'translate(34 0) scale(-1 1)' : undefined}><NewAgent /></g>
  </svg>;
}

type EveAskChoiceProps = {
  compact?: boolean;
  /** 真＝Agent を作る（設計する）。偽＝ふつうに相談（その場で答える）。 */
  build: boolean;
  disabled: boolean;
  buildAvailable: boolean;
  rtl: boolean;
  labels: { group: string; talk: string; build: string };
  onChange: (build: boolean) => void;
};

export function EveAskChoice({ compact, build, disabled, buildAvailable, rtl, labels, onChange }: EveAskChoiceProps) {
  const [activation, setActivation] = useState<{ build: boolean; count: number }>();

  /* oxlint-disable-next-line jsx-a11y/prefer-tag-over-role -- 作業票414の指定に合わせ、二つのボタンを role="group" でまとめる。 */
  return <div className={styles.choices} role="group" aria-label={labels.group} dir={rtl ? 'rtl' : 'ltr'}>
    {[false, true].map(choice => {
      const selected = build === choice;
      const animated = selected && activation?.build === choice ? activation.count : 0;
      const label = choice ? labels.build : labels.talk;
      return <button key={String(choice)} type="button" aria-pressed={selected} aria-label={label}
        disabled={disabled || (choice && !selected && !buildAvailable)}
        onClick={() => {
          if (selected) return;
          setActivation(previous => ({ build: choice, count: (previous?.count ?? 0) + 1 }));
          onChange(choice);
        }}>
        {compact ? (choice ? <Bot size={18} aria-hidden="true" /> : <MessageCircle size={18} aria-hidden="true" />) : <ChoicePicture key={animated} build={choice} rtl={rtl} animate={animated > 0} />}
        <span className={styles.label} aria-hidden="true">{label}</span>
      </button>;
    })}
  </div>;
}
