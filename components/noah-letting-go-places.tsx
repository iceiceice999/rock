'use client';

import type { Place } from './noah-letting-go-types';
import styles from './noah-project-detail.module.css';
import plain from './noah-detail-plain.module.css';
import overview from './noah-detail-overview.module.css';
import shared from './noah-print-queue-recovery.module.css';
import own from './noah-letting-go.module.css';

export type ModelProblem = { status: string; recommend: string | null; sizeGB: number | null; message: string };
export type Progress = { done: number; total: number; perHour: number | null };

type Props = {
  busy: boolean;
  running: boolean;
  stopping: boolean;
  places: Place[];
  folders: string[];
  extraFolder: string;
  model: string;
  installed: string[];
  problem: ModelProblem | null;
  staleDays: number | null;
  progress: Progress | null;
  onFolders: (folders: string[]) => void;
  onExtraFolder: (value: string) => void;
  onModel: (value: string) => void;
  onLook: (model?: string) => void;
  onStop: () => void;
  canLook: boolean;
};

/** Where to look, which on-device model, and the look itself (G-4, G-5). There is no cloud model. */
export function LettingGoPlaces(props: Props) {
  const { busy, running, stopping, places, folders, extraFolder, model, installed, problem, staleDays, progress } = props;
  return (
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
                onChange={(event) => props.onFolders(event.target.checked ? [...folders, place.folder] : folders.filter((folder) => folder !== place.folder))}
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
        <textarea rows={2} value={extraFolder} placeholder="~/Documents/大学" onChange={(event) => props.onExtraFolder(event.target.value)} />
      </label>
      <fieldset className={shared.choices}>
        <legend>判定の AI（この PC の中だけで動きます）</legend>
        <label className={shared.choice}>
          <input type="radio" name="noah-letting-go-model" checked={model === 'auto'} onChange={() => props.onModel('auto')} />
          <span>
            自動（この PC に合う物）
            <span className={own.path}>メモリーに合う Gemma 4 を、入っている物から選びます。</span>
          </span>
        </label>
        {installed.map((name) => (
          <label key={name} className={shared.choice}>
            <input type="radio" name="noah-letting-go-model" checked={model === `ollama:${name}`} onChange={() => props.onModel(`ollama:${name}`)} />
            <span>{name}</span>
          </label>
        ))}
      </fieldset>
      {problem && (
        <output className={own.notice}>
          <span>{problem.message}</span>
          {problem.recommend && <code className={shared.code}>ollama pull {problem.recommend}</code>}
        </output>
      )}
      {staleDays !== null && <p className={own.question}>「今のわたし」は {staleDays} 日前のままです。今もこのとおりですか。</p>}
      <div className={shared.actions}>
        {running ? (
          <button type="button" className={`${overview.starterAction} ${shared.secondary}`} disabled={stopping} onClick={props.onStop}>
            {stopping ? '止めています…' : '止める（見終えた分は残ります）'}
          </button>
        ) : (
          <>
            <button type="button" className={styles.primary} disabled={busy || !props.canLook} onClick={() => props.onLook()}>
              見分ける（ファイルは動かしません）
            </button>
            <button type="button" className={`${overview.starterAction} ${shared.secondary}`} disabled={busy || !props.canLook} onClick={() => props.onLook('none')}>
              AI を使わずに見る（写しとインストーラーだけ）
            </button>
          </>
        )}
      </div>
      {progress && (
        <p className={own.path} aria-live="polite">
          見分けています… {progress.done} / {progress.total || '?'} 件{progress.perHour ? `（1 時間に約 ${progress.perHour} 件）` : ''}
        </p>
      )}
    </section>
  );
}
