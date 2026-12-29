'use client';
/**
 * 定期便の画面の中の「Ark」の箱（作業票 286。設計: docs/noah/pass-cabin-ark-20261213.md の 8 章）。
 * 本人の Ark（1 口）と、登録したこども（呼び名・年輪の数）を出し、eSIM の人（親）だけが、こどもを登録できる。
 * 18 歳の誕生月の次の月から、本人へ年輪を渡せる。親が合言葉を作り、本人が自分のアカウントで受け取る。渡すと、親の一覧から消える（作業票 417 の E9）。
 * 切り替え NOAH_ARK_CHILDREN が閉じている時は、何も出さない（入口が { open: false } を返す。最初の描画も空）。
 * 額や暮らしの約束は、出さない。
 */
import { useEffect, useState } from 'react';
import { OWNER_SCOPE_HEADER } from '@/lib/owner-intent';
import { useNoahLocale } from './noah-locale';
import styles from './noah-ark.module.css';

type Child = { id: string; label: string; birthMonth: string; age: number; rings: number; graduated: boolean; canHandOver?: boolean };
type View = {
  open: boolean;
  signedIn?: boolean;
  ownerScope?: string;
  ark?: number;
  canRegister?: boolean;
  esim?: boolean;
  limit?: number;
  children?: Child[];
  received?: { rings: number; receivedAt: number }[];
  /** 作った時の答えにだけ入る。画面を閉じると、もう出せない。 */
  handover?: { childId: string; code: string; until: number };
  receivedRings?: number;
};

/** 今の月（端末の暦。生まれた年と月の上限に使うだけ。入口が日本時間で確かめ直す）。 */
const thisMonth = () => {
  const now = new Date();
  return `${now.getFullYear()}-${String(now.getMonth() + 1).padStart(2, '0')}`;
};

export default function NoahArk() {
  const { t } = useNoahLocale();
  const [view, setView] = useState<View | null>(null);
  const [form, setForm] = useState<{ label: string; birthMonth: string; requestId: string } | null>(null);
  const [confirm, setConfirm] = useState<string | null>(null);
  const [giving, setGiving] = useState<string | null>(null);
  const [receiving, setReceiving] = useState(false);
  const [code, setCode] = useState('');
  const [busy, setBusy] = useState(false);
  const [notice, setNotice] = useState('');

  useEffect(() => {
    let stopped = false;
    void (async () => {
      try {
        const response = await fetch('/api/noah/ark', { cache: 'no-store' });
        if (!response.ok) return;
        const body = (await response.json()) as View;
        if (!stopped) setView(body);
      } catch {
        /* 読めない時は、箱を出さない。 */
      }
    })();
    return () => {
      stopped = true;
    };
  }, []);

  async function send(body: Record<string, unknown>) {
    const scope = view?.ownerScope;
    if (!scope) return false;
    setBusy(true);
    setNotice('');
    try {
      const response = await fetch('/api/noah/ark', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json', [OWNER_SCOPE_HEADER]: scope },
        body: JSON.stringify(body),
      });
      const next = (await response.json()) as View & { error?: string };
      if (!response.ok) {
        setNotice(next.error ? t(next.error) : t('読み込めませんでした。もう一度試してください。'));
        return false;
      }
      setView(next);
      return true;
    } catch {
      setNotice(t('読み込めませんでした。もう一度試してください。'));
      return false;
    } finally {
      setBusy(false);
    }
  }

  if (!view?.open || !view.signedIn) return null;
  const children = view.children ?? [];
  return (
    <section className={styles.ark} aria-labelledby="noah-ark-title">
      <header className={styles.head}>
        <h2 id="noah-ark-title">{t('Ark')}</h2>
        <strong>{t('あなたの Ark 1 口')}</strong>
      </header>
      {children.length > 0 && (
        <>
          <p className={styles.count}>{t('こども {count} 人', { count: children.length })}</p>
          <ul className={styles.children}>
            {children.map((child) => (
              <li key={child.id}>
                <span className={styles.name}>{child.label}</span>
                <span className={styles.meta}>
                  {child.graduated ? t('卒業') : t('{age} 歳', { age: child.age })} ・ {t('年輪 {rings}', { rings: child.rings })}
                </span>
                {confirm === child.id ? (
                  <span className={styles.confirm}>
                    <span>{t('消すと、呼び名と生まれた年月を消し、年輪の数だけを、だれの物か分からない形で残します。')}</span>
                    <span className={styles.actions}>
                      <button type="button" className={styles.danger} disabled={busy} onClick={() => void send({ action: 'child.remove', childId: child.id }).then(() => setConfirm(null))}>
                        {t('消す')}
                      </button>
                      <button type="button" className={styles.secondary} disabled={busy} onClick={() => setConfirm(null)}>
                        {t('やめる')}
                      </button>
                    </span>
                  </span>
                ) : giving === child.id ? (
                  <span className={styles.confirm}>
                    {view.handover?.childId === child.id ? (
                      <>
                        <span>{t('この合言葉を、本人だけに伝えてください。{date} まで、1 回だけ使えます。この画面を閉じると、もう出ません。', { date: new Date(view.handover.until).toLocaleDateString() })}</span>
                        <code className={styles.code}>{view.handover.code}</code>
                      </>
                    ) : (
                      <span>{t('本人が受け取ると、このこどもは、あなたの一覧から消えます。渡るのは年輪の数だけです。呼び名と生まれた年月は消えます。')}</span>
                    )}
                    <span className={styles.actions}>
                      <button type="button" className={styles.primary} disabled={busy} onClick={() => void send({ action: 'child.handover', childId: child.id })}>
                        {t(view.handover?.childId === child.id ? '合言葉を作り直す' : '合言葉を作る')}
                      </button>
                      <button type="button" className={styles.secondary} disabled={busy} onClick={() => setGiving(null)}>
                        {t('閉じる')}
                      </button>
                    </span>
                  </span>
                ) : (
                  <span className={styles.actions}>
                    {child.canHandOver && (
                      <button type="button" className={styles.secondary} disabled={busy} onClick={() => setGiving(child.id)}>
                        {t('本人へ渡す')}
                      </button>
                    )}
                    <button type="button" className={styles.secondary} disabled={busy} onClick={() => setConfirm(child.id)}>
                      {t('登録を消す')}
                    </button>
                  </span>
                )}
              </li>
            ))}
          </ul>
        </>
      )}

      {form ? (
        <form
          className={styles.form}
          onSubmit={(event) => {
            event.preventDefault();
            void send({ action: 'child.add', label: form.label, birthMonth: form.birthMonth, requestId: form.requestId }).then((ok) => {
              if (ok) setForm(null);
            });
          }}
        >
          <ul className={styles.notes}>
            <li>{t('呼び名と、生まれた年と月だけを聞きます')}</li>
            <li>{t('こどもの分は、今は、あなたの定期便に足されます')}</li>
            <li>{t('18 歳になるまで、月に 1 つ、年輪が付きます')}</li>
          </ul>
          <label>
            <span>{t('呼び名')}</span>
            <input
              type="text"
              maxLength={20}
              required
              autoComplete="off"
              value={form.label}
              onChange={(event) => setForm({ ...form, label: event.target.value })}
            />
            <small>{t('20 字まで。本名でなくてよい')}</small>
          </label>
          <label>
            <span>{t('生まれた年と月')}</span>
            <input
              type="month"
              required
              max={thisMonth()}
              value={form.birthMonth}
              onChange={(event) => setForm({ ...form, birthMonth: event.target.value })}
            />
          </label>
          <span className={styles.actions}>
            <button type="submit" className={styles.primary} disabled={busy}>{t('登録する')}</button>
            <button type="button" className={styles.secondary} disabled={busy} onClick={() => setForm(null)}>{t('やめる')}</button>
          </span>
        </form>
      ) : view.canRegister ? (
        <button
          type="button"
          className={styles.primary}
          disabled={busy}
          onClick={() => setForm({ label: '', birthMonth: '', requestId: crypto.randomUUID() })}
        >
          {t('こどもを登録する')}
        </button>
      ) : (
        <p className={styles.muted}>
          {view.esim ? t('1 回線に登録できるこどもは 6 人までです。') : t('こどもの登録は、eSIM の人だけができます。')}
        </p>
      )}
      {(view.received ?? []).map((row) => (
        <p key={row.receivedAt} className={styles.count}>
          {t('受け取った年輪 {rings}（{date}）', { rings: row.rings, date: new Date(row.receivedAt).toLocaleDateString() })}
        </p>
      ))}
      {receiving ? (
        <form
          className={styles.form}
          onSubmit={(event) => {
            event.preventDefault();
            void send({ action: 'handover.receive', code }).then((ok) => {
              if (!ok) return;
              setCode('');
              setReceiving(false);
            });
          }}
        >
          <label>
            <span>{t('渡す人から聞いた合言葉')}</span>
            <input type="text" required maxLength={80} autoComplete="off" autoCapitalize="characters" spellCheck={false} value={code} onChange={(event) => setCode(event.target.value)} />
            <small>{t('18 歳になった本人が、自分のアカウントで受け取ります。年輪は記録です。お金や物に替わる約束ではありません。')}</small>
          </label>
          <span className={styles.actions}>
            <button type="submit" className={styles.primary} disabled={busy}>{t('受け取る')}</button>
            <button type="button" className={styles.secondary} disabled={busy} onClick={() => setReceiving(false)}>{t('やめる')}</button>
          </span>
        </form>
      ) : (
        <button type="button" className={styles.secondary} disabled={busy} onClick={() => setReceiving(true)}>
          {t('年輪を受け取る')}
        </button>
      )}
      {notice && <p role="alert" className={styles.alert}>{notice}</p>}
    </section>
  );
}
