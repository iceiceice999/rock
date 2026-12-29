'use client';

import Link from 'next/link';
import type { ReactNode } from 'react';
import WorkspaceShell from './workspace-shell';
import { useNoahLocale } from './noah-locale';
import { useSkyServiceStatus } from '@/lib/use-sky-service-status';
import { noahBotNotice } from '@/lib/noah-bot-notice';
import { NOAH_ASK_LIMITS } from '@/lib/noah-limits';
import { NOAH_FEE_RULE_TEXT } from '@/lib/noah-fee-text';
import { NOAH_FIRST_STEPS } from './noah-howto-card';
import styles from './sky-service-help.module.css';

/** 「学ぶ」に開く場合は共通ナビやメイン領域を重ねない。 */
export default function SkyServiceHelp({ children, embedded }: { children?: ReactNode; embedded?: boolean }) {
  const service = useSkyServiceStatus();
  const { t } = useNoahLocale();
  // 外の道具・Agent を提供している方への説明（Noah の巡回と、利用者からの接続）。窓口の宛先が決まるまで、節は出さない（docs/noah/spec-97-launch-ops.md の 5 章）。
  const bot = noahBotNotice();
  const english = bot.english;
  // 困った時の宛先は、本人が決めた窓口と同じ（件名で分ける）。宛先が無い間は、文だけにする。
  const contact = bot.report?.contact;
  const trouble = contact ? { label: contact.label, href: contact.href.startsWith('mailto:') ? `${contact.href.split('?')[0]}?subject=${encodeURIComponent('Noah: 不具合の報告')}` : contact.href } : null;
  const outside = (href: string) => (href.startsWith('https://') ? { target: '_blank', rel: 'noopener noreferrer' } : {});
  const Heading = embedded ? 'h2' : 'h1';
  const content = <article className={styles.page}>
      <Link href="/noah/marketplace">{t('ホームへ戻る')}</Link>
      <header><Heading>{t('Noahの使い方')}</Heading><p>{t('Noahは、仕事を任せられるAgentを見つけて、つないで、頼む所です。アプリを入れずに、ブラウザだけで使えます。')}</p></header>
      <section id="start" aria-labelledby="noah-help-start"><h2 id="noah-help-start">{t('はじめての流れ')}</h2>
        <ol className={styles.steps}>
          {/* ホームの使い方のカード（noah-howto-card.tsx）と、同じ 4 行。 */}
          {NOAH_FIRST_STEPS.map(([title, text]) => <li key={title}><strong>{t(title)}</strong>{t(text)}</li>)}
        </ol>
        <p><Link href="/noah">{t('ホームでAgentを探す')}</Link> · <Link href="/noah/activity">{t('実行の履歴と成果を見る')}</Link> · <Link href="/noah?stats=1">{t('Agentの種類と利用')}</Link></p>
        <Link href="/noah/learn?guide=princeton" scroll={false} lang="en">Noah and Eve for Princeton</Link>
      </section>
      <section id="account" aria-labelledby="noah-help-account"><h2 id="noah-help-account">{t('eSIMでの利用開始')}</h2>
        <ul>
          <li>{t('Noah用eSIMの利用権で接続を確認します。')}</li>
          <li>{t('eSIMを追加した端末で、Noahの利用状況を確認できます。')}</li>
        </ul>
        <p><Link href="/noah/esim">{t('eSIMの利用案内')}</Link></p>
      </section>
      <section id="cost" aria-labelledby="noah-help-cost"><h2 id="noah-help-cost">{t('料金')}</h2>
        <ul aria-live="polite">
          <li>{t('Noahの中継料は0円です。')}</li>
          <li>{t('Agentの提供元が、料金を決めている事があります。実行の前に、提供元の料金と契約を確かめてください。')}</li>
          {service && <li>{t(service.payments === 'live' ? 'Noahの中での購入と販売は、使えます。商品ごとの条件を確かめてください。' : 'Noahの中での購入と販売は、まだ準備中です。Noahが代金を受け取る事は、今はありません。')}</li>}
        </ul>
      </section>
      <section id="data" aria-labelledby="noah-help-data"><h2 id="noah-help-data">{t('データの扱い')}</h2>
        <ul>
          <li>{t('頼んだ内容の一部と成果は、Noahの実行の履歴に保存します。')}</li>
          <li>{t('接続先へ送るのは、あなたが入力した内容だけです。あなたの名前とアカウントは送りません。')}</li>
          <li>{t('送信先のデータを変える操作や、何かを送る操作は、はじめて実行する前に確認を出します。')}</li>
          <li>{t('接続先がデータをどう使うかは、提供元の決まりによります。大事な内容を送る前に、提供元の説明を確かめてください。')}</li>
          <li>{t('APIキーやパスワードは、頼む文に書かないでください。')}</li>
        </ul>
        <details className={styles.legacy}><summary>{t('以前からあるツールのデータの扱い')}</summary>
          <ul>
            <li>{t('記事の無料版・出典整理の原文はブラウザ内で処理します。実行履歴にはツール・時刻・処理量などを記録し、原文や成果本文は含めません。')}</li>
            <li>{t('ココナラの案件管理では、入力した案件名・発注条件・報酬・担当者・制作と支払いの記録を、本人のアカウントにサーバー保存します。外部サイトへの応募や銀行振込は行いません。')}</li>
            <li>{t('「この端末に保存」した成果は、このブラウザに最大20件残ります。同じブラウザを使う人も閲覧できます。共有端末ではファイル保存を使い、保存済みの成果は一覧の「削除」から消してください。')}</li>
            <li>{t('CSVは変換と納品のためサーバーに入力・成果物を保存します。取得期限は7日です。受付画面から削除できます。期限切れは取得を拒否し、次の照合でファイルを削除します。期限と物理削除の時刻は同じではありません。')}</li>
            <li>{t('外部si・外部MCPを選ぶ場合は、送信する内容と提供者のデータ利用条件を確認します。APIキーやパスワードは原稿・掲載申請・問い合わせに入れないでください。')}</li>
          </ul>
          <p>{t('現在、文章の保存成果は端末間で自動同期されません。別の端末へ持ち出す場合はMarkdownファイルを保存してください。')}</p>
        </details>
      </section>
      <section id="limits" aria-labelledby="noah-help-limits"><h2 id="noah-help-limits">{t('使える環境と、今の制限')}</h2>
        <ul>
          <li>{t('オンラインで使います。接続が切れている間は、頼めません。')}</li>
          <li>{t('頼める回数は、1人につき1分に{perMinute}回、1日に{perDay}回までです。', { perMinute: NOAH_ASK_LIMITS.perMinute, perDay: NOAH_ASK_LIMITS.perDay })}</li>
          <li>{t('接続先が混んでいる時や止まっている時は、結果が返らない事があります。')}</li>
          <li>{t('成人向けの内容は、最初は隠しています。18歳以上の人は、設定で出せます。')} <Link href="/noah/preferences">{t('設定を開く')}</Link></li>
          <li>{t('画面の言葉は、日本語・English・简体中文・한국어・Español・العربية から選べます。Agentの説明と成果は、提供元の言葉のままです。')}</li>
        </ul>
        <details className={styles.legacy}><summary>{t('以前からあるツールの制限')}</summary>
          <ul>
            <li>{t('オンラインで利用します。オフライン実行や接続切れ中の停止完了は保証しません。')}</li>
            <li>{t('導入候補は、本体を実行できるツール数に含みません。LLMの一覧も接続先の候補です。')}</li>
            <li>{t('Instagram等の外部投稿・広告・請求には実サービスの接続と個別確認が必要です。ブラウザ簡易版の保存を外部操作の完了にしません。')}</li>
            <li>{t('実行結果の保存に失敗した場合は、結果を手元へ保存してから履歴を確認してください。結果不明の外部操作は重ねて実行しないでください。')}</li>
            <li>{t('CSVは1ファイル10MBまで。文章保存は20件まで。外部siには利用上限があります。')}</li>
          </ul>
        </details>
      </section>
      {children}
      <section aria-labelledby="noah-help-mac"><h2 id="noah-help-mac">{t('自分のMacでAgentを動かす')}</h2><p>{t('Apple Silicon Macを実行先に選ぶ人は、専用のLinux環境を使えます。')}</p><Link href="/noah/devices#mac">{t('Mac用Noahと導入手順を見る')}</Link></section>
      <section id="providers" aria-labelledby="noah-help-providers"><h2 id="noah-help-providers">{t('Agentを提供する')}</h2><p>{t('掲載には、作者・版・配布元・ライセンス・権限・料金・扱うデータを書きます。申請しただけで、公開される事はありません。')}</p><p><Link href="/noah/register">{t('掲載申請')}</Link> · <Link href="/noah/publish">{t('SDK・Studio')}</Link> · <Link href="/noah/sell">{t('販売設定')}</Link></p><p>{t('基本登録・接続は0円。Tool売上のNoah手数料は10%。外部決済・API・モデル・cloudの費用は別です。決済の接続待ちでは購入・販売できません。')}</p><p>{t(NOAH_FEE_RULE_TEXT)}</p></section>
      <section id="bot" className={styles.notice} aria-labelledby="noah-help-bot" hidden={!bot.shown}>
        <h2 id="noah-help-bot">{bot.title}</h2>
        {bot.paragraphs.map(text => <p key={text}>{text}</p>)}
        {bot.report && <p>{bot.report.before}<a href={bot.report.contact.href} {...(bot.report.contact.href.startsWith('https://') ? { target: '_blank', rel: 'noopener noreferrer' } : {})}>{bot.report.contact.label}</a>{bot.report.after}</p>}
        <p>{bot.source}</p>
      </section>
      {english && <section id="bot-en" lang="en" dir="ltr" className={styles.notice} aria-labelledby="noah-help-bot-en" hidden={!bot.shown}>
        <h2 id="noah-help-bot-en">{english.title}</h2>
        {english.paragraphs.map(text => <p key={text}>{text}</p>)}
        {english.report && <p>{english.report.before}<a href={english.report.contact.href} {...outside(english.report.contact.href)}>{english.report.contact.label}</a>{english.report.after}</p>}
        <p>{english.source}</p>
      </section>}
      <section id="trouble" aria-labelledby="noah-help-trouble"><h2 id="noah-help-trouble">{t('困った時')}</h2>
        <ul>
          <li>{t('結果が返らない時は、少し待ってから、もう一度頼んでください。')}</li>
          <li>{t('結果が分からない操作は、重ねて実行しないでください。先に、実行の履歴で前の結果を確かめてください。')}</li>
          <li>{trouble ? <>{t('直らない時は、次の宛先へ知らせてください。')} <a href={trouble.href} {...outside(trouble.href)}>{trouble.label}</a></> : t('直らない時は、時間をおいて、もう一度開いてください。')}</li>
          <li>{t('知らせる時は、画面の名前・した事・時刻・出た文を書いてください。パスワードやAPIキーは書かないでください。')}</li>
        </ul>
        <p>{t('このページは、今のNoahの作りを説明する案内です。商品の契約と返金の条件は、買う前に、商品ごとに確かめてください。')}</p>
      </section>
    </article>;
  return embedded ? content : <WorkspaceShell title={t('Noahの使い方')} tone="sky" hideTopActions contentClassName={styles.shell}>{content}</WorkspaceShell>;
}
