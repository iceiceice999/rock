import NoahPainEntrance from '@/components/noah-pain-entrance';
import { evePainCards } from '@/lib/eve-pain-intake';
import { noahShareMetadata } from '@/lib/noah-share-metadata';
import partCards from '@/data/noah-part-cards.json';
import type { NoahPartCard } from '@/lib/noah-part-cards';

// 困りごとから選ぶ（task 153）。並べるのは、本番で動いて、消す困りごとが書けた部品のカードだけ（data/noah-part-cards.json の pain）。
export const metadata = noahShareMetadata('/noah/pain', {
  title: '困りごとから選ぶ — Noah',
  description: '困っている事を話すか書くと、合う道具と、自分でやるより得かどうかを出します。頼むのは、道具の画面であなたが押した時だけです。',
});

export default function PainPage() {
  return <NoahPainEntrance cards={evePainCards(partCards.cards as NoahPartCard[])} />;
}
