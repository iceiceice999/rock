import type { MetadataRoute } from 'next';
import { EVE_HOME_HREF, EVE_VOICE_HREF } from '../lib/eve-home-href.ts';

/** Public web identity; legacy hardware manifests keep their existing identifiers. */
export function noahWebManifest(): MetadataRoute.Manifest {
  return {
    ...rockstarOsManifest(), name: 'Eve', short_name: 'Eve',
    description: 'Eveに相談し、Agentを作ったり、仕事を頼んで成果を受け取ったりできます。',
    start_url: EVE_HOME_HREF,
    shortcuts: [{ name: 'Eveに話す', url: EVE_VOICE_HREF, icons: [
      { src: '/brand/noah-icon-v2.png', sizes: '512x512', type: 'image/png' },
    ] }],
    share_target: {
      action: '/api/noah/inbox/share-target',
      method: 'POST',
      enctype: 'multipart/form-data',
      params: {
        title: 'title', text: 'text', url: 'url',
        files: [{ name: 'image', accept: ['image/jpeg', 'image/png', 'image/webp'] }],
      },
    },
    icons: [{ src: '/brand/noah-icon-v2.png', sizes: '512x512', type: 'image/png', purpose: 'any' }],
  };
}

export default function rockstarOsManifest(): MetadataRoute.Manifest {
  return {
    id: '/',
    name: 'RockstarOS',
    short_name: 'RockstarOS',
    description: 'Eveの会話・仕事・成果を、同じアカウントで引き継ぐWebOS。',
    start_url: '/',
    scope: '/',
    display: 'standalone',
    lang: 'ja',
    dir: 'ltr',
    background_color: '#ffffff',
    theme_color: '#111827',
    orientation: 'portrait-primary',
    categories: ['productivity', 'utilities'],
    prefer_related_applications: false,
    icons: [
      {
        src: '/rock-icon-192.png',
        sizes: '192x192',
        type: 'image/png',
        purpose: 'any',
      },
      {
        src: '/rock-icon-512.png',
        sizes: '512x512',
        type: 'image/png',
        purpose: 'any',
      },
      {
        src: '/rock-icon-maskable.svg',
        sizes: 'any',
        type: 'image/svg+xml',
        purpose: 'maskable',
      },
    ],
  };
}

export function eveManifest(): MetadataRoute.Manifest {
  return {
    ...rockstarOsManifest(),
    id: '/os/eve',
    name: 'Eve',
    short_name: 'Eve',
    description: 'Eveで依頼・仕事・成果を同じアカウントで引き継ぐ。',
    start_url: '/os/eve',
  };
}
