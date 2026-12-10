import type { noahCloudManagementItems, NoahManagementGroup, NoahManagementView } from '../components/noah-management-groups.ts';

import type { NoahPageParams } from './noah-page-routes.ts';

export const noahOwnerManagementItems = [
  ['agents', '自分のAgent'],
  ['saved', '保存したもの'],
  ['publish', 'ストアに載せる'],
  ['outbox', '送信履歴'],
  ['sales', '初回の売上'],
  ['purchases', '購入履歴'],
] as const;

export type NoahOwnerManagementView = typeof noahOwnerManagementItems[number][0] | 'profile' | 'revenue' | 'money';

function legacyManagementQuery(params: NoahPageParams, view?: NoahManagementView) {
  const query = new URLSearchParams(view && { view });
  for (const [key, value] of Object.entries(params)) {
    if (key === 'view' || value === undefined) continue;
    for (const item of Array.isArray(value) ? value : [value]) query.append(key, item);
  }
  return query.size ? '?' + query : '';
}

function cloudActivityHref(params: NoahPageParams) {
  return noahManagementHref('cloud') + legacyManagementQuery(params, 'usage') + '#active-work';
}

export function legacyConnectionsHref(params: NoahPageParams) {
  const query = new URLSearchParams();
  for (const [key, value] of Object.entries(params)) {
    if (value === undefined) continue;
    for (const item of Array.isArray(value) ? value : [value]) query.append(key, item);
  }
  return noahManagementHref('connections') + (query.size ? '?' + query : '');
}

export function legacyWorkManagementHref(params: NoahPageParams) {
  return params.view === 'saved' || params.view === 'revenue'
    ? noahOwnerManagementHref(params.view, params)
    : cloudActivityHref(params);
}

export function legacyStoreManagementHref(params: NoahPageParams) {
  if (params.view === 'activity') return cloudActivityHref(params);
  if (params.view === 'engineering') return '/noah/engineering' + legacyManagementQuery(params);
  return noahOwnerManagementHref(noahOwnerManagementView(params.view) ?? 'profile', params);
}

export function noahOwnerManagementView(view: NoahPageParams[string]): NoahOwnerManagementView | undefined {
  if (view === 'profile' || view === 'revenue' || view === 'money') return view;
  return noahOwnerManagementItems.find(([key]) => key === view)?.[0];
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
  const path = group === 'connections' ? '/noah/preferences' : `/noah/manage/${group}`;
  return path + (query.size ? '?' + query : '');
}

export function noahOwnerManagementHref(view: NoahOwnerManagementView, params: NoahPageParams = {}) {
  return noahManagementHref('cloud') + legacyManagementQuery(params, view);
}

export function legacyProfileCloudHref(view: typeof noahCloudManagementItems[number][0], params: NoahPageParams) {
  const { cloud: _cloud, ...search } = params;
  const anchor = view === 'usage' ? '#noah-allowances' : '#noah-management-title';
  return noahManagementHref('cloud') + legacyManagementQuery(search, view) + anchor;
}

export function noahUsageHref(params: NoahPageParams = {}) {
  return noahManagementHref('cloud') + legacyManagementQuery(params, 'usage') + '#noah-allowances';
}

export const NOAH_USAGE_HREF = noahUsageHref();
export const NOAH_OWNER_PROFILE_HREF = noahManagementHref('cloud', 'profile');
export const NOAH_CLOUD_ACTIVITY_HREF = cloudActivityHref({});
export const NOAH_PROFILE_DATA_HREF = noahManagementHref('connections', 'profile-data');
