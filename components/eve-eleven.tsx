'use client';
import { useEffect, useRef, useState } from 'react';
import type { useEveInBrowser } from './eve-in-browser';
import styles from './noah-engineering.module.css';

type Inside = ReturnType<typeof useEveInBrowser>;
export default function EveEleven({ inside, owner }: { inside: Inside; owner?: string }) {
  const [source, setSource] = useState('');
  const [error, setError] = useState('');
  const dialog = useRef<HTMLDialogElement>(null);
  const frame = useRef<HTMLIFrameElement>(null);
  const engine = useRef(inside);
  useEffect(() => { engine.current = inside; }, [inside]);
  useEffect(() => {
    const controller = new AbortController();
    async function receive(event: MessageEvent) {
      if (!dialog.current?.open || event.origin !== location.origin || !event.source ||
          event.source !== frame.current?.contentWindow || event.data?.type !== 'eve-eleven-infer') return;
      const { model, prompt, request } = event.data;
      if (typeof prompt !== 'string' || typeof request !== 'string') return;
      const reply = (value: object) => frame.current?.contentWindow?.postMessage({type:'eve-eleven-answer', request, ...value}, location.origin);
      try {
        if (engine.current.state !== 'on') throw Error('Eveの端末内モデルを有効にしてから実行してください。');
        if (model !== 'eve-design-local' && model !== 'eve-extract-local') throw Error('この端末では未対応のモデルです。');
        const result = await engine.current.eve().runSkill(model === 'eve-design-local' ? 'design' : 'extract', prompt, { signal: controller.signal });
        reply({ model, text: result.text });
      } catch (e) { reply({ error: e instanceof Error ? e.message : '端末内で実行できませんでした' }); }
    }
    window.addEventListener('message', receive);
    return () => { controller.abort(); window.removeEventListener('message', receive); };
  }, [source]);
  async function open() {
    dialog.current?.showModal();
    setError('');
    try {
      const response = await fetch('/eve-eleven.json', {cache:'no-cache'});
      if (!response.ok) throw Error();
      const { html } = await response.json() as { html?: unknown };
      if (!dialog.current?.open || typeof html !== 'string') return;
      setSource(html.replace('<main>', () => '<main data-scope="' + encodeURIComponent(owner || 'browser') + '">'));
    } catch { setError('読み込めませんでした。閉じて再度お試しください。'); }
  }
  return <>
    <button type="button" onClick={open} className={styles.elevenOpen}>11のエージェントを使う</button>
    <dialog ref={dialog} className={styles.elevenDialog} aria-label="Eveのエージェント" onClose={() => setSource('')}>
      <button type="button" className={styles.elevenOpen} onClick={() => dialog.current?.close()}>Eveに戻る</button>
      {source ? <iframe ref={frame} title="11のエージェント" srcDoc={source} /> : <p role="status">{error || '読み込み中…'}</p>}
    </dialog>
  </>;
}
