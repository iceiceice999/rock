import { sha256Hex } from './noah-connect-requirements.ts';
import { NoahAgentError } from './noah-agent-upload.ts';
import type { ProfileBucket } from './noah-profile-store.ts';

export type NoahSharedProfileIdentity = { displayName: string; avatar?: string };
export type NoahProfileShareStatus = { revision: number; href: string | null };
type ProfileShare = { revision: number; slug: string; card: NoahSharedProfileIdentity | null };
const slugPattern = /^[a-f0-9]{8}(?:-[a-f0-9]{4}){3}-[a-f0-9]{12}$/;
const shareKey = (ownerHash: string) => `noah-private/profile-share/v1/${ownerHash}`;
const linkKey = (slug: string) => `noah-private/profile-link/v1/${slug}`;
const httpMetadata = { contentType: 'application/json', cacheControl: 'private, no-store' };

export function createNoahProfileSharing(bucket: ProfileBucket) {
  async function load(ownerHash: string) {
    const object = await bucket.get(shareKey(ownerHash));
    return object ? { etag: object.etag, value: await object.json<ProfileShare>() } : null;
  }

  function view(value: ProfileShare | undefined): NoahProfileShareStatus {
    return { revision: value?.revision ?? 0, href: value?.card ? `/noah/u/${value.slug}` : null };
  }

  return {
    async status(owner: string) { return view((await load(await sha256Hex(owner)))?.value); },
    async update(owner: string, revision: number, card: NoahSharedProfileIdentity | null) {
      const ownerHash = await sha256Hex(owner);
      const existing = await load(ownerHash);
      const stale = () => new NoahAgentError('共有設定が変わりました。読み直してください。', 409);
      if ((existing?.value.revision ?? 0) !== revision) throw stale();
      if (!existing && !card) return view(undefined);
      const slug = existing?.value.slug ?? crypto.randomUUID();
      if (!existing) {
        const reserved = await bucket.put(linkKey(slug), owner, { onlyIf: { etagDoesNotMatch: '*' }, httpMetadata });
        if (!reserved) throw stale();
      }
      const value: ProfileShare = { revision: revision + 1, slug, card };
      const saved = await bucket.put(shareKey(ownerHash), JSON.stringify(value), {
        onlyIf: existing ? { etagMatches: existing.etag } : { etagDoesNotMatch: '*' }, httpMetadata,
      });
      if (!saved) {
        if (!existing) await bucket.delete(linkKey(slug));
        throw stale();
      }
      return view(value);
    },
    async readPublic(slug: string) {
      if (!slugPattern.test(slug)) return null;
      const link = await bucket.get(linkKey(slug));
      if (!link) return null;
      const owner = await link.text();
      const value = (await load(await sha256Hex(owner)))?.value;
      return value?.slug === slug && value.card ? { owner, card: value.card } : null;
    },
  };
}
