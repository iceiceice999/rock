'use client';

import { useEffect, useState, type ReactNode } from 'react';
import { eveFirstPaint, osEntryRedirect } from '@/lib/os-entry';
import { usePathname, useSearchParams } from 'next/navigation';
import { useNoahLocale } from './noah-locale';

// レイアウトを開いた時だけ判定する。Noah の中で一覧に戻るたびに相談へ飛ばさない。
export function NoahEntryGate({ children }: { children: ReactNode }) {
  const pathname = usePathname();
  const params = useSearchParams();
  const [checkEntry] = useState(() => Boolean(osEntryRedirect(pathname, params.toString(), '', true)));
  if (!checkEntry) return children;
  return <>
    <script dangerouslySetInnerHTML={{ __html: eveFirstPaint }} />
    <OsHomeGate eveHome>{children}</OsHomeGate>
  </>;
}

/** Fragment navigation is resolved in the browser; never drop an existing handoff. */
export default function OsHomeGate({ children, eveHome = false }: { children: ReactNode; eveHome?: boolean }) {
  const { t } = useNoahLocale();
  const [showHome, setShowHome] = useState(false);
  useEffect(() => {
    const frame = requestAnimationFrame(() => {
      const destination = osEntryRedirect(window.location.pathname, window.location.search, window.location.hash, eveHome);
      if (destination) window.location.replace(destination);
      else setShowHome(true);
    });
    return () => cancelAnimationFrame(frame);
  }, [eveHome]);
  return showHome ? children : <main aria-busy="true">{eveHome ? t('Eveを開いています…') : t('Noahを開いています…')}</main>;
}
