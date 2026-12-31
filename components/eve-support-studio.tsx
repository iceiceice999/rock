'use client';

import { useCallback, useEffect, useRef, useState } from 'react';
import {
  ArrowLeft,
  ArrowUpRight,
  ChevronRight,
  Clapperboard,
  BriefcaseBusiness,
  GraduationCap,
  House,
  Files,
  SlidersHorizontal,
  X,
  FileText,
  RotateCcw,
  EyeOff,
  Copy,
  FolderOpen,
} from 'lucide-react';
import {
  activitySignals,
  EVE_SUPPORT_CHANGED,
  readEveSupport,
  type SupportSignal,
} from '@/lib/eve-support-activity';
import {
  SUPPORT_CHECKED_ON,
  supportIdeas,
  type SupportIdea,
} from '@/lib/eve-support';
import NoahEveFigure from './noah-eve-figure';
import styles from './eve-support-studio.module.css';

type Preferences = {
  read: string[];
  hidden: string[];
  pause: boolean;
  checks: Record<string, number[]>;
};
type Props = {
  owner?: string;
  locale: string;
  open: boolean;
  onClose: () => void;
  onUnread: (unread: boolean) => void;
};

function loadPreferences(key: string): Preferences {
  const empty = { read: [], hidden: [], pause: false, checks: {} };
  if (!key) return empty;
  try {
    const saved = JSON.parse(localStorage.getItem(key) || 'null');
    if (
      Array.isArray(saved?.read) &&
      Array.isArray(saved.hidden) &&
      saved.checks &&
      typeof saved.checks === 'object'
    ) {
      return { ...empty, ...saved };
    }
  } catch {
    /* This visit can still be used without storage. */
  }
  return empty;
}

const icons = {
  film: Clapperboard,
  business: BriefcaseBusiness,
  study: GraduationCap,
  housing: House,
};

async function readSelection(files: File[]) {
  const signals: SupportSignal[] = [];
  for (const file of files.slice(0, 80)) {
    const canRead = /\.(txt|md|markdown|srt|vtt|csv|fountain)$/i.test(
      file.name,
    );
    const text = canRead ? await file.slice(0, 65536).text() : '';
    signals.push(
      ...activitySignals([
        {
          id: 'device:' + file.name + ':' + file.lastModified,
          source: 'device',
          title: file.name,
          text,
        },
      ]),
    );
  }
  return signals;
}

function Evidence({ sources, ja }: { sources: SupportSignal[]; ja: boolean }) {
  const moments = ja
    ? { past: '完成したもの', now: '今の作業', plan: 'これからの予定' }
    : { past: 'Past work', now: 'Current work', plan: 'Plans' };
  return (
    <div className={styles.sources}>
      {sources.slice(0, 3).map((item) => (
        <div key={item.id}>
          <FileText aria-hidden="true" size={17} />
          <span>
            {item.label}
            <small>
              {item.source === 'eve'
                ? 'Eve'
                : ja
                  ? '選択したファイル'
                  : 'Selected file'}{' '}
              · {moments[item.moment]}
            </small>
          </span>
        </div>
      ))}
    </div>
  );
}

function Brief({
  idea,
  ja,
  checked,
  update,
  hide,
}: {
  idea: SupportIdea;
  ja: boolean;
  checked: number[];
  update: (rows: number[]) => void;
  hide: () => void;
}) {
  const [copy, setCopy] = useState<'idle' | 'copied' | 'manual'>('idle');
  const brief = [
    idea.official,
    idea.timing,
    '',
    idea.summary,
    '',
    ja ? '準備に活かせる資料' : 'Available material',
    ...idea.sources.slice(0, 3).map((item) => '・' + item.label),
    '',
    ja ? '未確認の条件と手続き' : 'Conditions and next steps',
    idea.next,
    ...idea.items.map(
      (text, i) => (checked.includes(i) ? '[x] ' : '[ ] ') + text,
    ),
    '',
    idea.cost,
    idea.url,
  ].join('\n');
  async function copyBrief() {
    try {
      await navigator.clipboard.writeText(brief);
      setCopy('copied');
    } catch {
      setCopy('manual');
    }
  }
  return (
    <article className={styles.brief}>
      <p className={styles.caption}>{idea.timing}</p>
      <h1>{idea.headline}</h1>
      <p className={styles.caption}>{idea.official}</p>
      <p>{idea.summary}</p>
      <p className={styles.cost}>{idea.cost}</p>
      <h2>{ja ? 'Eveが手がかりにしたもの' : 'What Eve used'}</h2>
      <Evidence sources={idea.sources} ja={ja} />
      <p className={styles.next}>{idea.next}</p>
      <div className={styles.sectionTitle}>
        <h2>{ja ? '確認すること' : 'What to check'}</h2>
        <span>
          {checked.length} / {idea.items.length}
        </span>
      </div>
      {idea.items.map((text, i) => (
        <label className={styles.task} key={text}>
          <input
            type="checkbox"
            checked={checked.includes(i)}
            onChange={(e) =>
              update(
                e.target.checked
                  ? [...checked, i]
                  : checked.filter((v) => v !== i),
              )
            }
          />
          <span>{text}</span>
        </label>
      ))}
      <div className={styles.actions}>
        <a
          href={idea.url}
          className={styles.primary}
          target="_blank"
          rel="noreferrer"
        >
          {ja ? '公式要項を開く' : 'Official guidelines'}
          <ArrowUpRight size={17} aria-hidden="true" />
        </a>
        <button type="button" onClick={copyBrief}>
          <Copy size={16} aria-hidden="true" />
          {copy === 'copied'
            ? ja
              ? 'コピーしました'
              : 'Copied'
            : ja
              ? 'メモをコピー'
              : 'Copy brief'}
        </button>
      </div>
      {copy === 'manual' && (
        <textarea
          aria-label={ja ? '準備メモ' : 'Preparation notes'}
          readOnly
          value={brief}
          onFocus={(e) => e.currentTarget.select()}
        />
      )}
      <p className={styles.caption}>
        {SUPPORT_CHECKED_ON} {ja ? '確認' : 'checked'}
      </p>
      <button type="button" className={styles.quiet} onClick={hide}>
        <EyeOff size={16} aria-hidden="true" />
        {ja ? 'この提案を見送る' : 'Dismiss this suggestion'}
      </button>
    </article>
  );
}

export default function EveSupportStudio({
  owner,
  locale,
  open,
  onClose,
  onUnread,
}: Props) {
  const ja = locale === 'ja';
  const key = owner ? 'eve.support.v1.' + owner : '';
  const [preferences, setPreferences] = useState(() => loadPreferences(key));
  const [history, setHistory] = useState<SupportSignal[]>([]);
  const [files, setFiles] = useState<SupportSignal[]>([]);
  const [notice, setNotice] = useState('');
  const [issue, setIssue] = useState(false);
  const [current, setCurrent] = useState('');
  const [now, setNow] = useState(Date.now);
  const [ready, setReady] = useState(!owner);
  const modal = useRef<HTMLDialogElement>(null);
  const sheet = useRef<HTMLDivElement>(null);
  const filePicker = useRef<HTMLInputElement>(null);
  const folderPicker = useRef<HTMLInputElement>(null);
  const generation = useRef(0);
  const reading = !!owner && !preferences.pause;

  const save = useCallback(
    (next: Preferences) => {
      setPreferences(next);
      if (!key) return;
      try {
        localStorage.setItem(key, JSON.stringify(next));
      } catch {
        setNotice(
          ja
            ? '保存できないため、この画面だけに反映します。'
            : 'Changes apply only to this visit because storage is unavailable.',
        );
      }
    },
    [key, ja],
  );

  useEffect(() => {
    if (!owner || !reading) return;
    let run = 0;
    let timer: number | undefined;
    const refresh = () => {
      const request = ++run;
      window.clearTimeout(timer);
      timer = window.setTimeout(async () => {
        try {
          const results = await readEveSupport(owner);
          if (request !== run) return;
          setHistory(results);
          setIssue(false);
        } catch {
          if (request !== run) return;
          setIssue(true);
          setHistory([]);
        }
        setReady(true);
      }, 180);
    };
    const visibility = () => {
      if (!document.hidden) refresh();
    };
    refresh();
    window.addEventListener(EVE_SUPPORT_CHANGED, refresh);
    document.addEventListener('visibilitychange', visibility);
    return () => {
      run++;
      window.clearTimeout(timer);
      window.removeEventListener(EVE_SUPPORT_CHANGED, refresh);
      document.removeEventListener('visibilitychange', visibility);
    };
  }, [owner, reading]);

  useEffect(() => {
    const tick = () => setNow(Date.now());
    const timer = setInterval(tick, 60000);
    window.addEventListener('focus', tick);
    return () => {
      clearInterval(timer);
      window.removeEventListener('focus', tick);
    };
  }, []);
  useEffect(() => {
    if (!key) return;
    const change = (event: StorageEvent) => {
      if (event.key === key || event.key === null)
        setPreferences(loadPreferences(key));
    };
    window.addEventListener('storage', change);
    return () => window.removeEventListener('storage', change);
  }, [key]);

  const offers = supportIdeas(
    [...(reading ? history : []), ...files],
    locale,
    now,
  ).filter((idea) => !preferences.hidden.includes(idea.id));
  const unseen = offers
    .filter((idea) => idea.notify && !preferences.read.includes(idea.id))
    .map((idea) => idea.id);
  const [lead, ...more] = offers;
  const detail = offers.find((item) => item.id === current);
  const settings = current === 'settings';

  useEffect(() => {
    onUnread(unseen.length > 0);
  }, [unseen.length, onUnread]);
  const unreadIds = unseen.join('|');
  useEffect(() => {
    if (!open || current || !unreadIds) return;
    const frame = requestAnimationFrame(() => {
      save({
        ...preferences,
        read: [...preferences.read, ...unreadIds.split('|')],
      });
    });
    return () => cancelAnimationFrame(frame);
  }, [open, current, unreadIds, preferences, save]);
  useEffect(() => {
    const dialog = modal.current;
    if (!open || !dialog) return;
    const original = document.body.style.overflow;
    dialog.showModal();
    document.body.style.overflow = 'hidden';
    return () => {
      document.body.style.overflow = original;
      dialog.close();
    };
  }, [open]);
  useEffect(() => {
    if (!open) {
      if (!current) return;
      const frame = requestAnimationFrame(() => setCurrent(''));
      return () => cancelAnimationFrame(frame);
    }
    sheet.current?.scrollTo(0, 0);
    sheet.current?.focus({ preventScroll: true });
  }, [open, current]);

  async function choose(list: FileList | null) {
    if (!list?.length) return;
    const token = ++generation.current;
    const selected = Array.from(list);
    setNotice(ja ? 'この端末で読み取っています…' : 'Reading locally…');
    try {
      const signals = await readSelection(selected);
      if (token !== generation.current) return;
      setFiles(signals);
      const count = Math.min(80, selected.length);
      setNotice(
        ja
          ? count +
              '件を確認。支援に関係する手がかりは' +
              signals.length +
              '件です。'
          : 'Checked ' +
              count +
              ' files. Found ' +
              signals.length +
              ' related items.',
      );
    } catch {
      if (token === generation.current)
        setNotice(
          ja
            ? 'ファイルを読み取れませんでした。'
            : 'Unable to read these files.',
        );
    }
  }

  function back() {
    if (current) setCurrent('');
    else onClose();
  }
  if (!open) return null;
  return (
    <dialog
      ref={modal}
      className={styles.studio}
      aria-labelledby="eve-support-title"
      onCancel={(event) => {
        event.preventDefault();
        back();
      }}
    >
      <div className={styles.page} ref={sheet} tabIndex={-1}>
        <header className={styles.bar}>
          <button
            type="button"
            onClick={back}
            aria-label={ja ? '戻る' : 'Back'}
          >
            <ArrowLeft size={20} aria-hidden="true" />
          </button>
          <span id="eve-support-title">
            {settings ? (ja ? '使う情報' : 'Sources') : 'Support Studio'}
          </span>
          {current ? (
            <button
              type="button"
              onClick={onClose}
              aria-label={ja ? '閉じる' : 'Close'}
            >
              <X size={20} aria-hidden="true" />
            </button>
          ) : (
            <button
              type="button"
              onClick={() => setCurrent('settings')}
              aria-label={ja ? '使う情報と設定' : 'Sources and settings'}
            >
              <SlidersHorizontal size={19} aria-hidden="true" />
            </button>
          )}
        </header>
        <div className={styles.body} key={current || 'home'}>
          {settings ? (
            <section className={styles.settings}>
              <h1>{ja ? 'Eveが使う情報' : 'What Eve can use'}</h1>
              <label className={styles.toggle}>
                <span>
                  {ja
                    ? 'この端末にあるEveの履歴'
                    : 'Eve history on this device'}
                </span>
                <input
                  type="checkbox"
                  role="switch"
                  aria-checked={reading}
                  checked={reading}
                  disabled={!owner}
                  onChange={(e) => {
                    setHistory([]);
                    setReady(!e.target.checked);
                    save({ ...preferences, pause: !e.target.checked });
                  }}
                />
              </label>
              <p>
                {!owner
                  ? ja
                    ? 'Eveの履歴に接続していません。'
                    : 'Eve history is not connected.'
                  : ja
                    ? 'あなたが相談したことから、作品や仕事の変化に合わせて候補を更新します。'
                    : 'Updates follow changes in projects you have discussed with Eve.'}
              </p>
              <h2>
                {ja
                  ? 'iPhone・パソコンの資料'
                  : 'Files on your phone or computer'}
              </h2>
              <p>
                {ja
                  ? '選んだ資料のファイル名と、テキスト形式の冒頭だけをこの端末で確認します。外部送信はせず、画面を再読み込みすると解除されます。'
                  : 'Eve checks selected names and the start of plain text files locally. Nothing is uploaded. Reload to clear access.'}
              </p>
              <p className={styles.caption}>
                {ja
                  ? '1回につき先頭80件まで。選び直すと前の資料を置き換えます。'
                  : 'Up to 80 files per selection. A new selection replaces the previous one.'}
              </p>
              <input
                hidden
                type="file"
                multiple
                ref={filePicker}
                onChange={(e) => {
                  void choose(e.target.files);
                  e.target.value = '';
                }}
              />
              <input
                hidden
                type="file"
                multiple
                ref={folderPicker}
                {...{ webkitdirectory: '' }}
                onChange={(e) => {
                  void choose(e.target.files);
                  e.target.value = '';
                }}
              />
              <div className={styles.actions}>
                <button
                  type="button"
                  onClick={() => filePicker.current?.click()}
                >
                  <Files size={17} />
                  {ja ? '資料を選ぶ' : 'Choose files'}
                </button>
                {typeof HTMLInputElement !== 'undefined' &&
                  'webkitdirectory' in HTMLInputElement.prototype && (
                    <button
                      type="button"
                      onClick={() => folderPicker.current?.click()}
                    >
                      <FolderOpen size={17} />
                      {ja ? 'フォルダを選ぶ' : 'Choose folder'}
                    </button>
                  )}
              </div>
              {notice && <output>{notice}</output>}
              {files.length > 0 && (
                <>
                  <Evidence sources={files} ja={ja} />
                </>
              )}
              {(files.length > 0 || notice) && (
                <button
                  type="button"
                  className={styles.quiet}
                  onClick={() => {
                    generation.current++;
                    setFiles([]);
                    setNotice('');
                  }}
                >
                  <X size={17} />
                  {ja ? '選んだ資料をすべて外す' : 'Remove selected files'}
                </button>
              )}
              {preferences.hidden.length > 0 && (
                <button
                  type="button"
                  className={styles.quiet}
                  onClick={() => save({ ...preferences, hidden: [] })}
                >
                  <RotateCcw size={17} />
                  {ja ? '見送った提案を戻す' : 'Restore dismissed suggestions'}
                </button>
              )}
            </section>
          ) : detail ? (
            <Brief
              idea={detail}
              ja={ja}
              hide={() => {
                save({
                  ...preferences,
                  hidden: [...preferences.hidden, detail.id],
                });
                setCurrent('');
              }}
              checked={
                Array.isArray(preferences.checks[detail.id])
                  ? preferences.checks[detail.id].filter(
                      (i) => i < detail.items.length,
                    )
                  : []
              }
              update={(rows) =>
                save({
                  ...preferences,
                  checks: { ...preferences.checks, [detail.id]: rows },
                })
              }
            />
          ) : lead ? (
            <>
              <section className={styles.feature}>
                <div className={styles.byline}>
                  <NoahEveFigure size="band" />
                  <span>
                    {ja ? 'Eveからの提案' : 'From Eve'}
                    <small>{lead.timing}</small>
                  </span>
                </div>
                <h1>{lead.headline}</h1>
                <p>{lead.summary}</p>
                <div className={styles.related}>
                  <FileText size={16} aria-hidden="true" />
                  <span>
                    {lead.sources[0].label}
                    {ja ? ' から' : ''}
                  </span>
                </div>
                <p className={styles.caption}>{lead.official}</p>
                <p className={styles.cost}>{lead.cost}</p>
                <button
                  className={styles.primary}
                  type="button"
                  onClick={() => setCurrent(lead.id)}
                >
                  {ja ? '準備メモを見る' : 'View preparation notes'}
                  <ChevronRight size={17} />
                </button>
              </section>
              {more.length > 0 && (
                <section className={styles.more}>
                  <h2>{ja ? 'ほかの可能性' : 'Other possibilities'}</h2>
                  {more.map((idea) => {
                    const Icon = icons[idea.category];
                    return (
                      <button
                        key={idea.id}
                        type="button"
                        onClick={() => setCurrent(idea.id)}
                      >
                        <Icon size={21} aria-hidden="true" />
                        <span>
                          {idea.headline}
                          <small>{idea.timing}</small>
                        </span>
                        <ChevronRight size={17} aria-hidden="true" />
                      </button>
                    );
                  })}
                </section>
              )}
            </>
          ) : (
            <section className={styles.empty}>
              <NoahEveFigure label="Eve" />
              <h1>
                {!ready
                  ? ja
                    ? '履歴を確認しています'
                    : 'Checking your history'
                  : reading
                    ? ja
                      ? '今は新しい提案はありません'
                      : 'No new opportunities yet'
                    : ja
                      ? '使う情報を選べます'
                      : 'Choose your sources'}
              </h1>
              <p>
                {reading
                  ? ja
                    ? 'いつもの相談を続けてください。作品や予定に合う支援が見つかると、メニューが淡い虹色に変わります。'
                    : 'Keep working with Eve. The menu will glow softly when a relevant opportunity turns up.'
                  : ja
                    ? '許可した資料から、使えそうな支援を確認します。'
                    : 'Eve can check support for materials you choose.'}
              </p>
              <button
                type="button"
                className={styles.quiet}
                onClick={() => setCurrent('settings')}
              >
                <SlidersHorizontal size={16} />
                {ja ? '使う情報を確認' : 'Manage sources'}
              </button>
            </section>
          )}
          {issue && reading && (
            <output className={styles.caption}>
              {ja
                ? '履歴を読み取れませんでした。この端末での保存設定を確認してください。'
                : 'History is unavailable. Check your browser’s storage settings.'}
            </output>
          )}
        </div>
      </div>
    </dialog>
  );
}
