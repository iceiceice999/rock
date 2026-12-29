/**
 * Agent のカードの絵（型 a〜d。作業票 400）。1200×630。
 * 置き場所・字の大きさ・色は、見本のコード（docs/noah/assets/agent-card-20261225/reference/types.mjs）のまま写した。
 * 見本と違うのは、長い文・多い工程・工程の無い時にも、字が枠から出ないようにした所だけ。
 * 絵の道具（satori）は、子が 2 つ以上ある箱に display: flex を求めるので、箱は必ず box・col・row で作る。
 */
import { createElement, type CSSProperties, type ReactElement, type ReactNode } from 'react';
import { noahCardFit, noahCardOneLine, noahCardWidth, type NoahAgentCard, type NoahAgentCardType, type NoahCardFitted } from './noah-agent-card.ts';
import { noahPinColors } from './noah-pin-diagram.ts';

type Child = ReactNode;
const el = (type: string, props: Record<string, unknown>, ...children: Child[]): ReactElement => createElement(type, props, ...children.filter((child) => child !== null && child !== false && child !== ''));
const box = (style: CSSProperties, ...children: Child[]) => el('div', { style: { display: 'flex', ...style } }, ...children);
const col = (style: CSSProperties, ...children: Child[]) => box({ flexDirection: 'column', ...style }, ...children);
const row = (style: CSSProperties, ...children: Child[]) => box({ flexDirection: 'row', alignItems: 'center', ...style }, ...children);
const txt = (style: CSSProperties, value: string) => box(style, value);
const lines = (fitted: NoahCardFitted, style: CSSProperties) => col({}, ...fitted.lines.map((line) => txt({ fontSize: fitted.size, ...style }, line)));
/** 顔の札（点の絵。面は分野の色）。 */
function faceTile({ face }: NoahAgentCard, size: number, { radius = Math.round(size * 0.22), ring }: { radius?: number; ring?: { width: number; color: string } } = {}) {
  const across = face.sprite[0].length, down = face.sprite.length, inner = Math.round(size * 0.66);
  const d = face.sprite.flatMap((line, y) => Array.from(line).flatMap((dot, x) => dot === '#' ? [`M${x} ${y}h1v1h-1z`] : [])).join('');
  return box({ width: size, height: size, borderRadius: radius, background: face.ground, alignItems: 'center', justifyContent: 'center', ...(ring ? { border: `${ring.width}px solid ${ring.color}` } : {}) },
    el('svg', { width: inner, height: Math.round(inner * down / across), viewBox: `0 0 ${across} ${down}`, style: { display: 'flex' } }, el('path', { d, fill: face.color, shapeRendering: 'crispEdges' })));
}

const W = 1200, H = 630, PAD = 52, BAND_TOP = 512;
const F = 'Noah JP';

// ---------------------------------------------------------------------------
// 共通の部品
// ---------------------------------------------------------------------------
const chevron = (size: number, color: string, weight = 0.16) => el('svg', { width: size * 0.6, height: size, viewBox: '0 0 12 20', style: { display: 'flex' } },
  el('path', { d: 'M2 2 L10 10 L2 18', fill: 'none', stroke: color, strokeWidth: Math.max(2.4, 20 * weight), strokeLinecap: 'round', strokeLinejoin: 'round' }));

/** 「PR」の印。紹介リンクのカードだけに付ける。お礼・特典の事は書かない。 */
const prChip = (ink: string, ground: string) => txt({ fontSize: 20, fontWeight: 700, color: ink, background: ground, padding: '3px 12px 5px', borderRadius: 8, letterSpacing: 1 }, 'PR');

/** 「接続」の印（詳細の画面のボタンと同じ字。カード全体が押せる。押した先で接続できる、と分かる印）。 */
const connectPill = (label: string, ground: string, ink: string, size = 32) => row({ background: ground, borderRadius: 999, padding: `${Math.round(size * 0.36)}px ${Math.round(size * 0.8)}px ${Math.round(size * 0.44)}px ${Math.round(size * 0.95)}px`, gap: Math.round(size * 0.4) },
  txt({ fontSize: size, fontWeight: 900, color: ink, letterSpacing: 2 }, label), chevron(size * 0.72, ink));

/** 成果までの工程の棒。押す＝淡い色、Agent ＝強い色。 */
function pathBar(card: NoahAgentCard, { tapGround, tapInk, autoGround, autoInk, endGround, endInk }: Record<'tapGround' | 'tapInk' | 'autoGround' | 'autoInk' | 'endGround' | 'endInk', string>) {
  const { path } = card, height = 46, gap = 6, total = path.reduce((sum, s) => sum + (s.auto ? 1.7 : 1), 1.5), room = W - PAD * 2 - 98 - gap * path.length;
  const seg = (label: string, ground: string, ink: string, grow: number, first: boolean, last: boolean) => { const fitted = noahCardOneLine(label, room * grow / total - 12, [22, 20, 18, 16]); return row({ height, flexGrow: grow, flexBasis: 0, background: ground, justifyContent: 'center',
    borderRadius: first ? `${height / 2}px 8px 8px ${height / 2}px` : last ? `8px ${height / 2}px ${height / 2}px 8px` : 8 },
    txt({ fontSize: fitted.size, fontWeight: 700, color: ink, whiteSpace: 'nowrap' }, fitted.text)); };
  return row({ gap, flexGrow: 1 },
    ...path.map((s, i) => seg(s.label, s.auto ? autoGround : tapGround, s.auto ? autoInk : tapInk, s.auto ? 1.7 : 1, i === 0, false)),
    seg('成果が届く', endGround, endInk, 1.5, false, true));
}

// ---------------------------------------------------------------------------
// A: 困りごとが主役（字）
// ---------------------------------------------------------------------------
function typeA(card: NoahAgentCard, pr: boolean) {
  const a = { ...card, ...card.words }, plain = card.words.tier !== 1;
  const c = noahPinColors(card.face.tone), { dark } = c;
  // 書いた「困りごとの 1 行」がある時は 2 行まで。無い時（plain）は、今ある文を 3 行まで、小さい字で出す。
  const head = plain
    ? noahCardFit(a.pain, { boxWidth: 712, maxLines: 3, sizes: [52, 48, 44, 40] })
    : noahCardFit(a.pain, { boxWidth: 712, maxLines: 2, sizes: [74, 68, 62, 56, 50] });
  const short = plain ? null : [33, 30].find((size) => noahCardWidth(a.does) * size <= 664), does = noahCardFit(a.does, { boxWidth: 660, maxLines: 2, sizes: [28, 26, 24] });
  const f = card.facts.filter((x) => x.key !== 'checked').slice(0, 3);
  const name = noahCardOneLine(a.name, 320, [34, 30, 26, 23]);
  return col({ width: W, height: H, fontFamily: F, background: `linear-gradient(135deg, ${c.bg1}, ${c.bg2})`, position: 'relative' },
    // 上の行
    row({ position: 'absolute', left: PAD, right: PAD, top: 38, justifyContent: 'space-between' },
      row({ gap: 12 },
        a.topic === 'other' ? null : txt({ fontSize: 22, fontWeight: 700, color: c.mark, border: `2px solid ${c.mark}`, borderRadius: 999, padding: '3px 16px 5px' }, a.topicLabel),
        pr ? prChip(c.onBlue, c.blue) : null),
      txt({ fontSize: 30, fontWeight: 900, color: c.mark, letterSpacing: 1 }, 'Nöah')),
    // 左: 困りごと → 入れる物と返る物 → 事実
    col({ position: 'absolute', left: PAD, top: 104, width: 730 },
      lines(head, { fontWeight: 900, color: c.mark, lineHeight: 1.24, letterSpacing: -0.5 }),
      a.does ? row({ marginTop: 26, gap: 14 },
        box({ width: 44, height: 44, borderRadius: 22, background: c.blue, alignItems: 'center', justifyContent: 'center' }, chevron(22, c.onBlue, 0.2)),
        short ? txt({ fontSize: short, fontWeight: 700, color: c.mark }, a.does) : col({ width: 664 }, lines(does, { fontWeight: 700, color: c.mark, lineHeight: 1.3 }))) : null,
      row({ marginTop: 30, gap: 10 }, ...f.map((x) => txt({ fontSize: 24, fontWeight: 700, color: c.mark, background: c.card, borderRadius: 10, padding: '6px 16px 8px' }, x.text)))),
    // 右: 顔・名前・「接続」の印
    col({ position: 'absolute', right: PAD - 10, top: 100, width: 320, alignItems: 'center' },
      faceTile(card, 232, { ring: { width: 6, color: dark ? c.blueM : '#FFFFFF' } }),
      txt({ marginTop: 14, fontSize: name.size, whiteSpace: 'nowrap', fontWeight: 900, color: c.mark }, name.text),
      txt({ marginTop: 2, fontSize: 20, color: c.sub }, a.host),
      box({ marginTop: 14 }, connectPill(a.connect, c.blue, c.onBlue, 30))),
    // 下の帯: 成果までの工程（X のタイトルが重なっても困らない物だけ）
    a.path.length ? row({ position: 'absolute', left: 0, right: 0, top: BAND_TOP, height: H - BAND_TOP, background: c.g3, padding: `0 ${PAD}px 22px`, gap: 18 },
      txt({ fontSize: 20, fontWeight: 700, color: c.mark }, '成果まで'),
      pathBar(card, { tapGround: c.card, tapInk: c.mark, autoGround: c.blue, autoInk: c.onBlue, endGround: c.blueM, endInk: c.onM })) : null,
  );
}

// ---------------------------------------------------------------------------
// B: 図が主役（図鑑と同じ図法。本人 → Agent → 成果。矢印は 情報＝青の細い線、モノ＝緑の太い線。下に、成果までの工程の棒）
// ---------------------------------------------------------------------------
const INK = '#182829', HOT = '#D44226', SEA = '#007B71', PAPER = '#FFFEFA', MUT = '#516364', RULE = '#B9C6C4', BLUE = '#27598C', TINT = '#FDF1EC';
const iconPerson = (size: number, color: string) => el('svg', { width: size, height: size, viewBox: '0 0 48 48', style: { display: 'flex' } },
  el('circle', { cx: 24, cy: 17, r: 8.5, fill: 'none', stroke: color, strokeWidth: 3 }),
  el('path', { d: 'M8 42c1.5-9 8-14 16-14s14.5 5 16 14', fill: 'none', stroke: color, strokeWidth: 3, strokeLinecap: 'round' }));
const iconResult = (size: number, color: string) => el('svg', { width: size, height: size, viewBox: '0 0 48 48', style: { display: 'flex' } },
  el('path', { d: 'M12 6h17l9 9v27H12z', fill: 'none', stroke: color, strokeWidth: 3, strokeLinejoin: 'round' }),
  el('path', { d: 'M29 6v9h9', fill: 'none', stroke: color, strokeWidth: 3, strokeLinejoin: 'round' }),
  el('path', { d: 'M18 29l5 5 9-10', fill: 'none', stroke: color, strokeWidth: 3.4, strokeLinecap: 'round', strokeLinejoin: 'round' }));
/** 横の矢印。kind: info（青・細い・開いた矢）／thing（緑・太い・詰まった矢）。 */
type Arrow = 'info' | 'thing';
function arrow(length: number, kind: Arrow) {
  const color = kind === 'thing' ? SEA : BLUE, stroke = kind === 'thing' ? 5 : 3;
  return el('svg', { width: length, height: 28, viewBox: `0 0 ${length} 28`, style: { display: 'flex' } },
    el('path', { d: `M2 14H${length - (kind === 'thing' ? 20 : 6)}`, fill: 'none', stroke: color, strokeWidth: stroke, strokeLinecap: 'round' }),
    kind === 'thing'
      ? el('path', { d: `M${length - 24} 3h10l12 11-12 11h-10z`, fill: color })
      : el('path', { d: `M${length - 16} 5l12 9-12 9`, fill: 'none', stroke: color, strokeWidth: stroke, strokeLinecap: 'round', strokeLinejoin: 'round' }));
}
function typeB(card: NoahAgentCard, pr: boolean) {
  const a = { ...card, ...card.words }, plain = card.words.tier !== 1;
  // 困りごとの 1 行がある時は 2 行まで。無い時（plain）は、提供者の説明の最初の 1 文を 3 行まで。
  const head = plain
    ? noahCardFit(a.pain, { boxWidth: W - PAD * 2 - 10, maxLines: 3, sizes: [50, 46, 42, 38] })
    : noahCardFit(a.pain, { boxWidth: W - PAD * 2 - 10, maxLines: 2, sizes: [58, 54, 50] });
  const rows = head.lines.length;
  const NODE = rows >= 3 ? 104 : rows === 2 ? 118 : 136, LINK = 262;
  const node = (icon: ReactElement, label: string) => col({ alignItems: 'center', width: 196 },
    box({ width: NODE, height: NODE, borderRadius: NODE / 2, border: `4px solid ${INK}`, background: '#FFFFFF', alignItems: 'center', justifyContent: 'center' }, icon),
    txt({ marginTop: 8, fontSize: 27, fontWeight: 900, color: INK }, label));
  const link = (label: string, kind: Arrow) => {
    const fitted = noahCardFit(label, { boxWidth: LINK - 12, maxLines: 2, sizes: [30, 28, 26, 24] });
    return col({ alignItems: 'center', width: LINK, height: NODE, justifyContent: 'center' },
      col({ alignItems: 'center' }, ...fitted.lines.map((line) => txt({ fontSize: fitted.size, fontWeight: 900, color: kind === 'thing' ? SEA : BLUE, lineHeight: 1.25 }, line))),
      box({ marginTop: 8 }, arrow(LINK - 14, kind)));
  };
  const name = noahCardOneLine(a.name, 214, [28, 24, 21, 19]);
  const title = noahCardOneLine(a.name, 520, [21]);
  const f = card.facts.filter((x) => x.key !== 'checked').slice(0, 3);
  const { path } = card;
  const taps = path.filter((x) => !x.auto).length, autos = path.length - taps;
  const SOFT = '#F3C9BC';
  const headBottom = 86 + Math.round(head.size * 1.22 * head.lines.length);
  const boxH = NODE + 44, diagramTop = Math.round((headBottom + 436 - boxH) / 2);
  return col({ width: W, height: H, fontFamily: F, background: PAPER, position: 'relative' },
    // 題字の行（図鑑と同じ）
    row({ position: 'absolute', left: PAD, right: PAD, top: 34, height: 40, justifyContent: 'space-between', borderBottom: `3px solid ${INK}`, paddingBottom: 10 },
      row({ gap: 12 },
        box({ width: 15, height: 15, background: HOT, transform: 'rotate(45deg)' }),
        txt({ fontSize: 21, fontWeight: 900, color: INK, letterSpacing: 1, whiteSpace: 'nowrap' }, `${title.text} の動き方`),
        a.topic === 'other' ? null : txt({ fontSize: 21, color: MUT }, '/'),
        a.topic === 'other' ? null : txt({ fontSize: 21, fontWeight: 700, color: INK, letterSpacing: 1 }, a.topicLabel),
        pr ? prChip('#FFFFFF', INK) : null),
      txt({ fontSize: 21, fontWeight: 700, color: MUT, letterSpacing: 2 }, 'NÖAH')),
    // 見出し（困りごとの 1 行）
    col({ position: 'absolute', left: PAD, top: 86, width: W - PAD * 2 },
      lines(head, { fontWeight: 900, color: INK, lineHeight: 1.22, letterSpacing: -0.5 })),
    // 図: 本人 → Agent → 成果
    row({ position: 'absolute', left: 30, right: 30, top: diagramTop, justifyContent: 'center', alignItems: 'flex-start' },
      box({ marginTop: 6 }, node(iconPerson(Math.round(NODE * 0.56), INK), 'あなた')),
      box({ marginTop: 6 }, link(a.give, 'info')),
      col({ alignItems: 'center', width: 236, height: boxH, justifyContent: 'center', background: TINT, border: `5px solid ${HOT}`, borderRadius: 22 },
        faceTile(card, Math.round(NODE * 0.8), { radius: Math.round(NODE * 0.4) }),
        txt({ marginTop: 6, fontSize: name.size, whiteSpace: 'nowrap', fontWeight: 900, color: HOT }, name.text)),
      box({ marginTop: 6 }, link(a.get, 'thing')),
      box({ marginTop: 6 }, node(iconResult(Math.round(NODE * 0.56), INK), 'Noah の成果'))),
    // 下: 事実と「接続」の印（帯より上）。
    row({ position: 'absolute', left: PAD, right: PAD, top: 446, justifyContent: 'space-between' },
      row({ gap: 0 }, ...f.flatMap((x, i) => [i ? txt({ fontSize: 25, color: RULE, margin: '0 14px' }, '／') : null, txt({ fontSize: 25, fontWeight: 700, color: INK }, x.text)])),
      connectPill(a.connect, HOT, '#FFFFFF', 27)),
    // 下の帯: 棒の説明（右寄せ。左は X のタイトルが重なる）と、成果までの工程の棒
    path.length ? col({ position: 'absolute', left: 0, right: 0, top: BAND_TOP, height: H - BAND_TOP },
      row({ margin: `0 ${PAD}px`, padding: '16px 0 0', borderTop: `2px solid ${RULE}`, justifyContent: 'flex-end', gap: 26 },
        row({ gap: 8 }, box({ width: 16, height: 16, borderRadius: 8, background: SOFT }), txt({ fontSize: 19, color: MUT }, `あなたが押す ${taps}`)),
        row({ gap: 8 }, box({ width: 16, height: 16, borderRadius: 8, background: HOT }), txt({ fontSize: 19, color: MUT }, `Agent が動く ${autos}`)),
        row({ gap: 8 }, box({ width: 16, height: 16, borderRadius: 8, background: SEA }), txt({ fontSize: 19, color: MUT }, '成果が届く'))),
      // 棒は下の端から 26px 上に置く（2:1 に切る場所で、上下 15px ずつが消えるため）
      row({ position: 'absolute', left: 0, right: 0, top: 70, height: 22 },
        ...path.map((x) => box({ flexGrow: x.auto ? 2.4 : 1, flexBasis: 0, height: 22, background: x.auto ? HOT : SOFT, borderRight: `3px solid ${PAPER}` })),
        box({ flexGrow: 1.4, flexBasis: 0, height: 22, background: SEA }))) : null,
  );
}

// ---------------------------------------------------------------------------
// C: 台帳（名前・ひとこと・数の列・下の棒）
// ---------------------------------------------------------------------------
function typeC(card: NoahAgentCard, pr: boolean) {
  const a = { ...card, ...card.words }, plain = card.words.tier !== 1;
  const c = noahPinColors(card.face.tone);
  const ground = '#FFFFFF', ink = '#1C1C1E', mut = '#5B6470', line = '#E3E6EA';
  const accent = c.dark ? c.bg1 : c.blueM, accentInk = c.dark ? '#FFFFFF' : c.onM, soft = c.dark ? c.g4 : c.blueL;
  const nameFit = noahCardOneLine(a.name, 850, [80, 68, 58, 50, 44]);
  const say = noahCardFit(a.pain, { boxWidth: 850, maxLines: plain ? 2 : 1, sizes: plain ? [32, 30] : [38, 35, 32, 30] });
  const does = a.does ? noahCardOneLine(a.does, 900, [28, 25, 22]) : null;
  const f = card.facts.slice(0, 4);
  const { path } = card;
  const taps = path.filter((s) => !s.auto).length, autos = path.length - taps;
  return col({ width: W, height: H, fontFamily: F, background: ground, position: 'relative' },
    row({ position: 'absolute', left: PAD, top: 40, gap: 10 },
      txt({ fontSize: 24, fontWeight: 900, color: ink, letterSpacing: 1 }, 'Nöah'),
      txt({ fontSize: 24, color: mut }, '/'),
      txt({ fontSize: 24, color: mut }, a.host),
      pr ? box({ marginLeft: 8 }, prChip('#FFFFFF', ink)) : null),
    box({ position: 'absolute', right: PAD, top: 40 }, faceTile(card, 190)),
    col({ position: 'absolute', left: PAD, top: 92, width: 860 },
      txt({ fontSize: nameFit.size, whiteSpace: 'nowrap', fontWeight: 900, color: ink, lineHeight: 1.16, letterSpacing: -1 }, nameFit.text),
      box({ marginTop: 10 }, lines(say, { fontWeight: 700, color: ink, lineHeight: 1.4 })),
      does ? row({ marginTop: 16, gap: 12 },
        box({ width: 34, height: 34, borderRadius: 17, background: accent, alignItems: 'center', justifyContent: 'center' }, chevron(17, accentInk, 0.2)),
        txt({ fontSize: does.size, color: mut, whiteSpace: 'nowrap' }, does.text)) : null),
    // 数の列（帯より上）
    row({ position: 'absolute', left: PAD, right: PAD, top: 384, alignItems: 'flex-end', justifyContent: 'space-between' },
      row({ gap: 46, alignItems: 'flex-end' }, ...f.map((x) => col({},
        txt({ fontSize: 42, fontWeight: 900, color: ink, lineHeight: 1.1 }, x.value),
        txt({ marginTop: 4, fontSize: 20, color: mut }, x.label)))),
      connectPill(a.connect, accent, accentInk, 30)),
    // 下の棒（成果までの工程。色の割合が、その Agent の印になる）
    path.length ? col({ position: 'absolute', left: 0, right: 0, top: BAND_TOP, height: H - BAND_TOP, borderTop: `2px solid ${line}` },
      row({ padding: `14px ${PAD}px 0`, justifyContent: 'flex-end', gap: 26 },
        row({ gap: 8 }, box({ width: 16, height: 16, borderRadius: 8, background: soft }), txt({ fontSize: 19, color: mut }, `あなたが押す ${taps}`)),
        row({ gap: 8 }, box({ width: 16, height: 16, borderRadius: 8, background: accent }), txt({ fontSize: 19, color: mut }, `Agent が動く ${autos}`)),
        row({ gap: 8 }, box({ width: 16, height: 16, borderRadius: 8, background: c.blue }), txt({ fontSize: 19, color: mut }, '成果が届く'))),
      row({ position: 'absolute', left: 0, right: 0, top: 70, height: 20 },
        ...path.map((s) => box({ flexGrow: s.auto ? 2.4 : 1, flexBasis: 0, height: 20, background: s.auto ? accent : soft, borderRight: '3px solid #FFFFFF' })),
        box({ flexGrow: 1.4, flexBasis: 0, height: 20, background: c.blue }))) : null,
  );
}

// ---------------------------------------------------------------------------
// D: 前と後（左 = いま、右 = つなぐと）
// ---------------------------------------------------------------------------
function typeD(card: NoahAgentCard, pr: boolean) {
  const a = { ...card, ...card.words };
  const c = noahPinColors(card.face.tone);
  const left = '#F1EFEA', leftInk = '#3A3A3C', leftMut = '#77746C';
  const right = c.dark ? c.bg1 : c.blueM, rightInk = c.dark ? c.mark : c.onM;
  const SPLIT = 520;
  const before = noahCardFit(a.pain, { boxWidth: SPLIT - PAD - 124, maxLines: 4, sizes: [46, 42, 38] });
  const after = noahCardFit(a.get, { boxWidth: W - SPLIT - 110 - PAD, maxLines: 2, sizes: [66, 58, 52, 46] });
  const giveLine = noahCardFit(`${a.give}を入れると`, { boxWidth: W - SPLIT - 110 - PAD, maxLines: 1, sizes: [26, 24, 22, 20] });
  const name = noahCardOneLine(a.name, 330, [30, 26, 23, 21]);
  const taps = card.path.filter((s) => !s.auto).length;
  return row({ width: W, height: H, fontFamily: F, background: right, position: 'relative', alignItems: 'stretch' },
    // 左: いま（左下は、X がタイトルを重ねる所。何も置かない）
    col({ width: SPLIT, height: H, background: left, padding: `40px 110px 0 ${PAD}px` },
      row({ gap: 10 },
        txt({ fontSize: 22, fontWeight: 900, color: leftMut, letterSpacing: 4 }, 'いま'),
        pr ? prChip('#FFFFFF', leftInk) : null),
      box({ marginTop: 40 }, lines(before, { fontWeight: 900, color: leftInk, lineHeight: 1.4 })),
      box({ marginTop: 24, width: 86, height: 6, borderRadius: 3, background: leftMut, opacity: 0.45 })),
    // 右: つなぐと
    col({ width: W - SPLIT, height: H, padding: `40px ${PAD}px 0 110px` },
      row({ justifyContent: 'space-between' },
        txt({ fontSize: 22, fontWeight: 900, color: rightInk, letterSpacing: 4, opacity: 0.85 }, 'つなぐと'),
        txt({ fontSize: 26, fontWeight: 900, color: rightInk, letterSpacing: 1 }, 'Nöah')),
      box({ marginTop: 36 }, lines(giveLine, { fontWeight: 700, color: rightInk, opacity: 0.92 })),
      box({ marginTop: 4 }, lines(after, { fontWeight: 900, color: rightInk, lineHeight: 1.2, letterSpacing: -0.5 })),
      txt({ marginTop: 4, fontSize: 30, fontWeight: 700, color: rightInk }, 'が返る。'),
      row({ position: 'absolute', left: 110, right: PAD, top: 410, justifyContent: 'space-between' },
        col({},
          txt({ fontSize: name.size, whiteSpace: 'nowrap', fontWeight: 900, color: rightInk }, name.text),
          txt({ fontSize: 20, color: rightInk, opacity: 0.85 }, ['price', 'effort', 'tools'].flatMap((key) => card.facts.find((x) => x.key === key)?.text ?? []).join('・'))),
        connectPill(a.connect, c.dark ? c.blue : '#FFFFFF', c.dark ? c.onBlue : '#1C1C1E', 28))),
    // 真ん中: Agent の顔（左から右へ渡す所）
    box({ position: 'absolute', left: SPLIT - 80, top: 190 }, faceTile(card, 160, { radius: 80, ring: { width: 8, color: '#FFFFFF' } })),
    // 下の帯（右だけ、少し濃く）
    box({ position: 'absolute', left: SPLIT, right: 0, top: BAND_TOP + 26, height: H - BAND_TOP - 26, background: '#000000', opacity: 0.1 }),
    row({ position: 'absolute', left: SPLIT + 110, right: PAD, top: BAND_TOP + 44, justifyContent: 'space-between' },
      txt({ fontSize: 20, fontWeight: 700, color: rightInk, opacity: 0.92 }, taps ? `${taps} 回押すと、あとは Agent が動く` : ''),
      txt({ fontSize: 19, color: rightInk, opacity: 0.85, letterSpacing: 1 }, 'avoado.si/noah')),
  );
}

const TYPES: Record<NoahAgentCardType, (card: NoahAgentCard, pr: boolean) => ReactElement> = { a: typeA, b: typeB, c: typeC, d: typeD };
export const noahAgentCardView = (card: NoahAgentCard, type: NoahAgentCardType, pr = false) => TYPES[type](card, pr);
