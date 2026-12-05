import { noahToolSiteResponse } from '@/lib/noah-tool-site';

/** 小さな道具のページと、その部品（/tools/<道具>/…）。中身は lib/noah-tool-site.ts が組む。 */
export function GET(request: Request) {
  return noahToolSiteResponse(request);
}
