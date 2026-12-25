/**
 * Sky の Package が「利用者の Agent」か「Agent でない Tool」かを、出品者が自分で書けない印で見分ける。
 * 根拠: 審議の記録 noah-fees の R-noah-fees-01 と、W-noah-fees-2 の条件 1。
 *
 * 使う印は、Noah が作った公開の記録:
 * - 配布の固定版（保存された仕様の source.artifact）。包みの表（sky_tool_packages）は、固定版のある包みを、
 *   その本人の Noah の登録の行（noah_agent_uploads）と、番号・hash・名前・大きさが合う時だけ入れる
 *   （lib/sky-tool-package-store.ts の create。どの入口から来ても、この 1 つの文を通る）。
 *   保存された仕様は、後から書き換えられない（版ごとに 1 行。審査は、その仕様の hash に付く）。
 *   だから、保存された仕様に固定版がある事は、出品者が欄に書くだけでは作れない。
 * - 読む時に、もう一度、Noah の登録の行と突き合わせる（この確かめが入る前の古い行のため）。
 *   名義の売り買いで包みの持ち主が替わっても、登録の行は元の人のまま残るので、ここでは持ち主を比べない。
 *   登録を消した後（deleted_at）も、行は残るので読める。
 *
 * 見ない物: 出品者が書ける名前・説明・値段。これらを書き替えても、答えは変わらない。
 * 出品者が書けるタグ・分類（fund.tags・fund.categories）は、「止める」方にだけ使う: 出品者が自分で Agent と分類したのに、
 * Noah の登録の記録が無い包みは、10% とも 0% とも決めずに止める。書いても、率は下がらない（売れなくなるだけ）。
 *
 * 答えは 3 つ。agent（Noah の記録で確かめた）・tool（Agent の記録も、Agent という分類も無い）・unknown（決められない。理由つき）。
 * unknown の時、呼ぶ側は、率を決めずに止めて、理由を出す。
 */
import { labelsNoahAgent } from './noah-agent-package-view.ts';
import { NOAH_AGENT_LABEL_LINUX_USER_TEXT, NOAH_AGENT_LABEL_SELLER_TEXT } from './noah-fee-text.ts';
import { USAGE_TAKE_BPS } from './noah-fee-policy.ts';
import { SKY_TOOL_COMMISSION_BPS } from './sky-marketplace-policy.ts';

type Database = Pick<D1Database, 'prepare'>;

export type SkyPackageKind = 'agent' | 'tool';
export type SkyPackageKindBasis = 'noah_public_record' | 'no_noah_record';
export type SkyPackageKindReason =
  | 'package_missing'
  | 'manifest_unreadable'
  | 'noah_record_unreadable'
  | 'noah_record_mismatch'
  | 'noah_id_without_record'
  | 'agent_label_without_record';
export type SkyPackageKindKnown = { kind: SkyPackageKind; basis: SkyPackageKindBasis };
export type SkyPackageKindAnswer = SkyPackageKindKnown | { kind: null; reason: SkyPackageKindReason };

/** 注文や仕事に写して持つ、決めた率。写した後は、書き換えない。 */
export type SkyPackageTake = { kind: SkyPackageKind; basis: SkyPackageKindBasis; bps: number };

/** Noah の公開の画面が付ける ID の形（lib/noah-publication-form.ts の noahPublicationAgentId）。 */
const NOAH_PUBLICATION_ID = /^dev\.noah-[a-f\d]{16}\.agent-[a-f\d]{8}(?:-[a-f\d]{4}){3}-[a-f\d]{12}$/iu;
const SHA256 = /^[a-f0-9]{64}$/u;
const UPLOAD_ID = /^[a-f\d]{8}(?:-[a-f\d]{4}){3}-[a-f\d]{12}$/iu;

const REASON_TEXT: Record<SkyPackageKindReason, string> = {
  package_missing: '登録の行が見つかりません',
  manifest_unreadable: '保存された仕様を読めません',
  noah_record_unreadable: 'Noahの登録の記録を、今は読めません',
  noah_record_mismatch: '配布の固定版が、Noahの登録の記録と合いません',
  noah_id_without_record: 'Noahの公開のIDですが、配布の固定版の記録がありません',
  agent_label_without_record: '分類かタグがAgentですが、Noahの登録の記録がありません',
};

/** 種類ごとの、会社の取り分（1 万分率）。Agent は lib/noah-fee-policy.ts の 0%。Tool は lib/sky-marketplace-policy.ts の 10%。 */
export function skyPackageTakeBps(kind: SkyPackageKind): number {
  return kind === 'agent' ? USAGE_TAKE_BPS : SKY_TOOL_COMMISSION_BPS;
}

export function skyPackageTake(known: SkyPackageKindKnown): SkyPackageTake {
  return { kind: known.kind, basis: known.basis, bps: skyPackageTakeBps(known.kind) };
}

/** 率を決められない理由（そのまま返事に出す文）。 */
export function skyPackageKindStopMessage(reason: SkyPackageKindReason): string {
  return `このPackageがAgentかToolかを、Noahの記録で確かめられません（${REASON_TEXT[reason]}）。手数料の率を決められないため、ここで止めています。`;
}

/** 売る人に出す、率を決められない理由。Agent と分類された物は、今できる事も言う。 */
export function skyPackageKindSellerStopMessage(reason: SkyPackageKindReason): string {
  return skyPackageKindStopMessage(reason) + (reason === 'agent_label_without_record' ? NOAH_AGENT_LABEL_SELLER_TEXT : '');
}

/** 専用 Linux で有料の仕事を頼んだ人に出す、断りの文。Agent と分類された物は、売る人向けの理由を出さない。 */
export function skyPackageKindLinuxUserStopMessage(reason: SkyPackageKindReason): string {
  return reason === 'agent_label_without_record' ? NOAH_AGENT_LABEL_LINUX_USER_TEXT : skyPackageKindStopMessage(reason);
}

/** 読めない理由のうち、時間をおけば直りうる物（503）。それ以外は、記録が合わない物（409）。 */
export function skyPackageKindStopStatus(reason: SkyPackageKindReason): 409 | 503 {
  return reason === 'noah_record_unreadable' ? 503 : 409;
}

/** 画面に出す、お金の側の種類。tool = 10%、agent = 利用者の Agent、unknown = 決められない。 */
export type SkyPackageSaleKind = SkyPackageKind | 'unknown';
export const skyPackageSaleKind = (answer: SkyPackageKindAnswer): SkyPackageSaleKind => answer.kind ?? 'unknown';

type StoredManifest = { id?: unknown; source?: { artifact?: unknown } | null; fund?: { categories?: unknown; tags?: unknown } | null };
const strings = (value: unknown): string[] =>
  Array.isArray(value) ? value.filter((item): item is string => typeof item === 'string') : [];
type StoredArtifact = { schema?: unknown; uploadId?: unknown; uploadManifestSha256?: unknown; sha256?: unknown };

/**
 * 保存された仕様（sky_tool_packages.manifest の文字）から、種類を決める。
 * manifestText は、DB から読んだ文字をそのまま渡す（画面や要求から来た物を渡さない）。
 */
export async function skyPackageKindOfManifest(db: Database, manifestText: string): Promise<SkyPackageKindAnswer> {
  let manifest: StoredManifest;
  try {
    manifest = JSON.parse(manifestText) as StoredManifest;
  } catch {
    return { kind: null, reason: 'manifest_unreadable' };
  }
  if (!manifest || typeof manifest !== 'object' || Array.isArray(manifest))
    return { kind: null, reason: 'manifest_unreadable' };
  const source = manifest.source;
  if (source !== undefined && (source === null || typeof source !== 'object' || Array.isArray(source)))
    return { kind: null, reason: 'manifest_unreadable' };
  const artifact = source?.artifact as StoredArtifact | null | undefined;
  if (artifact === undefined) {
    // Noah の公開の画面の ID なのに、Noah が作った固定版が無い。Agent とも Tool とも言えないので、止める。
    if (typeof manifest.id === 'string' && NOAH_PUBLICATION_ID.test(manifest.id)) return { kind: null, reason: 'noah_id_without_record' };
    // 出品者が、自分で Agent と分類しているのに、Noah の登録の記録が無い。10% にせず、率を決めずに止める（R-noah-fees-01）。
    if (labelsNoahAgent({ categories: strings(manifest.fund?.categories), tags: strings(manifest.fund?.tags) }))
      return { kind: null, reason: 'agent_label_without_record' };
    // Agent の記録も分類も無い包みは、今までどおり Tool（10%）。出品者が何を書いても、ここから 0% にはならない。
    return { kind: 'tool', basis: 'no_noah_record' };
  }
  if (!artifact || typeof artifact !== 'object' || Array.isArray(artifact) || artifact.schema !== 'noah-source/1' ||
    typeof artifact.uploadId !== 'string' || !UPLOAD_ID.test(artifact.uploadId) ||
    typeof artifact.uploadManifestSha256 !== 'string' || !SHA256.test(artifact.uploadManifestSha256) ||
    typeof artifact.sha256 !== 'string' || !SHA256.test(artifact.sha256))
    return { kind: null, reason: 'manifest_unreadable' };
  let row: { found: number } | null;
  try {
    row = await db
      .prepare('SELECT 1 AS found FROM noah_agent_uploads WHERE id=? AND manifest_sha256=? AND source_sha256=? LIMIT 1')
      .bind(artifact.uploadId.toLowerCase(), artifact.uploadManifestSha256, artifact.sha256)
      .first<{ found: number }>();
  } catch {
    return { kind: null, reason: 'noah_record_unreadable' };
  }
  return row ? { kind: 'agent', basis: 'noah_public_record' } : { kind: null, reason: 'noah_record_mismatch' };
}

/** 包みの番号と、仕様の hash から、種類を決める（専用 Linux の仕事と月締めが使う）。 */
export async function skyPackageKind(db: Database, packageKey: string, manifestSha256: string): Promise<SkyPackageKindAnswer> {
  let row: { manifest: string } | null;
  try {
    row = await db
      .prepare('SELECT manifest FROM sky_tool_packages WHERE package_key=? AND manifest_sha256=?')
      .bind(packageKey, manifestSha256)
      .first<{ manifest: string }>();
  } catch {
    return { kind: null, reason: 'noah_record_unreadable' };
  }
  if (!row || typeof row.manifest !== 'string') return { kind: null, reason: 'package_missing' };
  return skyPackageKindOfManifest(db, row.manifest);
}
