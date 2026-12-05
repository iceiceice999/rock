import type { NoahManagementGroup, NoahManagementView } from '../components/noah-management-groups.ts';

import type { NoahPageParams } from './noah-page-routes.ts';

function legacyManagementQuery(params: NoahPageParams, view?: 'saved' | 'revenue') {
  const query = new URLSearchParams(view && { view });
  for (const [key, value] of Object.entries(params)) {
    if (key === 'view' || value === undefined) continue;
    for (const item of Array.isArray(value) ? value : [value]) query.append(key, item);
  }
  return query.size ? '?' + query : '';
}

function cloudActivityHref(params: NoahPageParams) {
  return noahManagementHref('cloud') + legacyManagementQuery(params) + '#active-work';
}

export function legacyWorkManagementHref(params: NoahPageParams) {
  return params.view === 'saved' || params.view === 'revenue'
    ? noahManagementHref('store') + legacyManagementQuery(params, params.view)
    : cloudActivityHref(params);
}

export function legacyStoreManagementHref(params: NoahPageParams) {
  if (params.view === 'agents') return '/aries#profile-agents-title';
  if (params.view === 'activity') return cloudActivityHref(params);
  if (params.view === 'engineering') return '/noah/engineering' + legacyManagementQuery(params);
  return null;
}

export function noahManagementHref(
  group: NoahManagementGroup['id'],
  view?: NoahManagementView,
  params: Record<string, string | null | undefined> = {},
) {
  const query = new URLSearchParams();
  for (const [key, value] of Object.entries(params)) {
    if (value) query.set(key, value);
  }
  if (view) query.set('view', view);
  return `/noah/manage/${group}${query.size ? '?' + query : ''}`;
}

export const NOAH_CLOUD_ACTIVITY_HREF = cloudActivityHref({});
export const NOAH_PROFILE_DATA_HREF = noahManagementHref('connections', 'profile-data');
