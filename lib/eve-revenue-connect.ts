import { NOAH_EVE_HERMES_PROJECT } from './noah-cloud-contract.ts';
type Reply = {
  agents?: { id: string; name: string }[];
  connection?: { state: string };
};
export async function connectRevenue(
  call: (url: string, data?: unknown) => Promise<Reply>,
) {
  const id = '203eabfb-9025-45a1-9b99-4143f2b41d0d';
  const projectId = NOAH_EVE_HERMES_PROJECT;
  const plan = {
    name: 'Eve 公開募集の試作',
    summary: '有償募集を読み、試作と提案を本人用に準備する。',
    input: '公開募集の概要',
    outcome: '課題・試作・検収・提案・確認事項',
    acceptance: '外部へ送らず募集の課題に応えた試作がある。',
    steps: [
      { role: '依頼を読む', output: '課題と検収条件' },
      { role: '試作する', output: '成果案と提案文' },
    ],
  };
  const agents = await call('/api/noah/personal-agents');
  const found = agents.agents?.find((a: { id: string }) => a.id === id);
  if (found && found.name !== plan.name)
    throw Error('登録済みAgentを確認してください');
  if (!found)
    await call('/api/noah/personal-agents', { id, plan, confirm: true });
  const endpoint = '/api/noah/cloud-agents';
  const connection = await call(
    endpoint + '?' + new URLSearchParams({ projectId, personalAgentId: id }),
  );
  if (connection.connection?.state !== 'connected')
    await call(endpoint, {
      action: 'connect',
      id: crypto.randomUUID(),
      projectId,
      personalAgentId: id,
      confirm: false,
    });
  return id;
}
