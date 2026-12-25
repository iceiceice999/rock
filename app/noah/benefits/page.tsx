import { env } from 'cloudflare:workers';
import { notFound } from 'next/navigation';
import NoahBenefitFinder from '@/components/noah-benefit-finder';
import { benefitOpen, mergeBenefitCatalogs, parseBenefitCatalog } from '@/lib/noah-benefit-finder';
import national from '@/data/noah-benefits/jp-national.json';
import local from '@/data/noah-benefits/jp-local-pilot.json';

export default function NoahBenefitsPage() {
  if (!benefitOpen((env as unknown as Record<string, unknown>).NOAH_BENEFIT_FINDER)) notFound();
  const catalog = mergeBenefitCatalogs(parseBenefitCatalog(national), parseBenefitCatalog(local));
  return <NoahBenefitFinder catalog={catalog} />;
}
