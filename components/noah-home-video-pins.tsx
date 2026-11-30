'use client';

import { NOAH_HOME_VIDEO_PINS } from '@/lib/noah-home-video-pins';
import { NoahAgentPinFace } from './noah-agent-pin';
import { useNoahLocale } from './noah-locale';
import styles from './noah-pins.module.css';

export default function NoahHomeVideoPins() {
  const { locale, t } = useNoahLocale();
  const title = t('動画ピン');
  return <div className={styles.homeVideoPins} data-noah-home-video-pins>
    <h2 id="noah-home-video-title">{title}</h2>
    {/* oxlint-disable-next-line jsx-a11y/no-noninteractive-tabindex -- Keyboard users can scroll to videos without Agent links. */}
    <section className={styles.homeVideoScroll} aria-labelledby="noah-home-video-title" tabIndex={0}>
      <ul className={styles.homeVideoRail}>
        {NOAH_HOME_VIDEO_PINS.map(pin => <li key={pin.video.url}>
          <NoahAgentPinFace id={pin.agent?.id ?? pin.video.sourceId} name={locale === 'ja' ? pin.title : pin.titleEn}
            video={pin.video} href={pin.agent?.href} prefetch={false} plain />
        </li>)}
      </ul>
    </section>
  </div>;
}
