import { env } from 'cloudflare:workers';
import NoahPainEntrance from '@/components/noah-pain-entrance';
import { evePainCards } from '@/lib/eve-pain-intake';
import { noahOpenDataEnabled } from '@/lib/noah-pain-ledger';
import { noahShareMetadata } from '@/lib/noah-share-metadata';
import partCards from '@/data/noah-part-cards.json';
import type { NoahPartCard } from '@/lib/noah-part-cards';

// 困りごとから選ぶ（task 153）。並べるのは、本番で動いて、消す困りごとが書けた部品のカードだけ（data/noah-part-cards.json の pain）。
export const metadata = noahShareMetadata('/noah/pain', {
  title: '困りごとから選ぶ — Noah',
  description: '困っている事を話すか書くと、合う道具と、自分でやるより得かどうかを出します。頼むのは、道具の画面であなたが押した時だけです。',
});

// 設定 NOAH_OPEN_DATA は、開くたびに読む（作った時の値を残さない）。閉じている間は、公開への同意の印を出さない。
export const dynamic = 'force-dynamic';

export default function PainPage() {
  const openData = noahOpenDataEnabled(env as unknown as { NOAH_OPEN_DATA?: string });
  return <NoahPainEntrance cards={evePainCards(partCards.cards as NoahPartCard[])} openData={openData} />;
}
