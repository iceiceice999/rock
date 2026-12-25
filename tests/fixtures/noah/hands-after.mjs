// 受注の後の手（入金を読み戻す・返信・納品。W-noah-job-fetch-3）の試験の土台。手（tests/fixtures/noah/hands.mjs）の上に、3 つの実行する役をつなぐ。
// D1 の代わりに node:sqlite（手元の記憶の中だけ）。売り場・銀行・Jev は、全部この中の偽物。実在の売り場・銀行・決済の会社へは、1 回も送らない。
// 口座の番号・登録情報の中身は、ここにも入れない（番号は、試験用に作った文字だけ）。
import { readFileSync } from 'node:fs';
import { handsFixture, handLine, reply, proposal, PLAN, OWNER, OTHER, AGENT, AGENT2, NOW, MIN, HOUR, DAY } from './hands.mjs';
import { NOAH_HAND_DISPATCH_CIPHER_INFO } from '../../../lib/noah-hands-dispatch.ts';
import { NOAH_VENUES, isAfterHand, mandateAcked } from '../../../lib/noah-hands.ts';
import { afterDigester, noahAfterHandRule } from '../../../lib/noah-hands-after.ts';
import { noahAfterHeld } from '../../../lib/noah-hands-after-server.ts';
import { createNoahHandsAfterStore } from '../../../lib/noah-hands-after-store.ts';
import { afterOwnerSends, createDeliverySubmitExecutor, createOrderPaymentExecutor, createReplySendExecutor } from '../../../lib/noah-hands-executors.ts';
import { noahSnsCipher } from '../../../lib/noah-sns-accounts.ts';

export { handLine, reply, proposal, OWNER, OTHER, AGENT, AGENT2, NOW, MIN, HOUR, DAY };
export const KEY = 'cd'.repeat(32);
export const SOURCE = 'coconala-requests';
/** 見本の売り場。表が「クラウドから送ってよい」（api・allowed）で、印も許す（allowed）売り場の代わり。本物の表には、まだ 1 つも無い。 */
export const SAMPLE_VENUE = Object.freeze({ ...NOAH_VENUES[SOURCE], send: 'api', terms: { state: 'allowed', checkedOn: '2026-12-25', basis: '見本の売り場' } });
export const DDL = readFileSync(new URL('../../../drizzle/0141_noah_hand_after.sql', import.meta.url), 'utf8');
/** 見本の売り場の、振込の名義（試験用に作った名前。本物の表 NOAH_VENUE_PAYERS は空）。 */
export const SAMPLE_PAYERS = Object.freeze(['カ)ミホンノウリバ', 'SAMPLE VENUE INC']);
/** 日本の日付（試験の今は 2026-12-13）。 */
export const TODAY = '2026-12-13';
export const payArgs = (order = 'coconala_100') => ({ source: SOURCE, order });
export const replyArgs = (order = 'coconala_100', message = 'm1', text = 'ご連絡ありがとうございます。内容を確かめました。このまま進めます。') => ({ source: SOURCE, order, message, text });
export const deliveryArgs = (order = 'coconala_100', version = 1, text = '納品の物です。整えた表と、変えた所の一覧を入れました。') => ({ source: SOURCE, order, version, text });

/**
 * 見本の売り場の口（偽物）。delivered は、相手に届いた物。sendResult・receiptResult で、返事を変えられる。
 * messages の値は、文だけ（ほかに答えていない文も、添付も無い）か、口の返事そのもの（{ text, unanswered, attachments }）。
 * 同じ鍵の 2 回目は、売り場の側でも受けない（届いた数は増えない）。
 */
export function sampleDesk({ payouts = {}, messages = {} } = {}) {
  const desk = {
    delivered: [], sends: 0, receipts: 0, payoutReads: 0, messageReads: 0,
    sendResult: 'sent', receiptResult: null, payouts, messages,
    async payout(_owner, order) { desk.payoutReads += 1; const value = desk.payouts[order]; if (value instanceof Error) throw value; return value ?? null; },
    async message(_owner, order, message) { desk.messageReads += 1; const found = desk.messages[`${order}:${message}`]; return typeof found === 'string' ? { text: found, unanswered: false, attachments: false } : found ?? null; },
    async send(input) {
      desk.sends += 1;
      const result = typeof desk.sendResult === 'function' ? await desk.sendResult(input) : desk.sendResult;
      // lost: 相手には届いたが、返事が切れた。
      if ((result === 'sent' || result === 'lost') && !desk.delivered.some((d) => d.key === input.key)) desk.delivered.push({ ...input });
      if (result === 'lost' || result === 'throw') throw new Error('net');
      return result;
    },
    async receipt(input) {
      desk.receipts += 1;
      if (desk.receiptResult) return typeof desk.receiptResult === 'function' ? desk.receiptResult(input) : desk.receiptResult;
      return desk.delivered.some((d) => d.key === input.key) ? 'sent' : 'absent';
    },
  };
  return desk;
}

export async function afterFixture(t, {
  hands = ['earn.proposal.send', 'earn.payment.readback'], ddl = true, venue, stamp, desk = sampleDesk(), deskFor, bank, jev = async () => 'pass', acks = [], acceptance, entrust = true, trust = false, scopes = false, orders = ['coconala_100'],
} = {}) {
  /** proposal は、応募の結果。trust は、任せ方の答え（どちらも試験で変えられる。trust を渡した時だけ使う）。 */
  const box = { proposal: 'sent', trust: async () => 'run' };
  const cipher = noahSnsCipher(KEY, NOAH_HAND_DISPATCH_CIPHER_INFO);
  const f = handsFixture(t, {
    plan: { ...PLAN, hands, ...(acceptance ? { acceptance } : {}) },
    rule: (hand, destination) => (isAfterHand(hand) ? noahAfterHandRule(hand, destination) : 'allowed'),
    destination: (_hand, id) => (['coconala-requests', 'crowdworks-jobs'].includes(id) ? { level: 'none' } : null),
    held: (...args) => box.held(...args),
    ...(trust ? { trust: (...args) => box.trust(...args), ownerSends: (...args) => box.ownerSends(...args) } : {}),
    executors: {
      'earn.sources.read': async () => ({ state: 'sent', summary: 'ok' }),
      'earn.proposal.send': async () => ({ state: box.proposal, summary: box.proposal === 'sent' ? '送りました。' : '' }),
      'earn.payment.readback': (ctx, args) => box.payment(ctx, args),
      'earn.reply.send': (ctx, args) => box.reply(ctx, args),
      'earn.delivery.submit': (ctx, args) => box.delivery(ctx, args),
    },
  });
  if (ddl) { f.sql.exec(DDL); f.sql.exec(DDL); }
  // 委任状の範囲の表（延ばした委任状を、同じ委任状の続きと読む）。
  if (scopes) f.sql.exec(readFileSync(new URL('../../../drizzle/0140_noah_hand_applications.sql', import.meta.url), 'utf8'));
  const store = createNoahHandsAfterStore({ db: f.db });
  const bankDesk = bank ?? { reads: 0, list: [], async deposits() { bankDesk.reads += 1; if (bankDesk.list instanceof Error) throw bankDesk.list; return bankDesk.list; } };
  box.held = noahAfterHeld({ db: f.db, desk: deskFor ?? (() => desk) });
  const notices = [], unreadables = [];
  const common = {
    store, desk: deskFor ?? (() => desk), ...(venue ? { venue: () => venue } : {}), ...(stamp ? { stamp: () => stamp } : {}),
    cipher, acked: async (owner, agentId, source) => mandateAcked((await f.handsStore.mandate(owner, agentId))?.acks, source),
    notice: async (owner, agentId, key) => { notices.push(key); await f.engine.gatherNotice(owner, agentId, 'hands:after'); },
    sentNotice: (owner, agentId) => f.engine.gatherNotice(owner, agentId, 'hands:sent'),
    now: f.time,
  };
  const digest = afterDigester(KEY);
  box.payment = createOrderPaymentExecutor({ store, desk: common.desk, bank: bankDesk, digest, payers: () => SAMPLE_PAYERS, uuid: f.uuid });
  box.ownerSends = async (_owner, destination, today, acked, hand) => hand !== 'earn.proposal.send' && afterOwnerSends(common)(hand, destination, today, acked);
  box.reply = createReplySendExecutor?.(common);
  box.delivery = createDeliverySubmitExecutor?.({
    ...common, jev,
    unreadable: async (owner, agentId) => { const key = `hands:acceptance:${(await f.handsStore.mandate(owner, agentId)).id}`; unreadables.push(key); await f.engine.handNotice(owner, agentId, 'hands:acceptance', key, false); },
  });
  if (entrust) {
    await f.entrust();
    await f.agree({ hands, acks, destinations: ['coconala-requests', 'crowdworks-jobs'] });
    // 応募を送った記録を作る（受注の番号は、この記録がある番号だけ）。
    for (const order of orders) { await f.read([order]); await f.round(reply(handLine('earn.proposal.send', proposal(order)))); }
  }
  const items = (where = '1 = 1', ...args) => f.rows('noah_hand_after_items', where, ...args);
  const payments = () => f.rows('noah_hand_payments');
  /** いちばん新しい手の結果の出来事（Agent に届く文）。 */
  const lastEvent = async () => {
    const rows = f.rows('noah_standing_events', "event_key LIKE 'hand:%' ORDER BY rowid DESC LIMIT 1");
    return rows[0] ?? null;
  };
  const callsOf = (hand) => f.rows('noah_hand_calls', 'hand = ? ORDER BY created_at, seq', hand);
  return { ...f, store, cipher, desk, bank: bankDesk, digest, notices, unreadables, items, payments, lastEvent, callsOf, common, box };
}
