'use client';
/* oxlint-disable next/no-html-link-for-pages -- These links preserve the editor's native unsaved-changes prompt. */
import { ArrowRight, Code2, Play, Plug, Store } from 'lucide-react';
import { noahEngineeringHref, noahEngineeringSteps, type NoahEngineeringStep } from '@/lib/noah-engineering';
import { useNoahLocale } from './noah-locale';
import styles from './noah-engineering.module.css';

export const engineeringActions = {
  create: { label: '自分のAgentを作る', Icon: Code2 },
  connect: { label: '外部Agentをつなぐ', Icon: Plug },
  test: { label: '動きを試す', Icon: Play },
  publish: { label: 'ストアに載せる', Icon: Store },
} as const;

export default function NoahEngineeringActions({ agent, personal = false, step, management = false }: {
  agent?: string | null; personal?: boolean; step?: NoahEngineeringStep | null; management?: boolean;
}) {
  const { t } = useNoahLocale();
  return <nav className={styles.actions} aria-label={t('Agentの作業を選ぶ')}>
    {noahEngineeringSteps.map(key => {
      const { label, Icon } = engineeringActions[key];
      const href = personal && key === 'test'
        ? '#noah-personal-use'
        : noahEngineeringHref(key, agent, { management }) + '#engineering-work';
      return <a key={key} href={href} aria-current={step === key ? 'step' : undefined}>
        <Icon className={styles.icon} size={22} strokeWidth={1.7} aria-hidden="true" />
        <span>{t(label)}</span><ArrowRight className={styles.arrow} size={16} aria-hidden="true" />
      </a>;
    })}
  </nav>;
}
