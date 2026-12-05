import { eveBuildInstructions, eveBuildMessages, eveDeviceBuildModels } from '../lib/eve-personal-build.ts';
import { localModel } from './noah-isolated-runtime.mjs';
import { InstallError } from './noah-source-fetch.mjs';

const building = new WeakSet();

export async function eveDeviceBuild(plan, manager, signal, infer = localModel, preferredModel) {
  if (building.has(manager)) throw new InstallError('このMacで別のAgentをビルド中です。', 409);
  building.add(manager);
  try {
    const inventory = await manager.list();
    const model = eveDeviceBuildModels(plan, preferredModel).find(id =>
      inventory.some(row => row.id === id && row.prepared && row.state === 'ready'));
    if (!model) return null;
    const handle = await manager.acquire(model, signal);
    try {
      const [system, user] = eveBuildMessages(plan);
      const reply = await infer({ messages: [{
        ...system, content: system.content + ' Return concise plain text only, within 600 characters.',
      }, user], max_tokens: 1536 }, signal, fetch, model, 2048, handle);
      await handle.validate();
      const choice = reply.choices?.[0];
      const instructions = eveBuildInstructions(choice?.message?.content);
      if (choice?.finish_reason !== 'stop' || !instructions) throw new InstallError('このMacのモデルが手順を最後まで生成できませんでした。', 502);
      return { source: 'device', model, digest: handle.digest, instructions };
    } finally {
      handle.release();
    }
  } finally {
    building.delete(manager);
  }
}
