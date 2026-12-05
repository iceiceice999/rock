/**
 * 会社のサイトに並べた時の、3 つのページの動き（販売者の表示・買う・支払いの後）。
 * どのページかは <body data-page="legal | buy | thanks"> で決まる。売る設定は data-config の入口から読む。
 */
const page = document.body.dataset.page;
const configUrl = document.body.dataset.config;
const claimUrl = document.body.dataset.claim;
const lang = (document.documentElement.lang || navigator.language || 'en').toLowerCase().startsWith('ja') ? 'ja' : 'en';
if (page !== 'legal') document.documentElement.lang = lang;
const TEXT = {
  ja: {
    loading: '読み込んでいます。',
    notSelling: 'いまは販売していません。全部の道具を、回数の上限なしで無料で公開しています。',
    unreachable: '設定を読めませんでした。少し後で、もう一度開いてください。',
    seller: '販売者', contact: '問い合わせ先', price: '値段', notice: '特定商取引法にもとづく表示',
    priceNote: '1 つ払うと、このサイトの全部の道具と、その拡張機能が有料版になります。',
    buyTitle: '購入のページへ進みます', thanksTitle: '購入ありがとうございます',
    keyLabel: 'あなたの鍵', copy: '鍵を写す', copied: '写しました。', copyFailed: '写せませんでした。鍵を選んで写してください。',
    savedHere: 'このブラウザでは、このサイトの道具がもう有料版になっています。',
    forExtension: '拡張機能では、道具の画面の「購入した鍵」にこの鍵を貼り、「有効にする」を押してください。',
    keep: '鍵は、ほかの端末やブラウザでも使います。なくさない所に控えてください。',
    noSession: '支払いの番号がありません。購入のページから、もう一度進んでください。',
    notPaid: '支払いを確かめられませんでした。支払いが終わっている時は、少し待ってからこのページを読み込み直してください。',
    server: '確かめ先につながりません。少し後で、このページを読み込み直してください。',
  },
  en: {
    loading: 'Loading.',
    notSelling: 'Nothing is on sale right now. All tools are free with no limit.',
    unreachable: 'Could not read the settings. Please open this page again later.',
    seller: 'Seller', contact: 'Contact', price: 'Price', notice: 'Legal notice (Act on Specified Commercial Transactions, Japan)',
    priceNote: 'One payment turns on the paid plan for every tool on this site and their browser extensions.',
    buyTitle: 'Taking you to the purchase page', thanksTitle: 'Thank you for your purchase',
    keyLabel: 'Your license key', copy: 'Copy the key', copied: 'Copied.', copyFailed: 'Could not copy. Select the key and copy it.',
    savedHere: 'In this browser, the tools on this site are already on the paid plan.',
    forExtension: 'In a browser extension, paste this key into “License key” on the tool screen and press “Activate”.',
    keep: 'You also use the key on other devices and browsers. Keep a copy somewhere safe.',
    noSession: 'There is no payment reference. Please start again from the purchase page.',
    notPaid: 'The payment could not be confirmed. If you have finished paying, wait a little and reload this page.',
    server: 'Cannot reach the license server. Please reload this page later.',
  },
};
const t = TEXT[lang];
const out = document.getElementById('out');

function el(tag, props = {}, ...children) {
  const node = document.createElement(tag);
  for (const [name, value] of Object.entries(props)) {
    if (name === 'class') node.className = value;
    else if (name.startsWith('on')) node.addEventListener(name.slice(2), value);
    else node.setAttribute(name, value);
  }
  node.append(...children);
  return node;
}
const show = (...nodes) => {
  out.replaceChildren(...nodes);
  out.dataset.ready = '1';
};
async function readJson(url) {
  const response = await fetch(url, { cache: 'no-store' });
  return { ok: response.ok, body: await response.json().catch(() => null) };
}
/** 外へ出るリンクは https と mailto だけにする（設定の値をそのまま信じない）。 */
const safeLink = (url) => (typeof url === 'string' && /^(https:\/\/|mailto:)[^\s"'<>]+$/u.test(url) ? url : null);

async function sales() {
  try {
    const { ok, body } = await readJson(configUrl);
    return ok && body ? body : null;
  } catch {
    return null;
  }
}

async function legal() {
  const config = await sales();
  if (!config) return show(el('p', {}, t.unreachable));
  if (config.selling !== true) return show(el('p', { 'data-state': 'not-selling' }, t.notSelling));
  const contact = safeLink(config.seller?.contactUrl);
  show(
    el('dl', { 'data-state': 'selling' },
      el('dt', {}, t.seller), el('dd', {}, String(config.seller?.name ?? '')),
      el('dt', {}, t.contact), el('dd', {}, contact ? el('a', { href: contact, rel: 'noopener' }, contact.replace(/^mailto:/u, '')) : ''),
      el('dt', {}, t.price), el('dd', {}, String(config.priceLabel?.[lang] ?? config.priceLabel?.en ?? ''), el('br'), el('span', { class: 'note' }, t.priceNote)),
    ),
    el('h2', {}, t.notice),
    el('p', { class: 'notice' }, String(config.seller?.notice ?? '')),
  );
}

async function buy() {
  document.title = t.buyTitle;
  const config = await sales();
  const checkout = config?.selling === true ? safeLink(config.license?.checkoutUrl) : null;
  if (!config) return show(el('p', {}, t.unreachable));
  if (!checkout || !checkout.startsWith('https://')) return show(el('p', { 'data-state': 'not-selling' }, t.notSelling));
  show(el('p', { 'data-state': 'selling' }, t.buyTitle, ' ', el('a', { href: checkout, rel: 'noopener' }, checkout)));
  location.replace(checkout);
}

async function thanks() {
  document.title = t.thanksTitle;
  document.querySelector('h1').textContent = t.thanksTitle;
  const session = new URLSearchParams(location.search).get('session_id');
  if (!session) return show(el('p', { 'data-state': 'no-session' }, t.noSession));
  let reply;
  try {
    reply = await readJson(`${claimUrl}?session_id=${encodeURIComponent(session)}`);
  } catch {
    return show(el('p', { 'data-state': 'server' }, t.server));
  }
  const key = reply.body?.key;
  if (typeof key !== 'string' || !/^[A-Za-z0-9-]{8,128}$/u.test(key)) return show(el('p', { 'data-state': reply.ok ? 'not-paid' : 'server' }, reply.ok ? t.notPaid : t.server));
  // このサイトの道具は、同じ保存先を読む（shell/gate.js の「license」）。ここで入れておくと、すぐ有料版になる。
  let saved = false;
  try {
    const now = Date.now();
    const until = Number.isSafeInteger(reply.body.until) ? Math.min(reply.body.until, now + 86_400_000) : now + 86_400_000;
    localStorage.setItem('small-tools:license', JSON.stringify({ licenseKey: key, paidUntil: until }));
    saved = true;
  } catch {
    // 保存できないブラウザでは、鍵を見せるだけにする。
  }
  const field = el('input', { type: 'text', id: 'license-key', readonly: '', value: key, 'aria-label': t.keyLabel });
  const result = el('p', { class: 'note', id: 'copy-result', role: 'status' });
  const copy = async () => {
    try {
      await navigator.clipboard.writeText(key);
      result.textContent = t.copied;
    } catch {
      field.select();
      result.textContent = t.copyFailed;
    }
  };
  show(
    el('p', { 'data-state': 'paid' }, el('strong', {}, t.keyLabel)),
    el('div', { class: 'keyrow' }, field, el('button', { type: 'button', id: 'copy-key', onclick: copy }, t.copy)),
    result,
    ...(saved ? [el('p', {}, t.savedHere)] : []),
    el('p', {}, t.forExtension),
    el('p', { class: 'note' }, t.keep),
  );
}

out.textContent = t.loading;
await (page === 'legal' ? legal() : page === 'buy' ? buy() : thanks());
