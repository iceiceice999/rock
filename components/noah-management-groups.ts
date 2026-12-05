import { BarChart3, Bot, Cable, Handshake } from 'lucide-react';

export const noahManagementGroups = [
  {
    id: 'store', label: 'Agent管理', Icon: Bot,
    items: [
      ['agents', '自分のAgent'],
      ['engineering', 'Agentエンジニアリング'],
      ['activity', '実行中のAgent'],
      ['saved', '保存したもの'],
      ['publish', 'ストアに載せる'],
      ['outbox', '送信履歴'],
      ['sales', '初回の売上'],
      ['purchases', '購入履歴'],
    ],
  },
  {
    id: 'cloud', label: '利用状況・クラウド', Icon: BarChart3,
    items: [
      ['usage', '利用状況とクラウド明細'],
      ['settings', 'クラウドの設定'],
      ['esim', 'eSIM専用クラウド（準備中）'],
      ['status', '専用クラウドの接続状況を確認'],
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
  {
    // 仕事を取ってくるAgentが取った仕事に、人と端末で参加する（指示書 160 の 4.10。docs/services/noah-work-share.md）。
    id: 'share', label: '仕事・配給', Icon: Handshake,
    items: [
      ['join', '仕事に参加する'],
      ['phone', 'スマホで参加する'],
      ['ledger', '仕事と配給の記録'],
    ],
  },
] as const;

export type NoahManagementGroup = typeof noahManagementGroups[number];
export type NoahManagementView = NoahManagementGroup['items'][number][0] | 'revenue';
