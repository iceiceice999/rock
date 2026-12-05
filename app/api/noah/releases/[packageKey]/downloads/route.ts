import { env } from 'cloudflare:workers';
import { database } from '@/lib/fund-store';
import { readReleaseDownloads } from '@/lib/noah-public-activity';
import { isReleasePackageKey, releaseAgentId } from '@/lib/noah-release-contract.mjs';
import { skyCommerceStore } from '@/lib/sky-commerce-store';
import { parseSkyToolPackage } from '@/lib/sky-tool-package';

const json = (value: unknown, status = 200) =>
  Response.json(value, { status, headers: { 'Cache-Control': 'no-store' } });

export async function GET(request: Request, { params }: { params: Promise<{ packageKey: string }> }) {
  const { packageKey } = await params;
  const digest = new URL(request.url).searchParams.get('manifest');
  if (!isReleasePackageKey(packageKey) || !digest || !releaseAgentId(digest)) {
    return json({ error: '配布版を確認してください。' }, 400);
  }
  try {
    const release = await skyCommerceStore(database()).package(packageKey);
    if (!release?.installable || release.manifestSha256 !== digest ||
        !parseSkyToolPackage(JSON.parse(release.manifest)).source.artifact) {
      return json({ error: '配布版が見つかりません。' }, 404);
    }
    const bucket = (env as unknown as { BUCKET?: R2Bucket }).BUCKET;
    if (!bucket) throw new Error('STORAGE_UNAVAILABLE');
    return json({ days: await readReleaseDownloads(bucket, digest) });
  } catch {
    return json({ error: 'ダウンロード数を読み込めませんでした。' }, 503);
  }
}
