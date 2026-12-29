'use client';
import { useSyncExternalStore } from 'react';
import { usePathname, useSearchParams } from 'next/navigation';
import { NOAH_DETAIL_PREVIEW_KEY, readNoahDetailPreview, type NoahDetailPreview } from '@/lib/noah-detail-preview';
import { noahSelectedProject } from '@/lib/noah-page-routes';
import NoahLoading from './noah-loading';
import NoahDetailTemplate from './noah-detail-template';
import { useNoahLocale } from './noah-locale';
import { useNoahAppearance } from './noah-appearance';
import detailStyles from './noah-project-detail.module.css';
const subscribe = () => () => {};
const server = () => null;
const snapshot = () => { try { return window.sessionStorage.getItem(NOAH_DETAIL_PREVIEW_KEY); } catch { return null; } };
/** Agent の詳細の 2 つの道。`app/noah/loading.tsx` は、全部の /noah の読み込みにこの部品を使うので、道で見分ける。 */
const DETAIL_PATH = /^\/noah\/ready\/agent\/?$/;
export default function NoahDetailPending({ href, card }: { href?: string; card?: NoahDetailPreview }) {
  // Eye の住所（/eye/noah/…。作業票 304）でも、普通の住所と同じに見分ける。
  const shown = usePathname() ?? '', pathname = shown.startsWith('/eye/noah') ? shown.slice('/eye'.length) : shown, params = useSearchParams(), { t } = useNoahLocale(), theme = useNoahAppearance();
  const raw = useSyncExternalStore(subscribe, snapshot, server);
  const preview = card && typeof card.id === 'string' && typeof card.name === 'string' && typeof card.summary === 'string'
    ? card : readNoahDetailPreview(raw, href ?? `${pathname}?${params}`);
  // 詳細の読み込み中も、詳細と同じ外枠にする。外枠の印（data-noah-fullscreen-detail）があると、頭の帯が表紙の上に重なる形になる。
  // 印が無いと、詳細が出た瞬間に中身が帯の高さ（PC 72px・スマホ 58px）だけ上へ動き、がたつき（CLS）になっていた（2026-12-04 に本番で測った。PC 0.153）。
  const selected = pathname === '/noah' && noahSelectedProject(params.getAll('project'));
  if (!preview) return href || selected || DETAIL_PATH.test(pathname)
    ? <main className={detailStyles.fullscreenDetail} data-noah-fullscreen-detail data-theme={theme} aria-busy="true"><NoahLoading variant="page" /></main>
    : <NoahLoading variant="page" />;
  return <NoahDetailTemplate {...preview} previewOnly action={<button type="button" disabled aria-busy="true">{t('接続')}</button>} />;
}
