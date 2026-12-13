'use client';

import { useEffect, useMemo, useRef, useState } from 'react';
import { connectDevice, deviceToken } from '@/lib/device';
import { connectMcp, executeApprovedMcpTool, listMcpConnections, prepareMcpTool } from '@/lib/mcp-hub';
import {
  APP_NAME,
  BULK_MOVE_THRESHOLD,
  CANDIDATE_DIR,
  CATEGORIES,
  CATEGORY_LABELS,
  LOCAL_SERVER_ID,
  QUESTIONS,
  TOOL_NAMES,
  bulkConfirmation,
} from '@/toolkits/noah-letting-go/record.mjs';
import styles from './noah-project-detail.module.css';
import plain from './noah-detail-plain.module.css';
import overview from './noah-detail-overview.module.css';
import shared from './noah-print-queue-recovery.module.css';
import own from './noah-letting-go.module.css';

type Place = { label: string; kind: 'home' | 'cloud' | 'external'; folder: string };
type Card = { name: string; doingNow: string[]; livePlans: string[]; people: string[]; finished: string[]; letGoExamples: string[]; keepExamples: string[]; updatedAt: string | null };
type Item = {
  id: string;
  rel: string;
  rootName: string;
  name: string;
  size: number;
  modifiedAt: string;
  lastOpenedAt: string | null;
  category: string;
  basis: string;
  reason: string;
  question: string;
  cloudOnly: boolean;
  readable: boolean;
};
type Report = {
  reportId: string;
  createdAt: string;
  model: { spec: string; local: boolean } | null;
  truncated: boolean;
  summary: { category: string; label: string; count: number }[];
  shown: number;
  total: number;
  items: Item[];
};
type Batch = { root: string; batch: string; movedAt: string; count: number; askToEmpty: boolean };
type ToolResult = {
  status: string;
  writes: string;
  message?: string;
  places?: Place[];
  profile?: Card;
  jobId?: string;
  done?: number;
  total?: number;
  report?: Report;
  moved?: { id: string }[];
  skipped?: { id: string; reason: string }[];
  batches?: Batch[];
  restored?: { id: string }[];
};
type Pending = { tool: string; args: Record<string, unknown>; token: string; lines: string[]; after: 'move' | 'restore' };

const CARD_FIELDS: { key: keyof Omit<Card, 'name' | 'updatedAt'>; label: string; hint: string }[] = [
  { key: 'doingNow', label: '今している事', hint: '例: iOS アプリ開発 / avokado の事業' },
  { key: 'livePlans', label: 'まだ生きている計画', hint: '例: 東大文学部の学士入学 / 大学院の出願' },
  { key: 'finished', label: 'もう終わった事', hint: '例: 大学 1 年のサークル選び / 修士（2026 年 3 月修了）' },
  { key: 'people', label: '大事な人', hint: 'その人が写っている・その人からの物は、残す寄りにします' },
  { key: 'letGoExamples', label: '手放してよい物の例', hint: '例: 入らなかったサークルのパンフレット' },
  { key: 'keepExamples', label: '絶対に残す物の例', hint: '例: 研究のデータ / 家族の写真' },
];
const MODELS = [
  { value: 'ollama:qwen2.5:7b-instruct', label: 'この PC の中のモデル（Ollama・qwen2.5 7B）', note: '中身は PC の外へ出ません。' },
  { value: 'none', label: 'モデルを使わない', note: '同じ物の写しとインストーラーだけを見分けます。' },
  { value: 'anthropic:claude-haiku-5-5', label: 'クラウドのモデル（Claude Haiku）', note: '抜き出した文（最大 3,000 字）を Anthropic へ送ります。PC に ANTHROPIC_API_KEY が要ります。' },
];
const ORDER = [CATEGORIES.letGo, CATEGORIES.unsure, CATEGORIES.keep, CATEGORIES.protect, CATEGORIES.unjudged];
const SKIP_TEXT: Record<string, string> = {
  'changed-since-report': '見た後に変わった',
  'other-disk': '別のディスクには移さない',
  missing: '見つからない',
  'not-in-report': '判定に無い',
  'original-place-taken': '元の場所に別の物がある',
  'not-in-candidates': '候補フォルダに無い',
};

function readResult(value: unknown): ToolResult {
  const structured = (value as { structuredContent?: unknown } | null)?.structuredContent;
  if (!structured || typeof structured !== 'object' || Array.isArray(structured) || typeof (structured as ToolResult).status !== 'string')
    throw new Error(`${APP_NAME}から、読める答えが返りませんでした。`);
  return structured as ToolResult;
}

function messageOf(error: unknown) {
  return error instanceof Error ? error.message : '操作を完了できませんでした。';
}

function focusOnMount(node: HTMLElement | null) {
  node?.focus();
}

function lines(text: string) {
  return text
    .split('\n')
    .map((line) => line.trim())
    .filter(Boolean);
}

function day(value: string | null) {
  return value ? value.slice(0, 10) : '—';
}

/**
 * The Noah side of the letting-go agent. Reading (places, the card, a look)
 * runs on one click and changes no file. Moving to the candidate folder and
 * moving back show exactly what will happen and run once after "承認して実行".
 */
export default function NoahLettingGo() {
  const [connected, setConnected] = useState(false);
  const [version, setVersion] = useState('');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const [notice, setNotice] = useState('');
  const [places, setPlaces] = useState<Place[]>([]);
  const [folders, setFolders] = useState<string[]>([]);
  const [extraFolder, setExtraFolder] = useState('');
  const [card, setCard] = useState<Record<string, string>>({});
  const [cardName, setCardName] = useState('');
  const [model, setModel] = useState(MODELS[0].value);
  const [cloudConsent, setCloudConsent] = useState(false);
  const [progress, setProgress] = useState<{ done: number; total: number } | null>(null);
  const [report, setReport] = useState<Report | null>(null);
  const [chosen, setChosen] = useState<string[]>([]);
  const [bulkUnderstood, setBulkUnderstood] = useState(false);
  const [pending, setPending] = useState<Pending | null>(null);
  const [batches, setBatches] = useState<Batch[]>([]);
  const polling = useRef(false);

  useEffect(() => () => {
    polling.current = false;
  }, []);

  const grouped = useMemo(() => {
    const groups = new Map<string, Item[]>();
    for (const item of report?.items ?? []) groups.set(item.category, [...(groups.get(item.category) ?? []), item]);
    return ORDER.map((category) => ({ category, items: groups.get(category) ?? [] })).filter((group) => group.items.length);
  }, [report]);
  const allFolders = useMemo(() => [...new Set([...folders, ...lines(extraFolder)])], [folders, extraFolder]);
  const cardFilled = CARD_FIELDS.some((field) => ['doingNow', 'livePlans', 'finished'].includes(field.key) && lines(card[field.key] ?? '').length);

  async function call(tool: string, args: Record<string, unknown>) {
    const approval = await prepareMcpTool(LOCAL_SERVER_ID, tool, args);
    return readResult(await executeApprovedMcpTool(LOCAL_SERVER_ID, tool, args, approval.approvalToken));
  }

  async function guarded(action: () => Promise<void>) {
    setBusy(true);
    setError('');
    setNotice('');
    try {
      await action();
    } catch (reason) {
      setError(messageOf(reason));
    } finally {
      setBusy(false);
    }
  }

  async function servers() {
    try {
      return await listMcpConnections();
    } catch (reason) {
      if ((reason as { code?: string }).code !== 'Unauthorized') throw reason;
      await connectDevice();
      return listMcpConnections();
    }
  }

  const connect = () =>
    guarded(async () => {
      if (!deviceToken()) await connectDevice();
      const server = (await servers()).find((item) => item.id === LOCAL_SERVER_ID);
      if (!server) throw new Error(`「${APP_NAME}」が見つかりません。下の手順 2 で起動してから、もう一度押してください。`);
      const passport = server.state === 'connected' && server.passport ? server.passport : await connectMcp(LOCAL_SERVER_ID);
      setVersion(passport.server.version);
      setConnected(true);
      const [found, profile] = [await call(TOOL_NAMES.places, {}), await call(TOOL_NAMES.profile, {})];
      setPlaces(found.places ?? []);
      setFolders((found.places ?? []).filter((place) => place.kind === 'home' && /Documents|Downloads|Desktop/.test(place.folder)).map((place) => place.folder));
      if (profile.profile) {
        setCardName(profile.profile.name);
        setCard(Object.fromEntries(CARD_FIELDS.map((field) => [field.key, (profile.profile?.[field.key] ?? []).join('\n')])));
      }
    });

  const saveCard = () =>
    guarded(async () => {
      const value = Object.fromEntries(CARD_FIELDS.map((field) => [field.key, lines(card[field.key] ?? '')]));
      const saved = await call(TOOL_NAMES.profile, { card: { name: cardName, ...value } });
      setNotice(saved.message ?? '保存しました。');
    });

  async function poll(jobId: string) {
    polling.current = true;
    while (polling.current) {
      const status = await call(TOOL_NAMES.scanStatus, { jobId });
      if (status.status === 'running') {
        setProgress({ done: status.done ?? 0, total: status.total ?? 0 });
        await new Promise((done) => setTimeout(done, 2_000));
        continue;
      }
      polling.current = false;
      setProgress(null);
      if (status.status !== 'judged' || !status.report) throw new Error(status.message ?? '見分けられませんでした。');
      setReport(status.report);
      setChosen(status.report.items.filter((item) => item.category === CATEGORIES.letGo).map((item) => item.id));
      setBulkUnderstood(false);
      setNotice(status.message ?? '');
    }
  }

  const look = () =>
    guarded(async () => {
      if (!allFolders.length) throw new Error('見る場所を 1 つ以上選んでください。');
      if (!cardFilled) throw new Error('先に「今のわたし」を 1 行以上書いて、保存してください。今の人生が分からないと、いらない物も決められません。');
      if (model.startsWith('anthropic:') && !cloudConsent) throw new Error('クラウドのモデルへ送ってよいかを確かめてください。');
      setReport(null);
      setPending(null);
      const started = await call(TOOL_NAMES.scan, { folders: allFolders, model, allowCloud: model.startsWith('anthropic:') && cloudConsent });
      if (started.status !== 'started' || !started.jobId) throw new Error(started.message ?? '見分けを始められませんでした。');
      setProgress({ done: 0, total: 0 });
      await poll(started.jobId);
      const listed = await call(TOOL_NAMES.moves, { folders: allFolders });
      setBatches(listed.batches ?? []);
    });

  const prepareMove = () =>
    guarded(async () => {
      if (!report || !chosen.length) throw new Error('移す物を選んでください。');
      const bulk = chosen.length > BULK_MOVE_THRESHOLD;
      if (bulk && !bulkUnderstood) throw new Error(`${chosen.length} 件をまとめて移す事を確かめてください。`);
      const args = { reportId: report.reportId, itemIds: chosen, ...(bulk ? { confirmation: bulkConfirmation(chosen.length) } : {}) };
      const approval = await prepareMcpTool(LOCAL_SERVER_ID, TOOL_NAMES.move, args);
      setPending({
        tool: TOOL_NAMES.move,
        args,
        token: approval.approvalToken,
        after: 'move',
        lines: [
          `選んだ ${chosen.length} 件を、見たフォルダの中の「${CANDIDATE_DIR}」へ移します。`,
          '消しません。上書きしません。別のディスクへは移しません。',
          '見た後に変わったファイルは移しません。移した物は、いつでも元に戻せます。',
        ],
      });
    });

  const prepareRestore = (batch: Batch) =>
    guarded(async () => {
      const args = { folder: batch.root, batch: batch.batch };
      const approval = await prepareMcpTool(LOCAL_SERVER_ID, TOOL_NAMES.restore, args);
      setPending({
        tool: TOOL_NAMES.restore,
        args,
        token: approval.approvalToken,
        after: 'restore',
        lines: [`${day(batch.movedAt)} に移した ${batch.count} 件を、元の場所へ戻します。`, '元の場所に別の物がある時は、戻さずに知らせます。'],
      });
    });

  const approve = () =>
    guarded(async () => {
      const current = pending;
      if (!current) return;
      setPending(null);
      const result = readResult(await executeApprovedMcpTool(LOCAL_SERVER_ID, current.tool, current.args, current.token));
      const skipped = (result.skipped ?? []).filter((item) => !item.reason.startsWith('category-'));
      setNotice([result.message ?? result.status, ...skipped.slice(0, 5).map((item) => `移していない: ${SKIP_TEXT[item.reason] ?? item.reason}`)].join(' '));
      if (current.after === 'move' && report) {
        const moved = new Set((result.moved ?? []).map((item) => item.id));
        setReport({ ...report, items: report.items.filter((item) => !moved.has(item.id)) });
        setChosen((ids) => ids.filter((id) => !moved.has(id)));
      }
      const listed = await call(TOOL_NAMES.moves, { folders: allFolders });
      setBatches(listed.batches ?? []);
    });

  return (
    <section className={styles.connection} aria-label={APP_NAME} aria-busy={busy}>
      {!connected && (
        <>
          <h2>PC につなぐ</h2>
          <p>この Agent は、ファイルのある PC の中で、ファイルを読んで見分けます。ファイルのある PC のブラウザで、この画面を開いてください（スマホからは PC のファイルに届きません）。</p>
          <ol className={plain.steps}>
            <li>
              <strong>判定のモデルを入れる（一度だけ）</strong>
              <span>
                Ollama を入れて、ターミナルで <code className={shared.code}>ollama pull qwen2.5:7b-instruct</code>。入れない時は、同じ物の写しとインストーラーだけを見分けます。
              </span>
            </li>
            <li>
              <strong>「Sky MCP 接続」と「手放す物を見分ける」を起動する</strong>
              <span>
                下の配布パックを開き、Mac は「Sky MCP接続.command」と「Noah 手放す物を見分ける.command」、Linux は <code className={shared.code}>node noah-letting-go/app.mjs</code> を動かします。
              </span>
            </li>
            <li>
              <strong>下の「このPCを接続」を押す</strong>
              <span>Noah へのサインインが要ります。ブラウザがこの PC への接続を尋ねたら許可します。</span>
            </li>
          </ol>
          <div className={shared.actions}>
            <a className={`${overview.starterAction} ${shared.download}`} href="/toolkits/sky-mcp-connector.zip" download>
              配布パックを保存する（sky-mcp-connector.zip）
            </a>
            <button type="button" className={styles.primary} disabled={busy} onClick={() => void connect()}>
              {busy ? '接続しています…' : 'このPCを接続'}
            </button>
          </div>
        </>
      )}

      {connected && (
        <>
          <p className={styles.muted}>
            接続中: {APP_NAME} {version}
          </p>

          <section className={plain.section} aria-label="今のわたし">
            <h2>1. 今のわたし</h2>
            <p>「今の人生にいらない」を決めるには、今の人生を知る必要があります。この PC の中にだけ保存します。</p>
            <label className={own.field}>
              <span>呼び名</span>
              <input value={cardName} onChange={(event) => setCardName(event.target.value)} maxLength={40} />
            </label>
            {CARD_FIELDS.map((field) => (
              <label key={field.key} className={own.field}>
                <span>{field.label}（1 行に 1 つ）</span>
                <textarea rows={2} value={card[field.key] ?? ''} placeholder={field.hint} onChange={(event) => setCard((current) => ({ ...current, [field.key]: event.target.value }))} />
              </label>
            ))}
            <div className={shared.actions}>
              <button type="button" className={`${overview.starterAction} ${shared.secondary}`} disabled={busy} onClick={() => void saveCard()}>
                「今のわたし」を保存する
              </button>
            </div>
          </section>

          <section className={plain.section} aria-label="見る場所">
            <h2>2. 見る場所</h2>
            {places.length ? (
              <fieldset className={shared.choices}>
                <legend>この PC にある場所</legend>
                {places.map((place) => (
                  <label key={place.folder} className={shared.choice}>
                    <input
                      type="checkbox"
                      checked={folders.includes(place.folder)}
                      onChange={(event) => setFolders((current) => (event.target.checked ? [...current, place.folder] : current.filter((folder) => folder !== place.folder)))}
                    />
                    <span>
                      {place.label}
                      <span className={own.path}>{place.folder}</span>
                    </span>
                  </label>
                ))}
              </fieldset>
            ) : (
              <p>よく使う場所が見つかりませんでした。下に書いてください。</p>
            )}
            <label className={own.field}>
              <span>ほかのフォルダ（1 行に 1 つ。~/ から、または /Volumes/ から）</span>
              <textarea rows={2} value={extraFolder} placeholder="~/Documents/大学" onChange={(event) => setExtraFolder(event.target.value)} />
            </label>
            <fieldset className={shared.choices}>
              <legend>判定のモデル</legend>
              {MODELS.map((option) => (
                <label key={option.value} className={shared.choice}>
                  <input type="radio" name="noah-letting-go-model" checked={model === option.value} onChange={() => setModel(option.value)} />
                  <span>
                    {option.label}
                    <span className={own.path}>{option.note}</span>
                  </span>
                </label>
              ))}
              {model.startsWith('anthropic:') && (
                <label className={shared.choice}>
                  <input type="checkbox" checked={cloudConsent} onChange={(event) => setCloudConsent(event.target.checked)} />
                  ファイルから抜き出した文とフォルダの中の場所を、クラウドのモデルへ送ってよい
                </label>
              )}
            </fieldset>
            <div className={shared.actions}>
              <button type="button" className={styles.primary} disabled={busy || !allFolders.length} onClick={() => void look()}>
                {progress ? `見分けています… ${progress.done} / ${progress.total || '?'} 件` : '見分ける（ファイルは動かしません）'}
              </button>
            </div>
          </section>
        </>
      )}

      {report && (
        <section className={plain.section} aria-label="見分けた結果" aria-live="polite">
          <h2>3. 見分けた結果</h2>
          <ul className={own.summary}>
            {report.summary.map((row) => (
              <li key={row.category} data-category={row.category}>
                <strong>{row.count}</strong> {row.label}
              </li>
            ))}
          </ul>
          {report.truncated && <p className={styles.muted}>件数の上限で、途中までを見ました。フォルダを分けて、もう一度見てください。</p>}
          {report.shown < report.total && <p className={styles.muted}>{report.total} 件のうち、手放すと迷うを先に {report.shown} 件まで表示しています。</p>}
          {grouped.map((group) => (
            <details key={group.category} className={shared.disclosure} open={group.category === CATEGORIES.letGo || group.category === CATEGORIES.unsure}>
              <summary>
                {CATEGORY_LABELS[group.category as keyof typeof CATEGORY_LABELS]}（{group.items.length} 件）
              </summary>
              <ul className={own.items}>
                {group.items.map((item) => (
                  <li key={item.id}>
                    {group.category === CATEGORIES.letGo ? (
                      <label className={shared.choice}>
                        <input
                          type="checkbox"
                          checked={chosen.includes(item.id)}
                          onChange={(event) => setChosen((ids) => (event.target.checked ? [...ids, item.id] : ids.filter((id) => id !== item.id)))}
                        />
                        <span className={own.name}>{item.name}</span>
                      </label>
                    ) : (
                      <span className={own.name}>{item.name}</span>
                    )}
                    <span className={own.path}>
                      {item.rootName}/{item.rel} · 変えた日 {day(item.modifiedAt)}
                      {item.lastOpenedAt ? ` · 最後に開いた日 ${day(item.lastOpenedAt)}` : ''}
                      {item.cloudOnly ? ' · 雲の上だけ（開いていません）' : ''}
                    </span>
                    <span>{item.reason}</span>
                    {item.question && <span className={own.question}>問い: {item.question}</span>}
                  </li>
                ))}
              </ul>
            </details>
          ))}
          {grouped.some((group) => group.category === CATEGORIES.letGo) && (
            <div className={shared.actions}>
              {chosen.length > BULK_MOVE_THRESHOLD && (
                <label className={shared.choice}>
                  <input type="checkbox" checked={bulkUnderstood} onChange={(event) => setBulkUnderstood(event.target.checked)} />
                  {chosen.length} 件をまとめて移す事を確かめました
                </label>
              )}
              <button type="button" className={styles.primary} disabled={busy || Boolean(pending) || !chosen.length} onClick={() => void prepareMove()}>
                選んだ {chosen.length} 件を移す内容を確かめる
              </button>
            </div>
          )}
          <details className={shared.disclosure}>
            <summary>どう見分けたか（8 つの問い）</summary>
            <ol className={shared.numbered}>
              {Object.entries(QUESTIONS).map(([key, text]) => (
                <li key={key}>{text}</li>
              ))}
            </ol>
            <p className={styles.muted}>
              法律・身分・健康・他の人の物は、モデルが何と言っても「守る」にします。中身を読めていない物は、名前だけで「手放す」にしません。7 つ目の問いは、Agent は答えず、迷った物であなたに聞きます。判定のモデル: {report.model?.spec ?? 'なし'}。
            </p>
          </details>
        </section>
      )}

      {pending && (
        <fieldset ref={focusOnMount} tabIndex={-1} className={`${overview.confirmation} ${shared.confirm}`}>
          <legend>この操作を 1 回だけ実行します</legend>
          {pending.lines.map((line) => (
            <p key={line}>{line}</p>
          ))}
          <p>承認の有効期限は 5 分です。</p>
          <div className={overview.confirmationActions}>
            <button type="button" onClick={() => setPending(null)} disabled={busy}>
              やめる
            </button>
            <button type="button" className={styles.primary} onClick={() => void approve()} disabled={busy}>
              承認して実行
            </button>
          </div>
        </fieldset>
      )}

      {notice && <output className={styles.actionNote}>{notice}</output>}

      {error && (
        <div className={styles.error} role="alert">
          <p>{error}</p>
        </div>
      )}

      {batches.length > 0 && (
        <section className={plain.section} aria-label="移した物">
          <h2>移した物</h2>
          <ul className={own.items}>
            {batches.map((batch) => (
              <li key={`${batch.root}-${batch.batch}`}>
                <span className={own.name}>
                  {day(batch.movedAt)} に {batch.count} 件
                </span>
                <span className={own.path}>
                  {batch.root}/{CANDIDATE_DIR}/{batch.batch}
                </span>
                {batch.askToEmpty && <span className={own.question}>移してから 30 日たちました。困らなければ、このフォルダを Finder でゴミ箱へ入れてください。消すのはあなたです。</span>}
                <div className={shared.actions}>
                  <button type="button" className={`${overview.starterAction} ${shared.secondary}`} disabled={busy || Boolean(pending)} onClick={() => void prepareRestore(batch)}>
                    元に戻す内容を確かめる
                  </button>
                </div>
              </li>
            ))}
          </ul>
        </section>
      )}
    </section>
  );
}
