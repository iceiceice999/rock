'use client';

import { useEffect, useState, type ReactNode } from 'react';
import { osEntryRedirect } from '@/lib/os-entry';
import { useNoahLocale } from './noah-locale';

/** Fragment navigation is resolved in the browser; never drop an existing handoff. */
export default function OsHomeGate({ children }: { children: ReactNode }) {
  const { t } = useNoahLocale();
  const [showHome, setShowHome] = useState(false);
  useEffect(() => {
    const frame = requestAnimationFrame(() => {
      const destination = osEntryRedirect(window.location.pathname, window.location.search, window.location.hash);
      if (destination) window.location.replace(destination);
      else setShowHome(true);
    });
    return () => cancelAnimationFrame(frame);
  }, []);
  return showHome ? children : <main aria-busy="true">{t('Noahを開いています…')}</main>;
}
