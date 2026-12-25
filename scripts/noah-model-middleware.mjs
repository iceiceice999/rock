import {
  isLocalRuntimeHost,
  isLocalRuntimeRequest,
} from '../lib/sky-private-loopback.mjs';
import { getNoahModelManager } from './noah-model-manager.mjs';
import { compareEngineeringModels } from './eve-engineering-models.mjs';
import { eveDeviceBuild } from './eve-device-build.mjs';
import { eveAgentModeMessages, eveChatModelMessages, parseEveChatReply } from '../lib/eve-chat.ts';
import { eveManualModel, evePersonalPlan, isEveLocalBuildModel } from '../lib/eve-personal-build.ts';
import { parseEngineeringRules } from '../lib/eve-agent-engineering.ts';
import { NOAH_UNFILTERED_CONSENT, noahModel } from '../lib/noah-model-catalog.mjs';
import { localModel } from './noah-isolated-runtime.mjs';
import { InstallError } from './noah-source-fetch.mjs';
export function modelMiddleware({
  root,
  port,
  getOwner,
  referencesFor,
  getManager = getNoahModelManager,
  infer = localModel,
}) {
  return async (request, response, next) => {
    const path = request.url?.split('?')[0];
    const comparing = path === '/__noah/models/compare-agent';
    const building = path === '/__noah/models/build-agent';
    const designing = path === '/__noah/models/design-agent';
    const textOnly = designing || path === '/__noah/models/trial';
    if (!textOnly && !comparing && !building && path !== '/__noah/models') return next();
    const send = (status, data) => {
      response.writeHead(status, {
        'Content-Type': 'application/json',
        'Cache-Control': 'no-store',
        'X-Content-Type-Options': 'nosniff',
      });
      response.end(JSON.stringify(data));
    };
    try {
      const mutate = request.method === 'POST';
      if (!['GET', 'POST'].includes(request.method) || ((comparing || building || textOnly) && !mutate))
        throw new InstallError('対応しない操作です。', 405);
      if (
        !isLocalRuntimeHost(request, port) ||
        request.headers['sec-fetch-site'] === 'cross-site' ||
        (mutate && !isLocalRuntimeRequest(request, port))
      )
        throw new InstallError('このMacのNoahから操作してください。', 403);
      const owner = await getOwner(request),
        scope = owner.ownerScope;
      if (!owner.localHostOwner || !/^owner-v1:[a-f0-9]{64}$/.test(scope))
        throw new InstallError('このMacの本人として接続してください。', 403);
      const references = referencesFor(request, scope),
        manager = await getManager(root);
      if (mutate) {
        if (request.headers['x-rock-owner-scope'] !== scope)
          throw new InstallError('アカウントが変わりました。', 409);
        if (!request.headers['content-type']?.startsWith('application/json'))
          throw new InstallError('JSONで指定してください。', 415);
        const chunks = [];
        let size = 0;
        for await (const c of request) {
          size += c.length;
          if (size > (comparing || building ? 32768 : designing ? 8192 : 1024)) throw new InstallError('入力が大きすぎます。', 413);
          chunks.push(c);
        }
        let v;
        try {
          v = JSON.parse(Buffer.concat(chunks).toString());
        } catch {
          throw new InstallError('入力を確認してください。', 400);
        }
        if (textOnly) {
          const model = noahModel(v?.model);
          if (!model?.unfiltered || (designing && model.id !== eveManualModel) || model.digest !== v.digest || Object.keys(v).length !== 3 ||
              typeof v.prompt !== 'string' || !v.prompt.trim() || v.prompt.length > (designing ? 1200 : 200))
            throw new InstallError('モデルと試す文章を確認してください。', 400);
          const row = (await manager.list()).find(item => item.id === model.id);
          if (!row?.consented || !row.prepared || row.state !== 'ready' || row.digest !== model.digest)
            throw new InstallError('同意して準備したモデルを選んでください。', 409);
          const controller = new AbortController();
          const cancel = () => controller.abort();
          response.once('close', cancel);
          try {
            const signal = AbortSignal.any([controller.signal, AbortSignal.timeout(designing ? 150000 : 60000)]);
            const handle = await manager.acquire(model.id, signal);
            try {
              const messages = [{ role: 'user', content: v.prompt }];
              const input = designing
                ? { messages: eveChatModelMessages(eveAgentModeMessages(messages), []), max_tokens: 1024 }
                : { messages, max_tokens: 256 };
              const reply = await infer(input, signal, fetch, model.id, 2048, handle, { requireCompletedText: designing });
              signal.throwIfAborted();
              await handle.validate();
              const current = await getOwner(request);
              if (!current.localHostOwner || current.ownerScope !== scope) throw new InstallError('本人の接続が変わりました。', 409);
              const answer = reply.choices?.[0]?.message?.content;
              if (typeof answer !== 'string' || !answer.trim()) throw new InstallError('文章を受け取れませんでした。', 502);
              if (designing) {
                const result = parseEveChatReply(answer, []);
                if (reply.model !== model.id || reply.choices[0].finish_reason !== 'stop' ||
                    !result || result.plan?.hands || signal.aborted)
                  throw new InstallError('設計案の形式を確認できませんでした。', 502);
                send(200, { ownerScope: scope, ...result });
              } else send(200, { ownerScope: scope, answer });
            } finally { handle.release(); }
          } finally { response.off('close', cancel); }
          return;
        }
        if (comparing) {
          let rules;
          try { rules = parseEngineeringRules(v); }
          catch (error) { throw new InstallError(error.message, 400); }
          const abort = new AbortController();
          const cancel = () => abort.abort();
          response.once('close', cancel);
          try {
            const signal = AbortSignal.any([abort.signal, AbortSignal.timeout(240000)]);
            const selection = await compareEngineeringModels(rules, manager, signal);
            const current = await getOwner(request);
            if (!current.localHostOwner || current.ownerScope !== scope) throw new InstallError('本人の接続が変わりました。', 409);
            send(200, { selection, ownerScope: scope });
          } finally { response.off('close', cancel); }
          return;
        }
        if (building) {
          const plan = evePersonalPlan(v?.plan);
          if (!plan || Object.keys(v).some(key => key !== 'plan' && key !== 'buildModel') ||
            (v.buildModel !== undefined && !isEveLocalBuildModel(v.buildModel)))
            throw new InstallError('ビルドする設計を確認してください。', 400);
          const abort = new AbortController();
          const cancel = () => abort.abort();
          response.once('close', cancel);
          try {
            const signal = AbortSignal.any([abort.signal, AbortSignal.timeout(150000)]);
            const build = await eveDeviceBuild(plan, manager, signal, undefined, v.buildModel);
            const current = await getOwner(request);
            if (!current.localHostOwner || current.ownerScope !== scope)
              throw new InstallError('本人の接続が変わりました。', 409);
            send(200, { build, ownerScope: scope });
          } finally { response.off('close', cancel); }
          return;
        }
        // Preparing an unfiltered model also carries the owner's consent to its notice.
        const unfiltered = v?.action === 'prepare' && noahModel(v?.model)?.unfiltered === true;
        const keys = ['action', 'model', 'digest', 'accepted', ...(unfiltered ? ['consent'] : [])];
        if (
          !v ||
          Array.isArray(v) ||
          Object.keys(v).length !== keys.length ||
          Object.keys(v).some((k) => !keys.includes(k)) ||
          !['prepare', 'remove'].includes(v.action) ||
          v.accepted !== true ||
          (unfiltered && v.consent !== NOAH_UNFILTERED_CONSENT) ||
          noahModel(v.model)?.digest !== v.digest
        )
          throw new InstallError(
            'モデルの版・容量・操作を確認してください。',
            400,
          );
        const current = await getOwner(request);
        if (current.ownerScope !== scope || !current.localHostOwner)
          throw new InstallError('本人の接続が変わりました。', 409);
        if (v.action === 'prepare') {
          if (unfiltered) await manager.consent(v.model, v.consent);
          void manager.prepare(v.model).catch(() => {});
          send(202, { ownerScope: scope, accepted: true });
          return;
        }
        await manager.remove(v.model, v.digest, references);
      }
      const models = await manager.list();
      // The picker never removes models. Only the management view needs the full reference list.
      if (mutate || request.url !== '/__noah/models?view=picker')
        for (const m of models) m.references = await references(m.id);
      send(200, { ownerScope: scope, models });
    } catch (e) {
      send(e instanceof InstallError ? e.status : 503, {
        error:
          e instanceof InstallError
            ? e.message
            : 'モデル管理に接続できません。Ollamaの起動と保存先を確認してください。',
      });
    }
  };
}
