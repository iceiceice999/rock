/**
 * Eve が作った部品の一覧（task 130、2026-11-25）。部品の名前 → こなす能力・版を作るファイル・LLM を使うか。
 *
 * 部品の版 = sha256（ファイルの中身を改行でつないだ物 + LLM を使う部品は「\nmodel:<モデルの名前#hash>」）。
 * 確かめる（scripts/eve-verify-parts.mjs）・実行する（scripts/eve-run.mjs）・試験（tests/eve-combination-parts.test.mjs）が同じ一覧を使う。
 * ファイルを直すと版が変わる。確かめ直して、組み合わせの新しい版に書くまで、実行役はその部品を呼ばない。
 */

export type EvePartSpec = { capability: string; files: readonly string[]; llm: boolean };

// 下書きの見本だけを調べる候補。実行用の一覧と、verified へ書ける部品には含めない。
export const EVE_DRAFT_FILES: Readonly<Record<string, EvePartSpec>> = {
  'eve-part:support-reply': { capability: 'support.reply', files: ['lib/eve-part-reply.ts', 'lib/noah-sns-core.ts', 'lib/noah-sns-broker.ts', 'lib/noah-sns-instagram-limits.ts', 'lib/owner-intent.ts', 'lib/noah-hands.ts', 'lib/noah-hands-after.ts', 'lib/noah-business.ts', 'lib/noah-agent-upload.ts', 'lib/noah-connect-requirements.ts', 'lib/noah-sns-x-policy.ts', 'lib/noah-sns-text-weight.ts', 'lib/decision/policy.ts', 'lib/sky-gig-desk.ts'], llm: false },
  'eve-part:gig-delivery': { capability: 'gig.deliver', files: ['lib/eve-part-gig.ts', 'lib/noah-hands.ts', 'lib/noah-hand-gate.ts', 'lib/noah-hand-terms.ts', 'lib/noah-hand-caps.ts', 'lib/noah-hands-registration.ts', 'lib/sky-gig-desk.ts', 'lib/sky-gig-offers.ts', 'lib/sky-company-order.ts', 'lib/sky-recipe-planner.ts', 'lib/jev-trial.ts'], llm: false },
  'eve-part:gig-application': { capability: 'gig.apply', files: ['lib/eve-part-gig.ts', 'lib/noah-hands.ts', 'lib/noah-hand-gate.ts', 'lib/noah-hand-terms.ts', 'lib/noah-hand-caps.ts', 'lib/noah-hands-registration.ts', 'lib/sky-gig-desk.ts', 'lib/sky-gig-offers.ts', 'lib/sky-company-order.ts', 'lib/sky-recipe-planner.ts', 'lib/jev-trial.ts'], llm: false },
};

export const EVE_PART_FILES: Readonly<Record<string, EvePartSpec>> = {
  'eve-part:results-csv': { capability: 'tracking.results', files: ['lib/eve-part-results.ts'], llm: false },
  'eve-part:script-writer': { capability: 'content.script', files: ['lib/eve-part-writer.ts', 'lib/eve-part-llm.ts'], llm: true },
  'eve-part:keyword-research': { capability: 'research.market', files: ['lib/eve-part-research.ts', 'lib/eve-part-llm.ts'], llm: true },
  'eve-part:terms-reader': { capability: 'research.terms', files: ['lib/eve-part-terms.ts', 'lib/eve-part-adcheck.ts', 'lib/eve-part-writer.ts', 'lib/eve-part-llm.ts'], llm: true },
  'eve-part:ad-check': { capability: 'compliance.check', files: ['lib/eve-part-adcheck.ts', 'lib/eve-part-writer.ts', 'lib/eve-part-llm.ts'], llm: false },
  'eve-part:offer-compare': { capability: 'research.offer', files: ['lib/eve-part-offers.ts'], llm: false },
  'eve-part:article-writer': { capability: 'content.article', files: ['lib/eve-part-article.ts', 'lib/eve-part-shared.ts', 'lib/eve-part-writer.ts', 'lib/eve-part-llm.ts'], llm: true },
  'eve-part:eyecatch-image': { capability: 'content.image', files: ['lib/eve-part-image.ts', 'lib/eve-part-image-node.ts'], llm: false },
  'eve-part:lp-builder': { capability: 'site.build', files: ['lib/eve-part-lp.ts', 'lib/eve-part-shared.ts'], llm: false },
  'eve-part:static-bundle': { capability: 'site.host', files: ['lib/eve-part-host.ts', 'lib/eve-part-shared.ts'], llm: false },
  'eve-part:blog-package': { capability: 'publish.blog', files: ['lib/eve-part-blog.ts', 'lib/eve-part-host.ts', 'lib/eve-part-shared.ts'], llm: false },
  'eve-part:small-tool-test': { capability: 'tool.test', files: ['lib/eve-part-tools.ts', 'lib/eve-part-extension.ts', 'lib/noah-small-tools.ts', 'lib/noah-small-tools-catalog.ts', 'lib/noah-small-tools-sources.generated.ts', 'lib/eve-glue.ts', 'data/eve-verifications/415-browser-tools.json'], llm: false },
  'eve-part:small-tool-builder': { capability: 'tool.build', files: ['lib/eve-part-tools.ts', 'lib/eve-part-extension.ts', 'lib/noah-small-tools.ts', 'lib/noah-small-tools-catalog.ts', 'lib/noah-small-tools-sources.generated.ts', 'lib/eve-glue.ts', 'data/eve-verifications/415-browser-tools.json'], llm: false },
  'eve-part:small-tool-spec': { capability: 'tool.spec', files: ['lib/eve-part-tools.ts', 'lib/eve-part-extension.ts', 'lib/noah-small-tools.ts', 'lib/noah-small-tools-catalog.ts', 'lib/noah-small-tools-sources.generated.ts', 'lib/eve-glue.ts', 'data/eve-verifications/415-browser-tools.json'], llm: false },
  'eve-part:digital-product': { capability: 'product.digital', files: ['lib/eve-part-digital.ts'], llm: false },
  'eve-part:sns-package': { capability: 'publish.sns', files: ['lib/eve-part-sns.ts', 'lib/eve-part-adcheck.ts', 'lib/eve-part-host.ts', 'lib/eve-part-shared.ts', 'lib/eve-part-writer.ts', 'lib/eve-part-llm.ts', 'lib/noah-sns-core.ts', 'lib/noah-sns-post-draft.ts', 'lib/noah-sns-posts.ts', 'lib/noah-sns-text-weight.ts',
    'lib/noah-connect-requirements.ts', 'lib/eve-part-public-image.ts', 'lib/noah-sns-x-policy.ts', 'lib/noah-agent-upload.ts',
    'lib/noah-cover.ts', 'lib/noah-author-guide.ts', 'lib/noah-runtime-contract.mjs', 'lib/noah-terminal-contract.mjs'], llm: false },
};

/** 部品の版を作る（ファイルの読み方は呼ぶ側が渡す。Node・試験・画面で同じ式）。 */
export async function evePartVersion(ref: string, read: (file: string) => string | Promise<string>, model: string | null): Promise<string> {
  const spec = EVE_PART_FILES[ref];
  if (!spec) throw new Error(`知らない部品です（${ref}）。`);
  if (spec.llm && !model) throw new Error(`「${ref}」は LLM を使う部品なので、モデルの名前が要ります。`);
  const text = (await Promise.all(spec.files.map(async (f) => read(f)))).join('\n') + (spec.llm ? `\nmodel:${model}` : '');
  const digest = await crypto.subtle.digest('SHA-256', new TextEncoder().encode(text));
  return [...new Uint8Array(digest)].map((b) => b.toString(16).padStart(2, '0')).join('');
}
