/**
 * ほかの人の端末にあるモデルに、計算を頼む芯（R-eve-local-llm-03、W-eve-local-llm-2 の段 4）。
 * モデルは受け取らない。頼む側の取り込みは 0。
 * ここは通信も保存もしない。送り手（ask）と記録（ledger）は、呼ぶ側が渡す。本物の送り手は、まだどこにもつないでいない。
 * 開ける前の条件は toolkits/noah-llm-trial/README.md の末尾。
 */
import { jstDayKey } from './noah-compute-pool-config.ts';
import { looksLikeNoahSecret } from './noah-connect-requirements.ts';
import { NOAH_MODELS, NOAH_PHONE_MODELS, isNoahUnfilteredModelName } from './noah-model-catalog.mjs';
import { createSha256 } from './noah-model-fetch.mjs';
import { noahNeedIsCrisis, noahNeedIsSensitive } from './noah-need-concepts.ts';

/** どれも候補（変えるのは本人）。perDay は、1 人が 1 日（日本の日付）に頼める数。 */
export const PEER_COMPUTE_LIMITS = Object.freeze({ perDay: 20, promptChars: 1_000, answerChars: 2_000, timeoutMs: 60_000 });

/** 作業票 182 の測定を本人が見て、試すと決めた印。見て止めると決めた時は 'stop'。 */
export type PeerTrialReview = { task: 182; decision: 'try' | 'stop'; reviewedAt: number };
export type PeerComputeGate = { env: Record<string, string | undefined>; review: PeerTrialReview | null };

/** 設定は既定で閉じる。仮の決め: 設定が開いていても、本人が測定を見て「試す」と決めた印が無い間は頼まない。 */
export function peerComputeClosed(gate: PeerComputeGate, now: number): 'closed' | 'not-reviewed' | null {
  if (gate.env.EVE_PEER_COMPUTE !== 'on') return 'closed';
  const review = gate.review;
  return review?.task === 182 && review.decision === 'try' && review.reviewedAt > 0 && review.reviewedAt <= now ? null : 'not-reviewed';
}

// 仮の決め: 下の言葉と形は小さい守り。迷う物は頼まない側に倒す（ふつうの質問も断る事がある。その時は本人の端末で動かす）。
const INVISIBLE = /[\p{Cf}\p{Mn}]/gu;
/** メール・アカウント名・リンク（リンクには鍵や名前が入る事がある）。 */
const CONTACT = /@[\p{L}\p{N}_]|https?:|www\.|[a-z0-9-]+\.(?:com|net|org|io|jp|si|ai|dev|app|co|me)(?![a-z0-9])/iu;
/** 7 個以上続く数字（郵便番号・電話・口座・カード・生年月日）。間の区切りは数えない。 */
const LONG_NUMBER = /(?:\d[\s\p{Pd}ー()+./・]*){7,}/u;
const PRIVATE_WORD = /氏名|本名|(?:私|僕|俺)の名前|名前は|住所|〒|丁目|番地|[都道府県]\p{L}{1,8}[市区町村郡]|電話番号|生年月日|誕生日|個人番号|マイナンバー|免許証|パスポート|保険証|口座|カード番号|個人情報|名簿|顧客(?:情報|データ)|カルテ|my name is|date of birth|home address|passport|bank account|credit card/iu;
const SECRET_WORD = /パスワード|暗証|認証(?:番号|コード)|確認コード|ワンタイム|秘密|シードフレーズ|復元フレーズ|api\s?キー|トークン|社外秘|機密|極秘|内緒|pass(?:word|code|phrase)|secret|api[\s_-]?key|(?:access|refresh)[\s_-]?token|private[\s_-]?key|seed[\s_-]?phrase|confidential|-----BEGIN/iu;
/** 呼び名の付いた人の名前。「皆さん」「お客様」「仕様」「様子」などは名前と見ない。 */
const NAMED_PERSON = /[\p{Script=Han}\p{Script=Katakana}ーa-z](?<![皆客])\s?(?:さん|ちゃん|くん|(?<![仕模多同異有])様(?![子々式態相])|氏)|\b(?:mr|mrs|ms|dr)\.?\s+[a-z]/iu;
const OWN_LIFE = /私|僕|俺|自分|うち|わたし|ぼく|おれ|妻|夫|彼氏|彼女|母|父|息子|娘|子ども|子供|兄|弟|姉|妹|家族|友達|友人|同僚|上司|\b(?:i|i'm|my|me|we|our)\b/iu;

const plain = (text: string) => text.normalize('NFKC').replace(INVISIBLE, '');
const squeezed = (text: string) => plain(text).toLowerCase().replace(/\s/gu, '');

/** 頼む文に、個人の情報と秘密らしい物があるか。privateWords は、本人の名前など、呼ぶ側が知っている言葉。読めなかった時は null を渡す（頼まない）。 */
export function peerPromptProblem(prompt: string, privateWords: readonly string[] | null): 'empty' | 'too-long' | 'personal' | 'secret' | null {
  if (!prompt.trim()) return 'empty';
  if (prompt.length > PEER_COMPUTE_LIMITS.promptChars) return 'too-long';
  const text = plain(prompt), tight = squeezed(prompt);
  if (looksLikeNoahSecret(prompt) || looksLikeNoahSecret(text) || SECRET_WORD.test(text) || SECRET_WORD.test(tight)) return 'secret';
  if (privateWords === null || privateWords.some(word => squeezed(word) && tight.includes(squeezed(word)))) return 'personal';
  if (CONTACT.test(text) || LONG_NUMBER.test(text) || PRIVATE_WORD.test(text) || PRIVATE_WORD.test(tight) || NAMED_PERSON.test(text)) return 'personal';
  return noahNeedIsCrisis(text) || (OWN_LIFE.test(text) && noahNeedIsSensitive(text)) ? 'personal' : null;
}

type PeerModel = { id: string; digest: string; unfiltered?: boolean };
/** 台帳にあり、無検閲でないモデルだけ。 */
export function peerModel(modelId: string): { ok: true; model: PeerModel } | { ok: false; reason: 'model-not-listed' | 'model-unfiltered' } {
  if (isNoahUnfilteredModelName(modelId)) return { ok: false, reason: 'model-unfiltered' };
  const listed: readonly PeerModel[] = [...NOAH_MODELS, ...NOAH_PHONE_MODELS];
  const model = listed.find(row => row.id === modelId);
  if (!model) return { ok: false, reason: 'model-not-listed' };
  return model.unfiltered ? { ok: false, reason: 'model-unfiltered' } : { ok: true, model };
}

export type PeerDevice = { deviceId: string; modelId: string; modelDigest: string };
/** 相手へ渡すのは、これだけ。頼んだ人が誰かは渡さない。 */
export type PeerAsk = { requestId: string; modelId: string; modelDigest: string; prompt: string; maxChars: number };
export type PeerReply = { requestId: string; modelDigest: string; text: string };
/** 相手の端末が途中で切れた時に、送り手が投げる。ほかの失敗（断られたなど）では、別の端末へ頼み直さない。 */
export class PeerCutError extends Error {}

type PeerFailure = 'peer-cut' | 'peer-failed' | 'bad-answer' | 'stopped' | 'closed' | 'not-reviewed';
export type PeerLedgerRow = { requestId: string; inputSha256: string; day: string } &
  ({ state: 'asking' } | { state: 'done'; answer: string } | { state: 'failed'; reason: PeerFailure });
export type PeerComputePorts = {
  /** 送る直前に毎回読む。頼み直す前に設定が閉じられたら、そこで止まる。 */
  gate: () => PeerComputeGate;
  ask: (deviceId: string, ask: PeerAsk, signal: AbortSignal) => Promise<PeerReply>;
  /** 1 人分の記録を、ほかの書き込みを間に入れずに、読んで書き換える。change は通信しない。行を消すと同じ番号をまた数えてしまうので、消さない。 */
  ledger: { update<T>(owner: string, change: (rows: readonly PeerLedgerRow[]) => { rows: readonly PeerLedgerRow[]; result: T }): Promise<T> };
  now?: () => number;
};

export type PeerComputeRefusal = PeerFailure | 'bad-request' | 'empty' | 'too-long' | 'personal' | 'secret' | 'model-not-listed' | 'model-unfiltered' | 'no-peer' | 'daily-limit' | 'asking' | 'other-input';
/** draft: 答えは、ほかの人の端末から来た下書き。合格でも、命令でもない。 */
export type PeerComputeResult = { ok: true; answer: string; draft: true } | { ok: false; reason: PeerComputeRefusal };

const REQUEST_ID = /^[0-9a-f]{8}(?:-[0-9a-f]{4}){3}-[0-9a-f]{12}$/u;
const no = (reason: PeerComputeRefusal): PeerComputeResult => ({ ok: false, reason });
const answered = (row: PeerLedgerRow): PeerComputeResult =>
  row.state === 'done' ? { ok: true, answer: row.answer, draft: true } : no(row.state === 'failed' ? row.reason : 'asking');

async function askOnce(ask: PeerComputePorts['ask'], deviceId: string, body: PeerAsk, signal: AbortSignal | undefined, timeoutMs: number): Promise<PeerReply> {
  const cut = new AbortController();
  let stop = () => {};
  const ended = new Promise<never>((_, fail) => { stop = () => { cut.abort(); fail(new PeerCutError('cut')); }; });
  const timer = setTimeout(stop, timeoutMs);
  signal?.addEventListener('abort', stop, { once: true });
  try { return await Promise.race([ask(deviceId, body, cut.signal), ended]); }
  finally { clearTimeout(timer); signal?.removeEventListener('abort', stop); }
}

/**
 * 短い答えを 1 回頼む。同じ番号（requestId。UUID）は 1 回だけ数え、2 回目からは送らずに同じ結果を返す。
 * 相手が切れた時だけ、同じ番号で別の端末へ 1 回頼み直す。仮の決め: 失敗した依頼も、頼んだ数に入れる。結果が分からないままの番号は、送り直さない。
 */
export async function askPeerCompute(input: {
  owner: string; requestId: string; prompt: string; privateWords: readonly string[] | null; modelId: string;
  peers: readonly PeerDevice[]; signal?: AbortSignal; timeoutMs?: number;
}, ports: PeerComputePorts): Promise<PeerComputeResult> {
  const now = ports.now ?? Date.now, { owner, requestId, prompt } = input;
  const closed = peerComputeClosed(ports.gate(), now());
  if (closed) return no(closed);
  if (!owner || !REQUEST_ID.test(requestId)) return no('bad-request');
  const problem = peerPromptProblem(prompt, input.privateWords);
  if (problem) return no(problem);
  const listed = peerModel(input.modelId);
  if (!listed.ok) return no(listed.reason);
  if (input.signal?.aborted) return no('stopped');
  const { id: modelId, digest: modelDigest } = listed.model;
  const devices = [...new Set(input.peers.filter(peer => peer.modelId === modelId && peer.modelDigest === modelDigest).map(peer => peer.deviceId))].slice(0, 2);

  const inputSha256 = createSha256().update(new TextEncoder().encode(JSON.stringify([modelId, prompt]))).hex(), day = jstDayKey(now());
  const row = { requestId, inputSha256, day };
  const before = await ports.ledger.update<PeerComputeResult | null>(owner, rows => {
    const same = rows.find(item => item.requestId === requestId);
    if (same) return { rows, result: same.inputSha256 === inputSha256 ? answered(same) : no('other-input') };
    if (!devices.length) return { rows, result: no('no-peer') };
    if (rows.filter(item => item.day === day).length >= PEER_COMPUTE_LIMITS.perDay) return { rows, result: no('daily-limit') };
    return { rows: [...rows, { ...row, state: 'asking' }], result: null };
  });
  if (before) return before;

  let end: PeerLedgerRow = { ...row, state: 'failed', reason: 'peer-cut' };
  for (const deviceId of devices) {
    const shut = input.signal?.aborted ? 'stopped' : peerComputeClosed(ports.gate(), now());
    if (shut) { end = { ...row, state: 'failed', reason: shut }; break; }
    try {
      const reply = await askOnce(ports.ask, deviceId, { requestId, modelId, modelDigest, prompt, maxChars: PEER_COMPUTE_LIMITS.answerChars }, input.signal, input.timeoutMs ?? PEER_COMPUTE_LIMITS.timeoutMs);
      const good = reply?.requestId === requestId && reply.modelDigest === modelDigest && typeof reply.text === 'string' &&
        reply.text.trim() !== '' && reply.text.length <= PEER_COMPUTE_LIMITS.answerChars;
      end = good ? { ...row, state: 'done', answer: reply.text } : { ...row, state: 'failed', reason: 'bad-answer' };
      break;
    } catch (error) {
      if (input.signal?.aborted) { end = { ...row, state: 'failed', reason: 'stopped' }; break; }
      if (!(error instanceof PeerCutError)) { end = { ...row, state: 'failed', reason: 'peer-failed' }; break; }
    }
  }
  await ports.ledger.update(owner, rows => ({ rows: rows.map(item => item.requestId === requestId ? end : item), result: null }));
  return answered(end);
}
