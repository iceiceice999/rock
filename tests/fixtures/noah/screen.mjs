import * as noahbotnotice from '../../../lib/noah-bot-notice.ts';
import * as noahreadyview from '../../../lib/noah-ready-view.ts';
import * as noahaskview from '../../../lib/noah-ask-view.ts';
import * as noahform from '../../../lib/noah-form.ts';
import * as toolCatalog from '../../../lib/catalog.ts';
import * as workspace from '../../../lib/noah-workspace.ts';
import * as eveParticipant from '../../../lib/noah-eve-participant.ts';
import * as evePc from '../../../lib/eve-pc.ts';
import * as eveCreatorBook from '../../../lib/eve-creator-book.ts';
import * as eveCreatorOperator from '../../../lib/eve-creator-operator.ts';
import * as eveCreatorRouting from '../../../lib/eve-creator-routing.ts';
import * as eveCreatorIntake from '../../../lib/eve-creator-intake.ts';
import * as eveCreatorDevice from '../../../lib/eve-creator-device.ts';
import * as eveGameWorld from '../../../lib/eve-game-world.ts';
import * as eveGameWorldView from '../../../lib/eve-game-world-view.ts';
import * as eveGameTrials from '../../../lib/eve-game-trials.ts';
import * as eveGameProject from '../../../lib/eve-game-project.ts';
import * as eveGamePackage from '../../../lib/eve-game-package.ts';
import * as eveGamePreview from '../../../lib/eve-game-preview.ts';
import * as eveGameEngine from '../../../lib/eve-game-engine.ts';
import * as eveLocalChat from '../../../lib/eve-chat-local.ts';
import * as eveSupportActions from '../../../lib/eve-support-actions.ts';
import * as eveExtractUI from '../../../lib/eve-extract-ui.ts';
import * as eveBrowserWork from '../../../toolkits/eve-local-noah/site.mjs';
import * as eveConsent from '../../../lib/eve-unfiltered-consent.ts';
import * as eveBrowser from '../../../lib/eve-in-browser.ts';
import * as telegramDevice from '../../../lib/eve-telegram-device-client.ts';
import * as telegramPool from '../../../lib/eve-telegram-pool-client.ts';
import * as noahHands from '../../../lib/noah-hands.ts';
import * as registrationContract from '../../../lib/noah-registration-contract.ts';
import * as identityPermit from '../../../lib/noah-identity-permit.ts';
import { memorySigner } from './signer.mjs';
import * as profileUnlocks from '../../../lib/noah-profile-unlocks.ts';
import * as earningVenues from '../../../lib/noah-earning-venues.ts';
import * as noahAllowance from '../../../lib/noah-allowance.ts';
import * as modelCatalog from '../../../lib/noah-model-catalog.mjs';
import * as eveModelSource from '../../../lib/eve-model-source.ts';
import * as eveWebRouting from '../../../lib/eve-web-routing.ts';
import * as eveBrowserSession from '../../../lib/eve-browser-session.ts';
import { hasPersonalMarks } from '../../../lib/eve-rules.ts';
import * as evePersonalBuild from '../../../lib/eve-personal-build.ts';
import * as eveCrew from '../../../lib/eve-crew.ts';
import * as eveEngineReason from '../../../lib/eve-engine-reason.ts';
import * as eveStepEngine from '../../../lib/eve-step-engine.ts';
import * as eveDesignUsage from '../../../lib/eve-design-usage.ts';
import * as eveShelfNotice from '../../../lib/eve-shelf-notice.ts';
import * as eveShelfSelect from '../../../lib/eve-shelf-select.ts';
import * as collection from '../../../lib/noah-collection.ts';
import * as importParts from '../../../lib/noah-intake-import-parts.ts';
import * as operationLabels from '../../../lib/noah-operation-labels.ts';
import * as currencyFormat from '../../../lib/currency-format.ts';
// 画面の部品（components/*.tsx）を、ブラウザなしで動かす台。
// 部品のファイルを TypeScript で JS に直し、小さな React の代わり（関数の部品を入れ子で描く・useState・useRef・useEffect を、木の中の場所ごとに持つ）で動かす。
// fetch・sessionStorage・location・時計（setTimeout・setInterval）は、試験が渡す物。見た目（CSS）は確かめない。確かめるのは、出る文・押せる物・送る要求。
import * as agentCharacter from '../../../lib/noah-agent-character.ts';
import * as pins from '../../../lib/noah-pins.ts';
import * as workPanelsLib from '../../../lib/noah-work-panels.ts';
import * as panelExportLib from '../../../lib/noah-panel-export.ts';
import * as pinVideo from '../../../lib/noah-pin-video.ts';
import * as pinScene from '../../../lib/noah-pin-scene.ts';
import * as homeVideoPins from '../../../lib/noah-home-video-pins.ts';
import * as shelfScenes from '../../../lib/noah-pin-scenes-shelf.ts';
import * as readyView from '../../../lib/noah-ready-view.ts';
import * as navigation from '../../../lib/noah-navigation.ts';
import * as linkVia from '../../../lib/noah-link-via.ts';
import * as linkPaste from '../../../lib/noah-link-paste.ts';
import * as detailShare from '../../../lib/noah-detail-share.ts';
import * as featuredCards from '../../../lib/noah-featured-cards.ts';
import * as publicOrigin from '../../../lib/noah-public-origin.ts';
import * as referralShare from '../../../lib/noah-referral-share.ts';
import * as agentShare from '../../../lib/noah-agent-share.ts';
import { existsSync, readFileSync } from 'node:fs';
import * as theaterFilms from '../../../lib/noah-theater-films.ts';
import { createContext, runInContext } from 'node:vm';
import ts from 'typescript';
import { noahTranslate } from '../../../lib/noah-i18n.ts';
import * as resultPresentation from '../../../lib/noah-result-presentation.ts';
import * as eveSourcedDraft from '../../../lib/eve-sourced-draft.ts';
import * as resultMedia from '../../../lib/noah-result-media.ts';
import * as workView from '../../../lib/noah-work-view.ts';
import * as profileLinks from '../../../lib/noah-profile-links.ts';
import * as profileContract from '../../../lib/noah-profile-contract.ts';
import * as trustRules from '../../../lib/noah-trust.ts';
import * as trustText from '../../../lib/noah-i18n-trust.ts';
import * as profileAgentView from '../../../lib/noah-profile-agent-view.ts';
import * as noahPublicationForm from '../../../lib/noah-publication-form.ts';
import * as explanation from '../../../lib/noah-agent-explanation.ts';
import * as shelfContract from '../../../lib/noah-shelf.ts';
import * as stepGraph from '../../../lib/noah-steps.ts';
import * as noahPageRoutes from '../../../services/sky-web/noah-page-routes.mjs';
// 願いの入口（docs/services/noah-wish.md）。通信も保存もしない、決まった式だけの lib なので、本物をそのまま渡す。
import * as wishReading from '../../../lib/noah-wish.ts';
import * as wishCast from '../../../lib/noah-wish-cast.ts';
import * as wishInstant from '../../../lib/noah-wish-instant.ts';
import * as wishStore from '../../../lib/noah-wish-store.ts';
import * as wishVoice from '../../../lib/noah-wish-voice.ts';
import * as eveSoniox from '../../../lib/eve-soniox.ts';
import * as eveDictation from '../../../lib/eve-dictation.ts';
import * as voiceBuild from '../../../lib/eve-voice-build.ts';
import * as liveVoice from '../../../lib/eve-live-voice.ts';
import * as voiceWork from '../../../lib/eve-voice-work.ts';
import * as eveWhisper from '../../../lib/eve-whisper.ts';
import * as eveVoiceLanguage from '../../../lib/eve-voice-language.ts';
import * as eveVoiceContext from '../../../lib/eve-voice-context.ts';
import * as characterFaces from '../../../lib/noah-character.ts';
// ホームの数（docs/noah/spec-250-first-look.md の 5 章）。通信も保存もしない、決まった式だけの lib なので、本物をそのまま渡す。
import * as homeSignals from '../../../lib/noah-home-signals.ts';
import * as characterLife from '../../../lib/noah-life.ts';
// 種族の顔と、家系図の顔（docs/noah/agent-species.md）。どちらも決まった式だけなので、本物をそのまま渡す。
import * as speciesFaces from '../../../lib/noah-species.ts';
import * as lineageCast from '../../../lib/noah-lineage-cast.ts';
import * as engineeringEve from '../../../lib/noah-engineering-eve.ts';
import * as noahHandoff from '../../../lib/noah-handoff.ts';
import * as noahHandsRegistration from '../../../lib/noah-hands-registration.ts';
// Pain/SNS の no-match 表示が共有する純粋な入口判定を、カスタム画面台でも実物のまま渡す。
import * as makeEntry from '../../../lib/noah-make-entry.ts';
// X likes settings only reads the consent constant in the screen; keep the
// exact pure module available to the harness instead of inventing a fixture.
import * as xLikes from '../../../lib/noah-x-likes.ts';
// task 176/177 のホーム・設定・周期表が既存の画面試験台で使う純粋な部品。
import * as noahNeedConcepts from '../../../lib/noah-need-concepts.ts';
import * as noahNeedEmbed from '../../../lib/noah-need-embed.ts';
import * as noahNeedEngine from '../../../lib/noah-need-engine.ts';
import * as noahNeedModel from '../../../lib/noah-need-model.ts';
import * as noahNeedRoute from '../../../lib/noah-need-route.ts';
import * as noahNeedSources from '../../../lib/noah-need-sources.ts';
import * as noahNeedStore from '../../../lib/noah-need-store.ts';
import * as eveNeedCells from '../../../lib/eve-need-cells.ts';
import * as eveActionGap from '../../../lib/eve-action-gap.ts';
import * as eveActionAgent from '../../../lib/eve-action-agent.ts';
import * as eveNeedOffer from '../../../lib/eve-need-offer.ts';
import * as evePainIntake from '../../../lib/eve-pain-intake.ts';
// 予測市場の詳細の式（task 276。通信も保存もしない）。本物をそのまま渡す。
import * as marketView from '../../../lib/noah-market-view.ts';
// Agent の詳細の「SNS で使う」（W-eve-sns-extension-10。通信も保存もしない）。本物をそのまま渡す。
import * as snsAgent from '../../../lib/noah-sns-agent.ts';

const ROOT = new URL('../../../', import.meta.url);
const noahNeedCards = JSON.parse(readFileSync(new URL('../../../data/noah-part-cards.json', import.meta.url), 'utf8'));
const noahNeedVectors = JSON.parse(readFileSync(new URL('../../../data/noah-part-card-vectors.json', import.meta.url), 'utf8'));
const Fragment = Symbol('Fragment');
const jsx = (type, props, key) => ({ type, props: props ?? {}, key: key ?? null });

/** 部品のファイルを JS に直した物。直すのは、1 つのファイルにつき 1 回だけ（台を作るたびに直すと、台 1 つに 1 秒近くかかる）。部品の状態は、台ごとに別のまま。 */
const compiledFiles = new Map();
function compiled(file) {
  if (!compiledFiles.has(file)) compiledFiles.set(file, ts.transpileModule(readFileSync(new URL(file, ROOT), 'utf8'), { compilerOptions: { target: ts.ScriptTarget.ES2022, jsx: ts.JsxEmit.ReactJSX, module: ts.ModuleKind.CommonJS } }).outputText);
  return compiledFiles.get(file);
}
/** flush が「終わらない」と決める前に、少なくとも見直す回数。 */
const FLUSH_MIN_TURNS = 200;

/**
 * options: { fetch, modules（'@/lib/…' などの実体）, now（始まりの時刻）, storage（sessionStorage の最初の中身）, document（画面が裏かどうかを見る `document`。例 `{ hidden: false }`。渡さなければ、`document` は無い） }
 * 返す物: mount(file, props) → { text(), find(...), click(label), press(node), change(node, value), submit(form), type(value), flush(), tick(ms) } と、calls・storage・visits。
 */
export function screen(options = {}) {
  // 端末の鍵の置き場所（IndexedDB）は、台ごとに新しい記憶の中の物。同じ端末で開き直す時は options.signer を渡す。
  const identitySigner = options.signer ?? memorySigner();
  const calls = [], visits = [], storage = new Map(Object.entries(options.storage ?? {}));
  const startTime = options.now ?? Date.UTC(2026, 10, 21, 3);
  let clock = startTime, timerId = 0, uuid = 0, inflight = 0;
  const timers = new Map();
  /** 台の外（別の thread）で進む仕事を、終わるまで「通信中」として数える。flush は、これが 0 になるまで落ち着いたと見なさない。 */
  const pending = async (work) => { inflight++; try { return await work; } finally { inflight--; } };
  // 描いている途中の部品・描いた後に動かす effect・状態が変わった印。画面（mount）ごとの物は、mount の中に持つ。
  let current = null, effects = [], dirty = false, mounts = 0;

  /** useMemo・useCallback の値を、木の中の場所ごとに持つ。 */
  const memo = (make, deps) => {
    const instance = current, index = instance.cursor++, old = instance.slots[index];
    if (old && deps && old.deps && deps.length === old.deps.length && deps.every((value, n) => Object.is(value, old.deps[n]))) return old.value;
    const value = make();
    instance.slots[index] = { value, deps };
    return value;
  };
  const hooks = {
    startTransition(update) { (options.transition ?? (run => run()))(update); },
    useState(initial) {
      const instance = current, index = instance.cursor++;
      if (!(index in instance.slots)) instance.slots[index] = { value: typeof initial === 'function' ? initial() : initial };
      const slot = instance.slots[index];
      // React と同じく、書き換える関数は、描き直しても同じ物を返す（useEffect の deps に入れられる）。
      slot.set ??= (next) => { const value = typeof next === 'function' ? next(slot.value) : next; if (!Object.is(value, slot.value)) { slot.value = value; dirty = true; } };
      return [slot.value, slot.set];
    },
    useRef(initial) { const instance = current, index = instance.cursor++; return (instance.slots[index] ??= { current: initial }); },
    useEffect(run, deps) {
      const instance = current, index = instance.cursor++, old = instance.slots[index];
      if (!old || !deps || deps.length !== old.deps?.length || deps.some((value, n) => !Object.is(value, old.deps[n]))) {
        const slot = (instance.slots[index] = { deps, cleanup: old?.cleanup, effect: true });
        effects.push(() => { slot.cleanup?.(); slot.cleanup = run() ?? undefined; });
      }
    },
    // React と同じく、deps が変わらない間は、前の値を返す（deps を渡さない時は、毎回作り直す）。
    useCallback(fn, deps) { return memo(() => fn, deps); },
    useMemo(make, deps) { return memo(make, deps); },
    useSyncExternalStore: (_subscribe,get,getServerSnapshot)=>options.serverSnapshot ? getServerSnapshot?.() ?? get() : get(),
    useId: () => 'id',
    createContext: (value) => ({ Provider: Fragment, value }),
    useContext: (held) => held.value,
  };

  // The harness has no paint phase. Run layout effects in the existing effect queue.
  hooks.useLayoutEffect = (run, deps) => hooks.useEffect(run, deps);

  const context = createContext({
    FormData: class {constructor(form){this.form=form;}get(key){return this.form.values?.[key]??null;}},
    console, queueMicrotask, Event, Element: options.Element, File, Blob, Uint8Array, atob, btoa, TextEncoder, TextDecoder, navigator: options.navigator ?? {}, URL, URLSearchParams, JSON, Math, Array, Object, Number, String, Boolean, Error, Promise, Symbol, Map, Set, RegExp, Reflect, Proxy, Intl, AbortController, AbortSignal,
    Date: class extends Date { constructor(...args) { if (args.length) super(...args); else super(clock); } static now() { return clock; } },
    performance: { getEntriesByType: () => [{ type: options.navigationType ?? "navigate" }], now: () => clock - startTime },
    // 番号は、既定では画面ごとに同じ並び。2 つの画面を比べる試験は、options.randomUUID に、毎回違う番号を渡す。
    crypto: { randomUUID: options.randomUUID ?? (() => `00000000-0000-4000-8000-${String(++uuid).padStart(12, '0')}`), getRandomValues: (array) => globalThis.crypto.getRandomValues(array) },
    fetch: async (url, init = {}) => {
      const request = { url: String(url), method: init.method ?? 'GET', headers: { ...init.headers }, body: init.body ? JSON.parse(init.body) : undefined };
      calls.push(request);
      inflight++;
      try {
        const reply = await options.fetch(request);
        return {
          status: reply.status ?? 200,
          ok: (reply.status ?? 200) < 400,
          headers: new Headers(reply.headers),
          json: async () => structuredClone(reply.body ?? {}),
          arrayBuffer: async () => new Uint8Array(reply.bytes ?? []).slice().buffer,
          blob: async () => new Blob([reply.bytes ?? String(reply.body ?? '')]),
          body: { cancel: async () => undefined },
        };
      } finally { inflight--; }
    },
    setTimeout: (fn, ms = 0) => { timers.set(++timerId, { at: clock + ms, fn }); return timerId; },
    clearTimeout: (id) => { timers.delete(id); },
    setInterval: (fn, ms = 0) => { timers.set(++timerId, { at: clock + ms, fn, every: ms }); return timerId; },
    clearInterval: (id) => { timers.delete(id); },
    requestAnimationFrame: (fn) => { timers.set(++timerId, { at: clock, fn }); return timerId; },
    cancelAnimationFrame: (id) => { timers.delete(id); },
  });
  // 画面が裏の間は読み直さない、の試験のため（試験が、hidden を書き換える）。
  context.document = { hidden:false, querySelector(){ return null; }, querySelectorAll(){ return []; }, addEventListener(){}, removeEventListener(){}, ...options.document };
  if(options.document)context.document=Object.assign(options.document,{addEventListener:options.document.addEventListener??(()=>{}),removeEventListener:options.document.removeEventListener??(()=>{}),querySelectorAll:options.document.querySelectorAll??(()=>[])});
  const windowEvents = new EventTarget();
  context.window = {
    localStorage: options.localStorage,
    sessionStorage: { getItem: (key) => storage.get(key) ?? null, setItem: (key, value) => { storage.set(key, String(value)); }, removeItem: (key) => { storage.delete(key); } },
    location: { hostname: options.hostname ?? 'noah.test', assign: (href) => { visits.push(String(href)); }, replace: (href) => { visits.push(String(href)); }, href: `https://noah.test${options.pathname ?? "/noah"}${options.search??''}`, hash: '', search: options.search ?? '', origin: 'https://noah.test' },
    history: {state:null,pushState(...args){ context.window.history.replaceState(...args); },replaceState(_state,_title,href){ const url=new URL(href,'https://noah.test'); context.window.location.href=url.href;context.window.location.search=url.search;}},
    addEventListener: windowEvents.addEventListener.bind(windowEvents),
    removeEventListener: windowEvents.removeEventListener.bind(windowEvents),
    dispatchEvent: windowEvents.dispatchEvent.bind(windowEvents),
    // 頁と拡張の橋への知らせ（lib/noah-handoff.ts）。既定は何もしない。見たい試験は options.postMessage を渡す。
    postMessage: options.postMessage ?? (() => {}),
    // 画面の幅（頼んだ画面の幅の区分に使う）。既定は、スマホの幅。
    innerWidth: options.width ?? 390,
    scrollTo: options.scrollTo,
    scrollBy: options.scrollBy ?? (() => {}),
    setTimeout: context.setTimeout, clearTimeout: context.clearTimeout,
  };
  if (options.notifications) {
    context.Notification = context.window.Notification = options.notifications;
    context.window.PushManager = class PushManager {};
  }
  if (options.matchMedia) context.window.matchMedia = options.matchMedia;
  if (options.IntersectionObserver) context.IntersectionObserver = options.IntersectionObserver;
  if (options.passkeys) {
    context.window.PublicKeyCredential = class PublicKeyCredential {};
    context.window.isSecureContext = true;
  }

  const loaded = new Map();
  function load(file) {
    if (loaded.has(file)) return loaded.get(file);
    const unit = { exports: {} };
    loaded.set(file, unit.exports);
    const code = compiled(file);
    const require = (id) => {
      if (id === 'react') return hooks;
      if (id === 'react/jsx-runtime') return { jsx, jsxs: jsx, Fragment };
      if (id === 'next/link') return { default: 'a' };
      if (id === './noah-page-routes.ts' || id === '@/lib/noah-page-routes') return load('lib/noah-page-routes.ts');
      if (id === './noah-marketplace-view.ts') return load('lib/noah-marketplace-view.ts');
      if (id === 'next/image') return { default: 'img' };
      if (id === '@/lib/web-brand') return load('lib/web-brand.ts');
      if (id === '@/data/noah-business-capabilities.json') return { default: JSON.parse(readFileSync(new URL('../../../data/noah-business-capabilities.json', import.meta.url), 'utf8')) };
      if (id === '@/data/noah-part-cards.json') return { default: noahNeedCards };
      if (id === '@/data/noah-part-card-vectors.json') return { default: noahNeedVectors };
      if (id === 'lucide-react') return new Proxy({}, { get: (_, name) => String(name) });
      if (id.endsWith('.module.css')) return { default: new Proxy({}, { get: (_, name) => String(name) }) };
      if (options.modules?.[id]) return id === 'next/navigation' ? { usePathname: () => options.pathname ?? '/noah', useSearchParams: () => new URLSearchParams(options.search ?? ''), ...options.modules[id] } : options.modules[id];
      if (id === '@/lib/noah-work-panels') return workPanelsLib;
      if (id === '@/lib/noah-panel-export') return panelExportLib;
      if (id === '@/lib/noah-panel-notice') return load('lib/noah-panel-notice.ts');
      if (id === 'next/dynamic') return { default: () => props => jsx('dynamic-component', props) };
      if (id === '@/lib/noah-collection') return collection;
      if (id === '@/lib/noah-sns-agent') return snsAgent;
      if (id === 'next/navigation') return { useRouter: () => ({ replace: href => visits.push(href) }), usePathname: () => options.pathname ?? '/noah', useSearchParams: () => new URLSearchParams(options.search ?? '') };
      if(id.startsWith('./')&&options.modules?.[`@/components/${id.slice(2)}`])return options.modules[`@/components/${id.slice(2)}`];
      if(id==='./noah-locale'||id==='@/components/noah-locale')return {NoahText:({text})=>noahTranslate(options.locale??'ja',text),useNoahLocale:()=>({t:(text,values)=>noahTranslate(options.locale??'ja',text,values),locale:options.locale??'ja'}),NoahLanguageSetting:()=>null,NoahLocaleProvider:({children})=>children,NoahLanguageSelect:()=>jsx('select',{'aria-label':noahTranslate(options.locale??'ja','言語')})};
      // The storefront has its own geometry/data tests. Legacy collection tests stub it so they keep
      // exercising paging, URL state and filters without loading the editorial/media-only children.
      if(id==='./noah-storefront')return {default:()=>null};
      if(id==='@/lib/noah-operation-labels')return operationLabels;
      if(id==='@/lib/currency-format')return currencyFormat;
      if(id==='@/lib/noah-agent-explanation')return explanation;
      if(id==='@/lib/noah-shelf')return shelfContract;
      if(id==='@/lib/noah-steps')return stepGraph;
      if(id==='@/lib/noah-result-timeline')return load('lib/noah-result-timeline.ts');
      if(id==='./noah-result-presentation.ts')return resultPresentation;
      if(id==='./owner-intent.ts')return load('lib/owner-intent.ts');
      if(id==='../lib/eve-offline-outbox.ts')return load('lib/eve-offline-outbox.ts');
      if(id==='@/lib/noah-work-view')return workView;
      if (id === '@/lib/eve-work-choices') return load('lib/eve-work-choices.ts');
      if (id === '@/lib/noah-world-impact') return load('lib/noah-world-impact.ts');
      if (id === '@/lib/noah-impact-comparison') return load('lib/noah-impact-comparison.ts');
      if(id==='@/lib/noah-workspace')return workspace;
      if(id==='@/lib/noah-result-presentation')return resultPresentation;
      if(id==='@/lib/noah-result-media')return resultMedia;
      // Eve や Agent の文に出どころを付ける式（W-noah-deep-9。通信も保存もしない）。本物をそのまま渡す。
      if(id==='@/lib/eve-sourced-draft')return eveSourcedDraft;
      if(id==='@/components/noah-work-page')return load('components/noah-work-page.tsx');
      if(id==='@/lib/noah-profile-contract')return profileContract;
      if(id==='@/lib/noah-profile-links')return profileLinks;
      if(id==='@/lib/noah-profile-agent-view')return profileAgentView;
      if(id==='@/lib/noah-publication-form')return noahPublicationForm;
      if(id==='@/lib/noah-companion-registration')return load('lib/noah-companion-registration.ts');
      if(id==='@/lib/noah-companion'||id==='./noah-companion.ts')return load('lib/noah-companion.ts');
      // 着せた姿を決める式（通信も保存もしない）。本物をそのまま渡す。
      if(id==='@/lib/noah-worn-character')return load('lib/noah-worn-character.ts');
      if(id==='@/lib/noah-era')return load('lib/noah-era.ts');
      if (id === '../toolkits/eve-local-noah/site.mjs') return eveBrowserWork;
      if (id === '../services/sky-web/noah-page-routes.mjs') return noahPageRoutes;
      if (id === '@/lib/noah-theater-films') return theaterFilms;
      if (id === '@/lib/noah-haptics') return load('lib/noah-haptics.ts');
      // 上限の数だけの lib（使い方の頁が、頼める回数を書くのに使う）。通信も保存もしないので、本物をそのまま渡す。
      if (id === '@/lib/noah-limits') return load('lib/noah-limits.ts');
      if (id === '@/lib/noah-connection-sound' || id === './noah-connection-sound') return load('lib/noah-connection-sound.ts');
      if (id === '@/lib/noah-tap-sound') return load('lib/noah-tap-sound.ts');
      // 通信も保存もしない、決まった式だけの lib（ピンタレスト風の一覧の分野・形。task 115）は、本物をそのまま渡す。
      if (id === '@/lib/noah-pins') return pins;
      if (id === '@/lib/noah-pin-video') return pinVideo;
      if (id === '@/lib/noah-home-video-pins') return homeVideoPins;
      // ピンの図解の形と、棚の 17 枚の図解（spec-115 の 9 章）。決まった表だけの式なので、本物をそのまま渡す。
      if (id === '@/lib/noah-pin-scene') return pinScene;
      if (id === '@/lib/noah-pin-scenes-shelf') return shelfScenes;
      // ピンの図解を描く式（しょうへいさんの図解パックの書き写し。canvas に描くだけで、通信も保存もしない）。
      if (id === '@/lib/noah-pin-diagram') return load('lib/noah-pin-diagram.ts');
      if (id === '@/lib/noah-agent-art' || id === './noah-agent-art.ts') return load('lib/noah-agent-art.ts');
      if (id === '@/lib/noah-cover') return load('lib/noah-cover.ts');
      if (id === '@/lib/noah-card-video-paint') return load('lib/noah-card-video-paint.ts');
      if (id === '@/lib/catalog') return toolCatalog;
      if (id === '@/lib/noah-intake-import-parts') return importParts;
      // 詳細の頁へのリンクを作るだけの式（集めたAgentのカードの「Noahで開く」。task 121）。
      if (id === '@/lib/noah-ready-view') return readyView;
      if (id === '@/lib/noah-navigation') return navigation;
      if (id === '@/lib/noah-public-activity') return load('lib/noah-public-activity.ts');
      if (id === '@/lib/noah-agent-office') return load('lib/noah-agent-office.ts');
      if (id === '@/lib/noah-my-routes') return load('lib/noah-my-routes.ts');
      if (id === '@/lib/noah-management-routes') return load('lib/noah-management-routes.ts');
      if (id === '@/lib/noah-detail-guide') return load('lib/noah-detail-guide.ts');
      if (id === '@/lib/noah-detail-starter') return load('lib/noah-detail-starter.ts');
      if (id === '@/lib/noah-eve-participant') return eveParticipant;
      if (id === '@/lib/eve-pc') return evePc;
      if (id === '@/lib/eve-chat-local' || id === './eve-chat-local.ts') return eveLocalChat;
      if (id === '@/lib/eve-support-activity') return load('lib/eve-support-activity.ts');
      if (id === '@/lib/eve-support') return load('lib/eve-support.ts');
      if (id === '@/lib/eve-support-actions') return eveSupportActions;
      if (id === '@/lib/eve-unfiltered-consent') return eveConsent;
      if (id === '@/lib/eve-in-browser') return eveBrowser;
      if (id === '@/lib/eve-telegram-device-client') return {
        ...telegramDevice,
        createEveTelegramDeviceClient: options => telegramDevice.createEveTelegramDeviceClient({ ...options, fetch: context.fetch }),
      };
      if (id === '@/lib/eve-telegram-pool-client') return telegramPool;
      if (id === '@/lib/eve-extract-ui') return eveExtractUI;
      if (id === '@/lib/eve-phone') return load('lib/eve-phone.ts');
      if (id === '@/lib/noah-hands') return noahHands;
      if (id === '@/lib/noah-profile-unlocks') return profileUnlocks;
      if (id === '@/lib/noah-earning-venues') return earningVenues;
      if (id === '@/lib/noah-allowance') return noahAllowance;
      if (id === '@/lib/noah-form') return noahform;
      if (id === '@/lib/noah-ask-view') return noahaskview;
      if (id === '@/lib/noah-capacity') return load('lib/noah-capacity.ts');
      if (id === '@/lib/noah-connect-menu') return load('lib/noah-connect-menu.ts');
      if (id === '@/lib/noah-ready-view') return noahreadyview;
      if (id === '@/lib/noah-bot-notice') return noahbotnotice;
      if (id === '@/lib/noah-model-catalog.mjs') return modelCatalog;
      if (id === '@/lib/eve-model-source') return { ...eveModelSource, modelDirectory: () => eveModelSource.modelDirectory(context.fetch) };
      if (id === '@/lib/eve-browser-session') return { ...eveBrowserSession, browserModels: owner => eveBrowserSession.browserModels(owner, context.fetch) };
      if (id === '@/lib/eve-web-routing') return eveWebRouting;
      if (id === '@/lib/eve-rules') return { hasPersonalMarks };
      // 作る時の ID は crypto.subtle（別の thread）で計算する。通信と同じく、終わるまで flush が待つ仕事として数える。
      if (id === '@/lib/eve-crew') return eveCrew;
      // 工程ごとのモデルと理由・使った計算の式（W-eve-engine-router-4・6・7）。通信も保存もしないので、本物をそのまま渡す。
      if (id === '@/lib/eve-engine-reason') return eveEngineReason;
      if (id === '@/lib/eve-step-engine') return eveStepEngine;
      if (id === '../lib/eve-creator-book') return eveCreatorBook;
      if (id === '../lib/eve-creator-operator') return eveCreatorOperator;
      if (id === '../lib/eve-creator-routing') return eveCreatorRouting;
      if (id === '../lib/eve-creator-intake') return eveCreatorIntake;
      if (id === '../lib/eve-creator-device') return eveCreatorDevice;
      if (id === '../lib/eve-game-world') return eveGameWorld;
      if (id === '../lib/eve-game-world-view') return eveGameWorldView;
      if (id === '../lib/eve-game-trials') return eveGameTrials;
      if (id === '../lib/eve-game-project') return eveGameProject;
      if (id === '../lib/eve-game-package') return eveGamePackage;
      if (id === '../lib/eve-game-preview') return eveGamePreview;
      if (id === '../lib/eve-game-engine') return eveGameEngine;
      if (id === '@/lib/eve-design-usage') return eveDesignUsage;
      if (id === '@/lib/eve-shelf-notice') return eveShelfNotice;
      if (id === '@/lib/eve-personal-build') return { ...evePersonalBuild, evePersonalBuildId: (...args) => pending(evePersonalBuild.evePersonalBuildId(...args)) };
      if (id === '@/lib/eve-shelf-select') return eveShelfSelect;
      if (id === '@/lib/owner-intent' || id === './owner-intent.ts') return load('lib/owner-intent.ts');
      // 続けて任せる Agent の決まりの数と確かめの印（作業票 290）。通信も保存もしない式だけなので、本物をそのまま渡す。
      if (id === '@/lib/noah-standing-contract' || id === './noah-standing-contract.ts') return load('lib/noah-standing-contract.ts');
      // 任せ方の決まり（作業票 298）。通信も保存もしない式だけなので、本物をそのまま渡す。
      if (id === '@/lib/noah-scam-guard') return load('lib/noah-scam-guard.ts');
      if (id === '@/components/noah-scam-guard') return load('components/noah-scam-guard.tsx');
      if (id === '@/lib/noah-trust') return trustRules;
      if (id === '@/lib/noah-bunshin') return load('lib/noah-bunshin.ts');
      if (id === '@/lib/noah-bunshin-client') return load('lib/noah-bunshin-client.ts');
      if (id === './noah-i18n-bunshin.ts') return load('lib/noah-i18n-bunshin.ts');
      if (id === '@/components/noah-bunshin-settings') return load('components/noah-bunshin-settings.tsx');
      if (id === '@/lib/noah-i18n-trust') return trustText;
      if (id === '@/components/noah-trust-settings') return load('components/noah-trust-settings.tsx');
      if (id === '@/lib/noah-detail-preview') return load('lib/noah-detail-preview.ts');
      if (id === '@/lib/noah-detail-plain') return load('lib/noah-detail-plain.ts');
      if (id === '@/lib/noah-project-view') return load('lib/noah-project-view.ts');
      // 読み込み中に遊ぶ点のトラのゲーム。通信も保存もしない計算だけなので、本物をそのまま渡す。
      if (id === '@/lib/noah-tiger-reward') return load('lib/noah-tiger-reward.ts');
      // 応援の決まりとお礼の式（作業票 284。計算だけ）。本物をそのまま渡す。
      if (id === '@/lib/noah-esim-price') return load('lib/noah-esim-price.ts');
      // 会社の手数料の決まりの文（W-noah-fees-2。文字だけで、通信も保存もしない）。本物をそのまま渡す。
      if (id === '@/lib/noah-fee-text') return load('lib/noah-fee-text.ts');
      if (id === '@/lib/noah-support') return load('lib/noah-support.ts');
      if (id === '@/lib/noah-registration-contract') return registrationContract;
      if (id === '@/lib/noah-identity-permit') return identityPermit;
      if (id === '@/lib/noah-identity-signer') return identitySigner;
      // 取り分の決まりの定数（応援の上乗せの率を読む）。本物をそのまま渡す。
      if (id === './noah-fee-policy.ts') return load('lib/noah-fee-policy.ts');
      if (id === '@/lib/noah-identity-seal') return load('lib/noah-identity-seal.ts');
      if (id === './noah-cloud-contract.ts' || id === '@/lib/noah-cloud-contract') return load('lib/noah-cloud-contract.ts');
      if (id === '@/lib/noah-tiger-game' || id === './noah-tiger-game.ts') return load('lib/noah-tiger-game.ts');
      // 戻る操作と画面の移り方の式（spec-128）。履歴の書き換えは、この台の window.history に対して行う。
      if (id === '@/lib/eve-home-href') return load('lib/eve-home-href.ts');
      if (id === '@/lib/noah-back-navigation') return load('lib/noah-back-navigation.ts');
      // 保存先を待たずに描く頁の式と、保存先ができるのを待つ約束（docs/noah/spec-251-first-result.md の 2.1・2.2）。通信しないので、本物をそのまま渡す（この台ごとに、新しい状態）。
      if (id === '@/lib/noah-open-pages') return load('lib/noah-open-pages.ts');
      if (id === '@/lib/noah-browser-start') return load('lib/noah-browser-start.ts');
      // ホームの「場所を見る」案内の段と、部品の見つけ方（docs/precedents/rulings/noah-home.md の R-noah-home-05）。式だけなので、本物をそのまま渡す。
      if (id === '@/lib/noah-home-guide') return load('lib/noah-home-guide.ts');
      if (id === '@/lib/noah-home-first-page-key') return load('lib/noah-home-first-page-key.ts');

      // 成人向け・顔の差し替えの紹介かどうかを決める式（通信も保存もしない）。本物をそのまま渡す。
      if (id === '@/lib/noah-adult') return load('lib/noah-adult.ts');
      if (id === '@/components/noah-adult') return load('components/noah-adult.tsx');
      if (id === '@/components/noah-home-mascots') return load('components/noah-home-mascots.tsx');
      if (id === '@/lib/noah-point-market') return load('lib/noah-point-market.ts');
      if (id === '@/lib/noah-market-view' || id === './noah-market-view.ts') return marketView;
      // 掲載中の詳細の一番上の箱と、売り買いの段階の式（作業票 297。通信も保存もしない）。本物をそのまま渡す。
      if (id === '@/lib/noah-detail-top') return load('lib/noah-detail-top.ts');
      // 詳細の「この Agent のデータを取りますか」の式（W-noah-detail-4。通信も保存もしない）。本物をそのまま渡す。
      if (id === '@/lib/noah-detail-export') return load('lib/noah-detail-export.ts');
      if (id === '@/lib/noah-market-phase') return load('lib/noah-market-phase.ts');
      if (id === 'react-dom') return { createPortal: children => children };
      if (id === '@/lib/noah-detail-share') return detailShare;
      if (id === '@/lib/noah-featured-cards') return featuredCards;
      if (id === '@/lib/noah-public-origin') return publicOrigin;
      if (id === '@/lib/noah-agent-share') return agentShare;
      if (id === '@/lib/noah-referral-share') return referralShare;
      if (id === '@/lib/noah-wish') return wishReading;
      if (id === '@/lib/noah-wish-cast') return wishCast;
      if (id === '@/lib/noah-wish-instant') return wishInstant;
      if (id === '@/lib/noah-wish-store') return wishStore;
      if (id === '@/lib/noah-make-on-miss') return load('lib/noah-make-on-miss.ts');
      if (id === '@/lib/noah-make-entry') return makeEntry;
      // 1 回押しで作る流れの式（札・4 段・Jev の判定）。通信しないので、本物をそのまま渡す。
      if (id === '@/lib/eve-make-handoff' || id === './eve-make-handoff.ts') return load('lib/eve-make-handoff.ts');
      if (id === '@/lib/noah-in-place-make') return load('lib/noah-in-place-make.ts');
      if (id === '@/lib/eve-one-tap') return load('lib/eve-one-tap.ts');
      if (id === '@/lib/eve-invent-media') return load('lib/eve-invent-media.ts');
      if (id === './eve-invent.ts' || id === './eve-demand.ts' || id === './eve-invent-result.ts') return load('lib/' + id.slice(2));
      if (id === '@/lib/eve-invent') return load('lib/eve-invent.ts');
      if (id === '@/lib/eve-case') return load('lib/eve-case.ts');
      if (id === './sky-gig-desk.ts') return load('lib/sky-gig-desk.ts');
      if (id === './sky-company-order.ts') return load('lib/sky-company-order.ts');
      if (id === './sky-recipe-planner.ts') return load('lib/sky-recipe-planner.ts');
      if (id === '@/lib/eve-invent-result') return load('lib/eve-invent-result.ts');
      if (id === '@/lib/eve-thread') return load('lib/eve-thread.ts');
      if (id === '@/lib/noah-agent-character') return agentCharacter;
      if (id === '@/lib/noah-result-tables') return load('lib/noah-result-tables.ts');
      if (id === '@/lib/noah-deposit-match') return load('lib/noah-deposit-match.ts');
      if (id === '@/lib/noah-order-todo') return load('lib/noah-order-todo.ts');
      if (id === './eve-part-results.ts') return load('lib/eve-part-results.ts');
      if (id === '@/lib/jev-trial' || id === './jev-trial.ts') return load('lib/jev-trial.ts');
      // 後からもう一度試す流れの式（W-eve-search-to-build-12）。通信は、台の fetch を通る。
      if (id === '@/lib/eve-trial-retry-run') return load('lib/eve-trial-retry-run.ts');
      // 作っている番の控えの式（W-eve-search-to-build-9）。置き場は、台の localStorage（渡さない試験では、控え無しで動く）。
      if (id === '@/lib/eve-make-run') return load('lib/eve-make-run.ts');
      // 確かめた型の一覧と、言葉との合わせ方の式（W-eve-search-to-build-3）。通信は、台の fetch を通る。
      if (id === '@/lib/noah-make-candidates') return load('lib/noah-make-candidates.ts');
      if (id === '@/lib/noah-link-via') return linkVia;
      if (id === '@/lib/noah-link-paste') return linkPaste;
      if (id === '@/lib/noah-x-likes') return xLikes;
      if (id === '@/lib/noah-wish-voice') return wishVoice;
      if (id === '@/lib/eve-stt-provider') return load('lib/eve-stt-provider.ts');
      if (id === './eve-dictation.ts') return options.modules?.['@/lib/eve-dictation'] ?? eveDictation;
      if (id === './eve-soniox.ts') return eveSoniox;
      if (id === '@/lib/eve-dictation') return eveDictation;
      if (id === '@/lib/eve-voice-build') return voiceBuild;
      if (id === '@/lib/eve-live-online-client') return { createEveOnlineVoice: () => { throw Error('Use a test voice transport'); } };
      if (id === '@/lib/eve-live-voice') return liveVoice;
      if (id === '@/lib/eve-voice-work') return voiceWork;
      if (id === '@/lib/eve-whisper') return eveWhisper;
      if (id === '@/lib/eve-voice-language') return eveVoiceLanguage;
      if (id === '@/lib/eve-voice-context') return eveVoiceContext;
      if (id === '@/lib/noah-character') return characterFaces;
      if (id === '@/lib/noah-home-signals') return homeSignals;
      if (id === '@/lib/noah-engineering-eve') return engineeringEve;
      if (id === '@/lib/eve-public-try') return load('lib/eve-public-try.ts');
      if (id === '@/lib/eve-no-plan-recovery') return load('lib/eve-no-plan-recovery.ts');
      if (id === '@/lib/noah-pain-eve-handoff') return load('lib/noah-pain-eve-handoff.ts');
      if (id === '@/lib/noah-handoff') return noahHandoff;
      if (id === '@/lib/noah-hands-registration') return noahHandsRegistration;
      if (id === '@/lib/noah-life') return characterLife;
      if (id === '@/lib/noah-species') return speciesFaces;
      if (id === '@/lib/noah-lineage-cast') return lineageCast;
      if (id === '@/lib/noah-need-concepts') return noahNeedConcepts;
      if (id === '@/lib/noah-need-embed') return noahNeedEmbed;
      if (id === '@/lib/noah-need-engine') return noahNeedEngine;
      if (id === '@/lib/noah-need-model') return noahNeedModel;
      if (id === '@/lib/noah-need-route') return noahNeedRoute;
      if (id === '@/lib/noah-need-sources') return noahNeedSources;
      if (id === '@/lib/noah-need-store') return noahNeedStore;
      if (id === '@/lib/eve-need-cells') return eveNeedCells;
      if (id === '@/lib/eve-action-gap') return eveActionGap;
      if (id === '@/lib/eve-action-agent') return eveActionAgent;
      if (id === '@/lib/eve-need-offer') return eveNeedOffer;
      if (id === '@/lib/eve-pain-intake') return evePainIntake;
      if (id === './eve-pain-intake.ts') return evePainIntake;
      // 道具の名前を読みやすくする式（自分の記録の一覧。W-noah-data-commons-2）。通信も保存もしないので、本物をそのまま渡す。
      if (id === '@/lib/noah-pain-words') return load('lib/noah-pain-words.ts');
      if (id === '@/lib/eve-article' || id === '@/lib/eve-market-terms' || id === '@/lib/eve-market-compare') return load(id.slice(2) + '.ts');
      if (id.startsWith('./')) return load(`components/${id.slice(2)}.${existsSync(new URL(`components/${id.slice(2)}.tsx`, ROOT)) ? 'tsx' : 'ts'}`);
      throw Error(`画面の試験の台に、${id} がありません`);
    };
    runInContext(`(function (exports, require, module) {${code}\n})`, context)(unit.exports, require, unit);
    loaded.set(file, unit.exports);
    return unit.exports;
  }

  /** 画面を 1 つ開く（開くたびに、新しい画面。前に開いた画面の状態は、引き継がない。sessionStorage と時計は、同じ tab の物として共有する）。 */
  /** file は 'components/x.tsx'（default の部品）か 'components/x.tsx#名前'（名前の付いた部品）。 */
  function mount(file, props = {}) {
    const [path, exported = 'default'] = file.split('#');
    const Component = load(path)[exported], root = `screen${++mounts}`;
    const instances = new Map();
    let tree = null, visited = new Set();
    /** 関数の部品を、入れ子で描く。返すのは、HTML の要素だけの木。 */
    const expand = (node, path) => {
      if (Array.isArray(node)) return node.map((child, index) => expand(child, `${path}/${child && typeof child === 'object' && child.key !== null && child.key !== undefined ? `k:${child.key}` : index}`));
      if (node === null || node === undefined || typeof node !== 'object') return node;
      if (typeof node.type === 'function') {
        const id = `${path}<${node.type.name}${node.key !== null ? `:${node.key}` : ''}>`;
        const instance = instances.get(id) ?? { slots: [], cursor: 0 };
        instances.set(id, instance); visited.add(id);
        const before = current;
        current = instance; instance.cursor = 0;
        const output = node.type(node.props);
        current = before;
        return expand(output, id);
      }
      // Opt in to host refs only when the test models an element (focus, bounds, or media).
      const ref = node.props.ref;
      if (options.hostElement && ref && typeof ref === 'object' && ref.current == null) {
        ref.current = options.hostElement(node.type, node.props);
      }
      return { ...node, props: { ...node.props, children: expand(node.props.children, `${path}/${typeof node.type === 'symbol' ? 'fragment' : node.type}`) } };
    };
    const render = () => {
      for (let pass = 0; pass < 50; pass++) {
        dirty = false; visited = new Set(); effects = [];
        tree = expand(jsx(Component, props), root);
        // 描かれなくなった部品を片づける。
        for (const [id, instance] of instances) if (!visited.has(id)) { for (const slot of instance.slots) if (slot?.effect) slot.cleanup?.(); instances.delete(id); }
        for (const run of effects.splice(0)) run();
        if (!dirty) return;
      }
      throw Error('画面が、落ち着きません（描き直しが続いています）');
    };
    const collect = (value, out) => {
      if (Array.isArray(value)) value.forEach((child) => collect(child, out));
      else if (value && typeof value === 'object') { out.push(value); collect(value.props.children, out); }
      return out;
    };
    const read = (value) => (Array.isArray(value) ? value.map(read).join('') : value && typeof value === 'object' ? read(value.props.children) : value === null || value === undefined || typeof value === 'boolean' ? '' : String(value));
    /** 要素の並び（渡さなければ、画面の全部）。 */
    const nodes = (value) => collect(value === undefined ? tree : value, []);
    /** 中の文（渡さなければ、画面の全部）。 */
    const text = (value) => read(value === undefined ? tree : value);
    /** 進んでいる通信が終わり、画面が落ち着くまで待つ（回数ではなく、実際の時間で見張る。hash の計算は、別の thread で終わるため）。 */
    const flush = async () => {
      const deadline = performance.now() + 20_000;
      for (let quiet = 0, turns = 0; quiet < 4; turns++) {
        await new Promise((resolve) => { if (inflight > 0) setTimeout(resolve, 1); else setImmediate(resolve); });
        const before = read(tree);
        render();
        quiet = inflight === 0 && read(tree) === before ? quiet + 1 : 0;
        // 時間だけで見ると、混んだマシンがこの process を長く止めた時に、終わっている通信でも落ちる。何度も見直した上で、まだ終わらない時だけ落とす。
        if (performance.now() > deadline && turns >= FLUSH_MIN_TURNS) throw Error('画面の通信が、終わりません');
      }
    };
    const api = {
      text, nodes, render, flush,
      /** 条件に合う要素（type と、中の文の一部）。 */
      find: (type, label) => nodes().filter((node) => node.type === type && (label === undefined || text(node).includes(label))),
      /** ボタンを押す。押せないボタン・無いボタンは、試験の失敗。 */
      async click(label) {
        const [button] = api.find('button', label);
        if (!button) throw Error(`「${label}」のボタンがありません: ${text()}`);
        if (button.props.disabled) throw Error(`「${label}」は、押せません`);
        button.props.onClick?.({ preventDefault() {} });
        render();
        await flush();
      },
      /** 入力欄へ打つ（最初の input）。 */
      async type(value) {
        const [input] = nodes().filter((node) => node.type === 'input');
        input.props.onChange({ target: { value } });
        render();
        await flush();
      },
      /** その要素を押す（ボタン・リンク）。 */
      async press(node) {
        if (!node) throw Error('押す要素がありません');
        if (node.props.disabled) throw Error('その要素は、押せません');
        node.props.onClick?.({ preventDefault() {} });
        render();
        await flush();
      },
      /** その欄の値を変える（input・textarea・select）。 */
      async change(node, value) {
        if (!node?.props.onChange) throw Error('値を変えられる要素がありません');
        const field = { value };
        node.props.onChange({ target: field, currentTarget: field });
        render();
        await flush();
      },
      /** その form を送る（Enter や、submit のボタンを押した時と同じ）。 */
      async submit(node, values = {}) {
        if (!node?.props.onSubmit) throw Error('送れる form がありません');
        node.props.onSubmit({ preventDefault() {}, currentTarget: { values } });
        render();
        await flush();
      },
      /** 時計を進める。期限の来た timer を、順に動かす。 */
      async tick(ms) {
        const end = clock + ms;
        for (let guard = 0; guard < 1000; guard++) {
          const due = [...timers.entries()].filter(([, timer]) => timer.at <= end).sort((a, b) => a[1].at - b[1].at)[0];
          if (!due) break;
          const [id, timer] = due;
          clock = Math.max(clock, timer.at);
          if (timer.every) timer.at += timer.every; else timers.delete(id);
          timer.fn();
          render();
          await flush();
        }
        clock = end;
        render();
        await flush();
      },
    };
    render();
    return api;
  }
  // load は、描く所（children）を渡す部品の試験で、同じ台の中の部品を入れ子にするため。
  return { mount, load, calls, visits, storage, time: () => clock, location: () => context.window.location, dispatch: (event) => windowEvents.dispatchEvent(event) };
}
