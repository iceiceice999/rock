import { noahBunshinService } from '@/lib/noah-bunshin-server';
export const GET = (request: Request) => noahBunshinService().handle(request);
export const POST = (request: Request) => noahBunshinService().handle(request);
