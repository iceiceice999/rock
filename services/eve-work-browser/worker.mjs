import puppeteer from '@cloudflare/puppeteer';
import { readWorkDocument } from '../../lib/eve-work-reader.ts';
import { authenticate, boundedText, json, preflight } from '../noah-registration-browser/protocol.mjs';

// Only the Worker makes the approved HTTPS request. Chromium receives that one document
// without its URL, cookies or response headers and cannot fetch subresources or run page JS.
async function render(binding, content, signal) {
  const browser = await puppeteer.launch(binding, {
    keep_alive: 10_000, guardrails: { allowedDomains: [] },
  });
  const close = () => browser.close().catch(() => {});
  signal.addEventListener('abort', close, { once: true });
  try {
    signal.throwIfAborted();
    const page = await browser.newPage();
    await page.setJavaScriptEnabled(false);
    const policy = `<meta http-equiv="Content-Security-Policy" content="default-src 'none'; style-src 'unsafe-inline'; base-uri 'none'; form-action 'none'">`;
    await page.setContent(policy + content, { waitUntil: 'domcontentloaded', timeout: 5_000 });
    const text = await page.evaluate(() => {
      if (location.href !== 'about:blank' || !document.body) return '';
      for (const item of document.querySelectorAll('del, s, strike, [hidden], [aria-hidden="true"], noscript, textarea, select')) {
        item.remove();
      }
      const body = document.body.innerText;
      return body.length <= 65_536 ? body : '';
    });
    signal.throwIfAborted();
    return text;
  } finally {
    signal.removeEventListener('abort', close);
    await close();
  }
}

export default {
  async fetch(request, env) {
    const target = new URL(request.url);
    if (request.method !== 'POST' || target.pathname !== '/v1/read' || target.search) {
      return json({ error: 'not_found' }, 404);
    }
    const key = env.EVE_WORK_BROWSER_KEY;
    if (!env.BROWSER || !key || key.length < 32) return json({ error: 'unavailable' }, 503);
    const check = await preflight(request, key);
    if (check.reject || check.sealed || Number(request.headers.get('content-length')) > 500) {
      return json({ error: 'unauthorized' }, 401);
    }
    try {
      const url = await boundedText(request, 500);
      if (!await authenticate(key, request, url)) return json({ error: 'unauthorized' }, 401);
      const signal = AbortSignal.any([request.signal, AbortSignal.timeout(17_000)]);
      const doc = await readWorkDocument(url, AbortSignal.any([signal, AbortSignal.timeout(8_000)]));
      const text = doc.type === 'text/html' ? await render(env.BROWSER, doc.content, signal) : doc.content;
      if (!text.trim() || text.length > 65_536) return json({ error: 'no_text' }, 422);
      return json({ url, text, observedAt: doc.observedAt });
    } catch {
      return json({ error: 'unavailable' }, 502);
    }
  },
};
