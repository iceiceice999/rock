import { publicPreview } from '@/lib/noah-social-preview-server';
import { ImageResponse } from 'next/og';
import { NOAH_AGENT_CARD_DEFAULT, noahAgentCardParam, noahCardHash } from '@/lib/noah-agent-card';
import { publicNoahAgentCard } from '@/lib/noah-agent-card-public';
import { noahAgentCardOpen } from '@/lib/noah-agent-card-server';
import { noahAgentCardView } from '@/lib/noah-agent-card-view';
import { publicNoahShareAgent } from '@/lib/noah-agent-share-server';
import { NoahAgentShareCard } from '@/lib/noah-agent-share-card';
import { NOAH_PUBLIC_ORIGIN } from '@/lib/noah-public-origin';

const FILES = { 400: 'noah-noto-sans-jp-regular.ttf', 900: 'noah-noto-sans-jp-black.ttf' } as const;
type Weight = keyof typeof FILES;
const fonts: Partial<Record<Weight, Promise<ArrayBuffer>>> = {};
function shareFont(weight: Weight = 400) {
  return fonts[weight] ??= fetch(`${NOAH_PUBLIC_ORIGIN}/fonts/${FILES[weight]}`).then(async response => {
    if (!response.ok) throw new Error('Share font unavailable');
    return response.arrayBuffer();
  }).catch(error => { delete fonts[weight]; throw error; });
}
const font = async (weight: Weight) => ({ name: 'Noah JP', data: await shareFont(weight), weight, style: 'normal' as const });
const png = (body: ArrayBuffer, cache: string) => new Response(body, { headers: { 'Content-Type': 'image/png', 'Cache-Control': cache, 'X-Content-Type-Options': 'nosniff' } });

/** 新しいカード（作業票 400）。描けない時は null を返し、今までのカードで描く。 */
async function agentCard(id: string, params: URLSearchParams): Promise<Response | null> {
  const type = noahAgentCardParam(params.get('card'));
  if (!type && !noahAgentCardOpen()) return null;
  try {
    const card = await publicNoahAgentCard(id);
    if (!card) return null;
    const image = new ImageResponse(noahAgentCardView(card, type ?? NOAH_AGENT_CARD_DEFAULT, params.get('pr') === '1'), { width: 1200, height: 630, fonts: await Promise.all([font(400), font(900)]) });
    // 印が今の中身と同じ時だけ、長く持ってよい。
    return png(await image.arrayBuffer(), params.get('h') === noahCardHash(card) ? 'public, max-age=86400' : 'public, max-age=300');
  } catch { return null; }
}

export async function GET(request: Request) {
  const params = new URL(request.url).searchParams;
  const id = params.getAll('id').length === 1 ? params.get('id') : null;
  const kinds = params.getAll('kind');
  if (id && kinds.length === 0) {
    const card = await agentCard(id, params);
    if (card) return card;
  }
  const agent = !id || kinds.length > 1 ? null : kinds.length === 0
    ? await publicNoahShareAgent(id)
    : await publicPreview(kinds[0], id).catch(() => null);
  if (!agent) return new Response('Not found', { status: 404, headers: { 'Cache-Control': 'no-store' } });
  try {
    const image = new ImageResponse(<NoahAgentShareCard agent={agent} />, { width: 1200, height: 630, fonts: [await font(400)] });
    return png(await image.arrayBuffer(), kinds.length ? 'no-store' : 'public, max-age=300');
  } catch {
    return new Response('Image temporarily unavailable', { status: 503, headers: { 'Cache-Control': 'no-store' } });
  }
}
export const HEAD = GET;
