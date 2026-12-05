import type { Metadata } from 'next';
import NoahStoreGuide from '@/components/noah-store-guide';

export const metadata: Metadata = {
  title: 'Noah MCP for Claude — Noah',
  description: 'ClaudeからNoahの公開MCPを使うための接続先、認可、読取確認、解除の手順。',
};

export default function Page() { return <NoahStoreGuide id="claude-mcp"/>; }
