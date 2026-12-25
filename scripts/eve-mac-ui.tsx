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
import './eve-mac.css';

type Reply = {
  proposal: string;
  tests: string;
  engine?: string;
  note?: string;
};
async function request<T>(
  path: string,
  data: unknown,
  signal: AbortSignal,
): Promise<T> {
  const res = await fetch(path, {
    method: 'POST',
    headers: { 'content-type': 'application/json', 'X-Eve-Local': '1' },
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
    return () => c.abort();
  }, [check]);
  useEffect(() => {
    if (result) response.current?.scrollIntoView({ block: 'start' });
  }, [result]);
  function clear() {
    copy(false);
    report('');
    receive(null);
  }
  function reset(keepGoal = false) {
    if (
      (plan || goal) &&
      !window.confirm(
        'この画面の' +
          (keepGoal ? '設計書' : '内容') +
          'を消して、' +
          (keepGoal ? '目的の編集に戻りますか？' : '新しく設計しますか？'),
      )
    )
      return;
    update(null);
    if (!keepGoal) edit('');
    clear();
    window.scrollTo(0, 0);
  }
  async function run() {
    if (task.current || (plan ? !valid : !model || !goal.trim())) return;
    const controller = new AbortController();
    task.current = controller;
    report('');
    setBusy(true);
    try {
      if (plan) {
        const reply = await request<Reply>('/codex', plan, controller.signal);
        controller.signal.throwIfAborted();
        receive(reply);
      } else {
        const reply = await request<{ design: Design; model: string }>(
          '/design',
          { goal },
          controller.signal,
        );
        controller.signal.throwIfAborted();
        setModel(reply.model);
        update(reply.design);
        window.scrollTo(0, 0);
      }
    } catch (err) {
      report(
        controller.signal.aborted
          ? plan
            ? '応答の待機を止めました。送信済みの場合があります。'
            : '設計を止めました。入力は残っています。'
          : (err as Error).message,
      );
    } finally {
      task.current = null;
      setBusy(false);
    }
  }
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
          <section className={wish.heroHead}>
            <NoahTiger />
            <h1>何を任せますか？</h1>
            <p>このMacでAgentを設計し、次のLLMに渡せます。</p>
          </section>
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
                aria-label="Agentの目的"
                placeholder="いつ、何をして、どこに届けてほしいですか？"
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
                  aria-label="設計書を作る"
                  title="設計書を作る"
                  disabled={!model || !goal.trim()}
                >
                  <ArrowUp />
                </button>
              )}
            </div>
            <small className="hint">
              Agentモード · 設計中は外部に送信しません。
              <span>⌘ + Enter で設計</span>
            </small>
          </form>
          {offline && (
            <div role="alert">
              {offline}
              <button onClick={() => retry((n) => n + 1)}>再接続</button>
            </div>
          )}
          {busy ? (
            <output className="thinking">このMacで設計書を作っています…</output>
          ) : (
            <ul className={wish.chips}>
              {[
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
          <h1>Agent設計書</h1>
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
          <section className="transfer">
            <h2>次のLLMに渡す</h2>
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
                  disabled={!valid || !!result}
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
