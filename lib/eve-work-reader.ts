/** Eve の公開料金ページの読取。転送・再試行・ログイン・副読込は行わない。 */
import { publicWorkUrl, type Page } from './eve-work-compare.ts';
import { boundedText, signature } from '../services/noah-registration-browser/protocol.mjs';

type ReadOptions = { signal?: AbortSignal; browserUrl?: string; browserKey?: string };
const maxDocument = 1024 * 1024;
const maxText = 64 * 1024;
const tooLarge = '料金ページが読み取り上限を超えています。';
class ReadFailure extends Error {}

// Node の fetch やプライベートネットワークの binding に置き換えない。
// 本番 Worker の global fetch は実際に接続する時点で内部・ローカル IP への名前解決も拒む。
// https://developers.cloudflare.com/workers/runtime-apis/fetch/#outbound-fetch-ip-protections
function publicTarget(raw: string) {
  const url = publicWorkUrl(raw);
  if (globalThis.navigator?.userAgent !== 'Cloudflare-Workers' ||
      (typeof process !== 'undefined' && process.env.NODE_ENV === 'development')) {
    throw new ReadFailure('公開ページの取得にはクラウドの読み取り環境が必要です。');
  }
  if (/(?:^|\.)(?:avoado\.si|sky-marketplace\.noellesugar1\.chatgpt\.site|home|corp|localdomain|arpa)$/i.test(url.hostname)) {
    throw new ReadFailure('この接続先は公開ページの読み取り対象外です。');
  }
  return url;
}

/** 静的読取と専用ブラウザで、同一の出口と上限を使う。クライアントのヘッダーは引き継がない。 */
export async function readWorkDocument(raw: string, signal: AbortSignal) {
  const url = publicTarget(raw);
  const response = await fetch(url.href, {
    method: 'GET', redirect: 'manual', cache: 'no-store', credentials: 'omit', signal,
    headers: { Accept: 'text/html, text/plain;q=0.9', 'User-Agent': 'Eve-ReadOnly/1.0' },
  });
  const type = response.headers.get('content-type')?.split(';')[0].trim().toLowerCase();
  if (response.redirected || response.status !== 200 || (type !== 'text/html' && type !== 'text/plain')) {
    await response.body?.cancel().catch(() => {});
    if (response.redirected || (response.status >= 300 && response.status < 400)) {
      throw new ReadFailure('転送先には移動しません。移動後の料金ページのURLを指定してください。');
    }
    throw new ReadFailure('公開されている料金ページを取得できませんでした。');
  }
  if (Number(response.headers.get('content-length')) > maxDocument) {
    await response.body?.cancel().catch(() => {});
    throw new ReadFailure(tooLarge);
  }
  const content: string = await boundedText(response, maxDocument);
  return { type, content, observedAt: new Date().toISOString() };
}

const hidden = /^(?:head|title|script|style|noscript|template|iframe|svg|canvas|object|textarea|select|del|s|strike)$/;
const block = /^(?:address|article|aside|blockquote|br|dd|div|dl|dt|figure|footer|h[1-6]|header|hr|li|main|nav|ol|p|pre|section|table|tr|ul)$/;
const named = new Map([['yen', '¥'], ['nbsp', ' '], ['amp', '&'], ['lt', '<'], ['gt', '>'], ['quot', '"'], ['apos', "'"]]);
function decodeText(text: string) {
  return text.replace(/&(#[xX][\da-fA-F]{1,6}|#\d{1,7}|[a-zA-Z]{2,8});/g, (entity, code: string) => {
    if (!code.startsWith('#')) return named.get(code.toLowerCase()) ?? entity;
    const point = /^#x/i.test(code) ? parseInt(code.slice(2), 16) : Number(code.slice(1));
    return point > 0 && point <= 0x10ffff && !(point >= 0xd800 && point <= 0xdfff)
      ? String.fromCodePoint(point) : '\uFFFD';
  });
}

async function staticText(html: string) {
  // HTMLRewriter は削除した親の子のハンドラも呼び得る。削除を済ませたストリームから本文を拾う。
  const visible = new HTMLRewriter().on('*', {
    element(element) {
      if (hidden.test(element.tagName) || element.hasAttribute('hidden') ||
          element.getAttribute('aria-hidden')?.toLowerCase() === 'true' ||
          /(?:display\s*:\s*none|visibility\s*:\s*hidden|line-through)/i.test(element.getAttribute('style') ?? '')) {
        element.remove();
      }
    },
  }).transform(new Response(html, { headers: { 'Content-Type': 'text/html; charset=utf-8' } }));
  let text = '';
  const collect = new HTMLRewriter().on('*', {
    element(element) {
      const name = element.tagName;
      if (name === 'td' || name === 'th') text += ' ';
      if (!block.test(name)) return;
      text += '\n';
      if (name !== 'br' && name !== 'hr') element.onEndTag(() => { text += '\n'; });
    },
  }).onDocument({
    text(chunk) { text += chunk.text.replace(/\s+/g, ' '); },
  });
  await collect.transform(visible).body!.pipeTo(new WritableStream());
  return decodeText(text);
}

function pageText(raw: string) {
  const text = raw.replace(/\r\n?/g, '\n').replace(/[^\S\n]+/g, ' ').replace(/ *\n[\n ]*/g, '\n').trim();
  if (!text) throw new ReadFailure('読み取れる本文がありませんでした。');
  if (text.length > maxText) throw new ReadFailure(tooLarge);
  return text;
}

export function validBrowserEndpoint(endpoint?: string, key?: string) {
  return !!endpoint && /^https:\/\/eve-work-browser\.[a-z0-9-]+\.workers\.dev\/?$/.test(endpoint) && !!key && key.length >= 32;
}

/** この接続先は運営設定からのみ。署名する本文は公開 URL 1 件。 */
async function browserPage(url: URL, endpoint: string, key: string, signal: AbortSignal): Promise<Page> {
  if (!validBrowserEndpoint(endpoint, key)) {
    throw new ReadFailure('専用ブラウザの接続を確認できませんでした。');
  }
  const time = String(Date.now()), body = url.href;
  const response = await fetch(new URL('/v1/read', endpoint).href, {
    method: 'POST', body, redirect: 'manual', signal,
    headers: {
      'Content-Type': 'text/plain', 'X-Noah-Time': time,
      'X-Noah-Signature': await signature(key, time, body),
    },
  });
  if (response.status !== 200 || response.redirected) {
    await response.body?.cancel().catch(() => {});
    throw new ReadFailure('専用ブラウザで本文を確認できませんでした。');
  }
  const page = JSON.parse(await boundedText(response, 4 * maxText + 1024));
  if (page?.url !== url.href || typeof page.text !== 'string' || typeof page.observedAt !== 'string' ||
      new Date(page.observedAt).toISOString() !== page.observedAt) throw Error('response');
  return { text: pageText(page.text), observedAt: page.observedAt };
}

export async function readPublicPage(raw: string, options: ReadOptions = {}): Promise<Page> {
  const deadline = AbortSignal.timeout(options.browserUrl ? 20_000 : 8_000);
  const signal = options.signal ? AbortSignal.any([options.signal, deadline]) : deadline;
  try {
    signal.throwIfAborted();
    if (options.browserUrl || options.browserKey) {
      return await browserPage(publicTarget(raw), options.browserUrl ?? '', options.browserKey ?? '', signal);
    }
    const doc = await readWorkDocument(raw, signal);
    const text = doc.type === 'text/html' ? await staticText(doc.content) : doc.content;
    signal.throwIfAborted();
    return { text: pageText(text), observedAt: doc.observedAt };
  } catch (error) {
    const reason = options.signal?.aborted ? '読み取りを停止しました。'
      : deadline.aborted ? '時間内にページを取得できませんでした。'
      : error instanceof ReadFailure ? error.message
      : error instanceof Error && error.message === 'size' ? tooLarge
      : '料金ページを読み取れませんでした。';
    return { text: '', observedAt: new Date().toISOString(), error: reason };
  }
}
