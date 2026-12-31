import { env } from 'cloudflare:workers';
import NoahBenefitFinder from '@/components/noah-benefit-finder';
import styles from '@/components/noah-benefit-finder.module.css';
import { NoahText } from '@/components/noah-locale';
import { EVE_HOME_HREF } from '@/lib/eve-home-href';
import { benefitOpen, mergeBenefitCatalogs, parseBenefitCatalog } from '@/lib/noah-benefit-finder';
import { NOAH_DISCOVER_HREF } from '@/lib/noah-page-routes';
import national from '@/data/noah-benefits/jp-national.json';
import local from '@/data/noah-benefits/jp-local-pilot.json';

export default function NoahBenefitsPage() {
  if (!benefitOpen((env as unknown as Record<string, unknown>).NOAH_BENEFIT_FINDER)) {
    return <main className={styles.page}>
      <h1><NoahText text="給付の申請もれを探す" /></h1>
      <div className={styles.panel}>
        <p><NoahText text="給付の検索は現在ご利用いただけません。" /></p>
        <p><NoahText text="お急ぎの場合は、お住まいの市区町村の公式サイトで「給付金」を検索してください。" /></p>
        <div className={styles.actions}>
          <a className={styles.primary} href={NOAH_DISCOVER_HREF}><NoahText text="Agent一覧を見る" /></a>
          <a href={EVE_HOME_HREF}><NoahText text="Eveを開く" /></a>
        </div>
      </div>
    </main>;
  }
  const catalog = mergeBenefitCatalogs(parseBenefitCatalog(national), parseBenefitCatalog(local));
  return <NoahBenefitFinder catalog={catalog} />;
}
