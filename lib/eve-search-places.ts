// 調べ物の手が読める場所。ここに無いホストは、読まない。
export const SEARCH_PLACES = [
  { host: 'ja.wikipedia.org', name: '日本語版ウィキペディア', lang: 'ja' },
  { host: 'en.wikipedia.org', name: '英語版ウィキペディア', lang: 'en' },
  { host: 'ja.wikibooks.org', name: '日本語版ウィキブックス', lang: 'ja' },
  { host: 'ja.wiktionary.org', name: '日本語版ウィクショナリー', lang: 'ja' },
] as const;
export type SearchHost = (typeof SEARCH_PLACES)[number]['host'];
/** 何も決めていない時に読む場所。 */
export const DEFAULT_SEARCH_HOSTS: readonly SearchHost[] = Object.freeze<SearchHost[]>(['ja.wikipedia.org']);
/** 表にあるホストだけで、重なりが無く、1 つ以上で、表の順に並んでいるか。 */
export function validSearchHosts(value: unknown): value is SearchHost[] {
  if (!Array.isArray(value) || !value.length) return false;
  const order = Array.from(value as unknown[], host => SEARCH_PLACES.findIndex(place => place.host === host));
  return order.every((at, i) => at > (i ? order[i - 1] : -1));
}
/** 何も決めていない時と、同じ場所か。 */
export const usualSearchHosts = (hosts: readonly string[]) =>
  hosts.length === DEFAULT_SEARCH_HOSTS.length && hosts.every((host, i) => host === DEFAULT_SEARCH_HOSTS[i]);
