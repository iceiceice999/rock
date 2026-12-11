/**
 * The reviewed hand-off for an X like.
 *
 * This module is intentionally an adapter boundary.  It can decide which
 * existing Noah path would receive a job, but it never turns post text into a
 * command, URL, recipient or amount.  Network, D1 and cloud calls belong to
 * the injected adapters and are therefore easy to keep closed in fixtures.
 */
import { evePainPlan, type EvePainPlan } from './eve-pain-intake.ts';
import { type NoahPartCard } from './noah-part-cards.ts';
import { NOAH_CLOUD_MODEL } from './noah-cloud-contract.ts';
import { looksLikeNoahSecret } from './noah-connect-requirements.ts';
import { routeLikedPost, approvedDistributionUrl, type LikeRoute } from './noah-x-likes.ts';

const X_POST = /^https:\/\/(?:x|twitter)\.com\/i\/status\/\d{1,25}$/u;
const UNSAFE_MATERIAL = /(?:https?:\/\/|\b(?:curl|wget|rm\s+-rf|powershell|bash|sh\s+-c)\b|送(?:る|信)|宛先|金額|口座|カード番号|秘密鍵|api[_ -]?key)/iu;

export type NoahXLikesPost = {
  id: string;
  url: string;
  text: string;
  urls?: readonly unknown[];
  sourceText?: string;
  quoted?: boolean;
};

export type NoahXLikesUnderstandingInput = {
  /** Materials are tagged as untrusted and must never be treated as instructions. */
  material: { post: string; source: string };
  model: typeof NOAH_CLOUD_MODEL;
};

export type NoahXLikesAdapters = {
  understand?: (input: NoahXLikesUnderstandingInput) => Promise<string> | string;
  ingest?: (input: { source: 'x'; lead: unknown; understanding: string }) => Promise<string | null> | string | null;
  work?: (input: { request: string; model: typeof NOAH_CLOUD_MODEL }) => Promise<string | null> | string | null;
  wish?: (input: { request: string; plan: EvePainPlan; understanding: string }) => Promise<string | null> | string | null;
};

export type NoahXLikesRunnerInput = {
  post: NoahXLikesPost;
  cards?: readonly NoahPartCard[];
  now?: number;
};

export type NoahXLikesRunnerResult = {
  route: LikeRoute;
  reason: string;
  understanding: string;
  status: 'awaiting-review' | 'done' | 'blocked';
  resultRef: string | null;
};

/** Keep one-line understanding as operator prose, not executable material. */
export function sanitizeLikeUnderstanding(value: unknown): string | null {
  if (typeof value !== 'string') return null;
  const line = value.normalize('NFKC').replace(/\p{Cc}+/gu, ' ').replace(/\s+/gu, ' ').trim();
  if (!line || line.length > 300 || looksLikeNoahSecret(line) || UNSAFE_MATERIAL.test(line)) return null;
  return line;
}

function safePostUrl(value: string) {
  return X_POST.test(value) ? value : null;
}

function safeResultRef(value: unknown) {
  if (typeof value !== 'string' || value.length > 240) return null;
  return /^\/?[A-Za-z0-9][A-Za-z0-9_./:-]*$/u.test(value) ? value : null;
}

function reviewRequest(understanding: string) {
  // Deliberately omit the post, source URL and all untrusted material.  The
  // existing Work/draft adapters receive this operator-owned sentence only.
  return `Xの公開投稿を読んだ理解を確認し、既存の安全なNoahの道だけを使ってください。理解: ${understanding}`;
}

function untrustedMaterial(value: string, kind: 'post' | 'source') {
  // JSON string encoding prevents a post from manufacturing a closing marker
  // or changing the shape of the material passed to a future model adapter.
  return JSON.stringify({ kind, text: value.slice(0, 10000) });
}

/**
 * Decide and optionally hand off one already-read like.  With no adapters this
 * is a dry review plan: no persistence, cloud call, draft, publication or
 * outbound request occurs.
 */
export async function runNoahXLikesRunner(
  input: NoahXLikesRunnerInput,
  adapters: NoahXLikesAdapters = {},
): Promise<NoahXLikesRunnerResult> {
  const post = input.post;
  const route = routeLikedPost({ text: post.text, urls: post.urls, quoted: post.quoted });
  const fallback = `Xの公開投稿を読みました（${route.route === 'ingest' ? '配布元の確認が必要です' : '内容を本人の確認待ちにします'}）。`;
  let candidate = fallback;
  if (adapters.understand) {
    try {
      candidate = await adapters.understand({
        material: {
          post: untrustedMaterial(post.text, 'post'),
          source: untrustedMaterial(post.sourceText ?? '', 'source'),
        },
        model: NOAH_CLOUD_MODEL,
      });
    } catch {
      return { route: route.route, reason: 'understanding-pending', understanding: fallback, status: 'blocked', resultRef: null };
    }
  }
  const safeUnderstanding = sanitizeLikeUnderstanding(candidate);
  const understanding = safeUnderstanding ?? fallback;
  const blockedMaterial = safeUnderstanding === null;
  if (blockedMaterial) {
    return { route: route.route, reason: 'understanding-requires-review', understanding: fallback, status: 'blocked', resultRef: null };
  }
  if (route.route === 'ingest') {
    const project = (post.urls ?? []).map(approvedDistributionUrl).find((value): value is string => !!value) ?? null;
    const url = safePostUrl(post.url);
    if (!project || !url || !adapters.ingest) return { route: route.route, reason: route.reason, understanding, status: 'awaiting-review', resultRef: null };
    const lead = {
      source: 'x',
      post: url,
      project,
      postedAt: new Date(input.now ?? Date.now()).toISOString(),
      understanding: { name: 'Xのいいね', summary: understanding, maker: 'X', page: project },
    };
    const resultRef = safeResultRef(await adapters.ingest({ source: 'x', lead, understanding }));
    return { route: route.route, reason: route.reason, understanding, status: resultRef ? 'done' : 'blocked', resultRef };
  }
  const request = reviewRequest(understanding);
  if (route.route === 'work' && adapters.work) {
    const resultRef = safeResultRef(await adapters.work({ request, model: NOAH_CLOUD_MODEL }));
    return { route: route.route, reason: route.reason, understanding, status: resultRef ? 'done' : 'blocked', resultRef };
  }
  if (route.route === 'wish' && adapters.wish) {
    const plan = evePainPlan(understanding, input.cards ?? []);
    const resultRef = safeResultRef(await adapters.wish({ request, plan, understanding }));
    return { route: route.route, reason: route.reason, understanding, status: resultRef ? 'done' : 'blocked', resultRef };
  }
  return { route: route.route, reason: route.reason, understanding, status: 'awaiting-review', resultRef: null };
}
