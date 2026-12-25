'use client';
/**
 * Eye（共通の管理者画面）の門。何も描かない。docs/services/noah-eye.md・作業票 291・304。
 * 住所だけで決める: /eye と /eye/<普通の住所> の時だけ Eye。普通の住所（/noah・/noah/…・短い住所）では、何が保存されていても何も出さない。
 * 前の版の印（localStorage の noah.eye.on）は、見つけたら消す（その印で普通の頁に Eye が出ていた）。変えた物（noah.eye.ops）は残す。
 * 管理者画面の本体（lib/eye/start.ts 以下）は、Eye の時だけ import() で読み込む。普通の訪問者には、本体の通信が 1 回も起きない。
 * Eye の間にサイトが普通の住所へ移ったら（サイトの中の移動・詳細の先読み・頁の中の転送）、同じ頁の /eye/… へ戻す（Eye のまま）。
 * 「出る」と、訪問者の「普通のサイトで開く」だけが、普通の住所へ出る。
 * 扉は /eye そのものの、そのタブの最初の 1 回だけ（sessionStorage）。見る人（?for=）もタブごとに覚える。/eye/…?key= の鍵は、この端末に置き、住所からすぐ外す。
 * 段 2（作業票 304）: 頁に印 <meta name="noah-eye-publish"> がある時（設定 NOAH_EYE_PUBLISH が開いている時）だけ、
 * その頁に公開中の変更を 1 回読み（Agent の詳細では、外枠の印 data-noah-agent-id の番号も送る。印が後から出たら読み直す）、あれば小さな当てる仕組み（lib/eye/published.ts）だけを読み込む。Eye の本体は読み込まない。
 * app/noah/layout.tsx が、殻（components/noah-shell.tsx）の外のすぐ隣に置く。殻は触らない。
 */
import { useEffect, useRef } from 'react';
import { usePathname, useRouter, useSearchParams } from 'next/navigation';
import { EYE_PUBLISH_META, clearEyeDoorSeen, clearEyeState, clearLegacyEyeFlag, eyeDecision, eyeDoorSeen, eyeFreshCache, eyeHref, eyeKeyFromSearch, eyeNormalHref, eyeUrlWithoutKey, isEyeHome, isEyePath, markEyeDoorSeen, readEyeKey, readEyeState, writeEyeKey, writeEyeState, type EyeAudience } from '@/lib/eye/flag';

/** 本体の操作口（lib/eye/start.ts の EyeController と同じ形。型だけ。値として import しない）。 */
type EyeController = { audience: EyeAudience; navigated(path: string): void; stop(): void };
/** 公開した変更を当てる仕組み（lib/eye/published.ts と同じ形。型だけ）。 */
type PublishedController = { update(path: string, body: unknown): void; stop(): void };
/** 動いている門は 1 つだけ（/eye/preview は Noah の殻の門と、頁の門の 2 つを置くので、先に付いた方だけが動く）。 */
let activeGate: object | null = null;

/** 開いている Agent の詳細の番号（lib/eye/noah-parts.ts の EYE_AGENT_ATTRIBUTE と同じ印。値として import しない）。詳細でない時と、1 つに決まらない時は空。 */
const agentOnScreen = () => {
  const ids = new Set(Array.from(document.querySelectorAll('main[data-noah-agent-id]'), main => main.getAttribute('data-noah-agent-id') ?? ''));
  return ids.size === 1 ? [...ids][0] : '';
};

export default function EyeGate() {
  const pathname = usePathname();
  const search = useSearchParams();
  const query = search?.toString() ?? '';
  const router = useRouter();
  const controller = useRef<EyeController | null>(null);
  const starting = useRef<{ audience: EyeAudience; cancelled: boolean } | null>(null);
  const published = useRef<PublishedController | null>(null);
  const routerRef = useRef(router);
  const me = useRef<object>({});
  const mine = () => { if (activeGate === null) activeGate = me.current; return activeGate === me.current; };
  useEffect(() => { routerRef.current = router; }, [router]);
  useEffect(() => { clearLegacyEyeFlag(); }, []);

  useEffect(() => {
    if (!mine()) return;
    const decision = eyeDecision(pathname, new URLSearchParams(query), readEyeState());
    const stopAll = () => {
      if (starting.current) starting.current.cancelled = true;
      starting.current = null;
      controller.current?.stop();
      controller.current = null;
    };
    // Eye の間に、サイトが自分で普通の住所へ移った: 同じ頁の Eye の住所へ戻す（Eye のまま。本体は止めない）。
    const runningAudience = controller.current?.audience ?? starting.current?.audience;
    if (decision.kind === 'none' && runningAudience && pathname && !isEyePath(pathname) && !pathname.startsWith('/eye')) { routerRef.current.replace(eyeHref(pathname + (query ? '?' + query : '') + window.location.hash, runningAudience)); return; }
    if (decision.kind === 'none') { stopAll(); return; }
    if (decision.kind === 'off') { clearEyeState(); clearEyeDoorSeen(); stopAll(); routerRef.current.replace(eyeNormalHref(pathname ?? '/eye', query)); return; }
    const { audience } = decision;
    writeEyeState(audience);
    // 招いた人の鍵: この端末に置き、住所からすぐ外す（履歴にも、共有する住所にも残さない）。
    const params = new URLSearchParams(query);
    if (params.has('key')) {
      const key = eyeKeyFromSearch(params);
      if (key) writeEyeKey(key);
      window.history.replaceState(window.history.state, '', eyeUrlWithoutKey(window.location.pathname, params, window.location.hash));
    }
    // Eye の間は、公開した変更も Eye の本体が当てる（二重に当てない）。
    published.current?.stop(); published.current = null;
    const running = controller.current;
    // 同じ見る人で動いている時は、頁が変わった事だけ伝える。/eye に戻っても、扉はもう出さない。
    if (running && running.audience === audience) { running.navigated(pathname ?? '/eye'); return; }
    if (starting.current && starting.current.audience === audience && !starting.current.cancelled) return;
    stopAll();
    const ticket = { audience, cancelled: false };
    starting.current = ticket;
    // 扉は /eye そのものの、このタブの最初の 1 回だけ（戻る・読み込み直し・/eye/… では出さない）。
    const door = isEyeHome(pathname) && !eyeDoorSeen();
    void import('@/lib/eye/start').then(({ startEye }) => {
      if (ticket.cancelled) return;
      starting.current = null;
      markEyeDoorSeen();
      // 出る・普通のサイトで開く: 今の頁の普通の住所へ。本体を先に止めるので、上の「Eye の住所へ戻す」は働かない。
      const leave = (forget: boolean) => {
        const normal = eyeNormalHref(window.location.pathname, window.location.search);
        if (forget) { clearEyeState(); clearEyeDoorSeen(); }
        controller.current?.stop(); controller.current = null;
        routerRef.current.push(normal);
      };
      controller.current = startEye({
        audience,
        door,
        path: window.location.pathname,
        navigate: href => routerRef.current.push(eyeHref(href, audience)),
        exit: () => leave(true),
        openNormal: () => leave(false),
        publish: !!document.querySelector(`meta[name="${EYE_PUBLISH_META}"]`),
        key: readEyeKey(),
      });
    }).catch(() => { if (starting.current === ticket) starting.current = null; });
  }, [pathname, query]);

  // 段 2: Eye でない時に、公開した変更を当てる。印（meta）が無い時は何もしない（通信もしない）。
  useEffect(() => {
    if (!mine() || controller.current || starting.current || pathname?.startsWith('/eye')) return;
    if (!document.querySelector(`meta[name="${EYE_PUBLISH_META}"]`)) return;
    const path = pathname ?? '/noah';
    let cancelled = false;
    let sequence = 0, agent = agentOnScreen(), frame = 0;
    const read = () => {
      if (document.hidden) return;
      const current = ++sequence;
      // 普通は、サーバーの「30 秒持ってよい」のとおり。公開した本人のブラウザだけ、公開のすぐ後は新しく読む。
      void fetch('/api/noah/eye?path=' + encodeURIComponent(path) + '&agent=' + encodeURIComponent(agent), { credentials: 'omit', cache: eyeFreshCache() })
      .then(response => (response.ok ? response.json() : null))
      .then(async (value: unknown) => {
        const body = value as { ops?: unknown[] } | null;
        if (current !== sequence || cancelled || controller.current || starting.current) return;
        const has = !!body?.ops?.length;
        if (published.current) { published.current.update(path, has ? body : { ops: [] }); return; }
        if (!has) return;
        const { startEyePublished } = await import('@/lib/eye/published');
        if (current !== sequence || cancelled || controller.current || starting.current || published.current) return;
        published.current = startEyePublished(path, body);
      })
      .catch(() => undefined);
    };
    read();
    document.addEventListener('visibilitychange', read);
    // 詳細は、頁が開いた後に出る（同じ住所のまま、ほかの Agent に変わる事もある）。番号が変わった時だけ、読み直す。
    const marks = new MutationObserver(() => { if (!frame) frame = requestAnimationFrame(() => { frame = 0; const now = agentOnScreen(); if (now !== agent) { agent = now; read(); } }); });
    marks.observe(document.body, { childList: true, subtree: true, attributes: true, attributeFilter: ['data-noah-agent-id'] });
    return () => { cancelled = true; marks.disconnect(); cancelAnimationFrame(frame); document.removeEventListener('visibilitychange', read); };
  }, [pathname]);

  // Noah の頁を離れたら（この部品が外れたら）、管理者画面も外す。
  useEffect(() => () => {
    if (activeGate === me.current) activeGate = null;
    if (starting.current) starting.current.cancelled = true;
    controller.current?.stop();
    controller.current = null;
    published.current?.stop();
    published.current = null;
  }, []);

  return null;
}
