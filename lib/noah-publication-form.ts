import { createSkyToolPackageDraft, parseSkyToolPackage, type SkyToolSourceKind } from './sky-tool-package.ts';
import { SkySubmissionError, type SkyConnectionType, type SkyPermission, type SkyPricing, type SkyExecutionTarget } from './sky-submission.ts';

import { normalizedNoahGuide } from './noah-author-guide.ts';
import type { NoahAgentManifest } from './noah-agent-upload.ts';

/**
 * 稼ぎ方の案（決まり R-noah-data-commons-09）。今ある料金の形のうち、市場で動く 2 つ（無料と応援・買い切り）から 1 つ選ぶ。
 * 定額・従量は、市場の決済が準備中なので案にしない。売上の見込みは書かない。
 */
export const NOAH_PUBLICATION_EARNINGS = {
  support: {
    pricing: 'free',
    title: '稼ぎ方の案：無料で出して、応援を受け取る',
    receiving: 'お金を受け取る時は、受け取りの口座や本人確認が要る事があります。済むまでは、無料で公開できます。応援を受け取れるのは、応援の機能が開いている時だけです。',
    price: '',
    take: 'この形での会社の取り分は 0 円です。決済にかかる実費は、受け取る額から引かれる事があります。',
  },
  purchase: {
    pricing: 'external_contract',
    title: '稼ぎ方の案：買い切りで売る',
    receiving: '売るには、先に受け取りの口座の登録や本人確認が要ります。済んで値段を決めるまで、ほかの人はこの版を買えません。済むまでは、下の「公開時の料金」で「無料で公開」を選ぶと、無料で公開できます。後で有料にする時は、新しい版で登録します。',
    price: '値段の候補：{price} 円。販売の画面にある記入例と同じ数字で、相場から決めた額ではありません。値段は、審査の後に「価格と販売を管理」で、あなたが決めます。',
    take: '会社の取り分は 0 円にする決まりです。販売の画面に手数料が出る時は、まだ切り替わっていない決済です。引かれる額をそこで確かめてください。決済にかかる実費は、受け取る額から引かれる事があります。',
  },
} as const satisfies Record<string, { pricing: SkyPricing } & Record<string, string>>;
/** 買い切りの値段の候補（円）。販売の画面（components/sky-commerce.tsx）の記入例と同じ数字。保存も請求もしない。 */
export const NOAH_PUBLICATION_PRICE_CANDIDATE = 1_000;
/** 案を選んだ理由。どれも 1 文。上から順に、初めに当てはまった物を使う。 */
export const NOAH_PUBLICATION_EARNING_REASONS = {
  declaredFree: { plan: 'support', text: '登録した料金の説明に、無料と書いてあるためです。' },
  publicSource: { plan: 'support', text: 'コードの配布元の URL が登録されていて、買わなくても手に入る事があるためです。' },
  externalCost: { plan: 'purchase', text: '外部サービスの料金がかかる事があるので、その実費の分を、値段に入れられる形にしました。' },
  oneResult: { plan: 'purchase', text: '頼まれた仕事を 1 回ごとに成果として渡す Agent で、登録した内容に外部サービスの利用がなく、買い切りにしても後から実費が増えにくいためです。' },
  unknown: { plan: 'support', text: '成果の渡し方や実費が登録の内容から分からないので、値段を決めなくても出せる形にしました。' },
} as const satisfies Record<string, { plan: keyof typeof NOAH_PUBLICATION_EARNINGS; text: string }>;
export const NOAH_PUBLICATION_COSTS = {
  local: '外部サービスの料金はかかりません。',
  undeclared: '登録した内容に、外部サービスの利用はありません。',
  external: '外部サービスを使う時は、そのサービスの料金がかかる事があります。',
} as const;

type DraftSource = Pick<NoahAgentManifest, 'summary' | 'priceNote'> & Partial<Pick<NoahAgentManifest, 'id' | 'name' | 'adapter' | 'permissions' | 'runtime' | 'guideMarkdown' | 'sourceUrl'>>;
/** Eve が作った Agent か。相談から作った物は識別名、設計ルールから作った物は料金の文で見分ける（登録に、Eve の印は無い）。 */
function madeByEve(source: DraftSource) {
  return Boolean(source.id?.startsWith('eve-') || (source.runtime && source.priceNote === '本人のMacに準備したローカルモデルで実行します。'));
}
/** 外部サービスの実費。登録の接続方式と権限だけで決める。 */
function externalCost(source?: DraftSource): keyof typeof NOAH_PUBLICATION_COSTS {
  if (source?.runtime) return 'local';
  return source?.adapter === 'source' && !source.permissions?.some(p => !['read_input', 'write_files'].includes(p)) ? 'undeclared' : 'external';
}
/** その Agent に合う稼ぎ方の案を 1 つ選ぶ。登録の事実だけを使うので、同じ Agent からは、いつも同じ案になる。 */
export function noahPublicationEarning(source?: DraftSource) {
  const reason = !source ? 'unknown'
    : /^無料(?:です)?(?:[。\s]|$)/u.test(source.priceNote.trim()) ? 'declaredFree'
    : source.sourceUrl && ['source', 'local_app'].includes(source.adapter ?? '') ? 'publicSource'
    : externalCost(source) === 'external' ? 'externalCost'
    : source.runtime || madeByEve(source) ? 'oneResult' : 'unknown';
  const { plan, text } = NOAH_PUBLICATION_EARNING_REASONS[reason];
  return { ...NOAH_PUBLICATION_EARNINGS[plan], plan, reason: text };
}
/** 公開仕様は改行を受け付けないので 1 行にする。長い時は、上限で切って「…」を付ける。 */
function oneLine(value: string, max: number) {
  const text = value.replace(/\s+/gu, ' ').trim();
  return text.length <= max ? text : text.slice(0, max - 1).replace(/[\uD800-\uDBFF]$/u, '') + '…';
}
/**
 * Agent の定義から、公開の画面の初めの値（説明・使い方・実費・稼ぎ方）を作る。LLM・保存・通信は使わない。
 * 確かめと公開は本人がする。ここでは、試験の結果や権利を、確かめた事にしない。
 */
export function noahPublicationDraft(source?: DraftSource, t: (text: string) => string = text => text) {
  const eve = Boolean(source && madeByEve(source));
  const cost = externalCost(source);
  const earning = noahPublicationEarning(source);
  const note = source?.priceNote.replace(/\s+/gu, ' ').trim() ?? '';
  const declared = note === '料金・外部サービスの利用条件を書いてください。' ? '' : note;
  const costs = !declared ? t(NOAH_PUBLICATION_COSTS[cost])
    : source?.runtime && !declared.includes(t(NOAH_PUBLICATION_COSTS.local)) ? `${declared} ${t(NOAH_PUBLICATION_COSTS.local)}` : declared;
  let summary = oneLine(source?.summary ?? '', 600);
  if (eve && summary && summary.length < 20) summary = `${summary} ${t('頼みたい内容を入力すると、結果を受け取れます。')}`;
  return {
    summary,
    // 自分で書いたガイドは「公開時に使うか選べる」と約束しているので、入れない。Eve が書いた物だけを入れる。
    guide: eve ? normalizedNoahGuide(source?.guideMarkdown) ?? '' : '',
    earning,
    // Eve が作った Agent だけ、案の形を先に選んでおく。ほかの登録は今までどおり無料から始め、案は見せるだけにする。
    pricing: (eve ? earning.pricing : 'free') as SkyPricing,
    priceNote: oneLine(costs, 300),
    priceNoteShortened: costs.length > 300,
  };
}

export function noahPublicationAgentId(ownerScope: string, uploadId: string) {
  return `dev.noah-${ownerScope.replace('owner-v1:', '').slice(0, 16)}.agent-${uploadId}`;
}

export type PublicationField = { name: string; label: string; type: 'string' | 'number' | 'integer' | 'boolean'; required: boolean };
export type PublicationForm = {
  id: string; version: string; name: string; summary: string; developerName: string; developerId: string;
  guideMarkdown?: string;
  license: string; sourceKind: SkyToolSourceKind; sourceUrl: string; fileName?: string;
  connectionType: SkyConnectionType; endpointUrl: string; connectivity: 'online' | 'offline' | 'hybrid';
  targets: SkyExecutionTarget[]; permissions: SkyPermission[]; sideEffects: ('local_write' | 'external_write' | 'financial')[];
  pricing: SkyPricing; priceNote: string; timeoutSeconds: number;
  input: PublicationField[]; output: PublicationField[]; successCondition: string; validTest: string; invalidTest: string;
};
export function publicationFieldsSchema(fields: PublicationField[]) {
  if (!Array.isArray(fields) || fields.length > 24) throw new SkySubmissionError('入出力の項目はそれぞれ24個以内にしてください。');
  const names = new Set<string>();
  const properties = Object.create(null) as Record<string, unknown>;
  const required: string[] = [];
  for (const field of fields) {
    if (!field || !/^[a-zA-Z][a-zA-Z0-9_]{0,63}$/.test(field.name) || ['constructor','prototype','__proto__'].includes(field.name) || names.has(field.name) ||
      !['string','number','integer','boolean'].includes(field.type) || typeof field.label !== 'string' || !field.label.trim() || field.label.length > 120 || typeof field.required !== 'boolean')
      throw new SkySubmissionError('入出力の識別名・説明・型を確認してください。同じ識別名は使用できません。');
    names.add(field.name); properties[field.name] = { type: field.type, description: field.label.trim() };
    if (field.required) required.push(field.name);
  }
  return { type: 'object', additionalProperties: false, properties, required };
}
/** Form controls declare a contract. They do not claim that code passed its tests. */
export function packageFromPublicationForm(input: PublicationForm) {
  const draft = createSkyToolPackageDraft({ sourceKind: input.sourceKind, sourceUrl: input.sourceUrl,
    fileName: input.fileName, name: input.name, summary: input.summary, developerName: input.developerName,
    developerId: input.developerId, version: input.version, license: input.license });
  return parseSkyToolPackage({ ...draft, id: input.id, version: input.version,
    ...(input.guideMarkdown?.trim() ? { guideMarkdown: input.guideMarkdown } : {}),
    source: { ...draft.source, license: input.license },
    io: { inputSchema: publicationFieldsSchema(input.input), outputSchema: publicationFieldsSchema(input.output) },
    adapter: { connectionType: input.connectionType, endpointUrl: input.endpointUrl.trim() || null },
    capabilities: { connectivity: input.connectivity, executionTargets: input.targets, permissions: input.permissions, sideEffects: input.sideEffects.length ? input.sideEffects : ['none'] },
    pricing: { ...draft.pricing, model: input.pricing, note: input.priceNote },
    execution: { ...draft.execution, timeoutSeconds: input.timeoutSeconds, confirmation: 'per_run', maxAttempts: 1, idempotency: 'required' },
    verification: { method: 'response_schema', successCondition: input.successCondition },
    tests: [{ name: input.validTest, kind: 'valid_input' }, { name: input.invalidTest, kind: 'invalid_input' }],
  });
}
