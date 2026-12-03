/**
 * 棚の画面の文と、入口が返す形（task 110）。画面（components/noah-shelf.tsx・noah-shelf-review.tsx）と、保存の側（lib/noah-shelf-store.ts）の両方が読む。
 * ここは、表にも、Noah の他の部品にも触らない（画面の bundle へ入るため。型は、型としてだけ読む）。
 * 仕様: docs/noah/spec-110-shelf.md の 10 章。
 */
import type { NoahMaterial, NoahPackage, NoahPackageReason, NoahRunPlace, NoahShelfId } from './noah-shelf.ts';

/** 棚の画面の文（決まった文。カードの名前と説明は運営の言葉で、提供者の説明とは別に出す）。 */
export const NOAH_SHELF_TEXT = {
  title: '棚',
  lead: 'やりたい仕事を選ぶだけで、使う道具は Noah が組んであります。',
  operatorNote: 'Noah の説明',
  use: '使う',
  noNumbers: 'まだ数字はありません',
  numbers: (n: { resultPercent: number | null; againPercent: number | null; seconds: number | null }) => [n.resultPercent !== null ? `成果が返った割合 ${n.resultPercent}%` : null, n.againPercent !== null ? `また使った人 ${n.againPercent}%` : null, n.seconds !== null ? `最初の成果まで 約 ${n.seconds < 60 ? `${n.seconds} 秒` : `${Math.round(n.seconds / 60)} 分`}` : null].filter((text): text is string => text !== null).join('・') || 'まだ数字はありません',
  hide: '表示しない',
  trial: '新しく入りました',
  priceHint: (yen: number) => `先に売った人の最低額: ${yen.toLocaleString('ja-JP')} 円（約束ではありません）`,
  owner: (steps: number, minutes: number) => (steps ? `あなたがやる事 ${steps} つ・約 ${minutes} 分` : `あなたがやる事 0・約 ${minutes} 分`),
  runs: { provider: '相手のサーバー', home: 'あなたの端末', noah: 'Noah の中' } satisfies Record<NoahRunPlace, string>,
  give: '渡す物',
  get: '受け取る物',
  advice: '助言まで（診断や、薬の指示はしません）',
} as const;
/** 載せていない理由の文（運営の画面）。 */
export const NOAH_SHELF_REASON_TEXT: Record<NoahPackageReason, string> = {
  retired: '外しました',
  draft: 'まだ動かして確かめていません',
  advice_unreviewed: '専門家の確かめが、まだです',
  later_chain: '工程をつなぐカードは、まだ出せません',
  later_home: 'あなたの端末で動くカードは、まだ出せません',
  step_missing: '工程の先がありません',
  step_not_running: '工程の先が、今は動きません',
  step_changed: '確かめた時から、中身が変わりました。もう一度動かしてください',
};

/** 棚に出す 1 枚（GET /api/noah/shelf）。 */
export type NoahShelfCard = {
  id: string; shelf: NoahShelfId; topic: NoahPackage['topic']; topicLabel: string; title: string; promise: string; give: string; get: string;
  priceHint: NoahPackage['priceHint'] | null; advice: boolean; runs: NoahRunPlace[]; ownerSteps: number; ownerMinutes: number;
  position: number; why: 'operator' | 'evidence' | 'trial' | 'personal'; target: string;
  /** カードに出す数（切り替え NOAH_SHELF_RANK が開いていて、5 人以上の実績がある時だけ。割合は、数えたそのまま）。 */
  numbers: { resultPercent: number | null; againPercent: number | null; seconds: number | null } | null;
  /** 工程（役割の順）。パッケージの中（役割ごとの Agent と順番・人が押す所・各 Agent へ送る物）を見せる（task 126 の 3.2）。 */
  steps: NoahShelfCardStep[];
};

/**
 * カードの工程 1 つ。接続先の host・URL は入れない（棚の応答に、接続先を出さない。tests/noah-shelf-store.test.mjs）。
 * sends: その工程へ送る物。person は本人が入れた物（カードの「渡す物」）。previous は前の工程の成果から、決まった取り出し方で（url・key・text。Eve が組んだ型でない時は null）。
 * press: 人が押す所。start は本人が入れて「始める」を押す。confirm は読み取りだけと宣言していない道具（最初の 1 回、中身を確かめて押す。lib/noah-ask.ts）。person は本人がやる工程。null は自動。
 */
export type NoahShelfCardStep = {
  role: string | null;
  kind: 'agent' | 'person';
  agent: { id: string; name: string } | null;
  tool: string;
  sends: { from: 'person' } | { from: 'previous'; material: NoahMaterial; pick: 'url' | 'key' | 'text' | null };
  consumes: NoahMaterial[];
  produces: NoahMaterial;
  press: 'start' | 'confirm' | 'person' | null;
  /** 次の候補（カードに書いてある時だけ。task 126 の 3.3）。同じ Agent を 2 回試してだめな時に、この順で替える。 */
  alternates?: { id: string; name: string }[];
};

/** ホームの最初の列と、パッケージの中の画面の文（task 126 の 3.2）。 */
export const NOAH_PACKAGE_TEXT = {
  rowTitle: 'パッケージ',
  rowLead: '1 つの仕事を、最後までやる組合せです。使う Agent と順番は、組んであります。',
  start: '始める',
  open: '中を見る',
  chain: (count: number) => `${count} つの工程をつなぐ`,
  agents: '中の Agent（役割の順）',
  stepsTitle: '役割ごとの Agent と順番',
  stepLabel: (index: number) => `${index} 番目`,
  sendsLabel: 'Agent へ送る物',
  sendsPerson: (give: string) => `あなたが入れる物（${give}）`,
  sendsPrevious: (material: string, pick: 'url' | 'key' | 'text' | null) => (pick === 'url' ? `前の工程の「${material}」の、最初の URL`
    : pick === 'key' ? `前の工程の「${material}」の中の、いちばん上の ID`
      : pick === 'text' ? `前の工程の「${material}」の文` : `前の工程の「${material}」`),
  pressLabel: 'あなたが押す所',
  press: { start: 'あなたが入れて、「始める」を押す', confirm: '最初の 1 回は、中身を確かめて押す', person: 'あなたがやる', auto: 'なし（自動で進む）' },
  privacy: 'Agent へ送るのは、ここに書いた物だけです。あなたの名前やアカウントは送りません。',
  person: 'あなた',
  rowLabel: '棚のパッケージ',
  previous: '前へ',
  next: '次へ',
} as const;

/** パッケージを動かす所の文（task 126 の 3.3。components/noah-package-run.tsx）。 */
export const NOAH_PACKAGE_RUN_TEXT = {
  title: 'このパッケージを始める',
  lead: '最初の Agent へ送る物を入れて「頼む」を押すと、役割の順に、最後の工程まで続けて頼みます。前の工程の成果は、上に書いた形で次の Agent へ送ります。',
  draft: '下書きです（運営だけに見えています）。1 回動かして最後の成果まで返ったら、運営の画面で「確かめた」を押せます。',
  needs: 'まず、この Agent につないでください。つないだら、この画面へ戻ると始められます。',
  connect: 'つなぐ',
  loading: '読み込んでいます…',
  unavailable: '今は、ここから始められません。少し待ってから、読み直してください。',
  reload: '読み直す',
  stalled: '進み具合を読めませんでした。少し待ってから、読み直してください。',
  progress: '進み具合',
  run: { running: '動いています', waiting: 'あなたの番です', succeeded: '最後の成果まで返りました', failed: '途中で止まりました', stopped: '止めました' },
  step: { pending: 'まだです', running: '動いています', waiting: 'あなたの番です', succeeded: '済みました', failed: 'できませんでした' },
  sent: '送った物',
  open: '成果を開く',
  final: '最後の成果を開く',
  attempts: (count: number) => `${count} 回頼みました`,
  switched: (name: string) => `次の候補の ${name} に替えました`,
  willSend: '送る物',
  confirm: '確かめて進める',
  confirmLead: 'この道具は、読み取りだけと宣言していません。送る物を確かめてから押してください。',
  input: '送る物を入れてください',
  retry: 'もう一度頼む',
  next: '次の候補に替える',
  done: '済んだ',
  stop: '止める',
  again: 'もう一度始める',
  usage: (calls: number) => `相手の道具を呼んだ回数 ${calls} 回・費用 0 円`,
  leave: 'この画面を閉じても、今の工程は最後まで進みます。次の工程は、この画面を開いた時に続きます。',
  yourTurn: '（あなたの番）',
  alternates: '次の候補（2 回だめな時に替える）',
} as const;

/** パッケージの中の画面（/noah/ready/agent が、ID が pkg: の時に開く）。pos は、棚で出した位置（開いた事を数える）。 */
export const noahShelfPackageHref = (id: string, position: number) => `/noah/ready/agent?${new URLSearchParams({ id, pos: String(position) }).toString()}`;
/** 運営の画面の 1 枚。 */
export type NoahShelfStateCard = {
  id: string; shelf: NoahShelfId; topic: NoahPackage['topic']; title: string; status: NoahPackage['status']; position: number; revision: number;
  listed: boolean; reason: NoahPackageReason | null; reasonStep: number | null; reasonText: string | null;
  verifiedAt: number | null; runs: number | null; reviewAt: number | null; advice: boolean; checkedAt: number | null; updatedAt: number; package: NoahPackage;
};

/** 相手のサーバーの道具 1 つのカードを押した時の行き先。系列の ID は `/` を含むので、query で渡す。 */
export const noahShelfTarget = (familyId: string, tool: string, pkg: string, position: number) =>
  `/noah/ready/agent?${new URLSearchParams({ id: familyId, tool, from: pkg, pos: String(position) }).toString()}`;

