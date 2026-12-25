'use client';
/**
 * 寄港日（月に 1 回、お金が動く日）の 1 行。日は、入口（GET /api/noah/akira の portDay）が返した物だけを出す。画面では計算しない。
 * 入口は、開く 72 時間前までは日を返さない。時刻は UTC で受け取り、見る人の土地の日と時刻で出す。
 */
import { useEffect, useState, useSyncExternalStore } from 'react';
import type { NoahPortDayNotice } from '@/lib/noah-port-day';
import { useNoahLocale } from './noah-locale';
import styles from './noah-akira-money.module.css';

const HOUR_MS = 3_600_000;
const MINUTE_MS = 60_000;
const everyMinute = (changed: () => void) => {
  const id = setInterval(changed, MINUTE_MS);
  return () => clearInterval(id);
};
const minuteNow = () => Math.floor(Date.now() / MINUTE_MS);
const minuteOnServer = () => null;

/** announcedOnly が真の時は、日を知らせた後だけ出す（お金の画面の外で使う）。 */
export default function NoahPortDayLine({ portDay, announcedOnly = false }: { portDay: NoahPortDayNotice; announcedOnly?: boolean }) {
  const { t, locale } = useNoahLocale();
  const minute = useSyncExternalStore(everyMinute, minuteNow, minuteOnServer);
  if (minute === null) return null;
  const now = minute * MINUTE_MS;
  if (!portDay.announced || now >= portDay.closesAt) {
    return announcedOnly ? null : <p className={styles.muted}>{t('次の寄港日は、近づいたら知らせます')}</p>;
  }
  const time = new Intl.DateTimeFormat(locale, { month: 'long', day: 'numeric', hour: 'numeric', minute: '2-digit' });
  const open = now >= portDay.opensAt;
  const hours = Math.ceil(((open ? portDay.closesAt : portDay.opensAt) - now) / HOUR_MS);
  return (
    <p className={styles.muted} data-noah-port-day="">
      {t('次の寄港日: {from} から {to} まで', { from: time.format(new Date(portDay.opensAt)), to: time.format(new Date(portDay.closesAt)) })}
      {' · '}
      {t(open ? 'あと {hours} 時間で終わります' : 'あと {hours} 時間で始まります', { hours })}
    </p>
  );
}

/** 画面外の知らせを押した先（実行中の画面）に出す行。寄港日と、後払いの上限に届いた事。置くかどうかは、サーバー側で決める（閉じている時・サインインしていない時は、この部品を置かないので、通信しない）。まだ知らせる時でない時は、何も出さない。 */
export function NoahPortDayNews() {
  const { t } = useNoahLocale();
  const [news, setNews] = useState<{ portDay?: NoahPortDayNotice; capReached: boolean } | null>(null);
  useEffect(() => {
    let live = true;
    void fetch('/api/noah/akira', { cache: 'no-store' })
      .then(async (response) => (response.ok ? ((await response.json()) as { open?: boolean; portDay?: NoahPortDayNotice; me?: { capReached?: boolean } }) : null))
      .then((body) => { if (live && body?.open === true) setNews({ portDay: body.portDay, capReached: body.me?.capReached === true }); })
      .catch(() => undefined);
    return () => { live = false; };
  }, []);
  if (!news) return null;
  return (
    <>
      {news.capReached && <p className={styles.muted} data-noah-cap-reached="">{t('上限に届きました。次の寄港日に請求します')}</p>}
      {news.portDay && <NoahPortDayLine portDay={news.portDay} announcedOnly />}
    </>
  );
}
