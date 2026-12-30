'use client';
/**
 * ニューロンが足りない時の見せ方（docs/precedents/rulings/noah-neuron.md の W-noah-neuron-5、R-noah-neuron-05）。
 * クラウドの計算を使って止まる、全部のボタン（Agent の実行・Eve の相談・Eve の組み立て・Eve の試運転）で、これを使う。
 * 残りが 1 件分より少ない時に押すと、送らずに、手がボタンに当たり、ボタンが跳ね返る。その下に、理由と、次に戻る時刻と数を出す。
 */
import { useState, type CSSProperties, type ReactNode } from 'react';
import Link from 'next/link';
import { Hand } from 'lucide-react';
import { NOAH_CLOUD_OWNER_OUT_TEXT, NOAH_FREE_CLOUD_LIMITS, noahNeuronsOut } from '@/lib/noah-cloud-contract';
import { noahNextUtcDay } from '@/lib/noah-allowance';
import { noahAllowanceReset, noahAllowanceSummary } from './noah-allowance-view';
import { useNoahLocale } from './noah-locale';
import { useNoahSurface } from './noah-surface-context';
import styles from './noah-neurons-out.module.css';

/** 手が当たってから、ボタンが戻るまでの長さ（ミリ秒）。候補の数字。動きを減らす設定の人には動かさない（CSS）。 */
export const NOAH_NEURON_BOUNCE_MS = 400;

/** place は、押したボタンの名前（1 つの画面に、止まるボタンがいくつもある時の見分け）。count は、戻る数（分からない時は null）。 */
export type NoahNeuronRefusal = { place: string; turn: number; at: number; message: string; resetsAt: number; count: number | null };

/** 送る前に止めた時に、流れの側へ返す誤り（受付が断った時と同じ文と番号）。 */
export const neuronsOutError = () => Object.assign(Error(NOAH_CLOUD_OWNER_OUT_TEXT), { status: 429 });

export function useNoahNeuronGate() {
  const surface = useNoahSurface();
  const cloudDay = surface?.allowances?.status === 'ready' ? surface.allowances.allowances.find((item) => item.kind === 'cloud-day') ?? null : null;
  const [refusal, setRefusal] = useState<NoahNeuronRefusal | null>(null);
  const show = (place: string, message: string, at: number) => {
    setRefusal((old) => ({ place, message, at, turn: (old?.turn ?? 0) + 1, resetsAt: cloudDay?.resetsAt && cloudDay.resetsAt > at ? cloudDay.resetsAt : noahNextUtcDay(at), count: cloudDay?.limit ?? null }));
    // 残りが増えていたら（ごほうびなど）、次に押した時に送れるようにする。
    surface?.reloadAllowances?.();
  };
  // ニューロンの有料の仕組み（作業票 283）が開いている時だけ付く。eSIM の人は 1 日の枠を使わず、月の分か後払いで動く。無料の人も、たまっている分が 1 件分あれば動く。
  const neurons = surface?.allowances?.status === 'ready' ? surface.allowances.neurons ?? null : null;
  const paidLeft = !!neurons && (neurons.plan === 'esim' || neurons.stored.total >= NOAH_FREE_CLOUD_LIMITS.jobNeurons);
  /** クラウドの 1 件分に足りないと、画面が知っているか。残りを読めていない時・戻る時刻を過ぎた時・有料の仕組みの残りがある時は false（受付が確かめる）。 */
  const short = () => !paidLeft && !!cloudDay && !cloudDay.canStart && (cloudDay.resetsAt === null || Date.now() < cloudDay.resetsAt);
  return {
    refusal, short,
    /** 今日のクラウドの残り（読めていない時は null）と、それを読んだ時刻。 */
    day: neurons?.plan === 'esim' ? null : cloudDay, checkedAt: surface?.allowances?.status === 'ready' ? surface.allowances.checkedAt : null,
    clear: () => setRefusal(null),
    /** 送る前に呼ぶ。足りないと分かっていれば、跳ね返して true（呼ぶ側は送らない）。残りを読めていない時は false（受付がもう一度確かめる）。 */
    stop(place: string): boolean {
      if (!short()) return false;
      show(place, NOAH_CLOUD_OWNER_OUT_TEXT, Date.now());
      return true;
    },
    /** 断られた文を渡す。ニューロンの残りが理由なら、同じ見せ方をして true。 */
    refused(place: string, message: unknown): boolean {
      if (!noahNeuronsOut(message)) return false;
      show(place, message, Date.now());
      return true;
    },
  };
}

/** ボタンを包む。turn の 1 と 2 を行き来して、押すたびに最初から動かす（ボタンは作り直さないので、選んでいる所は動かない）。 */
export function NoahNeuronSlap({ refusal, place, className, children }: { refusal: NoahNeuronRefusal | null; place: string; className?: string; children: ReactNode }) {
  const hit = refusal?.place === place ? refusal : null;
  return <span className={[styles.slap, className].filter(Boolean).join(' ')} data-noah-slap="" data-bounce={hit ? hit.turn % 2 + 1 : undefined} style={{ '--noah-bounce': `${NOAH_NEURON_BOUNCE_MS}ms` } as CSSProperties}>
    {children}
    {hit && <span key={hit.turn} className={styles.hand} data-noah-neuron-hand="" aria-hidden="true"><Hand size={34} strokeWidth={1.75} /></span>}
  </span>;
}

/** 送る前に見える、今日のクラウドの残りと戻る時刻の 1 行（作業票 417 の 3.3）。読めていない時・断った文が出ている時は出さない。 */
export function NoahNeuronsLeft({ gate }: { gate: Pick<ReturnType<typeof useNoahNeuronGate>, 'day' | 'checkedAt' | 'refusal'> }) {
  const { t, locale } = useNoahLocale();
  const { day, checkedAt, refusal } = gate;
  if (!day || checkedAt === null || refusal || (day.resetsAt !== null && day.resetsAt <= checkedAt)) return null;
  const when = { now: checkedAt };
  return <p className={styles.left} data-noah-neurons-left="">{noahAllowanceSummary(day, t, locale, when)}
    {day.canStart && day.resetsAt !== null && <>{' · '}{noahAllowanceReset(day, t, locale, when)}</>}</p>;
}

export function NoahNeuronsOutText({ refusal, place }: { refusal: NoahNeuronRefusal | null; place: string }) {
  const { t, locale } = useNoahLocale();
  if (refusal?.place !== place) return null;
  return <section key={refusal.turn} role="alert" className={styles.text} data-noah-neurons-out="">
    <p><strong>{t(refusal.message)}</strong></p>
    <p>{noahAllowanceReset({ resetsAt: refusal.resetsAt }, t, locale, { now: refusal.at })}
      {refusal.count !== null && <>{' · '}{t('戻る数 {count} ニューロン', { count: refusal.count.toLocaleString(locale) })}</>}</p>
    <p><Link href="/noah/esim">{t('eSIM で月の枠が付きます')}{t('（準備中）')}</Link></p>
  </section>;
}
