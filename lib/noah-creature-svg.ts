/**
 * Agent の姿（合成獣）を絵にする。本人の指示 2026-12-05 18:20・19:05。設計は docs/noah/agent-genome.md。文字列（SVG）を返すだけ。通信も保存もしない。
 *
 * 本人の言葉:
 * 「ドット絵がすぎるから写真のこれぐらいの粒度にして」
 * 「apenftみたいに柄とか背景とか装飾品も組み合わせた方がいいのかも」
 *
 * 決まり（Claude の案）:
 * - 絵は式だけで描く。同じ姿・同じ飾りなら、いつも同じ絵。動物を 1 枚ずつ描かないので、種を足しても絵を描き足さなくてよい。
 * - 部位は、その部位をくれた先祖の種の形で描く。よその先祖から来た部位は、その先祖の色を少し混ぜる（どこから来たかを、色でも見分けられる）。
 * - 血が薄い種の部位は、小さく・うすく描く。血が少しずつ変われば、絵も少しずつ変わる。
 * - 代を重ねるほど、少し大きく描く。
 * - 飾りは、姿（進化）とは別の層。実績で身に着く（式は lib/noah-agent-worth.ts）。
 *
 * 絵は Noah 独自の物。他社のキャラクターの絵は使わない。
 */
import { noahFractionNumber, noahGenomeLine, noahSha256 } from './noah-genome.ts';
import {
  NOAH_FAMILY_VIEW, noahColorLab, noahCreatureSpecies, noahMeanColor, noahMixColor, noahShiftHue, noahTopicFamily,
  type NoahBackKind, type NoahCoat, type NoahEarKind, type NoahEyeKind, type NoahFaceDetail, type NoahHornKind, type NoahLeg, type NoahMuzzle, type NoahPatternKind, type NoahPlan, type NoahSlot, type NoahTailKind,
} from './noah-creature-dex.ts';
import { noahPhenotypeParts, type NoahMark, type NoahPhenotype, type NoahPhenotypePart, type NoahTone } from './noah-creature.ts';

const INK = '#2a2130';
const WHITE = '#ffffff';
const GROUND = 106;

// ---------------------------------------------------------------------------
// 飾り（実績で身に着く物）
// ---------------------------------------------------------------------------

/** 飾り。どれも 0 = 無し。段が上がるほど、良い物。 */
export type NoahGear = {
  /**
   * はちまき（同じ分野の中での順位）。1 = 白、2 = 赤（結び目つき）、3 = 金（結び目と星つき）。
   * 冠にはしない。Noah には、利用者が 1 人 1 票で付ける「王冠」がもうあり、まぎらわしいため（components/noah-agent-feedback.tsx）。
   */
  rank?: 0 | 1 | 2 | 3;
  /** メダル（節目）。1 = 銅、2 = 銀、3 = 金。 */
  medal?: 0 | 1 | 2 | 3;
  /** えりまき（続けて使う人の多さ）。1〜3。 */
  scarf?: 0 | 1 | 2 | 3;
  /** 持ち物（その分野の道具。確かめられた実績が 1 回でもあれば持つ）。 */
  item?: boolean;
  /** 後光（先祖の実績。親から受け継いだ印）。1〜3。 */
  aura?: 0 | 1 | 2 | 3;
  /** わく（珍しさ）。1 = 銅、2 = 銀、3 = 金。 */
  frame?: 0 | 1 | 2 | 3;
};

// ---------------------------------------------------------------------------
// 色
// ---------------------------------------------------------------------------

type Role = 'body' | 'light' | 'mark' | 'accent';
/** 色あい（生まれつき）を、色に掛ける。 */
function toned(hex: string, tone: NoahTone, role: Role): string {
  switch (tone) {
    case 'deep': return noahMixColor(hex, INK, role === 'light' ? 0.08 : 0.26);
    case 'pale': return noahMixColor(hex, WHITE, role === 'light' ? 0.3 : 0.42);
    case 'odd': return role === 'body' ? noahShiftHue(hex, 150, 0.1, 0.84) : role === 'accent' || role === 'mark' ? noahShiftHue(hex, 150) : hex;
    case 'gold': return role === 'body' ? '#f2c230' : role === 'light' ? '#fdf0b8' : role === 'mark' ? '#b8780a' : '#e89a1c';
    default: return hex;
  }
}
/** 模様の色が体の色に近すぎる時は、見えるように明るさをずらす。 */
function visible(mark: string, body: string): string {
  const a = noahColorLab(mark)[0], b = noahColorLab(body)[0];
  if (Math.abs(a - b) >= 0.16) return mark;
  return b > 0.6 ? noahMixColor(mark, INK, 0.5) : noahMixColor(mark, WHITE, 0.55);
}

// ---------------------------------------------------------------------------
// 姿 → 描くための数
// ---------------------------------------------------------------------------

type Look = {
  plan: NoahPlan; bodyLen: number; bodyTall: number; neck: number;
  head: 'round' | 'wide' | 'long'; headSize: number; muzzle: NoahMuzzle; face: NoahFaceDetail;
  ears: NoahEarKind; earSize: number; horns: NoahHornKind; hornSize: number;
  eyes: NoahEyeKind; coat: NoahCoat;
  fore: NoahLeg; hind: NoahLeg; legLen: number;
  tail: NoahTailKind; tailSize: number; back: NoahBackKind; backSize: number;
  pattern: NoahPatternKind; amount: number; mark: NoahMark;
  /** 色: 体・おなかと口元・模様。部位ごとの色（顔・耳・足・しっぽ・背中）と、その差し色。 */
  c1: string; belly: string; markC: string;
  headC: string; headAccent: string; earC: string; earIn: string; hornC: string;
  legC: string; footC: string; tailC: string; tailAccent: string; backC: string; wingC: string;
  id: string; random: () => number;
};

/** 模様の置き方に使う、いつも同じ並びの数（hash から決まる）。 */
function wobble(hash: string) {
  let state = Number.parseInt(hash.slice(0, 8), 16) >>> 0;
  return () => { state = (state + 0x6d2b79f5) >>> 0; let t = state; t = Math.imul(t ^ (t >>> 15), t | 1); t ^= t + Math.imul(t ^ (t >>> 7), t | 61); return ((t ^ (t >>> 14)) >>> 0) / 4294967296; };
}

function lookOf(phenotype: NoahPhenotype): Look {
  const parts = Object.fromEntries(noahPhenotypeParts(phenotype).map((part) => [part.slot, part])) as Record<NoahSlot, NoahPhenotypePart>;
  const of = (slot: NoahSlot) => parts[slot].species;
  const tone = (slot: NoahSlot) => parts[slot].innate.tone;
  const strength = (slot: NoahSlot) => parts[slot].strength;
  const bodyColor = (slot: NoahSlot) => toned(of(slot).c1, tone(slot), 'body');
  // 体の色: 色をくれた先祖の色を土台に、血が薄いほど、先祖みんなの色の平均へ寄せる（最大で半分）。
  const mean = noahMeanColor(phenotype.lines.map((item) => ({ color: toned(noahCreatureSpecies(item.innate.species).c1, item.innate.tone, 'body'), weight: noahFractionNumber(item.share) })));
  const c1 = noahMixColor(bodyColor('color1'), mean, 0.5 * (1 - parts.color1.share));
  // よその先祖から来た部位は、その先祖の体の色を少し混ぜる。
  const tint = (slot: NoahSlot) => (parts[slot].line === parts.color1.line ? c1 : noahMixColor(c1, bodyColor(slot), 0.45));
  const belly = toned(of('color2').c2, tone('color2'), 'light');
  const legKinds = of('legs');
  return {
    plan: of('body').plan, bodyLen: of('body').bodyLen, bodyTall: of('body').bodyTall * parts.body.innate.body, neck: of('body').neck * (0.7 + 0.3 * strength('body')),
    head: of('head').head, headSize: of('head').headSize * parts.head.innate.head * (0.9 + 0.1 * strength('head')), muzzle: of('head').muzzle, face: of('head').face,
    ears: of('ears').ears, earSize: of('ears').earSize * parts.ears.innate.ear * strength('ears'),
    horns: of('horns').horns, hornSize: of('horns').hornSize * parts.horns.innate.horn * strength('horns'),
    eyes: of('eyes').eyes, coat: of('coat').coat,
    fore: legKinds.fore, hind: legKinds.hind, legLen: legKinds.legLen * (0.8 + 0.2 * strength('legs')),
    tail: of('tail').tail, tailSize: of('tail').tailSize * parts.tail.innate.tail * strength('tail'),
    back: of('back').back, backSize: of('back').backSize * strength('back'),
    pattern: of('pattern').pattern, amount: strength('pattern'), mark: parts.pattern.innate.mark,
    c1, belly, markC: visible(toned(of('pattern').pc, tone('pattern'), 'mark'), c1),
    headC: tint('head'), headAccent: toned(of('head').c3, tone('head'), 'accent'),
    earC: tint('ears'), earIn: toned(of('ears').c3, tone('ears'), 'accent'),
    hornC: toned(of('horns').hc, tone('horns'), 'accent'),
    legC: tint('legs'), footC: toned(of('legs').c3, tone('legs'), 'accent'),
    tailC: tint('tail'), tailAccent: toned(of('tail').tc, tone('tail'), 'mark'),
    backC: toned(of('back').bc, tone('back'), 'mark'), wingC: parts.back.line === parts.color1.line ? noahMixColor(c1, INK, 0.18) : noahMixColor(bodyColor('back'), c1, 0.3),
    // 絵の中の名前（切り抜きの id）は、個体の名前（版を除く）で決まる。模様の置き方（ぶちの位置）は、模様をくれた先祖で決まる。
    // どちらも、記録の hash では決めない。版が上がっても、同じ部品のままなら、同じ絵になる（更新では姿が変わらない）。
    id: `n${noahSha256(`noah-look/1|${noahGenomeLine(phenotype.ref)}`).slice(0, 10)}`, random: wobble(noahSha256(`noah-spots/1|${parts.pattern.line}`)),
  };
}

// ---------------------------------------------------------------------------
// 絵の部品
// ---------------------------------------------------------------------------

const f = (x: number) => String(Math.round(x * 10) / 10);
const OUT = `stroke="${INK}" stroke-width="2.2" stroke-linejoin="round" stroke-linecap="round"`;
const ell = (cx: number, cy: number, rx: number, ry: number, fill: string, extra = '') => `<ellipse cx="${f(cx)}" cy="${f(cy)}" rx="${f(Math.max(0.1, rx))}" ry="${f(Math.max(0.1, ry))}" fill="${fill}" ${OUT}${extra ? ` ${extra}` : ''}/>`;
const blob = (cx: number, cy: number, rx: number, ry: number, fill: string, extra = '') => `<ellipse cx="${f(cx)}" cy="${f(cy)}" rx="${f(Math.max(0.1, rx))}" ry="${f(Math.max(0.1, ry))}" fill="${fill}"${extra ? ` ${extra}` : ''}/>`;
const shape = (d: string, fill: string, extra = '') => `<path d="${d}" fill="${fill}" ${OUT}${extra ? ` ${extra}` : ''}/>`;
const line = (d: string, width = 1.5, color = INK, extra = '') => `<path d="${d}" fill="none" stroke="${color}" stroke-width="${f(width)}" stroke-linecap="round" stroke-linejoin="round"${extra ? ` ${extra}` : ''}/>`;
/** 太い線（外側に墨の線、内側に色の線）。 */
const limb = (d: string, color: string, width: number) => line(d, width + 4.4) + line(d, width, color);
const rot = (deg: number, cx: number, cy: number) => `transform="rotate(${f(deg)} ${f(cx)} ${f(cy)})"`;

type Frame = { cx: number; cy: number; rx: number; ry: number; hx: number; hy: number; r: number; hrx: number; hry: number; legH: number; tx: number; ty: number; top: number };

function frameOf(look: Look): Frame {
  const r = 12.5 + 5.5 * look.headSize;
  const hrx = look.head === 'wide' ? r * 1.12 : look.head === 'long' ? r * 0.92 : r, hry = look.head === 'wide' ? r * 0.94 : look.head === 'long' ? r * 1.04 : r;
  const walks = (kind: NoahLeg) => kind !== 'none';
  const hasLegs = walks(look.fore) || walks(look.hind);
  if (look.plan === 'upright') {
    const rx = 14 + 5 * look.bodyLen, ry = 17 + 6 * look.bodyTall, legH = walks(look.hind) ? 2 + 7 * look.legLen : 0;
    const cy = GROUND - legH - ry * 0.94, cx = 60;
    return { cx, cy, rx, ry, hx: cx - 1, hy: cy - ry * 0.74 - r * 0.6 - 9 * look.neck, r, hrx, hry, legH, tx: cx + rx * 0.72, ty: cy + ry * 0.5, top: cy - ry };
  }
  if (look.plan === 'serpent') {
    const legH = hasLegs ? 6 : 0, cy = 92 - legH;
    return { cx: 68, cy, rx: 30, ry: 8 + 3 * look.bodyTall, hx: 41, hy: 53 - legH - 8 * look.neck, r, hrx, hry, legH, tx: 99, ty: 95 - legH, top: cy - 12 - 3 * look.bodyTall };
  }
  if (look.plan === 'fish') {
    const stands = (look.hind !== 'none' && look.hind !== 'flipper') || (look.fore !== 'none' && look.fore !== 'flipper');
    const rx = 24 + 6 * look.bodyLen, ry = 14 + 5 * look.bodyTall, legH = stands ? 6 + 8 * look.legLen : 0;
    const cx = 70, cy = stands ? GROUND - legH - ry * 0.7 : GROUND - ry - 5;
    return { cx, cy, rx, ry, hx: cx - rx + r * 0.42, hy: cy - 2 - 8 * look.neck, r, hrx, hry, legH, tx: cx + rx - 2, ty: cy, top: cy - ry };
  }
  const rx = 19 + 10 * look.bodyLen, ry = 12.5 + 6.5 * look.bodyTall, legH = hasLegs ? 6 + 15 * look.legLen : 0;
  const cx = 70, cy = GROUND - legH - ry * (hasLegs ? 0.72 : 0.96);
  return { cx, cy, rx, ry, hx: cx - rx * 0.86 - 1, hy: cy - ry * 0.5 - r * 0.55 - 17 * look.neck, r, hrx, hry, legH, tx: cx + rx - 2, ty: cy - ry * 0.2, top: cy - ry };
}

/** 絵が収まる範囲（左・右・上）。枠いっぱいに大きく描くために使う。 */
function extentOf(look: Look, frame: Frame, gear: NoahGear) {
  const { cx, rx, hx, hy, r, hrx, hry, tx, ty } = frame;
  let left = Math.min(hx - hrx, cx - rx) - 1.5, right = Math.max(hx + hrx, cx + rx) + 1.5, top = hy - hry - 1.5;
  const wide = (reach: number) => { left = Math.min(left, hx - reach); right = Math.max(right, hx + reach); };
  const high = (y: number) => { top = Math.min(top, y); };
  const e = look.earSize, h = look.hornSize, b = look.backSize, t = look.tailSize;
  if (look.ears === 'long') high(hy - r * (0.8 + 1.5 * e));
  if (look.ears === 'point') { high(hy - r * (0.92 + 0.62 * e)); wide(r * 1.02); }
  if (look.ears === 'tuft') { high(hy - r * (0.97 + 0.4 * e)); wide(r * 0.95); }
  if (look.ears === 'round') { high(hy - r * (0.72 + 0.4 * e)); wide(r * (0.74 + 0.4 * e)); }
  if (look.ears === 'side' || look.ears === 'flop') wide(r * (1 + 0.42 * e));
  if (look.horns === 'horn') { high(hy - r * (0.97 + 0.6 * h)); wide(r * 1.3); }
  if (look.horns === 'antler') { high(hy - r * (1.08 + 0.8 * h)); wide(r * 1.25); }
  if (look.horns === 'comb') high(hy - r - 4 - 4 * h);
  if (look.horns === 'crest' || look.horns === 'knob') high(hy - r * (1.04 + 0.5 * h));
  if (look.horns === 'spiral') wide(r * (1 + 0.46 * h));
  if (look.back === 'mane' || look.back === 'hood') { high(hy - r * (1.02 + 0.42 * b)); wide(r * (1.02 + 0.42 * b)); }
  if (look.back === 'wings' && look.plan === 'upright') { left = Math.min(left, cx - rx - 4 - 7 * b); right = Math.max(right, cx + rx + 4 + 7 * b); }
  if (look.back === 'wings' && look.plan !== 'upright') high(frame.top - 9 * b);
  if (look.back === 'fin' || look.back === 'spikes') high(frame.top - 12 * b);
  if (look.back === 'hump') high(frame.top - 6 * b);
  const reach: Record<NoahTailKind, number> = { none: 0, tuft: 14, fluffy: 25, pom: 8, thin: 21, fish: 18, fan: 15, curl: 15, hair: 16, paddle: 20 };
  right = Math.max(right, tx + reach[look.tail] * t + 1.5);
  if (look.tail === 'fluffy') high(ty - 34 * t);
  if (look.tail === 'fan') high(ty - 22 * t);
  if (look.tail === 'thin') high(ty - 19 * t);
  // はちまきの結び目は、頭の右へ少し出る。
  if ((gear.rank ?? 0) >= 2) right = Math.max(right, hx + hrx * 0.86 + 10);
  return { left, right, top };
}

function drawLeg(x: number, top: number, kind: NoahLeg, color: string, look: Look, far: boolean): string {
  const fill = far ? noahMixColor(color, INK, 0.22) : color;
  const sock = look.mark === 'socks' ? (far ? noahMixColor(look.belly, INK, 0.22) : look.belly) : fill;
  if (kind === 'none') return '';
  if (kind === 'flipper') return (top < GROUND - 3.5 ? limb(`M${f(x)} ${f(top)}L${f(x)} ${GROUND - 3}`, fill, 3) : '') + ell(x - 1.5, GROUND - 2, 6, 2.6, far ? noahMixColor(look.footC, INK, 0.22) : look.footC);
  if (top >= GROUND - 1) return '';
  if (kind === 'talon') return limb(`M${f(x)} ${f(top)}L${f(x)} ${GROUND - 2}`, look.footC, 1.6) + line(`M${f(x - 4)} ${GROUND - 0.5}L${f(x)} ${GROUND - 3}L${f(x + 4)} ${GROUND - 0.5}M${f(x)} ${GROUND - 3}L${f(x - 0.5)} ${GROUND}`, 1.8);
  const width = kind === 'hoof' ? 4.6 : 6.4;
  const leg = limb(`M${f(x)} ${f(top)}L${f(x)} ${GROUND - 3.2}`, fill, width);
  if (kind === 'hoof') return leg + (look.mark === 'socks' ? line(`M${f(x)} ${GROUND - 8.5}L${f(x)} ${GROUND - 4.6}`, width, sock) : '') + `<path d="M${f(x - width / 2)} ${GROUND - 3.6}h${f(width)}v2.6h-${f(width)}z" fill="${INK}" ${OUT}/>`;
  return leg + ell(x - 1, GROUND - 2.4, width * 0.72, 2.6, sock);
}

function drawTail(look: Look, frame: Frame): string {
  const { tx, ty } = frame, s = look.tailSize, color = look.tailC, tip = look.tailAccent;
  switch (look.tail) {
    case 'tuft': return limb(`M${f(tx)} ${f(ty)}q${f(9 * s)} -3 ${f(10 * s)} ${f(9 * s)}`, color, 2) + ell(tx + 10 * s, ty + 10 * s, 3, 4.2, tip);
    case 'fluffy': return shape(`M${f(tx - 2)} ${f(ty + 2)}C${f(tx + 12 * s)} ${f(ty + 4)} ${f(tx + 24 * s)} ${f(ty - 10 * s)} ${f(tx + 15 * s)} ${f(ty - 25 * s)}C${f(tx + 8 * s)} ${f(ty - 34 * s)} ${f(tx - 3)} ${f(ty - 20 * s)} ${f(tx)} ${f(ty - 7)}Z`, color)
      + `<path d="M${f(tx + 15 * s)} ${f(ty - 25 * s)}C${f(tx + 10 * s)} ${f(ty - 31 * s)} ${f(tx + 4 * s)} ${f(ty - 26 * s)} ${f(tx + 5 * s)} ${f(ty - 19 * s)}C${f(tx + 9 * s)} ${f(ty - 21 * s)} ${f(tx + 13 * s)} ${f(ty - 21 * s)} ${f(tx + 15 * s)} ${f(ty - 25 * s)}Z" fill="${look.belly}"/>`;
    case 'pom': return ell(tx + 2, ty + 1, 5 * s, 5 * s, look.belly);
    case 'thin': return limb(`M${f(tx)} ${f(ty)}C${f(tx + 13 * s)} ${f(ty + 5)} ${f(tx + 20 * s)} ${f(ty - 8 * s)} ${f(tx + 12 * s)} ${f(ty - 17 * s)}`, color, 2.4);
    case 'fish': return shape(`M${f(tx - 2)} ${f(ty)}L${f(tx + 16 * s)} ${f(ty - 12 * s)}Q${f(tx + 10 * s)} ${f(ty)} ${f(tx + 16 * s)} ${f(ty + 12 * s)}Z`, tip);
    case 'fan': return [-68, -44, -20, 4].map((deg, i) => ell(tx + 3, ty - 9 * s, 3.4, 11 * s, i % 2 ? noahMixColor(tip, INK, 0.25) : tip, rot(deg + 90, tx, ty))).join('');
    case 'curl': return limb(`M${f(tx - 1)} ${f(ty)}q${f(11 * s)} 2 ${f(12 * s)} ${f(-6 * s)}q${f(1 * s)} ${f(-9 * s)} ${f(-7 * s)} ${f(-8 * s)}q${f(-5 * s)} ${f(2 * s)} ${f(-2 * s)} ${f(6 * s)}`, color, 2.6);
    case 'hair': return shape(`M${f(tx - 1)} ${f(ty - 3)}C${f(tx + 10 * s)} ${f(ty - 3)} ${f(tx + 14 * s)} ${f(ty + 9 * s)} ${f(tx + 9 * s)} ${f(ty + 22 * s)}C${f(tx + 5 * s)} ${f(ty + 15 * s)} ${f(tx + 3)} ${f(ty + 8)} ${f(tx - 2)} ${f(ty + 4)}Z`, tip);
    case 'paddle': return ell(tx + 9 * s, ty + 5, 10 * s, 4.6, tip, rot(18, tx, ty));
    default: return '';
  }
}

function drawBackBehind(look: Look, frame: Frame): string {
  const { cx, cy, rx, ry, hx, hy, r, top } = frame, s = look.backSize;
  switch (look.back) {
    case 'fin': return shape(`M${f(cx - 8)} ${f(top + 3)}L${f(cx + 3)} ${f(top - 13 * s)}L${f(cx + 13)} ${f(top + 3)}Z`, look.backC);
    case 'spikes': return [-12, -3, 6, 15].map((dx, i) => shape(`M${f(cx + dx - 4)} ${f(top + 3)}L${f(cx + dx)} ${f(top - (6 + (i % 2) * 2) * s)}L${f(cx + dx + 4)} ${f(top + 3)}Z`, look.backC)).join('');
    case 'hump': return ell(cx - rx * 0.2, top + 3, rx * 0.5, ry * 0.5 * s, look.wingC);
    case 'mane': return Array.from({ length: 11 }, (_, i) => { const angle = (Math.PI * 2 * i) / 11; return ell(hx + Math.cos(angle) * r * 1.02, hy + Math.sin(angle) * r * 1.02, r * 0.4 * s, r * 0.4 * s, look.backC); }).join('');
    case 'hood': return shape(`M${f(hx)} ${f(hy - r * (0.9 + 0.4 * s))}C${f(hx + r * (1.4 + 0.5 * s))} ${f(hy - r * 1.2)} ${f(hx + r * (1.3 + 0.4 * s))} ${f(hy + r * 1.3)} ${f(hx + r * 0.3)} ${f(hy + r * 1.5)}L${f(hx - r * 0.3)} ${f(hy + r * 1.5)}C${f(hx - r * (1.3 + 0.4 * s))} ${f(hy + r * 1.3)} ${f(hx - r * (1.4 + 0.5 * s))} ${f(hy - r * 1.2)} ${f(hx)} ${f(hy - r * (0.9 + 0.4 * s))}Z`, look.backC);
    case 'wings': return look.plan === 'upright'
      ? [-1, 1].map((side) => ell(cx + side * (rx + 3), cy - ry * 0.05, 6 * s, 14 * s, look.wingC, rot(side * -22, cx + side * rx, cy - ry * 0.4))).join('')
      : ell(cx + 10, top - 3 * s, 13 * s, 7 * s, noahMixColor(look.wingC, INK, 0.12), rot(-32, cx, top));
    default: return '';
  }
}
function drawBackFront(look: Look, frame: Frame): string {
  const { cx, cy, rx, ry, hx, hy, r } = frame, s = look.backSize;
  switch (look.back) {
    case 'shell': {
      const sx = cx + (look.plan === 'upright' ? 2 : 1), sy = cy - ry * 0.28, w = rx * 0.9 * (0.8 + 0.2 * s), h = ry * 0.9;
      return shape(`M${f(sx - w)} ${f(sy + h * 0.45)}A${f(w)} ${f(h)} 0 0 1 ${f(sx + w)} ${f(sy + h * 0.45)}Z`, look.backC)
        + line(`M${f(sx - w * 0.5)} ${f(sy - h * 0.25)}L${f(sx)} ${f(sy + h * 0.2)}L${f(sx + w * 0.5)} ${f(sy - h * 0.25)}M${f(sx)} ${f(sy + h * 0.2)}V${f(sy + h * 0.45)}`, 1.4, INK, 'opacity=".55"');
    }
    case 'wings': return look.plan === 'upright' ? '' : ell(cx + 4, cy - ry * 0.35, 12 * s, 6.8 * s, look.wingC, rot(-24, cx - 4, cy - ry * 0.3))
      + line(`M${f(cx + 2)} ${f(cy - ry * 0.3)}l${f(8 * s)} ${f(-4 * s)}M${f(cx + 4)} ${f(cy - ry * 0.12)}l${f(8 * s)} ${f(-4 * s)}`, 1.3, INK, 'opacity=".5"');
    case 'neckmane': {
      // 首すじのたてがみ（頭の後ろから胴の前まで）。
      const fromX = hx + r * 0.75, fromY = hy - r * 0.55, toX = look.plan === 'upright' ? cx + rx * 0.5 : cx - rx * 0.45, toY = look.plan === 'upright' ? cy - ry * 0.4 : cy - ry * 0.75;
      return [0, 1, 2, 3].map((i) => ell(fromX + ((toX - fromX) * i) / 3, fromY + ((toY - fromY) * i) / 3, 4.6 * s, 4.6 * s, look.backC)).join('');
    }
    default: return '';
  }
}

function drawPattern(look: Look, frame: Frame, clip: string): string {
  const { cx, cy, rx, ry } = frame, amount = look.amount, color = look.markC, rand = look.random;
  const inside = (body: string, opacity = 1) => `<g clip-path="url(#${clip})"${opacity < 1 ? ` opacity="${f(opacity)}"` : ''}>${body}</g>`;
  // おなか（どの動物にも、おなかの色を入れる）。
  let out = inside(look.plan === 'upright' ? blob(cx - 1, cy + ry * 0.2, rx * 0.66, ry * 0.74, look.belly) : blob(cx - rx * 0.1, cy + ry * 0.62, rx * 0.8, ry * 0.5, look.belly));
  if (look.pattern === 'stripes') out += inside(Array.from({ length: 5 }, (_, i) => { const x = cx - rx * 0.7 + i * rx * 0.36; return line(`M${f(x)} ${f(cy - ry - 2)}Q${f(x + 5)} ${f(cy - ry * 0.3)} ${f(x - 1)} ${f(cy + ry * 0.25)}`, 3.4 * amount, color); }).join(''));
  if (look.pattern === 'spots') out += inside(Array.from({ length: 8 }, () => blob(cx - rx * 0.8 + rand() * rx * 1.6, cy - ry * 0.85 + rand() * ry * 1.1, (2 + rand() * 1.6) * amount, (2 + rand() * 1.4) * amount, color)).join(''));
  if (look.pattern === 'patches') out += inside([[-0.45, -0.5, 0.42, 0.5], [0.35, -0.25, 0.4, 0.55], [-0.05, 0.35, 0.3, 0.3]].map(([dx, dy, w, h]) => blob(cx + rx * dx, cy + ry * dy, rx * w * amount, ry * h * amount, color)).join(''));
  if (look.coat === 'scale') out += inside(Array.from({ length: 18 }, (_, i) => { const x = cx - rx + 4 + (i % 6) * rx * 0.36 + (Math.floor(i / 6) % 2) * rx * 0.18, y = cy - ry * 0.7 + Math.floor(i / 6) * ry * 0.5; return line(`M${f(x - 3)} ${f(y)}q3 4 6 0`, 1.1); }).join(''), 0.3);
  if (look.coat === 'feather') out += inside(Array.from({ length: 8 }, (_, i) => { const x = cx - rx * 0.55 + (i % 4) * rx * 0.36 + (Math.floor(i / 4) % 2) * rx * 0.18, y = cy + ry * 0.05 + Math.floor(i / 4) * ry * 0.4; return line(`M${f(x - 3.5)} ${f(y)}q3.5 4.5 7 0`, 1.2); }).join(''), 0.32);
  return out;
}

function drawBody(look: Look, frame: Frame): { body: string; clipShape: string } {
  const { cx, cy, rx, ry } = frame;
  if (look.plan === 'serpent') {
    const thick = 9 + 4 * look.bodyTall;
    const neck = `M58 ${f(cy - 4)}C47 ${f(cy - 6)} 40 ${f(cy - 16)} ${f(frame.hx + 1)} ${f(frame.hy + frame.r * 0.7)}`;
    const tip = `M${f(frame.tx - 6)} ${f(frame.ty + 2)}Q${f(frame.tx + 6)} ${f(frame.ty)} ${f(frame.tx + 7)} ${f(frame.ty - 12)}`;
    const wool = look.coat === 'wool' ? Array.from({ length: 12 }, (_, i) => { const angle = Math.PI + (Math.PI * i) / 11; return ell(cx + 2 + Math.cos(angle) * rx * 0.72, cy - 3 + Math.sin(angle) * ry * 0.92, 4.6, 4.6, look.c1); }).join('') : '';
    const body = limb(tip, look.c1, thick * 0.38) + ell(cx, cy + 6, rx, ry, look.c1) + wool + ell(cx + 2, cy - 3, rx * 0.72, ry * 0.92, look.c1) + limb(neck, look.c1, thick);
    return { body, clipShape: `<ellipse cx="${f(cx)}" cy="${f(cy + 6)}" rx="${f(rx)}" ry="${f(ry)}"/><ellipse cx="${f(cx + 2)}" cy="${f(cy - 3)}" rx="${f(rx * 0.72)}" ry="${f(ry * 0.92)}"/>` };
  }
  let body = '';
  if (look.coat === 'wool') {
    // もこもこの毛: 胴のふちに小さな丸を並べてから、胴を重ねる。
    const count = 14;
    body += Array.from({ length: count }, (_, i) => { const angle = (Math.PI * 2 * i) / count; return ell(cx + Math.cos(angle) * rx * 0.94, cy + Math.sin(angle) * ry * 0.92, 5.4, 5.4, look.c1); }).join('');
    body += blob(cx, cy, rx * 0.98, ry * 0.96, look.c1);
  } else body += ell(cx, cy, rx, ry, look.c1);
  return { body, clipShape: `<ellipse cx="${f(cx)}" cy="${f(cy)}" rx="${f(rx - 1)}" ry="${f(ry - 1)}"/>` };
}

function drawEars(look: Look, frame: Frame, front: boolean): string {
  const { hx, hy, r } = frame, s = look.earSize, color = look.earC, inner = look.earIn;
  const both = (draw: (side: number) => string) => draw(-1) + draw(1);
  // 巻いたつのがある時は、横向きの耳を少し下げる（重ならないように）。
  const drop = look.horns === 'spiral' ? r * 0.42 : 0;
  if (front) {
    if (look.ears === 'flop') return both((side) => ell(hx + side * r * 0.98, hy + r * 0.12 + drop, r * 0.3, r * 0.62 * s, noahMixColor(color, INK, 0.15), rot(side * -16, hx + side * r * 0.9, hy - r * 0.4)));
    return '';
  }
  switch (look.ears) {
    case 'round': return both((side) => ell(hx + side * r * 0.74, hy - r * 0.72, r * 0.38 * s, r * 0.38 * s, color) + blob(hx + side * r * 0.74, hy - r * 0.7, r * 0.2 * s, r * 0.2 * s, inner));
    case 'point': return both((side) => shape(`M${f(hx + side * r * 0.3)} ${f(hy - r * 0.78)}L${f(hx + side * r * 0.86)} ${f(hy - r * (0.9 + 0.62 * s))}L${f(hx + side * r * 0.98)} ${f(hy - r * 0.3)}Z`, color)
      + `<path d="M${f(hx + side * r * 0.5)} ${f(hy - r * 0.78)}L${f(hx + side * r * 0.82)} ${f(hy - r * (0.82 + 0.4 * s))}L${f(hx + side * r * 0.88)} ${f(hy - r * 0.5)}Z" fill="${inner}"/>`);
    case 'long': return both((side) => ell(hx + side * r * 0.36, hy - r * (0.8 + 0.72 * s), r * 0.24, r * 0.78 * s, color, rot(side * 9, hx + side * r * 0.36, hy - r * 0.6)) + blob(hx + side * r * 0.36, hy - r * (0.8 + 0.72 * s), r * 0.11, r * 0.56 * s, inner, rot(side * 9, hx + side * r * 0.36, hy - r * 0.6)));
    case 'tuft': return both((side) => shape(`M${f(hx + side * r * 0.42)} ${f(hy - r * 0.82)}L${f(hx + side * r * 0.9)} ${f(hy - r * (0.95 + 0.4 * s))}L${f(hx + side * r * 0.88)} ${f(hy - r * 0.45)}Z`, color)
      + line(`M${f(hx + side * r * 0.9)} ${f(hy - r * (0.95 + 0.4 * s))}l${f(side * 1.2)} ${f(-3.2 * s)}`, 1.6));
    case 'side': return both((side) => ell(hx + side * r * 1.02, hy - r * 0.32 + drop, r * 0.36 * s, r * 0.2 * s, color, rot(side * -20, hx + side * r * 0.9, hy - r * 0.32 + drop))
      + blob(hx + side * r * 1.04, hy - r * 0.32 + drop, r * 0.2 * s, r * 0.09 * s, inner, rot(side * -20, hx + side * r * 0.9, hy - r * 0.32 + drop)));
    default: return '';
  }
}

function drawHorns(look: Look, frame: Frame, front: boolean): string {
  const { hx, hy, r } = frame, s = look.hornSize, color = look.hornC;
  const both = (draw: (side: number) => string) => draw(-1) + draw(1);
  // 長い耳がある時は、つのを外側へ寄せる（重ならないように）。
  const out = look.ears === 'long' ? 0.16 : 0;
  if (front) {
    if (look.horns === 'spiral') return both((side) => ell(hx + side * r * 0.98, hy - r * 0.18, r * 0.42 * s, r * 0.42 * s, color) + line(`M${f(hx + side * r * 0.98)} ${f(hy - r * 0.18)}m${f(-r * 0.2 * s)} 0a${f(r * 0.2 * s)} ${f(r * 0.2 * s)} 0 1 1 ${f(r * 0.2 * s)} ${f(r * 0.2 * s)}`, 1.5));
    if (look.horns === 'nose') return shape(`M${f(hx - 3.2)} ${f(hy + r * 0.3)}L${f(hx)} ${f(hy - r * (0.05 + 0.4 * s))}L${f(hx + 3.2)} ${f(hy + r * 0.3)}Z`, color);
    return '';
  }
  switch (look.horns) {
    case 'horn': return both((side) => limb(`M${f(hx + side * r * (0.5 + out))} ${f(hy - r * 0.78)}Q${f(hx + side * r * (1.3 + out))} ${f(hy - r * 0.9)} ${f(hx + side * r * (1.18 + out))} ${f(hy - r * (0.95 + 0.6 * s))}`, color, 2.6));
    case 'antler': return both((side) => line(`M${f(hx + side * r * (0.4 + out))} ${f(hy - r * 0.85)}L${f(hx + side * r * (0.7 + out))} ${f(hy - r * (1 + 0.8 * s))}M${f(hx + side * r * (0.52 + out))} ${f(hy - r * (0.9 + 0.3 * s))}L${f(hx + side * r * (1 + out))} ${f(hy - r * (1 + 0.42 * s))}M${f(hx + side * r * (0.62 + out))} ${f(hy - r * (0.95 + 0.55 * s))}L${f(hx + side * r * (0.3 + out))} ${f(hy - r * (1.05 + 0.75 * s))}`, 4.6)
      + line(`M${f(hx + side * r * (0.4 + out))} ${f(hy - r * 0.85)}L${f(hx + side * r * (0.7 + out))} ${f(hy - r * (1 + 0.8 * s))}M${f(hx + side * r * (0.52 + out))} ${f(hy - r * (0.9 + 0.3 * s))}L${f(hx + side * r * (1 + out))} ${f(hy - r * (1 + 0.42 * s))}M${f(hx + side * r * (0.62 + out))} ${f(hy - r * (0.95 + 0.55 * s))}L${f(hx + side * r * (0.3 + out))} ${f(hy - r * (1.05 + 0.75 * s))}`, 2.2, color));
    case 'comb': return [-1, 0, 1].map((i) => ell(hx + i * 4.4, hy - r - 1 - (i === 0 ? 2.4 : 0), 3.6 * s, 4 * s, color)).join('');
    case 'crest': return [-1, 0, 1].map((i) => shape(`M${f(hx + i * 6 - 3.5)} ${f(hy - r * 0.86)}L${f(hx + i * 6 + 1)} ${f(hy - r * (1 + 0.5 * s))}L${f(hx + i * 6 + 4.5)} ${f(hy - r * 0.84)}Z`, color)).join('');
    case 'knob': return both((side) => limb(`M${f(hx + side * r * (0.3 + out))} ${f(hy - r * 0.86)}L${f(hx + side * r * (0.34 + out))} ${f(hy - r * (0.98 + 0.4 * s))}`, color, 2.2) + ell(hx + side * r * (0.34 + out), hy - r * (1 + 0.42 * s), 2.6, 2.6, noahMixColor(color, INK, 0.3)));
    default: return '';
  }
}

function drawFace(look: Look, frame: Frame, clip: string): string {
  const { hx, hy, r } = frame;
  const long = look.muzzle === 'long', ey = hy - r * (long ? 0.2 : 0.02), ex = r * (look.eyes === 'big' ? 0.42 : 0.38);
  const inside = (body: string) => `<g clip-path="url(#${clip})">${body}</g>`;
  let out = '';
  // 頭の模様。
  if (look.pattern === 'mask') out += inside([-1, 1].map((side) => blob(hx + side * ex * 1.06, ey + r * 0.02, r * 0.36, r * 0.3, look.markC, rot(side * 18, hx + side * ex, ey))).join(''));
  if (look.pattern === 'stripes') out += inside([-1, 0, 1].map((i) => line(`M${f(hx + i * r * 0.3)} ${f(hy - r - 1)}v${f(r * 0.42 * look.amount)}`, 2.6, look.markC)).join(''));
  if (look.pattern === 'patches') out += inside(blob(hx + r * 0.5, hy - r * 0.35, r * 0.5 * look.amount, r * 0.46 * look.amount, look.markC));
  if (look.pattern === 'spots') out += inside([[-0.2, -0.7], [0.25, -0.62], [0.02, -0.82]].map(([dx, dy]) => blob(hx + r * dx, hy + r * dy, 1.8, 1.8, look.markC)).join(''));
  // 生まれつきの印。
  const pale = noahMixColor(look.belly, WHITE, 0.35);
  if (look.mark === 'blaze') out += inside(blob(hx, hy - r * 0.4, r * 0.15, r * 0.72, pale));
  if (look.mark === 'star') out += `<path d="M${f(hx)} ${f(hy - r * 0.78)}l1.5 2.9l3.1 .5l-2.3 2.2l.6 3.1l-2.9 -1.5l-2.9 1.5l.6 -3.1l-2.3 -2.2l3.1 -.5z" fill="${pale}" stroke="${INK}" stroke-width="1" stroke-linejoin="round"/>`;
  // 口元。
  const light = noahMixColor(look.headC, look.belly, 0.75);
  if (look.muzzle === 'flat') out += blob(hx, hy + r * 0.14, r * 0.72, r * 0.62, light) + blob(hx - 1.6, hy + r * 0.3, 1, 1.3, INK) + blob(hx + 1.6, hy + r * 0.3, 1, 1.3, INK) + line(`M${f(hx - 3.4)} ${f(hy + r * 0.5)}q3.4 2.6 6.8 0`);
  if (look.muzzle === 'snout') out += blob(hx, hy + r * 0.42, r * 0.44, r * 0.32, light) + `<path d="M${f(hx - 2.4)} ${f(hy + r * 0.26)}h4.8l-2.4 2.6z" fill="${INK}" ${OUT}/>` + line(`M${f(hx)} ${f(hy + r * 0.42)}v2.2m-3 0.6q3 2.4 6 0`);
  if (look.muzzle === 'cow') out += ell(hx, hy + r * 0.44, r * 0.52, r * 0.3, noahMixColor(look.headAccent, WHITE, 0.25), 'stroke-width="1.6"') + blob(hx - r * 0.2, hy + r * 0.42, 1.4, 1.9, INK) + blob(hx + r * 0.2, hy + r * 0.42, 1.4, 1.9, INK) + line(`M${f(hx - 2.6)} ${f(hy + r * 0.6)}q2.6 1.6 5.2 0`, 1.3);
  if (look.muzzle === 'long') out += ell(hx - r * 0.04, hy + r * 0.56, r * 0.5, r * 0.46, light) + blob(hx - r * 0.22, hy + r * 0.58, 1.5, 2, INK) + blob(hx + r * 0.16, hy + r * 0.58, 1.5, 2, INK);
  if (look.muzzle === 'pig') out += ell(hx, hy + r * 0.34, r * 0.36, r * 0.27, look.headAccent) + blob(hx - r * 0.13, hy + r * 0.34, 1.5, 2.2, INK) + blob(hx + r * 0.13, hy + r * 0.34, 1.5, 2.2, INK);
  if (look.muzzle === 'beak') out += shape(`M${f(hx - r * 0.24)} ${f(hy + r * 0.14)}L${f(hx + r * 0.24)} ${f(hy + r * 0.14)}L${f(hx)} ${f(hy + r * 0.6)}Z`, look.headAccent) + line(`M${f(hx - r * 0.2)} ${f(hy + r * 0.26)}h${f(r * 0.4)}`, 1.2);
  if (look.muzzle === 'none') out += blob(hx - 2, hy + r * 0.36, 0.9, 1.2, INK) + blob(hx + 2, hy + r * 0.36, 0.9, 1.2, INK) + line(`M${f(hx - 4)} ${f(hy + r * 0.56)}q4 2.4 8 0`);
  // 口元の飾り（ひげ・前歯・舌）。
  const mouthY = hy + r * (look.muzzle === 'snout' ? 0.58 : look.muzzle === 'flat' ? 0.56 : look.muzzle === 'none' ? 0.62 : 0.66);
  if (look.face === 'whiskers') out += [-1, 1].map((side) => [-0.1, 0.06].map((dy) => line(`M${f(hx + side * r * 0.42)} ${f(hy + r * (0.4 + dy))}l${f(side * r * 0.4)} ${f(r * dy * 0.9)}`, 1.1, INK, 'opacity=".7"')).join('')).join('');
  if (look.face === 'teeth') out += `<path d="M${f(hx - 2.3)} ${f(mouthY)}h4.6v3.4h-4.6zM${f(hx)} ${f(mouthY)}v3.4" fill="${WHITE}" stroke="${INK}" stroke-width="1.1" stroke-linejoin="round"/>`;
  if (look.face === 'tongue') out += `<path d="M${f(hx - 2)} ${f(mouthY)}q0 4.4 2 4.4q2 0 2 -4.4z" fill="#f08a9c" stroke="${INK}" stroke-width="1.1" stroke-linejoin="round"/>`;
  if (look.mark === 'cheeks') out += [-1, 1].map((side) => blob(hx + side * r * 0.66, hy + r * 0.3, r * 0.17, r * 0.11, '#f08a9c', 'opacity=".75"')).join('');
  if (look.mark === 'freckles') out += [-1, 1].map((side) => [[0.56, 0.2], [0.7, 0.3], [0.56, 0.4]].map(([dx, dy]) => blob(hx + side * r * dx, hy + r * dy, 0.9, 0.9, INK, 'opacity=".6"')).join('')).join('');
  // 目。
  for (const side of [-1, 1]) {
    const x = hx + side * ex;
    if (look.eyes === 'dot') out += blob(x, ey, r * 0.1, r * 0.11, INK);
    if (look.eyes === 'round') out += blob(x, ey, r * 0.15, r * 0.17, INK) + blob(x - r * 0.05, ey - r * 0.06, r * 0.05, r * 0.05, WHITE);
    if (look.eyes === 'big') out += ell(x, ey, r * 0.27, r * 0.27, WHITE, 'stroke-width="1.6"') + blob(x + side * -r * 0.03, ey + r * 0.02, r * 0.14, r * 0.15, INK) + blob(x - r * 0.06, ey - r * 0.06, r * 0.05, r * 0.05, WHITE);
    if (look.eyes === 'slit') out += ell(x, ey, r * 0.18, r * 0.15, '#f4e36a', 'stroke-width="1.5"') + blob(x, ey, r * 0.045, r * 0.13, INK);
  }
  return out;
}

const ITEM_COLOR = '#f6c400';
/** 分野の道具（持ち物）。小さな絵。札の左下に置く。 */
function drawItem(topic: string, x: number, y: number): string {
  const o = `stroke="${INK}" stroke-width="1.8" stroke-linejoin="round" stroke-linecap="round"`;
  const at = (body: string) => `<g transform="translate(${f(x)} ${f(y)})">${body}</g>`;
  switch (noahTopicFamily(topic)) {
    case 'ushi': return at(`<circle r="6.5" fill="${ITEM_COLOR}" ${o}/><path d="M-2.5 -3h5M-2.5 0h5M0 -3v6" fill="none" ${o}/>`);
    case 'mi': return at(`<path d="M-6 5L3 -4" fill="none" stroke="${INK}" stroke-width="4.6" stroke-linecap="round"/><path d="M-6 5L3 -4" fill="none" stroke="#c9ced6" stroke-width="2.2" stroke-linecap="round"/><path d="M2 -8a5 5 0 1 0 5 5l-3 .5l-2.5-2.5z" fill="#c9ced6" ${o}/>`);
    case 'inu': return at(`<circle cx="-1" cy="-1" r="5.5" fill="#dff3ff" ${o}/><path d="M3 3l4.5 4.5" fill="none" stroke="${INK}" stroke-width="3" stroke-linecap="round"/>`);
    case 'uma': return at(`<rect x="-7" y="-3.5" width="14" height="10" rx="2" fill="#b07a4a" ${o}/><path d="M-3 -3.5v-2.5h6v2.5" fill="none" ${o}/>`);
    case 'u': return at(`<path d="M-7 -5h6q1 0 1 1.5q0 -1.5 1 -1.5h6v10h-6q-1 0 -1 1.5q0 -1.5 -1 -1.5h-6z" fill="#ffffff" ${o}/>`);
    case 'hitsuji': return at(`<path d="M-6.5 0L0 -6.5L6.5 0V6.5h-13z" fill="#ffffff" ${o}/><path d="M-1.6 6.5v-4h3.2v4" fill="#e5372d" ${o}/>`);
    case 'ne': return at(`<path d="M-6 6v-5h3v5M-1.5 6v-9h3v9M3 6v-12h3v12" fill="#2fa84f" ${o}/>`);
    case 'tora': return at(`<path d="M-6 6L2 -2" fill="none" stroke="${INK}" stroke-width="4.4" stroke-linecap="round"/><path d="M-6 6L2 -2" fill="none" stroke="#b07a4a" stroke-width="2" stroke-linecap="round"/><path d="M1 -3q1 -5 6 -4q1 5 -4 6z" fill="#f27ba5" ${o}/>`);
    case 'tori': return at(`<path d="M-6 7Q-2 -3 6 -7Q5 1 -3 4z" fill="#ffffff" ${o}/><path d="M-6 7L1 -1" fill="none" ${o}/>`);
    case 'saru': return at(`<path d="M-6 3a6 6 0 0 1 12 0v2h-12z" fill="${ITEM_COLOR}" ${o}/><circle cy="7" r="1.6" fill="${INK}"/>`);
    case 'i': return at(`<circle cy="1" r="6" fill="#e5372d" ${o}/><path d="M0 -5q1 -3 4 -3" fill="none" ${o}/>`);
    default: return at(`<path d="M0 -7l2 4.6l5 .5l-3.8 3.3l1.2 4.9L0 3.8L-4.4 6.3l1.2 -4.9L-7 -1.9l5 -.5z" fill="${ITEM_COLOR}" ${o}/>`);
  }
}

/** 身に着ける飾り（えりまき・メダル・はちまき）。姿と一緒に大きさが変わる。clip は、頭の形の切り抜き（はちまきを、頭の中だけに描く）。 */
function drawWorn(gear: NoahGear, look: Look, frame: Frame, clip: string): string {
  const { hx, hy, r, hrx, hry, cx, cy, ry } = frame;
  let out = '';
  const medalAt = look.plan === 'upright' ? [cx - 1, cy - ry * 0.42] : [hx + r * 0.1, hy + r * 1.02];
  if (gear.scarf) {
    const color = ['', '#2bb3f0', '#e5372d', '#1e63d6'][gear.scarf];
    out += shape(`M${f(hx - r * 0.8)} ${f(hy + r * 0.66)}Q${f(hx)} ${f(hy + r * 1.22)} ${f(hx + r * 0.8)} ${f(hy + r * 0.66)}L${f(hx + r * 0.72)} ${f(hy + r * 0.96)}Q${f(hx)} ${f(hy + r * 1.5)} ${f(hx - r * 0.72)} ${f(hy + r * 0.96)}Z`, color)
      + shape(`M${f(hx + r * 0.36)} ${f(hy + r * 1.04)}l5.5 8.5l-5.5 -1.2l-3 3.2z`, color);
  }
  if (gear.medal) {
    const color = ['', '#c57a3d', '#c9ced6', '#f6c400'][gear.medal];
    out += line(`M${f(medalAt[0] - 4)} ${f(medalAt[1] - 5)}L${f(medalAt[0])} ${f(medalAt[1] + 1)}L${f(medalAt[0] + 4)} ${f(medalAt[1] - 5)}`, 2.2, '#e5372d') + ell(medalAt[0], medalAt[1] + 3.5, 4.2, 4.2, color, 'stroke-width="1.8"');
  }
  if (gear.rank) {
    // はちまき。おでこに巻く（目より上）。2 段目からは、頭の右に結び目。3 段目は、金色で、真ん中に星。
    const color = ['', WHITE, '#e5372d', '#f6c400'][gear.rank];
    const y = hy - hry * 0.66, thick = Math.max(3, r * 0.19), kx = hx + hrx * 0.86, ky = y + 1.8;
    const band = `M${f(hx - hrx - 2)} ${f(y + 2.4)}Q${f(hx)} ${f(y - 3.2)} ${f(hx + hrx + 2)} ${f(y + 2.4)}`;
    if (gear.rank >= 2) out += shape(`M${f(kx)} ${f(ky - 1.2)}l8.6 3.2l-1.7 3.1l-7.5 -2.5z`, color, 'stroke-width="1.6"') + shape(`M${f(kx - 0.8)} ${f(ky)}l4.4 8.4l-3.1 1l-3.5 -7.6z`, color, 'stroke-width="1.6"');
    out += `<g clip-path="url(#${clip})">${line(band, thick + 2.8)}${line(band, thick, color)}</g>`;
    if (gear.rank >= 2) out += ell(kx, ky, 2.4, 2.4, color, 'stroke-width="1.6"');
    if (gear.rank === 3) out += `<path d="M${f(hx)} ${f(y - 3.6)}l1.1 2.2l2.4 .4l-1.8 1.7l.5 2.4l-2.2 -1.2l-2.2 1.2l.5 -2.4l-1.8 -1.7l2.4 -.4z" fill="#e5372d" stroke="${INK}" stroke-width=".9" stroke-linejoin="round"/>`;
  }
  return out;
}

/** 後光（先祖の実績）。姿の後ろに描く。 */
function drawAura(level: number): string {
  if (!level) return '';
  let out = `<circle cx="60" cy="62" r="${level === 1 ? 34 : 38}" fill="${WHITE}" opacity=".5"/>`;
  if (level >= 2) out += Array.from({ length: 12 }, (_, i) => `<path d="M60 62l-3.2 -52h6.4z" fill="${WHITE}" opacity=".42" transform="rotate(${i * 30} 60 62)"/>`).join('');
  if (level >= 3) out += [[18, 22], [102, 20], [14, 70], [106, 66]].map(([x, y]) => `<path d="M${x} ${y - 5}l1.4 3.6l3.6 1.4l-3.6 1.4l-1.4 3.6l-1.4 -3.6l-3.6 -1.4l3.6 -1.4z" fill="#f6c400" stroke="${INK}" stroke-width=".8" stroke-linejoin="round"/>`).join('');
  return out;
}

export type NoahCreatureOptions = {
  /** 飾り。 */
  gear?: NoahGear;
  /** 札の地（分野の色）を描かない時は false。 */
  background?: boolean;
  /** 眠っている（棚から下がっている）時は true。色を落とす。 */
  resting?: boolean;
  /** 絵の説明（読み上げ用）。省くと、飾りとして扱う。 */
  label?: string;
};

/** 代 → 大きさ（1 代目は 0.8、代を重ねるほど 1 に近づく）。 */
export const noahCreatureGrowth = (generation: number) => 1 - 0.2 * 0.8 ** (Math.max(1, generation) - 1);

/** 姿を SVG の絵にする。同じ姿・同じ飾りなら、いつも同じ文字列。 */
export function noahCreatureSvg(phenotype: NoahPhenotype, options: NoahCreatureOptions = {}): string {
  const look = lookOf(phenotype), frame = frameOf(look), gear = options.gear ?? {};
  const bodyClip = `${look.id}b`, headClip = `${look.id}h`;
  const { cx, cy, rx, ry, hx, hy, r, hrx, hry } = frame;
  const { body, clipShape } = drawBody(look, frame);
  const upright = look.plan === 'upright', serpent = look.plan === 'serpent';
  const foreX = upright ? cx - rx * 0.42 : cx - rx * 0.5, hindX = upright ? cx + rx * 0.42 : cx + rx * 0.55;
  const legY = upright ? cy + ry * 0.7 : serpent ? cy + 10 : cy + ry * 0.4;
  let farLegs = '', nearLegs = '', arms = '';
  if (upright) {
    // 立つ体: 後ろ足は下、前足は腕。
    nearLegs += drawLeg(foreX, legY, look.hind, look.legC, look, false) + drawLeg(hindX, legY, look.hind, look.legC, look, false);
    if (look.fore !== 'none') arms += [-1, 1].map((side) => ell(cx + side * (rx - 0.5), cy - ry * 0.05, look.fore === 'flipper' ? 4.6 : 3.8, look.fore === 'flipper' ? 11.5 : 8.5, look.fore === 'flipper' ? noahMixColor(look.legC, INK, 0.1) : look.legC, rot(side * -20, cx + side * (rx - 1), cy - ry * 0.4))
      + (look.fore === 'hoof' ? blob(cx + side * (rx + 2.6), cy + ry * 0.26, 3, 2.4, INK) : '')).join('');
  } else if (look.plan === 'fish' && !frame.legH) {
    if (look.fore !== 'none') nearLegs += ell(cx - rx * 0.22, cy + ry * 0.62, 7.5, 3.6, look.fore === 'flipper' ? look.footC : look.legC, rot(28, cx - rx * 0.22, cy + ry * 0.62));
  } else {
    farLegs += drawLeg(foreX + 5, legY, look.fore, look.legC, look, true) + drawLeg(hindX + 5, legY, look.hind, look.legC, look, true);
    nearLegs += drawLeg(foreX, legY, look.fore, look.legC, look, false) + drawLeg(hindX, legY, look.hind, look.legC, look, false);
  }
  const neck = look.plan === 'quad' && look.neck > 0.2 ? limb(`M${f(cx - rx * 0.62)} ${f(cy - ry * 0.25)}L${f(hx + r * 0.2)} ${f(hy + r * 0.55)}`, look.c1, 8.5)
    : upright && look.neck > 0.25 ? limb(`M${f(cx - 1)} ${f(cy - ry * 0.7)}L${f(hx)} ${f(hy + r * 0.5)}`, look.c1, 7) : '';
  const head = (look.coat === 'wool' ? [-1, 0, 1].map((i) => ell(hx + i * r * 0.36, hy - r * 0.86, r * 0.3, r * 0.3, look.c1)).join('') : '')
    + `<ellipse cx="${f(hx)}" cy="${f(hy)}" rx="${f(hrx)}" ry="${f(hry)}" fill="${look.headC}" ${OUT}/>`;
  const creature = [
    drawTail(look, frame), drawBackBehind(look, frame), farLegs, body, drawPattern(look, frame, bodyClip), drawBackFront(look, frame), nearLegs, arms, neck,
    drawHorns(look, frame, false), drawEars(look, frame, false), head, drawFace(look, frame, headClip), drawEars(look, frame, true), drawHorns(look, frame, true), drawWorn(gear, look, frame, headClip),
  ].join('');
  // 枠いっぱいに描く。代を重ねるほど、少し大きく。
  const extent = extentOf(look, frame, gear);
  const scale = Math.round(Math.min((GROUND - 9) / (GROUND - extent.top), 104 / (extent.right - extent.left), 1.5) * noahCreatureGrowth(phenotype.generation) * 1000) / 1000;
  const middle = (extent.left + extent.right) / 2;
  const family = noahTopicFamily(phenotype.topic), ground = noahMixColor(NOAH_FAMILY_VIEW[family].color, WHITE, 0.72);
  const frameColor = ['', '#c57a3d', '#aeb6c2', '#e3ac00'][gear.frame ?? 0];
  const label = options.label ? ` role="img" aria-label="${options.label.replace(/[<>&"]/gu, '')}"` : ' aria-hidden="true"';
  return `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 120 120"${label}>`
    + `<defs><clipPath id="${bodyClip}">${clipShape}</clipPath><clipPath id="${headClip}"><ellipse cx="${f(hx)}" cy="${f(hy)}" rx="${f(hrx - 1)}" ry="${f(hry - 1)}"/></clipPath></defs>`
    + (options.background === false ? '' : `<rect x="1.5" y="1.5" width="117" height="117" rx="24" fill="${ground}"${frameColor ? ` stroke="${frameColor}" stroke-width="3"` : ''}/>`)
    + drawAura(gear.aura ?? 0)
    + blob(60, GROUND + 1.5, Math.min(44, ((extent.right - extent.left) / 2) * scale * 0.9), 4, INK, 'opacity=".13"')
    + `<g transform="translate(60 ${GROUND}) scale(${scale}) translate(${f(-middle)} ${-GROUND})"${options.resting ? ' opacity=".45" style="filter:grayscale(1)"' : ''}>${creature}</g>`
    + (gear.item ? drawItem(phenotype.topic, 17, 101) : '')
    + '</svg>';
}
