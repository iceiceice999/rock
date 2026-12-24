import { noahHandDeviceRoute } from '@/lib/noah-hands-device-server';
export const POST = (request: Request) => noahHandDeviceRoute(request);
