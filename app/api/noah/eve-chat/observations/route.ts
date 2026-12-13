import { validKey } from '@/lib/eve-market-index';
import { observe } from '@/lib/eve-market-observations';

export async function GET(request:Request){
  const key=new URL(request.url).searchParams.get('key');
  if(!validKey(key)) return Response.json({}, {status:400});
  try {
    return Response.json(await observe(key,Date.now(),fetch),{headers:{'Cache-Control':'public, max-age=3600'}});
  } catch { return Response.json({key,label:key,reason:'取得不可。対象・公開状況を確認してください',score:null},{status:503}); }
}
