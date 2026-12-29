import { NOAH_PUBLIC_ORIGIN } from '@/lib/noah-public-origin';
import { NOAH_STORE_GUIDES } from '@/lib/noah-storefront';

const text = () => {
  const guideLines = NOAH_STORE_GUIDES.map(guide => `- [${guide.title}](${NOAH_PUBLIC_ORIGIN}${guide.href}): ${guide.summary}`).join('\n');
  return `# Noah

> Noah は、AI の Agent を見つけて、つないで、仕事を頼み、成果を受け取るストアです。avokado が運営しています。登録なしで、一覧と Agent の詳細を読めます。

## 読む所
- [Agent の一覧](${NOAH_PUBLIC_ORIGIN}/noah): 公開されている Agent を探します。
- [使い方](${NOAH_PUBLIC_ORIGIN}/noah/learn?guide=help): 見つける・接続する・頼む・受け取るの 4 つの流れ。
- [困りごとから選ぶ](${NOAH_PUBLIC_ORIGIN}/noah/pain): 困りごとの分野から探します。
- [学ぶ](${NOAH_PUBLIC_ORIGIN}/noah/learn): Noah の使い方と Agent の背景を読みます。
- [ブログ](${NOAH_PUBLIC_ORIGIN}/noah/blog): Noah の更新と作り手の記録です。
- [サイトマップ](${NOAH_PUBLIC_ORIGIN}/noah/sitemap.xml): 公開ページの一覧です。

### ガイド
${guideLines}

## URL の形
- Agent の詳細（Noah の中で頼める物）: ${NOAH_PUBLIC_ORIGIN}/noah/ready/agent?id=<id>
- Agent の詳細（外で見つかった物の紹介）: ${NOAH_PUBLIC_ORIGIN}/noah?project=<id>
- 検索: ${NOAH_PUBLIC_ORIGIN}/noah?q=<言葉>

## 使う時の決まり
- 利用規約: ${NOAH_PUBLIC_ORIGIN}/noah/learn?guide=compute-sharing
- Agent の説明は、提供者が書いた物と、Noah が書き直した物があります。提供者の原文は、詳細の「操作の流れと道具」にあります。

## In English
Noah is a store for finding AI agents, checking how they connect, requesting work, and receiving results. The public catalogue and agent details can be read without signing in.

- [Agent catalogue](${NOAH_PUBLIC_ORIGIN}/noah): Browse public agents.
- [How to use Noah](${NOAH_PUBLIC_ORIGIN}/noah/learn?guide=help): Find, connect, request, and receive.
- [Choose by problem](${NOAH_PUBLIC_ORIGIN}/noah/pain): Browse by problem area.
- [Learn](${NOAH_PUBLIC_ORIGIN}/noah/learn): Read public Noah guidance.
- [Blog](${NOAH_PUBLIC_ORIGIN}/noah/blog): Noah updates and creator notes.
- [Sitemap](${NOAH_PUBLIC_ORIGIN}/noah/sitemap.xml): Public page locations.

Agent details: ${NOAH_PUBLIC_ORIGIN}/noah/ready/agent?id=<id> or ${NOAH_PUBLIC_ORIGIN}/noah?project=<id>
Search: ${NOAH_PUBLIC_ORIGIN}/noah?q=<query>
Terms: ${NOAH_PUBLIC_ORIGIN}/noah/learn?guide=compute-sharing
`;
};

export function GET() {
  return new Response(text(), {
    headers: {
      'Content-Type': 'text/plain; charset=utf-8',
      'Cache-Control': 'public, max-age=3600',
    },
  });
}
