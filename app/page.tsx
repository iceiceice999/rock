import type { Metadata } from 'next';
import { headers } from 'next/headers';
import ColumbiaFeed from '@/app/sky/campus/[campusId]/columbia-feed';
import OsHomeEntry from '@/components/os-home-entry';
import { campusForHost } from '@/lib/campus-host';
import { eveHomeOpenFor } from '@/lib/eve-home-server';
import { noahShareMetadata } from '@/lib/noah-share-metadata';

const homeMetadata: Metadata = noahShareMetadata('/');

const columbiaMetadata: Metadata = {
  title: 'smis for Columbia — Avocado',
  description:
    'A curated smis feed connecting Columbia students to research, planning, and invention tools.',
};

async function requestedCampus() {
  return campusForHost((await headers()).get('host'));
}

export async function generateMetadata(): Promise<Metadata> {
  if ((await requestedCampus()) === 'columbia') return columbiaMetadata;
  if (!await eveHomeOpenFor(new Request('https://avoado.si/', { headers: await headers() }))) return homeMetadata;
  return noahShareMetadata('/', { title: 'Eve — 相談とAgent作成', description: 'Eve に相談して、やりたいことを形に。Noah で Agent を探して仕事を頼めます。' });
}

export default async function Home() {
  if ((await requestedCampus()) === 'columbia') return <ColumbiaFeed />;
  const eveHome = await eveHomeOpenFor(new Request('https://avoado.si/', { headers: await headers() }));
  return <OsHomeEntry eveHome={eveHome} />;
}
