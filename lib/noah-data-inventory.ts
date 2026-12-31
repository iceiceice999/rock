/**
 * Noah が集めているデータの台帳（R-noah-eye-14・W-noah-eye-7）。Eye の横の「データ」の欄（運営者だけ）に出す。
 *
 * - 新しくデータを集め始める時は、下の NOAH_DATA_INVENTORY に 1 行足す。足し忘れは tests/noah-data-inventory.test.mjs が見つける。
 * - 外へ出すのは、台帳の行・件数・最後に入った時だけ。人の番号・本文・検索した言葉は、数える関数の中で捨てる。
 * - まだ数えられない物は null にする（画面は「まだ数えていません」）。推定の数は作らない。
 * この file は環境変数と本人の確かめを読まない。運営者かどうかは、呼ぶ側（lib/noah-eye-api.ts）が先に確かめる。
 */
import { NOAH_COLLECTION_SOURCES } from './noah-collection.ts';
import { noahHomeSignalDate, noahHomeSignalKey, readNoahHomeSignalDay, type NoahHomeSignalDay } from './noah-home-signals.ts';

/** 置き場所。name は、R2 の鍵の頭か、D1 の表の名前。 */
export type NoahDataPlace = { store: 'R2' | 'D1'; name: string };
export type NoahDataRow = {
  id: string;
  /** どの Agent・仕組みか。 */
  source: string;
  /** 項目の名前。 */
  item: string;
  /** 何のため。 */
  purpose: string;
  /** 集める前に、本人の同意が要る物か。 */
  consent: boolean;
  places: readonly NoahDataPlace[];
  /** 消える日。 */
  expires: string;
};

const HOME = { source: 'ホームの数', consent: false, places: [{ store: 'R2', name: 'noah/home-signals/v1/' }], expires: '消す日は、まだ決まっていません（1 日ごとの数が残ります）' } as const;

export const NOAH_DATA_INVENTORY = [
  { ...HOME, id: 'home-open', item: 'ホームを開いた数（直近 14 日）', purpose: 'ホームが役に立っているかを見るため' },
  { ...HOME, id: 'home-card', item: 'カードを押した数（直近 14 日）', purpose: 'ホームから Agent へ進めているかを見るため' },
  { ...HOME, id: 'home-search', item: '検索の数（直近 14 日）', purpose: '検索が使われているかを見るため' },
  { ...HOME, id: 'home-search-zero', item: '0 件だった検索の分野と数（直近 14 日）', purpose: '足りない Agent の分野を知るため' },
  {
    id: 'revenue-operation', source: '収益 Agent', item: '運転の記録（状態・回った数・仕事案・試作の結果）', purpose: '運転の続きをし、結果を運営者に見せるため', consent: true,
    places: [
      { store: 'D1', name: 'noah_standing_blueprint_runs' },
      { store: 'D1', name: 'noah_standing_blueprint_events' },
      { store: 'R2', name: 'noah-private/eve-revenue/v1/' },
    ], expires: '消す日は、まだ決まっていません（止めても残ります）',
  },
  {
    id: 'pain-records', source: '困りごとの台帳', item: '困りごとの型・試した道・消えたかどうか・期待した金額・公開への同意・同意を外した回数', purpose: '次の人に、うまくいった道を先に見せるため', consent: true,
    places: [{ store: 'D1', name: 'noah_pain_records' }, { store: 'D1', name: 'noah_pain_consent_epochs' }, { store: 'R2', name: 'noah/pain-ledger/' }], expires: '本人が 1 件ずつ消せます。自動で消す日は、まだ決まっていません（R2 は新しい 5,000 件まで）',
  },
  {
    id: 'collected-agents', source: '集めた Agent の一覧', item: '公開されている Agent の名前・説明・作者・住所', purpose: 'ホームと検索で、外の Agent を見つけられるようにするため', consent: false,
    places: [{ store: 'R2', name: 'noah/collection/v1/' }, { store: 'R2', name: 'noah/collector/' }], expires: '次に集めた時に入れ替わります（見せるのは、見つけてから長くて 7 日）',
  },
  {
    id: 'eve-need-builds', source: 'Eve が頼みを作る列', item: '頼んだ人・頼みの型・作る段・差し出した時刻・消えたかどうか（頼みの文は、この表に入らない）', purpose: '頼まれた Agent を順番に作り、同じ型を次の人に使うため', consent: true,
    places: [{ store: 'D1', name: 'eve_need_builds' }, { store: 'R2', name: 'eve/need-types/v1/' }], expires: '消す日は、まだ決まっていません',
  },
  {
    id: 'referrals', source: '友だちの紹介', item: '紹介した人とされた人の組・お礼の数', purpose: '紹介のお礼を 1 回だけ渡すため', consent: false,
    places: [{ store: 'D1', name: 'noah_referral_codes' }, { store: 'D1', name: 'noah_referral_links' }, { store: 'D1', name: 'noah_referral_rewards' }], expires: '消す日は、まだ決まっていません',
  },
  {
    id: 'referral-consents', source: '友だちの紹介', item: '紹介リンクの決まりに同意した人・決まりの版・同意した時刻', purpose: '決まりを読んだ人だけが、紹介リンクを作れるようにするため', consent: true,
    places: [{ store: 'D1', name: 'noah_referral_link_consents' }], expires: '消す日は、まだ決まっていません',
  },
  {
    id: 'supporters', source: 'Agent の応援', item: '作った人への要望の文・応援した人が出すと選んだ名前・作った人が開く物', purpose: '応援した人の声を、作った人へ届けるため', consent: true,
    places: [{ store: 'D1', name: 'noah_supporter_requests' }, { store: 'D1', name: 'noah_supporter_names' }, { store: 'D1', name: 'noah_supporter_perks' }], expires: '名前は、本人がやめたら消えます。ほかの消す日は、まだ決まっていません',
  },
  {
    id: 'create-runs', source: '仕事を作る', item: '進み具合・出す中身と結果・返事の状態', purpose: '投稿と返事を 2 回出さず、続きから進めるため', consent: true,
    places: [{ store: 'D1', name: 'noah_create_runs' }, { store: 'D1', name: 'noah_create_posts' }, { store: 'D1', name: 'noah_create_replies' }], expires: '消す日は、まだ決まっていません',
  },
  {
    id: 'sns-posts', source: 'SNS の予約投稿', item: '本人が書いた投稿の文・出す時刻・出るアカウント・結果', purpose: '本人が「予約する」を押した投稿を、決めた時刻に 1 回だけ出すため', consent: true,
    places: [{ store: 'D1', name: 'noah_sns_posts' }], expires: '消す日は、まだ決まっていません',
  },
  {
    id: 'earn-consents', source: '稼ぐボタン', item: '同意した「任せる事の紙」の中身と版・同意した時刻（登録情報の値は入らない）', purpose: '同意した中身の範囲でだけ動かし、中身が変わったら、もう一度聞くため', consent: true,
    places: [{ store: 'D1', name: 'eve_earn_consents' }], expires: '消す日は、まだ決まっていません（足すだけの記録です）',
  },
  {
    id: 'ark-handovers', source: 'こどもの Ark', item: '18 歳になって受け取った人・年輪の数・受け取った時刻（呼び名・生まれた年月・親の印は入らない）', purpose: '渡した年輪を、受け取った人に見せるため', consent: true,
    places: [{ store: 'D1', name: 'noah_ark_handovers' }], expires: '消す日は、まだ決まっていません',
  },
  {
    id: 'agent-rentals', source: 'Agent を貸す', item: '貸した人と借りた人の組・条件（月額か割合・期間）・始まりと終わりの時刻', purpose: '期限まで、借りた人だけが使えるようにするため', consent: true,
    places: [{ store: 'D1', name: 'noah_agent_rentals' }], expires: '消す日は、まだ決まっていません',
  },
  {
    id: 'eve-telegram-link', source: 'Eve の Telegram 相談', item: '本人と専用Botの個人チャットを結ぶ番号、確認の時刻', purpose: '自分の個人チャットからだけEveに相談できるようにするため', consent: true,
    places: [{ store: 'D1', name: 'eve_telegram_links' }], expires: '連携を解除するまで。未確認の申請は10分で失効し、次の定期処理で削除します',
  },
  {
    id: 'eve-telegram-turn', source: 'Eve の Telegram 相談', item: '暗号化した相談・転送した資料・返事、処理の状態とメッセージ番号', purpose: '同じ相談を続け、二重の実行や返信を防ぐため', consent: true,
    places: [{ store: 'D1', name: 'eve_telegram_turns' }], expires: '最長24時間で失効し、次の定期処理で削除します。連携を解除した時にも削除します',
  },
] as const satisfies readonly NoahDataRow[];
export type NoahDataId = (typeof NOAH_DATA_INVENTORY)[number]['id'];

/** これより少ない件数（人数が分かる物は人数）は「少ない」と出す。候補。 */
export const NOAH_DATA_FEW = 5;
/** ホームの数を数える日数（審査者の集計の「直近 14 日」と同じ）。 */
const HOME_DAYS = 14;

/** 数えた結果。count が null の時は、件数はまだ数えていない。people は、人数が分かる物だけ。last は、日付（YYYY-MM-DD）か、時刻（ミリ秒）。 */
export type NoahDataMeasure = { count: number | null; people?: number; last: number | string | null };
export type NoahDataMeasures = Partial<Record<NoahDataId, NoahDataMeasure | null>>;
/** 画面へ渡す 1 行。count が null の時は、まだ数えていない。 */
export type NoahDataView = NoahDataRow & { count: number | 'few' | null; last: string | null };

const whole = (value: unknown): value is number => typeof value === 'number' && Number.isSafeInteger(value) && value >= 0;
/** 日本時間の「YYYY-MM-DD HH:MM」。日付だけの物は、そのまま。ほかの形の物は出さない。 */
function lastText(last: unknown): string | null {
  if (typeof last === 'string') return /^\d{4}-\d{2}-\d{2}$/u.test(last) ? last : null;
  return whole(last) && last > 0 && last < 8.64e15 - 9 * 3_600_000 ? new Date(last + 9 * 3_600_000).toISOString().slice(0, 16).replace('T', ' ') : null;
}

function countView(measure: NoahDataMeasure | null | undefined): NoahDataView['count'] {
  const count = measure?.count, people = measure?.people ?? count;
  if (!whole(count) || !whole(people)) return null;
  return Math.min(count, people) < NOAH_DATA_FEW ? 'few' : count;
}

/** 台帳の全部の行に、件数と最後に入った時を付ける。measures のほかの項目（人の番号や本文）は、写さない。 */
export function noahDataView(measures: NoahDataMeasures): NoahDataView[] {
  return NOAH_DATA_INVENTORY.map((entry): NoahDataView => {
    const row: NoahDataRow = entry, measure = measures[entry.id];
    return { ...row, count: countView(measure), last: lastText(measure?.last) };
  });
}

/** 台帳に無い置き場所を返す（試験が、コードにある置き場所の一覧を渡す）。 */
export function noahDataMissing(places: readonly NoahDataPlace[]): NoahDataPlace[] {
  const listed: readonly NoahDataPlace[] = NOAH_DATA_INVENTORY.flatMap(row => [...row.places]);
  return places.filter(place => !listed.some(known => known.store === place.store
    && (place.store === 'D1' ? known.name === place.name : place.name.startsWith(known.name))));
}

/* ── 数える所。読むだけ。1 つが読めなくても、ほかの行は出す。 ── */

type DataObject = { uploaded?: Date; text(): Promise<string> };
/** R2 と D1 のうち、使う所だけ（試験では、偽の物を渡す）。 */
export type NoahDataBucket = { get(key: string): Promise<DataObject | null>; head(key: string): Promise<{ uploaded?: Date } | null> };
export type NoahDataDb = { prepare(query: string): { first<T>(): Promise<T | null> } };
export type NoahDataSources = { bucket?: NoahDataBucket | null; db?: NoahDataDb | null; now: number };

async function homeMeasures(bucket: NoahDataBucket, now: number): Promise<NoahDataMeasures> {
  const days = await Promise.all(Array.from({ length: HOME_DAYS }, async (_, index) => {
    const date = noahHomeSignalDate(now - index * 86_400_000), object = await bucket.get(noahHomeSignalKey(date));
    return readNoahHomeSignalDay(object ? await object.text() : null, date);
  }));
  // 保存してあるのは 1 日ごとの数なので、最後に入った時は日付まで。days は新しい順。
  const sum = (field: 'homeOpen' | 'homeCard' | 'search' | 'searchZero'): NoahDataMeasure => ({
    count: days.reduce((total, day: NoahHomeSignalDay) => total + day[field], 0), last: days.find(day => day[field] > 0)?.date ?? null,
  });
  return { 'home-open': sum('homeOpen'), 'home-card': sum('homeCard'), 'home-search': sum('search'), 'home-search-zero': sum('searchZero') };
}

/** D1 の表に行があれば D1、無ければ（表がまだ無い時も）R2 の古い物を数える。同じ記録を 2 回数えないよう、足し合わせない。 */
async function painMeasure({ bucket, db }: NoahDataSources): Promise<NoahDataMeasure | null> {
  const row = db ? await db.prepare('SELECT count(*) AS n, count(DISTINCT person) AS people, max(at) AS last FROM noah_pain_records')
    .first<{ n: number; people: number; last: number | null }>().catch((error: unknown) => {
      if (error instanceof Error && /no such table: noah_pain_records\b/u.test(error.message)) return null;
      throw error; // ほかの失敗の時に、R2 の古い数を今の数として出さない。
    }) : null;
  if (row && row.n > 0) return { count: row.n, people: row.people, last: row.last };
  const object = await bucket?.get('noah/pain-ledger/v1.json');
  if (!object) return row ? { count: 0, last: null } : null;
  const { records } = JSON.parse(await object.text()) as { records?: Array<{ person?: unknown; at?: unknown }> };
  if (!Array.isArray(records)) return null;
  return { count: records.length, people: new Set(records.map(record => record?.person)).size, last: records.reduce((last, record) => whole(record?.at) ? Math.max(last, record.at) : last, 0) || null };
}

async function collectionMeasure(bucket: NoahDataBucket): Promise<NoahDataMeasure | null> {
  let count = 0, last = 0, found = false;
  // 1 つが 1MB まであるので、順番に読む。
  for (const source of NOAH_COLLECTION_SOURCES) {
    const object = await bucket.get(`noah/collection/v1/${source}.json`);
    if (!object) continue;
    const value = JSON.parse(await object.text()) as { items?: unknown; collectedAt?: unknown };
    if (!Array.isArray(value.items)) return null;
    found = true; count += value.items.length;
    if (whole(value.collectedAt)) last = Math.max(last, value.collectedAt);
  }
  return found ? { count, last: last || null } : null;
}

/** 今ある置き場所を読んで、「データ」の欄の行を作る。 */
export async function loadNoahDataView(sources: NoahDataSources): Promise<NoahDataView[]> {
  const { bucket, now } = sources;
  const [home, pain, collected, revenue] = await Promise.all([
    bucket ? homeMeasures(bucket, now).catch(() => ({})) : {},
    painMeasure(sources).catch(() => null),
    bucket ? collectionMeasure(bucket).catch(() => null) : null,
    // 運転の記録は、暗号にした 1 つの物。開かずに、最後に書いた時刻だけを見る（件数は、まだ数えていない）。
    bucket ? bucket.head('noah-private/eve-revenue/v1/operation').catch(() => null) : null,
  ]);
  return noahDataView({
    ...home, 'pain-records': pain, 'collected-agents': collected,
    'revenue-operation': revenue?.uploaded ? { count: null, last: revenue.uploaded.getTime() } : null,
  });
}
