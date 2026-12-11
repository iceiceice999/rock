'use client';
import { NoahText, useNoahLocale } from '@/components/noah-locale';


import { useEffect, useRef, useState, type ComponentProps, type ReactNode } from 'react';
import NoahDetailTemplate from './noah-detail-template';
import overview from './noah-detail-overview.module.css';
import plain from './noah-detail-plain.module.css';
import styles from './noah-project-detail.module.css';

type Workspace = { id: string; label: string; content: ReactNode; fragmentKey?: string };
type Props = Omit<ComponentProps<typeof NoahDetailTemplate>, 'requestForm' | 'facts' | 'explain'> & {
  facts: readonly string[];
  example?: string;
  inlineOperation?: ReactNode;
  uses?: readonly { name: string; description: string }[];
  steps?: readonly string[];
  safety?: readonly string[];
  workspace?: Workspace;
};

export default function NoahGuidedDetail({
  facts, example, intro, uses, steps, safety, workspace, inlineOperation, children, ...detail
}: Props) {
  const { t } = useNoahLocale();
  const [open, setOpen] = useState(false);
  const section = useRef<HTMLDivElement>(null);
  const focusRequested = useRef(false);
  const workspaceId = workspace?.id;
  const fragmentKey = workspace?.fragmentKey;

  useEffect(() => {
    if (!workspaceId) return;
    function revealFragment() {
      const fragment = window.location.hash.slice(1);
      if (fragment === workspaceId || (fragmentKey && new URLSearchParams(fragment).has(fragmentKey))) {
        focusRequested.current = true;
        setOpen(true);
      }
    }
    revealFragment();
    window.addEventListener('hashchange', revealFragment);
    return () => window.removeEventListener('hashchange', revealFragment);
  }, [workspaceId, fragmentKey]);

  function focusWorkspace() {
    section.current?.focus({ preventScroll: true });
    section.current?.scrollIntoView({ block: 'start' });
  }

  useEffect(() => {
    if (open && focusRequested.current) {
      focusRequested.current = false;
      focusWorkspace();
    }
  }, [open]);

  function openWorkspace() {
    if (open) {
      focusWorkspace();
      return;
    }
    focusRequested.current = true;
    setOpen(true);
  }

  return <NoahDetailTemplate {...detail}
    // 「こんな事を頼めます」（uses）と同じ物を「こんな用途に使えます」に並べない（仕様書 251 の 3.3）。用途の例を別に持つ時だけ渡す。
    usageCases={detail.usageCases}
    listingInfo={<>
      {safety?.length ? <section className={plain.section} aria-label={t('安全のために')}>
        <h2><NoahText text={"安全のために"} /></h2>
        <ul className={plain.safety}>{safety.map((note, index) => <li key={index}>{note}</li>)}</ul>
      </section> : null}
      {detail.listingInfo}
    </>}
    action={workspace ? <button type="button" className={styles.primary} aria-expanded={open} aria-controls={workspace.id} onClick={openWorkspace}>{workspace.label}</button> : detail.action}
    facts={facts.length > 0 && <ul aria-label={t('利用条件')}>{facts.map(fact => <li key={fact}>{fact}</li>)}</ul>}
    intro={<>{intro}{example && <section className={overview.starter} aria-label={t('依頼例')}>
      <h2><NoahText text={"依頼例"} /></h2>
      <p>{example}</p>
      {workspace && <button type="button" className={overview.starterAction} onClick={openWorkspace}>{workspace.label}</button>}
    </section>}</>}
    requestForm={<>{inlineOperation}{workspace && <div className={styles.toolInput} hidden={!open} id={workspace.id} ref={section} tabIndex={-1}>
      {open && workspace.content}
    </div>}</>}
    explain={<>
      {uses?.length ? <section className={plain.section} aria-label={t('こんな事を頼めます')}>
        <h2><NoahText text={"こんな事を頼めます"} /></h2>
        <div className={plain.uses}>{uses.map(use => <article className={plain.use} key={use.name}><h3>{use.name}</h3><p>{use.description}</p></article>)}</div>
      </section> : null}
      {steps?.length ? <section className={plain.section} aria-label={t('使い方')}>
        <h2><NoahText text={"使い方"} /></h2>
        {/* 札は番号。読み上げは <ol> の番号と重なるので読ませない（仕様書 251 の 3.5）。 */}
        <ol className={`${plain.steps} ${plain.numbered}`}>{steps.map((step, index) => <li key={index}><span className={`${plain.flowLabel} ${plain.stepNumber}`} aria-hidden="true">{index + 1}</span><strong>{step}</strong></li>)}</ol>
      </section> : null}
    </>}
    detailsLabel={detail.detailsLabel ?? t('操作の流れと道具')}
  >{children}</NoahDetailTemplate>;
}
