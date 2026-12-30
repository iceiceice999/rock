import { noahAgentShareUrl, noahShareId } from "./noah-agent-share.ts";
import type { NoahAgentCardTags } from "./noah-agent-card.ts";
import { featuredCard, featuredEdition } from "./noah-featured-cards.ts";
import { NOAH_PUBLIC_ORIGIN } from "./noah-public-origin.ts";
import { noahExternalToolId, noahProjectHref } from "./noah-page-routes.ts";
import { previewMetadata } from "./noah-social-preview.ts";

export type ShareTarget = {
  id: string;
  kind?: "ready" | "project" | "catalog";
  name: string;
  summary: string;
  /** 新しい共有のカード（作業票 400）。設定が開いている時だけある。 */
  card?: Pick<NoahAgentCardTags, "title" | "image">;
};

// Build from the public identity alone. Never forward the visitor's current URL.
export function detailShare({ id, kind = "ready", name, summary, card: fresh }: ShareTarget, cover?: unknown) {
  if (!noahShareId(id)) return null;
  const title = name + " — Nöah";
  if (kind === "ready") {
    return {
      title: fresh?.title ?? title,
      url: noahAgentShareUrl(id),
      poster: "/api/noah/share-image?" + new URLSearchParams(fresh?.image ?? { id, v: "2" }),
    };
  }
  if (kind === "project" && !/^project-[a-f0-9]{64}$/.test(id) && !noahExternalToolId(id))
    return null;
  if (kind === "catalog" && (!/^[\w-]+$/.test(id) || /^[a-f0-9-]{36}$/.test(id))) return null;
  const card = kind === "catalog" ? featuredCard(id) : undefined;
  if (card && card.name === name) {
    const edition = featuredEdition(card, cover);
    return { ...edition, title: card.name + " · " + card.category + " — Nöah", card };
  }
  const path = kind === "catalog" ? "/noah/agents/" + encodeURIComponent(id) : noahProjectHref(id);
  const meta = previewMetadata(kind, id, path, name, summary ?? '');
  return {
    title,
    url: meta.openGraph.url,
    poster: meta.openGraph.images[0].url.slice(NOAH_PUBLIC_ORIGIN.length),
  };
}

/** X の字の数え方（英数は 1、日本語は 2、住所はいつも 23。合わせて 280 まで）で、題と住所の残りに入る、ひとことの長さ。140 字まで。 */
export function xCommentMax(title: string) {
  let used = 23 + 2;
  for (const ch of title) used += ch.codePointAt(0)! < 0x1100 ? 1 : 2;
  return Math.max(0, Math.min(140, Math.floor((280 - used) / 2)));
}
/**
 * X の投稿の画面へ渡す住所。押しても投稿はされず、X の画面が開くだけ。
 * 公式の形は https://x.com/intent/tweet（2026-12-29 に docs.x.com の Web Intent の頁で確かめた）。
 */
export function xShareUrl({ name, card }: Pick<ShareTarget, "name" | "card">, url: string, comment = "") {
  if (!card) return "https://x.com/intent/post?" + new URLSearchParams({ text: name, url });
  const said = Array.from(comment.trim()).slice(0, xCommentMax(card.title)).join("");
  return "https://x.com/intent/tweet?" + new URLSearchParams({ text: [said, card.title].filter(Boolean).join("\n"), url });
}
