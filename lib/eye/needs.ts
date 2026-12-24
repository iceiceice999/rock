import {
  noahNeedEvents,
  noahNeedEventSensitive,
} from '../noah-need-sources.ts';
import type { NoahNeedStoreState } from '../noah-need-store.ts';
import { roles } from '../eve-revenue-roles.ts';

export function suggestedRoles(state: NoahNeedStoreState, now: number) {
  const events = noahNeedEvents(state.events, state.consent, now).filter(
    (e) =>
      ['pain-entrance', 'eve-talk', 'wish', 'reminder', 'noah-search'].includes(
        e.source,
      ) &&
      !noahNeedEventSensitive(e) &&
      !e.outcome,
  );
  return roles
    .filter(([, pattern]) => events.some((e) => pattern.test(e.text)))
    .map(([id, , label]) => ({ id, label }));
}
