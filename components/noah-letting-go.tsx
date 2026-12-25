'use client';

import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { connectDevice, deviceToken } from '@/lib/device';
import { connectMcp, executeApprovedMcpTool, listMcpConnections, prepareMcpTool } from '@/lib/mcp-hub';
import { APP_NAME, BULK_MOVE_THRESHOLD, CANDIDATE_DIR, CATEGORIES, LOCAL_SERVER_ID, TOOL_NAMES, bulkConfirmation, farewellLines } from '@/toolkits/noah-letting-go/record.mjs';
import { CARD_FIELDS, CARD_STALE_DAYS, LettingGoCard } from './noah-letting-go-card';
import { LettingGoConnect, LettingGoConnected } from './noah-letting-go-connect';
import { LettingGoPlaces, type ModelProblem, type Progress } from './noah-letting-go-places';
import { LettingGoResults, type Decision } from './noah-letting-go-results';
import { LettingGoThings } from './noah-letting-go-things';
import type { Batch, Bundle, Counts, DoctorModel, DoctorRow, DriveNotice, Item, Place, SmallModel } from './noah-letting-go-types';
import { createCallQueue, day, daysSince, driveText, lines, messageOf, readResult } from './noah-letting-go-types';
import styles from './noah-project-detail.module.css';
import plain from './noah-detail-plain.module.css';
import overview from './noah-detail-overview.module.css';
import shared from './noah-print-queue-recovery.module.css';
import own from './noah-letting-go.module.css';

type Pending = { tool: string; args: Record<string, unknown>; token: string; lines: string[]; after: 'move' | 'restore' };
type Head = { bundles: Bundle[]; bundleCount: number; cloudOnlyCount: number; cloudOnlyBytes: number; model: string | null };
const EMPTY_HEAD: Head = { bundles: [], bundleCount: 0, cloudOnlyCount: 0, cloudOnlyBytes: 0, model: null };
const SKIP_TEXT: Record<string, string> = {
  'changed-since-report': '見た後に変わった',
  'other-disk': '別のディスクには移さない',
  missing: '見つからない',
  'not-in-report': '判定に無い',
  'outside-root': '見たフォルダの外にある',
  'original-place-taken': '元の場所に別の物がある',
  'not-in-candidates': '候補フォルダに無い',
  'place-gone': '置き場所のディスクが外れた',
  'move-failed': '動かせなかった',
  'drive-shared': 'ほかの人の物か、ほかの人と共有している物なので動かさない',
  'drive-not-confirmed': 'Google ドライブの物は、持ち主と共有を確かめられないので、今は移さない',
  'drive-write-needed': '移すための書く許可がまだ無い',
  'drive-no-folder': `Google ドライブに「${CANDIDATE_DIR}」のフォルダが無い`,
  'drive-folder-shared': '候補フォルダがほかの人と共有されている',
  'drive-refused': 'Google が断った',
  'drive-no-answer': 'Google の返事が無く、移ったか確かめられない',
  'original-folder-gone': '元のフォルダが無いか、ごみ箱にある',
  'person-kept': '「残す」を押した物か、それと同じ物なので動かさない',
  'category-keep': '「残す」になっている',
  'category-unsure': '「迷った」になっている',
  'category-protect': '守る物なので動かさない',
  'category-unjudged': '中を読めなかったので動かさない',
};

function focusOnMount(node: HTMLElement | null) {
  node?.focus();
}

/** What the person must know about the AI before a look: it is not running, or no 7B model runs here (R-noah-letting-go-03). */
function problemOf(model: DoctorModel | null): ModelProblem | null {
  if (!model?.message || (model.status !== 'not-running' && model.status !== 'insufficient')) return null;
  return { status: model.status, recommend: null, sizeGB: null, message: `${model.message}。${model.hint ?? ''}` };
}

/** Replaces items by id (an item the second look changed comes again) and keeps the order they came in. */
function merge(current: Item[], incoming: Item[]) {
  if (!incoming.length) return current;
  const next = [...current];
  const index = new Map(next.map((item, position) => [item.id, position]));
  for (const item of incoming) {
    const at = index.get(item.id);
    if (at === undefined) {
      index.set(item.id, next.length);
      next.push(item);
    } else next[at] = item;
  }
  return next;
}

/**
 * The Noah side of the letting-go agent (codex/tasks/277 G). Reading (the
 * places, the card, a look, a small picture) runs on one click and changes no
 * file. Moving and moving back show exactly what will happen, with the words
 * of farewell, and run once after "承認して実行". The file's content never
 * leaves the PC: the judging model runs there.
 */
export default function NoahLettingGo() {
  const [connected, setConnected] = useState(false);
  const [version, setVersion] = useState('');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const [notice, setNotice] = useState('');
  const [doctor, setDoctor] = useState<{ rows: DoctorRow[]; model: DoctorModel | null } | null>(null);
  const [places, setPlaces] = useState<Place[]>([]);
  const [folders, setFolders] = useState<string[]>([]);
  const [extraFolder, setExtraFolder] = useState('');
  const [card, setCard] = useState<Record<string, string>>({});
  const [cardName, setCardName] = useState('');
  const [cardUpdatedAt, setCardUpdatedAt] = useState<string | null>(null);
  const [model, setModel] = useState('auto');
  const [problem, setProblem] = useState<ModelProblem | null>(null);
  const [smaller, setSmaller] = useState<SmallModel[]>([]);
  const [drive, setDrive] = useState<DriveNotice | null>(null);
  const [jobId, setJobId] = useState<string | null>(null);
  const [stopping, setStopping] = useState(false);
  const [progress, setProgress] = useState<Progress | null>(null);
  const [items, setItems] = useState<Item[]>([]);
  const [head, setHead] = useState<Head>(EMPTY_HEAD);
  const [reportId, setReportId] = useState<string | null>(null);
  const [unchosen, setUnchosen] = useState<string[]>([]);
  const [bulkUnderstood, setBulkUnderstood] = useState(false);
  const [pending, setPending] = useState<Pending | null>(null);
  const [batches, setBatches] = useState<Batch[]>([]);
  const [thingsOpen, setThingsOpen] = useState(false);
  const polling = useRef(false);
  // Folders this Mac already accepted; the list of moved files looks there too (also for a batch another Mac moved).
  const listed = useRef<string[]>([]);
  const queue = useRef(createCallQueue()).current;

  useEffect(() => () => {
    polling.current = false;
  }, []);

  const allFolders = useMemo(() => [...new Set([...folders, ...lines(extraFolder)])], [folders, extraFolder]);
  const cardFilled = CARD_FIELDS.some((field) => ['doingNow', 'livePlans', 'finished'].includes(field.key) && lines(card[field.key] ?? '').length);
  const counts = useMemo<Counts | null>(() => {
    if (!items.length && !jobId) return null;
    const out: Counts = { 'let-go': 0, unsure: 0, keep: 0, protect: 0, unjudged: 0 };
    for (const item of items) out[item.category as keyof Counts] += 1;
    return out;
  }, [items, jobId]);
  const age = daysSince(cardUpdatedAt);

  const call = useCallback(
    (tool: string, args: Record<string, unknown>, background = false) =>
      queue(async () => {
        const approval = await prepareMcpTool(LOCAL_SERVER_ID, tool, args);
        return readResult(await executeApprovedMcpTool(LOCAL_SERVER_ID, tool, args, approval.approvalToken));
      }, { background }),
    [queue],
  );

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

  /** The moved files of every folder in the record on this Mac, not only the ones chosen now. */
  async function loadMoves() {
    const result = await call(TOOL_NAMES.moves, listed.current.length ? { folders: listed.current } : {});
    if (!result.batches) throw new Error(result.message ?? '移した物の一覧を読めませんでした。');
    setBatches(result.batches);
  }

  const connect = () =>
    guarded(async () => {
      if (!deviceToken()) await connectDevice();
      const server = (await queue(servers)).find((item) => item.id === LOCAL_SERVER_ID);
      if (!server) throw new Error(`「${APP_NAME}」が見つかりません。手順 1 で「Noah 手放す物を見分ける.command」を開いてから、もう一度押してください。`);
      const passport = server.state === 'connected' && server.passport ? server.passport : await queue(() => connectMcp(LOCAL_SERVER_ID));
      setVersion(passport.server.version);
      setConnected(true);
      const [found, profile] = [await call(TOOL_NAMES.places, {}), await call(TOOL_NAMES.profile, {})];
      setPlaces(found.places ?? []);
      setDrive(found.drive ?? null);
      setThingsOpen(found.features?.things === true);
      const usual = (found.places ?? []).filter((place) => place.kind === 'home' && /Documents|Downloads|Desktop/.test(place.folder)).map((place) => place.folder);
      setFolders(usual);
      listed.current = usual;
      if (profile.profile) {
        setCardName(profile.profile.name);
        setCardUpdatedAt(profile.profile.updatedAt);
        setCard(Object.fromEntries(CARD_FIELDS.map((field) => [field.key, (profile.profile?.[field.key] ?? []).join('\n')])));
      }
      // Moving back needs no model, so the list is here before any look (R-noah-letting-go-05).
      await loadMoves().catch((reason: unknown) => setError(messageOf(reason)));
      // What this PC can do; it asks the model one short question, so it runs beside the rest.
      void call(TOOL_NAMES.doctor, {}).then(
        (result) => {
          const found = (result.model as DoctorModel | undefined) ?? null;
          setDoctor({ rows: result.rows ?? [], model: found });
          setSmaller(found?.smaller ?? []);
          setProblem(problemOf(found));
        },
        () => setDoctor({ rows: [], model: null }),
      );
    });

  const saveCard = () =>
    guarded(async () => {
      const value = Object.fromEntries(CARD_FIELDS.map((field) => [field.key, lines(card[field.key] ?? '')]));
      const saved = await call(TOOL_NAMES.profile, { card: { name: cardName, ...value } });
      setCardUpdatedAt(saved.profile?.updatedAt ?? null);
      setNotice(saved.message ?? '保存しました。');
    });

  async function poll(id: string) {
    polling.current = true;
    let since = 0;
    while (polling.current) {
      const status = await call(TOOL_NAMES.scanStatus, { jobId: id, since });
      if (status.status === 'unknown-job') throw new Error(status.message ?? '見分けが見つかりません。');
      const incoming = status.items ?? [];
      setItems((current) => merge(current, incoming));
      since = status.next ?? since;
      setHead((current) => ({ ...current, bundles: status.bundles ?? [], bundleCount: status.bundleCount ?? 0, cloudOnlyCount: status.cloudOnlyCount ?? 0, cloudOnlyBytes: status.cloudOnlyBytes ?? 0 }));
      setProgress({ done: status.done ?? 0, total: status.total ?? 0, perHour: status.perHour ?? null });
      if (status.status === 'running' || status.more) {
        if (!status.more) await new Promise((done) => setTimeout(done, 1_500));
        continue;
      }
      polling.current = false;
      setProgress(null);
      setJobId(null);
      setStopping(false);
      if (status.status === 'failed') throw new Error(status.message ?? '見分けられませんでした。');
      setReportId(status.reportId ?? null);
      setBulkUnderstood(false);
      setNotice(status.message ?? '');
    }
  }

  const look = (downloadCloud = false) =>
    guarded(async () => {
      if (!allFolders.length) throw new Error('見る場所を 1 つ以上選んでください。');
      if (!cardFilled) throw new Error('先に「今のわたし」を 1 行以上書いて、保存してください。今の人生が分からないと、いらない物も決められません。');
      setItems([]);
      setReportId(null);
      setUnchosen([]);
      setPending(null);
      setProblem(null);
      setHead(EMPTY_HEAD);
      const started = await call(TOOL_NAMES.scan, { folders: allFolders, model, ...(downloadCloud ? { downloadCloud: true } : {}) });
      if (started.status === 'model-missing' || started.status === 'ollama-not-running' || started.status === 'model-not-local' || started.status === 'model-insufficient') {
        if (started.smaller) setSmaller(started.smaller);
        setProblem({ status: started.status, recommend: started.recommend ?? null, sizeGB: started.sizeGB ?? null, message: started.message ?? '' });
        // A model on Ollama's cloud is never used; the choice goes back to the one that fits this PC (277 J-1).
        if (started.status === 'model-not-local') setModel('auto');
        return;
      }
      if (started.status !== 'started' || !started.jobId) throw new Error(started.message ?? '見分けを始められませんでした。');
      listed.current = allFolders;
      // The doctor's answer may have come after the press; the AI runs now.
      setProblem(null);
      if (started.drive) setDrive(started.drive);
      setJobId(started.jobId);
      setHead({ ...EMPTY_HEAD, model: typeof started.model === 'string' ? started.model : null });
      setProgress({ done: 0, total: 0, perHour: null });
      await poll(started.jobId);
      await loadMoves();
    });

  // Stopping runs beside the look (which keeps reading until the report is saved).
  async function stop() {
    if (!jobId) return;
    setStopping(true);
    try {
      const result = await call(TOOL_NAMES.scanCancel, { jobId });
      setNotice(result.message ?? '');
    } catch (reason) {
      setError(messageOf(reason));
      setStopping(false);
    }
  }

  const decide = (id: string, decision: Decision, note?: string) =>
    guarded(async () => {
      if (!reportId) return;
      const result = await call(TOOL_NAMES.decide, { reportId, itemId: id, decision, ...(note?.trim() ? { note: note.trim() } : {}) });
      if (result.status !== 'decided' || !result.item || !result.reportId) {
        setNotice(result.message ?? '変えていません。');
        return;
      }
      const decided = result.item;
      setReportId(result.reportId);
      setItems((current) => merge(current, [decided]));
      if (decided.category === CATEGORIES.letGo) setUnchosen((ids) => ids.filter((value) => value !== id));
      setNotice(result.message ?? '');
    });

  const reveal = (id: string) =>
    guarded(async () => {
      if (!reportId) return;
      setNotice((await call(TOOL_NAMES.reveal, { reportId, itemId: id })).message ?? '');
    });

  const preview = useCallback(
    async (id: string) => {
      if (!reportId) return null;
      const result = await call(TOOL_NAMES.preview, { reportId, itemId: id }, true);
      return result.status === 'ok' && result.dataBase64 ? `data:${result.mime ?? 'image/jpeg'};base64,${result.dataBase64}` : null;
    },
    [call, reportId],
  );

  // What Google could not confirm is only listed; without the permission to read, that is all of Google Drive. The rest can be
  // chosen, and the Mac answers with the permission to write that a move there needs (R-noah-letting-go-10, W-noah-letting-go-5).
  const chosenItems = items.filter((item) => item.category === CATEGORIES.letGo && !item.fixed && !unchosen.includes(item.id));

  const prepareMove = () =>
    guarded(async () => {
      if (!reportId || !chosenItems.length) throw new Error('移す物を選んでください。');
      const bulk = chosenItems.length > BULK_MOVE_THRESHOLD;
      if (bulk && !bulkUnderstood) throw new Error(`${chosenItems.length} 件をまとめて移す事を確かめてください。`);
      const args = { reportId, itemIds: chosenItems.map((item) => item.id), ...(bulk ? { confirmation: bulkConfirmation(chosenItems.length) } : {}) };
      const waiting = drive && drive.permission !== 'write' ? chosenItems.filter((item) => item.inDrive).length : 0;
      const approval = await queue(() => prepareMcpTool(LOCAL_SERVER_ID, TOOL_NAMES.move, args));
      setPending({
        tool: TOOL_NAMES.move,
        args,
        token: approval.approvalToken,
        after: 'move',
        lines: [
          ...farewellLines(chosenItems),
          `選んだ ${chosenItems.length} 件を、見たフォルダの中の「${CANDIDATE_DIR}」へ移します。`,
          '消しません。上書きしません。別のディスクへは移しません。',
          '見た後に変わったファイルは移しません。移した物は、いつでも元に戻せます。',
          ...(drive && waiting ? [`Google ドライブの ${waiting} 件: ${driveText(drive)}`] : []),
        ],
      });
    });

  const prepareRestore = (batch: Batch, one?: { id: string; rel: string }) =>
    guarded(async () => {
      const args = { folder: batch.root, batch: batch.batch, ...(one ? { itemIds: [one.id] } : {}) };
      const approval = await queue(() => prepareMcpTool(LOCAL_SERVER_ID, TOOL_NAMES.restore, args));
      setPending({
        tool: TOOL_NAMES.restore,
        args,
        token: approval.approvalToken,
        after: 'restore',
        lines: [one ? `「${one.rel}」を、元の場所へ戻します。` : `${day(batch.movedAt)} に移した ${batch.count} 件を、元の場所へ戻します。`, '元の場所に別の物がある時は、戻さずに知らせます。'],
      });
    });

  const prepareRestoreAll = () =>
    guarded(async () => {
      const args = { folders: [...new Set(batches.map((batch) => batch.root))] };
      const approval = await queue(() => prepareMcpTool(LOCAL_SERVER_ID, TOOL_NAMES.restoreAll, args));
      setPending({
        tool: TOOL_NAMES.restoreAll,
        args,
        token: approval.approvalToken,
        after: 'restore',
        lines: [`移した ${batches.reduce((sum, batch) => sum + batch.count, 0)} 件を、全部、元の場所へ戻します。`, '元の場所に別の物がある時は、上書きせずに知らせます。'],
      });
    });

  const revealBatch = (batch: Batch) =>
    guarded(async () => {
      setNotice((await call(TOOL_NAMES.reveal, { folder: batch.root, batch: batch.batch })).message ?? '');
    });

  const approve = () =>
    guarded(async () => {
      const current = pending;
      if (!current) return;
      setPending(null);
      const result = readResult(await queue(() => executeApprovedMcpTool(LOCAL_SERVER_ID, current.tool, current.args, current.token)));
      const skipped = result.skipped ?? [];
      const needsFolder = result.drive?.needsFolder ?? [];
      // 「フォルダを作って」 is said once in the notice; it is not the state of the permission.
      if (result.drive && result.drive.status !== 'drive-folder-needed') setDrive(result.drive);
      setNotice([result.message ?? result.status, ...(needsFolder.length ? [`フォルダを作る場所: ${needsFolder.join('、')}`] : []), ...skipped.slice(0, 5).map((item) => `${current.after === 'move' ? '移していない' : '戻していない'}: ${item.rel ? `${item.rel}（${SKIP_TEXT[item.reason] ?? item.reason}）` : SKIP_TEXT[item.reason] ?? item.reason}`)].join(' '));
      if (current.after === 'move') {
        const moved = new Set((result.moved ?? []).map((item) => item.id));
        setItems((list) => list.filter((item) => !moved.has(item.id)));
      }
      await loadMoves();
    });

  return (
    <section className={styles.connection} aria-label={APP_NAME} aria-busy={busy}>
      {!connected && <LettingGoConnect busy={busy} onConnect={() => void connect()} />}

      {connected && (
        <>
          <LettingGoConnected version={version} model={doctor?.model ?? null} using={head.model} rows={doctor ? doctor.rows : null} />
          <LettingGoCard
            busy={busy}
            name={cardName}
            values={card}
            updatedAt={cardUpdatedAt}
            onName={setCardName}
            onField={(key, value) => setCard((current) => ({ ...current, [key]: value }))}
            onSave={() => void saveCard()}
          />
          <LettingGoPlaces
            busy={busy}
            running={Boolean(jobId)}
            stopping={stopping}
            places={places}
            folders={folders}
            extraFolder={extraFolder}
            model={model}
            auto={doctor?.model ?? null}
            installed={doctor?.model?.installed ?? []}
            smaller={smaller}
            drive={drive}
            problem={problem}
            staleDays={age !== null && age >= CARD_STALE_DAYS ? age : null}
            progress={progress}
            canLook={allFolders.length > 0}
            onFolders={setFolders}
            onExtraFolder={setExtraFolder}
            onModel={setModel}
            onLook={() => void look()}
            onStop={() => void stop()}
          />
        </>
      )}

      {(items.length > 0 || jobId || reportId) && (
        <LettingGoResults
          items={items}
          reportId={reportId}
          running={Boolean(jobId)}
          busy={busy}
          modelSpec={head.model}
          counts={counts}
          bundles={head.bundles}
          bundleCount={head.bundleCount}
          cloudOnlyCount={head.cloudOnlyCount}
          cloudOnlyBytes={head.cloudOnlyBytes}
          onDownloadCloud={() => void look(true)}
          drive={drive}
          unchosen={unchosen}
          bulkUnderstood={bulkUnderstood}
          pendingOpen={Boolean(pending)}
          onToggle={(id, chosen) => setUnchosen((ids) => (chosen ? ids.filter((value) => value !== id) : [...ids, id]))}
          onBulkUnderstood={setBulkUnderstood}
          onDecide={(id, decision, note) => void decide(id, decision, note)}
          onReveal={(id) => void reveal(id)}
          onPreview={preview}
          onPrepareMove={() => void prepareMove()}
        />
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
          <div className={shared.actions}>
            <button type="button" className={`${overview.starterAction} ${shared.secondary}`} disabled={busy || Boolean(pending)} onClick={() => void prepareRestoreAll()}>
              全部戻す
            </button>
          </div>
          <ul className={own.items}>
            {batches.map((batch) => (
              <li key={`${batch.root}-${batch.batch}`}>
                <span className={own.name}>
                  {day(batch.movedAt)} に {batch.count} 件
                </span>
                <span className={own.path}>
                  {batch.root}/{CANDIDATE_DIR}{batch.drive ? '' : `/${batch.batch}`}
                </span>
                {batch.askToEmpty && <span className={own.question}>移してから 30 日たちました。要る物が残っていないか、{batch.drive ? 'Google ドライブ' : 'Finder'} で確かめてください。要る物は、下から元に戻せます。</span>}
                <div className={shared.actions}>
                  {!batch.drive && (
                    <button type="button" className={`${overview.starterAction} ${shared.secondary}`} disabled={busy || Boolean(pending)} onClick={() => void revealBatch(batch)}>
                      Finder で開く
                    </button>
                  )}
                  <button type="button" className={`${overview.starterAction} ${shared.secondary}`} disabled={busy || Boolean(pending)} onClick={() => void prepareRestore(batch)}>
                    このまとまりを元に戻す
                  </button>
                </div>
                <details className={shared.disclosure}>
                  <summary>1 件ずつ戻す</summary>
                  <ul className={own.items}>
                    {(batch.items ?? []).map((entry) => (
                      <li key={entry.id}>
                        <span className={own.path}>{entry.rel}</span>
                        <div className={shared.actions}>
                          <button type="button" className={`${overview.starterAction} ${shared.secondary}`} disabled={busy || Boolean(pending)} onClick={() => void prepareRestore(batch, entry)}>
                            元に戻す
                          </button>
                        </div>
                      </li>
                    ))}
                  </ul>
                  {batch.count > (batch.items ?? []).length && <p className={own.path}>ほか {batch.count - (batch.items ?? []).length} 件は、上の「このまとまりを元に戻す」で戻せます。</p>}
                </details>
              </li>
            ))}
          </ul>
        </section>
      )}

      {connected && thingsOpen && <LettingGoThings call={call} />}
    </section>
  );
}
