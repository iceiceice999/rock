'use client';

import { APP_NAME } from '@/toolkits/noah-letting-go/record.mjs';
import type { DoctorModel, DoctorRow } from './noah-letting-go-types';
import { ON_THIS_MAC } from './noah-letting-go-types';
import styles from './noah-project-detail.module.css';
import plain from './noah-detail-plain.module.css';
import overview from './noah-detail-overview.module.css';
import shared from './noah-print-queue-recovery.module.css';
import own from './noah-letting-go.module.css';

/** Before connecting: two steps (codex/tasks/277 G-1). */
export function LettingGoConnect({ busy, onConnect }: { busy: boolean; onConnect: () => void }) {
  return (
    <>
      <h2>PC につなぐ</h2>
      <p className={own.promise}>{ON_THIS_MAC}</p>
      <p>この Agent は、ファイルのある PC の中で、ファイルを読んで見分けます。ファイルのある PC のブラウザで、この画面を開いてください（スマホからは PC のファイルに届きません）。</p>
      <ol className={`${plain.steps} ${own.steps}`}>
        <li>
          <strong>配布パックを保存して、「Noah 手放す物を見分ける.command」をダブルクリックする</strong>
          <span>
            接続と判定の AI（Ollama）を起こし、この PC に合う AI が無ければ入れるかを聞きます。Linux は <code className={shared.code}>node noah-letting-go/start.mjs</code>。
          </span>
        </li>
        <li>
          <strong>「このPCを接続」を押す</strong>
          <span>Noah へのサインインが要ります。ブラウザがこの PC への接続を尋ねたら許可します。</span>
        </li>
      </ol>
      <div className={shared.actions}>
        <a className={`${overview.starterAction} ${shared.download}`} href="/toolkits/sky-mcp-connector.zip" download>
          配布パックを保存する（sky-mcp-connector.zip）
        </a>
        <button type="button" className={styles.primary} disabled={busy} onClick={onConnect}>
          {busy ? '接続しています…' : 'このPCを接続'}
        </button>
      </div>
    </>
  );
}

const MARK: Record<string, string> = { true: 'できる', false: 'できない', null: '使わない' };

/** After connecting: the promise line and what this PC can do (G-1, G-2). */
export function LettingGoConnected({ version, model, using, rows }: { version: string; model: DoctorModel | null; using: string | null; rows: DoctorRow[] | null }) {
  const name = using?.replace(/^ollama:/, '') ?? model?.use;
  return (
    <>
      <p className={own.promise}>{ON_THIS_MAC}</p>
      <p className={styles.muted}>
        判定の AI: {name ? `${name}（この PC の中）` : rows ? (model?.message ?? 'まだありません') : '調べています…'}
      </p>
      <p className={styles.muted}>
        接続中: {APP_NAME} {version}
      </p>
      <details className={shared.disclosure}>
        <summary>この PC でできる事</summary>
        {rows ? (
          <ul className={own.items}>
            {rows.map((row) => (
              <li key={row.name} data-ok={String(row.ok)}>
                <span className={own.name}>
                  {MARK[String(row.ok)]} · {row.name}
                </span>
                <span className={own.path}>{row.detail}</span>
              </li>
            ))}
          </ul>
        ) : (
          <p className={styles.muted}>調べています…</p>
        )}
      </details>
    </>
  );
}
