'use client';

import Link from 'next/link';
import { useEffect, useRef, useState, type SubmitEvent } from 'react';
import { OWNER_SCOPE_HEADER } from '@/lib/owner-intent';
import { readWorkJobs, workJobConfirmsCommand } from '@/lib/work-job-view';
import {
  MII_CAPTURE_LIMIT, MII_SENSOR_TEMPLATE, miiSensorJobHref, miiSensorObjective,
  parseMiiSensorCapture, type MiiSensorCapture,
} from '@/lib/mii-sensor-work';
import type { WorkJob } from '@/lib/workflow';
import ui from './noah-ready.module.css';
import styles from './mii-sensor-workspace.module.css';

const EVE_HREF = '/noah/engineering?mii=1';
const endpoint = '/api/work-jobs';
const exactHref = (id: string) => `${endpoint}?${new URLSearchParams({ id })}`;

async function readJob(id: string, signal?: AbortSignal) {
  const response = await fetch(exactHref(id), { cache: 'no-store', signal: signal ?? AbortSignal.timeout(12000) });
  if (!response.ok) throw new Error('仕事を開けません。接続とサインインを確認してください。');
  const { ownerScope: scope, jobs } = readWorkJobs(await response.json());
  if (!scope) throw new Error('保存先の本人を確認できません。');
  return { scope, job: jobs.find(job => job.id === id && job.templateId === MII_SENSOR_TEMPLATE) ?? null };
}

async function mutate(method: 'POST' | 'PATCH', scope: string, body: object) {
  await fetch(endpoint, {
    method, headers: { 'Content-Type': 'application/json', [OWNER_SCOPE_HEADER]: scope },
    body: JSON.stringify(body), signal: AbortSignal.timeout(12000),
  });
}

export function MiiSensorRequest() {
  const [capture, setCapture] = useState<MiiSensorCapture | null>(null);
  const [instruction, setInstruction] = useState('この測定を記録して、あとで確認する');
  const [busy, setBusy] = useState(false);
  const [jobId, setJobId] = useState('');
  const [message, setMessage] = useState('');
  const [attempt, setAttempt] = useState<{ id: string; scope: string; objective: string } | null>(null);
  const inFlight = useRef(false);
  const captureGeneration = useRef(0);

  async function readFile(file: File | undefined) {
    const generation = ++captureGeneration.current;
    setCapture(null);
    setMessage('');
    if (!file) return;
    try {
      if (file.size > MII_CAPTURE_LIMIT) throw new Error('size');
      const data = parseMiiSensorCapture(await file.text());
      if (generation === captureGeneration.current) setCapture(data);
    } catch {
      if (generation === captureGeneration.current) setMessage('mii の測定ファイルを読み込めません。');
    }
  }

  async function save(event: SubmitEvent<HTMLFormElement>) {
    event.preventDefault();
    if (inFlight.current || jobId || (!attempt && (!capture || !instruction.trim()))) return;
    inFlight.current = true;
    setBusy(true);
    setMessage('');
    try {
      let request = attempt;
      if (!request && capture) {
        const id = crypto.randomUUID();
        const source = await readJob(id);
        request = { id, scope: source.scope, objective: miiSensorObjective(instruction, capture) };
        setAttempt(request);
      }
      if (!request) return;
      const read = await readJob(request.id);
      if (read.scope !== request.scope) throw new Error('保存を始めた本人と異なります。');
      if (!read.job) {
        try {
          await mutate('POST', request.scope, {
            id: request.id, templateId: MII_SENSOR_TEMPLATE, title: 'mii のセンサー測定',
            plan: { schemaVersion: 1, objective: request.objective },
          });
        } catch {
          // A lost POST response is resolved with an exact read using the same ID.
        }
      }
      const saved = await readJob(request.id);
      if (saved.scope !== request.scope || saved.job?.plan.objective !== request.objective) {
        throw new Error('保存を確認できません。同じ依頼を照合できます。');
      }
      setJobId(request.id);
      setMessage('Eve で依頼を保存しました。');
    } catch (error) {
      setMessage(error instanceof Error ? error.message : '保存を確認できません。');
    } finally {
      inFlight.current = false;
      setBusy(false);
    }
  }

  return <main className={styles.page}>
    <Link href="/noah/engineering">Eve に戻る</Link>
    <h1>Eve で mii の測定を依頼</h1>
    <form onSubmit={save} className={styles.form}>
      <label>Mac で保存した測定ファイル
        <input type="file" accept=".json,application/json" disabled={busy || !!attempt}
          onChange={event => void readFile(event.target.files?.[0])} />
      </label>
      {capture && <div aria-label="測定値">
        <p>ESP32-S3 内蔵温度センサー（未校正 ADC）</p>
        <p>{capture.samples.join(', ')}</p>
        <time dateTime={capture.observedAt}>{new Date(capture.observedAt).toLocaleString('ja-JP')}</time>
      </div>}
      <label>依頼内容<textarea maxLength={500} required disabled={busy || !!attempt}
        value={instruction} onChange={event => setInstruction(event.target.value)} /></label>
      {!jobId && <button type="submit" className={ui.primary} disabled={busy || !capture || !instruction.trim()}>
        {busy ? '保存を確認中…' : attempt ? '同じ依頼を照合・再試行' : '内容を確認して Eve に依頼'}
      </button>}
    </form>
    <output className={styles.status}>{message}</output>
    {jobId && <Link className={ui.secondary} href={miiSensorJobHref(jobId)}>Noah で同じ仕事を再開</Link>}
  </main>;
}

export function MiiSensorJob({ id }: { id: string }) {
  const [job, setJob] = useState<WorkJob | null>(null);
  const [scope, setScope] = useState('');
  const [message, setMessage] = useState('仕事を読み込み中…');
  const [busy, setBusy] = useState(false);
  const inFlight = useRef(false);
  const cancellation = useRef<{ commandId: string; revision: number } | null>(null);
  useEffect(() => {
    const controller = new AbortController();
    void readJob(id, AbortSignal.any([controller.signal, AbortSignal.timeout(12000)])).then(result => {
      if (controller.signal.aborted) return;
      setScope(result.scope);
      setJob(result.job);
      setMessage(result.job ? '同じ仕事を開きました。' : 'mii の仕事が見つかりません。');
    }).catch(() => { if (!controller.signal.aborted) setMessage('仕事を読み込めません。'); });
    return () => controller.abort();
  }, [id]);

  async function stop() {
    if (!job || !scope || inFlight.current || job.status !== 'active') return;
    inFlight.current = true;
    setBusy(true);
    setMessage('停止を確認中…');
    const request = cancellation.current ??= { commandId: crypto.randomUUID(), revision: job.revision };
    const update = { jobId: id, revision: request.revision, command: { id: request.commandId, action: 'cancel' } } as const;
    try {
      const fresh = await readJob(id);
      if (fresh.scope !== scope || !fresh.job) throw new Error('本人の仕事を確認できません。');
      if (fresh.job.status === 'active' && fresh.job.revision === request.revision) {
        try {
          await mutate('PATCH', scope, update);
        } catch {
          // Read back the same command before reporting the outcome.
        }
      }
      const stopped = await readJob(id);
      if (stopped.scope !== scope || !stopped.job) throw new Error('停止を確認できません。');
      setJob(stopped.job);
      if (stopped.job.status === 'cancelled' && workJobConfirmsCommand(stopped.job, update)) {
        setMessage('同じ仕事の計画を停止しました。');
      }
      else {
        if (stopped.job.revision !== request.revision) cancellation.current = null;
        setMessage('今回の停止は確認できません。保存されている最新の状態を表示します。');
      }
    } catch (error) {
      setMessage(error instanceof Error ? error.message : '停止を確認できません。');
    } finally {
      inFlight.current = false;
      setBusy(false);
    }
  }

  return <main className={styles.page}>
    <Link href="/noah/activity">Noah の仕事に戻る</Link>
    <h1>Noah で mii の仕事を再開</h1>
    <output className={styles.status}>{message}</output>
    {job && <section className={styles.form}>
      <h2>{job.title}</h2>
      <p className={styles.objective}>{job.plan.objective}</p>
      <p>仕事 ID <code>{job.id}</code> · 版 {job.revision}</p>
      <p>状態 {job.status === 'cancelled' ? '停止済み' : job.status === 'active' ? '進行中' : '終了済み'}</p>
      {job.status === 'active' && <button type="button" className={ui.primary} disabled={busy} onClick={() => void stop()}>この仕事の計画を停止</button>}
    </section>}
    {!job && <Link href={EVE_HREF}>Eve で測定を依頼</Link>}
  </main>;
}
