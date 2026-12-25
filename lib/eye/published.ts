/**
 * 公開した変更を、普通の訪問者の画面に当てる（Eye の段 2。作業票 304・docs/services/noah-eye.md の 5 章）。
 * components/eye-gate.tsx が、設定が開いていて（<meta name="noah-eye-publish">）、その頁に公開中の操作がある時だけ import() で読み込む。
 * Eye の本体（帯・バー・扉・言葉）は読み込まない。当て方は Eye と同じ（lib/eye/ops.ts の EyeApplier。文字は Text の data に入れる）。
 * 何も公開されていない頁では、この file そのものを読み込まない。
 * 全員の画面へ出せない部品（R-noah-eye-18）には、何も当てない: 鍵の表に合う行は eyePublishedFrom が捨て、画面の印（data-eye-lock）が付いた部品と、本物の全文に値段や送信先などの言葉がある部品は、ここで止める。
 */
import { EyeApplier, EYE_ICON_CSS, eyeOpOnPage, type EyeApplierOptions, type EyeOp, type EyeTarget } from './ops.ts';
import { eyeDecidedFace, EYE_FACE_ATTRIBUTE, type EyeDecidedFace } from './icons.ts';
import { EYE_AGENT_ATTRIBUTE, eyeFind, eyePageIn, eyePageOf, eyeTargetLock } from './noah-parts.ts';
import { eyePublishedFrom, type EyePublishedOp } from './publish.ts';

export type EyePublishedController = { update(path: string, body: unknown): void; stop(): void };
const STYLE_ID = 'eye-published-css';

/**
 * 並びを頁に当てる物（Eye の本体と、普通の訪問者の頁の両方が使う）。EyeApplier を 2 つに分ける: 姿（icon）と、ほかの操作。
 * 姿は、Agent の番号の印（EYE_FACE_ATTRIBUTE）が付いた要素の全部に、同じ読み口（eyeDecidedFace）で当てる。だから、カード・詳細・家系図で同じ姿になる。
 * 分けるのは、カードを隠す・動かす操作が、詳細や家系図の絵に当たらないようにするため。
 */
export function eyeAppliers(store: { ops: readonly EyeOp[] }, doc: Document, options: Omit<EyeApplierOptions, 'icon'> & { face?: (face: EyeDecidedFace, place: Element) => string | null }) {
  const { face: draw, ...rest } = options;
  const main = new EyeApplier({ get ops() { return store.ops.filter(op => op.type !== 'icon'); } }, rest);
  let ops: readonly EyeOp[] = [], places = new Map<string, EyeTarget[]>();
  const faces = new EyeApplier({ get ops() { return ops.filter(op => op.type === 'icon'); } }, {
    page: options.page,
    find: key => places.get(key) ?? [],
    icon: (_value, _target, place) => { const decided = eyeDecidedFace(ops, place.getAttribute(EYE_FACE_ATTRIBUTE) ?? ''); return decided ? draw?.(decided, place) ?? null : null; },
  });
  return {
    apply() {
      const wrote = main.apply().wrote;
      ops = store.ops; places = new Map();
      if (ops.some(op => op.type === 'icon')) for (const place of Array.from(doc.querySelectorAll(`[${EYE_FACE_ATTRIBUTE}]`))) {
        const target = { root: place, cover: [place] }, key = 'card:' + place.getAttribute(EYE_FACE_ATTRIBUTE);
        if (!eyeTargetLock(target, 'icon')) places.set(key, [...places.get(key) ?? [], target]);
      }
      return { wrote: wrote + faces.apply().wrote };
    },
    setPreview: (op: Parameters<EyeApplier['setPreview']>[0]) => main.setPreview(op),
    repaintAgain: (root: Element) => main.repaintAgain(root),
    dispose() { faces.dispose(); main.dispose(); },
  };
}

export function startEyePublished(path: string, body: unknown): EyePublishedController {
  const doc = document;
  let page = eyePageOf(path);
  let ops: EyePublishedOp[] = eyePublishedFrom(body);
  let repaint: ((target: EyeTarget, name: string | null) => void) | undefined;
  let face: ((face: EyeDecidedFace, place: Element) => string | null) | undefined;
  // 当てるたびに、部品を 1 回だけ探す（印を見る時と、当てる時で、同じ物を使う）。
  let targets = new Map<string, EyeTarget[]>();
  const find = (key: string) => { let found = targets.get(key); if (!found) { found = eyeFind(key, page, doc); targets.set(key, found); } return found; };
  // Agent の詳細では、画面の印から読んだ番号を足した頁の名前で比べる（ほかの Agent の変更と、番号の無い前の形の変更は当たらない。R-noah-eye-20）。
  const here = () => eyePageIn(page, doc);
  const store = { get ops() { const now = here(); return ops.filter(op => op.type === 'icon' || !eyeOpOnPage(op, now) || !find(op.key).some(target => eyeTargetLock(target, op.type, op.key))); } };
  const applier = eyeAppliers(store, doc, {
    page: here,
    find,
    appearanceTargets: () => [doc.documentElement, ...Array.from(doc.querySelectorAll('[data-theme]'))],
    repaint: (target, name) => repaint?.(target, name),
    face: (decided, place) => face?.(decided, place) ?? null,
  });
  // 隠す操作と、アイコンを重ねるための 2 行だけ。Eye の時の頁の CSS（帯の分を下げる等）は入れない。
  let style = doc.getElementById(STYLE_ID);
  if (!style) { style = doc.createElement('style'); style.id = STYLE_ID; style.textContent = '[data-eye-gone]{display:none!important}\n' + EYE_ICON_CSS; doc.head.appendChild(style); }
  let frame = 0;
  const observer = new MutationObserver(records => {
    // サイトが自分の名前で表紙を描き終えたら（data-scene-frame）、変えた名前でもう一度描く。
    for (const record of records) if (record.type === 'attributes' && record.attributeName === 'data-scene-frame') { const li = (record.target as Element).closest('li[data-agent-pin-id]'); if (li) applier.repaintAgain(li); }
    if (!frame) frame = requestAnimationFrame(() => { frame = 0; run(); });
  });
  const watch = () => observer.observe(doc.body, { childList: true, subtree: true, characterData: true, attributes: true, attributeFilter: ['data-scene-frame', EYE_FACE_ATTRIBUTE, EYE_AGENT_ATTRIBUTE] });
  function run() {
    observer.disconnect();
    targets = new Map();
    try { applier.apply(); } finally { observer.takeRecords(); watch(); }
  }
  /** カードの名前を変えた時だけ、表紙を描き直す仕組みを読み込む（無い頁では読まない）。 */
  function needCover() {
    if (repaint || !ops.some(op => op.type === 'rename' && op.key.startsWith('card:'))) return;
    void import('./cover.ts').then(module => { repaint = module.repaintEyeCover; doc.querySelectorAll('li[data-agent-pin-id]').forEach(li => applier.repaintAgain(li)); run(); }).catch(() => undefined);
  }
  /** アイコンを変えた時だけ、絵を描く仕組みを読み込む（無い頁では読まない）。 */
  function needIcon() {
    if (face || !ops.some(op => op.type === 'icon')) return;
    void import('./icon-image.ts').then(module => { face = module.eyeCardIcon; run(); }).catch(() => undefined);
  }
  run(); needCover(); needIcon();
  return {
    update(next, nextBody) { page = eyePageOf(next); ops = eyePublishedFrom(nextBody); run(); needCover(); needIcon(); },
    stop() { observer.disconnect(); cancelAnimationFrame(frame); applier.dispose(); doc.getElementById(STYLE_ID)?.remove(); doc.querySelectorAll('[data-eye-k]').forEach(e => e.removeAttribute('data-eye-k')); },
  };
}
