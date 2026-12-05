'use client';
import { NoahText } from '@/components/noah-locale';


import Link from 'next/link';
import { useEffect, useId, useRef, useState } from 'react';
import type { ResearchDetail, ResearchPage } from '@/lib/noah-research-types';
import type { NoahStep } from '@/lib/noah-steps';
import {
  COWAGENT_ID,
  COWAGENT_TUTORIAL,
  noahCommunityCard,
} from '@/lib/noah-community';
import NoahDetailTemplate from './noah-detail-template';
import NoahAppIcon from './noah-app-icon';
import { NoahPinMotion } from './noah-art-motion';
import { NoahStepLevels } from './noah-step-levels';
import styles from './noah-community-detail.module.css';

const flow: readonly NoahStep[] = [
  {
    id: 'input',
    label: '依頼内容とファイルを確認する',
    kind: 'human',
    after: [],
    reason: '本人が扱ってよい入力だけを選びます。',
    flow: {
      inputs: ['依頼内容・ファイル'],
      outputs: ['確認した依頼とファイル'],
    },
  },
  {
    id: 'plan',
    label: '仕事を計画する',
    kind: 'auto',
    after: ['input'],
    waitNote: '確認した依頼を受け取ってから計画します。',
    flow: {
      inputs: ['確認した依頼とファイル'],
      outputs: ['作業計画'],
      dataFrom: [{ from: 'input', material: '確認した依頼とファイル' }],
    },
  },
  {
    id: 'tools',
    label: '道具とスキルを選んで実行する',
    kind: 'auto',
    after: ['plan'],
    waitNote: '作業計画に沿って進めます。',
    flow: {
      inputs: ['作業計画'],
      outputs: ['作成した文書またはファイル'],
      dataFrom: [{ from: 'plan', material: '作業計画' }],
    },
  },
  {
    id: 'review',
    label: '結果を確認する',
    kind: 'review',
    after: ['tools'],
    reason:
      '実行試験済みとは表示していないため、本人が内容と保存先を確認します。',
    flow: {
      inputs: ['作成した文書またはファイル'],
      outputs: ['確認済みの成果'],
      dataFrom: [{ from: 'tools', material: '作成した文書またはファイル' }],
      gate: true,
    },
  },
];

const markdown = `# CowAgent — 公開されている仕事の流れ

入力: 依頼内容と、本人が選んだファイル
前提: CowAgentの公式実行環境、モデル、用途別チャネル
処理: 仕事を計画し、道具とスキルを選んで実行
出力: 専用環境内で作成した文書またはファイル
確認: 実行前に入力と送信先、実行後に成果と保存先を本人が確認
状態: 配布元と公開資料を確認済み。Noahでの接続・実行・成果受取は未確認`;

function Metadata({ entry }: { entry: ResearchDetail }) {
  const id = useId(),
    button = useRef<HTMLButtonElement>(null),
    panel = useRef<HTMLDialogElement>(null);
  const [open, setOpen] = useState(false);
  useEffect(() => {
    if (!open) return;
    function close(event: KeyboardEvent | PointerEvent) {
      if (
        event instanceof KeyboardEvent
          ? event.key !== 'Escape'
          : panel.current?.contains(event.target as Node) ||
            button.current?.contains(event.target as Node)
      )
        return;
      setOpen(false);
      button.current?.focus();
    }
    document.addEventListener('keydown', close);
    document.addEventListener('pointerdown', close);
    return () => {
      document.removeEventListener('keydown', close);
      document.removeEventListener('pointerdown', close);
    };
  }, [open]);
  return (
    <section className={styles.metadata} id="agent-metadata">
      <dl>
        <div>
          <dt>Powered by</dt>
          <dd>{entry.author}</dd>
        </div>
        <div>
          <dt><NoahText text={"確認状況"} /></dt>
          <dd><NoahText text={"一次資料を確認"} /></dd>
        </div>
        <div>
          <dt>ライセンス</dt>
          <dd>{entry.license || '未確認'}</dd>
        </div>
        <div>
          <dt><NoahText text={"実行"} /></dt>
          <dd>Noahでは未確認</dd>
        </div>
      </dl>
      <button
        ref={button}
        type="button"
        aria-expanded={open}
        aria-controls={id}
        onClick={() => setOpen((value) => !value)}
      >
        {open ? '閉じる' : '詳細を見る'}
      </button>
      {open && (
        <dialog
          ref={panel}
          id={id}
          className={styles.metadataPanel}
          open
          aria-label="Agentの詳細"
        >
          <h2><NoahText text={"Agentの詳細"} /></h2>
          <dl>
            <div>
              <dt>必要な環境</dt>
              <dd>公式Cow実行環境、モデル、用途別チャネル</dd>
            </div>
            <div>
              <dt>費用</dt>
              <dd>{entry.price}</dd>
            </div>
            <div>
              <dt>確認日</dt>
              <dd>{entry.asOf}</dd>
            </div>
            <div>
              <dt>公開された機能</dt>
              <dd>仕事の計画、道具とスキルの選択、メモリと知識の利用</dd>
            </div>
          </dl>
        </dialog>
      )}
    </section>
  );
}

function Documentation() {
  const [tab, setTab] = useState<
    'flow' | 'inputs' | 'permissions' | 'output' | 'recovery'
  >('flow');
  const [copied, setCopied] = useState(false);
  const tabs = [
    ['flow', '全体の流れ'],
    ['inputs', '入力と前提'],
    ['permissions', '道具と権限'],
    ['output', '出力と費用'],
    ['recovery', 'エラーと復旧'],
  ] as const;
  return (
    <section className={styles.docs} aria-labelledby="agent-md-heading">
      <h2 id="agent-md-heading">AgentのMD図</h2>
      <div className={styles.docLayout}>
        <nav aria-label="MD図の項目">
          {tabs.map(([id, label]) => (
            <button
              type="button"
              key={id}
              aria-pressed={tab === id}
              onClick={() => setTab(id)}
            >
              {label}
            </button>
          ))}
        </nav>
        <div className={styles.docBody}>
          {tab === 'flow' && (
            <>
              <p>
                公開資料に書かれた能力を、入力から確認までの順に並べています。Noahでの実行成功を示す図ではありません。
              </p>
              <NoahStepLevels steps={flow} />
            </>
          )}
          {tab === 'inputs' && (
            <>
              <h3>入力と前提</h3>
              <p>
                依頼内容と本人が選んだファイルを入力します。公式Cow実行環境、モデル、用途別チャネルが必要です。
              </p>
            </>
          )}
          {tab === 'permissions' && (
            <>
              <h3>道具と権限</h3>
              <p>
                CowAgentは公開資料上、仕事に合わせて道具とスキルを選びます。接続先と送信範囲は実行前に本人が確認します。
              </p>
            </>
          )}
          {tab === 'output' && (
            <>
              <h3>出力と費用</h3>
              <p>
                専用環境内で文書またはファイルを作ります。提供元の料金と、モデル・実行環境の費用は利用前に確認が必要です。
              </p>
            </>
          )}
          {tab === 'recovery' && (
            <>
              <h3>エラーと復旧</h3>
              <p>
                モデル、実行環境、用途別チャネルが不足している場合は実行せず、条件を確認します。結果が不明なときは同じ依頼を自動再送しません。
              </p>
            </>
          )}
          <details className={styles.markdown}>
            <summary>Markdown原文を読む</summary>
            <pre>{markdown}</pre>
            <button
              type="button"
              onClick={() =>
                void navigator.clipboard.writeText(markdown).then(() => {
                  setCopied(true);
                  setTimeout(() => setCopied(false), 1800);
                })
              }
            >
              原文をコピー
            </button>
            <output aria-live="polite">
              {copied ? 'コピーしました。' : ''}
            </output>
          </details>
        </div>
      </div>
    </section>
  );
}

function Related() {
  const [entries, setEntries] = useState<ResearchPage['entries']>([]);
  useEffect(() => {
    const controller = new AbortController();
    void fetch(
      '/api/noah/public-catalog?kind=agent&limit=8&order=recommended',
      { signal: controller.signal, cache: 'no-store' },
    )
      .then(async (response) =>
        response.ok ? ((await response.json()) as ResearchPage) : null,
      )
      .then((value) => {
        if (!controller.signal.aborted)
          setEntries(
            value?.entries
              .filter((entry) => entry.id !== COWAGENT_ID)
              .slice(0, 7) ?? [],
          );
      })
      .catch(() => undefined);
    return () => controller.abort();
  }, []);
  return (
    <>
      <h2>関連Agent</h2>
      {entries.length ? (
        entries.map((entry) => {
          const card = noahCommunityCard(entry);
          return (
            <Link
              key={entry.id}
              className={styles.related}
              href={`/noah/agents/${entry.id}`}
            >
              <span>
                <NoahPinMotion
                  id={card.id}
                  name={card.name}
                  summary={card.summary}
                />
              </span>
              <span>
                <strong>{entry.name}</strong>
                <small>{entry.author}</small>
              </span>
            </Link>
          );
        })
      ) : (
        <p className={styles.relatedEmpty}>
          関連Agentを読み込んでいます。読み込めない場合もCowAgentの手順は読めます。
        </p>
      )}
    </>
  );
}

export default function NoahCommunityAgentDetail({
  entry,
}: {
  entry: ResearchDetail;
}) {
  const tutorial = entry.id === COWAGENT_ID;
  if (!tutorial) return null;
  const media = (
    <video
      className={styles.player}
      controls
      playsInline
      preload="metadata"
      poster={COWAGENT_TUTORIAL.poster}
      aria-label="CowAgentの使い方"
    >
      <source src={COWAGENT_TUTORIAL.video} type="video/mp4" />
      <track
        kind="captions"
        src={COWAGENT_TUTORIAL.captions}
        srcLang="ja"
        label="日本語"
        default
      />
      <Link href={COWAGENT_TUTORIAL.video}>使い方動画を開く</Link>
    </video>
  );
  const actions = (
    <div className={styles.actions}>
      <Link className={styles.primary} href="#cowagent-steps">
        <NoahText text={"使い方を読む"} />
      </Link>
      <Link href="/noah/mac/connect">Mac接続を確認</Link>
    </div>
  );
  return (
    <NoahDetailTemplate
      id={entry.id}
      name={entry.name}
      provider={entry.author}
      summary={entry.summary}
      category="Agent本体候補"
      feedbackId={entry.id}
      media={media}
      related={<Related />}
      breadcrumb={
        <>
          <Link href="/noah/community/projects">Projects</Link>
          <span> / {entry.name}</span>
        </>
      }
      icon={<NoahAppIcon name={entry.name} topic="research" />}
      action={actions}
      actionNote="動画と手順を読んでも、接続・購入・実行は始まりません。現在の利用条件を確認してから進みます。"
      facts={
        <ul aria-label="利用条件">
          <li>紹介情報</li>
          <li>接続・実行は未確認</li>
          <li>MIT</li>
        </ul>
      }
      documentation={<Documentation />}
    >
      <Metadata entry={entry} />
      <section id="cowagent-steps" className={styles.howTo}>
        <h2>CowAgentの使い方</h2>
        <ol>
          <li>配布元とMITライセンスを確認します。</li>
          <li>公式Cow実行環境、モデル、用途別チャネルを用意します。</li>
          <li>依頼内容と送信するファイルを確認します。</li>
          <li>
            実行結果と保存先を確認します。不明な結果は自動で再送しません。
          </li>
        </ol>
        <p>
          <Link
            href="https://github.com/zhayujie/cowagent"
            target="_blank"
            rel="noopener noreferrer nofollow"
          >
            配布元を見る
          </Link>
        </p>
      </section>
    </NoahDetailTemplate>
  );
}
