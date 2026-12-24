/**
 * Eye の段 2 の通信（作業票 304）。Eye の本体（kit.ts）だけが使う。普通の訪問者は、この file を読み込まない。
 * 鍵は、Eye 自身の書き込みと「自分の立場を聞く」時だけ、見出し X-Noah-Eye-Key で送る（住所には入れない）。
 */
import { OWNER_SCOPE_HEADER } from '../owner-intent.ts';
import { EYE_KEY_HEADER } from './flag.ts';
import { eyePublishedFrom, type EyeKeyView, type EyePublishedOp, type EyeRowView, type EyeStatus } from './publish.ts';

export const EYE_API = '/api/noah/eye';
export type EyeWho = EyeStatus & { rows?: EyeRowView[]; keys?: EyeKeyView[] };
export type EyeWriteResult = { ok: boolean; status: number; data: Record<string, unknown> };

export function eyeRemote(key: string) {
  let scope = '';
  const headers = (write: boolean): Record<string, string> => ({
    ...(write ? { 'Content-Type': 'application/json' } : {}),
    ...(key ? { [EYE_KEY_HEADER]: key } : {}),
    ...(write && scope ? { [OWNER_SCOPE_HEADER]: scope } : {}),
  });
  return {
    /** 自分の立場（運営者・鍵・どちらでもない）。読めない時は none。 */
    async who(): Promise<EyeWho> {
      try {
        const response = await fetch(EYE_API + '?who=1', { cache: 'no-store', credentials: 'same-origin', redirect: 'error', headers: headers(false) });
        if (!response.ok) return { open: false, role: 'none' };
        const data = await response.json() as EyeWho;
        scope = data.role === 'owner' && typeof data.ownerScope === 'string' ? data.ownerScope : '';
        return data;
      } catch { return { open: false, role: 'none' }; }
    },
    /** この頁に公開中の操作（Eye の中では、いつも新しく読む）。 */
    async published(path: string): Promise<EyePublishedOp[]> {
      try {
        const response = await fetch(EYE_API + '?path=' + encodeURIComponent(path), { cache: 'no-store', credentials: 'same-origin', redirect: 'error' });
        return response.ok ? eyePublishedFrom(await response.json()) : [];
      } catch { return []; }
    },
    async write(body: Record<string, unknown>): Promise<EyeWriteResult> {
      try {
        const response = await fetch(EYE_API, { method: 'POST', cache: 'no-store', credentials: 'same-origin', redirect: 'error', headers: headers(true), body: JSON.stringify(body) });
        let data: Record<string, unknown> = {};
        try { data = await response.json() as Record<string, unknown>; } catch { data = {}; }
        return { ok: response.ok, status: response.status, data };
      } catch { return { ok: false, status: 0, data: {} }; }
    },
  };
}
export type EyeRemote = ReturnType<typeof eyeRemote>;
