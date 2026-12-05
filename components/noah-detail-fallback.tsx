'use client';
import { NoahText } from '@/components/noah-locale';


import styles from './noah-detail-plain.module.css';

export default function NoahDetailFallback({ operation, runnable, agent }: {
  operation: string;
  runnable: boolean;
  agent: boolean;
}) {
  const input = runnable
    ? '利用条件を確認し、使う前に入力項目と送信先を確かめます。'
    : '配布元・ライセンス・確認日を読み、利用できる版かを確かめます。';
  const action = runnable
    ? operation
    : agent
      ? 'このページは紹介情報を確認するためのものです。Noahでの接続と実行は、確認済みの接続先が表示されるまで始まりません。'
      : 'この資料がAgent本体ではなく、Agentを作る・動かすための関連資産であることを確認します。';
  const output = runnable
    ? '実行後の結果と保存先を確認します。画面の表示だけを処理成功とは扱いません。'
    : '確認できるのは公開された紹介情報と出典です。実行結果や購入完了を示すものではありません。';
  return <>
    <section className={styles.section} aria-label="使い方">
      <h2><NoahText text={"使い方"} /></h2>
      <ol className={styles.steps}>
        {[['入力', input], ['操作', action], ['出力', output]].map(([label, text]) => <li key={label}>
          <strong><span className={styles.flowLabel}>{label}</span>{text}</strong>
        </li>)}
      </ol>
    </section>
    <section className={styles.section} aria-label="公開設計図">
      <h2>公開設計図</h2>
      <p className={styles.source}>公開されている設計図はまだありません。確認できた入力・操作・出力を上に表示しています。詳しい根拠は「詳しい情報」の配布元・出典から確認できます。</p>
    </section>
  </>;
}
