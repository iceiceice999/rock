/**
 * 頁の種類を機械に伝える印（構造化データ。schema.org の JSON-LD）。docs/noah/spec-252-find-and-be-found.md の 3.3・4.3。
 * 通信も保存もしない。分からない事は、書かない（値段が分からない時に offers を出さない、など）。
 */

export type NoahJsonLd = Record<string, unknown>;

/**
 * JSON-LD を、`<script type="application/ld+json">` の中身にする。
 * `<`・`>`・`&`・行の区切りの字を逃がす（Agent の名前や説明に `</script>` が入っていても、HTML が壊れないように）。
 */
export function noahJsonLdScript(data: NoahJsonLd): string {
  return JSON.stringify(data)
    .replace(/</g, '\\u003c')
    .replace(/>/g, '\\u003e')
    .replace(/&/g, '\\u0026')
    .replace(/ /g, '\\u2028')
    .replace(/ /g, '\\u2029');
}

/** Agent の詳細（SoftwareApplication）。中身は、段 3 の担当 L が書く。 */
export function noahSoftwareJsonLd(agent: { name: string; description: string; url: string; provider?: string | null; topic?: string | null; free?: boolean | null }): NoahJsonLd | null {
  void agent;
  return null;
}

/** Blog の記事（BlogPosting）。中身は、段 3 の担当 M が書く。 */
export function noahArticleJsonLd(article: { headline: string; description?: string | null; url: string; datePublished?: string | null; author?: string | null; language?: string | null }): NoahJsonLd | null {
  void article;
  return null;
}

/** 使い方（HowTo）。中身は、段 3 の担当 M が書く。 */
export function noahHowToJsonLd(input: { name: string; url: string; steps: readonly { name: string; text?: string | null }[] }): NoahJsonLd | null {
  void input;
  return null;
}
