'use client';
import { useEffect, useRef, useState } from 'react';
import { pairPc, pcName, pcRequest, pcRegistration, rememberPc, resumePc, setPcAutoModel, PcDisconnected, type PcLink, type PcRegistration } from '@/lib/eve-pc';
import type { EveChatMessage } from '@/lib/eve-chat';
import styles from './noah-engineering-eve.module.css';

function savedSettings({ id, model, autoModel }: PcRegistration) {
  return { id, model, autoModel };
}

export function PcReview({ selected, review, className = styles.pcReview }: {
  selected: string; review: EveChatMessage[]; className?: string;
}) {
  return <>
      <p><b>{pcName(selected)}</b> に直近の{review.length}件と回答形式の指示を送ります。
        {['codex', 'claude'].includes(selected) ? 'ログイン中のアカウントで提供元に送信し、本人の利用枠を使います。' : 'このPCで起動したモデルに渡します。'}</p>
      <div className={className}>{review.map((message, i) =>
        <p key={i}><b>{message.role === 'user' ? 'あなた' : 'Eve'}</b>{'\n'}{message.content}</p>)}</div>
  </>;
}

export function PcDialog({ owner, link, selected, choose, connect, close, review, submit, ready }: {
  owner: string; link?: PcLink; selected?: string; choose: (model?: string) => void;
  connect: (link?: PcLink) => void; close: () => void; review?: EveChatMessage[]; submit: () => void;
  ready: (link: PcLink, model: string) => void;
}) {
  const dialog = useRef<HTMLDialogElement>(null);
  const code = useRef<HTMLInputElement>(null);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const [saved, setSaved] = useState<Pick<PcRegistration, 'id' | 'model' | 'autoModel'>>();
  const [loading, setLoading] = useState(!link && !review);
  const [remember, setRemember] = useState(true);
  const [manual, setManual] = useState(false);
  const [notice, setNotice] = useState('');
  const windows = typeof navigator !== 'undefined' && /Windows NT/i.test(navigator.userAgent);
  const previous = selected || saved?.model;
  const registered = link?.owner === owner && link.registrationId && link.registrationId === saved?.id && !review;
  // Only resume on opening the dialog. Disconnect and forget must leave the PC disconnected.
  const [initial] = useState({ owner, selected, ready, connect, linked: !!link, registrationId: link?.registrationId });
  useEffect(() => {
    const el = dialog.current;
    el?.showModal();
    let disposed = false;
    if (!review) void (async () => {
      try {
        if (initial.linked && !initial.registrationId) return;
        const row = await pcRegistration(initial.owner);
        if (disposed) return;
        if (initial.linked) {
          if (row?.owner === initial.owner && row.id === initial.registrationId) setSaved(savedSettings(row));
          return;
        }
        if (row) {
          setSaved(savedSettings(row));
          const next = await resumePc(initial.owner, row);
          if (disposed) { void pcRequest(next, 'disconnect').catch(() => {}); return; }
          const model = initial.selected ? next.models.includes(initial.selected) ? initial.selected : undefined
            : row.model && next.models.includes(row.model) ? row.model
              : next.models.includes('codex') ? 'codex' : next.models[0];
          setError('');
          if (model) initial.ready(next, model);
          else initial.connect(next);
          return;
        }
        const next = await pairPc(initial.owner, 'auto');
        if (disposed) { void pcRequest(next, 'disconnect').catch(() => {}); return; }
        let connected: PcLink = next;
        if (next.canRemember) {
          try {
            connected = await rememberPc(next, initial.selected);
            if (disposed) { void pcRequest(connected, 'disconnect').catch(() => {}); return; }
            setSaved({ id: connected.registrationId!, model: initial.selected });
          } catch (error) {
            await pcRequest(next, 'disconnect').catch(() => {});
            throw error;
          }
        }
        const model = initial.selected ? connected.models.includes(initial.selected) ? initial.selected : undefined
          : connected.models.includes('codex') ? 'codex' : connected.models[0];
        setError('');
        if (model) initial.ready(connected, model);
        else initial.connect(connected);
      } catch (error) {
        if (!disposed) setError(error instanceof Error ? error.message : 'PCへ接続できません。');
      } finally { if (!disposed) setLoading(false); }
    })();
    return () => { disposed = true; el?.close(); };
  }, [initial, review]);
  async function update(action: 'pair' | 'resume' | 'refresh' | 'disconnect' | 'forget' | 'remember') {
    if (busy) return;
    setBusy(true);
    setError('');
    setNotice('');
    try {
      if (action === 'forget' && saved) {
        await pcRegistration(owner, row => row?.id === saved.id ? undefined : row);
        setSaved(undefined);
        setManual(false);
        if (link?.registrationId === saved.id) {
          connect();
          await pcRequest(link, 'forget').catch(() => {});
        }
        setNotice('このブラウザの登録を削除しました。次回は接続コードが必要です。');
        return;
      }
      if (action === 'disconnect' && link) {
        connect();
        setNotice(saved ? '接続を切りました。登録は残っています。' : '接続を切りました。');
        await pcRequest(link, 'disconnect').catch(() => {});
        return;
      }
      let next: PcLink;
      if (action === 'resume') {
        const row = await pcRegistration(owner);
        if (!row || row.id !== saved?.id) {
          setSaved(undefined);
          throw Error('登録が変わりました。接続画面を開き直してください。');
        }
        next = await resumePc(owner, row);
        setSaved(savedSettings(row));
      } else {
        const input = link ?? (manual ? code.current?.value.trim() ?? '' : 'auto');
        if (code.current) code.current.value = '';
        next = await pairPc(owner, input);
        if (dialog.current?.open && (action === 'remember' || (action === 'pair' && remember))) {
          if (next.canRemember) {
            try {
              next = await rememberPc(next, selected);
              setSaved({ id: next.registrationId!, model: selected });
            } catch (e) {
              await pcRequest(next, 'disconnect').catch(() => {});
              connect();
              throw e;
            }
          } else setNotice('旧版で接続しました。再接続を記憶するには、下の最新版に入れ替えてください。');
        }
      }
      if (!dialog.current?.open) { void pcRequest(next, 'disconnect').catch(() => {}); return; }
      setManual(false);
      if (action === 'resume' && previous && next.models.includes(previous)) ready(next, previous);
      else connect(next);
    } catch (e) {
      if (e instanceof PcDisconnected) connect();
      setError(e instanceof Error ? e.message : '接続できません。');
    }
    finally { setBusy(false); }
  }
  async function changeAutoModel(model?: string) {
    if (busy || !registered || !link) return;
    setBusy(true);
    setError('');
    setNotice('');
    try {
      setSaved(savedSettings(await setPcAutoModel(link, model)));
    } catch (e) {
      setError(e instanceof Error ? e.message : '自動接続の設定を保存できませんでした。');
    } finally { setBusy(false); }
  }
  async function select(model: string) {
    if (link?.registrationId) {
      setBusy(true);
      try {
        await pcRegistration(owner, row => row && row.id === link.registrationId ? { ...row, model } : row);
      } catch { setError('選択を記憶できませんでした。ブラウザの保存設定を確認してください。'); return; }
      finally { setBusy(false); }
    }
    if (dialog.current?.open) choose(model);
  }
  return <dialog ref={dialog} aria-labelledby="eve-pc-title" className={styles.pcDialog} onCancel={close}>
    <header><strong id="eve-pc-title">{review ? '送る内容の確認' : 'このPCで相談'}</strong>
      <button type="button" onClick={close}>{review ? '編集に戻る' : '閉じる'}</button></header>
    {review && selected ? <>
      <PcReview selected={selected} review={review} />
      <button type="button" className={styles.primary} onClick={submit}>確認して送信</button>
    </> : <>
      {notice && <output>{notice}</output>}
      {loading ? <output>PCへ自動接続中…</output> : !link && saved && !manual ? <>
        <p>保存したPCへ接続しています。つながらない場合は接続プログラムを起動して再試行してください。</p>
        {windows && <a href="/noah-downloads/Eve-PC-Windows.zip" download>Windows用の起動パッケージ</a>}
        <button type="button" className={styles.primary} disabled={busy} onClick={() => void update('resume')}>
          {previous ? pcName(previous) + ' に再接続' : 'このPCに再接続'}</button>
        <button type="button" disabled={busy} onClick={() => { setManual(true); setError(''); }}>接続コードを手入力</button>
      </> : !link && !manual ? <>
        <p>このPCの接続プログラムを起動してください。起動後はここで自動接続します。</p>
        {windows ? <a href="/noah-downloads/Eve-PC-Windows.zip" download>Windows用の起動パッケージ</a>
          : <a href="/eve-pc.mjs" download="eve-pc.mjs">接続プログラムを保存</a>}
        {windows && <small>すでに古い版が起動中なら、先にCtrl+Cで終了してください。</small>}
        <small>初回だけ、ブラウザのローカルネットワーク接続を許可してください。</small>
        <button type="button" className={styles.primary} disabled={busy} onClick={() => void update('pair')}>接続を再試行</button>
        <button type="button" disabled={busy} onClick={() => setManual(true)}>接続コードを手入力</button>
      </> : !link ? <>
        <ol>
          <li><a download="eve-pc.mjs" href="/eve-pc.mjs">接続プログラムを保存</a>し、保存先でターミナルを開きます。<a href="https://nodejs.org/ja/download" target="_blank" rel="noreferrer">Node.js</a> 22.13 以上が必要です。</li>
          <li><code>node eve-pc.mjs</code> を実行します。</li>
          <li>ターミナルの接続コードを下に貼り付けます。</li>
        </ol>
        <label>接続コード<input ref={code} type="password" autoComplete="off" spellCheck={false} maxLength={48} disabled={busy}
          onKeyDown={e => { if (e.key === 'Enter') { e.preventDefault(); void update('pair'); } }} /></label>
        <label className={styles.pcRemember}><input type="checkbox" checked={remember} disabled={busy}
          onChange={e => setRemember(e.target.checked)} />このブラウザに接続とモデルを記憶する</label>
        <small>共用PCではオフにしてください。記憶すると以前の登録を置き換えます。</small>
        <button type="button" className={styles.primary} disabled={busy} onClick={() => void update('pair')}>接続する</button>
        {saved && <button type="button" disabled={busy} onClick={() => setManual(false)}>登録したPCに戻る</button>}
      </> : <>
        {link.registrationId && <p>登録済み · 接続を切っても同じブラウザから再接続できます。</p>}
        {!link.canRemember && <a href="/eve-pc.mjs" download="eve-pc.mjs">最新版の接続プログラムを保存</a>}
        {previous && !link.models.includes(previous) && <p>{pcName(previous)} を使えません。ログインや起動を確認して一覧を更新してください。</p>}
        {link.models.length === 0 && <p>使えるモデルが見つかりません。下の準備を確認してください。</p>}
        {link.models.map(model => <button type="button" key={model} disabled={busy} aria-pressed={model === selected}
          onClick={() => void select(model)}>{pcName(model)}{model === selected && '（選択中）'}</button>)}
        {registered && selected && link.models.includes(selected) &&
          <label className={styles.pcRemember}><input type="checkbox" disabled={busy} checked={saved?.autoModel === selected}
            onChange={e => void changeAutoModel(e.target.checked ? selected : undefined)} />
            <span>Eveを開いたらこのモデルに接続（{pcName(selected)}）</span></label>}
        {registered && saved?.autoModel && (saved.autoModel !== selected || !link.models.includes(saved.autoModel)) &&
          <div className={styles.pcControls}><small>自動接続先は{pcName(saved.autoModel)}です。</small>
            <button type="button" disabled={busy} onClick={() => void changeAutoModel()}>自動接続をオフにする</button></div>}
        {link.canRemember && !link.registrationId && <button type="button" disabled={busy} onClick={() => void update('remember')}>このブラウザに接続を記憶する</button>}
        <div className={styles.pcControls}><button type="button" disabled={busy} onClick={() => void update('refresh')}>一覧を更新</button>
          <button type="button" disabled={busy} onClick={() => void update('disconnect')}>接続を切る</button></div>
      </>}
      {busy && <output>このPCを確認中…</output>}
      {error && <p role="alert">{error}</p>}
      {selected && <button type="button" disabled={busy || loading} onClick={() => choose()}>Eveのクラウドに戻す</button>}
      {saved && <button type="button" disabled={busy || loading} onClick={() => void update('forget')}>このブラウザの登録を削除</button>}
      <details open={link?.models.length === 0}><summary>対応モデルと準備</summary>
        <p>Codex CLI は ChatGPT で、Claude Code は Claude のアカウントでログインします。Ollama はモデルを取得し、LM Studio はモデルを読み込みサーバーを起動します。</p>
        <p>接続は1タブずつです。再接続すると前のタブから切り替わります。再接続できないときは最新版で新しいコードを使ってください。APIキーやパスワードは不要です。</p>
      </details>
    </>}
  </dialog>;
}
