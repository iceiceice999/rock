'use client';

import { useEffect, useRef, useState, type SubmitEvent } from 'react';
import { NOAH_PROFILE_FIELDS, PROFILE_AVATAR_MAX_LENGTH, type NoahProfileView } from '@/lib/noah-profile-contract';
import { NOAH_PROFILE_LINK_LABEL_LIMIT, NOAH_PROFILE_LINK_LIMIT, NOAH_PROFILE_LINK_URL_LIMIT, parseNoahProfileLinks, type NoahProfileLink } from '@/lib/noah-profile-links';
import { ArrowDown, ArrowUp, Plus, Trash2 } from 'lucide-react';
import { noahPortfolioPortrait } from './noah-profile-portfolio';
import { useNoahLocale } from './noah-locale';
import styles from './noah-profile.module.css';

async function prepareAvatar(file: File) {
  if (!['image/jpeg', 'image/png', 'image/webp'].includes(file.type) || file.size > 10 * 1024 * 1024)
    throw new Error('invalid image');
  const bitmap = await createImageBitmap(file);
  try {
    const canvas = document.createElement('canvas');
    canvas.width = canvas.height = 192;
    const context = canvas.getContext('2d');
    if (!context || !bitmap.width || !bitmap.height || bitmap.width * bitmap.height > 40_000_000) throw new Error('invalid image');
    const size = Math.min(bitmap.width, bitmap.height);
    context.fillStyle = '#fff';
    context.fillRect(0, 0, 192, 192);
    context.drawImage(bitmap, (bitmap.width - size) / 2, (bitmap.height - size) / 2, size, size, 0, 0, 192, 192);
    for (const quality of [0.8, 0.6, 0.4]) {
      const image = canvas.toDataURL('image/jpeg', quality);
      if (image.startsWith('data:image/jpeg;base64,') && image.length <= PROFILE_AVATAR_MAX_LENGTH) return image;
    }
    throw new Error('image too large');
  } finally {
    bitmap.close();
  }
}

export default function NoahProfileAppearance({
  profile, busy, error, save, beginFileSelection, endFileSelection, close,
}: {
  profile: NoahProfileView;
  busy: boolean;
  error: string;
  save: (input: Record<string, unknown>) => Promise<NoahProfileView | null>;
  beginFileSelection: () => void;
  endFileSelection: () => void;
  close: () => void;
}) {
  const { t } = useNoahLocale();
  const [displayName, setDisplayName] = useState(profile.fields.displayName ?? '');
  const [avatar, setAvatar] = useState<string | null | undefined>();
  const [preparing, setPreparing] = useState(false);
  const [imageError, setImageError] = useState(false);
  const customPhoto = avatar === undefined ? profile.avatar : avatar;
  const preview = customPhoto ?? noahPortfolioPortrait;
  const imageInput = useRef<HTMLInputElement>(null);
  const [links, setLinks] = useState(() => (profile.links ?? []).map((link, id) => ({ ...link, id })));
  const nextLinkId = useRef(links.length);
  const [linksError, setLinksError] = useState(false);

  function editLink(id: number, field: keyof NoahProfileLink, value: string) {
    setLinks(current => current.map(link => link.id === id ? { ...link, [field]: value } : link));
    setLinksError(false);
  }

  function moveLink(index: number, offset: number) {
    setLinks(current => {
      const next = [...current];
      const [link] = next.splice(index, 1);
      next.splice(index + offset, 0, link);
      return next;
    });
  }

  useEffect(() => {
    const input = imageInput.current;
    input?.addEventListener('cancel', endFileSelection);
    return () => input?.removeEventListener('cancel', endFileSelection);
  }, [endFileSelection]);

  async function chooseImage(file: File) {
    setPreparing(true);
    setImageError(false);
    try { setAvatar(await prepareAvatar(file)); }
    catch { setImageError(true); }
    finally { setPreparing(false); }
  }

  async function submit(event: SubmitEvent<HTMLFormElement>) {
    event.preventDefault();
    if (busy || preparing || imageError) return;
    const parsedLinks = parseNoahProfileLinks(links.map(({ label, url }) => ({ label, url })));
    if (!parsedLinks) { setLinksError(true); return; }
    const saved = await save({ action: 'appearance', displayName, links: parsedLinks, ...(avatar === undefined ? {} : { avatar }) });
    if (saved) close();
  }

  return <form className={styles.appearanceForm} id="profile-appearance" onSubmit={event => void submit(event)}>
    <label>{t('表示名')}<input name="displayName" autoComplete="off" maxLength={NOAH_PROFILE_FIELDS.displayName.max}
      value={displayName} onChange={event => setDisplayName(event.target.value)} disabled={busy} /></label>
    {/* oxlint-disable-next-line next/no-img-element -- Owner-only JPEG or the default portfolio portrait. */}
    <img className={styles.avatarPreview} src={preview} alt="" />
    <label>{t('プロフィール画像')}<input type="file" accept="image/jpeg,image/png,image/webp" disabled={busy || preparing}
      ref={imageInput} onClick={beginFileSelection} onChange={event => {
        endFileSelection();
        const file = event.currentTarget.files?.[0];
        event.currentTarget.value = '';
        if (file) void chooseImage(file);
      }} /></label>
    {(customPhoto || imageError) && <button type="button" disabled={busy || preparing} onClick={() => { setAvatar(null); setImageError(false); }}>{t('画像を削除')}</button>}
    {imageError && <p role="alert">{t('10 MB以下のJPEG・PNG・WebPを選んでください。')}</p>}
    <fieldset className={styles.profileLinkEditor} disabled={busy} aria-describedby="profile-links-help">
      <legend>{t('リンク')}</legend>
      <p id="profile-links-help">{t('プロフィールを公開している間は、保存したリンクが公開ページに表示されます。')}</p>
      {links.length > 0 && <ol className={styles.profileLinkFields}>
        {links.map((link, index) => <li key={link.id}>
          <label>{t('リンク名')}<input value={link.label} maxLength={NOAH_PROFILE_LINK_LABEL_LIMIT}
            onChange={event => editLink(link.id, 'label', event.target.value)} required /></label>
          <label>URL<input type="url" dir="ltr" value={link.url} maxLength={NOAH_PROFILE_LINK_URL_LIMIT}
            placeholder="https://" onChange={event => editLink(link.id, 'url', event.target.value)} required /></label>
          <div className={styles.profileLinkActions}>
            <button type="button" aria-label={t('リンクを上へ移動')} disabled={index === 0} onClick={() => moveLink(index, -1)}><ArrowUp size={16} aria-hidden="true" /></button>
            <button type="button" aria-label={t('リンクを下へ移動')} disabled={index === links.length - 1} onClick={() => moveLink(index, 1)}><ArrowDown size={16} aria-hidden="true" /></button>
            <button type="button" aria-label={t('リンクを削除')} onClick={() => {
              setLinks(current => current.filter(item => item.id !== link.id));
              setLinksError(false);
            }}><Trash2 size={16} aria-hidden="true" /></button>
          </div>
        </li>)}
      </ol>}
      {linksError && <p role="alert">{t('リンクの名前とURLを確認してください。')}</p>}
      <button type="button" className={styles.appearanceToggle} disabled={links.length >= NOAH_PROFILE_LINK_LIMIT}
        onClick={() => {
          const id = nextLinkId.current++;
          setLinks(current => [...current, { id, label: '', url: '' }]);
        }}><Plus size={16} aria-hidden="true" />{t('リンクを追加')}</button>
    </fieldset>
    {error && <p role="alert">{t(error)}</p>}
    <div className={styles.actions}>
      <button type="submit" className={styles.primary} disabled={busy || preparing || imageError}>{t('保存')}</button>
      <button type="button" onClick={close} disabled={busy || preparing}>{t('キャンセル')}</button>
    </div>
  </form>;
}
