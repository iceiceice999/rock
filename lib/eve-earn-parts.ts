/**
 * 稼ぐ運転から、Eve が作った部品へ渡すサーバー側の境界。
 *
 * このファイルは、既存の部品の中身を作り直さない。無料 Worker の既存
 * `action: "chat"` を EveLlm の形へ包み、Node 専用の画像 rasterizer の代わりに
 * Worker 側が渡す PNG renderer を受け取るだけにする。
 *
 * `versionOf` は「今のコードの hash」だけではなく、同じ見本を通った版だけを返す
 * 口である。未配備・未検証・読めない時は null にする。したがって、この境界から
 * 呼ぶ前に必ず準備中で止まり、未検証の部品を verified として扱う道はない。
 */

import { eveCheckAccept, type EveAgentRef, type EveAcceptRule } from './eve-combination.ts';
import type { EveAgentCaller } from './eve-combination-paper.ts';
import { eveStableJson } from './eve-glue.ts';
import { eveWriteArticle } from './eve-part-article.ts';
import { eveCheckAd } from './eve-part-adcheck.ts';
import { eveMakeEyecatch, EVE_IMAGE_SIZE, type EveImageElement, type EveImage, type EveRasterize } from './eve-part-image.ts';
import { eveCompareOffers } from './eve-part-offers.ts';
import { eveResearchKeywords } from './eve-part-research.ts';
import { eveReadResults } from './eve-part-results.ts';
import { eveReadTerms } from './eve-part-terms.ts';
import { eveWriteScript } from './eve-part-writer.ts';
import { eveBuildLp } from './eve-part-lp.ts';
import { evePrepareBlogPost } from './eve-part-blog.ts';
import { eveSpecifyTool, eveAssembleTool, eveTestTool } from './eve-part-tools.ts';
import { eveMakeDigitalProduct } from './eve-part-digital.ts';
import { evePrepareSnsPost } from './eve-part-sns.ts';
import { evePrepareBundle } from './eve-part-host.ts';
import { EVE_PART_FILES, evePartVersion } from './eve-part-registry.ts';
import { EVE_VERIFY_TASKS, type EveVerifyTask } from './eve-verify.ts';
import { type EveLlm, type EveLlmMessage } from './eve-part-llm.ts';

/** 現在配備済みの noah-cloud-agents Worker が持つ、読み取り専用のモデル action。 */
export const EVE_EARN_WORKER_ACTION = 'chat' as const;

/** 既存の実行役で、見本を確かめた版だけを呼ぶ。 */
export const EVE_EARN_PARTS = Object.freeze({
  'tracking.results': { ref: 'eve-part:results-csv', kind: 'pure' },
  'content.script': { ref: 'eve-part:script-writer', kind: 'llm' },
  'research.market': { ref: 'eve-part:keyword-research', kind: 'llm' },
  'research.terms': { ref: 'eve-part:terms-reader', kind: 'llm' },
  'compliance.check': { ref: 'eve-part:ad-check', kind: 'pure' },
  'research.offer': { ref: 'eve-part:offer-compare', kind: 'pure' },
  'content.article': { ref: 'eve-part:article-writer', kind: 'llm' },
  'content.image': { ref: 'eve-part:eyecatch-image', kind: 'image' },
  'site.build': { ref: 'eve-part:lp-builder', kind: 'pure' },
  'site.host': { ref: 'eve-part:static-bundle', kind: 'pure' },
  'publish.blog': { ref: 'eve-part:blog-package', kind: 'pure' },
  'tool.test': { ref: 'eve-part:small-tool-test', kind: 'pure' },
  'tool.build': { ref: 'eve-part:small-tool-builder', kind: 'pure' },
  'tool.spec': { ref: 'eve-part:small-tool-spec', kind: 'pure' },
  'product.digital': { ref: 'eve-part:digital-product', kind: 'pure' },
  'publish.sns': { ref: 'eve-part:sns-package', kind: 'pure' },
} as const);

export type EveEarnCapability = keyof typeof EVE_EARN_PARTS;
export type EveEarnPartRef = (typeof EVE_EARN_PARTS)[EveEarnCapability]['ref'];

const PART_BY_REF = new Map<EveEarnPartRef, { capability: EveEarnCapability; ref: EveEarnPartRef; kind: 'llm' | 'image' | 'pure' }>(
  (Object.entries(EVE_EARN_PARTS) as [EveEarnCapability, (typeof EVE_EARN_PARTS)[EveEarnCapability]][])
    .map(([capability, part]) => [part.ref, { capability, ...part }]),
);

/** Worker の action chat に渡す候補の最小形。候補は空でもよく、外部の道具を持たせない。 */
export type EveWorkerCandidate = { id: string; name: string; summary: string };
export type EveWorkerChatRequest = {
  action: typeof EVE_EARN_WORKER_ACTION;
  owner: string;
  id: string;
  messages: readonly [{ role: 'user'; content: string }];
  candidates: readonly EveWorkerCandidate[];
  model?: string;
};
export type EveWorkerRuntime = (body: EveWorkerChatRequest) => Promise<Response>;

export type EveWorkerLlmOptions = {
  /** 既存 Worker へ送る server-only runtime。認証値はこの関数の外で保持する。 */
  runtime: EveWorkerRuntime;
  /** Worker が要求する owner の digest。本人の生の識別子を部品へ渡さない。 */
  owner: string;
  /** 1 回の部品呼び出しの id。関数なら section ごとに一意な id を作れる。 */
  id?: string | (() => string);
  /** Worker の action に渡すモデル id。省略時は Worker の既定モデルを使う。 */
  model?: string;
  /** 検証版に含めるモデルの版/hash。Worker の返事に版が無い時の明示的な証拠。 */
  modelVersion?: string;
  candidates?: readonly EveWorkerCandidate[];
};

const OWNER_DIGEST = /^[a-f0-9]{64}$/u;
const UUID_V4 = /^[a-f0-9]{8}-[a-f0-9]{4}-4[a-f0-9]{3}-[89ab][a-f0-9]{3}-[a-f0-9]{12}$/iu;

function workerRequestId(id: EveWorkerLlmOptions['id']): string {
  const value = typeof id === 'function' ? id() : id ?? crypto.randomUUID();
  if (!UUID_V4.test(value)) throw new Error('Worker の実行 id を確認できません。');
  return value;
}

function workerPrompt(messages: readonly EveLlmMessage[]): string {
  // Worker の chat action は system role を受け付けない。部品の固定指示と
  // 入力を 1 つの user message に包むが、入力の中身を Worker の命令に昇格させない。
  return messages.map((message) => {
    const label = message.role === 'system' ? '部品の固定指示（データではない）' : '部品への入力';
    return `${label}:\n${message.content}`;
  }).join('\n\n');
}

function responseBody(value: unknown): Record<string, unknown> {
  return value && typeof value === 'object' && !Array.isArray(value) ? value as Record<string, unknown> : {};
}

/**
 * noah-cloud-agents の既存 action:'chat' を、既存部品が使う EveLlm へ変換する。
 * 新しい Worker action、ジョブ、保存、外部の道具は作らない。
 */
export function eveWorkerLlm(options: EveWorkerLlmOptions): EveLlm {
  if (typeof options.runtime !== 'function' || !OWNER_DIGEST.test(options.owner)) throw new Error('無料 Worker の実行境界を確認できません。');
  const candidates = [...(options.candidates ?? [])];
  return async (request) => {
    if (request.temperature !== 0) throw new Error('EveLlm は温度 0 だけを使います。');
    const body: EveWorkerChatRequest = {
      action: EVE_EARN_WORKER_ACTION,
      owner: options.owner,
      id: workerRequestId(options.id),
      messages: [{ role: 'user', content: workerPrompt(request.messages) }],
      candidates,
      ...(options.model ? { model: options.model } : {}),
    };
    let response: Response;
    try {
      response = await options.runtime(body);
    } catch {
      throw new Error('無料 Worker に接続できません。');
    }
    let data: Record<string, unknown>;
    try { data = responseBody(await response.json()); } catch { data = {}; }
    if (!response.ok) throw new Error(`無料 Worker の action:${EVE_EARN_WORKER_ACTION} が ${response.status} を返しました。`);
    const text = typeof data.reply === 'string' ? data.reply : typeof data.text === 'string' ? data.text : '';
    if (!text.trim()) throw new Error('無料 Worker の返事に本文がありません。');
    const model = typeof data.model === 'string' && data.model.trim()
      ? data.model.trim()
      : options.modelVersion ?? options.model;
    if (!model) throw new Error('無料 Worker のモデル版を確認できません。準備中です。');
    return { text, model };
  };
}

/** Worker が持つ PNG 変換口。Node の fs・font・WASM をこの境界へ持ち込まない。 */
export type EveWorkerImageRender = (element: EveImageElement, size: typeof EVE_IMAGE_SIZE) => Promise<Uint8Array | ArrayBuffer>;
export type EveWorkerImage = EveWorkerImageRender | { render: EveWorkerImageRender };

function imageRenderOf(worker: EveWorkerImage): EveWorkerImageRender {
  const render = typeof worker === 'function' ? worker : worker?.render;
  if (typeof render !== 'function') throw new Error('Worker の画像変換口を確認できません。');
  return render;
}

/** Worker renderer の返事を、既存の eveMakeEyecatch が使う rasterizer へ包む。 */
export function eveWorkerRasterizer(worker: EveWorkerImage): EveRasterize {
  const render = imageRenderOf(worker);
  return async (element) => {
    const raw = await render(element, EVE_IMAGE_SIZE);
    const png = raw instanceof Uint8Array ? raw : new Uint8Array(raw);
    if (png.length > 5_000_000 || png.length < 8 || png[0] !== 0x89 || png[1] !== 0x50 || png[2] !== 0x4e || png[3] !== 0x47) {
      throw new Error('Worker の画像変換口が PNG を返しませんでした。');
    }
    return png;
  };
}

/** 既存の形（eveEyecatchElement）をそのまま使い、Worker の PNG 変換だけを注入する。 */
export function eveMakeWorkerEyecatch(input: Record<string, unknown>, worker: EveWorkerImage): Promise<EveImage> {
  return eveMakeEyecatch(input, eveWorkerRasterizer(worker));
}

type EveCanvasContext = {
  fillStyle: string;
  font: string;
  globalAlpha: number;
  fillRect(x: number, y: number, width: number, height: number): void;
  fillText(text: string, x: number, y: number): void;
  measureText(text: string): { width: number };
};
type EveCanvas = {
  getContext(kind: '2d'): EveCanvasContext | null;
  convertToBlob(options: { type: 'image/png' }): Promise<Blob>;
};
type EveCanvasHost = { OffscreenCanvas?: new (width: number, height: number) => EveCanvas };

function px(value: unknown, fallback: number): number {
  if (typeof value === 'number' && Number.isFinite(value)) return value;
  if (typeof value === 'string' && /^-?\d+(?:\.\d+)?(?:px)?$/u.test(value.trim())) return Number.parseFloat(value);
  return fallback;
}

function paddingOf(value: unknown): { top: number; right: number; bottom: number; left: number } {
  const values = typeof value === 'string' ? value.trim().split(/\s+/u).map((v) => px(v, 0)) : [];
  if (values.length === 1) return { top: values[0], right: values[0], bottom: values[0], left: values[0] };
  if (values.length === 2) return { top: values[0], right: values[1], bottom: values[0], left: values[1] };
  if (values.length === 3) return { top: values[0], right: values[1], bottom: values[2], left: values[1] };
  if (values.length >= 4) return { top: values[0], right: values[1], bottom: values[2], left: values[3] };
  return { top: 0, right: 0, bottom: 0, left: 0 };
}

function elementsOf(value: string | EveImageElement | EveImageElement[] | undefined): EveImageElement[] {
  if (Array.isArray(value)) return value;
  return value && typeof value === 'object' ? [value] : [];
}

function textOf(value: string | EveImageElement | EveImageElement[] | undefined): string {
  if (typeof value === 'string') return value;
  return elementsOf(value).map((child) => textOf(child.props.children)).join('');
}

function wrapCanvasText(context: EveCanvasContext, text: string, maxWidth: number): string[] {
  const lines: string[] = [];
  let line = '';
  for (const char of Array.from(text)) {
    const next = line + char;
    if (line && context.measureText(next).width > maxWidth) { lines.push(line); line = char; }
    else line = next;
  }
  if (line || !lines.length) lines.push(line);
  return lines;
}

/**
 * Worker/browser Worker 用の画像実装。OffscreenCanvas がある環境では PNG を作り、
 * 無い環境では準備中にする。Node の font/fs/WASM は読まない。
 */
export function eveWorkerCanvasRasterizer(host: EveCanvasHost = globalThis as unknown as EveCanvasHost): EveWorkerImageRender {
  return async (element, size) => {
    const Canvas = host.OffscreenCanvas;
    if (!Canvas) throw new Error('Worker の OffscreenCanvas が準備中です。');
    const canvas = new Canvas(size.width, size.height);
    const context = canvas.getContext('2d');
    if (!context) throw new Error('Worker の 2D Canvas が準備中です。');
    const root = element.props.style ?? {};
    const padding = paddingOf(root.padding);
    context.fillStyle = String(root.background ?? '#ffffff');
    context.fillRect(0, 0, size.width, size.height);
    context.fillStyle = String(root.color ?? '#ffffff');
    const children = elementsOf(element.props.children);
    const bar = children[0];
    const textContainer = children[1];
    if (bar) {
      const style = bar.props.style ?? {};
      const margins = paddingOf(style.margin);
      context.fillStyle = String(style.background ?? root.color ?? '#ffffff');
      context.fillRect(padding.left + margins.left, margins.top, px(style.width, 8), Math.max(0, size.height - margins.top - margins.bottom));
      context.fillStyle = String(root.color ?? '#ffffff');
    }
    const lineElements = textContainer ? elementsOf(textContainer.props.children) : [];
    const available = Math.max(1, size.width - padding.left - padding.right - px(bar?.props.style?.width, 8) - 24);
    const rows: { text: string; fontSize: number; lineHeight: number; marginTop: number; opacity: number }[] = [];
    for (const child of lineElements) {
      const style = child.props.style ?? {};
      const fontSize = px(style.fontSize, 32);
      const factor = typeof style.lineHeight === 'number' && style.lineHeight < 4 ? style.lineHeight : 1.3;
      const wrapped = wrapCanvasText(context, textOf(child.props.children), available);
      wrapped.forEach((text) => rows.push({ text, fontSize, lineHeight: fontSize * factor, marginTop: px(style.marginTop, 0), opacity: px(style.opacity, 1) }));
    }
    const total = rows.reduce((sum, row) => sum + row.marginTop + row.lineHeight, 0);
    let y = Math.max(padding.top, (size.height - total) / 2);
    const x = padding.left + px(bar?.props.style?.width, 8) + 24;
    for (const row of rows) {
      y += row.marginTop;
      context.font = `${row.fontSize}px "Noto Sans JP", sans-serif`;
      context.globalAlpha = Math.max(0, Math.min(1, row.opacity));
      context.fillText(row.text, x, y);
      y += row.lineHeight;
    }
    context.globalAlpha = 1;
    const blob = await canvas.convertToBlob({ type: 'image/png' });
    return new Uint8Array(await blob.arrayBuffer());
  };
}

export class EveEarnPartPreparingError extends Error {
  readonly state = 'preparing' as const;
  readonly ref: string;
  constructor(ref: string, reason = '部品の版または実検証がまだありません。') {
    super(`「${ref}」は準備中です。${reason}`);
    this.name = 'EveEarnPartPreparingError';
    this.ref = ref;
  }
}

export type EveEarnPartRunner = (input: Readonly<Record<string, unknown>>) => Promise<unknown>;
export type EveEarnPartRunnerDeps = {
  llm?: EveLlm;
  image?: EveWorkerImage;
  /** 需要・URL の読み取り口。渡されない時は外部へ読みに行かず準備中にする。 */
  fetch?: typeof fetch;
  now?: () => number;
};

const hasTermsText = (input: Readonly<Record<string, unknown>>) =>
  (typeof input.terms === 'string' && input.terms.trim() !== '') ||
  (typeof input['提供元の規約・登録要件'] === 'string' && String(input['提供元の規約・登録要件']).trim() !== '');

/** 既存部品の実装を、Worker 依存を引数として受け取る runner に束ねる。 */
export function eveEarnPartRunners(deps: EveEarnPartRunnerDeps): Readonly<Record<EveEarnPartRef, EveEarnPartRunner>> {
  const needLlm = () => {
    if (!deps.llm) throw new EveEarnPartPreparingError('eve-part:llm', 'Worker の EveLlm がまだ渡されていません。');
    return deps.llm;
  };
  const noExternalFetch: typeof fetch = async () => {
    throw new EveEarnPartPreparingError('eve-part:external-read', '外部の読み取り口が未接続です。');
  };
  return {
    'eve-part:results-csv': async (input) => eveReadResults(input),
    'eve-part:ad-check': async (input) => eveCheckAd(input),
    'eve-part:offer-compare': async (input) => eveCompareOffers(input, { now: deps.now }),
    'eve-part:lp-builder': async (input) => eveBuildLp(input),
    'eve-part:static-bundle': async (input) => evePrepareBundle(input),
    'eve-part:blog-package': async (input) => evePrepareBlogPost(input),
    'eve-part:small-tool-test': async (input) => eveTestTool(input),
    'eve-part:small-tool-builder': async (input) => eveAssembleTool(input),
    'eve-part:small-tool-spec': async (input) => eveSpecifyTool(input),
    'eve-part:digital-product': async (input) => eveMakeDigitalProduct(input),
    'eve-part:sns-package': async (input) => evePrepareSnsPost(input),
    'eve-part:keyword-research': async (input) => {
      if (!deps.fetch) throw new EveEarnPartPreparingError('eve-part:keyword-research', '検索結果の読み取り口が未接続です。');
      return eveResearchKeywords(input, { llm: needLlm(), fetch: deps.fetch, now: deps.now });
    },
    'eve-part:script-writer': async (input) => (await eveWriteScript(input, needLlm())).text,
    'eve-part:terms-reader': async (input) => {
      if (!hasTermsText(input) && (typeof input.url !== 'string' || !input.url || !deps.fetch)) {
        throw new EveEarnPartPreparingError('eve-part:terms-reader', '規約 URL の読み取り口が未接続です。');
      }
      return eveReadTerms(input, { llm: needLlm(), fetch: deps.fetch ?? noExternalFetch, now: deps.now });
    },
    'eve-part:article-writer': async (input) => (await eveWriteArticle(input, needLlm())).text,
    'eve-part:eyecatch-image': async (input) => {
      if (!deps.image) throw new EveEarnPartPreparingError('eve-part:eyecatch-image', 'Worker の画像変換口が未接続です。');
      return eveMakeWorkerEyecatch(input, deps.image);
    },
  };
}

export type EveEarnPartCallDeps = EveEarnPartRunnerDeps & {
  /** 検証済みの現在版だけを返す。無い時は null（版だけ計算できても返さない）。 */
  versionOf: (ref: string) => Promise<string | null>;
};

export type EveEarnVerificationRecord = {
  ref: string;
  version: string;
  model?: string | null;
  /** 既存記録は Node / 手元モデル。Worker で同じ見本を通った時だけ worker を明示する。 */
  runtime?: 'node' | 'worker';
  ok?: boolean;
  verification?: { ok?: boolean };
};

/** data/eve-verifications/*-parts.json の最新 pass を拾った静的な初期値。試験で files の hash を照合する。 */
export const EVE_EARN_VERIFIED_PARTS: readonly EveEarnVerificationRecord[] = [
  { ref: 'eve-part:results-csv', version: '4aa85f4e496747ff95d158fee01b8bfbb253ee1fac4cbff8325cf08417ada02e' },
  { ref: 'eve-part:script-writer', version: 'd7a59ace9caf17a4907d8f1d46da5a88d3bd6aac56586843e6370cd113cced76', model: 'qwen2.5-3b-instruct-q4_k_m.gguf#626b4a6678b86442' },
  { ref: 'eve-part:keyword-research', version: '7f46d1d8853b855dc97290c6c7bb8e3e20ac43470c2d66a1d944dc0d483b91ff', model: 'qwen2.5-3b-instruct-q4_k_m.gguf#626b4a6678b86442' },
  { ref: 'eve-part:terms-reader', version: '7ff8d75ab9792215f70bc71b5e0b199be9deccfb6d2c45bf37284fcafb501376', model: 'qwen2.5-3b-instruct-q4_k_m.gguf#626b4a6678b86442' },
  { ref: 'eve-part:ad-check', version: '9adeb66c1564003d176ba00836add4953bae714f0df84b988bf1884f9402aecc' },
  { ref: 'eve-part:offer-compare', version: 'd381262de7560d9416073b88cc43a77df1fb759c1facbb58d7ae46f56e12f1ab' },
  { ref: 'eve-part:article-writer', version: '9f3168730a05af8ac4491cc0b818085e9ed507e8e0cc2d6313a8c463e71f68b6', model: 'qwen2.5-3b-instruct-q4_k_m.gguf#626b4a6678b86442' },
  { ref: 'eve-part:eyecatch-image', version: '7fa153cf670a63aa6ba1340cccdc8d99f18e63d3a125fbf0eea33d8517a4d048' },
  { ref: 'eve-part:lp-builder', version: '457fe7efa9361b02de8f987efa88b08308ef4c6b319ecd9831ef5353411cc35f' },
  { ref: 'eve-part:static-bundle', version: 'c6b4ddf2119a5f54f02682720b44a8a5862b6aa468819c3896a44020cabe5a4d' },
  { ref: 'eve-part:blog-package', version: 'c4d2354e831afcd2853acac5b9af9d0b4264dc3c02875de0c1a6947e3024dbad' },
  { ref: 'eve-part:sns-package', version: '8c85b75be6effd43312646e3ea41c91b0fc0e3840ee066edf68f53b2e2987ff7' },
  { ref: 'eve-part:digital-product', version: 'b71a241d60e00a587e9b550c5ab0d6db2e655f0995dd6ff48429f0944021627c' },
  { ref: 'eve-part:small-tool-spec', version: 'ff4cdc556b0ce1db2231429fa46cb42a2d4b99cac3076369cef97566961f1b80' },
  { ref: 'eve-part:small-tool-builder', version: 'ff4cdc556b0ce1db2231429fa46cb42a2d4b99cac3076369cef97566961f1b80' },
  { ref: 'eve-part:small-tool-test', version: 'ff4cdc556b0ce1db2231429fa46cb42a2d4b99cac3076369cef97566961f1b80' },
] as const;

export type EveEarnVersionOptions = {
  records?: readonly EveEarnVerificationRecord[];
  /** 渡された時だけ、registry の全ファイルから現在 hash を再計算する。 */
  read?: (file: string) => string | Promise<string>;
  /** LLM 部品では、検証記録に含まれるモデル版と一致する時だけ返す。 */
  modelVersion?: string;
};

/** 既存検証記録と、必要なら現在の全ソース hash を照合する版の口。 */
export function eveEarnVerifiedVersionOf(options: EveEarnVersionOptions = {}): (ref: string) => Promise<string | null> {
  const fromExistingJson = options.records === undefined;
  const records = options.records ?? EVE_EARN_VERIFIED_PARTS;
  const byRef = new Map(records.filter((record) => fromExistingJson || record.ok === true || record.verification?.ok === true).map((record) => [record.ref, record]));
  return async (ref) => {
    const record = byRef.get(ref);
    const spec = EVE_PART_FILES[ref];
    if (!record || !spec || !/^[a-f0-9]{64}$/u.test(record.version)) return null;
    // LLM の手元 Qwen と Node の PNG は、Worker の実検証の代わりにしない。
    if ((spec.llm || ref === 'eve-part:eyecatch-image') && record.runtime !== 'worker') return null;
    if (spec.llm && (!options.modelVersion || options.modelVersion !== record.model)) return null;
    if (options.read) {
      try {
        const current = await evePartVersion(ref, options.read, spec.llm ? options.modelVersion! : null);
        if (current !== record.version) return null;
      } catch {
        return null;
      }
    }
    return record.version;
  };
}

export type EveEarnPartsOptions = EveEarnPartRunnerDeps & {
  /** 既存 action:'chat' を使う場合の Worker 口。llm を明示すればそちらを優先する。 */
  worker?: EveWorkerLlmOptions;
  /** 画像を明示しない時は Worker の OffscreenCanvas 実装を使う。 */
  canvas?: EveCanvasHost;
  versionOf?: (ref: string) => Promise<string | null>;
  verified?: readonly EveEarnVerificationRecord[];
  read?: (file: string) => string | Promise<string>;
  modelVersion?: string;
};

/** サーバー実行側へ渡す完成形。LLM が未配備でも、検証済みの純粋部品はそのまま呼べる。 */
export function createEveEarnParts(options: EveEarnPartsOptions = {}) {
  const llm = options.llm ?? (options.worker ? eveWorkerLlm(options.worker) : undefined);
  const image = options.image ?? eveWorkerCanvasRasterizer(options.canvas);
  const versionOf = options.versionOf ?? eveEarnVerifiedVersionOf({
    records: options.verified,
    read: options.read,
    modelVersion: options.modelVersion ?? options.worker?.modelVersion,
  });
  const call = createEveEarnPartCaller({ ...options, llm, image, versionOf });
  return { call, versionOf };
}

function partFor(ref: string) {
  return PART_BY_REF.get(ref as EveEarnPartRef) ?? null;
}

/**
 * server runner に渡す `{ call, versionOf }` の call を作る。
 * versionOf が null、版が違う、依存する Worker 口が未接続のいずれでも、部品を呼ばずに
 * 準備中で止める。
 */
export function createEveEarnPartCaller(deps: EveEarnPartCallDeps): EveAgentCaller {
  const runners = eveEarnPartRunners(deps);
  return async (agent: EveAgentRef, input) => {
    const part = partFor(agent.ref);
    if (!part || agent.tool !== 'run') throw new Error(`「${agent.ref}」は稼ぎ用の部品ではありません。`);
    let live: string | null = null;
    try { live = await deps.versionOf(agent.ref); } catch { live = null; }
    if (!live) throw new EveEarnPartPreparingError(agent.ref);
    if (live !== agent.version) throw new Error(`「${agent.ref}」の版が変わりました。確かめ直すまで呼びません。`);
    const output = await runners[part.ref](input);
    return { output, costYen: 0 };
  };
}

/** 親のサーバー実装で使いやすい別名。返す形は call/versionOf/runners の 3 つ。 */
export function createEveEarnPartRuntime(deps: EveEarnPartCallDeps) {
  return { call: createEveEarnPartCaller(deps), versionOf: deps.versionOf, runners: eveEarnPartRunners(deps) };
}

export type EveEarnPartReadiness = {
  ref: EveEarnPartRef;
  capability: EveEarnCapability;
  state: 'ready' | 'preparing';
  verified: boolean;
  version: string | null;
  reason: string;
};

/** 部品を呼ぶ前の表示・分岐用。ここでも versionOf は検証済み版だけを返す契約。 */
export async function eveEarnPartReadiness(ref: string, versionOf: (ref: string) => Promise<string | null>): Promise<EveEarnPartReadiness> {
  const part = partFor(ref);
  if (!part) throw new Error(`「${ref}」は稼ぎ用の部品ではありません。`);
  let version: string | null = null;
  try { version = await versionOf(ref); } catch { version = null; }
  if (!version) return { ref: part.ref, capability: part.capability, state: 'preparing', verified: false, version: null, reason: '部品の版または実検証がまだありません。' };
  return { ref: part.ref, capability: part.capability, state: 'ready', verified: true, version, reason: '検証済みの現在版です。' };
}

export type EveEarnPartVerification = {
  schema: 'eve-earn-verifications/1';
  capability: EveEarnCapability;
  ref: EveEarnPartRef;
  version: string | null;
  state: 'verified' | 'preparing' | 'failed';
  ok: boolean;
  reason: string;
  inputHash: string;
  outputHash: string | null;
  at: string;
  ms: number;
  /** 見本の出力。実利用者の入力はこの記録へ渡さない。 */
  sample?: unknown;
};

async function sha256(text: string): Promise<string> {
  const digest = await crypto.subtle.digest('SHA-256', new TextEncoder().encode(text));
  return [...new Uint8Array(digest)].map((byte) => byte.toString(16).padStart(2, '0')).join('');
}

function taskFor(capability: EveEarnCapability): EveVerifyTask {
  const task = EVE_VERIFY_TASKS.find((candidate) => candidate.capability === capability);
  if (!task) throw new Error(`「${capability}」の見本がありません。`);
  return task;
}

/** 部品 1 つの見本を 1 回だけ呼び、Jev の固定判定を記録する。verified の表は書き換えない。 */
export async function eveVerifyEarnPart(
  capability: EveEarnCapability,
  deps: { call: EveAgentCaller; versionOf: (ref: string) => Promise<string | null>; now?: () => number },
): Promise<EveEarnPartVerification> {
  const part = EVE_EARN_PARTS[capability];
  const task = taskFor(capability);
  const started = (deps.now ?? Date.now)();
  const inputHash = await sha256(eveStableJson(task.input));
  let version: string | null = null;
  try { version = await deps.versionOf(part.ref); } catch { version = null; }
  const at = new Date((deps.now ?? Date.now)()).toISOString();
  if (!version) {
    return { schema: 'eve-earn-verifications/1', capability, ref: part.ref, version: null, state: 'preparing', ok: false, reason: '版または実検証が無いため、準備中です。', inputHash, outputHash: null, at, ms: Math.max(0, (deps.now ?? Date.now)() - started) };
  }
  try {
    const result = await deps.call({ ref: part.ref, version, tool: 'run' }, task.input);
    const outputHash = await sha256(eveStableJson(result.output));
    const verdict = eveCheckAccept(task.accept as EveAcceptRule, result.output);
    return {
      schema: 'eve-earn-verifications/1', capability, ref: part.ref, version,
      state: verdict.ok ? 'verified' : 'failed', ok: verdict.ok, reason: verdict.reason,
      inputHash, outputHash, at, ms: Math.max(0, (deps.now ?? Date.now)() - started), sample: result.output,
    };
  } catch (error) {
    const preparing = error instanceof EveEarnPartPreparingError;
    return {
      schema: 'eve-earn-verifications/1', capability, ref: part.ref, version,
      state: preparing ? 'preparing' : 'failed', ok: false,
      reason: preparing ? error.message : `見本の呼び出しが失敗しました: ${error instanceof Error ? error.message : 'unknown'}`,
      inputHash, outputHash: null, at, ms: Math.max(0, (deps.now ?? Date.now)() - started),
    };
  }
}

/** 指定された順で、同じ見本を部品ごとに 1 回だけ確かめる。記録・verified 表への書き込みは caller の責任。 */
export async function eveVerifyEarnParts(
  deps: { call: EveAgentCaller; versionOf: (ref: string) => Promise<string | null>; now?: () => number },
  only?: readonly EveEarnCapability[],
): Promise<EveEarnPartVerification[]> {
  const selected = only ? new Set(only) : null;
  const out: EveEarnPartVerification[] = [];
  for (const task of EVE_VERIFY_TASKS) {
    const capability = task.capability as EveEarnCapability;
    if (!EVE_EARN_PARTS[capability] || selected && !selected.has(capability)) continue;
    out.push(await eveVerifyEarnPart(capability, deps));
  }
  return out;
}

/** 固定見本の一覧を公開する（外部呼び出しはしない）。 */
export const EVE_EARN_VERIFY_TASKS: readonly EveVerifyTask[] = EVE_VERIFY_TASKS.filter((task) => Object.hasOwn(EVE_EARN_PARTS, task.capability));
