import { readBoundedStream } from './bounded-stream.ts';
import { SKY300_FIND, SKY300_UNAVAILABLE, sky300Find, sky300FindInput } from './sky300-find.ts';

const json = (data: unknown, status = 200) => Response.json(data, {
  status, headers: { 'Cache-Control': 'no-store', 'X-Content-Type-Options': 'nosniff' },
});
class InputTooLarge extends Error {}

export function createSky300FindApi(
  authenticate: (request: Request) => Promise<string>,
  find = sky300Find,
) {
  return async (request: Request) => {
    if (request.method !== 'POST') return json({ error: 'METHOD_NOT_ALLOWED' }, 405);
    if (request.headers.get('origin') !== new URL(request.url).origin || request.headers.get('sec-fetch-site') === 'cross-site')
      return json({ error: 'ORIGIN' }, 403);
    try {
      if (!await authenticate(request)) return json({ error: 'UNAUTHORIZED' }, 401);
    } catch (error) {
      return error instanceof Error && error.message === 'UNAUTHORIZED'
        ? json({ error: 'UNAUTHORIZED' }, 401)
        : json({ error: 'AUTH_UNAVAILABLE' }, 503);
    }
    if (request.headers.get('content-type')?.split(';', 1)[0]?.trim().toLowerCase() !== 'application/json')
      return json({ error: 'JSON_REQUIRED' }, 415);
    const reader = request.body?.getReader();
    if (!reader) return json({ error: 'INVALID_INPUT' }, 400);
    let value: unknown;
    try {
      const bytes = await readBoundedStream(reader, 1024, () => new InputTooLarge());
      value = JSON.parse(new TextDecoder('utf-8', { fatal: true }).decode(bytes));
    } catch (error) {
      return error instanceof InputTooLarge ? json({ error: 'INPUT_TOO_LARGE' }, 413) : json({ error: 'INVALID_INPUT' }, 400);
    } finally {
      reader.releaseLock();
    }
    const input = sky300FindInput(value);
    if (!input) return json({ error: 'INVALID_INPUT' }, 400);
    try {
      return json(find(input));
    } catch {
      return json({ tool: SKY300_FIND, error: 'SKY300_UNAVAILABLE', guidance: SKY300_UNAVAILABLE }, 503);
    }
  };
}
