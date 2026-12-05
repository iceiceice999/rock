'use client';
/**
 * パッケージの中の画面（/noah/ready/agent?id=pkg:…）。中身（components/noah-package-page.tsx）の下に、工程をつなぐカードだけ、
 * 「このパッケージを始める」と進み具合（components/noah-package-run.tsx。task 126 の 3.3）を出す。
 */
import NoahPackagePage from './noah-package-page';
import NoahPackageRun from './noah-package-run';

export default function NoahPackageScreen({ id }: { id: string }) {
  return <NoahPackagePage id={id} start={(detail) => <NoahPackageRun detail={detail} />} />;
}
