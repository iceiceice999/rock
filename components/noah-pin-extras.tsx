'use client';
/**
 * Agent の詳細で出典を確認し、ボードに保存する。
 * 一覧がまだ公開されていない間（入口が 404）は、何も出さない。仕様: docs/noah/spec-115-pin-grid.md の 3 章。
 */
import { useEffect, useState } from 'react';
import { NOAH_PIN_TEXT, noahPinShape, noahPinTopic } from '@/lib/noah-pins';
import { NoahSaveSheet, type NoahPinView } from './noah-pin-grid';
import styles from './noah-pins.module.css';
import NoahAgentSourceRatings from './noah-agent-source-ratings';
import { useNoahLocale } from './noah-locale';

export default function NoahPinExtras({ item, ownerScope }: { item: Omit<NoahPinView, 'topic' | 'shape' | 'savedIn'>; ownerScope: string | null }) {
  const { t } = useNoahLocale();
  const signedIn = ownerScope !== null;
  const [sources,setSources]=useState<NoahPinView['sources']>(item.sources);
  const [savedIn, setSavedIn] = useState<string[]>([]), [open, setOpen] = useState(false);
  useEffect(() => {
    let stopped = false;
    if (signedIn) void fetch(`/api/noah/boards?pin=${encodeURIComponent(item.id)}`, { cache: 'no-store' }).then(async (response) => {
      const body = await response.json() as { savedIn?: string[]; sources?: NoahPinView['sources'] };
      if (!stopped && response.ok && Array.isArray(body.savedIn)) {setSavedIn(body.savedIn);setSources(body.sources);}
    }).catch(() => undefined);
    return () => { stopped = true; };
  }, [item.id, signedIn]);
  const pin: NoahPinView = { ...item, topic: noahPinTopic(item.name, item.summary), shape: noahPinShape(item.id), savedIn };
  return <>
    <NoahAgentSourceRatings sources={sources} />
    <div className={styles.detailSave}><button type="button" className={styles.saveButton} data-saved={savedIn.length > 0 || undefined} onClick={() => setOpen(true)}>{savedIn.length ? `${t(NOAH_PIN_TEXT.saved)}（${savedIn.length}）` : t(NOAH_PIN_TEXT.save)}</button></div>
    {open && <NoahSaveSheet pin={pin} signedIn={signedIn} ownerScope={ownerScope} onClose={() => setOpen(false)} onChange={setSavedIn} />}
  </>;
}
