'use client';
import { useEffect, useRef, useState } from 'react';
import { pairPc, pcName, pcRequest, type PcLink } from '@/lib/eve-pc';
import type { EveChatMessage } from '@/lib/eve-chat';
import styles from './noah-engineering-eve.module.css';

export function PcDialog({ owner, link, selected, choose, connect, close, review, submit }: {
  owner: string; link?: PcLink; selected?: string; choose: (model?: string) => void;
  connect: (link?: PcLink) => void; close: () => void; review?: EveChatMessage[]; submit: () => void;
}) {
  const dialog = useRef<HTMLDialogElement>(null);
  const code = useRef<HTMLInputElement>(null);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  useEffect(() => {
    const el = dialog.current;
    el?.showModal();
    return () => el?.close();
  }, []);
  async function update(disconnect = false) {
    if (busy) return;
    setBusy(true);
    setError('');
    try {
      if (disconnect && link) {
        connect();
        await pcRequest(link, 'disconnect');
        return;
      }
      const input = link ?? code.current?.value.trim() ?? '';
      if (code.current) code.current.value = '';
      const next = await pairPc(owner, input);
      if (dialog.current?.open) connect(next);
      else void pcRequest(next, 'disconnect').catch(() => {});
    } catch (e) { setError(e instanceof Error ? e.message : '接続できません。'); }
    finally { setBusy(false); }
  }
  return <dialog ref={dialog} aria-labelledby="eve-pc-title" className={styles.pcDialog} onCancel={close}>
    <header><strong id="eve-pc-title">{review ? '送る内容の確認' : 'このPCで相談'}</strong>
      <button type="button" onClick={close}>{review ? '編集に戻る' : '閉じる'}</button></header>
    {review && selected ? <>
      <p><b>{pcName(selected)}</b> に直近の{review.length}件と回答形式の指示を送ります。
        {['codex', 'claude'].includes(selected) ? 'ログイン中のアカウントで提供元に送信し、本人の利用枠を使います。' : 'このPCで起動したモデルに渡します。'}</p>
      <div className={styles.pcReview}>{review.map((message, i) =>
        <p key={i}><b>{message.role === 'user' ? 'あなた' : 'Eve'}</b>{'\n'}{message.content}</p>)}</div>
      <button type="button" className={styles.primary} onClick={submit}>確認して送信</button>
    </> : <>
      <p>相談・Agent設計に使うモデルを選びます。手順の作成と実行は別に選べます。</p>
      {!link ? <>
        <ol>
          <li><a download="eve-pc.mjs" href="/eve-pc.mjs">接続プログラムを保存</a>し、保存先でターミナルを開きます。<a href="https://nodejs.org/ja/download" target="_blank" rel="noreferrer">Node.js</a> 22.13 以上が必要です。</li>
          <li><code>node eve-pc.mjs</code> を実行し、この画面を開いたままにします。</li>
          <li>ターミナルの接続コードを貼り付けます。ブラウザが確認したらローカルネットワークへの接続を許可してください。</li>
        </ol>
        <label>接続コード<input ref={code} type="password" autoComplete="off" spellCheck={false} maxLength={48} disabled={busy}
          onKeyDown={e => { if (e.key === 'Enter') { e.preventDefault(); void update(); } }} /></label>
        <button type="button" className={styles.primary} disabled={busy} onClick={() => void update()}>このPCに接続</button>
      </> : <>
        {link.models.length === 0 && <p>使えるモデルが見つかりません。下の準備を確認してください。</p>}
        {link.models.map(model => <button type="button" key={model} disabled={busy} aria-pressed={model === selected}
          onClick={() => choose(model)}>{pcName(model)}{model === selected && '（選択中）'}</button>)}
        <div className={styles.pcControls}><button type="button" disabled={busy} onClick={() => void update()}>一覧を更新</button>
          <button type="button" disabled={busy} onClick={() => void update(true)}>接続を解除</button></div>
      </>}
      {busy && <p role="status">このPCを確認中…</p>}
      {error && <p role="alert">{error}</p>}
      {selected && <button type="button" disabled={busy} onClick={() => choose()}>Eveのクラウドに戻す</button>}
      <details open={link?.models.length === 0}><summary>対応モデルと準備</summary>
        <p>Codex CLI は ChatGPT で、Claude Code は Claude のアカウントでログインします。Ollama はモデルを取得し、LM Studio はモデルを読み込みサーバーを起動します。</p>
        <p>接続はこのタブだけで有効です。再読み込みしたら Ctrl+C でプログラムを終了して起動し直してください。APIキーやパスワードは入力しないでください。</p>
      </details>
    </>}
  </dialog>;
}
