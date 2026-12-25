'use client';
import Link from 'next/link';
import { noahToolFieldLabel, noahToolFieldText } from '@/lib/noah-agent-explanation';
import { noahDetailGuide } from '@/lib/noah-detail-guide';
import type { NoahLocale } from '@/lib/noah-i18n';
import type { NoahStep } from '@/lib/noah-steps';
import { useNoahLocale } from './noah-locale';
import styles from './noah-detail-top.module.css';

export type NoahDeliveryInfo = {
  /** none: Noah の中では頼めない（受け取る所が無い）。unknown: どこに届くかを、まだ確かめていない。 */
  destination: 'none' | 'work' | 'provider' | 'browser' | 'mac' | 'device' | 'unknown';
  /** 返る物の例。道具の説明や紹介文を入れない。例が無い時は渡さない（「まだ分からない」と出す）。 */
  example?: string;
  /** 例ではなく、道具の定義が返すと言っている項目だけの時（見出しを「返る項目」にする）。 */
  fields?: boolean;
  connect?: boolean;
};

/** 例に入れる字の数と、項目の数（どの画面でも同じ）。 */
const EXAMPLE_MAX = 220, FIELDS_MAX = 4;
type Words = { locale: NoahLocale; t: (text: string) => string };
const joinFields = (labels: readonly string[], { locale, t }: Words) => labels.slice(0, FIELDS_MAX).map((label) => noahToolFieldText(label, locale, t)).join(' · ');

/**
 * 掲載中の Agent の「何がどこに届くか」（R-noah-detail-04）。詳細・送っていくカード・モデルを選ぶ画面・Eve の試す画面が、この 1 つの式を使う。
 * 例にしてよいのは、返る物だけ: 用途の例の返答 → ピンの返る物 → 道具の定義が返す項目（見出しは「返る項目」）。
 * 紹介文と道具の説明では代わりをしない。どれも無い時は example を渡さない（画面が「まだ分からない」と出す）。
 * tool: カードで選んだ道具。その道具の定義が返す項目だけを見る（Agent 全体の例を、1 つの道具の例にしない）。
 * reachable: 偽の時は、Noah の中でつなげるかを、まだ確かめていない（受け取る場所は「まだ分からない」）。
 */
export function noahAgentDelivery(agent: {
  id: string; pin?: { get?: string } | null; explanation?: { steps: readonly NoahStep[] } | null; connect?: { badge: string } | null;
}, { tool = null, connected = false, reachable = true, ...words }: Words & { tool?: string | null; connected?: boolean; reachable?: boolean }): NoahDeliveryInfo {
  const steps = agent.explanation?.steps.filter((step) => step.id.startsWith('tool:')) ?? [];
  const selected = tool ? steps.find((step) => step.label === tool) : steps[0];
  const sample = tool ? undefined : noahDetailGuide(agent.id, words.locale)?.examples[0]?.output || agent.pin?.get;
  const declared = selected?.flow?.outputs?.length ? joinFields(selected.flow.outputs, words) : '';
  const example = (sample || declared).trim().slice(0, EXAMPLE_MAX);
  // つなげない物でも、もうつながっている人は頼める。その人には、今までどおり受け取る場所を出す。
  const destination = !reachable ? 'unknown' : agent.connect?.badge === 'blocked' && !connected ? 'none' : 'work';
  return { destination, ...(example ? { example } : {}), fields: !sample, connect: !connected };
}

/**
 * 道具の定義（JSON Schema）が返すと言っている項目を「返る項目」の文にする。上の段の properties だけを、推測なしで読む
 * （握手で取った定義と同じ決まり。scripts/noah-tool-catalog-refresh.mjs）。項目が無い・読めない形の時は、空の文。
 */
export function noahSchemaDeliveryFields(schema: unknown, words: Words): string {
  if (!schema || typeof schema !== 'object' || Array.isArray(schema)) return '';
  const { properties, required } = schema as { properties?: unknown; required?: unknown };
  if (!properties || typeof properties !== 'object' || Array.isArray(properties)) return '';
  const needed = new Set(Array.isArray(required) ? required.filter((name): name is string => typeof name === 'string') : []);
  const fields = Object.entries(properties as Record<string, unknown>).map(([field, value]) => ({
    field, required: needed.has(field),
    type: value && typeof value === 'object' && typeof (value as { type?: unknown }).type === 'string' ? (value as { type: string }).type : null,
  }));
  // 必須の項目を先に並べる（詳細の「操作の流れと道具」と同じ順）。
  return joinFields([...fields.filter((f) => f.required), ...fields.filter((f) => !f.required)].map(noahToolFieldLabel), words).trim().slice(0, EXAMPLE_MAX);
}

/**
 * 「届くもの」と「受け取る場所」。つなぐボタンがある画面は、押す前に、この部品を出す（R-noah-detail-04）。
 * compact: 狭いカード用（送っていくカード・モデルを選ぶ画面）。「届く物」と「届く先」を 1 行ずつにし、リンクは置かない。
 * here: 偽の時は、この画面には成果が出ない。受け取る場所は「Noahホームの成果のタイムライン」。
 */
export default function NoahDetailDelivery({ info, compact = false, here = true }: { info: NoahDeliveryInfo; compact?: boolean; here?: boolean }) {
  const { t } = useNoahLocale();
  const { destination } = info, example = info.example?.trim();
  return <div className={compact ? `${styles.delivery} ${styles.deliveryCompact}` : styles.delivery} data-noah-delivery={destination}>
    <dl>
      <div data-eye-lock="what" data-noah-delivery-what={!example ? 'unknown' : info.fields ? 'fields' : 'example'}><dt>{t(!example ? '届くもの' : info.fields ? '返る項目' : '届くものの例')}</dt>
        <dd title={compact ? example : undefined}>{example || t('まだ分からない')}</dd></div>
      <div data-eye-lock="where" data-noah-delivery-where={destination}><dt>{t('受け取る場所')}</dt>
        <dd>{destination === 'work' ? (here ? <>
          {t('この画面とホームの')}{compact ? t('成果のタイムライン') : <Link href="/noah#noah-results">{t('成果のタイムライン')}</Link>}
        </> : compact ? t('Noahホームの成果のタイムライン') : <Link href="/noah#noah-results">{t('Noahホームの成果のタイムライン')}</Link>)
          : t(destination === 'none' ? 'Noah の中では受け取れない' :
          destination === 'unknown' ? 'まだ分からない' :
          destination === 'provider' ? '提供元の利用画面' :
          destination === 'browser' ? 'このブラウザの作業画面' :
          destination === 'mac' ? '実行したMacの中' : '実行先の画面')}</dd></div>
    </dl>
    {info.connect && !compact && destination !== 'none' && destination !== 'unknown' && <p>{t('接続後に依頼を送ると、仕事が始まります。')}</p>}
  </div>;
}
