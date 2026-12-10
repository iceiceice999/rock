'use client';

import { useId } from 'react';
import type { NoahPin } from '@/lib/noah-pin-scene';
import type { NoahPinTopic } from '@/lib/noah-pins';
import NoahAppIcon from './noah-app-icon';
import NoahPinSceneArt from './noah-pin-scene';
import { useNoahLocale } from './noah-locale';
import styles from './noah-usage-guide.module.css';

export type NoahUsageCase = {
  title: string;
  description?: string;
  input?: string;
  output?: string;
};

function Flow({ input, output }: { input?: string; output?: string }) {
  const { t } = useNoahLocale();
  return <dl className={styles.flow}>
    {input && <div><dt>{t('入力')}</dt><dd dir="auto">{input}</dd></div>}
    {output && <div><dt>{t('出力')}</dt><dd dir="auto">{output}</dd></div>}
  </dl>;
}

/** 出す用途の例（名前があり、説明か入力か出力がある物を 2 つまで）。詳細の骨組みが、この節を出すかを決める時にも使う。 */
export function noahUsageExamples(cases: readonly NoahUsageCase[] = []): NoahUsageCase[] {
  return cases.filter(example => example.title.trim() && (example.description?.trim() || example.input?.trim() || example.output?.trim())).slice(0, 2);
}

/** Use the Agent's documented examples, published pin, or listing description. */
export default function NoahUsageGuide({ name, topic, cases = [], pin, summary }: {
  name: string;
  topic: NoahPinTopic;
  cases?: readonly NoahUsageCase[];
  pin?: NoahPin;
  summary?: string;
}) {
  const id = useId();
  const { t, locale } = useNoahLocale();
  const examples = noahUsageExamples(cases);
  const art = <NoahAppIcon name={name} topic={topic} className={styles.icon} />;
  return <section className={styles.guide} aria-labelledby={id}>
    <h2 id={id}>{locale === 'ja' ? 'こんな用途に使えます' : t('こんな事を頼めます')}</h2>
    <div className={examples.length > 1 ? styles.cards : undefined}>
      {examples.length > 0 ? examples.map((example, index) => <article className={styles.card} key={index}>
        {(!example.input && !example.output) && art}
        <h3 dir="auto">{t(example.title)}</h3>
        {example.description && <p dir="auto">{t(example.description)}</p>}
        {(example.input || example.output) && <Flow input={example.input && t(example.input)} output={example.output && t(example.output)} />}
      </article>) : pin ? <figure className={styles.card}>
        <figcaption><h3 dir="auto">{pin.title}</h3></figcaption>
        <div className={styles.diagram}><NoahPinSceneArt scene={pin.scene} tone={0} /></div>
        <Flow input={pin.give} output={pin.get} />
      </figure> : <article className={`${styles.card} ${styles.description}`}>
        <div className={styles.agent}>{art}<strong dir="auto">{name}</strong></div>
        <div className={styles.purpose}><p dir="auto">{summary?.trim() || t('（説明はありません）')}</p></div>
      </article>}
    </div>
  </section>;
}
