/**
 * Eye で公開した変更が、全員に反映される状態か（W-noah-eye-11）。残っている物（設定・表）を、運営者にだけ伝える。
 * 運営者でなければ null を返し、D1 を読まない。設定の値・表の名前・SQL は、文に出さない。
 */
export type EyeReadiness = { setting: boolean; tables: 'ready' | 'missing' | 'unknown' };

export async function eyeReadiness(deps: { operator: () => Promise<boolean>; setting: string | undefined; tables: () => Promise<number> }): Promise<EyeReadiness | null> {
  if (!(await deps.operator().catch(() => false))) return null;
  let tables: EyeReadiness['tables'] = 'unknown';
  try { tables = (await deps.tables()) >= 2 ? 'ready' : 'missing'; } catch { /* 読めない時は「確かめられない」と出す。 */ }
  return { setting: deps.setting === 'on', tables };
}

/** 運営者に出す文。全部そろっている時と、運営者でない時は null（何も出さない）。 */
export function eyeReadinessNote(state: EyeReadiness | null): { title: string; left: string[] } | null {
  if (!state || (state.setting && state.tables === 'ready')) return null;
  const left: string[] = [];
  if (!state.setting) left.push('設定: 公開の設定（NOAH_EYE_PUBLISH）が閉じています。');
  if (state.tables === 'missing') left.push('表: 変更を残す表が、まだデータベースにありません。');
  if (state.tables === 'unknown') left.push('表: 今は確かめられませんでした。時間をおいて開き直してください。');
  return { title: state.setting && state.tables === 'unknown' ? '全員に反映されるかを、確かめられませんでした' : 'まだ全員には反映されません', left };
}
