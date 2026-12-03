/**
 * 欄の下に出す Noah の候補。入れられる欄を本人が押した時だけ出す。
 *
 * 守る決まり:
 * - 中身は閉じた shadow root に置く。ページのスクリプトからは読めない。値は出さず、欄の数・項目の名前・送り先だけを出す。
 * - 本人の操作（ブラウザが本物と認めた isTrusted のクリック）だけを受ける。ページが作ったクリックでは入れない。
 * - 枠を透明にする・隠す・覆う・動かす細工をページがしたら、押しても入れない。
 *   Chrome では、枠が本当に見えているかをブラウザに確かめさせる（IntersectionObserver の trackVisibility）。
 *   ブラウザの知らせは最大 100ms 遅れるので、押した後 200ms 待ち、押す前から 300ms 以上続けて見えていた時だけ入れる。
 *   ブラウザが知らせられない時（Safari など）は、枠と祖先の見た目（透明・変形・フィルター）を自分で確かめる。
 * - 出てから少し待たないと押せない。重要な項目の確かめは、さらに長く待つ（2 回押しで確かめを飛ばさせないため）。
 */
import { AUTOFILL_FIELDS, type AutofillKey } from '../../../lib/noah-autofill-fields.ts';

export type InlineOffer = { host: string; basic: number; waiting: AutofillKey[] };
export type InlineActions = {
  /** 普通の項目を入れる。入れた数と、確かめを待つ重要な項目を返す。 */
  fillBasic(): Promise<{ written: number; waiting: AutofillKey[]; host: string } | null>;
  /** 重要な項目を入れる。入れた数を返す。 */
  fillSensitive(): Promise<{ written: number } | null>;
  /** 本人が閉じた。このフォームでは、もう出さない。 */
  dismiss(): void;
};

const ARM_MS = 450;
const CONFIRM_ARM_MS = 900;
const DONE_MS = 4000;
const GUTTER = 16;
/** 押す前に、候補がこの長さ続けて見えていたこと。 */
const VISIBLE_MS = 300;
/** 押した後、ブラウザの「見えているか」の知らせ（最大 100ms 遅れる）を待ってから決める。 */
const SETTLE_MS = 200;

const CSS = `
:host { all: initial; }
* { box-sizing: border-box; }
.card { font: 14px/1.6 system-ui, -apple-system, "Hiragino Sans", "Noto Sans JP", sans-serif; color: #202024; background: #fff;
  border: 1px solid #e8e5ee; border-radius: 12px; box-shadow: 0 6px 24px rgba(20, 16, 30, .16); padding: 8px; overflow-wrap: anywhere; }
.card.warn { background: #fff4e5; }
.row { display: flex; gap: 6px; align-items: stretch; }
button { font: inherit; min-height: 44px; border-radius: 10px; border: 1px solid #e8e5ee; background: #fff; color: #a14206; cursor: pointer; padding: 6px 12px; }
button:focus-visible { outline: 2px solid #a14206; outline-offset: 2px; }
button.main { flex: 1; display: flex; flex-direction: column; align-items: flex-start; text-align: left; background: #a14206; color: #fff; border-color: #a14206; }
button.main .title { font-weight: 650; }
button.main .sub { font-size: 12.5px; opacity: .9; }
button.close { width: 44px; padding: 0; font-size: 18px; line-height: 1; color: #71717a; }
button.primary { background: #a14206; color: #fff; border-color: #a14206; font-weight: 650; }
p { margin: 4px 4px 8px; }
.note { color: #71717a; font-size: 12.5px; margin: 6px 4px 2px; }
.value { font-weight: 650; }
.actions { display: flex; gap: 6px; }
.actions button { flex: 1; }
@media (prefers-color-scheme: dark) {
  .card { color: #f4f4f5; background: #1f1f23; border-color: #34343a; }
  .card.warn { background: #3a2a14; }
  button { background: #1f1f23; border-color: #34343a; color: #ffb779; }
  button.main, button.primary { background: #ffb779; border-color: #ffb779; color: #2a1300; }
  button.close, .note { color: #a1a1aa; }
}
`;

type View = 'offer' | 'confirm' | 'done';

/** 欄の下の候補を 1 つだけ持つ。新しい欄を押すと、前の候補は消える。 */
export class InlineChip {
  private host: HTMLElement | null = null;
  private root: ShadowRoot | null = null;
  private anchor: HTMLElement | null = null;
  private armedAt = 0;
  private hostStyle = '';
  /** ブラウザが知らせた、候補が見えているか。null は、ブラウザが知らせられない（Safari など）。 */
  private visible: boolean | null = null;
  /** 最後に「見えている」に変わった時刻（クリックの時刻と同じ時計）。 */
  private visibleSince: number | null = null;
  private tampered = false;
  private busy = false;
  private observer: IntersectionObserver | null = null;
  private watcher: MutationObserver | null = null;
  private timer = 0;
  private readonly reposition = () => this.place();

  /** 本人が今押している欄の下に、候補を出す。 */
  show(anchor: HTMLElement, offer: InlineOffer, actions: InlineActions): void {
    if (this.tampered) return;
    this.hide();
    this.anchor = anchor;
    this.mount();
    this.render('offer', offer, actions);
  }

  /** 候補を消す。 */
  hide(): void {
    window.clearTimeout(this.timer);
    this.observer?.disconnect();
    this.watcher?.disconnect();
    window.removeEventListener('scroll', this.reposition, true);
    window.removeEventListener('resize', this.reposition);
    this.host?.remove();
    this.host = this.root = this.anchor = null;
    this.observer = this.watcher = null;
    this.visible = this.visibleSince = null;
    this.busy = false;
  }

  /** 候補が出ていて、その欄の物か。 */
  shownFor(anchor: HTMLElement): boolean {
    return !!this.host && this.anchor === anchor;
  }

  /** 押した所が候補の中か（候補を押した時に、欄から離れたと見なさないため）。 */
  contains(node: unknown): boolean {
    return !!this.host && node === this.host;
  }

  /** 候補の中のボタンへ移る（欄で ↓ を押した時）。 */
  focus(): void {
    (this.root?.querySelector('button') as HTMLElement | null)?.focus();
  }

  private mount(): void {
    const host = document.createElement('div');
    host.setAttribute('data-noah-autofill', '');
    this.root = host.attachShadow({ mode: 'closed' });
    const style = document.createElement('style');
    style.textContent = CSS;
    this.root.appendChild(style);
    this.host = host;
    this.writeHostStyle(0, 0, 320);
    document.documentElement.appendChild(host);
    // ページが枠の見た目を書き換えたら、細工と見なして、このページでは候補を出さない。
    this.watcher = new MutationObserver(() => {
      if (this.host && (this.host.getAttribute('style') !== this.hostStyle || this.host.attributes.length !== 2)) {
        this.tampered = true;
        this.hide();
      }
    });
    this.watcher.observe(host, { attributes: true });
    // 枠が本当に見えているか（覆われていない・透明でない・動かされていない）を、ブラウザに確かめさせる。
    if (typeof IntersectionObserver === 'function') {
      const options = { threshold: [0, 1], trackVisibility: true, delay: 100 } as unknown as IntersectionObserverInit;
      try {
        this.observer = new IntersectionObserver(entries => {
          for (const entry of entries as (IntersectionObserverEntry & { isVisible?: boolean })[]) {
            if (typeof entry.isVisible !== 'boolean') {
              this.visible = this.visibleSince = null;
              continue;
            }
            if (entry.isVisible && this.visible !== true) this.visibleSince = entry.time;
            if (!entry.isVisible) this.visibleSince = null;
            this.visible = entry.isVisible;
          }
        }, options);
        this.observer.observe(host);
      } catch {
        this.observer = null;
      }
    }
    window.addEventListener('scroll', this.reposition, { capture: true, passive: true });
    window.addEventListener('resize', this.reposition, { passive: true });
  }

  /** 枠の位置と大きさ。ページの CSS に負けないよう、全部を !important で書く。 */
  private writeHostStyle(top: number, left: number, width: number): void {
    if (!this.host) return;
    const style = [
      'all: initial', 'display: block', 'position: absolute', 'z-index: 2147483647', 'margin: 0', 'padding: 0',
      'opacity: 1', 'visibility: visible', 'pointer-events: auto', 'transform: none', 'filter: none', 'clip-path: none',
      `top: ${Math.round(top)}px`, `left: ${Math.round(left)}px`, `width: ${Math.round(width)}px`,
    ].map(rule => `${rule} !important`).join('; ');
    this.hostStyle = style;
    this.host.setAttribute('style', style);
  }

  /** 欄のすぐ下（入らなければ上）に置く。画面の端から 16px は空ける。 */
  private place(): void {
    if (!this.host || !this.anchor) return;
    if (!this.anchor.isConnected) return this.hide();
    const rect = this.anchor.getBoundingClientRect();
    const width = Math.max(200, Math.min(340, window.innerWidth - GUTTER * 2));
    const height = (this.host.getBoundingClientRect().height || 72);
    let top = rect.bottom + 6;
    if (top + height > window.innerHeight - 4 && rect.top - 6 - height >= 4) top = rect.top - 6 - height;
    const left = Math.min(Math.max(rect.left, GUTTER), Math.max(GUTTER, window.innerWidth - width - GUTTER));
    this.writeHostStyle(top + window.scrollY, left + window.scrollX, width);
  }

  /** 押した時に確かめる事。ページの細工がある時と、出てすぐの時は、押しても受けない。 */
  private trusted(event: MouseEvent): boolean {
    if (!event.isTrusted || this.tampered || this.busy || !this.host || Date.now() < this.armedAt) return false;
    if (this.visible === false) return false;
    if (this.visible === null && !this.lookVisible()) return false;
    // マウスや指で押した時は、押した所の一番上が候補の枠であること（上に別の物を重ねていない）。
    if (event.detail > 0 && (document.elementFromPoint(event.clientX, event.clientY) as unknown) !== this.host) return false;
    return true;
  }

  /**
   * 押してから少し待った後に確かめる事。押す前から続けて見えていて、押した後も見えていること。
   * 押す直前に板を重ねて隠す細工は、ブラウザの知らせが遅れて届くので、待ってから決める。
   */
  private settled(clickedAt: number): boolean {
    if (this.tampered || !this.host) return false;
    if (this.visible === null) return this.lookVisible();
    return this.visible === true && this.visibleSince !== null && clickedAt - this.visibleSince >= VISIBLE_MS;
  }

  /** 見えているかを、ブラウザに確かめさせられない時の代わり（Safari など）。 */
  private lookVisible(): boolean {
    for (let node: HTMLElement | null = this.host; node; node = node.parentElement) {
      const style = getComputedStyle(node);
      if (style.opacity !== '1' || style.visibility !== 'visible' || style.display === 'none' || style.filter !== 'none') return false;
      if (node === this.host && style.transform !== 'none') return false;
    }
    return true;
  }

  /**
   * guarded: 値を入れるボタン。押した時と、少し待った後の両方で、細工が無い事を確かめる。
   * 閉じる・入れないのボタンは何も入れないので、本人の操作であることだけを確かめて、すぐ動く。
   */
  private button(text: string, className: string, onPress: () => void, label?: string, guarded = true): HTMLElement {
    const button = document.createElement('button');
    button.setAttribute('type', 'button');
    if (className) button.setAttribute('class', className);
    if (label) button.setAttribute('aria-label', label);
    button.appendChild(document.createTextNode(text));
    // 押しても欄からフォーカスを動かさない（欄から離れたと見なして候補が消えないように）。
    button.addEventListener('mousedown', event => event.preventDefault());
    button.addEventListener('click', event => {
      const click = event as MouseEvent;
      if (!guarded) {
        if (click.isTrusted) onPress();
        return;
      }
      if (!this.trusted(click)) return;
      // 待つ間の 2 回目のクリックは受けない。
      this.busy = true;
      window.setTimeout(() => {
        this.busy = false;
        if (this.settled(click.timeStamp)) onPress();
      }, SETTLE_MS);
    });
    return button as unknown as HTMLElement;
  }

  private text(tag: string, text: string, className = ''): HTMLElement {
    const node = document.createElement(tag);
    if (className) node.setAttribute('class', className);
    node.appendChild(document.createTextNode(text));
    return node as unknown as HTMLElement;
  }

  private render(view: View, offer: InlineOffer, actions: InlineActions, written = 0): void {
    if (!this.root || !this.host) return;
    const old = this.root.querySelector('.card');
    if (old) old.remove();
    const card = document.createElement('div');
    card.setAttribute('class', view === 'confirm' ? 'card warn' : 'card');
    card.setAttribute('role', 'region');
    card.setAttribute('aria-label', 'Noah 自動入力');
    const labels = offer.waiting.map(key => AUTOFILL_FIELDS[key].label).join('・');

    if (view === 'offer') {
      const main = this.button('', 'main', () => void this.runBasic(offer, actions));
      main.appendChild(this.text('span', 'Noah で入れる', 'title'));
      main.appendChild(this.text('span', offer.basic ? `このフォームの ${offer.basic} 個の欄` : '送り先を確かめてから入れます', 'sub'));
      const close = this.button('×', 'close', () => {
        actions.dismiss();
        this.hide();
      }, '閉じる（このフォームでは出さない）', false);
      const row = this.text('div', '', 'row');
      row.appendChild(main);
      row.appendChild(close);
      card.appendChild(row);
      if (offer.waiting.length) card.appendChild(this.text('p', `${labels} は、送り先を確かめてから入れます。`, 'note'));
      this.armedAt = Date.now() + ARM_MS;
    } else if (view === 'confirm') {
      if (written) card.appendChild(this.text('p', `${written} 個の欄に入れました。`, 'value'));
      card.appendChild(this.text('p', '次の項目は、送り先を確かめてから入れます。'));
      card.appendChild(this.text('p', `送り先: ${offer.host}`, 'value'));
      card.appendChild(this.text('p', labels));
      const actionsRow = this.text('div', '', 'actions');
      actionsRow.appendChild(this.button('確かめて入れる', 'primary', () => void this.runSensitive(offer, actions, written)));
      actionsRow.appendChild(this.button('入れない', '', () => this.hide(), undefined, false));
      card.appendChild(actionsRow);
      this.armedAt = Date.now() + CONFIRM_ARM_MS;
    } else {
      card.appendChild(this.text('p', `${written} 個の欄に入れました。`, 'value'));
      this.timer = window.setTimeout(() => this.hide(), DONE_MS);
    }
    this.root.appendChild(card);
    this.host.setAttribute('data-noah-autofill', view);
    this.watcher?.takeRecords();
    this.place();
  }

  private async runBasic(offer: InlineOffer, actions: InlineActions): Promise<void> {
    this.busy = true;
    const result = await actions.fillBasic().catch(() => null);
    this.busy = false;
    if (!result || !this.host) return this.hide();
    const next = { ...offer, host: result.host, waiting: result.waiting };
    this.render(result.waiting.length ? 'confirm' : 'done', next, actions, result.written);
  }

  private async runSensitive(offer: InlineOffer, actions: InlineActions, before: number): Promise<void> {
    this.busy = true;
    const result = await actions.fillSensitive().catch(() => null);
    this.busy = false;
    if (!result || !this.host) return this.hide();
    this.render('done', { ...offer, waiting: [] }, actions, before + result.written);
  }
}
