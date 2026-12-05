import NoahCommunity from '@/components/noah-community';
export const metadata = {
  title: 'Community — Noah',
  description: '公開Agent、作者、実演、ルームをたどるNoah Community。',
};
export default function Page() {
  return <NoahCommunity view="community" />;
}
