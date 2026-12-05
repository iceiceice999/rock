'use client';
/**
 * ホームの最初の列（task 126 の 3.2）。棚のパッケージ（1 つの仕事を最後までやる組合せ）を、単発の Agent の一覧より上に、1 列で並べる。
 * 本人の決定（2026-11-22）「Noah のトップはパッケージを上、単発は下」。単発の一覧と「新しく見つかった」は、今のまま、この下に出る（components/noah-pin-home.tsx は変えない）。
 * 中身と並びは、サーバーが決める（GET /api/noah/shelf。運営が動かして確かめた物だけ。棚の段の順に続けて並べ、段の中は運営の順）。
 * 閉じている（404）・読めない・載る物が無い時は、何も出さない（ホームは今のまま）。
 * カード: 棚の名前・仕事の名前・何をするか・中の Agent のアイコン（役割の順）・押す所 1 つ。
 *   工程が 1 つのカード: 「始める」で、その道具の入力欄を開く（今まで通り、接続して頼む）。
 *   工程が 2 つ以上のカード: 「中を見る」で、パッケージの中（役割ごとの Agent と順番・人が押す所・各 Agent へ送る物）を開く。続けて動かす「始める」は task 126 の 3.3。
 * 仕事の名前を押すと、どのカードも、パッケージの中を開く。
 * アイコンは、Agent の名前の最初の字と、系列の ID で決まる色（ピンの図解と同じ、ポップな 8 組。lib/noah-pin-diagram.ts の noahPinColors）。
 */
import { useEffect, useRef, useState } from 'react';
import Link from 'next/link';
import { ChevronLeft, ChevronRight, User } from 'lucide-react';
import { NOAH_PACKAGE_TEXT, noahShelfPackageHref, type NoahShelfCard, type NoahShelfCardStep } from '@/lib/noah-shelf-view';
import { noahPinColors } from '@/lib/noah-pin-diagram';
import { useNoahLocale } from './noah-locale';
import styles from './noah-package-row.module.css';

type Shelf = { id: string; name: string; cards: NoahShelfCard[] };

/** 系列の ID から、決まった色の番号を作る（同じ Agent は、いつも同じ色）。 */
function toneOf(id: string) {
  let sum = 0;
  for (const char of id) sum = (sum * 31 + (char.codePointAt(0) ?? 0)) % 9973;
  return sum;
}
/** Agent の名前の最初の 1 字（英字は大文字）。 */
const initialOf = (name: string) => (Array.from(name.trim())[0] ?? '?').toUpperCase();

/** Agent のアイコン（名前の最初の字）。本人の工程は、人の形。読み上げでは、名前を読む。 */
export function NoahPackageAgentIcon({ step }: { step: NoahShelfCardStep }) {
  const { t } = useNoahLocale();
  if (!step.agent) return <span className={styles.icon} data-person="" aria-label={t(NOAH_PACKAGE_TEXT.person)}><User size={15} aria-hidden="true" /></span>;
  const colors = noahPinColors(toneOf(step.agent.id));
  return <span className={styles.icon} style={{ background: colors.blue, color: colors.onBlue }} aria-hidden="true">{initialOf(step.agent.name)}</span>;
}

/** 中の Agent（役割の順）。アイコン・役割の名前を、矢印でつなぐ。 */
export function NoahPackageAgents({ steps }: { steps: NoahShelfCardStep[] }) {
  const { t } = useNoahLocale();
  return <ol className={styles.agents} aria-label={t(NOAH_PACKAGE_TEXT.agents)}>
    {steps.map((step, index) => <li key={`${index}:${step.tool}`} className={styles.agent}>
      {index > 0 && <span className={styles.arrow} aria-hidden="true">→</span>}
      <NoahPackageAgentIcon step={step} />
      <span className={styles.agentText}>
        {step.role && <b>{t(step.role)}</b>}
        <span>{step.agent?.name ?? t(NOAH_PACKAGE_TEXT.person)}</span>
      </span>
    </li>)}
  </ol>;
}

/**
 * deck: スマホのホームの並び（components/noah-deck.tsx）の 1 枚として出す（components/noah-pin-home.tsx が、願いの入口の次に置く）。
 * onEmpty: 読めない・載る物が無いと分かった時（並びに、何も無い 1 枚を残さないため）。
 */
export default function NoahPackageRow({ deck = false, onEmpty }: { deck?: boolean; onEmpty?: () => void } = {}) {
  const { t } = useNoahLocale();
  // loading の間は、列の高さを先に取っておく（読み終わった時に、下の一覧が動かないように）。読めない・載る物が無い時は、何も出さない。
  const [shelves, setShelves] = useState<Shelf[] | 'loading' | 'none'>('loading');
  const list = useRef<HTMLUListElement>(null);
  useEffect(() => {
    const controller = new AbortController();
    void fetch('/api/noah/shelf', { cache: 'no-store', signal: controller.signal }).then(async (response) => {
      const body = response.status === 200 ? await response.json() as { shelves?: Shelf[] } : null;
      if (!controller.signal.aborted) setShelves(Array.isArray(body?.shelves) ? body.shelves : 'none');
    }).catch(() => { if (!controller.signal.aborted) setShelves('none'); });
    return () => controller.abort();
  }, []);
  const cards = (shelves === 'loading' || shelves === 'none' ? [] : shelves).flatMap((shelf) => (Array.isArray(shelf.cards) ? shelf.cards : []).map((card) => ({ card, shelf: shelf.name })));
  const empty = shelves !== 'loading' && !cards.length;
  useEffect(() => { if (empty) onEmpty?.(); }, [empty, onEmpty]);
  const rowClass = deck ? `${styles.row} ${styles.deckRow}` : styles.row;
  if (shelves === 'loading') return <section className={rowClass} aria-busy="true" aria-label={t(NOAH_PACKAGE_TEXT.rowTitle)} data-noah-package-row="loading">
    <div className={styles.head}><div><h2>{t(NOAH_PACKAGE_TEXT.rowTitle)}</h2><p>{t(NOAH_PACKAGE_TEXT.rowLead)}</p></div></div>
    <div className={styles.placeholder} />
  </section>;
  if (!cards.length) return null;
  // PC の、横に送るボタン（スマホは指で送る）。1 枚分ずつ送る。
  const scroll = (direction: 1 | -1) => {
    const element = list.current, first = element?.firstElementChild as HTMLElement | null;
    if (element && first) element.scrollBy({ left: direction * (first.offsetWidth + 12), behavior: 'smooth' });
  };
  return <section className={rowClass} aria-labelledby="noah-package-row-title" data-noah-package-row="">
    <div className={styles.head}>
      <div>
        <h2 id="noah-package-row-title">{t(NOAH_PACKAGE_TEXT.rowTitle)}</h2>
        <p>{t(NOAH_PACKAGE_TEXT.rowLead)}</p>
      </div>
      <div className={styles.nav}>
        <button type="button" onClick={() => scroll(-1)} aria-label={t(NOAH_PACKAGE_TEXT.previous)}><ChevronLeft size={20} aria-hidden="true" /></button>
        <button type="button" onClick={() => scroll(1)} aria-label={t(NOAH_PACKAGE_TEXT.next)}><ChevronRight size={20} aria-hidden="true" /></button>
      </div>
    </div>
    <ul className={styles.list} ref={list} aria-label={t(NOAH_PACKAGE_TEXT.rowLabel)}>
      {cards.map(({ card, shelf }) => <li key={card.id} className={styles.item}><NoahPackageCard card={card} shelf={shelf} /></li>)}
    </ul>
  </section>;
}

function NoahPackageCard({ card, shelf }: { card: NoahShelfCard; shelf: string }) {
  const { t } = useNoahLocale();
  const steps = Array.isArray(card.steps) ? card.steps : [];
  const inside = noahShelfPackageHref(card.id, card.position);
  const chained = steps.filter((step) => step.kind === 'agent').length > 1;
  return <article className={styles.card}>
    <p className={styles.meta}><span>{t(shelf)}</span>{chained && <span className={styles.chain}>{t(NOAH_PACKAGE_TEXT.chain(steps.length))}</span>}</p>
    <h3 className={styles.title}><Link href={inside}>{card.title}</Link></h3>
    <p className={styles.promise}>{card.promise}</p>
    {steps.length > 0 && <NoahPackageAgents steps={steps} />}
    <div className={styles.actions}>
      {chained ? <Link className={styles.start} href={inside}>{t(NOAH_PACKAGE_TEXT.open)}</Link>
        : <Link className={styles.start} href={card.target}>{t(NOAH_PACKAGE_TEXT.start)}</Link>}
    </div>
  </article>;
}
