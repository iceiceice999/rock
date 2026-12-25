'use client';
import NoahGuidedDetail from './noah-guided-detail';
import NoahHomePower from './noah-home-power';
import { useNoahLocale } from './noah-locale';
import { HOME_POWER_ID } from '@/lib/noah-home-power';

/** 「家の電気の使い方」の Agent 詳細。今ある /noah/agents/[id] の中に出す。NOAH_HOME_POWER が開いている時だけ。 */
export default function NoahHomePowerDetail() {
  const { t } = useNoahLocale();
  return <NoahGuidedDetail id={HOME_POWER_ID} name={t('家の電気の使い方')} provider="avokado"
    summary={t('家電の W と使う時間から、同時に使う電力の一番高い所を下げる使い方を計算します。')}
    actionNote={t('計算はこの端末の中だけでします。家電の一覧と結果は、Noah に送りません。')}
    facts={[t('無料'), t('端末の中で計算'), t('家電は動かさない')]}
    steps={[t('家電の W と、使う時間を入れる'), t('使う時間を動かす案を読む'), t('あなたが家電の使う時間を変え、電力計で確かめる')]}
    safety={[t('医療の機器・冷蔵庫・暖房と冷房は、動かす案も、止める案も出しません。'), t('結果は見込みです。実測は、あなたが測った時だけ別の列に出ます。')]}
    workspace={{ id: 'noah-home-power', label: t('使う'), content: <NoahHomePower /> }} />;
}
