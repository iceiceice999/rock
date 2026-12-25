'use client';
// 本人確認の書類（投函口）。作業票 292。保存済み情報（/noah/manage/connections?view=profile-data）の中に置く。
// 預かるのは番号・種類・発行国・有効期限だけ（画像の欄は無い）。番号は、この端末の中で、登録を実行する役の公開鍵で封をしてから送る。入れた番号は二度と表示しない。
// 設定が閉じている時・公開鍵が無い時は、何も描かない（HTML に 1 字も足さない）。
import { useEffect, useState } from 'react';
import { Trash2 } from 'lucide-react';
import { checkIdentityInput, NOAH_SEAL_KINDS, sealBase64, sealIdentity, type NoahSealKind, type NoahSealPublicKey } from '@/lib/noah-identity-seal';
import { sealExpiresSoon } from '@/lib/noah-identity-seal-expiry';
import { createSealSignKey, dropSealSignKey } from '@/lib/noah-identity-sign';
import { OWNER_SCOPE_HEADER } from '@/lib/owner-intent';
import { useNoahLocale } from './noah-locale';
import styles from './noah-identity-seal.module.css';

type SealState = {
  available: true; ownerScope: string; keys: Pick<NoahSealPublicKey, 'kid' | 'jwk'>[]; consentVersion: string;
  seals: { id: string; kind: string; country: string; expiresOn: string; createdAt: number }[];
  handovers: { id: string; destination: string; fields: string[]; state: string; createdAt: number }[];
};
const KIND_LABELS: Record<NoahSealKind, string> = { passport: 'パスポート', drivers_license: '運転免許証' };
const STATE_LABELS: Record<string, string> = { started: '渡しています', sent: '渡しました', failed: '渡せませんでした', unknown: '結果が分かりません' };
const ENDPOINT = '/api/noah/profile/seal';

/** 箱を読む。設定が閉じている・読めない時は null。 */
async function loadBox(): Promise<SealState | null> {
  try {
    const response = await fetch(ENDPOINT, { cache: 'no-store', credentials: 'same-origin' });
    const body = await response.json() as SealState | { available: false };
    return response.ok && body.available ? body : null;
  } catch { return null; }
}
const holds = (box: SealState, sealId: string) => box.seals.some(seal => seal.id === sealId);

export default function NoahIdentitySeal() {
  const { t, locale } = useNoahLocale();
  const [state, setState] = useState<SealState | null>(null);
  const [kind, setKind] = useState<NoahSealKind>('passport');
  const [country, setCountry] = useState('JP');
  const [busy, setBusy] = useState(false);
  const [notice, setNotice] = useState('');
  const [formKey, setFormKey] = useState(0);
  const [openedAt] = useState(() => Date.now());
  // commit の結果が分からない封。分かるまでは、同じ sealId の commit だけをやり直す（新しい封は作らない）。
  const [unsure, setUnsure] = useState<string | null>(null);
  useEffect(() => {
    let live = true;
    void loadBox().then(box => { if (live) setState(box); });
    return () => { live = false; };
  }, []);
  if (!state || !state.keys.length) return null;

  async function post(body: Record<string, unknown>) {
    const response = await fetch(ENDPOINT, { method: 'POST', credentials: 'same-origin', headers: { 'Content-Type': 'application/json', [OWNER_SCOPE_HEADER]: state!.ownerScope }, body: JSON.stringify(body) });
    const reply = await response.json().catch(() => ({})) as SealState & { error?: string };
    if (!response.ok) throw new Error(reply.error ?? '預けられませんでした。もう一度お試しください。');
    return reply;
  }
  /** 今の本人の箱を読み直す。読めない時と、本人が変わった時は null。 */
  async function reload() {
    const box = await loadBox();
    return box && box.ownerScope === state!.ownerScope ? box : null;
  }
  /** 仮の印を外す。外せなかった印は、1 時間の後、次に預ける時に消える。 */
  async function discard(sealId: string) {
    await dropSealSignKey(sealId);
    try { setState(await post({ action: 'delete', sealId })); } catch { /* 上のとおり */ }
  }
  /** 封を確定する。同じ sealId の commit は、何回送っても 1 件。返事が無い時は、箱を読んで決める。 */
  async function commit(sealId: string, form: HTMLFormElement) {
    let box: SealState | null, problem: unknown;
    try { box = await post({ action: 'commit', sealId }); }
    catch (error) { problem = error; box = await reload(); }
    if (!box) { setUnsure(sealId); setNotice(t('預けられたかどうかが、まだ分かりません。「もう一度確かめる」を押してください。')); return; }
    setUnsure(null); setState(box);
    if (!holds(box, sealId)) { await discard(sealId); throw problem ?? new Error('預けられませんでした。もう一度お試しください。'); }
    form.reset(); setFormKey(value => value + 1);
    setNotice(t('封をして預けました。'));
  }
  async function confirm(sealId: string, form: HTMLFormElement) {
    setBusy(true); setNotice('');
    try { await commit(sealId, form); }
    catch (error) { setNotice(error instanceof Error ? t(error.message) : t('預けられませんでした。もう一度お試しください。')); }
    finally { setBusy(false); }
  }
  async function submit(form: HTMLFormElement) {
    setNotice('');
    const data = new FormData(form);
    const text = (name: string) => { const value = data.get(name); return typeof value === 'string' ? value : ''; };
    const number = text('number').trim().toUpperCase();
    const expiresOn = text('expiresOn');
    const now = Date.now();
    const problem = checkIdentityInput({ kind, country, number, expiresOn }, new Date(now).toISOString().slice(0, 10));
    if (problem) { setNotice(t(problem)); return; }
    setBusy(true);
    const sealId = crypto.randomUUID();
    let begun = false;
    try {
      // 署名の鍵を先に置く。置けないブラウザでは、出せない封になるので、預けない。
      const signKey = await createSealSignKey(sealId);
      const { envelope, blobs } = await sealIdentity(state!.keys[0], { ownerScope: state!.ownerScope, sealId, kind, country, number, expiresOn, createdAt: now, signKey });
      begun = true;
      await post({ action: 'begin', envelope, consentVersion: state!.consentVersion });
      for (const part of envelope.parts) await post({ action: 'part', sealId, name: part.name, data: sealBase64(blobs[part.name]!) });
      begun = false;
      await commit(sealId, form);
    } catch (error) {
      // 部品の途中で切れた時は、仮の印（1 時間は数に入る）を外す。やり直しが「2 件まで」で止まらないように。
      if (begun) await discard(sealId);
      setNotice(error instanceof Error ? t(error.message) : t('預けられませんでした。もう一度お試しください。'));
    } finally { setBusy(false); }
  }
  async function remove(id: string) {
    setBusy(true); setNotice('');
    try { setState(await post({ action: 'delete', sealId: id })); await dropSealSignKey(id); setNotice(t('消しました。')); }
    catch (error) { setNotice(error instanceof Error ? t(error.message) : t('消せませんでした。')); }
    finally { setBusy(false); }
  }
  const date = (at: number) => new Intl.DateTimeFormat(locale, { dateStyle: 'medium' }).format(at);
  return <section className={styles.box} aria-labelledby="noah-identity-seal-title">
    <h3 id="noah-identity-seal-title">{t('本人確認の書類（投函口）')}</h3>
    <p className={styles.lead}>{t('この端末の中で封をしてから預けます。')}{t('預かるのは、番号・種類・発行国・有効期限だけです。書類の画像と顔の写真は預かりません。')}{t('入れた番号は、Noah の画面にも、あなたにも、もう表示しません。登録を実行する時だけ開きます。')}{t('いつでも消せます。')}</p>
    <p className={styles.warn}>{t('マイナンバー（個人番号）は入れないでください。法律で、預かれません。')}</p>
    {state.seals.length > 0 && <ul className={styles.list} aria-label={t('預けた書類')}>
      {state.seals.map(seal => <li key={seal.id}>
        <span><strong>{t(KIND_LABELS[seal.kind as NoahSealKind] ?? seal.kind)}</strong> {seal.country}<small>{t('期限 {date}', { date: seal.expiresOn })} · {t('入れた日 {date}', { date: date(seal.createdAt) })}</small>{sealExpiresSoon(seal.expiresOn, openedAt) && <small>{t('期限が近づいています。期限が過ぎると、預けた番号は自動で消えます。')}</small>}</span>
        <button type="button" className={styles.remove} disabled={busy} onClick={() => void remove(seal.id)} aria-label={t('消す')}><Trash2 size={18} aria-hidden="true" />{t('消す')}</button>
      </li>)}
    </ul>}
    {(state.seals.length < 2 || unsure) && <form key={formKey} className={styles.form} onSubmit={event => { event.preventDefault(); void (unsure ? confirm(unsure, event.currentTarget) : submit(event.currentTarget)); }}>
      <label>{t('書類の種類')}<select name="kind" value={kind} onChange={event => setKind(event.target.value as NoahSealKind)}>
        {NOAH_SEAL_KINDS.map(value => <option key={value} value={value}>{t(KIND_LABELS[value])}</option>)}
      </select></label>
      <label>{t('発行国（英字 2 字）')}<input name="country" value={country} maxLength={2} autoComplete="off" onChange={event => setCountry(event.target.value.toUpperCase())} /></label>
      <label>{t('番号')}<input name="number" maxLength={12} autoComplete="off" autoCapitalize="characters" spellCheck={false} /></label>
      <label>{t('有効期限')}<input name="expiresOn" type="date" /></label>
      {kind === 'passport' && country === 'JP' && <p className={styles.note}>{t('2020 年 2 月 4 日以降に発行された旅券には、住所の欄がありません。住所の確認には使えない事があります。')}</p>}
      <button type="submit" className={styles.submit} disabled={busy}>{t(unsure ? 'もう一度確かめる' : '封をして預ける')}</button>
    </form>}
    {notice && <output className={styles.notice}>{notice}</output>}
    {state.handovers.length > 0 && <details className={styles.handovers}>
      <summary>{t('渡した記録')}</summary>
      <ul>{state.handovers.map(item => <li key={item.id}>{date(item.createdAt)} · {item.destination} · {item.fields.join(', ')} · {t(STATE_LABELS[item.state] ?? item.state)}</li>)}</ul>
    </details>}
  </section>;
}
