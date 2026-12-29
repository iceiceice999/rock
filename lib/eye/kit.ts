/**
 * Eye（共通の管理者画面）の本体。見本（2026-12-13 の kit/admin-kit.js）を、本物の avoado.si の頁の上で動くように移した。
 * docs/services/noah-eye.md・作業票 291。
 *
 * - 描く物は全部、1 つの shadow root（#eye-host）の中。頁の CSS とまざらない。頁に足すのは lib/eye/page-css.ts の数行だけ。
 * - 変えた事は、操作の並び（lib/eye/ops.ts）として、この端末の localStorage にだけ残す。サーバーには何も送らない。
 * - 頁は React が描き直すので、当てる仕組み（EyeApplier）が、描き直し・次の頁のカードの読み込み・頁の移動のたびに当て直す。
 * - 管理者のまま、押すとバーが出る。「このページを開く」か、2 回押す・Alt を押しながら押すと、同じタブでリンク先へ進む（Eye のまま）。
 * - 訪問者にすると、頁は普通のサイトと同じに動く（Eye は押した物を横取りしない）。
 * - 打った文字は、いつも textContent・Text の data で入れる。HTML として入れない。
 */
import { makeKeyholeDoor, type KeyholeDoor } from './door.ts';
import { EYE_KIT_CSS } from './kit-css.ts';
import { EYE_PAGE_CSS } from './page-css.ts';
import { EYE_STRINGS } from './strings.ts';
import { EYE_AUDIENCE_TEXT, EYE_OPERATOR_STRIP_LINK, type EyeAudienceText, type EyeTourStep } from './audiences.ts';
import { EyeOpsStore, EYE_ALL_DETAILS, EYE_HIDDEN_ATTRIBUTE, eyeAgentUnknown, eyeCleanText, type EyeOp, type EyeOpInput, type EyeTarget, type EyeOpType } from './ops.ts';
import { EYE_ASK_PER_DAY, eyeAskAnswer, eyeAskBody, eyeAskFits, eyeAskId, eyeAskIsPlain, parseEyeRequest, type EyeAskChange, type EyeIntent } from './ask.ts';
import { eyePublishAll, eyePublishBatches } from './publish-batches.ts';
import { EYE_PAGES, EYE_PART_STRINGS, EYE_REPO, eyeAllParts, eyeFind, eyeCardCover, eyeIsDetail, eyeKeyLock, eyePageIn, eyePageName, eyePageOf, eyePagePart, eyePartLock, eyePartOf, eyeSpider, eyeTourTarget, type EyePart } from './noah-parts.ts';
import { createSpiderWatch, spiderMark } from './spider-watch.ts';
import { eyeDecidedFace, EYE_FACE_ATTRIBUTE, EYE_ICONS, eyeIconName, type EyeDecidedFace } from './icons.ts';
import { eyeAppliers } from './published.ts';
import { EYE_KEY_TYPES, eyePageShareable, eyePublishedFrom, type EyeConnectedAgents, type EyeKeyProblem, type EyeKeyView, type EyeLiveCount, type EyePublishedOp, type EyeRole, type EyeOperatorEntry, type EyeRowView } from './publish.ts';
import { eyeRemote } from './remote.ts';
import { EYE_DATA_CSS, drawEyeData } from './data-panel.ts';
import { EYE_ROOT_ATTRIBUTE, eyeHref, eyeNormalHref, isEyePath, type EyeAudience } from './flag.ts';
import { noahShortPageDestination } from '../../services/sky-web/noah-page-routes.mjs';

export type EyeKitOptions = {
  audience: EyeAudience;
  door: boolean;
  path: string;
  /** 同じタブで進む（門が /eye/… の住所にする）。 */
  navigate: (href: string) => void;
  /** 出る: 今の頁の普通の住所へ（このタブの見る人と扉の印も消す）。 */
  exit: () => void;
  /** 訪問者の「普通のサイトで開く」: 今の頁の普通の住所へ。 */
  openNormal?: () => void;
  /** 名前を変えたカードの表紙を、サイトの描く仕組みで描き直す（lib/eye/start.ts）。 */
  repaint?: (target: EyeTarget, name: string | null) => void;
  /** カードのアイコンの絵（lib/eye/icon-image.ts）。cardIcon は頁の Agent の姿（カード・詳細・家系図）に、iconImage は Eye の中の小さな絵に使う。 */
  cardIcon?: (face: EyeDecidedFace, place: Element) => string | null;
  iconImage?: (value: string | null, subject: { id: string; name: string; summary?: string; width?: number; height?: number }) => string | null;
  /** 段 2 の設定が開いている（頁に <meta name="noah-eye-publish">）。偽なら、通信は 1 回もしない（今までと同じ）。 */
  publish?: boolean;
  /** 招いた人の鍵（この端末に置いた物）。Eye の書き込みと立場を聞く時だけ送る。 */
  key?: string;
};
export type EyeKit = { navigated(path: string): void; stop(): void };

const I: Record<string, string> = {
  key: '<svg class="key" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><circle cx="7.5" cy="12" r="4.5"/><path d="M12 12h9.5M18 12v3.5M21.5 12v2.5"/></svg>',
  spark: '<svg viewBox="0 0 24 24" fill="currentColor"><path d="M11 2l1.9 5.6a3 3 0 0 0 1.9 1.9L20.4 11.4l-5.6 1.9a3 3 0 0 0-1.9 1.9L11 20.8l-1.9-5.6a3 3 0 0 0-1.9-1.9L1.6 11.4l5.6-1.9a3 3 0 0 0 1.9-1.9z"/><path d="M19 15.5l.8 2.2 2.2.8-2.2.8-.8 2.2-.8-2.2-2.2-.8 2.2-.8z"/></svg>',
  text: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round"><path d="M5 6h14M12 6v13M9 19h6"/></svg>',
  lines: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round"><path d="M4 7h16M4 12h16M4 17h10"/></svg>',
  hide: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M3 3l18 18M10.6 6.2A9.9 9.9 0 0 1 12 6c5.5 0 9 6 9 6a15.7 15.7 0 0 1-2.9 3.5M6.3 7.7A15.6 15.6 0 0 0 3 12s3.5 6 9 6a9.5 9.5 0 0 0 3.3-.6M9.9 9.9a3 3 0 0 0 4.2 4.2"/></svg>',
  front: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M5 4h14M12 20V9M7 13l5-5 5 5"/></svg>',
  end: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M5 20h14M12 4v11M7 11l5 5 5-5"/></svg>',
  sun: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round"><circle cx="12" cy="12" r="4"/><path d="M12 2v2M12 20v2M2 12h2M20 12h2M4.9 4.9l1.4 1.4M17.7 17.7l1.4 1.4M4.9 19.1l1.4-1.4M17.7 6.3l1.4-1.4"/></svg>',
  cols: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linejoin="round"><rect x="3" y="4" width="18" height="16" rx="2"/><path d="M9 4v16M15 4v16"/></svg>',
  press: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M9 11V5a2 2 0 0 1 4 0v6M13 10a2 2 0 0 1 4 0v1M17 11a2 2 0 0 1 4 0v4a6 6 0 0 1-6 6h-2a6 6 0 0 1-5-2.7L5 15a2 2 0 0 1 3-2.6L9 14"/></svg>',
  go: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M5 12h14M13 6l6 6-6 6"/></svg>',
  out: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M14 4h6v6M20 4l-9 9M18 14v5a1 1 0 0 1-1 1H5a1 1 0 0 1-1-1V7a1 1 0 0 1 1-1h5"/></svg>',
  x: '<svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round"><path d="M6 6l12 12M18 6L6 18"/></svg>',
  spider: '<svg viewBox="0 0 28 28"><path class="lg" d="M14 14 4 6M14 14 2 12M14 14 3 19M14 14 7 25" stroke="#f5f5f7" stroke-width="1.5" fill="none" stroke-linecap="round"/><path class="lg" d="M14 14 24 6M14 14 26 12M14 14 25 19M14 14 21 25" stroke="#f5f5f7" stroke-width="1.5" fill="none" stroke-linecap="round"/><circle cx="14" cy="15" r="6" fill="#f5f5f7"/><circle cx="14" cy="9.5" r="3.6" fill="#f5f5f7"/><circle cx="12.6" cy="9" r="1" fill="#000"/><circle cx="15.4" cy="9" r="1" fill="#000"/></svg>',
};

const SITE_NAME = 'Noah';
const CARD = 'li[data-agent-pin-id]';
/** 2 回押したと見なす間（ミリ秒）。 */
const DOUBLE_PRESS_MS = 450;

type Row = HTMLElement & { run?: () => void };
type Op = { label: string; icon: string; when: (p: EyePart) => boolean; run: (p: EyePart) => void; keep?: boolean };

export function startEyeKit(options: EyeKitOptions): EyeKit {
  const doc = document, R = doc.documentElement;
  const still = matchMedia('(prefers-reduced-motion: reduce)').matches;
  const base = EYE_AUDIENCE_TEXT[options.audience], dev = base.dev, pool = EYE_AUDIENCE_TEXT;
  let path = options.path, page = eyePageOf(path);
  const cleanups: Array<() => void> = [];
  const on = <K extends keyof WindowEventMap>(target: Window, type: K, fn: (event: WindowEventMap[K]) => void, opts?: AddEventListenerOptions) => {
    target.addEventListener(type, fn as EventListener, opts); cleanups.push(() => target.removeEventListener(type, fn as EventListener, opts));
  };
  const onDoc = <K extends keyof DocumentEventMap>(type: K, fn: (event: DocumentEventMap[K]) => void, opts?: AddEventListenerOptions) => {
    doc.addEventListener(type, fn as EventListener, opts); cleanups.push(() => doc.removeEventListener(type, fn as EventListener, opts));
  };

  /* ── the host: one shadow root for everything the kit draws, and the few page rules ── */
  const host = doc.createElement('div');
  host.id = 'eye-host';
  doc.body.appendChild(host);
  const root = host.attachShadow({ mode: 'open' });
  const pageStyle = doc.createElement('style');
  pageStyle.id = 'eye-page-css';
  pageStyle.textContent = EYE_PAGE_CSS;
  doc.head.appendChild(pageStyle);

  /* ── words: kit words, then the page's words, then the audience's words, all in the audience's language ── */
  let A: EyeAudienceText = base, S: Record<string, string> = {};
  const t = (k: string, v?: Record<string, string | number>) => {
    const s = S[k];
    if (s == null) return k;
    const values: Record<string, string | number> = { site: SITE_NAME, ...v };
    return s.replace(/\{(\w+)\}/g, (m, n: string) => values[n] != null ? String(values[n]) : m);
  };
  function applyAudience(a: EyeAudienceText) {
    A = a;
    S = { ...EYE_STRINGS.en, ...EYE_PART_STRINGS.en, ...EYE_STRINGS[a.lang], ...EYE_PART_STRINGS[a.lang], note: a.note, copied: a.copied, stripTitle: a.strip.title, stripChip: a.strip.chip };
    if (a.strip.hint) S.hint = a.strip.hint;
    host.setAttribute('lang', a.lang);
  }
  applyAudience(base);

  /* ── 段 2: この人の立場（運営者・鍵を持つ人・どちらでもない）。設定が閉じている時は、いつも none で、通信しない ── */
  let role: EyeRole = 'none', keyProblem: EyeKeyProblem | undefined, ownerName: string | null = null;
  let rows: EyeRowView[] = [], keyList: EyeKeyView[] = [], published: EyePublishedOp[] = [], live: EyeLiveCount | null = null;
  let operatorPages: EyeOperatorEntry[] = [];
  const remote = eyeRemote(options.key ?? '');
  /** この人の変更がどこまで届くかの文（本当の事だけ）。 */
  const reach = () => t(role === 'owner' ? 'reach.owner' : role === 'key-publish' ? 'reach.keyNow' : role === 'key-approval' ? 'reach.keyWait'
    : keyProblem && keyProblem !== 'missing' ? 'reach.badKey' : 'reach.none');
  const escapeHtml = (x: string) => x.replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[c] ?? c);
  /** 案内の文の {reach} を、この人の文にする（決まった文だけ。打った文は入らない）。 */
  const honest = (html: string) => html.replace(/\{reach\}/g, escapeHtml(reach()));

  /* ── 帯の「ページ」: 今の頁の名前と、移れる Noah の頁（押して選ぶだけ。隠れた押し方は要らない） ── */
  const DETAIL_MEMO = 'noah.eye.lastDetail';
  let lastDetail = '';
  try { lastDetail = sessionStorage.getItem(DETAIL_MEMO) ?? ''; } catch { lastDetail = ''; }
  function drawPages() {
    const sel = root.querySelector('#pg') as unknown as HTMLSelectElement | null; if (!sel) return;
    const lang = A.lang, here = eyeNormalHref(location.pathname, location.search), list: Array<[string, string]> = [];
    const firstCard = doc.querySelector<HTMLAnchorElement>('li[data-agent-pin-id] a[href^="/noah/"]')?.getAttribute('href') ?? '';
    for (const entry of EYE_PAGES) list.push([entry.href, entry[lang]]);
    const detail = lastDetail || firstCard;
    if (detail && !eyeIsDetail(page)) list.push([detail, t(lastDetail ? 'pageDetailLast' : 'pageDetailFirst')]);
    // 「運営」の組は、サーバーが運営者にだけ返す一覧から描く。頁の名前を、この束に持たない（W-noah-eye-3・R-noah-eye-19）。
    const operator = operatorPages.map(entry => [entry.href, entry[lang] + (entry.open ? '' : lang === 'ja' ? `（${t('notLive')}）` : ` (${t('notLive')})`)] as [string, string]);
    const links = [...list, ...operator];
    const current = links.find(([href]) => href === here) ?? links.find(([href]) => !href.includes('?') && eyePageOf(href) === page);
    if (!current) list.unshift([here, eyePageName(page, lang)]);
    sel.textContent = '';
    const add = (parent: Node, [href, name]: [string, string]) => { const o = doc.createElement('option'); o.value = href; o.textContent = name; o.selected = current ? href === current[0] : href === here; parent.appendChild(o); };
    for (const entry of list) add(sel, entry);
    if (operator.length) { const group = doc.createElement('optgroup'); group.label = lang === 'ja' ? '運営' : 'Operations'; sel.appendChild(group); for (const entry of operator) add(group, entry); }
  }

  root.innerHTML = '<style>' + EYE_KIT_CSS + '</style>' +
    (dev && options.door ? '<button class="dskip" id="dskip" type="button" data-s="doorSkip"></button>' : '') +
    '<div class="strip" id="strip">' + I.key + '<select class="pg" id="pg" data-sa="aria-label:pageAria"></select><b data-s="stripTitle"></b><span class="chip" data-s="stripChip"></span><span class="loc" data-s="localShort"></span><span class="hint" id="hint"></span>' + (options.audience === 'guest' ? EYE_OPERATOR_STRIP_LINK : '') + '<span class="spmark" id="spMark" role="img">' + I.spider + '<i id="nSpi"></i></span>' +
    '<button class="tb" id="bTour" type="button" data-sa="aria-label:tour"><span data-s="tour"></span><svg width="15" height="15" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round"><circle cx="12" cy="12" r="9"/><path d="M9.6 9.3a2.5 2.5 0 1 1 3.7 2.2c-.8.5-1.3 1-1.3 2M12 17h.01"/></svg></button><button class="tb" id="bChg" type="button" aria-pressed="false" data-sa="aria-label:changes"><span data-s="changes"></span><svg width="15" height="15" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M3 12a9 9 0 1 0 3-6.7L3 8"/><path d="M3 3v5h5"/><path d="M12 7v5l3 2"/></svg><i id="nChg"></i></button><button class="tb" id="bStr" type="button" aria-pressed="false" data-sa="aria-label:structure"><span data-s="structure"></span>' + I.lines.replace('<svg', '<svg width="15" height="15"') + '</button>' +
    (dev ? '<div class="seg pv" role="group" data-sa="aria-label:previewAria">' + Object.keys(pool).map(k => '<button type="button" data-aud="' + k + '"></button>').join('') + '</div><select class="pvs" id="pvs" data-sa="aria-label:previewAria">' + Object.keys(pool).map(k => '<option value="' + k + '"></option>').join('') + '</select>' : '') +
    '<div class="seg" role="group" data-sa="aria-label:viewAria"><button type="button" id="mAdm" aria-pressed="true" data-s="admin"></button><button type="button" id="mVis" aria-pressed="false" data-s="visitor"></button></div>' +
    '<button class="tb" id="bNormal" type="button" hidden data-s="openNormal"></button><button class="exit" id="bExit" type="button" data-s="exit" data-sa="aria-label:exitAria"></button></div>' +
    '<div class="box hov" id="hov"><span class="tag"></span></div><div class="box sel" id="sel"><span class="tag"></span></div>' +
    '<div class="cmd" id="cmd" hidden role="dialog" data-sa="aria-label:cmdAria"><div class="in">' + I.spark + '<input id="ci" autocomplete="off" spellcheck="false" maxlength="600" data-sa="aria-label:inputAria"><span class="kbd">esc</span></div>' +
    '<div class="meta"><span class="k" id="mk"></span><a id="ms" target="_blank" rel="noopener noreferrer"></a></div><div class="rows" id="rows" role="listbox"></div>' +
    '<div class="foot"><span data-f="choose"><b class="kbd">↑↓</b> </span><span data-f="run"><b class="kbd">↵</b> </span><span class="say" id="say"></span></div></div>' +
    '<aside class="panel" id="panel" hidden data-sa="aria-label:panelAria"><header><div class="seg" role="tablist"><button type="button" data-tab="chg" aria-pressed="true" data-s="changes"></button><button type="button" data-tab="str" aria-pressed="false" data-s="structure"></button><button type="button" data-tab="spi" aria-pressed="false" data-s="spider"></button><button type="button" data-tab="key" aria-pressed="false" data-s="keys" hidden></button></div><button class="x" id="px" type="button" data-sa="aria-label:closePanel">' + I.x + '</button></header>' +
    '<div class="pane" id="p-chg"><ul class="chg" id="chg"></ul><div class="acts"><button class="btn go wide" id="bPub" type="button" hidden></button><button class="btn go" id="bCopy" type="button" data-s="copy"></button><button class="btn" id="bUndo" type="button" data-s="undoLast"></button><button class="btn" id="bReset" type="button" data-s="resetAll"></button>' + (dev ? '<button class="btn wide" id="bTicket" type="button" data-s="ticket"></button>' : '') + '</div><p class="note" id="note"></p><p class="note"><b id="reachNote"></b></p><div class="remote" id="remote" hidden></div></div>' +
    '<div class="pane" id="p-str" hidden><div class="tree" id="tree"></div></div>' +
    '<div class="pane" id="p-spi" hidden><div class="spider">' + I.spider + '<div><b data-s="spider"></b><span data-s="spiderText"></span></div></div><ul class="chk" id="chk"></ul></div><div class="pane" id="p-ops" hidden></div><div class="pane" id="p-key" hidden></div></aside>' +
    '<div class="toast" id="toast" role="status"><span id="tmsg"></span><button type="button" id="tundo" data-s="undo"></button></div>' +
    '<div class="spot" id="spot"></div><div class="tip" id="tip" hidden role="dialog" aria-labelledby="tH"><div class="eye" id="tEye"></div><h2 id="tH"></h2><div id="tB"></div><div class="trow"><div class="dots" id="tDots"></div><button class="tlink" id="tSkip" type="button">Skip</button><button class="tbtn ghost" id="tBack" type="button">Back</button><button class="tbtn" id="tNext" type="button">Next</button></div></div>';
  const $ = <T = HTMLElement>(s: string) => root.querySelector(s) as unknown as T;
  const $$ = <T = HTMLElement>(s: string) => Array.from(root.querySelectorAll(s)) as unknown as T[];
  const el = (tag: string, c?: string, x?: string | null) => { const e = doc.createElement(tag); if (c) e.className = c; if (x != null) e.textContent = x; return e; };
  /** 子を足す（文字は Text の節として。HTML として読まない）。 */
  const put = (parent: Node, ...kids: Array<Node | string>) => { for (const kid of kids) parent.appendChild(typeof kid === 'string' ? doc.createTextNode(kid) : kid); };
  /* ── 「データ」の欄（R-noah-eye-14）。運営者だけ。鍵の欄の前に足す。中身はサーバーが運営者にだけ返す（lib/eye/data-panel.ts） ── */
  const dataTab = el('button', '', 'データ') as HTMLButtonElement, dataPane = el('div', 'pane');
  dataTab.type = 'button'; dataTab.dataset.tab = 'dat'; dataTab.hidden = true; dataTab.setAttribute('aria-pressed', 'false');
  dataPane.id = 'p-dat'; dataPane.hidden = true;
  { const keyTab = $('[data-tab="key"]'); keyTab.parentNode!.insertBefore(dataTab, keyTab); } $('#panel').appendChild(dataPane); root.appendChild(el('style', '', EYE_DATA_CSS));
  let dataTurn = 0;
  /** 運営者の時だけ、押す所を出す。運営者でなくなったら、出ていた行も消す。 */
  function showDataTab() { dataTab.hidden = role !== 'owner'; if (role !== 'owner') { dataTurn++; dataPane.textContent = ''; } }
  function showData(tab: string, opened: boolean) {
    dataPane.hidden = tab !== 'dat' || role !== 'owner';
    if (dataPane.hidden || !opened) return;
    const turn = ++dataTurn; void drawEyeData(dataPane, () => turn === dataTurn && role === 'owner');
  }
  /* fills every fixed word from the current language (the foot keeps its words as one text node after the key) */
  function paint() {
    $$('[data-s]').forEach(e => { e.textContent = t(e.dataset.s ?? ''); });
    $$('[data-f]').forEach(e => { if (e.lastChild) e.lastChild.textContent = ' ' + t(e.dataset.f ?? ''); });
    $$('[data-sa]').forEach(e => { const [a, k] = (e.dataset.sa ?? '').split(':'); e.setAttribute(a, t(k)); });
    // 見る人ごとの注意（このブラウザだけ、の言い方）は、立場が none の時だけ。ほかの立場では、下の 1 文（reach）だけにする（同じ事を 2 回書かない）。
    $('#note').textContent = role.startsWith('key-') ? t('keyTrace') : role === 'none' && !(keyProblem && keyProblem !== 'missing') ? t('note') : '';
    $('#reachNote').textContent = reach();
    const loc = $('.loc');
    loc.textContent = role === 'owner' ? (ownerName ? t('loc.owner', { name: ownerName }) : t('loc.ownerNoName')) : role === 'key-publish' ? t('loc.keyNow') : role === 'key-approval' ? t('loc.keyWait') : t('localShort');
    loc.classList.toggle('live', role !== 'none');
    // 運営者のメニューへの入口（英語の入口だけ）。鍵で入った人には出さない。鍵を持っていても、運営者と確かめた人には出す（R-noah-eye-21）。
    const forOperators = root.querySelector<HTMLElement>('#opLink'); if (forOperators) forOperators.hidden = !!options.key && role !== 'owner';
    const keyTab = root.querySelector<HTMLElement>('[data-tab="key"]'); if (keyTab) keyTab.hidden = role !== 'owner';
    showDataTab();
    drawOperatorTab(keyTab); drawAgents();
    drawPages();
    if (dev) {
      $$('[data-aud]').forEach(b => { const a = pool[b.dataset.aud as EyeAudience]; b.textContent = a.label; b.setAttribute('aria-pressed', String(a === A)); });
      $$<HTMLOptionElement>('#pvs option').forEach(o => { o.textContent = pool[o.value as EyeAudience].label; });
      $<HTMLSelectElement>('#pvs').value = (Object.keys(pool) as EyeAudience[]).find(k => pool[k] === A) ?? '';
    }
  }
  paint();
  $<HTMLSelectElement>('#pg').onchange = () => {
    const value = $<HTMLSelectElement>('#pg').value;
    if (!value || eyeHref(value, options.audience) === location.pathname + location.search) return;
    if (tour.on) tourEnd();
    close(); closePanel(); options.navigate(value);
  };
  // カードは後から読み込まれるので、「最初のカード」の行は少し後にも作り直す。
  const pagesTimer = window.setTimeout(drawPages, 2500);
  cleanups.push(() => clearTimeout(pagesTimer));

  /* ── the operations list and the applier: changes are re-applied whenever the page re-renders ── */
  let storage: Storage | null = null;
  try { storage = window.localStorage; } catch { storage = null; }
  const store = new EyeOpsStore(storage);
  /** 当てる並び: 公開中の物（全員に見える）→ 鍵の人の承認待ち（この人にだけ）→ このブラウザの物。後の物が勝つ。 */
  const pendingMine = (): EyeOp[] => role === 'key-approval' ? rows.filter(row => row.state === 'pending').map(row => ({ ...row, at: row.at })) : [];
  const view = { get ops(): readonly EyeOp[] { return [...published, ...pendingMine(), ...store.ops]; } };
  const applier = eyeAppliers(view, doc, {
    page: () => eyePageIn(page, doc),
    find: key => eyeFind(key, page, doc),
    appearanceTargets: () => [R, ...Array.from(doc.querySelectorAll('[data-theme]'))],
    repaint: options.repaint,
    face: options.cardIcon,
  });
  /** 公開中の物を、画面の印から読んだ Agent の番号で読む。印は後から出る・変わる事があるので、番号が変わったら読み直す（R-noah-eye-20）。 */
  const agentNow = () => eyePageIn(page, doc).split('#')[1] ?? '';
  let readAgent = '';
  const readPublished = () => { const agent = readAgent = agentNow(), from = page; return remote.published(location.pathname, agent).then(list => ({ list, fits: agent === readAgent && from === page })); };
  const followPublished = () => { void readPublished().then(({ list, fits }) => { if (fits) { published = list; applyNow(); drawLog(); } }); };
  const followAgent = () => { if (options.publish && agentNow() !== readAgent) followPublished(); };
  const watch = { observer: null as MutationObserver | null, frame: 0 };
  function applyNow() {
    watch.observer?.disconnect();
    try { applier.apply(); } finally { watch.observer?.takeRecords(); observe(); }
  }
  function observe() {
    if (!watch.observer) return;
    watch.observer.observe(doc.body, { childList: true, subtree: true, characterData: true, attributes: true, attributeFilter: ['data-scene-frame', 'data-theme', 'data-agent-pin-id', EYE_FACE_ATTRIBUTE] });
    watch.observer.observe(R, { attributes: true, attributeFilter: ['data-noah-appearance'] });
  }
  const schedule = () => { if (!watch.frame) watch.frame = requestAnimationFrame(() => { watch.frame = 0; applyNow(); place(); followAgent(); }); };
  watch.observer = new MutationObserver(records => {
    let relevant = false;
    for (const record of records) {
      const target = record.target as Element;
      if (target === host || host.contains(target)) continue;
      relevant = true;
      // サイトが自分の名前で表紙を描き終えたら、変えた名前で描き直す。
      if (record.type === 'attributes' && record.attributeName === 'data-scene-frame') { const li = target.closest(CARD); if (li) applier.repaintAgain(li); }
    }
    if (relevant) { schedule(); if (records.some(record => record.type === 'childList' && record.addedNodes.length)) stickySoon(); }
  });
  applyNow();
  cleanups.push(() => { watch.observer?.disconnect(); watch.observer = null; cancelAnimationFrame(watch.frame); applier.dispose(); });
  on(window, 'resize', () => { doc.querySelectorAll(CARD).forEach(li => applier.repaintAgain(li)); schedule(); });
  cleanups.push(store.subscribe(() => { applyNow(); drawLog(); drawTree(); place(); }));

  /* ── parts of the real page ── */
  const shown = (e: Element) => e === doc.body || !!((e as HTMLElement).offsetWidth || (e as HTMLElement).offsetHeight);
  const partOf = (n: Element | null) => eyePartOf(n, page, t, host);
  const kindOf = (p: { type: string }) => t('kind.' + p.type);
  /** 枠の札。名前を変えた後は、今の名前を出す。 */
  const label = (p: EyePart) => kindOf(p) + ' · ' + ((p.title[0]?.textContent ?? '').replace(/\s+/g, ' ').trim() || p.name || kindOf(p));
  const q = (x: string) => t('quote', { x });
  const titleText = (p: EyePart) => p.title[0] ? (p.title[0].getAttribute('data-eye-o') ?? (p.title[0].textContent ?? '').replace(/\s+/g, ' ').trim()) : '';
  const descText = (p: EyePart) => p.desc[0] ? (p.desc[0].getAttribute('data-eye-o') ?? (p.desc[0].textContent ?? '').replace(/\s+/g, ' ').trim()) : '';
  const gridPart = () => { const g = Array.from(doc.querySelectorAll('ul[data-agent-pin-grid]')).find(shown); return g ? partOf(g) : null; };
  const linkOf = (p: EyePart): HTMLAnchorElement | null => {
    if (p.type === 'page') return null;
    const own = p.el.closest('a[href]') ?? p.el.querySelector('a[href]');
    return own instanceof HTMLAnchorElement && !own.closest('#eye-host') ? own : null;
  };
  /** 押すと何かが起きる物（ボタン・タブ・開閉）。リンクの無い部品だけ。大きなまとまり（節・並び・帯）は、中の物を選んでから押す。 */
  const ACTIONABLE = 'button, summary, [role="button"], [role="tab"], [role="menuitem"], [role="switch"], [role="checkbox"], input[type="checkbox"], input[type="radio"], input[type="submit"]';
  const BIG = new Set(['page', 'section', 'grid', 'tabs', 'header', 'bar', 'detail', 'block', 'menu']);
  const pressOf = (p: EyePart): HTMLElement | null => {
    if (BIG.has(p.type) || linkOf(p)) return null;
    const own = p.el.closest(ACTIONABLE);
    return own instanceof HTMLElement && !own.closest('#eye-host') && !(own as HTMLButtonElement).disabled ? own : null;
  };

  /* ── change list ── */
  let mode = true, picked: EyePart | null = null, hovered: EyePart | null = null;
  const tour = { on: false, i: 0, el: null as Element | null, act: false, page: false };
  const changeLabel = (op: EyeOp) => {
    const scope = op.page === '*' ? t('sharedPart') : eyePageName(op.page, A.lang);
    return [scope, t('kind.' + op.kind), op.name].join(' · ');
  };
  const changeTime = (at: number) => new Date(at).toLocaleString(A.lang === 'ja' ? 'ja-JP' : 'en-US', {
    dateStyle: 'medium', timeStyle: 'short',
  });
  function say(op: EyeOp): string {
    switch (op.type) {
      case 'rename': return t('didRename', { a: op.before ?? '', b: op.value ?? '' });
      case 'describe': return op.before ? t('descriptionDiff', { a: op.before, b: op.value ?? '' }) : t('didDescribe', { b: op.value ?? '' });
      case 'hide': return t('didHide');
      case 'move': return t(op.value === 'front' ? 'didFront' : 'didEnd');
      case 'layout': return Number(op.value) ? t('cols.did', { n: op.value ?? '' }) : t('cols.didAuto');
      case 'appearance': return t('ap.did.' + op.value);
      case 'icon': return t('didIcon', { x: eyeIconName(op.value ?? '', A.lang) });
      default: return op.value ?? '';
    }
  }
  const opName = (op: EyeOp) => ({ rename: 'opRename', describe: 'opDescribe', hide: 'opHide', move: op.value === 'front' ? 'opFront' : 'opEnd', layout: 'opColumns', appearance: 'opAppearance', icon: 'opIcon', request: '' } as const)[op.type];
  function commit(p: EyePart, input: Omit<EyeOpInput, 'key' | 'page' | 'kind' | 'name' | 'src'> & Partial<EyeOpInput>) {
    // Agent の詳細の名前と説明は、一覧のカードと同じ鍵で覚える（R-noah-eye-20）。
    const words: Partial<EyeOpInput> = p.agent && (input.type === 'rename' || input.type === 'describe') ? { key: p.agent.key, page: '*', type: p.agent.type } : {};
    const lock = input.type === 'appearance' ? null : eyePartLock(p, input.type);
    const op = store.add({ key: p.key, page: p.page, kind: p.type, name: p.name || kindOf(p), src: p.src, ...input, ...words, ...(lock ? { lock } : {}) });
    toast(op.type === 'request' ? t('savedReq') : say(op) + (lock ? ' ' + t('lockedPart') : '') + (ownerOnly(op) ? ' ' + t('iconOwner') : ''), true);
    return op;
  }
  function undoLast() { store.undoLast(); place(); }
  function drawLog() {
    const ul = $('#chg'); ul.textContent = '';
    if (!store.ops.length) { const d = el('div', 'empty'); put(d, el('b', '', t('noChanges')), t('emptyHint')); put(ul, d); }
    for (const op of store.ops) {
      const li = el('li', op.type === 'request' ? 'req' : '');
      put(li, el('small', '', changeLabel(op) + (op.type === 'request' ? t('reqTag') : '')), say(op));
      put(li, el('small', 'stamp', changeTime(op.at) + ' · ' + t('tag.local') + (lockedOp(op) ? ' · ' + t('lockedTag') : ownerOnly(op) ? ' · ' + t('iconOwnerTag') : '')));
      if (role !== 'none' && op.type !== 'request') drawScope(op, li);
      put(ul, li);
    }
    const stuck = role === 'none' ? 0 : lockedCount();
    if (stuck) put(ul, el('li', '', t('lockedStay', { n: stuck })));
    if (ownerOnlyCount()) put(ul, el('li', '', t('iconStay', { n: ownerOnlyCount() })));
    const lost = role === 'none' ? 0 : unknownCount(), everywhere = publishable().filter(isWide).length;
    if (lost) put(ul, el('li', '', t('agentStay', { n: lost })));
    if (everywhere) put(ul, el('li', '', t('scopeCount', { n: everywhere })));
    const n = store.ops.length;
    $('#nChg').textContent = n ? String(n) : '';
    for (const id of ['#bCopy', '#bReset', '#bUndo'].concat(dev ? ['#bTicket'] : [])) ($(id) as HTMLButtonElement).disabled = !n;
    // 段 2: 公開する（運営者・鍵の人だけ。どちらでもない人には、このボタンも一覧も出ない）。
    const pub = $<HTMLButtonElement>('#bPub'), sendable = publishable().length;
    pub.hidden = role === 'none' || !sendable;
    pub.textContent = t(role === 'key-approval' ? 'askN' : 'publishN', { n: sendable });
    drawRemote();
  }
  /** このブラウザの並びのうち、この人が出せる物（鍵の人は、文字・並びの 6 つの型だけ）。運営の頁にいる時と、運営の頁で変えた物と、全員の画面へ出せない部品（R-noah-eye-18）は、出さない。 */
  const lockedOp = (op: EyeOp) => op.type !== 'request' && !!(op.lock || eyeKeyLock(op.key, op.type));
  const lockedCount = () => store.ops.filter(lockedOp).length;
  /** 鍵の人が変えたアイコン。全員の画面へ出せるのは運営者だけなので、並びから外し、その事を知らせる（R-noah-eye-25）。 */
  const ownerOnly = (op: EyeOp) => op.type === 'icon' && role !== 'none' && role !== 'owner' && !lockedOp(op);
  const ownerOnlyCount = () => store.ops.filter(ownerOnly).length;
  const publishable = () => role === 'none' || !eyePageShareable(page) ? [] : store.ops.filter(op => eyePageShareable(op.page) && !lockedOp(op) && !eyeAgentUnknown(op.page) && (role === 'owner' || EYE_KEY_TYPES.includes(op.type)));
  /** どの Agent の変更か分からない物（番号の読めない詳細で変えた物と、前の形で残っている物）。このブラウザに残し、公開しない（R-noah-eye-20）。 */
  const unknownCount = () => store.ops.filter(op => !lockedOp(op) && eyeAgentUnknown(op.page)).length;
  /** 運営者が「全部の Agent の詳細」を選んだ変更の番号。選ばない物は、その Agent だけに効く。頁を読み直すと、選んでいない形に戻る。 */
  const wide = new Set<string>();
  const oneAgent = (op: EyeOp) => eyeIsDetail(op.page) && !eyeAgentUnknown(op.page) && op.page !== EYE_ALL_DETAILS;
  const isWide = (op: EyeOp) => role === 'owner' && oneAgent(op) && wide.has(op.id);
  /** 公開の前に、Agent の詳細の変更がどこに効くかを見せる。「全部」を選べるのは運営者だけ。 */
  function drawScope(op: EyeOp, li: HTMLElement) {
    if (!oneAgent(op) || lockedOp(op)) return;
    if (role !== 'owner') { put(li, el('span', 'state', t('scopeOne'))); return; }
    const acts = el('span', 'racts'), group = el('span', 'seg'); group.setAttribute('role', 'group'); group.setAttribute('aria-label', t('scopeAria'));
    for (const all of [false, true]) {
      const b = el('button', '', t(all ? 'scopeAll' : 'scopeOne')) as HTMLButtonElement; b.type = 'button'; b.setAttribute('aria-pressed', String(isWide(op) === all));
      b.onclick = () => { if (all) wide.add(op.id); else wide.delete(op.id); drawLog(); };
      put(group, b);
    }
    put(acts, group); put(li, acts);
    if (isWide(op)) put(li, el('small', 'stamp', t('scopeWarn')));
  }
  const clean = (x: string | undefined, n: number) => x === undefined ? undefined : eyeCleanText(x, n);
  /** 古い順に、1 回に送れる数ずつ公開する。途中で止まったら、通った分だけを一覧から外し、残りの数を出す。 */
  async function publishNow() {
    const all = publishable(), keyed = role !== 'owner', done = role === 'key-approval' ? 'didAsk' : 'didPublish'; if (!all.length) return;
    const everywhere = new Set(all.filter(isWide).map(op => op.id)); // 押した時に見えていた選び方で送る
    const wire = (op: EyeOp) => ({ clientId: op.id, type: op.type, ...(everywhere.has(op.id) ? { key: EYE_ALL_DETAILS + op.key.slice(op.page.length), page: EYE_ALL_DETAILS } : { key: op.key, page: op.page }), kind: op.kind, name: clean(op.name, 400) ?? '', src: clean(op.src, 300) ?? '', ...(op.value !== undefined ? { value: op.value } : {}), ...(op.before !== undefined ? { before: clean(op.before, 2000) } : {}) });
    const batches = eyePublishBatches(all, keyed, wire), planned = batches.reduce((n, batch) => n + batch.length, 0);
    const button = $<HTMLButtonElement>('#bPub'), stuck = lockedCount(); button.disabled = true;
    let refused = false;
    const { passed, failed } = await eyePublishAll(batches, async batch => {
      const result = await remote.write({ action: 'publish', ops: batch.map(wire) });
      if (!result.ok) { refused = result.data.error === 'locked'; return { status: result.status, passed: 0 }; }
      // 公開の答えの行を、読み直しを待たずに、この画面に当てる。
      const answered = eyePublishedFrom({ ops: (Array.isArray(result.data.rows) ? result.data.rows as EyeRowView[] : []).filter(row => row.state === 'published') }), known = new Set(answered.map(op => op.id));
      published = [...published.filter(op => !known.has(op.id)), ...answered];
      // 一覧から外すのは、サーバーに入った行だけ（まだ入れられないアイコンなどは、残す）。
      const saved = new Set((Array.isArray(result.data.rows) ? result.data.rows as EyeRowView[] : []).map(row => row.clientId)), list = batch.filter(op => saved.has(op.id));
      store.removeIds(list.map(op => op.id));
      return { status: null, passed: list.length };
    });
    button.disabled = false;
    if (passed || failed === 403) await refresh();
    const left = all.length - passed, words: string[] = passed ? [t(done, { n: passed })] : [];
    if (passed && left) words.push(t('publishLeft', { n: left }));
    if (failed === 429 || (failed === null && planned < all.length)) words.push(t('rateLimited'));
    else if (failed === 403) words.push(t(refused ? 'lockedPart' : 'keyRefused'));
    else if (failed !== null || !passed) words.push(t('publishFail'));
    else if (keyed && store.ops.some(op => op.type === 'request')) words.push(t('requestsStay'));
    if (stuck) words.push(t('lockedStay', { n: stuck }));
    if (ownerOnlyCount()) words.push(t('iconStay', { n: ownerOnlyCount() }));
    if (unknownCount()) words.push(t('agentStay', { n: unknownCount() }));
    toast(words.join(' '), false);
    if (words.length > 1) $('#note').textContent = words.join(' '); // 知らせは数秒で消えるので、残りの数を変更の欄にも残す
  }
  async function decide(action: 'withdraw' | 'approve' | 'reject', ids: string[]) {
    const result = await remote.write({ action, ids });
    await refresh();
    toast(result.ok ? t(action === 'withdraw' ? 'didWithdraw' : action === 'approve' ? 'didApprove' : 'didReject') : result.status === 403 ? t('keyRefused') : t('publishFail'), false);
  }
  /** 公開した物・送った物（運営者は全部、鍵の人はその鍵の物）。全ページの対象・時刻・状態を表示。 */
  function drawRemote() {
    const box = $('#remote'); box.textContent = '';
    box.hidden = role === 'none' || !rows.length;
    if (box.hidden) return;
    put(box, el('h3', '', t('remoteHead') + ' · ' + rows.length));
    if (role === 'owner' && live) put(box, el('p', 'note', t('liveCount', { total: live.total, page: live.fullest, limit: live.limit })));
    const ul = el('ul', 'chg'); put(box, ul);
    for (const row of rows) {
      const li = el('li', row.state === 'withdrawn' || row.state === 'rejected' ? 'gone' : '');
      const who = role === 'owner' ? ' · ' + (row.author === 'owner' ? t('by.owner') : t('by.key', { label: row.keyLabel ?? '' })) : '';
      put(li, el('small', '', changeLabel(row)), say(row),
        el('small', 'stamp', changeTime(row.at) + who), el('span', 'state ' + row.state, t('tag.' + row.state)));
      // 前の形の行（番号の無い詳細の頁）は、消さずに、どの Agent か分からない事を書く（R-noah-eye-20）。
      if (eyeAgentUnknown(row.page)) put(li, ' ', el('span', 'state', t('agentUnknown')));
      const acts = el('span', 'racts');
      const button = (label: string, run: () => void) => { const b = el('button', 'btn sm', t(label)) as HTMLButtonElement; b.type = 'button'; b.onclick = run; put(acts, b); };
      if (row.state === 'published' || row.state === 'pending' || (role === 'owner' && row.state === 'request')) button(row.state === 'published' ? 'undoPublished' : 'withdraw', () => { void decide('withdraw', [row.id]); });
      if (role === 'owner' && row.state === 'pending') { if (!eyeAgentUnknown(row.page)) button('approve', () => { void decide('approve', [row.id]); }); button('reject', () => { void decide('reject', [row.id]); }); }
      if (acts.childNodes.length) put(li, acts);
      put(ul, li);
    }
  }
  /** 鍵（運営者だけ）: 作る・一覧・取り消す・その鍵の変更を全部戻す。鍵の文字は、作った時に 1 回だけ出す。 */
  function drawKeys(shown?: string) {
    const pane = $('#p-key'); pane.textContent = '';
    if (role !== 'owner') return;
    put(pane, el('p', 'note', t('keyHelp')));
    const form = el('form', 'keyform') as HTMLFormElement;
    const field = (label: string, input: HTMLElement) => { const l = el('label', ''); put(l, el('span', '', t(label)), input); put(form, l); return input; };
    const name = field('keyLabel', Object.assign(doc.createElement('input'), { maxLength: 80, required: true, autocomplete: 'off' })) as HTMLInputElement;
    const who = field('keyAudience', doc.createElement('select') as unknown as HTMLElement) as unknown as HTMLSelectElement;
    for (const k of Object.keys(pool) as EyeAudience[]) { const o = doc.createElement('option'); o.value = k; o.textContent = pool[k].label; who.appendChild(o); }
    who.value = 'guest';
    const how = field('keyMode', doc.createElement('select') as unknown as HTMLElement) as unknown as HTMLSelectElement;
    for (const [v, label] of [['publish', 'modeNow'], ['approval', 'modeWait']]) { const o = doc.createElement('option'); o.value = v; o.textContent = t(label); how.appendChild(o); }
    const days = field('keyDays', Object.assign(doc.createElement('input'), { type: 'number', min: '1', max: '90', value: '30' })) as HTMLInputElement;
    const make = el('button', 'btn go', t('keyCreate')) as HTMLButtonElement; make.type = 'submit'; put(form, make);
    form.onsubmit = async event => {
      event.preventDefault(); make.disabled = true;
      const result = await remote.write({ action: 'createKey', label: name.value, audience: who.value, mode: how.value, days: Number(days.value) || 30 });
      make.disabled = false;
      if (!result.ok || typeof result.data.link !== 'string') { toast(t('publishFail'), false); return; }
      await refresh(); drawKeys(location.origin + result.data.link);
    };
    put(pane, form);
    if (shown) {
      const once = el('div', 'once'); put(once, el('p', 'note', t('keyOnce')));
      const out = Object.assign(doc.createElement('input'), { readOnly: true, value: shown }) as HTMLInputElement; put(once, out);
      const copy = el('button', 'btn', t('keyCopy')) as HTMLButtonElement; copy.type = 'button';
      copy.onclick = () => { out.select(); clip(shown, () => toast(t('copied'), false), () => toast(t('copyFail'), false)); };
      put(once, copy); put(pane, once);
    }
    const day = (ms: number | null) => ms ? new Date(ms).toLocaleDateString(A.lang === 'ja' ? 'ja-JP' : 'en-US') : t('never');
    if (!keyList.length) put(pane, el('p', 'note', t('keyNone')));
    const ul = el('ul', 'chg'); put(pane, ul);
    for (const key of keyList) {
      const dead = key.revokedAt !== null ? t('keyRevoked') : key.expiresAt <= Date.now() ? t('keyExpired') : '';
      const li = el('li', dead ? 'gone' : '');
      put(li, el('small', '', pool[key.audience]?.label + ' · ' + t(key.mode === 'publish' ? 'modeNow' : 'modeWait') + (dead ? ' · ' + dead : '')), key.label, el('span', 'state', t('keyStats', { made: day(key.createdAt), used: day(key.lastUsedAt), n: key.changes })));
      const acts = el('span', 'racts');
      const button = (label: string, run: () => Promise<unknown>) => { const b = el('button', 'btn sm', t(label)) as HTMLButtonElement; b.type = 'button'; b.onclick = async () => { b.disabled = true; await run(); await refresh(); drawKeys(); }; put(acts, b); };
      if (key.revokedAt === null) button('keyRevoke', () => remote.write({ action: 'revokeKey', keyId: key.id }));
      if (key.changes) button('keyUndoAll', () => remote.write({ action: 'withdrawKey', keyId: key.id }));
      put(li, acts); put(ul, li);
    }
  }
  /** 立場と公開中の物を読み直す（設定が閉じている時は何もしない）。 */
  let announced = false, refreshId = 0;
  async function refresh() {
    if (!options.publish) return;
    const current = ++refreshId, requestedPage = page;
    const [who, { list, fits }] = await Promise.all([remote.who(), readPublished()]);
    if (current !== refreshId || requestedPage !== page) return;
    role = who.open ? who.role : 'none'; keyProblem = who.keyProblem; ownerName = who.name ?? null;
    operatorPages = role === 'owner' ? who.pages ?? [] : [];
    askOpen = who.ask === true;
    rows = who.rows ?? []; keyList = who.keys ?? []; if (fits) published = list; live = who.live ?? null;
    paint(); applyNow(); drawLog(); place();
    if (tour.on) $('#tB').innerHTML = honest(steps()[tour.i].html);
    if (!announced && keyProblem && keyProblem !== 'missing') { announced = true; toast(t('reach.badKey'), false); }
  }
  let toastTimer = 0;
  function toast(msg: string, canUndo: boolean) { $('#tmsg').textContent = msg; $('#tundo').hidden = !canUndo; $('#toast').setAttribute('data-on', ''); clearTimeout(toastTimer); toastTimer = window.setTimeout(() => $('#toast').removeAttribute('data-on'), 3600); }
  $('#tundo').onclick = () => { undoLast(); $('#toast').removeAttribute('data-on'); };

  /* ── operations: the kit's five, then the page's own (appearance and columns), then open ── */
  let editing: { p: EyePart; slot: 'title' | 'desc'; before: string; verb: 'rename' | 'describe' } | null = null;
  function edit(p: EyePart, slot: 'title' | 'desc') {
    const verb = slot === 'title' ? 'rename' : 'describe';
    const before = slot === 'title' ? titleText(p) : descText(p), ci = $<HTMLInputElement>('#ci');
    const shownNow = ((slot === 'title' ? p.title[0] : p.desc[0])?.textContent ?? before).replace(/\s+/g, ' ').trim();
    editing = { p, slot, before, verb }; ci.value = shownNow; ci.placeholder = t(verb) + '…'; ci.select(); $('#mk').textContent = t(verb); drawRows();
    $('#say').textContent = t('typeNew');
  }
  function preview(text: string | null) {
    if (!editing || text === null) applier.setPreview(null);
    else applier.setPreview({ type: editing.verb, key: editing.p.key, page: editing.p.page, kind: editing.p.type, name: editing.p.name, src: editing.p.src, value: text || ' ', before: editing.before });
    applyNow();
  }
  function commitEdit(ok: boolean) {
    if (!editing) return;
    const { p, before, verb } = editing, now = $<HTMLInputElement>('#ci').value.replace(/\s+/g, ' ').trim();
    editing = null; preview(null);
    const current = (verb === 'rename' ? p.title[0] : p.desc[0])?.textContent?.replace(/\s+/g, ' ').trim() ?? before;
    if (!ok || !now || now === current) return;
    commit(p, { type: verb, value: now, before });
  }
  function renamed(p: EyePart, to: string) { commit(p, { type: 'rename', value: to, before: titleText(p) }); }
  const move = (p: EyePart, front: boolean) => commit(p, { type: 'move', value: front ? 'front' : 'end' });
  function appearance(v: 'light' | 'dark') {
    const now = R.getAttribute('data-noah-appearance') === 'light' ? 'light' : 'dark';
    if (now === v) { toast(t('ap.already.' + v), false); return; }
    const pagePart = eyePagePart(page, t, doc);
    commit(pagePart, { type: 'appearance', key: 'page', page: '*', value: v, before: now });
  }
  function columns(n: number) {
    const g = gridPart(); if (!g) return;
    const before = (g.el as HTMLElement).style.getPropertyValue('grid-template-columns');
    commit(g, { type: 'layout', value: String(n), before: before || 'auto' });
  }
  const OPS: Record<string, Op> = {
    rename: { label: 'rename', icon: 'text', when: p => p.title.length > 0, run: p => edit(p, 'title'), keep: true },
    describe: { label: 'describe', icon: 'lines', when: p => p.desc.length > 0, run: p => edit(p, 'desc'), keep: true },
    hide: { label: 'hide', icon: 'hide', when: p => p.type !== 'page' && p.type !== 'header', run: p => { commit(p, { type: 'hide' }); } },
    front: { label: 'front', icon: 'front', when: p => p.movable, run: p => { move(p, true); } },
    end: { label: 'end', icon: 'end', when: p => p.movable, run: p => { move(p, false); } },
    icon: { label: 'icon', icon: 'spark', when: p => !!options.cardIcon && (p.type === 'card' ? eyeCardCover(p.el).length > 0 : p.agent?.type === 'rename'), run: () => { choosing = true; active = 0; const ci = $<HTMLInputElement>('#ci'); ci.value = ''; ci.placeholder = t('iconPick'); $('#mk').textContent = t('icon'); drawRows(); $('#say').textContent = ''; }, keep: true },
    light: { label: 'op.light', icon: 'sun', when: p => (p.type === 'page' || p.type === 'header') && R.getAttribute('data-noah-appearance') !== 'light', run: () => appearance('light') },
    dark: { label: 'op.dark', icon: 'sun', when: p => (p.type === 'page' || p.type === 'header') && R.getAttribute('data-noah-appearance') === 'light', run: () => appearance('dark') },
    c4: { label: 'op.c4', icon: 'cols', when: p => (p.type === 'page' || p.type === 'grid') && !!gridPart() && innerWidth > 700, run: () => columns(4) },
    c5: { label: 'op.c5', icon: 'cols', when: p => (p.type === 'page' || p.type === 'grid') && !!gridPart() && innerWidth > 700, run: () => columns(5) },
    c3: { label: 'op.c3', icon: 'cols', when: p => (p.type === 'page' || p.type === 'grid') && !!gridPart(), run: () => columns(3) },
    c0: { label: 'op.c0', icon: 'cols', when: p => (p.type === 'page' || p.type === 'grid') && !!gridPart() && !!(gridPart()?.el as HTMLElement | undefined)?.style.getPropertyValue('grid-template-columns'), run: () => columns(0) },
  };

  /* "Ask in words": plain requests are understood here (lib/eye/ask.ts). Anything else goes to the model for owners and key holders
     (W-noah-eye-4; it answers with one change, shown before and after), and is saved as a request for everyone else. True keeps the bar open. */
  function ask(p: EyePart, text: string): boolean {
    // 短く言い切った頼みだけを、決まった読み方で当てる。ほかは、モデルか「頼み」へ（違う変更を当てない）。
    const read = parseEyeRequest(text, A.lang), intent: EyeIntent = eyeAskIsPlain(text, read, [p.name, kindOf(p)]) ? read : { type: 'request' };
    // 出せない部品への頼み（R-noah-eye-18）は、運営者と鍵の人には、モデルへ送らずに断る。並び・明るさは、押した部品を変えないので見ない。
    const about = intent.type === 'hide' ? 'hide' : intent.type === 'front' || intent.type === 'end' ? 'move' : intent.type === 'columns' ? 'layout' : intent.type === 'appearance' ? 'appearance' : 'rename';
    if (role !== 'none' && askLock(p, about)) { suggest = { p, state: 'locked' }; commit(p, { type: 'request', value: text }); drawRows(); place(); return true; }
    if (intent.type === 'rename' && OPS.rename.when(p)) renamed(p, intent.to);
    else if (intent.type === 'hide' && OPS.hide.when(p)) OPS.hide.run(p);
    else if (intent.type === 'front' && OPS.front.when(p)) OPS.front.run(p);
    else if (intent.type === 'end' && OPS.end.when(p)) OPS.end.run(p);
    else if (intent.type === 'columns' && gridPart()) columns(intent.n);
    else if (intent.type === 'appearance') appearance(intent.value);
    else if (!eyePageShareable(page)) commit(p, { type: 'request', value: text }); // 運営の頁の文字は、モデルに渡さない
    else if (askOpen && role !== 'none') { void askModel(p, text); return true; }
    else commit(p, { type: 'request', value: text });
    return false;
  }
  /** モデルが使えるか（サーバーが who で知らせる）。閉じている時は、決まった読み方だけ。 */
  let askOpen = false;
  type Suggest = { p: EyePart; state: 'wait' | 'show' | 'none' | 'locked'; change?: EyeAskChange };
  const askLock = (p: EyePart, type: EyeOpType) => p.type === 'page' || type === 'layout' || type === 'appearance' ? null : eyePartLock(p, type);
  let suggest: Suggest | null = null;
  const nowText = (list: ArrayLike<{ textContent: string | null }>) => (list[0]?.textContent ?? '').replace(/\s+/g, ' ').trim();
  async function askModel(p: EyePart, text: string) {
    const mine: Suggest = { p, state: 'wait' };
    suggest = mine; drawRows(); $('#say').textContent = '';
    const body = eyeAskBody({ id: eyeAskId(), key: p.key, kind: p.type, title: nowText(p.title), desc: nowText(p.desc), page, text });
    let sent = await remote.write(body, AbortSignal.timeout(25_000));
    // 返事が届かなかった時だけ、同じ番号で 1 回送り直す（1 回と数え、前の返事が返る）。
    if (sent.status === 0 && suggest === mine) sent = await remote.write(body, AbortSignal.timeout(10_000));
    const answer = eyeAskAnswer(sent);
    if (suggest !== mine) return; // 待つ間に、閉じた・書き直した・ほかの部品を選んだ
    if (answer.is === 'limit' || answer.is === 'full' || answer.is === 'down') {
      commit(p, { type: 'request', value: text }); close(true);
      toast(t('ask.' + answer.is, { n: EYE_ASK_PER_DAY }), true);
      return;
    }
    const change = answer.is === 'change' ? answer.change : null;
    if (change?.type === 'appearance' && change.value === appearanceNow()) { close(true); toast(t('ap.already.' + change.value), false); return; }
    if (answer.is === 'locked' || (change && askLock(p, change.type))) { mine.state = 'locked'; commit(p, { type: 'request', value: text }); }
    else if (change && eyeAskFits(change, { title: OPS.rename.when(p), desc: OPS.describe.when(p), hide: OPS.hide.when(p), move: p.movable, columns: !!gridPart() })) {
      mine.state = 'show'; mine.change = change;
    } else { mine.state = 'none'; commit(p, { type: 'request', value: text }); }
    drawRows(); place();
  }
  const appearanceNow = () => R.getAttribute('data-noah-appearance') === 'light' ? 'light' : 'dark';
  /** 変える前と後の、短い言葉。 */
  function beforeAfter(p: EyePart, c: EyeAskChange): [string, string] {
    switch (c.type) {
      case 'rename': return [nowText(p.title), c.value ?? ''];
      case 'describe': return [nowText(p.desc), c.value ?? ''];
      case 'hide': return [t('shown'), t('hidden')];
      case 'move': return [t('ask.here'), t(c.value === 'front' ? 'ask.front' : 'ask.end')];
      case 'layout': {
        const now = (gridPart()?.el as HTMLElement | undefined)?.style.getPropertyValue('grid-template-columns').match(/repeat\((\d)/)?.[1];
        return [now ? t('cols.n', { n: now }) : t('cols.auto'), Number(c.value) ? t('cols.n', { n: c.value ?? '' }) : t('cols.auto')];
      }
      case 'appearance': return [t('ap.' + appearanceNow()), t('ap.' + c.value)];
    }
  }
  /** 押した時だけ、この端末の変更の一覧に入る。公開は、別に押す。 */
  function applyChange(p: EyePart, c: EyeAskChange) {
    switch (c.type) {
      case 'rename': renamed(p, c.value ?? ''); break;
      case 'describe': commit(p, { type: 'describe', value: c.value, before: descText(p) }); break;
      case 'hide': OPS.hide.run(p); break;
      case 'move': move(p, c.value === 'front'); break;
      case 'layout': columns(Number(c.value)); break;
      case 'appearance': appearance(c.value === 'light' ? 'light' : 'dark'); break;
    }
  }
  function drawSuggest(box: HTMLElement, s: Suggest) {
    const row = (icon: string, text: string, run: () => void) => {
      const r = el('button', 'row') as Row & HTMLButtonElement; r.type = 'button'; r.innerHTML = I[icon]; put(r, el('span', '', text));
      r.setAttribute('role', 'option'); r.onclick = e => { e.preventDefault(); run(); }; r.onmousemove = () => setActive(rowsNow.indexOf(r)); put(box, r); rowsNow.push(r);
    };
    if (s.state === 'wait') { put(box, el('p', 'askmsg', t('ask.wait'))); return; }
    if (s.state === 'show' && s.change) {
      const change = s.change, [before, after] = beforeAfter(s.p, change), pair = el('div', 'cmp'), a = el('div'), b = el('div');
      put(a, el('small', '', t('ask.before')), before); put(b, el('small', '', t('ask.after')), after); put(pair, a, b);
      put(box, pair, el('p', 'askmsg', t('ask.check')));
      row('spark', t('ask.apply'), () => { suggest = null; applyChange(s.p, change); close(true); });
      row('hide', t('ask.cancel'), () => { suggest = null; close(true); });
    } else {
      put(box, el('p', 'askmsg', t(s.state === 'locked' ? 'ask.locked' : 'ask.none')));
      // 頼みは、もう一覧に入っている。今ある「作業票としてコピー」（無い人は「変えた物をコピー」）を押すのと同じ。
      row('lines', t(dev ? 'ticket' : 'copy'), () => {
        close(true); if ($('#panel').hidden || $('#panel').dataset.tab !== 'chg') panel('chg');
        clip(dev ? ticket() : changesText(), () => toast(t(dev ? 'ticketDone' : 'copied'), false), () => toast(t('copyFail'), false));
      });
    }
    setActive(0);
  }

  /* ── follow a link in the same tab, staying in eye mode ── */
  let bypass = false;
  function follow(p: EyePart): boolean {
    const a = linkOf(p); if (!a) return false;
    const url = new URL(a.href, location.href);
    if (url.origin !== location.origin) { window.open(url.href, '_blank', 'noopener,noreferrer'); return true; }
    close();
    if (a.target && a.target !== '_self') { options.navigate(url.pathname + url.search + url.hash); return true; }
    // サイトのリンクそのものを押す（詳細の先読みの表示など、サイトの動きのまま）。Eye の横取りは、この 1 回だけ外す。
    bypass = true;
    try { a.click(); } finally { bypass = false; }
    return true;
  }

  /** ボタンを、サイトのまま 1 回押す（検索を開く・メニューを開く・タブを切り替える等）。Eye の横取りは、この 1 回だけ外す。 */
  function pressPart(p: EyePart): boolean {
    const target = pressOf(p); if (!target) return false;
    close();
    bypass = true;
    try { target.click(); } finally { bypass = false; }
    return true;
  }
  /** 開く（リンク）か、押す（ボタン）。どちらも無ければ偽。 */
  const act = (p: EyePart) => follow(p) || pressPart(p);

  /** 行き先の短い表示（/noah を省き、長い物は切る）。 */
  const shortPath = (url: URL) => { const v = (url.pathname.replace(/^\/noah(?=\/|$)/, '') || '/') + url.search; return v.length > 28 ? v.slice(0, 27) + '…' : v; };

  /* ── the card's icon: pick one of the pictures the site already has (W-noah-eye-5) ── */
  let choosing = false;
  /** カードの今のアイコン（公開中・このブラウザの順で、後の物）。変えていなければ null。 */
  const iconNow = (key: string) => eyeDecidedFace(view.ops, key.slice(5))?.value ?? null;
  const swatch = (image: string | null | undefined) => { const i = el('i', 'ico'); if (image) i.style.backgroundImage = image; return i; };
  function drawIconRows(p: EyePart, qy: string, add: (icon: string, text: string, hint: string, run: () => void, cls?: string) => void) {
    const key = p.agent?.key ?? p.key, now = iconNow(key), subject = { id: key.slice(5), name: titleText(p) || p.name, summary: descText(p), width: 96, height: 72 };
    for (const value of EYE_ICONS) {
      const name = eyeIconName(value, A.lang);
      if (qy && !name.toLowerCase().includes(qy)) continue;
      add('spark', name, value === now ? t('iconNow') : '', () => { if (value !== now) commit(p, { type: 'icon', key, page: '*', value, ...(now ? { before: now } : {}) }); close(true); });
      const row = rowsNow[rowsNow.length - 1]; row.querySelector('svg')?.replaceWith(swatch(options.iconImage?.(value, subject)));
    }
    setActive(Math.min(active, rowsNow.length - 1));
  }

  /* ── command bar ── */
  let active = 0, rowsNow: Row[] = [];
  function drawRows() {
    const box = $('#rows'); box.textContent = ''; rowsNow = [];
    if (editing) {
      const r = el('div', 'row') as Row; r.innerHTML = I[editing.verb === 'rename' ? 'text' : 'lines'];
      put(r, el('span', '', t('apply', { text: $<HTMLInputElement>('#ci').value.trim() || editing.before })), el('em', '', '↵'));
      r.setAttribute('aria-selected', 'true'); r.onclick = () => { commitEdit(true); close(true); }; put(box, r); rowsNow = [r]; return;
    }
    if (suggest) { drawSuggest(box, suggest); return; }
    const p = picked; if (!p) return;
    const qy = $<HTMLInputElement>('#ci').value.trim().toLowerCase();
    const add = (icon: string, text: string, hint: string, run: () => void, cls?: string) => {
      const r = el('button', 'row' + (cls ? ' ' + cls : '')) as Row & HTMLButtonElement; r.type = 'button'; r.innerHTML = I[icon]; put(r, el('span', '', text)); if (hint) put(r, el('em', '', hint));
      r.setAttribute('role', 'option'); r.run = run; r.onclick = e => { e.preventDefault(); run(); }; r.onmousemove = () => setActive(rowsNow.indexOf(r)); put(box, r); rowsNow.push(r);
    };
    if (choosing) { drawIconRows(p, qy, add); return; }
    // 言葉の頼みは、入力欄のすぐ下（書いて Enter で頼める）。操作の一覧は、その下（W-noah-eye-4）。
    add('spark', qy ? t('aiWith', { text: $<HTMLInputElement>('#ci').value.trim() }) : t('aiEmpty'), qy ? '↵' : '', () => {
      const v = $<HTMLInputElement>('#ci').value.trim();
      if (!v) { $('#ci').focus(); $('#say').textContent = t('aiNeedText'); return; }
      if (!ask(p, v)) close(true);
    }, 'ai');
    // 開く・押すは、操作の一覧のいちばん上。もう一度その部分を押しても同じ。
    const a = linkOf(p), b = a ? null : pressOf(p);
    if (a) {
      const url = new URL(a.href, location.href), same = url.origin === location.origin;
      const text = same ? t('openHere') : t('openOut', { host: url.host });
      if (!qy || text.toLowerCase().includes(qy)) add(same ? 'go' : 'out', text, same ? shortPath(url) : t('openAgain'), () => { follow(p); }, 'open');
    } else if (b && (!qy || t('use').toLowerCase().includes(qy))) add('press', t('use'), t('openAgain'), () => { pressPart(p); }, 'open');
    for (const k in OPS) { const o = OPS[k]; if (o.when(p) && (!qy || t(o.label).toLowerCase().includes(qy))) add(o.icon, t(o.label), '', () => { o.run(p); if (!o.keep) close(true); }); }
    if (rowsNow.length > 1) box.insertBefore(el('div', 'sep'), rowsNow[1]);
    // 操作の名前をそのまま書いた時は、その操作を選んでおく（頼みにしない）。
    const named = active === 0 && qy ? rowsNow.findIndex((r, i) => i > 0 && r.querySelector('span')?.textContent?.toLowerCase() === qy) : -1;
    setActive(named > 0 ? named : Math.min(active, rowsNow.length - 1));
  }
  function setActive(i: number) { active = Math.max(0, i); rowsNow.forEach((r, j) => r.setAttribute('aria-selected', String(j === active))); }
  let through = 0;
  function open(p: EyePart, x?: number, y?: number) {
    if (editing) commitEdit(false);
    suggest = null; choosing = false;
    picked = p; active = 0; const ci = $<HTMLInputElement>('#ci'); ci.value = ''; ci.placeholder = t('placeholder', { name: p.name || kindOf(p) });
    $('#mk').textContent = kindOf(p); const ms = $<HTMLAnchorElement>('#ms'); ms.textContent = p.src + ' ↗'; ms.href = EYE_REPO + p.src.replace(/^≈ /, ''); $('#say').textContent = p.type !== 'page' && eyePartLock(p, 'rename') ? t('lockedPart') : '';
    drawRows(); const c = $('#cmd'); c.hidden = false; c.style.animation = 'none'; void c.offsetWidth; c.style.animation = '';
    /* keep the part you picked in view: beside a tall part, under a short one, at the pointer for the page */
    const w = c.offsetWidth, h = c.offsetHeight, r = p.el.getBoundingClientRect(), fitX = (v: number) => Math.max(12, Math.min(v, innerWidth - w - 12)), fitY = (v: number) => Math.max(56, Math.min(v, innerHeight - h - 12));
    let left: number, top: number;
    if (p.type === 'page') { left = fitX((x ?? innerWidth / 2) - 28); top = fitY((y ?? 120) + 18); }
    else if (r.height > 150 && r.width < innerWidth * .5) { left = r.right + 14 + w <= innerWidth - 12 ? r.right + 14 : r.left - 14 - w >= 12 ? r.left - 14 - w : fitX((x || r.left) - 28); top = fitY(Math.max(r.top, 56)); }
    else { left = fitX(r.left); top = r.bottom + 10 + h <= innerHeight - 12 ? Math.max(56, r.bottom + 10) : fitY(r.top - h - 10); }
    if (innerWidth > 700) { c.style.left = left + 'px'; c.style.top = top + 'px'; c.style.transformOrigin = (left > r.left ? '0' : '100%') + ' 20px'; }
    else {
      c.style.left = c.style.top = ''; const room = innerHeight - h - 56;
      // スマホ: バーが下から出る間は、頁の下に余白を足す（一覧の最後の部分でも、バーの上へ送れる）。
      // 送るのは 2 回押しの間（DOUBLE_PRESS_MS）の後。すぐ 2 回目を押した人は、同じ所を押せる。
      R.setAttribute('data-eye-bar', '');
      // 送る先は、帯と、貼り付いたサイトの頭の帯の下（その上に送ると、部分が頭の帯に隠れる）。
      const below = () => { const hd = doc.querySelector('header[data-public-navigation]'); const hb = hd && getComputedStyle(hd).position !== 'static' ? hd.getBoundingClientRect().bottom : 0; return Math.max(56, hb + 8); };
      const top = below();
      if (p.type !== 'page' && p.type !== 'bar' && p.type !== 'header' && !p.el.closest('header[data-public-navigation]') && getComputedStyle(p.el).position !== 'fixed' && (r.top < top || r.top + Math.min(r.height, room) > innerHeight - h - 8)) {
        const was = p.el;
        window.setTimeout(() => { if (picked?.el !== was || $('#cmd').hidden) return; const now = was.getBoundingClientRect(), edge = below(), keys = parseFloat(host.style.getPropertyValue('--kb')) || 0, high = $('#cmd').offsetHeight + keys; if (now.top < edge || now.top + Math.min(now.height, Math.max(0, innerHeight - high - 56)) > innerHeight - high - 8) scrollBy({ top: now.top - edge, behavior: still ? 'auto' : 'smooth' }); }, DOUBLE_PRESS_MS);
      }
      // 文字の板が出ると、バーが上がる。2 回押しの間は、バーが押す所をさえぎらない（2 回目は、下の部分に届く）。
      c.style.pointerEvents = 'none'; window.clearTimeout(through); through = window.setTimeout(() => { c.style.pointerEvents = ''; }, DOUBLE_PRESS_MS);
    }
    // 押した直後から書ける（スマホも）。焦点は、押した動きの中で移す（後からでは、文字の板が出ない端末がある）。スマホの案内の途中だけは、案内の札を隠さないように移さない。
    if (innerWidth > 700 || !tour.on) ci.focus({ preventScroll: true });
    place(); drawTree();
  }
  function close(keepSel?: boolean) {
    if (editing) commitEdit(false);
    suggest = null; choosing = false;
    $('#cmd').hidden = true; const was = picked; R.removeAttribute('data-eye-bar');
    if (!keepSel) picked = null;
    else window.setTimeout(() => { if (picked === was && $('#cmd').hidden) { picked = null; place(); drawTree(); } }, 900);
    place(); drawTree();
  }
  $('#ci').addEventListener('input', () => { suggest = null; if (editing) preview($<HTMLInputElement>('#ci').value.replace(/\s+/g, ' ').trim()); active = 0; drawRows(); place(); });
  $('#ci').addEventListener('keydown', e => {
    if (e.key === 'ArrowDown') { e.preventDefault(); setActive((active + 1) % rowsNow.length); }
    else if (e.key === 'ArrowUp') { e.preventDefault(); setActive((active - 1 + rowsNow.length) % rowsNow.length); }
    else if (e.key === 'Enter') { /* Safari の日本語入力は、変換を決める Enter を keyCode 229 でだけ知らせる */ const legacy = e as unknown as { keyCode?: number }; if (!(e.isComposing || legacy.keyCode === 229)) { e.preventDefault(); rowsNow[active]?.click(); } }
    else if (e.key === 'Escape') { e.preventDefault(); if (editing) { commitEdit(false); if (picked) open(picked); } else close(); }
    e.stopPropagation();
  });

  /* ── outlines follow the real elements ── */
  function outline(box: HTMLElement, p: EyePart | null) {
    if (!p || !mode || !p.el.isConnected || !shown(p.el) || p.type === 'page') { box.style.display = 'none'; return; }
    const r = p.el.getBoundingClientRect(), top = Math.max(r.top, 46);
    box.style.display = 'block'; box.style.left = r.left + 'px'; box.style.top = top + 'px'; box.style.width = r.width + 'px'; box.style.height = Math.max(0, r.bottom - top) + 'px';
    box.classList.toggle('low', top < 72); if (box.firstChild) box.firstChild.textContent = label(p);
  }
  function place() { outline($('#sel'), picked); outline($('#hov'), !tour.on && hovered && (!picked || hovered.el !== picked.el) ? hovered : null); if (tour.on) placeTour(true); }
  on(window, 'scroll', () => requestAnimationFrame(place), { passive: true, capture: true });
  on(window, 'resize', () => requestAnimationFrame(place));
  onDoc('mousemove', e => { if (!mode || tour.on) return; const target = e.target as Element; const p = target === host ? null : partOf(target); if ((p && p.el) !== (hovered && hovered.el)) { hovered = p; place(); } }, { passive: true });
  onDoc('mouseleave', () => { hovered = null; place(); });
  let lastPress = { el: null as Element | null, at: 0 };
  /** 押した所が、このサイトの Noah の頁へのリンクなら、その /eye/… の住所（新しいタブ・修飾キー・ダウンロード・別のサイトは null）。 */
  const steerTo = (e: MouseEvent): string | null => {
    if (e.button !== 0 || e.metaKey || e.ctrlKey || e.shiftKey || e.altKey) return null;
    const start = e.composedPath()[0];
    const a = start instanceof Element ? start.closest('a[href]') : null;
    if (!(a instanceof HTMLAnchorElement) || a.closest('#eye-host') || (a.target && a.target !== '_self') || a.hasAttribute('download')) return null;
    const url = new URL(a.href, location.href);
    return url.origin === location.origin && wraps(url.pathname) ? url.pathname + url.search + url.hash : null;
  };
  /** リンクの行き先だけを /eye/… に変える。サイトの押した時の動き（詳細の先読みなど）は、そのまま動かす。 */
  const steer = (e: MouseEvent) => { const to = steerTo(e); if (!to) return false; e.preventDefault(); window.setTimeout(() => options.navigate(to), 0); return true; };
  on(window, 'click', e => {
    if (bypass) { steer(e); return; }
    const target = e.target as Element | null;
    if (!target || target === host) return;
    if (tour.on) {
      const p = partOf(target);
      if (tour.act && p && tour.el && tour.el.contains(target)) { e.preventDefault(); e.stopPropagation(); open(p.el === tour.el ? p : partOf(tour.el) ?? p, e.clientX, e.clientY); tourShow(tour.i + 1); return; }
      // 案内の途中でも、頁を押したら、案内を閉じて押した所を扱う（押しても何も起きない、を作らない。2026-12-14）。
      tourEnd();
    }
    if (!mode) { steer(e); return; } // 訪問者: サイトのまま（住所だけ /eye/… のまま）
    e.preventDefault(); e.stopPropagation();
    const p = partOf(target); if (!p) return;
    // 選んだ部分をもう一度押すと、間が空いても、開く（リンク）か押す（ボタン）。速い 2 回押し・Alt を押しながらも同じ。
    const now = performance.now();
    const selected = !$('#cmd').hidden && picked !== null && picked.el === p.el;
    const again = selected || (lastPress.el === p.el && now - lastPress.at < DOUBLE_PRESS_MS);
    lastPress = { el: p.el, at: now };
    if ((e.altKey || again) && (linkOf(p) || pressOf(p))) { lastPress = { el: null, at: 0 }; act(p); return; }
    open(p, e.clientX, e.clientY);
  }, { capture: true });
  /* Eye の中で進んだ先も Eye のまま（2026-12-14。作業票 304）。サイトのリンクはサイトのまま動かし、
     サイトが自分で扱わなかったリンク（頁を丸ごと読み込む物）だけ、ここで止めて、同じ頁の /eye/… へ進む。
     サイトが自分で進んだ時（Link・router）は、門が /eye/… へ戻す。新しいタブ・別のサイト・ダウンロードは、ブラウザのまま。 */
  const wraps = (path: string) => path === '/noah' || path.startsWith('/noah/') || isEyePath(path) || !!noahShortPageDestination(path);
  on(window, 'click', e => {
    if (e.defaultPrevented || e.button !== 0 || e.metaKey || e.ctrlKey || e.shiftKey || e.altKey) return;
    const start = e.composedPath()[0] as Element | undefined;
    const a = start instanceof Element ? start.closest('a[href]') : null;
    if (!(a instanceof HTMLAnchorElement) || a.closest('#eye-host') || (a.target && a.target !== '_self') || a.hasAttribute('download')) return;
    const url = new URL(a.href, location.href);
    if (url.origin !== location.origin || !wraps(url.pathname)) return;
    e.preventDefault();
    options.navigate(url.pathname + url.search + url.hash);
  });
  /* サイトが自分で頁を丸ごと読み込む時（location.assign など。例: ホームの LLM のタブ）も、同じ頁の /eye/… で開く。
     ブラウザの Navigation API（Chrome・Edge・Safari 26.2 以降）がある時だけ。戻る・進む（traverse）・同じ頁の中の移動・送信は、そのまま。 */
  type NavigateEvent = Event & { navigationType: string; cancelable: boolean; downloadRequest: string | null; formData: FormData | null; destination: { url: string; sameDocument: boolean } };
  const navigation = (window as unknown as { navigation?: EventTarget }).navigation;
  if (navigation?.addEventListener) {
    const onNavigate = (event: Event) => {
      const e = event as NavigateEvent;
      if (e.navigationType === 'traverse' || e.destination.sameDocument || e.downloadRequest !== null || e.formData || !e.cancelable) return;
      const url = new URL(e.destination.url);
      if (url.origin !== location.origin || isEyePath(url.pathname) || !wraps(url.pathname)) return;
      e.preventDefault();
      location.assign(eyeHref(url.pathname + url.search + url.hash, options.audience));
    };
    navigation.addEventListener('navigate', onNavigate);
    cleanups.push(() => navigation.removeEventListener('navigate', onNavigate));
  }
  // 管理者の時は、リンクの中ボタン・新しいタブで開く操作も横取りしない（Ctrl・⌘ を押しながらの押し方は、ブラウザのまま）。
  on(window, 'keydown', e => {
    if (e.key === 'Escape' && tour.on && $('#cmd').hidden) { tourEnd(); return; }
    if (e.key === 'Escape' && !$('#cmd').hidden) close();
    const typing = ((e.composedPath()[0] ?? e.target) as Element | null)?.closest?.('input, textarea, select, [contenteditable]');
    if ((e.metaKey || e.ctrlKey) && e.key === 'z' && mode && store.ops.length && $('#cmd').hidden && !typing) { e.preventDefault(); undoLast(); }
  });

  /* ── panel: changes, structure, spider ── */
  function panel(tab: string) {
    if (tab === 'ops' && role === 'owner' && dev && A.dev) { window.location.assign('/eye/operations'); return; }
    const p = $('#panel'), same = !p.hidden && p.dataset.tab === tab; p.hidden = same; p.dataset.tab = tab;
    $$('[data-tab]').forEach(b => b.setAttribute('aria-pressed', String(b.dataset.tab === tab)));
    ['chg', 'str', 'spi', 'ops', 'key'].forEach(x => { $('#p-' + x).hidden = x !== tab; });
    $('#bChg').setAttribute('aria-pressed', String(!same && tab === 'chg')); $('#bStr').setAttribute('aria-pressed', String(!same && tab !== 'chg'));
    if (!same && tab === 'chg' && role !== 'none') void refresh();
    if (!same) { drawTree(); spider(); if (tab === 'key') drawKeys(); }
    spiderWatch.sync(!same);
    showData(tab, !same);
  }
  const closePanel = () => { $('#panel').hidden = true; $('#bChg').setAttribute('aria-pressed', 'false'); $('#bStr').setAttribute('aria-pressed', 'false'); spiderWatch.sync(); };
  $('#bChg').onclick = () => panel('chg'); $('#bStr').onclick = () => panel('str'); $('#px').onclick = closePanel;
  $$('[data-tab]').forEach(b => { b.onclick = () => { $('#panel').hidden = true; panel(b.dataset.tab ?? 'chg'); }; });
  /** 「運転」のタブは、サーバーの立場の答えが運営者の時だけ作る（R-noah-eye-19）。ほかの人には、名前も出さない。 */
  function drawOperatorTab(before: HTMLElement | null) {
    const known = root.querySelector<HTMLElement>('[data-tab="ops"]'), wanted = role === 'owner' && dev && A.dev;
    if (!wanted) { known?.remove(); return; }
    if (known || !before) return;
    const b = el('button', '', '運転') as HTMLButtonElement; b.type = 'button'; b.dataset.tab = 'ops'; b.setAttribute('aria-pressed', 'false');
    b.onclick = () => panel('ops'); before.parentNode?.insertBefore(b, before);
  }
  /* つながっている Agent（運営者だけ。W-noah-eye-5・R-noah-eye-19）。だれでも開ける「構造」の中ではなく、欄の頭のすぐ下の、別の組: アイコン・名前・つないだ人の数・最後に動いた日。押すと、その Agent の詳細の編集へ。 */
  let connected: EyeConnectedAgents | null = null, connectedAt = -Infinity, connectedOpen = false, connectedTop = 0;
  /** 読み直しの間（候補）。 */
  const CONNECTED_MS = 60_000;
  function drawAgents() {
    const old = root.querySelector('#agents');
    if (role !== 'owner') { if (old) { old.remove(); connected = null; connectedAt = -Infinity; } return; }
    if ($('#panel').hidden) return;
    if (performance.now() - connectedAt > CONNECTED_MS) {
      connectedAt = performance.now();
      void remote.agents().then(found => { if (role === 'owner' && found) { connected = found; drawAgents(); } });
    }
    if (!connected) return;
    const box = el('div', 'tree'); box.id = 'agents'; box.style.cssText = 'flex:none;padding:8px 10px 0';
    const group = el('details', 'agents') as HTMLDetailsElement, list = el('div', 'list'); group.open = connectedOpen;
    group.ontoggle = () => { connectedOpen = group.open; };
    put(group, el('summary', '', t('agentsHead', { n: connected.total })), list);
    if (!connected.agents.length) put(list, el('p', 'note', t('agentsNone')));
    for (const agent of connected.agents) {
      const b = el('button', 'agent') as HTMLButtonElement, words = el('span', 'n'), face = eyeDecidedFace(view.ops, agent.id); b.type = 'button';
      put(words, agent.name || agent.id);
      put(b, swatch(options.iconImage?.(face?.value ?? null, { id: agent.id, name: agent.name, ...face, width: 96, height: 72 })), words,
        el('span', 'f', t('agentsStat', { n: agent.people, day: agent.lastRunAt ? new Date(agent.lastRunAt).toLocaleDateString(A.lang === 'ja' ? 'ja-JP' : 'en-US') : t('never') })));
      b.onclick = () => { close(); closePanel(); options.navigate('/noah/ready/agent?' + new URLSearchParams({ id: agent.id })); };
      put(list, b);
    }
    if (connected.total > connected.agents.length) put(list, el('p', 'note', t('agentsMore', { n: connected.total - connected.agents.length })));
    list.onscroll = () => { connectedTop = list.scrollTop; };
    put(box, group); if (old) old.replaceWith(box); else { const chg = $('#p-chg'); chg.parentNode?.insertBefore(box, chg); }
    list.scrollTop = connectedTop;
  }
  function drawTree() {
    drawAgents();
    if ($('#panel').hidden || $('#p-str').hidden) return; const tr = $('#tree'); tr.textContent = '';
    for (const p of eyeAllParts(page, t, doc, shown)) {
      const b = el('button', p.el.closest('[' + EYE_HIDDEN_ATTRIBUTE + ']') ? 'gone' : '') as HTMLButtonElement; b.type = 'button'; b.style.setProperty('--d', String(p.d));
      if (picked && picked.el === p.el) b.setAttribute('aria-current', 'true');
      const n = el('span', 'n'); put(n, el('small', '', kindOf(p)), p.name || ''); put(b, n); if (p.d < 2 || p.lead) put(b, el('span', 'f', p.src));
      b.onmouseenter = () => { hovered = p; place(); };
      b.onclick = () => { if (p.type !== 'page') p.el.scrollIntoView({ block: 'center', behavior: still ? 'auto' : 'smooth' }); window.setTimeout(() => open(p), still || p.type === 'page' ? 0 : 380); };
      put(tr, b);
    }
  }
  function spider() {
    if ($('#panel').hidden) { drawSpiderMark(0); return; } // 欄を閉じたまま頁を移った時: 前の頁の数を残さない
    const found = eyeSpider(doc, location.origin);
    drawSpiderMark(found.reduce((sum, [, , , trouble]) => sum + trouble, 0));
    if ($('#p-spi').hidden) return; const c = $('#chk'); c.textContent = '';
    const row = (ok: boolean, tx: string, v: string | number) => { const li = el('li', ok ? '' : 'warn'); put(li, el('b', '', ok ? '✓' : '!'), el('span', '', tx), el('em', '', String(v))); put(c, li); };
    found.forEach(([ok, k, v]) => row(ok, t(k), v));
    row(true, t('spHidden'), doc.querySelectorAll('[' + EYE_HIDDEN_ATTRIBUTE + ']').length); row(true, t('spMine'), store.ops.length); row(true, t('spSpider'), 0);
  }
  /* Spider は、横の欄が開いている間だけ見張る（W-noah-eye-6）。見るのは頁の部品だけで、見ている人の動きは見ない。決め方は lib/eye/spider-watch.ts。 */
  let spiderTrouble = 0;
  function drawSpiderMark(trouble = spiderTrouble) {
    spiderTrouble = trouble;
    const mark = spiderMark(trouble, spiderWatch.running()), box = $('#spMark');
    box.classList.toggle('run', mark.moving);
    box.setAttribute('aria-label', mark.count ? t('spMark', { n: mark.count }) : t(mark.moving ? 'spMarkQuiet' : 'spider')); // まだ見ていない時に「確かめる所はありません」と言わない
    $('#nSpi').textContent = mark.count;
  }
  const calm = matchMedia('(prefers-reduced-motion: reduce)');
  const spiderWatch = createSpiderWatch({
    state: () => ({ open: !$('#panel').hidden, visible: doc.visibilityState === 'visible', still: calm.matches }),
    count: () => spider(),
    changed: () => drawSpiderMark(),
    observe: onChange => {
      // Eye の部品は shadow root の中なので、ここには入らない（自分で描いた物で、数え直しが続かない）。
      const observer = new MutationObserver(onChange);
      observer.observe(doc.body, { childList: true, subtree: true, attributes: true, attributeFilter: ['src', 'href', 'data-painted', EYE_HIDDEN_ATTRIBUTE] });
      return () => observer.disconnect();
    },
    setTimer: (run, ms) => window.setTimeout(run, ms),
    clearTimer: id => window.clearTimeout(id),
  });
  const spiderSync = () => spiderWatch.sync();
  onDoc('visibilitychange', spiderSync);
  calm.addEventListener('change', spiderSync);
  cleanups.push(() => { calm.removeEventListener('change', spiderSync); spiderWatch.stop(); });
  drawSpiderMark();
  const clip = (text: string, ok: () => void, fail: () => void) => { if (navigator.clipboard?.writeText) navigator.clipboard.writeText(text).then(ok, fail); else fail(); };
  $('#bUndo').onclick = undoLast;
  $('#bPub').onclick = () => { void publishNow(); };
  $('#bReset').onclick = () => { store.clear(); place(); toast(t('allBack'), false); };
  const changesText = () => t('copyHead') + '\n\n' + store.ops.map(op => '- ' + changeLabel(op) + ': ' + say(op) + (op.type === 'request' ? t('reqMark') : '')).join('\n');
  $('#bCopy').onclick = () => {
    const tx = changesText();
    const done = (ok: boolean) => { $('#note').textContent = ok ? t('copied') : t('copyFail'); };
    clip(tx, () => done(true), () => done(false));
  };

  /* ── developer: the change list as a work ticket a coding agent can act on without seeing the page ── */
  function ticket() {
    const d = new Date(), z = (v: number) => String(v).padStart(2, '0'), when = d.getFullYear() + '-' + z(d.getMonth() + 1) + '-' + z(d.getDate()) + ' ' + z(d.getHours()) + ':' + z(d.getMinutes());
    const ch = store.ops.filter(op => op.type !== 'request'), rq = store.ops.filter(op => op.type === 'request'), C = t('colon'), L: string[] = [];
    const head = (op: EyeOp, i: number) => (i + 1) + '. ' + t('tkPart', { kind: t('kind.' + op.kind), name: op.type === 'rename' ? op.before || op.name : op.name });
    const where = (op: EyeOp) => op.page === '*' ? '*' : location.origin + op.page;
    L.push('# ' + t('tkTitle'), '', '- ' + t('tkMade') + C + when, '- ' + t('tkPage') + C + t('tkPageVal', { page: location.origin + page }), '- ' + t('tkRepo') + C + 'https://github.com/iceiceice999/rock (main)', '', '## ' + t('tkChanges', { n: ch.length }), '');
    if (!ch.length) L.push(t('tkNoChanges'));
    ch.forEach((op, i) => {
      const what = op.type === 'rename' || op.type === 'describe' ? q(op.before ?? '') + ' → ' + q(op.value ?? '')
        : op.type === 'hide' ? t('shown') + ' → ' + t('hidden')
        : op.type === 'layout' ? (op.before && op.before !== 'auto' ? op.before : t('cols.auto')) + ' → ' + (Number(op.value) ? t('cols.n', { n: op.value ?? '' }) : t('cols.auto'))
        : op.type === 'appearance' ? t('ap.' + op.before) + ' → ' + t('ap.' + op.value) : say(op);
      L.push(head(op, i) + ' — ' + t(opName(op)), '   - ' + t('tkWhat') + C + what, '   - ' + t('tkWhere') + C + where(op), '   - ' + t('tkFile') + C + '`' + op.src + '`');
    });
    L.push('', '## ' + t('tkReqs', { n: rq.length }), '');
    if (!rq.length) L.push(t('tkNoReqs'));
    rq.forEach((op, i) => L.push(head(op, i), '   - ' + t('tkAsked') + C + q(op.value ?? ''), '   - ' + t('tkWhere') + C + where(op), '   - ' + t('tkFile') + C + '`' + op.src + '`'));
    L.push('', '## ' + t('tkRules'), '', '- ' + t('tkRule1'), '- ' + t('tkRule2'), '- ' + t('tkRule3'), '');
    return L.join('\n');
  }
  if (dev) $('#bTicket').onclick = () => { const done = (ok: boolean) => { $('#note').textContent = ok ? t('ticketDone') : t('copyFail'); }; clip(ticket(), () => done(true), () => done(false)); };

  /* ── admin / visitor, exit ── */
  function setMode(onAdmin: boolean) {
    mode = onAdmin; R.toggleAttribute('data-eye-on', onAdmin);
    $('#mAdm').setAttribute('aria-pressed', String(onAdmin)); $('#mVis').setAttribute('aria-pressed', String(!onAdmin));
    $('#hint').textContent = onAdmin ? t('hint') : t('hintVisitor'); $('#bChg').hidden = $('#bStr').hidden = !onAdmin;
    if (!onAdmin) { if (tour.on) tourEnd(); close(); closePanel(); hovered = null; }
    $('#bTour').hidden = !onAdmin; $('#bNormal').hidden = onAdmin || !options.openNormal; place();
  }
  $('#mAdm').onclick = () => setMode(true); $('#mVis').onclick = () => setMode(false);
  $('#bExit').onclick = () => options.exit();
  $('#bNormal').onclick = () => options.openNormal?.();

  /* ── the tour: a welcome card, steps that point at parts by key, a closing card. The words come from the audience. ── */
  const steps = (): EyeTourStep[] => [{ ...A.welcome, mid: true }, ...A.steps, { ...A.closing, mid: true }];
  const tipEl = $('#tip'), spot = $('#spot'), small = () => innerWidth <= 700;
  function tourShow(i: number) {
    if (!mode) setMode(true);
    const TOUR = steps(), s = TOUR[i], last = i === TOUR.length - 1; Object.assign(tour, { on: true, i, act: !!s.act }); hovered = null; R.setAttribute('data-eye-tour', '');
    if (!s.bar && !$('#cmd').hidden) close();
    if (s.panel) { $('#panel').hidden = true; panel(s.panel); } else if (!$('#panel').hidden) closePanel();
    let tg: Element | null = null;
    if (s.bar) { if ($('#cmd').hidden && s.part) { const c = eyeTourTarget(s.part, doc, shown); const p = c ? partOf(c) : null; if (p) open(p); } tg = $('#cmd').hidden ? null : $('#cmd'); }
    else if (s.panel) tg = $('#panel'); else if (s.part) tg = eyeTourTarget(s.part, doc, shown);
    tour.el = tg; tour.page = !!(tg && !s.bar && !s.panel);
    // この頁に指す部品が無い時（ホーム以外）は、真ん中の札にする。押す歩みも、押さずに進める。
    const mid = !!s.mid || !tg; if (!tg) tour.act = false;
    $('#tEye').textContent = s.eye; $('#tH').textContent = s.h; $('#tB').innerHTML = honest(s.html); $('#tDots').innerHTML = TOUR.map((_, j) => '<i' + (j === i ? ' class="on"' : '') + '></i>').join('');
    $('#tNext').textContent = s.next || t('next'); $('#tBack').textContent = t('back'); $('#tBack').hidden = i === 0; $('#tSkip').hidden = last; $('#tSkip').textContent = s.skip || t('skip');
    tipEl.hidden = false; tipEl.classList.toggle('mid', mid); tipEl.classList.toggle('top', small() && !!(s.bar || s.panel)); spot.style.display = 'block';
    if (tour.page && tg) { const r = tg.getBoundingClientRect(), want = small() ? 60 : 150, room = innerHeight - (small() ? 300 : 40); if (r.top < want - 20 || r.top + Math.min(r.height, 240) > room) scrollBy({ top: r.top - want, behavior: still ? 'auto' : 'smooth' }); }
    placeTour(false); window.setTimeout(() => { if (tour.on && tour.i === i) placeTour(false); }, 380); $('#tNext').focus({ preventScroll: true });
  }
  function placeTour(fast: boolean) {
    const tg = tour.el, r0 = tg?.getBoundingClientRect(); spot.classList.toggle('fast', fast); tipEl.classList.toggle('fast', fast);
    if (!tg || !r0 || tipEl.classList.contains('mid') || !r0.width) { spot.classList.add('none'); if (tipEl.classList.contains('mid') || small()) tipEl.style.left = tipEl.style.top = ''; return; }
    const pad = tour.page ? 6 : 4, r = { left: Math.max(4, r0.left - pad), top: Math.max(4, r0.top - pad), right: Math.min(innerWidth - 4, r0.right + pad), bottom: Math.min(innerHeight - 4, r0.bottom + pad) };
    spot.classList.remove('none'); spot.style.left = r.left + 'px'; spot.style.top = r.top + 'px'; spot.style.width = Math.max(0, r.right - r.left) + 'px'; spot.style.height = Math.max(0, r.bottom - r.top) + 'px';
    if (small()) { tipEl.style.left = tipEl.style.top = ''; return; }
    const w = tipEl.offsetWidth, h = tipEl.offsetHeight, fy = (v: number) => Math.max(56, Math.min(v, innerHeight - h - 12)), fx = (v: number) => Math.max(12, Math.min(v, innerWidth - w - 12)); let x: number, y: number;
    if (r.right + 16 + w <= innerWidth - 12) { x = r.right + 16; y = fy(r.top); }
    else if (r.left - 16 - w >= 12) { x = r.left - 16 - w; y = fy(r.top); }
    else if (r.bottom + 14 + h <= innerHeight - 12) { x = fx(r.left); y = r.bottom + 14; }
    else if (r.top - 14 - h >= 56) { x = fx(r.left); y = r.top - 14 - h; }
    else { x = innerWidth - w - 24; y = innerHeight - h - 24; }
    tipEl.style.left = x + 'px'; tipEl.style.top = y + 'px';
  }
  function tourEnd() { tour.on = false; tour.el = null; tipEl.hidden = true; spot.style.display = 'none'; R.removeAttribute('data-eye-tour'); if (!$('#cmd').hidden) close(); if (!$('#panel').hidden) closePanel(); place(); }
  function tourNext() { const s = steps()[tour.i]; if (tour.i === steps().length - 1) return tourEnd(); if (s.act && tour.el) { const p = partOf(tour.el); if (p) open(p); } tourShow(tour.i + 1); }
  $('#tNext').onclick = tourNext; $('#tBack').onclick = () => tourShow(Math.max(0, tour.i - 1)); $('#tSkip').onclick = tourEnd; $('#bTour').onclick = () => tourShow(0);

  /* ── developer: see what another audience sees, in place (its language, welcome card and tour) ── */
  function previewAudience(k: EyeAudience) { const a = pool[k]; if (!a || a === A) return; if (tour.on) tourEnd(); close(); closePanel(); applyAudience(a); paint(); setMode(true); drawLog(); drawSpiderMark(); tourShow(0); }
  if (dev) { $$('[data-aud]').forEach(b => { b.onclick = () => previewAudience(b.dataset.aud as EyeAudience); }); $<HTMLSelectElement>('#pvs').onchange = () => previewAudience($<HTMLSelectElement>('#pvs').value as EyeAudience); }

  /* ── sticky header under the strip, the phone keyboard ── */
  R.setAttribute(EYE_ROOT_ATTRIBUTE, '');
  const fitHeader = () => { const hd = doc.querySelector('header[data-public-navigation]'); R.toggleAttribute('data-eye-stick', !!hd && getComputedStyle(hd).position === 'sticky'); };
  fitHeader(); on(window, 'resize', fitHeader);
  /* ほかの貼り付く物（詳細の題名・目次など）も、帯の分（44px）だけ下げる。頁の中の、画面に貼り付く物だけ（中で動く箱の中の物は、そのまま）。
     重いので、最初・頁の移動・部品が増えた時に、1.5 秒に 1 回まで。出る時に元に戻す。 */
  const STRIP = 44, stuck = new Map<HTMLElement, { value: string; priority: string; wrote: string }>();
  const scrollsInside = (el: Element) => { for (let n = el.parentElement; n && n !== doc.body; n = n.parentElement) { const o = getComputedStyle(n).overflowY; if (o === 'auto' || o === 'scroll' || o === 'hidden') return true; } return false; };
  function shiftSticky() {
    for (const [el, memo] of stuck) if (!el.isConnected || el.style.getPropertyValue('top') !== memo.wrote) stuck.delete(el);
    const walker = doc.createTreeWalker(doc.body, NodeFilter.SHOW_ELEMENT);
    for (let n = walker.nextNode() as HTMLElement | null; n; n = walker.nextNode() as HTMLElement | null) {
      if (n === host) { const next = walker.nextSibling() as HTMLElement | null; if (!next) break; n = next; }
      if (stuck.has(n) || n.matches('header[data-public-navigation]')) continue;
      const cs = getComputedStyle(n);
      if (cs.position !== 'sticky' || cs.top === 'auto' || scrollsInside(n)) continue;
      const wrote = `calc(${cs.top} + ${STRIP}px)`;
      stuck.set(n, { value: n.style.getPropertyValue('top'), priority: n.style.getPropertyPriority('top'), wrote });
      n.style.setProperty('top', wrote, 'important');
      if (n.style.getPropertyValue('top') !== wrote) stuck.set(n, { ...stuck.get(n)!, wrote: n.style.getPropertyValue('top') });
    }
  }
  let stickyTimer = 0, stickyAt = 0;
  const stickySoon = () => { if (stickyTimer) return; stickyTimer = window.setTimeout(() => { stickyTimer = 0; stickyAt = performance.now(); watch.observer?.disconnect(); try { shiftSticky(); } finally { watch.observer?.takeRecords(); observe(); } }, Math.max(150, 1500 - (performance.now() - stickyAt))); };
  stickySoon();
  cleanups.push(() => { clearTimeout(stickyTimer); for (const [el, memo] of stuck) if (el.isConnected && el.style.getPropertyValue('top') === memo.wrote) { if (memo.value) el.style.setProperty('top', memo.value, memo.priority); else el.style.removeProperty('top'); } stuck.clear(); });
  if (window.visualViewport) {
    const vv = window.visualViewport, kb = () => host.style.setProperty('--kb', Math.max(0, Math.round(innerHeight - vv.height - vv.offsetTop)) + 'px');
    vv.addEventListener('resize', kb); vv.addEventListener('scroll', kb); cleanups.push(() => { vv.removeEventListener('resize', kb); vv.removeEventListener('scroll', kb); });
  }
  setMode(true); drawLog();
  if (eyeIsDetail(page)) { lastDetail = eyeNormalHref(location.pathname, location.search); try { sessionStorage.setItem(DETAIL_MEMO, lastDetail); } catch { /* 同上 */ } }
  void refresh();

  /* ── the opening: a small door, a key that goes into its keyhole, and then the viewer passes through the keyhole ── */
  let door: KeyholeDoor | null = null;
  if (options.door) {
    let ended = false;
    const done = () => { if (ended) return; ended = true; removeEventListener('keydown', anyKey, true); root.querySelector('#dskip')?.remove(); tourShow(0); };
    /* developers: any key, or the small Skip, ends the opening at once */
    const skip = () => { if (ended) return; door?.dispose(); done(); };
    function anyKey() { if (dev && !ended) skip(); }
    if (dev) { addEventListener('keydown', anyKey, true); $('#dskip').onclick = e => { e.stopPropagation(); skip(); }; }
    cleanups.push(() => { removeEventListener('keydown', anyKey, true); door?.dispose(); });
    try { door = makeKeyholeDoor(root, { caption: A.door, autoEnterMs: 9000, still, onDone: done }); } catch { done(); }
    /* the opening focuses itself so Enter works at once; a pointer press takes that focus away again (no ring after a mouse or touch entry) */
    const quiet = (e: Event) => { if (ended) { root.removeEventListener('pointerdown', quiet, true); return; } const a = root.activeElement; if (a && a.contains(e.target as Node)) (a as HTMLElement).blur(); };
    root.addEventListener('pointerdown', quiet, true);
  }

  return {
    navigated(next: string) {
      if (next === path) return;
      path = next; page = eyePageOf(next);
      if (eyeIsDetail(page)) { lastDetail = eyeNormalHref(location.pathname, location.search); try { sessionStorage.setItem(DETAIL_MEMO, lastDetail); } catch { /* 覚えられない端末では、最初のカードを出す */ } }
      if (tour.on) tourEnd();
      close(); picked = null; hovered = null; lastPress = { el: null, at: 0 };
      if (options.publish) { published = []; followPublished(); }
      applyNow(); fitHeader(); stickySoon(); drawLog(); drawTree(); spider(); place(); drawPages(); window.setTimeout(drawPages, 2000);
    },
    stop() {
      while (cleanups.length) { try { cleanups.pop()?.(); } catch { /* 外す時の失敗は、ほかの片付けを止めない */ } }
      host.remove(); pageStyle.remove();
      for (const name of [EYE_ROOT_ATTRIBUTE, 'data-eye-on', 'data-eye-stick', 'data-eye-tour', 'data-eye-bar']) R.removeAttribute(name);
      doc.querySelectorAll('[data-eye-k]').forEach(e => e.removeAttribute('data-eye-k'));
    },
  };
}
