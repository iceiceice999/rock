'use client';

import Link from 'next/link';
import { useNoahLocale } from '@/components/noah-locale';
import controls from '@/components/noah-unified.module.css';

const questions = [
  ['何を計算しているのですか。', 'ほかの利用者や運営会社の仕事のうち、依頼者が送ることに同意した公開可能な入力を計算します。'],
  ['自分のファイルや画面は見られますか。', 'プログラムが読むのは渡された入力だけです。ファイル、写真、画面、連絡先、位置、ほかのアプリの中身は読みません。'],
  ['電気代はかかりますか。', '計算に使う電気と通信は、端末の持ち主の負担です。'],
  ['熱くなりませんか。', '計算中の端末は温かくなります。平らな場所に置いてください。端末が熱い時や低電力モードの時は止まります。'],
  ['どうやって止めますか。', '計算共有をオフにしてください。端末の登録を消すには「端末の一覧」で「提供を停止」を押します。'],
  ['何がもらえますか。', '結果が検収に通った分の計算枠がたまります。計算枠は Noah 内で計算を頼む時に使えます。'],
] as const;

export default function NoahComputeSharingFaq() {
  const { t } = useNoahLocale();
  return <section id="compute-sharing" aria-labelledby="noah-help-compute-sharing">
    <h2 id="noah-help-compute-sharing">{t('計算共有')}</h2>
    <dl>{questions.map(([question, answer]) =>
      <div key={question}><dt>{t(question)}</dt><dd>{t(answer)}</dd></div>,
    )}</dl>
    <Link className={controls.secondary} href="/noah/learn?guide=compute-sharing" scroll={false}>{t('計算共有の規約')}</Link>
  </section>;
}
