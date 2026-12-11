'use client';

import { useEffect, useState } from 'react';

type IdleWindow = Window & {
  requestIdleCallback?: (callback: () => void) => number;
  cancelIdleCallback?: (handle: number) => void;
};

/** Keep non-critical browser work out of the first render's critical path. */
export function useNoahIdle(): boolean {
  const [idle, setIdle] = useState(false);

  useEffect(() => {
    let active = true;
    const target = window as IdleWindow;
    if (typeof target.requestIdleCallback === 'function') {
      const handle = target.requestIdleCallback(() => {
        if (active) setIdle(true);
      });
      return () => {
        active = false;
        target.cancelIdleCallback?.(handle);
      };
    }
    const handle = window.setTimeout(() => {
      if (active) setIdle(true);
    }, 1500);
    return () => {
      active = false;
      window.clearTimeout(handle);
    };
  }, []);

  return idle;
}
