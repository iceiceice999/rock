/* eslint-disable */
// 生成物（手で直さない）。元は toolkits/small-tools。作り直す時:
//   node --experimental-strip-types scripts/noah-small-tools.mjs sources --write
import type { EveEngineMeta, EveToolVariant } from './eve-part-extension.ts';

/** 共通の枠（拡張機能のポップアップと、Web のページで同じ物）。 */
export const NOAH_TOOL_SHELL: Readonly<Record<string, string>> = {
  "app.js": "/**\n * 小さな道具の共通の枠（拡張機能のポップアップと、Web のページの両方で同じ物を使う）。\n * 道具の中身は engine.js。ここは、名前・無料の回数・有料の案内・写す・保存する・開いているページを読む、を受け持つ。\n */\nimport { BUILD } from './build.js';\nimport { h } from './dom.js';\nimport { mount, TEXT } from './engine.js';\nimport { gateActivate, gateRefresh, gateSpend, gateStatus } from './gate.js';\nimport { isExtension } from './store.js';\n\nconst uiLanguage = isExtension ? chrome.i18n.getUILanguage() : document.documentElement.lang || navigator.language;\nconst lang = uiLanguage.toLowerCase().startsWith('ja') ? 'ja' : 'en';\ndocument.documentElement.lang = lang;\n// 入口のページは、開いた時の設定（例: 変換の種類）を html の data-preset に持つ。URL の ? の設定が勝つ。\nconst params = new URLSearchParams(document.documentElement.dataset.preset ?? '');\nfor (const [key, value] of new URLSearchParams(location.search)) params.set(key, value);\n\nconst SHELL = {\n  ja: {\n    left: (n) => `無料の残り: ${n} 回`,\n    paid: '有料版を使っています。',\n    used: '無料の回数を使い切りました。',\n    price: (p) => `有料版: ${p}`,\n    buy: '購入のページを開く',\n    key: '購入した鍵',\n    activate: '有効にする',\n    notConnected: 'この版は決済につながっていません（開発版）。',\n    done: '有効になりました。',\n    format: '鍵の形が違います。',\n    invalid: 'この鍵は使えません。',\n    network: '確かめ先につながりません。少し後でもう一度試してください。',\n    noTab: '開いているページが見つかりません。',\n    blockedPage: 'このページでは使えません（ブラウザの設定の画面やストアのページなど）。',\n    copied: '写しました。',\n    copyFailed: '写せませんでした。下の文字を選んで写してください。',\n  },\n  en: {\n    left: (n) => `Free uses left: ${n}`,\n    paid: 'You are on the paid plan.',\n    used: 'You have used all free uses.',\n    price: (p) => `Paid plan: ${p}`,\n    buy: 'Open the purchase page',\n    key: 'License key',\n    activate: 'Activate',\n    notConnected: 'This build is not connected to payments (development build).',\n    done: 'Activated.',\n    format: 'The key format is not correct.',\n    invalid: 'This key cannot be used.',\n    network: 'Cannot reach the license server. Try again later.',\n    noTab: 'No open page was found.',\n    blockedPage: 'This page cannot be used (browser settings pages, the store, and so on).',\n    copied: 'Copied.',\n    copyFailed: 'Could not copy. Select the text below and copy it.',\n  },\n};\nconst shell = SHELL[lang];\nconst status = h('p', { class: 'status', role: 'status', id: 'status' });\nconst gate = h('footer', { class: 'gate', id: 'gate', 'aria-live': 'polite' });\n\nlet settled = 0;\n\nconst say = (text) => {\n  status.textContent = text;\n};\n\nfunction friendly(error) {\n  const message = error instanceof Error ? error.message : String(error);\n  return /cannot access|cannot be scripted|extensions gallery|chrome:\\/\\//iu.test(message) ? shell.blockedPage : message;\n}\n\nconst ctx = {\n  lang,\n  web: !isExtension,\n  params,\n  t: (key) => (TEXT[lang] ?? TEXT.en)[key] ?? key,\n  say,\n  /** 開いているページ。開発版だけ、試験用に ?tabUrl= で始まるページを選べる。 */\n  async tab() {\n    const forced = BUILD.devTab ? ctx.params.get('tabUrl') : null;\n    if (forced) {\n      const tabs = await chrome.tabs.query({ url: 'http://127.0.0.1/*' });\n      const found = tabs.find((tab) => tab.url?.startsWith(forced));\n      if (found) return found;\n    }\n    const [tab] = await chrome.tabs.query({ active: true, lastFocusedWindow: true });\n    if (!tab?.id) throw new Error(shell.noTab);\n    return tab;\n  },\n  /** 開いているページの中で関数を動かし、結果を受け取る。関数は外の変数を使えない。 */\n  async inPage(func, args = []) {\n    const tab = await ctx.tab();\n    const [frame] = await chrome.scripting.executeScript({ target: { tabId: tab.id }, func, args });\n    return frame?.result;\n  },\n  /** 無料の回数に数えない操作（探す・元に戻すなど）。 */\n  async act(work) {\n    say('');\n    try {\n      await work();\n      return true;\n    } catch (error) {\n      say(friendly(error));\n      return false;\n    }\n  },\n  /**\n   * 無料の回数に数える 1 回分の仕事。残りがある時か、有料の時だけ動かす。失敗した時は数えない。\n   * 終わるたびに、#app の data-settled の数を 1 つ増やす（回数の表示まで直し終えた印。確かめが、これを待って画面を読む）。\n   */\n  async run(work) {\n    try {\n      const before = await gateStatus();\n      if (!before.allowed) {\n        await renderGate();\n        return false;\n      }\n      if (!(await ctx.act(work))) return false;\n      await gateSpend();\n      await renderGate();\n      return true;\n    } finally {\n      settled += 1;\n      root.dataset.settled = String(settled);\n    }\n  },\n  async copy(text) {\n    try {\n      await navigator.clipboard.writeText(text);\n      say(shell.copied);\n      return true;\n    } catch {\n      say(shell.copyFailed);\n      return false;\n    }\n  },\n  download(name, text, mime) {\n    const url = URL.createObjectURL(new Blob([text], { type: mime }));\n    const link = h('a', { href: url, download: name });\n    document.body.append(link);\n    link.click();\n    link.remove();\n    setTimeout(() => URL.revokeObjectURL(url), 10_000);\n  },\n};\n\nasync function renderGate() {\n  const state = await gateStatus();\n  gate.dataset.state = state.paid ? 'paid' : state.allowed ? 'free' : 'blocked';\n  if (!BUILD.paywall) {\n    gate.replaceChildren();\n    return;\n  }\n  if (state.paid) {\n    gate.replaceChildren(h('p', {}, shell.paid));\n    return;\n  }\n  const parts = [h('p', { 'data-left': state.left }, state.allowed ? shell.left(state.left) : shell.used)];\n  const price = BUILD.priceLabel?.[lang] ?? BUILD.priceLabel?.en;\n  if (price) parts.push(h('p', { class: 'price' }, shell.price(price)));\n  if (!BUILD.license) {\n    parts.push(h('p', { class: 'muted' }, shell.notConnected));\n    gate.replaceChildren(...parts);\n    return;\n  }\n  const key = h('input', { type: 'text', id: 'license-key', autocomplete: 'off', spellcheck: 'false', 'aria-label': shell.key, placeholder: shell.key });\n  const result = h('p', { class: 'muted', id: 'license-result' });\n  const activate = async () => {\n    const outcome = await gateActivate(key.value);\n    if (outcome.ok) {\n      await renderGate();\n      say(shell.done);\n      return;\n    }\n    result.textContent = outcome.reason === 'format' ? shell.format : outcome.reason === 'invalid' ? shell.invalid : outcome.reason === 'not-connected' ? shell.notConnected : shell.network;\n  };\n  const open = () => (isExtension ? chrome.tabs.create({ url: BUILD.license.checkoutUrl }) : window.open(BUILD.license.checkoutUrl, '_blank', 'noopener'));\n  parts.push(\n    h('button', { type: 'button', class: state.allowed ? '' : 'primary', id: 'buy', onclick: open }, shell.buy),\n    h('div', { class: 'row' }, key, h('button', { type: 'button', id: 'activate', onclick: activate }, shell.activate)),\n    result,\n  );\n  gate.replaceChildren(...parts);\n}\n\nconst root = document.getElementById('app');\nconst tool = h('section', { class: 'tool', id: 'tool' });\n// 入口のページでは、ページの側に見出しがあるので、道具の中に名前を重ねない。\nif (isExtension) root.append(h('h1', {}, BUILD.name[lang] ?? BUILD.name.en));\nroot.append(tool, status, gate);\nmount(tool, ctx);\nawait gateRefresh();\nawait renderGate();\nroot.dataset.ready = '1';\n",
  "dom.js": "/** 画面の部品を作る。文字は必ず文字として入れる（HTML として読ませない）。 */\nexport function h(tag, props = {}, ...children) {\n  const el = document.createElement(tag);\n  for (const [key, value] of Object.entries(props)) {\n    if (value === false || value === null || value === undefined) continue;\n    if (key === 'class') el.className = value;\n    else if (key.startsWith('on')) el.addEventListener(key.slice(2), value);\n    else el.setAttribute(key, value === true ? '' : String(value));\n  }\n  el.append(...children.flat().filter((child) => child !== null && child !== undefined && child !== false));\n  return el;\n}\n",
  "gate.js": "/**\n * 無料の回数と、有料の確かめ。\n *\n * - 無料の回数は端末の中で数える。入れ直すと 0 に戻る（少額の道具なので、ここは追わない）。\n * - 有料の確かめは、鍵を決済の側の確かめ先（BUILD.license.verifyUrl）へ送る。送るのは道具の名前と鍵だけ。\n * - 確かめた結果は LICENSE_TTL_MS の間だけ端末で信じる。その間は通信できなくても使える。解約した鍵は、長くても 24 時間で止まる。\n * - BUILD.license が無い版（開発版）では、有料にできない。売る版は、作る側の検査が license の無い物を通さない。\n * - Web のページでは、同じサイトに道具が並ぶ。無料の回数は道具ごとに数え、鍵は 1 つを全部の道具で使う。\n */\nimport { BUILD } from './build.js';\nimport { isExtension, load, save } from './store.js';\n\n// 拡張機能は 1 本ごとに保存先が分かれている。Web は同じ保存先を分け合うので、名前を分ける。\nconst KEY = isExtension ? 'gate' : `gate:${BUILD.id}`;\nconst LICENSE_KEY = isExtension ? KEY : 'license';\nexport const LICENSE_TTL_MS = 24 * 3_600_000;\n\nasync function read(now) {\n  const s = await load(KEY, {});\n  const license = LICENSE_KEY === KEY ? s : await load(LICENSE_KEY, {});\n  let used = Number.isSafeInteger(s.used) && s.used > 0 ? s.used : 0;\n  let periodStart = Number.isSafeInteger(s.periodStart) ? s.periodStart : now;\n  if (BUILD.periodMs > 0 && now - periodStart >= BUILD.periodMs) {\n    used = 0;\n    periodStart = now;\n  }\n  return {\n    used,\n    periodStart,\n    licenseKey: typeof license.licenseKey === 'string' ? license.licenseKey : '',\n    paidUntil: Number.isSafeInteger(license.paidUntil) ? license.paidUntil : 0,\n  };\n}\n\nasync function write(s) {\n  if (LICENSE_KEY === KEY) {\n    await save(KEY, s);\n    return;\n  }\n  await save(KEY, { used: s.used, periodStart: s.periodStart });\n  await save(LICENSE_KEY, { licenseKey: s.licenseKey, paidUntil: s.paidUntil });\n}\n\nexport async function gateStatus(now = Date.now()) {\n  const s = await read(now);\n  if (!BUILD.paywall) return { allowed: true, paid: false, left: null };\n  if (s.paidUntil > now) return { allowed: true, paid: true, left: null };\n  const left = Math.max(0, BUILD.freeUses - s.used);\n  return { allowed: left > 0, paid: false, left };\n}\n\n/** 1 回使った。有料の間と、無料の線が無い版では数えない。 */\nexport async function gateSpend(now = Date.now()) {\n  const s = await read(now);\n  if (!BUILD.paywall || s.paidUntil > now) return;\n  await write({ ...s, used: s.used + 1 });\n}\n\nexport async function gateActivate(key, now = Date.now()) {\n  const trimmed = String(key).trim();\n  if (!BUILD.license) return { ok: false, reason: 'not-connected' };\n  if (!/^[A-Za-z0-9-]{8,128}$/u.test(trimmed)) return { ok: false, reason: 'format' };\n  let body;\n  try {\n    const res = await fetch(BUILD.license.verifyUrl, {\n      method: 'POST',\n      headers: { 'content-type': 'application/json' },\n      body: JSON.stringify({ product: BUILD.id, key: trimmed }),\n    });\n    if (!res.ok) return { ok: false, reason: 'server' };\n    body = await res.json();\n  } catch {\n    return { ok: false, reason: 'network' };\n  }\n  if (!body || body.valid !== true) return { ok: false, reason: 'invalid' };\n  const until = Number.isSafeInteger(body.until) ? Math.min(body.until, now + LICENSE_TTL_MS) : now + LICENSE_TTL_MS;\n  const s = await read(now);\n  await write({ ...s, licenseKey: trimmed, paidUntil: until });\n  return { ok: true, until };\n}\n\n/** 保存した鍵で、有料の状態を確かめ直す（画面を開いた時に呼ぶ）。残りが半分を切るまでは通信しない。 */\nexport async function gateRefresh(now = Date.now()) {\n  const s = await read(now);\n  if (!s.licenseKey || !BUILD.license || s.paidUntil - now > LICENSE_TTL_MS / 2) return;\n  await gateActivate(s.licenseKey, now);\n}\n",
  "popup.html": "<!doctype html>\n<html lang=\"{{LANG}}\">\n<head>\n<meta charset=\"utf-8\">\n<meta name=\"viewport\" content=\"width=device-width, initial-scale=1\">\n<title>{{TITLE}}</title>\n<link rel=\"stylesheet\" href=\"style.css\">\n</head>\n<body class=\"wide\">\n<main class=\"app\" id=\"app\"></main>\n<script type=\"module\" src=\"app.js\"></script>\n</body>\n</html>\n",
  "store.js": "/** 保存先。拡張機能では chrome.storage.local、Web のページでは localStorage。どちらも端末の中だけに置く。 */\nconst ext = typeof chrome !== 'undefined' && !!chrome.storage?.local;\n\nexport const isExtension = ext;\n\nexport async function load(key, fallback) {\n  if (ext) {\n    const got = await chrome.storage.local.get(key);\n    return got[key] ?? fallback;\n  }\n  try {\n    const raw = localStorage.getItem(`small-tools:${key}`);\n    return raw === null ? fallback : JSON.parse(raw);\n  } catch {\n    return fallback;\n  }\n}\n\nexport async function save(key, value) {\n  if (ext) {\n    await chrome.storage.local.set({ [key]: value });\n    return;\n  }\n  try {\n    localStorage.setItem(`small-tools:${key}`, JSON.stringify(value));\n  } catch {\n    // 保存できない時（プライベートの窓など）は、その場の動作だけ続ける。\n  }\n}\n",
  "style.css": ":root {\n  color-scheme: light dark;\n  --bg: #ffffff;\n  --fg: #1d1d1f;\n  --muted: #5f6368;\n  --line: #d9dde3;\n  --field: #f5f6f8;\n  --accent: #1f4e79;\n  --accent-fg: #ffffff;\n  --back: #eef1f4;\n}\n@media (prefers-color-scheme: dark) {\n  :root {\n    --bg: #17191c;\n    --fg: #eceff3;\n    --muted: #a7adb6;\n    --line: #2f343b;\n    --field: #20242a;\n    --accent: #7fb2e5;\n    --accent-fg: #0b1220;\n    --back: #0e1013;\n  }\n}\n* { box-sizing: border-box; }\nhtml { background: var(--bg); }\nbody { margin: 0; background: var(--bg); color: var(--fg); }\n.app {\n  width: 360px;\n  max-width: 100%;\n  padding: 12px 14px 14px;\n  font: 14px/1.6 system-ui, -apple-system, \"Hiragino Sans\", \"Noto Sans JP\", sans-serif;\n}\n.app h1 { font-size: 16px; line-height: 1.4; margin: 0 0 10px; }\n.row { display: flex; flex-wrap: wrap; gap: 6px; margin: 0 0 8px; }\nbutton, select, input, textarea {\n  font: inherit;\n  color: inherit;\n  background: var(--field);\n  border: 1px solid var(--line);\n  border-radius: 6px;\n}\nbutton { min-height: 36px; padding: 6px 12px; cursor: pointer; }\nbutton.primary { background: var(--accent); color: var(--accent-fg); border-color: var(--accent); font-weight: 600; }\nbutton:focus-visible, select:focus-visible, input:focus-visible, textarea:focus-visible { outline: 2px solid var(--accent); outline-offset: 1px; }\nselect, input { min-height: 36px; padding: 6px 8px; min-width: 0; flex: 1; }\ntextarea { display: block; width: 100%; padding: 8px; resize: vertical; margin: 0 0 8px; }\ndl.stats { display: grid; grid-template-columns: 1fr auto; gap: 2px 12px; margin: 0 0 8px; }\ndl.stats dt { color: var(--muted); }\ndl.stats dd { margin: 0; text-align: right; font-variant-numeric: tabular-nums; }\nul.list { list-style: none; margin: 0 0 8px; padding: 0; }\nul.list li { border-top: 1px solid var(--line); padding: 6px 0; }\n.indent-2 { padding-left: 12px; } .indent-3 { padding-left: 24px; } .indent-4 { padding-left: 36px; } .indent-5 { padding-left: 48px; } .indent-6 { padding-left: 60px; }\n.status { min-height: 1.6em; margin: 0 0 6px; color: var(--muted); }\n.gate { border-top: 1px solid var(--line); padding-top: 8px; color: var(--muted); font-size: 13px; }\n.gate p { margin: 0 0 6px; }\n.gate[data-state=\"blocked\"] { color: var(--fg); }\n.muted { color: var(--muted); }\n.warn { color: #9a5b00; }\n@media (prefers-color-scheme: dark) { .warn { color: #f0b860; } }\n/* 広い画面（Web のページ・ストア用の画面写真）では、道具を中央に置く。 */\n@media (min-width: 800px) {\n  body.wide { background: var(--back); min-height: 100vh; display: grid; place-items: center; }\n  body.wide .app { width: 420px; background: var(--bg); border: 1px solid var(--line); border-radius: 12px; padding: 18px 20px 20px; }\n}\n"
};

/** 会社のサイトだけで使う物（販売者の表示・買う・支払いの後のページ）。 */
export const NOAH_TOOL_SITE_ASSETS: Readonly<Record<string, string>> = {
  "site.js": "/**\n * 会社のサイトに並べた時の、3 つのページの動き（販売者の表示・買う・支払いの後）。\n * どのページかは <body data-page=\"legal | buy | thanks\"> で決まる。売る設定は data-config の入口から読む。\n */\nconst page = document.body.dataset.page;\nconst configUrl = document.body.dataset.config;\nconst claimUrl = document.body.dataset.claim;\nconst lang = (document.documentElement.lang || navigator.language || 'en').toLowerCase().startsWith('ja') ? 'ja' : 'en';\nif (page !== 'legal') document.documentElement.lang = lang;\nconst TEXT = {\n  ja: {\n    loading: '読み込んでいます。',\n    notSelling: 'いまは販売していません。全部の道具を、回数の上限なしで無料で公開しています。',\n    unreachable: '設定を読めませんでした。少し後で、もう一度開いてください。',\n    seller: '販売者', contact: '問い合わせ先', price: '値段', notice: '特定商取引法にもとづく表示',\n    priceNote: '1 つ払うと、このサイトの全部の道具と、その拡張機能が有料版になります。',\n    buyTitle: '購入のページへ進みます', thanksTitle: '購入ありがとうございます',\n    keyLabel: 'あなたの鍵', copy: '鍵を写す', copied: '写しました。', copyFailed: '写せませんでした。鍵を選んで写してください。',\n    savedHere: 'このブラウザでは、このサイトの道具がもう有料版になっています。',\n    forExtension: '拡張機能では、道具の画面の「購入した鍵」にこの鍵を貼り、「有効にする」を押してください。',\n    keep: '鍵は、ほかの端末やブラウザでも使います。なくさない所に控えてください。',\n    noSession: '支払いの番号がありません。購入のページから、もう一度進んでください。',\n    notPaid: '支払いを確かめられませんでした。支払いが終わっている時は、少し待ってからこのページを読み込み直してください。',\n    server: '確かめ先につながりません。少し後で、このページを読み込み直してください。',\n  },\n  en: {\n    loading: 'Loading.',\n    notSelling: 'Nothing is on sale right now. All tools are free with no limit.',\n    unreachable: 'Could not read the settings. Please open this page again later.',\n    seller: 'Seller', contact: 'Contact', price: 'Price', notice: 'Legal notice (Act on Specified Commercial Transactions, Japan)',\n    priceNote: 'One payment turns on the paid plan for every tool on this site and their browser extensions.',\n    buyTitle: 'Taking you to the purchase page', thanksTitle: 'Thank you for your purchase',\n    keyLabel: 'Your license key', copy: 'Copy the key', copied: 'Copied.', copyFailed: 'Could not copy. Select the key and copy it.',\n    savedHere: 'In this browser, the tools on this site are already on the paid plan.',\n    forExtension: 'In a browser extension, paste this key into “License key” on the tool screen and press “Activate”.',\n    keep: 'You also use the key on other devices and browsers. Keep a copy somewhere safe.',\n    noSession: 'There is no payment reference. Please start again from the purchase page.',\n    notPaid: 'The payment could not be confirmed. If you have finished paying, wait a little and reload this page.',\n    server: 'Cannot reach the license server. Please reload this page later.',\n  },\n};\nconst t = TEXT[lang];\nconst out = document.getElementById('out');\n\nfunction el(tag, props = {}, ...children) {\n  const node = document.createElement(tag);\n  for (const [name, value] of Object.entries(props)) {\n    if (name === 'class') node.className = value;\n    else if (name.startsWith('on')) node.addEventListener(name.slice(2), value);\n    else node.setAttribute(name, value);\n  }\n  node.append(...children);\n  return node;\n}\nconst show = (...nodes) => {\n  out.replaceChildren(...nodes);\n  out.dataset.ready = '1';\n};\nasync function readJson(url) {\n  const response = await fetch(url, { cache: 'no-store' });\n  return { ok: response.ok, body: await response.json().catch(() => null) };\n}\n/** 外へ出るリンクは https と mailto だけにする（設定の値をそのまま信じない）。 */\nconst safeLink = (url) => (typeof url === 'string' && /^(https:\\/\\/|mailto:)[^\\s\"'<>]+$/u.test(url) ? url : null);\n\nasync function sales() {\n  try {\n    const { ok, body } = await readJson(configUrl);\n    return ok && body ? body : null;\n  } catch {\n    return null;\n  }\n}\n\nasync function legal() {\n  const config = await sales();\n  if (!config) return show(el('p', {}, t.unreachable));\n  if (config.selling !== true) return show(el('p', { 'data-state': 'not-selling' }, t.notSelling));\n  const contact = safeLink(config.seller?.contactUrl);\n  show(\n    el('dl', { 'data-state': 'selling' },\n      el('dt', {}, t.seller), el('dd', {}, String(config.seller?.name ?? '')),\n      el('dt', {}, t.contact), el('dd', {}, contact ? el('a', { href: contact, rel: 'noopener' }, contact.replace(/^mailto:/u, '')) : ''),\n      el('dt', {}, t.price), el('dd', {}, String(config.priceLabel?.[lang] ?? config.priceLabel?.en ?? ''), el('br'), el('span', { class: 'note' }, t.priceNote)),\n    ),\n    el('h2', {}, t.notice),\n    el('p', { class: 'notice' }, String(config.seller?.notice ?? '')),\n  );\n}\n\nasync function buy() {\n  document.title = t.buyTitle;\n  const config = await sales();\n  const checkout = config?.selling === true ? safeLink(config.license?.checkoutUrl) : null;\n  if (!config) return show(el('p', {}, t.unreachable));\n  if (!checkout || !checkout.startsWith('https://')) return show(el('p', { 'data-state': 'not-selling' }, t.notSelling));\n  show(el('p', { 'data-state': 'selling' }, t.buyTitle, ' ', el('a', { href: checkout, rel: 'noopener' }, checkout)));\n  location.replace(checkout);\n}\n\nasync function thanks() {\n  document.title = t.thanksTitle;\n  document.querySelector('h1').textContent = t.thanksTitle;\n  const session = new URLSearchParams(location.search).get('session_id');\n  if (!session) return show(el('p', { 'data-state': 'no-session' }, t.noSession));\n  let reply;\n  try {\n    reply = await readJson(`${claimUrl}?session_id=${encodeURIComponent(session)}`);\n  } catch {\n    return show(el('p', { 'data-state': 'server' }, t.server));\n  }\n  const key = reply.body?.key;\n  if (typeof key !== 'string' || !/^[A-Za-z0-9-]{8,128}$/u.test(key)) return show(el('p', { 'data-state': reply.ok ? 'not-paid' : 'server' }, reply.ok ? t.notPaid : t.server));\n  // このサイトの道具は、同じ保存先を読む（shell/gate.js の「license」）。ここで入れておくと、すぐ有料版になる。\n  let saved = false;\n  try {\n    const now = Date.now();\n    const until = Number.isSafeInteger(reply.body.until) ? Math.min(reply.body.until, now + 86_400_000) : now + 86_400_000;\n    localStorage.setItem('small-tools:license', JSON.stringify({ licenseKey: key, paidUntil: until }));\n    saved = true;\n  } catch {\n    // 保存できないブラウザでは、鍵を見せるだけにする。\n  }\n  const field = el('input', { type: 'text', id: 'license-key', readonly: '', value: key, 'aria-label': t.keyLabel });\n  const result = el('p', { class: 'note', id: 'copy-result', role: 'status' });\n  const copy = async () => {\n    try {\n      await navigator.clipboard.writeText(key);\n      result.textContent = t.copied;\n    } catch {\n      field.select();\n      result.textContent = t.copyFailed;\n    }\n  };\n  show(\n    el('p', { 'data-state': 'paid' }, el('strong', {}, t.keyLabel)),\n    el('div', { class: 'keyrow' }, field, el('button', { type: 'button', id: 'copy-key', onclick: copy }, t.copy)),\n    result,\n    ...(saved ? [el('p', {}, t.savedHere)] : []),\n    el('p', {}, t.forExtension),\n    el('p', { class: 'note' }, t.keep),\n  );\n}\n\nout.textContent = t.loading;\nawait (page === 'legal' ? legal() : page === 'buy' ? buy() : thanks());\n"
};

/** 道具の中身。名前は部品（engine）の名前。 */
export const NOAH_TOOL_ENGINES: Readonly<Record<string, { engine: Readonly<Record<string, string>>; meta: EveEngineMeta; variants?: readonly EveToolVariant[] }>> = {
  "copy-link": {
    "engine": {
      "core.js": "/** ページの題と URL を、貼る先に合わせた形にする（決まった式）。 */\nexport const LINK_FORMATS = ['markdown', 'plain', 'html', 'title', 'url'];\n\nconst escapeHtml = (text) => text.replace(/&/gu, '&amp;').replace(/</gu, '&lt;').replace(/>/gu, '&gt;').replace(/\"/gu, '&quot;');\n/** Markdown のリンクの題で意味を持つ記号を、文字として出す。 */\nconst escapeMarkdown = (text) => text.replace(/([\\\\[\\]])/gu, '\\\\$1');\n/** Markdown のリンクの URL で、括弧と空白が切れ目にならないようにする。 */\nconst escapeMarkdownUrl = (url) => url.replace(/\\(/gu, '%28').replace(/\\)/gu, '%29').replace(/ /gu, '%20');\n\nexport function formatLink(kind, page) {\n  const title = String(page.title ?? '').replace(/\\s+/gu, ' ').trim() || String(page.url ?? '');\n  const url = String(page.url ?? '');\n  if (kind === 'markdown') return `[${escapeMarkdown(title)}](${escapeMarkdownUrl(url)})`;\n  if (kind === 'plain') return `${title}\\n${url}`;\n  if (kind === 'html') return `<a href=\"${escapeHtml(url)}\">${escapeHtml(title)}</a>`;\n  if (kind === 'title') return title;\n  if (kind === 'url') return url;\n  throw new Error(`unknown format ${kind}`);\n}\n",
      "engine.js": "import { h } from './dom.js';\nimport { LINK_FORMATS, formatLink } from './core.js';\n\nexport const TEXT = {\n  ja: { markdown: 'Markdown のリンク', plain: '題と URL（2 行）', html: 'HTML のリンク', title: '題だけ', url: 'URL だけ', out: '写した文字' },\n  en: { markdown: 'Markdown link', plain: 'Title and URL (2 lines)', html: 'HTML link', title: 'Title only', url: 'URL only', out: 'Copied text' },\n};\n\nexport function mount(root, ctx) {\n  const out = h('textarea', { rows: 3, id: 'out', readonly: true, 'aria-label': ctx.t('out') });\n  const buttons = LINK_FORMATS.map((kind, index) => h('button', {\n    type: 'button', class: index === 0 ? 'primary' : '', 'data-format': kind,\n    onclick: () => ctx.run(async () => {\n      const page = await ctx.inPage(() => ({ title: document.title, url: location.href }));\n      out.value = formatLink(kind, page);\n      await ctx.copy(out.value);\n    }),\n  }, ctx.t(kind)));\n  root.append(h('div', { class: 'row' }, buttons), out);\n}\n"
    },
    "meta": {
      "id": "copy-link",
      "permissions": [
        "activeTab",
        "scripting"
      ],
      "web": false,
      "files": [
        "core.js",
        "engine.js"
      ],
      "permissionReasons": {
        "ja": {
          "activeTab": "アイコンを押した時だけ、開いているページの題と URL を読むため。",
          "scripting": "題と URL を読む短い処理を、そのページで動かすため。"
        },
        "en": {
          "activeTab": "To read the title and URL of the open page, only when you click the icon.",
          "scripting": "To run a short function on that page that reads the title and URL."
        }
      }
    }
  },
  "dev-jwt": {
    "engine": {
      "core.js": "/** JWT を、端末の中だけで開く（決まった式）。署名は確かめない。 */\nconst TIME_CLAIMS = ['iat', 'nbf', 'exp', 'auth_time'];\nconst MAX_SECONDS = 8.64e12;\nconst isObject = (value) => typeof value === 'object' && value !== null && !Array.isArray(value);\n\n/** base64url の 1 つの部分を、UTF-8 の文字に戻す。形が違う時は投げる。 */\nexport function decodeBase64Url(part) {\n  if (!/^[A-Za-z0-9_-]+$/u.test(part) || part.length % 4 === 1) throw new Error('shape');\n  const base64 = part.replace(/-/gu, '+').replace(/_/gu, '/');\n  const binary = atob(base64 + '='.repeat((4 - (base64.length % 4)) % 4));\n  return new TextDecoder('utf-8', { fatal: true }).decode(Uint8Array.from(binary, (char) => char.charCodeAt(0)));\n}\n\n/**\n * JWT（「ヘッダー.中身.署名」の形）を開く。前に付いた「Bearer 」と、前後の空白は外す。\n * 返すのは、ヘッダー・中身・署名の長さ・時刻の項目（秒と日時）・期限が切れているか（exp が無い時は null）。\n */\nexport function decodeJwt(token, now = Date.now()) {\n  const parts = String(token).trim().replace(/^Bearer\\s+/iu, '').split('.');\n  if (parts.length !== 3) throw new Error('shape');\n  let header;\n  let payload;\n  try {\n    header = JSON.parse(decodeBase64Url(parts[0]));\n    payload = JSON.parse(decodeBase64Url(parts[1]));\n  } catch {\n    throw new Error('shape');\n  }\n  if (!isObject(header) || !isObject(payload) || (parts[2] && !/^[A-Za-z0-9_-]+$/u.test(parts[2]))) throw new Error('shape');\n  const times = TIME_CLAIMS\n    .filter((claim) => typeof payload[claim] === 'number' && Number.isFinite(payload[claim]) && Math.abs(payload[claim]) <= MAX_SECONDS)\n    .map((claim) => ({ claim, seconds: payload[claim], iso: new Date(payload[claim] * 1000).toISOString() }));\n  const exp = times.find((item) => item.claim === 'exp');\n  return { header, payload, signatureLength: parts[2].length, times, expired: exp ? exp.seconds * 1000 <= now : null };\n}\n",
      "engine.js": "import { h } from './dom.js';\nimport { decodeJwt } from './core.js';\n\nexport const TEXT = {\n  ja: {\n    input: 'JWT を貼る', decode: '中身を読む', header: 'ヘッダー', payload: '中身（ペイロード）', copy: '中身を写す',\n    empty: '文字がありません。', shape: 'JWT の形ではありません（「ヘッダー.中身.署名」の 3 つを . でつないだ形）。',\n    iat: '発行（iat）', nbf: '使える時刻（nbf）', exp: '期限（exp）', auth_time: 'ログインの時刻（auth_time）',\n    expired: '期限', expiredYes: '切れています', expiredNo: '切れていません', expiredNone: '期限の項目（exp）がありません',\n    note: '署名は確かめません。この道具は、中身を読むだけです。',\n  },\n  en: {\n    input: 'Paste a JWT', decode: 'Decode', header: 'Header', payload: 'Payload', copy: 'Copy the payload',\n    empty: 'There is no text.', shape: 'This is not a JWT (three parts joined by dots: header.payload.signature).',\n    iat: 'Issued at (iat)', nbf: 'Not before (nbf)', exp: 'Expires (exp)', auth_time: 'Authenticated at (auth_time)',\n    expired: 'Expiry', expiredYes: 'Expired', expiredNo: 'Not expired', expiredNone: 'There is no exp claim',\n    note: 'The signature is not verified. This tool only reads the contents.',\n  },\n};\n\nexport function mount(root, ctx) {\n  const input = h('textarea', { rows: 4, id: 'in', spellcheck: 'false', 'aria-label': ctx.t('input'), placeholder: ctx.t('input') });\n  const header = h('textarea', { rows: 4, id: 'header', readonly: true, 'aria-label': ctx.t('header'), placeholder: ctx.t('header') });\n  const payload = h('textarea', { rows: 8, id: 'payload', readonly: true, 'aria-label': ctx.t('payload'), placeholder: ctx.t('payload') });\n  const times = h('dl', { class: 'stats', id: 'times' });\n  const decode = h('button', {\n    type: 'button', class: 'primary', 'data-action': 'decode',\n    onclick: () => ctx.run(async () => {\n      if (!input.value.trim()) throw new Error(ctx.t('empty'));\n      let result;\n      try {\n        result = decodeJwt(input.value);\n      } catch {\n        throw new Error(ctx.t('shape'));\n      }\n      header.value = JSON.stringify(result.header, null, 2);\n      payload.value = JSON.stringify(result.payload, null, 2);\n      const state = result.expired === null ? 'none' : result.expired ? 'yes' : 'no';\n      times.replaceChildren(\n        ...result.times.flatMap((item) => [h('dt', {}, ctx.t(item.claim)), h('dd', { 'data-claim': item.claim }, item.iso)]),\n        h('dt', {}, ctx.t('expired')),\n        h('dd', { 'data-stat': 'expired', 'data-value': state }, ctx.t(state === 'none' ? 'expiredNone' : state === 'yes' ? 'expiredYes' : 'expiredNo')),\n      );\n    }),\n  }, ctx.t('decode'));\n  const copy = h('button', { type: 'button', 'data-action': 'copy', onclick: () => ctx.act(async () => { if (payload.value) await ctx.copy(payload.value); }) }, ctx.t('copy'));\n  root.append(input, h('div', { class: 'row' }, decode, copy), header, payload, times, h('p', { class: 'muted' }, ctx.t('note')));\n}\n"
    },
    "meta": {
      "id": "dev-jwt",
      "permissions": [],
      "web": true,
      "files": [
        "core.js",
        "engine.js"
      ],
      "permissionReasons": {
        "ja": {},
        "en": {}
      }
    }
  },
  "dev-regex": {
    "engine": {
      "core.js": "/** 正規表現を、端末の中だけで試す（決まった式）。 */\nexport const REGEX_FLAGS = 'imsu';\nexport const REGEX_MAX_TEXT = 200_000;\nexport const REGEX_MAX_SHOWN = 500;\n\n/**\n * 正規表現が当たった所を、前から順に並べる。全部を探すので、g は必ず付く。\n * flags は i・m・s・u だけを受け取る。返すのは、当たった所（位置・文字・かっこの中身）と、上限で切ったかどうか。\n */\nexport function runRegex(pattern, flags, text, limit = REGEX_MAX_SHOWN) {\n  if (typeof pattern !== 'string' || !pattern) throw new Error('empty');\n  const letters = [...new Set(String(flags ?? '').replace(/[\\s,g]/gu, ''))];\n  if (letters.some((letter) => !REGEX_FLAGS.includes(letter))) throw new Error('flags');\n  if (typeof text !== 'string' || text.length > REGEX_MAX_TEXT) throw new Error('long');\n  let regex;\n  try {\n    regex = new RegExp(pattern, `g${letters.join('')}`);\n  } catch (error) {\n    throw new Error(`pattern:${error instanceof Error ? error.message : ''}`);\n  }\n  const matches = [];\n  let truncated = false;\n  for (const match of text.matchAll(regex)) {\n    if (matches.length >= limit) {\n      truncated = true;\n      break;\n    }\n    matches.push({\n      index: match.index, end: match.index + match[0].length, text: match[0],\n      groups: match.slice(1).map((group) => group ?? null),\n      named: match.groups ? Object.fromEntries(Object.entries(match.groups).map(([name, value]) => [name, value ?? null])) : {},\n    });\n  }\n  return { flags: `g${letters.join('')}`, matches, truncated };\n}\n",
      "engine.js": "import { h } from './dom.js';\nimport { REGEX_MAX_SHOWN, runRegex } from './core.js';\n\nexport const TEXT = {\n  ja: {\n    pattern: '正規表現（前後の / は書かない）', flags: '旗（i・m・s・u。空でもよい）', flagsShort: '旗（i m s u）', input: '試す文字', test: '当たる所を探す',\n    count: '当たった数', none: '当たる所はありません。', more: `多いので、前から ${REGEX_MAX_SHOWN} 個だけ出しています。`,\n    at: (from, to) => `${from}〜${to} 文字目`, group: (n) => `かっこ ${n}`, unset: '（当たっていない）', emptyMatch: '（長さ 0）',\n    empty: '正規表現がありません。', badFlags: '旗は i・m・s・u だけ使えます（g は、いつも付きます）。', long: '文字が長すぎます（20 万文字まで）。', bad: 'この正規表現は読めません: ',\n  },\n  en: {\n    pattern: 'Regular expression (without the slashes)', flags: 'Flags (i, m, s, u; may be empty)', flagsShort: 'Flags (i m s u)', input: 'Text to test', test: 'Find matches',\n    count: 'Matches', none: 'There are no matches.', more: `Showing only the first ${REGEX_MAX_SHOWN}.`,\n    at: (from, to) => `chars ${from}–${to}`, group: (n) => `Group ${n}`, unset: '(not matched)', emptyMatch: '(empty)',\n    empty: 'There is no regular expression.', badFlags: 'Only the flags i, m, s and u can be used (g is always on).', long: 'The text is too long (200,000 characters at most).', bad: 'This regular expression cannot be read: ',\n  },\n};\n\nexport function mount(root, ctx) {\n  const pattern = h('input', { type: 'text', id: 'pattern', spellcheck: 'false', autocomplete: 'off', 'aria-label': ctx.t('pattern'), placeholder: ctx.t('pattern') });\n  const flags = h('input', { type: 'text', id: 'flags', spellcheck: 'false', autocomplete: 'off', maxlength: '8', 'aria-label': ctx.t('flags'), placeholder: ctx.t('flagsShort') });\n  const input = h('textarea', { rows: 5, id: 'in', spellcheck: 'false', 'aria-label': ctx.t('input'), placeholder: ctx.t('input') });\n  const stats = h('dl', { class: 'stats', id: 'stats' });\n  const list = h('ul', { class: 'list', id: 'matches' });\n  const test = h('button', {\n    type: 'button', class: 'primary', 'data-action': 'test',\n    onclick: () => ctx.run(async () => {\n      let result;\n      try {\n        result = runRegex(pattern.value, flags.value, input.value);\n      } catch (error) {\n        const code = error instanceof Error ? error.message : '';\n        if (code === 'empty') throw new Error(ctx.t('empty'));\n        if (code === 'flags') throw new Error(ctx.t('badFlags'));\n        if (code === 'long') throw new Error(ctx.t('long'));\n        throw new Error(ctx.t('bad') + code.replace(/^pattern:/u, ''));\n      }\n      const at = ctx.t('at');\n      const group = ctx.t('group');\n      stats.replaceChildren(h('dt', {}, ctx.t('count')), h('dd', { 'data-stat': 'count' }, `${result.matches.length}${result.truncated ? '+' : ''}`));\n      list.replaceChildren(...result.matches.map((match, index) => h('li', { 'data-match': index },\n        h('div', {}, h('span', { class: 'muted' }, `${at(match.index + 1, match.end)}: `), h('strong', { 'data-text': '' }, match.text || ctx.t('emptyMatch'))),\n        match.groups.map((value, n) => h('div', { class: 'muted indent-2', 'data-group': n + 1 }, `${group(n + 1)}: ${value ?? ctx.t('unset')}`)),\n        Object.entries(match.named).map(([name, value]) => h('div', { class: 'muted indent-2', 'data-named': name }, `${name}: ${value ?? ctx.t('unset')}`)),\n      )));\n      ctx.say(result.matches.length ? (result.truncated ? ctx.t('more') : '') : ctx.t('none'));\n    }),\n  }, ctx.t('test'));\n  root.append(h('div', { class: 'row' }, pattern), h('div', { class: 'row' }, flags, test), input, stats, list);\n}\n"
    },
    "meta": {
      "id": "dev-regex",
      "permissions": [],
      "web": true,
      "files": [
        "core.js",
        "engine.js"
      ],
      "permissionReasons": {
        "ja": {},
        "en": {}
      }
    }
  },
  "dev-timestamp": {
    "engine": {
      "core.js": "/** Unix 時刻と日時を変え合う（決まった式）。 */\nconst MAX_MS = 8.64e15;\n\n/**\n * 入れた文字を、時刻（ミリ秒）として読む。\n * 数字だけの時は Unix 時刻。絶対値が 1e11 以上ならミリ秒、それより小さければ秒として読む（秒の 1e11 は西暦 5138 年）。\n * それ以外は、日時の文字（例: 2026-12-04T03:29:00+09:00）として読む。\n */\nexport function readTime(input) {\n  const text = String(input ?? '').trim();\n  if (!text) throw new Error('empty');\n  let ms;\n  let from;\n  if (/^[+-]?\\d+(?:\\.\\d+)?$/u.test(text)) {\n    const value = Number(text);\n    from = Math.abs(value) >= 1e11 ? 'milliseconds' : 'seconds';\n    ms = Math.round(from === 'milliseconds' ? value : value * 1000);\n  } else {\n    from = 'date';\n    ms = Date.parse(text);\n  }\n  if (!Number.isFinite(ms) || Math.abs(ms) > MAX_MS) throw new Error('unreadable');\n  return { ms, from };\n}\n\n/** 時刻（ミリ秒）を、秒・ミリ秒・UTC の日時・その場所の日時で出す。timeZone を省くと、端末の場所。 */\nexport function describeTime(ms, locale = 'ja', timeZone = undefined) {\n  if (!Number.isFinite(ms) || Math.abs(ms) > MAX_MS) throw new Error('unreadable');\n  const date = new Date(ms);\n  const format = new Intl.DateTimeFormat(locale, { dateStyle: 'full', timeStyle: 'long', ...(timeZone ? { timeZone } : {}) });\n  return { seconds: Math.floor(ms / 1000), milliseconds: ms, iso: date.toISOString(), local: format.format(date), zone: format.resolvedOptions().timeZone };\n}\n",
      "engine.js": "import { h } from './dom.js';\nimport { describeTime, readTime } from './core.js';\n\nexport const TEXT = {\n  ja: {\n    input: 'Unix 時刻か日時（例: 1700000000 / 2026-12-04T03:29:00+09:00）', convert: '変える', now: '今の時刻',\n    seconds: '秒', milliseconds: 'ミリ秒', iso: 'UTC', local: 'この端末', zone: '時間帯',\n    readAs: '読み方', fromSeconds: '秒の数字', fromMilliseconds: 'ミリ秒の数字', fromDate: '日時の文字',\n    empty: '文字がありません。', unreadable: '時刻として読めません。数字か、2026-12-04T03:29:00+09:00 のような形で入れてください。', copy: '秒の数字を写す',\n  },\n  en: {\n    input: 'Unix timestamp or date (e.g. 1700000000 / 2026-12-04T03:29:00+09:00)', convert: 'Convert', now: 'Now',\n    seconds: 'Seconds', milliseconds: 'Milliseconds', iso: 'UTC', local: 'Local', zone: 'Time zone',\n    readAs: 'Read as', fromSeconds: 'Seconds', fromMilliseconds: 'Milliseconds', fromDate: 'A date',\n    empty: 'There is no text.', unreadable: 'This cannot be read as a time. Enter a number or a date such as 2026-12-04T03:29:00+09:00.', copy: 'Copy the seconds',\n  },\n};\n\nconst ORDER = ['seconds', 'milliseconds', 'iso', 'local', 'zone'];\nconst FROM = { seconds: 'fromSeconds', milliseconds: 'fromMilliseconds', date: 'fromDate' };\n\nexport function mount(root, ctx) {\n  const input = h('input', { type: 'text', id: 'in', spellcheck: 'false', autocomplete: 'off', 'aria-label': ctx.t('input'), placeholder: ctx.t('input') });\n  const out = h('dl', { class: 'stats', id: 'stats' });\n  let seconds = '';\n  const show = (ms, from) => {\n    const result = describeTime(ms, ctx.lang);\n    seconds = String(result.seconds);\n    out.replaceChildren(\n      ...ORDER.flatMap((key) => [h('dt', {}, ctx.t(key)), h('dd', { 'data-stat': key }, String(result[key]))]),\n      h('dt', {}, ctx.t('readAs')), h('dd', { 'data-stat': 'from', 'data-value': from }, ctx.t(FROM[from])),\n    );\n  };\n  const convert = h('button', {\n    type: 'button', class: 'primary', 'data-action': 'convert',\n    onclick: () => ctx.run(async () => {\n      let read;\n      try {\n        read = readTime(input.value);\n      } catch (error) {\n        throw new Error(ctx.t(error instanceof Error && error.message === 'empty' ? 'empty' : 'unreadable'));\n      }\n      show(read.ms, read.from);\n    }),\n  }, ctx.t('convert'));\n  const now = h('button', {\n    type: 'button', 'data-action': 'now',\n    onclick: () => ctx.run(async () => {\n      const ms = Date.now();\n      input.value = String(Math.floor(ms / 1000));\n      show(ms, 'seconds');\n    }),\n  }, ctx.t('now'));\n  const copy = h('button', { type: 'button', 'data-action': 'copy', onclick: () => ctx.act(async () => { if (seconds) await ctx.copy(seconds); }) }, ctx.t('copy'));\n  root.append(h('div', { class: 'row' }, input), h('div', { class: 'row' }, convert, now, copy), out);\n}\n"
    },
    "meta": {
      "id": "dev-timestamp",
      "permissions": [],
      "web": true,
      "files": [
        "core.js",
        "engine.js"
      ],
      "permissionReasons": {
        "ja": {},
        "en": {}
      }
    }
  },
  "dev-uuid": {
    "engine": {
      "core.js": "/** UUID（版 4）を、端末の中の乱数で作る（決まった式）。 */\nexport const UUID_MAX = 1000;\nexport const UUID_FORMATS = ['lower', 'upper', 'lower-plain', 'upper-plain'];\nconst HEX = Array.from({ length: 256 }, (_, value) => value.toString(16).padStart(2, '0'));\n\n/** 16 バイトの乱数から、UUID（版 4）の文字を作る。版（4）と種類（10xx）の印は、ここで入れる。 */\nexport function uuidFromBytes(bytes) {\n  if (!(bytes instanceof Uint8Array) || bytes.length !== 16) throw new Error('bytes');\n  const copy = Uint8Array.from(bytes);\n  copy[6] = (copy[6] & 0x0f) | 0x40;\n  copy[8] = (copy[8] & 0x3f) | 0x80;\n  const hex = Array.from(copy, (value) => HEX[value]).join('');\n  return `${hex.slice(0, 8)}-${hex.slice(8, 12)}-${hex.slice(12, 16)}-${hex.slice(16, 20)}-${hex.slice(20)}`;\n}\n\n/** UUID を count 個作る。format は、小文字か大文字か、ハイフンを入れるか。random は、渡した入れ物を乱数で埋めて返す関数。 */\nexport function makeUuids(count, format = 'lower', random = (bytes) => globalThis.crypto.getRandomValues(bytes)) {\n  const total = Number(count);\n  if (!Number.isSafeInteger(total) || total < 1 || total > UUID_MAX) throw new Error('count');\n  if (!UUID_FORMATS.includes(format)) throw new Error('format');\n  return Array.from({ length: total }, () => {\n    let id = uuidFromBytes(random(new Uint8Array(16)));\n    if (format.endsWith('-plain')) id = id.replace(/-/gu, '');\n    return format.startsWith('upper') ? id.toUpperCase() : id;\n  });\n}\n",
      "engine.js": "import { h } from './dom.js';\nimport { UUID_FORMATS, UUID_MAX, makeUuids } from './core.js';\n\nexport const TEXT = {\n  ja: {\n    count: `作る数（1〜${UUID_MAX}）`, format: '形', make: 'UUID を作る', output: '作った UUID', copy: '全部を写す',\n    lower: '小文字・ハイフンあり', upper: '大文字・ハイフンあり', 'lower-plain': '小文字・ハイフンなし', 'upper-plain': '大文字・ハイフンなし',\n    badCount: `作る数は、1 から ${UUID_MAX} までの整数で入れてください。`,\n  },\n  en: {\n    count: `How many (1–${UUID_MAX})`, format: 'Format', make: 'Generate UUIDs', output: 'Generated UUIDs', copy: 'Copy all',\n    lower: 'Lower case, with hyphens', upper: 'Upper case, with hyphens', 'lower-plain': 'Lower case, no hyphens', 'upper-plain': 'Upper case, no hyphens',\n    badCount: `Enter a whole number from 1 to ${UUID_MAX}.`,\n  },\n};\n\nexport function mount(root, ctx) {\n  const count = h('input', { type: 'number', id: 'count', min: '1', max: String(UUID_MAX), step: '1', value: '5', inputmode: 'numeric', 'aria-label': ctx.t('count'), placeholder: ctx.t('count') });\n  const format = h('select', { id: 'format', 'aria-label': ctx.t('format') }, UUID_FORMATS.map((id) => h('option', { value: id }, ctx.t(id))));\n  const output = h('textarea', { rows: 8, id: 'out', readonly: true, spellcheck: 'false', 'aria-label': ctx.t('output'), placeholder: ctx.t('output') });\n  const make = h('button', {\n    type: 'button', class: 'primary', 'data-action': 'make',\n    onclick: () => ctx.run(async () => {\n      let ids;\n      try {\n        ids = makeUuids(count.value, format.value);\n      } catch {\n        throw new Error(ctx.t('badCount'));\n      }\n      output.value = ids.join('\\n');\n    }),\n  }, ctx.t('make'));\n  const copy = h('button', { type: 'button', 'data-action': 'copy', onclick: () => ctx.act(async () => { if (output.value) await ctx.copy(output.value); }) }, ctx.t('copy'));\n  root.append(h('div', { class: 'row' }, count), h('div', { class: 'row' }, format), h('div', { class: 'row' }, make, copy), output);\n}\n"
    },
    "meta": {
      "id": "dev-uuid",
      "permissions": [],
      "web": true,
      "files": [
        "core.js",
        "engine.js"
      ],
      "permissionReasons": {
        "ja": {},
        "en": {}
      }
    }
  },
  "page-outline": {
    "engine": {
      "core.js": "/**\n * ページの題・説明・見出しの並びを読む。\n * readPage はページの中で動かす関数（外の変数を使えない）。outlineNotes と outlineMarkdown は、読んだ結果を決まった式で文字にする。\n * ここで出すのは「入っているか・いくつあるか・順番が飛んでいないか」だけ。検索の順位が上がるかどうかは言わない。\n */\nexport function readPage() {\n  const clean = (text) => String(text ?? '').replace(/\\s+/gu, ' ').trim();\n  const meta = (selector) => clean(document.querySelector(selector)?.getAttribute('content'));\n  const images = [...document.images];\n  return {\n    url: location.href,\n    title: clean(document.title),\n    description: meta('meta[name=\"description\" i]'),\n    canonical: clean(document.querySelector('link[rel=\"canonical\" i]')?.getAttribute('href')),\n    robots: meta('meta[name=\"robots\" i]'),\n    lang: clean(document.documentElement.getAttribute('lang')),\n    ogTitle: meta('meta[property=\"og:title\"]'),\n    ogImage: meta('meta[property=\"og:image\"]'),\n    headings: [...document.querySelectorAll('h1,h2,h3,h4,h5,h6')].slice(0, 300).map((el) => ({ level: Number(el.tagName[1]), text: clean(el.innerText ?? el.textContent).slice(0, 120) })),\n    images: images.length,\n    imagesWithoutAlt: images.filter((img) => !img.hasAttribute('alt')).length,\n    links: document.links.length,\n  };\n}\n\n/** 気づいた点（決まった決まりだけ）。返すのは決まりの名前で、画面の言葉は呼ぶ側が持つ。 */\nexport function outlineNotes(page) {\n  const notes = [];\n  if (!page.title) notes.push('noTitle');\n  if (!page.description) notes.push('noDescription');\n  const h1 = page.headings.filter((heading) => heading.level === 1).length;\n  if (h1 === 0) notes.push('noH1');\n  if (h1 > 1) notes.push('manyH1');\n  let previous = 0;\n  for (const heading of page.headings) {\n    if (previous && heading.level > previous + 1) {\n      notes.push('skippedLevel');\n      break;\n    }\n    previous = heading.level;\n  }\n  if (page.imagesWithoutAlt > 0) notes.push('imagesWithoutAlt');\n  if (!page.lang) notes.push('noLang');\n  if (/noindex/iu.test(page.robots)) notes.push('noindex');\n  return notes;\n}\n\nexport function outlineMarkdown(page) {\n  const head = [\n    `# ${page.title || '(no title)'}`,\n    '',\n    `- URL: ${page.url}`,\n    `- title: ${Array.from(page.title).length}`,\n    `- description: ${Array.from(page.description).length}${page.description ? ` — ${page.description}` : ''}`,\n    `- canonical: ${page.canonical || '-'}`,\n    `- robots: ${page.robots || '-'}`,\n    `- lang: ${page.lang || '-'}`,\n    `- og:title: ${page.ogTitle || '-'}`,\n    `- og:image: ${page.ogImage || '-'}`,\n    `- images: ${page.images} (no alt: ${page.imagesWithoutAlt})`,\n    `- links: ${page.links}`,\n    '',\n  ];\n  return [...head, ...page.headings.map((heading) => `${'  '.repeat(heading.level - 1)}- h${heading.level}: ${heading.text}`)].join('\\n');\n}\n",
      "engine.js": "import { h } from './dom.js';\nimport { outlineMarkdown, outlineNotes, readPage } from './core.js';\n\nexport const TEXT = {\n  ja: {\n    read: 'このページを調べる', copy: 'Markdown で写す', title: '題の文字数', description: '説明の文字数', headings: '見出しの数', images: '画像（alt なし）', links: 'リンクの数',\n    noTitle: '題（title）がありません。', noDescription: '説明（meta description）がありません。', noH1: 'h1 がありません。', manyH1: 'h1 が 2 つ以上あります。',\n    skippedLevel: '見出しの段が飛んでいます（例: h2 の次が h4）。', imagesWithoutAlt: 'alt の無い画像があります。', noLang: 'ページの言語（lang）がありません。', noindex: 'robots に noindex があります。',\n  },\n  en: {\n    read: 'Check this page', copy: 'Copy as Markdown', title: 'Title length', description: 'Description length', headings: 'Headings', images: 'Images (no alt)', links: 'Links',\n    noTitle: 'There is no title.', noDescription: 'There is no meta description.', noH1: 'There is no h1.', manyH1: 'There are two or more h1 headings.',\n    skippedLevel: 'A heading level is skipped (for example h2 then h4).', imagesWithoutAlt: 'Some images have no alt.', noLang: 'The page has no lang attribute.', noindex: 'robots contains noindex.',\n  },\n};\n\nexport function mount(root, ctx) {\n  const stats = h('dl', { class: 'stats', id: 'stats' });\n  const notes = h('ul', { class: 'list warn', id: 'notes' });\n  const outline = h('ul', { class: 'list', id: 'outline' });\n  let last = null;\n  const read = h('button', {\n    type: 'button', class: 'primary', 'data-action': 'read',\n    onclick: () => ctx.run(async () => {\n      const page = await ctx.inPage(readPage);\n      last = page;\n      const rows = [['title', Array.from(page.title).length], ['description', Array.from(page.description).length], ['headings', page.headings.length], ['images', `${page.images}（${page.imagesWithoutAlt}）`], ['links', page.links]];\n      stats.replaceChildren(...rows.flatMap(([key, value]) => [h('dt', {}, ctx.t(key)), h('dd', { 'data-stat': key }, String(value))]));\n      notes.replaceChildren(...outlineNotes(page).map((note) => h('li', { 'data-note': note }, ctx.t(note))));\n      outline.replaceChildren(...page.headings.map((heading) => h('li', { class: `indent-${heading.level}` }, `h${heading.level} ${heading.text}`)));\n    }),\n  }, ctx.t('read'));\n  const copy = h('button', { type: 'button', 'data-action': 'copy', onclick: () => ctx.act(async () => { if (last) await ctx.copy(outlineMarkdown(last)); }) }, ctx.t('copy'));\n  root.append(h('div', { class: 'row' }, read, copy), stats, notes, outline);\n}\n"
    },
    "meta": {
      "id": "page-outline",
      "permissions": [
        "activeTab",
        "scripting"
      ],
      "web": false,
      "files": [
        "core.js",
        "engine.js"
      ],
      "permissionReasons": {
        "ja": {
          "activeTab": "アイコンを押した時だけ、開いているページの題・説明・見出しを読むため。",
          "scripting": "題・説明・見出しを読む短い処理を、そのページで動かすため。"
        },
        "en": {
          "activeTab": "To read the title, description and headings of the open page, only when you click the icon.",
          "scripting": "To run a short function on that page that reads them."
        }
      }
    }
  },
  "table-csv": {
    "engine": {
      "core.js": "/** 表（行の配列）を CSV にする（RFC 4180 の書き方。区切り・引用符・改行を含む値は引用符で囲む）。 */\nconst cell = (value) => {\n  const text = String(value ?? '');\n  return /[\",\\r\\n]/u.test(text) ? `\"${text.replace(/\"/gu, '\"\"')}\"` : text;\n};\n\nconst BOM = String.fromCharCode(0xFEFF);\n\nexport function toCsv(rows, options = {}) {\n  const body = rows.map((row) => row.map(cell).join(',')).join('\\r\\n');\n  // Excel が日本語を正しく読むように、保存する時は先頭に BOM を付ける。\n  return (options.bom ? BOM : '') + body + (rows.length ? '\\r\\n' : '');\n}\n\n/**\n * ページの中で動かす関数（外の変数を使えない）。表を、行と列の文字の配列にして返す。\n * 行と列をまたぐセル（rowspan・colspan）は、またぐ分だけ同じ文字を入れる。大きすぎる表は途中で止める。\n */\nexport function readTables() {\n  const MAX_TABLES = 30, MAX_ROWS = 5000, MAX_COLS = 200;\n  const clean = (text) => text.replace(/\\s+/gu, ' ').trim();\n  const out = [];\n  for (const table of document.querySelectorAll('table')) {\n    if (out.length >= MAX_TABLES) break;\n    if (table.querySelector('table')) continue;\n    const grid = [];\n    const rows = [...table.rows].slice(0, MAX_ROWS);\n    rows.forEach((row, r) => {\n      grid[r] ??= [];\n      let c = 0;\n      for (const td of row.cells) {\n        while (grid[r][c] !== undefined) c++;\n        const text = clean(td.innerText ?? td.textContent ?? '');\n        const rowspan = Math.min(Math.max(1, td.rowSpan || 1), rows.length - r);\n        const colspan = Math.min(Math.max(1, td.colSpan || 1), MAX_COLS);\n        for (let dr = 0; dr < rowspan; dr++) {\n          grid[r + dr] ??= [];\n          for (let dc = 0; dc < colspan && c + dc < MAX_COLS; dc++) grid[r + dr][c + dc] = text;\n        }\n        c += colspan;\n      }\n    });\n    const width = grid.reduce((max, row) => Math.max(max, row.length), 0);\n    if (!grid.length || !width) continue;\n    out.push({\n      caption: clean(table.caption?.innerText ?? ''),\n      rows: grid.map((row) => Array.from({ length: width }, (_, i) => row[i] ?? '')),\n    });\n  }\n  return out;\n}\n",
      "engine.js": "import { h } from './dom.js';\nimport { readTables, toCsv } from './core.js';\n\nexport const TEXT = {\n  ja: {\n    find: 'このページの表を探す', none: 'このページに表はありません。', table: (n, r, c) => `表 ${n}（${r} 行 × ${c} 列）`,\n    copy: 'CSV を写す', save: 'CSV を保存', found: (n) => `${n} 個の表が見つかりました。`,\n  },\n  en: {\n    find: 'Find tables on this page', none: 'There are no tables on this page.', table: (n, r, c) => `Table ${n} (${r} rows × ${c} columns)`,\n    copy: 'Copy CSV', save: 'Save CSV', found: (n) => `Found ${n} table(s).`,\n  },\n};\n\nexport function mount(root, ctx) {\n  const list = h('ul', { class: 'list', id: 'tables' });\n  const find = h('button', {\n    type: 'button', class: 'primary', 'data-action': 'find',\n    onclick: () => ctx.act(async () => {\n      const tables = await ctx.inPage(readTables);\n      if (!tables?.length) {\n        list.replaceChildren();\n        throw new Error(ctx.t('none'));\n      }\n      list.replaceChildren(...tables.map((table, index) => h('li', { 'data-table': index },\n        h('p', {}, ctx.t('table')(index + 1, table.rows.length, table.rows[0].length), table.caption ? ` ${table.caption}` : ''),\n        h('div', { class: 'row' },\n          h('button', { type: 'button', 'data-action': 'copy', onclick: () => ctx.run(async () => { await ctx.copy(toCsv(table.rows)); }) }, ctx.t('copy')),\n          h('button', { type: 'button', 'data-action': 'save', onclick: () => ctx.run(async () => { ctx.download(`table-${index + 1}.csv`, toCsv(table.rows, { bom: true }), 'text/csv'); }) }, ctx.t('save')),\n        ))));\n      ctx.say(ctx.t('found')(tables.length));\n    }),\n  }, ctx.t('find'));\n  root.append(h('div', { class: 'row' }, find), list);\n}\n"
    },
    "meta": {
      "id": "table-csv",
      "permissions": [
        "activeTab",
        "scripting"
      ],
      "web": false,
      "files": [
        "core.js",
        "engine.js"
      ],
      "permissionReasons": {
        "ja": {
          "activeTab": "アイコンを押した時だけ、開いているページの表を読むため。",
          "scripting": "表を読む短い処理を、そのページで動かすため。"
        },
        "en": {
          "activeTab": "To read the tables on the open page, only when you click the icon.",
          "scripting": "To run a short function on that page that reads its tables."
        }
      }
    }
  },
  "text-count": {
    "engine": {
      "core.js": "/** 文字の数え方（決まった式）。見た目の 1 文字（絵文字や結合文字も 1 つ）で数える。 */\nconst segmenter = typeof Intl !== 'undefined' && Intl.Segmenter ? new Intl.Segmenter('ja', { granularity: 'grapheme' }) : null;\n\nexport const graphemes = (text) => (segmenter ? [...segmenter.segment(text)].map((part) => part.segment) : Array.from(text));\n\nexport function countText(text) {\n  const all = graphemes(text);\n  const noSpace = all.filter((char) => !/^\\s+$/u.test(char));\n  return {\n    chars: all.length,\n    charsNoSpace: noSpace.length,\n    lines: text.length ? text.split(/\\r\\n|\\r|\\n/u).length : 0,\n    words: (text.match(/[A-Za-z0-9À-ɏ]+(?:['’-][A-Za-z0-9À-ɏ]+)*/gu) ?? []).length,\n    bytes: new TextEncoder().encode(text).length,\n    sheets: Math.ceil(noSpace.length / 400),\n  };\n}\n",
      "engine.js": "import { h } from './dom.js';\nimport { countText } from './core.js';\n\nexport const TEXT = {\n  ja: {\n    selection: '選んだ文字を数える',\n    count: '下の文字を数える',\n    paste: 'ここに文字を貼っても数えられます',\n    chars: '文字数（空白と改行を含む）',\n    charsNoSpace: '文字数（空白と改行を除く）',\n    lines: '行数',\n    words: '英単語の数',\n    bytes: 'バイト数（UTF-8）',\n    sheets: '原稿用紙（400 字）の目安',\n    noSelection: 'ページの文字を選んでから押してください。',\n    empty: '文字がありません。',\n  },\n  en: {\n    selection: 'Count the selected text',\n    count: 'Count the text below',\n    paste: 'You can also paste text here',\n    chars: 'Characters (with spaces)',\n    charsNoSpace: 'Characters (no spaces)',\n    lines: 'Lines',\n    words: 'Words',\n    bytes: 'Bytes (UTF-8)',\n    sheets: 'Manuscript pages (400 chars)',\n    noSelection: 'Select text on the page first.',\n    empty: 'There is no text.',\n  },\n};\n\nconst ORDER = ['chars', 'charsNoSpace', 'lines', 'words', 'bytes', 'sheets'];\n\nexport function mount(root, ctx) {\n  const input = h('textarea', { rows: 5, id: 'text', 'aria-label': ctx.t('paste'), placeholder: ctx.t('paste') });\n  const out = h('dl', { class: 'stats', id: 'stats' });\n  const show = (text) => {\n    const result = countText(text);\n    out.replaceChildren(...ORDER.flatMap((key) => [h('dt', {}, ctx.t(key)), h('dd', { 'data-stat': key }, String(result[key]))]));\n  };\n  const buttons = [];\n  if (!ctx.web) {\n    buttons.push(h('button', {\n      type: 'button', class: 'primary', 'data-action': 'selection',\n      onclick: () => ctx.run(async () => {\n        const text = await ctx.inPage(() => String(getSelection()));\n        if (!text) throw new Error(ctx.t('noSelection'));\n        input.value = text;\n        show(text);\n      }),\n    }, ctx.t('selection')));\n  }\n  buttons.push(h('button', {\n    type: 'button', class: ctx.web ? 'primary' : '', 'data-action': 'count',\n    onclick: () => ctx.run(async () => {\n      if (!input.value) throw new Error(ctx.t('empty'));\n      show(input.value);\n    }),\n  }, ctx.t('count')));\n  root.append(h('div', { class: 'row' }, buttons), input, out);\n}\n"
    },
    "meta": {
      "id": "text-count",
      "permissions": [
        "activeTab",
        "scripting"
      ],
      "web": true,
      "files": [
        "core.js",
        "engine.js"
      ],
      "permissionReasons": {
        "ja": {
          "activeTab": "アイコンを押した時だけ、開いているページで選んだ文字を読むため。",
          "scripting": "選んだ文字を読む短い処理を、そのページで動かすため。"
        },
        "en": {
          "activeTab": "To read the text you selected on the open page, only when you click the icon.",
          "scripting": "To run a short function on that page that reads the selection."
        }
      }
    }
  },
  "text-tools": {
    "engine": {
      "core.js": "/**\n * 文字の変換（決まった式だけ。文字は端末の外へ出ない）。\n * id は入口のページの名前にも使う。ja / en は画面の呼び名、keyword は検索で使われる言い方。\n */\nconst utf8ToBase64 = (text) => {\n  let binary = '';\n  for (const byte of new TextEncoder().encode(text)) binary += String.fromCharCode(byte);\n  return btoa(binary);\n};\nconst base64ToUtf8 = (text) => {\n  const binary = atob(text.replace(/\\s+/gu, ''));\n  return new TextDecoder('utf-8', { fatal: true }).decode(Uint8Array.from(binary, (char) => char.charCodeAt(0)));\n};\nconst lines = (text) => text.split(/\\r\\n|\\r|\\n/u);\n/** 全角の空白（U+3000）。見分けにくいので、文字の番号で書く。 */\nconst WIDE_SPACE = String.fromCharCode(0x3000);\nconst WIDE_SPACE_ALL = new RegExp(WIDE_SPACE, 'gu');\nconst SPACES = new RegExp(`[ \\\\t${WIDE_SPACE}]+`, 'gu');\n\nexport const TRANSFORMS = {\n  'zenkaku-to-hankaku': {\n    ja: '全角の英数字と記号を半角にする', en: 'Full-width to half-width', keyword: '全角 半角 変換', sample: 'ＡＢＣ　１２３！',\n    run: (text) => text.replace(/[！-～]/gu, (char) => String.fromCharCode(char.charCodeAt(0) - 0xFEE0)).replace(WIDE_SPACE_ALL, ' '),\n  },\n  'hankaku-to-zenkaku': {\n    ja: '半角の英数字と記号を全角にする', en: 'Half-width to full-width', keyword: '半角 全角 変換', sample: 'ABC 123!',\n    run: (text) => text.replace(/[!-~]/gu, (char) => String.fromCharCode(char.charCodeAt(0) + 0xFEE0)).replace(/ /gu, WIDE_SPACE),\n  },\n  'hankaku-kana-to-zenkaku': {\n    ja: '半角カタカナを全角にする', en: 'Half-width katakana to full-width', keyword: '半角カナ 全角 変換', sample: 'ｶﾞｲﾄﾞ ﾌﾞｯｸ',\n    run: (text) => text.replace(/[｡-ﾟ]+/gu, (part) => part.normalize('NFKC')),\n  },\n  'remove-line-breaks': {\n    ja: '改行を消す', en: 'Remove line breaks', keyword: '改行 削除', sample: 'これは PDF から\\n写した文です。\\nline one\\nline two',\n    // 英数字どうしの間の改行は空白にし、それ以外（日本語の途中など）は詰める。\n    // 改行の続きは [\\r\\n]+ と書く。(?:\\r\\n|\\r|\\n)+ と書くと、\\r\\n の読み方が 2 通りになり、空の行が多い文で極端に遅くなる。\n    run: (text) => text.replace(/([A-Za-z0-9,.;:!?)])[\\r\\n]+(?=[A-Za-z0-9(])/gu, '$1 ').replace(/[\\r\\n]+/gu, ''),\n  },\n  'trim-spaces': {\n    ja: '余分な空白を消す', en: 'Remove extra spaces', keyword: '空白 削除', sample: '  東京都　　新宿区   1-2-3  ',\n    run: (text) => lines(text).map((line) => line.replace(SPACES, ' ').trim()).join('\\n'),\n  },\n  uppercase: { ja: '大文字にする', en: 'UPPERCASE', keyword: '大文字 変換', sample: 'hello world', run: (text) => text.toUpperCase() },\n  lowercase: { ja: '小文字にする', en: 'lowercase', keyword: '小文字 変換', sample: 'HELLO World', run: (text) => text.toLowerCase() },\n  'title-case': {\n    ja: '単語の先頭を大文字にする', en: 'Title Case', keyword: 'title case converter', sample: 'the quick brown fox',\n    run: (text) => text.toLowerCase().replace(/(^|[^A-Za-zÀ-ɏ'’])([a-zß-ÿ])/gu, (_, before, letter) => before + letter.toUpperCase()),\n  },\n  'dedupe-lines': {\n    ja: '重複した行を消す', en: 'Remove duplicate lines', keyword: '重複行 削除', sample: 'りんご\\nみかん\\nりんご',\n    run: (text) => [...new Set(lines(text))].join('\\n'),\n  },\n  'sort-lines': {\n    ja: '行を並べ替える', en: 'Sort lines', keyword: '行 並べ替え', sample: 'みかん\\nりんご\\nいちご',\n    run: (text) => lines(text).sort((a, b) => a.localeCompare(b, 'ja')).join('\\n'),\n  },\n  'url-encode': { ja: 'URL エンコード', en: 'URL encode', keyword: 'URL エンコード', sample: '東京 タワー', run: (text) => encodeURIComponent(text) },\n  'url-decode': { ja: 'URL デコード', en: 'URL decode', keyword: 'URL デコード', sample: '%E6%9D%B1%E4%BA%AC+%E3%82%BF%E3%83%AF%E3%83%BC', run: (text) => decodeURIComponent(text.replace(/\\+/gu, ' ')) },\n  'base64-encode': { ja: 'Base64 エンコード', en: 'Base64 encode', keyword: 'Base64 エンコード', sample: 'こんにちは', run: utf8ToBase64 },\n  'base64-decode': { ja: 'Base64 デコード', en: 'Base64 decode', keyword: 'Base64 デコード', sample: '44GT44KT44Gr44Gh44Gv', run: base64ToUtf8 },\n  'json-pretty': { ja: 'JSON を整形する', en: 'Format JSON', keyword: 'JSON 整形', sample: '{\"name\":\"Noah\",\"tools\":[1,2]}', run: (text) => JSON.stringify(JSON.parse(text), null, 2) },\n  'json-minify': { ja: 'JSON を 1 行にする', en: 'Minify JSON', keyword: 'JSON 圧縮', sample: '{\\n  \"name\": \"Noah\"\\n}', run: (text) => JSON.stringify(JSON.parse(text)) },\n};\n\nexport const TRANSFORM_IDS = Object.keys(TRANSFORMS);\n",
      "engine.js": "import { h } from './dom.js';\nimport { TRANSFORM_IDS, TRANSFORMS } from './core.js';\n\nexport const TEXT = {\n  ja: { kind: '変換の種類', input: '変換する文字', output: '変換した文字', convert: '変換する', copy: '結果を写す', empty: '文字がありません。', failed: 'この文字は変換できません（形を確かめてください）。' },\n  en: { kind: 'Conversion', input: 'Text to convert', output: 'Converted text', convert: 'Convert', copy: 'Copy the result', empty: 'There is no text.', failed: 'This text cannot be converted (check its format).' },\n};\n\nexport function mount(root, ctx) {\n  const preset = ctx.params.get('t');\n  const select = h('select', { id: 'kind', 'aria-label': ctx.t('kind') },\n    TRANSFORM_IDS.map((id) => h('option', { value: id, selected: id === preset }, TRANSFORMS[id][ctx.lang] ?? TRANSFORMS[id].en)));\n  const input = h('textarea', { rows: 5, id: 'in', 'aria-label': ctx.t('input'), placeholder: ctx.t('input') });\n  const output = h('textarea', { rows: 5, id: 'out', readonly: true, 'aria-label': ctx.t('output'), placeholder: ctx.t('output') });\n  const convert = h('button', {\n    type: 'button', class: 'primary', 'data-action': 'convert',\n    onclick: () => ctx.run(async () => {\n      if (!input.value) throw new Error(ctx.t('empty'));\n      try {\n        output.value = TRANSFORMS[select.value].run(input.value);\n      } catch {\n        throw new Error(ctx.t('failed'));\n      }\n    }),\n  }, ctx.t('convert'));\n  const copy = h('button', { type: 'button', 'data-action': 'copy', onclick: () => ctx.act(async () => { if (output.value) await ctx.copy(output.value); }) }, ctx.t('copy'));\n  root.append(h('div', { class: 'row' }, select), input, h('div', { class: 'row' }, convert, copy), output);\n}\n"
    },
    "meta": {
      "id": "text-tools",
      "permissions": [],
      "web": true,
      "files": [
        "core.js",
        "engine.js"
      ],
      "variantParam": "t",
      "permissionReasons": {
        "ja": {},
        "en": {}
      }
    },
    "variants": [
      {
        "id": "zenkaku-to-hankaku",
        "label": {
          "ja": "全角の英数字と記号を半角にする",
          "en": "Full-width to half-width"
        },
        "keyword": "全角 半角 変換",
        "sample": "ＡＢＣ　１２３！",
        "result": "ABC 123!"
      },
      {
        "id": "hankaku-to-zenkaku",
        "label": {
          "ja": "半角の英数字と記号を全角にする",
          "en": "Half-width to full-width"
        },
        "keyword": "半角 全角 変換",
        "sample": "ABC 123!",
        "result": "ＡＢＣ　１２３！"
      },
      {
        "id": "hankaku-kana-to-zenkaku",
        "label": {
          "ja": "半角カタカナを全角にする",
          "en": "Half-width katakana to full-width"
        },
        "keyword": "半角カナ 全角 変換",
        "sample": "ｶﾞｲﾄﾞ ﾌﾞｯｸ",
        "result": "ガイド ブック"
      },
      {
        "id": "remove-line-breaks",
        "label": {
          "ja": "改行を消す",
          "en": "Remove line breaks"
        },
        "keyword": "改行 削除",
        "sample": "これは PDF から\n写した文です。\nline one\nline two",
        "result": "これは PDF から写した文です。line one line two"
      },
      {
        "id": "trim-spaces",
        "label": {
          "ja": "余分な空白を消す",
          "en": "Remove extra spaces"
        },
        "keyword": "空白 削除",
        "sample": "  東京都　　新宿区   1-2-3  ",
        "result": "東京都 新宿区 1-2-3"
      },
      {
        "id": "uppercase",
        "label": {
          "ja": "大文字にする",
          "en": "UPPERCASE"
        },
        "keyword": "大文字 変換",
        "sample": "hello world",
        "result": "HELLO WORLD"
      },
      {
        "id": "lowercase",
        "label": {
          "ja": "小文字にする",
          "en": "lowercase"
        },
        "keyword": "小文字 変換",
        "sample": "HELLO World",
        "result": "hello world"
      },
      {
        "id": "title-case",
        "label": {
          "ja": "単語の先頭を大文字にする",
          "en": "Title Case"
        },
        "keyword": "title case converter",
        "sample": "the quick brown fox",
        "result": "The Quick Brown Fox"
      },
      {
        "id": "dedupe-lines",
        "label": {
          "ja": "重複した行を消す",
          "en": "Remove duplicate lines"
        },
        "keyword": "重複行 削除",
        "sample": "りんご\nみかん\nりんご",
        "result": "りんご\nみかん"
      },
      {
        "id": "sort-lines",
        "label": {
          "ja": "行を並べ替える",
          "en": "Sort lines"
        },
        "keyword": "行 並べ替え",
        "sample": "みかん\nりんご\nいちご",
        "result": "いちご\nみかん\nりんご"
      },
      {
        "id": "url-encode",
        "label": {
          "ja": "URL エンコード",
          "en": "URL encode"
        },
        "keyword": "URL エンコード",
        "sample": "東京 タワー",
        "result": "%E6%9D%B1%E4%BA%AC%20%E3%82%BF%E3%83%AF%E3%83%BC"
      },
      {
        "id": "url-decode",
        "label": {
          "ja": "URL デコード",
          "en": "URL decode"
        },
        "keyword": "URL デコード",
        "sample": "%E6%9D%B1%E4%BA%AC+%E3%82%BF%E3%83%AF%E3%83%BC",
        "result": "東京 タワー"
      },
      {
        "id": "base64-encode",
        "label": {
          "ja": "Base64 エンコード",
          "en": "Base64 encode"
        },
        "keyword": "Base64 エンコード",
        "sample": "こんにちは",
        "result": "44GT44KT44Gr44Gh44Gv"
      },
      {
        "id": "base64-decode",
        "label": {
          "ja": "Base64 デコード",
          "en": "Base64 decode"
        },
        "keyword": "Base64 デコード",
        "sample": "44GT44KT44Gr44Gh44Gv",
        "result": "こんにちは"
      },
      {
        "id": "json-pretty",
        "label": {
          "ja": "JSON を整形する",
          "en": "Format JSON"
        },
        "keyword": "JSON 整形",
        "sample": "{\"name\":\"Noah\",\"tools\":[1,2]}",
        "result": "{\n  \"name\": \"Noah\",\n  \"tools\": [\n    1,\n    2\n  ]\n}"
      },
      {
        "id": "json-minify",
        "label": {
          "ja": "JSON を 1 行にする",
          "en": "Minify JSON"
        },
        "keyword": "JSON 圧縮",
        "sample": "{\n  \"name\": \"Noah\"\n}",
        "result": "{\"name\":\"Noah\"}"
      }
    ]
  },
  "video-speed": {
    "engine": {
      "core.js": "/** 動画と音声の再生の速さ（決まった式）。保存や取り出しはしない。変えるのは、ページがもともと持つ再生の速さの設定だけ。 */\nexport const SPEEDS = [0.5, 0.75, 1, 1.25, 1.5, 1.75, 2, 2.5, 3];\nexport const SPEED_MIN = 0.1;\nexport const SPEED_MAX = 4;\n\nexport const clampSpeed = (rate) => Math.round(Math.min(SPEED_MAX, Math.max(SPEED_MIN, Number(rate) || 1)) * 100) / 100;\n\n/** ページの中で動かす関数（外の変数を使えない）。rate が null の時は、今の速さを読むだけ。 */\nexport function applySpeed(rate) {\n  const media = [...document.querySelectorAll('video, audio')];\n  if (rate !== null) for (const item of media) item.playbackRate = rate;\n  return { count: media.length, rate: media[0]?.playbackRate ?? null };\n}\n",
      "engine.js": "import { h } from './dom.js';\nimport { SPEEDS, applySpeed, clampSpeed } from './core.js';\n\nexport const TEXT = {\n  ja: { slower: '−0.1', faster: '+0.1', reset: '元の速さに戻す', none: 'このページに動画や音声はありません。', applied: (n, r) => `${n} 本を ${r} 倍にしました。`, now: '今の速さ' },\n  en: { slower: '−0.1', faster: '+0.1', reset: 'Back to normal speed', none: 'There is no video or audio on this page.', applied: (n, r) => `Set ${n} item(s) to ${r}×.`, now: 'Current speed' },\n};\n\nexport function mount(root, ctx) {\n  const now = h('dd', { 'data-stat': 'rate' }, '-');\n  let current = 1;\n  const set = async (rate) => {\n    const next = clampSpeed(rate);\n    const result = await ctx.inPage(applySpeed, [next]);\n    if (!result?.count) throw new Error(ctx.t('none'));\n    current = next;\n    now.textContent = `${next}×`;\n    ctx.say(ctx.t('applied')(result.count, next));\n  };\n  const presets = SPEEDS.filter((rate) => rate !== 1).map((rate) => h('button', { type: 'button', 'data-rate': rate, onclick: () => ctx.run(() => set(rate)) }, `${rate}×`));\n  const fine = [\n    h('button', { type: 'button', 'data-action': 'slower', onclick: () => ctx.run(() => set(current - 0.1)) }, ctx.t('slower')),\n    h('button', { type: 'button', 'data-action': 'faster', onclick: () => ctx.run(() => set(current + 0.1)) }, ctx.t('faster')),\n    // 元に戻す操作は、無料の回数に数えない。\n    h('button', { type: 'button', class: 'primary', 'data-action': 'reset', onclick: () => ctx.act(() => set(1)) }, ctx.t('reset')),\n  ];\n  root.append(h('dl', { class: 'stats' }, h('dt', {}, ctx.t('now')), now), h('div', { class: 'row' }, presets), h('div', { class: 'row' }, fine));\n  ctx.act(async () => {\n    const state = await ctx.inPage(applySpeed, [null]);\n    if (state?.rate) {\n      current = clampSpeed(state.rate);\n      now.textContent = `${current}×`;\n    }\n  });\n}\n"
    },
    "meta": {
      "id": "video-speed",
      "permissions": [
        "activeTab",
        "scripting"
      ],
      "web": false,
      "files": [
        "core.js",
        "engine.js"
      ],
      "permissionReasons": {
        "ja": {
          "activeTab": "アイコンを押した時だけ、開いているページの動画や音声の速さを変えるため。",
          "scripting": "速さを変える短い処理を、そのページで動かすため。"
        },
        "en": {
          "activeTab": "To change the speed of video and audio on the open page, only when you click the icon.",
          "scripting": "To run a short function on that page that changes the speed."
        }
      }
    }
  }
};
