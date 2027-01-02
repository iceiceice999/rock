import { EveMacGoals } from './eve-mac-goals';
import { useEffect, useRef, useState } from 'react';
import { createRoot } from 'react-dom/client';
import {
  ArrowUp,
  Check,
  Copy,
  Download,
  Plus,
  Send,
  Square,
} from 'lucide-react';
import { NoahTiger } from '../components/noah-character';
import wish from '../components/noah-wish.module.css';
import {
  fields,
  sections,
  validDesign,
  handoff,
  exportDesign,
  type Design,
} from './eve-mac-plan.ts';
import { EveThread, type Stage } from './eve-mac-thread';
import { earnBrief, type EarnBrief } from '../lib/eve-earn-brief.ts';
import './eve-mac.css';

type Agent = {
  role: string;
  goal: string;
  expect: string;
  status: string;
  reason: string;
  model: string;
  fallback: string;
  outside: string;
  switched?: string;
  text?: string;
};
type Team = { job: string; revision: number; phase: string; agents: Agent[] };
type Turn = { ask: string; answer: string; sources: string[]; engine: string; note?: string };
const STATUS: Record<string, string> = {
  pending: '待っています',
  running: '作っています',
  submitted: '確かめています',
  failed: '直しています',
  blocked: '止まりました',
  done: 'できました',
};
const modelName = (id: string) =>
  id === 'auto' ? 'おまかせ' : id === 'huihui' ? 'Huihui（無検閲）' : id;
const remembered = () => {
  try {
    return localStorage.getItem('eve-agent-mode') !== 'off';
  } catch {
    return true;
  }
};

type Reply = {
  proposal: string;
  tests: string;
  engine?: string;
  note?: string;
};
async function request<T>(
  path: string,
  data: unknown,
  signal: AbortSignal, designModel = 'auto'): Promise<T> {
  const res = await fetch(path, {
    method: 'POST',
    headers: {
      'content-type': 'application/json',
      'X-Eve-Local': '1',
      ...(path === '/design' && designModel !== 'auto' ? { 'X-Eve-Design-Model': designModel } : {}),
    },
    body: JSON.stringify(data),
    signal,
    redirect: 'error',
    credentials: 'omit',
  }).catch(() => {
    throw Error('Eve.commandを開き直してください。');
  });
  const json = (await res.json()) as T & { error?: string };
  if (!res.ok) throw Error(json.error || '入力を確認してください。');
  return json;
}
function save(name: string, text: string) {
  const url = URL.createObjectURL(
    new Blob([text], { type: 'text/plain;charset=utf-8' }),
  );
  const a = document.createElement('a');
  a.href = url;
  a.download = name;
  a.click();
  setTimeout(() => URL.revokeObjectURL(url), 30000);
}

function App() {
  const [model, setModel] = useState(''),
    [check, retry] = useState(0);
  const [goal, edit] = useState(''),
    [plan, update] = useState<Design | null>(null);
  const [busy, setBusy] = useState(false),
    [error, report] = useState(''),
    [offline, missing] = useState('');
  const [copied, copy] = useState(false),
    [result, receive] = useState<Reply | null>(null);
  const [agentMode, setMode] = useState(remembered),
    [models, setModels] = useState<string[]>([]),
    [ruled, setRuled] = useState(false),
    [codex, setCodex] = useState(false),
    [designModel, setDesignModel] = useState('auto'),
    [designer, setDesigner] = useState('auto'),
    [work, setWork] = useState<'mac' | 'codex' | 'rules'>('mac');
  const [earn, setEarn] = useState<EarnBrief | null>(null),
    [team, setTeam] = useState<Team | null>(null),
    [turns, setTurns] = useState<Turn[]>([]);
  const task = useRef<AbortController | null>(null),
    input = useRef<HTMLTextAreaElement>(null);
  const response = useRef<HTMLElement>(null);
  const valid = validDesign(plan);
  const brief = valid ? handoff(plan) : '';
  useEffect(() => {
    const c = new AbortController();
    void request<{ model: string }>('/ready', null, c.signal)
      .then((row) => {
        if (!c.signal.aborted) {
          missing('');
          setModel(row.model);
        }
      })
      .catch((err: Error) => {
        if (!c.signal.aborted) missing(err.message);
      });
    void request<{ models: string[]; rules: boolean; codex: boolean }>(
      '/models',
      null,
      c.signal,
    )
      .then((row) => {
        if (c.signal.aborted) return;
        setModels(row.models);
        setRuled(row.rules);
        setCodex(row.codex);
        if (row.rules) setWork('rules');
      })
      .catch(() => {});
    return () => c.abort();
  }, [check]);
  const job = team?.job,
    live = team?.phase === 'running';
  useEffect(() => {
    if (!job || !live) return;
    const c = new AbortController();
    const timer = setInterval(() => {
      void request<{ phase: string; agents: Agent[] }>(
        '/team/status',
        { job },
        c.signal,
      )
        .then((row) => {
          if (!c.signal.aborted)
            setTeam((now) => (now?.job === job ? { ...now, ...row } : now));
        })
        .catch((err: Error) => {
          if (!c.signal.aborted) report(err.message);
        });
    }, 3000);
    return () => {
      clearInterval(timer);
      c.abort();
    };
  }, [job, live]);
  function switchMode(on: boolean) {
    setMode(on);
    report('');
    try {
      localStorage.setItem('eve-agent-mode', on ? 'on' : 'off');
    } catch {
      /* The choice lasts until this tab closes. */
    }
  }
  useEffect(() => {
    if (result) response.current?.scrollIntoView({ block: 'start' });
  }, [result]);
  function clear() {
    copy(false);
    report('');
    receive(null);
    setTeam(null);
  }
  function reset(keepGoal = false) {
    if (
      (plan || goal || turns.length) &&
      !window.confirm(
        'この画面の' +
          (keepGoal ? '設計書' : '内容') +
          'を消して、' +
          (keepGoal ? '目的の編集に戻りますか？' : '新しく設計しますか？'),
      )
    )
      return;
    if (live && team) void request('/team/stop', { job: team.job }, new AbortController().signal).catch(() => {});
    update(null);
    setEarn(null);
    if (!keepGoal) {
      edit('');
      setTurns([]);
    }
    clear();
    window.scrollTo(0, 0);
  }
  async function run() {
    if (task.current || (plan ? !valid : !goal.trim() || (agentMode && !model && !earnBrief(goal)))) return;
    const controller = new AbortController();
    task.current = controller;
    report('');
    setBusy(true);
    try {
      if (plan) {
        const reply = await request<Reply>('/codex', plan, controller.signal);
        controller.signal.throwIfAborted();
        receive(reply);
      } else if (!agentMode) {
        const messages = turns
          .slice(-6)
          .flatMap((t) => [
            { role: 'user', content: t.ask },
            { role: 'assistant', content: t.answer.slice(0, 6000) },
          ]);
        const reply = await request<Omit<Turn, 'ask'>>(
          '/talk',
          { messages: [...messages, { role: 'user', content: goal }] },
          controller.signal,
        );
        controller.signal.throwIfAborted();
        setTurns([...turns, { ...reply, ask: goal }]);
        edit('');
      } else {
        const reply = await request<{
          design: Design;
          model?: string;
          earn?: EarnBrief;
        }>(
          '/design',
          { goal },
          controller.signal,
          designModel,
        );
        controller.signal.throwIfAborted();
        if (reply.model) setModel(reply.model);
        setEarn(reply.earn ?? null);
        // The small model picks weak offers. Codex writes these, after the owner allows it on this Mac.
        if (reply.earn && !ruled && codex) setWork('codex');
        update(reply.design);
        window.scrollTo(0, 0);
      }
    } catch (err) {
      report(
        controller.signal.aborted
          ? plan || !agentMode
            ? '応答の待機を止めました。送信済みの場合があります。'
            : '設計を止めました。入力は残っています。'
          : (err as Error).message,
      );
    } finally {
      task.current = null;
      setBusy(false);
    }
  }
  async function step(action: () => Promise<void>) {
    if (task.current) return;
    report('');
    setBusy(true);
    try {
      await action();
    } catch (err) {
      report(
        (err as Error).name === 'AbortError'
          ? '止めました。設計書は残っています。'
          : (err as Error).message,
      );
    } finally {
      task.current = null;
      setBusy(false);
    }
  }
  const divide = () =>
    step(async () => {
      const controller = new AbortController();
      task.current = controller;
      const reply = await request<Omit<Team, 'phase'>>(
        '/team',
        { goal, design: plan, model: designer, work },
        controller.signal,
      );
      setTeam({ ...reply, phase: 'draft' });
    });
  const begin = () =>
    step(async () => {
      if (!team) return;
      await request(
        '/team/approve',
        { job: team.job, revision: team.revision },
        new AbortController().signal,
      );
      setTeam({ ...team, phase: 'running' });
    });
  const halt = () =>
    step(async () => {
      if (team)
        await request(
          '/team/stop',
          { job: team.job },
          new AbortController().signal,
        );
    });
  const finishedTeam = team?.agents.filter((a) => a.text) ?? [];
  const allDone =
    !!team && team.phase === 'awaiting_owner_acceptance';
  useEffect(() => {
    if (allDone) window.scrollTo({ top: 0, behavior: 'smooth' });
  }, [allDone]);
  const stage: Stage = allDone
    ? 'born'
    : team && ['handoff', 'paused', 'error'].includes(team.phase)
      ? 'failed'
      : live
        ? 'build'
        : busy || plan
          ? 'design'
          : 'wait';
  async function copyDesign() {
    try {
      await navigator.clipboard.writeText(brief);
      copy(true);
      report('');
    } catch {
      report(
        'コピーできませんでした。設計書を保存するか、引き継ぎ文を開いて選択してください。',
      );
    }
  }
  const stop = (
    <button
      type="button"
      aria-label="停止"
      className={wish.go}
      onClick={() => task.current?.abort()}
    >
      <Square />
    </button>
  );
  return (
    <main>

      <header>
        <strong>Eve</strong>
        <output className="device" data-ready={!!model}>
          {model
            ? 'このMac · ' + model
            : offline
              ? '接続待ち'
              : 'モデルを確認中'}
        </output>
        <button disabled={busy} onClick={() => reset()}>
          <Plus />
          新しい設計
        </button>
      </header>
      {!plan ? (
        <div className="studio">
          {turns.map((t, i) => (
            <article className="turn" key={i}>
              <p className="ask">{t.ask}</p>
              {t.note && <output>{t.note}</output>}
              <pre>{t.answer}</pre>
              {t.sources.length > 0 && (
                <ul className="sources">
                  {t.sources.map((url) => (
                    <li key={url}>
                      <a href={url} target="_blank" rel="noreferrer">
                        {url}
                      </a>
                    </li>
                  ))}
                </ul>
              )}
              <small>{t.engine} の答え</small>
            </article>
          ))}
          <section className={wish.heroHead} hidden={turns.length > 0}>
            {busy && agentMode ? <EveThread stage={stage} /> : <NoahTiger />}
            <h1>{agentMode ? 'どんなAgentを作りますか？' : '何を調べますか？'}</h1>
            <p>
              {agentMode
                ? '困っている事を書くと、このMacのモデルが設計して、担当に分けます。'
                : 'Codexがネットで調べて答えます。'}
            </p>
          </section>
          <div className="eve-design-context">
            <strong>{agentMode ? 'エージェントを設計' : 'Codex に相談'}</strong>
            {agentMode ? (
              <label>
                設計用モデル
                <select value={designModel} disabled={busy} onChange={(event) => setDesignModel(event.target.value)}>
                  <option value="auto">おまかせ</option>
                  {models.filter((id) => id === 'qwen3:4b' || id === 'qwen2.5:1.5b').map((id) => (
                    <option key={id} value={id}>{id}</option>
                  ))}
                </select>
              </label>
            ) : <span>調べたいことを送ると、Codex に相談します。</span>}
          </div>
          {agentMode && (
            <EveMacGoals
              disabled={busy}
              onChoose={(nextGoal) => {
                if (task.current) return;
                if (goal.trim() && !window.confirm('入力中の内容をこの例に置き換えますか？')) return;
                edit(nextGoal);
                report('');
              }}
            />
          )}
          <form
            className={wish.form}
            onSubmit={(e) => {
              e.preventDefault();
              void run();
            }}
          >
            <div className={wish.field}>
              <textarea
                rows={4}
                aria-label={agentMode ? 'Agentの目的' : '調べたい事'}
                placeholder={
                  agentMode
                    ? '例: 寝る前に痛みを記録して、週に1回、医師に見せる1枚にまとめたい'
                    : '例: 確定申告の締切と、要る書類を調べて'
                }
                ref={input}
                value={goal}
                maxLength={2800}
                readOnly={busy}
                onChange={(e) => {
                  edit(e.target.value);
                  report('');
                }}
                onKeyDown={(e) => {
                  if (
                    e.key === 'Enter' &&
                    (e.ctrlKey || e.metaKey) &&
                    !e.nativeEvent.isComposing
                  ) {
                    e.preventDefault();
                    void run();
                  }
                }}
              />
              {busy ? (
                stop
              ) : (
                <button
                  className={wish.go}
                  type="submit"
                  aria-label={agentMode ? '設計書を作る' : 'Codexに聞く'}
                  title={agentMode ? '設計書を作る' : 'Codexに聞く'}
                  disabled={
                    !goal.trim() || (agentMode && !model && !earnBrief(goal))
                  }
                >
                  <ArrowUp />
                </button>
              )}
            </div>
            <div className="modes">
              <button
                type="button"
                role="switch"
                aria-checked={agentMode}
                className="switch"
                disabled={busy}
                onClick={() => switchMode(!agentMode)}
              >
                <i />
                Agentモード
              </button>
              {agentMode && models.length > 0 && (
                <label>
                  分担を決めるモデル
                  <select
                    value={designer}
                    disabled={busy}
                    onChange={(e) => setDesigner(e.target.value)}
                  >
                    {['auto', ...models].map((id) => (
                      <option key={id} value={id}>
                        {modelName(id)}
                      </option>
                    ))}
                  </select>
                </label>
              )}
            </div>
            <small className="hint">
              {agentMode
                ? '設計中は外部に送信しません。'
                : 'ログイン中のCodexに送ります。利用枠を使います。'}
              <span>⌘ + Enter で送る</span>
            </small>
          </form>
          {offline && (
            <div role="alert">
              {offline}
              <button onClick={() => retry((n) => n + 1)}>再接続</button>
            </div>
          )}
          {busy ? (
            <output className="thinking">
              {agentMode
                ? 'このMacで設計書を作っています…'
                : 'Codexが調べています…'}
            </output>
          ) : !agentMode ? null : (
            <ul className={wish.chips}>
              {[
                [
                  '月に300万円を目指して稼ぐ',
                  '月に300万円稼げるようにAgentを設計して。文章と調べ物が得意。',
                ],
                [
                  '体調の記録を1枚にまとめる',
                  '寝る前に痛みと眠気を0から10で記録し、週に1回、医師に見せる1枚のまとめを作る。診断や薬の指示はしない。',
                ],
                [
                  '新しい仕事だけを提案する',
                  '15分ごとに案件IDを照合し、進行中・完了済み・提案済みを除く新しい仕事だけを本人のMacに一覧で届ける。新着がなければ待機する。応募や外部送信はしない。',
                ],
                [
                  '会議メモから担当と期限を整理する',
                  '会議メモを渡すたびに、担当者と期限を表にして本人に返す。記載がない欄は「未定」にする。',
                ],
              ].map(([name, example]) => (
                <li key={name}>
                  <button
                    onClick={() => {
                      edit(example);
                      report('');
                      input.current?.focus();
                    }}
                  >
                    {name}
                  </button>
                </li>
              ))}
            </ul>
          )}
          {error && <p role="alert">{error}</p>}
        </div>
      ) : (
        <article className="studio used">
          <div className="top">
            <EveThread
              stage={stage}
              name={plan.name}
              summary={plan.summary}
              money={!!earn}
            />
            <h1>{allDone ? plan.name + 'ができました' : 'Agent設計書'}</h1>
          </div>
          {earn && (
            <section className="earn">
              {earn.targetYen ? (
                <>
                  <h2>
                    {earn.monthly && '月に'}
                    {(earn.targetYen / 10000).toLocaleString()}
                    万円に要る件数
                  </h2>
                  <ul>
                    {earn.counts.map((c) => (
                      <li key={c.unitYen}>
                        <span>1件 {c.unitYen.toLocaleString()}円</span>
                        <strong>{c.count.toLocaleString()}件</strong>
                      </li>
                    ))}
                  </ul>
                  <small>
                    目標を単価で割った数です。売れる見込みではありません。手数料を引く前です。
                  </small>
                </>
              ) : (
                <p>
                  目標の金額を書き足すと、要る件数を出します。例: 月に300万円
                </p>
              )}
            </section>
          )}
          <p>
            元の依頼と照らし合わせ、違う箇所は直接修正してください。次のLLMには下の6項目と実装の依頼文だけを渡します。
          </p>
          <details open className="original">
            <summary>元の依頼</summary>
            <p>{goal}</p>
          </details>
          <div className="sheet">
            {fields.map((k) => (
              <label key={k}>
                <span>{sections[k][0]}</span>
                <textarea
                  aria-label={sections[k][0]}
                  rows={k === 'name' ? 1 : 2}
                  readOnly={busy}
                  maxLength={sections[k][1]}
                  required
                  value={plan[k]}
                  onChange={(e) => {
                    update({ ...plan, [k]: e.target.value });
                    clear();
                  }}
                />
              </label>
            ))}
          </div>
          <section className="team">
            <h2>担当に分けて動かす</h2>
            {!team ? (
              <>
                <fieldset disabled={busy}>
                  <legend>文章とコードを作る所</legend>
                  {(
                    [
                      ['mac', 'このMac'],
                      ['codex', codex ? 'Codex' : 'Codex（未ログイン）'],
                      ...(ruled ? [['rules', '決まりのファイル'] as const] : []),
                    ] as const
                  ).map(([id, name]) => (
                    <label key={id}>
                      <input
                        type="radio"
                        name="work"
                        checked={work === id}
                        disabled={id === 'codex' && !codex}
                        onChange={() => setWork(id)}
                      />
                      {name}
                    </label>
                  ))}
                </fieldset>
                <div className="direct">
                  {busy && !result ? (
                    stop
                  ) : (
                    <button
                      className="primary"
                      disabled={!valid || busy}
                      onClick={() => void divide()}
                    >
                      分担して作る
                    </button>
                  )}
                  <small>
                    {busy
                      ? '担当に分けています。数分かかる場合があります。'
                      : earn && work === 'mac'
                        ? 'このMacのモデルは、根拠の無い数を書く事があります。稼ぐ仕事には、Codexをすすめます。'
                        : '担当の表が出ます。押しただけでは、まだ動きません。'}
                  </small>
                </div>
              </>
            ) : (
              <>
                <ol className="crew">
                  {team.agents.map((a) => (
                    <li key={a.role} data-status={a.status}>
                      <strong>{a.role}</strong>
                      <output>
                        {team.phase === 'draft'
                          ? a.model
                          : (STATUS[a.status] ?? a.status)}
                      </output>
                      <p>{a.goal}</p>
                      {a.outside && (
                        <small>
                          {a.outside}
                          {a.fallback && '。返事が無い時は ' + a.fallback}
                        </small>
                      )}
                      {a.switched && <small>{a.switched}</small>}
                      {a.reason && <small>{a.reason}</small>}
                      {a.text && (
                        <details>
                          <summary>成果を読む</summary>
                          <pre>{a.text}</pre>
                        </details>
                      )}
                    </li>
                  ))}
                </ol>
                <div className="direct">
                  {team.phase === 'draft' ? (
                    <>
                      <button
                        className="primary"
                        disabled={busy}
                        onClick={() => void begin()}
                      >
                        この分担で進める
                      </button>
                      <button disabled={busy} onClick={() => setTeam(null)}>
                        やめる
                      </button>
                    </>
                  ) : live ? (
                    <button disabled={busy} onClick={() => void halt()}>
                      <Square />
                      止める
                    </button>
                  ) : allDone ? null : (
                    <button disabled={busy} onClick={() => setTeam(null)}>
                      もう一度分ける
                    </button>
                  )}
                  {finishedTeam.length > 0 && (
                    <button
                      className={allDone ? 'primary' : ''}
                      onClick={() =>
                        save(
                          'eve-result.md',
                          '# ' +
                            plan.name +
                            '\n\n' +
                            finishedTeam
                              .map((a) => '## ' + a.role + '\n\n' + a.text)
                              .join('\n\n'),
                        )
                      }
                    >
                      <Download />
                      成果を保存
                    </button>
                  )}
                  <small>
                    {allDone
                      ? '形の検査に通りました。中身は、使う前に読んでください。'
                      : live
                        ? 'このウインドウを開いたままにしてください。記録はこのMacの中に残ります。'
                        : team.phase === 'draft'
                          ? '応募・登録・支払いは行いません。'
                          : team.phase === 'paused'
                            ? '止めました。できた分は保存できます。'
                            : '途中で止まりました。できた分は保存できます。'}
                  </small>
                </div>
              </>
            )}
          </section>
          <section className="transfer">
            <h2>設計書を、ほかのLLMに渡す</h2>
            <p>
              コピーして使いたいLLMに貼り付けるか、設計書を添付してください。
            </p>
            {!valid ? (
              <p role="alert">空欄を埋めてください。</p>
            ) : (
              <details>
                <summary>引き継ぎ文を確認</summary>
                <pre>{brief}</pre>
              </details>
            )}
            <div className="actions">
              <button
                className="primary"
                disabled={!valid}
                onClick={() => void copyDesign()}
              >
                {copied ? <Check /> : <Copy />}
                {copied ? 'コピー済み' : '引き継ぎ文をコピー'}
              </button>
              <button
                disabled={!valid}
                onClick={() => save('eve-agent.md', brief)}
              >
                <Download />
                設計書を保存
              </button>
              <button
                disabled={!valid}
                onClick={() => {
                  if (valid)
                    save(
                      'eve-agent.json',
                      JSON.stringify(exportDesign(plan), null, 2),
                    );
                }}
              >
                <Download />
                Eve用JSON
              </button>
            </div>
            <div className="direct">
              {busy ? (
                stop
              ) : (
                <button
                  onClick={() => void run()}
                  disabled={!valid || !!result || live}
                >
                  <Send />
                  Codexに渡す
                </button>
              )}
              <small>
                {busy
                  ? 'Macでの確認か、Codexの回答を待っています。'
                  : 'Macで送信を許可すると、Codexの利用枠を使って実装案とテスト案を受け取ります。返事が無い時と、Macでの確認に答えが無い時は、このMacのモデルで続けます。'}
              </small>
            </div>
            {error && <p role="alert">{error}</p>}
            {result && (
              <section ref={response}>
                {result.note && <output>{result.note}</output>}
                <h2>{result.engine ?? 'Codex'}の実装案</h2>
                <small>実行や検収はしていません。</small>
                <pre>{result.proposal}</pre>
                <h2>テスト案</h2>
                <pre>{result.tests}</pre>
                <button
                  onClick={() =>
                    save(
                      'eve-proposal.md',
                      result.proposal + '\n\n' + result.tests,
                    )
                  }
                >
                  <Download />
                  回答を保存
                </button>
              </section>
            )}
          </section>
          <footer>
            <button disabled={busy} onClick={() => reset(true)}>
              目的から設計し直す
            </button>
            <small>タブを閉じたり更新したりする前に保存してください。</small>
          </footer>
        </article>
      )}
    </main>
  );
}
createRoot(document.getElementById('root')!).render(<App />);
