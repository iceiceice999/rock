'use client';
import { useEffect, useRef, useState } from 'react';
import { EVE_BROWSER_MB, EveInBrowser, eveBrowserExtractReady, eveBrowserReady, eveBrowserSelected, prepareEveBrowser, rememberEveBrowser } from '@/lib/eve-in-browser';
import { EveExtract } from './eve-extract';
import { useNoahLocale } from './noah-locale';
import styles from './eve-in-browser.module.css';

const full = (reason: unknown) => reason instanceof Error && reason.name === 'QuotaExceededError';
type State = 'checking' | 'off' | 'getting' | 'on' | 'missing';
/** この端末の中のエヴァ。選ぶと裏で届き、届くまでは今までどおりクラウドが答える。 */
export function useEveInBrowser() {
  const [state, setState] = useState<State>('checking'), [progress, setProgress] = useState(0), [error, setError] = useState('');
  const mode = useRef<State>('checking');
  function update(next: State) { mode.current = next; setState(next); }
  const engine = useRef<EveInBrowser | null>(null), work = useRef<AbortController | null>(null);
  const start = async () => {
    if (work.current) return;
    const mine = work.current = new AbortController();
    setError(''); setProgress(0); update('getting');
    try {
      // 抜き出しの部品だけが無い時も、ここでもう一度受け取る。
      if (!await eveBrowserReady() || !await eveBrowserExtractReady()) await prepareEveBrowser({ signal: mine.signal, progress: setProgress });
      if (!mine.signal.aborted) update('on');
    } catch (reason) {
      if (!mine.signal.aborted) { update('missing'); setError(full(reason) ? '端末の空きが足りません。1GB以上あけてから、もう一度押してください。' : reason instanceof Error && reason.message ? reason.message : 'エヴァの頭脳を受け取れませんでした。つながる所で、もう一度押してください。'); }
    } finally { if (work.current === mine) work.current = null; }
  };
  useEffect(() => {
    // 前に選んだ端末では、もう届いている時だけ自動で入れる。勝手に受け取りを始めない。
    let open = true;
    if (eveBrowserSelected()) void eveBrowserReady().then(ready => { if (open) update(ready ? 'on' : 'missing'); });
    else void Promise.resolve().then(() => { if (open) update('off'); });
    return () => { open = false; work.current?.abort(); void engine.current?.close(); engine.current = null; };
  }, []);
  return {
    state, progress, error,
    allowsCloud: () => mode.current === 'off' || mode.current === 'getting',
    retry: () => { if (mode.current === 'missing') void start(); },
    toggle() {
      if (mode.current === 'checking') return;
      if (mode.current === 'off') { rememberEveBrowser(true); void start(); return; }
      rememberEveBrowser(false); work.current?.abort(); work.current = null; setError(''); update('off');
      void engine.current?.close(); engine.current = null;
    },
    eve: () => engine.current ??= new EveInBrowser(),
  };
}
export function EveInBrowserSwitch({ inside, disabled }: { inside: ReturnType<typeof useEveInBrowser>; disabled: boolean }) {
  const { t } = useNoahLocale(), { state, progress, error } = inside;
  const [extracting, setExtracting] = useState(false);
  return <div className={styles.inside}>
    <button type="button" role="switch" aria-checked={state !== 'off' && state !== 'checking'} disabled={disabled || extracting || state === 'checking'} onClick={() => inside.toggle()} data-eve-in-browser={state}>
      <span>{t('この端末の中だけで使う（お試し）')}
        <small>{state === 'on' ? t('ネットなしでも答えます。相談の文は、端末の外へ出ません。')
          : state === 'getting' ? t('裏で準備しています。終わるまでは、クラウドが答えます。') + ` ${Math.floor(progress * 100)}%`
          : t('最初の1回だけ受け取ります。Wi-Fiがおすすめです。') + ` ${EVE_BROWSER_MB}MB · ` + t('無検閲')}</small></span>
      <i aria-hidden="true" />
    </button>
    {state === 'getting' && <progress max={1} value={progress} aria-label={t('エヴァの準備')} />}
    {state === 'missing' && <>
      <p role="alert">{t(error || 'エヴァの頭脳が、まだこの端末に届いていません。')}</p>
      <button type="button" disabled={disabled} onClick={inside.retry}>{t('もう一度受け取る')}</button>
    </>}
    {state === 'on' && <EveExtract eve={inside.eve} disabled={disabled} onBusy={setExtracting} />}
  </div>;
}
