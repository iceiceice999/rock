import { NOAH_PUBLIC_ORIGIN } from './noah-public-origin.ts';

export type PreviewKind = 'profile' | 'handle' | 'package' | 'project' | 'catalog';
export type Preview = { name: string; summary: string; provider: string; label: string };

export function previewMetadata(kind: PreviewKind, id: string, path: string, name: string, summary: string) {
  const title = `${name} — Noah`;
  const description = Array.from(summary).slice(0, 300).join('') || undefined;
  const url = NOAH_PUBLIC_ORIGIN + path;
  const images = [{
    url: `${NOAH_PUBLIC_ORIGIN}/api/noah/share-image?${new URLSearchParams({ kind, id, v: '3' })}`,
    width: 1200, height: 630, type: 'image/png', alt: [name, description].filter(Boolean).join(' — '),
  }];
  const type = kind === 'profile' || kind === 'handle' ? 'profile' as const : 'website' as const;
  return {
    metadataBase: new URL(NOAH_PUBLIC_ORIGIN), title, description, alternates: { canonical: path },
    openGraph: { type, url, title, description, locale: 'ja_JP', siteName: 'Noah', images },
    twitter: { card: 'summary_large_image' as const, title, description, images },
  };
}

export function profilePreview(profile: { displayName: string; agents: { name: string }[]; handle?: string; bio?: string }): Preview {
  const works = profile.agents.slice(0, 3).map(agent => agent.name).join(' ・ ');
  return {
    name: profile.displayName.trim() || profile.handle || 'Noah',
    summary: profile.bio || works || 'Noahの公開プロフィール',
    provider: profile.handle ? '@' + profile.handle : `公開作品 ${profile.agents.length} 件`,
    label: 'Profile',
  };
}
