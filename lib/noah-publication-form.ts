import { createSkyToolPackageDraft, parseSkyToolPackage, type SkyToolSourceKind } from './sky-tool-package.ts';
import { SkySubmissionError, type SkyConnectionType, type SkyPermission, type SkyPricing, type SkyExecutionTarget } from './sky-submission.ts';

import { normalizedNoahGuide } from './noah-author-guide.ts';
import type { NoahAgentManifest } from './noah-agent-upload.ts';

/** 稼ぎ方の案。1 つだけ出す（決まり R-noah-data-commons-09）。値段を付ける形は、本人が選んだ時だけ。金額や見込みは書かない。 */
export const NOAH_PUBLICATION_EARNING = {
  pricing: 'free',
  title: '稼ぎ方の案：無料で出して、応援を受け取る',
  reason: '値段を決めなくても公開でき、応援する人が額を自由に選べるためです。',
  receiving: 'お金を受け取る時は、受け取りの口座や本人確認が要る事があります。済むまでは、無料で公開できます。応援を受け取れるのは、応援の機能が開いている時だけです。',
  take: 'この形での会社の取り分は 0 円です。決済にかかる実費は、受け取る額から引かれる事があります。',
} as const satisfies { pricing: SkyPricing } & Record<string, string>;
export const NOAH_PUBLICATION_COSTS = {
  local: '外部サービスの料金はかかりません。',
  undeclared: '登録した内容に、外部サービスの利用はありません。',
  external: '外部サービスを使う時は、そのサービスの料金がかかる事があります。',
} as const;

type DraftSource = Pick<NoahAgentManifest, 'summary' | 'priceNote'> & Partial<Pick<NoahAgentManifest, 'id' | 'name' | 'adapter' | 'permissions' | 'runtime' | 'guideMarkdown'>>;
/** Eve が作った Agent か。相談から作った物は識別名、設計ルールから作った物は料金の文で見分ける（登録に、Eve の印は無い）。 */
function madeByEve(source: DraftSource) {
  return Boolean(source.id?.startsWith('eve-') || (source.runtime && source.priceNote === '本人のMacに準備したローカルモデルで実行します。'));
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
  const cost = source?.runtime ? 'local'
    : source?.adapter === 'source' && !source.permissions?.some(p => !['read_input', 'write_files'].includes(p)) ? 'undeclared' : 'external';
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
    pricing: NOAH_PUBLICATION_EARNING.pricing as SkyPricing,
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
