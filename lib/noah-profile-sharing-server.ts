import { env } from 'cloudflare:workers';
import { database, requestUser } from './fund-store';
import { noahProfileStore } from './noah-profile-server';
import { createNoahProfileSharing } from './noah-profile-sharing';
import { createNoahProfileSharingApi } from './noah-profile-sharing-api';
import { skyToolPackageStore } from './sky-tool-package-store';
import { profilePublishedAgents } from './noah-profile-agent-view';
import { parseNoahProfileLinks } from './noah-profile-links';

function sharing() {
  const { BUCKET } = env as unknown as { BUCKET?: R2Bucket };
  return BUCKET ? createNoahProfileSharing(BUCKET) : null;
}

export async function noahProfileShareRequest(request: Request) {
  const store = sharing();
  if (!store) return Response.json({ error: 'プロフィールの共有は準備中です。' }, { status: 503, headers: { 'Cache-Control': 'no-store' } });
  return createNoahProfileSharingApi({
    authenticate: requestUser, sharing: store, loadProfile: async owner => (await noahProfileStore().load(owner)).profile,
  })(request);
}

export async function readNoahPublicProfile(slug: string) {
  const shared = await sharing()?.readPublic(slug);
  if (!shared) return null;
  const profiles = noahProfileStore();
  const [packages, saved] = await Promise.all([
    skyToolPackageStore(database()).listRegistry({ owner: shared.owner, forTimeline: true }),
    profiles.available ? profiles.load(shared.owner) : null,
  ]);
  return { ...shared.card, agents: profilePublishedAgents(packages), links: parseNoahProfileLinks(saved?.profile.links) ?? [] };
}
