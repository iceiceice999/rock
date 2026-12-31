/** 作業票 415。既存の本文・画像を先に作り、同じ版の素材を販売ページにも渡す。 */
import type { EarnDownload } from './eve-earn-files.ts';
import { eveStableJson } from './eve-glue.ts';
import { eveCheckedProductFiles } from './eve-earn-product-check.ts';
import type { EveStep } from './eve-combination.ts';
import type { EarnHistory } from './eve-earn-selection.ts';
import { EVE_EARN_VERIFIED_PARTS } from './eve-earn-parts.ts';
import { eveInvents } from './eve-earn-invent.ts';

/** 商品のファイルを作る設計図。売り場に出す物と、考えた商売の見本。 */
export const eveMakesProduct = (id?: string | null) => !!id && (id.startsWith('digital:') || eveInvents(id));

export function eveEarnDigitalSteps(steps: readonly EveStep[]): EveStep[] {
  const cover = steps.find((s) => s.id === 'cover')!;

  return steps.flatMap((step): EveStep[] => {
    if (step.id === 'cover') return [];
    if (step.id === 'make') return [
      { id: 'write', kind: 'auto', label: '商品の本文を書く', capability: 'content.script', after: ['research'],
        flow: { inputs: ['調査結果'], outputs: ['本文'], dataFrom: [{ from: 'research', material: '調査結果' }] } },
      { ...cover, after: ['write'], flow: { inputs: ['本文'], outputs: ['表紙・見本画像'], dataFrom: [{ from: 'write', material: '本文' }] } },
      { ...step, after: ['research', 'write', 'cover'], flow: {
        inputs: ['テーマ', '調査結果', '本文', '表紙・見本画像'], outputs: ['デジタル商品'],
        dataFrom: [{ from: 'research', material: '調査結果' }, { from: 'write', material: '本文' }, { from: 'cover', material: '表紙・見本画像' }],
      } },
    ];
    if (step.id === 'listing') return [step, {
      id: 'disclose', kind: 'auto', capability: 'compliance.check', label: '販売ページと紹介文の広告表示を点検する', after: ['listing'],
      flow: { gate: true, inputs: ['販売ページ文'], outputs: ['広告表示・表現の確認結果'], dataFrom: [{ from: 'listing', material: '販売ページ文' }] },
    }];
    if (step.id === 'publish') return [{ ...step, after: [...step.after ?? [], 'disclose'] }];
    if (step.id === 'promote') return [{ ...step, after: [...step.after ?? [], 'disclose', 'listing', 'cover'], flow: {
      inputs: ['公開中の販売商品', '表紙・見本画像', '販売ページ文', '広告表示・表現の確認結果'], outputs: step.flow?.outputs,
      dataFrom: [{ from: 'publish', material: '公開中の販売商品' }, { from: 'cover', material: '表紙・見本画像' }, { from: 'listing', material: '販売ページ文' },
        { from: 'disclose', material: '広告表示・表現の確認結果' }],
    } }];
    return [step];
  });
}

async function sha256(bytes: Uint8Array) {
  const hash = await crypto.subtle.digest('SHA-256', new Uint8Array(bytes));
  return Array.from(new Uint8Array(hash), (n) => n.toString(16).padStart(2, '0')).join('');
}

/** 同じ本人の公開待ちで、合格版が作った販売用ファイルだけを渡す。登録情報・入力の添付は渡さない。 */
export async function eveDigitalFiles(history?: EarnHistory): Promise<EarnDownload[]> {
  if (!history || !history.row.blueprintId.startsWith('digital:') || history.row.blueprintId !== history.combination.blueprint ||
    history.run.steps.publish?.state !== 'owner' || history.run.steps.disclose?.state !== 'done' ||
    !history.combination.steps.some((s) => s.id === 'publish' && s.kind === 'tap' && s.capability === 'publish.listing')) return [];
  return eveBoundDigitalFiles(history);
}

/** 出品と紹介に同じ表紙を使う。両方の工程の版、結果全体、同梱した PNG の中身まで照合する。 */
export async function eveBoundDigitalFiles(history: EarnHistory): Promise<EarnDownload[]> {
  if (history.row.blueprintId !== history.combination.blueprint || !eveMakesProduct(history.row.blueprintId)) return [];
  const cover = history.run.steps.cover;
  const image = history.combination.steps.find((s) => s.id === 'cover' && s.capability === 'content.image');
  const version = EVE_EARN_VERIFIED_PARTS.find((p) => p.ref === 'eve-part:eyecatch-image');
  if (!version || cover?.state !== 'done' || cover.part?.ref !== version.ref || cover.part.version !== version.version ||
      image?.agent?.ref !== version.ref || image.agent.version !== version.version) return [];
  const step = history.run.steps.make;
  const source = history.combination.steps.find((s) => s.id === 'make' && s.capability === 'product.digital');
  const pin = EVE_EARN_VERIFIED_PARTS.find((p) => p.ref === 'eve-part:digital-product');
  if (!pin || step?.state !== 'done' || step.part?.ref !== pin.ref || step.part.version !== pin.version ||
      source?.agent?.ref !== pin.ref || source.agent.version !== pin.version) return [];
  try {
    if (await sha256(new TextEncoder().encode(eveStableJson(step.output))) !== step.outputSha256) return [];
    if (await sha256(new TextEncoder().encode(eveStableJson(cover.output))) !== cover.outputSha256) return [];
    return eveCheckedProductFiles(step.output, cover.output);
  } catch { return []; }
}
