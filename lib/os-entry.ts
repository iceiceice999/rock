import { EVE_HOME_HREF } from './eve-home-href.ts';

const osEntries = ['/', '/os', '/os/'];
const eveEntries = [...osEntries, '/noah', '/noah/'];

// サーバーに届かない # も含めて、初期 HTML とアプリ内の入口で同じ条件を使う。
export const eveFirstPaint = `if(${JSON.stringify(eveEntries)}.includes(location.pathname)&&!location.search&&!location.hash)location.replace(${JSON.stringify(EVE_HOME_HREF)})`;

/** 作業票 418。検索・招待・成果などの行き先を上書きしない。 */
export function osEntryRedirect(pathname: string, search: string, hash: string, eveHome = false): string | null {
  if (search || hash) return null;
  if (eveHome && eveEntries.includes(pathname)) return EVE_HOME_HREF;
  return osEntries.includes(pathname) ? '/noah' : null;
}
