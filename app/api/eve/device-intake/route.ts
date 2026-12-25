import { env } from 'cloudflare:workers';
import { POST as personal } from '@/app/api/noah/personal-agents/route';
import { createEveDeviceIntake } from '@/lib/eve-device-intake';
import { database, requestUser } from '@/lib/fund-store';

/** EVE_DEVICE_INTAKE が 'true' の時だけ開く。既定は閉じる。開けるのは本人（AGENTS.md §6）。 */
function handle(request: Request) {
  const open = (env as unknown as { EVE_DEVICE_INTAKE?: string }).EVE_DEVICE_INTAKE === 'true';
  if (!open) return Response.json({ error: 'closed' }, { status: 404, headers: { 'Cache-Control': 'no-store' } });
  return createEveDeviceIntake({ open, authenticate: requestUser, db: database(), personal })(request);
}
export const GET = handle;
export const POST = handle;
