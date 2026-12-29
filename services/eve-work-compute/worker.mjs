import { DurableObject } from 'cloudflare:workers';
import { validateRows } from '../../lib/eve-work-compare.ts';
import { boundedText } from '../noah-registration-browser/protocol.mjs';

const encoder = new TextEncoder();
const limit = 1024 * 1024;
const reply = (body, status = 200) => Response.json(body, {
  status, headers: { 'Cache-Control': 'private, no-store', 'X-Content-Type-Options': 'nosniff' },
});

function authorized(request, secret) {
  if (typeof secret !== 'string' || secret.length < 32) return false;
  const expected = encoder.encode('Bearer ' + secret);
  const actual = encoder.encode(request.headers.get('Authorization') ?? '');
  return expected.length === actual.length && crypto.subtle.timingSafeEqual(expected, actual);
}

async function payload(request) {
  const input = JSON.parse(await boundedText(request, limit));
  const rows = validateRows(input.rows);
  if (!Array.isArray(input.pages) || input.pages.length !== rows.length) throw Error('pages');
  const pages = input.pages.map(page => {
    if (typeof page?.text !== 'string' || page.text.length > 65536 ||
        typeof page.observedAt !== 'string' || new Date(page.observedAt).toISOString() !== page.observedAt ||
        (page.error !== undefined && (typeof page.error !== 'string' || page.error.length > 256))) throw Error('page');
    return { text: page.text, observedAt: page.observedAt, error: page.error };
  });
  // Discard unrelated fields and never forward HTTP headers or the Worker environment.
  const body = encoder.encode(JSON.stringify({ rows, pages }));
  if (body.byteLength > limit) throw Error('size');
  return body;
}

async function before(deadline, operation) {
  const remaining = deadline - Date.now();
  if (remaining <= 0) throw Error('timeout');
  let timer;
  try {
    return await Promise.race([
      new Promise((_, reject) => { timer = setTimeout(() => reject(Error('timeout')), remaining); }),
      operation(),
    ]);
  } finally {
    clearTimeout(timer);
  }
}

export class EveComparison extends DurableObject {
  async compare(body, deadline) {
    const container = this.ctx.container;
    if (!container || container.running || !(body instanceof Uint8Array) || body.byteLength > limit)
      throw Error('unavailable');
    // Keep a margin for destruction. The image also exits on its own after eight seconds.
    if (Date.now() >= deadline) return null;
    try {
      container.start({ image: container.images.base, enableInternet: false, instance: 'lite' });
      return await before(deadline, async () => {
        const child = await container.exec(
          ['/usr/local/bin/node', '--max-old-space-size=64', '/opt/eve/compute.mjs'],
          { stdin: new Response(body).body, stderr: 'ignore' },
        );
        const { stdout, exitCode } = await child.output();
        if (exitCode !== 0 || stdout.byteLength > 128 * 1024) throw Error('result');
        return JSON.parse(new TextDecoder('utf-8', { fatal: true }).decode(stdout));
      });
    } catch (error) {
      if (error.message === 'timeout') return null;
      throw Error('compute_failed');
    } finally {
      // An exec error can leave a running command. Never dispatch a second command.
      await container.destroy();
    }
  }
}

export default {
  async fetch(request, env) {
    const deadline = Date.now() + 8000;
    const url = new URL(request.url);
    if (url.pathname !== '/compare' || url.search) return reply({ error: 'not_found' }, 404);
    if (request.method !== 'POST') return reply({ error: 'method_not_allowed' }, 405);
    if (!authorized(request, env.EVE_WORK_COMPUTE_KEY)) return reply({ error: 'unauthorized' }, 401);
    if (!/^application\/json(?:\s*;|$)/i.test(request.headers.get('Content-Type') ?? ''))
      return reply({ error: 'json_required' }, 415);
    if (Number(request.headers.get('Content-Length')) > limit) return reply({ error: 'size' }, 413);
    let body;
    try {
      body = await before(deadline - 1000, () => payload(request));
    } catch (error) {
      if (error.message === 'timeout') return reply({ error: 'timeout' }, 504);
      if (error.message === 'size') return reply({ error: 'size' }, 413);
      return reply({ error: 'invalid_input' }, 400);
    }
    try {
      // Never accept an object ID from the caller. Each request gets a fresh instance.
      const sandbox = env.COMPARISONS.get(env.COMPARISONS.newUniqueId());
      const result = await before(deadline, () => sandbox.compare(body, deadline - 1000));
      return result ? reply(result) : reply({ error: 'timeout' }, 504);
    } catch (error) {
      return error.message === 'timeout' ? reply({ error: 'timeout' }, 504) : reply({ error: 'compute_unavailable' }, 503);
    }
  },
};
