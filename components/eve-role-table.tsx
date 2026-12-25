'use client';
import { useState } from 'react';
import type { EveRoleModels } from '@/lib/eve-chat-local';
import { CREW_WORK_LABEL, EVE_WEB_ROLES, webRoleWorks, type EveWebRole } from '@/lib/eve-crew';
import { eveWebRoleReason } from '@/lib/eve-step-engine';
import { EVE_SHELF_PENDING_TEXT, EVE_SHELF_SPONSOR_TEXT, type EveShelfNotice } from '@/lib/eve-shelf-notice';
import { eveCloudModels, isEveCloudBuildModel, type EveCloudBuildModel } from '@/lib/eve-personal-build';
import { useNoahLocale } from './noah-locale';
import styles from './noah-engineering-eve.module.css';

const [qwen, small, large] = eveCloudModels;
const names: Record<EveCloudBuildModel, string> = { [qwen]: 'Qwen 3.8 27B', [small]: 'GPT-OSS 20B', [large]: 'GPT-OSS 120B' };
/** クラウドのモデルの、画面に出す名前。表に無い名前は、そのまま出す。 */
export const eveCloudModelName = (model: string) => (isEveCloudBuildModel(model) ? names[model] : model);
const roleText: Record<EveWebRole, readonly [label: string, standard: string]> = {
  design: ['設計（Eveとの相談）', '標準（GPT-OSS 20B）'],
  build: ['手順づくり', '自動選択（おすすめ）'],
  run: ['作ったAgentの実行', '無料クラウド（標準）'],
};
const roles = EVE_WEB_ROLES.map(role => [role, ...roleText[role]] as const);

/** 本人が、仕事ごとにモデルを選ぶ表。選べるのは、今動いているクラウドが受け付ける物だけ。 */
export default function EveRoleTable({ owner, models, disabled, onChange, agentMode, shelf }: {
  /** 作る時に、実行のモデルを棚から選ぶ設定が開いている時の知らせ。 */
  shelf?: EveShelfNotice;
  agentMode?: boolean;
  owner: string; models: EveRoleModels; disabled: boolean; onChange: (models: EveRoleModels) => void;
}) {
  const { t } = useNoahLocale();
  const [ready, setReady] = useState<readonly EveCloudBuildModel[]>();
  const [failed, setFailed] = useState(false);
  async function load() {
    setFailed(false);
    try {
      const response = await fetch('/api/noah/eve-chat?view=models', { cache: 'no-store', signal: AbortSignal.timeout(15000) });
      const data = await response.json() as { ownerScope?: string; models?: unknown };
      if (!response.ok || data.ownerScope !== owner || !Array.isArray(data.models)) throw Error();
      setReady(data.models.filter(isEveCloudBuildModel));
    } catch { setFailed(true); }
  }
  const usable = (model: EveCloudBuildModel) => ready?.includes(model) === true;
  return <details className={styles.fold} onToggle={event => { if (event.currentTarget.open && !ready) void load(); }}>
    <summary>{t(agentMode ? '設計に使うモデル' : '役割表 · 仕事ごとにモデルを選ぶ')}</summary>
    <div className={styles.roles}>
      {agentMode && <div>
        <p className={styles.note}>{t('CodexやClaudeから返答がないときは、目的を入力欄に貼り付けてください。設計だけをQwenに切り替えられます。')}</p>
        <button type="button" disabled={disabled || !usable(qwen) || models.design === qwen}
          onClick={() => onChange({ ...models, design: qwen })}>{t('設計だけQwenにする')}</button>
      </div>}
      {roles.map(([role, label, standard]) => <div key={role}><label>{t(label)}
        <select value={models[role] ?? ''} disabled={disabled} onChange={event => {
          const model = event.target.value;
          onChange({ ...models, [role]: isEveCloudBuildModel(model) ? model : undefined });
        }}>
          <option value="">{t(standard)}</option>
          {eveCloudModels.map(model => <option key={model} value={model} disabled={!usable(model)}>
            {names[model]}{ready && !usable(model) ? ' · ' + t('準備中') : ''}</option>)}
        </select>
      </label>
        {/* 仕事の種類は、正本の表（lib/eve-crew.ts）から出す。理由は、測った結果か・決めた順か・本人が選んだかを、言葉で分ける。 */}
        <small className={styles.note} data-eve-role-works={role}>{t('仕事の種類')}: {webRoleWorks(role).map(work => t(CREW_WORK_LABEL[work])).join(' ・ ')}</small>
        <small className={styles.note} data-eve-role-reason={role}>{t('選び方')}: {role === 'run' && shelf && !models.run && !models.build
          ? <>{t(EVE_SHELF_PENDING_TEXT, { model: names[small] })}{shelf.sponsor && <> {t(EVE_SHELF_SPONSOR_TEXT)}</>}</> : t(eveWebRoleReason(role, models[role]).text)}</small>
      </div>)}
      <div className={styles.actions}>
        <button type="button" disabled={disabled || !usable(qwen)} onClick={() => onChange({ design: qwen, build: qwen, run: qwen })}>{t('全部Qwenにする')}</button>
        <button type="button" disabled={disabled} onClick={() => onChange({})}>{t('標準に戻す')}</button>
      </div>
      {failed ? <p role="alert" className={styles.note}>{t('使えるモデルを確認できません。')} <button type="button" onClick={() => void load()}>{t('状態を再確認')}</button></p>
        : <p className={styles.note}>{t(ready && !usable(qwen) ? 'Qwenはクラウドの更新後に選べます。' : 'Qwenは無料枠を多く使います。この表は会話と一緒に端末へ保存します。')}</p>}
    </div>
  </details>;
}
