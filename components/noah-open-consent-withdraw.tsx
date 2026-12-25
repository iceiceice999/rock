'use client';
/**
 * 「みんなの表から外す」と「この記録を消す」（W-noah-data-commons-2。決まり R-noah-data-commons-02・13）。
 * 設定 NOAH_OPEN_DATA が閉じていても出す。閉じる前に同意した人も、いつでも外せて、自分の記録を消せるようにするため。
 * 開いただけでは通信しない。読むのも送るのも、本人が押した時だけ。何回押しても同じ結果になる。
 */
import { useRef, useState } from 'react';
import { noahBrowserStarted } from '@/lib/noah-browser-start';
import { noahPlainToolLabel } from '@/lib/noah-pain-words';
import { useNoahBrowserReady } from './noah-browser-ready';
import { useNoahLocale } from './noah-locale';
import styles from './noah-unified.module.css';
import own from './noah-pain-entrance.module.css';

type ActionState = { kind: 'idle' | 'sending' | 'done' | 'error'; text: string };
type PainRecord = { want: string; routeKey: string; day: string; accepted: boolean; open: boolean };

const IDLE: ActionState = { kind: 'idle', text: '' };
const recordKey = (record: PainRecord) => JSON.stringify([record.want, record.routeKey, record.day]);
/** 道の鍵（相手#道具）を、読みやすくする。部品のカードのデータは大きいので、ブラウザに持ち込まない。元の鍵は title に残す。 */
function routeLabel(routeKey: string) {
  const at = routeKey.lastIndexOf('#');
  if (at < 0) return routeKey;
  return `${routeKey.slice(0, at).replace(/^mcp-registry:/u, '')}（${noahPlainToolLabel(routeKey.slice(at + 1))}）`;
}

async function ownerScope(): Promise<string | null> {
  const profile = await fetch('/api/noah/profile', { headers: { Accept: 'application/json' } });
  return profile.ok ? ((await profile.json()) as { ownerScope?: string | null }).ownerScope ?? null : null;
}

const send = (scope: string, body: Record<string, string>) => fetch('/api/noah/pain-ledger', {
  method: 'POST',
  headers: { 'Content-Type': 'application/json', Accept: 'application/json', 'X-Rock-Owner-Scope': scope },
  body: JSON.stringify(body),
});

export default function NoahOpenConsentWithdraw() {
  const { t } = useNoahLocale();
  const browserReady = useNoahBrowserReady();
  const [state, setState] = useState<ActionState>(IDLE);
  const [records, setRecords] = useState<PainRecord[] | null>(null);
  // 続きの印。まだ古い記録がある時だけ入る。
  const [next, setNext] = useState<number | null>(null);
  const [list, setList] = useState<ActionState>(IDLE);
  const [confirming, setConfirming] = useState('');
  // 描き直しの前に 2 回押されても、要求を重ねない。取り消し・読み取り・消去は、1 つずつ行う。
  const running = useRef(false);
  const recordsHeading = useRef<HTMLHeadingElement | null>(null);
  const recordsList = useRef<HTMLUListElement | null>(null);
  const confirmText = useRef<HTMLParagraphElement | null>(null);
  const busy = state.kind === 'sending' || list.kind === 'sending';

  async function run(work: () => Promise<void>) {
    if (running.current) return;
    running.current = true;
    try { await work(); } finally { running.current = false; }
  }

  const withdraw = () => run(async () => {
    setState({ kind: 'sending', text: '外しています…' });
    try {
      if (!browserReady) await noahBrowserStarted();
      const scope = await ownerScope();
      if (!scope) { setState({ kind: 'error', text: '外すには、Noah を開き直してから、もう一度押してください。' }); return; }
      const response = await send(scope, { action: 'withdraw-open-consent' });
      const body = (await response.json().catch(() => ({}))) as { withdrawn?: boolean; error?: string };
      // 済んだと言うのは、サーバーが取り消したと答えた時だけ。
      if (!response.ok || body.withdrawn !== true) { setState({ kind: 'error', text: body.error ?? '外せませんでした。少し待ってから、もう一度押してください。' }); return; }
      setRecords((current) => current && current.map((record) => ({ ...record, open: false })));
      setState({ kind: 'done', text: 'みんなの表から外しました。次の読み取りから消えます。すでに人が書き写した物からは消せません。' });
    } catch {
      setState({ kind: 'error', text: '外せませんでした。通信を確かめてから、もう一度押してください。' });
    }
  });

  /** before が無ければ最初から読み直し、あれば続きを足す。 */
  const load = (before: number | null = null) => run(async () => {
    setConfirming('');
    setList({ kind: 'sending', text: '記録を読んでいます…' });
    try {
      if (!browserReady) await noahBrowserStarted();
      const response = await fetch(`/api/noah/pain-ledger?view=mine${before === null ? '' : `&before=${before}`}`, { headers: { Accept: 'application/json' }, cache: 'no-store' });
      if (response.status === 401) { setList({ kind: 'error', text: '記録を見るには、Noah を開き直してから、もう一度押してください。' }); return; }
      const body = (await response.json().catch(() => ({}))) as { records?: PainRecord[]; more?: boolean; next?: number; error?: string };
      if (!response.ok || !Array.isArray(body.records)) { setList({ kind: 'error', text: body.error ?? '記録を読めませんでした。少し待ってから、もう一度押してください。' }); return; }
      const found = body.records, shown = before === null ? 0 : records?.length ?? 0;
      setRecords((current) => (before === null ? found : [...(current ?? []), ...found]));
      setNext(body.more === true && typeof body.next === 'number' ? body.next : null);
      setList(IDLE);
      // 押したボタンが下へ動くか消えるので、足した最初の記録へ移る。
      if (before !== null) requestAnimationFrame(() => (recordsList.current?.children[shown] as HTMLElement | undefined)?.focus());
    } catch {
      setList({ kind: 'error', text: '記録を読めませんでした。通信を確かめてから、もう一度押してください。' });
    }
  });

  const remove = (record: PainRecord) => run(async () => {
    setList({ kind: 'sending', text: '記録を消しています…' });
    try {
      if (!browserReady) await noahBrowserStarted();
      const scope = await ownerScope();
      if (!scope) { setList({ kind: 'error', text: '消すには、Noah を開き直してから、もう一度押してください。' }); return; }
      const response = await send(scope, { action: 'delete-record', want: record.want, routeKey: record.routeKey, day: record.day });
      const body = (await response.json().catch(() => ({}))) as { deleted?: boolean; error?: string };
      // 消したと言い、一覧から外すのは、サーバーが消したと答えた時だけ（もう無い行も、消したと答える）。
      if (!response.ok || body.deleted !== true) { setList({ kind: 'error', text: body.error ?? '消せませんでした。少し待ってから、もう一度押してください。' }); return; }
      setRecords((current) => current && current.filter((one) => recordKey(one) !== recordKey(record)));
      setConfirming('');
      setList({ kind: 'done', text: '記録を消しました。すでに人が書き写した物からは消せません。' });
      requestAnimationFrame(() => recordsHeading.current?.focus());
    } catch {
      setList({ kind: 'error', text: '消せませんでした。通信を確かめてから、もう一度押してください。' });
    }
  });

  /** 押したボタンが消えるので、読む所（確かめの文）へ移る。 */
  function ask(key: string) {
    setList(IDLE);
    setConfirming(key);
    requestAnimationFrame(() => confirmText.current?.focus());
  }

  function keep() {
    setList(IDLE);
    setConfirming('');
    requestAnimationFrame(() => recordsHeading.current?.focus());
  }

  return <section className={styles.page} id="noah-open-consent" aria-labelledby="noah-open-consent-title">
    <div className={styles.groups}>
      <div className={styles.task}>
        <h2 id="noah-open-consent-title">{t('みんなの表')}</h2>
        <p>{t('「困りごとから選ぶ」で、みんなの表に足した記録を、全部まとめて外します。あなたの記録そのものは残ります。すでに人が書き写した物からは消せません。')}</p>
        <div className={styles.actions}>
          <button type="button" className={styles.secondary} disabled={busy} onClick={() => void withdraw()}>{t('みんなの表から外す')}</button>
        </div>
        {state.kind === 'error' && <p role="alert" className={styles.error}>{t(state.text)}</p>}
        {(state.kind === 'sending' || state.kind === 'done') && <output>{t(state.text)}</output>}
      </div>
      <div className={styles.task}>
        <h2 id="noah-own-records-title" ref={recordsHeading} tabIndex={-1}>{t('自分の記録')}</h2>
        <p>{t('「困りごとから選ぶ」で記録した物を見て、1 つずつ消せます。')}</p>
        <div className={styles.actions}>
          <button type="button" className={styles.secondary} disabled={busy} onClick={() => void load()}>{t('自分の記録を見る')}</button>
        </div>
        {list.kind === 'error' && <p role="alert" className={styles.error}>{t(list.text)}</p>}
        {(list.kind === 'sending' || list.kind === 'done') && <output>{t(list.text)}</output>}
        {/* 読めなかった時と、続きが残っている時は、無いと言わない。 */}
        {records?.length === 0 && next === null && (list.kind === 'idle' || list.kind === 'done') && <p>{t('記録はありません。')}</p>}
        {records && records.length > 0 && <ul className={own.records} ref={recordsList} aria-labelledby="noah-own-records-title">
          {records.map((record, index) => {
            const key = recordKey(record), facts = `noah-own-record-${index}`;
            return <li key={key} tabIndex={-1}>
              <dl className={own.facts} id={facts}>
                <div><dt>{t('使った道')}</dt><dd title={record.routeKey}>{routeLabel(record.routeKey)}</dd></div>
                <div><dt>{t('困りごとの型')}</dt><dd>{record.want}</dd></div>
                <div><dt>{t('記録した日')}</dt><dd>{record.day}</dd></div>
                <div><dt>{t('困りごと')}</dt><dd>{t(record.accepted ? '消えた' : '消えなかった')}</dd></div>
                <div><dt>{t('みんなの表')}</dt><dd>{t(record.open ? 'みんなの表に足している' : 'みんなの表に足していない')}</dd></div>
              </dl>
              {confirming === key
                ? <>
                  <p className={own.confirm} ref={confirmText} tabIndex={-1}>{t('元に戻せません。この記録を消しますか？')}</p>
                  {/* 続けて 2 回押しても消えないように、「消さない」を先に置く。 */}
                  <div className={styles.actions}>
                    <button type="button" className={styles.secondary} disabled={busy} onClick={keep}>{t('消さない')}</button>
                    <button type="button" className={styles.secondary} disabled={busy} aria-describedby={facts} onClick={() => void remove(record)}>{t('元に戻せない事を確かめて、消す')}</button>
                  </div>
                </>
                : <div className={styles.actions}>
                  <button type="button" className={styles.secondary} disabled={busy} aria-describedby={facts} onClick={() => ask(key)}>{t('この記録を消す')}</button>
                </div>}
            </li>;
          })}
        </ul>}
        {records && next !== null && <div className={styles.actions}>
          <button type="button" className={styles.secondary} disabled={busy} onClick={() => void load(next)}>{t('続きを見る')}</button>
        </div>}
      </div>
    </div>
  </section>;
}
