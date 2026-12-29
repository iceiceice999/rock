import type { Metadata } from 'next';
import { NOAH_PUBLIC_ORIGIN } from './noah-public-origin.ts';

const NOAH_SHARE_TEXT = {
  title: 'Noah — Agentストア',
  description: 'Agentを見つけ、仕事を任せ、成果を受け取る。自分のAgentも公開できる、あなたとAgentのワークスペース。',
};
const image = {
  url: `${NOAH_PUBLIC_ORIGIN}/brand/noah-social-card-orange.png`,
  width: 1200,
  height: 630,
  alt: 'Noah — Agentを見つける。仕事を任せる。成果を受け取る。',
};

/**
 * Public entry pages expose card metadata in HTML, without client execution.
 * page: その頁の題と説明（体調ノートなど）。無ければ Noah の題と説明。共有の絵は Noah の絵。
 */
export function noahShareMetadata(path: '/' | '/noah' | '/noah/learn' | '/noah/goals/health' | '/noah/pain' | '/noah/deep' | '/noah/clips', page?: { title: string; description: string }): Metadata {
  const url = `${NOAH_PUBLIC_ORIGIN}${path}`;
  const { title, description } = page ?? NOAH_SHARE_TEXT;
  return {
    metadataBase: new URL(NOAH_PUBLIC_ORIGIN),
    title,
    description,
    alternates: { canonical: url },
    openGraph: {
      type: 'website',
      locale: 'ja_JP',
      siteName: 'Noah',
      url,
      title,
      description,
      images: [{ ...image, type: 'image/png' }],
    },
    twitter: {
      card: 'summary_large_image',
      title,
      description,
      images: [image],
    },
  };
}

/** 共有する URL に個別の相談 ID や下書きは含めない。 */
export function eveShareMetadata(path: '/' | '/noah/engineering'): Metadata {
  const title = 'Eve';
  const description = 'Eveに相談し、Agentを作ったり、仕事を頼んで成果を受け取ったりできます。';
  const url = NOAH_PUBLIC_ORIGIN + path;
  const icon = { url: NOAH_PUBLIC_ORIGIN + '/brand/noah-icon-v2.png', alt: title, width: 512, height: 512 };
  return {
    title, description, applicationName: title,
    metadataBase: new URL(NOAH_PUBLIC_ORIGIN),
    alternates: { canonical: url },
    openGraph: { type: 'website', locale: 'ja_JP', url, siteName: title, title, description, images: [icon] },
    twitter: { card: 'summary', title, description, images: [icon] },
  };
}
