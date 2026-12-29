'use client';

import { useEffect, useState } from 'react';
import { OWNER_SCOPE_HEADER } from '@/lib/owner-intent';
import { useNoahLocale } from './noah-locale';
import styles from './noah-engineering.module.css';

type Props = {
  counts: Readonly<Record<string, number>>;
  roles: readonly string[];
  domains: readonly string[];
  roleLabels: Readonly<Record<string, string>>;
  domainLabels: Readonly<Record<string, string>>;
};

type NeedRequest = { missing?: unknown; frame?: { domain?: unknown } | null };

/** 周期表の数は共有のカードから描き、待っている印だけを本人の頼みから読む。文・時刻・印は画面へ出さない。 */
export default function NoahNeedTable({ counts, roles, domains, roleLabels, domainLabels }: Props) {
  const { t } = useNoahLocale();
  const [open, setOpen] = useState(false);
  const [domain, setDomain] = useState(domains[0]);
  const [pending, setPending] = useState<ReadonlySet<string>>(new Set());

  useEffect(() => {
    if (!open) return;
    let active = true;
    void (async () => {
      try {
        const profile = await fetch('/api/noah/profile', { headers: { Accept: 'application/json' }, cache: 'no-store' });
        if (!profile.ok) return;
        const profileData = await profile.json() as { ownerScope?: unknown };
        if (!active || typeof profileData.ownerScope !== 'string' || !profileData.ownerScope) return;
        const response = await fetch('/api/eve/need-requests', { headers: { [OWNER_SCOPE_HEADER]: profileData.ownerScope }, cache: 'no-store' });
        if (!response.ok) return;
        const data = await response.json() as { requests?: unknown };
        if (!Array.isArray(data.requests)) return;
        const validRoles = new Set(roles);
        const validDomains = new Set(domains);
        const keys = new Set<string>();
        for (const value of data.requests) {
          if (!value || typeof value !== 'object' || Array.isArray(value)) continue;
          const request = value as NeedRequest;
          if (!Array.isArray(request.missing)) continue;
          const domain = typeof request.frame?.domain === 'string' && validDomains.has(request.frame.domain) ? request.frame.domain : 'any';
          for (const role of request.missing) if (typeof role === 'string' && validRoles.has(role)) keys.add(`${role}:${domain}`);
        }
        if (active) setPending(keys);
      } catch {
        // サインインしていない・保存先が無い時は、共有の表だけを出す。
      }
    })();
    return () => { active = false; };
  }, [open, domains, roles]);

  return <details id="eve-tools" className={styles.tools} onToggle={event => {
    setOpen(event.currentTarget.open);
    if (!event.currentTarget.open) setPending(new Set());
  }}>
    <summary>{t('分野ごとの道具の数')}</summary>
    <label className={styles.select}>
      {t('分野')}
      <select value={domain} onChange={event => setDomain(event.currentTarget.value)}>
        {domains.map(key => <option key={key} value={key}>
          {t(domainLabels[key] ?? key)}{roles.some(role => pending.has(`${role}:${key}`)) && ` · ${t('待ち')}`}
        </option>)}
      </select>
    </label>
    <dl>{roles.map(role => {
      const key = `${role}:${domain}`;
      return <div key={role}>
        <dt>{t(roleLabels[role] ?? role)}</dt>
        <dd>{counts[key] ?? 0}{pending.has(key) && <span> · {t('待ち')}</span>}</dd>
      </div>;
    })}</dl>
  </details>;
}
