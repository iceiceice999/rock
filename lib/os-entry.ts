import { EVE_HOME_HREF } from './eve-home-href.ts';

/** 作業票 418。初めて開いた入口だけを振り分ける。検索・招待・成果などの行き先を上書きしない。 */
export function osEntryRedirect(pathname: string, search: string, hash: string, eveHome = false): string | null {
  if (search || hash) return null;
  const path = pathname.replace(/\/$/, '') || '/';
  if (path === '/noah') return eveHome ? EVE_HOME_HREF : null;
  if (path === '/' || path === '/os') return eveHome ? EVE_HOME_HREF : '/noah';
  return null;
}
