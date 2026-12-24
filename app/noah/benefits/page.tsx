import { env } from 'cloudflare:workers';
import { notFound } from 'next/navigation';
import NoahBenefitFinder from '@/components/noah-benefit-finder';
import { benefitOpen, parseBenefitCatalog } from '@/lib/noah-benefit-finder';
import national from '@/data/noah-benefits/jp-national.json';

export default function NoahBenefitsPage() {
  if (!benefitOpen((env as unknown as Record<string, unknown>).NOAH_BENEFIT_FINDER)) notFound();
  return <NoahBenefitFinder catalog={parseBenefitCatalog(national)} />;
}
