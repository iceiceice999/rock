/**
 * エヴァを、開いているブラウザの中だけで動かす。アプリも、ファイルを移す事も要らない。
 * 土台（公開の無検閲モデル）は、初めての 1 回だけ自動で届く。エヴァ用に育てた分（設計と抜き出し、各約 15MB）は、サイトと一緒に届く。
 * 1 つの土台で、ふつうの相談（育てた分を切る）、設計、抜き出し（使う方の育てた分だけ入れる）をする。
 * 依頼の文を送る処理は、このファイルに無い。
 */
import { createSha256 } from './noah-model-fetch.mjs';
import { browserModelStore } from '../toolkits/noah-llm-trial/store.mjs';
import { parseEveChatReply, type EveChatMessage, type EveChatPlan, type EveChatReply } from './eve-chat.ts';
import { EXTRACT_MAX, extractGrammar, extractPrompt, extractText, readExtract, type ExtractRow } from './eve-extract.ts';
import { buildPhonePlan, phoneGrammar, phoneLang, phonePrompt, phoneRequest, readPhoneLabels } from './eve-phone.ts';

export type EveBrowserPart = { name: string; url: string; bytes: number; digest: string };
export const EVE_BROWSER_BASE: Readonly<EveBrowserPart> = Object.freeze({
  name: 'Huihui Qwen3.5 0.8B · 無検閲', bytes: 527503840,
  digest: '411e0f945a5d57c63f33bcb5bfa4d5c2711d1ce28cb7635201ac0c311a7dfdf0',
  url: 'https://huggingface.co/mradermacher/Huihui-Qwen3.5-0.8B-abliterated-GGUF/resolve/a8afb4737641a05ee0d02b0cef43ac3b6404db28/Huihui-Qwen3.5-0.8B-abliterated.Q4_K_M.gguf',
});
/** 2026-12-30 に本人から受け取った育てた分。重みは Git に入れず、サイトの /eve-local/ に置く。 */
export const EVE_BROWSER_SKILL: Readonly<EveBrowserPart> = Object.freeze({
  name: 'エヴァの設計', bytes: 14565056, digest: 'ea33640ad088c03385d216aac1319f47b1fdc15217ebc956a3724b3927ed85e3', url: '/eve-local/eve-design-lora-v2.gguf',
});
export const EVE_BROWSER_EXTRACTION_SKILL: Readonly<EveBrowserPart> = Object.freeze({
  name: 'エヴァの抜き出し', bytes: 14565056, digest: 'a589d8091112c0d2529a50815a5c510e7f6ce4ea315efb8e4a6f67c261d91817', url: '/eve-local/eve-extract-lora.gguf',
});
/** 使わなくなった版。新しい部品がそろった後に、端末から消す。 */
const RETIRED = ['665ed6a5f1de2a234f225f4c2cb25d50a9c638ec813562e5d16ec8f9066d4fda'];
export type EveBrowserSkill = 'design' | 'extract';
const ADAPTERS = [EVE_BROWSER_SKILL, EVE_BROWSER_EXTRACTION_SKILL];
// 相談と設計に要るのは設計の部品と土台だけ。抜き出しの部品が無くても、この2つは動く。
const REQUIRED = [EVE_BROWSER_SKILL, EVE_BROWSER_BASE], PARTS = [...ADAPTERS, EVE_BROWSER_BASE], TOTAL = PARTS.reduce((sum, part) => sum + part.bytes, 0);
/** loaded は、読み込んだ育てた分の数。抜き出しの部品が無い時は 1。 */
export function eveBrowserAdapterSelection(skill: EveBrowserSkill | 'talk', loaded = ADAPTERS.length) {
  return ADAPTERS.slice(0, loaded).map((_, id) => ({ id, scale: skill === (id === 0 ? 'design' : 'extract') ? 1 : 0 }));
}
export const EVE_BROWSER_MB = Math.round(TOTAL / 1e6);
const CHUNK = 4 * 1024 * 1024, CONTEXT = 2048;
const NO_EXTRACT = '抜き出しの部品が、まだこの端末にありません。上のスイッチを一度切って、もう一度入れると受け取ります。';
const TOO_LONG = '文章が長すぎます。短く分けてください。';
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
    return (await Promise.all([...REQUIRED.map(ready), ...RUNTIME_FILES.map(async name => !!await cache.match(RUNTIME + name))])).every(Boolean);
  } catch { return false; }
}
/** 抜き出しの部品も、この端末にあるか。通信しない。 */
export async function eveBrowserExtractReady(): Promise<boolean> {
  try { return await ready(EVE_BROWSER_EXTRACTION_SKILL); } catch { return false; }
}

export async function downloadEveBrowserPart(part: EveBrowserPart, store: Awaited<ReturnType<typeof browserModelStore>>, signal: AbortSignal | undefined, moved: (bytes: number) => void) {
  let at = await store.size();
  if (at === part.bytes && await store.verified()) return moved(part.bytes);
  if (at > part.bytes || at % CHUNK && at !== part.bytes) { await store.reset(); at = 0; }
  if (at < part.bytes) {
    const response = await fetch(part.url, { signal, credentials: 'omit', headers: at ? { Range: `bytes=${at}-` } : {} });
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
/** 部品を順に受け取る。無くてもよい部品（optional）が受け取れなくても、ほかの部品は受け取る。 */
export async function downloadEveBrowserParts(parts: readonly EveBrowserPart[], optional: EveBrowserPart, signal?: AbortSignal, progress?: (part: number) => void, open = browserModelStore) {
  const total = parts.reduce((sum, part) => sum + part.bytes, 0);
  let before = 0;
  for (const part of parts) {
    const store = await open(part.digest);
    try { await downloadEveBrowserPart(part, store, signal, bytes => progress?.((before + bytes) / total)); }
    catch (error) { if (part !== optional || signal?.aborted) throw error; }
    before += part.bytes;
  }
}
/** 頭脳を、この端末に届ける。途中で切れても、次は続きから。progress は 0〜1。 */
export async function prepareEveBrowser(options: { signal?: AbortSignal; progress?: (part: number) => void } = {}) {
  const work = async () => {
    for (const name of RUNTIME_FILES) await runtimeFile(name, options.signal);
    await downloadEveBrowserParts(PARTS, EVE_BROWSER_EXTRACTION_SKILL, options.signal, options.progress);
    for (const digest of RETIRED) await browserModelStore(digest).then(store => store.reset()).catch(() => {});
    // 端末の空きが減った時に、ブラウザが勝手に消しにくくする。断られても使える。
    await navigator.storage?.persist?.().catch(() => false);
    // 通信が切れた時に /noah を開くと、端末の中のエヴァが出るようにする。
    await navigator.serviceWorker?.register('/noah-sw.js', { scope: '/noah', updateViaCache: 'none' }).catch(() => null);
  };
  // 2 つの画面が同時に始めても、受け取りは 1 つにする。
  if (navigator.locks) await navigator.locks.request('eve-browser-parts', { signal: options.signal }, work); else await work();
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
  const reply = parseEveChatReply({ reply: head.reply, plan }, []);
  if (!reply) throw Error('設計案の形にできませんでした。');
  return reply;
}

const TALK = 'You are Eve. Answer in the language of the user, briefly and clearly. You run inside this device without the internet: say so when a question needs current facts, and never claim to have searched, sent, or run anything.';
export class EveInBrowser {
  private engine: Engine | null = null;
  private opening: Promise<Engine> | null = null;
  private busy = false;
  private closing = false;
  private running: Promise<unknown> | null = null;
  private closed: Promise<void> | null = null;
  private loaded = ADAPTERS.length;
  private async open(): Promise<Engine> {
    if (this.engine) return this.engine;
    this.opening ??= (async () => {
      if (!await eveBrowserReady()) throw Error('エヴァの頭脳が、まだこの端末に届いていません。');
      const parts = await eveBrowserExtractReady() ? ADAPTERS : [EVE_BROWSER_SKILL];
      const [base, ...skills] = await Promise.all([EVE_BROWSER_BASE, ...parts].map(async part => (await browserModelStore(part.digest)).blob()));
      const [script, wasm, compat] = await Promise.all(RUNTIME_FILES.map(async name => URL.createObjectURL(await (await runtimeFile(name)).blob())));
      try {
        const runtime = await import(/* @vite-ignore */ script);
        const engine: Engine = new runtime.Wllama({ default: wasm }, { logger: runtime.LoggerWithoutDebug, suppressNativeLog: true, cacheManager: {} });
        engine.setCompat({ wasm: compat });
        try { await engine.loadModel([base], { n_ctx: CONTEXT, n_batch: 64, n_threads: 1, n_gpu_layers: 0,
          lora_adapters: skills.map(blob => ({ blob, scale: 0 })), lora_init_without_apply: true }); }
        catch (error) { await engine.exit().catch(() => {}); throw error; }
        this.loaded = skills.length;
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
  /** 依頼ごとに、使う方の育てた分だけを適用する。 */
  runSkill(skill: EveBrowserSkill, prompt: string, options: { signal?: AbortSignal; grammar?: string; maxTokens?: number } = {}) {
    if (skill !== 'design' && skill !== 'extract') return Promise.reject(Error('使う担当が正しくありません。'));
    const maxTokens = options.maxTokens ?? 400;
    if (!prompt.trim() || !Number.isInteger(maxTokens) || maxTokens < 1 || maxTokens > 500) return Promise.reject(Error('入力か回答の長さが正しくありません。'));
    return this.alone(async engine => {
      if (skill === 'extract' && this.loaded < 2) throw Error(NO_EXTRACT);
      options.signal?.throwIfAborted();
      if ((await engine.tokenize(prompt)).length > CONTEXT - maxTokens - 20) throw Error('依頼が長すぎます。短く分けてください。');
      const result = await engine.createCompletion({ prompt, grammar: options.grammar, temperature: 0, max_tokens: maxTokens,
        lora: eveBrowserAdapterSelection(skill, this.loaded), abortSignal: options.signal });
      options.signal?.throwIfAborted();
      const text = result.choices[0]?.text ?? '';
      if (!text.trim()) throw Error('答えが空でした。もう一度送ってください。');
      return { text, skill };
    });
  }
  /** 文章から、頼まれた項目を抜き出す。長い文は切り詰めずに断る。full は、一度に読める数まで埋まった印。 */
  extract(text: string, find: string, fields: string[], signal?: AbortSignal): Promise<{ rows: ExtractRow[]; missing: number; full: boolean }> {
    const ask = { find: find.trim(), fields }, source = extractText(text);
    if (!source) return Promise.reject(Error('抜き出す文章を入れてください。'));
    if (!ask.find) return Promise.reject(Error('何を探すかを入れてください。'));
    // 2048 にはとても入らない長さは、頭脳を読み込む前に断る。
    if (source.length > 20_000) return Promise.reject(Error(TOO_LONG));
    let prompt: string;
    try { prompt = extractPrompt(ask, text); } catch (error) { return Promise.reject(error); }
    return this.alone(async engine => {
      if (this.loaded < 2) throw Error(NO_EXTRACT);
      signal?.throwIfAborted();
      // 答えは文章の言葉の写し。文章の長さに 200 を足した分（多くて 800）の空きが無ければ、始めない。
      const room = CONTEXT - (await engine.tokenize(prompt)).length - 20;
      if (room < Math.min(800, (await engine.tokenize(source)).length + 200)) throw Error(TOO_LONG);
      const result = await engine.createCompletion({ prompt, grammar: extractGrammar(ask), temperature: 0, max_tokens: Math.min(800, room),
        lora: eveBrowserAdapterSelection('extract', this.loaded), abortSignal: signal });
      signal?.throwIfAborted();
      const answer = result.choices[0]?.text ?? '';
      let list: unknown;
      // 形は決めて書かせるので、読めないのは途中で切れた時。
      try { list = JSON.parse(answer); } catch { throw Error('答えが途中で切れました。文章を短く分けて、もう一度試してください。'); }
      return { ...readExtract(ask, text, answer), full: Array.isArray(list) && list.length === EXTRACT_MAX };
    });
  }
  /** 依頼を、担当に分けた設計案にする。 */
  design(raw: string, signal?: AbortSignal, screen?: string): Promise<EveChatReply> {
    return this.runSkill('design', phonePrompt(raw), { signal, grammar: phoneGrammar(raw) }).then(result => eveBrowserDesign(raw, result.text, screen));
  }
  /** ふつうの相談。古い発言から落として、入る分だけ渡す。 */
  talk(messages: EveChatMessage[], options: { signal?: AbortSignal; onText?: (text: string) => void } = {}): Promise<EveChatReply> {
    if (!messages.length || !messages.at(-1)?.content.trim()) return Promise.reject(Error('相談の文を入力してください。'));
    return this.alone(async engine => {
      const kept = [...messages];
      while (kept.length > 1 && (await engine.tokenize(kept.map(item => item.content).join('\n'))).length > CONTEXT - 700) kept.shift();
      if ((await engine.tokenize(kept[0].content)).length > CONTEXT - 700) throw Error('文が長すぎます。短く分けてください。');
      const stream = await engine.createChatCompletion({ messages: [{ role: 'system', content: TALK }, ...kept], stream: true, temperature: 0.4, max_tokens: 500,
        lora: eveBrowserAdapterSelection('talk', this.loaded), chat_template_kwargs: { enable_thinking: false }, abortSignal: options.signal });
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
      return { baseBytes: EVE_BROWSER_BASE.bytes, adapterFileBytes: ADAPTERS.slice(0, this.loaded).map(part => part.bytes), runtime };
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
