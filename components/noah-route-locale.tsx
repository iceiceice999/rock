'use client';

import { useSyncExternalStore, type ReactNode } from 'react';
import { usePathname, useSearchParams } from 'next/navigation';
import { eyeDecision, readEyeState } from '@/lib/eye/flag';
import { NoahLocaleProvider as LocaleProvider } from './noah-locale';

function subscribe(update: () => void) {
  window.addEventListener('storage', update);
  return () => window.removeEventListener('storage', update);
}

// Keep routing out of the standalone offline bundle. On navigation, resolve
// the same tab-local audience as EyeGate without writing the user's preference.
export function NoahLocaleProvider({ children }: { children: ReactNode }) {
  const path = usePathname();
  const query = useSearchParams()?.toString() ?? '';
  const guest = useSyncExternalStore(subscribe, () => {
    const decision = eyeDecision(path, new URLSearchParams(query), readEyeState());
    return decision.kind === 'enter' && decision.audience === 'guest';
  }, () => false);
  return <LocaleProvider locked={guest}>{children}</LocaleProvider>;
}
