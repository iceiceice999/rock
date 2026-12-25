// 昭和と 2027 の見比べ（tests/noah-era-parity.test.mjs）で、Eve の相談の画面を描くための、空の保存先と返事。
import * as chatProtocol from '../../../lib/eve-chat.ts';
import * as local from '../../../lib/eve-chat-local.ts';
import * as guidance from '../../../lib/noah-engineering-eve.ts';
import * as intent from '../../../lib/owner-intent.ts';

const scope = await intent.ownerScopeFor('era-test');
export const createEveChatRequest = () => ({
  modules: {
    '@/lib/noah-engineering-eve': guidance, '@/lib/owner-intent': intent, '@/lib/eve-chat': chatProtocol,
    '@/lib/eve-chat-local': { ...local, eveLocalStore: () => ({ list: async () => [], listDesigns: async () => [], get: async () => null, save: async (chat) => chat, remove: async () => {} }) },
  },
  fetch: ({ method }) => method === 'GET' ? { body: { ownerScope: scope, available: true } } : { status: 405, body: {} },
});
