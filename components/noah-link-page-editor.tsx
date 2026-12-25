'use client';
/**
 * リンクのページ（/u/<名前>）の編集。設計: docs/services/noah-link-page.md の 4 章の 6 つ。
 * 今のリンクをまとめて貼って移す所は components/noah-link-paste.tsx（W-eve-link-page-7）。
 * 1. 名前（打つのを止めて 400 ミリ秒で空きを確かめる） 2. ひとこと 3. 載せる Agent 4. 順番 5. 住所のコピーとインスタの手順 6. 数。
 * 共有の設定（components/noah-profile-share.tsx）と同じ口・同じ revision を使う。保存のたびに、口が返した新しい状態を親へ渡す。
 */
import { useCallback, useEffect, useId, useState } from 'react';
import { Check, Copy, ExternalLink } from 'lucide-react';
import { OWNER_SCOPE_HEADER } from '@/lib/owner-intent';
import { NOAH_LINK_BIO_LIMIT, NOAH_LINK_PAGE_DEFAULTS, noahLinkTextLength, parseNoahLinkHandle, type NoahLinkPageOrder, type NoahLinkPageSettings } from '@/lib/noah-link-page';
import type { NoahLinkStats } from '@/lib/noah-link-page-view';
import type { NoahLinkAgents } from '@/lib/noah-link-agents';
import type { NoahProfileLink } from '@/lib/noah-profile-links';
import { noahManagementHref, noahOwnerManagementHref } from '@/lib/noah-management-routes';
import NoahLinkPasteBox from './noah-link-paste';
import { useNoahLocale } from './noah-locale';
import styles from './noah-link-page-editor.module.css';

const endpoint = '/api/noah/profile/share';
export type NoahLinkPinnedAgent = { packageKey: string; name: string; available: boolean };
export type NoahLinkShareState = { revision: number; href: string | null; handle?: string; page?: NoahLinkPageSettings; pinnedAgents?: NoahLinkPinnedAgent[] };

type HandleCheck = { input: string; state: 'current' | 'checking' | 'available' | 'taken' | 'invalid' | 'short' | 'long' | 'error'; message?: string };
const CHECK_TEXT: Record<HandleCheck['state'], string> = {
  current: '今の名前です', checking: '確かめています…', available: '使えます', taken: '使われています',
  invalid: '使えない名前です', short: '3字以上です', long: '30字までです', error: '確かめられませんでした。',
};
const PERIODS = [['today', '今日'], ['week', '7日'], ['month', '30日']] as const;

/** その場で分かる名前の確かめ。空・今の名前・形の誤りなら結果を返し、口に聞く必要がある時は undefined。 */
function localHandleCheck(input: string, current: string | undefined): HandleCheck | null | undefined {
  if (!input) return null;
  if (input === current) return { input, state: 'current' };
  const parsed = parseNoahLinkHandle(input);
  if (typeof parsed === 'string') return undefined;
  return { input, state: parsed.error === 'short' ? 'short' : parsed.error === 'long' ? 'long' : 'invalid' };
}

export default function NoahLinkPageEditor({ ownerScope, status, onChange, links = [], saveLinks }: {
  ownerScope: string; status: NoahLinkShareState; onChange: (next: NoahLinkShareState) => void;
  /** 今のリンクと、その保存（プロフィールの画面が持つ保存を、そのまま使う）。 */
  links?: readonly NoahProfileLink[]; saveLinks?: (links: NoahProfileLink[]) => Promise<boolean>;
}) {
  const { t } = useNoahLocale();
  const ids = useId();
  const page = status.page ?? NOAH_LINK_PAGE_DEFAULTS;
  const [handle, setHandle] = useState(status.handle ?? '');
  const [bio, setBio] = useState(page.bio);
  const [order, setOrder] = useState<NoahLinkPageOrder>(page.order);
  const [indexable, setIndexable] = useState(page.indexable);
  const [busy, setBusy] = useState<'' | 'handle' | 'page' | 'pin'>('');
  const [notice, setNotice] = useState('');
  const [error, setError] = useState('');
  const [copy, setCopy] = useState<'' | 'copied' | 'manual'>('');
  const [period, setPeriod] = useState<(typeof PERIODS)[number][0]>('today');
  const [statsAttempt, setStatsAttempt] = useState(0);

  const read = useCallback(async (response: Response) => {
    const data = await response.json() as NoahLinkShareState & { ownerScope?: string; error?: string };
    if (!response.ok) throw Error(data.error || '保存できませんでした。');
    if (data.ownerScope !== ownerScope) throw Error('アカウントが変わりました。読み直してください。');
    return { revision: data.revision, href: data.href, handle: data.handle, page: data.page, pinnedAgents: data.pinnedAgents } satisfies NoahLinkShareState;
  }, [ownerScope]);

  // 名前の空き。形の誤りと今の名前は、その場で分かる。形が合う時だけ、打つのを止めて 400 ミリ秒たってから口に 1 回だけ聞く。
  const typed = handle.trim().toLowerCase();
  const local = localHandleCheck(typed, status.handle);
  const [remote, setRemote] = useState<HandleCheck | null>(null);
  const check: HandleCheck | null = local === undefined ? (remote?.input === typed ? remote : { input: typed, state: 'checking' }) : local;
  useEffect(() => {
    if (local !== undefined) return;
    const controller = new AbortController();
    const timer = window.setTimeout(() => {
      void fetch(`${endpoint}?${new URLSearchParams({ handle: typed })}`, { cache: 'no-store', signal: controller.signal }).then(async response => {
        const data = await response.json() as { available?: boolean; reason?: string; error?: string };
        if (controller.signal.aborted) return;
        if (!response.ok) { setRemote({ input: typed, state: 'error', message: data.error }); return; }
        setRemote({ input: typed, state: data.available ? 'available' : data.reason === 'taken' ? 'taken' : data.reason === 'short' ? 'short' : 'invalid' });
      }).catch(() => { if (!controller.signal.aborted) setRemote({ input: typed, state: 'error' }); });
    }, 400);
    return () => { controller.abort(); window.clearTimeout(timer); };
  }, [typed, local]);

  // 数（今日・7 日・30 日）。名前がある時だけ読む。表がまだ無い時は「準備中」。
  const statsKey = `${status.handle ?? ''}:${statsAttempt}`;
  const [loaded, setLoaded] = useState<{ key: string; state: 'ready' | 'pending' | 'error'; value?: NoahLinkStats } | null>(null);
  const stats = loaded?.key === statsKey ? loaded : { state: 'loading' as const, value: undefined };
  useEffect(() => {
    if (!status.handle) return;
    const controller = new AbortController();
    void fetch(`${endpoint}?stats=1`, { cache: 'no-store', signal: controller.signal }).then(async response => {
      const data = await response.json() as { stats?: NoahLinkStats | null; ownerScope?: string };
      if (controller.signal.aborted) return;
      if (!response.ok || data.ownerScope !== ownerScope) throw Error('stats');
      setLoaded(data.stats ? { key: statsKey, state: 'ready', value: data.stats } : { key: statsKey, state: 'pending' });
    }).catch(() => { if (!controller.signal.aborted) setLoaded({ key: statsKey, state: 'error' }); });
    return () => controller.abort();
  }, [status.handle, ownerScope, statsKey]);

  // 載せる Agent（自分の掲載中の物と、Agent が 0 の時の候補）。読めない時は、何も足さずに進む。
  const pinnedKeys = (status.pinnedAgents ?? []).map(agent => agent.packageKey).join('\n');
  const [agents, setAgents] = useState<NoahLinkAgents | null>(null);
  useEffect(() => {
    if (!status.handle) return;
    const controller = new AbortController();
    void fetch(`${endpoint}?agents=1`, { cache: 'no-store', signal: controller.signal }).then(async response => {
      const data = await response.json() as { agents?: NoahLinkAgents | null; ownerScope?: string };
      if (!controller.signal.aborted) setAgents(response.ok && data.ownerScope === ownerScope ? data.agents ?? null : null);
    }).catch(() => { if (!controller.signal.aborted) setAgents(null); });
    return () => controller.abort();
  }, [status.handle, ownerScope, pinnedKeys]);

  async function send(kind: 'handle' | 'page' | 'pin', body: Record<string, unknown>, done: string) {
    if (busy) return;
    setBusy(kind); setError(''); setNotice('');
    try {
      const response = await fetch(endpoint, {
        method: 'POST', cache: 'no-store', signal: AbortSignal.timeout(20000),
        headers: { 'Content-Type': 'application/json', [OWNER_SCOPE_HEADER]: ownerScope },
        body: JSON.stringify({ ...body, revision: status.revision }),
      });
      const next = await read(response);
      onChange(next);
      setNotice(done);
      return next;
    } catch (reason) {
      setError(reason instanceof Error ? reason.message : '保存できませんでした。');
    } finally { setBusy(''); }
  }

  const address = status.handle ? new URL(`/u/${status.handle}`, window.location.origin).href : '';
  const display = address.replace(/^https?:\/\//, '');
  const bioLength = noahLinkTextLength(bio);
  const pageChanged = bio.trim() !== page.bio || order !== page.order || indexable !== page.indexable;
  const checkText = check ? (check.state === 'error' && check.message ? check.message : CHECK_TEXT[check.state]) : '';

  return <section className={styles.editor} aria-labelledby={`${ids}-title`}>
    <h3 id={`${ids}-title`}>{t('リンクのページ')}</h3>
    <p className={styles.lead}>{t('インスタなどのプロフィールに貼る1本のリンクです。押した人に、あなたのAgentとリンクが並んだページが出ます。')}</p>

    <form className={styles.field} onSubmit={event => {
      event.preventDefault();
      if (check?.state !== 'available') return;
      void send('handle', { action: 'handle', handle: check.input }, '名前を決めました');
    }}>
      <label htmlFor={`${ids}-handle`}>{t('名前')}</label>
      <div className={styles.handleRow}>
        <span className={styles.prefix} dir="ltr" aria-hidden="true">/u/</span>
        <input id={`${ids}-handle`} dir="ltr" value={handle} maxLength={40} autoComplete="off" autoCapitalize="none" spellCheck={false} inputMode="text"
          aria-describedby={`${ids}-handle-rule ${ids}-handle-check`} onChange={event => setHandle(event.target.value)} />
        <button type="submit" className={styles.primary} disabled={check?.state !== 'available' || busy !== ''}>{t(status.handle ? '名前を変える' : 'この名前にする')}</button>
      </div>
      <p id={`${ids}-handle-rule`} className={styles.hint}>{t('3〜30字。英小文字・数字・_ が使えます。最初は英小文字です。')}</p>
      <p id={`${ids}-handle-check`} className={styles.check} data-state={check?.state} aria-live="polite">{checkText && t(checkText)}</p>
      {status.handle && <p className={styles.hint}>{t('名前を変えると、前の名前は30日の間だれも使えず、前の住所は開けなくなります。')}</p>}
    </form>

    {status.handle && <>
      <div className={styles.field}>
        <span className={styles.label}>{t('住所')}</span>
        <div className={styles.addressRow}>
          <a className={styles.address} href={`/u/${status.handle}`} target="_blank" rel="noreferrer" dir="ltr">{display}<ExternalLink size={15} aria-hidden="true" /></a>
          <button type="button" className={styles.secondary} onClick={() => {
            if (!navigator.clipboard?.writeText) { setCopy('manual'); return; }
            void navigator.clipboard.writeText(address).then(() => setCopy('copied')).catch(() => setCopy('manual'));
          }}>{copy === 'copied' ? <Check size={16} aria-hidden="true" /> : <Copy size={16} aria-hidden="true" />}{t(copy === 'copied' ? 'コピーしました' : '住所をコピー')}</button>
        </div>
        {copy === 'manual' && <input className={styles.manual} dir="ltr" readOnly value={address} aria-label={t('住所を選んでコピーしてください')}
          ref={element => { element?.focus(); element?.select(); }} onFocus={event => event.currentTarget.select()} />}
        <details className={styles.steps}>
          <summary>{t('インスタのプロフィールに貼る手順')}</summary>
          <ol>
            <li>{t('Instagramで「プロフィールを編集」を開く')}</li>
            <li>{t('「リンク」を押す')}</li>
            <li>{t('「外部リンクを追加」に、この住所を貼る')}</li>
          </ol>
        </details>
      </div>

      <form className={styles.field} onSubmit={event => {
        event.preventDefault();
        void send('page', { action: 'page', page: { bio: bio.trim(), order, indexable } }, '保存しました');
      }}>
        <label htmlFor={`${ids}-bio`}>{t('ひとこと')}</label>
        <input id={`${ids}-bio`} value={bio} dir="auto" onChange={event => setBio(event.target.value.replace(/[\r\n]+/g, ' '))}
          aria-describedby={`${ids}-bio-count`} aria-invalid={bioLength > NOAH_LINK_BIO_LIMIT || undefined} />
        <p id={`${ids}-bio-count`} className={styles.hint} data-over={bioLength > NOAH_LINK_BIO_LIMIT || undefined}>{bioLength} / {NOAH_LINK_BIO_LIMIT}</p>
        <fieldset className={styles.choices}>
          <legend>{t('順番')}</legend>
          {([['agents-first', 'Agentが先'], ['links-first', 'リンクが先']] as const).map(([value, label]) => <label key={value} className={styles.choice}>
            <input type="radio" name={`${ids}-order`} value={value} checked={order === value} onChange={() => setOrder(value)} />{t(label)}
          </label>)}
        </fieldset>
        <label className={styles.choice}>
          <input type="checkbox" checked={indexable} onChange={event => setIndexable(event.target.checked)} />{t('検索に出す')}
        </label>
        <button type="submit" className={styles.primary} disabled={!pageChanged || bioLength > NOAH_LINK_BIO_LIMIT || busy !== ''}>{t('ページの設定を保存')}</button>
      </form>

      <div className={styles.field}>
        <span className={styles.label}>{t('載せるAgent')}</span>
        <p className={styles.hint}>{t('自分の掲載中のAgentは、初めから載ります。ほかの人のAgentは、Agentの詳細の「自分のページに載せる」から足せます。合わせて12個までです。')}</p>
        {agents?.own.length ? <ul className={styles.pinned} data-link-own-agents>{agents.own.map(agent => <li key={agent.id}>
          <span><span dir="auto">{agent.name}</span>
            {agent.money === 'free' && <small>{t('このAgentは無料です。使われても、お金は入りません。')}</small>}
            {agent.money === 'paid' && <small>{t('自分のAgentが使われた時の受け取りは、今の作者の決まりのままです。')} <a className={styles.inline} href={noahManagementHref('cloud', 'money')}>{t('受け取りの説明を見る')}</a></small>}
          </span>
        </li>)}</ul> : null}
        {status.pinnedAgents?.length ? <ul className={styles.pinned}>{status.pinnedAgents.map(agent => <li key={agent.packageKey}>
          <span dir="auto">{agent.available ? agent.name : t('掲載が止まったAgent')}{!agent.available && <small>{t('ページには出ません')}</small>}</span>
          <button type="button" className={styles.secondary} disabled={busy !== ''} aria-label={`${t('外す')}: ${agent.available ? agent.name : t('掲載が止まったAgent')}`}
            onClick={() => void send('pin', { action: 'pin', packageKey: agent.packageKey, included: false }, '外しました')}>{t('外す')}</button>
        </li>)}</ul> : null}
        {agents && agents.drafts.length + agents.others.length > 0 && <>
          <p className={styles.label}>{t('このAgentを足す')}</p>
          <ul className={styles.pinned} data-link-candidates>
            {agents.drafts.map(agent => <li key={agent.id}>
              <span><span dir="auto">{agent.name}</span><small>{t('自分で作ったAgentです。ストアに載せると、このページにも出ます。')}</small></span>
              <a className={styles.secondary} href={noahOwnerManagementHref('publish')} aria-label={`${t('ストアに載せる')}: ${agent.name}`}>{t('ストアに載せる')}</a>
            </li>)}
            {agents.others.map(agent => <li key={agent.packageKey}>
              <span dir="auto">{agent.name}</span>
              <button type="button" className={styles.secondary} disabled={busy !== ''} aria-label={`${t('足す')}: ${agent.name}`}
                onClick={() => void send('pin', { action: 'pin', packageKey: agent.packageKey, included: true }, '足しました')}>{t('足す')}</button>
            </li>)}
          </ul>
        </>}
      </div>

      {saveLinks && <NoahLinkPasteBox ownerScope={ownerScope} links={links} save={saveLinks} />}

      <div className={styles.field}>
        <span className={styles.label}>{t('数')}</span>
        <fieldset className={styles.periods}>
          <legend className={styles.visuallyHidden}>{t('期間')}</legend>
          {PERIODS.map(([value, label]) => <button key={value} type="button" aria-pressed={period === value} onClick={() => setPeriod(value)}>{t(label)}</button>)}
        </fieldset>
        {stats.state === 'loading' && <p className={styles.hint}>{t('読み込み中…')}</p>}
        {stats.state === 'pending' && <p className={styles.hint}>{t('数は準備中です。ページはそのまま開けます。')}</p>}
        {stats.state === 'error' && <p className={styles.error} role="alert">{t('数を読み込めませんでした。')} <button type="button" className={styles.secondary} onClick={() => setStatsAttempt(n => n + 1)}>{t('読み直す')}</button></p>}
        {stats.state === 'ready' && stats.value && <dl className={styles.stats}>
          <div><dt>{t('開いた数')}</dt><dd>{stats.value[period].views}</dd></div>
          {stats.value[period].items.map(item => {
            const agent = item.key.startsWith('agent:'), used = stats.value?.[period].uses?.[item.key];
            return <div key={item.key}><dt dir="auto">{item.label}</dt><dd className={styles.steps3}>
              {agent && <><span>{t('開いた数')} {stats.value?.[period].views}</span><span className={styles.arrow} aria-hidden="true">→</span></>}
              <span>{t('押した')} {item.count}</span>
              {agent && <><span className={styles.arrow} aria-hidden="true">→</span><span>{t('使われた')} {used ?? t('準備中')}</span></>}
            </dd></div>;
          })}
        </dl>}
        {stats.state === 'ready' && stats.value && <p className={styles.hint}>{t('「使われた」は、このページから来た人の最初の依頼が受け付けられた数です。自分で使った分は入りません。')}</p>}
      </div>
    </>}

    <p className={styles.notice} aria-live="polite">{notice && t(notice)}</p>
    {error && <p className={styles.error} role="alert">{t(error)}</p>}
  </section>;
}

/**
 * Agent の詳細の頁の「自分のページに載せる」（掲載中の Agent だけに出す）。
 * 開いただけでは通信しない。押した時に本人の共有の状態を読み、共有を始めていない人には、先に共有の設定へ案内する。
 */
export function NoahLinkPagePin({ packageKey, settingsHref }: { packageKey: string; settingsHref: string }) {
  const { t } = useNoahLocale();
  const [state, setState] = useState<{ kind: 'idle' | 'busy' | 'added' | 'already' | 'setup' | 'signin' | 'error'; handle?: string; message?: string }>({ kind: 'idle' });
  async function pin() {
    if (state.kind === 'busy') return;
    setState({ kind: 'busy' });
    try {
      const current = await fetch(endpoint, { cache: 'no-store' });
      if (current.status === 401) { setState({ kind: 'signin' }); return; }
      const data = await current.json() as NoahLinkShareState & { ownerScope?: string; error?: string };
      if (!current.ok || !data.ownerScope) throw Error(data.error || '載せられませんでした。');
      if (!data.href) { setState({ kind: 'setup' }); return; }
      if (data.page?.pinned.includes(packageKey)) { setState({ kind: 'already', handle: data.handle }); return; }
      const response = await fetch(endpoint, {
        method: 'POST', cache: 'no-store', signal: AbortSignal.timeout(20000),
        headers: { 'Content-Type': 'application/json', [OWNER_SCOPE_HEADER]: data.ownerScope },
        body: JSON.stringify({ action: 'pin', revision: data.revision, packageKey, included: true }),
      });
      const saved = await response.json() as NoahLinkShareState & { error?: string };
      if (!response.ok) throw Error(saved.error || '載せられませんでした。');
      setState({ kind: 'added', handle: saved.handle });
    } catch (reason) {
      setState({ kind: 'error', message: reason instanceof Error ? reason.message : '載せられませんでした。' });
    }
  }
  const page = state.handle ? `/u/${state.handle}` : null;
  return <div className={styles.pin}>
    <button type="button" className={styles.secondary} onClick={() => void pin()} disabled={state.kind === 'busy' || state.kind === 'added' || state.kind === 'already'}>
      {state.kind === 'added' || state.kind === 'already' ? <Check size={16} aria-hidden="true" /> : null}{t(state.kind === 'added' || state.kind === 'already' ? '自分のページに載せています' : '自分のページに載せる')}
    </button>
    <p className={styles.hint} aria-live="polite">
      {state.kind === 'added' && t('自分のページに載せました。')}
      {state.kind === 'already' && t('もう自分のページに載っています。')}
      {(state.kind === 'added' || state.kind === 'already') && <> <a className={styles.inline} href={page ?? settingsHref}>{t(page ? 'ページを見る' : '名前を決める')}</a></>}
      {state.kind === 'setup' && <>{t('先にプロフィールを共有してください。')} <a className={styles.inline} href={settingsHref}>{t('共有の設定へ')}</a></>}
      {state.kind === 'signin' && t('自分のページに載せるには、サインインしてください。')}
      {state.kind === 'error' && state.message && t(state.message)}
    </p>
  </div>;
}
