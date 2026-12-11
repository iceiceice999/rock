/** JSON-LD builders for public Noah pages. Unknown facts are omitted. */
export type NoahJsonLd = Record<string, unknown>;

export function noahJsonLdScript(data: NoahJsonLd): string {
  return JSON.stringify(data)
    .replace(/</g, '\\u003c')
    .replace(/>/g, '\\u003e')
    .replace(/&/g, '\\u0026')
    .replace(/\u2028/g, '\\u2028')
    .replace(/\u2029/g, '\\u2029');
}

const APPLICATION_CATEGORIES: Record<string, string> = {
  dev: 'DeveloperApplication',
  money: 'FinanceApplication',
  learn: 'EducationalApplication',
  life: 'LifestyleApplication',
  media: 'MultimediaApplication',
  work: 'BusinessApplication',
};

export function noahSoftwareJsonLd(agent: {
  name: string;
  description: string;
  url: string;
  provider?: string | null;
  topic?: string | null;
  free?: boolean | null;
}): NoahJsonLd | null {
  if (!agent.name.trim() || !agent.url.trim()) return null;
  const data: NoahJsonLd = {
    '@context': 'https://schema.org',
    '@type': 'SoftwareApplication',
    name: agent.name.slice(0, 200),
    description: agent.description.slice(0, 300),
    applicationCategory: APPLICATION_CATEGORIES[agent.topic ?? ''] ?? 'UtilitiesApplication',
    operatingSystem: 'Web',
    url: agent.url,
  };
  if (agent.provider?.trim()) data.provider = { '@type': 'Organization', name: agent.provider.slice(0, 200) };
  if (agent.free === true) data.offers = { '@type': 'Offer', price: '0', priceCurrency: 'JPY' };
  return data;
}

export function noahArticleJsonLd(article: {
  headline: string;
  description?: string | null;
  url: string;
  datePublished?: string | null;
  author?: string | null;
  language?: string | null;
}): NoahJsonLd | null {
  if (!article.headline.trim() || !article.url.trim()) return null;
  const data: NoahJsonLd = {
    '@context': 'https://schema.org',
    '@type': 'BlogPosting',
    headline: article.headline.slice(0, 200),
    url: article.url,
  };
  if (article.description?.trim()) data.description = article.description.slice(0, 300);
  if (article.datePublished?.trim()) data.datePublished = article.datePublished;
  if (article.author?.trim()) data.author = { '@type': 'Person', name: article.author.slice(0, 200) };
  if (article.language?.trim()) data.inLanguage = article.language;
  return data;
}

export function noahHowToJsonLd(input: {
  name: string;
  url: string;
  steps: readonly { name: string; text?: string | null }[];
}): NoahJsonLd | null {
  if (!input.name.trim() || !input.url.trim() || !input.steps.length) return null;
  return {
    '@context': 'https://schema.org',
    '@type': 'HowTo',
    name: input.name.slice(0, 200),
    url: input.url,
    step: input.steps.filter(step => step.name.trim()).map(step => ({
      '@type': 'HowToStep',
      name: step.name.slice(0, 200),
      ...(step.text?.trim() ? { text: step.text.slice(0, 500) } : {}),
    })),
  };
}
