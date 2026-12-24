import { noahAgentShareUrl, noahShareId } from "./noah-agent-share.ts";
import { featuredCard, featuredEdition } from "./noah-featured-cards.ts";
import { NOAH_PUBLIC_ORIGIN } from "./noah-public-origin.ts";
import { noahExternalToolId, noahProjectHref } from "./noah-page-routes.ts";
import { previewMetadata } from "./noah-social-preview.ts";

export type ShareTarget = {
  id: string;
  kind?: "ready" | "project" | "catalog";
  name: string;
  summary: string;
};

// Build from the public identity alone. Never forward the visitor's current URL.
export function detailShare({ id, kind = "ready", name, summary }: ShareTarget, cover?: unknown) {
  if (!noahShareId(id)) return null;
  const title = name + " — Nöah";
  if (kind === "ready") {
    return {
      title,
      url: noahAgentShareUrl(id),
      poster: "/api/noah/share-image?" + new URLSearchParams({ id, v: "2" }),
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
