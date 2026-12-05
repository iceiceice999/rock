'use client';
/**
 * Agent の家系図（指示書 160 の 4.12）。本人（チャット 32、2026-12-03）「あの遺伝子が変異する、あのツリーみたいなのを、
 * あの、なんかそのエージェントのページの下の方に書いて」。
 * 上から 親 → この Agent（横に版の流れ）→ 子 → 孫。親と子ごとに、受け継いだ能力（得意な事と道具）を出す。押すと、その Agent の詳細へ行く。
 * 中身は lib/eve-agent-lineage.ts が、組み合わせファイルの記録だけから作る（推測で線を引かない）。この部品は通信しない。
 * 画面の言葉は Noah の 6 言語の辞書（lib/noah-i18n-lineage.ts）。組み合わせの題と ref は、書いた人の言葉のまま出す。
 * 「遺伝子」「淘汰」は画面に出さない（設計案 1.2）。
 */
import type { ReactNode } from 'react';
import Link from 'next/link';
import { useNoahLocale } from './noah-locale';
import type { EveLineageAbility, EveLineageKinView, EveLineageNodeView, EveLineageParentView, EveLineageView } from '@/lib/eve-agent-lineage';
import styles from './noah-agent-lineage.module.css';

type Translate = (source: string, values?: Record<string, string | number>) => string;

/** 版の hash は先頭 8 文字だけ出す（照合は記録の全文で行う）。 */
const short = (version: string) => (/^[a-f0-9]{12,64}$/u.test(version) ? version.slice(0, 8) : version);

function NodeName({ node }: { node: EveLineageNodeView }) {
  return node.href ? <Link className={styles.name} href={node.href}>{node.title}</Link> : <span className={styles.name}>{node.title}</span>;
}

function Abilities({ abilities, t }: { abilities: readonly EveLineageAbility[]; t: Translate }) {
  if (!abilities.length) return null;
  return <div className={styles.abilities}>
    <span className={styles.abilitiesLabel}>{t('受け継いだ能力')}</span>
    <ul>{abilities.map((ability, n) => <li key={`${ability.capability ?? ''}:${ability.tool ?? ''}:${n}`}>
      <span>{ability.label ? t(ability.label) : ability.capability ?? t('能力の指定なし')}</span>
      {ability.steps > 1 && <small>{t('{count} 工程', { count: ability.steps })}</small>}
      {ability.tool && <small>{t('道具: {tool}', { tool: ability.tool })}</small>}
    </li>)}</ul>
  </div>;
}

function ParentCard({ parent, t }: { parent: EveLineageParentView; t: Translate }) {
  const tag = parent.relation === 'combination' ? t('元にした組み合わせ') : parent.key.startsWith('eve-part:') ? t('Eve の部品') : t('部品');
  return <li className={styles.node} data-relation={parent.relation} data-missing={parent.missing ? '' : undefined}>
    <span className={styles.tag}>{tag}</span>
    <NodeName node={parent} />
    <p className={styles.meta}>
      {t('版 {version}', { version: short(parent.version) })}
      {parent.shape && <> · {t('同じ形の工程 {shared} / {total}', { shared: parent.shape.shared, total: parent.shape.total })}</>}
    </p>
    {parent.missing && <p className={styles.warn}>{t('この親の記録（組み合わせのファイル）が見つかりません。記録にある名前と版だけを出しています。')}</p>}
    <Abilities abilities={parent.abilities} t={t} />
  </li>;
}

function KinCard({ kin, t }: { kin: EveLineageKinView; t: Translate }) {
  return <li className={styles.node} data-relation={kin.relation}>
    <span className={styles.tag}>{t(kin.relation === 'part' ? '部品として受け継いだ' : 'これを元にした')}</span>
    <NodeName node={kin} />
    <p className={styles.meta}>
      {t('受け継いだ版: {versions}', { versions: kin.versions.join('・') })}
      {kin.via && <> · {t('{name} から', { name: kin.via.title })}</>}
    </p>
    <Abilities abilities={kin.abilities} t={t} />
  </li>;
}

function Generation({ title, count, self = false, children }: { title: string; count?: number; self?: boolean; children: ReactNode }) {
  return <li className={`${styles.generation}${self ? ` ${styles.self}` : ''}`}>
    <h3>{title}{count !== undefined && <span className={styles.count}>{count}</span>}</h3>
    {children}
  </li>;
}

/** name: その頁が出している Agent の名前（Agent の詳細から渡す）。無ければ記録の題。 */
export default function NoahAgentLineage({ view, name }: { view: EveLineageView; name?: string }) {
  const { t, locale } = useNoahLocale();
  const combination = view.self.kind === 'combination';
  const alone = !view.parents.length && !view.children.length && !view.grandchildren.length && view.versions.length <= 1 && !view.unfilledSteps && !view.cycles.length;
  return <section className={styles.lineage} id="noah-lineage" aria-labelledby="noah-lineage-title" lang={locale} dir={locale === 'ar' ? 'rtl' : 'ltr'} data-noah-lineage="">
    <h2 id="noah-lineage-title">{t('家系図')}</h2>
    {alone ? <p className={styles.none}>{t('親の記録はありません。この Agent を受け継いだ Agent も、まだありません。')}</p> : <>
      <p className={styles.lead}>{t('この Agent が、どの Agent から能力を受け継ぎ、どの Agent に受け継がれたかの記録です。記録に無い線は引きません。')}</p>
      <ol className={styles.tree}>
        <Generation title={t('親')} count={view.parents.length}>
          {view.parents.length ? <ul className={styles.nodes}>{view.parents.map((parent) => <ParentCard key={`${parent.relation}:${parent.key}:${parent.version}`} parent={parent} t={t} />)}</ul>
            : <p className={styles.none}>{t(combination ? '元にした Agent の記録はありません。' : '親の記録はありません（単体の Agent）。')}</p>}
        </Generation>
        <Generation title={t('この Agent')} self>
          <p className={styles.selfName}>{name ?? view.self.title}</p>
          {view.versions.length > 0 && <ol className={styles.versions} aria-label={t('版の流れ')}>
            {view.versions.map((version) => <li key={version.version} className={version.current ? styles.current : undefined} aria-current={version.current ? 'step' : undefined}>
              <strong>{t('版 {version}', { version: version.version })}{version.current && <span className={styles.now}> · {t('今の版')}</span>}</strong>
              {version.changedParts.length > 0 && <small>{t('部品を替えた: {parts}', { parts: version.changedParts.map((part) => part.ref).join('・') })}</small>}
              {version.addedSteps > 0 && <small>{t('工程を {count} 足した', { count: version.addedSteps })}</small>}
              {version.removedSteps > 0 && <small>{t('工程を {count} 減らした', { count: version.removedSteps })}</small>}
            </li>)}
          </ol>}
          {view.unfilledSteps ? <p className={styles.note}>{t('部品がまだ決まっていない工程が {count} あります。親には数えていません。', { count: view.unfilledSteps })}</p> : null}
        </Generation>
        <Generation title={t('子')} count={view.children.length}>
          {view.children.length ? <ul className={styles.nodes}>{view.children.map((kin) => <KinCard key={kin.key} kin={kin} t={t} />)}</ul>
            : <p className={styles.none}>{t('この Agent を受け継いだ Agent は、まだありません。')}</p>}
        </Generation>
        <Generation title={t('孫')} count={view.grandchildren.length}>
          {view.grandchildren.length ? <ul className={styles.nodes}>{view.grandchildren.map((kin) => <KinCard key={kin.key} kin={kin} t={t} />)}</ul>
            : <p className={styles.none}>{t('孫はまだいません。')}</p>}
        </Generation>
      </ol>
      {view.cycles.length > 0 && <p className={styles.warn}>{t('記録が循環しているので、ここで辿るのを止めました: {names}', { names: view.cycles.map((node) => node.title).join('・') })}</p>}
    </>}
  </section>;
}
