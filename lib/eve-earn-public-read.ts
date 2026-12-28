/** 作業票415。無料部品が読む公開ページだけ。本人の Cookie・鍵・任意URLを渡さない。 */
export const EVE_EARN_TERMS_URL: Readonly<Record<string, string>> = Object.freeze({
  'asp-a8': 'https://www.a8.net/compliance/media-userpolicy.php',
  'asp-moshimo': 'https://af.moshimo.com/af/www/terms/shop',
  coconala: 'https://coconala.com/pages/terms_user',
});
const terms = new Set(Object.values(EVE_EARN_TERMS_URL));
export const EVE_PUBLIC_READ_MAX_BYTES = 512 * 1024;
const TOTAL_BYTES = 2 * 1024 * 1024;
const MAX_CALLS = 26;
const wikiParams = { action: 'query', list: 'search', srlimit: '1', srinfo: 'totalhits', srprop: '', format: 'json', utf8: '1' };
function isWiki(url: URL) {
  return url.origin === 'https://ja.wikipedia.org' && url.pathname === '/w/api.php'
    && !url.hash && Array.from(url.searchParams.keys()).length === Object.keys(wikiParams).length + 1
    && Object.entries(wikiParams).every(([key, val]) => url.searchParams.getAll(key).length === 1 && url.searchParams.get(key) === val)
    && url.searchParams.getAll('srsearch').length === 1 && !!url.searchParams.get('srsearch')
    && (url.searchParams.get('srsearch')?.length ?? 0) <= 300;
}
export function eveEarnPublicRead(options: { live(): Promise<boolean>; until: number; now?: () => number; fetcher?: typeof fetch }): typeof fetch {
  let calls = 0, bytes = 0;
  const now = options.now ?? Date.now;
  // 部品の中で既にモデルや別の頁を呼んだ可能性があるため、拒否を preparing に戻さない。
  const deny = () => new Error('public-read-refused');
  return async (input, init) => {
    if (input instanceof Request || (init?.method && init.method !== 'GET') || init?.body || ++calls > MAX_CALLS) throw deny();
    const url = new URL(input.toString());
    if (url.username || url.password || (!terms.has(url.href) && !isWiki(url)) || !(await options.live()) || now() >= options.until) throw deny();
    const deadline = AbortSignal.timeout(Math.max(1, Math.min(20_000, options.until - now())));
    const response = await (options.fetcher ?? fetch)(url, {
      method: 'GET', credentials: 'omit', redirect: 'error', cache: 'no-store',
      headers: { 'User-Agent': 'NoahBot/1 (eve-part; +https://avoado.si/noah/help#bot)', Accept: isWiki(url) ? 'application/json' : 'text/html,text/plain' },
      signal: init?.signal ? AbortSignal.any([deadline, init.signal]) : deadline,
    });
    if (response.redirected || (response.url && response.url !== url.href) || (response.status >= 300 && response.status < 400)) {
      await response.body?.cancel(); throw deny();
    }
    const contentType = response.headers.get('content-type') ?? '';
    if (response.ok && !(isWiki(url) ? /^application\/json(?:;|$)/iu : /^text\/(?:html|plain)(?:;|$)/iu).test(contentType)) {
      await response.body?.cancel(); throw deny();
    }
    if (Number(response.headers.get('content-length')) > EVE_PUBLIC_READ_MAX_BYTES) { await response.body?.cancel(); throw deny(); }
    const reader = response.body?.getReader(), chunks: Uint8Array[] = [];
    let length = 0;
    if (reader) {
      try {
        for (;;) {
          const { done, value } = await reader.read();
          if (done) break;
          length += value.length; bytes += value.length;
          if (length > EVE_PUBLIC_READ_MAX_BYTES || bytes > TOTAL_BYTES || deadline.aborted) throw deny();
          chunks.push(value);
        }
      } catch (error) { await reader.cancel().catch(() => undefined); throw error; }
      finally { reader.releaseLock(); }
    }
    if (!(await options.live()) || now() >= options.until) throw deny();
    return new Response(length ? new Blob(chunks.map(c => new Uint8Array(c))) : null,
      { status: response.status, headers: { 'content-type': contentType, ...(response.headers.has('retry-after') ? { 'retry-after': response.headers.get('retry-after')! } : {}) } });
  };
}
