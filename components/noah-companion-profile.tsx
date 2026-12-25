'use client';

import { useState } from 'react';
import Link from 'next/link';
import { ArrowLeft, ArrowRight } from 'lucide-react';
import { noahCharacter } from '@/lib/noah-companion';
import { companionNameReuseEnabled, NOAH_COMPANION_CONTACT_FIELDS, NOAH_PROFILE_FIELDS, PROFILE_CONSENT_TEXT, PROFILE_CONSENT_VERSION, type NoahProfileView } from '@/lib/noah-profile-contract';
import { NOAH_COMPANION_SLOT } from '@/lib/noah-worn-character';
import NoahCharacterCloset from './noah-character-closet';
import NoahCompanionPortrait from './noah-companion-portrait';
import { useNoahLocale } from './noah-locale';
import styles from './noah-profile.module.css';

type Props = {
  profile: NoahProfileView;
  companion: NonNullable<NoahProfileView['companion']>;
  busy: boolean;
  error: string;
  save: (body: Record<string, unknown>) => Promise<NoahProfileView | null>;
};

export default function NoahCompanionProfile({ profile, companion, busy, error, save }: Props) {
  const { t } = useNoahLocale();
  const character = noahCharacter(companion.characterId);
  const name = t(character.name);
  const [empty, setEmpty] = useState(false);
  const [justSaved, setJustSaved] = useState(false);
  const savedName = profile.fields.displayName;
  const mayReuse = companionNameReuseEnabled(profile);
  const missing = NOAH_COMPANION_CONTACT_FIELDS.filter(field => !profile.fields[field]);
  const finished = justSaved || Boolean(savedName && missing.length === 0);

  return <main className={styles.page}>
    <Link className={styles.back} href="/noah"><ArrowLeft size={17}/>{t('ホームへ戻る')}</Link>
    <section className={styles.companionPanel}>
      <header className={styles.companionGreeting}>
        <NoahCompanionPortrait characterId={companion.characterId} slot={NOAH_COMPANION_SLOT} size={80} mood={busy ? 'working' : justSaved ? 'celebrate' : savedName ? 'ready' : 'idle'}/>
        <div><p>{name}</p><h1>{savedName ? t(justSaved ? 'よろしく、{displayName}さん。' : '{displayName}さん、おかえり。', { displayName: savedName }) : t(character.firstQuestion)}</h1></div>
      </header>
      {finished ? <>
        <p><output>{t(justSaved ? '登録情報を保存しました。' : mayReuse ? character.saved : '登録情報の再利用は停止中')}</output></p>
        {mayReuse && missing.length < NOAH_COMPANION_CONTACT_FIELDS.length && <p>{t('パソコンのChromeで相棒をつなぐと、ほかのサイトの登録欄にも入力できるよ。')}</p>}
        <Link className={styles.primary} href="/noah">{t('{name}とホームへ',{ name })}<ArrowRight size={17}/></Link>
      </> : <>
        {!savedName && <p>{t('ニックネームでもいいよ。次に登録先で表示名を聞かれたとき、入力を手伝えるよ。')}</p>}
        <form autoComplete="on" onInput={() => setEmpty(false)} onSubmit={async event => {
          event.preventDefault();
          if (busy || !profile.available) return;
          // Safari and other browsers can fill the native fields without React input events.
          const input = new FormData(event.currentTarget);
          const read = (field: string) => {
            const value = input.get(field);
            return typeof value === 'string' ? value.trim() : '';
          };
          const displayName = read('displayName');
          const contacts = Object.fromEntries(missing.flatMap(field => {
            const value = read(field);
            return value ? [[field, value]] : [];
          }));
          const hasContact = Object.keys(contacts).length > 0;
          if (!displayName && !hasContact) {
            setEmpty(true);
            return;
          }
          const updated = await save(hasContact
            ? { action: 'fields', fields: { ...profile.fields, ...contacts, ...(displayName ? { displayName } : {}) },
                consentVersion: PROFILE_CONSENT_VERSION, reuse: mayReuse }
            : { action: 'displayName', value: displayName, consentVersion: PROFILE_CONSENT_VERSION });
          if (updated) setJustSaved(true);
        }}>
          {!savedName && <div className={styles.inputs}><label htmlFor="noah-companion-display-name">{t('表示名')}
            <input id="noah-companion-display-name" name="displayName" autoComplete={NOAH_PROFILE_FIELDS.displayName.autocomplete}
              maxLength={NOAH_PROFILE_FIELDS.displayName.max} disabled={busy || !profile.available}/>
          </label></div>}
          {missing.length > 0 && <fieldset className={styles.companionContact} disabled={busy || !profile.available}>
            <legend>{t('登録情報も覚えてもらう（任意）')}</legend>
            <p>{t('氏名などを保存しておくと、次のAgent登録で必要な項目だけ使えて、入力が減るよ。')}</p>
            <p id="noah-companion-autofill-hint" className={styles.autofillHint}>{t('入力欄をタップして、Safariの「連絡先を自動入力」から自分の連絡先を選べます。')}</p>
            <div className={styles.inputs}>{missing.map(field => {
              const definition = NOAH_PROFILE_FIELDS[field];
              const attributes = {
                id: `noah-companion-${field}`, name: field,
                autoComplete: definition.autocomplete, maxLength: definition.max,
                'aria-describedby': 'noah-companion-autofill-hint',
              };
              return <label key={field} className={field === 'address' ? styles.companionAddress : undefined}>
                {t(definition.label)}
                {field === 'address' ? <textarea {...attributes} rows={2}/> :
                  <input {...attributes} type={field === 'phone' ? 'tel' : field === 'email' ? 'email' : 'text'}/>}
              </label>;
            })}</div>
          </fieldset>}
          <p data-eye-lock="consent" className={styles.consent}>{t(mayReuse ? PROFILE_CONSENT_TEXT : '入力した情報を暗号化して保存します。再利用は停止したままです。')}</p>
          {!profile.available && <output>{t('保存機能は準備中です。')}</output>}
          {error && <p className={styles.error} role="alert">{t(error)}</p>}
          {empty && <p className={styles.error} role="alert">{t('呼び名か、保存したい登録情報を入力してね。')}</p>}
          <div className={styles.companionActions}>
            <button className={styles.primary} type="submit" disabled={busy || !profile.available}>{t(busy ? '保存中…' : '同意して保存')}</button>
            <Link className={styles.back} href="/noah">{t('今はスキップ')}</Link>
          </div>
        </form>
      </>}
    </section>
    {/* キャラクターのたまごと毎日のパズル（作業票 281）。設定が閉じている時は、何も描かない。 */}
    <NoahCharacterCloset/>
  </main>;
}
