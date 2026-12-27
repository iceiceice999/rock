// 1 つの画面を測る（ブラウザの中で動く関数）。scripts/noah-prod-check.mjs が Playwright の page.evaluate で使う。
// 本人の端末のブラウザで確かめる時も、同じ関数の本文をそのまま実行できるように、外の物を何も使わない。
// 数え方（task 129 の D7、spec-90 の 5 章の 1。scripts/noah-public-walk.mjs と同じ）:
// - はみ出し: 画面の横幅より広い文書（横に動く）。
// - 小さい押す所: 押せる物（ボタン・リンク・選ぶ欄・開く印・チェックボックスとラジオ）の、幅か高さが 44px より小さい物。
//   文の中のリンク（p・li の中の、class の無い a）は、文の行の高さのままでよい。チェックボックスとラジオは、包む label の大きさで測る。
//   見えない物（大きさ 0・隠した物・読み上げだけの 2px 以下の物）は数えない。
// - 言葉（spec-250 の 4.5）: 見えている「…戻る」で終わるリンクとボタンの文（back）と、画面に見える文字の全部（text）を返す。
//   誤りかどうかは、scripts/noah-prod-check.mjs の noahScreenWording が決める（ここでは集めるだけ）。
// - 押しても何も起きない所の材料（W-eve-sns-extension-13）: 見えていて、使えなくしていないのに、押した時の処理が見つからないボタンとリンク（idle）。
//   押さずに、React が要素に付けた props と、onclick と、pressWatcher が覚えた addEventListener だけを読む。親が受ける物は「処理がある」とする。
//   何も起きないと決めるのは、scripts/noah-prod-check.mjs の noahDeadPresses。
export function measureNoahPage() {
  // スマホの表示では、中身が広いと window.innerWidth も一緒に広がり、はみ出しが 0 に見える。画面の幅は clientWidth で読む。
  const overflow = Math.max(0, document.documentElement.scrollWidth - document.documentElement.clientWidth);
  const hidden = (element) => {
    const style = getComputedStyle(element);
    return style.visibility === 'hidden' || style.display === 'none' || Number(style.opacity) === 0 || !!element.closest('[hidden], [aria-hidden="true"], [inert]');
  };
  const label = (element) => (element.innerText || element.getAttribute('aria-label') || element.getAttribute('title') || element.getAttribute('name') || element.getAttribute('href') || '')
    .trim().replace(/\s+/g, ' ').slice(0, 32);
  const small = [];
  const seen = new Set();
  for (const element of document.querySelectorAll('button, a[href], select, summary, [role="button"], [role="tab"], input[type="checkbox"], input[type="radio"]')) {
    if (hidden(element)) continue;
    // 閉じた details の中（その summary を除く）は、見えないので数えない。
    const closed = element.closest('details:not([open])');
    if (closed && !closed.querySelector(':scope > summary')?.contains(element)) continue;
    if (element.tagName === 'A' && element.closest('p, li') && !element.className) continue;
    const target = element.tagName === 'INPUT' ? (element.closest('label') || (element.id && document.querySelector(`label[for="${CSS.escape(element.id)}"]`)) || element) : element;
    if (seen.has(target)) continue;
    seen.add(target);
    const box = target.getBoundingClientRect();
    if (box.width <= 2 || box.height <= 2) continue;
    if (box.width < 44 || box.height < 44) small.push(`${element.tagName.toLowerCase()}「${label(target)}」${Math.round(box.width)}x${Math.round(box.height)}`);
  }
  const PRESS = ['onClick', 'onClickCapture', 'onPointerDown', 'onPointerUp', 'onMouseDown', 'onMouseUp', 'onTouchStart', 'onTouchEnd'];
  const handled = (element) => {
    for (let node = element; node; node = node.parentElement) {
      const keys = Object.keys(node), props = node[keys.find((key) => key.startsWith('__reactProps$'))];
      if (props && PRESS.some((name) => typeof props[name] === 'function')) return true;
      // React の根と portal の入れ物には、React が空の onclick を付ける。どのボタンの処理でもないので、見ない。
      if (keys.some((key) => key.startsWith('_reactListening') || key.startsWith('__reactContainer$'))) continue;
      if (typeof node.onclick === 'function' || window.__noahPressTargets?.has(node)) return true;
    }
    return false;
  };
  const anchored = (href) => {
    if (!/^#./.test(href)) return false;
    let id = href.slice(1);
    try { id = decodeURIComponent(id); } catch { /* 読めない印は、そのままの字で探す */ }
    return id === 'top' || !!document.getElementById(id) || document.getElementsByName(id).length > 0;
  };
  const idle = [];
  for (const element of document.querySelectorAll('button, a, [role="button"], [role="tab"]')) {
    if (hidden(element) || element.matches(':disabled') || element.closest('[aria-disabled="true"]')) continue;
    const closed = element.closest('details:not([open])');
    if (closed && !closed.querySelector(':scope > summary')?.contains(element)) continue;
    const box = element.getBoundingClientRect();
    if (box.width <= 2 || box.height <= 2 || handled(element)) continue;
    const tag = element.tagName.toLowerCase(), href = element.getAttribute('href');
    idle.push({
      tag, label: label(element), href, anchor: href !== null && anchored(href),
      type: tag === 'button' ? element.type : null, form: tag === 'button' && !!element.form,
      command: element.hasAttribute('popovertarget') || element.hasAttribute('commandfor'), native: ['summary', 'input', 'select', 'label'].includes(tag),
    });
  }
  const back = [];
  for (const element of document.querySelectorAll('a[href], button, [role="button"]')) {
    if (hidden(element)) continue;
    const words = (element.innerText || element.getAttribute('aria-label') || '').trim().replace(/\s+/g, ' ');
    if (words.endsWith('戻る')) back.push(words.slice(0, 40));
  }
  return { overflow, small: [...new Set(small)], idle, back: [...new Set(back)], text: document.body?.innerText ?? '', title: document.title, path: location.pathname + location.search };
}

/**
 * React を通さない addEventListener で付けた処理を覚える（頁の読み込みより前に入れる。動きは変えない）。
 * React が全部の出来事を受けるために付ける物（React の根と、portal の入れ物）は、どのボタンの処理でもないので覚えない。
 */
export function pressWatcher() {
  const targets = new WeakSet(), proto = EventTarget.prototype, add = Reflect.get(proto, 'addEventListener');
  const press = new Set(['click', 'pointerdown', 'pointerup', 'mousedown', 'mouseup', 'touchstart', 'touchend']);
  const reactRoot = (node) => Object.keys(node).some((key) => key.startsWith('_reactListening') || key.startsWith('__reactContainer$'));
  Object.defineProperty(window, '__noahPressTargets', { value: { has: (node) => targets.has(node) } });
  EventTarget.prototype.addEventListener = function (type, listener, options) {
    if (listener && press.has(type) && this instanceof Element && !reactRoot(this)) targets.add(this);
    return Reflect.apply(add, this, [type, listener, options]);
  };
}

/**
 * 手元のサーバーで、サインインした試験の人になる見出し。lib/request-auth.ts は、localhost の時だけ、門番の無いこの見出しを受け取る。
 * 本番では作れない（本人になりすます事になるので、送る前に止める）。
 */
export function noahTestAccount(origin) {
  const { hostname } = new URL(origin);
  if (!['localhost', '127.0.0.1', '[::1]'].includes(hostname)) throw new Error(`サインインした試験の人は、手元のサーバー（localhost）だけで使えます: ${hostname}`);
  return { 'oai-authenticated-user-id': 'noah-page-check' };
}
