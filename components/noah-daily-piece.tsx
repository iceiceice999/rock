'use client';

import { useEffect, useState } from 'react';
import Link from 'next/link';
import { createNoahDailyPiece, NOAH_CHARACTERS_API, NOAH_DAILY_PIECE_ACTION, noahClosetNotice, noahPageLooking, type NoahClosetNotice } from './noah-character-view';
import { useNoahBrowserReady } from './noah-browser-ready';
import { useNoahLocale } from './noah-locale';
import { loadNoahWorn } from './use-noah-worn';
import styles from './noah-daily-piece.module.css';

/** ホームを離れて戻っても 1 日 1 回にするため、部品の外に 1 つだけ置く。 */
const drawToday = createNoahDailyPiece<unknown>({
  now: () => Date.now(),
  looking: () => typeof document !== 'undefined' && noahPageLooking(document as Document & { prerendering?: boolean }),
  readView: () => loadNoahWorn(),
  draw: async () => {
    const response = await fetch(NOAH_CHARACTERS_API, {
      method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ action: NOAH_DAILY_PIECE_ACTION }),
    });
    void loadNoahWorn(true);
    return { status: response.status, result: response.ok ? await response.json() as unknown : null };
  },
});

function noticeOf(result: unknown) {
  const { characterId, name } = (result ?? {}) as { characterId?: unknown; name?: unknown };
  return noahClosetNotice(NOAH_DAILY_PIECE_ACTION, 200, result, new Map(typeof characterId === 'string' && typeof name === 'string' ? [[characterId, name]] : []));
}

/**
 * その日の最初にホームを開いた時に、今日のピースを 1 回だけ自動で引き、小さい知らせで見せる（R-noah-character-03。W-noah-character-4）。
 * 引くのは、設定 NOAH_CHARACTERS が開いていて、画面を本人が見ている時だけ。1 日 1 回を守るのは入口（2 回目は 409 で、何も出さない）。
 */
export default function NoahDailyPiece() {
  const { t } = useNoahLocale();
  const [notice, setNotice] = useState<NoahClosetNotice | null>(null);

  // 本人の印ができる前に読むと 401 になり、その日は引かずに終わってしまうので、できるまで待つ。
  const browserReady = useNoahBrowserReady();
  useEffect(() => {
    if (!browserReady) return;
    let gone = false;
    const start = () => { void drawToday().then(result => { if (!gone && result) setNotice(noticeOf(result)); }); };
    start();
    document.addEventListener('visibilitychange', start);
    return () => { gone = true; document.removeEventListener('visibilitychange', start); };
  }, [browserReady]);

  if (!notice) return null;
  const values = { ...notice.values, ...(typeof notice.values?.name === 'string' ? { name: t(notice.values.name) } : {}) };
  return <aside className={styles.note} data-noah-daily-piece="">
    <output>{t(notice.source, values)}</output>
    <Link href="/aries?from=companion" prefetch={false}>{t('パズルを見る')}</Link>
    <button type="button" onClick={() => setNotice(null)} aria-label={t('閉じる')}><span aria-hidden="true">×</span></button>
  </aside>;
}
