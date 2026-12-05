'use client';
import { NoahText } from '@/components/noah-locale';

/**
 * 運営の画面「エージェントエンジニアの支援の候補（記録の段）」（審査者だけ。指示書 160 の 4.13）。日本語だけ。
 * 設計: docs/services/eve-noah-agent-fund.md の「2026-12-04 計算量あたりの稼ぎと支援の候補（記録の段）」。
 * 上から: 段の説明と決まり → 作者ごとの支援の候補（既定の並べ方）→ Agent ごとの利用量と計算量あたりの稼ぎ。
 * 読むだけ。支援金を払う・支援を決める・額を書く操作（ボタン・入力欄）は無い（現金か、プラットフォームの中のお金か、額と期間、選び方が決まった後）。
 */
import { useEffect, useState } from 'react';
import type { EveSupportAgentView, EveSupportOverview } from '@/lib/eve-support-api';
import type { EveSupportAuthor } from '@/lib/eve-support-candidates';
import type { EveUnitEarnings, EveUsageUnit } from '@/lib/eve-agent-usage';
import styles from './noah-fund-review.module.css';
import own from './noah-support-review.module.css';

/** 単位の名前・量の数え方の言葉・「〜あたり」の前に付ける言葉。 */
const UNITS: Record<EveUsageUnit, { name: string; counter: string; per: string }> = {
  works: { name: '仕事（検収の単位）', counter: '件', per: '仕事' },
  toolCalls: { name: '道具の呼び出し', counter: '回', per: '道具の呼び出し' },
  modelCalls: { name: 'モデルの呼び出し', counter: '回', per: 'モデルの呼び出し' },
  inputTokens: { name: '入力のトークン', counter: 'トークン', per: '入力' },
  outputTokens: { name: '出力のトークン', counter: 'トークン', per: '出力' },
  neurons: { name: 'neuron', counter: 'neuron', per: '' },
};
const ORDER_LABELS: Record<string, string> = {
  rebuilds: '作り替えた回数',
  inheritedByOthers: 'ほかの作者の Agent に受け継がれた数',
  inheritedAgents: '受け継がれた Agent の数',
  usedRuns: '受け継がれて動いた回',
  combinations: '組み合わせの数',
  author: '作者の名前の順',
};

const count = (value: number) => value.toLocaleString('ja-JP');
// 負の額は「−」で書く（4.11 の画面と同じ）。計算量あたりは小数 1 桁まで。
const yen = (value: number) => `${value < 0 ? '−' : ''}${Math.abs(value).toLocaleString('ja-JP', { maximumFractionDigits: 1 })} 円`;
const day = (at: number) => new Intl.DateTimeFormat('ja-JP', { timeZone: 'Asia/Tokyo', year: 'numeric', month: 'numeric', day: 'numeric' }).format(new Date(at));
const amount = (unit: EveUsageUnit, value: number) => `${count(value)} ${UNITS[unit].counter}`;
/** 「仕事 1 件あたり」「道具の呼び出し 1 回あたり」「入力 1,000 トークンあたり」「1,000 neuron あたり」。 */
function per(row: EveUnitEarnings) {
  const { per: lead, counter } = UNITS[row.unit];
  return `${lead ? `${lead} ` : ''}${amount(row.unit, row.scale)}${/[a-z]$/u.test(counter) ? ' ' : ''}あたり`;
}

/** 大きく出す値（金額だけ。何あたりかは項目名に書く）。組が無ければ算定不能、量が 0 なら割らない。 */
function amountText(row: EveUnitEarnings) {
  if (row.state === 'unobserved') return '算定不能';
  if (row.state === 'zero-units') return '割りません（計算量が 0）';
  return yen(row.yenPerScale!);
}

/** 1 行で書く計算量あたりの稼ぎ（「道具の呼び出し 1 回あたり 3,800 円」）。 */
function earnings(row: EveUnitEarnings) {
  if (row.state === 'unobserved') return '算定不能';
  if (row.state === 'zero-units') return '割りません（組にした仕事の計算量が 0）';
  return `${per(row)} ${yen(row.yenPerScale!)}`;
}

/** 割り算の中身と、外した仕事。 */
function basis(row: EveUnitEarnings) {
  if (row.measuredWorks === 0) return '記録がありません（0 円ではありません）。';
  const parts = [`使った量 ${amount(row.unit, row.total)}（記録のある仕事 ${count(row.measuredWorks)} 件）`];
  if (row.pairedWorks) parts.push(`組にした仕事 ${count(row.pairedWorks)} 件の純収益 ${yen(row.pairedNetYen)} ÷ ${amount(row.unit, row.pairedUnits)}`);
  else parts.push('照合済みの稼ぎと組になる仕事がまだありません（0 円ではありません）');
  if (row.pendingWorks) parts.push(`稼ぎが照合待ちの ${count(row.pendingWorks)} 件は入れていません（暫定）`);
  if (row.unmeasuredWorks) parts.push(`この単位の記録が無い照合済みの ${count(row.unmeasuredWorks)} 件も入れていません`);
  return parts.join('・');
}

/** 作者のカードに出す短い中身（組にした仕事と、外した仕事の数）。 */
function brief(row: EveUnitEarnings) {
  const parts = [`組にした仕事 ${count(row.pairedWorks)} 件`];
  if (row.pendingWorks) parts.push(`照合待ち ${count(row.pendingWorks)} 件は入れていない`);
  if (row.unmeasuredWorks) parts.push(`記録の無い ${count(row.unmeasuredWorks)} 件も入れていない`);
  return parts.join('・');
}

/** 量の記録がある単位（仕事の件数は、いつも出す）。 */
const recorded = (units: readonly EveUnitEarnings[]) => units.filter((row) => row.unit === 'works' || row.measuredWorks > 0);
const unrecorded = (units: readonly EveUnitEarnings[]) => units.filter((row) => row.unit !== 'works' && row.measuredWorks === 0).map((row) => UNITS[row.unit].name);

function AuthorCard({ author, rank }: { author: EveSupportAuthor; rank: number }) {
  const m = author.maintenance, i = author.inherited;
  const works = author.earnings?.find((row) => row.unit === 'works');
  const others = author.earnings ? recorded(author.earnings).filter((row) => row.unit !== 'works') : [];
  const id = `author-${rank}`;
  return (
    <article className={styles.card} aria-labelledby={id}>
      <header className={styles.cardHead}>
        <div>
          <h3 id={id}><span className={own.rank}>{rank}.</span>{author.author}</h3>
          <p className={styles.meta}>組み合わせ {count(m.combinations)}・版 {count(m.versions)}</p>
        </div>
      </header>
      <dl className={styles.facts}>
        <div className={styles.fact}>
          <dt>保守と改善</dt>
          <dd className={styles.value}>作り替え {count(m.rebuilds)} 回</dd>
          <dd className={styles.sub}>
            {`版 ${count(m.versions)}（組み合わせ ${count(m.combinations)}）・差し替えた部品 ${count(m.changedParts)}・足した工程 ${count(m.addedSteps)}・減らした工程 ${count(m.removedSteps)}・最後に使われた日 ${m.lastUsedAt === null ? '記録なし' : day(m.lastUsedAt)}`}
          </dd>
        </div>
        <div className={styles.fact}>
          <dt>ほかの Agent に受け継がれた数</dt>
          <dd className={styles.value}>{count(i.agents)} Agent</dd>
          <dd className={styles.sub}>{`うち ほかの作者の Agent ${count(i.byOthers)}・受け継がれて動いた回 ${count(i.usedRuns)}（4 世代まで）`}</dd>
        </div>
        <div className={styles.fact}>
          <dt>{works ? `${per(works)}の稼ぎ（この作者の Agent の全部）` : '計算量あたりの稼ぎ（この作者の Agent の全部）'}</dt>
          <dd className={styles.value}>{works ? amountText(works) : '数え切れません'}</dd>
          <dd className={styles.sub}>{works ? basis(works) : '収益の仕事が上限を超えたので、一部だけの数は出しません。'}</dd>
          {others.map((row) => (
            <dd key={row.unit} className={styles.sub}>{`${row.yenPerScale === null ? `${UNITS[row.unit].name}: ` : ''}${earnings(row)}（${brief(row)}）`}</dd>
          ))}
        </div>
      </dl>
      <details className={styles.more}>
        <summary>組み合わせごとの記録</summary>
        <div className={styles.moreBody}>
          <ul className={own.lines}>
            {author.lines.map((line) => (
              <li key={line.agentId} className={own.line}>
                <p><strong>{line.title}</strong></p>
                <p className={styles.sub}>{line.agentId}・版 {line.versions.join('・')}</p>
                <p>{`作り替え ${count(line.rebuilds)} 回（差し替えた部品 ${count(line.changedParts)}・足した工程 ${count(line.addedSteps)}・減らした工程 ${count(line.removedSteps)}）`}</p>
                <p>{`受け継がれた Agent ${count(line.inherited.agents)}（子 ${count(line.inherited.children)}）・受け継がれて動いた回 ${count(line.inherited.usedRuns ?? 0)}`}</p>
              </li>
            ))}
          </ul>
        </div>
      </details>
    </article>
  );
}

function AgentCard({ agent }: { agent: EveSupportAgentView }) {
  const id = `agent-${agent.agentId}-${agent.version}`;
  const missing = unrecorded(agent.units);
  return (
    <article className={styles.card} aria-labelledby={id}>
      <header className={styles.cardHead}>
        <div>
          <h3 id={id}>{agent.title}</h3>
          <p className={styles.meta}>{agent.agentId}・版 {agent.version}・作者 {agent.author}</p>
        </div>
      </header>
      <dl className={styles.facts}>
        <div className={styles.fact}>
          <dt>利用量の記録（仕事）</dt>
          <dd className={styles.value}>{count(agent.works)} 件</dd>
          <dd className={styles.sub}>
            {agent.works
              ? `稼ぎが照合済み ${count(agent.countedWorks)} 件・照合待ち ${count(agent.pendingWorks)} 件（うち確かめられない ${count(agent.unverifiedWorks)} 件）・実行中 ${count(agent.runningWorks)} 件・受付 ${day(agent.firstAt!)}〜${day(agent.lastAt!)}`
              : 'この版の仕事の記録はまだありません。'}
          </dd>
        </div>
        {recorded(agent.units).map((row) => (
          <div key={row.unit} className={styles.fact}>
            <dt>{`${per(row)}の稼ぎ`}</dt>
            <dd className={styles.value}>{amountText(row)}</dd>
            <dd className={styles.sub}>{basis(row)}</dd>
          </div>
        ))}
      </dl>
      {agent.works > 0 && missing.length > 0 && <p className={styles.help}>{`記録の無い単位: ${missing.join('・')}（0 ではありません。Noah が数えていない単位です）。`}</p>}
    </article>
  );
}

export default function NoahSupportReview() {
  const [overview, setOverview] = useState<EveSupportOverview | null>(null);
  const [denied, setDenied] = useState(false);
  const [notice, setNotice] = useState('');

  useEffect(() => {
    const controller = new AbortController();
    void fetch('/api/noah/support', { cache: 'no-store', signal: controller.signal })
      .then(async (response) => {
        if (response.status === 404) return setDenied(true);
        const body = (await response.json()) as EveSupportOverview & { error?: string };
        if (!response.ok) setNotice(body.error ?? '読み込めませんでした。');
        else setOverview(body);
      })
      .catch(() => {
        if (!controller.signal.aborted) setNotice('読み込めませんでした。通信を確かめてください。');
      });
    return () => controller.abort();
  }, []);

  const title = <h1 className={own.title}>エージェントエンジニアの<wbr />支援の候補</h1>;
  if (denied) return <main className={styles.page}><header className={styles.header}>{title}<p className={styles.lead}>審査担当のアカウントで開いてください。</p></header></main>;
  return (
    <main className={styles.page}>
      <header className={styles.header}>
        <p className={styles.eyebrow}>運営だけ・記録の段（お金は動かさない）</p>
        {title}
        <p className={styles.lead}>
          {'Agent の作者ごとに、保守と改善の記録・ほかの Agent に受け継がれた数・計算量あたりの稼ぎを並べます。支援を選ぶための記録で、支援金を払う操作はありません。現金か、プラットフォームの中のお金か、額と期間、選び方が決まってから作ります。'}
        </p>
        {overview && (
          <dl className={`${styles.rules} ${own.rules}`}>
            <div><dt>並べ方（既定案）</dt><dd>{overview.order.map((key) => ORDER_LABELS[key] ?? key).join(' → ')}。計算量あたりの稼ぎは並べ方に使いません。</dd></div>
            <div><dt>計算量の単位</dt><dd>{overview.units.map((u) => (u.scale === 1 ? UNITS[u.unit].name : `${UNITS[u.unit].name}（${count(u.scale)} あたり）`)).join('・')}。違う単位は足しません。仕事 1 件は、Eve の組み合わせの検収の単位（依頼 1 件で 1 単位）です。</dd></div>
            <div><dt>数える稼ぎ</dt><dd>提供元が署名し、照合した入金で、最終の費用と作者の分が決まった物だけ（入金 − 費用 − 作者の分）。照合待ちは 0 円にせず、割り算から外します。</dd></div>
            <div><dt>入金の記録の受け口</dt><dd>{overview.receiving === 'connected' ? 'つながっています。' : '未接続です。新しい入金は届かず、届いていない稼ぎは算定不能のままです。'}</dd></div>
          </dl>
        )}
      </header>
      {notice && <output className={styles.notice}>{notice}</output>}
      {!overview && !notice && <p className={styles.help}><NoahText text={"読み込んでいます…"} /></p>}
      {overview?.overLimit && (
        <p className={styles.warn}>収益の仕事が上限（{count(overview.limits.works)} 件・証憑 {count(overview.limits.receipts)} 件）を超えたので、稼ぎと最後に使われた日は出しません（一部だけの数を出さない）。</p>
      )}
      {overview && (
        <section className={styles.section} aria-labelledby="support-authors">
          <h2 id="support-authors" className={own.title}>作者ごとの<wbr />支援の候補</h2>
          <p className={styles.help}>
            {'保守と改善は組み合わせのファイル（版と作り替え）から、受け継がれた数は家系図の記録から出します。組み合わせのファイルには日付が無いので、最後に更新した日は出せません。代わりに、最後に使われた日（収益の仕事の受付と回の記録）を出します。'}
          </p>
          {overview.authors.length
            ? <ol className={own.authors}>{overview.authors.map((author, index) => <li key={author.author}><AuthorCard author={author} rank={index + 1} /></li>)}</ol>
            : <p className={styles.help}>人が作者の組み合わせは、まだありません。</p>}
          <p className={styles.help}>
            {`Eve が作者の組み合わせ（${count(overview.excluded.eveLines)} 件）と、部品（Eve の部品・集めた Agent。作者が Noah に登録していない）は、支援の対象にならないので並べていません。`}
          </p>
        </section>
      )}
      {overview && !overview.overLimit && (
        <section className={styles.section} aria-labelledby="support-agents">
          <h2 id="support-agents" className={own.title}>Agent ごとの利用量と、<wbr />計算量あたりの稼ぎ</h2>
          <p className={styles.help}>
            {'どの仕事で、どの Agent の版を、どれだけ使ったかを、仕事の記録から読みます（新しい表は作っていません）。計算量あたりの稼ぎは、照合済みの稼ぎと、その単位の計算量の両方がそろった仕事だけで割ります。'}
          </p>
          <div className={styles.cards}>
            {overview.agents.map((agent) => <AgentCard key={`${agent.agentId}@${agent.version}`} agent={agent} />)}
          </div>
        </section>
      )}
    </main>
  );
}
