import { noahEyeService } from '@/lib/noah-eye-server';
// Eye の段 2（作業票 304）。設定 NOAH_EYE_PUBLISH が閉じている間は、GET が { open: false }、POST が 404。
export const GET = (request: Request) => noahEyeService().handle(request);
export const POST = (request: Request) => noahEyeService().handle(request);
