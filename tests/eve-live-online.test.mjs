import assert from 'node:assert/strict';
import test from 'node:test';
import {
  createEveLiveOnlineAnswer,
  eveLiveOnlineAvailability,
  EVE_LIVE_ONLINE_ENDPOINT,
  parseEveLiveOnlineRequest,
} from '../lib/eve-live-online.ts';
import { createEveOnlineVoice } from '../lib/eve-live-online-client.ts';

const sdp = 'v=0\r\no=- 1 1 IN IP4 127.0.0.1\r\ns=-\r\nt=0 0\r\n';
const ownerScope = `owner-v1:${'a'.repeat(64)}`;

void test('availability follows paid AI pricing, operator switch, and server key gates', () => {
  const runtime = { EVE_LIVE_ONLINE_ENABLED: 'true', OPENAI_API_KEY: 'server-only' };
  assert.equal(eveLiveOnlineAvailability({ pricingGateAccepted: false, operationAllowed: true, runtime }).available, false);
  assert.equal(eveLiveOnlineAvailability({ pricingGateAccepted: true, operationAllowed: false, runtime }).available, false);
  assert.equal(eveLiveOnlineAvailability({ pricingGateAccepted: true, operationAllowed: true, runtime: {} }).available, false);
  assert.equal(eveLiveOnlineAvailability({ pricingGateAccepted: true, operationAllowed: true, runtime }).available, true);
});

void test('request requires explicit consent and one bounded SDP field', () => {
  assert.deepEqual(parseEveLiveOnlineRequest({ sdp, consent: true }), { sdp: sdp.trim(), consent: true });
  assert.equal(parseEveLiveOnlineRequest({ sdp, consent: false }), null);
  assert.equal(parseEveLiveOnlineRequest({ sdp, consent: true, owner: 'alice' }), null);
  assert.equal(parseEveLiveOnlineRequest({ sdp: 'not-sdp', consent: true }), null);
  assert.equal(parseEveLiveOnlineRequest({ sdp: `v=0\r\n${'x'.repeat(100_000)}`, consent: true }), null);
});

void test('server uses the GPT-Live endpoint and returns no API key', async () => {
  let requestUrl, requestInit;
  const fetcher = async (url, init) => {
    requestUrl = url; requestInit = init;
    return new Response(JSON.stringify({ session: { id: 'live_session_123' }, transport: { type: 'webrtc', sdp: 'v=0\r\ns=answer\r\n' } }), { status: 201 });
  };
  const answer = await createEveLiveOnlineAnswer(sdp, 'secret-test-key', fetcher);
  assert.equal(requestUrl, EVE_LIVE_ONLINE_ENDPOINT);
  assert.equal(requestUrl, 'https://api.openai.com/v1/live/sessions');
  assert.equal(requestInit.method, 'POST');
  assert.equal(requestInit.redirect, 'error');
  assert.equal(requestInit.credentials, 'omit');
  assert.equal(requestInit.cache, 'no-store');
  assert.equal(requestInit.headers.Authorization, 'Bearer secret-test-key');
  const payload = JSON.parse(requestInit.body);
  assert.equal(payload.session.model, 'gpt-live-1.2');
  assert.equal(payload.session.store, false);
  assert.deepEqual(payload.session.delegation, { type: 'client', acknowledgement_delay_ms: 400 });
  assert.equal(payload.session.audio.output.voice, 'marin');
  assert.equal(payload.transport.sdp, sdp);
  assert.ok(!JSON.stringify(answer).includes('secret-test-key'));
  assert.equal(answer.sessionId, 'live_session_123');
  assert.equal(await createEveLiveOnlineAnswer(sdp, 'key', async () => new Response('{}', { status: 500 })), null);
});

class FakeChannel extends EventTarget {
  readyState = 'open';
  sent = [];
  send(value) { this.sent.push(JSON.parse(value)); }
  close() { this.readyState = 'closed'; }
  emit(value) { this.dispatchEvent(new MessageEvent('message', { data: JSON.stringify(value) })); }
}
class FakeAudio {
  autoplay = false; srcObject = null; style = {};
  setAttribute() {}
  play() { return Promise.resolve(); }
  pause() {}
  remove() {}
}

void test('client keeps ordinary speech in Live and sends only client delegation to Eve', async () => {
  let channel;
  class FakePeerConnection {
    constructor() { this.localDescription = null; this.ontrack = null; }
    addTrack() {}
    createDataChannel() { channel = new FakeChannel(); return channel; }
    async createOffer() { return { type: 'offer', sdp }; }
    async setLocalDescription(value) { this.localDescription = value; }
    async setRemoteDescription() { queueMicrotask(() => channel.emit({ type: 'session.started' })); }
    close() {}
  }
  const track = { enabled: true, stops: 0, stop() { this.stops += 1; } };
  const stream = { getAudioTracks: () => [track], getTracks: () => [track] };
  const browser = {
    RTCPeerConnection: FakePeerConnection,
    navigator: { mediaDevices: { getUserMedia: async () => stream } },
    document: { createElement: () => new FakeAudio(), body: { appendChild() {} } },
    crypto: { randomUUID: () => 'event-id' },
  };
  const transcript = [], requests = [], partial = [], phases = [];
  const voice = createEveOnlineVoice({
    browser, ownerScope, consent: true,
    fetcher: async () => new Response(JSON.stringify({ sessionId: 'live_session_123', sdp: 'v=0\r\ns=answer\r\n' }), { status: 201 }),
    onText: (text, context) => requests.push({ text, context }), onPartial: (value) => partial.push(value),
    onNotice() {}, onPhase: (value) => phases.push(value), onSpeaking() {},
    onTranscript: (role, text) => transcript.push({ role, text }),
  });
  await voice.start();
  assert.deepEqual(phases, ['preparing', 'listening']);
  channel.emit({ type: 'session.input_transcript.delta', delta: 'エージェントを', start_ms: 0, end_ms: 120 });
  channel.emit({ type: 'session.input_transcript.delta', delta: '作って', start_ms: 120, end_ms: 260 });
  assert.equal(partial.at(-1), 'エージェントを作って');
  channel.emit({ type: 'session.delegation.created', offset_ms: 260, delegation: { id: 'delegation-1', target: 'client' } });
  assert.equal(requests.length, 1);
  assert.equal(requests[0].text, 'エージェントを作って');
  assert.equal(requests[0].context.delegationId, 'delegation-1');
  assert.deepEqual(transcript.at(-1), { role: 'user', text: 'エージェントを作って' });
  channel.emit({ type: 'session.output_transcript.delta', delta: '相談を始めます。', start_ms: 300, end_ms: 420 });
  channel.emit({ type: 'session.input_transcript.delta', delta: '別の話です。', start_ms: 430, end_ms: 600 });
  assert.deepEqual(transcript.at(-1), { role: 'assistant', text: '相談を始めます。' });
  assert.deepEqual(requests.map((request) => request.text), ['エージェントを作って']);
  voice.setMuted(true); assert.equal(track.enabled, false); assert.equal(phases.at(-1), 'muted');
  voice.setMuted(false); voice.say('状態を確認しています。'); voice.hush();
  assert.ok(channel.sent.some((event) => event.type === 'session.commentary.append'));
  assert.ok(channel.sent.some((event) => event.type === 'session.instructions.append'));
  voice.stop();
  assert.ok(channel.sent.some((event) => event.type === 'session.close'));
  assert.equal(track.stops, 1);
  channel.emit({ type: 'session.closed' });
  assert.equal(phases.at(-1), 'stopped');
});

void test('client refuses to start without consent or a valid owner scope', async () => {
  const options = { ownerScope, consent: false, onText() {}, onPartial() {}, onNotice() {}, onPhase() {}, onSpeaking() {} };
  await assert.rejects(createEveOnlineVoice(options).start(), /同意/u);
  await assert.rejects(createEveOnlineVoice({ ...options, consent: true, ownerScope: 'alice' }).start(), /アカウント/u);
});
