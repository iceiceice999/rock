/**
 * エヴァを、開いているブラウザの中だけで動かす。アプリも、ファイルを移す事も要らない。
 * 土台（公開の無検閲モデル）は、初めての 1 回だけ自動で届く。エヴァ用に育てた分は約 15MB で、サイトと一緒に届く。
 * 1 つの土台で、ふつうの相談（育てた分を切る）と、設計（育てた分を入れる）の両方をする。
 * 依頼の文を送る処理は、このファイルに無い。
 */
import { createSha256 } from './noah-model-fetch.mjs';
import { browserModelStore } from '../toolkits/noah-llm-trial/store.mjs';
import { parseEveChatReply, type EveChatMessage, type EveChatPlan, type EveChatReply } from './eve-chat.ts';
import { buildPhonePlan, phoneCancellationUpdate, phoneLines, phoneGrammar, phoneLang, phonePrompt, phoneRequest, readPhoneLabels } from './eve-phone.ts';

export type EveBrowserPart = { name: string; url: string; bytes: number; digest: string };
export const EVE_BROWSER_BASE: Readonly<EveBrowserPart> = Object.freeze({
  name: 'Huihui Qwen3.5 0.8B · 無検閲', bytes: 527503840,
  digest: '411e0f945a5d57c63f33bcb5bfa4d5c2711d1ce28cb7635201ac0c311a7dfdf0',
  url: 'https://huggingface.co/mradermacher/Huihui-Qwen3.5-0.8B-abliterated-GGUF/resolve/a8afb4737641a05ee0d02b0cef43ac3b6404db28/Huihui-Qwen3.5-0.8B-abliterated.Q4_K_M.gguf',
});
/** 2026-12-29 に本人の RTX 5080 で育てた分。 */
export const EVE_BROWSER_SKILL: Readonly<EveBrowserPart> = Object.freeze({
  name: 'エヴァの設計', bytes: 14564736, digest: '665ed6a5f1de2a234f225f4c2cb25d50a9c638ec813562e5d16ec8f9066d4fda', url: '/eve-local/eve-design-lora.gguf',
});
/** 切り替えとメモリだけの試験。抽出の学習済み成果ではない。受領後に固定版・hash・容量を更新する。 */
export const EVE_BROWSER_EXTRACTION_SKILL = Object.freeze({ ...EVE_BROWSER_SKILL, name: '抜き出し枠（設計用と同じ重みで試験）', trial: true });
export type EveBrowserSkill = 'design' | 'extract';
const ADAPTERS = [EVE_BROWSER_SKILL, EVE_BROWSER_EXTRACTION_SKILL];
// 同じ試験ファイルは保存・受け取りを重複させず、runtime内では別のadapter IDとして読み込む。
const PARTS = [...new Map([...ADAPTERS, EVE_BROWSER_BASE].map(part => [part.digest, part])).values()], TOTAL = PARTS.reduce((sum, part) => sum + part.bytes, 0);
export function eveBrowserAdapterSelection(skill: EveBrowserSkill | 'talk') {
  return ADAPTERS.map((_, id) => ({ id, scale: skill === (id === 0 ? 'design' : 'extract') ? 1 : 0 }));
}
export const EVE_BROWSER_MB = Math.round(TOTAL / 1e6);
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
  const { agents, hold, title } = buildPhonePlan(raw, labels, screen, 4, 180);
  if (hold) return { reply: {
    ja: '禁止事項をすべて守れるよう、残す仕事と禁止事項を短く分けて教えてください。',
    en: 'Please restate the remaining tasks and restrictions separately and briefly so I can keep every restriction.',
    zh: '请简短地分开说明保留的任务和禁止事项，以免遗漏。',
  }[phoneLang(raw, screen)], plan: null };
  // 「しないで」だけの依頼は、設計案を作らずに聞き返す。
  if (!agents.length) return { reply: head.none, plan: null };
  const steps = agents.map(agent => ({ agentId: null as string | null, role: agent.role, output: agent.goal }));
  const plan: EveChatPlan = {
    name: cut(title ?? phoneRequest(raw), 40), summary: head.summary, input: head.input, outcome: head.outcome,
    acceptance: cut([...new Set(buildPhonePlan(raw, labels, screen, Infinity).agents.map(agent => agent.expect))].join(' '), 300),
    steps: steps.map(step => ({ ...step, role: cut(step.role, 180) })),
  };
  const reply = parseEveChatReply({ reply: head.reply, plan }, []);
  if (!reply) throw Error('設計案の形にできませんでした。');
  return reply;
}

/** この会話の直前の端末内設計だけを修正できる。取り消した設計は履歴に保ち、操作対象から外す。 */
export type BrowserDesignSource = { raw: string; answer: string };
export type BrowserTurn = EveChatMessage & { plan?: EveChatPlan | null; browserSource?: BrowserDesignSource; retiredPlan?: EveChatPlan };
export function retireBrowserPlan<T extends BrowserTurn>(history: T[], replace: boolean): T[] {
  if (!replace) return history;
  return history.map((item, i) => i === history.length - 1 && item.role === 'assistant' && item.plan && item.browserSource
    ? { ...item, retiredPlan: item.plan, plan: null, browserSource: undefined } : item);
}

const TALK = 'You are Eve. Answer in the language of the user, briefly and clearly. You run inside this device without the internet: say so when a question needs current facts, and never claim to have searched, sent, or run anything.';
export class EveInBrowser {
  private engine: Engine | null = null;
  private opening: Promise<Engine> | null = null;
  private busy = false;
  private closing = false;
  private running: Promise<unknown> | null = null;
  private closed: Promise<void> | null = null;
  private async open(): Promise<Engine> {
    if (this.engine) return this.engine;
    this.opening ??= (async () => {
      if (!await eveBrowserReady()) throw Error('エヴァの頭脳が、まだこの端末に届いていません。');
      const [base, ...skills] = await Promise.all([EVE_BROWSER_BASE, ...ADAPTERS].map(async part => (await browserModelStore(part.digest)).blob()));
      const [script, wasm, compat] = await Promise.all(RUNTIME_FILES.map(async name => URL.createObjectURL(await (await runtimeFile(name)).blob())));
      try {
        const runtime = await import(/* @vite-ignore */ script);
        const engine: Engine = new runtime.Wllama({ default: wasm }, { logger: runtime.LoggerWithoutDebug, suppressNativeLog: true, cacheManager: {} });
        engine.setCompat({ wasm: compat });
        try { await engine.loadModel([base], { n_ctx: CONTEXT, n_batch: 64, n_threads: 1, n_gpu_layers: 0,
          lora_adapters: skills.map(blob => ({ blob, scale: 0 })), lora_init_without_apply: true }); }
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
  /** 依頼ごとに片方だけ適用する。試験用extractの結果を学習済み抽出と呼ばない。 */
  runSkill(skill: EveBrowserSkill, prompt: string, options: { signal?: AbortSignal; grammar?: string; maxTokens?: number } = {}) {
    if (skill !== 'design' && skill !== 'extract') return Promise.reject(Error('使う担当が正しくありません。'));
    const maxTokens = options.maxTokens ?? 400;
    if (!prompt.trim() || !Number.isInteger(maxTokens) || maxTokens < 1 || maxTokens > 500) return Promise.reject(Error('入力か回答の長さが正しくありません。'));
    return this.alone(async engine => {
      options.signal?.throwIfAborted();
      if ((await engine.tokenize(prompt)).length > CONTEXT - maxTokens - 20) throw Error('依頼が長すぎます。短く分けてください。');
      const result = await engine.createCompletion({ prompt, grammar: options.grammar, temperature: 0, max_tokens: maxTokens,
        lora: eveBrowserAdapterSelection(skill), abortSignal: options.signal });
      options.signal?.throwIfAborted();
      const text = result.choices[0]?.text ?? '';
      if (!text.trim()) throw Error('答えが空でした。もう一度送ってください。');
      return { text, skill, trial: skill === 'extract' && EVE_BROWSER_EXTRACTION_SKILL.trial };
    });
  }
  /** 依頼を、担当に分けた設計案にする。 */
  design(raw: string, signal?: AbortSignal, screen?: string): Promise<EveChatReply> {
    return this.designTurn(raw, undefined, signal, screen).then(({ reply, plan }) => ({ reply, plan }));
  }
  /** 取消だけの次の発言には再推論しない。前回と同じ札を使い、残った担当を組み直す。 */
  async designTurn(raw: string, previous?: BrowserTurn, signal?: AbortSignal, screen?: string) {
    signal?.throwIfAborted();
    const prior = previous?.role === 'assistant' && previous.plan ? previous.browserSource : undefined;
    const replace = !!prior && phoneCancellationUpdate(raw, screen);
    let source: BrowserDesignSource;
    if (prior && replace) {
      const before = readPhoneLabels(prior.raw, prior.answer);
      const separator = /[。！？!?；;.]\s*$/u.test(prior.raw) ? ' ' : phoneLang(prior.raw, screen) === 'en' ? '. ' : '。';
      const combined = phoneRequest(prior.raw) + separator + raw;
      const labels = [...before, ...phoneLines(raw).map(() => 'no')];
      // 札を追加できない場合は、古い担当を有効なままにしない。
      if (phoneLines(combined).length !== labels.length) {
        return { reply: HEAD[phoneLang(raw, screen)].none, plan: null, replace, browserSource: undefined };
      }
      source = { raw: combined, answer: JSON.stringify(labels) };
    } else {
      const result = await this.runSkill('design', phonePrompt(raw), { signal, grammar: phoneGrammar(raw) });
      source = { raw, answer: result.text };
    }
    const result = eveBrowserDesign(source.raw, source.answer, screen);
    return { ...result, replace, browserSource: result.plan ? source : undefined };
  }
  /** ふつうの相談。古い発言から落として、入る分だけ渡す。 */
  talk(messages: EveChatMessage[], options: { signal?: AbortSignal; onText?: (text: string) => void } = {}): Promise<EveChatReply> {
    if (!messages.length || !messages.at(-1)?.content.trim()) return Promise.reject(Error('相談の文を入力してください。'));
    return this.alone(async engine => {
      const kept = [...messages];
      while (kept.length > 1 && (await engine.tokenize(kept.map(item => item.content).join('\n'))).length > CONTEXT - 700) kept.shift();
      if ((await engine.tokenize(kept[0].content)).length > CONTEXT - 700) throw Error('文が長すぎます。短く分けてください。');
      const stream = await engine.createChatCompletion({ messages: [{ role: 'system', content: TALK }, ...kept], stream: true, temperature: 0.4, max_tokens: 500,
        lora: eveBrowserAdapterSelection('talk'), chat_template_kwargs: { enable_thinking: false }, abortSignal: options.signal });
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
        extractionTrial: EVE_BROWSER_EXTRACTION_SKILL.trial, runtime };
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
