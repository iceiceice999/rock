import { type CommerceOrder, type skyCommerceStore } from './sky-commerce-store.ts';
import { SkyPaymentError } from './sky-payment-error.ts';

export const AKIRA_SANDBOX_MODE = 'akira_test';
export const HOLD_MS = 30 * 60 * 1000;

export function readAkiraSandbox(env: Record<string, unknown>) {
  if (env.SKY_PAYMENTS_PROVIDER !== 'akira') return null;
  const origin = env.SKY_PAYMENT_ORIGIN;
  if (env.SKY_PAYMENTS_MODE !== 'test' || typeof origin !== 'string' ||
      !/^https?:\/\/(localhost|127\.0\.0\.1)(:\d+)?$/u.test(origin))
    throw new SkyPaymentError('アキラ決済のテスト設定を確認してください。', 503);
  try { return { mode: 'test' as const, origin: new URL(origin).origin }; }
  catch { throw new SkyPaymentError('アキラ決済のテスト設定を確認してください。', 503); }
}

export function akiraRecipient(sellerId: string) {
  return `akira-recipient:${sellerId}`;
}

export function akiraPayments(store: ReturnType<typeof skyCommerceStore>) {
  function paymentId(order: CommerceOrder) {
    if (order.mode !== AKIRA_SANDBOX_MODE)
      throw new SkyPaymentError('テスト注文を確認できません。', 409);
    return `akira-payment:${order.id}`;
  }

  return {
    async authorize(order: CommerceOrder) {
      const id = paymentId(order);
      return order.paymentIntentId === id ? order : store.recordAkira(order.id, id, 'authorized');
    },
    async settle(order: CommerceOrder, connect: (order: CommerceOrder) => Promise<string | null>) {
      const id = paymentId(order);
      if (order.status !== 'pending' || order.paymentIntentId !== id) return order;
      const expiresAt = order.createdAt + HOLD_MS;
      if (Date.now() >= expiresAt)
        return store.recordAkira(order.id, id, 'expired');
      const decision = await connect(order);
      if (Date.now() >= expiresAt) return store.recordAkira(order.id, id, 'expired');
      if (decision === 'connected') return store.recordAkira(order.id, id, 'captured');
      if (decision === 'declined') return store.recordAkira(order.id, id, 'canceled');
      throw new SkyPaymentError('接続結果を照合できません。', 503);
    },
    async refund(order: CommerceOrder) {
      const id = paymentId(order);
      if (order.status === 'refunded') return order;
      if (order.status !== 'paid' || order.paymentIntentId !== id)
        throw new SkyPaymentError('この支払いは返金できません。', 409);
      return store.recordAkira(order.id, id, 'refunded');
    },
  };
}
