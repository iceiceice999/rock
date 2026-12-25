'use client';
/**
 * 詳細の下の方に出す「この Agent のデータ」（W-noah-data-commons-11。決まりは R-noah-data-commons-08）。
 * みんなの分: みんなの表（/api/noah/pain-ledger?view=open。10 分に 1 回の集計）のうち、この Agent の道に当たる物だけ。
 *   ほかの人の入力・成果・作り手の設定は、読まないし、出さない。
 *   公開されている版の数は出していない。詳細にも公開の API にも、掲載の Agent の版の数が無いため（作り話の数を出さない）。
 * 自分の分: 本人がこの Agent から受け取った成果の、名前と日付。サインインした本人が枠を開いた時だけ、今ある仕事の一覧（/api/noah/ask?agent=）から読む。
 *   返事の本人の印が、画面を開いた本人と合わない時・読めない時は、節そのものを出さない（件数も出さない）。
 * 「データを取る」は、詳細の書き出し（components/noah-detail-export.tsx。W-noah-detail-4）を呼ぶだけ。ここでは、渡す物を作らない。
 * 引けない時（設定が閉じている・集計が止まっている・時間切れ）と、この Agent の記録が無い時は、枠ごと出さない。
 * lib/noah-open-data.ts は部品のカード（約 130KB）を読むので、ここでは型だけを使う。
 */
import Link from 'next/link';
import { useEffect, useState, type ReactNode } from 'react';
import type { NoahAskItem } from '@/lib/noah-ask-view';
import type { NoahDataUse, NoahOpenRow } from '@/lib/noah-open-data';
import { noahOperationLabel } from '@/lib/noah-operation-labels';
import { NOAH_WISH_EVE_KEY } from '@/lib/noah-wish-store';
import { noahWorkHref } from '@/lib/noah-work-view';
import { OWNER_SCOPE_HEADER } from '@/lib/owner-intent';
import { useNoahLocale } from './noah-locale';
import styles from './noah-ready.module.css';

const URL_OPEN = '/api/noah/pain-ledger?view=open&uses=1';
/** 待つ時間（候補）。過ぎたら、枠を出さない。 */
const WAIT_MS = 2_000;
/** 出す文の数（候補。lib/noah-open-data.ts の NOAH_OPEN_DATA_LIMITS.uses と同じ数。試験で見張る）。 */
const MAX_USES = 3;
/** 自分の分に出す、新しい成果の数（候補）。残りは「成果」のタブで見る。 */
const MAX_OWN = 3;

/**
 * lib/noah-open-data.ts の noahDataUses が作る文の型。lib/noah-open-pain-view.ts の noahOpenPainUseText と同じ鍵（試験で見張る）。
 * 集計の返事には、日本語の文だけが入っている。名前と数を抜き出して、辞書のある言葉で出す。
 */
const USE_TEXTS = [
  '「{want}」の困りごと: {people} 人が困っていますが、消えた道がまだありません。作ると使われるかもしれません。',
  '「{want}」の困りごと: この困りごとは、{people} 人のうち {accepted} 人が、この道で消えました。',
  '「{want}」の困りごと: この困りごとは、{people} 人のうち {accepted} 人が、この道（「{route}」）で消えました。',
  '「{a}」と「{b}」は、同じ困りごとで試されています。比べられます。',
].map((text) => ({ text, pattern: new RegExp(`^${text.replace(/\{(\w+)\}/gu, (_, name: string) => `(?<${name}>${name === 'people' || name === 'accepted' ? '\\d+' : '.+'})`)}$`, 'u') }));

/** 日本語の文を、型の文と値に分ける。型に合わない文は null（日本語のまま出す）。 */
export function noahDataUseText(text: string): { text: string; values: Record<string, string> } | null {
  for (const use of USE_TEXTS) {
    const match = use.pattern.exec(text);
    if (match) return { text: use.text, values: { ...match.groups } };
  }
  return null;
}

/**
 * Eve の「作る」の相談の入口。lib/noah-engineering-eve.ts の engineeringEveHref('create', locale) と同じ形（試験で見張る）。
 * その lib は全部の言葉の辞書を読むので、詳細の頁を重くしないように、ここでは読まない。
 */
const eveHref = (locale: string) => `/noah/engineering?${new URLSearchParams({ step: 'create', lang: locale })}#eve-compose`;

export type NoahAgentDataView = { texts: string[]; accepted: number; rejected: number; next: { want: string; routeKey: string } };

/**
 * 表から、この Agent の分だけを選ぶ。1 件も無ければ null。
 * 道の鍵は「相手#道具」で、相手は詳細の Agent の ID と同じ（components/noah-pain-entrance.tsx は、カードの相手をそのまま詳細の ID に使う）。
 * 次を作るために渡す型と道は、詳細で選んだ道具の記録 → 一番上の文 → 一番人数の多い記録、の順に選ぶ。
 */
export function noahAgentData(agentId: string, tool: string | null, answer: { rows: readonly NoahOpenRow[]; uses: readonly NoahDataUse[] }): NoahAgentDataView | null {
  const mine = (routeKey: string) => routeKey.startsWith(`${agentId}#`);
  const records = answer.rows.flatMap((row) => row.routes.filter((route) => mine(route.routeKey)).map((route) => ({ ...route, want: row.want })));
  if (!records.length) return null;
  const uses = answer.uses.filter((use) => use.routeKeys.some(mine)).slice(0, MAX_USES);
  const picked = tool ? records.find((record) => record.routeKey === `${agentId}#${tool}`) : undefined;
  const next = picked ?? (uses[0] ? { want: uses[0].want, routeKey: uses[0].routeKeys.find(mine)! } : records[0]);
  return {
    texts: uses.map((use) => use.text),
    accepted: records.reduce((sum, record) => sum + record.accepted, 0),
    rejected: records.reduce((sum, record) => sum + record.rejected, 0),
    next: { want: next.want, routeKey: next.routeKey },
  };
}

type OwnResult = { id: string; tool: string | null; at: number };

/** 本人が、この Agent から受け取った成果。枠を開くまで読まない。本人の印が合わない時・読めない時は null。 */
function useOwnResults(agentId: string, ownerScope: string | null, opened: boolean): OwnResult[] | null {
  const [own, setOwn] = useState<{ agentId: string; ownerScope: string; results: OwnResult[] } | null>(null);
  useEffect(() => {
    if (!ownerScope || !opened) return;
    const controller = new AbortController();
    void (async () => {
      try {
        const response = await fetch(`/api/noah/ask?${new URLSearchParams({ agent: agentId })}`, { cache: 'no-store', headers: { [OWNER_SCOPE_HEADER]: ownerScope }, signal: controller.signal });
        const body = await response.json() as { asks?: NoahAskItem[]; ownerScope?: string | null };
        if (controller.signal.aborted) return;
        if (!response.ok || body.ownerScope !== ownerScope || !Array.isArray(body.asks)) { setOwn(null); return; }
        const results = body.asks.filter((ask) => ask.state === 'succeeded' && !ask.delivery)
          .map((ask) => ({ id: ask.id, tool: ask.tool, at: ask.finishedAt ?? ask.updatedAt })).sort((a, b) => b.at - a.at).slice(0, MAX_OWN);
        setOwn({ agentId, ownerScope, results });
      } catch { if (!controller.signal.aborted) setOwn(null); }
    })();
    return () => controller.abort();
  }, [agentId, ownerScope, opened]);
  return own && own.agentId === agentId && own.ownerScope === ownerScope ? own.results : null;
}

/** ownerScope: サインインした本人の印。サインインしていない時は null。exportButton: 「データを取る」のボタン（書き出しの設定が閉の時は無い）。 */
export default function NoahAgentData({ agentId, tool, ownerScope, exportButton }: { agentId: string; tool: string | null; ownerScope: string | null; exportButton?: ReactNode }) {
  const { t, locale } = useNoahLocale();
  const [opened, setOpened] = useState(false);
  // 「自分の分も渡す」を入れた本人の印。本人が替わったら、外れた状態に戻る。
  const [sharedBy, setSharedBy] = useState<string | null>(null);
  const own = useOwnResults(agentId, ownerScope, opened);
  const [answer, setAnswer] = useState<{ agentId: string; tool: string | null; view: NoahAgentDataView | null } | null>(null);
  useEffect(() => {
    const controller = new AbortController();
    // 打ち切った後に答えが届いても、枠は出さない（読んでいる途中で画面が動かないように）。
    const timer = setTimeout(() => controller.abort(), WAIT_MS);
    void (async () => {
      try {
        const response = await fetch(URL_OPEN, { cache: 'no-store', signal: controller.signal });
        if (!response.ok) return;
        const view = noahAgentData(agentId, tool, await response.json() as { rows: NoahOpenRow[]; uses: NoahDataUse[] });
        if (!controller.signal.aborted) setAnswer({ agentId, tool, view });
      } catch { /* 引けない時は、枠ごと出さない。詳細のほかの所は、そのまま動く。 */ } finally { clearTimeout(timer); }
    })();
    return () => { clearTimeout(timer); controller.abort(); };
  }, [agentId, tool]);

  const view = answer?.agentId === agentId && answer.tool === tool ? answer.view : null;
  if (!view) return null;
  const number = new Intl.NumberFormat(locale);
  const date = (at: number) => new Date(at).toLocaleDateString(locale);
  const label = (result: OwnResult) => result.tool ? t(noahOperationLabel(result.tool)) : t('成果');
  const shared = !!own?.length && sharedBy === ownerScope;
  /** 渡すのは、型と道の鍵だけ。本人が印を入れた時だけ、上に出ている自分の成果の名前と日付を足す（成果の中身は渡さない）。Eve の相談の欄に下書きとして入り、本人が送るまで何も作らない（願いの入口と同じ渡し方。URL には載せない）。 */
  const handOver = () => {
    const words = t('型「{want}」・道「{route}」のデータをもとに、次の Agent を作りたいです。', { want: view.next.want, route: view.next.routeKey })
      + (shared ? `\n${t('受け取った成果: {items}', { items: own.map((result) => `${label(result)} (${date(result.at)})`).join(', ') })}` : '');
    try { window.sessionStorage.setItem(NOAH_WISH_EVE_KEY, words); } catch { /* 渡せない時は、開いた先で書いてもらう。 */ }
  };
  return <details className={styles.agentDetails} data-noah-agent-data="" onToggle={(event) => { if (event.currentTarget.open) setOpened(true); }}>
    <summary>{t('この Agent のデータ')}</summary>
    <section className={styles.dataPart} data-noah-agent-data-everyone="">
      <h3>{t('みんなの分')}</h3>
      {view.texts.map((text) => {
        const use = noahDataUseText(text);
        return use ? <p key={text} className={styles.reason}>{t(use.text, use.values)}</p> : <p key={text} className={styles.reason} lang="ja">{text}</p>;
      })}
      <p className={styles.reason}>{t('困りごとが消えた記録 {accepted} 件・消えなかった記録 {rejected} 件', { accepted: number.format(view.accepted), rejected: number.format(view.rejected) })}</p>
      <p className={styles.quiet}>{t('公開に同意した記録の数です。使った人の入力と成果は入っていません。')}</p>
    </section>
    {own && <section className={styles.dataPart} data-noah-agent-data-own="">
      <h3>{t('自分の分')}</h3>
      {own.length === 0 ? <p className={styles.reason}>{t('まだ、受け取った成果はありません。')}</p> : <>
        {own.map((result) => <p key={result.id} className={styles.quiet}><Link href={noahWorkHref(result.id)}>{label(result)} · {date(result.at)}</Link></p>)}
        <p className={styles.quiet}><Link href="/noah/saved?tab=results">{t('すべての成果を見る')}</Link></p>
        <label className={styles.dataShare}><input type="checkbox" checked={shared} onChange={(event) => setSharedBy(event.currentTarget.checked ? ownerScope : null)} />{t('次を作る時に、上の成果の名前と日付も渡す')}</label>
      </>}
    </section>}
    {exportButton && <div className={styles.dataPart}>{exportButton}</div>}
    <p className={styles.dataPart}><Link className={styles.secondary} href={eveHref(locale)} data-noah-agent-data-next="" onClick={handOver}>{t('このデータで次を作る')}</Link></p>
    <p className={styles.quiet}>{t('Eve の相談の欄に、下書きが入って開きます。あなたが送るまで、何も作りません。')}</p>
  </details>;
}
