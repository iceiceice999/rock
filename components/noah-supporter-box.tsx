'use client';
/**
 * 応援した人に開く物（W-company-capital-4）。Agent の詳細の「応援する」の箱の中に出す。
 * - 開く物は、作った人が選ぶ 2 つ（要望を 1 月に 1 つ・名前）。額では変わらない。お金は戻らない。「新しい版を先に試せる」は、まだ開けないので出さない。
 * - 表が無い・読めない時は summary.supporter が null で、何も描かない（応援は、今までどおり使える）。
 */
import { useId, useState } from 'react';
import { useNoahLocale } from './noah-locale';
import styles from './noah-akira-money.module.css';

export type NoahSupporterView = {
  supporter: boolean; isCreator: boolean; perks: { earlyVersion: boolean; monthlyRequest: boolean; nameListed: boolean };
  earlyAgentRef: string | null; requestSent: boolean; name: string | null; nameShown: boolean; names: string[];
  inbox: { id: string; body: string; createdAt: number }[];
};
type Send = (body: Record<string, unknown>, done: string) => Promise<boolean>;

export default function NoahSupporterBox({ agentRef, view, busy, send }: { agentRef: string; view: NoahSupporterView; busy: boolean; send: Send }) {
  const { t } = useNoahLocale();
  const { perks } = view;
  const opened = [
    perks.monthlyRequest && '作った人へ、要望を 1 月に 1 つ送れます', perks.nameListed && '「応援した人」に、名前を出せます',
  ].filter((text): text is string => !!text);
  return <>
    {opened.length > 0 && <div className={styles.opened} data-noah-supporter>
      <p>{t(view.supporter ? 'あなたは、この Agent を応援した人です' : '応援した人に開く物（額では変わりません）')}</p>
      <ul className={styles.terms}>{opened.map((text) => <li key={text}>{t(text)}</li>)}</ul>
    </div>}
    {view.names.length > 0 && <p className={styles.muted}>{t('応援した人')}: <bdi>{view.names.join(' · ')}</bdi></p>}
    {view.supporter && !view.isCreator && perks.monthlyRequest && (view.requestSent
      ? <p className={styles.muted}>{t('今月の要望は、送りました')}</p>
      : <RequestForm agentRef={agentRef} busy={busy} send={send} />)}
    {/* 段が外れた後も、自分の名前は消せる。 */}
    {((view.supporter && perks.nameListed) || view.name !== null) && <NameForm key={view.name ?? ''} agentRef={agentRef} name={view.name} shown={view.nameShown} open={view.supporter && perks.nameListed} busy={busy} send={send} />}
    {view.isCreator && <PerksForm agentRef={agentRef} view={view} busy={busy} send={send} />}
  </>;
}

function RequestForm({ agentRef, busy, send }: { agentRef: string; busy: boolean; send: Send }) {
  const { t } = useNoahLocale();
  const id = useId();
  const [body, setBody] = useState('');
  // 同じ要望の送り直しは、同じ番号で送る（途中で切れても、2 件にならない）。
  const [request, setRequest] = useState<{ id: string; body: string } | null>(null);
  return <form className={styles.opened} onSubmit={(event) => {
    event.preventDefault();
    const text = body.trim();
    if (!text) return;
    const current = request?.body === text ? request : { id: crypto.randomUUID(), body: text };
    setRequest(current);
    void send({ action: 'support.request', request: current.id, agentRef, body: text }, '要望を送りました');
  }}>
    <label className={styles.field} htmlFor={id}><span>{t('作った人への要望（1 月に 1 つ）')}</span>
      <textarea id={id} maxLength={500} value={body} onChange={(event) => setBody(event.target.value)} /></label>
    <button type="submit" className={styles.secondary} disabled={busy || !body.trim()}>{t('要望を送る')}</button>
  </form>;
}

function NameForm({ agentRef, name, shown, open, busy, send }: { agentRef: string; name: string | null; shown: boolean; open: boolean; busy: boolean; send: Send }) {
  const { t } = useNoahLocale();
  const id = useId();
  const [value, setValue] = useState(name ?? '');
  return <form className={styles.opened} onSubmit={(event) => {
    event.preventDefault();
    if (value.trim()) void send({ action: 'support.name', agentRef, name: value.trim() }, '名前を出しました');
  }}>
    {open && <label className={styles.field} htmlFor={id}><span>{t('「応援した人」に出す名前（だれでも見られます）')}</span>
      <input id={id} type="text" maxLength={30} value={value} onChange={(event) => setValue(event.target.value)} /></label>}
    {!open && name !== null && <p className={styles.muted}><bdi>{name}</bdi></p>}
    <div className={styles.row}>
      {open && <button type="submit" className={styles.secondary} disabled={busy || !value.trim() || (shown && value.trim() === name)}>{t('名前を出す')}</button>}
      {name !== null && <button type="button" className={styles.secondary} disabled={busy} onClick={() => void send({ action: 'support.name', agentRef, name: null }, '名前を消しました')}>{t('名前を消す')}</button>}
    </div>
  </form>;
}

function PerksForm({ agentRef, view, busy, send }: { agentRef: string; view: NoahSupporterView; busy: boolean; send: Send }) {
  const { t, locale } = useNoahLocale();
  const [monthlyRequest, setMonthlyRequest] = useState(view.perks.monthlyRequest);
  const [nameListed, setNameListed] = useState(view.perks.nameListed);
  return <>
    <form className={styles.opened} onSubmit={(event) => {
      event.preventDefault();
      void send({ action: 'support.perks', agentRef, earlyAgentRef: null, monthlyRequest, nameListed }, '応援した人に開く物を保存しました');
    }}>
      <p>{t('応援した人に開く物を選ぶ')}</p>
      <label className={styles.check}><input type="checkbox" checked={monthlyRequest} onChange={(event) => setMonthlyRequest(event.target.checked)} /><span>{t('要望を 1 月に 1 つ受け取る')}</span></label>
      <label className={styles.check}><input type="checkbox" checked={nameListed} onChange={(event) => setNameListed(event.target.checked)} /><span>{t('「応援した人」に名前を出せるようにする')}</span></label>
      <button type="submit" className={styles.secondary} disabled={busy}>{t('開く物を保存する')}</button>
    </form>
    {view.inbox.length > 0 && <div className={styles.opened}><p>{t('届いた要望')}</p>
      <ul className={styles.list}>{view.inbox.map((item) => <li key={item.id}>
        <span className={styles.state}>{new Intl.DateTimeFormat(locale, { dateStyle: 'medium', timeZone: 'Asia/Tokyo' }).format(new Date(item.createdAt))}</span>
        <bdi>{item.body}</bdi>
      </li>)}</ul></div>}
  </>;
}
