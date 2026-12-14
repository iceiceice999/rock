'use client';
import dynamic from 'next/dynamic';
import { usePathname } from 'next/navigation';

const CommunityOsRuntime = dynamic(() => import('./community-os-runtime'), { ssr: false });

/** Standalone Noah never mounts the OS runtime, including after client navigation. */
/** リンクのページ（/u/<名前>）も Noah の公開ページなので載せない（見た人に通信も Cookie も増やさない。task 233）。 */
export default function ApplicationRuntime() {
  const pathname = usePathname();
  if (pathname === '/eye' || pathname.startsWith('/eye/') || pathname === '/princeton' || pathname === '/princeton/' || pathname === '/noah' || pathname.startsWith('/noah/') || pathname.startsWith('/u/')) return null;
  return <CommunityOsRuntime />;
}
