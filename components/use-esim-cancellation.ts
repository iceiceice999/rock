'use client';

import { useEffect, useState } from 'react';

/** 解約の操作が開いている時だけ true。閉じている時・読めない時は、案内に文もボタンも出さない。 */
export function useEsimCancellationAvailable() {
  const [available, setAvailable] = useState(false);
  useEffect(() => {
    let live = true;
    fetch('/api/esim/cancellation?available=1', { cache: 'no-store' })
      .then(async (response) => response.ok && (await response.json() as { enabled?: boolean }).enabled === true)
      .then((enabled) => { if (live) setAvailable(enabled); })
      .catch(() => { if (live) setAvailable(false); });
    return () => { live = false; };
  }, []);
  return available;
}
