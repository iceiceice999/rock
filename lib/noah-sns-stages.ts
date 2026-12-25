/**
 * SNS ごとに、どこまで済んだかの正本（W-eve-sns-extension-5・6・12、R-ops-quality-02）。
 * 段は 4 つ: ① コードが main にある ② 設定が開いている（要る表が本番にある事を含む）③ 本番で一周を通した ④ 本人が見た。
 * 前の段が済んでいない時は、後の段を済みに数えない。3 つ目まで済んだ物だけを「使える」と呼ぶ。
 * ② は動いている環境の答えから決める。①③④ は下の NOAH_SNS_STAGE_RECORDS に置き、
 * docs/noah/sns-setup.md の確かめの表と同じ日付の時だけ試験に通る（tests/noah-sns-stages.test.mjs）。
 */
import type { NoahSnsProvider } from './noah-sns-core.ts';

/** 使えない理由の種類。official-none: 公式の口が無い。forbidden: その会社の決まりで禁じられている。unconfirmed: 審査・資格・用意の確かめが済んでいない。 */
export type NoahSnsBlockKind = 'official-none' | 'forbidden' | 'unconfirmed';
export type NoahSnsAlternative = 'share' | 'paste';
export type NoahSnsStageName = '使える' | '試行' | 'まだ使えない';
export type NoahSnsStageKey = 'code' | 'settings' | 'live' | 'owner';

export const NOAH_SNS_STAGE_STEPS: readonly { key: NoahSnsStageKey; label: string }[] = [
  { key: 'code', label: 'コードが main にある' },
  { key: 'settings', label: '設定が開いている' },
  { key: 'live', label: '本番で一周を通した' },
  { key: 'owner', label: '本人が見た' },
];

/** この主題が対象にする 6 つ（R-eve-sns-extension-07）。メールと Slack は、数に入れない。 */
export const NOAH_SNS_TARGETS: readonly NoahSnsProvider[] = ['instagram', 'threads', 'x', 'youtube', 'tiktok', 'line'];

export type NoahSnsStageRecord = { code: boolean; live: string | null; owner: string | null };
/** 済んだ記録。live と owner は、確かめの表に書いた日（YYYY-MM-DD）。まだの物は null。TikTok は、受ける・返すコードがまだ無い。 */
export const NOAH_SNS_STAGE_RECORDS: Readonly<Record<NoahSnsProvider, NoahSnsStageRecord>> = {
  slack: { code: true, live: null, owner: null },
  line: { code: true, live: null, owner: null },
  mail: { code: true, live: null, owner: null },
  instagram: { code: true, live: null, owner: null },
  threads: { code: true, live: null, owner: null },
  x: { code: true, live: null, owner: null },
  youtube: { code: true, live: null, owner: null },
  tiktok: { code: false, live: null, owner: null },
};

/** 使えない間の、代わりの道。今ある受け取り箱へ案内するだけで、相手の SNS を操作しない。label の {name} は SNS の名前。 */
export const NOAH_SNS_ALTERNATIVES: Readonly<Record<NoahSnsAlternative, { href: string; label: string; note: string }>> = {
  share: { href: '/noah/inbox', label: '{name} の共有から受け取り箱へ入れる', note: '見ている投稿のリンクを、共有から Noah の受け取り箱に入れられます。スマホでの入れ方は、受け取り箱にあります。' },
  paste: { href: '/noah/inbox', label: '{name} の文を受け取り箱へ貼る', note: '届いた文をコピーして、受け取り箱の「貼って送る」に入れられます。' },
};

/** つなぎ役は用意できているのに、鍵か表が無くて使えない時の理由。 */
export const NOAH_SNS_CLOSED_REASON = 'Noah の側の設定（鍵と保存の場所）の確かめが、まだ済んでいません。';

export type NoahSnsStageView = { provider: NoahSnsProvider; status: 'ready' | 'setup' | 'coming'; waiting: string | null; alternative: NoahSnsAlternative };
export type NoahSnsStage = { stage: NoahSnsStageName; reason: string; path: { href: string; label: string; note: string } | null; done: number; left: string[] };

/** 札に出す段。available は、鍵と表がある事（GET /api/noah/sns/accounts の available）。鍵があるだけの SNS を「使える」と言わない。 */
export function noahSnsStage(view: NoahSnsStageView, available: boolean, records: Readonly<Record<NoahSnsProvider, NoahSnsStageRecord>> = NOAH_SNS_STAGE_RECORDS): NoahSnsStage {
  const record = records[view.provider];
  const passed: Record<NoahSnsStageKey, boolean> = { code: record.code, settings: view.status === 'ready' && available, live: !!record.live, owner: !!record.owner };
  const stop = NOAH_SNS_STAGE_STEPS.findIndex((step) => !passed[step.key]);
  const done = stop < 0 ? NOAH_SNS_STAGE_STEPS.length : stop;
  const left = NOAH_SNS_STAGE_STEPS.slice(done).map((step) => step.label);
  if (done < 2) return { stage: 'まだ使えない', reason: view.waiting || NOAH_SNS_CLOSED_REASON, path: NOAH_SNS_ALTERNATIVES[view.alternative], done, left };
  return done >= 3
    ? { stage: '使える', reason: '本物のアカウントで、受ける・返す・止めるを確かめました。', path: null, done, left }
    : { stage: '試行', reason: '本物のアカウントで確かめた記録が、まだありません。小さく試してから使ってください。', path: null, done, left };
}

/** 6 つのうち「使える」がいくつか。6 つ全部になるまで「一部あり」。「試行」と「まだ使えない」は数えない。 */
export function noahSnsUsable(views: readonly NoahSnsStageView[], available: boolean, records: Readonly<Record<NoahSnsProvider, NoahSnsStageRecord>> = NOAH_SNS_STAGE_RECORDS) {
  const usable = NOAH_SNS_TARGETS.filter((provider) => { const view = views.find((item) => item.provider === provider); return !!view && noahSnsStage(view, available, records).stage === '使える'; }).length;
  return { usable, total: NOAH_SNS_TARGETS.length, label: usable === NOAH_SNS_TARGETS.length ? '全部使える' as const : '一部あり' as const };
}

/** 送った事のまとめ。1 通ごとには知らせず、今日（日本時間）返した数を、SNS ごとに足して 1 か所に出す。数は、今あるルールの分。 */
export function noahSnsSentSummary(rules: readonly { provider: NoahSnsProvider; sentToday: number }[]): { total: number; byProvider: [NoahSnsProvider, number][] } {
  const counts = new Map<NoahSnsProvider, number>();
  for (const rule of rules) if (rule.sentToday > 0) counts.set(rule.provider, (counts.get(rule.provider) ?? 0) + rule.sentToday);
  return { total: [...counts.values()].reduce((sum, count) => sum + count, 0), byProvider: [...counts] };
}
