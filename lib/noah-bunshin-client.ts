import { useEffect, useRef, useState } from 'react';
import { OWNER_SCOPE_HEADER } from './owner-intent.ts';
import { NOAH_BUNSHIN_MESSAGES } from './noah-i18n-bunshin.ts';
import type { BunshinDecision, BunshinFreshness, BunshinGateTopic, BunshinProvisionalState, BunshinStatementKind, BunshinTopic, BunshinVerdict } from './noah-bunshin.ts';

export type BunshinPairView = {
  id: string; side: 'owner' | 'asker'; state: 'active' | 'invited' | 'ended'; label: string; expiresAt: number; revision: number;
};
type SourceResult = { state: 'pending' | 'done' | 'empty' | 'failed' | 'duplicate'; statements: number; droppedLines: number;
  points?: { added: number; updated: number; removed: number; left: number } };
type EvidenceView = { quote: string; saidAt: number; freshness: BunshinFreshness };
type StatementView = { id: string; text: string; kind: BunshinStatementKind; saidAt: number; revision: number };
export type CandidateView = StatementView & { reading?: string | null; batch?: { conversation: string; day: string } | null };
type RateView = { samples: number; hits: number; rate: number | null };
type QuestionView = { id: string; pairId: string; label: string; topic: BunshinTopic; question: string; undo: string | null; revision: number };
export type WaitingQuestion = QuestionView & { predicted: { kind: BunshinDecision['kind']; value: 'ok' | 'no' | null }; quotes: EvidenceView[] };
export type AskedQuestion = QuestionView & {
  createdAt: number; state: string; shadow: boolean; answer: { kind: BunshinDecision['kind']; value: 'ok' | 'no' | null; reasonText: string; quotes?: EvidenceView[]; wordsUntil?: number | null; validUntil?: number | null; expired?: boolean };
  ownerVerdict: BunshinVerdict | null; ownerNote: string | null; askExpiresAt: number | null;
  revokeUntil?: number | null; undoState?: UndoState; undoNote?: string | null;
};
export type GivenQuestion = Omit<QuestionView, 'pairId' | 'undo'> & {
  value: 'ok' | 'no'; ownerVerdict: BunshinVerdict | null; createdAt: number; validUntil: number; seenAt: number | null;
};
type UndoState = 'needed' | 'undone' | 'cannot' | null;
export type ProvisionalQuestion = Omit<QuestionView, 'pairId'> & {
  state: BunshinProvisionalState; revokeUntil: number; seenAt: number | null; undoState: UndoState; undoNote: string | null;
};
type OwnerView = {
  answerAvailable?: boolean; answerDecided?: boolean; provisionalAvailable?: boolean; answerProvisional?: boolean; revokeWindowMs?: number;
  gates?: {
    topic: BunshinGateTopic; decided: boolean; provisional?: boolean; revision: number;
    decidedReason: 'owner' | 'auto_miss' | null; provisionalReason?: 'owner' | 'auto_miss' | 'auto_undo' | null;
    early?: boolean; earlyAvailable?: boolean;
  }[];
  given?: GivenQuestion[]; provisionals?: ProvisionalQuestion[];
  state: 'on' | 'resting' | 'frozen'; restReason: string | null; revision: number; minRate: number;
  candidates: CandidateView[]; statements: (StatementView & { freshness: BunshinFreshness; audience: string[]; privateForced: boolean; dictionary?: boolean })[];
  counts: { active: number; held: number; aging: number; stale: number };
  check: { id: string; kind: 'aging' | 'conflict'; text: string; saidAt: number; otherText: string | null; otherSaidAt: number | null; revision: number } | null;
  lag: { count: number; medianMs: number | null; p95Ms: number | null };
  rates: { topic: BunshinTopic; decided: RateView; provisional: RateView; overAsk: number }[];
  dictionary?: { count: number; waiting: number; madeAt: number };
  wordsUntil?: number | null; waiting: WaitingQuestion[]; lastSource?: SourceResult | null;
};
export type BunshinView = {
  open: true; ownerScope: string; pairs: BunshinPairView[]; asked: AskedQuestion[]; me: OwnerView | null;
  limits: { sourceChars: number; questionChars: number; undoChars: number; noteChars: number; labelChars: number };
};
type PostBody = Record<string, unknown> & { action: string };
type Receipt = { id: string; repeated: boolean };
type BunshinReply = Omit<BunshinView, 'asked'> & { asked?: AskedQuestion[] | Receipt; inviteCode?: string; ingest?: SourceResult };

async function parse(response: Response) {
  return await response.json().catch(() => null) as (BunshinReply & { error?: string }) | null;
}

export async function readBunshin(): Promise<BunshinView | null> {
  const response = await fetch('/api/noah/bunshin', { cache: 'no-store', signal: AbortSignal.timeout(15_000) });
  const value = await parse(response);
  if (!response.ok || value?.open !== true || typeof value.ownerScope !== 'string' || !value.ownerScope.trim() || !value.limits || !Array.isArray(value.pairs)) return null;
  return { ...value, asked: Array.isArray(value.asked) ? value.asked : [] };
}

export async function postBunshin(ownerScope: string, body: PostBody): Promise<BunshinReply> {
  const response = await fetch('/api/noah/bunshin', {
    method: 'POST', cache: 'no-store', headers: { 'Content-Type': 'application/json', [OWNER_SCOPE_HEADER]: ownerScope },
    body: JSON.stringify(body), signal: AbortSignal.timeout(20_000),
  });
  const value = await parse(response);
  if (!response.ok || value?.open !== true) {
    const error = value?.error;
    throw new Error(error && Object.hasOwn(NOAH_BUNSHIN_MESSAGES, error) ? error : '分身を保存できません。');
  }
  if (value.ownerScope !== ownerScope) throw new Error('アカウントが変わりました。読み直してください。');
  return value;
}

/** 発言の辞書から作ったファイルを読む。形が違う物は null。中身の確かめは、入口がする。 */
export function readBunshinPoints(text: string): Record<string, unknown>[] | null {
  try {
    const value = JSON.parse(text) as { requests?: unknown } | null;
    const rows = Array.isArray(value?.requests) ? value.requests as (Record<string, unknown> | null)[] : [];
    return rows.length && rows.every((row) => row?.action === 'ingest' && Array.isArray(row.points) && Array.isArray(row.ids))
      ? rows as Record<string, unknown>[] : null;
  } catch { return null; }
}

/** まとめて確かめる候補を、会話ごとか日付ごとに分ける。新しい日が先。 */
export function bunshinBatches(rows: CandidateView[], by: 'conversation' | 'day') {
  const groups = new Map<string, { key: string; day: string; rows: CandidateView[] }>();
  for (const row of rows) {
    if (!row.batch) continue;
    const key = row.batch[by];
    const group = groups.get(key) ?? { key, day: row.batch.day, rows: [] };
    group.rows.push(row);
    if (row.batch.day > group.day) group.day = row.batch.day;
    groups.set(key, group);
  }
  return [...groups.values()].sort((a, b) => b.day.localeCompare(a.day));
}

export function useBunshin() {
  const [view, setView] = useState<BunshinView | null>(null);
  const [pending, setPending] = useState(false);
  const [error, setError] = useState('');
  const inFlight = useRef(false);
  const generation = useRef(0);

  useEffect(() => {
    const version = ++generation.current;
    const timer = setTimeout(() => {
      void readBunshin().then((value) => { if (generation.current === version) setView(value); }).catch(() => undefined);
    }, 0);
    return () => { generation.current = version + 1; clearTimeout(timer); };
  }, []);

  async function send(body: PostBody) {
    if (!view || inFlight.current) return null;
    const version = generation.current;
    inFlight.current = true;
    setPending(true);
    setError('');
    try {
      const next = await postBunshin(view.ownerScope, body);
      if (generation.current !== version) return null;
      if (Array.isArray(next.asked)) setView({ ...next, asked: next.asked });
      else {
        const nextView = await readBunshin().catch(() => null);
        if (generation.current !== version) return null;
        if (nextView?.ownerScope === view.ownerScope) setView(nextView);
        else if (nextView) setView(null);
      }
      return next;
    } catch (reason) {
      if (generation.current === version) setError(reason instanceof Error ? reason.message : '分身を保存できません。');
      return null;
    } finally {
      inFlight.current = false;
      if (generation.current === version) setPending(false);
    }
  }

  return { view, pending, error, send };
}

/** 言った日。辞書の日付は日本時間の 0 時なので、端末の時間帯に関係なく、日本の日付で出す。 */
export function bunshinSaidDate(value: number, locale: string) {
  return new Date(value).toLocaleDateString(locale, { timeZone: 'Asia/Tokyo' });
}

/** 「12/23」の形。今年でない日は、年も出す。日付と年は、日本の日付で見る。 */
export function bunshinWordsDate(value: number, locale: string, now = Date.now()) {
  const year = (time: number) => new Date(time).toLocaleDateString('en', { timeZone: 'Asia/Tokyo', year: 'numeric' });
  return new Date(value).toLocaleDateString(locale, { timeZone: 'Asia/Tokyo', month: 'numeric', day: 'numeric',
    ...(year(value) === year(now) ? {} : { year: 'numeric' }) });
}

export const bunshinTopicLabel: Record<BunshinTopic, string> = {
  work: '作業を進める', plan: '順番を決める', publish: '外に出す・人に送る',
  money: 'お金', contract: '契約・約束・人', irreversible: '取り返しのつかない事',
};
export const bunshinKindLabel: Record<BunshinStatementKind, string> = { decision: '決めた事', boundary: '止める事', preference: '好みや考え' };
export const bunshinFreshnessLabel: Record<BunshinFreshness, string> = { fresh: '新しい', aging: '古くなりかけ', stale: '古い' };
