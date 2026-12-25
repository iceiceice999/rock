'use client';
/** Agent の詳細を、リンクのページ（/u/<名前>）から開いた時の印を、この tab の中に持つ（lib/noah-link-via.ts）。何も描かない。通信しない。 */
import { useEffect } from 'react';
import { rememberNoahLinkVia } from '@/lib/noah-link-via';

export default function NoahLinkArrival({ agentId, manifestSha256 }: { agentId: string; manifestSha256: string }) {
  useEffect(() => {
    rememberNoahLinkVia(new URLSearchParams(window.location.search).get('via'), { agentId, manifestSha256 });
  }, [agentId, manifestSha256]);
  return null;
}
