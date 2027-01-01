import { eveTelegramServer } from '@/lib/eve-telegram-server';

export const POST = (request: Request) => eveTelegramServer().device(request);
