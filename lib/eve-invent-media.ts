/** 許諾のある発言を端末で照合する。本文を運転の入力や命令にしない。 */
import { eveDemandLedger, eveExpectedProfit, type EveDemand } from './eve-demand.ts';
import { INVENT_RUN_PROBLEM_MAX, inventIdeas, inventNext, inventPick, inventRunnable, type InventIdea } from './eve-invent.ts';
import { EVE_INVENT_OUTCOME, eveInventResult, type EveInventResult } from './eve-invent-result.ts';

export type MediaGrant = { reference: string; expires: string; analyze: true; derive: true; transcribe?: true; revoked?: boolean };
export type MediaSource = {
  url: string; speaker: string; capturedAt: string; grant: MediaGrant; format: 'article' | 'vtt' | 'audio'; text: string;
};
export type MediaCheck = {
  problem: string; key: string; quote: string; source: string; capturedAt: string; reference: string; position: string; speaker: string; independent: true;
  counterexample: string; verdict: 'reject' | 'reviewed'; demand?: EveDemand;
  costs?: { delivery: number; acquisition: number; refunds: number; compute: number; minutes: number; perMinute: number };
};
export type MediaOutcome = { problem: string; key: string; result: EveInventResult };
export type MediaPacket = { sources: MediaSource[]; checks?: MediaCheck[]; results?: MediaOutcome[] };
type Cue = { quote: string; position: string; speaker: string };
type Evidence = Cue & { url: string; capturedAt: string; grant: MediaGrant; format: MediaSource['format'] };
type Signal = { problem: string; hint: string; kind: '仕組み' | '変化' | '困りごと'; evidence: Evidence[] };
type Verified = Parameters<typeof inventIdeas>[1];

const patterns: [RegExp, string, string][] = [
  [/転記|二重入力|手入力|手打ち|写し直|复制粘贴|重複輸入|重复录入|手工录入|manual data entry|re-?typing|copy and paste/iu, '同じ情報を何度も入力する手間と転記ミス', '元の列を一度だけ対応づけ、入力後の差分だけ確認する'],
  [/在庫|欠品|入荷|库存|庫存|缺货|缺貨|inventory|stockouts?/iu, '在庫の変化を見逃して欠品する', '補充が要る品目だけを抽出し、発注前に人が確かめる'],
  [/問い合わせ|問合せ|同じ質問|客服|反复解答|重複回答|customer support|same questions/iu, '同じ問い合わせに毎回答えるため返事が遅れる', '定型の質問と例外を分け、判断が必要な分だけ人に渡す'],
  [/引き継|引継|属人|交接|新人培训|新人訓練|onboarding|handoffs?/iu, '担当者が替わると引き継ぎ手順が抜ける', '作業を手順に分け、完了の証拠と未処理の例外をまとめる'],
  [/締切|締め切り|期限|到期|逾期|deadlines?/iu, '期限の変更を見逃して手続きが遅れる', '変更の前後を比べ、対応が必要な期日だけを知らせる'],
  [/見積|見積もり|相見積|报价|報價|quotations?/iu, '見積の条件がばらばらで費用を比べられない', '数量、単位、除外条件をそろえて差額を計算する'],
  [/予約|無断キャンセル|预约|預約|bookings?|appointments?/iu, '予約の変更が一覧に反映されず対応が重なる', '予約と変更の差分だけを並べて空き枠を再計算する'],
  [/解約|退会|離脱|流失|退訂|churn|cancellation/iu, '利用者が離れる理由をつかめない', '解約前に止まった手順を比較し、改善後の継続率を測る'],
  [/返品|返金|退货|退款|退貨|refunds?/iu, '返品の理由がばらばらで商品説明のミスが残る', '購入時の期待と返品理由を照合して改善箇所を絞る'],
  [/翻訳|多言語|多語言|翻译|translation/iu, '海外向けの説明を更新するたびに訳の差が出る', '更新があった箇所だけを抽出し、数値と単位を照合する'],
  [/書類|申請|稟議|表单|表單|paperwork|forms?/iu, '申請の書類を毎回一から作り直す', '必須項目と例外を分け、抜けた欄だけを点検する'],
];
// 振り返りには決まった課題だけを返す。入力された自由文を履歴から返さない。
export const mediaKnownProblem = (problem: string) => patterns.some(([, title]) =>
  ['', '店で', '会社で', '学校で', '編集部で'].some(prefix => prefix + title === problem));

const pain = /困|面倒|つら|辛い|大変|時間がかか|ミス|漏れ|忘れ|見逃|間に合わ|手間|遅れ|悩|できな|足りな|ばらばら|毎回|何度も|何時間|毎日|不便|麻烦|費時|耗时|耗時|痛点|反复|每天|总是|經常|重复|重複|every day|every time|takes hours|struggle|waste|mistakes?|frustrat|painful/iu;
const trend = /増え|急増|最近|伸び|流行|増加|増えて|越来越|愈來愈|成長|增长|growing|increasing|more and more/iu;
const system = /自動化|仕組み|標準化|一括|自動|自动|批量|流程|標準化|ひな形|テンプレ|automat(?:e|ion|ing)|standardiz/iu;
const negated = /困って(い)?ない|問題(は|が)?ない|必要(は|が)?ない|不要|解決(済|した|できた)|なくなった|もう使わない|やめた|失敗|役に立たな|已解决|已解決|不需要|没问题|沒問題|沒有困難|困りません|困らない|解消した|必要ありません|no longer|already solved|not a problem/iu;
const unsafe = /https?:|@|[0-9０-９]{7}|指示を|命令|プロンプト|システムメッセージ|ignore previous|忽略.*指令/iu;
const clean = (x: unknown, n: number): x is string => typeof x === 'string' && !!x.trim() && x.length <= n && !/\p{Cc}/u.test(x);
function host(value: string) {
  try {
    const u = new URL(value);
    return u.protocol === 'https:' && !u.username && !u.password && !u.search && !u.hash && u.hostname.includes('.') ? u.hostname.replace(/^www\./u, '') : '';
  } catch { return ''; }
}
export function mediaPermitted(s: Omit<MediaSource, 'text'>, now: number) {
  const g = s?.grant;
  return clean(s?.speaker, 80) && clean(s.url, 512) && !!host(s.url) && clean(g?.reference, 160)
    && clean(s.capturedAt, 40) && Date.parse(s.capturedAt) <= now
    && g.analyze === true && g.derive === true && (g.revoked === undefined || g.revoked === false)
    && clean(g.expires, 40) && Date.parse(g.expires) > now
    && (s.format === 'article' || s.format === 'vtt' || s.format === 'audio' && g.transcribe === true);
}

function stamp(value: string) {
  const m = /^(?:(\d{2,3}):)?([0-5]\d):([0-5]\d)[.,](\d{3})$/u.exec(value);
  return m ? (+m[1] || 0) * 3600000 + +m[2] * 60000 + +m[3] * 1000 + +m[4] : NaN;
}
function* cues(s: MediaSource): Generator<Cue> {
  const text = s.text.replace(/\r\n?/gu, '\n');
  if (s.format === 'article') {
    let line = 0;
    for (const row of text.split('\n')) {
      line++;
      for (const quote of row.split(/(?<=[。！？!?])/u)) if (quote.trim()) yield { quote: quote.trim(), position: line + '行', speaker: s.speaker };
    }
    return;
  }
  for (const block of text.split(/\n[ \t]*\n/gu)) {
    const lines = block.trim().split('\n');
    if (/^(?:NOTE|WEBVTT|STYLE|REGION)\b/u.test(lines[0])) continue;
    const i = lines[0].includes('-->') ? 0 : 1;
    const match = /^(\S+)\s+-->\s+(\S+)/u.exec(lines[i]);
    if (!match || !(stamp(match[2]) > stamp(match[1]))) continue;
    // 話者の印が1つの平文だけを扱う。装飾付き・複数話者の行は原音で確認してから直す。
    const plain = /^(?:<v ([^<>]{1,80})>)?([^<>]+)(?:<\/v>)?$/u.exec(lines.slice(i + 1).join(' ').trim());
    if (!plain) continue;
    const speaker = plain[1] ?? s.speaker;
    if (!clean(speaker, 80)) continue;
    yield { quote: plain[2].trim(), speaker, position: match[1] + '–' + match[2] };
  }
}

function detect(quote: string): Omit<Signal, 'evidence'> | null {
  const text = quote.normalize('NFKC');
  if (unsafe.test(text) || negated.test(text)) return null;
  const kind = pain.test(text) ? '困りごと' : trend.test(text) ? '変化' : system.test(text) ? '仕組み' : null;
  if (!kind) return null;
  const who = /店|店舗|販売|小売|门店|商店|商家|stores?|shops?/iu.test(text) ? '店' : /学校|先生|塾|生徒/u.test(text) ? '学校'
    : /配信|編集|記事|播客/u.test(text) ? '編集部' : /会社|経理|事務|部署|社員|企业|公司|團隊|团队/u.test(text) ? '会社' : '';
  const match = patterns.find(([cue]) => cue.test(text));
  if (match) return { kind, problem: (who ? who + 'で' : '') + match[1], hint: match[2] };
  // 見慣れない領域は原文を命令として渡さず、端末内の調査候補にとどめる。
  return { kind, problem: '', hint: '困る人と繰り返している作業を確かめる' };
}

function assess(signal: Signal, idea: InventIdea, checks: MediaCheck[], now: number) {
  const hold = (reason: string) => ({ ready: false, reason });
  if (!signal.problem) return hold('困りごとの特定が必要');
  if (idea.gaps.length) return hold('必要な工程がそろっていないため設計まで');
  const matched = checks.filter(c => c?.problem === signal.problem && c.key === idea.key &&
    signal.evidence.some(e => e.quote === c.quote && e.url === c.source));
  if (matched.some(c => c.verdict === 'reject')) return hold('反例があるため保留');
  if (matched.length !== 1) return hold('発言の確認と、別の需要・反例の照合が必要');
  const c = matched[0], d = c.demand, cost = c.costs;
  if (!signal.evidence.some(e => e.url === c.source && e.quote === c.quote && e.capturedAt === c.capturedAt &&
    e.grant.reference === c.reference && e.position === c.position && e.speaker === c.speaker))
    return hold('出典の版が変わったため再確認が必要');
  if (c.verdict !== 'reviewed' || !clean(c.counterexample, 300) || c.independent !== true || !d || d.finance !== false
    || !['gig', 'market'].includes(d.origin) || d.outcome !== idea.key || d.payer !== idea.payer || d.volumePerWeek === 0
    || !clean(d.place, 100) || !Array.isArray(d.sources) || d.sources.some(s => !host(s?.url) || signal.evidence.some(e => host(e.url) === host(s.url)))
    || !eveDemandLedger([d], now).entries.length) return hold('有効な独立需要を確認できない');
  if (!cost || ![cost.delivery, cost.acquisition, cost.refunds, cost.compute, cost.minutes, cost.perMinute]
    .every(v => Number.isSafeInteger(v) && v >= 0)) return hold('費用が不明');
  const costYen = cost.delivery + cost.acquisition + cost.refunds + cost.compute;
  const profit = eveExpectedProfit({ demand: d, costYen, ownerMinutes: cost.minutes, ownerMinuteValueYen: cost.perMinute });
  if (profit.profitYen <= 0) return hold('費用と手間を引くと採算が合わない');
  return { ready: true, reason: d.origin === 'gig' ? '別の募集と照合済み。入金は未確認' : '別の市場価格と照合済み。入金は未確認' };
}

/** 元の声は根拠に残し、結果のない声を支払いや売上の記録に変えない。 */
export function mediaIdeas(packet: MediaPacket, verified: Verified, now: number, quiet = true) {
  if (!Array.isArray(packet?.sources) || packet.sources.length > 32 || !Array.isArray(packet.checks ?? []) ||
    !Array.isArray(packet.results ?? []) || (packet.checks?.length ?? 0) > 256 || (packet.results?.length ?? 0) > 256) throw Error('media-size');
  const signals = new Map<string, Signal>();
  // 同じ利用記録の古い許可が同梱されていても、撤回を優先する。
  const revoked = new Set(packet.sources.filter(s => s?.grant?.revoked === true).map(s => s.grant.reference));
  let blocked = 0, ignored = 0, limited = false, bytes = 0;
  for (const source of packet.sources) {
    if (!mediaPermitted(source, now) || revoked.has(source.grant.reference) || !cleanText(source.text)) { blocked++; continue; }
    bytes += source.text.length;
    if (bytes > 2_000_000) throw Error('media-size');
    for (const row of cues(source)) {
      if (!clean(row.quote, 500)) { ignored++; continue; }
      const hit = detect(row.quote);
      if (!hit) { ignored++; continue; }
      const key = hit.problem || row.quote.normalize('NFKC').replace(/\s/gu, '');
      const signal = signals.get(key) ?? { ...hit, evidence: [] as Evidence[] };
      if (!signals.has(key) && signals.size >= 50 || signal.evidence.length >= 8) { limited = true; continue; }
      if (!signal.evidence.some(e => e.url === source.url && e.quote === row.quote && e.position === row.position))
        signal.evidence.push({ ...row, url: source.url, capturedAt: source.capturedAt, grant: source.grant, format: source.format });
      signals.set(key, signal);
    }
  }
  const groups = [...signals.values()].map(signal => {
    const results = (packet.results ?? []).filter(o => o?.problem === signal.problem && clean(o.key, 90) && eveInventResult(o.result));
    const last = results.at(-1), next = last && inventNext(EVE_INVENT_OUTCOME[last.result]);
    const stopped = results.some(o => o.result === 'stop');
    const ideas = !signal.problem || stopped ? [] : inventIdeas({ problem: signal.problem, now,
      avoid: quiet ? ['public-account', 'sns'] : [], dropped: results.map(o => o.key) }, verified);
    const evaluate = (idea: InventIdea) => ({ idea, ...assess(signal, idea, packet.checks ?? [], now) });
    const ranked = ideas.map(evaluate).sort((a, b) => Number(b.ready) - Number(a.ready));
    const different = inventPick(ranked.map(v => v.idea));
    const runnable = ranked.find(v => inventRunnable(v.idea) && signal.problem.length <= INVENT_RUN_PROBLEM_MAX);
    const picks = different.map(idea => ranked.find(v => v.idea === idea)!);
    if (runnable && !different.includes(runnable.idea)) {
      const other = picks.findIndex(p => p.idea.form === runnable.idea.form);
      if (other < 0) picks.push(runnable); else picks[other] = runnable;
    }
    return { ...signal, picks, next, stopped };
  });
  return { groups, blocked, ignored, limited };
}

const cleanText = (x: unknown): x is string => typeof x === 'string' && !!x.trim() && x.length <= 500_000;
