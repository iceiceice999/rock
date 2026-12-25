'use client';

import { useEffect, useId, useRef, useState, type CSSProperties, type ReactNode } from 'react';
import {
  NOAH_PANELS_ALL, NOAH_PANEL_REEL_MS, NOAH_PANEL_SCENES, NOAH_PANEL_STARTED, noahPanelLook, noahPanelReel, noahPanelSignText, noahPanelWindow, noahWorkPanels,
  type NoahPanelEyes, type NoahPanelHead, type NoahPanelItem, type NoahPanelLook, type NoahPanelRun, type NoahPanelSign, type NoahWorkPanel,
} from '@/lib/noah-work-panels';
import type { NoahLocale } from '@/lib/noah-i18n';
import type { NoahPanelExportFormat, NoahPanelExportSign, NoahPanelShape } from '@/lib/noah-panel-export';
import { useNoahLocale } from './noah-locale';
import styles from './noah-work-panels.module.css';

type Scene = keyof typeof NOAH_PANEL_SCENES;
type Copy = {
  character: (label: string) => string; count: (at: number, total: number) => string; episode: (n: number) => string; more: (n: number) => string;
  items: (n: number) => string; pictures: (n: number) => string; picturesTitle: string; today: (n: number) => string; next: (time: string) => string;
  play: string; close: string; save: string; withText: string; saving: string; saved: Record<NoahPanelExportFormat, string>; notSaved: string;
};
const COPY = {
  ja: { character: (label) => label + 'の場面のキャラクター', count: (at, total) => at + ' / 全 ' + total + ' コマ', episode: (n) => '第 ' + n + ' 話', more: (n) => 'ほか ' + n + ' コマ',
    items: (n) => n + ' 件', pictures: (n) => n + ' 枚', picturesTitle: '届いた画像', today: (n) => '今日 ' + n + ' 回目', next: (time) => '次は ' + time, play: '場面を見る', close: '閉じる',
    save: '保存する', withText: '文字も入れる', saving: '書き出しています…', saved: { video: '動画で保存した', gif: 'GIF で保存した', image: '絵で保存した' }, notSaved: '保存できなかった' },
  en: { character: (label) => label + ' scene character', count: (at, total) => at + ' / ' + total + ' panels', episode: (n) => 'Episode ' + n, more: (n) => n + (n === 1 ? ' more panel' : ' more panels'),
    items: (n) => n + (n === 1 ? ' item' : ' items'), pictures: (n) => n + (n === 1 ? ' image' : ' images'), picturesTitle: 'Images received', today: (n) => 'Run ' + n + ' today', next: (time) => 'Next: ' + time, play: 'Watch the scenes', close: 'Close',
    save: 'Save', withText: 'Include the result text', saving: 'Preparing the file…', saved: { video: 'Saved as a video', gif: 'Saved as a GIF', image: 'Saved as a picture' }, notSaved: 'Could not save' },
  'zh-CN': { character: (label) => label + '场景的角色', count: (at, total) => '第 ' + at + ' 格，共 ' + total + ' 格', episode: (n) => '第 ' + n + ' 话', more: (n) => '另有 ' + n + ' 格',
    items: (n) => n + ' 项', pictures: (n) => n + ' 张', picturesTitle: '收到的图片', today: (n) => '今天第 ' + n + ' 次', next: (time) => '下次：' + time, play: '查看场景', close: '关闭',
    save: '保存', withText: '包含文字', saving: '正在导出……', saved: { video: '已保存为视频', gif: '已保存为 GIF', image: '已保存为图片' }, notSaved: '未能保存' },
  ko: { character: (label) => label + ' 장면의 캐릭터', count: (at, total) => at + ' / 전체 ' + total + ' 컷', episode: (n) => '제 ' + n + '화', more: (n) => '그 외 ' + n + '컷',
    items: (n) => n + '건', pictures: (n) => n + '장', picturesTitle: '받은 이미지', today: (n) => '오늘 ' + n + '번째', next: (time) => '다음: ' + time, play: '장면 보기', close: '닫기',
    save: '저장하기', withText: '글자도 넣기', saving: '내보내는 중…', saved: { video: '동영상으로 저장했어요', gif: 'GIF로 저장했어요', image: '그림으로 저장했어요' }, notSaved: '저장하지 못했어요' },
  es: { character: (label) => 'Personaje de la escena: ' + label, count: (at, total) => at + ' / ' + total + ' viñetas', episode: (n) => 'Episodio ' + n, more: (n) => n + (n === 1 ? ' viñeta más' : ' viñetas más'),
    items: (n) => n + (n === 1 ? ' elemento' : ' elementos'), pictures: (n) => n + (n === 1 ? ' imagen' : ' imágenes'), picturesTitle: 'Imágenes recibidas', today: (n) => 'Ejecución ' + n + ' de hoy', next: (time) => 'Próxima: ' + time, play: 'Ver las escenas', close: 'Cerrar',
    save: 'Guardar', withText: 'Incluir el texto', saving: 'Preparando el archivo…', saved: { video: 'Guardado como video', gif: 'Guardado como GIF', image: 'Guardado como imagen' }, notSaved: 'No se pudo guardar' },
  ar: { character: (label) => 'شخصية المشهد: ' + label, count: (at, total) => at + ' / ' + total + ' لوحات', episode: (n) => 'الحلقة ' + n, more: (n) => 'لوحات أخرى: ' + n,
    items: (n) => 'عدد العناصر: ' + n, pictures: (n) => 'عدد الصور: ' + n, picturesTitle: 'الصور المستلمة', today: (n) => 'التشغيل رقم ' + n + ' اليوم', next: (time) => 'التالي: ' + time, play: 'عرض المشاهد', close: 'إغلاق',
    save: 'حفظ', withText: 'تضمين النص', saving: 'جارٍ تجهيز الملف…', saved: { video: 'حُفظ كفيديو', gif: 'حُفظ بصيغة GIF', image: 'حُفظ كصورة' }, notSaved: 'تعذر الحفظ' },
} satisfies Record<NoahLocale, Copy>;

const INK = '#141414', FILL = 'var(--c)';
/** 線の絵。黒い線・白い面で始め、色の面だけ fill を渡す。 */
function Line({ d, fill = '#FFFFFF', width = 4 }: { d: string; fill?: string; width?: number }) {
  return <path d={d} fill={fill} stroke={INK} strokeWidth={width} strokeLinejoin="round" strokeLinecap="round" />;
}
/** 太い棒（腕・柄）。黒いふちの中に、面の色を通す。 */
function Bar({ d, fill = '#FFFFFF', width = 13 }: { d: string; fill?: string; width?: number }) {
  return <><path d={d} fill="none" stroke={INK} strokeWidth={width} strokeLinejoin="round" strokeLinecap="round" />
    <path d={d} fill="none" stroke={fill} strokeWidth={width - 7} strokeLinejoin="round" strokeLinecap="round" /></>;
}

/** 場面の小道具と腕。キャラクター（54,56 から 120×140）と同じ、240×200 の場所に重ねる。黒い影だけにしても、外の形が 9 つとも違う。 */
const SCENE_ART: Record<Scene, ReactNode> = {
  // 紙の山
  gather: <><Bar d="M152 148 Q164 142 176 130" /><Line d="M164 180 H234 V194 H164 Z" /><Line d="M170 166 L234 160 L236 175 L171 181 Z" fill={FILL} /><Line d="M163 149 H226 V164 H163 Z" />
    <Line d="M172 135 L233 129 L235 144 L173 150 Z" fill={FILL} /><Line d="M176 90 L213 82 L222 120 L185 128 Z" /><Line d="M185 100 L206 95 M188 112 L209 107" fill="none" width={3} /></>,
  // てんびん
  compare: <><Bar d="M152 148 Q172 158 194 146" /><Line d="M198 82 V188 M176 194 H222 M168 98 L228 78" fill="none" width={7} /><Line d="M168 98 L156 132 M168 98 L182 132 M228 78 L216 110 M228 78 L237 110" fill="none" width={3} />
    <Line d="M151 132 H187 Q169 154 151 132 Z" fill={FILL} /><Line d="M208 110 H238 Q223 130 208 110 Z" /></>,
  // 黒板と指し棒
  explain: <><Line d="M178 126 L168 194 M222 126 L232 194" fill="none" width={6} /><Line d="M160 54 H237 V128 H160 Z" fill={INK} /><Line d="M167 61 H230 V121 H167 Z" /><path d="M176 74 H204 M176 88 H222 M176 102 H196" fill="none" stroke={FILL} strokeWidth="5" strokeLinecap="round" />
    <Bar d="M152 148 Q164 154 172 146" /><Line d="M172 146 L212 104" fill="none" width={5} /></>,
  // かなづちを握った手と、作業台
  make: <><Line d="M164 168 H238 V180 H164 Z" fill={FILL} /><Line d="M176 180 V194 M226 180 V194" fill="none" width={7} /><Line d="M196 152 H226 V168 H196 Z" /><Bar d="M174 142 L204 100" fill={FILL} /><Line d="M190 76 L228 103 L218 117 L180 90 Z" />
    <Bar d="M152 148 Q162 152 172 144" /><Line d="M164 142 A10 10 0 1 0 184 142 A10 10 0 1 0 164 142 Z" /><Line d="M230 142 L238 134 M214 142 V130" fill="none" width={3} /></>,
  // 三脚に載せた望遠鏡
  remind: <><Line d="M196 118 L174 194 M196 118 V194 M196 118 L220 194" fill="none" width={6} /><Line d="M148 128 L163 118 L172 132 L157 142 Z" /><Line d="M160 118 L212 82 L228 107 L175 141 Z" fill={FILL} /><Line d="M209 78 L222 69 L238 101 L228 110 Z" /><Bar d="M150 152 Q166 158 178 140" /></>,
  // 飛んでいく封筒
  act: <><Bar d="M152 146 Q162 144 170 136" /><Line d="M168 104 L228 88 L238 134 L178 150 Z" /><Line d="M168 104 L208 124 L228 88 Z" fill={FILL} /><Line d="M160 170 H196 M176 184 H222" fill="none" /></>,
  // 本人へ差し出す手と、呼ぶ印
  owner: <><Bar d="M150 148 Q172 164 196 152" width={18} /><Line d="M190 148 L194 132 Q200 126 204 133 L206 146 H232 Q240 149 234 155 L222 164 Q206 170 193 164 Z" />
    <Line d="M203 66 H227 L221 106 H209 Z" fill={FILL} /><Line d="M208 119 A7 7 0 1 0 222 119 A7 7 0 1 0 208 119 Z" fill={FILL} /></>,
  // 両手で星を掲げる
  done: <><Bar d="M76 140 Q36 96 90 40" /><Bar d="M152 140 Q192 96 138 40" /><Line d="M114 3 L122 21 L142 23 L127 36 L131 55 L114 45 L97 55 L101 36 L86 23 L106 21 Z" fill="#FFD84D" />
    <Line d="M196 44 L208 34 M202 66 H218 M32 44 L20 34 M26 66 H10" fill="none" /></>,
  // 台に腰を下ろし、足を前に投げ出す
  stopped: <><Line d="M56 176 H172 V194 H56 Z" fill={FILL} /><Bar d="M76 148 Q58 160 70 174" /><Bar d="M150 148 Q168 158 156 172" /><Bar d="M100 172 H206" width={16} /><Bar d="M116 184 H222" width={16} />
    <Line d="M200 154 H212 V180 H200 Z" fill={INK} /><Line d="M216 166 H228 V193 H216 Z" fill={INK} /><Line d="M178 118 h1 M194 118 h1 M210 118 h1" fill="none" width={8} /></>,
};

const BASE_ART: Record<NoahPanelLook['base'], ReactNode> = {
  object: <><path d="M38 52 C30 10, 90 10, 82 52" fill="none" stroke={INK} strokeWidth="13" strokeLinecap="round" /><path d="M38 52 C30 10, 90 10, 82 52" fill="none" stroke={FILL} strokeWidth="6" strokeLinecap="round" />
    <ellipse cx="60" cy="88" rx="44" ry="40" fill={FILL} stroke={INK} strokeWidth="4" /><path d="M28 78 C30 66, 40 58, 50 56" fill="none" stroke="#FFFFFF" strokeWidth="4" strokeLinecap="round" /></>,
  robot: <><Line d="M60 30 L60 14" /><circle cx="60" cy="11" r="6" fill={FILL} stroke={INK} strokeWidth="4" /><rect x="18" y="30" width="84" height="96" rx="18" fill={FILL} stroke={INK} strokeWidth="4" />
    <rect x="28" y="66" width="64" height="48" rx="12" fill="#FFFFFF" stroke={INK} strokeWidth="4" /><Line d="M6 82 L18 82 M102 82 L114 82" /></>,
  animal: <><Line d="M26 58 C2 56, 0 106, 20 110 C34 102, 36 76, 26 58 Z" fill={FILL} /><Line d="M94 58 C118 56, 120 106, 100 110 C86 102, 84 76, 94 58 Z" fill={FILL} />
    <ellipse cx="60" cy="88" rx="42" ry="40" fill="#FFFFFF" stroke={INK} strokeWidth="4" /><ellipse cx="74" cy="85" rx="14" ry="13" fill={FILL} /><ellipse cx="60" cy="97" rx="5" ry="3.5" fill={INK} /></>,
  human: <><Line d="M26 126 C26 92, 94 92, 94 126 Z" fill={FILL} /><circle cx="60" cy="80" r="36" fill="#FFFFFF" stroke={INK} strokeWidth="4" /><path d="M25 74 C28 40, 92 40, 95 74 C80 60, 44 58, 25 74 Z" fill={INK} /></>,
};
const FACE_ART = <><ellipse cx="34" cy="99" rx="6" ry="4" fill="#FFB3AD" /><ellipse cx="86" cy="99" rx="6" ry="4" fill="#FFB3AD" />
  <path d="M52 102 Q60 110 68 102" fill="none" stroke={INK} strokeWidth="3" strokeLinecap="round" /><path d="M46 126 L44 138 M74 126 L76 138" fill="none" stroke={INK} strokeWidth="5" strokeLinecap="round" /></>;
const OPEN_EYE = (x: number) => <><circle cx={x} cy="86" r="6" fill={INK} /><circle cx={x + 2} cy="84" r="2" fill="#FFFFFF" /></>;
const EYE_ART: Record<NoahPanelEyes, ReactNode> = {
  open: <>{OPEN_EYE(46)}{OPEN_EYE(74)}</>,
  smile: <Line d="M39 89 Q46 78 53 89 M67 89 Q74 78 81 89" fill="none" />,
  wide: <><circle cx="46" cy="85" r="9" fill="#FFFFFF" stroke={INK} strokeWidth="3" /><circle cx="74" cy="85" r="9" fill="#FFFFFF" stroke={INK} strokeWidth="3" /><circle cx="46" cy="85" r="4" fill={INK} /><circle cx="74" cy="85" r="4" fill={INK} /></>,
  side: <><ellipse cx="46" cy="86" rx="9" ry="7" fill="#FFFFFF" stroke={INK} strokeWidth="3" /><ellipse cx="74" cy="86" rx="9" ry="7" fill="#FFFFFF" stroke={INK} strokeWidth="3" /><circle cx="50" cy="86" r="4" fill={INK} /><circle cx="78" cy="86" r="4" fill={INK} /></>,
  wink: <>{OPEN_EYE(46)}<Line d="M67 83 L80 87 L67 91" fill="none" /></>,
  calm: <Line d="M39 86 H53 M67 86 H81" fill="none" width={5} />,
};
/** 頭の形。足もと（60,138）を動かさずに、幅と高さを変える。 */
const HEAD_SHAPE: Record<NoahPanelHead, string> = {
  round: '', slim: 'translate(60 138) scale(0.8 1.05) translate(-60 -138)', sturdy: 'translate(60 138) scale(1.13 0.84) translate(-60 -138)',
};
/** 持ち物。48×48。 */
const ITEM_ART: Record<NoahPanelItem, ReactNode> = {
  coin: <><Line d="M5 24 A19 19 0 1 0 43 24 A19 19 0 1 0 5 24 Z" fill={FILL} /><Line d="M24 14 L33 24 L24 34 L15 24 Z" width={3} /></>,
  device: <><Line d="M11 3 H37 V45 H11 Z" fill={FILL} /><Line d="M17 10 H31 V26 H17 Z" width={3} /><Line d="M19 35 h1 M28 35 h1" fill="none" width={5} /></>,
  book: <><Line d="M24 12 Q14 4 3 9 V39 Q14 34 24 42 Z" fill={FILL} /><Line d="M24 12 Q34 4 45 9 V39 Q34 34 24 42 Z" /></>,
  paper: <><Line d="M9 3 H29 L40 14 V45 H9 Z" /><Line d="M29 3 V14 H40" fill={FILL} width={3} /><Line d="M16 24 H32 M16 33 H28" fill="none" width={3} /></>,
  board: <><Line d="M6 9 H42 V45 H6 Z" fill={FILL} /><Line d="M17 3 H31 V14 H17 Z" width={3} /><Line d="M14 25 L20 31 L32 20" fill="none" /></>,
  bag: <><Line d="M16 16 V5 H32 V16" fill="none" /><Line d="M3 16 H45 V43 H3 Z" fill={FILL} /><Line d="M3 28 H45 M24 25 V32" fill="none" width={3} /></>,
  cone: <><Line d="M12 30 L17 45 H25 L21 29" /><Line d="M4 19 L38 5 V41 L4 31 Z" fill={FILL} /><Line d="M38 5 Q47 23 38 41 Z" /></>,
  wrench: <Line d="M30 4 A12 12 0 0 0 23 20 L4 38 L11 45 L29 27 A12 12 0 0 0 44 15 L35 20 L28 13 Z" fill={FILL} />,
  stick: <><Line d="M36 3 L45 12 L17 40 L5 43 L8 31 Z" fill={FILL} /><Line d="M30 9 L39 18 M8 31 L17 40" fill="none" width={3} /></>,
  lens: <><Line d="M29 30 L43 44" fill="none" width={8} /><Line d="M4 19 A15 15 0 1 0 34 19 A15 15 0 1 0 4 19 Z" /><Line d="M11 18 Q13 11 20 11" fill="none" width={3} /></>,
  cap: <><Line d="M7 30 Q8 9 26 9 Q41 10 41 30 Z" fill={FILL} /><Line d="M5 30 H46 Q47 38 38 38 H5 Z" /></>,
  cup: <><Line d="M34 20 H40 Q46 28 34 34" fill="none" /><Line d="M5 16 H35 V32 Q34 43 20 43 Q6 43 5 32 Z" fill={FILL} /><Line d="M14 9 V4 M25 9 V4" fill="none" width={3} /></>,
  umbrella: <><Line d="M24 23 V40 Q24 46 31 43" fill="none" /><Line d="M3 25 Q6 4 24 4 Q42 4 45 25 L34 21 L24 25 L14 21 Z" fill={FILL} /></>,
  flag: <><Line d="M9 3 V46" fill="none" width={5} /><Line d="M9 5 L43 11 L31 19 L41 28 L9 28 Z" fill={FILL} /></>,
  key: <><Line d="M22 22 L43 43 M35 35 L41 29 M29 29 L34 24" fill="none" width={6} /><Line d="M3 14 A11 11 0 1 0 25 14 A11 11 0 1 0 3 14 Z" fill={FILL} /><Line d="M11 14 h5" fill="none" /></>,
};

type Place = readonly [scaleX: number, scaleY: number, x: number, y: number];
/** 上の線の絵（決まった形だけ。hook は無い）を、端末に保存する絵のための線の並びに直す。同じ絵を 2 つ持たないため。 */
function shapesOf(node: ReactNode, at: Place): NoahPanelShape[] {
  if (Array.isArray(node)) return (node as ReactNode[]).flatMap((child) => shapesOf(child, at));
  if (!node || typeof node !== 'object' || !('props' in node)) return [];
  const { type } = node, props = node.props as Record<string, number> & { d: string; fill?: string; stroke?: string; children?: ReactNode };
  if (typeof type === 'function') return shapesOf((type as (props: unknown) => ReactNode)(props), at);
  if (typeof type !== 'string') return shapesOf(props.children, at);
  const { cx, cy, x, y, width, height } = props, rx = props.rx ?? props.r, ry = props.ry ?? rx;
  const d = type === 'path' ? props.d
    : type === 'rect' ? `M${x + rx} ${y} h${width - 2 * rx} a${rx} ${rx} 0 0 1 ${rx} ${rx} v${height - 2 * rx} a${rx} ${rx} 0 0 1 ${-rx} ${rx} h${2 * rx - width} a${rx} ${rx} 0 0 1 ${-rx} ${-rx} v${2 * rx - height} a${rx} ${rx} 0 0 1 ${rx} ${-rx} Z`
    : `M${cx - rx} ${cy} a${rx} ${ry} 0 1 0 ${2 * rx} 0 a${rx} ${ry} 0 1 0 ${-2 * rx} 0 Z`;
  return [{ d, fill: props.fill, stroke: props.stroke, width: Number(props.strokeWidth ?? 1), at }];
}
/** Character と同じ重ね方。決まった絵（picture）は読みに行かず、属性から組んだ姿で描く。 */
function characterShapes(panel: NoahWorkPanel): NoahPanelShape[] {
  const { base, head = 'round', eyes = 'open', item } = noahPanelLook(panel.agent);
  const [scaleX, scaleY] = (/scale\(([\d.]+) ([\d.]+)\)/u.exec(HEAD_SHAPE[head]) ?? ['', '1', '1']).slice(1).map(Number), whole: Place = [1, 1, 0, 0];
  const body: Place = [scaleX, scaleY, 54 + 60 * (1 - scaleX), 56 + 138 * (1 - scaleY)];
  return [
    ...[BASE_ART[base], FACE_ART, EYE_ART[eyes]].flatMap((part) => shapesOf(part, body)),
    ...(item ? [
      ...(panel.scene !== 'done' && panel.scene !== 'stopped' ? shapesOf(<Bar d="M78 148 Q60 146 46 154" />, whole) : []),
      ...shapesOf(ITEM_ART[item], [52 / 48, 52 / 48, 2, 142]),
    ] : []),
    ...shapesOf(SCENE_ART[panel.scene], whole),
  ];
}

/** 今描くコマに要る絵だけを、symbol として 1 回ずつ置く（一覧で並んでも、使わない絵を増やさない）。 */
function PanelSymbols({ id, panels }: { id: string; panels: readonly NoahWorkPanel[] }) {
  const looks = panels.map((panel) => noahPanelLook(panel.agent));
  const scenes = new Set(panels.map((panel) => panel.scene)), bases = new Set(looks.map((look) => look.base));
  const eyes = new Set(looks.map((look) => look.eyes ?? 'open')), items = new Set(looks.flatMap((look) => look.item ?? []));
  return <svg aria-hidden="true" width="0" height="0" className={styles.symbols}>
    <defs>
      <symbol id={id + '-face'} viewBox="0 0 120 140">{FACE_ART}</symbol>
      {[...bases].map((base) => <symbol key={'b' + base} id={id + '-base-' + base} viewBox="0 0 120 140">{BASE_ART[base]}</symbol>)}
      {[...eyes].map((eye) => <symbol key={'e' + eye} id={id + '-eyes-' + eye} viewBox="0 0 120 140">{EYE_ART[eye]}</symbol>)}
      {[...items].map((item) => <symbol key={'i' + item} id={id + '-item-' + item} viewBox="0 0 48 48">{ITEM_ART[item]}</symbol>)}
      {[...scenes].map((scene) => <symbol key={'s' + scene} id={id + '-scene-' + scene} viewBox="0 0 240 200">{SCENE_ART[scene]}</symbol>)}
    </defs>
  </svg>;
}

function Character({ panel, id, label }: { panel: NoahWorkPanel; id: string; label: string }) {
  const { base, head = 'round', eyes = 'open', item } = noahPanelLook(panel.agent);
  const picture = panel.agent?.picture;
  const [broken, setBroken] = useState<string | null>(null);
  const own = picture && broken !== picture ? picture : null;
  const part = (name: string) => <use href={'#' + id + '-' + name} width="120" height="140" />;
  /* oxlint-disable-next-line jsx-a11y/prefer-tag-over-role -- 既存の SVG の形を、一枚の絵として読み上げる。 */
  return <svg className={styles.character} viewBox="0 0 240 200" role="img" aria-label={label}>
    <g transform="translate(54 56)">
      {own ? <image href={own} width="120" height="140" preserveAspectRatio="xMidYMax meet" onError={() => setBroken(own)} />
        : <g transform={HEAD_SHAPE[head] || undefined} data-head={head}>{part('base-' + base)}{part('face')}{part('eyes-' + eyes)}</g>}
    </g>
    {!own && item && <>
      {panel.scene !== 'done' && panel.scene !== 'stopped' && <Bar d="M78 148 Q60 146 46 154" />}
      <use href={'#' + id + '-item-' + item} x="2" y="142" width="52" height="52" />
    </>}
    <use href={'#' + id + '-scene-' + panel.scene} width="240" height="200" />
  </svg>;
}

const wholeNumber = (value: unknown): value is number => Number.isSafeInteger(value) && (value as number) >= 0;

/** 看板の字。題は、訳がある決まった言葉（「届いた一覧」など）なら、見る人の言葉にしてから切る。 */
function signWords(sign: NoahPanelSign, copy: Copy, t: (text: string) => string): Required<NoahPanelExportSign> | null {
  const title = sign.images ? copy.picturesTitle : typeof sign.title === 'string' ? noahPanelSignText(t(sign.title)) : '';
  const count = wholeNumber(sign.count) ? (sign.images ? copy.pictures : copy.items)(sign.count) : '';
  return title || count ? { title, count } : null;
}
/** 成果の看板。題も件数も、文字としてだけ描く（リンクや HTML として読まない）。 */
function Sign({ sign, copy }: { sign: NoahPanelSign; copy: Copy }) {
  const { t } = useNoahLocale();
  const words = signWords(sign, copy, t);
  if (!words) return null;
  const { title, count } = words;
  return <p className={styles.sign} data-noah-panel-sign>
    {title && <span dir="auto">{title}</span>}
    {count && <strong>{count}</strong>}
  </p>;
}

type PanelProps = { panel: NoahWorkPanel; id: string; locale: NoahLocale; final?: boolean; sign?: NoahPanelSign | null; story?: number; started?: boolean };
function Panel({ panel, id, locale, final = false, sign, story, started = false }: PanelProps) {
  const [label, bubble, sfx] = (started ? NOAH_PANEL_STARTED : NOAH_PANEL_SCENES[panel.scene])[locale];
  const { hex } = noahPanelLook(panel.agent), copy = COPY[locale];
  // まだ始まっていない工程に「いま 作ってる」と言わせない。札と絵だけを出す。
  const talks = panel.state !== 'next';
  return <figure className={styles.panel} data-surface={panel.index % 3} data-state={panel.state} data-scene={panel.scene}
    data-final={final || undefined} style={{ '--c': hex } as CSSProperties}>
    <figcaption className={styles.label}>{story === undefined ? panel.index + 1 : copy.episode(story)} · {label}</figcaption>
    {talks && <p className={styles.bubble}>{bubble}</p>}
    {talks && sfx && <span className={styles.sfx}>{sfx}</span>}
    {sign && panel.scene === 'done' && <Sign sign={sign} copy={copy} />}
    <Character panel={panel} id={id} label={copy.character(label)} />
  </figure>;
}

/** 同時に動く絵は、ページ全体で 1 つまで。今動いている絵を止める関数を持つ。 */
let stopMoving: (() => void) | null = null;

/** 終わりの 1 枚。押すと、済んだ場面を順に見せ、5 秒で 1 回だけ動いて止まる。動きを減らす設定の人には、同じ場面を横に並べる。 */
function Finale({ final, panels, id, locale, sign }: { final: NoahWorkPanel; panels: readonly NoahWorkPanel[]; id: string; locale: NoahLocale; sign?: NoahPanelSign | null }) {
  const { t } = useNoahLocale();
  const words = sign && final.scene === 'done' ? signWords(sign, COPY[locale], t) : null;
  const [view, setView] = useState<'still' | 'moving' | 'row'>('still');
  const box = useRef<HTMLDivElement>(null);
  useEffect(() => {
    if (view !== 'moving') return;
    const stop = () => setView('still');
    stopMoving?.();
    stopMoving = stop;
    const timer = window.setTimeout(stop, NOAH_PANEL_REEL_MS);
    const watcher = box.current && typeof IntersectionObserver !== 'undefined'
      ? new IntersectionObserver((entries) => { if (entries.at(-1)?.isIntersecting === false) stop(); }) : null;
    if (box.current) watcher?.observe(box.current);
    return () => {
      window.clearTimeout(timer);
      watcher?.disconnect();
      if (stopMoving === stop) stopMoving = null;
    };
  }, [view]);
  const press = () => {
    if (view !== 'still') { setView('still'); return; }
    setView(window.matchMedia?.('(prefers-reduced-motion: reduce)').matches ? 'row' : 'moving');
  };
  return <><div className={styles.finale} ref={box}>
    <div className={styles.stage}>
      <Panel panel={final} id={id} locale={locale} sign={sign} final />
      <button type="button" className={styles.play} aria-expanded={view !== 'still'} onClick={press}><span>{view === 'still' ? COPY[locale].play : COPY[locale].close}</span></button>
    </div>
    {view !== 'still' && <div className={styles.reel} data-moving={view === 'moving' || undefined} data-noah-panel-reel={view}>
      {noahPanelReel(panels, final).map(({ panel, startMs, ms }, index) => <div key={index} className={styles.frame} style={{ '--at': startMs + 'ms', '--for': ms + 'ms' } as CSSProperties}>
        <Panel panel={panel} id={id} locale={locale} sign={panel === final ? sign : null} final={panel === final} />
      </div>)}
      {view === 'moving' && <span className={styles.reelTime} aria-hidden="true" />}
    </div>}
  </div>
  {/* 別の成果に替わったら、「文字も入れる」の選びを引き継がない。 */}
  <SaveReel key={JSON.stringify(words)} final={final} panels={panels} locale={locale} words={words} /></>;
}

/** 終わりの 5 秒の動きを、自分の端末に保存する（R-eve-work-panels-09）。成果の文字は、本人が選んだ時だけ入れる。 */
function SaveReel({ final, panels, locale, words }: { final: NoahWorkPanel; panels: readonly NoahWorkPanel[]; locale: NoahLocale; words: NoahPanelExportSign | null }) {
  const copy = COPY[locale];
  const [withText, setWithText] = useState(false);
  const [state, setState] = useState<'idle' | 'saving' | 'failed' | NoahPanelExportFormat>('idle');
  const own = useRef({});
  const save = async () => {
    setState('saving');
    try {
      const { noahPanelExportPlan, saveNoahPanelReel } = await import('@/lib/noah-panel-export');
      setState(await saveNoahPanelReel(own.current, noahPanelExportPlan(panels, final, { locale, art: characterShapes, sign: words, withText })) ?? 'failed');
    } catch { setState('failed'); }
  };
  return <div className={styles.save} data-noah-panel-save>
    <button type="button" disabled={state === 'saving'} onClick={() => void save()}>{copy.save}</button>
    {words && <label><input type="checkbox" checked={withText} disabled={state === 'saving'} onChange={(event) => { setWithText(event.target.checked); setState('idle'); }} /><span>{copy.withText}</span></label>}
    <output>{state === 'idle' ? '' : state === 'saving' ? copy.saving : state === 'failed' ? copy.notSaved : copy.saved[state]}</output>
  </div>;
}

const RUN_STATES: readonly unknown[] = ['running', 'waiting', 'succeeded', 'failed', 'stopped'];
/** 記録の形が古い・欠けている時は null（画面は、文字の進み具合だけになる）。 */
function readRun(run: NoahPanelRun | null | undefined) {
  try {
    if (!run || !Array.isArray(run.steps) || !RUN_STATES.includes(run.state) || !Number.isFinite(run.current)) return null;
    if (!run.steps.every((step) => step && wholeNumber(step.index))) return null;
    return noahWorkPanels(run);
  } catch { return null; }
}

/** 次の時刻。今日でない時は、今日の時刻と読み違えないように、日付も付ける。 */
function nextTime(at: number, locale: NoahLocale): string {
  const date = new Date(at), two = (value: number) => String(value).padStart(2, '0');
  const time = two(date.getHours()) + ':' + two(date.getMinutes());
  return date.toDateString() === new Date().toDateString() ? time
    : new Intl.DateTimeFormat(locale, { month: 'short', day: 'numeric', numberingSystem: 'latn' }).format(date) + ' ' + time;
}
function todayText(today: NonNullable<NoahPanelRun['today']>, locale: NoahLocale): string {
  const copy = COPY[locale], at = today.nextAt;
  return [
    wholeNumber(today.runs) && today.runs > 0 ? copy.today(today.runs) : '',
    typeof at === 'number' && Math.abs(at) <= 8.64e15 ? copy.next(nextTime(at, locale)) : '',
  ].filter(Boolean).join(locale === 'ja' ? '・' : ' · ');
}

export type NoahWorkPanelsProps = {
  run: NoahPanelRun;
  /** 終わりの 1 枚に入れる看板（題と件数）。本人だけが見る画面でだけ渡される。無ければ「できた！」だけ。 */
  sign?: NoahPanelSign | null;
  /** 話の番号（第 n 話）と、前の話の終わりの 1 枚の元。null か無い時は、番号を出さない。 */
  episode?: { number: number; previous?: NoahPanelRun | null } | null;
  /** 一覧の中で使う。終わりの 1 枚だけを小さく出す（終わっていない仕事では、今のコマ 1 枚だけを小さく）。帯・済んだコマ・5 秒の動きは出さない。 */
  compact?: boolean;
};

export function NoahWorkPanels({ run, sign, episode, compact = false }: NoahWorkPanelsProps) {
  const { locale } = useNoahLocale();
  const id = useId();
  const read = readRun(run);
  if (!read) return null;
  const { panels, total, currentIndex } = read, copy = COPY[locale], today = run.today;
  // 続けて任せる仕事は終わりが無いので、「できた」を出さない。
  const final = today && read.final?.scene === 'done' ? null : read.final;
  const lead = final ? null : panels.find((panel) => panel.state === 'now') ?? panels.find((panel) => panel.state === 'next') ?? null;

  if (compact) {
    const only = final ?? lead ?? panels.at(-1);
    return only ? <div className={styles.book} data-noah-work-panels data-compact>
      <PanelSymbols id={id} panels={[only]} />
      <Panel panel={only} id={id} locale={locale} final={only === final} sign={sign} />
    </div> : null;
  }

  const reached = final ? panels : panels.filter((panel) => panel.state === 'done' || panel.state === 'stopped');
  const { shown, hidden } = noahPanelWindow(reached, run.steps.length);
  const number = episode && wholeNumber(episode.number) && episode.number > 0 ? episode.number : null;
  const previous = number !== null && number > 1 ? readRun(episode?.previous)?.final ?? null : null;
  // 記録がまだ無い間は、全部のコマの数が分からないので、数を出さない。
  const count = run.started ? '' : today ? todayText(today, locale) : final ? '' : copy.count(currentIndex, total);
  const drawn = [...shown, ...(lead ? [lead] : []), ...(previous ? [previous] : []), ...noahPanelReel(panels, final).map((scene) => scene.panel)];
  const more = hidden > 0 && <p className={styles.more}>{copy.more(hidden)}</p>;
  return <div className={styles.book} data-noah-work-panels>
    <PanelSymbols id={id} panels={drawn} />
    {number !== null && <div className={styles.story}>
      {previous && <div className={styles.previous}><Panel panel={previous} id={id} locale={locale} story={number - 1} final /></div>}
      <p>{copy.episode(number)}</p>
    </div>}
    {final && <div className={styles.episode}>
      {more}
      {shown.map((panel) => <Panel key={panel.index} panel={panel} id={id} locale={locale} />)}
      {today ? <Panel panel={final} id={id} locale={locale} final /> : <Finale final={final} panels={panels} id={id} locale={locale} sign={sign} />}
    </div>}
    {lead && <Panel panel={lead} id={id} locale={locale} started={run.started} />}
    {count && <div className={styles.progress} style={{ '--c': noahPanelLook(lead?.agent ?? null).hex } as CSSProperties}>
      {/* 終わりの無い仕事と、工程がとても多い仕事では、区切りの帯を描かない。 */}
      {!today && panels.length <= NOAH_PANELS_ALL && <div className={styles.segments} data-many={panels.length > 12 || undefined} aria-hidden="true">
        {[...panels.map((panel) => panel.state), 'next'].map((state, index) => <span key={index} data-state={state} />)}
      </div>}
      <span aria-live="polite">{count}</span>
    </div>}
    {!final && shown.length > 0 && <div className={styles.history}>
      {more}
      {shown.map((panel) => <Panel key={panel.index} panel={panel} id={id} locale={locale} />)}
    </div>}
  </div>;
}
