import { cache } from 'react';
import NoahReadyDetail from '@/components/noah-ready-detail';
import type { NoahReadyDetailData } from '@/components/noah-ready-detail';
import NoahShelfOpened from '@/components/noah-shelf-opened';
import NoahTrialEntry from '@/components/noah-trial-entry';
import { NoahPackageExplanation } from '@/components/noah-agent-explanation';
import { noahAgentShareMetadata, noahAgentShareUrl } from '@/lib/noah-agent-share';
import { GET as getIntake } from '@/app/api/noah/intake/route';
import { readNoahReferralParam } from '@/lib/noah-referral-link';
import { noahPinTopic } from '@/lib/noah-pins';
import { noahJsonLdScript, noahSoftwareJsonLd } from '@/lib/noah-structured-data';
const PACKAGE_ID = /^pkg:[a-z0-9][a-z0-9-]{1,62}$/u;
const hasControlCharacter = (value: string) => {
  for (let index = 0; index < value.length; index += 1) {
    const code = value.charCodeAt(index);
    if (code <= 0x1f || code === 0x7f) return true;
  }
  return false;
};
const publicDetail = cache(async (id: string): Promise<NoahReadyDetailData | null> => {
  if (id.length < 3 || id.length > 400 || hasControlCharacter(id)) return null;
  try {
    const response = await getIntake(new Request(`https://avoado.si/api/noah/intake?${new URLSearchParams({ id })}`));
    if (!response.ok) return null;
    const detail = await response.json() as NoahReadyDetailData;
    return typeof detail.id === 'string' && detail.id === id && detail.listed === true ? detail : null;
  } catch {
    return null;
  }
});

export async function generateMetadata({ searchParams }: { searchParams: Promise<{ id?: string | string[]; card?: string | string[]; r?: string | string[] }> }) {
  const { id: raw, card, r } = await searchParams;
  const id = typeof raw === 'string' ? raw : Array.isArray(raw) ? raw[0] ?? '' : '';
  if (PACKAGE_ID.test(id)) return noahAgentShareMetadata(null);
  const detail = await publicDetail(id);
  return noahAgentShareMetadata(detail ? { id: detail.id, name: detail.name, summary: detail.summaryJa || detail.summary, provider: detail.provider } : null, detail && card ? await cardSample(detail, card) : detail?.shareCard ?? null, !!detail?.referralLink && readNoahReferralParam(r) !== null);
}
/** URL の card=a|b|c|d で、開ける前の見本のタグを出す。知らない型の時は、設定のとおり。 */
async function cardSample(detail: NoahReadyDetailData, value: string | string[]) {
  const [{ noahAgentCardParam, noahAgentCardTags }, { noahAgentCardOf }] = await Promise.all([import('@/lib/noah-agent-card'), import('@/lib/noah-agent-card-server')]);
  const type = noahAgentCardParam(value);
  return type ? noahAgentCardTags(noahAgentCardOf(detail), type) : detail.shareCard ?? null;
}
// 系列の ID は `/` を含むので、パスに入れずに、query の id で受ける。tool は、棚のカードから来た時に、最初に選んでおく道具（無い・使えない道具なら、選ばない）。
// from・pos は、棚のカードの ID と位置（開いた事を数え、試行の本人の報告を、その下に出す）。via は、試行の経路の札。
// view=market は、掲載中の Agent を作業票 276 の並び（市場のページ）で出す。top=a|b|c|d は、一番上の箱の見本（作業票 297）。
export default async function Page({ searchParams }: { searchParams: Promise<{ id?: string | string[]; tool?: string | string[]; from?: string | string[]; pos?: string | string[]; via?: string | string[]; view?: string | string[]; top?: string | string[]; r?: string | string[]; src?: string | string[] }> }) {
  const params = await searchParams, id = typeof params.id === 'string' ? params.id.slice(0, 400) : '';
  const tool = typeof params.tool === 'string' && params.tool.length <= 128 ? params.tool : null;
  const from = typeof params.from === 'string' && PACKAGE_ID.test(params.from) ? params.from : null;
  const via = typeof params.via === 'string' ? params.via.slice(0, 40) : null;
  // 値を確かめるのは、詳細の部品（lib/noah-detail-top.ts の noahDetailView・noahDetailTopParam）。
  const view = typeof params.view === 'string' ? params.view.slice(0, 16) : null, top = typeof params.top === 'string' ? params.top.slice(0, 4) : null;
  const pos = typeof params.pos === 'string' && /^[1-9]\d{0,2}$/u.test(params.pos) ? Number(params.pos) : null;
  // 紹介リンク（作業票 402）。r は紹介の番号、src=x は公式アカウントの投稿の印。効くかどうかは、詳細の返事（referralLink）と、着いた時の入口が決める。
  const code = readNoahReferralParam(params.r), referral = code || params.src === 'x' ? { code, official: !code } : null;
  // カードの説明（?id=pkg:…）も、試行の経路の札を受ける（経路にカードを結んだ時、リンクはカードの頁へ直接つなぐ。docs/noah/trial-300.md の 11 章）。
  // 中身はパッケージの中の画面（NoahPackageExplanation が出す。task 126 の 3.2）。ホームの列・棚のカードから来た時（pos 付き）は、開いた事を数える。
  if (PACKAGE_ID.test(id)) return <><NoahTrialEntry via={via} />{pos !== null && <NoahShelfOpened from={id} pos={pos} />}<NoahPackageExplanation key={id} id={id} /></>;
  const initialDetail = await publicDetail(id);
  const structured = initialDetail && noahSoftwareJsonLd({
    name: initialDetail.name,
    description: initialDetail.summary,
    url: noahAgentShareUrl(initialDetail.id),
    provider: initialDetail.provider,
    topic: noahPinTopic(initialDetail.name, initialDetail.summary),
    free: initialDetail.connect.price.model === 'free',
  });
  return <><NoahTrialEntry via={via} />{from && pos !== null && <NoahShelfOpened from={from} pos={pos} />}<NoahReadyDetail key={id} id={id} tool={tool} from={from} initialDetail={initialDetail ?? undefined} view={view} top={top} referral={referral} />{structured && <script type="application/ld+json" dangerouslySetInnerHTML={{ __html: noahJsonLdScript(structured) }}/>}</>;
}
