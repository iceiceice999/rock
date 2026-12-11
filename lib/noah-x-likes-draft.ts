/** Safe, idempotent handoff from an X-like job to the existing Noah draft API. */
import { createNoahDraftApi } from './noah-drafts.ts';
import { OWNER_SCOPE_HEADER, ownerScopeFor } from './owner-intent.ts';

type Db = Pick<D1Database, 'prepare'>;

/**
 * Save only an operator-written one-line understanding.  The X post, source
 * body, links and any possible instructions never enter the draft manifest or
 * code.  `jobId` is both the stable draft id and command id, so retries return
 * the same row through the normal revision/quota/idempotency checks.
 */
export async function saveNoahLikeDraft(input: {
  db: Db;
  owner: string;
  jobId: string;
  understanding: string;
  now?: number;
}) {
  const now = input.now ?? Date.now();
  const api = createNoahDraftApi({
    db: input.db,
    authenticate: async () => input.owner,
    now: () => now,
  });
  const content = {
    manifest: {
      schema: 'noah-agent/1',
      id: 'x-like-review',
      version: '1.0.0',
      name: 'Xのいいね（確認待ち）',
      summary: input.understanding.slice(0, 300),
      author: 'Noah',
      license: 'review-pending',
      sourceUrl: null,
      adapter: 'source',
      endpointUrl: null,
      permissions: ['read_input'],
      priceNote: '無料の確認待ち',
    },
    codeMode: 'paste',
    codeName: 'review.txt',
    code: '',
    rights: true,
  };
  try {
    const scope = await ownerScopeFor(input.owner);
    const request = new Request(`https://noah.internal/api/noah/drafts/${input.jobId}`, {
      method: 'PUT',
      headers: {
        'Content-Type': 'application/json',
        Origin: 'https://noah.internal',
        [OWNER_SCOPE_HEADER]: scope,
      },
      body: JSON.stringify({ revision: 0, commandId: input.jobId, content, clearSource: false }),
    });
    const response = await api.put(request, input.jobId);
    if (!response.ok) return null;
    const value = (await response.json()) as { draft?: { id?: unknown; revision?: unknown } };
    return typeof value.draft?.id === 'string' && Number.isSafeInteger(value.draft.revision)
      ? { id: value.draft.id, revision: value.draft.revision }
      : null;
  } catch {
    return null;
  }
}
