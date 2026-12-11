'use client';

import { useEffect, useState, type ComponentType } from 'react';
import { NOAH_MATERIALS, type NoahMaterial } from '@/lib/noah-shelf';
import { noahExplanationLevelTitle, noahExplanationWithConnection, type NoahExplanation } from '@/lib/noah-agent-explanation';
import { useNoahLocale } from './noah-locale';
import { NoahStepLevels } from './noah-step-levels';
import NoahLoading from './noah-loading';
import styles from './noah-ready.module.css';

/** GET /api/noah/shelf?id= の応答のうち、ここで使う物。explanation（札から作る図）は、審査者か、切り替え NOAH_EXPLAIN_PUBLIC が開いている時だけ返る。 */
type PackageDetail = {
  id: string; title: string; summary: string; familyId: string; tool: string; explanation?: NoahExplanation;
};

const firstSentence = (text: string, locale: string) =>
  new Intl.Segmenter(locale, { granularity: 'sentence' }).segment(text.trim())[Symbol.iterator]().next().value?.segment.trim();

/** 「渡す物 → 返る物」の箱があるか（材料が読めて、道具の一覧だけの説明ではない時）。 */
export function noahExplanationHasIo(explanation: NoahExplanation): boolean {
  return explanation.showMaterials !== false && explanation.ioSummary !== false;
}

/**
 * 「渡す物 → 返る物」の箱。この Agent でできる事の中に出す。大きな表紙を出さない詳細では、名前と主操作のすぐ下へ動かす（仕様書 251 の 3.4）。
 * 箱が無い Agent では、何も出さない。
 */
export function NoahExplanationIo({ explanation, connected = false }: { explanation: NoahExplanation; connected?: boolean }) {
  const { locale, t } = useNoahLocale();
  const flow = noahExplanationWithConnection(explanation, connected);
  if (!noahExplanationHasIo(flow)) return null;
  const materialList = (items: NoahExplanation['consumes']) => items.length ? <ul>{items.map((item) => <li key={item}>{t(NOAH_MATERIALS[item])}</li>)}</ul> : t('なし');
  return <dl className={styles.explanationIo}>
    <div><dt>{t('渡す物')}</dt><dd>{materialList(flow.consumes)}</dd></div>
    <span aria-hidden="true">{locale === 'ar' ? '←' : '→'}</span>
    <div><dt>{t('返る物')}</dt><dd>{materialList(flow.produces)}</dd></div>
  </dl>;
}

/** io: false の時は「渡す物 → 返る物」の箱を出さない（上へ動かした時）。 */
export function NoahExplanationSection({ explanation, summary, summaryJa, connected = false, card = false, io = true }: {
  explanation: NoahExplanation; summary: string; summaryJa?: string | null; connected?: boolean; card?: boolean; io?: boolean;
}) {
  const { locale, t } = useNoahLocale();
  const translated = locale === 'ja' && summaryJa && summaryJa !== summary ? summaryJa : null;
  const intro = firstSentence(translated || summary, locale);
  const flow = noahExplanationWithConnection(explanation, connected);
  const tools = flow.ioSummary === false;
  const steps = flow.steps.map((step) => {
    const secret = step.id.startsWith('connect:') ? /^(.*) を入力$/u.exec(step.label) : null;
    const service = step.id.startsWith('connect:') ? /^(.*) へのアクセスを許可$/u.exec(step.label) : null;
    const label = secret ? t('{name} を入力', { name: secret[1] })
      : service ? t('{name} へのアクセスを許可', { name: service[1] })
      : /^(?:connect|usage):/u.test(step.id) ? t(step.label) : step.label;
    return { ...step, label, reason: step.reason && t(step.reason), waitNote: step.waitNote && t(step.waitNote), note: step.note && (step.id.startsWith('tool:') ? step.note : t(step.note)) };
  });
  return <section className={styles.explanation} data-noah-explanation={flow.showMaterials === false ? 'steps' : flow.ioSummary === false ? 'tools' : 'materials'}>
    <h2>{t(card ? 'このカードでできる事' : 'この Agent でできる事')}</h2>
    {intro && <p className={styles.explanationSummary}>{intro}</p>}
    {translated && <details className={styles.explanationSource}>
      <summary>{t('自動翻訳')} · {t('原文')}</summary><p>{summary}</p>
    </details>}
    {io && <NoahExplanationIo explanation={explanation} connected={connected} />}
    {tools ? <p className={styles.explanationHint}>{t('上から順に進みます。最後の段では、依頼に合う道具を Agent が選んで使います。道具の説明は提供者が書いた文のまま、受け取る項目は道具の定義のままです。')}</p>
      : <p className={styles.explanationHint}>{t('同じ段の工程は並行して進められます。')}</p>}
    <NoahStepLevels steps={steps} flowLabel={tools ? (label) => t(label === '受け取る物' ? '受け取る項目' : label) : t}
      showMaterials={flow.showMaterials === false ? false : tools ? 'flow' : true} chips={tools}
      levelTitle={tools ? (level) => { const title = noahExplanationLevelTitle(level); return title && t(title); } : undefined}
      materialLabel={(material) => t(Object.hasOwn(NOAH_MATERIALS, material) ? NOAH_MATERIALS[material as NoahMaterial] : material)}
      labels={{
      ariaLabel: t('工程の段（横に並ぶ工程は同時に進む）'),
      levelLabel: (level) => t('{level} 段目', { level }),
      kindLabel: t('種類'), kind: { auto: t('Agent の道具'), tap: t('本人が押す'), human: t('本人が行う'), review: t('本人が確かめる') },
      tag: { tap: t('本人が押す'), human: t('本人'), review: t('本人が確かめる') },
      reasonLabel: t('本人が入る理由'), waitsLabel: t('待つ物'), noWaits: t('なし（最初から始められる）'), waitReasonLabel: t('待つ理由'),
      }} />
  </section>;
}

/**
 * 棚のカードの説明。
 * - familyId がある時: 棚のカードから開いた Agent の詳細の中に、そのカードの図を出す（図が返った時だけ）。
 * - familyId が無い時: パッケージの中の画面（/noah/ready/agent?id=pkg:…）。中身は components/noah-package-page.tsx（task 126 の 3.2）、
 *   「このパッケージを始める」と進み具合を足した物が components/noah-package-screen.tsx（3.3）。
 *   頁（app/noah/ready/agent/page.tsx）は、試行の経路の札（main の #221）と、開いた事の数えと一緒に、これを出す。
 */
export function NoahPackageExplanation({ id, familyId, tool }: { id: string; familyId?: string; tool?: string | null }) {
  return familyId ? <NoahPackageDiagram id={id} familyId={familyId} tool={tool} /> : <NoahPackageRoute id={id} />;
}

/**
 * パッケージの中の画面は、開いた時に読む（この file を読む Agent の詳細などへ、パッケージの画面の部品を持ち込まない。
 * パッケージの画面はこの file の図を使うので、ここで先に読むと、読み込みが輪にもなる）。
 */
function NoahPackageRoute({ id }: { id: string }) {
  const { t } = useNoahLocale();
  const [loaded, setLoaded] = useState<{ Screen: ComponentType<{ id: string }> } | 'failed' | null>(null);
  useEffect(() => {
    let live = true;
    import('./noah-package-screen').then((imported) => { if (live) setLoaded({ Screen: imported.default }); }, () => { if (live) setLoaded('failed'); });
    return () => { live = false; };
  }, []);
  if (loaded === 'failed') return <main className={styles.page}><p role="alert">{t('読み込めませんでした。再読込してください。')}</p></main>;
  if (!loaded) return <NoahLoading variant="page" />;
  return <loaded.Screen id={id} />;
}

function NoahPackageDiagram({ id, familyId, tool }: { id: string; familyId: string; tool?: string | null }) {
  const [result, setResult] = useState<{ id: string; value: PackageDetail | null } | null>(null);
  useEffect(() => {
    const controller = new AbortController();
    void fetch(`/api/noah/shelf?${new URLSearchParams({ id })}`, { cache: 'no-store', signal: controller.signal })
      .then(async (response) => response.ok ? await response.json() as PackageDetail : null)
      .then((value) => { if (!controller.signal.aborted) setResult({ id, value }); })
      .catch(() => { if (!controller.signal.aborted) setResult({ id, value: null }); });
    return () => controller.abort();
  }, [id]);

  const pkg = result?.id === id ? result.value : null;
  return pkg?.explanation && pkg.familyId === familyId && (!tool || pkg.tool === tool)
    ? <NoahExplanationSection explanation={pkg.explanation} summary={pkg.summary} card /> : null;
}
