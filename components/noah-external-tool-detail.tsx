'use client';

import NoahAgentShare from './noah-agent-share';
import CoconalaTeamWorkspace from './coconala-team-workspace';
import NoahGuidedDetail from './noah-guided-detail';
import { MrToolRunner } from './mr-tool-runner';
import { catalog } from '@/lib/catalog';
import { noahPinTopic } from '@/lib/noah-pins';
import { useNoahLocale } from './noah-locale';

export default function NoahExternalToolDetail({ toolId, language }: { toolId: string; language: 'ja' | 'en' }) {
  const { t, locale, choice } = useNoahLocale();
  const runnerLanguage = locale === 'ja' && !(choice === 'auto' && language === 'en') ? 'ja' : 'en';
  if (toolId === 'coconala') return <CoconalaTeamWorkspace workspace noah />;

  const tool = catalog.find(item => item.id === toolId);
  if (!tool || (tool.runner !== 'citations' && tool.runner !== 'free-article')) return null;

  const citations = tool.runner === 'citations';
  return <NoahGuidedDetail
    id={tool.id}
    agentNumber={'market:tool:' + tool.id}
    meta={<NoahAgentShare kind="project" id={"market:tool:" + tool.id} name={tool.name} summary={tool.description} />}
    name={tool.name}
    provider="Mr."
    topic={noahPinTopic(tool.name, tool.description)}
    category={tool.category}
    summary={tool.description}
    overviewTitle={citations ? '本文の出典リンクをひとつの欄にまとめる。' : '完全版の原稿から無料で読める紹介記事を作る。'}
    delivery={{ destination: 'browser', example: citations ? t('出典を一覧にまとめたMarkdown') : t('要点と出典を残した紹介記事') }}
    actionNote={t('入力欄を開きます。実行にはNoah用eSIMの接続が必要です。')}
    facts={[t('eSIMの接続が必要'), t('ブラウザ内で処理'), t('無料')]}
    example={citations ? '下書きに散らばった出典リンクを整理して、末尾の出典一覧にまとめたい。' : '完全版の原稿から、要点と出典を残した無料の紹介記事を作りたい。'}
    uses={[{ name: citations ? '本文と出典を整える' : '無料版の記事を作る', description: tool.description }]}
    usageCases={[citations
      ? { title: '本文と出典を整える', input: '出典リンクを含むMarkdown', output: '出典を一覧にまとめたMarkdown' }
      : { title: '無料版の記事を作る', input: '原稿・無料にする範囲・完全版へのリンク', output: '要点と出典を残した紹介記事' }]}
    steps={tool.steps}
    listingInfo={<>
      <p><a href={tool.source} target="_blank" rel="noopener noreferrer">{t('実装の出典')}</a></p>
      <p><a href={tool.licenseUrl}>{t('ライセンス')}（{tool.license}）</a></p>
    </>}
    safety={[tool.note, t('入力した原稿はこのブラウザで処理します。実行履歴と処理量などのメタデータを保存します。')]}
    workspace={{ id: 'noah-tool-input', label: t('使う'), content: <MrToolRunner tool={tool.runner} language={runnerLanguage} /> }}
  />;
}
