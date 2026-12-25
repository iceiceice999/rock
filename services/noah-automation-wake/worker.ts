import { automationSignature } from '../../lib/noah-automation-auth';
export default {
  async scheduled(
    _event: ScheduledController,
    env: { NOAH_AUTOMATION_WAKE_KEY: string },
  ) {
    if (typeof env.NOAH_AUTOMATION_WAKE_KEY !== 'string' || env.NOAH_AUTOMATION_WAKE_KEY.length < 32)
      throw Error('Invalid Noah automation wake configuration');
    const time = String(Date.now());
    const response = await fetch('https://avoado.si/api/noah/automation/tick', {
      method: 'POST',
      redirect: 'manual',
      headers: {
        'Content-Type': 'application/json',
        'x-noah-time': time,
        'x-noah-signature': await automationSignature(
          env.NOAH_AUTOMATION_WAKE_KEY,
          time,
        ),
      },
      body: '{}',
      signal: AbortSignal.timeout(240000),
    });
    if (!response.ok) {
      await response.body?.cancel();
      throw Error(`Noah wake HTTP ${response.status}`);
    }
    // 入口は、段が 1 つ落ちても後ろの段を動かして 200 を返す。落ちた段（null）は、ここで失敗として見せる。
    const stages = (await response.json().catch(() => null)) as Record<string, unknown> | null;
    const failed = ['schedules', 'notifications'].filter((stage) => stages?.[stage] === null);
    if (failed.length) throw Error(`Noah wake stage failed: ${failed.join(',')}`);
  },
};
