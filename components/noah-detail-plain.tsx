'use client';
/**
 * Agent の詳細の、見ただけでやる事がわかる部分。上から「こんな事を頼めます」（道具ごとの説明と要る情報）・「使い方」（3 つ）・「安全のために」。
 * 本人 2026-11-28「ちゃんとした大手のサイトみたいに見ただけで特に説明なくともやることがわかるような UIUX にして」「そういうレポジトリない？」。
 * 並びの参考: Flathub のアプリの頁（flathub-infra/website、Apache-2.0）の「大きい操作 1 つ → 数字の札 → 中身」、
 * Docker MCP Hub の「Use cases」（道具を、する事の文で並べる）、Chrome ウェブストアの「プライバシー」。コードは借りていない。
 * 道具の説明は、提供者が書いた文のまま（spec-74）。日本語の道具名は、道具の札（0060）が本番に入った後、工程の名前として届く。
 */
import { useId, type MouseEvent } from 'react';
import type { NoahStep, NoahStepExample } from '@/lib/noah-steps';
import { NOAH_DETAIL_DEFINITIONS_ID, noahPlainExampleField, noahPlainNeedsLine, noahPlainUses, type NoahPlainUse } from '@/lib/noah-detail-plain';
import { useNoahLocale } from './noah-locale';
import styles from './noah-detail-plain.module.css';

const SHOWN = 4;

function Needs({ needs }: { needs: readonly string[] }) {
  const { t } = useNoahLocale();
  const { required, optional } = noahPlainNeedsLine(needs);
  return <p className={styles.needs}>{t('要る情報')}: {required.length > 0
    ? <>{required.join('・')}{optional > 0 && t('（ほかに任意 {count} 個）', { count: optional })}</>
    : t('なし（任意 {count} 個）', { count: optional })}</p>;
}

/** 「頼むとこう返る」（仕様書 251 の 3.2）。運営が本番で 1 回動かして確かめた入力と、成果にあった物だけ。作った例は出さない。 */
function Example({ example, connected, onTry }: { example: NoahStepExample; connected: boolean; onTry?: () => void }) {
  const { t, locale } = useNoahLocale();
  // 確かめ方の文（evidence）は、運営が日本語だけで書いた物。日本語の画面だけに出す。
  // 成果にあった語のどれか。日本語は「A」か「B」、ほかの言葉は、その言葉の「または」の並べ方。
  const words = example.expectWords;
  const expect = !words?.length ? null : locale === 'ja' ? words.join('」か「') : new Intl.ListFormat(locale, { type: 'disjunction' }).format(words);
  const evidence = locale === 'ja' && example.evidence ? /[。.!?！？]$/u.test(example.evidence) ? example.evidence : `${example.evidence}。` : null;
  return <div className={styles.example}>
    <h4>{t('頼むとこう返る')}</h4>
    <p>{t('入れた物: {input}', { input: example.inputText })}</p>
    {/* 返った成果の全文は残していない。成果にあった語（表の expect を人の言葉にした物）と、確かめ方の文（evidence）だけを出す。 */}
    {expect ? <p>{t('返った物: 成果に「{expect}」がありました。', { expect })}{evidence && <> {evidence}</>}</p>
      : evidence && <p>{t('返った物: {evidence}', { evidence })}</p>}
    <p className={styles.exampleNote}>{example.ranAt ? t('運営が {date} に本番で 1 回動かして確かめた例です。', { date: example.ranAt }) : t('運営が本番で 1 回動かして確かめた例です。')}</p>
    {onTry && (connected
      ? <button type="button" className={styles.exampleAction} onClick={onTry}>{t('この例で試す')}</button>
      : <p className={styles.exampleNote}>{t('接続すると、この例で試せます。')}</p>)}
  </div>;
}

/** 「ほかに N 個」: 下の「開発者向けの定義」（閉じている <details>）を開いてから、そこへ動く。 */
function openDefinitions(event: MouseEvent<HTMLAnchorElement>) {
  const target = document.getElementById(NOAH_DETAIL_DEFINITIONS_ID) ?? document.getElementById('noah-detail-more');
  if (!target) return;
  event.preventDefault();
  for (let node: HTMLElement | null = target; node; node = node.parentElement?.closest('details') ?? null) if (node instanceof HTMLDetailsElement) node.open = true;
  target.scrollIntoView({ block: 'start' });
}

/** 「この例で試す」で選ぶ道具と、入れる値。押しただけでは送らない（本人が「頼む」を押した時だけ送る）。 */
export type NoahPlainTry = { tool: string; field: string; input: string };

export default function NoahDetailPlain({ steps, signedIn, connected = false, uses: showUses = true, onTry }: {
  steps?: readonly NoahStep[]; signedIn: boolean; connected?: boolean; uses?: boolean;
  /** 渡された時だけ、見本に「この例で試す」（つながっていない時は「接続すると、この例で試せます。」）を出す。 */
  onTry?: (example: NoahPlainTry) => void;
}) {
  const { t, locale } = useNoahLocale();
  const id = useId();
  const uses = showUses ? noahPlainUses(steps) : [];
  const japanese = locale === 'ja';
  // 日本語の画面では、使う人に向けた言葉（規則に通った物）を出す。無い道具は、同梱の訳の 1 行。提供者の元の文は、下の「操作の流れと道具」にそのまま出る（spec-74）。
  const shown = uses.slice(0, SHOWN);
  const plain = (use: NoahPlainUse) => japanese && use.nameJa && use.plainJa;
  const rewritten = shown.some(plain), translated = japanese && shown.some((use) => use.textJa);
  const tryOf = (use: NoahPlainUse) => {
    const field = use.tool ? noahPlainExampleField(use.example) : null;
    return onTry && use.tool && field ? () => onTry({ tool: use.tool!, ...field }) : undefined;
  };
  const flow = [
    [t(connected ? '接続済み' : '「接続」を押す'), !connected && t(signedIn ? 'すぐにつながります。' : '初めての時は、パスキーで登録します。')],
    [t('やる事を選んで、要る情報を入れる'), t('入れた内容だけが、この Agent へ送られます。')],
    [t('結果がこの画面に出る'), t('結果は「仕事」に残り、保存もできます。')],
  ] as const;
  return <>
    {uses.length > 0 && <section className={styles.section} aria-labelledby={`${id}-uses`}>
      <h2 id={`${id}-uses`}>{t('こんな事を頼めます')}</h2>
      <div className={styles.uses}>{shown.map((use) => <article key={use.key} className={styles.use}>
        {plain(use) ? <>
          <h3 title={use.name}>{use.nameJa}</h3>
          <p>{use.plainJa}</p>
          {use.needs.length > 0 && <Needs needs={use.needsJa ?? use.needs} />}
        </> : <>
          {use.name && <h3>{use.name}</h3>}
          {japanese && use.textJa ? <p title={use.text}>{use.textJa}</p> : use.text && <p>{use.text}</p>}
          {use.needs.length > 0 && <Needs needs={japanese ? use.needsJa ?? use.needs : use.needs} />}
        </>}
        {use.example && <Example example={use.example} connected={connected} onTry={tryOf(use)} />}
      </article>)}</div>
      {rewritten ? <p className={styles.source}>{t('説明は Noah が書き直しました。提供者が書いた元の文は、下の「操作の流れと道具」にあります。')}</p>
        : translated && <p className={styles.source}>{t('説明は自動翻訳です。提供者が書いた元の文は、下の「操作の流れと道具」にあります。')}</p>}
      {uses.length > SHOWN && <a className={styles.more} href={`#${NOAH_DETAIL_DEFINITIONS_ID}`} onClick={openDefinitions}>{t('ほかに {count} 個（下の「操作の流れと道具」）', { count: uses.length - SHOWN })}</a>}
    </section>}
    <section className={styles.section} aria-labelledby={`${id}-how`}>
      <h2 id={`${id}-how`}>{t('使い方')}</h2>
      {/* 札は番号（1・2・3）。読み上げは <ol> の番号と重なるので、札は読ませない（仕様書 251 の 3.5）。 */}
      <ol className={`${styles.steps} ${styles.numbered}`}>{flow.map(([title, note], index) => <li key={index}>
        <span className={`${styles.flowLabel} ${styles.stepNumber}`} aria-hidden="true">{index + 1}</span><strong>{title}</strong>{note && <span>{note}</span>}
      </li>)}</ol>
    </section>
  </>;
}

export function NoahDetailSafety({ host, provider }: { host: string | null; provider: string }) {
  const { t } = useNoahLocale();
  const id = useId();
  return <section className={styles.section} aria-labelledby={`${id}-safe`}>
    <h2 id={`${id}-safe`}>{t('安全のために')}</h2>
    <ul className={styles.safety}>
      {host && <li data-eye-lock="destination">{t('入力は {host} へ送られます。Noah が送るのは、あなたが入力した内容だけです。', { host })}</li>}
      <li>{t('Noah が作った物ではありません（提供: {provider}）。', { provider })}</li>
      <li>{t('つないだ後も、いつでもやめられます。')}</li>
    </ul>
  </section>;
}
