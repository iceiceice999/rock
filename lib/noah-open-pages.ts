import { noahShortPageDestination } from '../services/sky-web/noah-page-routes.mjs';

/**
 * 保存先（POST /api/noah/session）ができる前に、子をすぐ描く頁か（docs/noah/spec-251-first-result.md の 2.1）。通信しない。
 * 読むだけの頁は、すぐ描く。保存先を作る通信は、門（components/noah-browser-access.tsx）が裏で同時に進める。
 * 買う・組み合わせる画面と、本人の物を出す頁（保存・管理・プロフィールなど）は、今のとおり待つ。
 * 短い URL（/gemini・/pisces など）は、殻（components/noah-shell.tsx）と同じ式で本来の頁に直してから決める。
 */
export function noahOpensBeforeSession(pathname: string, search: URLSearchParams): boolean {
  const destination = noahShortPageDestination(pathname);
  const target = new URL(destination ?? (pathname.replace(/\/$/, '') || '/'), 'https://avoado.si');
  const path = target.pathname.replace(/\/$/, '') || '/';
  const params = new URLSearchParams(search);
  for (const [key, value] of target.searchParams) params.set(key, value);
  if (path === '/noah') {
    if (['package', 'model', 'pack', 'revenueAgent'].some(key => params.has(key))) return false;
    return params.get('tab') !== 'tools';
  }
  if (['/noah/learn', '/noah/pain', '/noah/deep', '/noah/help', '/noah/terms', '/noah/blog', '/noah/discover/agent', '/noah/ready/agent'].includes(path)) return true;
  return path.startsWith('/noah/guides/') || path.startsWith('/noah/blog/');
}
