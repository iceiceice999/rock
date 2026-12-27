'use client';
import { NoahText } from '@/components/noah-locale';

/**
 * 運営の画面「定期便の台帳」（審査者だけ。task 124。仕様: docs/noah/spec-124-teikibin-ledger.md の 9.2 章）。日本語だけ。
 * 上から: 約束してよい額 → 月を選ぶ → 入金と費用（締めた月は訂正）→ 寄与 → 受け取る人 → 締め（下書き → 締める）→ 払い出しと定期便。
 * お金は送らない。振込は台帳の外で行い、ここには結果（振込の番号）だけを書く。確かめる値（口座番号など）は、送った後に画面から消す。
 * 一覧（入金と費用・寄与・受け取る人・人ごとの結果）は 1 頁ずつ読み、「続きを読む」で最後まで出す。人ごとの結果には、その月の全部の件数と総額を出す。
 */
import { useEffect, useRef, useState } from 'react';
import { OWNER_SCOPE_HEADER } from '@/lib/owner-intent';
import NoahTeikibinSend from './noah-teikibin-send';
import styles from './noah-teikibin-operator.module.css';

type MonthSummary = {
  month: string;
  state: 'closing' | 'closed';
  form: 'cash' | 'goods';
  people: number;
  netCashMinor: number;
  poolMinor: number;
  carryInMinor?: number;
  carryOutMinor?: number;
  companyMinor: number;
  shortfallMinor: number;
  planPriceMinor: number | null;
  pendingPayouts: number;
  pendingCashMinor: number;
  pendingGoods: number;
};
type Overview = {
  currentMonth: string;
  open: boolean;
  keyReady: boolean;
  missingTables?: string[];
  warnings: string[];
  months: MonthSummary[];
  people: { total: number; verified: number; revoked: number };
  coverage: { sustainablePerPersonMinor: number; requiredMonthlyPoolMinor: number; monthlyGapMinor: number; promiseAllowed: boolean } | null;
  ownerScope: string | null;
};
type Correction = { originalId: string; originalMonth: string | null; originalReference: string | null; reason: string | null; approvedBy: string | null };
type CorrectedBy = { entryId: string; month: string; kind: string; amountMinor: number; reason: string; voided: boolean };
type Entry = {
  id: string;
  kind: string;
  amountMinor: number;
  source: string;
  origin?: string | null;
  reference: string;
  note: string;
  voided: boolean;
  voidReason: string | null;
  correction?: Correction | null;
  correctedBy?: CorrectedBy[];
};
type Contribution = { id: string; code: string | null; kind: string; units: number; rateMinor: number; feeMinor: number; reference: string; voided: boolean };
type MonthDetail = {
  month: string;
  entries: Entry[];
  contributions: Contribution[];
  sums: Record<string, number>;
  close: MonthSummary | null;
  counts?: { entries: number; contributions: number };
  next?: { entries: string | null; contributions: string | null };
};
type Preview = {
  digest: string;
  problems: string[];
  people: number;
  lines: number;
  deductionsMinor: number;
  staleConsents?: number;
  settlement: { netCashMinor: number; feesMinor: number; reserveMinor: number; surplusMinor: number; dividendPoolMinor: number; carryInMinor?: number; carryOutMinor?: number; companyMinor: number; companyShortfallMinor: number };
  sample: { code: string | null; feeMinor: number; dividendMinor: number; deductionMinor: number; cashMinor: number; goodsMinor: number }[];
};
type Line = { code: string; feeMinor: number; dividendMinor: number; deductionMinor: number; cashMinor: number; goodsMinor: number; payoutState: string; payoutRef: string | null; goodsState: string; goodsRef: string | null };
/** その月の全部の行の件数と総額（頁に関係なく、台帳の締めの結果と照らし合わせる）。 */
type Totals = {
  lines: number;
  feeMinor: number;
  dividendMinor: number;
  deductionMinor: number;
  cashMinor: number;
  goodsMinor: number;
  payouts: Record<'pending' | 'held' | 'paid', { count: number; cashMinor: number }>;
  goods: { pending: number; assigned: number };
};
type Payouts = { lines: Line[]; next?: string | null; totals?: Totals };
type PlanConsent = { priceMinor: number | null; fromMonth: string | null; termsVersion: string | null; consentedAt: number | null };
type PersonRow = { code: string; verified: boolean; method: string | null; revoked: boolean; revokeReason: string | null; planOptIn: boolean; planConsent?: PlanConsent | null };

const KIND_LABELS: Record<string, string> = { income: '入金', refund: '返金', platform_fee: '手数料', direct_cost: '実費', creator_share: '作った人の分' };
const SOURCE_LABELS: Record<string, string> = { coconala: 'ココナラ', noah: 'Noah', cloud: 'クラウド', ai: 'AI', bank: '銀行', other: 'その他' };
/** 入金の元（lib/noah-teikibin.ts の TEIKIBIN_ORIGINS）。入金の記録には必ず選ぶ。 */
const ORIGIN_LABELS: Record<string, string> = { product_price: '完成した製品の代金', esim_fee: 'eSIM の利用料', title_sale_fee: '丸ごとの売り買いの手数料' };
/** 入金の記録にだけ、入金の元と、会社の売上である事の確かめを添える。 */
const originField = (form: HTMLFormElement) => (field(form, 'kind') === 'income' ? { origin: field(form, 'origin'), companyRevenue: field(form, 'companyRevenue') === 'on' } : {});
const CONTRIBUTION_LABELS: Record<string, string> = { compute: '計算資源', judgment: '人の確認', referral: '紹介' };
const STATE_LABELS: Record<string, string> = { none: '—', pending: '待ち', held: '保留', paid: '振込済み', assigned: '割当済み' };
const yen = (value: number) => `${value.toLocaleString('ja-JP')} 円`;
const previousMonth = (month: string) => {
  const year = Number(month.slice(0, 4)), number = Number(month.slice(5, 7));
  return number === 1 ? `${year - 1}-12` : `${year}-${String(number - 1).padStart(2, '0')}`;
};
const nextMonth = (month: string) => {
  const year = Number(month.slice(0, 4)), number = Number(month.slice(5, 7));
  return number === 12 ? `${year + 1}-01` : `${year}-${String(number + 1).padStart(2, '0')}`;
};
/** 有料の同意の短い説明（「3,000 円（2026-11 から・文面 2026-12-04）」）。 */
const consentText = (consent: PlanConsent | null | undefined) =>
  consent
    ? `${consent.priceMinor === null ? '値段が決まる前の同意' : yen(consent.priceMinor)}（${consent.fromMonth ?? '—'} から・文面 ${consent.termsVersion ?? '—'}）`
    : '—';
const field = (form: HTMLFormElement, name: string) => {
  const value = new FormData(form).get(name);
  return typeof value === 'string' ? value.trim() : '';
};
const whole = (text: string) => (/^\d+$/u.test(text) ? Number(text) : Number.NaN);

type PayoutsState = Payouts & { month: string };
type PeopleList = { people: PersonRow[]; next: string | null };
/** 受け取る人の一覧の 1 頁（入口の返事）。 */
type PeoplePage = { people: PersonRow[]; next?: string | null };
/** 読んだ頁の数（一覧ごと）。 */
type PageCounts = { entries: number; contributions: number; payouts: number; people: number };
const FIRST_PAGES: PageCounts = { entries: 1, contributions: 1, payouts: 1, people: 1 };

export default function NoahTeikibinOperator() {
  const [overview, setOverview] = useState<Overview | null>(null);
  const [denied, setDenied] = useState(false);
  const [month, setMonth] = useState('');
  const [detail, setDetail] = useState<MonthDetail | null>(null);
  const [payouts, setPayouts] = useState<PayoutsState>({ month: '', lines: [] });
  const [people, setPeople] = useState<PeopleList>({ people: [], next: null });
  const [preview, setPreview] = useState<{ result: Preview; params: { form: string; reserveBps: number; dividendBps: number; planPrice: number | null } } | null>(null);
  const [correcting, setCorrecting] = useState<Entry | null>(null);
  const [target, setTarget] = useState('150000');
  const [notice, setNotice] = useState('');
  const [busy, setBusy] = useState(false);
  /** 操作を送った回数。送る人の表（NoahTeikibinSend）は、増えるたびに読み直す。 */
  const [revision, setRevision] = useState(0);
  /** 寄港日の中か（送る人の表が読んだ、入口の答え）。まだ読めていない間は、外と決めない。 */
  const [portDayOpen, setPortDayOpen] = useState(true);
  /** 読んだ頁の数。操作の後に読み直す時は、同じ数まで読む（「続きを読む」で出した行が消えないように）。月を変えたら 1 に戻す。 */
  const pages = useRef<PageCounts>({ ...FIRST_PAGES });
  /** 直しの形（「直す」を押した時に、最初の欄へ移るため）。 */
  const correctionForm = useRef<HTMLFormElement>(null);

  /** 読む（審査者でなければ denied、失敗は notice）。状態は、呼んだ側が await の後に置く。 */
  async function get<T>(query: string): Promise<T | null> {
    const response = await fetch(`/api/noah/teikibin${query}`, { cache: 'no-store' });
    if (response.status === 404) {
      setDenied(true);
      return null;
    }
    const body = (await response.json()) as T & { error?: string };
    if (!response.ok) {
      setNotice(body.error ?? '読み込めませんでした。');
      return null;
    }
    return body;
  }

  /** 月の記録（入金と費用・寄与）を、読んだ頁の数まで読む。 */
  async function readDetail(value: string): Promise<MonthDetail | null> {
    const first = await get<MonthDetail>(`?month=${value}`);
    if (!first) return null;
    let { entries, contributions } = first;
    let entriesNext = first.next?.entries ?? null;
    let contributionsNext = first.next?.contributions ?? null;
    for (let page = 1; page < pages.current.entries && entriesNext; page++) {
      const more = await get<{ entries: Entry[]; next: string | null }>(`?entries=${value}&after=${encodeURIComponent(entriesNext)}`);
      if (!more) break;
      entries = [...entries, ...more.entries];
      entriesNext = more.next;
    }
    for (let page = 1; page < pages.current.contributions && contributionsNext; page++) {
      const more = await get<{ contributions: Contribution[]; next: string | null }>(`?contributions=${value}&after=${encodeURIComponent(contributionsNext)}`);
      if (!more) break;
      contributions = [...contributions, ...more.contributions];
      contributionsNext = more.next;
    }
    return { ...first, entries, contributions, next: { entries: entriesNext, contributions: contributionsNext } };
  }
  /** 人ごとの結果を、読んだ頁の数まで読む。totals は、その月の全部の行の件数と総額。 */
  async function readPayouts(value: string): Promise<PayoutsState> {
    let lines: Line[] = [];
    let next: string | null = null;
    let totals: Totals | undefined;
    for (let page = 0; page < pages.current.payouts && (page === 0 || next); page++) {
      const read: Payouts | null = await get<Payouts>(`?payouts=${value}${next ? `&after=${encodeURIComponent(next)}` : ''}`);
      if (!read) break;
      lines = [...lines, ...read.lines];
      next = read.next ?? null;
      totals = read.totals ?? totals;
    }
    return { month: value, lines, next, totals };
  }
  /** 受け取る人を、読んだ頁の数まで読む。 */
  async function readPeople(): Promise<PeopleList> {
    let list: PersonRow[] = [];
    let next: string | null = null;
    for (let page = 0; page < pages.current.people && (page === 0 || next); page++) {
      const read: PeoplePage | null = await get<PeoplePage>(`?people=1${next ? `&after=${encodeURIComponent(next)}` : ''}`);
      if (!read) break;
      list = [...list, ...read.people];
      next = read.next ?? null;
    }
    return { people: list, next };
  }
  async function readMonth(value: string) {
    const [nextDetail, nextPayouts, nextPeople] = await Promise.all([readDetail(value), readPayouts(value), readPeople()]);
    return { nextDetail, nextPayouts, nextPeople };
  }

  async function refresh(goal: string, value: string) {
    const next = await get<Overview>(`?state=1&target=${encodeURIComponent(/^\d+$/u.test(goal) ? goal : '0')}`);
    if (next) setOverview(next);
    if (!value) return;
    const { nextDetail, nextPayouts, nextPeople } = await readMonth(value);
    if (nextDetail) setDetail(nextDetail);
    setPayouts(nextPayouts);
    setPeople(nextPeople);
  }

  useEffect(() => {
    let stopped = false;
    const read = async () => {
      const response = await fetch('/api/noah/teikibin?state=1&target=150000', { cache: 'no-store' });
      const body = (await response.json()) as Overview & { error?: string };
      if (stopped) return;
      if (response.status === 404) setDenied(true);
      else if (!response.ok) setNotice(body.error ?? '読み込めませんでした。');
      else {
        setOverview(body);
        setMonth((current) => current || previousMonth(body.currentMonth));
      }
    };
    void read();
    return () => {
      stopped = true;
    };
  }, []);

  useEffect(() => {
    if (!month) return;
    let stopped = false;
    pages.current = { ...FIRST_PAGES };
    const read = async () => {
      const { nextDetail, nextPayouts, nextPeople } = await readMonth(month);
      if (stopped) return;
      setDetail(nextDetail);
      setPayouts(nextPayouts);
      setPeople(nextPeople);
      setPreview(null);
      setCorrecting(null);
    };
    void read();
    return () => {
      stopped = true;
    };
    // readMonth は、この画面の関数（月だけで読み直す）。
  }, [month]);

  // 「直す」を押したら、直しの形の最初の欄へ移る。スマホ幅では表を横に動かして「直す」を押すので、
  // 箱（表と形を入れた section）の横の位置を始めに戻し、形が見えるようにする。
  useEffect(() => {
    const form = correctionForm.current;
    if (!correcting || !form) return;
    form.closest('section')?.scrollTo({ left: 0 });
    form.querySelector('input')?.focus();
  }, [correcting]);

  /** 一覧の続きの頁を読む（busy の間は押せない）。 */
  async function more(load: () => Promise<boolean>) {
    setBusy(true);
    setNotice('');
    try {
      await load();
    } catch {
      setNotice('通信できませんでした。もう一度試してください。');
    } finally {
      setBusy(false);
    }
  }
  const moreEntries = () =>
    more(async () => {
      const value = month, after = detail?.next?.entries;
      if (!after) return false;
      const page = await get<{ entries: Entry[]; next: string | null }>(`?entries=${value}&after=${encodeURIComponent(after)}`);
      if (!page) return false;
      pages.current.entries += 1;
      setDetail((current) =>
        current && current.month === value
          ? { ...current, entries: [...current.entries, ...page.entries], next: { entries: page.next, contributions: current.next?.contributions ?? null } }
          : current,
      );
      return true;
    });
  const moreContributions = () =>
    more(async () => {
      const value = month, after = detail?.next?.contributions;
      if (!after) return false;
      const page = await get<{ contributions: Contribution[]; next: string | null }>(`?contributions=${value}&after=${encodeURIComponent(after)}`);
      if (!page) return false;
      pages.current.contributions += 1;
      setDetail((current) =>
        current && current.month === value
          ? { ...current, contributions: [...current.contributions, ...page.contributions], next: { entries: current.next?.entries ?? null, contributions: page.next } }
          : current,
      );
      return true;
    });
  const morePayouts = () =>
    more(async () => {
      const value = month, after = payouts.next;
      if (!after) return false;
      const page = await get<Payouts>(`?payouts=${value}&after=${encodeURIComponent(after)}`);
      if (!page) return false;
      pages.current.payouts += 1;
      setPayouts((current) =>
        current.month === value ? { month: value, lines: [...current.lines, ...page.lines], next: page.next ?? null, totals: page.totals ?? current.totals } : current,
      );
      return true;
    });
  const morePeople = () =>
    more(async () => {
      const after = people.next;
      if (!after) return false;
      const page = await get<PeoplePage>(`?people=1&after=${encodeURIComponent(after)}`);
      if (!page) return false;
      pages.current.people += 1;
      setPeople((current) => ({ people: [...current.people, ...page.people], next: page.next ?? null }));
      return true;
    });

  async function post(body: Record<string, unknown>, done?: () => void) {
    const scope = overview?.ownerScope;
    if (!scope) return;
    setBusy(true);
    setNotice('');
    try {
      const response = await fetch('/api/noah/teikibin', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json', [OWNER_SCOPE_HEADER]: scope },
        body: JSON.stringify(body),
      });
      const answer = (await response.json()) as { error?: string; changed?: boolean; message?: string };
      if (!response.ok) {
        setNotice(answer.error ?? '操作できませんでした。');
        return;
      }
      done?.();
      // changed: false は、戻してある印の送り直し（何も書いていない）。「保存しました」と出さない。
      // message は、入口が書いた結果（送る予定を置けなかった人の理由など）。
      setNotice(answer.message ? answer.message : answer.changed === false ? 'この番号の印は、もう戻してあります。変わりませんでした。' : '保存しました。');
      setPreview(null);
      await refresh(target, month);
    } catch {
      setNotice('通信できませんでした。もう一度試してください。');
    } finally {
      setRevision((current) => current + 1);
      setBusy(false);
    }
  }

  /** 振込待ちの一覧（CSV）を受け取る。月は形を確かめてから送り、画面の値をリンクに入れない。 */
  async function downloadPayouts() {
    if (!/^\d{4}-(0[1-9]|1[0-2])$/u.test(month)) return;
    setBusy(true);
    setNotice('');
    try {
      const response = await fetch(`/api/noah/teikibin?export=${encodeURIComponent(month)}`, { cache: 'no-store' });
      if (!response.ok) {
        const refused = (await response.json().catch(() => null)) as { error?: string } | null;
        setNotice(refused?.error ?? '一覧を受け取れませんでした。');
        return;
      }
      const url = URL.createObjectURL(await response.blob());
      const anchor = document.createElement('a');
      anchor.href = url;
      anchor.download = `teikibin-${month}.csv`;
      anchor.click();
      URL.revokeObjectURL(url);
    } catch {
      setNotice('通信できませんでした。もう一度試してください。');
    } finally {
      setBusy(false);
    }
  }

  function submitEntry(form: HTMLFormElement) {
    void post(
      { action: 'entry', month, kind: field(form, 'kind'), amount: whole(field(form, 'amount')), source: field(form, 'source'), ...originField(form), reference: field(form, 'reference'), note: field(form, 'note') },
      () => form.reset(),
    );
  }
  /** 締めた月の記録を直す。直しの行は、元の月より後の開いている月（反映する月）に入り、その月の締めで反映される。承認した人は、この操作をした審査者。 */
  function submitCorrection(form: HTMLFormElement) {
    if (!correcting) return;
    void post(
      {
        action: 'correction',
        originalId: correcting.id,
        month: field(form, 'month'),
        kind: field(form, 'kind'),
        amount: whole(field(form, 'amount')),
        source: field(form, 'source'),
        ...originField(form),
        reference: field(form, 'reference'),
        note: field(form, 'note'),
        reason: field(form, 'reason'),
      },
      () => {
        form.reset();
        setCorrecting(null);
      },
    );
  }
  function submitContribution(form: HTMLFormElement) {
    void post(
      { action: 'contribution', month, code: field(form, 'code'), kind: field(form, 'kind'), units: whole(field(form, 'units')), rate: whole(field(form, 'rate')), reference: field(form, 'reference') },
      () => form.reset(),
    );
  }
  function submitVerify(form: HTMLFormElement) {
    // 確かめる値は、送った後すぐに画面から消す（台帳には HMAC だけが残る）。
    void post({ action: 'verify', code: field(form, 'code'), method: field(form, 'method'), identity: field(form, 'identity') }, () => form.reset());
  }
  function submitRevoke(form: HTMLFormElement) {
    void post({ action: 'revoke', code: field(form, 'code'), reason: field(form, 'reason') }, () => form.reset());
  }
  async function submitPreview(form: HTMLFormElement) {
    const params = {
      form: field(form, 'form'),
      reserveBps: whole(field(form, 'reserve')),
      dividendBps: whole(field(form, 'dividend')),
      planPrice: field(form, 'price') === '' ? null : whole(field(form, 'price')),
    };
    const query = new URLSearchParams({ preview: month, form: params.form, reserve: field(form, 'reserve'), dividend: field(form, 'dividend') });
    if (params.planPrice !== null) query.set('price', field(form, 'price'));
    setNotice('');
    const result = await get<Preview>(`?${query}`);
    if (result) setPreview({ result, params });
  }
  function closeMonth() {
    if (!preview) return;
    void post({ action: 'close', month, ...preview.params, digest: preview.result.digest });
  }
  function submitLine(form: HTMLFormElement, submitter: HTMLElement | null, code: string) {
    const action = submitter?.getAttribute('value') ?? '';
    if (action === 'paid') void post({ action, month, code, payoutRef: field(form, 'ref') });
    else if (action === 'goods') void post({ action, month, code, assignmentRef: field(form, 'ref') });
    else void post({ action, month, code });
  }
  function voidRow(action: 'void-entry' | 'void-contribution', id: string, form: HTMLFormElement) {
    void post({ action, id, reason: field(form, 'reason') });
  }

  if (denied) return <main className={styles.page}><p>この画面は、運営（審査者）だけが使えます。</p></main>;
  if (!overview) return <main className={styles.page}><p><NoahText text={"読み込んでいます…"} /></p></main>;
  const closed = detail?.close ?? null;
  const missing = overview.missingTables ?? [];
  // 直しを入れる月の既定: 最後に締めた（締めの途中の）月の次の月。今の月より後にはしない。
  const latest = overview.months[0]?.month;
  const correctionDefault = latest && nextMonth(latest) < overview.currentMonth ? nextMonth(latest) : overview.currentMonth;
  const totals = payouts.month === month ? payouts.totals : undefined;
  return (
    <main className={styles.page}>
      <header className={styles.header}>
        <h1>定期便の台帳</h1>
        <p>
          利用者への公開: <strong>{overview.open ? '開' : '閉（利用者には額・申し込み・有料を出していません）'}</strong> ／ 確かめる鍵:{' '}
          <strong>{overview.keyReady ? 'あり' : 'なし（受け取る人を確かめられません）'}</strong> ／ 要る D1 の表:{' '}
          <strong>{missing.length ? `${missing.length} 個が足りない` : 'そろっている'}</strong>
        </p>
        <p className={styles.help}>利用者に開くのは、切り替え NOAH_TEIKIBIN が true で、鍵 NOAH_TEIKIBIN_KEY が 32 文字以上あり、要る D1 の表が全部ある時だけです。</p>
        {overview.warnings.map((warning) => <p key={warning} className={styles.warn}>{warning}</p>)}
        {notice && <output className={styles.notice}>{notice}</output>}
      </header>

      <section className={styles.card}>
        <h2>約束してよい額</h2>
        <p className={styles.help}>締めた月のうち、等分に回せた額が最も少なかった月を、今の確かめた人数（{overview.people.verified} 人）で割った額までしか、毎月の額として約束できません。</p>
        <form className={styles.inline} onSubmit={(event) => { event.preventDefault(); void refresh(target, ''); }}>
          <label>1 人に毎月渡したい額（円）<input name="target" inputMode="numeric" value={target} onChange={(event) => setTarget(event.target.value)} /></label>
          <button type="submit">計算する</button>
        </form>
        {overview.coverage ? (
          <dl className={styles.facts}>
            <div><dt>約束してよい額（1 人・月）</dt><dd>{yen(overview.coverage.sustainablePerPersonMinor)}</dd></div>
            <div><dt>目標に要る原資（月）</dt><dd>{yen(overview.coverage.requiredMonthlyPoolMinor)}</dd></div>
            <div><dt>足りない額（月）</dt><dd>{yen(overview.coverage.monthlyGapMinor)}</dd></div>
            <div><dt>目標を約束できるか</dt><dd>{overview.coverage.promiseAllowed ? 'できる' : 'できない'}</dd></div>
          </dl>
        ) : (
          <p className={styles.help}>締めた月が無いか、確かめた人がいないので、まだ計算できません。</p>
        )}
        <p className={styles.help}>受け取る人: 全員 {overview.people.total} 人・確かめた人 {overview.people.verified} 人・止めた人 {overview.people.revoked} 人</p>
      </section>

      <section className={styles.card}>
        <h2>月</h2>
        <label>
          扱う月
          <input type="month" value={month} max={overview.currentMonth} min="2026-01" onChange={(event) => setMonth(event.target.value)} />
        </label>
        <table className={styles.table}>
          <thead><tr><th>月</th><th><NoahText text={"状態"} /></th><th>人数</th><th>入金（返金後）</th><th>等分に回した額</th><th>会社</th><th><NoahText text={"振込待ち"} /></th></tr></thead>
          <tbody>
            {overview.months.map((row) => (
              <tr key={row.month}>
                <td><button type="button" className={styles.link} onClick={() => setMonth(row.month)}>{row.month}</button></td>
                <td>{row.state === 'closed' ? '締めた' : '締めの途中'}（{row.form === 'cash' ? '現金' : '定期便'}）</td>
                <td>{row.people}</td>
                <td>{yen(row.netCashMinor)}</td>
                <td>{yen(row.poolMinor)}{!!row.carryOutMinor && <span className={styles.sub}>うち端数 {yen(row.carryOutMinor)} は次の月へ</span>}</td>
                <td>{yen(row.companyMinor)}{row.shortfallMinor > 0 ? `（持ち出し ${yen(row.shortfallMinor)}）` : ''}</td>
                <td>{row.pendingPayouts} 人・{yen(row.pendingCashMinor)}</td>
              </tr>
            ))}
          </tbody>
        </table>
      </section>

      {detail && (
        <>
          <section className={styles.card}>
            <h2>{month} の入金と費用</h2>
            <p className={styles.help}>
              実際に入った・出たお金だけを書きます（見込みは書かない）。同じ種類・同じ番号は 1 回だけです。
              {closed ? 'この月は締めてあるので、変えられません。直す時は、行の「直す」から、後の開いている月に直しを入れます（元の記録は変わりません）。' : ''}
            </p>
            <dl className={styles.facts}>
              {Object.entries(detail.sums).map(([kind, amount]) => <div key={kind}><dt>{KIND_LABELS[kind] ?? kind}</dt><dd>{yen(amount)}</dd></div>)}
            </dl>
            {missing.includes('noah_teikibin_entry_origins') && <p role="alert" className={styles.warn}>新しい入金を記録する前に、drizzle/0102_noah_income_evidence.sql を DB に当ててください。費用などの記録と、今までの記録の表示は使えます。</p>}
            {!closed && (
              <form className={styles.grid} onSubmit={(event) => { event.preventDefault(); submitEntry(event.currentTarget); }}>
                <label>種類<select name="kind">{Object.entries(KIND_LABELS).map(([value, label]) => <option key={value} value={value}>{label}</option>)}</select></label>
                <label>金額（円）<input name="amount" inputMode="numeric" required /></label>
                <label>出どころ<select name="source">{Object.entries(SOURCE_LABELS).map(([value, label]) => <option key={value} value={value}>{label}</option>)}</select></label>
                <label>入金の元（入金の時は必ず）<select name="origin" defaultValue=""><option value="">選んでください</option>{Object.entries(ORIGIN_LABELS).map(([value, label]) => <option key={value} value={value}>{label}</option>)}</select></label>
                <label><input name="companyRevenue" type="checkbox" value="on" />入金の時: 会社の売上です（本人の名義の仕事の入金・応援・寄付ではありません）</label>
                <label>受領番号<input name="reference" required minLength={3} maxLength={120} /></label>
                <label><NoahText text={"メモ"} /><input name="note" maxLength={200} /></label>
                <button type="submit" disabled={busy}>記録する</button>
              </form>
            )}
            <table className={styles.table}>
              <thead><tr><th><NoahText text={"種類"} /></th><th>金額</th><th>出どころ</th><th>番号</th><th>メモ・訂正</th><th><NoahText text={"操作"} /></th></tr></thead>
              <tbody>
                {detail.entries.map((entry) => (
                  <tr key={entry.id} className={entry.voided ? styles.voided : undefined}>
                    <td>{KIND_LABELS[entry.kind] ?? entry.kind}</td>
                    <td>{yen(entry.amountMinor)}</td>
                    <td>{SOURCE_LABELS[entry.source] ?? entry.source}{entry.kind === 'income' && <span className={styles.sub}>{entry.origin ? ORIGIN_LABELS[entry.origin] ?? entry.origin : '種類がまだ無い'}</span>}</td>
                    <td>{entry.reference}</td>
                    <td>
                      {entry.voided ? `取り消し: ${entry.voidReason ?? ''}` : entry.note}
                      {entry.correction && (
                        <span className={styles.sub}>
                          訂正: {entry.correction.originalMonth} の {entry.correction.originalReference ?? entry.correction.originalId}（理由: {entry.correction.reason}）
                        </span>
                      )}
                      {entry.correctedBy?.map((item) => (
                        <span key={item.entryId} className={styles.sub}>
                          {item.voided ? '取り消した直し' : '直し'}: {item.month} に {KIND_LABELS[item.kind] ?? item.kind} {yen(item.amountMinor)}（理由: {item.reason}）
                        </span>
                      ))}
                    </td>
                    <td>
                      {!entry.voided && !closed && (
                        <form className={styles.inline} onSubmit={(event) => { event.preventDefault(); voidRow('void-entry', entry.id, event.currentTarget); }}>
                          <input name="reason" placeholder="取り消す理由" aria-label="取り消す理由" required minLength={2} />
                          <button type="submit" disabled={busy}>取り消す</button>
                        </form>
                      )}
                      {!entry.voided && closed?.state === 'closed' && (
                        <button type="button" disabled={busy} onClick={() => setCorrecting(entry)}>直す</button>
                      )}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
            {detail.counts && <p className={styles.help}>{detail.entries.length} 件を表示（全 {detail.counts.entries} 件）</p>}
            {detail.next?.entries && <p><button type="button" disabled={busy} onClick={() => void moreEntries()}>入金と費用の続きを読む</button></p>}
            {correcting && closed?.state === 'closed' && (
              <form key={correcting.id} ref={correctionForm} className={styles.grid} aria-label="締めた月の記録を直す" onSubmit={(event) => { event.preventDefault(); submitCorrection(event.currentTarget); }}>
                <p className={`${styles.help} ${styles.wide}`}>
                  {month} の「{KIND_LABELS[correcting.kind] ?? correcting.kind} {yen(correcting.amountMinor)}（{correcting.reference}）」を直します。直しの行は、元の月より後の開いている月に入り、その月の締めで反映されます。承認した人として、この操作をした審査者が残ります。
                </p>
                <label>反映する月<input type="month" name="month" defaultValue={correctionDefault} min={nextMonth(month)} max={overview.currentMonth} required /></label>
                <label>種類<select name="kind" defaultValue="refund">{Object.entries(KIND_LABELS).map(([value, label]) => <option key={value} value={value}>{label}</option>)}</select></label>
                <label>金額（円）<input name="amount" inputMode="numeric" required /></label>
                <label>出どころ<select name="source" defaultValue={correcting.source}>{Object.entries(SOURCE_LABELS).map(([value, label]) => <option key={value} value={value}>{label}</option>)}</select></label>
                <label>入金の元（入金の時は必ず）<select name="origin" defaultValue={correcting.origin ?? ''}><option value="">選んでください</option>{Object.entries(ORIGIN_LABELS).map(([value, label]) => <option key={value} value={value}>{label}</option>)}</select></label>
                <label><input name="companyRevenue" type="checkbox" value="on" />入金の時: 会社の売上です（本人の名義の仕事の入金・応援・寄付ではありません）</label>
                <label>直しの番号（受領番号など）<input name="reference" required minLength={3} maxLength={120} /></label>
                <label><NoahText text={"メモ"} /><input name="note" maxLength={200} /></label>
                <label>理由<input name="reason" required minLength={2} maxLength={200} /></label>
                <button type="submit" disabled={busy}>直しを入れる</button>
                <button type="button" disabled={busy} onClick={() => setCorrecting(null)}><NoahText text={"やめる"} /></button>
              </form>
            )}
          </section>

          <section className={styles.card}>
            <h2>{month} の寄与（作業料）</h2>
            <p className={styles.help}>検収に通った量 × 割り当てた時の単価。確かめた人にだけ記録できます。</p>
            {!closed && (
              <form className={styles.grid} onSubmit={(event) => { event.preventDefault(); submitContribution(event.currentTarget); }}>
                <label><NoahText text={"受け取り番号"} /><input name="code" required placeholder="K7QM-2XPA" /></label>
                <label>種類<select name="kind">{Object.entries(CONTRIBUTION_LABELS).map(([value, label]) => <option key={value} value={value}>{label}</option>)}</select></label>
                <label>量<input name="units" inputMode="numeric" required /></label>
                <label>単価（円）<input name="rate" inputMode="numeric" required /></label>
                <label>検収の番号<input name="reference" required minLength={3} maxLength={120} /></label>
                <button type="submit" disabled={busy}>記録する</button>
              </form>
            )}
            <table className={styles.table}>
              <thead><tr><th>番号</th><th><NoahText text={"種類"} /></th><th>量</th><th>単価</th><th><NoahText text={"作業料"} /></th><th>検収</th><th><NoahText text={"操作"} /></th></tr></thead>
              <tbody>
                {detail.contributions.map((row) => (
                  <tr key={row.id} className={row.voided ? styles.voided : undefined}>
                    <td>{row.code}</td>
                    <td>{CONTRIBUTION_LABELS[row.kind] ?? row.kind}</td>
                    <td>{row.units}</td>
                    <td>{yen(row.rateMinor)}</td>
                    <td>{yen(row.feeMinor)}</td>
                    <td>{row.reference}</td>
                    <td>
                      {!row.voided && !closed && (
                        <form className={styles.inline} onSubmit={(event) => { event.preventDefault(); voidRow('void-contribution', row.id, event.currentTarget); }}>
                          <input name="reason" placeholder="取り消す理由" aria-label="取り消す理由" required minLength={2} />
                          <button type="submit" disabled={busy}>取り消す</button>
                        </form>
                      )}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
            {detail.counts && <p className={styles.help}>{detail.contributions.length} 件を表示（全 {detail.counts.contributions} 件）</p>}
            {detail.next?.contributions && <p><button type="button" disabled={busy} onClick={() => void moreContributions()}>寄与の続きを読む</button></p>}
          </section>
        </>
      )}

      <section className={styles.card}>
        <h2>受け取る人</h2>
        <p className={styles.help}>受け取り番号の人を、振込先の口座（または eSIM の回線）で確かめます。同じ口座で 2 人分は確かめられません。打った値は台帳に残らず、鍵付きの要約だけが残ります。</p>
        <form className={styles.grid} onSubmit={(event) => { event.preventDefault(); submitVerify(event.currentTarget); }} autoComplete="off">
          <label><NoahText text={"受け取り番号"} /><input name="code" required placeholder="K7QM-2XPA" /></label>
          <label>確かめ方<select name="method"><option value="bank_account">振込先の口座</option><option value="esim_line">eSIM の回線</option></select></label>
          <label>確かめる値（銀行コード・支店・口座番号など）<input name="identity" required minLength={4} maxLength={200} autoComplete="off" /></label>
          <button type="submit" disabled={busy || !overview.keyReady}>確かめる</button>
        </form>
        <form className={styles.grid} onSubmit={(event) => { event.preventDefault(); submitRevoke(event.currentTarget); }}>
          <label>止める受け取り番号<input name="code" required /></label>
          <label>理由<input name="reason" required minLength={2} maxLength={200} /></label>
          <button type="submit" disabled={busy}>受け取りを止める</button>
        </form>
        <table className={styles.table}>
          <thead><tr><th>番号</th><th><NoahText text={"状態"} /></th><th>確かめ方</th><th>有料の同意（金額・差し引ける最初の月・文面の版）</th></tr></thead>
          <tbody>
            {people.people.map((person) => (
              <tr key={person.code}>
                <td>{person.code}</td>
                <td>{person.revoked ? `止めた（${person.revokeReason ?? ''}）` : person.verified ? '確かめた' : '確かめ待ち'}</td>
                <td>{person.method === 'bank_account' ? '口座' : person.method === 'esim_line' ? 'eSIM' : '—'}</td>
                <td>{person.planConsent === undefined ? (person.planOptIn ? 'はい' : '—') : consentText(person.planConsent)}</td>
              </tr>
            ))}
          </tbody>
        </table>
        {people.next && <p><button type="button" disabled={busy} onClick={() => void morePeople()}>受け取る人の続きを読む</button></p>}
      </section>

      {detail && !closed && (
        <section className={styles.card}>
          <h2>{month} を締める</h2>
          <p className={styles.help}>
            下書きで結果を見てから締めます。下書きの後に記録が変わったら、締めずにもう一度下書きを求めます。締めた月は変えられません。違う中身（渡し方・率・値段）での送り直しは受けません。有料の差し引きは、この値段に同意した人からだけです。
          </p>
          <form className={styles.grid} onSubmit={(event) => { event.preventDefault(); void submitPreview(event.currentTarget); }}>
            <label>渡し方<select name="form"><option value="cash"><NoahText text={"現金"} /></option><option value="goods">定期便（物）</option></select></label>
            <label>予備の率（1万分率）<input name="reserve" inputMode="numeric" defaultValue="0" required /></label>
            <label>本人の分の率（1万分率）<input name="dividend" inputMode="numeric" defaultValue="0" required /></label>
            <label>有料の値段（円・空なら差し引かない）<input name="price" inputMode="numeric" /></label>
            <button type="submit" disabled={busy}>下書きを見る</button>
          </form>
          {preview && (
            <div className={styles.preview}>
              {preview.result.problems.map((problem) => <p key={problem} className={styles.warn}>{problem}</p>)}
              <dl className={styles.facts}>
                <div><dt>入金（返金後）</dt><dd>{yen(preview.result.settlement.netCashMinor)}</dd></div>
                <div><dt><NoahText text={"作業料"} /></dt><dd>{yen(preview.result.settlement.feesMinor)}</dd></div>
                <div><dt>予備</dt><dd>{yen(preview.result.settlement.reserveMinor)}</dd></div>
                <div><dt>余剰</dt><dd>{yen(preview.result.settlement.surplusMinor)}</dd></div>
                <div><dt>等分に回す額</dt><dd>{yen(preview.result.settlement.dividendPoolMinor)}</dd></div>
                <div><dt>前の月から足す端数</dt><dd>{yen(preview.result.settlement.carryInMinor ?? 0)}</dd></div>
                <div><dt>次の月へ回す端数</dt><dd>{yen(preview.result.settlement.carryOutMinor ?? 0)}</dd></div>
                <div><dt>会社に残る額</dt><dd>{yen(preview.result.settlement.companyMinor)}</dd></div>
                <div><dt>会社の持ち出し</dt><dd>{yen(preview.result.settlement.companyShortfallMinor)}</dd></div>
                <div><dt>有料の差し引き</dt><dd>{yen(preview.result.deductionsMinor)}</dd></div>
                <div><dt>前の値段にしか同意していない人（引かない）</dt><dd>{preview.result.staleConsents ?? 0} 人</dd></div>
                <div><dt>等分を受ける人</dt><dd>{preview.result.people} 人（結果の行 {preview.result.lines}）</dd></div>
              </dl>
              <table className={styles.table}>
                <thead><tr><th>番号</th><th><NoahText text={"作業料"} /></th><th><NoahText text={"等分"} /></th><th><NoahText text={"差し引き"} /></th><th><NoahText text={"現金"} /></th><th>物</th></tr></thead>
                <tbody>
                  {preview.result.sample.map((line, index) => (
                    <tr key={line.code ?? index}><td>{line.code}</td><td>{yen(line.feeMinor)}</td><td>{yen(line.dividendMinor)}</td><td>{yen(line.deductionMinor)}</td><td>{yen(line.cashMinor)}</td><td>{yen(line.goodsMinor)}</td></tr>
                  ))}
                </tbody>
              </table>
              <button type="button" className={styles.danger} disabled={busy || preview.result.problems.length > 0} onClick={closeMonth}>この内容で {month} を締める</button>
            </div>
          )}
        </section>
      )}

      {closed && (
        <section className={styles.card}>
          <h2>{month} の払い出しと定期便</h2>
          <p className={styles.help}>振込は台帳の外で行い、終わった行に振込の番号を書きます。同じ番号は 2 回使えません。</p>
          <p><button type="button" className={styles.link} disabled={busy} onClick={() => void downloadPayouts()}>振込待ちの一覧（CSV）を受け取る</button></p>
          {totals && (
            <dl className={styles.facts} aria-label="この月の全部の行の件数と総額">
              <div><dt>全部の行</dt><dd>{totals.lines} 行（表示 {payouts.lines.length} 行）</dd></div>
              <div><dt>等分の合計</dt><dd>{yen(totals.dividendMinor)}</dd></div>
              <div><dt>作業料の合計</dt><dd>{yen(totals.feeMinor)}</dd></div>
              <div><dt>差し引きの合計</dt><dd>{yen(totals.deductionMinor)}</dd></div>
              <div><dt>現金の合計</dt><dd>{yen(totals.cashMinor)}</dd></div>
              <div><dt>物の合計</dt><dd>{yen(totals.goodsMinor)}</dd></div>
              <div><dt><NoahText text={"振込待ち"} /></dt><dd>{totals.payouts.pending.count} 人・{yen(totals.payouts.pending.cashMinor)}</dd></div>
              <div><dt><NoahText text={"保留"} /></dt><dd>{totals.payouts.held.count} 人・{yen(totals.payouts.held.cashMinor)}</dd></div>
              <div><dt><NoahText text={"振込済み"} /></dt><dd>{totals.payouts.paid.count} 人・{yen(totals.payouts.paid.cashMinor)}</dd></div>
            </dl>
          )}
          {closed.state === 'closed' && <NoahTeikibinSend key={month} month={month} revision={revision} busy={busy} notice={notice} post={post} onPortDay={setPortDayOpen} />}
          <h3>人ごとの結果</h3>
          {!portDayOpen && <p className={styles.warn}>今は寄港日の外です。新しく送りません。</p>}
          <table className={styles.table}>
            <thead><tr><th>番号</th><th><NoahText text={"作業料"} /></th><th><NoahText text={"等分"} /></th><th><NoahText text={"差し引き"} /></th><th><NoahText text={"現金"} /></th><th>振込</th><th>物</th><th><NoahText text={"定期便"} /></th><th><NoahText text={"操作"} /></th></tr></thead>
            <tbody>
              {(payouts.month === month ? payouts.lines : []).map((line) => (
                <tr key={line.code}>
                  <td>{line.code}</td>
                  <td>{yen(line.feeMinor)}</td>
                  <td>{yen(line.dividendMinor)}</td>
                  <td>{yen(line.deductionMinor)}</td>
                  <td>{yen(line.cashMinor)}</td>
                  <td>{STATE_LABELS[line.payoutState] ?? line.payoutState}{line.payoutRef ? `（${line.payoutRef}）` : ''}</td>
                  <td>{yen(line.goodsMinor)}</td>
                  <td>{STATE_LABELS[line.goodsState] ?? line.goodsState}{line.goodsRef ? `（${line.goodsRef}）` : ''}</td>
                  <td>
                    <form className={styles.inline} onSubmit={(event) => { event.preventDefault(); submitLine(event.currentTarget, (event.nativeEvent as SubmitEvent).submitter, line.code); }}>
                      {(line.payoutState === 'pending' || line.goodsState === 'pending') && <input name="ref" placeholder="振込の番号・割当の ID" aria-label="振込の番号・割当の ID" minLength={3} maxLength={120} />}
                      {line.payoutState === 'pending' && <button type="submit" name="action" value="paid" disabled={busy}>{portDayOpen ? '振込済みにする' : '寄港日に送った分の印を付ける'}</button>}
                      {line.payoutState === 'pending' && <button type="submit" name="action" value="hold" disabled={busy}><NoahText text={"保留"} /></button>}
                      {line.payoutState === 'held' && <button type="submit" name="action" value="release" disabled={busy}>保留を戻す</button>}
                      {line.goodsState === 'pending' && <button type="submit" name="action" value="goods" disabled={busy}>割り当てた</button>}
                    </form>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
          {payouts.month === month && payouts.next && (
            <p><button type="button" disabled={busy} onClick={() => void morePayouts()}>人ごとの結果の続きを読む</button></p>
          )}
        </section>
      )}
    </main>
  );
}
