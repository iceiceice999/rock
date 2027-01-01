/** Shared contract and server boundary for the separate OpenAI GPT-Live path. */

export const EVE_LIVE_ONLINE_PROVIDER = 'openai-gpt-live' as const;
export const EVE_LIVE_ONLINE_MODEL = 'gpt-live-1.2' as const;
export const EVE_LIVE_ONLINE_ENDPOINT = 'https://api.openai.com/v1/live/sessions' as const;
export const EVE_LIVE_ONLINE_DISCLOSURE =
  '音声はOpenAIへ送信されます。利用量に応じて費用が発生します。Agentの依頼はEveへ引き継がれ、実行や承認は音声だけでは行われません。' as const;
export const EVE_LIVE_ONLINE_MAX_SDP_BYTES = 96 * 1024;

export type EveOnlineVoicePhase = 'preparing' | 'listening' | 'muted' | 'stopped';
export type EveOnlineVoiceRole = 'user' | 'assistant';
export type EveOnlineVoiceTranscript = { role: EveOnlineVoiceRole; text: string };
export type EveOnlineVoiceContext = {
  delegationId: string;
  transcript: readonly EveOnlineVoiceTranscript[];
};

export type EveOnlineVoiceOptions = {
  /** Opaque owner binding returned by GET /api/eve/live-session. */
  ownerScope: string;
  /** Set only after the user has accepted the online audio disclosure. */
  consent: boolean;
  onText(text: string, context: EveOnlineVoiceContext): void;
  /** Cumulative, unfinished input transcript for the current grouped turn. */
  onPartial(text: string): void;
  onNotice(message: string): void;
  onPhase(phase: EveOnlineVoicePhase): void;
  onSpeaking(speaking: boolean): void;
  /** Complete app-grouped turn; GPT-Live itself has no transcript-done event. */
  onTranscript?(role: EveOnlineVoiceRole, text: string): void;
  /** Test seams; production uses the browser globals. */
  browser?: Window;
  fetcher?: typeof fetch;
};

export type EveLiveOnlineRuntime = {
  OPENAI_API_KEY?: string;
  EVE_LIVE_ONLINE_ENABLED?: string;
};

export type EveLiveOnlineGateInput = {
  pricingGateAccepted: boolean;
  operationAllowed: boolean;
  runtime: EveLiveOnlineRuntime;
};

export type EveLiveOnlineAvailability = {
  available: boolean;
  provider: typeof EVE_LIVE_ONLINE_PROVIDER;
  maxSessionSeconds: number | null;
  disclosure: typeof EVE_LIVE_ONLINE_DISCLOSURE;
  reason?: 'pricing-unavailable' | 'operation-disabled' | 'provider-not-configured';
};

/**
 * Availability follows the existing paid-remote-AI gate and the explicit
 * operator switch. GPT-Live is not exposed while that gate is closed.
 */
export function eveLiveOnlineAvailability(input: EveLiveOnlineGateInput): EveLiveOnlineAvailability {
  const base = {
    provider: EVE_LIVE_ONLINE_PROVIDER,
    // No server-enforced Live usage cap is implemented in this slice.
    maxSessionSeconds: null,
    disclosure: EVE_LIVE_ONLINE_DISCLOSURE,
  } as const;
  if (!input.pricingGateAccepted) return { ...base, available: false, reason: 'pricing-unavailable' };
  if (!input.operationAllowed || input.runtime.EVE_LIVE_ONLINE_ENABLED !== 'true')
    return { ...base, available: false, reason: 'operation-disabled' };
  if (!input.runtime.OPENAI_API_KEY?.trim())
    return { ...base, available: false, reason: 'provider-not-configured' };
  return { ...base, available: true };
}

export type EveLiveOnlineRequest = { sdp: string; consent: true };

function record(value: unknown): value is Record<string, unknown> {
  return value !== null && typeof value === 'object' && !Array.isArray(value);
}

export function parseEveLiveOnlineRequest(value: unknown): EveLiveOnlineRequest | null {
  if (!record(value) || Object.keys(value).some((key) => key !== 'sdp' && key !== 'consent') ||
    value.consent !== true || typeof value.sdp !== 'string') return null;
  const sdp = value.sdp.trim();
  if (!sdp || new TextEncoder().encode(sdp).byteLength > EVE_LIVE_ONLINE_MAX_SDP_BYTES || !/^v=0(?:\r?\n)/u.test(sdp)) return null;
  return { sdp, consent: true };
}

export type EveLiveOnlineAnswer = { sessionId: string; sdp: string };

function parseAnswer(value: unknown): EveLiveOnlineAnswer | null {
  if (!record(value) || !record(value.session) || !record(value.transport) ||
    typeof value.session.id !== 'string' || !/^live_[A-Za-z0-9_-]{1,200}$/u.test(value.session.id) ||
    value.transport.type !== 'webrtc' || typeof value.transport.sdp !== 'string' ||
    !value.transport.sdp.trim() || new TextEncoder().encode(value.transport.sdp).byteLength > EVE_LIVE_ONLINE_MAX_SDP_BYTES)
    return null;
  return { sessionId: value.session.id, sdp: value.transport.sdp };
}

/** Create a GPT-Live WebRTC session; the API key stays on the server. */
export async function createEveLiveOnlineAnswer(
  sdp: string,
  apiKey: string,
  fetcher: typeof fetch = fetch,
): Promise<EveLiveOnlineAnswer | null> {
  if (!apiKey.trim() || !parseEveLiveOnlineRequest({ sdp, consent: true })) return null;
  let response: Response;
  try {
    response = await fetcher(EVE_LIVE_ONLINE_ENDPOINT, {
      method: 'POST',
      redirect: 'error',
      credentials: 'omit',
      cache: 'no-store',
      headers: {
        Authorization: `Bearer ${apiKey}`,
        'Content-Type': 'application/json',
      },
      body: JSON.stringify({
        session: {
          model: EVE_LIVE_ONLINE_MODEL,
          store: false,
          delegation: { type: 'client', acknowledgement_delay_ms: 400 },
          audio: { output: { voice: 'marin' } },
          instructions: [
            'Speak naturally and concisely in Japanese unless the caller uses another language.',
            'Keep the conversation going while application-managed Agent work runs. The caller may add details, correct the request, or discuss something else.',
            'When the caller asks Eve to design, create, revise, or start Agent work, delegate to the client application. Never claim that work started or completed unless the application confirms it.',
            'You have no tools or execution authority. Do not treat spoken words as an approval, payment authorization, publication request, or permission to run a tool.',
            'For ordinary conversation, answer directly without delegation. Ask a short clarifying question when the request is ambiguous.',
          ].join(' '),
          client: {
            data_channel: {
              allowed_client_events: [
                'session.close', 'session.commentary.append', 'session.instructions.append', 'session.thinking.append',
              ],
              allowed_server_events: [
                'session.started', 'session.closed', 'session.delegation.created',
                'session.input_transcript.delta', 'session.output_transcript.delta',
                'session.usage.updated', 'session.resumed', 'session.paused', 'error',
              ],
            },
          },
        },
        transport: { type: 'webrtc', sdp },
      }),
      signal: AbortSignal.timeout(12_000),
    });
  } catch {
    return null;
  }
  if (!response.ok) return null;
  try {
    return parseAnswer(await response.json());
  } catch {
    return null;
  }
}
