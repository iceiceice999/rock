'use client';
/* oxlint-disable next/no-img-element -- private R2 images are owner-scoped API responses. */

import { useEffect, useMemo, useState } from 'react';
import Link from 'next/link';
import { Check, ClipboardPaste, Copy, ExternalLink, Image as ImageIcon, Inbox, Link2, ListVideo, RotateCcw, Send, Trash2, X } from 'lucide-react';
import { useNoahLocale } from './noah-locale';
import { NOAH_PAIN_DRAFT_KEY } from '@/lib/eve-pain-intake';
import { NOAH_CLIP_HANDOFF_SLOT, noahClipHandoffWrite } from '@/lib/noah-clip-menu';
import { noahHandoffPath, noahHandoffPut } from '@/lib/noah-handoff';
import { noahInboxDeepText, noahInboxText, parseNoahInboxInput, type NoahInboxItem, type NoahInboxState } from '@/lib/noah-inbox';
import styles from './noah-inbox.module.css';

type InboxResponse = { items?: NoahInboxItem[]; item?: NoahInboxItem | null; nextCursor?: string | null; ownerScope?: string | null; available?: boolean; error?: string };
type InboxKey = { keyRef: string; label: string; createdAt: number; lastUsedAt: number | null; revokedAt: number | null };
const NOAH_SHARE_MAX_AGE = 60 * 60 * 1_000;

function errorText(body: unknown, fallback: string) {
  return body && typeof body === 'object' && typeof (body as { error?: unknown }).error === 'string' ? (body as { error: string }).error : fallback;
}

export default function NoahInbox({ shortcutUrl = '' }: { shortcutUrl?: string }) {
  const { t, locale } = useNoahLocale();
  const [items, setItems] = useState<NoahInboxItem[]>([]);
  const [ownerScope, setOwnerScope] = useState<string | null>(null);
  const [loading, setLoading] = useState(true);
  const [signedIn, setSignedIn] = useState(true);
  const [error, setError] = useState('');
  const [notice, setNotice] = useState('');
  const [shareUndo, setShareUndo] = useState<NoahInboxItem | null>(null);
  const [url, setUrl] = useState('');
  const [title, setTitle] = useState('');
  const [note, setNote] = useState('');
  const [image, setImage] = useState<File | null>(null);
  const [preview, setPreview] = useState<{ url: string; title: string; note: string; host: string } | null>(null);
  const [selected, setSelected] = useState<string[]>([]);
  const [detailId, setDetailId] = useState<string | null>(null);
  const [editingNote, setEditingNote] = useState('');
  const [filter, setFilter] = useState<'all' | NoahInboxState>('all');
  const [pendingDelete, setPendingDelete] = useState<string | null>(null);
  const [undo, setUndo] = useState<{ item: NoahInboxItem; timer: number } | null>(null);
  const [newKey, setNewKey] = useState('');
  const [newKeyRef, setNewKeyRef] = useState('');
  const [keys, setKeys] = useState<InboxKey[]>([]);
  const [busy, setBusy] = useState(false);

  const detail = detailId ? items.find((item) => item.id === detailId) ?? null : null;
  // 詳細の窓が開いている時は、窓の中に出す（窓の裏に隠れないように）。
  const errorNotice = error ? <div className={styles.notice} data-tone="error" role="alert"><span>{error}</span><button type="button" onClick={() => setError('')} aria-label="閉じる"><X size={18} /></button></div> : null;
  const deepText = detail ? noahInboxDeepText(detail) : '';
  const visible = useMemo(() => filter === 'all' ? items : items.filter((item) => item.state === filter), [filter, items]);

  useEffect(() => {
    let active = true;
    fetch('/api/noah/inbox', { cache: 'no-store' })
      .then(async (response) => {
        const body = await response.json().catch(() => ({})) as InboxResponse;
        if (!response.ok) { if (response.status === 401) setSignedIn(false); throw new Error(errorText(body, '受け取り箱を読み込めませんでした。')); }
        if (!active) return;
        setItems(body.items ?? []); setOwnerScope(body.ownerScope ?? null); setSignedIn(true);
      })
      .catch((reason: unknown) => { if (active) setError(reason instanceof Error ? reason.message : '受け取り箱を読み込めませんでした。'); })
      .finally(() => { if (active) setLoading(false); });
    return () => { active = false; };
  }, []);

  useEffect(() => {
    if (!ownerScope) return;
    let active = true;
    fetch('/api/noah/inbox/keys', { cache: 'no-store' })
      .then(async (response) => {
        const body = await response.json().catch(() => ({})) as { keys?: InboxKey[] };
        if (active && response.ok) setKeys(body.keys ?? []);
      })
      .catch(() => undefined);
    return () => { active = false; };
  }, [ownerScope]);

  // The service worker keeps one pending multipart share until this page has a signed-in owner.
  useEffect(() => {
    if (!ownerScope || !window.location.search.includes('shared=1')) return;
    let active = true;
    void (async () => {
      try {
        const cache = await caches.open('noah-share-in-v1');
        const response = await cache.match('/__noah-share-target-pending');
        if (!response) return;
        const savedAt = Number(response.headers.get('X-Noah-Share-Saved-At') ?? 0);
        if (!Number.isFinite(savedAt) || Date.now() - savedAt > NOAH_SHARE_MAX_AGE) {
          await cache.delete('/__noah-share-target-pending');
          if (active) setNotice(t('もう一度、共有から送ってください。'));
          return;
        }
        const pending = await response.formData();
        const form = new FormData();
        for (const [key, value] of pending.entries()) form.append(key, value);
        const result = await fetch('/api/noah/inbox', { method: 'POST', headers: { 'X-Rock-Owner-Scope': ownerScope }, body: form });
        const body = await result.json().catch(() => ({})) as InboxResponse;
        if (!result.ok) throw new Error(errorText(body, '共有した物を入れられませんでした。'));
        await cache.delete('/__noah-share-target-pending');
        if (active) {
          setNotice(t('受け取り箱に入れました'));
          setItems((current) => body.item ? [body.item, ...current] : current);
          setShareUndo(body.item ?? null);
        }
        window.history.replaceState({}, '', '/noah/inbox');
      } catch (reason) { if (active) setError(reason instanceof Error ? reason.message : t('もう一度、共有から送ってください。')); }
    })();
    return () => { active = false; };
  }, [ownerScope, t]);

  useEffect(() => {
    if (!shareUndo) return;
    const timer = window.setTimeout(() => {
      setShareUndo(null);
      setNotice((notice) => notice === t('受け取り箱に入れました') ? '' : notice);
    }, 5_000);
    return () => window.clearTimeout(timer);
  }, [shareUndo, t]);

  useEffect(() => {
    const timer = window.setTimeout(() => {
      if (window.location.search.includes('shared=retry')) setNotice(t('もう一度、共有から送ってください。'));
      if (window.location.search.includes('shared=pending')) setNotice(t('先に共有した物を開いて処理してください。'));
    }, 0);
    return () => window.clearTimeout(timer);
  }, [t]);

  function makePreview(event: { preventDefault(): void }) {
    event.preventDefault();
    setError('');
    try {
      const parsed = parseNoahInboxInput({ url, title, text: note, hasImage: Boolean(image?.size) });
      setPreview({ url: parsed.url, title: parsed.title || parsed.host || '受け取った物', note: parsed.note, host: parsed.host });
    } catch (reason) { setError(reason instanceof Error ? reason.message : '入力を確認してください。'); }
  }

  async function pasteClipboard() {
    try {
      const value = await navigator.clipboard.readText();
      setNote(value);
      setNotice(t('クリップボードから貼り付けました'));
    } catch {
      setError(t('このブラウザーではクリップボードを読めません。下の欄に貼り付けてください。'));
    }
  }

  async function add() {
    if (!preview || !ownerScope) return;
    setBusy(true); setError('');
    try {
      const form = new FormData(); form.set('url', preview.url); form.set('title', preview.title); form.set('text', preview.note); form.set('source', 'paste');
      if (image) form.set('image', image);
      const response = await fetch('/api/noah/inbox', { method: 'POST', headers: { 'X-Rock-Owner-Scope': ownerScope }, body: form });
      const body = await response.json().catch(() => ({})) as InboxResponse;
      if (!response.ok) throw new Error(errorText(body, '受け取れませんでした。'));
      if (body.item) setItems((current) => [body.item!, ...current]);
      setPreview(null); setUrl(''); setTitle(''); setNote(''); setImage(null); setNotice(t('受け取り箱に入れました'));
    } catch (reason) { setError(reason instanceof Error ? reason.message : '受け取れませんでした。'); }
    finally { setBusy(false); }
  }

  function handoff(batch: NoahInboxItem[]) {
    const text = noahInboxText(batch);
    try { sessionStorage.setItem(NOAH_PAIN_DRAFT_KEY, text); } catch { setError('この端末では一時的な渡しが使えません。'); return; }
    window.location.assign('/noah/pain');
  }

  /** 文を、この端末の中だけの渡しに置いて、奥の入口へ移る（URL に文を載せない。サーバーへも送らない）。 */
  function toDeep(text: string) {
    let storage: Storage | null = null;
    try { storage = window.sessionStorage; } catch { storage = null; }
    if (!noahHandoffPut(storage, 'deep', text, Date.now())) { setError('この端末では一時的な渡しが使えません。'); return; }
    window.location.assign(noahHandoffPath('deep'));
  }
  /** 「今日の分」へ渡す。リンクは頁の URL に載せず、この端末の一時的な置き場所だけを使う。 */
  function handoffClips(batch: NoahInboxItem[]) {
    if (!ownerScope) return;
    const draft = noahClipHandoffWrite(batch, ownerScope);
    if (!draft) { setError(t('今日の分に入れられるリンクがありません。https のリンクがある物を選んでください。')); return; }
    try { sessionStorage.setItem(NOAH_CLIP_HANDOFF_SLOT, draft); } catch { setError('この端末では一時的な渡しが使えません。'); return; }
    window.location.assign('/noah/clips');
  }

  async function updateState(item: NoahInboxItem, state: NoahInboxState) {
    if (!ownerScope) return;
    const response = await fetch('/api/noah/inbox', { method: 'POST', headers: { 'Content-Type': 'application/json', 'X-Rock-Owner-Scope': ownerScope }, body: JSON.stringify({ action: 'state', id: item.id, revision: item.revision, state }) });
    const body = await response.json().catch(() => ({})) as InboxResponse;
    if (!response.ok || !body.item) { setError(errorText(body, '状態を変えられませんでした。')); return; }
    setItems((current) => current.map((row) => row.id === item.id ? body.item! : row));
  }

  async function saveNote() {
    if (!detail || !ownerScope) return;
    const response = await fetch('/api/noah/inbox', { method: 'POST', headers: { 'Content-Type': 'application/json', 'X-Rock-Owner-Scope': ownerScope }, body: JSON.stringify({ action: 'edit', id: detail.id, revision: detail.revision, note: editingNote }) });
    const body = await response.json().catch(() => ({})) as InboxResponse;
    if (!response.ok || !body.item) { setError(errorText(body, 'メモを保存できませんでした。')); return; }
    setItems((current) => current.map((row) => row.id === detail.id ? body.item! : row)); setNotice('保存しました');
  }

  function askDelete(item: NoahInboxItem) { setPendingDelete(item.id); }
  function cancelDelete() { setPendingDelete(null); }
  function confirmDelete(item: NoahInboxItem) {
    setPendingDelete(null);
    const timer = window.setTimeout(() => { setUndo(null); void deleteNow(item); }, 5_000);
    setUndo({ item, timer }); setItems((current) => current.filter((row) => row.id !== item.id)); if (detailId === item.id) setDetailId(null);
  }
  async function deleteNow(item: NoahInboxItem) {
    if (!ownerScope) return false;
    const response = await fetch('/api/noah/inbox', { method: 'POST', headers: { 'Content-Type': 'application/json', 'X-Rock-Owner-Scope': ownerScope }, body: JSON.stringify({ action: 'delete', id: item.id, revision: item.revision }) });
    if (!response.ok) setError(errorText(await response.json().catch(() => ({})), '消せませんでした。'));
    return response.ok;
  }
  async function undoShare() {
    if (!shareUndo) return;
    const item = shareUndo;
    setShareUndo(null);
    setNotice('');
    try {
      if (await deleteNow(item)) setItems((current) => current.filter((row) => row.id !== item.id));
    } catch {
      setError(t('消せませんでした。'));
    }
  }
  function undoDelete() {
    if (!undo) return;
    window.clearTimeout(undo.timer); setItems((current) => [...current, undo.item].sort((a, b) => b.createdAt - a.createdAt)); setUndo(null);
  }

  async function createKey() {
    if (!ownerScope) return;
    setBusy(true);
    try {
      const response = await fetch('/api/noah/inbox/keys', { method: 'POST', headers: { 'Content-Type': 'application/json', 'X-Rock-Owner-Scope': ownerScope }, body: JSON.stringify({ action: 'create', label: 'iPhone の共有' }) });
      const body = await response.json() as { key?: string; keyRef?: string; error?: string };
      if (!response.ok || !body.key) throw new Error(body.error ?? '鍵を作れませんでした。');
      setNewKey(body.key); setNewKeyRef(body.keyRef ?? '');
      if (body.keyRef) setKeys((current) => [{ keyRef: body.keyRef!, label: 'iPhone の共有', createdAt: Date.now(), lastUsedAt: null, revokedAt: null }, ...current]);
    } catch (reason) { setError(reason instanceof Error ? reason.message : '鍵を作れませんでした。'); }
    finally { setBusy(false); }
  }
  async function copyKey() { try { await navigator.clipboard.writeText(newKey); setNotice('コピーしました'); } catch { setNotice('鍵を選んでコピーしてください。'); } }
  async function revokeKey(keyRef: string) {
    if (!ownerScope || !keyRef) return;
    try {
      const response = await fetch('/api/noah/inbox/keys', { method: 'POST', headers: { 'Content-Type': 'application/json', 'X-Rock-Owner-Scope': ownerScope }, body: JSON.stringify({ action: 'revoke', keyRef }) });
      const body = await response.json().catch(() => ({})) as { error?: string };
      if (!response.ok) throw new Error(body.error ?? '鍵を止められませんでした。');
      setKeys((current) => current.map((key) => key.keyRef === keyRef ? { ...key, revokedAt: Date.now() } : key));
      if (newKeyRef === keyRef) { setNewKey(''); setNewKeyRef(''); }
      setNotice(t('鍵を止めました'));
    } catch (reason) { setError(reason instanceof Error ? reason.message : '鍵を止められませんでした。'); }
  }

  const keyControls = keys.length > 0 ? <section className={styles.instructions} aria-label={t('鍵の管理')}><h2>{t('鍵の管理')}</h2><ul className={styles.keyList}>{keys.map((key) => <li key={key.keyRef}><span>{key.label || t('ショートカット')}</span><time dateTime={new Date(key.createdAt).toISOString()}>{new Intl.DateTimeFormat(locale, { dateStyle: 'medium' }).format(key.createdAt)}</time>{key.revokedAt ? <small>{t('停止済み')}</small> : <button type="button" className={styles.secondary} onClick={() => void revokeKey(key.keyRef)}>{t('鍵を止める')}</button>}</li>)}</ul></section> : null;

  return <main className={styles.page}>
    <header className={styles.header}><div><p className={styles.eyebrow}><Inbox size={17} aria-hidden="true" />Noah</p><h1>{t('受け取り箱')}</h1><p>{t('受け取った物はここに並びます。')}</p></div><Link className={styles.homeLink} href="/noah">Noahへ戻る</Link></header>
    {!signedIn && <div className={styles.notice} data-tone="warning">サインインすると、共有した物を本人の受け取り箱へ入れられます。</div>}
    {!detail && errorNotice}
    {notice && <div className={styles.notice} data-tone="ok"><Check size={18} /><output>{notice}</output>
      {shareUndo && <button type="button" className={styles.secondary} onClick={() => void undoShare()}>{t('取り消す')}</button>}
      <button type="button" onClick={() => { setNotice(''); setShareUndo(null); }} aria-label="閉じる"><X size={18} /></button>
    </div>}

    <section className={styles.sendPanel} aria-labelledby="inbox-send-title">
      <div className={styles.sectionHeading}><div><h2 id="inbox-send-title">{t('貼って送る')}</h2><p>リンクや、共有から来た文を確認してから入れます。</p></div><ClipboardPaste size={24} aria-hidden="true" /></div>
      <form onSubmit={makePreview} className={styles.form}>
        <label><span>{t('リンク')}</span><input value={url} onChange={(event) => setUrl(event.target.value)} placeholder="https://…" inputMode="url" /></label>
        <label><span>{t('題')}</span><input value={title} onChange={(event) => setTitle(event.target.value)} maxLength={120} /></label>
        <label className={styles.wide}><span>{t('メモ')}</span><textarea value={note} onChange={(event) => setNote(event.target.value)} rows={4} maxLength={2_000} placeholder="共有した文を貼り付けます" /><button type="button" className={styles.secondary} onClick={() => void pasteClipboard()}><ClipboardPaste size={16} />{t('クリップボードから貼り付け')}</button></label>
        <label className={styles.file}><ImageIcon size={18} aria-hidden="true" /><span>{t('写真を選ぶ')}</span><input type="file" accept="image/jpeg,image/png,image/webp,image/heic" onChange={(event) => setImage(event.target.files?.[0] ?? null)} /></label>
        <button className={styles.primary} type="submit" disabled={!signedIn}>{t('確認する')}</button>
      </form>
      {preview && <div className={styles.preview} aria-live="polite"><h3>入れる物の確認</h3><p className={styles.previewTitle}>{preview.title}</p>{preview.host && <p className={styles.muted}><Link2 size={14} />{preview.host}</p>}<p className={styles.previewNote}>{preview.note || '（メモなし）'}</p><div className={styles.actions}><button className={styles.primary} type="button" onClick={() => void add()} disabled={busy}>{t('入れる')}</button><button className={styles.secondary} type="button" onClick={() => setPreview(null)}>{t('取り消す')}</button></div></div>}
    </section>

    <section className={styles.instructions} aria-labelledby="inbox-instructions-title"><details><summary id="inbox-instructions-title">{t('入れ方')}</summary><div className={styles.instructionGrid}><article><strong>{t('Android の共有')}</strong><p>ホーム画面に Noah を追加すると、共有先に出ます。写真も一緒に送れます。</p></article><article><strong>{t('iPhone の共有')}</strong><p>下で鍵を作り、仕様書のショートカットを共有シートに追加します。</p><button type="button" className={styles.secondary} onClick={() => void createKey()} disabled={!ownerScope || busy}>{t('鍵を作る')}</button>{newKey && <div className={styles.keyBox}><code>{newKey}</code><button type="button" onClick={() => void copyKey()} aria-label={t('コピー')}><Copy size={18} /></button><small>{t('ショートカットの鍵は作った時だけ表示します。')}</small></div>}{shortcutUrl && <a className={styles.shortcutLink} href={shortcutUrl} target="_blank" rel="noreferrer noopener">ショートカットを入れる <ExternalLink size={15} /></a>}<p className={styles.muted}>ショートカットの作り方は <Link href="/docs/noah/ios-shortcut-noah-share.md">仕様書</Link> を確認してください。</p></article><article><strong>{t('SNS から')}</strong><p>自分の SNS ルールで「共有した投稿を、受け取り箱に入れる」を選べます。</p><Link className={styles.secondaryLink} href="/noah/sns">SNS の自動の返事へ</Link></article></div></details></section>

    <section className={styles.listSection} aria-labelledby="inbox-list-title"><div className={styles.sectionHeading}><div><h2 id="inbox-list-title">{t('受け取り箱')}</h2><p>{items.length} 件</p><Link className={styles.secondaryLink} href="/noah/clips"><ListVideo size={17} aria-hidden="true" />{t('今日の分を開く')}</Link><p>{t('リンクのある物は、選ばなくても、次に開いた時に今日の分へ入ります。')}</p></div><div className={styles.filters} aria-label="状態"><button type="button" data-active={filter === 'all'} onClick={() => setFilter('all')}>すべて</button><button type="button" data-active={filter === 'new'} onClick={() => setFilter('new')}>{t('新しい')}</button><button type="button" data-active={filter === 'kept'} onClick={() => setFilter('kept')}>{t('とっておく')}</button><button type="button" data-active={filter === 'done'} onClick={() => setFilter('done')}>{t('済んだ')}</button></div></div>
      {selected.length > 0 && <div className={styles.batchBar}><span>{selected.length} 件を選択</span><div className={styles.actions}><button type="button" className={styles.secondary} onClick={() => handoffClips(items.filter((item) => selected.includes(item.id)))}><ListVideo size={17} aria-hidden="true" />{t('今日の分に入れる')}</button><button type="button" className={styles.primary} onClick={() => handoff(items.filter((item) => selected.includes(item.id)))}><Send size={17} />{t('まとめて Eve に渡す')}</button></div></div>}
      {loading ? <div className={styles.empty}>読み込んでいます…</div> : visible.length === 0 ? <div className={styles.empty}><Inbox size={38} /><p>{items.length ? 'この状態の物はありません。' : t('受け取った物はここに並びます。')}</p><small>共有・貼り付け・SNS の 3 つの入口から送れます。</small></div> : <div className={styles.grid}>{visible.map((item) => <article className={styles.card} key={item.id} data-state={item.state}><button type="button" className={styles.cardOpen} onClick={() => { setDetailId(item.id); setEditingNote(item.note); }}><span className={styles.cardVisual}>{item.image ? <img src={`/api/noah/inbox/image/${item.id}`} alt={item.title} /> : <span aria-hidden="true">{(item.host || item.title || 'N').slice(0, 1).toUpperCase()}</span>}</span><strong>{item.title || item.host || '受け取った物'}</strong><small>{item.host || item.source}</small><span className={styles.cardNote}>{item.note || '（メモなし）'}</span><time dateTime={new Date(item.createdAt).toISOString()}>{new Intl.DateTimeFormat(locale, { month: 'short', day: 'numeric' }).format(item.createdAt)}</time></button><div className={styles.cardActions}><label className={styles.select}><input type="checkbox" checked={selected.includes(item.id)} onChange={(event) => setSelected((current) => event.target.checked ? current.length < 10 ? [...current, item.id] : current : current.filter((id) => id !== item.id))} /><span>選ぶ</span></label><button type="button" onClick={() => updateState(item, item.state === 'kept' ? 'new' : 'kept')}>{item.state === 'kept' ? '戻す' : t('とっておく')}</button></div>{pendingDelete === item.id && <div className={styles.deletePrompt}><span>{t('消しますか？')}</span><button type="button" onClick={() => confirmDelete(item)}>{t('消す')}</button><button type="button" onClick={cancelDelete}>{t('取り消す')}</button></div>}</article>)}</div>}
    </section>
    {keyControls}
    {undo && <output className={styles.undo}><span>{t('受け取り箱に入れました')}</span><button type="button" onClick={undoDelete}><RotateCcw size={16} />{t('取り消す')}</button></output>}

    {detail && <div className={styles.dialogBackdrop} role="presentation" onClick={(event) => { if (event.target === event.currentTarget) setDetailId(null); }}><dialog open className={styles.dialog} aria-labelledby="inbox-detail-title"><button className={styles.close} type="button" onClick={() => setDetailId(null)} aria-label="閉じる"><X /></button><h2 id="inbox-detail-title">{detail.title}</h2>{detail.image && <img className={styles.detailImage} src={`/api/noah/inbox/image/${detail.id}`} alt={detail.title} />}{detail.url && <a href={detail.url} target="_blank" rel="noreferrer noopener" className={styles.original}>{detail.host || detail.url}<ExternalLink size={16} /></a>}<label className={styles.wide}><span>{t('メモ')}</span><textarea value={editingNote} onChange={(event) => setEditingNote(event.target.value)} rows={6} maxLength={2_000} /></label>{detail.imageText && <div className={styles.readText}><strong>{t('写真')}</strong><p>{detail.imageText}</p></div>}{detail.image && !detail.imageText && <p className={styles.muted}>{t('写真の読み取りは準備中です。')}</p>}<div className={styles.dialogActions}><button type="button" className={styles.primary} onClick={() => void saveNote()}>{t('保存')}</button><button type="button" className={styles.secondary} onClick={() => handoff([detail])}>{t('これで何かする')}</button>{detail.url && <button type="button" className={styles.secondary} onClick={() => handoffClips([detail])}><ListVideo size={16} aria-hidden="true" />{t('今日の分に入れる')}</button>}{deepText && <button type="button" className={styles.secondary} aria-describedby="inbox-deep-note" onClick={() => toDeep(deepText)}>{t('奥を見る')}</button>}<button type="button" className={styles.danger} onClick={() => askDelete(detail)}><Trash2 size={16} />{t('消す')}</button></div>{errorNotice}{deepText && <p id="inbox-deep-note" className={styles.muted}>{t('受け取り箱の文は、Noah のサーバーにあります。奥の入口でたずねた事は、サーバーに残りません。')}</p>}</dialog></div>}
  </main>;
}
