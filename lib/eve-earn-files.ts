import type { EarnHistory } from './eve-earn-selection.ts';
import { evePublicImage } from './eve-part-public-image.ts';
import { eveBoundDigitalFiles, eveDigitalFiles } from './eve-earn-digital.ts';
import { eveInvents } from './eve-earn-invent.ts';
import { eveStableJson } from './eve-glue.ts';

export type EarnDownload = { path: string; mime: string; base64: string };

/** 登録や返事の値を含む入力一式からは取らず、同じ回で点検した公開用画像だけを渡す。 */
export async function eveEarnFiles(history: EarnHistory | undefined, stepId: string): Promise<EarnDownload[]> {
  if (!history || history.row.blueprintId !== history.combination.blueprint || history.run.steps[stepId]?.state !== 'owner') return [];
  const { combination, run } = history;
  // 考えた商売の見本。本人が開いて確かめる時と、渡す時だけ。
  if (eveInvents(history.row.blueprintId)) return ['check', 'hand'].includes(stepId) ? eveBoundDigitalFiles(history) : [];
  if (stepId === 'publish' && history.row.blueprintId.startsWith('digital:')) return eveDigitalFiles(history);
  const step = combination.steps.find((s) => s.id === stepId);
  const product = stepId === 'promote' && history.row.blueprintId.startsWith('digital:');
  // 仕事の出品の番では、出品の画像を渡す。
  const listing = stepId === 'publish' && history.row.blueprintId.startsWith('gig:') && step?.capability === 'publish.listing';
  const sourceId = product ? 'cover' : listing ? 'listing-image' : 'image';
  const key = product ? '表紙・見本画像' : '図・画像素材';
  if (!listing && (step?.capability !== 'publish.sns' || !step.flow?.dataFrom?.some(({ from, material }) => from === sourceId && material === key) ||
      run.steps.disclose?.state !== 'done' || run.steps[stepId].part?.ref !== 'eve-part:sns-package')) return [];
  if (product) {
    if (run.steps.publish?.state !== 'done') return [];
    return (await eveBoundDigitalFiles(history)).filter((file) => file.path === 'cover.png');
  }
  const source = combination.steps.find((s) => s.id === sourceId && s.capability === 'content.image');
  const image = run.steps[sourceId];
  if (image?.state !== 'done' || image.part?.ref !== 'eve-part:eyecatch-image' ||
      source?.agent?.ref !== image.part.ref || source.agent.version !== image.part.version) return [];
  try {
    const digest = await crypto.subtle.digest('SHA-256', new TextEncoder().encode(eveStableJson(image.output)));
    const hash = Array.from(new Uint8Array(digest), (b) => b.toString(16).padStart(2, '0')).join('');
    if (hash !== image.outputSha256) return [];
    const { path, mime, base64 } = await evePublicImage(image.output);
    return [{ path, mime, base64 }];
  } catch { return []; }
}
