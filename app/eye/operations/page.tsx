import Link from 'next/link';
import EyeOperations from './panel';
import EyeLinkPages from './link-pages';
import styles from '../eye.module.css';
export const metadata = {
  title: '収益Agentの運転 | Eye',
  robots: { index: false, follow: false },
};
export default function Operations() {
  return (
    <main className={styles.page}>
      <div className={styles.wrap}>
        <nav>
          <Link prefetch={false} href="/eye?for=avokado">
            ← Eye
          </Link>
          <Link prefetch={false} href="/noah">
            Noah に戻る ↗
          </Link>
        </nav>
        <h1>運転</h1>
        <div className={styles.operations}>
          <EyeOperations />
        </div>
        <EyeLinkPages />
      </div>
    </main>
  );
}
