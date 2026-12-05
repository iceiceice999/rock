export type NoahProfileLink = { label: string; url: string };
export const NOAH_PROFILE_LINK_LIMIT = 12;
export const NOAH_PROFILE_LINK_LABEL_LIMIT = 60;
export const NOAH_PROFILE_LINK_URL_LIMIT = 1500;

export function parseNoahProfileLinks(value: unknown): NoahProfileLink[] | null {
  if (!Array.isArray(value) || value.length > NOAH_PROFILE_LINK_LIMIT) return null;
  const links: NoahProfileLink[] = [];
  for (const entry of value) {
    if (!entry || typeof entry !== 'object' || Array.isArray(entry) ||
        Object.keys(entry).some(key => key !== 'label' && key !== 'url')) return null;
    const { label, url } = entry as Partial<NoahProfileLink>;
    if (typeof label !== 'string' || typeof url !== 'string' ||
        label.length > NOAH_PROFILE_LINK_LABEL_LIMIT || url.length > NOAH_PROFILE_LINK_URL_LIMIT ||
        /[\p{Cc}\p{Cf}]/u.test(label + url)) return null;
    const name = label.trim();
    const address = url.trim();
    if (!name || !/^https?:\/\//i.test(address)) return null;
    try {
      const target = new URL(address);
      if (!target.hostname || target.username || target.password || target.href.length > NOAH_PROFILE_LINK_URL_LIMIT) return null;
      links.push({ label: name, url: target.href });
    } catch { return null; }
  }
  return links;
}
