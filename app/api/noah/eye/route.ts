import { eyeMigrationReceipt, noahEyeNeed, noahEyeService } from '@/lib/noah-eye-server';
// Eye の段 2（作業票 304）。設定 NOAH_EYE_PUBLISH が閉じている間は、GET が { open: false }、POST が 404。
export const GET = async (request: Request) => {
  if (new URL(request.url).searchParams.get('schema') === '0093') {
    const receipt = await eyeMigrationReceipt();
    if (receipt) return receipt;
  }
  // 負の解決の 4 つの数（「運転」の並び。運営者だけ）。段 2 の設定とは別。
  if (new URL(request.url).searchParams.get('need') === '1') return noahEyeNeed(request);
  return noahEyeService().handle(request);
};
export const POST = (request: Request) => noahEyeService().handle(request);
