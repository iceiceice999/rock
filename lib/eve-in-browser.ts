/**
 * エヴァを、開いているブラウザの中だけで動かす。専用アプリは使わない。
 * 土台（公開の無検閲モデル）は、初めての 1 回だけ自動で届く。設計・抽出は配信先がないときも、本人の手元から読み込める。
 * 1 つの土台で、通常相談は両方オフ、設計と抜き出しは対応する1本だけを使う。
 * 依頼の文を送る処理は、このファイルに無い。
 */
import type { LocalTask } from '../toolkits/eve-local-noah/site.mjs';
import { weights } from '../toolkits/eve-local-noah/weights.mjs';
import { createSha256 } from './noah-model-fetch.mjs';
import { browserModelStore } from '../toolkits/noah-llm-trial/store.mjs';
import { parseEveChatReply, type EveChatMessage, type EveChatPlan, type EveChatReply } from './eve-chat.ts';
import { eveSkillDecisions, eveSkillHints, eveSkillReference } from './eve-skill-decision.ts';
import { buildPhonePlan, phoneGrammar, phoneLang, phoneLines, phonePrompt, phoneRequest, readPhoneLabels } from './eve-phone.ts';

import { extractGrammar, extractPrompt, readExtract, type ExtractAsk } from './eve-extract.ts';
import { checkedExtractInput } from './eve-extract-ui.ts';
import { eveConsent } from './eve-unfiltered-consent.ts';

export type EveBrowserPart = { name: string; url: string; bytes: number; digest: string };
export const EVE_BROWSER_BASE: Readonly<EveBrowserPart> = Object.freeze({
  name: 'Huihui Qwen3.5 0.8B · 無検閲', bytes: 527503840,
  digest: '411e0f945a5d57c63f33bcb5bfa4d5c2711d1ce28cb7635201ac0c311a7dfdf0',
  url: 'https://huggingface.co/mradermacher/Huihui-Qwen3.5-0.8B-abliterated-GGUF/resolve/a8afb4737641a05ee0d02b0cef43ac3b6404db28/Huihui-Qwen3.5-0.8B-abliterated.Q4_K_M.gguf',
});
/** RTX 5080 の最良保存から F16 に変換した版。部品名と保存キーを旧版と分ける。 */
export const EVE_BROWSER_SKILL: Readonly<EveBrowserPart> = Object.freeze({
  name: 'エヴァの設計 v2', bytes: 14564736, digest: '925daac9da4fb766ed08a1c23037b51f3e1f8e0b80d83ba660e54cf06c282f89',
  url: '/eve-local/eve-design-lora-v2.gguf',
});
export const EVE_BROWSER_EXTRACTION_SKILL: Readonly<EveBrowserPart> = Object.freeze({
  name: '文章からの抜き出し', bytes: 14565056, digest: 'a589d8091112c0d2529a50815a5c510e7f6ce4ea315efb8e4a6f67c261d91817',
  url: '/eve-local/eve-extract-lora.gguf',
});
export type EveBrowserSkill = 'design' | 'extract';
const ADAPTERS = [EVE_BROWSER_SKILL, EVE_BROWSER_EXTRACTION_SKILL];
const PARTS = [...ADAPTERS, EVE_BROWSER_BASE], TOTAL = PARTS.reduce((sum, part) => sum + part.bytes, 0);
export async function hasEveUpdate() {
  const store = await browserModelStore(weights.update.sha);
  return await store.verified() && await store.size() === weights.update.bytes;
}
export function eveBrowserAdapterSelection(skill: LocalTask['skill'] | 'talk', withUpdate = false) {
  return (withUpdate ? ['design', 'extract', 'update'] : ['design', 'extract']).map((role, id) => ({ id, scale: Number(role === skill) }));
}
export const EVE_BROWSER_MB = Math.round(TOTAL / 1e6);
export const EVE_TALK_MB = Math.round(EVE_BROWSER_BASE.bytes / 1e6);
const CHUNK = 4 * 1024 * 1024, CONTEXT = 2048;
const EVE_BROWSER_CHOICE = 'eve-in-browser';
export function eveBrowserSelected(): boolean {
  try { return localStorage.getItem(EVE_BROWSER_CHOICE) === '1'; } catch { return false; }
}
export function rememberEveBrowser(on: boolean) {
  try {
    if (on) localStorage.setItem(EVE_BROWSER_CHOICE, '1');
    else localStorage.removeItem(EVE_BROWSER_CHOICE);
  } catch { /* 今の画面だけで使う。 */ }
}
/** 動かす部品。通信が切れた後も開けるように、頭脳と一緒に端末へ置く。版を替えたら、名前も替える。 */
const RUNTIME = '/eve-local/', RUNTIME_CACHE = 'eve-in-browser-wllama-4.0.0', RUNTIME_FILES = ['engine.js', 'wllama.wasm', 'wllama-compat.wasm'] as const;
async function runtimeFile(name: typeof RUNTIME_FILES[number], signal?: AbortSignal): Promise<Response> {
  const cache = await caches.open(RUNTIME_CACHE), kept = await cache.match(RUNTIME + name);
  if (kept) return kept;
  const response = await fetch(RUNTIME + name, { signal, credentials: 'omit' });
  if (!response.ok || response.headers.get('content-type')?.startsWith('text/html')) throw Error('エヴァを動かす部品を受け取れませんでした。');
  await cache.put(RUNTIME + name, response.clone());
  return response;
}

type Engine = {
  setCompat(source: { wasm: string }): void;
  loadModel(files: Blob[], options: Record<string, unknown>): Promise<unknown>;
  tokenize(text: string): Promise<unknown[]>;
  createCompletion(options: Record<string, unknown>): Promise<{ choices: { text: string }[] }>;
  createChatCompletion(options: Record<string, unknown>): Promise<AsyncIterable<{ choices?: { delta?: { content?: string | null } }[] }>>;
  _getDebugInfo?(): Promise<unknown>;
  exit(): Promise<unknown>;
};

async function ready(part: EveBrowserPart) {
  const store = await browserModelStore(part.digest);
  return await store.size() === part.bytes && await store.verified();
}
/** この端末に、もう届いているか。通信しない。 */
export async function eveBrowserReady(): Promise<boolean> {
  try {
    const cache = await caches.open(RUNTIME_CACHE);
    return (await Promise.all([...PARTS.map(ready), ...RUNTIME_FILES.map(async name => !!await cache.match(RUNTIME + name))])).every(Boolean);
  } catch { return false; }
}
/** 相談専用に必要な、実行部品と検査済みの共通土台だけを通信なしで調べる。 */
export async function eveTalkReady(): Promise<boolean> {
  try {
    const cache = await caches.open(RUNTIME_CACHE);
    return (await Promise.all([
      ready(EVE_BROWSER_BASE),
      ...RUNTIME_FILES.map(async name => !!await cache.match(RUNTIME + name)),
    ])).every(Boolean);
  } catch { return false; }
}

export async function downloadEveBrowserPart(part: EveBrowserPart, store: Awaited<ReturnType<typeof browserModelStore>>, signal: AbortSignal | undefined, moved: (bytes: number) => void) {
  let at = await store.size();
  if (at === part.bytes && await store.verified()) return moved(part.bytes);
  if (at > part.bytes || at % CHUNK && at !== part.bytes) { await store.reset(); at = 0; }
  if (at < part.bytes) {
    const response = await fetch(part.url, { signal, credentials: 'omit', headers: at ? { Range: `bytes=${at}-` } : {} });
    if (response.status === 404 && part.url.startsWith('/eve-local/')) throw Error(part.name + 'は未配信です。手元にあるファイルを選んでください。');
    if (!response.ok || !response.body) throw Error('エヴァの頭脳を受け取れませんでした。つながる所で、もう一度押してください。');
    // 途中から送れない置き場所では、最初から受け取る。
    if (response.status === 206 && response.headers.get('content-range') !== `bytes ${at}-${part.bytes - 1}/${part.bytes}`) {
      await response.body.cancel().catch(() => {});
      throw Error('受け取りの位置が合いません。もう一度押してください。');
    }
    if (at && response.status !== 206) { await store.reset(); at = 0; }
    const reader = response.body.getReader();
    let block = new Uint8Array(CHUNK), filled = 0;
    try {
      for (;;) {
        const { done, value } = await reader.read(); if (done) break;
        for (let used = 0; used < value.length;) {
          const take = Math.min(CHUNK - filled, value.length - used);
          if (at + filled + take > part.bytes) throw Error('大きさが、決めた版と違います。');
          block.set(value.subarray(used, used + take), filled); filled += take; used += take;
          if (filled === CHUNK) { await store.append(at, block); at += CHUNK; block = new Uint8Array(CHUNK); filled = 0; moved(at); }
        }
      }
      // 最後の半端は、全部届いた時だけ書く。途中で切れた時は、4MB の区切りから続ける。
      if (filled && at + filled === part.bytes) { await store.append(at, block.slice(0, filled)); at += filled; moved(at); }
    } finally { await reader.cancel().catch(() => {}); }
    if (at !== part.bytes) throw Error('途中で切れました。もう一度押すと、続きから受け取ります。');
  }
  const stamp = await store.stamp(), hash = createSha256();
  for await (const chunk of store.chunks()) { signal?.throwIfAborted(); hash.update(chunk); }
  if (hash.hex() !== part.digest) {
    if (await store.stamp() === stamp) await store.reset();
    throw Error('届いた物が、決めた版と違うので捨てました。もう一度押してください。');
  }
  if (!await store.markVerified(stamp, part.bytes)) throw Error('別の画面で受け取りが変わりました。もう一度押してください。');
}
export async function registerEveOffline() {
  if (typeof navigator === 'undefined') return;
  await navigator.serviceWorker?.register('/noah-sw.js', { scope: '/noah', updateViaCache: 'none' }).catch(() => null);
}
/** 頭脳を、この端末に届ける。途中で切れても、次は続きから。progress は 0〜1。 */
export async function prepareEveBrowser(options: { signal?: AbortSignal; progress?: (part: number) => void } = {}) {
  const work = async () => {
    for (const name of RUNTIME_FILES) await runtimeFile(name, options.signal);
    let before = 0;
    for (const part of PARTS) {
      const store = await browserModelStore(part.digest);
      await downloadEveBrowserPart(part, store, options.signal, bytes => options.progress?.((before + bytes) / TOTAL));
      before += part.bytes;
    }
    // 端末の空きが減った時に、ブラウザが勝手に消しにくくする。断られても使える。
    await navigator.storage?.persist?.().catch(() => false);
    // 通信が切れた時に /noah を開くと、端末の中のエヴァが出るようにする。
    await registerEveOffline();
  };
  // 2 つの画面が同時に始めても、受け取りは 1 つにする。
  if (navigator.locks) await navigator.locks.request('eve-browser-parts', { signal: options.signal }, work); else await work();
}

function eveTalkConsentError(): Error | null {
  if (eveConsent(EVE_BROWSER_BASE.digest)?.answer === 'agreed') return null;
  const error = Error('エヴァの端末内モデルを使うには、同意が必要です。');
  (error as Error & { code?: string }).code = 'needs-consent';
  return error;
}
function requireEveTalkConsent(): void {
  const error = eveTalkConsentError();
  if (error) throw error;
}

/** 相談専用の受け取り。LoRA・Webの選択・Service Worker設定には触れない。 */
export async function prepareEveTalk(options: { signal?: AbortSignal; progress?: (ratio: number) => void } = {}): Promise<void> {
  requireEveTalkConsent();
  const work = async () => {
    requireEveTalkConsent();
    for (const name of RUNTIME_FILES) await runtimeFile(name, options.signal);
    const store = await browserModelStore(EVE_BROWSER_BASE.digest);
    await downloadEveBrowserPart(EVE_BROWSER_BASE, store, options.signal, bytes => options.progress?.(bytes / EVE_BROWSER_BASE.bytes));
  };
  if (typeof navigator !== 'undefined' && navigator.locks) await navigator.locks.request('eve-browser-parts', { signal: options.signal }, work); else await work();
}

const cut = (text: string, size: number) => text.length <= size ? text : text.slice(0, size - 1).replace(/[\uD800-\uDBFF]$/u, '') + '…';
const HEAD = {
  ja: { reply: '設計しました。担当と条件を確かめてください。', summary: '依頼を、仕事ごとの担当に分けた設計です。', outcome: '担当ごとの成果', input: '依頼の文', none: '条件は分かりました。何をすればいいか教えてください。' },
  en: { reply: 'Here is the design. Please check the roles and conditions.', summary: 'Your request, split into one role per kind of work.', outcome: 'One result per role', input: 'The request text', none: 'I understand the condition. What would you like me to do?' },
  zh: { reply: '设计好了。请确认分工和条件。', summary: '把请求按工作种类分给不同的负责人。', outcome: '每个负责人的成果', input: '请求原文', none: '明白了这个条件。请告诉我要做什么。' },
};
/** 札から、今の画面がそのまま出せる設計案を作る。担当は4人までで、超えた分は最後の担当にまとめる。 */
export function eveBrowserDesign(raw: string, answer: string, screen?: string): EveChatReply {
  const labels = readPhoneLabels(raw, answer), head = HEAD[phoneLang(raw, screen)];
  const { agents } = buildPhonePlan(raw, labels, screen, 4);
  // 「しないで」だけの依頼は、設計案を作らずに聞き返す。
  if (!agents.length) return { reply: head.none, plan: null };
  const steps = agents.map(agent => ({ agentId: null as string | null, role: agent.role, output: agent.goal }));
  const plan: EveChatPlan = {
    name: cut(phoneRequest(raw), 40), summary: head.summary, input: head.input, outcome: head.outcome,
    acceptance: cut([...new Set(buildPhonePlan(raw, labels, screen, Infinity).agents.map(agent => agent.expect))].join(' '), 300),
    steps: steps.map(step => ({ ...step, role: cut(step.role, 180), output: cut(step.output, 180) })),
  };
  // Keep LoRA's trained classification prompt intact. Do not turn negative lines into new jobs.
  const requested = phoneLines(raw).filter((_, i) => Array.isArray(labels[i])).join(' ');
  const suggestions = eveSkillDecisions(requested).slice(0, 3);
  let summary = head.reply;
  if (suggestions.length && head === HEAD.ja) {
    const checks = suggestions.map(({ fit }) => fit.check).join('、');
    const condition = plan.acceptance + ' 確認案は「' + checks + '」。';
    if (condition.length <= 300) plan.acceptance = condition;
    summary += '\n未検証の候補です。接続や実行はしていません。';
    for (const { fit, decision } of suggestions) {
      summary += '\n' + eveSkillReference(fit, decision);
    }
  }
  if (suggestions.length && head !== HEAD.ja) {
    // Catalog prose is Japanese. In other locales retain only recognizable names,
    // and keep the localized acceptance conditions from the phone planner intact.
    const names = suggestions.flatMap(({ fit }) =>
      [fit.name, ...fit.aliases].filter(word => /^[a-z]/iu.test(word) &&
        requested.toLowerCase().includes(word.toLowerCase())).slice(0, 1));
    if (names.length) summary += head === HEAD.zh
      ? '\n请先核对现有候选项是否符合要求（' + names.join('、') + '）。尚未连接、执行或验收。'
      : '\nCheck existing options for ' + names.join(', ') + ' first. No connection, execution or validation has been made.';
  }
  const reply = parseEveChatReply({ reply: summary, plan }, []);
  if (!reply) throw Error('設計案の形にできませんでした。');
  return reply;
}

const TALK = 'You are Eve. Answer in the language of the user, briefly and clearly. You run inside this device without the internet: say so when a question needs current facts, and never claim to have searched, sent, or run anything.';
export class EveInBrowser {
  private readonly talkOnly: boolean;
  private withUpdate = false;
  private engine: Engine | null = null;
  private opening: Promise<Engine> | null = null;
  private busy = false;
  private closing = false;
  private running: Promise<unknown> | null = null;
  private closed: Promise<void> | null = null;
  constructor(talkOnly = false) {
    this.talkOnly = talkOnly;
  }
  private async open(): Promise<Engine> {
    if (this.engine) return this.engine;
    this.opening ??= (async () => {
      if (this.talkOnly) requireEveTalkConsent();
      if (!await (this.talkOnly ? eveTalkReady() : eveBrowserReady())) throw Error('エヴァの頭脳が、まだこの端末に届いていません。');
      const parts = this.talkOnly ? [EVE_BROWSER_BASE] : [EVE_BROWSER_BASE, ...ADAPTERS];
      const [base, ...skills] = await Promise.all(parts.map(async part => (await browserModelStore(part.digest)).blob()));
      this.withUpdate = !this.talkOnly && await hasEveUpdate();
      if (!this.talkOnly && this.withUpdate) skills.push(await (await browserModelStore(weights.update.sha)).blob());
      const [script, wasm, compat] = await Promise.all(RUNTIME_FILES.map(async name => URL.createObjectURL(await (await runtimeFile(name)).blob())));
      try {
        const runtime = await import(/* @vite-ignore */ script);
        const engine: Engine = new runtime.Wllama({ default: wasm }, { logger: runtime.LoggerWithoutDebug, suppressNativeLog: true, cacheManager: {} });
        engine.setCompat({ wasm: compat });
        const modelOptions: Record<string, unknown> = { n_ctx: CONTEXT, n_batch: 64, n_threads: 1, n_gpu_layers: 0 };
        if (!this.talkOnly) Object.assign(modelOptions, {
          lora_adapters: skills.map(blob => ({ blob, scale: 0 })),
          lora_init_without_apply: true,
        });
        try { await engine.loadModel([base], modelOptions); }
        catch (error) { await engine.exit().catch(() => {}); throw error; }
        return this.engine = engine;
      } finally { for (const url of [script, wasm, compat]) URL.revokeObjectURL(url); }
    })().finally(() => { this.opening = null; });
    return this.opening;
  }
  private async alone<T>(work: (engine: Engine) => Promise<T>): Promise<T> {
    if (this.closing) throw Error('エヴァを閉じています。もう一度準備してください。');
    if (this.busy) throw Error('エヴァは、いま答えている途中です。');
    this.busy = true;
    const running = this.running = (async () => work(await this.open()))();
    try { return await running; } finally { this.busy = false; this.running = null; }
  }
  /** Use the same worker and inspected bytes as the existing Eve conversation. */
  localTask(task: LocalTask, signal: AbortSignal): Promise<string> {
    if (this.talkOnly) return Promise.reject(Error('相談専用のエンジンでは設計・抽出を使えません。'));
    const {skill, prompt, grammar, n_predict, stop} = task;
    return this.alone(async engine => {
      signal.throwIfAborted();
      if (skill === 'update' && !this.withUpdate) throw Error('B-Dの準備が必要です。');
      if (!Number.isInteger(n_predict) || n_predict < 1 || n_predict > 800 || (await engine.tokenize(prompt)).length + n_predict + 20 > CONTEXT)
        throw Error('依頼か資料を短く分けてください。');
      const answer = await engine.createCompletion({ prompt, grammar, temperature: 0, seed: 1, max_tokens: n_predict, stop,
        lora: eveBrowserAdapterSelection(skill, this.withUpdate), abortSignal: signal });
      signal.throwIfAborted();
      return answer.choices[0]?.text ?? '';
    });
  }
  /** 依頼ごとに片方だけ適用する。抜き出しには学習時の文法と指示文を使う。 */
  runSkill(skill: EveBrowserSkill, prompt: string, options: { signal?: AbortSignal; grammar?: string; maxTokens?: number } = {}) {
    if (this.talkOnly) return Promise.reject(Error('相談専用のエンジンでは設計・抽出を使えません。'));
    if (skill !== 'design' && skill !== 'extract') return Promise.reject(Error('使う担当が正しくありません。'));
    const maxTokens = options.maxTokens ?? 400;
    if (!prompt.trim() || !Number.isInteger(maxTokens) || maxTokens < 1 || maxTokens > (skill === 'extract' ? 800 : 500)) return Promise.reject(Error('入力か回答の長さが正しくありません。'));
    return this.alone(async engine => {
      options.signal?.throwIfAborted();
      if ((await engine.tokenize(prompt)).length > CONTEXT - maxTokens - 20) throw Error('依頼が長すぎます。短く分けてください。');
      const result = await engine.createCompletion({ prompt, grammar: options.grammar, temperature: 0, max_tokens: maxTokens,
        lora: eveBrowserAdapterSelection(skill, this.withUpdate), abortSignal: options.signal });
      options.signal?.throwIfAborted();
      const text = result.choices[0]?.text ?? '';
      if (!text.trim()) throw Error('答えが空でした。もう一度送ってください。');
      return { text, skill };
    });
  }
  /** 依頼を、担当に分けた設計案にする。 */
  design(raw: string, signal?: AbortSignal, screen?: string): Promise<EveChatReply> {
    return this.runSkill('design', phonePrompt(raw), { signal, grammar: phoneGrammar(raw) }).then(result => eveBrowserDesign(raw, result.text, screen));
  }
  /** 照合には依頼時点の原文だけを使う。モデルの出力を別の仕事の指示にはしない。 */
  async extract(input: ExtractAsk, source: string, signal?: AbortSignal) {
    const { ask, raw } = checkedExtractInput(input, source);
    const { text } = await this.runSkill('extract', extractPrompt(ask, raw), {
      signal, grammar: extractGrammar(ask), maxTokens: 800,
    });
    signal?.throwIfAborted();
    return readExtract(ask, raw, text);
  }
  /** ふつうの相談。古い発言から落として、入る分だけ渡す。 */
  talk(messages: EveChatMessage[], options: { signal?: AbortSignal; onText?: (text: string) => void } = {}): Promise<EveChatReply> {
    if (!messages.length || !messages.at(-1)?.content.trim()) return Promise.reject(Error('相談の文を入力してください。'));
    if (this.talkOnly) {
      const error = eveTalkConsentError();
      if (error) return Promise.reject(error);
    }
    return this.alone(async engine => {
      const kept = [...messages];
      while (kept.length > 1 && (await engine.tokenize(kept.map(item => item.content).join('\n'))).length > CONTEXT - 700) kept.shift();
      if ((await engine.tokenize(kept[0].content)).length > CONTEXT - 700) throw Error('文が長すぎます。短く分けてください。');
      const last = kept.at(-1)!;
      const hints = last.role === 'user' ? eveSkillHints(last.content) : '';
      const include = hints && (await engine.tokenize([TALK + hints, ...kept.map(m => m.content)].join('\n'))).length <= CONTEXT - 700;
      const request: Record<string, unknown> = {
        messages: [{ role: 'system', content: include ? TALK + hints : TALK }, ...kept], stream: true, temperature: 0.4, max_tokens: 500,
        chat_template_kwargs: { enable_thinking: false }, abortSignal: options.signal,
      };
      if (!this.talkOnly) request.lora = eveBrowserAdapterSelection('talk', this.withUpdate);
      const stream = await engine.createChatCompletion(request);
      let text = '';
      for await (const part of stream) { options.signal?.throwIfAborted(); text += part.choices?.[0]?.delta?.content ?? ''; options.onText?.(text); }
      options.signal?.throwIfAborted();
      if (!text.trim()) throw Error('答えが空でした。もう一度送ってください。');
      return { reply: cut(text.trim(), 1600), plan: null };
    });
  }
  /** 開発用。ブラウザ全体の実メモリは別に測り、この値と混同しない。依頼文は含めない。 */
  diagnostics() {
    return this.alone(async engine => {
      let runtime: unknown = null;
      try { runtime = await engine._getDebugInfo?.() ?? null; }
      catch { runtime = { unavailable: true }; } // この固定runtimeにはdebug未対応のビルドもある。
      return { baseBytes: EVE_BROWSER_BASE.bytes, adapterFileBytes: ADAPTERS.map(part => part.bytes),
        distinctStoredAdapterBytes: [...new Map(ADAPTERS.map(part => [part.digest, part.bytes])).values()].reduce((sum, bytes) => sum + bytes, 0),
        adapterDigests: ADAPTERS.map(part => part.digest), runtime };
    });
  }
  close(): Promise<void> {
    this.closing = true;
    return this.closed ??= (async () => {
      await this.running?.catch(() => {});
      if (this.opening) await this.opening.catch(() => {});
      const engine = this.engine;
      this.engine = null;
      await engine?.exit().catch(() => {});
    })();
  }
}

/** LoRAを読まず、相談だけを行う専用の実体。 */
export function createEveTalkEngine(): Pick<EveInBrowser, 'talk' | 'close'> {
  return new EveInBrowser(true);
}
