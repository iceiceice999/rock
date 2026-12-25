'use client';
// 登録の画面で、投函口の箱（封をした身分証の番号）を「この売り場に出す」と本人が選ぶ所（R-noah-registration-agent-01・02、W-noah-registration-agent-1・3）。
// 最初は「出さない」。選んで登録を押した時だけ、その登録の 1 回に、封をしたまま渡る。番号は、この画面には出ない。
import { useEffect, useRef, useState } from 'react';
import { sealBasisFresh, type NoahSealKind } from '@/lib/noah-identity-seal';
import type { RegistrationProvider } from '@/lib/noah-registration-contract';
import { signableSeals } from '@/lib/noah-identity-signer';
import { useNoahLocale } from './noah-locale';
import styles from './noah-registration.module.css';

type Seal = { id: string; kind: string; country: string; expiresOn: string };
const KINDS: Record<NoahSealKind, string> = { passport: 'パスポート', drivers_license: '運転免許証' };
/** この登録先に、封を渡せるか（サーバーの sealDeliverable と同じ条件。最後に決めるのはサーバー）。 */
export const registrationTakesSeal = (provider: RegistrationProvider | undefined, now: number) =>
  provider?.execution === 'browser' && provider.fields.some(field => field.seal) && sealBasisFresh(provider.identityBasis, now);

export default function NoahRegistrationSeal({ provider, ownerScope, allowed, value, onChange, disabled }: {
  provider: RegistrationProvider; ownerScope: string; allowed: boolean; value: string; onChange: (sealId: string) => void; disabled: boolean;
}) {
  const { t } = useNoahLocale();
  const [seals, setSeals] = useState<Seal[]>([]);
  const [elsewhere, setElsewhere] = useState(false);
  const [preset, setPreset] = useState(false);
  const choose = useRef(onChange);
  useEffect(() => { choose.current = onChange; });
  const [now] = useState(() => Date.now());
  const fields = provider.fields.filter(field => field.seal);
  const offer = allowed && registrationTakesSeal(provider, now);
  useEffect(() => {
    if (!offer) return;
    const controller = new AbortController();
    void fetch('/api/noah/profile/seal', { cache: 'no-store', credentials: 'same-origin', signal: controller.signal })
      .then(async response => response.ok ? await response.json() as { available?: boolean; seals?: Seal[]; stage?: string } : null)
      .then(async body => {
        const all = body?.available ? body.seals ?? [] : [];
        // 出せるのは、番号を預けた端末（本人の鍵がある端末）だけ。
        const here = await signableSeals(ownerScope, all.map(seal => seal.id));
        if (!controller.signal.aborted) {
          const mine = all.filter(seal => here.includes(seal.id));
          setSeals(mine); setElsewhere(all.length > mine.length);
          // 任せ方が「任せる」「知らせる」の人は、選ぶ手間をかけない（登録のボタンを押すまでは、何も出ない）。
          const first = mine.find(seal => seal.expiresOn >= new Date().toISOString().slice(0, 10));
          if (first && (body?.stage === 'trust' || body?.stage === 'tell')) { setPreset(true); choose.current(first.id); }
        }
      })
      .catch(() => { if (!controller.signal.aborted) setSeals([]); });
    return () => controller.abort();
  }, [offer, provider.id, ownerScope]);
  if (!fields.length) return null;
  const today = new Date(now).toISOString().slice(0, 10);
  const usable = offer ? seals.filter(seal => seal.expiresOn >= today) : [];
  const names = fields.map(field => t(field.label)).join('・');
  return <div className={styles.fieldRow} data-registration-seal>
    {usable.length > 0 && <label><span>{t('この売り場に出す番号')}</span>
      <select value={value} disabled={disabled} onChange={event => onChange(event.target.value)}>
        <option value="">{t('出さない')}</option>
        {usable.map(seal => <option key={seal.id} value={seal.id}>{t('{kind} {country}（期限 {date}）を出す', { kind: t(KINDS[seal.kind as NoahSealKind] ?? seal.kind), country: seal.country, date: seal.expiresOn })}</option>)}
      </select>
    </label>}
    {preset && value && <p className={styles.hint}>{t('任せ方の設定に従って、預けた書類を選んであります。出さない時は「出さない」を選んでください。')}</p>}
    {offer && !usable.length && elsewhere && <p className={styles.hint}>{t('番号を預けた端末でだけ、出せます。この端末から出す時は、番号を預け直してください。')}</p>}
    <p className={styles.hint}>{t(value
      ? '登録を押すと、この 1 回だけ、封をした箱から次の項目が入ります: {fields}。渡した記録は「登録情報」で見られます。'
      : '次の項目は、登録先の画面で、あなたが直接入れます: {fields}', { fields: names })}</p>
  </div>;
}
