/**
 * 公開した変更を、普通の訪問者の画面に当てる（Eye の段 2。作業票 304・docs/services/noah-eye.md の 5 章）。
 * components/eye-gate.tsx が、設定が開いていて（<meta name="noah-eye-publish">）、その頁に公開中の操作がある時だけ import() で読み込む。
 * Eye の本体（帯・バー・扉・言葉）は読み込まない。当て方は Eye と同じ（lib/eye/ops.ts の EyeApplier。文字は Text の data に入れる）。
 * 何も公開されていない頁では、この file そのものを読み込まない。
 */
import { EyeApplier, EYE_ICON_CSS, type EyeTarget } from './ops.ts';
import { eyeFind, eyePageOf } from './noah-parts.ts';
import { eyePublishedFrom, type EyePublishedOp } from './publish.ts';

export type EyePublishedController = { update(path: string, body: unknown): void; stop(): void };
const STYLE_ID = 'eye-published-css';

export function startEyePublished(path: string, body: unknown): EyePublishedController {
  const doc = document;
  let page = eyePageOf(path);
  let ops: EyePublishedOp[] = eyePublishedFrom(body);
  let repaint: ((target: EyeTarget, name: string | null) => void) | undefined;
  let icon: ((value: string, target: EyeTarget, cover: Element) => string | null) | undefined;
  const store = { get ops() { return ops; } };
  const applier = new EyeApplier(store, {
    page: () => page,
    find: key => eyeFind(key, page, doc),
    appearanceTargets: () => [doc.documentElement, ...Array.from(doc.querySelectorAll('[data-theme]'))],
    repaint: (target, name) => repaint?.(target, name),
    icon: (value, target, cover) => icon?.(value, target, cover) ?? null,
  });
  // 隠す操作と、アイコンを重ねるための 2 行だけ。Eye の時の頁の CSS（帯の分を下げる等）は入れない。
  let style = doc.getElementById(STYLE_ID);
  if (!style) { style = doc.createElement('style'); style.id = STYLE_ID; style.textContent = '[data-eye-gone]{display:none!important}\n' + EYE_ICON_CSS; doc.head.appendChild(style); }
  let frame = 0;
  const observer = new MutationObserver(records => {
    // サイトが自分の名前で表紙を描き終えたら（data-scene-frame）、変えた名前でもう一度描く。
    for (const record of records) if (record.type === 'attributes') { const li = (record.target as Element).closest('li[data-agent-pin-id]'); if (li) applier.repaintAgain(li); }
    if (!frame) frame = requestAnimationFrame(() => { frame = 0; run(); });
  });
  const watch = () => observer.observe(doc.body, { childList: true, subtree: true, characterData: true, attributes: true, attributeFilter: ['data-scene-frame'] });
  function run() {
    observer.disconnect();
    try { applier.apply(); } finally { observer.takeRecords(); watch(); }
  }
  /** カードの名前を変えた時だけ、表紙を描き直す仕組みを読み込む（無い頁では読まない）。 */
  function needCover() {
    if (repaint || !ops.some(op => op.type === 'rename' && op.key.startsWith('card:'))) return;
    void import('./cover.ts').then(module => { repaint = module.repaintEyeCover; doc.querySelectorAll('li[data-agent-pin-id]').forEach(li => applier.repaintAgain(li)); run(); }).catch(() => undefined);
  }
  /** アイコンを変えた時だけ、絵を描く仕組みを読み込む（無い頁では読まない）。 */
  function needIcon() {
    if (icon || !ops.some(op => op.type === 'icon')) return;
    void import('./icon-image.ts').then(module => { icon = module.eyeCardIcon; run(); }).catch(() => undefined);
  }
  run(); needCover(); needIcon();
  return {
    update(next, nextBody) { page = eyePageOf(next); ops = eyePublishedFrom(nextBody); run(); needCover(); needIcon(); },
    stop() { observer.disconnect(); cancelAnimationFrame(frame); applier.dispose(); doc.getElementById(STYLE_ID)?.remove(); doc.querySelectorAll('[data-eye-k]').forEach(e => e.removeAttribute('data-eye-k')); },
  };
}
