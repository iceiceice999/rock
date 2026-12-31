import { eveTelegramServer } from '@/lib/eve-telegram-server';

export const GET = (request: Request) => eveTelegramServer().link(request);
export const POST = (request: Request) => eveTelegramServer().link(request);
