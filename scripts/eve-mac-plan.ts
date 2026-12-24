import type { EveChatPlan } from '../lib/eve-chat';

// A single design, shared by the on-screen editor and both handoff formats.
export const sections = {
  name: ['Agentの名前', 100],
  summary: ['目的と起動条件', 500],
  input: ['受け取る情報', 300],
  role: ['処理の手順', 180],
  outcome: ['成果物と届け先', 180],
  acceptance: ['合格条件', 300],
} as const;
export type Field = keyof typeof sections;
export const fields = Object.keys(sections) as Field[];
export type Design = Record<Field, string>;

export function validDesign(data: unknown): data is Design {
  if (
    !data ||
    typeof data !== 'object' ||
    Array.isArray(data) ||
    Object.keys(data).length !== fields.length
  )
    return false;
  const d = data as Design;
  return fields.every(
    (k) =>
      Object.hasOwn(d, k) &&
      typeof d[k] === 'string' &&
      !!d[k].trim() &&
      d[k].length <= sections[k][1] &&
      !d[k].includes('\0'),
  );
}

export function exportDesign(d: Design) {
  if (!validDesign(d)) throw Error('invalid design');
  const { role, ...rest } = d;
  const plan: EveChatPlan = {
    ...rest,
    steps: [{ agentId: null, role, output: d.outcome }],
  };
  return { messages: [{ role: 'assistant', plan }] };
}

export function handoff(d: Design) {
  if (!validDesign(d)) throw Error('invalid design');
  return (
    [
      '# Agent設計書',
      '次の設計どおりにAgentを実装してください。各項目は仕様です。書かれていない権限を追加せず、接続・公開・実運用は行わないでください。',
      '実装案と、合格条件ごとのテスト入力・期待結果を返してください。情報不足や矛盾があれば、着手前に確認してください。実際に確認したことと未検証のことを分けてください。',
      ...fields.map((k) => '## ' + sections[k][0] + '\n' + d[k]),
    ].join('\n\n') + '\n'
  );
}
