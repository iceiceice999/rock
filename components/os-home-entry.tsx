'use client';

import { useEffect, useState } from 'react';
import { osEntryRedirect } from '@/lib/os-entry';
import NoahShell from './noah-shell';
import { NoahLocaleProvider, useNoahLocale } from './noah-locale';
import NoahHome from './noah-home';
import NoahStandingPump from './noah-standing-pump';

/** Fragment navigation is resolved in the browser; never drop an existing handoff. */
export default function OsHomeEntry() {
  return <NoahLocaleProvider><HomeEntry /></NoahLocaleProvider>;
}

function HomeEntry() {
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
  // 続けて任せる Agent の部品（作業票 290）は殻の外に置く。殻は安全の測定（scripts/web-security-evidence.mjs）の入力なので、触らない。
  return showHome ? <><NoahShell mode="public"><NoahHome mode="public" /></NoahShell><NoahStandingPump /></> : <main aria-busy="true">{t('Noahを開いています…')}</main>;
}
