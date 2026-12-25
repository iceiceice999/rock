// 試験用の、にせの決済の会社（W-noah-payments-2）。Stripe と違う会社を表すため、番号の形・知らせの形・署名の形を、わざと変えてある。
// 通信はしない。型は lib/noah-akira-provider.ts の AkiraProvider。
export function fakeProvider({ realm = 'test', currency = 'jpy' } = {}) {
  const state = { payments: new Map(), sessions: new Map(), transfers: [], refunds: [], disputes: new Map(), confirm: 'succeeded', transfer: 'ok', fee: 54, seq: 0, creates: 0, asked: [] };
  const next = (kind) => `mock-${kind}-${++state.seq}`;
  const view = (p) => ({
    id: p.id, status: p.status, currency: p.currency, amountMinor: p.amountMinor, receivedMinor: p.status === 'succeeded' ? p.amountMinor : 0, livemode: realm === 'live',
    statementId: p.statementId, realm, attempt: p.attempt, feeMinor: p.status === 'succeeded' ? p.fee : null, refundedMinor: 0, disputed: false, chargeRef: null,
    failure: p.status === 'declined' ? 'card_declined' : null,
  });
  const known = (map, ref) => { const found = map.get(ref); if (!found) throw Error('unknown reference'); return found; };
  const provider = {
    id: 'mockpay', realm, setupReturnToken: '__REGISTRATION__',
    acceptsSetupRef: (value) => /^mock-setup-\d+$/u.test(value),
    async ensureCustomer() { return 'mock-customer-1'; },
    async setupCheckout(input) { const sessionRef = next('setup'); state.sessions.set(sessionRef, input); return { sessionRef, url: `https://pay.example/${sessionRef}` }; },
    async readSetup(ref) { const s = known(state.sessions, ref); return { complete: true, customer: s.customer, methodRef: 'mock-method-1', label: 'Mock 0001', paymentMark: null }; },
    async createPayment(input) {
      state.asked.push(['charge', input.currency, input.amountMinor]); state.creates++;
      const id = next('payment');
      state.payments.set(id, { id, ...input, currency, status: 'created', fee: state.fee });
      return id;
    },
    async confirmOffSession({ paymentRef }) { known(state.payments, paymentRef).status = state.confirm; },
    async payCheckout(input) { state.asked.push(['checkout', input.currency, input.amountMinor]); const sessionRef = next('session'); state.sessions.set(sessionRef, { ...input, status: 'open', paymentRef: null }); return { sessionRef, url: `https://pay.example/${sessionRef}` }; },
    async cancelPayment({ paymentRef }) { known(state.payments, paymentRef).status = 'canceled'; },
    async expireCheckout({ sessionRef }) { known(state.sessions, sessionRef).status = 'expired'; },
    async readPayment(ref) { return view(known(state.payments, ref)); },
    async readCheckout(ref) { const s = known(state.sessions, ref); return { status: s.status, paymentRef: s.paymentRef, statementId: s.statementId }; },
    async refund(input) { state.asked.push(['refund', input.currency, input.amountMinor]); state.refunds.push(input.amountMinor); return { refundRef: next('refund'), status: 'succeeded' }; },
    async readDispute(ref) { return known(state.disputes, ref); },
    async accountReady() { return true; },
    async transfer(input) {
      state.asked.push(['transfer', input.currency, input.amountMinor]);
      if (state.transfer === 'decline') throw Object.assign(Error('declined'), { status: 422 });
      const made = { id: next('transfer'), currency, amountMinor: input.amountMinor, destination: input.destination, reversed: false, group: `${input.payoutId}:${input.attempt}` };
      state.transfers.push(made);
      return made;
    },
    async findTransfers({ payoutId, attempt }) { return state.transfers.filter((item) => item.group === `${payoutId}:${attempt}`); },
    async readTransfer(ref) { const found = state.transfers.find((item) => item.id === ref); if (!found) throw Error('unknown reference'); return found; },
    readNotice(event) {
      if (event?.about === 'pay') return { kind: 'payment', livemode: event.real === true, statementId: event.ticket };
      if (event?.about === 'claim') return { kind: event.closed ? 'dispute_closed' : 'dispute_opened', livemode: event.real === true, disputeRef: event.claim };
      return null;
    },
  };
  /** 本人が画面で払い終えた事にする。 */
  const complete = (sessionRef) => {
    const s = known(state.sessions, sessionRef), id = next('payment');
    state.payments.set(id, { id, statementId: s.statementId, attempt: s.attempt, amountMinor: s.amountMinor, currency, status: 'succeeded', fee: state.fee });
    Object.assign(s, { status: 'complete', paymentRef: id });
  };
  return { provider, state, complete };
}

/** 同じ動きをする、Stripe の偽の通信。本物の実装（lib/noah-akira-stripe.ts）を通す。 */
export function stripeWire() {
  const state = { payments: new Map(), transfers: [], refunds: [], confirm: 'succeeded', fee: 54, seq: 0 };
  const view = (p) => ({ ...p, currency: 'jpy', livemode: false, latest_charge: p.status === 'succeeded' ? { id: 'ch_1', amount_refunded: 0, disputed: false, balance_transaction: { fee: state.fee } } : null });
  const fetcher = async (url, init = {}) => {
    const { pathname } = new URL(url), body = new URLSearchParams(init.body ?? ''), method = init.method ?? 'GET';
    if (pathname === '/v1/payment_intents' && method === 'POST') {
      const id = `pi_${++state.seq}`;
      const metadata = Object.fromEntries(['akira_statement', 'akira_realm', 'akira_attempt'].map((key) => [key, body.get(`metadata[${key}]`)]));
      state.payments.set(id, { id, status: 'requires_confirmation', amount: Number(body.get('amount')), amount_received: 0, metadata });
      return Response.json(view(state.payments.get(id)));
    }
    const intent = pathname.match(/^\/v1\/payment_intents\/(pi_\w+?)(\/confirm)?$/u);
    if (intent) {
      const found = state.payments.get(intent[1]);
      if (intent[2]) found.status = state.confirm;
      return Response.json(view(found));
    }
    if (pathname === '/v1/refunds') { state.refunds.push(Number(body.get('amount'))); return Response.json({ id: 're_1', amount: Number(body.get('amount')), currency: 'jpy', status: 'succeeded' }); }
    if (pathname.startsWith('/v1/accounts/')) return Response.json({ charges_enabled: true, payouts_enabled: true, details_submitted: true, capabilities: { transfers: 'active' } });
    if (pathname === '/v1/transfers' && method === 'POST') {
      const made = { id: `tr_${++state.seq}`, amount: Number(body.get('amount')), currency: 'jpy', destination: body.get('destination'), livemode: false, reversed: false };
      state.transfers.push(made);
      return Response.json(made);
    }
    return new Response(null, { status: 404 });
  };
  return { state, fetcher };
}
