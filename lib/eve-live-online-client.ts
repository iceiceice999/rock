'use client';

import { EVE_LIVE_ONLINE_DISCLOSURE, type EveOnlineVoiceContext, type EveOnlineVoiceOptions, type EveOnlineVoiceRole } from './eve-live-online.ts';

const ENDPOINT = '/api/eve/live-session';
const START_TIMEOUT_MS = 12_000;
const CLOSE_TIMEOUT_MS = 2_000;
const SPEAKING_GAP_MS = 900;
const MAX_FRAGMENTS = 64;
const MAX_CONTEXT_CHARS = 8_000;

type Fragment = { role: EveOnlineVoiceRole; text: string; startMs: number };
type LiveEvent = { type?: unknown; delta?: unknown; start_ms?: unknown; end_ms?: unknown; offset_ms?: unknown; delegation?: { id?: unknown; target?: unknown } };
const isRecord = (value: unknown): value is Record<string, unknown> => value !== null && typeof value === 'object' && !Array.isArray(value);

function transcriptAt(fragments: readonly Fragment[], throughMs: number): EveOnlineVoiceContext['transcript'] {
  const rows: { role: EveOnlineVoiceRole; text: string }[] = [];
  let size = 0;
  for (const part of fragments) {
    if (part.startMs > throughMs || !part.text || size >= MAX_CONTEXT_CHARS) continue;
    const value = part.text.slice(0, MAX_CONTEXT_CHARS - size);
    const last = rows.at(-1);
    if (last?.role === part.role) last.text += value;
    else rows.push({ role: part.role, text: value });
    size += value.length;
  }
  const recent = rows.slice(-12);
  let budget = MAX_CONTEXT_CHARS;
  return recent.reverse().map((row) => {
    const text = row.text.slice(-budget);
    budget -= text.length;
    return { role: row.role, text };
  }).reverse().filter((row) => row.text.trim());
}

/** Browser WebRTC transport for the separately gated GPT-Live path. */
export function createEveOnlineVoice(options: EveOnlineVoiceOptions) {
  const browser = options.browser ?? (typeof window === 'undefined' ? undefined : window);
  const fetcher = options.fetcher ?? fetch;
  let phase: 'preparing' | 'listening' | 'muted' | 'stopped' = 'stopped';
  let active = false, muted = false, sequence = 0;
  let pc: RTCPeerConnection | null = null, channel: RTCDataChannel | null = null;
  let mic: MediaStream | null = null, audio: HTMLAudioElement | null = null;
  let abort: AbortController | null = null;
  let startTimer: ReturnType<typeof setTimeout> | null = null;
  let closeTimer: ReturnType<typeof setTimeout> | null = null;
  let speakingTimer: ReturnType<typeof setTimeout> | null = null;
  let resolveStarted: (() => void) | null = null, rejectStarted: ((error: Error) => void) | null = null;
  let role: EveOnlineVoiceRole | null = null, partial = '', fragments: Fragment[] = [];
  const delegated = new Set<string>();
  const phaseTo = (next: typeof phase) => { if (phase !== next) { phase = next; options.onPhase(next); } };
  const speaking = (value: boolean) => options.onSpeaking(value);
  const id = () => `eve_live_${Date.now().toString(36)}_${++sequence}`;
  const send = (event: Record<string, unknown>) => {
    if (channel?.readyState !== 'open') return false;
    channel.send(JSON.stringify(event));
    return true;
  };

  function flush() {
    if (role && partial.trim()) options.onTranscript?.(role, partial);
    if (role === 'user') options.onPartial('');
    role = null; partial = '';
  }
  function transcript(roleNext: EveOnlineVoiceRole, event: LiveEvent) {
    if (typeof event.delta !== 'string' || !event.delta) return;
    if (role !== roleNext) flush();
    role = roleNext;
    partial += event.delta;
    const startMs = Number.isSafeInteger(event.start_ms) ? Number(event.start_ms) : 0;
    fragments.push({ role: roleNext, text: event.delta, startMs });
    if (fragments.length > MAX_FRAGMENTS) fragments = fragments.slice(-MAX_FRAGMENTS);
    if (roleNext === 'user') options.onPartial(partial);
  }
  function delegation(event: LiveEvent) {
    const info = event.delegation, delegationId = info?.id;
    if (info?.target !== 'client' || typeof delegationId !== 'string' || !delegationId || delegated.has(delegationId)) return;
    const offset = Number.isSafeInteger(event.offset_ms) ? Number(event.offset_ms) : Number.POSITIVE_INFINITY;
    const transcriptRows = transcriptAt(fragments, offset);
    const text = [...transcriptRows].reverse().find((row) => row.role === 'user')?.text.trim();
    if (!text) { options.onNotice('音声の依頼文を確認できなかったため、Eveへは送っていません。'); return; }
    delegated.add(delegationId);
    if (delegated.size > 32) delegated.delete(delegated.values().next().value as string);
    if (role === 'user') flush();
    const context: EveOnlineVoiceContext = { delegationId, transcript: transcriptRows };
    options.onText(text.slice(-4_000), context);
  }
  function message(messageEvent: MessageEvent<string>) {
    let event: LiveEvent;
    try { const value: unknown = JSON.parse(messageEvent.data); if (!isRecord(value)) return; event = value as LiveEvent; }
    catch { return; }
    if (typeof event.type !== 'string') return;
    if (event.type === 'session.started') {
      resolveStarted?.(); resolveStarted = null; rejectStarted = null;
      phaseTo(muted ? 'muted' : 'listening');
    } else if (event.type === 'session.input_transcript.delta') {
      transcript('user', event);
      if (speakingTimer) clearTimeout(speakingTimer);
      speakingTimer = null; speaking(false);
    } else if (event.type === 'session.output_transcript.delta') {
      transcript('assistant', event); speaking(true);
      if (speakingTimer) clearTimeout(speakingTimer);
      speakingTimer = setTimeout(() => { speakingTimer = null; speaking(false); }, SPEAKING_GAP_MS);
    } else if (event.type === 'session.delegation.created') {
      delegation(event);
    } else if (event.type === 'session.closed') {
      active = false; cleanup(); phaseTo('stopped');
    } else if (event.type === 'error') {
      rejectStarted?.(new Error('GPT-Live session startup failed'));
      if (active) options.onNotice('GPT-Liveとの接続でエラーが発生しました。');
    }
  }
  function cleanup() {
    if (startTimer) clearTimeout(startTimer);
    if (closeTimer) clearTimeout(closeTimer);
    if (speakingTimer) clearTimeout(speakingTimer);
    startTimer = closeTimer = speakingTimer = null;
    abort?.abort(); abort = null;
    for (const track of mic?.getTracks() ?? []) track.stop();
    mic = null;
    if (channel) { channel.removeEventListener('message', message as EventListener); try { channel.close(); } catch { /* already closed */ } }
    channel = null;
    if (pc) { pc.ontrack = null; try { pc.close(); } catch { /* already closed */ } }
    pc = null;
    if (audio) { audio.pause(); audio.srcObject = null; audio.remove(); }
    audio = null; role = null; partial = ''; fragments = [];
    speaking(false);
  }
  function stop() {
    if (!active && !pc && !channel) return;
    active = false; abort?.abort();
    const sent = send({ type: 'session.close', event_id: id() });
    for (const track of mic?.getTracks() ?? []) track.stop();
    mic = null; options.onPartial(''); speaking(false); phaseTo('stopped');
    if (sent) closeTimer = setTimeout(cleanup, CLOSE_TIMEOUT_MS);
    else cleanup();
  }
  async function start() {
    if (active) return;
    if (!options.consent) throw new Error('オンライン音声の同意が必要です。');
    if (!/^owner-v1:[a-f0-9]{64}$/u.test(options.ownerScope)) throw new Error('接続するアカウントを確認できません。');
    const PeerConnection = (browser as (Window & { RTCPeerConnection?: typeof RTCPeerConnection }) | undefined)?.RTCPeerConnection
      ?? globalThis.RTCPeerConnection;
    if (!browser || !browser.navigator.mediaDevices?.getUserMedia || !PeerConnection)
      throw new Error('このブラウザーではオンライン音声を使えません。');
    active = true; muted = false; phaseTo('preparing'); options.onNotice(EVE_LIVE_ONLINE_DISCLOSURE);
    abort = new AbortController();
    try {
      mic = await browser.navigator.mediaDevices.getUserMedia({ audio: true });
      if (!active) { cleanup(); return; }
      const peer = new PeerConnection();
      pc = peer;
      for (const track of mic.getAudioTracks()) peer.addTrack(track, mic);
      audio = browser.document.createElement('audio'); audio.autoplay = true; audio.setAttribute('playsinline', '');
      audio.setAttribute('aria-hidden', 'true'); audio.style.position = 'fixed'; audio.style.opacity = '0';
      browser.document.body.appendChild(audio);
      peer.ontrack = (trackEvent) => {
        if (!audio) return;
        audio.srcObject = trackEvent.streams[0] ?? new MediaStream([trackEvent.track]);
        void audio.play().catch(() => options.onNotice('音声を再生できません。ページ内の音声を許可してください。'));
      };
      channel = peer.createDataChannel('oai-events');
      channel.addEventListener('message', message as EventListener);
      const started = new Promise<void>((resolve, reject) => {
        resolveStarted = resolve; rejectStarted = reject;
        startTimer = setTimeout(() => reject(new Error('GPT-Live session startup timed out')), START_TIMEOUT_MS);
      });
      channel.addEventListener('close', () => { if (active) { options.onNotice('GPT-Liveとの接続が終了しました。'); stop(); } }, { once: true });
      const offer = await peer.createOffer(); await peer.setLocalDescription(offer);
      const response = await fetcher(ENDPOINT, {
        method: 'POST', credentials: 'same-origin', mode: 'same-origin', cache: 'no-store', signal: abort.signal,
        headers: { 'Content-Type': 'application/json', 'X-Rock-Owner-Scope': options.ownerScope },
        body: JSON.stringify({ sdp: peer.localDescription?.sdp ?? offer.sdp, consent: true }),
      });
      if (!response.ok) {
        const payload = await response.json().catch(() => ({})) as { error?: unknown };
        throw new Error(typeof payload.error === 'string' ? payload.error : 'オンライン音声を開始できません。');
      }
      const answer = await response.json() as { sdp?: unknown };
      if (typeof answer.sdp !== 'string' || !answer.sdp.trim()) throw new Error('GPT-Liveの接続情報を確認できませんでした。');
      await peer.setRemoteDescription({ type: 'answer', sdp: answer.sdp });
      await started;
      if (startTimer) clearTimeout(startTimer);
      startTimer = null;
    } catch (error) {
      cleanup(); active = false; phaseTo('stopped');
      options.onNotice(error instanceof Error ? error.message : 'オンライン音声を開始できませんでした。');
      throw error;
    }
  }
  function say(text: string) {
    const content = text.trim().slice(0, 2_000);
    if (content) send({ type: 'session.commentary.append', event_id: id(), delegation_id: null, content });
  }
  function hush() {
    send({ type: 'session.instructions.append', event_id: id(), delegation_id: null,
      content: 'Pause speaking now. Do not continue this answer. Resume the natural conversation when the caller speaks again.' });
    speaking(false);
  }
  function setMuted(value: boolean) {
    muted = value;
    for (const track of mic?.getAudioTracks() ?? []) track.enabled = !value;
    if (active && phase !== 'preparing') phaseTo(value ? 'muted' : 'listening');
    if (value) options.onPartial('');
  }
  return { start, stop, say, hush, setMuted };
}
