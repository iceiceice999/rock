'use client';

import { useCallback, useEffect, useRef, useState } from 'react';
import {
  ArrowLeft,
  CalendarPlus,
  Clock3,
  Check,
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
import { supportAction } from '@/lib/eve-support-actions';
import SupportPrint from './eve-support-print';
import NoahEveFigure from './noah-eve-figure';
import styles from './eve-support-studio.module.css';

type Preferences = {
  read: string[];
  hidden: string[];
  rest: Record<string, number>;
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
  const empty = { read: [], hidden: [], pause: false, rest: {}, checks: {} };
  if (!key) return empty;
  try {
    const saved = JSON.parse(localStorage.getItem(key) || 'null');
    if (
      Array.isArray(saved?.read) &&
      Array.isArray(saved.hidden) &&
      saved.checks &&
      typeof saved.checks === 'object'
    ) {
      return { ...empty, ...saved, rest: saved.rest ?? {} };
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

function CopyText({
  text,
  label,
  ja,
  primary = false,
}: {
  text: string;
  label: string;
  ja: boolean;
  primary?: boolean;
}) {
  const [copy, setCopy] = useState<'idle' | 'copied' | 'manual'>('idle');
  const manual = useRef<HTMLTextAreaElement>(null);
  useEffect(() => {
    if (copy === 'manual') {
      manual.current?.focus();
      manual.current?.select();
    }
    if (copy !== 'copied') return;
    const timeout = window.setTimeout(() => setCopy('idle'), 3200);
    return () => window.clearTimeout(timeout);
  }, [copy]);
  async function copyText() {
    try {
      await navigator.clipboard.writeText(text);
      setCopy('copied');
    } catch {
      setCopy('manual');
    }
  }
  return (
    <>
      <button
        type="button"
        className={primary ? styles.primary : styles.secondary}
        onClick={() => void copyText()}
      >
        {copy === 'copied' ? (
          <Check size={18} aria-hidden="true" />
        ) : (
          <Copy size={17} aria-hidden="true" />
        )}
        <span aria-live="polite">
          {copy === 'copied' ? (ja ? 'コピーしました' : 'Copied') : label}
        </span>
      </button>
      {copy === 'manual' && (
        <label className={styles.manual}>
          {ja ? 'ここからコピーできます' : 'Select the text below and copy it'}
          <textarea
            ref={manual}
            readOnly
            value={text}
            onFocus={(event) => event.target.select()}
          />
        </label>
      )}
    </>
  );
}

function Offer({
  idea,
  ja,
  now,
  checked,
  update,
  hide,
  rest,
}: {
  idea: SupportIdea;
  ja: boolean;
  now: number;
  checked: number[];
  update: (rows: number[]) => void;
  hide: () => void;
  rest: (until: number) => void;
}) {
  const action = supportAction(idea, ja, now);
  const { deadline } = action;
  const [calendar, setCalendar] = useState(false);
  const tomorrow = new Date(now);
  tomorrow.setDate(tomorrow.getDate() + 1);
  tomorrow.setHours(9, 0, 0, 0);
  const allowRest = !deadline || tomorrow.getTime() + 86400000 < deadline.at;
  const brief = [
    idea.official,
    deadline?.label ?? idea.timing,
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
  function exportDate() {
    if (!deadline) return;
    const data = new Blob([deadline.ics], {
      type: 'text/calendar;charset=utf-8',
    });
    const url = URL.createObjectURL(data);
    const link = document.createElement('a');
    link.download = 'Eve-' + idea.id + '.ics';
    link.href = url;
    document.body.appendChild(link);
    link.click();
    link.remove();
    window.setTimeout(() => URL.revokeObjectURL(url), 60000);
    setCalendar(true);
  }
  return (
    <article className={styles.offer}>
      <div className={styles.byline}>
        <NoahEveFigure size="band" />
        <span>{idea.sources[0].label}</span>
      </div>
      <div className={styles.lead}>
        <h1>
          <span>{action.kicker}</span>
          <strong
            className={
              /^[\d,.$¥]+$/.test(action.value) ? styles.amount : styles.title
            }
          >
            {action.value}
          </strong>
          {action.suffix && (
            <span className={styles.unit}>{action.suffix}</span>
          )}
        </h1>
        <SupportPrint category={idea.category} />
      </div>
      <p className={styles.cost}>{action.caution}</p>
      <a
        href={idea.url}
        className={styles.official}
        target="_blank"
        rel="noreferrer"
      >
        {idea.official}
        <ArrowUpRight size={17} aria-hidden="true" />
      </a>
      {deadline ? (
        <>
          <button
            type="button"
            className={styles.deadline}
            onClick={exportDate}
          >
            <CalendarPlus size={20} aria-hidden="true" />
            <span>
              {deadline.label}
              <small>{ja ? 'カレンダーに追加' : 'Add to calendar'}</small>
            </span>
            <b>{deadline.remaining}</b>
          </button>
          {calendar && (
            <output className={styles.caption}>
              {ja
                ? '予定ファイルを開くと、カレンダーに保存できます。'
                : 'Open the .ics file to save the date in your calendar.'}
            </output>
          )}
        </>
      ) : (
        <p className={styles.timing}>
          <Clock3 size={18} aria-hidden="true" />
          {idea.timing}
        </p>
      )}
      <div className={styles.letter}>
        <h2>{action.question}</h2>
        <p lang={/[ぁ-んァ-ン一-龠]/u.test(action.message) ? 'ja' : 'en'}>
          {action.message}
        </p>
        <CopyText
          ja={ja}
          text={action.message}
          label={ja ? '問い合わせ文をコピー' : 'Copy inquiry'}
          primary
        />
      </div>
      <div className={styles.choices}>
        {allowRest && (
          <button type="button" onClick={() => rest(tomorrow.getTime())}>
            <Clock3 size={16} aria-hidden="true" />
            {ja ? '明日また見る' : 'Show tomorrow'}
          </button>
        )}
        <button type="button" onClick={hide}>
          <EyeOff size={16} aria-hidden="true" />
          {ja ? '見送る' : 'Dismiss'}
        </button>
      </div>
      <details className={styles.proof}>
        <summary>
          <FileText size={18} aria-hidden="true" />
          {ja ? '提案の理由と準備メモ' : 'Why this fits and how to prepare'}
          <ChevronRight size={18} aria-hidden="true" />
        </summary>
        <p>{idea.summary}</p>
        <Evidence sources={idea.sources} ja={ja} />
        <p>{idea.next}</p>
        <p className={styles.cost}>{idea.cost}</p>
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
        <CopyText
          ja={ja}
          text={brief}
          label={
            ja
              ? '資料名を含む自分用メモをコピー'
              : 'Copy private notes with source names'
          }
        />
        <small>
          {SUPPORT_CHECKED_ON}{' '}
          {ja ? '公式情報を確認' : 'official sources checked'}
        </small>
      </details>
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
  const [undo, setUndo] = useState<{ id: string; rest: boolean } | null>(null);
  const [settings, setSettings] = useState(false);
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

  const eligible = supportIdeas(
    [...(reading ? history : []), ...files],
    locale,
    now,
  ).filter((idea) => !preferences.hidden.includes(idea.id));
  const offers = eligible.filter((idea) => !(preferences.rest[idea.id] > now));
  const resting = eligible.filter((idea) => preferences.rest[idea.id] > now);
  const unread = (idea: SupportIdea) =>
    (idea.notify || preferences.rest[idea.id] > 0) &&
    !preferences.read.includes(idea.id);
  const fresh = offers.find(unread);
  const hasFresh = !!fresh;
  const lead = offers.find((item) => item.id === current) ?? fresh ?? offers[0];
  const more = offers.filter((item) => item.id !== lead?.id);
  const leadId = lead?.id;
  const markRead = lead && unread(lead);
  useEffect(() => {
    onUnread(hasFresh);
  }, [hasFresh, onUnread]);
  useEffect(() => {
    if (!open || settings || !leadId || !markRead) return;
    const frame = requestAnimationFrame(() => {
      setCurrent(leadId);
      save({ ...preferences, read: [...preferences.read, leadId] });
    });
    return () => cancelAnimationFrame(frame);
  }, [open, settings, leadId, markRead, preferences, save]);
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
      if (!current && !settings && !undo) return;
      const frame = requestAnimationFrame(() => {
        setCurrent('');
        setSettings(false);
        setUndo(null);
      });
      return () => cancelAnimationFrame(frame);
    }
    sheet.current?.scrollTo(0, 0);
    sheet.current?.focus({ preventScroll: true });
  }, [open, settings, leadId, current, undo]);

  async function choose(list: FileList | null) {
    if (!list?.length) return;
    const token = ++generation.current;
    const selected = Array.from(list);
    setNotice(ja ? 'この端末で読み取っています…' : 'Reading locally…');
    try {
      const signals = await readSelection(selected);
      if (token !== generation.current) return;
      setFiles(signals);
      setUndo(null);
      const matched = supportIdeas(
        [...(reading ? history : []), ...signals],
        locale,
        now,
      ).find(
        (idea) =>
          idea.sources.some((item) => item.source === 'device') &&
          !preferences.hidden.includes(idea.id) &&
          !(preferences.rest[idea.id] > now),
      );
      if (matched) {
        setCurrent(matched.id);
        setSettings(false);
        setNotice('');
        return;
      }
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
            ? '資料を開けませんでした。端末に保存して、もう一度選んでください。'
            : 'Save these files on your device and choose them again.',
        );
    }
  }

  function back() {
    if (settings) setSettings(false);
    else onClose();
  }
  function setAside(id: string, until?: number) {
    save(
      until
        ? {
            ...preferences,
            rest: { ...preferences.rest, [id]: until },
            read: preferences.read.filter((item) => item !== id),
          }
        : { ...preferences, hidden: [...preferences.hidden, id] },
    );
    setCurrent('');
    setUndo({ id, rest: !!until });
  }
  function restore(id: string) {
    save({
      ...preferences,
      rest: { ...preferences.rest, [id]: 0 },
      hidden: preferences.hidden.filter((item) => item !== id),
    });
    setUndo(null);
    setCurrent(id);
    setSettings(false);
  }
  function removeFiles() {
    generation.current++;
    setFiles([]);
    setNotice('');
    setUndo(null);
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
          {settings ? (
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
              onClick={() => setSettings(true)}
              aria-label={ja ? '使う情報と設定' : 'Sources and settings'}
            >
              <SlidersHorizontal size={19} aria-hidden="true" />
            </button>
          )}
        </header>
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
        <div className={styles.body} key={settings ? 'settings' : 'home'}>
          {!settings && undo && (
            <div className={styles.recovery}>
              <output>
                {undo.rest
                  ? ja
                    ? '明日9時から、ここに戻ります'
                    : 'Back here tomorrow at 9 am'
                  : ja
                    ? '提案を見送りました'
                    : 'Suggestion dismissed'}
              </output>
              <button type="button" onClick={() => restore(undo.id)}>
                <RotateCcw size={16} aria-hidden="true" />
                {ja ? '元に戻す' : 'Undo'}
              </button>
            </div>
          )}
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
                  onClick={removeFiles}
                >
                  <X size={17} />
                  {ja ? '選んだ資料をすべて外す' : 'Remove selected files'}
                </button>
              )}
              {preferences.hidden.length > 0 && (
                <button
                  type="button"
                  className={styles.quiet}
                  onClick={() => {
                    save({ ...preferences, hidden: [] });
                    setUndo(null);
                    setSettings(false);
                  }}
                >
                  <RotateCcw size={17} />
                  {ja ? '見送った提案を戻す' : 'Restore dismissed suggestions'}
                </button>
              )}
            </section>
          ) : lead ? (
            <>
              <Offer
                key={lead.id}
                idea={lead}
                ja={ja}
                now={now}
                checked={
                  Array.isArray(preferences.checks[lead.id])
                    ? preferences.checks[lead.id].filter(
                        (i) => i < lead.items.length,
                      )
                    : []
                }
                update={(rows) =>
                  save({
                    ...preferences,
                    checks: { ...preferences.checks, [lead.id]: rows },
                  })
                }
                hide={() => setAside(lead.id)}
                rest={(until) => setAside(lead.id, until)}
              />
              {more.length > 0 && (
                <section className={styles.more}>
                  <h2>{ja ? 'ほかの可能性' : 'Other possibilities'}</h2>
                  {more.map((idea) => {
                    const Icon = icons[idea.category];
                    return (
                      <button
                        key={idea.id}
                        type="button"
                        onClick={() => {
                          setCurrent(idea.id);
                          setUndo(null);
                        }}
                      >
                        <Icon size={21} aria-hidden="true" />
                        <span>
                          {idea.headline}
                          <small>
                            {unread(idea) && (ja ? '新着 · ' : 'New · ')}
                            {idea.timing}
                          </small>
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
                  : resting.length
                    ? ja
                      ? '今日はここまで'
                      : 'All set for today'
                    : reading
                      ? ja
                        ? '今は新しい提案はありません'
                        : 'No new opportunities yet'
                      : ja
                        ? '作品や予定に合う支援をお知らせします'
                        : 'Support for your work and plans'}
              </h1>
              {ready && (
                <>
                  <p>
                    {resting.length
                      ? ja
                        ? '明日9時から、ここで続きを見られます。'
                        : 'Come back here after 9 am tomorrow.'
                      : reading
                        ? ja
                          ? 'いつもの相談から、使えそうな支援を見つけたら、花がそっと虹色に光ります。'
                          : 'When a conversation suggests a good match, the flower will glow softly.'
                        : ja
                          ? 'Eveの履歴には接続していません。手元の企画書や制作メモからも、支援の候補が分かります。'
                          : 'Eve history is not connected. A project or a note can also help Eve spot a match.'}
                  </p>
                  {!resting.length && (
                    <>
                      <button
                        className={reading ? styles.secondary : styles.primary}
                        type="button"
                        onClick={() => filePicker.current?.click()}
                      >
                        <Files size={18} aria-hidden="true" />
                        {ja ? '資料を選ぶ' : 'Choose files'}
                      </button>
                      <small>
                        {ja
                          ? '選んだファイル名とテキストの冒頭だけを、この端末で確認します。'
                          : 'Only the chosen names and the beginning of text files are checked, on this device.'}
                      </small>
                    </>
                  )}
                </>
              )}
            </section>
          )}
          {!settings && notice && (
            <output className={styles.notice}>{notice}</output>
          )}
          {!settings && files.length > 0 && (
            <button
              type="button"
              className={styles.quiet}
              onClick={removeFiles}
            >
              <X size={17} aria-hidden="true" />
              {ja ? '選んだ資料をすべて外す' : 'Remove selected files'}
            </button>
          )}
          {resting
            .filter((item) => settings || item.id !== undo?.id)
            .map((item) => (
              <div key={item.id} className={styles.recovery}>
                <span>
                  {ja ? '明日 · ' : 'Tomorrow · '}
                  {item.official}
                </span>
                <button type="button" onClick={() => restore(item.id)}>
                  {ja ? '今見る' : 'Show now'}
                </button>
              </div>
            ))}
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
