'use client';
/**
 * 届ける注文の一覧（作業票 417 の 3.4）。売り場から本人が書き出した注文の CSV を、この端末の中だけで読む。
 * 送らない・保存しない・発送しない。決まりは lib/noah-order-todo.ts。
 */
import { useMemo, useState } from 'react';
import { useNoahLocale } from '@/components/noah-locale';
import { noahDepositText } from '@/lib/noah-deposit-match';
import { NOAH_ORDER_LIMITS, noahOrderColumns, noahOrders, noahOrderTable, type NoahOrder, type NoahOrderColumns, type NoahOrderRole, type NoahOrderState, type NoahOrderTable } from '@/lib/noah-order-todo';
import styles from './noah-unified.module.css';
import form from './noah-first-earning.module.css';

const ROLES: Record<NoahOrderRole, string> = {
  id: '注文番号の列', date: '注文の日の列（無くてもよい）', item: '品物の列（無くてもよい）', count: '数の列（無くてもよい）',
  pay: '支払いの様子の列（無くてもよい）', send: '発送の様子の列（無くてもよい）', cancel: '取り消しの列（無くてもよい）',
};
const BOXES: readonly [NoahOrderState, string, boolean][] = [
  ['ship', '届ける注文（古い順）', true], ['check', '売り場で確かめる注文', true], ['wait', '支払いを待つ注文', false], ['done', '送った注文', false], ['cancelled', '取り消された注文', false],
];

export default function NoahOrderTodo() {
  const { t } = useNoahLocale();
  const [files, setFiles] = useState<{ name: string; table: NoahOrderTable }[]>([]);
  const [columns, setColumns] = useState<NoahOrderColumns | null>(null);
  const [error, setError] = useState('');

  async function open(list: FileList | null) {
    const picked = [...list ?? []];
    if (!picked.length) return;
    setFiles([]); setColumns(null); setError('');
    try {
      if (picked.length > NOAH_ORDER_LIMITS.files) throw Error('一度に読めるファイルは 12 個までです。');
      const read = await Promise.all(picked.map(async (file) => ({ name: file.name, table: noahOrderTable(noahDepositText(new Uint8Array(await file.arrayBuffer()))) })));
      const header = JSON.stringify(read[0].table.header);
      if (read.some((file) => JSON.stringify(file.table.header) !== header)) throw Error('見出しの違うファイルが混ざっています。同じ所から書き出した物だけを選んでください。');
      setFiles(read); setColumns(noahOrderColumns(read[0].table.header));
    } catch (reason) { setError(reason instanceof Error ? reason.message : 'ファイルを読めませんでした。'); }
  }
  const result = useMemo(() => files.length && columns && columns.id !== null ? noahOrders(files, columns) : null, [files, columns]);
  const line = (order: NoahOrder) => [order.date, order.id, order.items.map((item) => item.count === null ? item.name : `${item.name} × ${item.count}`).join('、'), order.state === 'check' && order.words.join('・')].filter(Boolean).join(' · ');

  return <section className={styles.task} data-noah-order-todo="">
    <h2>{t('届ける注文')}</h2>
    <p>{t('売り場から書き出した注文の CSV を選ぶと、届ける物を古い順に並べます。名前や住所の列は読みません。ファイルはこの端末の中だけで読み、送りも保存もしません。')}</p>
    <div className={form.form}>
      <label>{t('注文の CSV')}<input type="file" multiple accept=".csv,text/csv" onChange={(event) => { void open(event.target.files); }} /></label>
      {error && <p role="alert" className={styles.error}>{t(error)}</p>}
      {columns && <details open={columns.id === null || (columns.pay === null && columns.send === null)}>
        <summary>{t(columns.id === null || (columns.pay === null && columns.send === null) ? '列を選んでください' : '読んだ列を確かめる')}</summary>
        <div className={form.form}>{(Object.keys(ROLES) as NoahOrderRole[]).map((role) => <label key={role}>{t(ROLES[role])}
          <select value={columns[role] ?? ''} onChange={(event) => setColumns({ ...columns, [role]: event.target.value === '' ? null : Number(event.target.value) })}>
            <option value="">{t('選ばない')}</option>
            {files[0].table.header.map((name, at) => <option key={at} value={at}>{name || t('{count} 列目', { count: at + 1 })}</option>)}
          </select></label>)}</div>
      </details>}
    </div>
    {result && <div aria-live="polite">
      <h3>{t('届ける注文 {count} 件', { count: result.orders.filter((order) => order.state === 'ship').length })}</h3>
      <p className={styles.meta}>{t('支払いが済み、まだ送っていないと CSV で分かる注文だけを数えています。発送と売り場の操作は、あなたがします。')}</p>
      {BOXES.map(([state, title, shown]) => {
        const orders = result.orders.filter((order) => order.state === state);
        return !!orders.length && <details key={state} open={shown}><summary>{t(title)}（{orders.length}）</summary><ul>{orders.map((order) => <li key={order.id}>{line(order)}</li>)}</ul></details>;
      })}
      {!!result.unreadable.length && <details open><summary>{t('注文番号が無く、読めなかった行')}（{result.unreadable.length}）</summary>
        <ul>{result.unreadable.map((row) => <li key={`${row.file}:${row.line}`}>{row.file} · {t('{count} 行目', { count: row.line })}</li>)}</ul></details>}
    </div>}
  </section>;
}
