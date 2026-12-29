import type { NoahCapability } from './noah-business.ts';

/**
 * 新しい商売を考える。困りごと 1 つから、「だれが・何の成果に・どんな時に払うか」が違う案を作り、比べて、最初に試す 1 つを選ぶ。
 * 通信しない。乱数も使わない。設計は docs/services/eve-invent.md。
 *
 * 守る事:
 * - 投稿や収益の仕組みから始めない。困る人と、払う人を分けて考える。
 * - 国・言葉・投稿先だけの違いは、別の商売に数えない（inventKey）。
 * - 払った証拠が無い案は、いつも「仮説」。困っている声が何件あっても、証拠に上げない。
 * - 金額・売れる見込みを作らない。
 * - 考える事と、外へ出す事を分ける。外へ出す工程は、いつも本人の番。
 */

/** 払う人の役。困る人と同じとは限らない。 */
export const INVENT_PAYERS = {
  sufferer: '困っている本人',
  shop: 'お店',
  maker: '商品を作る会社',
  employer: '働く先の会社',
  media: '編集部・配信者',
  school: '先生・学校',
} as const;
export type InventPayer = keyof typeof INVENT_PAYERS;
const PAYER_CUES: Record<InventPayer, RegExp> = {
  sufferer: /自分|私|家|親|子ども|ひとり|一人|高齢|旅行|患者/u, shop: /店|通販|販売|サロン|宿/u, maker: /メーカー|製品|工場|開発/u,
  employer: /会社|職場|社員|部署|事務|経理/u, media: /記事|編集|配信|視聴|読者/u, school: /学校|先生|塾|生徒|学生|講座/u,
};

export const INVENT_TERMS = {
  accepted: '検収した時に、1 回',
  bought: '買った時に、1 回',
  monthly: '使っている間、毎月',
  license: '使ってよい期間ごと',
  referral: '紹介した先で、購入が承認された時',
} as const;
export type InventTerm = keyof typeof INVENT_TERMS;

/** 届け方。public は、自分の名前のアカウントや公開の頁が要るか。 */
export const INVENT_ROUTES = {
  request: { label: '募集に応え、相手だけに渡す', public: false },
  client: { label: '相手の頁や道具の中に納める', public: false },
  listing: { label: '売り場に商品として置く', public: true },
  own: { label: '自分の頁で配る', public: true },
} as const;
export type InventRoute = keyof typeof INVENT_ROUTES;

type Form = {
  /** 困りごとの文に、この形が効く時の言葉。順番だけに使い、当たらない形も消さない。 */
  cue: RegExp;
  /** 渡す物（困りごとの文に続けて読む）。 */
  outcome: string; label: string; payers: readonly InventPayer[]; terms: readonly InventTerm[]; routes: readonly InventRoute[];
  needs: readonly NoahCapability[];
  /** お金を使わずに、最初に作る見本。 */
  trial: string;
  /** やめる印。数えられる事だけ。 */
  stop: string;
  /** 同じ物が、くり返し要るか。 */
  repeats: boolean;
};

/** 成果の形。能力は、稼ぎ方の設計図と同じ名前（lib/noah-business.ts）。 */
export const INVENT_FORMS = {
  compare: { cue: /選べ|迷|比べ|どれ|違い/u, label: '選べる表', outcome: '迷う所を同じ物差しで並べ、選べるようにした表', payers: ['shop', 'maker', 'media'], terms: ['accepted', 'license'], routes: ['client', 'request'], needs: ['research.web', 'research.read', 'content.script'], trial: '候補 3 つだけの表を 1 枚作る', stop: '同じ物差しで比べられる事実が 3 つ集まらない', repeats: true },
  calculator: { cue: /合う|サイズ|寸法|計算|足りる|分量|いくら/u, label: '入れると答えが出る道具', outcome: '条件を入れると、候補と、まだ分からない点が返る小さな道具', payers: ['sufferer', 'shop', 'employer'], terms: ['bought', 'monthly', 'accepted'], routes: ['listing', 'client'], needs: ['tool.spec', 'tool.build', 'tool.test'], trial: '条件 3 組で、答えが変わる道具を 1 つ作る', stop: '答えの根拠を、出どころ付きで書けない', repeats: false },
  template: { cue: /書き方|毎回|書類|申請|届け出|手順|一から/u, label: 'そのまま使える型', outcome: '書き込むだけで終わる型と、記入の見本', payers: ['sufferer', 'employer', 'school'], terms: ['bought', 'license'], routes: ['listing', 'client'], needs: ['product.digital', 'content.script'], trial: '型 1 枚と、記入した見本 1 枚を作る', stop: '初めて見た人が、説明なしで最後まで書けない', repeats: false },
  watch: { cue: /見逃|気づ|変わ|締切|締め切り|在庫|入荷|値下/u, label: '変わったら届く知らせ', outcome: '見張る先が変わった時だけ、変わった所と出どころが届く知らせ', payers: ['sufferer', 'employer', 'shop'], terms: ['monthly', 'accepted'], routes: ['client', 'own'], needs: ['research.web', 'research.read', 'notify.push'], trial: '公開の頁 1 つを 7 日見て、変わった所だけを書く', stop: '7 日のあいだ、変わった所が 1 つも無い', repeats: true },
  audit: { cue: /直し|ミス|不安|古い|守れて|売れない|離れ/u, label: '直す所の点検', outcome: '今ある物を点検し、直す所を、困る順に並べた報告', payers: ['shop', 'maker', 'employer'], terms: ['accepted', 'monthly'], routes: ['request', 'client'], needs: ['research.read', 'compliance.check', 'content.script'], trial: '公開の頁 1 つを点検し、直す所を 3 つ書く', stop: '直す所に、確かめられる理由が付かない', repeats: true },
  cleanup: { cue: /ばらばら|散らか|整理|一覧|転記|入力|写し|まとめ/u, label: '散らかった情報の整理', outcome: 'ばらばらの情報を、使える 1 つの一覧にそろえた物', payers: ['employer', 'shop', 'sufferer'], terms: ['accepted', 'monthly'], routes: ['request'], needs: ['gig.deliver', 'research.read'], trial: '作り物の 20 行を、決まった形にそろえる', stop: 'そろえ方の決まりを、10 行以内で書けない', repeats: true },
  explain: { cue: /分から|わから|難し|使い方|読めない|つまず|同じ質問/u, label: '分かるまでの説明', outcome: 'つまずく所だけを、順番に分かるようにした説明', payers: ['maker', 'school', 'shop'], terms: ['accepted', 'license'], routes: ['client', 'request'], needs: ['study.explain', 'content.script', 'content.image'], trial: 'いちばん多い質問 1 つに、絵 1 枚と文で答える', stop: '読んだ後に、同じ質問が残る', repeats: true },
  practice: { cue: /覚え|練習|試験|テスト|勉強/u, label: '練習の問題', outcome: '間違えやすい所だけを、答えの理由付きで練習できる問題', payers: ['school', 'sufferer', 'employer'], terms: ['bought', 'license', 'monthly'], routes: ['listing', 'client'], needs: ['study.exercise', 'study.explain'], trial: '問題 10 問と、答えの理由を作る', stop: '答えを、別の出どころで確かめられない', repeats: true },
  localize: { cue: /外国|英語|海外|翻訳|訳/u, label: '別の言葉の版', outcome: '別の国の人が、そのまま使える言葉と単位に直した版', payers: ['shop', 'maker', 'media'], terms: ['accepted'], routes: ['request', 'client'], needs: ['gig.deliver', 'content.script'], trial: '公開の説明 1 頁を、別の言葉と単位に直す', stop: '直した版を、その言葉が分かる人が読めない', repeats: true },
  visual: { cue: /見た目|写真|伝わ|イメージ|思い浮か/u, label: '使う場面の絵や動画', outcome: '使う前に、使った後が目で分かる絵か短い動画', payers: ['shop', 'maker', 'media'], terms: ['accepted', 'license'], routes: ['client', 'request'], needs: ['content.image', 'content.video'], trial: '使う前と後の絵を 1 組作る', stop: '絵だけを見た人が、何の物か言えない', repeats: true },
  curate: { cue: /おすすめ|見つから|探し|合う物/u, label: '合う物の紹介', outcome: '条件に合う物だけを選び、合わない人も書いた紹介', payers: ['maker', 'shop'], terms: ['referral'], routes: ['own'], needs: ['research.offer', 'content.article', 'compliance.check', 'publish.blog'], trial: '合う人・合わない人を書いた紹介を 1 本、公開せずに作る', stop: '広告と書いた上で、すすめる理由が残らない', repeats: true },
  desk: { cue: /問い合わせ|質問|返事|電話|対応|待た/u, label: '問い合わせの一次受け', outcome: 'よくある問い合わせに答え、答えられない物だけを人へ渡す窓口', payers: ['shop', 'employer', 'school'], terms: ['monthly'], routes: ['client'], needs: ['support.reply', 'research.read'], trial: '作り物の問い合わせ 20 件に答え、人へ渡す物を分ける', stop: '決まりに無い事へ、答えを作ってしまう', repeats: true },
} as const satisfies Record<string, Form>;
export type InventForm = keyof typeof INVENT_FORMS;
const FORMS = Object.entries(INVENT_FORMS) as [InventForm, Form][];

/** 見つけた事。paid＝実際に払われた記録・公開の価格、request＝期限か予算のある募集、voice＝困っている声。 */
export type InventObservation = { kind: 'paid' | 'request' | 'voice'; url: string; seenAt: string; payer?: InventPayer };
export type InventAsk = {
  /** 困りごと（1 文）。 */
  problem: string;
  /** 本人の守りたい事。 */
  avoid?: readonly ('public-account' | 'sns' | 'phone-or-meeting')[];
  observations?: readonly InventObservation[];
  /** 前に試してやめた案の鍵（inventKey）。同じ物を、言い方を替えて出さない。 */
  dropped?: readonly string[];
  /** 前に試して、届かなかった届け方。 */
  skipRoutes?: readonly InventRoute[];
  now: number;
};
export type InventEvidence = 'paid' | 'request' | 'hypothesis';
export type InventIdea = {
  key: string; form: InventForm; payer: InventPayer; term: InventTerm; route: InventRoute;
  title: string; offer: string; trial: string; stop: string;
  /** 払われた証拠の段。声だけなら、いつも hypothesis。 */
  evidence: InventEvidence;
  /** 困りごとの言葉との合い方（0〜3）。順番だけに使う。 */
  fit: number;
  needs: readonly NoahCapability[]; gaps: readonly NoahCapability[];
  /** 本人だけができる事（外へ出す前に、必ず通る）。 */
  ownerSteps: readonly string[];
  unknowns: readonly string[];
};

const FRESH_MS = 90 * 86_400_000;
const PROBLEM_MAX = 200;
/** 商売の同じ・違い。払う人の役・買う成果・払う条件の 3 つだけで決める。 */
export const inventKey = (idea: Pick<InventIdea, 'form' | 'payer' | 'term'>) => `${idea.payer}/${idea.form}/${idea.term}`;

const usable = (o: InventObservation, now: number) => {
  try {
    const at = Date.parse(o.seenAt);
    return new URL(o.url).protocol === 'https:' && Number.isFinite(at) && at <= now && now - at <= FRESH_MS;
  } catch { return false; }
};
/** 案の証拠の段。出どころと日付があり、90 日以内で、払う人の役が合う物だけを見る。 */
function evidenceFor(payer: InventPayer, seen: readonly InventObservation[]): InventEvidence {
  const mine = seen.filter((o) => o.payer === payer);
  return mine.some((o) => o.kind === 'paid') ? 'paid' : mine.some((o) => o.kind === 'request') ? 'request' : 'hypothesis';
}

/** できる案を、広く作る。1 つの商売（inventKey）は 1 回だけ。避けたい事に触れる案は出さない。 */
export function inventIdeas(ask: InventAsk, verified: Partial<Record<NoahCapability, readonly string[]>>): InventIdea[] {
  const problem = ask.problem.normalize('NFC').replace(/\s+/gu, ' ').trim().replace(/[。.]+$/u, '');
  if (!problem || problem.length > PROBLEM_MAX) return [];
  const avoid = new Set(ask.avoid ?? []), dropped = new Set(ask.dropped ?? []);
  const seen = (ask.observations ?? []).filter((o) => usable(o, ask.now));
  const ideas: InventIdea[] = [];
  for (const [form, f] of FORMS) {
    const route = f.routes.find((r) => !ask.skipRoutes?.includes(r) && !(INVENT_ROUTES[r].public && (avoid.has('public-account') || avoid.has('sns') && r === 'own')));
    if (!route) continue;
    const gaps = f.needs.filter((c) => !verified[c]?.length);
    for (const payer of f.payers) for (const term of f.terms) {
      const key = inventKey({ form, payer, term });
      if (dropped.has(key)) continue;
      const evidence = evidenceFor(payer, seen);
      ideas.push({
        key, form, payer, term, route, evidence, fit: Number(f.cue.test(problem)) * 2 + Number(PAYER_CUES[payer].test(problem)), needs: f.needs, gaps,
        title: `${INVENT_PAYERS[payer]}へ、${f.label}`,
        offer: `「${problem}」に、${f.outcome}を渡す。${INVENT_ROUTES[route].label}。`,
        trial: `${f.trial}。お金を使わず、公開もしない。`, stop: `${f.stop}時は、やめる。`,
        ownerSteps: ['相手や売り場の決まりへの同意', ...(INVENT_ROUTES[route].public ? ['公開する前の確かめ'] : ['相手へ送る前の確かめ']), 'お金の受け取り先の登録'],
        unknowns: [
          ...(evidence === 'hypothesis' ? [`${INVENT_PAYERS[payer]}が、これに払った記録`] : []),
          'AI で作った物を渡してよいかの、相手の決まり',
          ...(gaps.length ? ['足りない工程を、Eve が作れるか'] : []),
        ],
      });
    }
  }
  return ideas.sort(byFirstTry);
}

/** 稼ぐ運転で、今すぐ始められる案か。部品がそろい、商品のファイルまで作れる形だけ。ほかの形は、部品ができた時に足す。 */
const RUN_FORMS: ReadonlySet<InventForm> = new Set<InventForm>(['template']);
export const inventRunnable = (idea: InventIdea) => !idea.gaps.length && RUN_FORMS.has(idea.form);
/** 稼ぐ運転に入れる困りごとの長さ。商品の題と表紙に入る字数。 */
export const INVENT_RUN_PROBLEM_MAX = 60;

const LEVEL: Record<InventEvidence, number> = { paid: 0, request: 1, hypothesis: 2 };
const TERM_ORDER: Record<InventTerm, number> = { accepted: 0, bought: 1, monthly: 2, license: 3, referral: 4 };
/** 先に試す順。証拠 → 困りごととの合い方 → 足りない工程の少なさ → 公開の要らない道 → 入金までの近さ → くり返し。金額は使わない。 */
function byFirstTry(a: InventIdea, b: InventIdea) {
  return LEVEL[a.evidence] - LEVEL[b.evidence] || b.fit - a.fit || a.gaps.length - b.gaps.length
    || Number(INVENT_ROUTES[a.route].public) - Number(INVENT_ROUTES[b.route].public) || TERM_ORDER[a.term] - TERM_ORDER[b.term]
    || Number(INVENT_FORMS[b.form].repeats) - Number(INVENT_FORMS[a.form].repeats) || (a.key < b.key ? -1 : a.key > b.key ? 1 : 0);
}

/** 見せる案。上から選ぶが、成果の形も払う人も、できるだけ重ねない（似た案だけが並ぶのを防ぐ）。 */
export function inventPick(ideas: readonly InventIdea[], count = 3): InventIdea[] {
  const picked: InventIdea[] = [];
  const take = (fits: (idea: InventIdea) => boolean) => {
    for (const idea of ideas) if (picked.length < count && !picked.includes(idea) && fits(idea)) picked.push(idea);
  };
  // 困りごとに合う形があるうちは、払う人が重なっても、合う形を先に出す。
  take((idea) => idea.fit >= 3 && picked.every((p) => p.form !== idea.form));
  take((idea) => idea.fit >= 2 && picked.every((p) => p.form !== idea.form && p.payer !== idea.payer));
  take((idea) => idea.fit >= 2 && picked.every((p) => p.form !== idea.form));
  take((idea) => picked.every((p) => p.form !== idea.form && p.payer !== idea.payer));
  take((idea) => picked.every((p) => p.form !== idea.form));
  return picked;
}

/** 試した結果。measured が偽の時は、失敗に数えない。 */
export type InventResult = { measured: boolean; reached: boolean; replied: boolean; accepted: boolean; paid: boolean; stopped?: boolean };
export type InventNext = { act: 'stop' | 'measure' | 'route' | 'offer' | 'payer' | 'collect' | 'repeat'; text: string };
/** 次の一手。替えるのは、いつも 1 つだけ。本人が止めたら、ほかの何よりも先に止まる。 */
export function inventNext(result: InventResult): InventNext {
  if (result.stopped) return { act: 'stop', text: '本人が止めたので、次の案も始めません。' };
  if (result.paid) return { act: 'repeat', text: '入金を確かめました。同じ相手に、次に要る物を聞きます。' };
  if (result.accepted) return { act: 'collect', text: '検収は済みました。入金の記録を確かめます。まだ売上に数えません。' };
  if (!result.measured) return { act: 'measure', text: '届いたかが分かりません。やり直す前に、数え方を直します。' };
  if (!result.reached) return { act: 'route', text: '相手に届いていません。届け方だけを替えます。' };
  if (!result.replied) return { act: 'payer', text: '届いたのに、返事がありません。払う人だけを替えます。' };
  return { act: 'offer', text: '返事はありました。渡す物だけを直します。' };
}

/** 選んだ案を、Eve に渡す設計の頼み。送るのは本人。 */
export function inventRequest(idea: InventIdea): string {
  return [
    `新しい商売の案から、Agent を作りたい。${idea.offer}`,
    `払う人: ${INVENT_PAYERS[idea.payer]}。払う時: ${INVENT_TERMS[idea.term]}。`,
    `最初の仕事: ${idea.trial}`, `やめる時: ${idea.stop}`,
    'この Agent は見本を作る所まで。外への送信・公開・申込・支払いは、本人がする。金額や売れる見込みは書かない。',
  ].join('\n');
}
