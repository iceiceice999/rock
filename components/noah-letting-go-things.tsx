'use client';

import { useState } from 'react';
import { CATEGORIES, CATEGORY_LABELS, TOOL_NAMES } from '@/toolkits/noah-letting-go/record.mjs';
import type { Thing, ToolResult } from './noah-letting-go-types';
import { messageOf } from './noah-letting-go-types';
import styles from './noah-project-detail.module.css';
import overview from './noah-detail-overview.module.css';
import shared from './noah-print-queue-recovery.module.css';
import own from './noah-letting-go.module.css';

type Call = (tool: string, args: Record<string, unknown>) => Promise<ToolResult>;
type Step = { kind: 'idle' } | { kind: 'asked'; thingId: string; what: string; ask: string } | { kind: 'judged'; result: ToolResult };

/**
 * The connector's guard reads every request and stops at 256,000 characters,
 * so one photo stays under this many base64 characters (codex/tasks/277 H
 * said 700,000; that would be refused).
 */
export const PHOTO_MAX_CHARS = 240_000;

/** Shrinks a picture to a JPEG on this page: the long side 1,024 px, then lower quality or size until it fits. */
async function toJpeg(source: CanvasImageSource, width: number, height: number) {
  const canvas = document.createElement('canvas');
  for (const side of [1024, 896, 768, 640]) {
    const scale = Math.min(1, side / Math.max(width, height));
    canvas.width = Math.max(1, Math.round(width * scale));
    canvas.height = Math.max(1, Math.round(height * scale));
    canvas.getContext('2d')?.drawImage(source, 0, 0, canvas.width, canvas.height);
    for (const quality of [0.8, 0.7, 0.6, 0.5]) {
      const data = canvas.toDataURL('image/jpeg', quality).split(',')[1] ?? '';
      if (data.length <= PHOTO_MAX_CHARS) return data;
    }
  }
  throw new Error('写真が大きすぎます。もう少し離れて撮ってください。');
}

/**
 * The site's security header forbids the camera API (Permissions-Policy
 * camera=(), fixed by tests/web-security-policy.test.mjs), so a photo is taken
 * through the system's own picker: `capture` opens the camera where there is
 * one, and on a Mac the picker can take a photo with an iPhone (連係カメラ).
 */
async function fileToJpeg(file: File) {
  const bitmap = await createImageBitmap(file);
  try {
    return await toJpeg(bitmap, bitmap.width, bitmap.height);
  } finally {
    bitmap.close();
  }
}

/** Things in the room, from a photo (G and H). The photo goes only to this PC's connector. */
export function LettingGoThings({ call }: { call: Call }) {
  const [open, setOpen] = useState(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const [notice, setNotice] = useState('');
  const [step, setStep] = useState<Step>({ kind: 'idle' });
  const [answer, setAnswer] = useState('');
  const [things, setThings] = useState<Thing[]>([]);

  async function run(action: () => Promise<void>) {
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

  const loadList = async () => setThings((await call(TOOL_NAMES.things, {})).things ?? []);

  async function look(imageBase64: string) {
    const result = await call(TOOL_NAMES.thingLook, { imageBase64, mime: 'image/jpeg' });
    if (result.status === 'asked' && result.thingId) {
      setAnswer('');
      setStep({ kind: 'asked', thingId: result.thingId, what: result.what ?? '', ask: result.ask ?? '' });
    } else if (result.status === 'protected') {
      setStep({ kind: 'judged', result });
      await loadList();
    } else throw new Error(result.message ?? '写真を見分けられませんでした。');
  }

  const choose = (file: File | undefined) => {
    if (file) void run(async () => look(await fileToJpeg(file)));
  };

  const send = () =>
    run(async () => {
      if (step.kind !== 'asked') return;
      const result = await call(TOOL_NAMES.thingAnswer, { thingId: step.thingId, answer });
      if (result.status !== 'judged' && result.status !== 'protected') throw new Error(result.message ?? '分けられませんでした。');
      setStep({ kind: 'judged', result });
      await loadList();
      setNotice('メモに残しました。');
    });

  const decide = (decision: 'keep' | 'let-go' | 'later') =>
    run(async () => {
      if (step.kind !== 'judged' || !step.result.thingId) return;
      const result = await call(TOOL_NAMES.thingDecide, { thingId: step.result.thingId, decision });
      setNotice(result.message ?? '');
      if (result.thing) setStep({ kind: 'judged', result: { ...step.result, category: result.thing.category, reason: result.thing.reason, question: '' } });
      await loadList();
    });

  const mark = (thingId: string, done: 'let-go' | 'kept') =>
    run(async () => {
      setNotice((await call(TOOL_NAMES.thingDone, { thingId, done })).message ?? '');
      await loadList();
    });

  const memo = things.filter((thing) => thing.category === CATEGORIES.letGo && !thing.done);
  return (
    <details
      className={shared.disclosure}
      open={open}
      onToggle={(event) => {
        const now = (event.currentTarget as HTMLDetailsElement).open;
        setOpen(now);
        if (now) void run(loadList);
      }}
    >
      <summary>部屋の物を写真で見る</summary>
      <p>部屋の物を 1 つ撮ると、何の物かを読み、1 つだけ質問します。写真は、この PC の中の判定の AI だけが見ます。大きい写真は残さず、小さい絵だけをメモに残します。</p>
      <div className={shared.actions}>
        <label className={`${overview.starterAction} ${shared.secondary} ${own.fileButton}`}>
          写真を選ぶ
          <input type="file" accept="image/*" disabled={busy} onChange={(event) => choose(event.target.files?.[0])} />
        </label>
        <label className={`${overview.starterAction} ${shared.secondary} ${own.fileButton}`}>
          カメラで撮る
          <input type="file" accept="image/*" capture="environment" disabled={busy} onChange={(event) => choose(event.target.files?.[0])} />
        </label>
      </div>
      <p className={own.path}>Mac では、選ぶ画面で右クリックして「iPhone から読み込む」→「写真を撮る」を選ぶと、iPhone で撮れます（連係カメラ）。</p>
      {busy && <p className={styles.muted}>この PC の中で見ています…</p>}

      {step.kind === 'asked' && (
        <div className={own.notice}>
          <span className={own.name}>これは「{step.what}」ですね。</span>
          <span>{step.ask}</span>
          <label className={own.field}>
            <span>答え（話して入力してもかまいません）</span>
            <textarea rows={2} value={answer} onChange={(event) => setAnswer(event.target.value)} />
          </label>
          <div className={shared.actions}>
            <button type="button" className={styles.primary} disabled={busy || !answer.trim()} onClick={() => void send()}>
              答える
            </button>
          </div>
        </div>
      )}

      {step.kind === 'judged' && (
        <div className={own.notice}>
          <span className={own.name}>
            {CATEGORY_LABELS[step.result.category as keyof typeof CATEGORY_LABELS] ?? ''}: {step.result.what}
          </span>
          <span>{step.result.reason}</span>
          {step.result.category === CATEGORIES.unsure && (
            <>
              <span className={own.question}>{step.result.question}</span>
              <div className={shared.actions}>
                <button type="button" className={`${overview.starterAction} ${shared.secondary}`} disabled={busy} onClick={() => void decide('keep')}>
                  今もつながっている（残す）
                </button>
                <button type="button" className={`${overview.starterAction} ${shared.secondary}`} disabled={busy} onClick={() => void decide('let-go')}>
                  役目は終わった（手放す）
                </button>
                <button type="button" className={`${overview.starterAction} ${shared.secondary}`} disabled={busy} onClick={() => void decide('later')}>
                  まだ決めない
                </button>
              </div>
            </>
          )}
        </div>
      )}

      {notice && <output className={styles.actionNote}>{notice}</output>}
      {error && (
        <div className={styles.error} role="alert">
          <p>{error}</p>
        </div>
      )}

      <h3 className={shared.subhead}>手放す物のメモ（{memo.length} 件）</h3>
      {memo.length ? (
        <ul className={own.items}>
          {memo.map((thing) => (
            <li key={thing.thingId} className={own.row}>
              <span className={own.thumb} aria-hidden="true">
                {/* oxlint-disable-next-line next/no-img-element -- A small picture kept on this PC. */}
                {thing.thumbBase64 ? <img src={`data:image/jpeg;base64,${thing.thumbBase64}`} alt="" /> : <span>写真</span>}
              </span>
              <div className={own.body}>
                <span className={own.name}>{thing.what}</span>
                <span>{thing.reason}</span>
                <div className={shared.actions}>
                  <button type="button" className={`${overview.starterAction} ${shared.secondary}`} disabled={busy} onClick={() => void mark(thing.thingId, 'let-go')}>
                    手放した
                  </button>
                  <button type="button" className={`${overview.starterAction} ${shared.secondary}`} disabled={busy} onClick={() => void mark(thing.thingId, 'kept')}>
                    やめた
                  </button>
                </div>
              </div>
            </li>
          ))}
        </ul>
      ) : (
        <p className={styles.muted}>まだありません。</p>
      )}
    </details>
  );
}
