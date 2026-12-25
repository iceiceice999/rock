import { database } from '@/lib/fund-store';
import { skyToolPackageStore } from '@/lib/sky-tool-package-store';
import { noahGeneOpen } from '@/lib/noah-gene-server';
import { noahPackagePageReply } from '@/lib/noah-package-lineage';
import { isReleasePackageKey } from '@/lib/noah-release-contract.mjs';

export async function GET(request: Request) {
  const packageKey = new URL(request.url).searchParams.get('package');
  if (packageKey !== null && !isReleasePackageKey(packageKey)) {
    return Response.json({ error: '公開版の識別名を確認してください。' }, {
      status: 400, headers: { 'Cache-Control': 'no-store' },
    });
  }
  try {
    return Response.json(
      // 1 つの版を開く時（掲載ページ）は、家系図も添える。
      packageKey ? await noahPackagePageReply(database(), packageKey, { geneMerge: noahGeneOpen() }) : { packages: await skyToolPackageStore(database()).listRegistry() },
      { headers: { 'Cache-Control': packageKey ? 'no-store' : 'public, max-age=60' } },
    );
  } catch {
    return Response.json(
      { error: '公開Registryを読み込めませんでした。' },
      { status: 503, headers: { 'Cache-Control': 'no-store' } },
    );
  }
}
