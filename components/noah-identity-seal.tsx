'use client';
// 本人確認の書類（投函口）。作業票 292。保存済み情報（/noah/manage/connections?view=profile-data）の中に置く。
// 書類は、この端末の中で、登録を実行する役の公開鍵で封をしてから送る。入れた物は二度と表示しない。
// 設定が閉じている時・公開鍵が無い時は、何も描かない（HTML に 1 字も足さない）。
import { useEffect, useRef, useState } from 'react';
import { Trash2 } from 'lucide-react';
import { checkIdentityInput, NOAH_SEAL_KINDS, sealBase64, sealIdentity, type NoahSealKind, type NoahSealPublicKey } from '@/lib/noah-identity-seal';
import { OWNER_SCOPE_HEADER } from '@/lib/owner-intent';
import type { NoahIdentityDocument } from '@/lib/noah-profile-contract';
import { useNoahLocale } from './noah-locale';
import styles from './noah-identity-seal.module.css';

type SealState = {
  available: true; ownerScope: string; keys: Pick<NoahSealPublicKey, 'kid' | 'jwk'>[]; consentVersion: string;
  seals: { id: string; kind: string; country: string; expiresOn: string; createdAt: number }[];
  handovers: { id: string; destination: string; kind: string | null; country: string | null; fields: string[]; state: string; createdAt: number }[];
};
const KIND_LABELS: Record<NoahSealKind, string> = { passport: 'パスポート', drivers_license: '運転免許証' };
const STATE_LABELS: Record<string, string> = { started: '渡しています', sent: '渡しました', failed: '渡せませんでした', unknown: '結果が分かりません' };
const ENDPOINT = '/api/noah/profile/seal';
const MOVED_NOTICE = '投函口へ移しました。元の書類は、まだ残っています。要らなければ「元の書類を消す」を押してください。';

/** 前の書類と、それを封にした物の結び付き。この端末にだけ置く。名前・中身・番号は入れない。箱に sealId が在る間だけ「移した」と読む。 */
type MoveMark = { ownerScope: string; documentId: string; sealId: string };
const MARKS_KEY = 'noah-seal-moves-v1';
function readMarks(): MoveMark[] {
  try {
    const value = JSON.parse(window.localStorage.getItem(MARKS_KEY) ?? '[]') as unknown;
    return Array.isArray(value) ? value.filter((item): item is MoveMark => Boolean(item) && ['ownerScope', 'documentId', 'sealId'].every(key => typeof item[key] === 'string')) : [];
  } catch { return []; }
}
function writeMarks(marks: MoveMark[]) {
  try {
    if (marks.length) window.localStorage.setItem(MARKS_KEY, JSON.stringify(marks)); else window.localStorage.removeItem(MARKS_KEY);
  } catch { /* 保存できない端末では、画面を開いている間だけ覚える。 */ }
}
/** 箱を読む。設定が閉じている・読めない時は null。 */
async function loadBox(): Promise<SealState | null> {
  try {
    const response = await fetch(ENDPOINT, { cache: 'no-store', credentials: 'same-origin' });
    const body = await response.json() as SealState | { available: false };
    return response.ok && body.available ? body : null;
  } catch { return null; }
}
const holds = (box: SealState, sealId: string) => box.seals.some(seal => seal.id === sealId);

async function readFile(file: File | null): Promise<Uint8Array | null> {
  return file && file.size ? new Uint8Array(await file.arrayBuffer()) : null;
}

/**
 * documents: 前の入れ方（サーバーの鍵）で置いた書類。本人が「投函口へ移す」を押すと、この端末に読み込んで、封をして入れ直す。
 * 元の書類は自動では消さない。移した後に、本人が removeDocument を押す（消すのは戻せない操作）。
 */
export default function NoahIdentitySeal({ documents = [], removeDocument, beginFileSelection, endFileSelection }: {
  documents?: readonly NoahIdentityDocument[]; removeDocument?: (id: string) => Promise<boolean>; beginFileSelection?: () => void; endFileSelection?: () => void;
} = {}) {
  const { t, locale } = useNoahLocale();
  const [state, setState] = useState<SealState | null>(null);
  const [kind, setKind] = useState<NoahSealKind>('passport');
  const [country, setCountry] = useState('JP');
  const [busy, setBusy] = useState(false);
  const [notice, setNotice] = useState('');
  const [formKey, setFormKey] = useState(0);
  const [moving, setMoving] = useState<{ id: string; name: string; bytes: Uint8Array } | null>(null);
  const [marks, setMarks] = useState<MoveMark[]>([]);
  // commit の結果が分からない封。分かるまでは、同じ sealId の commit だけをやり直す（新しい封は作らない）。
  const [unsure, setUnsure] = useState<string | null>(null);
  const box = useRef<HTMLElement>(null);
  const open = Boolean(state?.keys.length);
  // 書類を選ぶ画面を閉じた時（cancel）も、裏に回った時の読み直しを元に戻す。
  useEffect(() => {
    const node = box.current;
    if (!open || !node || !endFileSelection) return;
    node.addEventListener('cancel', endFileSelection);
    return () => node.removeEventListener('cancel', endFileSelection);
  });
  useEffect(() => {
    let live = true;
    void loadBox().then(box => { if (live) { setMarks(readMarks()); setState(box); } });
    return () => { live = false; };
  }, []);
  if (!state || !state.keys.length) return null;

  async function post(body: Record<string, unknown>) {
    const response = await fetch(ENDPOINT, { method: 'POST', credentials: 'same-origin', headers: { 'Content-Type': 'application/json', [OWNER_SCOPE_HEADER]: state!.ownerScope }, body: JSON.stringify(body) });
    const reply = await response.json().catch(() => ({})) as SealState & { error?: string };
    if (!response.ok) throw new Error(reply.error ?? '預けられませんでした。もう一度お試しください。');
    return reply;
  }
  function remember(documentId: string, sealId: string) {
    const ownerScope = state!.ownerScope;
    const add = (list: MoveMark[]) => [...list.filter(mark => mark.ownerScope !== ownerScope || mark.documentId !== documentId), { ownerScope, documentId, sealId }];
    writeMarks(add(readMarks())); setMarks(add);
  }
  function forget(match: (mark: MoveMark) => boolean) {
    const drop = (list: MoveMark[]) => list.filter(mark => mark.ownerScope !== state!.ownerScope || !match(mark));
    writeMarks(drop(readMarks())); setMarks(drop);
  }
  /** 今の本人の箱を読み直す。読めない時と、本人が変わった時は null。 */
  async function reload() {
    const box = await loadBox();
    return box && box.ownerScope === state!.ownerScope ? box : null;
  }
  /** 仮の印を外す。外せた時だけ、結び付きも忘れる（外せなかった印は、次に「投函口へ移す」を押した時に外す）。 */
  async function discard(sealId: string) {
    try { setState(await post({ action: 'delete', sealId })); forget(mark => mark.sealId === sealId); } catch { /* 上のとおり */ }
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
    if (moving) { moving.bytes.fill(0); setMoving(null); setNotice(t(MOVED_NOTICE)); }
    else setNotice(t('封をして預けました。'));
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
    const first = moving ? Promise.resolve(moving.bytes.slice()) : readFile(data.get('file1') as File | null);
    const files = (await Promise.all([first, readFile(data.get('file2') as File | null)])).filter((file): file is Uint8Array => Boolean(file));
    const text = (name: string) => { const value = data.get(name); return typeof value === 'string' ? value : ''; };
    const number = text('number').trim().toUpperCase();
    const expiresOn = text('expiresOn');
    const now = Date.now();
    const problem = checkIdentityInput({ kind, country, number, expiresOn, files }, new Date(now).toISOString().slice(0, 10));
    if (problem) { setNotice(t(problem)); return; }
    setBusy(true);
    const sealId = crypto.randomUUID();
    let begun = false;
    try {
      const { envelope, blobs } = await sealIdentity(state!.keys[0], { ownerScope: state!.ownerScope, sealId, kind, country, number, expiresOn, files, createdAt: now });
      for (const file of files) file.fill(0);
      begun = true;
      if (moving) remember(moving.id, sealId);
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
    try { setState(await post({ action: 'delete', sealId: id })); forget(mark => mark.sealId === id); setNotice(t('消しました。')); }
    catch (error) { setNotice(error instanceof Error ? t(error.message) : t('消せませんでした。')); }
    finally { setBusy(false); }
  }
  async function move(document: NoahIdentityDocument) {
    setBusy(true); setNotice('');
    try {
      // 前に移し始めた物が在れば、先に箱を確かめる（画面を開き直した後や、別のタブで移した後に、2 つ目を作らない）。
      const mark = [...readMarks(), ...marks].find(item => item.ownerScope === state!.ownerScope && item.documentId === document.id);
      if (mark) {
        const box = await reload();
        if (!box) { setNotice(t('箱に接続できません。もう一度お試しください。')); return; }
        setState(box);
        if (holds(box, mark.sealId)) { remember(document.id, mark.sealId); setNotice(t(MOVED_NOTICE)); return; }
        await discard(mark.sealId);
      }
      const response = await fetch(`/api/noah/profile/documents/${document.id}`, { cache: 'no-store', credentials: 'same-origin' });
      if (!response.ok) throw new Error('書類を取得できません。');
      setMoving({ id: document.id, name: document.name, bytes: new Uint8Array(await response.arrayBuffer()) });
      setNotice(t('下の欄に番号と有効期限を入れて、「封をして預ける」を押してください。'));
    } catch { setNotice(t('書類を取得できません。')); }
    finally { setBusy(false); }
  }
  async function removeOriginal(id: string) {
    if (!removeDocument) return;
    setBusy(true); setNotice('');
    try {
      const removed = await removeDocument(id);
      if (removed) forget(mark => mark.documentId === id);
      setNotice(t(removed ? '消しました。' : '消せませんでした。'));
    }
    finally { setBusy(false); }
  }
  const moved = (id: string) => marks.some(mark => mark.ownerScope === state.ownerScope && mark.documentId === id && holds(state, mark.sealId));
  const pick = { onClick: beginFileSelection, onChange: endFileSelection };
  const date = (at: number) => new Intl.DateTimeFormat(locale, { dateStyle: 'medium' }).format(at);
  return <section ref={box} className={styles.box} aria-labelledby="noah-identity-seal-title">
    <h3 id="noah-identity-seal-title">{t('本人確認の書類（投函口）')}</h3>
    <p className={styles.lead}>{t('この端末の中で封をしてから預けます。')}{t('入れた書類は、Noah の画面にも、あなたにも、もう表示しません。登録を実行する時だけ開きます。')}{t('いつでも消せます。')}</p>
    <p className={styles.warn}>{t('マイナンバー（個人番号）が写った画像は入れないでください（マイナンバーカードの裏面・通知カード・個人番号入りの住民票）。法律で、預かれません。')}</p>
    {state.seals.length > 0 && <ul className={styles.list} aria-label={t('預けた書類')}>
      {state.seals.map(seal => <li key={seal.id}>
        <span><strong>{t(KIND_LABELS[seal.kind as NoahSealKind] ?? seal.kind)}</strong> {seal.country}<small>{t('期限 {date}', { date: seal.expiresOn })} · {t('入れた日 {date}', { date: date(seal.createdAt) })}</small></span>
        <button type="button" className={styles.remove} disabled={busy} onClick={() => void remove(seal.id)} aria-label={t('消す')}><Trash2 size={18} aria-hidden="true" />{t('消す')}</button>
      </li>)}
    </ul>}
    {documents.length > 0 && <div data-seal-legacy>
      <p className={styles.lead}>{t('前に預けた書類は、封をする前の入れ方で保存しています。投函口へ移すと、封をした形だけになります。')}</p>
      <ul className={styles.list} aria-label={t('前に預けた書類')}>{documents.map(document => <li key={document.id}>
        <span>{document.name}</span>
        {moved(document.id)
          ? <button type="button" className={styles.remove} disabled={busy} onClick={() => void removeOriginal(document.id)}><Trash2 size={18} aria-hidden="true" />{t('元の書類を消す')}</button>
          : <button type="button" className={styles.remove} disabled={busy || Boolean(unsure) || state.seals.length >= 2 || moving?.id === document.id} onClick={() => void move(document)}>{t('投函口へ移す')}</button>}
      </li>)}</ul>
    </div>}
    {(state.seals.length < 2 || unsure) && <form key={formKey} className={styles.form} onSubmit={event => { event.preventDefault(); void (unsure ? confirm(unsure, event.currentTarget) : submit(event.currentTarget)); }}>
      <label>{t('書類の種類')}<select name="kind" value={kind} onChange={event => setKind(event.target.value as NoahSealKind)}>
        {NOAH_SEAL_KINDS.map(value => <option key={value} value={value}>{t(KIND_LABELS[value])}</option>)}
      </select></label>
      <label>{t('発行国（英字 2 字）')}<input name="country" value={country} maxLength={2} autoComplete="off" onChange={event => setCountry(event.target.value.toUpperCase())} /></label>
      <label>{t('番号')}<input name="number" maxLength={12} autoComplete="off" autoCapitalize="characters" spellCheck={false} /></label>
      <label>{t('有効期限')}<input name="expiresOn" type="date" /></label>
      {moving
        ? <p className={styles.note}>{t('1 枚目: {name}（前に預けた書類）', { name: moving.name })} <button type="button" className={styles.remove} disabled={busy || Boolean(unsure)} onClick={() => { moving.bytes.fill(0); setMoving(null); setNotice(''); }}>{t('やめる')}</button></p>
        : <label>{t('画像（1 枚目）')}<input name="file1" type="file" accept="image/png,image/jpeg,application/pdf" {...pick} /></label>}
      <label>{t('画像（2 枚目・無くてもよい）')}<input name="file2" type="file" accept="image/png,image/jpeg,application/pdf" {...pick} /></label>
      {kind === 'passport' && country === 'JP' && <p className={styles.note}>{t('2020 年 2 月 4 日以降に発行された旅券には、住所の欄がありません。住所の確認には使えない事があります。')}</p>}
      <button type="submit" className={styles.submit} disabled={busy}>{t(unsure ? 'もう一度確かめる' : '封をして預ける')}</button>
    </form>}
    {notice && <output className={styles.notice}>{notice}</output>}
    {state.handovers.length > 0 && <details className={styles.handovers}>
      <summary>{t('渡した記録')}</summary>
      <ul>{state.handovers.map(item => <li key={item.id}>{date(item.createdAt)} · {item.destination} · {item.kind ? `${t(KIND_LABELS[item.kind as NoahSealKind] ?? item.kind)} ${item.country ?? ''} · ` : ''}{item.fields.join(', ')} · {t(STATE_LABELS[item.state] ?? item.state)}</li>)}</ul>
    </details>}
  </section>;
}
