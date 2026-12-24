import NoahLayout from '../../noah/layout';
import NoahHome from '../../noah/page';
import EyeGate from '@/components/eye-gate';
import type { NoahPageParams } from '@/lib/noah-page-routes';
export const metadata = {
  title: '画面のプレビュー | Eye',
  robots: { index: false, follow: false },
};
export default function Preview({
  searchParams,
}: {
  searchParams: Promise<NoahPageParams>;
}) {
  return (
    <>
      <NoahLayout>
        <NoahHome searchParams={searchParams} />
      </NoahLayout>
      <EyeGate />
    </>
  );
}
