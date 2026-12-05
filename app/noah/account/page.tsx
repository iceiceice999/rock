import { redirect } from 'next/navigation';
import { noahEsimAccessHref } from '@/lib/noah-navigation';

export default async function Page({ searchParams }: { searchParams: Promise<{ returnTo?: string }> }) {
  redirect(noahEsimAccessHref((await searchParams).returnTo));
}
