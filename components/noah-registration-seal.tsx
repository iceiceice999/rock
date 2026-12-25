'use client';
// 登録の画面で、投函口の箱（封をした本人確認の書類）を「この売り場に出す」と本人が選ぶ所（R-noah-registration-agent-01・02、W-noah-registration-agent-1・3）。
// 任せ方の「身分証」の段が「知らせる」「任せる」なら、預けた物を選んだ形で出す（押す回数 0）。「たずねる」（読めない・閉じている時も）なら「出さない」から始まり、本人が選ぶ。
// どちらも、その登録の 1 回だけ、封をしたまま渡る。番号は、この画面には出ない。段の最後の判定はサーバーがする（lib/noah-registration-profile.ts）。
import { useEffect, useState } from 'react';
import { sealBasisFresh, type NoahSealKind } from '@/lib/noah-identity-seal';
import { hasSealSignKey, NOAH_SEAL_KEY_LOST } from '@/lib/noah-identity-sign';
import type { RegistrationProvider } from '@/lib/noah-registration-contract';
import { useNoahLocale } from './noah-locale';
import styles from './noah-registration.module.css';

/** signable: 署名の鍵が、このブラウザにあるか。無い封は、Worker が開けないので、出さない。 */
type Seal = { id: string; kind: string; country: string; expiresOn: string; createdAt: number; signable: boolean };
/** 選んだ封と、それが効く相手（登録先・版・本人）。 */
export type SealChoice = { to: string; id: string };
const KINDS: Record<NoahSealKind, string> = { passport: 'パスポート', drivers_license: '運転免許証' };
/** この登録先に、封を渡せるか（サーバーの sealDeliverable と同じ条件。最後に決めるのはサーバー）。 */
export const registrationTakesSeal = (provider: RegistrationProvider | undefined, now: number) =>
  provider?.execution === 'browser' && provider.fields.some(field => field.seal === 'number') && sealBasisFresh(provider.identityBasis, now);

async function read<T>(url: string, signal: AbortSignal): Promise<T | null> {
  try { const response = await fetch(url, { cache: 'no-store', credentials: 'same-origin', signal }); return response.ok ? await response.json() as T : null; } catch { return null; }
}

export default function NoahRegistrationSeal({ provider, allowed, value, onChange, target, onAuto, disabled }: {
  provider: RegistrationProvider; allowed: boolean; value: string; onChange: (sealId: string) => void; target: string; onAuto: (choice: SealChoice) => void; disabled: boolean;
}) {
  const { t } = useNoahLocale();
  const [seals, setSeals] = useState<Seal[]>([]), [auto, setAuto] = useState('');
  const [now] = useState(() => Date.now());
  const fields = provider.fields.filter(field => field.seal === 'number');
  const offer = allowed && registrationTakesSeal(provider, now);
  useEffect(() => {
    if (!offer) return;
    const controller = new AbortController();
    void Promise.all([
      read<{ available?: boolean; seals?: Omit<Seal, 'signable'>[] }>('/api/noah/profile/seal', controller.signal),
      read<{ open?: boolean; categories?: { category: string; level: string }[] }>('/api/noah/trust', controller.signal),
    ]).then(async ([box, trust]) => {
      const found = await Promise.all((box?.available ? box.seals ?? [] : []).map(async seal => ({ ...seal, signable: await hasSealSignKey(seal.id) })));
      if (controller.signal.aborted) return;
      const level = trust?.open ? trust.categories?.find(item => item.category === 'identity')?.level : undefined;
      setSeals(found);
      if (level !== 'tell' && level !== 'trust') return;
      // 2 つ預けている時は、新しい方（仮の決め。Agent の手と同じ）。本人は、いつでも選び直せる。
      const day = new Date(now).toISOString().slice(0, 10), newest = found.filter(seal => seal.signable && seal.expiresOn >= day).sort((a, b) => b.createdAt - a.createdAt)[0];
      if (newest) { setAuto(newest.id); onAuto({ to: target, id: newest.id }); }
    });
    return () => controller.abort();
    // 読むのは、登録先・版・本人の組が変わった時だけ（onAuto は毎回作り直されてもよい）。
    // oxlint-disable-next-line react-hooks/exhaustive-deps
  }, [offer, target]);
  if (!fields.length) return null;
  const today = new Date(now).toISOString().slice(0, 10);
  const live = offer ? seals.filter(seal => seal.expiresOn >= today) : [], usable = live.filter(seal => seal.signable);
  const names = fields.map(field => t(field.label)).join('・');
  return <div className={styles.fieldRow} data-registration-seal>
    {usable.length > 0 && <label><span>{t('この売り場に出す書類')}</span>
      <select value={value} disabled={disabled} onChange={event => onChange(event.target.value)}>
        <option value="">{t('出さない')}</option>
        {usable.map(seal => <option key={seal.id} value={seal.id}>{t('{kind} {country}（期限 {date}）を出す', { kind: t(KINDS[seal.kind as NoahSealKind] ?? seal.kind), country: seal.country, date: seal.expiresOn })}</option>)}
      </select>
    </label>}
    {live.length > 0 && !usable.length && <p className={styles.hint}>{t(NOAH_SEAL_KEY_LOST)}</p>}
    {value && value === auto && <p className={styles.hint}>{t('任せ方の設定に従って、預けた書類を選んであります。出さない時は「出さない」を選んでください。')}</p>}
    <p className={styles.hint}>{t(value
      ? '登録を押すと、この 1 回だけ、封をした箱から次の項目が入ります: {fields}。渡した記録は「登録情報」で見られます。'
      : '次の項目は、登録先の画面で、あなたが直接入れます: {fields}', { fields: names })}</p>
  </div>;
}
