'use client';

import { useEffect, useRef, useState } from 'react';
import { BULK_MOVE_THRESHOLD, CATEGORIES, QUESTIONS } from '@/toolkits/noah-letting-go/record.mjs';
import type { Bundle, Counts, Item } from './noah-letting-go-types';
import { day, sizeText } from './noah-letting-go-types';
import styles from './noah-project-detail.module.css';
import plain from './noah-detail-plain.module.css';
import overview from './noah-detail-overview.module.css';
import shared from './noah-print-queue-recovery.module.css';
import own from './noah-letting-go.module.css';

export type Decision = 'keep' | 'let-go' | 'later';
const PAGE = 200;
const BUNDLE_KIND: Record<string, string> = { git: 'Git', svn: 'Subversion', hg: 'Mercurial', obsidian: 'Obsidian の保管庫', node: 'Node のプロジェクト', python: 'Python のプロジェクト', rust: 'Rust のプロジェクト', go: 'Go のプロジェクト', ruby: 'Ruby のプロジェクト', cocoapods: 'CocoaPods', xcode: 'Xcode のプロジェクト' };

type Props = {
  items: Item[];
  reportId: string | null;
  running: boolean;
  busy: boolean;
  modelSpec: string | null;
  counts: Counts | null;
  bundles: Bundle[];
  bundleCount: number;
  cloudOnlyCount: number;
  cloudOnlyBytes: number;
  unchosen: string[];
  bulkUnderstood: boolean;
  pendingOpen: boolean;
  onToggle: (id: string, chosen: boolean) => void;
  onBulkUnderstood: (value: boolean) => void;
  onDecide: (id: string, decision: Decision, note?: string) => void;
  onReveal: (id: string) => void;
  onPreview: (id: string) => Promise<string | null>;
  onPrepareMove: () => void;
  onDownloadCloud: () => void;
};

/** A small picture of the first page, asked for once when the row comes into view (G-6, E-3). */
function Thumb({ item, reportId, onPreview }: { item: Item; reportId: string | null; onPreview: Props['onPreview'] }) {
  const box = useRef<HTMLSpanElement | null>(null);
  const asked = useRef(false);
  const [src, setSrc] = useState<string | null>(null);
  useEffect(() => {
    const node = box.current;
    if (!node || !reportId || item.cloudOnly || asked.current || typeof IntersectionObserver === 'undefined') return;
    const observer = new IntersectionObserver((entries) => {
      if (!entries.some((entry) => entry.isIntersecting) || asked.current) return;
      asked.current = true;
      observer.disconnect();
      void onPreview(item.id).then(setSrc, () => setSrc(null));
    });
    observer.observe(node);
    return () => observer.disconnect();
  }, [item.id, item.cloudOnly, reportId, onPreview]);
  return (
    <span ref={box} className={own.thumb} aria-hidden="true">
      {/* oxlint-disable-next-line next/no-img-element -- A small data: picture made on this PC, not a page asset. */}
      {src ? <img src={src} alt="" /> : <span>{(item.ext || '?').toUpperCase().slice(0, 4)}</span>}
    </span>
  );
}

function Row({ item, props, chosen }: { item: Item; props: Props; chosen: boolean }) {
  const [note, setNote] = useState('');
  const ready = Boolean(props.reportId) && !props.running;
  const disabled = props.busy || props.pendingOpen || !ready;
  const finder = (
    <button type="button" className={`${overview.starterAction} ${shared.secondary}`} disabled={disabled || item.cloudOnly} onClick={() => props.onReveal(item.id)}>
      Finder で見る
    </button>
  );
  return (
    <li className={own.row} data-category={item.category}>
      <Thumb item={item} reportId={ready ? props.reportId : null} onPreview={props.onPreview} />
      <div className={own.body}>
        {item.category === CATEGORIES.letGo ? (
          <label className={shared.choice}>
            <input type="checkbox" checked={chosen && !item.fixed} disabled={!ready || item.fixed} onChange={(event) => props.onToggle(item.id, event.target.checked)} />
            <span className={own.name}>{item.what || item.name}</span>
          </label>
        ) : (
          <span className={own.name}>{item.what || item.name}</span>
        )}
        <span className={own.path}>
          {item.rootName}/{item.rel} · 変えた日 {day(item.modifiedAt)}
          {item.lastOpenedAt ? ` · 最後に開いた日 ${day(item.lastOpenedAt)}` : ''}
          {item.cloudOnly ? ' · 雲の上だけ（開いていません）' : ''}
        </span>
        <span>{item.reason}</span>
        {item.fixed && <span className={own.question}>Google ドライブの持ち主と共有を確かめられないので、一覧に出すだけで、移しません。</span>}
        {item.evidence && <span className={own.path}>決め手:「{item.evidence}」</span>}
        {item.category === CATEGORIES.unsure && !item.later && (
          <>
            <span className={own.question}>{item.question}</span>
            <label className={own.field}>
              <span>メモ（なくてもよい）</span>
              <input value={note} maxLength={80} placeholder="例: ピアノはやめた" onChange={(event) => setNote(event.target.value)} />
            </label>
          </>
        )}
        <div className={shared.actions}>
          {item.category === CATEGORIES.letGo && (
            <button type="button" className={`${overview.starterAction} ${shared.secondary}`} disabled={disabled} onClick={() => props.onDecide(item.id, 'keep')}>
              残す
            </button>
          )}
          {item.category === CATEGORIES.unsure && !item.later && (
            <>
              <button type="button" className={`${overview.starterAction} ${shared.secondary}`} disabled={disabled} onClick={() => props.onDecide(item.id, 'keep', note)}>
                今もつながっている（残す）
              </button>
              <button type="button" className={`${overview.starterAction} ${shared.secondary}`} disabled={disabled} onClick={() => props.onDecide(item.id, 'let-go', note)}>
                役目は終わった（手放す）
              </button>
              <button type="button" className={`${overview.starterAction} ${shared.secondary}`} disabled={disabled} onClick={() => props.onDecide(item.id, 'later')}>
                まだ決めない
              </button>
            </>
          )}
          {item.category === CATEGORIES.unjudged && (
            <button type="button" className={`${overview.starterAction} ${shared.secondary}`} disabled={disabled} onClick={() => props.onDecide(item.id, 'keep')}>
              残す
            </button>
          )}
          {item.category === CATEGORIES.keep && (
            <button type="button" className={`${overview.starterAction} ${shared.secondary}`} disabled={disabled} onClick={() => props.onDecide(item.id, 'let-go')}>
              これは手放す
            </button>
          )}
          {finder}
        </div>
      </div>
    </li>
  );
}

/** A long closed list shows 200 rows at a time. */
function Group({ title, items, props, open = false }: { title: string; items: Item[]; props: Props; open?: boolean }) {
  const [shown, setShown] = useState(PAGE);
  if (!items.length) return null;
  const unchosen = new Set(props.unchosen);
  return (
    <details className={shared.disclosure} open={open}>
      <summary>
        {title}（{items.length} 件）
      </summary>
      <ul className={own.items}>
        {items.slice(0, shown).map((item) => (
          <Row key={item.id} item={item} props={props} chosen={!unchosen.has(item.id)} />
        ))}
      </ul>
      {items.length > shown && (
        <div className={shared.actions}>
          <button type="button" className={`${overview.starterAction} ${shared.secondary}`} onClick={() => setShown((count) => count + PAGE)}>
            もっと見る（残り {items.length - shown} 件）
          </button>
        </div>
      )}
    </details>
  );
}

/** The results in three groups: 候補・迷った・読めなかった (W-noah-letting-go-7). What stays is only counted below them. No freed GB (philosophy 8.4). */
export function LettingGoResults(props: Props) {
  const { items, counts } = props;
  const of = (category: string) => items.filter((item) => item.category === category);
  const unsure = of(CATEGORIES.unsure);
  const letGo = of(CATEGORIES.letGo);
  const unchosen = new Set(props.unchosen);
  const chosenCount = letGo.filter((item) => !item.fixed && !unchosen.has(item.id)).length;
  const ready = Boolean(props.reportId) && !props.running;
  return (
    <section className={plain.section} aria-label="見分けた結果">
      <h2>3. 見分けた結果</h2>
      {counts && (
        <ul className={own.summary}>
          <li data-category="let-go"><strong>{counts['let-go']}</strong> 候補</li>
          <li data-category="unsure"><strong>{counts.unsure}</strong> 迷った</li>
          <li data-category="unjudged"><strong>{counts.unjudged}</strong> 読めなかった</li>
          <li data-category="keep"><strong>{counts.keep + counts.protect}</strong> そのまま残す</li>
        </ul>
      )}
      {!ready && items.length > 0 && <p className={styles.muted}>決める・Finder で見る・移すは、見分けが終わるか、止めた後にできます。</p>}
      {props.bundleCount > 0 && (
        <details className={shared.disclosure}>
          <summary>まとまり {props.bundleCount} 個は、中を見ていません（プロジェクトや保管庫は、1 つの物として残します）</summary>
          <ul className={shared.list}>
            {props.bundles.map((bundle) => (
              <li key={bundle.rel}>
                {bundle.rel}（{BUNDLE_KIND[bundle.kind] ?? bundle.kind}）
              </li>
            ))}
          </ul>
        </details>
      )}
      {props.cloudOnlyCount > 0 && (
        <p className={own.question}>雲の上だけにある {props.cloudOnlyCount} 件（{sizeText(props.cloudOnlyBytes)}）は、まだ PC に落ちていないので、開いていません。</p>
      )}
      {props.cloudOnlyCount > 0 && (
        <div className={shared.actions}>
          <button type="button" className={`${overview.starterAction} ${shared.secondary}`} disabled={props.busy || props.pendingOpen || props.running} onClick={props.onDownloadCloud}>
            この {props.cloudOnlyCount} 件を落として、もう一度見分ける
          </button>
        </div>
      )}
      <Group title="候補" items={letGo} props={props} open />
      <Group title="迷った" items={unsure.filter((item) => !item.later)} props={props} open />
      <Group title="読めなかった" items={of(CATEGORIES.unjudged)} props={props} />
      <Group title="迷った · まだ決めない" items={unsure.filter((item) => item.later)} props={props} />
      <Group title="そのまま残す物" items={of(CATEGORIES.keep)} props={props} />
      <Group title="動かさない物（書類・鍵・最近開いた物など）" items={of(CATEGORIES.protect)} props={props} />
      {letGo.length > 0 && (
        <div className={shared.actions}>
          {chosenCount > BULK_MOVE_THRESHOLD && (
            <label className={shared.choice}>
              <input type="checkbox" checked={props.bulkUnderstood} onChange={(event) => props.onBulkUnderstood(event.target.checked)} />
              {chosenCount} 件をまとめて移す事を確かめました
            </label>
          )}
          <button type="button" className={styles.primary} disabled={props.busy || props.pendingOpen || !ready || !chosenCount} onClick={props.onPrepareMove}>
            選んだ {chosenCount} 件を移す内容を確かめる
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
          法律・身分・健康・他の人の物は、AI が何と言っても「守る」にします。中身を読めなかった物は、候補に入れません。大きさ・日付・同じ物がある事だけでも、候補にしません。迷った物は、あなたが決めます。判定の AI: {props.modelSpec ?? 'なし'}（この PC の中）。
        </p>
      </details>
    </section>
  );
}
