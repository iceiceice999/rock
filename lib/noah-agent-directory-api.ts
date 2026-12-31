import { AKIRA_DEMO_PACKAGE } from './sky-akira-demo.ts';
import { noahHasMovingCover } from './noah-pin-video.ts';
import { noahDirectoryRecommendationScores, rankNoahDirectory } from './noah-directory-ranking.ts';
import { sha256Hex } from './noah-connect-requirements.ts';
import { NOAH_COLLECTION_SOURCES } from './noah-collection.ts';
import { NOAH_DIRECTORY_ORDERS, searchNoahDirectory, type DirectoryEntry, type NoahDirectoryOrder } from './noah-agent-directory.ts';
import { createNoahBoardsStore } from './noah-boards-store.ts';
import { ownerScopeFor } from './owner-intent.ts';
import type { PinsApiDependencies } from './noah-pins-api.ts';
import { noahFirstJobs } from './noah-first-jobs.ts';
import { noahAllowed } from './noah-flags.ts';
import { NOAH_DESIRE_LABELS, NOAH_PIN_TOPIC_LABELS, noahDesireGenre } from './noah-pins.ts';
import { NOAH_LOCALES } from './noah-i18n.ts';
import { NOAH_INSTANT_IDS } from './noah-wish-instant.ts';
import { noahWishCastDirectory } from './noah-wish-cast-directory.ts';
import { noahHomeFrontOrder } from './noah-home-front.ts';
import { noahProjectDetail } from './noah-project-api.ts';
import type { NoahAgentCard } from './noah-agent-cards.ts';
import { noahRankNumbers, readNoahRankPeople, rollupNoahRankIfDue, withNoahRankPeople } from './noah-directory-rank.ts';

/**
 * Noah の中では頼めない、外で見つかっただけの Agent か（仕様書 251 の 1.5。カードの「紹介」の札）。
 * 詳細の画面（lib/noah-project-api.ts の noahProjectDetail）が「接続の準備（setup）」になる物だけ。
 * 系列がある（ready）、クラウドで動く（cloud）、Hugging Face の Space を Noah の中で開ける（space）物、小さな Agent、パッケージ、Noah 自身の業務には付けない。
 */
function noahIntroduced(entry: DirectoryEntry): boolean {
  if (entry.instant || entry.card.marketplace || entry.firstParty || entry.cloudProfile || entry.families.length) return false;
  return noahProjectDetail(entry).connection.kind === 'setup';
}
export function createNoahDirectoryApi(deps: PinsApiDependencies & { directory: (options?: { reviewer?: boolean; showGeneratedPins?: boolean }) => Promise<DirectoryEntry[]>;
  /** 「ランキング」で数えない運営者の、登録の値（NOAH_REVIEWER_USER_IDS・NOAH_REVIEWER_OWNER_SCOPES と同じ書き方）。無い時は reviewers の ID だけを除く。 */
  rankOperators?: { ids?: string; scopes?: string } }) {
  return async (request: Request) => {
    const json = (data: unknown, status=200) => Response.json(data, {status, headers:{'Cache-Control':'no-store, private','X-Content-Type-Options':'nosniff'}});
    try {
      if (request.method !== 'GET') return json({error:'method_not_allowed'},405);
      const params=new URL(request.url).searchParams;
      // 本人の印だけを返す（docs/noah/spec-251-first-result.md の 2.4 の (2)）。保存先ができる前に登録なしで読んだ一覧に、保存と「表示しない」に要る ownerScope を後から入れるため。一覧は読まない。
      if (params.get('scope') === '1') {
        let viewer: string|null=null;
        try {viewer=await deps.authenticate(request);} catch(error) {if (!(error instanceof Error && error.message==='UNAUTHORIZED')) throw error;}
        return json({ownerScope:viewer?await ownerScopeFor(viewer):null});
      }
      const source=params.get('source')??'', q=params.get('q')??'', cursor=params.get('cursor')??'0';
      const order=(params.get('order')??'hot') as NoahDirectoryOrder, topic=params.get('topic')??'', lang=params.get('lang')??'';
      const genre = Object.hasOwn(NOAH_DESIRE_LABELS, topic);
      if(topic && !genre && !Object.hasOwn(NOAH_PIN_TOPIC_LABELS,topic)) return json({error:'カテゴリを確認してください。'},400);
      // 言葉（仕様書 251 の 1.1）。無い時は「言葉の指定なし」で、今と同じ動き。
      if(params.has('lang') && !(NOAH_LOCALES as readonly string[]).includes(lang)) return json({error:'言葉を確認してください。'},400);
      if (!['','noah','discovered',...NOAH_COLLECTION_SOURCES].includes(source) || q.length>200 || !/^(0|[1-9]\d{0,5})(?:\.[a-f0-9]{64})?$/.test(cursor) || !NOAH_DIRECTORY_ORDERS.includes(order)) return json({error:'一覧の条件を確認してください。'},400);
      const ja = lang === 'ja';
      let owner: string|null=null;
      try {owner=await deps.authenticate(request);} catch(error) {if (!(error instanceof Error && error.message==='UNAUTHORIZED')) throw error;}
      const reviewer = !!owner && (deps.reviewers ?? []).includes(owner);
      const [directory, hiddenRows] = await Promise.all([
        deps.directory(reviewer ? { reviewer: true, showGeneratedPins: true } : undefined),
        owner ? deps.db.prepare('SELECT family_id FROM noah_pin_hidden WHERE owner_id=?').bind(owner).all<{family_id:string}>() : null,
      ]);
      const hidden = new Set(hiddenRows?.results.map(r => r.family_id));
      const isAkiraDemo = ({ card }: DirectoryEntry) => card.marketplace?.key === AKIRA_DEMO_PACKAGE;
      // 購入テストのカードは審査者にだけ出す（仕様書 250 の 2.1）。一覧・検索・分野・firstJobs の全部から外す。`/noah?package=` で直接開く道は別の所にあり、ここでは閉じない。
      const listed=directory
        .filter(e=>!e.families.some(id=>hidden.has(id)) && (reviewer || !isAkiraDemo(e)));
      // 小さな Agent 12 個は、日本語の時だけ一覧の前に足す（仕様書 251 の 1.2。/noah?helper= の画面は日本語の時だけ開くため）。
      const visible=ja ? [...noahWishCastDirectory(), ...listed] : listed;
      const matching = topic ? visible.filter(({ card }) =>
        (genre ? noahDesireGenre(card) : card.topic) === topic) : visible;
      const store=createNoahBoardsStore({...deps,decoratePins:undefined});
      const searching = q.trim().length > 0;
      // 「ランキング」の時だけ、集計の表から、つないだ人の数を入れる（R-noah-home-06。表が無い・読めない時は、順位なしで id の順）。ほかの並べ方では、表を読まない。
      const rankable = order === 'rank' ? withNoahRankPeople(matching, await readNoahRankPeople(deps.db)) : matching;
      const selectedSearch = searchNoahDirectory(rankable,source,q,order,(deps.now ?? Date.now)());
      const chosen = selectedSearch.entries;
      // 小さな Agent は、おすすめの順（lib/noah-directory-ranking.ts）にかけず、並べた後で置く。
      const instants=chosen.filter(entry=>entry.instant).sort((a,b)=>NOAH_INSTANT_IDS.indexOf(a.instant!)-NOAH_INSTANT_IDS.indexOf(b.instant!));
      const selected=instants.length ? chosen.filter(entry=>!entry.instant) : chosen;
      const recommend = !searching && order === 'hot' && selected.length > 0;
      const [scores, personal] = recommend && owner ? await Promise.all([
        noahDirectoryRecommendationScores(deps.db, owner, (deps.now ?? Date.now)(), listed, selected),
        store.personal(owner),
      ]) : [undefined, []];
      const rankedOthers = recommend ? await rankNoahDirectory(selected, deps.db, personal, scores) : selected;
      const homeDefault = order === 'hot' && !source && !topic && !q;
      // 検索した時と、おすすめ順で絞った時は、小さな Agent を前に。出た順で絞っていない時は、後ろ（今の並びのまま）。ホームの既定は、下の先頭の列が決める。
      const ranked = !instants.length ? rankedOthers
        : q.trim() || (order === 'hot' && !homeDefault) ? [...instants, ...rankedOthers] : [...rankedOthers, ...instants];
      // ホームの既定の一覧（画面は、ホームの既定の時、1 頁目も続きの頁も homeVideos=1 を送る。components/noah-pin-home.tsx の prioritizeVideos）。
      const homeRequest = params.get('homeVideos') === '1' && homeDefault;
      const front = ja && homeDefault ? noahHomeFrontOrder(ranked, entry => entry.card.feedbackId ?? entry.card.id, entry => Boolean(entry.instant)) : ranked;
      // 動く表紙（動画・GIF）のカードを、全部、一番上に集める（2026-12-13 の本人決定。仕様書 251 の 1.3・1.4 の「日本語ではしない」「oneTap だけ」「home: false は出さない」を置き換えた）。
      // どの言葉でも、本人の有無を問わない。動くカードどうしと、ほかのカードどうしは、今の並び（日本語は先頭の列、ほかはおすすめの順）のまま。
      // 前に出したカードには homeVideo の印を付ける（スマホで 1 枚ずつ見る時の並び〔components/noah-pin-home.tsx〕も、動くカードから始める）。
      const homeVideos = new Set(homeRequest ? front.filter(({ card }) => noahHasMovingCover(card)).map(({ card }) => card.feedbackId ?? card.id) : []);
      const isHomeVideo = ({ card }: DirectoryEntry) => homeVideos.has(card.feedbackId ?? card.id);
      const home = homeVideos.size ? [...front.filter(isHomeVideo), ...front.filter(entry => !isHomeVideo(entry))] : front;
      const all = homeRequest ? [...home.filter(isAkiraDemo), ...home.filter(entry => !isAkiraDemo(entry))] : home;
      // A changed ranking or account must never silently skip an unseen card.
      // 言葉を変えた時も続きの頁をずらさない（仕様書 251 の 1.1）。言葉の指定が無い時は、今と同じ印（配る途中の続きの頁を切らない）。
      // 順位の数字は、絞っていない時だけ出す。検索・ジャンル・提供元で絞った中の順位は、全体の順位と読みまちがえるので出さない（並びは、ランキングの順のまま）。
      // 出す時は、カードに出す順位も印に入れる（並びが同じでも順位が変わったら、続きの頁で読み直しを知らせる）。ほかの並べ方の印は、今と同じ。
      const showRanks = order === 'rank' && !searching && !source && !topic;
      const ranks = showRanks ? noahRankNumbers(all) : new Map<string, number>();
      const rankMark = showRanks ? [all.map(e => ranks.get(e.card.feedbackId ?? e.card.id) ?? 0)] : [];
      const fingerprintOf=(who:string|null)=>sha256Hex(JSON.stringify([who,source,q,topic,order,homeRequest,...(params.has('lang')?[lang]:[]),all.map(e=>e.card.feedbackId??e.card.id),...rankMark]));
      const fingerprint=await fingerprintOf(owner);
      const [position,previous]=cursor.split('.');
      // 保存先ができる前に、登録なしで読んだ 1 頁目の印で、保存先ができた本人が続きを読む時（2.4 の (1)）: 今の本人の一覧と同じ並びを、
      // 登録なしの人として数えた印と同じなら、続ける（並びが同じなので、見ていないカードを飛ばさない）。並びが違えば、今のとおり 409。
      if(previous && previous!==fingerprint && !(owner && previous===await fingerprintOf(null)))return json({error:'一覧が更新されました。読み直してください。',restart:true,ownerScope:owner?await ownerScopeFor(owner):null},409);
      const offset=Number(position), page=all.slice(offset,offset+20);
      const [pins, firstJobs] = await Promise.all([
        store.pins(page.flatMap(e=>e.families.slice(0,1)),owner),
        offset === 0 && params.get('firstJobs') === '1'
          ? noahFirstJobs(listed, noahAllowed(deps.flags, 'ask', false), deps.now?.()) : undefined,
      ]);
      const byId=new Map(pins.map(p=>[p.id,p]));
      const items = page.map(entry => {
        const marked: NoahAgentCard & { homeVideo?: true } = isHomeVideo(entry) ? { ...entry.card, homeVideo: true as const } : entry.card;
        const card = noahIntroduced(entry) ? { ...marked, introduced: true as const } : marked;
        const pin = byId.get(card.id);
        if (!pin) return card;
        if (card.marketplace?.kind === 'package') return { ...card, savedIn: pin.savedIn };
        return { ...card, ...pin, topic: card.topic, feedbackId: card.feedbackId, sources: card.sources };
      });
      const rollup=store.rollupIfDue().catch(()=>undefined);
      if(deps.waitUntil)deps.waitUntil(rollup);else await rollup;
      // 「ランキング」の集計（1 日に数回。lib/noah-directory-rank.ts）。応答の後に行い、失敗しても（表がまだ無くても）一覧は返す。
      const rankRollup = rollupNoahRankIfDue({ db: deps.db, now: deps.now, operators: { ids: [deps.rankOperators?.ids, ...(deps.reviewers ?? [])].filter(Boolean).join(','), scopes: deps.rankOperators?.scopes } }).catch(() => undefined);
      if (deps.waitUntil) deps.waitUntil(rankRollup); else await rankRollup;
      // 順位は、つないだ人がいるカードにだけ付ける。
      const shown = ranks.size ? items.map((item, index) => { const rank = ranks.get(page[index].card.feedbackId ?? page[index].card.id); return rank ? { ...item, rank } : item; }) : items;
      return json({items:shown,total:all.length,nextCursor:offset+20<all.length?`${offset+20}.${fingerprint}`:null,ownerScope:owner?await ownerScopeFor(owner):null,firstJobs,...(selectedSearch.near ? { near: true } : {})});
    } catch {return json({error:'一覧を読み込めませんでした。再試行してください。'},503);}
  };
}
