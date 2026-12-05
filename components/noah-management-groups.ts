import { BarChart3, Cable } from 'lucide-react';
import type { NoahOwnerManagementView } from '../lib/noah-management-routes.ts';

export const noahProfileCloudItems = [
  ['usage', '利用状況とクラウド明細'],
  ['settings', 'クラウドの設定'],
  ['esim', 'eSIM専用クラウド（準備中）'],
  ['status', '専用クラウドの接続状況を確認'],
] as const;

export type NoahProfileCloudView = typeof noahProfileCloudItems[number][0];

export const noahManagementGroups = [
  {
    id: 'cloud', label: '利用状況・クラウド', Icon: BarChart3,
    items: [
      ...noahProfileCloudItems,
      ['profile', 'プロフィール'],
    ],
  },
  {
    id: 'connections', label: '端末・接続', Icon: Cable,
    items: [
      ['devices', '端末・実行先'],
      ['network', '接続の管理'],
      ['pair', '端末の追加・解除'],
      ['mac', 'Mac Runnerの接続承認'],
      ['registration', '外部サービスの登録確認'],
      ['profile-data', '登録情報と任せる範囲'],
    ],
  },
] as const;

export type NoahManagementGroup = typeof noahManagementGroups[number];
export type NoahManagementView = NoahManagementGroup['items'][number][0] | NoahOwnerManagementView;
