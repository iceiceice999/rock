import { sha256Hex } from './noah-connect-requirements.ts';
import { NoahAgentError } from './noah-agent-upload.ts';
import type { ProfileBucket } from './noah-profile-store.ts';
import { NOAH_LINK_HANDLE_HOLD_MS, noahLinkPageSettings, parseNoahLinkHandle, type NoahLinkPageSettings } from './noah-link-page.ts';

export type NoahSharedProfileIdentity = { displayName: string; avatar?: string };
/** handle・page は、リンクのページ（task 233）を使い始めた人だけに付く。 */
export type NoahProfileShareStatus = { revision: number; href: string | null; handle?: string; page?: NoahLinkPageSettings };
type ProfileShare = { revision: number; slug: string; card: NoahSharedProfileIdentity | null; handle?: string; page?: NoahLinkPageSettings };
/** 名前の記録。持ち主が名前を変えたら、消さずに releasedAt へ時刻を入れる（30 日の間、だれも取れない）。 */
type HandleRecord = { ownerHash: string; slug: string; releasedAt: number | null };
const slugPattern = /^[a-f0-9]{8}(?:-[a-f0-9]{4}){3}-[a-f0-9]{12}$/;
const shareKey = (ownerHash: string) => `noah-private/profile-share/v1/${ownerHash}`;
const linkKey = (slug: string) => `noah-private/profile-link/v1/${slug}`;
const handleKey = (handle: string) => `noah-private/profile-handle/v1/${handle}`;
const httpMetadata = { contentType: 'application/json', cacheControl: 'private, no-store' };

export function createNoahProfileSharing(bucket: ProfileBucket, clock: () => number = Date.now) {
  async function load(ownerHash: string) {
    const object = await bucket.get(shareKey(ownerHash));
    return object ? { etag: object.etag, value: await object.json<ProfileShare>() } : null;
  }

  async function loadHandle(handle: string) {
    const object = await bucket.get(handleKey(handle));
    return object ? { etag: object.etag, value: await object.json<HandleRecord>() } : null;
  }

  function view(value: ProfileShare | undefined): NoahProfileShareStatus {
    return {
      revision: value?.revision ?? 0, href: value?.card ? `/noah/u/${value.slug}` : null,
      ...(value?.handle ? { handle: value.handle } : {}), ...(value?.page ? { page: value.page } : {}),
    };
  }

  const stale = () => new NoahAgentError('共有設定が変わりました。読み直してください。', 409);

  /** 今の共有の記録を、条件つきで書き換える（共有を始めていない人は、先に共有の設定へ）。 */
  async function change(owner: string, revision: number, edit: (value: ProfileShare) => ProfileShare) {
    const ownerHash = await sha256Hex(owner);
    const existing = await load(ownerHash);
    if ((existing?.value.revision ?? 0) !== revision) throw stale();
    if (!existing) throw new NoahAgentError('先にプロフィールを共有してください。', 409);
    const value = { ...edit(existing.value), revision: revision + 1 };
    const saved = await bucket.put(shareKey(ownerHash), JSON.stringify(value), { onlyIf: { etagMatches: existing.etag }, httpMetadata });
    if (!saved) throw stale();
    return { ownerHash, before: existing.value, value };
  }

  /** 名前の記録から、今の持ち主の共有の記録を読む。名前を手放した物・持ち主の名前が変わった物・共有を止めた物は null。 */
  async function shareByHandle(handle: string) {
    const record = (await loadHandle(handle))?.value;
    if (!record || record.releasedAt !== null) return null;
    const value = (await load(record.ownerHash))?.value;
    if (!value || value.handle !== handle || value.slug !== record.slug || !value.card) return null;
    const link = await bucket.get(linkKey(value.slug));
    return link ? { owner: await link.text(), value: value as ProfileShare & { card: NoahSharedProfileIdentity } } : null;
  }

  return {
    async status(owner: string) { return view((await load(await sha256Hex(owner)))?.value); },
    async update(owner: string, revision: number, card: NoahSharedProfileIdentity | null) {
      const ownerHash = await sha256Hex(owner);
      const existing = await load(ownerHash);
      if ((existing?.value.revision ?? 0) !== revision) throw stale();
      if (!existing && !card) return view(undefined);
      const slug = existing?.value.slug ?? crypto.randomUUID();
      if (!existing) {
        const reserved = await bucket.put(linkKey(slug), owner, { onlyIf: { etagDoesNotMatch: '*' }, httpMetadata });
        if (!reserved) throw stale();
      }
      // 名前とリンクのページの設定は、共有を止めても持ったままにする（もう一度始めると、同じ名前で開ける）。
      const value: ProfileShare = { ...existing?.value, revision: revision + 1, slug, card };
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
    /** 名前が空いているか（空いていれば null、だめなら理由）。名前の形は parseNoahLinkHandle で先に確かめる。 */
    async handleTaken(owner: string, handle: string): Promise<'taken' | null> {
      const record = (await loadHandle(handle))?.value;
      if (!record) return null;
      if (record.releasedAt === null) return record.ownerHash === await sha256Hex(owner) ? null : 'taken';
      return clock() - record.releasedAt < NOAH_LINK_HANDLE_HOLD_MS ? 'taken' : null;
    },
    /**
     * 名前を取る。もうだれかの物なら 409。前の名前は消さずに releasedAt に今の時刻を入れる。
     * 手放してから 30 日たっていない名前は、だれも取れない（元の持ち主も。決まりを 1 つにする）。
     */
    async claimHandle(owner: string, revision: number, input: string) {
      const handle = parseNoahLinkHandle(input);
      if (typeof handle !== 'string') throw new NoahAgentError('使えない名前です。', 400);
      const ownerHash = await sha256Hex(owner);
      const existing = await load(ownerHash);
      if ((existing?.value.revision ?? 0) !== revision) throw stale();
      if (!existing) throw new NoahAgentError('先にプロフィールを共有してください。', 409);
      if (existing.value.handle === handle) return view(existing.value);
      const taken = () => new NoahAgentError('この名前は使われています。', 409);
      const now = clock();
      const previous = await loadHandle(handle);
      if (previous) {
        const record = previous.value;
        if (record.releasedAt === null ? record.ownerHash !== ownerHash : now - record.releasedAt < NOAH_LINK_HANDLE_HOLD_MS) throw taken();
      }
      const record: HandleRecord = { ownerHash, slug: existing.value.slug, releasedAt: null };
      const reserved = await bucket.put(handleKey(handle), JSON.stringify(record), {
        onlyIf: previous ? { etagMatches: previous.etag } : { etagDoesNotMatch: '*' }, httpMetadata,
      });
      if (!reserved) throw taken();
      const value: ProfileShare = { ...existing.value, revision: revision + 1, handle };
      const saved = await bucket.put(shareKey(ownerHash), JSON.stringify(value), { onlyIf: { etagMatches: existing.etag }, httpMetadata });
      if (!saved) {
        // 共有の記録を書けなかった時は、取った名前を元に戻す（新しく取った名前は消し、手放されていた名前は前の記録に戻す）。
        if (previous) await bucket.put(handleKey(handle), JSON.stringify(previous.value), { httpMetadata });
        else await bucket.delete(handleKey(handle));
        throw stale();
      }
      const old = existing.value.handle;
      if (old) {
        const before = await loadHandle(old);
        if (before && before.value.ownerHash === ownerHash && before.value.releasedAt === null)
          await bucket.put(handleKey(old), JSON.stringify({ ...before.value, releasedAt: now }), { onlyIf: { etagMatches: before.etag }, httpMetadata });
      }
      return view(value);
    },
    /** 名前から、readPublic と同じ物（と、ページの設定）を返す。 */
    async readPublicByHandle(input: string) {
      const handle = parseNoahLinkHandle(input);
      if (typeof handle !== 'string') return null;
      const shared = await shareByHandle(handle);
      return shared ? { owner: shared.owner, card: shared.value.card, handle, page: shared.value.page ?? null } : null;
    },
    /** リンクのページの設定を保存する。 */
    async updatePage(owner: string, revision: number, input: unknown) {
      const page = noahLinkPageSettings(input);
      if (!page) throw new NoahAgentError('ページの設定を確認してください。', 400);
      return view((await change(owner, revision, value => ({ ...value, page }))).value);
    },
  };
}
