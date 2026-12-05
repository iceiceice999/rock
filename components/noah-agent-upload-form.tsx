'use client';
import { NoahText, useNoahLocale } from '@/components/noah-locale';

/* oxlint-disable next/no-html-link-for-pages -- Preserve the editor’s native unsaved-changes prompt. */
import type { EveExistingAgent } from '@/lib/eve-existing-agent';
import { noahEsimAccessHref } from '@/lib/noah-navigation';
import { noahTerminalTemplate } from '@/lib/noah-terminal-template';
import { noahUploadPath } from '@/lib/noah-surface';
import { useCallback, useEffect, useRef, useState, type SyntheticEvent } from 'react';
import Link from 'next/link';
import { useRouter } from 'next/navigation';
import { NOAH_MANIFEST_LIMIT, NOAH_SOURCE_LIMIT, NOAH_PERMISSIONS, noahAgentTemplate, noahSha256, parseNoahAgentManifest, type NoahAgentManifest } from '@/lib/noah-agent-upload';
import NoahCoverPicker, { coverReady, type CoverChoice } from './noah-cover-picker';
import EveEngineeringBuilder from './eve-engineering-builder';
import NoahGuideEditor from './noah-guide-editor';
import NoahDraftStoragePanel from './noah-draft-storage';
import type { NoahDraft, NoahDraftContent } from '@/lib/noah-drafts';
import { OWNER_SCOPE_HEADER } from '@/lib/owner-intent';
import { isNoahDepthCoverSource } from '@/lib/noah-cover';
import { NOAH_CODE_LIMIT } from '@/lib/noah-agent-upload';
import { bundleUploadTest, processUpload } from '@/lib/noah-upload-processing-client';
import styles from './noah-agent-catalog.module.css';
const permissionLabels = { read_input: '入力を読む', write_files: 'ファイルを書き込む', network: '外部通信', external_account: '外部アカウントを使う', external_write: '投稿・外部データの変更', financial: '決済・金融操作' };
export { permissionLabels };
/** コードを保存した Agent が動く場所（決め: 2026-11-23、本人「好きにしていいよ」。使い勝手の確かめ 9 章の Q1）。 */
const NOAH_SOURCE_RUNS_ON = 'コードを保存したAgentは、自分のMacのNoahで動きます（Noahの専用環境で動かせるのは、運営が確認したパッケージだけです）。スマホやブラウザだけでは、まだ動かせません。スマホから使うAgentは「MCPサーバーに接続する」か「専用のWeb画面を開く」を選んでください。';

type UploadFormProps = {
  engineeringMode?: 'create' | 'connect';
  onRegistered?: (id: string) => void;
  existingAgent?: EveExistingAgent;
};
function blankManifest(connect: boolean): NoahAgentManifest {
  return { ...noahAgentTemplate, name: '', summary: '', author: '', adapter: connect ? 'mcp_http' : 'source', endpointUrl: null, priceNote: '' };
}
export default function NoahAgentUploadForm({ engineeringMode, onRegistered, existingAgent }: UploadFormProps = {}) {
  const connect = engineeringMode === 'connect';
  const mounted = useRef(true);
  useEffect(() => { mounted.current = true; return () => { mounted.current = false; }; }, []);
  const router = useRouter();
  const { t } = useNoahLocale();
  const [manifest, setManifest] = useState<NoahAgentManifest>({ ...blankManifest(connect), ...existingAgent?.manifest });
  const [source, setSource] = useState<File | null>(existingAgent?.file ?? null), [scope, setScope] = useState('');
  const [id, setId] = useState(''), [rights, setRights] = useState(false), [pending, setPending] = useState(false), [error, setError] = useState('');
  const [cover, setCover] = useState<CoverChoice>({ kind: 'later' });
  const coverValid = coverReady(cover, manifest.name, manifest.summary);
  const coverFile = 'file' in cover && coverValid ? cover.file : undefined;
  const preparedCover = useRef<{ id: string; source: File; result: File } | null>(null);
  const [attempt, setAttempt] = useState(0);
  const [accountChecking, setAccountChecking] = useState(true), [signedOut, setSignedOut] = useState(false);
  const [returnPath, setReturnPath] = useState('/noah/agents/new?launch=1');
  const [storageTick,setStorageTick] = useState(0);
  const [draftMessage, setDraftMessage] = useState(''), [draftError, setDraftError] = useState('');
  const [draftRevision, setDraftRevision] = useState(0), [draftLoading, setDraftLoading] = useState(true);
  const draft = useRef({ id: '', revision: 0, saved: '', busy: false });
  const draftRetry = useRef<{ signature: string; commandId: string } | null>(null);
  const restoreStarted = useRef(false);
  const [restoreFailed, setRestoreFailed] = useState(false), [restoreAttempt, setRestoreAttempt] = useState(0);
  const [sourceDigest, setSourceDigest] = useState<{ file: File; hash: string } | null>(null);
  const [codeMode, setCodeMode] = useState<'file' | 'paste'>(existingAgent?.code !== undefined ? 'paste' : 'file');
  const [codeName, setCodeName] = useState(existingAgent?.codeName ?? 'agent.ts'), [code, setCode] = useState(existingAgent?.code ?? '');
  const [importRevision, setImportRevision] = useState(''), [importMessage, setImportMessage] = useState('');
  const [verifiedRefactor, setVerifiedRefactor] = useState(true), [processorAvailable, setProcessorAvailable] = useState<boolean | null>(null);
  const [testName, setTestName] = useState('agent.test.mjs'), [testCode, setTestCode] = useState(''), [processingMessage, setProcessingMessage] = useState('');
  const processingController = useRef<AbortController | null>(null);
  useEffect(() => {
    const controller = new AbortController();
    // 検証の実行先が無い所（スマホ・公開版）では、固定テストの整理を最初から外す。付けたままだと、テンプレートのまま保存した時に必ず失敗する。
    const settle = (available: boolean) => { if (controller.signal.aborted) return; setProcessorAvailable(available); if (!available) setVerifiedRefactor(false); };
    fetch('/__noah/upload-refactor', { signal: controller.signal, cache: 'no-store' }).then(async r => { const data = r.ok ? await r.json() as { available?: boolean } : null; settle(data?.available === true); }).catch(() => settle(false));
    return () => controller.abort();
  }, []);
  useEffect(() => {
    const controller = new AbortController();
    fetch('/api/noah/agents', { cache: 'no-store', signal: AbortSignal.any([controller.signal, AbortSignal.timeout(15000)]) }).then(async r => {
      if (controller.signal.aborted) return;
      if (r.status === 401) { setScope(''); setSignedOut(true); return; }
      const data = await r.json() as { ownerScope: string; error?: string }; if (!r.ok || !data.ownerScope) throw new Error(data.error || t('アカウントを確認できません。'));
      if (!controller.signal.aborted) { setScope(data.ownerScope); setError(''); }
    }).catch(e => { if (!controller.signal.aborted) { setScope(''); setError(e instanceof Error && e.name === 'TimeoutError' ? t('アカウントの確認が時間切れになりました。再確認してください。') : t('アカウントを確認できません。通信を確認して再試行してください。')); } })
      .finally(() => { if (!controller.signal.aborted) { setReturnPath(noahUploadPath(window.location.search, undefined, engineeringMode)); setAccountChecking(false); } });
    return () => controller.abort();
  }, [attempt, engineeringMode, t]);
  const draftContent = JSON.stringify({ manifest, codeMode, codeName, code: rights ? code : '', rights, validation: { enabled: verifiedRefactor, testName, testCode: rights ? testCode : '' } });
  useEffect(() => {
    if (!source || !rights) return;
    if (source.size > NOAH_SOURCE_LIMIT) return;
    let active = true;
    void source.arrayBuffer().then(b => noahSha256(new Uint8Array(b))).then(hash => { if (active) setSourceDigest({ file: source, hash }); }).catch(() => { if (active) setDraftError(t('ファイルを読み取れません。選び直してください。')); });
    return () => { active = false; };
  }, [source, rights, t]);
  const hashing = Boolean(source && rights && sourceDigest?.file !== source);
  const sourceSignature = source && rights ? JSON.stringify([source.name, sourceDigest?.file === source ? sourceDigest.hash : null]) : '';
  const draftSignature = draftContent + sourceSignature;
  const hasInput = Boolean(manifest.name || manifest.summary || manifest.guideMarkdown || code || source || testCode);
  const saveDraft = useCallback(async () => {
    if (!scope || draftLoading || restoreFailed || hashing || draft.current.busy) return false;
    if (!hasInput || draft.current.saved === draftSignature) return true;
    draft.current.busy = true; setDraftError(''); setDraftMessage(t('下書きを保存中…'));
    try {
      draft.current.id ||= crypto.randomUUID();
      if (draftRetry.current?.signature !== draftSignature) draftRetry.current = { signature: draftSignature, commandId: crypto.randomUUID() };
      const payload = { revision: draft.current.revision, commandId: draftRetry.current.commandId, content: JSON.parse(draftContent), clearSource: !(source && rights) };
      const headers: Record<string,string> = { [OWNER_SCOPE_HEADER]: scope };
      let body: BodyInit = JSON.stringify(payload);
      if (source && rights) { const form = new FormData(); form.set('draft', body); form.set('source', source); body = form; }
      else headers['Content-Type'] = 'application/json';
      const response = await fetch(`/api/noah/drafts/${draft.current.id}`, { method: 'PUT', headers, body });
      const data = await response.json() as { draft: NoahDraft; error?: string };
      if (response.status === 410) draftRetry.current = null;
      if (!response.ok) throw new Error(data.error || t('下書きを保存できません。'));
      if (!mounted.current) return false;
      draft.current.revision = data.draft.revision; draft.current.saved = draftSignature; draftRetry.current = null;
      setStorageTick(n=>n+1); setDraftRevision(data.draft.revision); setDraftMessage(t('下書き保存済み · {time}', { time: new Date(data.draft.updatedAt).toLocaleTimeString('ja-JP') }));
      window.history.replaceState(window.history.state, '', noahUploadPath(window.location.search, draft.current.id, engineeringMode));
      return true;
    } catch (e) { setDraftError(e instanceof Error ? e.message : t('下書きを保存できません。')); setDraftMessage(t('未保存の変更があります')); return false; }
    finally { draft.current.busy = false; }
  }, [scope, draftLoading, restoreFailed, hashing, hasInput, draftSignature, draftContent, source, rights, engineeringMode, t]);
  useEffect(() => {
    if (!scope || restoreStarted.current) return;
    restoreStarted.current = true;
    const controller = new AbortController();
    const restore = async () => {
      try {
        const savedId = new URLSearchParams(window.location.search).get('draft');
        if (!savedId) {
          const params=new URLSearchParams(window.location.search),sourceUrl=params.get('sourceUrl'),revision=params.get('revision');
          if(sourceUrl&&sourceUrl.length<=500&&(!revision||/^[a-f0-9]{40}$/.test(revision))) {
            const url=new URL(sourceUrl);
            if(url.protocol==='https:'&&!url.username&&!url.password&&!url.port&&!url.search&&!url.hash&&['github.com','huggingface.co'].includes(url.hostname)) {
              setManifest(current=>({...current,name:params.get('name')?.slice(0,120)||current.name,sourceUrl,adapter:'source',endpointUrl:null}));setImportRevision(revision||'');setCodeMode('file');setRights(false);setImportMessage(revision?t('公開候補のURLと固定commitを引き継ぎました。利用条件を確認してから取得してください。'):t('AgentのURLを引き継ぎました。利用条件を確認して取得すると、固定commitを記録します。'));
            }
          }
          return;
        }
        const response = await fetch(`/api/noah/drafts/${encodeURIComponent(savedId)}`, { cache: 'no-store', signal: controller.signal });
        const data = await response.json() as { draft: NoahDraft; ownerScope: string; error?: string };
        if (!response.ok) throw new Error(data.error || t('下書きを復元できません。'));
        if (data.ownerScope !== scope) throw new Error(t('アカウントが変わりました。画面を再読込してください。'));
        const saved = data.draft, value = saved.content as NoahDraftContent;
        let file: File | null = null;
        if (saved.source) {
          const res = await fetch(`/api/noah/drafts/${saved.id}/source`, { cache: 'no-store', signal: controller.signal });
          if (!res.ok) throw new Error(t('下書きのファイルを復元できません。再読込してください。'));
          const bytes = await res.arrayBuffer();
          if (bytes.byteLength !== saved.source.bytes || await noahSha256(new Uint8Array(bytes)) !== saved.source.sha256) throw new Error(t('下書きのファイルが保存記録と一致しません。再読込してください。'));
          file = new File([bytes], saved.source.name);
        }
        if (controller.signal.aborted) return;
        setManifest({ ...noahAgentTemplate, ...value.manifest } as NoahAgentManifest); setCodeMode(value.codeMode); setCodeName(value.codeName); setCode(value.code); setRights(value.rights); setSource(file);
        setVerifiedRefactor(value.validation?.enabled ?? true); setTestName(value.validation?.testName ?? 'agent.test.mjs'); setTestCode(value.validation?.testCode ?? '');
        if (file && saved.source) setSourceDigest({ file, hash: saved.source.sha256 });
        draft.current = { id: saved.id, revision: saved.revision, saved: JSON.stringify(value) + (file && value.rights ? JSON.stringify([file.name, saved.source!.sha256]) : ''), busy: false };
        setDraftRevision(saved.revision); setDraftMessage(t('保存した下書きを復元しました。'));
      } catch (e) { if (!controller.signal.aborted) { setRestoreFailed(true); setDraftError(e instanceof Error ? e.message : t('下書きを復元できません。')); } }
      finally { if (!controller.signal.aborted) setDraftLoading(false); }
    };
    void restore(); return () => { controller.abort(); restoreStarted.current = false; };
  }, [scope, restoreAttempt, t]);
  useEffect(() => {
    if (draftError || pending || draftLoading || !hasInput) return;
    const timer = setTimeout(() => { void saveDraft(); }, 1200);
    return () => clearTimeout(timer);
  }, [saveDraft, draftRevision, draftError, pending, draftLoading, hasInput]);
  useEffect(() => {
    if (!hasInput || (!hashing && draft.current.saved === draftSignature)) return;
    const warn = (e: BeforeUnloadEvent) => { if (hashing || draft.current.saved !== draftSignature) e.preventDefault(); };
    window.addEventListener('beforeunload', warn);
    return () => window.removeEventListener('beforeunload', warn);
  }, [hasInput, hashing, draftSignature, draftRevision]);
  async function openRestoredDraft(savedId: string) {
    if (pending || draft.current.busy || draftLoading || hashing) return;
    if ((code || source || testCode) && !rights) { setDraftError(t('保存権利を確認すると、入力中のコードを保存して別の下書きを開けます。')); return; }
    if (await saveDraft()) window.location.assign(noahUploadPath(window.location.search, savedId, engineeringMode));
  }
  async function removeDraft(savedId: string, revision: number) {
    if (draft.current.busy || pending) return;
    draft.current.busy = true;
    try {
      const response = await fetch(`/api/noah/drafts/${savedId}`, { method: 'DELETE', headers: { 'Content-Type': 'application/json', [OWNER_SCOPE_HEADER]: scope }, body: JSON.stringify({ revision: savedId === draft.current.id ? draft.current.revision : revision }) });
      const result = await response.json() as { error?: string }; if (!response.ok) throw new Error(result.error || t('下書きを削除できません。'));
      setStorageTick(n=>n+1);
      if (draft.current.id === savedId) {
        draft.current = { id:'', revision:0, saved:'', busy:true }; draftRetry.current = null;
        setManifest(blankManifest(connect));
        setCode(''); setSource(null); setRights(false); setId(''); setCover({ kind: 'later' }); setDraftRevision(0);
        window.history.replaceState(window.history.state, '', noahUploadPath(window.location.search, '', engineeringMode));
      }
      setDraftError(''); setDraftMessage(t('下書きを削除しました。'));
    } catch (e) { setDraftError(e instanceof Error ? e.message : t('削除できません。')); }
    finally { draft.current.busy = false; }
  }
  function change(patch: Partial<NoahAgentManifest>) { setManifest(m => ({ ...m, ...patch })); setId(''); }
  async function importSource() {
    if (!scope || pending || !rights) return;
    setPending(true); setError(''); setImportMessage(t('公開リポジトリの版とコードを取得中…'));
    try {
      const response = await fetch('/api/noah/import', { method: 'POST', headers: { 'Content-Type': 'application/json', [OWNER_SCOPE_HEADER]: scope }, body: JSON.stringify({ url: manifest.sourceUrl, revision: importRevision || undefined, rightsConfirmed: true }) });
      if (!response.ok) { const data = await response.json() as { error?: string }; throw new Error(data.error || t('コードを取得できません。')); }
      const filename = response.headers.get('content-disposition')?.match(/filename="([^"]+)"/)?.[1] || 'source.zip';
      const file = new File([await response.blob()], filename, { type: 'application/zip' });
      setSource(file); setCodeMode('file'); setId('');
      setImportMessage(t('{files}ファイルを取得しました。版: {commit}。対象外: {omitted}ファイル。下の「自分のNoahに保存」で整理して登録します。', { files: response.headers.get('x-noah-source-files') ?? '0', commit: response.headers.get('x-noah-source-commit')?.slice(0, 12) ?? '—', omitted: response.headers.get('x-noah-source-omitted') ?? '0' }));
    } catch (e) { setError(e instanceof Error ? e.message : t('コードを取得できません。')); setImportMessage(t('取得を完了できませんでした。入力と選択済みファイルは残っています。')); }
    finally { setPending(false); }
  }
  async function importDefinition(file?: File) {
    if (!file) return;
    try {
      if (file.size > NOAH_MANIFEST_LIMIT) throw new Error(t('定義JSONは32KiBまでです。'));
      setManifest(parseNoahAgentManifest(JSON.parse(await file.text()))); setId(''); setRights(false); setError('');
    } catch (e) { setError(e instanceof Error ? e.message : t('定義ファイルを確認してください。')); }
  }
  function template() {
    const url = URL.createObjectURL(new Blob([JSON.stringify(noahAgentTemplate, null, 2)], { type: 'application/json' }));
    const a = document.createElement('a'); a.href = url; a.download = 'noah-agent.json'; a.click(); setTimeout(() => URL.revokeObjectURL(url), 1000);
  }
  async function save(event: SyntheticEvent<HTMLFormElement>) {
    event.preventDefault(); if (pending || !scope || !rights || !coverValid) return;
    setError(''); setPending(true); setProcessingMessage('');
    const controller = new AbortController(); processingController.current = controller;
    try {
      if (existingAgent?.repository && !source && codeMode === 'file') throw new Error(t('貼り付けたリポジトリの「コードを取得する」を押してください。取得した原本を保存して整理します。'));
      if (!await saveDraft() || !draft.current.id || draft.current.revision < 1) throw new Error(t('最新の入力を下書きへ保存してから登録します。保存・再試行を確認してください。'));
      const draftReference = { id: draft.current.id, revision: draft.current.revision };
      const parsed = parseNoahAgentManifest(manifest), uploadId = id || crypto.randomUUID(); setId(uploadId);
      let submittedCover = coverFile;
      if (cover.kind === 'upload' && coverFile) {
        const prior = preparedCover.current;
        if (prior?.id === uploadId && prior.source === coverFile) {
          submittedCover = prior.result;
        } else if (isNoahDepthCoverSource(coverFile)) {
          setProcessingMessage(t('画像から動く表紙を作成中…'));
          let animatedCover = coverFile;
          try {
            const { animateNoahCover } = await import('@/lib/noah-depth-gif');
            animatedCover = await animateNoahCover(coverFile, controller.signal);
          } catch {
            controller.signal.throwIfAborted();
          }
          preparedCover.current = { id: uploadId, source: coverFile, result: animatedCover };
          submittedCover = animatedCover;
        }
      }
      const headers = { [OWNER_SCOPE_HEADER]: scope };
      let body: BodyInit;
      let inputFile = source;
      if (codeMode === 'paste') {
        if (!code.trim()) throw new Error(t('保存するコードを貼り付けてください。'));
        if (new TextEncoder().encode(code).length > NOAH_CODE_LIMIT) throw new Error(t('貼り付けコードは64KiBまでです。'));
        inputFile = new File([code], codeName);
      }
      if (inputFile) {
        if (inputFile.size > NOAH_SOURCE_LIMIT) throw new Error(t('ファイルは10MiBまでです。'));
        inputFile = await bundleUploadTest(inputFile, testName, testCode);
        const form = new FormData(); form.set('id', uploadId); form.set('manifest', JSON.stringify(parsed)); form.set('rightsConfirmed', 'true'); form.set('source', inputFile); form.set('draft', JSON.stringify(draftReference));
        if (verifiedRefactor) {
          if (!processorAvailable) throw new Error(t('固定テストで整理する実行先に接続できません。接続を確認するか、「固定テストで確認して整理する」を外して原本・構文整理だけで保存してください。'));
          const receipt = await processUpload(inputFile, uploadId, scope, setProcessingMessage, controller.signal);
          form.set('processingReceipt', JSON.stringify(receipt));
        }
        if (submittedCover) form.set('cover', submittedCover);
        body = form;
      } else {
        const payload = JSON.stringify({ id: uploadId, manifest: parsed, rightsConfirmed: true, draft: draftReference });
        if (submittedCover) {
          const form = new FormData(); form.set('payload', payload); form.set('cover', submittedCover); body = form;
        } else { body = payload; Object.assign(headers, { 'Content-Type': 'application/json' }); }
      }
      controller.signal.throwIfAborted(); setProcessingMessage(t('Spiderの検査・自動整理・保存中…'));
      const response = await fetch('/api/noah/agents', { method: 'POST', headers, body, signal: controller.signal });
      const data = await response.json() as { agent: { id: string }; error?: string }; if (!response.ok) throw new Error(data.error || t('保存できませんでした。'));
      draft.current.saved = draftSignature;
      if (!mounted.current) return;
      if (data.agent.id !== uploadId) throw new Error(t('登録した版を確認できません。保存結果を確認してください。'));
      if (onRegistered) onRegistered(data.agent.id);
      else router.push(`/noah/agents/${data.agent.id}`);
    } catch (e) { setError(controller.signal.aborted ? t('整理を停止しました。入力は残っています。') : e instanceof Error ? e.message : t('保存先に接続できません。再試行してください。')); if (controller.signal.aborted) setId(''); }
    finally { setPending(false); processingController.current = null; }
  }
  const externalForm = connect && ['mcp_http', 'web', 'a2a'].includes(manifest.adapter) && !source && !code;
  return <div className={engineeringMode ? styles.formPage : `${styles.page} ${styles.formPage}`}>
    {!engineeringMode && <><nav className={styles.nav}><Link href="/noah/explore">{t('← Agent一覧')}</Link></nav>
    <header className={styles.hero}><div><span className={styles.eyebrow}>{t('あなたのAgent')}</span><h1>{t('自分のAgentを追加')}</h1><p>{t('コードを選ぶ、または貼り付ける。対応するコードは整理して保存します。')}<br />{t('元コードも残し、追加したAgentは自分だけの一覧に入ります。')}</p></div></header></>}
      {engineeringMode === 'create' && <EveEngineeringBuilder key={`rules-${scope}`} scope={scope} canApply={Boolean(scope) && !pending && !draftLoading && !restoreFailed} compareAvailable={Boolean(scope) && processorAvailable === true} onUse={build => {
        if (hasInput && !window.confirm(t('入力中のAgent定義とコードを生成した版に置き換えますか？'))) return;
        setManifest(build.manifest); setSource(new File([new Uint8Array(build.bytes)], build.name, { type: 'application/zip' }));
        setCodeMode('file'); setCode(''); setTestCode(''); setCover({ kind: 'later' }); setId(''); setRights(false);
        setImportRevision(''); setImportMessage(''); setProcessingMessage(''); setError('');
      }} />}
    {!scope && <section className={styles.notice} aria-label={t('アカウントの確認')}>
      {accountChecking ? <output>{t('アカウントを確認中…')}</output> : <>
        <p>{signedOut ? t('サインインすると、自分のAgentの登録と下書きの保存ができます。') : t('アカウントの確認後に登録できます。')}</p>
        <a className={styles.primary} href={noahEsimAccessHref(returnPath)}><NoahText text={"eSIMの利用案内"} /></a>
        <button type="button" onClick={() => { setAccountChecking(true); setSignedOut(false); setError(''); setAttempt(n => n + 1); }}>{t('アカウントを再確認')}</button>
      </>}
    </section>}
    {error && <div role="alert" className={styles.error}>{error}</div>}
    <section className={styles.notice} aria-label={t('下書き')}>
      <h2>{t('非公開の下書き')}</h2><p>{t('入力途中でも保存し、後から再開できます。コードとファイルは保存権利の確認後に保管します。')}</p>
      <output aria-live="polite">{!scope ? t('サインイン後に保存した下書きを確認します。') : draftLoading ? t('保存した下書きを確認中…') : draftMessage || t('入力すると自動保存します。')}</output>
      {(draftError || (source && source.size > NOAH_SOURCE_LIMIT)) && <p role="alert" className={styles.error}>{source && source.size > NOAH_SOURCE_LIMIT ? t('ファイルは10MiBまでです。選び直してください。') : draftError}</p>}
      {restoreFailed ? <button type="button" disabled={draftLoading} onClick={() => { setDraftLoading(true); setRestoreFailed(false); setDraftError(''); restoreStarted.current = false; setRestoreAttempt(n => n + 1); }}>{t('保存した下書きを読み直す')}</button> : <button type="button" disabled={!scope || draftLoading || pending || hashing} onClick={() => { void saveDraft(); }}>{t('下書きを保存・再試行')}</button>}
      <a href="/noah/engineering#eve-development">{t('開発中のAgentを開く')}</a>
      {draftRevision > 0 && <button type="button" disabled={pending} onClick={() => {
        void removeDraft(draft.current.id, draft.current.revision);
      }}>{t('この下書きを削除')}</button>}
    </section>
    {scope && <NoahDraftStoragePanel key={scope} scope={scope} refresh={storageTick} disabled={pending || draftLoading || hashing} onRestored={(restoredId)=>{ void openRestoredDraft(restoredId); }} />}
    <form onSubmit={save}><fieldset disabled={!scope || accountChecking || pending || draftLoading || restoreFailed} className={styles.fields}>
      {externalForm ? <label className={styles.check}><input type="checkbox" required checked={rights} onChange={e => setRights(e.target.checked)} />{t('提供元の利用条件を確認し、この接続情報を自分のNoahに保存します。')}</label> : <section className={styles.notice} aria-labelledby="source-heading"><h2 id="source-heading">{t('Agentのコード')}</h2><p>{t('Spiderで検査 → 自動リファクタ → 再検査 · 元コードを保管')}</p>
        <p>{t('専用画面を作らずに始められます。ターミナル用テンプレートには処理コードと固定テストが入っています。')}</p>
        <div className={styles.actions}>{(['node', 'python'] as const).map(language => <button key={language} type="button" onClick={() => {
          const template = noahTerminalTemplate(language); setManifest(template.manifest); setSource(new File([new Uint8Array(template.bytes)], template.name, { type: 'application/zip' })); setCodeMode('file'); setId(''); setRights(false);
        }}>{language === 'node' ? t('Nodeのテンプレートを使う') : t('Pythonのテンプレートを使う')}</button>)}</div>
        <label className={styles.check}><input type="checkbox" required checked={rights} onChange={e => setRights(e.target.checked)} />{t('このAgentの内容・利用条件を確認し、登録するファイルを保存・整理する権利があり、Spiderの検査と自動整理を許可します。')}</label>
        <div className={styles.actions}><button type="button" aria-pressed={codeMode === 'file'} onClick={() => { setCodeMode('file'); setId(''); }}>{t('ファイルを選ぶ')}</button><button type="button" aria-pressed={codeMode === 'paste'} onClick={() => { setCodeMode('paste'); setId(''); }}>{t('コードを貼り付ける')}</button></div>
        {codeMode === 'file' ? <label>{t('コード・配布ファイル（任意・10MiBまで）')}{source && <span>{source.name}（{t('{size}バイト', { size: source.size.toLocaleString() })}）</span>}<input type="file" onChange={e => { setSource(e.target.files?.[0] || null); setId(''); }} /></label> : <div className={styles.fields}>
          <label>{t('コードのファイル名')}<input required maxLength={120} value={codeName} onChange={e => { setCodeName(e.target.value); setId(''); }} placeholder="agent.ts" /></label>
          <label>{t('コード（UTF-8・64KiBまで）')}<textarea required rows={12} spellCheck={false} value={code} onChange={e => { setCode(e.target.value); setId(''); }} placeholder={t('ここにAgentのコードを貼り付けてください')} /></label>
        </div>}
        <details open={existingAgent?.repository || !!importRevision || !!importMessage}><summary>{t('GitHub・Hugging Faceからコードを取得')}</summary><div className={styles.fields}>
          <label>{t('公開リポジトリのURL')}<input type="url" value={manifest.sourceUrl || ''} onChange={e => change({ sourceUrl: e.target.value || null })} placeholder="https://huggingface.co/spaces/作者/Agent" /></label>
          <label>{t('取得するブランチ・commit（任意）')}<input value={importRevision} maxLength={100} onChange={e => setImportRevision(e.target.value)} placeholder={t('未指定なら既定の版')} /></label>
          <button type="button" disabled={!scope || !rights || pending || !manifest.sourceUrl} onClick={() => { void importSource(); }}>{t('コードを取得する')}</button>
          <p>{t('公開コード・設定・ライセンスを32ファイルまで取得します。モデルの重み、非公開・利用条件付きの配布物は含みません。取得記録をZIPに残します。')}</p>
          {importMessage && <output aria-live="polite">{importMessage}</output>}
        </div></details>
        <label className={styles.check}><input type="checkbox" checked={verifiedRefactor} disabled={processorAvailable === false} onChange={e => { setVerifiedRefactor(e.target.checked); setId(''); }} />{t('固定テストで確認して整理する（JS・TS・Python）')}</label>
        <p>{processorAvailable === null ? t('検証する実行先を確認中…') : processorAvailable ? t('このMacの隔離環境で変更前後を検証します。コードを外部モデルへ送りません。') : t('固定テストを実行する接続先がありません。構文整理のみの保存も選べます。')}</p>
        <details><summary>{t('単一ファイル・貼り付けコードに固定テストを添付')}</summary><div className={styles.fields}>
          <label>{t('テストのファイル名')}<input maxLength={120} value={testName} onChange={e => { setTestName(e.target.value); setId(''); }} placeholder={t('agent.test.mjs または test_agent.py')} /></label>
          <label>{t('元コードに対するテスト（32KiBまで）')}<textarea rows={7} value={testCode} spellCheck={false} onChange={e => { setTestCode(e.target.value); setId(''); }} /></label>
          <small>{t('テストは原本と一緒に保存し、整理担当Agentによる書き換えを拒否します。ZIPの場合は .test.mjs または test_名前.py を中に入れてください。')}</small>
        </div></details>
        <small>{t('固定テストがない、依存が未対応、または検証が失敗した場合は原本を保ち、理由を表示します。検証は64ファイル・合計1MiBまで、整理Agentの入力は12KBまでです。構文整理のみの場合はJS/TSの限定ルールを適用し、型・動作は検証しません。秘密情報は含めないでください。')}</small>
      </section>}
      {!externalForm && <div className={styles.import}><label>{t('定義JSONを読み込む')}<input type="file" accept=".json,application/json" onChange={e => { void importDefinition(e.target.files?.[0]); e.target.value = ''; }} /></label><button type="button" onClick={template}>{t('テンプレートをダウンロード')}</button></div>}
      <label>{t('Agentの名前')}<input required maxLength={100} value={manifest.name} onChange={e => change({ name: e.target.value })} placeholder={t('例：毎朝のニュース担当')} /></label>
      <label>{t('何をしてくれるAgent？')}<textarea required rows={4} maxLength={2000} value={manifest.summary} onChange={e => change({ summary: e.target.value })} placeholder={t('できる仕事、必要な入力、受け取れる成果を書いてください。')} /></label>
      <NoahCoverPicker key={scope} name={manifest.name} summary={manifest.summary} value={cover}
        onChange={value => { setCover(value); setId(''); }} />
      <NoahGuideEditor key={`guide-${scope}`} value={manifest.guideMarkdown ?? ''} onChange={value => {
        setManifest(current => {
          const next = { ...current };
          if (value.trim()) next.guideMarkdown = value;
          else delete next.guideMarkdown;
          return next;
        });
        setId('');
      }} />
      {cover.kind !== 'later' && <small>{t('表紙は「自分のNoahに保存」で登録します。下書きから再開するときは、表紙を選び直してください。')}</small>}
      <div className={styles.columns}><label><NoahText text={"作者"} /><input required maxLength={100} value={manifest.author} onChange={e => change({ author: e.target.value })} /></label><label>{t('版')}<input required value={manifest.version} onChange={e => change({ version: e.target.value })} placeholder="1.0.0" /></label></div>
      <label>{t('どう使うAgent？')}<select value={manifest.adapter} onChange={e => { const { runtime: _runtime, ...base } = manifest; setManifest({ ...base, adapter: e.target.value as NoahAgentManifest['adapter'], endpointUrl: e.target.value === 'source' ? null : '' }); setId(''); }}>
        {!externalForm && <option value="source">{t('コードを保存して実行先を準備する')}</option>}<option value="web">{t('専用のWeb画面を開く')}</option><option value="mcp_http">{t('MCPサーバーに接続する')}</option><option value="a2a">{t('A2A対応Agentに接続する')}</option>{manifest.adapter === 'local_app' && <option value="local_app">{t('対応済みローカルアプリ')}</option>}
      </select></label>
      {manifest.adapter === 'source' && <p role="note">{t(NOAH_SOURCE_RUNS_ON)}</p>}
      {manifest.adapter === 'source' && <section className={styles.notice}><h2>{t('自分の操作を妨げない専用環境')}</h2>
        <label><input type="checkbox" checked={Boolean(manifest.runtime)} onChange={e => {
          if (e.target.checked) change({ runtime: { schema: 'noah-terminal/1', language: 'node', entrypoint: 'main.mjs', model: 'none' }, permissions: ['read_input', 'write_files'] });
          else { const { runtime: _runtime, ...base } = manifest; setManifest(base); setId(''); }
        }} />{t('専用環境で接続・実行する')}</label>
        {manifest.runtime && <div className={styles.fields}>
          <label>{t('作業に使うもの')}<select value={manifest.runtime.schema} onChange={e => change({ runtime: { ...manifest.runtime!, schema: e.target.value, ...(e.target.value === 'noah-desktop/1' ? { language: 'python', entrypoint: 'main.py' } : {}) } })}>
            <option value="noah-terminal/1">{t('画面を使わない処理')}</option><option value="noah-desktop/1">{t('専用の仮想画面（Python）')}</option>
          </select></label>
          <label>{t('実行する言語')}<select value={manifest.runtime.language} disabled={manifest.runtime.schema === 'noah-desktop/1'} onChange={e => change({ runtime: { ...manifest.runtime!, language: e.target.value, entrypoint: e.target.value === 'python' ? 'main.py' : 'main.mjs' } })}><option value="node">{t('Node（JavaScript・TypeScript）')}</option><option value="python">Python</option></select></label>
          {manifest.runtime.schema === 'noah-desktop/1' && <p>{t('専用Linux内の画面操作にはagent-desktopを使えます。Pythonからnoah_desktop.snapshotで画面を読み、set_valueで入力します。')}</p>}
          <label>{t('起動するファイル')}<input required value={manifest.runtime.entrypoint} maxLength={160} onChange={e => change({ runtime: { ...manifest.runtime!, entrypoint: e.target.value } })} /></label>
          <label>{t('使うローカルモデル')}<select value={manifest.runtime.model} onChange={e => change({ runtime: { ...manifest.runtime!, model: e.target.value } })}><option value="none">{t('モデルを使わない処理')}</option><option value="qwen3:4b">qwen3:4b</option><option value="qwen2.5:1.5b">qwen2.5:1.5b</option></select></label>
          <p>{t('標準ライブラリと同梱コードに対応します。本人の画面・マウス・キーボード・ブラウザには接続しません。外部通信や追加依存が必要なAgentは、その実行環境の対応が必要です。')}</p>
          {manifest.runtime.schema === 'noah-desktop/1' && <p>{t('Pythonの画面操作は専用のLinux環境内で行います。Tk・xdotool・scrotに対応し、この画面を閉じても処理は続きます。Mac・Windows専用アプリや外部サイトの操作は未対応です。')}</p>}
        </div>}
      </section>}
      {!['local_app','source'].includes(manifest.adapter) && <label>{t(manifest.adapter === 'a2a' ? 'AgentのHTTPS origin' : '接続先URL')}<input required type="url" value={manifest.endpointUrl || ''} onChange={e => change({ endpointUrl: e.target.value })} placeholder={manifest.adapter === 'mcp_http' ? 'https://your-agent.com/mcp' : 'https://your-agent.com'} /><small>{t('APIキーやパスワードは含めないでください。')}</small></label>}
      <p>{t('必要な権限')}</p><div className={styles.checks}>{NOAH_PERMISSIONS.map(p => <label key={p}><input type="checkbox" checked={manifest.permissions.includes(p)} onChange={e => change({ permissions: e.target.checked ? [...manifest.permissions, p] : manifest.permissions.filter(v => v !== p) })} />{t(permissionLabels[p])}</label>)}</div>
      <label>{t('料金・利用条件')}<textarea required rows={2} value={manifest.priceNote} maxLength={500} onChange={e => change({ priceNote: e.target.value })} placeholder={t('例：Agentは無料。モデルAPIの料金は利用者負担。')} /></label>
      <details className={styles.notice}><summary>{t('ソースURL・識別名・ライセンス')}</summary><div className={styles.fields}>
        <label>{t('GitHubなどのソースURL（任意）')}<input type="url" value={manifest.sourceUrl || ''} onChange={e => change({ sourceUrl: e.target.value || null })} /></label>
        <small>{t('取得する場合は上の「GitHub・Hugging Faceからコードを取得」を使います。参照URLの入力だけでは取得しません。')}</small>
        <div className={styles.columns}><label>{t('識別名')}<input required value={manifest.id} onChange={e => change({ id: e.target.value })} /></label><label>{t('ライセンス')}<input required value={manifest.license} onChange={e => change({ license: e.target.value })} /></label></div>
      </div></details>
      <button className={styles.primary} disabled={!scope || !rights || pending || !coverValid || (!externalForm && processorAvailable === null)} type="submit">{pending ? t('原本の確認・コードの整理・保存中…') : existingAgent ? t('整理して掲載内容を確認する') : connect ? t('接続情報を保存して試す') : engineeringMode ? t('保存して動きを試す') : t('自分のNoahに保存')}</button>
    </fieldset></form>
    {processingMessage && <output aria-live="polite">{processingMessage}</output>}
    {pending && processingMessage && <button type="button" onClick={() => processingController.current?.abort()}>{t('整理・保存を中止')}</button>}
  </div>;
}
