'use client';
/**
 * Eye（共通の管理者画面）の門。何も描かない。docs/services/noah-eye.md・作業票 291。
 * 印（localStorage の noah.eye.on）が無く、住所が /eye でもない時は、印を 1 回読むだけで、ほかに何もしない。
 * 管理者画面の本体（lib/eye/start.ts 以下）は、Eye の時だけ import() で読み込む。普通の訪問者には、本体の通信が 1 回も起きない。
 * app/noah/layout.tsx が、殻（components/noah-shell.tsx）の外のすぐ隣に置く。殻は触らない。
 */
import { useEffect, useRef } from 'react';
import { usePathname, useRouter, useSearchParams } from 'next/navigation';
import { clearEyeState, eyeDecision, readEyeState, writeEyeState, type EyeAudience } from '@/lib/eye/flag';

/** 本体の操作口（lib/eye/start.ts の EyeController と同じ形。型だけ。値として import しない）。 */
type EyeController = { audience: EyeAudience; navigated(path: string): void; stop(): void };

export default function EyeGate() {
  const pathname = usePathname();
  const search = useSearchParams();
  const query = search?.toString() ?? '';
  const router = useRouter();
  const controller = useRef<EyeController | null>(null);
  const starting = useRef<{ audience: EyeAudience; cancelled: boolean } | null>(null);
  const routerRef = useRef(router);
  useEffect(() => { routerRef.current = router; }, [router]);

  useEffect(() => {
    const decision = eyeDecision(pathname, new URLSearchParams(query), readEyeState());
    const stopAll = () => {
      if (starting.current) starting.current.cancelled = true;
      starting.current = null;
      controller.current?.stop();
      controller.current = null;
    };
    if (decision.kind === 'none') { stopAll(); return; }
    if (decision.kind === 'off') { clearEyeState(); stopAll(); routerRef.current.replace('/noah'); return; }
    const { audience } = decision;
    if (decision.kind === 'enter') writeEyeState(audience);
    const running = controller.current;
    // 同じ見る人で動いている時は、頁が変わった事だけ伝える。/eye に戻っても、扉はもう出さない。
    if (running && running.audience === audience) { running.navigated(pathname ?? '/noah'); return; }
    if (starting.current && starting.current.audience === audience && !starting.current.cancelled) return;
    stopAll();
    const ticket = { audience, cancelled: false };
    starting.current = ticket;
    void import('@/lib/eye/start').then(({ startEye }) => {
      if (ticket.cancelled) return;
      starting.current = null;
      controller.current = startEye({
        audience,
        door: decision.kind === 'enter',
        path: window.location.pathname,
        navigate: href => routerRef.current.push(href),
        exit: () => { clearEyeState(); controller.current?.stop(); controller.current = null; routerRef.current.push('/noah'); },
      });
    }).catch(() => { if (starting.current === ticket) starting.current = null; });
  }, [pathname, query]);

  // Noah の頁を離れたら（この部品が外れたら）、管理者画面も外す。印は残すので、戻ると帯が出る。
  useEffect(() => () => {
    if (starting.current) starting.current.cancelled = true;
    controller.current?.stop();
    controller.current = null;
  }, []);

  return null;
}
