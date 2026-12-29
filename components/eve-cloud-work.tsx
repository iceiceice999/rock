'use client';
import { useEffect, useRef, useState } from 'react';
import { Download, Plus, X } from 'lucide-react';
import { parsePreviousCsv, validateRows, type Row } from '@/lib/eve-work-compare';
import type { EveWorkPlan, EveWorkView } from '@/lib/eve-work-types';
import { OWNER_SCOPE_HEADER, OWNER_CHANGED_MESSAGE } from '@/lib/owner-intent';
import { eveChatFromSearch, noahReplaceUrl } from '@/lib/noah-back-navigation';
import NoahRunLine from './noah-run-line';
import { useNoahLocale } from './noah-locale';
import styles from './eve-cloud-work.module.css';

const endpoint = '/api/noah/eve/work';
type Draft = Omit<Row, 'previous'> & { previous: string };
const blank = (url = ''): Draft => ({ company: '', plan: '', previous: '', tax: 'included', url });
const draftOf = (rows: Row[]): Draft[] => rows.map(row => ({ ...row, previous: String(row.previous) }));
const labels = { queued: '受付済み', running: '料金を確認中', partial: '一部完了', completed: '比較が完了', failed: '比較できませんでした', stopping: '停止を確認中', stopped: '停止済み' };
const running = (job: EveWorkView) => ['queued', 'running', 'stopping'].includes(job.state);
const yen = (n: number) => n.toLocaleString('ja-JP') + '円';
const date = (iso: string) => new Date(iso).toLocaleString('ja-JP', { month: 'numeric', day: 'numeric', hour: '2-digit', minute: '2-digit' });

function download(csv: string, filename: string) {
  const url = URL.createObjectURL(new Blob(['\uFEFF', csv.replace(/^\uFEFF/, '')], { type: 'text/csv;charset=utf-8' }));
  const link = document.createElement('a');
  link.href = url;
  link.download = filename;
  link.click();
  setTimeout(() => URL.revokeObjectURL(url), 1000);
}

function WorkResult({ job, busy, stop, repeat, refresh }: {
  job: EveWorkView; busy: boolean; stop: () => void; repeat: (rows: Row[]) => void; refresh: () => void;
}) {
  const { t } = useNoahLocale();
  const live = running(job);
  const verified = job.results.filter(row => row.status === 'verified').length;
  const success = job.state === 'completed' || job.state === 'partial';
  return <>
    <NoahRunLine ask={{ state: live ? 'running' : success ? 'succeeded' : 'failed',
      createdAt: Date.parse(job.createdAt), finishedAt: live ? undefined : Date.parse(job.updatedAt) }}>
      {t(labels[job.state])} · {live ? job.processed : verified} / {job.rows.length} {t(live ? '件を処理' : '件を確認')}
    </NoahRunLine>
    {live && <p>{t('この画面を閉じても作業は続きます。あとで「料金を比較」から結果を開けます。')}</p>}
    {job.error && <p className={styles.error}>{t(job.error)}</p>}
    {job.rows.map((row, i) => {
      const result = job.results.find(item => item.company === row.company && item.plan === row.plan && item.url === row.url);
      return <div className={styles.item} key={i}>
        <strong>{row.company}　{row.plan}</strong>
        <div className={styles.actions}>
          <span>{t(row.tax === 'included' ? '税込' : '税抜')} · {t('前回')} {yen(row.previous)}</span>
          {result?.current != null && result.delta != null
            ? <strong>{t('今回')} {yen(result.current)} （{result.delta > 0 ? '+' : ''}{yen(result.delta)}）</strong>
            : <span>{t(result?.reason || (live ? '確認中' : '未確認'))}</span>}
        </div>
        <details>
          <summary>{t('のぞく')} · {t('出典と読み取った内容')}</summary>
          <a href={row.url} target="_blank" rel="noopener noreferrer">{row.url}</a>
          {result?.observedAt && <time dateTime={result.observedAt}>{date(result.observedAt)}</time>}
          {result?.evidence && <p>{result.evidence}</p>}
        </details>
      </div>;
    })}
    <div className={styles.actions}>
      {live && <button type="button" onClick={stop} disabled={busy || job.state === 'stopping'}>{t('作業を停止')}</button>}
      {live && <button type="button" onClick={refresh} disabled={busy}>{t('進み具合を確認')}</button>}
      {success && job.csv && <button type="button" className={styles.primary} onClick={() => download(job.csv!, 'comparison.csv')}>
        <Download size={16} aria-hidden />{t('CSVを保存')}</button>}
      {!live && <button type="button" onClick={() => repeat(job.rows.map(row => {
        const match = success && job.results.find(r => r.company === row.company && r.plan === row.plan && r.url === row.url);
        return { ...row, previous: match && match.current != null ? match.current : row.previous };
      }))}>{t(success ? '今回の料金で次の比較を準備' : '同じ条件で準備')}</button>}
    </div>
  </>;
}

export default function EveCloudWork({ owner, chatId, initialJobId, open, request, onClose }: {
  owner: string; chatId: string; initialJobId?: string; open: boolean; request: string; onClose: () => void;
}) {
  const { t } = useNoahLocale();
  const panel = useRef<HTMLElement>(null);
  const [draft, setDraft] = useState(() => {
    const urls = request.match(/https:\/\/[^\s、。）」』】]+/giu)?.slice(0, 3);
    return urls?.map(url => blank(url)) ?? [blank()];
  });
  const [jobs, setJobs] = useState<EveWorkView[]>([]);
  const [selected, setSelected] = useState(initialJobId);
  const [plan, setPlan] = useState<EveWorkPlan>();
  const [notice, setNotice] = useState('');
  const [readError, setReadError] = useState('');
  const [busy, setBusy] = useState(false);
  const [refresh, setRefresh] = useState(0);
  const locked = useRef(false);
  const job = jobs.find(item => item.jobId === selected);
  const watch = !!selected && (!job || running(job));
  const pendingId = useRef<string | undefined>(undefined);
  const touched = useRef(false);
  const file = useRef<HTMLInputElement>(null);
  const reload = () => setRefresh(n => n + 1);
  useEffect(() => {
    if (open) panel.current?.focus();
  }, [open]);
  // A reload re-opens this specific receipt. No URLs, prices or conversation
  // text are written to the address or to the shared link.
  useEffect(() => {
    if (!open || eveChatFromSearch(window.location.search) !== chatId) return;
    const { pathname, search, hash } = window.location;
    if (hash && !hash.startsWith('#eve-work')) return;
    const next = selected ? '#eve-work=' + selected : '#eve-work';
    if (hash !== next) noahReplaceUrl(pathname + search + next);
  }, [chatId, open, selected]);
  useEffect(() => {
    if (!open || busy || plan) return;
    const controller = new AbortController();
    let timer: ReturnType<typeof setTimeout>;
    async function load() {
      try {
        const response = await fetch(endpoint + (selected ? '?jobId=' + encodeURIComponent(selected) : ''), {
          cache: 'no-store', signal: AbortSignal.any([controller.signal, AbortSignal.timeout(15000)]),
        });
        const data = await response.json() as { jobs?: EveWorkView[]; ownerScope?: string; error?: string };
        if (controller.signal.aborted || locked.current) return;
        if (!response.ok || data.ownerScope !== owner || !data.jobs) {
          if (response.status === 401 || response.status === 403 || response.ok && data.ownerScope !== owner) {
            setJobs([]); setPlan(undefined); setReadError(data.error || OWNER_CHANGED_MESSAGE);
            return;
          }
          setReadError(response.status === 404 && pendingId.current === selected
            ? '受付を確認できませんでした。少し待ってから「読み直す」を押してください。'
            : data.error || '依頼を確認できませんでした。');
          return;
        }
        const found = data.jobs.find(item => item.jobId === selected);
        if (selected && !found) { setReadError('この依頼の受付をまだ確認できません。'); return; }
        setReadError('');
        if (found) {
          setJobs(old => [found, ...old.filter(item => item.jobId !== selected)]);
          pendingId.current = undefined;
          if (!running(found)) return;
        } else {
          setJobs(data.jobs);
          const active = data.jobs.find(running);
          if (!request && active && !touched.current && refresh === 0) setSelected(active.jobId);
        }
      } catch {
        if (!controller.signal.aborted) setReadError('通信が途切れました。接続を確認してから読み直してください。');
      }
      if (watch && !controller.signal.aborted) timer = setTimeout(load, 3000);
    }
    void load();
    return () => { controller.abort(); clearTimeout(timer); };
  }, [open, owner, selected, busy, refresh, watch, request, plan]);

  function edit(rows: Draft[]) {
    touched.current = true;
    setDraft(rows); setPlan(undefined); setSelected(undefined); setNotice('');
    if (selected) reload();
  }
  async function send(action: 'plan' | 'start' | 'stop') {
    if (locked.current || action === 'start' && (!plan || selected) || action === 'stop' && !job) return;
    locked.current = true;
    setBusy(true); setNotice('');
    try {
      const body = action === 'plan'
        ? { action, rows: validateRows(draft.map(row => ({ ...row, previous: /^\d+$/.test(row.previous) ? Number(row.previous) : NaN }))) }
        : action === 'start'
          ? { action, jobId: pendingId.current ??= crypto.randomUUID(), planId: plan!.planId, planDigest: plan!.planDigest, rows: plan!.rows }
          : { action, jobId: job!.jobId, revision: job!.revision };
      const response = await fetch(endpoint, { method: 'POST', cache: 'no-store', signal: AbortSignal.timeout(20000),
        headers: { 'Content-Type': 'application/json', [OWNER_SCOPE_HEADER]: owner }, body: JSON.stringify(body) });
      const data = await response.json() as { ownerScope?: string; plan?: EveWorkPlan; job?: EveWorkView; error?: string };
      if (!response.ok) {
        if (response.status < 500 && action === 'start') {
          pendingId.current = undefined;
          setPlan(undefined);
        }
        throw Error(data.error || '作業の状態を確認してください。');
      }
      if (data.ownerScope && data.ownerScope !== owner) throw Error(OWNER_CHANGED_MESSAGE);
      if (action === 'plan' && data.plan) { setPlan(data.plan); return; }
      const next = data.job;
      if (!next || next.jobId !== body.jobId) throw Error('受付を確認できませんでした。');
      pendingId.current = undefined;
      setPlan(undefined); setSelected(next.jobId);
      setJobs(old => [next, ...old.filter(item => item.jobId !== next.jobId)]);
    } catch (err) {
      if (action === 'start' && pendingId.current) {
        setSelected(pendingId.current); setPlan(undefined);
      } else {
        setNotice(err instanceof Error && err.name === 'Error' ? err.message : '通信が途切れました。接続を確認してください。');
      }
    } finally { locked.current = false; setBusy(false); }
  }
  async function importCsv(input: File) {
    setNotice('');
    setBusy(true);
    try {
      if (input.size > 32768) throw Error('32 KB以下のCSVを選んでください。');
      edit(draftOf(parsePreviousCsv(await input.text())));
    } catch (err) {
      setNotice(err instanceof Error ? err.message : 'CSVを読み込めませんでした。');
    } finally { setBusy(false); }
  }
  function change(i: number, values: Partial<Draft>) {
    touched.current = true;
    setDraft(old => old.map((row, index) => index === i ? { ...row, ...values } : row));
  }

  return <section id="eve-work" className={styles.work} tabIndex={-1} hidden={!open} ref={panel} aria-labelledby="eve-work-title">
    <header className={styles.actions}>
      <h2 id="eve-work-title">{t('月額料金を比較')}</h2>
      <button type="button" onClick={onClose} aria-label={t('比較を閉じる')}><X size={18} aria-hidden /></button>
    </header>
    {readError && <div className={styles.actions}><span role="alert" className={styles.error}>{t(readError)}</span>
      <button type="button" disabled={busy} onClick={reload}>{t('読み直す')}</button></div>}
    {selected ? <>
      {job ? <WorkResult job={job} busy={busy} refresh={reload} stop={() => void send('stop')}
        repeat={rows => edit(draftOf(rows))} /> : !readError && <output>{t('依頼の受付を確認しています。')}</output>}
      <button type="button" disabled={busy} onClick={() => {
        pendingId.current = undefined;
        edit([blank()]);
      }}>{t('比較の入力に戻る')}</button>
    </> : plan ? <>
      <p>{t('Eveが次の公開ページを読み、前回との差をCSVにまとめます。各サイトに前回の料金は送りません。')}</p>
      {plan.rows.map((row, i) => <div key={i} className={styles.item}>
        <strong>{row.company}　{row.plan}</strong>
        <span>{yen(row.previous)} · {t(row.tax === 'included' ? '税込' : '税抜')}</span>
        <a href={row.url} target="_blank" rel="noopener noreferrer">{row.url}</a>
      </div>)}
      <p>{t('追加料金なし')} · {t('今日の残り')} {plan.remaining} {t('回')} · {t('見積もり期限')} {date(plan.expiresAt)}</p>
      <div className={styles.actions}>
        <button type="button" className={styles.primary} disabled={busy || plan.remaining < 1} onClick={() => void send('start')}>{t('作業を頼む')}</button>
        <button type="button" disabled={busy} onClick={() => edit(draftOf(plan.rows))}>{t('編集に戻る')}</button>
      </div>
    </> : <form onSubmit={e => { e.preventDefault(); void send('plan'); }}>
      <p>{t('公式ページの月額と前回の料金を比べます。日本円の月払いを3件まで、1日3回まで試せます。')}</p>
      <div className={styles.actions}>
        <input hidden ref={file} type="file" accept=".csv,text/csv" aria-label={t('前回の比較表')} onChange={e => {
          const selectedFile = e.currentTarget.files?.[0];
          e.currentTarget.value = '';
          if (selectedFile) void importCsv(selectedFile);
        }} />
        <button type="button" disabled={busy} onClick={() => file.current?.click()}>{t('前回のCSVを読み込む')}</button>
        <button type="button" onClick={() => download('company,plan,url,previous,tax\r\n', 'previous.csv')}>{t('ひな形を保存')}</button>
      </div>
      <details>
        <summary>{t('CSVの書き方')}</summary>
        <p>{t('UTF-8で32 KBまで。会社名、プラン名、公式URL、前回の月額、税込か税抜かをこの順に入れます。')}</p>
        <code>company,plan,url,previous,tax<br />A社,基本,https://example.com/price,980,税込</code>
      </details>
      {draft.map((row, i) => <fieldset className={styles.fields} key={i} disabled={busy}>
        <legend>{t('比較対象')} {i + 1}</legend>
        <label>{t('会社名')}<input required maxLength={80} value={row.company} onChange={e => change(i, { company: e.target.value })} /></label>
        <label>{t('プラン名')}<input required maxLength={80} value={row.plan} onChange={e => change(i, { plan: e.target.value })} /></label>
        <label className={styles.wide}>{t('公式の料金ページ')}<input type="url" required maxLength={500} placeholder="https://" value={row.url} onChange={e => change(i, { url: e.target.value })} /></label>
        <label>{t('前回の月額（円）')}<input required inputMode="numeric" pattern="[0-9]+" maxLength={16} value={row.previous}
          onChange={e => change(i, { previous: e.target.value.normalize('NFKC') })} /></label>
        <label>{t('税の扱い')}<select value={row.tax} onChange={e => change(i, { tax: e.target.value === 'excluded' ? 'excluded' : 'included' })}>
          <option value="included">{t('税込')}</option><option value="excluded">{t('税抜')}</option>
        </select></label>
        {draft.length > 1 && <button type="button" className={styles.wide} onClick={() => edit(draft.filter((_, index) => i !== index))}>{t('この行を削除')}</button>}
      </fieldset>)}
      <p>{t('見積もりには上の入力項目だけを使います。会話やCSVの原本は送りません。')}</p>
      <div className={styles.actions}>
        {draft.length < 3 && <button type="button" disabled={busy} onClick={() => edit([...draft, blank()])}><Plus size={16} aria-hidden />{t('1件追加')}</button>}
        <button type="submit" disabled={busy} className={styles.primary}>{t('見積もりを確認')}</button>
      </div>
    </form>}
    {busy && <output>{t('確認しています…')}</output>}
    {notice && <p role="alert" className={styles.error}>{t(notice)}</p>}
    {!plan && !selected && jobs.length > 0 && <div className={styles.history}>
      <strong>{t('最近の比較')}</strong>
      {jobs.map(item => <button key={item.jobId} type="button" disabled={busy} onClick={() => {
        setNotice(''); setSelected(item.jobId);
      }}>
        <span>{item.rows.map(row => row.company).join('・')}</span>
        <span>{t(labels[item.state])} · {date(item.createdAt)}</span>
      </button>)}
    </div>}
  </section>;
}
