/**
 * 公式の X に出す「Agent のカード」の下書き（作業票 403 の手順 2〜4 のうち、X の鍵が要らない所。設計は docs/noah/agent-card-and-referral-20261225.md の 9 章）。
 * 通信しない。モデルを通さない。投稿もしない（出すのは、運営の人が X の画面で押した時だけ）。
 * 出した記録は、まだ残らない。だから、日付で回る順番を決めて、同じ Agent が 30 日以内に 2 回出ないようにする。
 */
import type { NoahAgentCard } from './noah-agent-card.ts';
import { noahAgentShareUrl } from './noah-agent-share.ts';
import { noahPinTopic } from './noah-pins.ts';
import { xPostLength } from './noah-sns-text-weight.ts';

export type NoahXPart = { server: string; name: string; description: string; pain: string | null };
export type NoahXPost = { id: string; name: string; text: string; url: string; length: number };

export const NOAH_X_POST_MAX = 280;
export const NOAH_X_REPEAT_DAYS = 30;
/** その日の Agent が一覧から消えていた時に、代わりを探す回数。 */
const SPARES = 3;
/** 公式の投稿に出さない分野の語（設計 7.7 と、X が報酬つきの投稿を許さない分野。広めに外す）。英語は、語の頭だけを見る（investigate・assistant などを巻き込まない）。 */
const DENY_JA = /投資|保険|ローン|融資|暗号資産|仮想通貨|株価|株式|為替|税|健康|医療|医薬|薬|サプリ|ダイエット|がん|患者|病気|病院|診断|賭け|賭博|カジノ|ギャンブル|予想|出会い|婚活|選挙|政治|政党|議員|ロビー/u;
const DENY_EN = /\b(?:invest(?:ing|ment|ments|or|ors)?|insurance|loans?|mortgages?|crypto\w*|bitcoin|ethereum|ENS|NFTs?|stocks?|trading|traders?|forex|tax(?:es)?|health\w*|medic\w*|clinical|patients?|cancer|drugs?|pharma\w*|supplements?|diets?|gambl\w*|casinos?|bet(?:s|ting)?|wager\w*|odds|prediction markets?|dating|elections?|politic\w*|lobbying)\b/iu;
export const noahXDenied = (text: string) => DENY_JA.test(text) || DENY_EN.test(text);

const hash = (text: string) => { let h = 0x811c9dc5; for (const byte of new TextEncoder().encode(text)) h = Math.imul(h ^ byte, 0x01000193) >>> 0; return h; };
/** 出してよい Agent の ID。人が動かして成果が返り、困りごとが書かれた物だけ。並びは、同じ国・同じ提供者が続かないように混ぜる（いつも同じ順）。 */
export function noahXPool(parts: readonly NoahXPart[]): string[] {
  const ids = parts.filter((part) => part.pain?.trim() && noahPinTopic(part.name, part.description) !== 'money' && !noahXDenied(`${part.name}\n${part.description}\n${part.pain}`)).map((part) => part.server);
  return [...new Set(ids)].sort((a, b) => hash(a) - hash(b) || (a < b ? -1 : 1));
}

/** 日本時間の日の番号。0 時に変わる。 */
export const noahXDay = (now: number) => Math.floor((now + 9 * 3_600_000) / 86_400_000);
/**
 * その日に出す Agent の候補（先頭が本命、残りは本命が一覧から消えていた時の代わり）。
 * 1 日に 1 つずつ進み、一周は 30 日より短くしない（足りない日は、出さない）。代わりは、半周先から取る（近い日に、同じ物が出ないように）。
 */
export function noahXCandidates(pool: readonly string[], day: number): string[] {
  if (!pool.length) return [];
  const round = Math.max(pool.length, NOAH_X_REPEAT_DAYS), at = ((day % round) + round) % round;
  if (at >= pool.length) return [];
  const half = Math.floor(pool.length / 2), spares = half - SPARES >= NOAH_X_REPEAT_DAYS ? Array.from({ length: SPARES }, (_, n) => pool[(at + half + n) % pool.length]) : [];
  return [pool[at], ...spares];
}

/** X が勝手にリンクにする、サイトの名前の形（haggl.ai など）。robots.txt のようなファイルの名前は違う。 */
const SITE = /[a-z0-9-]\.(?!(?:txt|json|md|csv|pdf|html)\b)[a-z]{2,}/iu;
const NEVER = /ニューロン|お礼|特典|もらえ|もらえる|稼げ|稼ぐ/u;
const plain = (text: string) => !SITE.test(text) && !/[@＠#＃]/u.test(text) && !/https?:/iu.test(text);
/** 「〜したい人の手間（スペイン語）」→「〜したい人の手間を減らす Agent です（スペイン語）。」。ほかの形の文は、そのまま。 */
function firstLine(pain: string): string {
  const text = pain.trim().replace(/。$/u, ''), effort = /^(.*手間)(（[^（）]*）)?$/u.exec(text);
  return effort ? `${effort[1]}を減らす Agent です${effort[2] ?? ''}。` : `${text}。`;
}
export const noahXPostUrl = (id: string) => `${noahAgentShareUrl(id)}&src=x`;

/** 出す前の門。通る時は null。 */
export function noahXPostProblem(text: string, id: string): string | null {
  const url = noahXPostUrl(id), lines = text.split('\n'), last = lines.pop(), said = lines.join('\n');
  if (last !== url) return 'url';
  if (!said.trim()) return 'empty';
  if (!plain(said)) return 'link';
  if (NEVER.test(said)) return 'reward';
  return xPostLength(text) > NOAH_X_POST_MAX ? 'length' : null;
}

/** 文を作る。長い時は 2 行目を落とす。それでも門を通らない時は null（その Agent を飛ばす）。 */
export function noahXPost(card: Pick<NoahAgentCard, 'id' | 'name' | 'words' | 'facts'>): NoahXPost | null {
  // 説明から取っただけの文（段 3）は、公式の投稿に使わない。
  if (card.words.tier === 3) return null;
  const url = noahXPostUrl(card.id), fact = card.facts[0]?.text ?? '', first = firstLine(card.words.pain);
  const second = [plain(card.name) ? card.name : '', fact].filter(Boolean).join('・');
  for (const lines of [[first, second, url], [first, url]]) {
    const text = lines.filter(Boolean).join('\n');
    if (noahXPostProblem(text, card.id) === null) return { id: card.id, name: card.name, text, url, length: xPostLength(text) };
  }
  return null;
}

/** X の投稿の画面を開く URL（鍵は要らない。押すのは人）。 */
export const noahXIntentUrl = (post: Pick<NoahXPost, 'text'>) => `https://x.com/intent/tweet?${new URLSearchParams({ text: post.text })}`;

export type NoahXDraftView = { date: string; pool: number; draft: (NoahXPost & { intent: string; image: string }) | null };
/** 今日の 1 本。card は公開の一覧に載っている Agent だけを返す読み手。image は、X に貼った時に出る絵。 */
export async function noahXDraft(deps: { parts: readonly NoahXPart[]; now: number; card: (id: string) => Promise<NoahAgentCard | null>; image: (card: NoahAgentCard) => string }): Promise<NoahXDraftView> {
  const pool = noahXPool(deps.parts), day = noahXDay(deps.now), date = new Date(day * 86_400_000).toISOString().slice(0, 10);
  for (const id of noahXCandidates(pool, day)) {
    const card = await deps.card(id), post = card && noahXPost(card);
    if (card && post && !noahXDenied(`${card.name}\n${card.words.pain}`)) return { date, pool: pool.length, draft: { ...post, intent: noahXIntentUrl(post), image: deps.image(card) } };
  }
  return { date, pool: pool.length, draft: null };
}
