import { createNoahLocalRequest } from './noah-local-api.mjs';
import { modelMiddleware } from './noah-model-middleware.mjs';
import { closeNoahModelManager } from './noah-model-manager.mjs';
import { InstallError } from './noah-source-fetch.mjs';

export function noahLocalModels() {
  return {
    name: 'noah-local-models',
    apply: 'serve',
    configureServer(server) {
      const root = server.config.root;
      server.httpServer?.once('close', () => void closeNoahModelManager(root));
      server.middlewares.use((request, response, next) => {
        if (!request.url?.startsWith('/__noah/models')) return next();
        const port = server.httpServer?.address()?.port;
        if (!port) return next();
        const getOwner = async incoming => {
          const reply = await createNoahLocalRequest(incoming)('/api/noah/catalog/owner', { timeoutMs: 5000 });
          if (!reply.ok) throw new InstallError('Noahの本人確認が必要です。', 403);
          return reply.json();
        };
        const referencesFor = (incoming, scope) => async model => {
          const reply = await createNoahLocalRequest(incoming)('/api/noah/models/references?model=' + encodeURIComponent(model));
          const data = await reply.json();
          if (!reply.ok || data.ownerScope !== scope || !Array.isArray(data.references))
            throw new InstallError('モデルの参照先を確認できません。', 409);
          return data.references;
        };
        void modelMiddleware({ root, port, getOwner, referencesFor })(request, response, next);
      });
    },
  };
}
