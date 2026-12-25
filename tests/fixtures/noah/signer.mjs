// 番号を預けた端末の鍵の置き場所（lib/noah-identity-signer.ts は IndexedDB）を、記憶の中に置き換える。署名は本物。
import { createPermitKey, signPermit } from '../../../lib/noah-identity-permit.ts';

export function memorySigner({ broken = false } = {}) {
  const keys = new Map(), id = (ownerScope, sealId) => `${ownerScope}\0${sealId}`;
  return {
    keys,
    async createSealSigner(ownerScope, sealId) { if (broken) throw Error('signer_store'); const { key, signer } = await createPermitKey(); keys.set(id(ownerScope, sealId), key); return signer; },
    async signableSeals(ownerScope, sealIds) { return sealIds.filter(sealId => keys.has(id(ownerScope, sealId))); },
    async signSealPermit(scope, lifeMs) { const key = keys.get(id(scope.ownerScope, scope.sealId)); return key ? signPermit(key, scope, Date.now() + lifeMs) : null; },
    async forgetSealSigner(ownerScope, sealId) { keys.delete(id(ownerScope, sealId)); },
  };
}
