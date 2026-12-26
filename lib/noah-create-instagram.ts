/**
 * 「仕事を作る」の、インスタへ出す口・出たかを確かめる口・数字を読む口・返事を送る口（W-noah-job-create-2）。公式の口だけ。
 * 呼び方（版・URL・許可の付け方）は lib/noah-sns-instagram.ts にならう。通信は、渡された fetch だけを使う。
 * 外へ書く通信（投稿・返事）は、SNS の返事と予約投稿と同じ、任せ方の門（lib/noah-sns-trust.ts の noahSnsGate）だけを通る。読む通信は、書き込みができない。
 *
 * 公式の頁で確かめた事（2026-12-26。docs/services/noah-create-influencer.md の「公式の頁を読んだ結果」）:
 * - 出す: POST /<アカウント>/media（image_url・caption）→ GET /<入れ物>?fields=status_code → POST /<アカウント>/media_publish（creation_id）。
 * - 出す許可の名前: instagram_business_content_publish。今の IG_SCOPES には入っていない。だから、今の連携では link が missing を返し、始まらない。
 * - 1 日に出せる数: アカウント全体で、24 時間に 100 件まで（同じ頁の別の節は 50 件）。残りを読む口（content_publishing_limit）は、まだ呼んでいない。
 * - AI の表示を本文のほかに付ける欄: 有る（is_ai_generated）。ここでは、まだ送っていない。
 * 未確認（設定を開ける前に、人が確かめる）:
 * - 見られた数を読む許可の名前（instagram_business_manage_insights）と、誤りの番号の意味。
 *
 * NOAH_CREATE が on でない時と、インスタのアプリの設定が無い時は、何も送らない。
 */
import { parseNoahCreateFlag, type NoahCreateFindResult, type NoahCreateLink, type NoahCreateMade, type NoahCreateMetric, type NoahCreatePublishResult } from './noah-create.ts';
import type { NoahSnsAccountWithToken, NoahSnsConfig, NoahSnsFetch } from './noah-sns-core.ts';
import type { NoahCreateRespond } from './noah-create-reply.ts';
import { canonicalJson, sha256Hex } from './noah-connect-requirements.ts';
import { noahSnsGate, noahSnsReadOnly, type SnsTrust } from './noah-sns-trust.ts';
import { IG_GRAPH, igTimeMs, instagramAdapter, instagramReady } from './noah-sns-instagram.ts';

export const NOAH_CREATE_IG_PUBLISH_SCOPE = 'instagram_business_content_publish';
export const NOAH_CREATE_IG_INSIGHTS_SCOPE = 'instagram_business_manage_insights';

export type NoahCreateInstagramDeps = {
  config: NoahSnsConfig;
  fetch: NoahSnsFetch;
  /** 本人がつないだアカウント（鍵を開けた物）。無ければ null。 */
  account(ownerId: string): Promise<NoahSnsAccountWithToken | null>;
  /** 本人の任せ方。SNS の返事と同じ物を渡す。NOAH_TRUST が閉じている間は渡さない（その間は、芯が「たずねる」と読み、出さない。lib/noah-create-api.ts の noahCreateTrust）。 */
  trust?: SnsTrust;
  now?: () => number;
  /** 入れ物ができるのを待つ間。 */
  wait?: (ms: number) => Promise<void>;
};
type Body = Record<string, unknown> | null;
const record = (value: unknown): Body => (value && typeof value === 'object' && !Array.isArray(value) ? value as Record<string, unknown> : null);
const idOf = (value: unknown) => (typeof value === 'string' && /^[A-Za-z0-9_]{1,120}$/u.test(value) ? value : '');
const count = (value: unknown) => (typeof value === 'number' && Number.isSafeInteger(value) && value >= 0 ? value : null);
/** 許可が無い・切れた。 */
const AUTH = new Set([10, 190, 200]);
/** 呼びすぎ・相手の側の一時の誤り。 */
const RETRY = new Set([1, 2, 4, 17, 32, 613]);

export function noahCreateInstagramPorts(deps: NoahCreateInstagramDeps) {
  const now = deps.now ?? Date.now, wait = deps.wait ?? ((ms: number) => new Promise<void>((resolve) => { setTimeout(resolve, ms); }));
  const open = () => parseNoahCreateFlag(deps.config) && instagramReady(deps.config).ok;

  async function opened(ownerId: string, scope = NOAH_CREATE_IG_PUBLISH_SCOPE): Promise<{ link: NoahCreateLink; accountId: string; token: string; scopes: readonly string[] }> {
    const closed = { link: 'missing' as const, accountId: '', token: '', scopes: [] };
    if (!open()) return closed;
    const account = await deps.account(ownerId);
    if (!account || account.provider !== 'instagram' || account.ownerId !== ownerId || account.sending !== 'on') return closed;
    const token = record(account.token)?.accessToken;
    if (account.status !== 'active' || typeof token !== 'string' || !token || (account.tokenExpiresAt !== null && account.tokenExpiresAt <= now())) return { ...closed, link: 'expired' };
    if (!idOf(account.accountId) || !account.scopes.includes(scope)) return closed;
    return { link: 'linked', accountId: account.accountId, token, scopes: account.scopes };
  }
  async function call(token: string, path: string, body?: Record<string, unknown>, fetcher: NoahSnsFetch = noahSnsReadOnly(deps.fetch)): Promise<{ status: number; body: Body }> {
    const response = await fetcher(`${IG_GRAPH}/${path}`, {
      method: body ? 'POST' : 'GET', redirect: 'manual', signal: AbortSignal.timeout(15_000),
      headers: { Authorization: `Bearer ${token}`, ...(body ? { 'Content-Type': 'application/json' } : {}) },
      ...(body ? { body: JSON.stringify(body) } : {}),
    });
    let parsed: Body = null;
    try { parsed = record(await response.json()); } catch { parsed = null; }
    return { status: response.status, body: parsed };
  }
  const good = (status: number) => status >= 200 && status < 300;
  /** 断られた理由を分ける。出す最後の 1 回（final）は、相手が理由を言わない限り「分からない」にする。 */
  function failed(result: { status: number; body: Body }, final: boolean): NoahCreatePublishResult {
    const error = record(result.body?.error)?.code, number = typeof error === 'number' ? error : null;
    const code = number === null ? `http-${result.status}` : `ig-${number}`;
    if (result.status === 401 || (number !== null && AUTH.has(number))) return { ok: false, kind: 'auth', code };
    if (final && (number === null || number === 1 || number === 2 || result.status >= 500 || good(result.status))) return { ok: false, kind: 'unknown', code };
    if (result.status === 429 || result.status >= 500 || good(result.status) || (number !== null && RETRY.has(number))) return { ok: false, kind: 'retry', code };
    return { ok: false, kind: 'rejected', code };
  }

  /** 任せ方が止めた時は、まだ何も外へ出ていない。 */
  const held = (gate: ReturnType<typeof noahSnsGate>): { ok: false; kind: 'retry' | 'rejected'; code: string } | null => {
    const stopped = gate.stopped();
    return stopped && { ok: false, kind: stopped === 'stop' ? 'rejected' : 'retry', code: 'trust' };
  };

  async function publish({ ownerId, draft, stillAllowed }: { ownerId: string; draft: NoahCreateMade; stillAllowed: () => Promise<boolean> }): Promise<NoahCreatePublishResult> {
    const account = await opened(ownerId);
    if (account.link !== 'linked') return { ok: false, kind: 'auth', code: account.link };
    const image = draft.assets[0];
    // 今は、画像 1 枚の投稿だけ。
    if (draft.media.length !== 1 || draft.assets.length !== 1 || draft.media[0].kind !== 'image' || !image.startsWith('https://')) return { ok: false, kind: 'rejected', code: 'media' };
    const gate = noahSnsGate(deps.fetch, deps.trust, { ownerId, eventId: draft.postId, version: await sha256Hex(canonicalJson({ caption: draft.caption, assets: [...draft.assets] })), actions: ['post'], label: 'Instagram' });
    const write = gate.deps.outbound!('sns.post');
    let creation = '';
    // ここまでは入れ物を作るだけで、投稿は出ていない。だから、通信の失敗は、やり直してよい。
    try {
      const made = await call(account.token, `${account.accountId}/media`, { image_url: image, caption: draft.caption }, write);
      creation = good(made.status) ? idOf(made.body?.id) : '';
      if (!creation) return failed(made, false);
      let status: unknown = null;
      for (let turn = 0; turn < 3 && status !== 'FINISHED'; turn += 1) {
        if (turn) await wait(2_000);
        const ready = await call(account.token, `${creation}?fields=status_code`);
        if (!good(ready.status)) return failed(ready, false);
        status = ready.body?.status_code;
        if (status === 'ERROR' || status === 'EXPIRED') return { ok: false, kind: 'rejected', code: 'container' };
      }
      if (status !== 'FINISHED') return { ok: false, kind: 'retry', code: 'container-wait' };
      // 入れ物を待つ間に、本人が止めたかもしれない。
      if (!await stillAllowed()) return { ok: false, kind: 'retry', code: 'stopped' };
    } catch { return held(gate) ?? { ok: false, kind: 'retry', code: 'network' }; }
    try {
      const result = await call(account.token, `${account.accountId}/media_publish`, { creation_id: creation }, write);
      const externalId = good(result.status) ? idOf(result.body?.id) : '';
      return externalId ? { ok: true, externalId } : failed(result, true);
    } catch { return { ok: false, kind: 'unknown', code: 'network' }; }
  }

  /** 新しい順に 25 件を見る。since の後に、本文の違う投稿が 1 つでも有れば、「無い」と言い切らない。 */
  async function find({ ownerId, draft, since }: { ownerId: string; draft: NoahCreateMade; since: number }): Promise<NoahCreateFindResult> {
    const account = await opened(ownerId);
    if (account.link !== 'linked') return { found: 'unknown' };
    const result = await call(account.token, `${account.accountId}/media?fields=id,caption,timestamp&limit=25`);
    if (!good(result.status) || !Array.isArray(result.body?.data)) return { found: 'unknown' };
    // 時計のずれの分（1 分）だけ、前から見る。時刻が読めない物は、後の物として扱う。
    const recent = result.body.data.map(record).filter((item) => { const at = igTimeMs(item?.timestamp); return !at || at >= since - 60_000; });
    const match = recent.find((item) => item?.caption === draft.caption && idOf(item?.id));
    if (match) return { found: true, externalId: idOf(match.id) };
    return recent.length ? { found: 'unknown' } : { found: false };
  }

  async function read({ ownerId, posts }: { ownerId: string; posts: readonly { postId: string; externalId: string }[] }): Promise<NoahCreateMetric[]> {
    const account = await opened(ownerId);
    if (account.link !== 'linked') throw new Error('noah_create_link');
    const me = await call(account.token, 'me?fields=followers_count');
    const followers = good(me.status) ? count(me.body?.followers_count) : null;
    const metrics: NoahCreateMetric[] = [];
    for (const { postId, externalId } of posts) {
      let views: number | null = null;
      if (account.scopes.includes(NOAH_CREATE_IG_INSIGHTS_SCOPE) && idOf(externalId)) {
        const result = await call(account.token, `${externalId}/insights?metric=views`).catch(() => null);
        const row = result && good(result.status) && Array.isArray(result.body?.data) ? record(result.body.data[0]) : null;
        views = count(record(Array.isArray(row?.values) ? row.values[0] : null)?.value);
      }
      metrics.push({ postId, views, followers });
    }
    return metrics;
  }

  /**
   * 返事を送る。URL と形は、今ある instagramAdapter.send のまま使う。許可は、コメントの返事と DM で別。
   * 誤りの番号の分け方は failed と同じ。返事が無い・番号が無い時は「分からない」にして、送り直さない。
   */
  const reply: NoahCreateRespond['send'] = async ({ ownerId, event, action, text, stillAllowed }) => {
    const opening = await opened(ownerId, action === 'reply' ? 'instagram_business_manage_comments' : 'instagram_business_manage_messages');
    const account = opening.link === 'linked' ? await deps.account(ownerId) : null;
    if (!account) return { ok: false, kind: 'auth', code: opening.link };
    // ほかのアカウントに届いた物には返さない。鍵を読む間に、つなぎ直されていないかも見る。
    if (event.provider !== 'instagram' || event.accountId !== account.accountId || account.accountId !== opening.accountId) return { ok: false, kind: 'rejected', code: 'account' };
    const window = instagramAdapter.canSend(action, event, now());
    if (!window.ok) return { ok: false, kind: 'rejected', code: window.reason };
    if (!await stillAllowed()) return { ok: false, kind: 'rejected', code: 'stopped' };
    // DM の番号は長く、任せ方の鍵に入らない事があるので、指紋にする。
    const gate = noahSnsGate(deps.fetch, deps.trust, { ownerId, eventId: await sha256Hex(event.eventKey), version: await sha256Hex(text), actions: [action], label: 'Instagram' });
    try {
      const sent = await instagramAdapter.send({ action, account, event, text }, gate.deps);
      if (sent.ok) return sent;
      const stopped = held(gate);
      if (stopped) return stopped;
      const number = /^ig-(\d+)$/u.exec(sent.code);
      return failed({ status: sent.status, body: number ? { error: { code: Number(number[1]) } } : null }, true);
    } catch { return held(gate) ?? { ok: false, kind: 'unknown', code: 'network' }; }
  };

  /** つなぎ直すと、アカウントの revision が進む。鍵は入れない。 */
  async function linkMark(ownerId: string): Promise<string | null> {
    const account = open() ? await deps.account(ownerId) : null;
    return account ? `${account.accountId}:${account.revision}` : null;
  }

  return { link: async (ownerId: string) => (await opened(ownerId)).link, linkMark, publish, find, read, reply };
}
