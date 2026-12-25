'use client';
/**
 * 詳細の下の方に出す「この Agent のデータ」（W-noah-data-commons-11。決まりは R-noah-data-commons-08）。
 * 中身は、みんなの表（/api/noah/pain-ledger?view=open。10 分に 1 回の集計）のうち、この Agent の道に当たる物だけ。
 * 使った人の入力・成果・作り手の設定は、読まないし、出さない。
 * 引けない時（設定が閉じている・集計が止まっている・時間切れ）と、この Agent の記録が無い時は、枠ごと出さない。
 * lib/noah-open-data.ts は部品のカード（約 130KB）を読むので、ここでは型だけを使う。
 */
import Link from 'next/link';
import { useEffect, useState } from 'react';
import type { NoahDataUse, NoahOpenRow } from '@/lib/noah-open-data';
import { NOAH_WISH_EVE_KEY } from '@/lib/noah-wish-store';
import { useNoahLocale } from './noah-locale';
import styles from './noah-ready.module.css';

const URL_OPEN = '/api/noah/pain-ledger?view=open&uses=1';
/** 待つ時間（候補）。過ぎたら、枠を出さない。 */
const WAIT_MS = 2_000;
/** 出す文の数（候補。lib/noah-open-data.ts の NOAH_OPEN_DATA_LIMITS.uses と同じ数。試験で見張る）。 */
const MAX_USES = 3;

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

export default function NoahAgentData({ agentId, tool }: { agentId: string; tool: string | null }) {
  const { t, locale } = useNoahLocale();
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
  /** 渡すのは、型と道の鍵だけ。Eve の相談の欄に下書きとして入り、本人が送るまで何も作らない（願いの入口と同じ渡し方。URL には載せない）。 */
  const handOver = () => {
    const words = t('型「{want}」・道「{route}」のデータをもとに、次の Agent を作りたいです。', { want: view.next.want, route: view.next.routeKey });
    try { window.sessionStorage.setItem(NOAH_WISH_EVE_KEY, words); } catch { /* 渡せない時は、開いた先で書いてもらう。 */ }
  };
  return <details className={styles.agentDetails} data-noah-agent-data="">
    <summary>{t('この Agent のデータ')}</summary>
    {/* 文は、表と一緒にサーバーが日本語で作る。ほかの言葉の画面でも、日本語のまま出す。 */}
    {view.texts.map((text) => <p key={text} className={styles.reason} lang="ja">{text}</p>)}
    <p className={styles.reason}>{t('困りごとが消えた記録 {accepted} 件・消えなかった記録 {rejected} 件', { accepted: number.format(view.accepted), rejected: number.format(view.rejected) })}</p>
    <p className={styles.quiet}>{t('公開に同意した記録の数です。使った人の入力と成果は入っていません。')}</p>
    <p><Link className={styles.secondary} href={eveHref(locale)} data-noah-agent-data-next="" onClick={handOver}>{t('このデータで次を作る')}</Link></p>
    <p className={styles.quiet}>{t('Eve の相談の欄に、下書きが入って開きます。あなたが送るまで、何も作りません。')}</p>
  </details>;
}
