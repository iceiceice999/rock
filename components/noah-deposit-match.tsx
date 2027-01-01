'use client';
/**
 * 入金の照合（作業票 417 の 3.7）。売り場と銀行から本人が書き出した CSV を、この端末の中だけで照らす。
 * 送らない・保存しない。画面を閉じると消える。決まりは lib/noah-deposit-match.ts。
 */
import { useMemo, useState } from 'react';
import { useNoahLocale } from '@/components/noah-locale';
import { NOAH_DEPOSIT_LIMITS, noahDepositColumns, noahDepositMatch, noahDepositRows, noahDepositTable, noahDepositText,
  type NoahDepositColumns, type NoahDepositKind, type NoahDepositRead, type NoahDepositRole, type NoahDepositRow, type NoahDepositTable } from '@/lib/noah-deposit-match';
import styles from './noah-unified.module.css';
import form from './noah-first-earning.module.css';

type Loaded = { files: { name: string; table: NoahDepositTable }[]; columns: NoahDepositColumns; error: string };
const EMPTY: Loaded = { files: [], columns: { date: null, amount: null, text: null, id: null }, error: '' };
const KINDS: Record<NoahDepositKind, { title: string; date: string; amount: string }> = {
  sales: { title: '売り場の売上・振込の CSV', date: '振込の日の列', amount: '振込の額の列' },
  bank: { title: '銀行の入出金の CSV', date: '日付の列', amount: '入金の額の列' },
};
const ROLES: readonly NoahDepositRole[] = ['date', 'amount', 'text', 'id'];
const REASONS: Record<NoahDepositRead['unreadable'][number]['reason'], string> = {
  date: '日付が読めません', amount: '金額が読めません', id: '同じ番号で中身が違います',
};
const message = (error: unknown) => error instanceof Error ? error.message : 'ファイルを読めませんでした。';

export default function NoahDepositMatch() {
  const { t, locale } = useNoahLocale();
  const [loaded, setLoaded] = useState<Record<NoahDepositKind, Loaded>>({ sales: EMPTY, bank: EMPTY });
  const money = new Intl.NumberFormat(locale, { style: 'currency', currency: 'JPY' });

  async function open(kind: NoahDepositKind, list: FileList | null) {
    const picked = [...list ?? []];
    if (!picked.length) return;
    let next: Loaded;
    try {
      if (picked.length > NOAH_DEPOSIT_LIMITS.files) throw Error('一度に読めるファイルは 12 個までです。');
      const files = await Promise.all(picked.map(async (file) => ({ name: file.name, table: noahDepositTable(noahDepositText(new Uint8Array(await file.arrayBuffer())), kind) })));
      const header = JSON.stringify(files[0].table.header);
      // 形の違うファイルを 1 つの列の選び方で読むと、別の列を金額と読むおそれがある。
      if (files.some((file) => JSON.stringify(file.table.header) !== header)) throw Error('見出しの違うファイルが混ざっています。同じ所から書き出した物だけを選んでください。');
      next = { files, columns: noahDepositColumns(files[0].table.header, kind), error: '' };
    } catch (error) { next = { ...EMPTY, error: message(error) }; }
    setLoaded((old) => ({ ...old, [kind]: next }));
  }

  const result = useMemo(() => {
    const read = (kind: NoahDepositKind) => {
      const { files, columns } = loaded[kind];
      return files.length && columns.date !== null && columns.amount !== null ? noahDepositRows(files, columns) : null;
    };
    const sales = read('sales'), bank = read('bank');
    return { sales, bank, match: sales && bank ? noahDepositMatch(sales.rows, bank.rows) : null };
  }, [loaded]);
  const unreadable = [...result.sales?.unreadable ?? [], ...result.bank?.unreadable ?? []];

  const line = (row: NoahDepositRow) => [row.date, row.text, row.id, money.format(row.amountYen)].filter(Boolean).join(' · ');
  const list = (title: string, rows: { key: string; text: string }[], open = false) => !!rows.length && <details open={open}>
    <summary>{t(title)}（{rows.length}）</summary>
    <ul>{rows.map((row) => <li key={row.key}>{row.text}</li>)}</ul>
  </details>;

  return <section className={styles.task} data-noah-deposit-match="">
    <h2>{t('入金の照合')}</h2>
    <p>{t('売り場と銀行の CSV から、金額と日付で入金の候補を探します。元の明細で振込名義と取引番号を確かめてください。ファイルはこの端末の中だけで読み、送りも保存もしません。')}</p>
    <div className={form.form}>{(['sales', 'bank'] as const).map((kind) => {
      const { files, columns, error } = loaded[kind];
      return <div key={kind} className={form.form}>
        <label>{t(KINDS[kind].title)}<input type="file" multiple accept=".csv,text/csv" onChange={(event) => { void open(kind, event.target.files); }} /></label>
        {error && <p role="alert" className={styles.error}>{t(error)}</p>}
        {!!files.length && <details open={columns.date === null || columns.amount === null}>
          <summary>{t(columns.date === null || columns.amount === null ? '列を選んでください' : '読んだ列を確かめる')}</summary>
          <div className={form.form}>{ROLES.map((role) => <label key={role}>{t(role === 'date' || role === 'amount' ? KINDS[kind][role] : role === 'text' ? '相手や内容の列（無くてもよい）' : '番号の列（無くてもよい）')}
            <select value={columns[role] ?? ''} onChange={(event) => {
              const at = event.target.value === '' ? null : Number(event.target.value);
              setLoaded((old) => ({ ...old, [kind]: { ...old[kind], columns: { ...old[kind].columns, [role]: at } } }));
            }}>
              <option value="">{t('選ばない')}</option>
              {files[0].table.header.map((name, at) => <option key={at} value={at}>{name || t('{count} 列目', { count: at + 1 })}</option>)}
            </select></label>)}</div>
        </details>}
      </div>;
    })}</div>
    {result.match && <div aria-live="polite">
      <h3>{t('入金候補の合計 {amount}', { amount: money.format(result.match.matchedYen) })}</h3>
      <p className={styles.meta}>{t('額が同じで、振込の日から 7 日以内の入金が 1 つに決まる物だけを数えています。')}</p>
      {list('入金の候補', result.match.matched.map(({ sale, deposit }) => ({ key: sale.key, text: `${line(sale)} → ${line(deposit)}` })), true)}
      {list('額が違う入金', result.match.different.map(({ sale, deposit, differenceYen }) => ({ key: sale.key, text: `${line(sale)} → ${line(deposit)}（${t('差 {amount}', { amount: money.format(differenceYen) })}）` })), true)}
      {list('同じ額がいくつもあり、決められない物', result.match.unclear.map((row) => ({ key: row.key, text: line(row) })), true)}
      {list('まだ入金が見つからない物', result.match.missing.map((row) => ({ key: row.key, text: line(row) })), true)}
      {list('売り場の CSV に無い入金', result.match.others.map((row) => ({ key: row.key, text: line(row) })))}
    </div>}
    {list('読めなかった行（数えていません）', unreadable.map((row) => ({ key: `${row.file}:${row.line}`, text: `${row.file} · ${t('{count} 行目', { count: row.line })} · ${t(REASONS[row.reason])}` })), true)}
  </section>;
}
