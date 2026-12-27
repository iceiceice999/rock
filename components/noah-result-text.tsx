/** 届いた成果の文。文章はそのまま、Markdown の表は表として出す（作業票 417 の 3.2）。広い表は、表の中だけを横に動かす。 */
import { noahResultBlocks } from '@/lib/noah-result-tables';
import styles from './noah-result-text.module.css';

export default function NoahResultText({ text }: { text: string }) {
  return <>{noahResultBlocks(text).map((block, index) => block.kind === 'text'
    ? <pre key={index}>{block.text}</pre>
    // 横に動かせる所は、キーボードでも動かせるようにする。
    // oxlint-disable-next-line jsx-a11y/no-noninteractive-tabindex
    : <section key={index} className={styles.scroll} tabIndex={0} aria-label={block.head.filter(Boolean).join('・')}>
      <table className={styles.table}>
        <thead><tr>{block.head.map((cell, at) => <th key={at} scope="col">{cell}</th>)}</tr></thead>
        <tbody>{block.rows.map((row, at) => <tr key={at}>{row.map((cell, column) => <td key={column}>{cell}</td>)}</tr>)}</tbody>
      </table>
    </section>)}</>;
}
