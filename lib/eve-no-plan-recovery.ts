/** The ordinary create form is the safe fallback when a no-plan reply cannot be recovered. */
export const EVE_NO_PLAN_RECOVERY_FALLBACK_HREF = '/noah/engineering?step=create&lang=ja#engineering-work';
export const EVE_NO_PLAN_RECOVERY_MAX_CHARS = 3000;

type RecoveryMessage = { role?: unknown; content?: unknown };

function limitGoal(value: string): string {
  if (value.length <= EVE_NO_PLAN_RECOVERY_MAX_CHARS) return value;
  const body = value.slice(0, EVE_NO_PLAN_RECOVERY_MAX_CHARS - 1).replace(/[\uD800-\uDBFF]$/u, '');
  return body + '…';
}

/**
 * Pick the latest user-entered goal before a no-plan assistant message.
 * Assistant prose is deliberately ignored so a failed completion cannot become
 * an invented requirement in the editable recovery draft.
 */
export function eveNoPlanGoal(messages: readonly RecoveryMessage[], assistantIndex: number): string {
  const before = messages.slice(0, Math.max(0, assistantIndex));
  const user = before.findLast(message => message?.role === 'user' && typeof message.content === 'string');
  return limitGoal(typeof user?.content === 'string' ? user.content.trim() : '');
}
