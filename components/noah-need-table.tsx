'use client';

import { useEffect, useState } from 'react';
import { OWNER_SCOPE_HEADER } from '@/lib/owner-intent';
import styles from '@/app/noah/engineering/table/table.module.css';

type Cell = { key: string; role: string; domain: string; count: number };

type Props = {
  cells: readonly Cell[];
  roles: readonly string[];
  domains: readonly string[];
  roleLabels: Readonly<Record<string, string>>;
  domainLabels: Readonly<Record<string, string>>;
};

type NeedRequest = { missing?: unknown; frame?: { domain?: unknown } | null };

/** 周期表の数は共有のカードから描き、待っている印だけを本人の頼みから読む。文・時刻・印は画面へ出さない。 */
export default function NoahNeedTable({ cells, roles, domains, roleLabels, domainLabels }: Props) {
  const [pending, setPending] = useState<ReadonlySet<string>>(new Set());

  useEffect(() => {
    let active = true;
    void (async () => {
      try {
        const profile = await fetch('/api/noah/profile', { headers: { Accept: 'application/json' }, cache: 'no-store' });
        if (!profile.ok) return;
        const profileData = await profile.json() as { ownerScope?: unknown };
        if (typeof profileData.ownerScope !== 'string' || !profileData.ownerScope) return;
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
  }, [domains, roles]);

  const count = (role: string, domain: string) => cells.find(cell => cell.key === `${role}:${domain}`)?.count ?? 0;
  return <div className={styles.scroller}>
    <table>
      <caption>5つの作る役割と19の分野。印は、本人の頼みが待っている所です。</caption>
      <thead><tr><th scope="col">役割＼分野</th>{domains.map(domain => <th scope="col" key={domain}>{domainLabels[domain] ?? domain}</th>)}</tr></thead>
      <tbody>{roles.map(role => <tr key={role}>
        <th scope="row">{roleLabels[role] ?? role}</th>
        {domains.map(domain => {
          const key = `${role}:${domain}`;
          const waiting = pending.has(key);
          return <td key={key} data-empty={count(role, domain) === 0 ? 'true' : undefined} data-pending={waiting ? 'true' : undefined} title={waiting ? '本人の頼みが待っています' : undefined}>
            {count(role, domain)}{waiting && <span className={styles.pending} aria-label="本人の頼みが待っています">待ち</span>}
          </td>;
        })}
      </tr>)}</tbody>
    </table>
  </div>;
}
