'use client';
/**
 * 係の顔を描く（lib/noah-character.ts の点の絵）。Noah のマスコット「点のトラ」と同じ、1 色の点の絵。目と口は、点を抜いた穴。
 * まばたきは、穴を一瞬ふさぐ。話す動きは、口の穴を開け閉めする。性格の違いは、動きで出す（顔の絵・ハート・きらきらは足さない）。
 * 色は、今あるポップな 8 組（noahPinColors）の、ベースの面とメインの形。
 * 種族の顔（lib/noah-species.ts。一覧の Agent と家系図）は、分野の色を自分で持つ（character.colors）。その時は、その色で描く。
 */
import { useMemo, type CSSProperties } from 'react';
import type { NoahAgentCard } from '@/lib/noah-agent-cards';
import { NOAH_CHARACTER_H, NOAH_CHARACTER_W, NOAH_DOOR_SPRITE, NOAH_TEMPER_VIEW, noahTemperOf, type NoahCharacter, type NoahMotion, type NoahSprite } from '@/lib/noah-character';
import { noahPinTopic } from '@/lib/noah-pins';
import { noahSpeciesCharacterOf } from '@/lib/noah-species';
import { useNoahLocale } from './noah-locale';
import wish from './noah-wish.module.css';
import { noahPinColors } from '@/lib/noah-pin-diagram';
import { tigerSprite } from '@/lib/noah-tiger-game';
import styles from './noah-character.module.css';

const dots = (sprite: NoahSprite, mark: string) => sprite.flatMap((row, y) => row.split('').flatMap((dot, x) => (dot === mark ? [`M${x} ${y}h1v1h-1z`] : []))).join('');

/** 点の絵を 1 枚描く。色は currentColor（親の color）。 */
export function NoahDots({ sprite, fills = [], blink = [], className, label }: {
  sprite: NoahSprite;
  /** ふさぐ点の組（まばたき・口）。className で動きを付ける。 */
  fills?: { points: [number, number][]; className: string }[];
  blink?: [number, number][]; className?: string; label?: string;
}) {
  const width = sprite[0]?.length ?? NOAH_CHARACTER_W, height = sprite.length || NOAH_CHARACTER_H;
  const body = useMemo(() => dots(sprite, '#'), [sprite]);
  const board = useMemo(() => dots(sprite, 'b'), [sprite]);
  return <svg className={className} viewBox={`0 0 ${width} ${height}`} shapeRendering="crispEdges" role={label ? 'img' : undefined} aria-label={label} aria-hidden={label ? undefined : true}>
    <path d={body} fill="currentColor" />
    {board && <path d={board} fill="currentColor" opacity=".38" />}
    {blink.length > 0 && <g className={styles.blink}>{blink.map(([x, y]) => <rect key={`${x}-${y}`} x={x} y={y} width="1" height="1" fill="currentColor" />)}</g>}
    {fills.map((fill) => <g key={fill.className} className={fill.className}>{fill.points.map(([x, y]) => <rect key={`${x}-${y}`} x={x} y={y} width="1" height="1" fill="currentColor" />)}</g>)}
  </svg>;
}

/** 係 1 人の、色の付いた札。motion は性格の動き。resting は、眠っている（冬眠・化石）時。 */
export default function NoahCharacterTile({ character, motion = 'float', resting = false, size = 'row', delay = 0, label, agentId }: {
  character: NoahCharacter; motion?: NoahMotion; resting?: boolean;
  /** row = 横に並べる小さな札、page = 全画面の 1 枚、mini = 行の中の印。 */
  size?: 'row' | 'page' | 'mini'; delay?: number; label?: string;
  /** Agent の姿として出す時の、Agent の番号（Eye で決めた姿を当てる印）。 */
  agentId?: string;
}) {
  // 種族の顔は、分野の色（character.colors）。ほかの顔は、今までどおり 8 組の色。
  const pop = noahPinColors(character.tone);
  const colors = character.colors ?? { ground: pop.bg1, color: pop.blueM };
  const style = { '--character-ground': colors.ground, '--character-color': colors.color, '--character-delay': `${delay}ms` } as CSSProperties;
  return <span className={styles.tile} data-size={size} data-noah-agent-face={agentId} data-species={character.colors ? '' : undefined} data-resting={resting ? '' : undefined} style={style}>
    <NoahDots sprite={character.sprite} label={label} className={`${styles.art} ${resting ? '' : styles[motion]}`}
      blink={resting ? [] : character.eyes}
      fills={resting ? [{ points: character.eyes, className: styles.closed }] : motion === 'talk' ? [{ points: character.mouth, className: styles.mouth }] : []} />
  </span>;
}

/** 外の入口の札（扉の絵）。係ではなく、外のサービスへ出る戸口。 */
export function NoahDoorTile({ size = 'row', delay = 0 }: { size?: 'row' | 'mini'; delay?: number }) {
  return <span className={styles.tile} data-size={size} data-door="" style={{ '--character-delay': `${delay}ms` } as CSSProperties}>
    <NoahDots sprite={NOAH_DOOR_SPRITE} className={styles.art} />
  </span>;
}

const TIGER = tigerSprite();
const TIGER_EYES: [number, number][] = [[17, 2], [19, 2]];
/** Noah のマスコット「点のトラ」。願いの入口で、スケボーに乗って待っている。 */
export function NoahTiger({ label }: { label?: string }) {
  return <span className={styles.tiger}><NoahDots sprite={TIGER} blink={TIGER_EYES} label={label} className={styles.tigerArt} /></span>;
}

/**
 * 一覧の Agent の、顔と性格。性格は、Noah が持っている事実（接続している人数・道具の数・1 回で接続できるか・動く事を確かめたか・動く場所）から決め、その事実を横に書く。
 * 作り話の性格は付けない（lib/noah-character.ts の noahTemperOf）。
 * 顔は、分野ごとの種族の顔（lib/noah-species.ts。本人 2026-12-05「種族はエージェントごと」「ジャンルで」）。
 */
export function NoahCardPersona({ card }: { card: NoahAgentCard }) {
  const { t } = useNoahLocale();
  const extra = card as NoahAgentCard & { section?: 'ran' | 'new' | null; tools?: number | null };
  const { temper, fact } = noahTemperOf({ users: card.users, tools: extra.tools, oneTap: card.oneTap, section: extra.section, run: card.run, external: card.external });
  const view = NOAH_TEMPER_VIEW[temper];
  return <p className={wish.persona} data-noah-persona={temper}>
    <NoahCharacterTile character={noahSpeciesCharacterOf(card.id, card.topic ?? noahPinTopic(card.name, card.summary ?? ''))} motion={view.motion} size="mini" />
    <span><strong>{t(view.label)}</strong><small>{t(fact.text, fact.count === undefined ? undefined : { count: fact.count })}</small></span>
  </p>;
}
