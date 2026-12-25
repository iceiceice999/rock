'use client';
import { useEffect, useState } from 'react';
import { ChevronRight, ArrowUpRight } from 'lucide-react';
import { generationField, modelReference, type McpChoice, type ModelConnection, type modelDirectory } from '@/lib/eve-model-source';
import { useNoahLocale } from './noah-locale';
import styles from './noah-engineering-eve.module.css';

export type Directory = { recent?: McpChoice; remember: (choice: McpChoice) => void; owner: string; load: ReturnType<typeof modelDirectory> };
export function McpPicker({ directory, choose }: { directory: Directory; choose: (value: McpChoice) => void }) {
  const { t } = useNoahLocale();
  const { owner, load } = directory;
  const [query, setQuery] = useState('');
  const [connection, setConnection] = useState<ModelConnection>();
  const [attempt, setAttempt] = useState(0);
  const [data, setData] = useState<Awaited<ReturnType<typeof load>>>();
  const [error, setError] = useState(false);
  function show(next?: ModelConnection, retry = false) {
    setError(false); setData(undefined); setConnection(next); setAttempt(retry ? attempt + 1 : 0);
  }
  useEffect(() => {
    let active = true;
    void load(owner, connection, attempt > 0).then(value => {
      if (active) setData(value);
    }).catch(() => { if (active) setError(true); });
    return () => { active = false; };
  }, [connection, owner, load, attempt]);
  const ref = modelReference(query);
  const invalid = (!ref && /[:/@?#]/.test(query)) || /^(sk-|hf_|ghp_|github_pat_|AIza)/i.test(query.trim());
  const search = ref?.id.split('/')[1] ?? query.trim();
  const rows = data?.connections?.filter(c => c.state === 'connected' && c.name.toLowerCase().includes(search.toLowerCase()));
  const tools = data?.tools?.filter(tool => generationField(tool));
  return <section aria-label="MCP" className={styles.modelGroup}>
    <div className={styles.modelProvider}>MCP <small>{t('文章生成ツール')}</small></div>
    {!connection && <>
      <input className={styles.modelSearch} type="search" aria-label={t('接続先を検索')} placeholder={t('名前・Hugging Face / GitHub URL')}
        value={query} maxLength={256} autoComplete="off" onChange={e => setQuery(e.target.value)}
        onKeyDown={e => { if (e.key === 'Enter') e.preventDefault(); }} />
      <div className={styles.modelFilters}>{['Claude', 'Gemini', 'Hugging Face'].map(name =>
        <button type="button" key={name} aria-pressed={name === query} onClick={() => setQuery(query === name ? '' : name)}>{name}</button>)}</div>
      {ref && <small className={styles.modelHint}>{ref.id} · {t('名前で候補を検索します。リポジトリは実行しません。')}</small>}
      {invalid && <small className={styles.modelHint}>{t('モデルページまたはリポジトリのURLを入力してください。')}</small>}
      {!invalid && rows?.map(c => <button key={c.id} type="button" className={styles.modelOption} onClick={() => show(c)}>
        <span>{c.name}<small>{t('接続済み · ツールを確認')}</small></span><ChevronRight size={16} /></button>)}
      {!invalid && rows?.length === 0 && <small className={styles.modelHint}>{t('一致する接続はありません。Noahで接続後、一覧を更新してください。')}</small>}
      {!invalid && <a className={styles.modelConnect} target="_blank" rel="noopener noreferrer"
        href={'/noah?tab=catalog&collectionSource=mcp-registry&collectionQuery=' + encodeURIComponent(search || 'MCP')}>
        {t('NoahでMCPを探す')}<ArrowUpRight size={16} /></a>}
    </>}
    {connection && <>
      <button type="button" className={styles.modelBack} onClick={() => show()}>{t('接続一覧に戻る')}</button>
      <div className={styles.modelProvider}>{connection.name}<small data-eye-lock="destination">{data?.host}</small></div>
      {tools?.map(tool => <button key={tool.sha256} type="button" className={styles.modelOption}
        onClick={() => choose({ owner, connection, host: data!.host!, tool, field: generationField(tool)! })}>
        <span>{tool.name}<small>{tool.summary}</small></span><ChevronRight size={16} /></button>)}
      {tools?.length === 0 && <small className={styles.modelHint}>{t('対応する文章生成ツールがありません。別の接続を選んでください。')}</small>}
    </>}
    {error ? <small role="alert" className={styles.modelHint}>{t('接続を確認できません。ログイン状態を確認してください。')}</small>
      : !data && <output className={styles.modelHint}>{t('確認中…')}</output>}
    {(error || data) && <button type="button" className={styles.modelBack} onClick={() => show(connection, true)}>{t('一覧を更新')}</button>}
  </section>;
}
