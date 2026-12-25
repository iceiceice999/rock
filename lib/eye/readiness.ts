/**
 * Eye で公開した変更が、全員に反映される状態か（W-noah-eye-11）。残っている物（設定・表）を、運営者にだけ伝える。
 * 運営者でなければ null を返し、D1 を読まない。設定の値・表の名前・SQL は、文に出さない。
 */
export type EyeReadiness = { setting: boolean; tables: 'ready' | 'missing' | 'icons-missing' | 'unknown' };
/** 要る表。はじめの 2 つ（0093）が無いと何も公開できない。noah_eye_icons（0105）が無い時は、アイコンだけが公開できない。 */
export const EYE_TABLES = ['noah_eye_keys', 'noah_eye_ops', 'noah_eye_icons'] as const;

/** tables は、EYE_TABLES のうち、今ある表の名前を返す。 */
export async function eyeReadiness(deps: { operator: () => Promise<boolean>; setting: string | undefined; tables: () => Promise<readonly string[]> }): Promise<EyeReadiness | null> {
  if (!(await deps.operator().catch(() => false))) return null;
  let tables: EyeReadiness['tables'] = 'unknown';
  try {
    const found = await deps.tables(), left = EYE_TABLES.filter(name => !found.includes(name));
    tables = !left.length ? 'ready' : left.every(name => name === 'noah_eye_icons') ? 'icons-missing' : 'missing';
  } catch { /* 読めない時は「確かめられない」と出す。 */ }
  return { setting: deps.setting === 'on', tables };
}

/** 運営者に出す文。全部そろっている時と、運営者でない時は null（何も出さない）。 */
export function eyeReadinessNote(state: EyeReadiness | null): { title: string; left: string[] } | null {
  if (!state || (state.setting && state.tables === 'ready')) return null;
  const left: string[] = [];
  if (!state.setting) left.push('設定: 公開の設定（NOAH_EYE_PUBLISH）が閉じています。');
  if (state.tables === 'missing') left.push('表: 変更を残す表が、まだデータベースにありません。');
  if (state.tables === 'icons-missing') left.push('表: アイコンの変更を残す表が、まだデータベースにありません。アイコンのほかの変更には要りません。');
  if (state.tables === 'unknown') left.push('表: 今は確かめられませんでした。時間をおいて開き直してください。');
  const title = state.setting && state.tables === 'unknown' ? '全員に反映されるかを、確かめられませんでした'
    : state.setting && state.tables === 'icons-missing' ? 'アイコンの変更は、まだ全員には反映されません' : 'まだ全員には反映されません';
  return { title, left };
}
