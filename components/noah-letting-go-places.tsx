'use client';

import type { DoctorModel, DriveNotice, Place, SmallModel } from './noah-letting-go-types';
import { driveText, inGoogleDrive, lines } from './noah-letting-go-types';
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
  auto: DoctorModel | null;
  installed: string[];
  smaller: SmallModel[];
  drive: DriveNotice | null;
  problem: ModelProblem | null;
  staleDays: number | null;
  progress: Progress | null;
  onFolders: (folders: string[]) => void;
  onExtraFolder: (value: string) => void;
  onModel: (value: string) => void;
  onLook: () => void;
  onStop: () => void;
  canLook: boolean;
};

/** Where to look, which on-device model, and the look itself (G-4, G-5). There is no cloud model. */
export function LettingGoPlaces(props: Props) {
  const { busy, running, stopping, places, folders, extraFolder, model, auto, installed, smaller, drive, problem, staleDays, progress } = props;
  const small = new Set(smaller.map((entry) => entry.tag));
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
      {drive && [...folders, ...lines(extraFolder)].some(inGoogleDrive) && <p className={own.question}>{driveText(drive)}</p>}
      <fieldset className={shared.choices}>
        <legend>判定の AI（この PC の中だけで動きます）</legend>
        <label className={shared.choice}>
          <input type="radio" name="noah-letting-go-model" checked={model === 'auto'} onChange={() => props.onModel('auto')} />
          <span>
            自動（この PC に合う物）
            <span className={own.path}>この PC で動く物の中から、比べて一番当たった物を使います。大きいモデルと小さいモデルは、あなたが選んだ時だけ使います。</span>
            {auto?.use && (
              <span className={own.path}>
                今使う物: {auto.use}
                {auto.note ? `（${auto.note}）` : ''}
                {auto.usingSmaller ? '。前に、小さいモデルを使うと選びました' : ''}
                {auto.memoryTight ? '。今空いているメモリーより大きいので、遅くなる事があります' : ''}
              </span>
            )}
          </span>
        </label>
        {installed.filter((name) => !small.has(name)).map((name) => (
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
      {smaller.length > 0 && (
        <fieldset className={shared.choices}>
          <legend>小さいモデル（あなたが選んだ時だけ使います）</legend>
          {smaller.map((entry) => (
            <label key={entry.tag} className={shared.choice}>
              <input type="radio" name="noah-letting-go-model" checked={model === `ollama:${entry.tag}`} onChange={() => props.onModel(`ollama:${entry.tag}`)} />
              <span>
                {entry.tag}（約 {entry.sizeGB} GB）
                {!entry.installed && <span className={own.path}>まだ入っていません。ターミナルで「ollama pull {entry.tag}」を動かすと入ります。</span>}
              </span>
            </label>
          ))}
        </fieldset>
      )}
      {staleDays !== null && <p className={own.question}>「今のわたし」は {staleDays} 日前のままです。今もこのとおりですか。</p>}
      <div className={shared.actions}>
        {running ? (
          <button type="button" className={`${overview.starterAction} ${shared.secondary}`} disabled={stopping} onClick={props.onStop}>
            {stopping ? '止めています…' : '止める（見終えた分は残ります）'}
          </button>
        ) : (
          <button type="button" className={styles.primary} disabled={busy || !props.canLook} onClick={() => props.onLook()}>
            見分ける（ファイルは動かしません）
          </button>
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
