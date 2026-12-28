import { EVE_HOME_HREF } from './eve-home-href.ts';

/** Only a bare root opens Eve. /os keeps its Noah destination. Existing fragments and query handoffs stay intact. */
export function osEntryRedirect(pathname: string, search: string, hash: string, eveHome = false): string | null {
  // 作業票 418: 設定 EVE_HOME が開いている人は、avoado.si を開くと Eve のチャットから始まる。/os は今までどおり Noah。
  if (pathname === '/' && !search && !hash && eveHome) return EVE_HOME_HREF;
  return (pathname === '/' || pathname === '/os') && !search && !hash ? '/noah' : null;
}
