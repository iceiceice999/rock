'use client';
/**
 * Agent の家系図（指示書 160 の 4.12）。本人（チャット 32、2026-12-03）「あの遺伝子が変異する、あのツリーみたいなのを、
 * あの、なんかそのエージェントのページの下の方に書いて」。
 * 上から 親 → この Agent（横に版の流れ）→ 子 → 孫。親と子ごとに、受け継いだ能力（得意な事と道具）を出す。押すと、その Agent の詳細へ行く。
 * 中身は lib/eve-agent-lineage.ts が、組み合わせファイルの記録だけから作る（推測で線を引かない）。この部品は通信しない。
 * 画面の言葉は Noah の 6 言語の辞書（lib/noah-i18n-lineage.ts）。組み合わせの題と ref は、書いた人の言葉のまま出す。
 * 「遺伝子」「淘汰」は画面に出さない（設計案 1.2）。
 *
 * 種族の顔（本人 2026-12-05「種族はエージェントごと」「何代目、みたいな感じ」「２つのエージェント…が合わさった感じ」。設計は docs/noah/agent-species.md）:
 * cast（lib/noah-lineage-cast.ts）を渡すと、親・この Agent・子・孫の 1 つずつに、点の絵の顔と「種族・何代目」を出す。
 * この Agent には、体と頭をどの親から受け継いだかを、絵（親 ＋ 親 → 子）と文の両方で出す。更新は、姿を変えずに点の数で出す。
 * cast が無い時は、今までどおり文だけの家系図。顔は飾りなので、読み上げには出さない（同じ事を文で書く）。
 */
import type { ReactNode } from 'react';
import Link from 'next/link';
import { useNoahLocale } from './noah-locale';
import NoahCharacterTile from './noah-character';
import NoahWornFace from './noah-worn-face';
import type { EveLineageAbility, EveLineageKinView, EveLineageNodeView, EveLineageParentView, EveLineageView } from '@/lib/eve-agent-lineage';
import { noahLineageFaceKey, type NoahLineageCast, type NoahLineageFace } from '@/lib/noah-lineage-cast';
import { NOAH_PIN_TOPIC_LABELS, type NoahPinTopic } from '@/lib/noah-pins';
import { NOAH_SPECIES, noahSpeciesCharacter, noahSpeciesCharacterOf } from '@/lib/noah-species';
import type { NoahInheritance } from '@/lib/eve-agent-lineage-catalog';
import styles from './noah-agent-lineage.module.css';

type Translate = (source: string, values?: Record<string, string | number>) => string;

/** 版の hash は先頭 8 文字だけ出す（照合は記録の全文で行う）。 */
const short = (version: string) => (/^[a-f0-9]{12,64}$/u.test(version) ? version.slice(0, 8) : version);

function NodeName({ node }: { node: EveLineageNodeView }) {
  const { t } = useNoahLocale();
  if (node.hidden) return <span className={styles.name}>{t('非公開の親')}</span>;
  return node.href ? <Link className={styles.name} href={node.href}>{node.title}</Link> : <span className={styles.name}>{node.title}</span>;
}

/** 姿の呼び名。体と頭が同じ種族なら、その種族の名前。違う種族なら「体の種族 × 頭の種族」。 */
function kindOf(face: NoahLineageFace, t: Translate) {
  const body = t(NOAH_SPECIES[face.bodyOf].name), head = t(NOAH_SPECIES[face.earsOf].name);
  return face.bodyOf === face.earsOf ? body : t('{body} × {head}', { body, head });
}

/** 顔の札（飾り。同じ事は、横の文で書く）。 */
function Face({ face, of, size = 'mini', delay = 0 }: { face: NoahLineageFace;
  /** 顔の鍵（noahLineageFaceKey）。一覧の Agent（部品 p:番号）の時だけ、Agent の番号の印を付ける。 */
  of: string; size?: 'row' | 'mini'; delay?: number }) {
  return <span className={styles.face} aria-hidden="true"><NoahCharacterTile character={noahSpeciesCharacter(face)} size={size} delay={delay} agentId={of.startsWith('p:') ? of.slice(2) : undefined} /></span>;
}

/** 名前と、その横の顔・「種族・何代目」。顔が無い時（cast を渡していない時）は、名前だけ。 */
function Who({ node, face, order, t }: { node: EveLineageNodeView; face: NoahLineageFace | undefined; order: number; t: Translate }) {
  if (!face) return <NodeName node={node} />;
  return <div className={styles.who}>
    <Face face={face} of={noahLineageFaceKey(node)} delay={order * 240} />
    <div className={styles.whoText}>
      <NodeName node={node} />
      <p className={styles.kind}>{t('{kind}・{count} 代目', { kind: kindOf(face, t), count: face.generation })}</p>
      <NoahWornFace agentKey={node.key} />
    </div>
  </div>;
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

function ParentCard({ parent, face, self, order, t }: { parent: EveLineageParentView; face: NoahLineageFace | undefined; self: NoahLineageFace | undefined; order: number; t: Translate }) {
  const tag = parent.recorded ? t('元にした Agent') : parent.relation === 'combination' ? t('元にした組み合わせ') : parent.key.startsWith('eve-part:') ? t('Eve の部品') : t('部品');
  const key = noahLineageFaceKey(parent);
  if (parent.hidden) return <li className={styles.node} data-relation={parent.relation}><NodeName node={parent} /></li>;
  return <li className={styles.node} data-relation={parent.relation} data-missing={parent.missing ? '' : undefined}>
    <span className={styles.tag}>{tag}</span>
    {self?.bodyFrom?.key === key && <span className={styles.role}>{t('体のもと')}</span>}
    {self?.earsFrom?.key === key && <span className={styles.role}>{t('頭のもと')}</span>}
    <Who node={parent} face={face} order={order} t={t} />
    {parent.version && <p className={styles.meta}>
      {t('版 {version}', { version: short(parent.version) })}
      {parent.shape && <> · {t('同じ形の工程 {shared} / {total}', { shared: parent.shape.shared, total: parent.shape.total })}</>}
    </p>}
    {parent.missing && <p className={styles.warn}>{t('この親の記録（組み合わせのファイル）が見つかりません。記録にある名前と版だけを出しています。')}</p>}
    <Abilities abilities={parent.abilities} t={t} />
  </li>;
}

function KinCard({ kin, face, from, order, t }: { kin: EveLineageKinView; face: NoahLineageFace | undefined;
  /** この頁の Agent の顔の鍵（子の札だけ）。子の体・頭が、この Agent から来た時に、そう書く。 */
  from?: string; order: number; t: Translate }) {
  return <li className={styles.node} data-relation={kin.relation}>
    <span className={styles.tag}>{t(kin.relation === 'part' ? '部品として受け継いだ' : 'これを元にした')}</span>
    {from && face?.bodyFrom?.key === from && <span className={styles.role}>{t('この Agent の体を受け継いだ')}</span>}
    {from && face?.earsFrom?.key === from && <span className={styles.role}>{t('この Agent の頭を受け継いだ')}</span>}
    <Who node={kin} face={face} order={order} t={t} />
    {(kin.versions.length > 0 || kin.via) && <p className={styles.meta}>
      {kin.versions.length > 0 && t('受け継いだ版: {versions}', { versions: kin.versions.join('・') })}
      {kin.via && <>{kin.versions.length > 0 && ' · '}{t('{name} から', { name: kin.via.title })}</>}
    </p>}
    <Abilities abilities={kin.abilities} t={t} />
  </li>;
}

/** 姿に出る親の数（docs/noah/agent-genome.md の 4.8）。超えた分も、家系図からは落とさない。 */
const SHOWN_PARENTS = 12;
/** 更新の数だけ並べる点（12 個まで。それより多い時は、数だけ書く）。 */
const PIPS = 12;

/**
 * この Agent の顔の段。左に「親 ＋ 親 → この Agent」の絵（体のもと・頭のもと）、右に名前・種族・何代目・分野・更新の数。
 * 下に、体と頭をどの親から受け継いだかと、同じ混ざり方の数を、文で書く。
 */
function SelfFace({ face, of, faces, agentKey, title, recorded = false, t }: { face: NoahLineageFace; of: string; faces: NoahLineageCast['faces']; agentKey: string; title: string;
  /** 親が、記録から足した物だけの時。「元にした Agent の記録が無い」とは書かない。 */
  recorded?: boolean; t: Translate }) {
  const kind = kindOf(face, t), species = NOAH_SPECIES[face.topic];
  const body = face.bodyFrom ? faces[face.bodyFrom.key] : undefined, head = face.earsFrom ? faces[face.earsFrom.key] : undefined;
  const one = face.bodyFrom && face.earsFrom && face.bodyFrom.key === face.earsFrom.key;
  const updates = face.versions === null ? 0 : Math.max(0, face.versions - 1);
  return <>
    <div className={styles.selfHead}>
      <div className={styles.mix} aria-hidden="true">
        {body && <span className={styles.mixPart}><Face face={body} of={face.bodyFrom!.key} /><small>{t(one ? '体と頭' : '体')}</small></span>}
        {body && head && !one && <span className={styles.plus}>＋</span>}
        {head && !one && <span className={styles.mixPart}><Face face={head} of={face.earsFrom!.key} delay={240} /><small>{t('頭')}</small></span>}
        {(body || head) && <span className={styles.arrow} />}
        <Face face={face} of={of} size="row" delay={480} />
      </div>
      <div className={styles.whoText}>
        <p className={styles.selfName}>{title}</p>
        <p className={styles.kind}>{t('{kind}・{count} 代目', { kind, count: face.generation })}</p>
        <p className={styles.meta}>{t('分野: {topic}', { topic: t(NOAH_PIN_TOPIC_LABELS[face.topic]) })}</p>
        {updates > 0 && <p className={styles.updates}>
          {updates <= PIPS && <span className={styles.pips} aria-hidden="true">{Array.from({ length: updates }, (_, n) => <i key={n} />)}</span>}
          {t('更新 {count} 回', { count: updates })}
        </p>}
        <NoahWornFace agentKey={agentKey} />
      </div>
    </div>
    {!(recorded && !face.bodyFrom) && <p className={styles.origin}>{face.bodyFrom && face.earsFrom
      ? one ? t('体も頭も {name} から受け継ぎました。', { name: face.bodyFrom.title })
        : t('体は {body} から、頭は {head} から受け継ぎました。', { body: face.bodyFrom.title, head: face.earsFrom.title })
      : t('元にした Agent の記録が無いので、{species}（{topic}）のもとの姿です。', { species: t(species.name), topic: t(NOAH_PIN_TOPIC_LABELS[face.topic]) })}</p>}
    {face.sameMix !== null && <p className={styles.origin}>{face.sameMix <= 1
      ? t('この混ざり方（{kind}）は、記録の中でこの Agent だけです。', { kind })
      : t('同じ混ざり方（{kind}）の Agent は、記録の中に {count} 体です。', { kind, count: face.sameMix })}</p>}
  </>;
}

const TOPICS = Object.keys(NOAH_SPECIES) as NoahPinTopic[];
/** 種族の見方（分野ごとの 11 の種族）。閉じた状態で置く。 */
function SpeciesGuide({ t }: { t: Translate }) {
  return <details className={styles.guide}>
    <summary>{t('種族の見方')}</summary>
    <p className={styles.lead}>{t('分野ごとに、種族が 1 つあります。組み合わせて作った Agent は、体を 1 番目の親から、頭を最後の親から受け継ぎます。色は、その Agent の今の分野の色です。親を入れ替えない更新では、姿も代も変わりません。')}</p>
    <ul className={styles.species}>{TOPICS.map((topic) => <li key={topic}>
      <span className={styles.face} aria-hidden="true"><NoahCharacterTile character={noahSpeciesCharacterOf(`noah-species:${topic}`, topic)} size="mini" motion="float" /></span>
      <span><strong>{t(NOAH_SPECIES[topic].name)}</strong><small>{t(NOAH_PIN_TOPIC_LABELS[topic])}</small></span>
    </li>)}</ul>
  </details>;
}

function InheritanceDetails({ value, locale, t }: { value: NoahInheritance; locale: string; t: Translate }) {
  const percent = new Intl.NumberFormat(locale, { style: 'percent', maximumFractionDigits: 1 });
  return <div className={styles.inheritance}>
    <details className={styles.guide}>
      <summary>{t('進化の道すじ')}</summary>
      <ol className={styles.versions}>{value.evolution.map((step) => <li key={step.ref}>
        <strong>{step.title}</strong>
        <small>{t('{count} 代目', { count: step.generation })}</small>
        {step.changed.length > 0 && <small>{step.changed.map((slot) => t(slot)).join(' · ')}</small>}
      </li>)}</ol>
    </details>
    <details className={styles.guide}>
      <summary>{t('どの部位が、どの先祖から')}</summary>
      <dl className={styles.inheritanceRows}>{value.parts.map((part) => <div key={part.slot}>
        <dt>{t(part.label)}</dt><dd>{t(part.animal)} · {part.ancestor}</dd>
      </div>)}</dl>
    </details>
    <details className={styles.guide}>
      <summary>{t('血すじ')}</summary>
      <dl className={styles.inheritanceRows}>{value.ancestry.map((row) => <div key={row.key}>
        <dt>{t(row.label)}</dt><dd>{percent.format(row.share)} ({row.fraction})</dd>
      </div>)}</dl>
    </details>
    <details className={styles.guide}>
      <summary>{t('働く単位と眠っている単位')}</summary>
      <p className={styles.meta}>{t('働いている単位: {count}', { count: value.activeCount })}</p>
      {value.dormant.length > 0 && <ul className={styles.inheritanceUnits}>{value.dormant.map((unit) => <li key={JSON.stringify([unit.key, unit.origin, unit.from])}>
        {unit.key} · {unit.ancestor}
      </li>)}</ul>}
    </details>
  </div>;
}

function Generation({ title, count, self = false, children }: { title: string; count?: number; self?: boolean; children: ReactNode }) {
  return <li className={`${styles.generation}${self ? ` ${styles.self}` : ''}`}>
    <h3>{title}{count !== undefined && <span className={styles.count}>{count}</span>}</h3>
    {children}
  </li>;
}

/**
 * name: その頁が出している Agent の名前（Agent の詳細から渡す）。無ければ記録の題。
 * cast: 種族の顔（lib/noah-lineage-cast.ts）。無ければ、文だけの家系図。
 * merge: 「ほかの Agent と合わせる」（components/noah-gene-merge.tsx）。「親」の近くに置く。設定が閉じている時は渡さない。
 */
export default function NoahAgentLineage({ view, name, cast, inheritance, merge }: { view: EveLineageView; name?: string; cast?: NoahLineageCast | null; inheritance?: NoahInheritance | null; merge?: ReactNode }) {
  const { t, locale } = useNoahLocale();
  const combination = view.self.kind === 'combination';
  const faces = cast?.faces ?? {}, selfKey = noahLineageFaceKey(view.self), selfFace = faces[selfKey];
  const faceOf = (node: EveLineageNodeView) => faces[noahLineageFaceKey(node)];
  // 版の流れは古い順。古い版も同じページで開く（?version=）。
  const newest = view.versions.at(-1)?.version;
  const alone = !view.parents.length && !view.children.length && !view.grandchildren.length && view.versions.length <= 1 && !view.unfilledSteps && !view.cycles.length;
  return <section className={styles.lineage} id="noah-lineage" aria-labelledby="noah-lineage-title" lang={locale} dir={locale === 'ar' ? 'rtl' : 'ltr'} data-noah-lineage="">
    <h2 id="noah-lineage-title">{t('家系図')}</h2>
    {alone ? <>
      {selfFace && <SelfFace face={selfFace} of={selfKey} faces={faces} agentKey={view.self.key} title={name ?? view.self.title} t={t} />}
      <p className={styles.none}>{t('親の記録はありません。この Agent を受け継いだ Agent も、まだありません。')}</p>
      {merge}
      {inheritance && <InheritanceDetails value={inheritance} locale={locale} t={t} />}
    </> : <>
      <p className={styles.lead}>{t('この Agent が、どの Agent から能力を受け継ぎ、どの Agent に受け継がれたかの記録です。記録に無い線は引きません。')}</p>
      <ol className={styles.tree}>
        <Generation title={t('親')} count={view.parents.length}>
          {view.parents.length ? <ul className={styles.nodes}>{view.parents.map((parent, n) => <ParentCard key={`${parent.relation}:${parent.key}:${parent.version}`} parent={parent} face={faceOf(parent)} self={selfFace} order={n} t={t} />)}</ul>
            : <p className={styles.none}>{t(combination ? '元にした Agent の記録はありません。' : '親の記録はありません（単体の Agent）。')}</p>}
          {view.parents.length > SHOWN_PARENTS && <p className={styles.note}>{t('姿に出る親は {count} までです。ほかの親も、記録には全部残っています。', { count: SHOWN_PARENTS })}</p>}
          {merge}
        </Generation>
        <Generation title={t('この Agent')} self>
          {selfFace ? <SelfFace face={selfFace} of={selfKey} faces={faces} agentKey={view.self.key} title={name ?? view.self.title} recorded={view.parents.some((parent) => parent.recorded)} t={t} /> : <p className={styles.selfName}>{name ?? view.self.title}</p>}
          {inheritance && <InheritanceDetails value={inheritance} locale={locale} t={t} />}
          {view.versions.length > 0 && <ol className={styles.versions} aria-label={t('版の流れ')}>
            {view.versions.map((version) => <li key={version.version} className={version.current ? styles.current : undefined} aria-current={version.current ? 'step' : undefined}>
              {version.current ? <strong>{t('版 {version}', { version: version.version })}<span className={styles.now}> · {t(version.version === newest ? '今の版' : '見ている版')}</span></strong>
                : <Link className={styles.versionLink} href={`${view.self.href}?version=${version.version}`}>{t('版 {version}', { version: version.version })}{version.version === newest && <> · {t('今の版')}</>}</Link>}
              {version.changedParts.length > 0 && <small>{t('部品を替えた: {parts}', { parts: version.changedParts.map((part) => part.ref).join('・') })}</small>}
              {version.addedSteps > 0 && <small>{t('工程を {count} 足した', { count: version.addedSteps })}</small>}
              {version.removedSteps > 0 && <small>{t('工程を {count} 減らした', { count: version.removedSteps })}</small>}
            </li>)}
          </ol>}
          {view.unfilledSteps ? <p className={styles.note}>{t('部品がまだ決まっていない工程が {count} あります。親には数えていません。', { count: view.unfilledSteps })}</p> : null}
        </Generation>
        <Generation title={t('子')} count={view.children.length}>
          {view.children.length ? <ul className={styles.nodes}>{view.children.map((kin, n) => <KinCard key={kin.key} kin={kin} face={faceOf(kin)} from={selfFace ? selfKey : undefined} order={n} t={t} />)}</ul>
            : <p className={styles.none}>{t('この Agent を受け継いだ Agent は、まだありません。')}</p>}
        </Generation>
        <Generation title={t('孫')} count={view.grandchildren.length}>
          {view.grandchildren.length ? <ul className={styles.nodes}>{view.grandchildren.map((kin, n) => <KinCard key={kin.key} kin={kin} face={faceOf(kin)} order={n} t={t} />)}</ul>
            : <p className={styles.none}>{t('孫はまだいません。')}</p>}
        </Generation>
      </ol>
      {view.cycles.length > 0 && <p className={styles.warn}>{t('記録が循環しているので、ここで辿るのを止めました: {names}', { names: view.cycles.map((node) => node.title).join('・') })}</p>}
    </>}
    {selfFace && <SpeciesGuide t={t} />}
  </section>;
}
