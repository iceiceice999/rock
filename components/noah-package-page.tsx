'use client';
/**
 * パッケージの中の画面（/noah/ready/agent?id=pkg:…。task 126 の 3.2）。ホームの最初の列・棚のカードから開く。
 * 見せる物: 棚・仕事の名前・何をするか・渡す物と受け取る物・役割ごとの Agent と順番・各 Agent へ送る物・あなたが押す所。
 * 中身は GET /api/noah/shelf?id=（棚が見える人に返る。運営の言葉とカードの工程だけ。接続先の host は出ない）。
 * 札から作る図（explanation）は、審査者か、切り替え NOAH_EXPLAIN_PUBLIC が開いている時だけ返り、その時は下に出す（components/noah-agent-explanation.tsx）。
 * 工程が 1 つのカードは「始める」で、その道具の入力欄を開く（今まで通り、接続して頼む）。
 * 工程をつなぐカードは、start を渡した時（components/noah-package-screen.tsx）、下に「このパッケージを始める」を出す（task 126 の 3.3）。
 */
import { useEffect, useState, type ReactNode } from 'react';
import Link from 'next/link';
import { NOAH_MATERIALS, NOAH_SHELVES, type NoahMaterial } from '@/lib/noah-shelf';
import type { NoahExplanation } from '@/lib/noah-agent-explanation';
import { NOAH_PACKAGE_RUN_TEXT, NOAH_PACKAGE_TEXT, NOAH_SHELF_TEXT, type NoahShelfCardStep } from '@/lib/noah-shelf-view';
import { useNoahLocale } from './noah-locale';
import { NoahExplanationSection } from './noah-agent-explanation';
import { NoahPackageAgentIcon } from './noah-package-row';
import base from './noah-service.module.css';
import styles from './noah-ready.module.css';
import row from './noah-package-row.module.css';

type PackageView = {
  id: string; title: string; summary: string; familyId: string; tool: string; explanation?: NoahExplanation;
  give?: string; get?: string; shelf?: string; steps?: NoahShelfCardStep[]; draft?: boolean;
};
/** start に渡す中身（パッケージを動かす所が使う物）。 */
export type NoahPackageStartDetail = { id: string; title: string; steps: NoahShelfCardStep[]; draft?: boolean };

export default function NoahPackagePage({ id, start }: { id: string; start?: (detail: NoahPackageStartDetail) => ReactNode }) {
  const { t } = useNoahLocale();
  const [result, setResult] = useState<{ id: string; value: PackageView | null } | null>(null);
  useEffect(() => {
    const controller = new AbortController();
    void fetch(`/api/noah/shelf?${new URLSearchParams({ id })}`, { cache: 'no-store', signal: controller.signal })
      .then(async (response) => (response.ok ? await response.json() as PackageView : null))
      .then((value) => { if (!controller.signal.aborted) setResult({ id, value }); })
      .catch(() => { if (!controller.signal.aborted) setResult({ id, value: null }); });
    return () => controller.abort();
  }, [id]);
  const pkg = result?.id === id ? result.value : null;
  const steps = Array.isArray(pkg?.steps) ? pkg.steps : [];
  const chained = steps.filter((step) => step.kind === 'agent').length > 1;
  const shelf = NOAH_SHELVES.find((item) => item.id === pkg?.shelf)?.name;
  return <main className={`${base.page} ${styles.page}`} data-noah-agent-id={id}>
    <p className={styles.back}><Link href="/noah">← {t('戻る')}</Link></p>
    {pkg ? <article className={`${styles.detail} ${row.packageDetail}`} data-noah-package={chained ? 'chain' : 'single'}>
      {shelf && <p className={row.meta}><span>{t(shelf)}</span>{chained && <span className={row.chain}>{t(NOAH_PACKAGE_TEXT.chain(steps.length))}</span>}</p>}
      <h1>{pkg.title}</h1>
      <p className={row.summary}>{pkg.summary}</p>
      {(pkg.give || pkg.get) && <dl className={row.io}>
        {pkg.give && <div><dt>{t(NOAH_SHELF_TEXT.give)}</dt><dd>{pkg.give}</dd></div>}
        {pkg.get && <div><dt>{t(NOAH_SHELF_TEXT.get)}</dt><dd>{pkg.get}</dd></div>}
      </dl>}
      {steps.length > 0 && <>
        <h2 className={row.stepsTitle}>{t(NOAH_PACKAGE_TEXT.stepsTitle)}</h2>
        <ol className={row.steps}>{steps.map((step, index) => <NoahPackageStep key={`${index}:${step.tool}`} step={step} index={index} give={pkg.give ?? ''} />)}</ol>
        <p className={row.privacy}>{t(NOAH_PACKAGE_TEXT.privacy)}</p>
      </>}
      {!chained && <div className={row.detailActions}>
        <Link className={row.start} href={`/noah/ready/agent?${new URLSearchParams({ id: pkg.familyId, tool: pkg.tool, from: pkg.id })}`}>{t(NOAH_PACKAGE_TEXT.start)}</Link>
      </div>}
      {chained && start?.({ id: pkg.id, title: pkg.title, steps, ...(pkg.draft ? { draft: true } : {}) })}
      {pkg.explanation && <NoahExplanationSection explanation={pkg.explanation} summary={pkg.summary} card />}
    </article> : <p className={base.empty}>{t(result?.id === id ? '見つかりません。' : '読み込んでいます…')}</p>}
  </main>;
}

/** 工程 1 つ: 何番目・役割・Agent と道具・Agent へ送る物・あなたが押す所。 */
function NoahPackageStep({ step, index, give }: { step: NoahShelfCardStep; index: number; give: string }) {
  const { t } = useNoahLocale();
  const material = (name: NoahMaterial) => t(Object.hasOwn(NOAH_MATERIALS, name) ? NOAH_MATERIALS[name] : name);
  const sends = step.sends.from === 'person' ? t(NOAH_PACKAGE_TEXT.sendsPerson(give))
    : t(NOAH_PACKAGE_TEXT.sendsPrevious(material(step.sends.material), step.sends.pick));
  const press = step.press ? NOAH_PACKAGE_TEXT.press[step.press] : NOAH_PACKAGE_TEXT.press.auto;
  return <li className={row.step}>
    <div className={row.stepHead}>
      <span className={row.stepNumber}>{t(NOAH_PACKAGE_TEXT.stepLabel(index + 1))}</span>
      <span className={row.stepRole}>{step.role ? t(step.role) : material(step.produces)}</span>
    </div>
    <div className={row.stepAgent}>
      <NoahPackageAgentIcon step={step} />
      <span><strong>{step.agent?.name ?? t(NOAH_PACKAGE_TEXT.person)}</strong>{step.agent && <code>{step.tool}</code>}</span>
    </div>
    <dl className={row.stepFacts}>
      <div><dt>{t(NOAH_PACKAGE_TEXT.sendsLabel)}</dt><dd>{sends}</dd></div>
      <div><dt>{t(NOAH_PACKAGE_TEXT.pressLabel)}</dt><dd>{t(press)}</dd></div>
      {step.alternates && step.alternates.length > 0 && <div><dt>{t(NOAH_PACKAGE_RUN_TEXT.alternates)}</dt><dd>{step.alternates.map((item) => item.name).join('・')}</dd></div>}
    </dl>
  </li>;
}
