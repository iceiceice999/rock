/**
 * Eve の組み方（task 126 の 3.1。2026-12-04）。棚のパッケージ（noah-package/1。1 つの仕事を最後までやる組合せ）を、決まった手順で組む。
 * 学習したモデルも乱数も使わない。同じ入力なら、いつも同じ結果（入力の並びにも依らない）。
 *
 * 1. 仕事の型（NOAH_PACKAGE_TYPES）は、棚の話題（lib/noah-shelf.ts の NOAH_SHELVES の topics）と、工程の能力（lib/noah-business.ts の NOAH_CAPABILITIES）から作った表。
 *    型ごとに、役割の枠（調べる → 読む など）、各枠が受け取る物・出す物（札）、その枠が入力をどこから受け取るか（本人か、前の工程の成果か）を決める。
 * 2. 各枠に、今動かせる Agent の道具を当てる。対象は、本番の一覧に載っていて、握手が通っている物（level 1 以上）だけ。
 *    相手に何かを起こす道具（送る・払う・申し込む等。名前の最初の語）と、呼ぶたびにお金が要ると書いた道具は、当てない（task 126 の 5 章）。
 * 3. 当てる順（task 126 の 3.1）: ① 能力の語が道具の説明と一致する数（道具の名前と説明が先、Agent の説明が次）② 成果が返った人数（Noah の実績）
 *    ③ 押すだけで頼める ④ 札がつながる（運営が確かめた札がある道具は、枠の札と同じ時だけ使う。最後に noahPackageChainProblem で確かめる）。
 *    ①〜③ が同じなら、系列の ID・道具の名前の順。
 * 4. 枠が 1 つでも埋まらない型は、パッケージにしない（理由を返す）。
 * 5. 組んだパッケージは下書き（status: 'draft'）。確かめた印は付けない。運営が 1 回動かして最後の成果まで返った時だけ「確かめた」にする（spec-110 の 4 章のまま）。
 *    Eve は自分が組んだ物を合格にしない（AGENTS.md 7 章）。
 *
 * 前の工程の成果を次の入力にする決まり（受け渡し）は、次の道具の必須の入力の項目の名前だけで決める（noahFieldKind）。値の取り出し方は、動かす所（task 126 の 3.3）が持つ。
 * 通信も保存もしない。仕様: docs/noah/spec-110-shelf.md の 19 章。
 */
import { noahCapabilityHits, type NoahCapability } from './noah-business.ts';
import { noahPackageChainProblem, parseNoahPackage, type NoahMaterial, type NoahPackage, type NoahPackageCheck, type NoahPackageStep, type NoahShelfId, type NoahTopic } from './noah-shelf.ts';

// ---------------------------------------------------------------------------
// 入力の項目の種類（受け渡しの決まり）
// ---------------------------------------------------------------------------

/** 入力の項目の種類。項目の名前だけで決める（決まった表。道具の説明は読まない）。 */
export type NoahFieldKind = 'url' | 'domain' | 'key' | 'query' | 'text';
const FIELD_KINDS: readonly (readonly [NoahFieldKind, (field: string) => boolean])[] = [
  ['domain', (field) => /^(domain|dominio|hostname|host)$/iu.test(field)],
  ['url', (field) => /^(url|uri|link|href|website|site|site_url|page_url|target_url|homepage)$/iu.test(field)],
  // ID・slug。snake_case（facility_id）と camelCase（facilityId）の両方。
  ['key', (field) => /^(id|slug|key)$/iu.test(field) || /_(id|slug)$/iu.test(field) || /[a-z0-9](Id|Slug)$/u.test(field)],
  ['query', (field) => /^(query|q|keyword|keywords|search|term|terms|name|topic|question|pregunta|subject)$/iu.test(field)],
  ['text', (field) => /^(text|texto|content|message|mensaje|markdown|body|prompt|input|copy|document|description)$/iu.test(field)],
];
export function noahFieldKind(field: string): NoahFieldKind | null {
  return FIELD_KINDS.find(([, test]) => test(field))?.[0] ?? null;
}

/**
 * 枠の入力。
 * 本人の枠（from: person）: form（入力欄のまま。必須は 3 つまでで、ID を求めない）・query（調べる語を 1 つ）・url（URL かドメインを 1 つ）。
 * 前の工程の枠（from: previous）: url（前の成果の最初の https の URL。ドメインの項目には、その host）・key（前の成果にある、同じ名前の値の最初の 1 つ）・text（前の成果の文）。
 */
export type NoahSlotInput = 'form' | 'query' | 'url' | 'key' | 'text';
export const NOAH_SLOT_INPUTS: { person: readonly NoahSlotInput[]; previous: readonly NoahSlotInput[] } = {
  person: ['form', 'query', 'url'], previous: ['url', 'key', 'text'],
};

// ---------------------------------------------------------------------------
// 仕事の型
// ---------------------------------------------------------------------------

export type NoahPackageSlot = {
  /** 役割の名前（画面で、工程の順に出す動詞）。 */
  role: string;
  /** 能力。その語を、道具の説明に当てる。 */
  capability: NoahCapability;
  /** 入力をどこから受け取るか。最初の枠は本人、2 つ目からは前の工程の成果。 */
  from: 'person' | 'previous';
  input: NoahSlotInput;
  consumes: readonly NoahMaterial[];
  produces: NoahMaterial;
  /** この工程で本人が使う分数（入力と確かめ）。 */
  ownerMinutes: number;
};
export type NoahPackageType = {
  /** できるパッケージの ID（pkg:eve-…）。 */
  id: string;
  shelf: NoahShelfId;
  topic: NoahTopic;
  /** 運営が決めた並び（小さいほど上）。複数工程の型を上にする。 */
  position: number;
  title: string;
  promise: string;
  give: string;
  get: string;
  slots: readonly NoahPackageSlot[];
  checks: readonly NoahPackageCheck[];
};

const urlFound: NoahPackageCheck = { id: 'url-found', text: '調べた結果に https の URL が 1 つ以上ある', judge: 'rule' };

/**
 * 仕事の型（2026-12-04）。本番の一覧（494 系列）の道具の説明に、能力の語を当てて埋まる事を確かめた。
 * 日本の人の仕事・勉強・暮らしで使う物で、渡す物と受け取る物が 1 行で言える物。健康の助言（spec-110 の 9 章）は入れない。
 */
export const NOAH_PACKAGE_TYPES: readonly NoahPackageType[] = [
  {
    id: 'pkg:eve-dougyou-ai-shindan', shelf: 'earn', topic: 'office', position: 1,
    title: '同業のサイトを探して、AI 検索への備えを診断する',
    promise: '業種と地域を入れると、Web でいちばん上に出た同業のサイトが、AI の検索に読まれる備えを確かめます。',
    give: '業種と地域（例: 江戸川区 歯医者）', get: 'いちばん上に出たサイトの、AI 検索への備えの結果',
    slots: [
      { role: '調べる', capability: 'research.web', from: 'person', input: 'query', consumes: ['topic'], produces: 'cited-report', ownerMinutes: 1 },
      { role: '診断する', capability: 'site.audit', from: 'previous', input: 'url', consumes: ['cited-report'], produces: 'analysis', ownerMinutes: 0 },
    ],
    checks: [urlFound, { id: 'diagnosed', text: '診断の結果に、通った確認と足りない確認が書いてある', judge: 'jev' }],
  },
  {
    id: 'pkg:eve-jisha-ai-shindan', shelf: 'earn', topic: 'office', position: 81,
    title: '自分のサイトの AI 検索への備えを診断する',
    promise: 'サイトの URL を入れると、AI の検索がそのサイトを読んで理解できるかを確かめ、足りない所を返します。',
    give: '自分のサイトの URL（例: https://example.co.jp）', get: 'AI 検索への備えの結果と、足りない所',
    slots: [{ role: '診断する', capability: 'site.audit', from: 'person', input: 'url', consumes: ['text'], produces: 'analysis', ownerMinutes: 1 }],
    checks: [{ id: 'diagnosed', text: '診断の結果に、通った確認と足りない確認が書いてある', judge: 'jev' }],
  },
  {
    id: 'pkg:eve-mail-settei', shelf: 'earn', topic: 'office', position: 82,
    title: '会社のメールの送信の設定を点検する',
    promise: 'ドメインを入れると、迷惑メールと間違われないための SPF・DKIM・DMARC の設定を確かめ、直し方を返します。',
    give: '会社のメールのドメイン（例: example.co.jp）', get: 'SPF・DKIM・DMARC の結果と、直す DNS の設定',
    slots: [{ role: '点検する', capability: 'mail.auth', from: 'person', input: 'url', consumes: ['text'], produces: 'analysis', ownerMinutes: 1 }],
    checks: [{ id: 'mail-records', text: 'SPF・DKIM・DMARC の、それぞれの結果がある', judge: 'jev' }],
  },
  {
    id: 'pkg:eve-shirabe-gakushu', shelf: 'learn', topic: 'study', position: 1,
    title: '調べ学習: テーマを調べて、いちばん上の資料を読む',
    promise: '調べたいテーマを入れると、Web で探して、いちばん上に出た資料の本文を、読みやすい形で返します。',
    give: '調べたいテーマ（例: 保育園 入園 申し込み 時期）', get: 'いちばん上の資料の本文と、その出典の URL',
    slots: [
      { role: '調べる', capability: 'research.web', from: 'person', input: 'query', consumes: ['topic'], produces: 'cited-report', ownerMinutes: 1 },
      { role: '読む', capability: 'research.read', from: 'previous', input: 'url', consumes: ['cited-report'], produces: 'cited-text', ownerMinutes: 0 },
    ],
    checks: [urlFound, { id: 'on-topic', text: '読んだ資料の本文が、入れたテーマに関係している', judge: 'jev' }],
  },
  {
    id: 'pkg:eve-sugaku-renshu', shelf: 'learn', topic: 'study', position: 81,
    title: '数学の練習問題を作ってもらう（英語）',
    promise: '単元や問題の数を選ぶと、答えの正しさが確かめてある数学の練習問題を、英語で作ります。',
    give: '（任意）単元・問題の数・難しさ', get: '数学の練習問題と、その答え（英語）',
    slots: [{ role: '問題を作る', capability: 'study.exercise', from: 'person', input: 'form', consumes: ['notes'], produces: 'quiz', ownerMinutes: 1 }],
    checks: [{ id: 'has-problems', text: '問題が 1 つ以上と、その答えがある', judge: 'jev' }],
  },
  {
    id: 'pkg:eve-sugaku-naze', shelf: 'learn', topic: 'study', position: 82,
    title: '数学の決まりが、なぜ成り立つかを図で学ぶ（英語）',
    promise: '知りたい決まりの名前を入れると、なぜ成り立つかを、図と一緒に英語で説明します。',
    give: '知りたい数学の決まり（例: square of a sum）', get: 'なぜ成り立つかの説明と図（英語）',
    slots: [{ role: '説明する', capability: 'study.explain', from: 'person', input: 'form', consumes: ['topic'], produces: 'guide', ownerMinutes: 1 }],
    checks: [{ id: 'explained', text: '決まりが成り立つ理由の説明がある', judge: 'jev' }],
  },
  {
    id: 'pkg:eve-hoikuen-kuwashiku', shelf: 'life', topic: 'home', position: 1,
    title: '保育園を名前で探して、くわしい情報を読む',
    promise: '保育園の名前を入れると、いちばん合う園を探して、その園の住所・連絡先・種類などの情報まで返します。',
    give: '保育園の名前（例: さくら保育園）', get: 'いちばん合う園の、住所・連絡先・種類などの情報',
    slots: [
      { role: '探す', capability: 'life.childcare', from: 'person', input: 'query', consumes: ['topic'], produces: 'guide', ownerMinutes: 1 },
      { role: '読む', capability: 'life.childcare', from: 'previous', input: 'key', consumes: ['guide'], produces: 'summary', ownerMinutes: 0 },
    ],
    checks: [
      { id: 'found', text: '見つかった園の名前に、入れた名前が入っている', judge: 'jev' },
      { id: 'details', text: '園の住所か、連絡先がある', judge: 'jev' },
    ],
  },
  {
    id: 'pkg:eve-fukushi-seido', shelf: 'life', topic: 'home', position: 2,
    title: '障害福祉の制度を調べて、解説の全文を読む',
    promise: '制度やサービスの名前を入れると、障害福祉の解説を探し、いちばん合う記事の全文を出典つきで返します。',
    give: '制度やサービスの名前（例: 就労継続支援）', get: 'いちばん合う解説の全文と、その出典',
    slots: [
      { role: '探す', capability: 'life.welfare', from: 'person', input: 'query', consumes: ['topic'], produces: 'guide', ownerMinutes: 1 },
      { role: '読む', capability: 'life.welfare', from: 'previous', input: 'key', consumes: ['guide'], produces: 'cited-text', ownerMinutes: 0 },
    ],
    checks: [
      { id: 'on-topic', text: '解説の本文が、入れた制度に関係している', judge: 'jev' },
      { id: 'source', text: '本文に https の出典が 1 つ以上ある', judge: 'rule' },
    ],
  },
  {
    id: 'pkg:eve-tedori-keisan', shelf: 'life', topic: 'home', position: 81,
    title: '日本の会社員の手取りを計算する',
    promise: '月給か年収を入れると、保険料と税を差し引いた手取りの目安と、引かれる額の内訳を返します。',
    give: '月給か年収（額面）と、年齢・住む都道府県', get: '手取りの目安と、引かれる額の内訳',
    slots: [{ role: '計算する', capability: 'life.payroll', from: 'person', input: 'form', consumes: ['notes'], produces: 'analysis', ownerMinutes: 1 }],
    checks: [{ id: 'net', text: '手取りの額と、引かれる額の内訳がある', judge: 'jev' }],
  },
];

/** 型そのものの誤り（試験と、組む前の確かめ）。枠の入力の決まり・札のつながり・カードの規則（parseNoahPackage）。 */
export function noahPackageTypeProblem(type: NoahPackageType): string | null {
  if (!type.slots.length) return '枠がありません。';
  for (const [index, slot] of type.slots.entries()) {
    const from = index === 0 ? 'person' : 'previous';
    if (slot.from !== from) return `枠 ${index + 1} は、${from === 'person' ? '本人' : '前の工程'}から受け取ります。`;
    if (!NOAH_SLOT_INPUTS[from].includes(slot.input)) return `枠 ${index + 1} の入力（${slot.input}）は、${from} の枠では使えません。`;
  }
  const have = [...type.slots[0].consumes], want = type.slots[type.slots.length - 1].produces;
  const steps = type.slots.map((slot, index): NoahPackageStep => ({ ref: { kind: 'family', familyId: `type-check-${index}`, tool: 'tool' }, consumes: [...slot.consumes], produces: slot.produces, ownerMinutes: slot.ownerMinutes }));
  const chain = noahPackageChainProblem(have, want, steps);
  if (chain) return chain;
  try { packageOf(type, steps); } catch (error) { return error instanceof Error ? error.message : String(error); }
  return null;
}
function packageOf(type: NoahPackageType, steps: NoahPackageStep[]): NoahPackage {
  return parseNoahPackage({
    schema: 'noah-package/1', id: type.id, shelf: type.shelf, topic: type.topic, title: type.title, promise: type.promise, give: type.give, get: type.get,
    have: [...type.slots[0].consumes], want: type.slots[type.slots.length - 1].produces, steps, checks: type.checks.map((check) => ({ ...check })),
    position: type.position, status: 'draft', revision: 1,
  });
}

// ---------------------------------------------------------------------------
// 道具（今動かせる Agent の、道具 1 つ）
// ---------------------------------------------------------------------------

/** 当てる対象の道具。呼ぶ側が、本番の一覧の今の事実と、道具の定義（同梱の写し）から作る（noahAssemblyTools）。 */
export type NoahAssemblyTool = {
  familyId: string;
  tool: string;
  /** 道具の説明（提供者の説明の最初の 1 文と、日本語の 1 行）。 */
  description: string;
  /** Agent（系列）の名前と説明。 */
  agent: string;
  /** 本番の一覧に載っている（取り下げ・隠しなし）。 */
  listed: boolean;
  /** 握手の段。1: 握手が通った。2: 人が動かして成果が返った。 */
  level: 0 | 1 | 2;
  /** 成果が返った人数（本番の一覧の users。スマホから接続して頼み、成果が出た人の数）。Noah の実績。 */
  people: number;
  /** 押すだけで頼める（本番の一覧の oneTap）。 */
  oneTap: boolean;
  /** 必須の入力（項目の名前と型。型が分からない時は null）。 */
  required: readonly { field: string; type: string | null }[];
  /** 運営が確かめた札。あれば、枠の札と同じ時だけ使う（つながらない道具は飛ばす）。 */
  labels?: { consumes: readonly NoahMaterial[]; produces: NoahMaterial } | null;
};

/** 相手に何かを起こす道具の、名前の最初の語。こうした道具は組まない（支払い・送信・公開を、人が押さずに進めない。task 126 の 5 章）。 */
const WRITE_VERBS = new Set([
  'add', 'apply', 'approve', 'archive', 'bid', 'book', 'buy', 'cancel', 'checkout', 'claim', 'configure', 'create', 'delete', 'deploy', 'disable', 'dispute', 'edit',
  'enable', 'follow', 'fund', 'invite', 'join', 'mark', 'mint', 'move', 'nominate', 'order', 'pay', 'post', 'publish', 'purchase', 'rate', 'refund', 'register',
  'reject', 'remove', 'request', 'reserve', 'send', 'set', 'sign', 'start', 'submit', 'swap', 'trade', 'transfer', 'update', 'upload', 'vote', 'write',
]);
/** 呼ぶたびにお金が要る・前払いの残高を使う、と道具か Agent の説明に書いてある印。こうした道具も組まない。 */
const PAID = /\$\s?\d|\bx402\b|\busdc\b|\bpaid\b|\bpremium\b|\bcredits?\b|\bbalance\b|\bper call\b|pay-per|有料|課金|残高|払う/iu;
const SIMPLE_TYPES = new Set(['string', 'number', 'integer', 'boolean', 'array']);

/** 道具の名前を、語の並びにする（snake_case・camelCase・記号の区切り）。能力の語の照合に使う。 */
export function noahToolWords(name: string): string {
  return name.replace(/([a-z0-9])([A-Z])/gu, '$1 $2').replace(/[_\-.:/]+/gu, ' ').trim();
}
const writes = (tool: NoahAssemblyTool) => WRITE_VERBS.has(noahToolWords(tool.tool).split(' ')[0]?.toLowerCase() ?? '');
const paid = (tool: NoahAssemblyTool) => PAID.test(tool.description) || PAID.test(tool.agent);

/** その道具が、その枠の入力で頼めるか。必須の入力の数と、項目の種類で決める。 */
export function noahToolFitsSlot(tool: Pick<NoahAssemblyTool, 'required'>, slot: Pick<NoahPackageSlot, 'from' | 'input'>): boolean {
  const required = tool.required;
  if (!required.every((field) => field.type !== null && SIMPLE_TYPES.has(field.type))) return false;
  if (slot.from === 'person' && slot.input === 'form') return required.length <= 3 && !required.some((field) => noahFieldKind(field.field) === 'key');
  if (required.length !== 1) return false;
  const [only] = required, kind = noahFieldKind(only.field);
  if (slot.input === 'key') return slot.from === 'previous' && (only.type === 'string' || only.type === 'integer') && kind === 'key';
  if (only.type !== 'string') return false;
  if (slot.input === 'url') return kind === 'url' || kind === 'domain';
  if (slot.input === 'query') return slot.from === 'person' && (kind === 'query' || kind === 'text');
  if (slot.input === 'text') return slot.from === 'previous' && (kind === 'text' || kind === 'query');
  return false;
}

// ---------------------------------------------------------------------------
// 組む
// ---------------------------------------------------------------------------

/** 1 つの枠に当てた道具と、その順位の元。 */
export type NoahAssemblyPick = { familyId: string; tool: string; toolHits: number; agentHits: number; people: number; oneTap: boolean };
export type NoahAssembled = {
  typeId: string;
  /** 下書きのパッケージ（parseNoahPackage を通した物）。 */
  package: NoahPackage;
  /** 枠ごとに当てた道具。 */
  picks: NoahAssemblyPick[];
  /**
   * 枠ごとの、次の候補（同じ決まりで並べた次の物。多くて NOAH_ASSEMBLY_ALTERNATES 個）。パッケージの工程の alternates にも書く。
   * 動かす所（task 126 の 3.3）が、同じ Agent を 2 回試してだめな時に、この順で替える。
   */
  alternates: NoahAssemblyPick[][];
};
export type NoahAssemblySkip = { typeId: string; slot: number | null; reason: 'type' | 'no_candidate' | 'chain'; detail: string };
export const NOAH_ASSEMBLY_ALTERNATES = 2;
/**
 * 次の候補に置く道具の決まり（task 126 の 3.3）。替えて同じ仕事ができる物だけにする。
 * ① 当てた Agent と別の Agent（系列）。同じ系列の別の道具は、Agent が止まった時の替えにならない。
 * ② 枠の入力が 1 つの値（query・url・key・text）。本人の入力欄そのままの枠（form）は、道具ごとに入力欄が違うので替えない。
 * ③ 能力の語が、道具の名前と説明に、この数以上当たる。Agent の説明だけで当たった道具は、替えに使わない。
 */
export const NOAH_ASSEMBLY_ALTERNATE_HITS = 2;

type Ranked = NoahAssemblyPick & { source: NoahAssemblyTool };
const keyOf = (item: { familyId: string; tool: string }) => `${item.familyId}\u0000${item.tool}`;
const compare = (a: Ranked, b: Ranked) => b.toolHits - a.toolHits || b.agentHits - a.agentHits || b.people - a.people || Number(b.oneTap) - Number(a.oneTap)
  || (a.familyId < b.familyId ? -1 : a.familyId > b.familyId ? 1 : 0) || (a.tool < b.tool ? -1 : a.tool > b.tool ? 1 : 0);
const pickOf = ({ source: _source, ...pick }: Ranked): NoahAssemblyPick => pick;
/** 運営が確かめた札が、枠の札と同じか（札が無い道具は、枠の札で動かす）。 */
const labelsFit = (labels: NoahAssemblyTool['labels'], slot: NoahPackageSlot) => !labels
  || (labels.produces === slot.produces && labels.consumes.length === slot.consumes.length && labels.consumes.every((item) => slot.consumes.includes(item)));

/** その枠に当てられる道具を、当てる順に並べる（札は見ない。札は組む時に見る）。 */
export function noahRankSlotTools(tools: readonly NoahAssemblyTool[], slot: NoahPackageSlot): (NoahAssemblyPick & { labels: NoahAssemblyTool['labels'] })[] {
  return rank(tools.filter(usable), slot).map((item) => ({ ...pickOf(item), labels: item.source.labels ?? null }));
}
const usable = (tool: NoahAssemblyTool) => tool.listed && tool.level >= 1 && !writes(tool) && !paid(tool);
function rank(tools: readonly NoahAssemblyTool[], slot: NoahPackageSlot): Ranked[] {
  return tools.flatMap((tool): Ranked[] => {
    if (!noahToolFitsSlot(tool, slot)) return [];
    const toolHits = noahCapabilityHits(slot.capability, `${noahToolWords(tool.tool)} ${tool.description}`), agentHits = noahCapabilityHits(slot.capability, tool.agent);
    return toolHits + agentHits > 0 ? [{ familyId: tool.familyId, tool: tool.tool, toolHits, agentHits, people: tool.people, oneTap: tool.oneTap, source: tool }] : [];
  }).sort(compare);
}

/**
 * 型ごとに、枠を前から埋めて、下書きのパッケージを作る。同じ道具は 1 つの型の中で 2 回使わない。
 * 返す物: 組めた型（パッケージ・当てた道具・次の候補）と、組めなかった型（どの枠で、なぜ）。
 */
export function assembleNoahPackages(tools: readonly NoahAssemblyTool[], types: readonly NoahPackageType[] = NOAH_PACKAGE_TYPES): { assembled: NoahAssembled[]; skipped: NoahAssemblySkip[] } {
  const live = tools.filter(usable);
  const assembled: NoahAssembled[] = [], skipped: NoahAssemblySkip[] = [];
  for (const type of types) {
    const problem = noahPackageTypeProblem(type);
    if (problem) { skipped.push({ typeId: type.id, slot: null, reason: 'type', detail: problem }); continue; }
    const steps: NoahPackageStep[] = [], picks: NoahAssemblyPick[] = [], rest: Ranked[][] = [], used = new Set<string>();
    let failed: NoahAssemblySkip | null = null;
    for (const [index, slot] of type.slots.entries()) {
      const ranked = rank(live.filter((tool) => !used.has(keyOf(tool))), slot);
      if (!ranked.length) { failed = { typeId: type.id, slot: index, reason: 'no_candidate', detail: `「${slot.role}」に当てられる道具がありません。` }; break; }
      // ④ 札がつながる: 運営が確かめた札がある道具は、枠の札と同じ時だけ使う。
      const connecting = ranked.filter((item) => labelsFit(item.source.labels, slot));
      if (!connecting.length) { failed = { typeId: type.id, slot: index, reason: 'chain', detail: `「${slot.role}」の候補は、どれも札がつながりません。` }; break; }
      const chosen = connecting[0];
      used.add(keyOf(chosen));
      steps.push({ ref: { kind: 'family', familyId: chosen.familyId, tool: chosen.tool }, consumes: [...slot.consumes], produces: slot.produces, ownerMinutes: slot.ownerMinutes });
      picks.push(pickOf(chosen));
      rest.push(connecting.slice(1));
    }
    if (failed) { skipped.push(failed); continue; }
    const chain = noahPackageChainProblem([...type.slots[0].consumes], type.slots[type.slots.length - 1].produces, steps);
    if (chain) { skipped.push({ typeId: type.id, slot: type.slots.length - 1, reason: 'chain', detail: chain }); continue; }
    // 次の候補は、同じ型の別の枠に当てた道具を除き、上の決まり（NOAH_ASSEMBLY_ALTERNATE_HITS）に合う物を、前から決まった数だけ。系列は重ねない。
    const alternates = rest.map((items, index) => {
      if (type.slots[index].input === 'form') return [];
      const families = new Set([picks[index].familyId]);
      return items.filter((item) => {
        if (used.has(keyOf(item)) || item.toolHits < NOAH_ASSEMBLY_ALTERNATE_HITS || families.has(item.familyId)) return false;
        families.add(item.familyId);
        return true;
      }).slice(0, NOAH_ASSEMBLY_ALTERNATES).map(pickOf);
    });
    const written = steps.map((step, index) => (alternates[index].length ? { ...step, alternates: alternates[index].map(({ familyId, tool }) => ({ familyId, tool })) } : step));
    assembled.push({ typeId: type.id, package: packageOf(type, written), picks, alternates });
  }
  return { assembled, skipped };
}

/** 型の ID から型を引く（パッケージの ID と同じ）。Eve が組んだパッケージの、役割の名前と受け渡しを読む所が使う。 */
export function noahPackageType(id: string): NoahPackageType | null {
  return NOAH_PACKAGE_TYPES.find((type) => type.id === id) ?? null;
}

// ---------------------------------------------------------------------------
// 本番の一覧と、同梱の道具の定義から、当てる対象を作る
// ---------------------------------------------------------------------------

/** 本番の公開の一覧（GET /api/noah/intake の items）の 1 件。載っている系列だけが返る。 */
export type NoahListingItem = {
  id: string; name: string; summary?: string | null; summaryJa?: string | null;
  section: 'ran' | 'new'; users: number; oneTap: boolean; tools: number;
};
/** 同梱の道具の定義の写し（data/noah-tool-catalog.json の series の 1 件。新しい順に並ぶ）。 */
export type NoahCatalogEntry = { toolsSha256: string; tools: readonly { name: string; summary?: string; inputs: readonly { field: string; type: string | null; required: boolean }[] }[] };
/** 道具の説明の日本語の 1 行（data/noah-tool-summary-ja.json の series の 1 件。道具の名前 → 元の説明ごとの訳）。 */
export type NoahToolJa = Record<string, readonly { summary?: string; ja?: string }[] | undefined>;

/**
 * 一覧の 1 件ごとに、写しの新しい方から、道具の数が本番と同じ写しを選び、道具を当てる対象にする。
 * 写しが無い系列・道具の数が合う写しが無い系列は、道具が分からないので入れない（数を返す）。
 */
export function noahAssemblyTools(listing: readonly NoahListingItem[], catalog: Readonly<Record<string, NoahCatalogEntry | readonly NoahCatalogEntry[] | undefined>>, ja: Readonly<Record<string, NoahToolJa | undefined>> = {}) {
  const tools: NoahAssemblyTool[] = [];
  let withTools = 0, missing = 0, changed = 0;
  for (const item of listing) {
    const found = Object.hasOwn(catalog, item.id) ? catalog[item.id] : undefined;
    const entries: readonly NoahCatalogEntry[] = !found ? [] : Array.isArray(found) ? found : [found as NoahCatalogEntry];
    if (!entries.length) { missing++; continue; }
    const entry = entries.find((candidate) => candidate.tools.length === item.tools);
    if (!entry) { changed++; continue; }
    withTools++;
    const agent = [item.name, item.summary ?? '', item.summaryJa ?? ''].filter(Boolean).join(' ');
    const lines = (Object.hasOwn(ja, item.id) ? ja[item.id] : undefined) ?? {};
    for (const tool of entry.tools) {
      const translated = Object.hasOwn(lines, tool.name) ? lines[tool.name] : undefined;
      const line = translated?.find((row) => row.summary === tool.summary)?.ja ?? translated?.[0]?.ja ?? '';
      tools.push({
        familyId: item.id, tool: tool.name, description: [tool.summary ?? '', line].filter(Boolean).join(' '), agent,
        listed: true, level: item.section === 'ran' ? 2 : 1, people: item.users, oneTap: item.oneTap,
        required: tool.inputs.filter((field) => field.required).map(({ field, type }) => ({ field, type })),
      });
    }
  }
  return { tools, families: { listed: listing.length, withTools, missing, changed } };
}
