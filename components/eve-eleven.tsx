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
  const loadController = useRef<AbortController | null>(null);
  const requests = useRef(new Map<string, AbortController>());
  const generation = useRef(0);
  useEffect(() => { engine.current = inside; }, [inside]);

  function abortWork() {
    generation.current += 1;
    loadController.current?.abort();
    loadController.current = null;
    for (const controller of requests.current.values()) controller.abort();
    requests.current.clear();
  }

  useEffect(() => {
    async function receive(event: MessageEvent) {
      if (!dialog.current?.open || event.origin !== location.origin || !event.source ||
          event.source !== frame.current?.contentWindow) return;
      const type = event.data?.type;
      if (type === 'eve-eleven-cancel') {
        const request = event.data?.request;
        if (typeof request !== 'string') return;
        requests.current.get(request)?.abort();
        requests.current.delete(request);
        return;
      }
      if (type !== 'eve-eleven-infer') return;
      const { model, prompt, request } = event.data;
      if (typeof prompt !== 'string' || typeof request !== 'string') return;
      requests.current.get(request)?.abort();
      const controller = new AbortController();
      requests.current.set(request, controller);
      const requestGeneration = generation.current;
      const reply = (value: object) => {
        if (controller.signal.aborted || requestGeneration !== generation.current ||
            !dialog.current?.open || frame.current?.contentWindow !== event.source ||
            requests.current.get(request) !== controller) return;
        frame.current?.contentWindow?.postMessage({type:'eve-eleven-answer', request, ...value}, location.origin);
      };
      try {
        if (controller.signal.aborted) return;
        if (engine.current.state !== 'on') throw Error('Eveの端末内モデルを有効にしてから実行してください。');
        if (model !== 'eve-design-local' && model !== 'eve-extract-local') throw Error('この端末では未対応のモデルです。');
        const result = await engine.current.eve().runSkill(model === 'eve-design-local' ? 'design' : 'extract', prompt, { signal: controller.signal });
        if (controller.signal.aborted) return;
        reply({ model, text: result.text });
      } catch (e) {
        if (controller.signal.aborted) return;
        reply({ error: e instanceof Error ? e.message : '端末内で実行できませんでした' });
      } finally {
        if (requests.current.get(request) === controller) requests.current.delete(request);
      }
    }
    window.addEventListener('message', receive);
    return () => { abortWork(); window.removeEventListener('message', receive); };
  }, []);

  async function open() {
    abortWork();
    if (!dialog.current?.open) dialog.current?.showModal();
    setError('');
    const controller = new AbortController();
    const requestGeneration = generation.current;
    loadController.current = controller;
    try {
      const response = await fetch('/eve-eleven.json', {cache:'no-cache', signal: controller.signal});
      if (!response.ok) throw Error();
      const { html } = await response.json() as { html?: unknown };
      if (controller.signal.aborted || requestGeneration !== generation.current || !dialog.current?.open || typeof html !== 'string') return;
      setSource(html.replace('<main>', () => '<main data-scope="' + encodeURIComponent(owner || 'browser') + '">'));
    } catch {
      if (controller.signal.aborted || requestGeneration !== generation.current) return;
      setError('読み込めませんでした。閉じて再度お試しください。');
    } finally {
      if (loadController.current === controller) loadController.current = null;
    }
  }
  return <>
    <button type="button" onClick={open} className={styles.elevenOpen}>11のエージェントを使う</button>
    <dialog ref={dialog} className={styles.elevenDialog} aria-label="Eveのエージェント" onClose={() => { abortWork(); setSource(''); }}>
      <button type="button" className={styles.elevenOpen} onClick={() => dialog.current?.close()}>Eveに戻る</button>
      {source ? <iframe ref={frame} title="11のエージェント" srcDoc={source} /> : <output>{error || '読み込み中…'}</output>}
    </dialog>
  </>;
}
