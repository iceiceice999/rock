'use client';
/**
 * Eye（共通の管理者画面）の門。何も描かない。docs/services/noah-eye.md・作業票 291・299。
 * 印（localStorage の noah.eye.on）が無く、住所が /eye でもない時は、印を 1 回読むだけで、ほかに何もしない。
 * 管理者画面の本体（lib/eye/start.ts 以下）は、Eye の時だけ import() で読み込む。普通の訪問者には、本体の通信が 1 回も起きない。
 * app/noah/layout.tsx が、殻（components/noah-shell.tsx）の外のすぐ隣に置く。殻は触らない。
 * 段 2（作業票 304）: 頁に印 <meta name="noah-eye-publish"> がある時（設定 NOAH_EYE_PUBLISH が開いている時）だけ、
 * その頁に公開中の変更を 1 回読み、あれば小さな当てる仕組み（lib/eye/published.ts）だけを読み込む。Eye の本体は読み込まない。
 * 扉は 1 つのタブで 1 回だけ（sessionStorage）。/eye?key= の鍵は、この端末に置いて、住所からすぐ外す。
 */
import { useEffect, useRef } from 'react';
import { usePathname, useRouter, useSearchParams } from 'next/navigation';
import { EYE_PUBLISH_META, clearEyeState, eyeDecision, eyeDoorSeen, eyeKeyFromSearch, eyeUrlWithoutKey, markEyeDoorSeen, readEyeKey, readEyeState, writeEyeKey, writeEyeState, type EyeAudience } from '@/lib/eye/flag';

/** 本体の操作口（lib/eye/start.ts の EyeController と同じ形。型だけ。値として import しない）。 */
type EyeController = { audience: EyeAudience; navigated(path: string): void; stop(): void };
/** 公開した変更を当てる仕組み（lib/eye/published.ts と同じ形。型だけ）。 */
type PublishedController = { update(path: string, body: unknown): void; stop(): void };

export default function EyeGate() {
  const pathname = usePathname();
  const search = useSearchParams();
  const query = search?.toString() ?? '';
  const router = useRouter();
  const controller = useRef<EyeController | null>(null);
  const starting = useRef<{ audience: EyeAudience; cancelled: boolean } | null>(null);
  const published = useRef<PublishedController | null>(null);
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
    if (decision.kind === 'enter') {
      writeEyeState(audience);
      // 招いた人の鍵: この端末に置き、住所からすぐ外す（履歴にも、共有する住所にも残さない）。
      const params = new URLSearchParams(query);
      if (params.has('key')) {
        const key = eyeKeyFromSearch(params);
        if (key) writeEyeKey(key);
        window.history.replaceState(window.history.state, '', eyeUrlWithoutKey(window.location.pathname, params, window.location.hash));
      }
    }
    // Eye の間は、公開した変更も Eye の本体が当てる（二重に当てない）。
    published.current?.stop(); published.current = null;
    const running = controller.current;
    // 同じ見る人で動いている時は、頁が変わった事だけ伝える。/eye に戻っても、扉はもう出さない。
    if (running && running.audience === audience) { running.navigated(pathname ?? '/noah'); return; }
    if (starting.current && starting.current.audience === audience && !starting.current.cancelled) return;
    stopAll();
    const ticket = { audience, cancelled: false };
    starting.current = ticket;
    // 扉は、このタブで 1 回だけ（戻る・読み込み直しで、もう一度出さない）。
    const door = decision.kind === 'enter' && !eyeDoorSeen();
    void import('@/lib/eye/start').then(({ startEye }) => {
      if (ticket.cancelled) return;
      starting.current = null;
      if (door) markEyeDoorSeen();
      controller.current = startEye({
        audience,
        door,
        path: window.location.pathname,
        navigate: href => routerRef.current.push(href),
        exit: () => { clearEyeState(); controller.current?.stop(); controller.current = null; routerRef.current.push('/noah'); },
        publish: !!document.querySelector(`meta[name="${EYE_PUBLISH_META}"]`),
        key: readEyeKey(),
      });
    }).catch(() => { if (starting.current === ticket) starting.current = null; });
  }, [pathname, query]);

  // 段 2: Eye でない時に、公開した変更を当てる。印（meta）が無い時は何もしない（通信もしない）。
  useEffect(() => {
    if (controller.current || starting.current || readEyeState()) return;
    if (!document.querySelector(`meta[name="${EYE_PUBLISH_META}"]`)) return;
    const path = pathname ?? '/noah';
    let cancelled = false;
    void fetch('/api/noah/eye?path=' + encodeURIComponent(path), { credentials: 'omit' })
      .then(response => (response.ok ? response.json() : null))
      .then(async (value: unknown) => {
        const body = value as { ops?: unknown[] } | null;
        if (cancelled || controller.current || starting.current) return;
        const has = !!body?.ops?.length;
        if (published.current) { published.current.update(path, has ? body : { ops: [] }); return; }
        if (!has) return;
        const { startEyePublished } = await import('@/lib/eye/published');
        if (cancelled || controller.current || starting.current || published.current) return;
        published.current = startEyePublished(path, body);
      })
      .catch(() => undefined);
    return () => { cancelled = true; };
  }, [pathname]);

  // Noah の頁を離れたら（この部品が外れたら）、管理者画面も外す。印は残すので、戻ると帯が出る。
  useEffect(() => () => {
    if (starting.current) starting.current.cancelled = true;
    controller.current?.stop();
    controller.current = null;
    published.current?.stop();
    published.current = null;
  }, []);

  return null;
}
