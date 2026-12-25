'use client';

import { useState } from 'react';
import { bunshinBatches, bunshinFreshnessLabel, bunshinKindLabel, bunshinSaidDate, bunshinTopicLabel, bunshinWordsDate, readBunshinPoints, useBunshin, type BunshinPairView, type CandidateView } from '@/lib/noah-bunshin-client';
import { bunshinCanOpen, bunshinProvisionalTopics, NOAH_BUNSHIN_LIMITS, type BunshinStatementKind } from '@/lib/noah-bunshin';
import { useNoahLocale } from './noah-locale';
import styles from './noah-bunshin-settings.module.css';

const instructions = [
  '分身は、言葉を取り出す時と根拠を選ぶ時に、あなたの言葉を Noah のクラウドの AI に渡します。言葉は暗号で保存します。',
  'お金・契約・取り返しのつかない事は、分身は答えません。いつもあなたに聞きます。',
  '相手は、質問を何回もして、あなたの考えを探れるかもしれません。あなたは、来た質問を全部見られます。',
];
const description = '分身は、あなたが前に話した言葉だけを根拠にして、あなたが招いた人の「進めていい？」に答えます。分身の返事は、あなたの承認ではありません。';
// 材料の種類。まとめて確かめられるのは chat だけ（ほかの人の声が入った物は、1 つずつ）。
const materials = {
  own: { label: '私が書いた・私だけが話した', kind: 'typed', help: '' },
  chat: { label: '私と AI の会話の書き出し', kind: 'conversation',
    help: 'AI の返事は外して、あなたの行だけを貼ってください。印の無い行は、候補にして、あなたにまとめて確かめます。「名前:」や、2 種類以上の番号（「1:」「2:」）で始まる行がある時は、1 つずつ確かめます。' },
  mixed: { label: 'ほかの人の声も入っている', kind: 'transcript',
    help: 'あなたの行の頭に「私:」を付けてください。「名前:」で始まる行は、ほかの人の行として捨てます。印の無い行は、候補にして、あなたに 1 つずつ確かめます。' },
} as const;
const statusMessage = {
  pending: '読んでいます。少し後で、もう一度開いてください。', done: '{n} 個の言葉を取り込みました。',
  failed: '取り込めませんでした。もう一度渡してください。', empty: '決めた言葉が見つかりませんでした。', duplicate: 'この材料は、もう渡してあります。',
} as const;

function stateText(state: string, reason: string | null) {
  if (state === 'on') return '分身は起きています';
  if (state === 'frozen') return '運営が、この分身を止めています';
  if (reason === 'idle') return '7 日間開かれなかったので、分身は休んでいます';
  if (reason === 'panic') return '「鍵を無くした」を押したので、分身は休んでいます';
  return '分身は休んでいます';
}

function toggleAudience(ids: string[], id: string, checked: boolean) {
  return checked ? [...new Set([...ids, id])] : ids.filter((value) => value !== id);
}

// 「私の言葉です」を、会話ごと・日付ごとに 1 回で押す所。違う物だけ、印を外す（W-noah-proxy-3）。
function WordBatches({ rows, disabled, onSend }: {
  rows: CandidateView[]; disabled: boolean; onSend: (confirm: CandidateView[], reject: CandidateView[]) => void;
}) {
  const { t, locale } = useNoahLocale();
  const [by, setBy] = useState<'conversation' | 'day'>('conversation');
  const [removed, setRemoved] = useState<string[]>([]);
  const day = (value: string) => new Date(value + 'T00:00:00Z').toLocaleDateString(locale, { timeZone: 'UTC' });
  return <div className={styles.fields} data-bunshin-batches="">
    <div className={styles.actions}>{([['conversation', '会話ごと'], ['day', '日付ごと']] as const).map(([mode, label]) =>
      <button key={mode} type="button" aria-pressed={by === mode} onClick={() => setBy(mode)}>{t(label)}</button>)}</div>
    <p>{t('違う物だけ、印を外してください。外した物は、使いません。')}</p>
    {bunshinBatches(rows, by).map((group) => {
      const confirm = group.rows.filter((row) => !removed.includes(row.id));
      const reject = group.rows.filter((row) => removed.includes(row.id));
      return <fieldset key={by + group.key} className={styles.fields}>
        <legend>{t(by === 'day' ? '{date} の言葉（{n} 個）' : '{date} までの会話の言葉（{n} 個）', { date: day(group.day), n: group.rows.length.toLocaleString(locale) })}</legend>
        <div className={styles.batch}>{group.rows.map((row) => <label key={row.id} className={styles.check}>
          <input type="checkbox" checked={!removed.includes(row.id)} disabled={disabled}
            onChange={(event) => setRemoved(toggleAudience(removed, row.id, !event.target.checked))} />
          <span>{row.text}{row.reading && <small>{t('読み: {text}', { text: row.reading })}</small>}</span>
        </label>)}</div>
        <button type="button" disabled={disabled} onClick={() => onSend(confirm, reject)}>
          {confirm.length ? t('{n} 個とも、私の言葉です', { n: confirm.length.toLocaleString(locale) }) : t('全部ちがいます')}</button>
      </fieldset>;
    })}
  </div>;
}

export default function NoahBunshinSettings() {
  const { t, locale } = useNoahLocale();
  const { view, pending, error, send } = useBunshin();
  const [consent, setConsent] = useState(false);
  const [inviteLabel, setInviteLabel] = useState('');
  const [invite, setInvite] = useState<{ code: string; expiresAt: number } | null>(null);
  const [code, setCode] = useState('');
  const [pairLabel, setPairLabel] = useState('');
  const [method, setMethod] = useState<keyof typeof materials>('own');
  const [text, setText] = useState('');
  const [recorded, setRecorded] = useState('');
  const [given, setGiven] = useState(false);
  const [kind, setKind] = useState<BunshinStatementKind>('decision');
  const [audience, setAudience] = useState<string[]>([]);
  const [materialConsent, setMaterialConsent] = useState(false);
  const [status, setStatus] = useState<{ key: string; count: number; dropped: number } | null>(null);
  const [words, setWords] = useState<Record<string, unknown>[] | null>(null);
  const [wordsStatus, setWordsStatus] = useState<{ key: string; counts: Record<string, number> } | null>(null);
  const [confirmDetach, setConfirmDetach] = useState(false);
  const [confirmPanic, setConfirmPanic] = useState(false);
  if (!view) return null;
  const { me, limits, pairs } = view;
  const owned = pairs.filter((row) => row.side === 'owner');
  const active = owned.filter((row) => row.state === 'active');
  const formattedDate = (value: number) => bunshinSaidDate(value, locale);
  const timestamp = (value: number) => new Date(value).toLocaleString(locale);
  const formatNumber = (value: number | null) => value === null ? '—' : value.toLocaleString(locale);
  const canSpecify = method === 'own' && Array.from(text.trim()).length >= 8 && Array.from(text.trim()).length <= 300;
  const chosen = audience.filter((id) => active.some((pair) => pair.id === id));
  const needsDate = method !== 'own' && !recorded;
  const dictionary = me?.dictionary;
  const disabled = pending || me?.state === 'frozen';
  const earlyGates = me?.gates?.filter((gate) => gate.earlyAvailable) ?? [];
  const last = me?.lastSource;
  const receipt = status ?? (last ? { key: statusMessage[last.state], count: last.statements, dropped: last.droppedLines } : null);

  async function connect() {
    if (await send({ action: 'accept', code: code.trim(), label: pairLabel.trim() })) {
      setCode('');
      setPairLabel('');
    }
  }

  async function invitePerson() {
    const result = await send({ action: 'invite', label: inviteLabel.trim() });
    const latest = result?.pairs.find((row) => row.side === 'owner' && row.state === 'invited');
    if (result?.inviteCode && latest) {
      setInvite({ code: result.inviteCode, expiresAt: latest.expiresAt });
      setInviteLabel('');
    }
  }

  async function give() {
    const result = await send({ action: 'ingest', kind: materials[method].kind, onlyOwner: method === 'own',
      body: text, ...(canSpecify && given ? { givenKind: kind } : {}), ...(recorded ? { recordedAt: new Date(recorded).getTime() } : {}),
      audience: chosen, consent: true });
    if (!result?.ingest) return;
    const item = result.ingest;
    setStatus({ key: statusMessage[item.state], count: item.statements, dropped: item.droppedLines });
    if (item.state === 'failed') return;
    setText('');
    setRecorded('');
    setGiven(false);
    setMaterialConsent(false);
  }

  async function readWords(file: { text: () => Promise<string> } | undefined) {
    setWordsStatus(null);
    const rows = file ? readBunshinPoints(await file.text().catch(() => '')) : null;
    setWords(rows);
    if (file && !rows) setWordsStatus({ key: '辞書のファイルを確認してください。', counts: {} });
  }

  // 1 回ずつ順に渡す。途中で止まっても、同じファイルを渡し直せば続きから合う。
  async function giveWords() {
    const counts = { added: 0, updated: 0, removed: 0, left: 0 };
    for (const row of words ?? []) {
      const points = (await send({ ...row, action: 'ingest', audience: chosen, consent: true }))?.ingest?.points;
      if (!points) return;
      counts.added += points.added; counts.updated += points.updated; counts.removed += points.removed; counts.left += points.left;
    }
    setWords(null);
    setMaterialConsent(false);
    setWordsStatus({ key: '辞書に合わせました。足した {added}・直した {updated}・使わなくした {removed}・いっぱいで入らなかった {left}', counts });
  }

  // 番号の一覧を空で渡すと、入口は、辞書から来た言葉を全部使わなくする。時刻は、最後に渡した辞書の物を使う（端末の時計に頼らない）。
  async function detachWords() {
    const points = (await send({ action: 'ingest', kind: 'conversation', madeAt: dictionary?.madeAt ?? 0, ids: [], points: [], consent: true }))?.ingest?.points;
    if (!points) return;
    setConfirmDetach(false);
    setWordsStatus({ key: '辞書から来た言葉を、全部外しました（{removed} 個）。', counts: { removed: points.removed } });
  }

  const connectFields = <div className={styles.fields}>
    <label>{t('合言葉')}<input value={code} maxLength={32} autoComplete="off" onChange={(event) => setCode(event.target.value)} /></label>
    <label>{t('呼び名（あなたにだけ見えます）')}<input value={pairLabel} maxLength={limits.labelChars} onChange={(event) => setPairLabel(event.target.value)} /></label>
    <button type="button" disabled={pending || !/^[a-f0-9]{32}$/.test(code.trim()) || !pairLabel.trim()} onClick={() => void connect()}>{t('つながる')}</button>
  </div>;

  function audienceFields(rows: BunshinPairView[], selected: string[], onChange: (id: string, checked: boolean) => void, inactive: boolean) {
    return rows.map((pair) => <label key={pair.id} className={styles.check}>
      <input type="checkbox" checked={selected.includes(pair.id)} disabled={inactive} onChange={(event) => onChange(pair.id, event.target.checked)} />
      {pair.label}
    </label>);
  }

  return <section className={styles.panel} data-noah-bunshin-settings="" aria-labelledby="noah-bunshin-title">
    <h2 id="noah-bunshin-title">{t('分身')}</h2>
    <p>{t(description)}</p>
    {error && <p role="alert" className={styles.error}>{t(error)}</p>}
    {!me ? <>
      <ol>{instructions.map((line) => <li key={line}>{t(line)}</li>)}</ol>
      <label className={styles.check}><input type="checkbox" checked={consent} onChange={(event) => setConsent(event.target.checked)} />{t('上の 3 つを読みました。分身を作ります。')}</label>
      <button type="button" disabled={pending || !consent} onClick={() => void send({ action: 'create', consent: true })}>{t('分身を作る')}</button>
      <details><summary>{t('聞ける人')}</summary>{connectFields}</details>
    </> : <>
      <div className={styles.status}>
        <strong>{t(stateText(me.state, me.restReason))}</strong>
        {me.wordsUntil != null && <p>{t('{date} までの言葉で答えています。', { date: bunshinWordsDate(me.wordsUntil, locale) })}</p>}
        {!me.answerDecided && <p>{t('今は練習中です。分身は予想だけを書き、質問は全部あなたに届きます。')}</p>}
        {me.state !== 'frozen' && <button type="button" disabled={pending}
          onClick={() => void send({ action: me.state === 'on' ? 'rest' : 'wake', revision: me.revision })}>
          {t(me.state === 'on' ? '分身を休ませる' : '分身を起こす')}
        </button>}
      </div>
      <div className={styles.section}>
        <h3>{t('今日の 1 問')}</h3>
        {me.check ? (() => {
          const check = me.check;
          const choices = check.kind === 'aging' ? [['same', '今も同じ'], ['gone', 'もう違う']]
            : [['new', '新しい方'], ['old', '前の方'], ['neither', 'どちらでもない']];
          return <>
            <p>{check.kind === 'aging' ? t('「{text}」（{date}）は、今も同じですか。', { text: check.text, date: formattedDate(check.saidAt) })
              : t('前は「{old}」（{oldDate}）。今回は「{new}」（{newDate}）。今はどちらですか。', {
                old: check.otherText ?? '', oldDate: check.otherSaidAt === null ? '—' : formattedDate(check.otherSaidAt),
                new: check.text, newDate: formattedDate(check.saidAt),
              })}</p>
            <div className={styles.actions}>{choices.map(([answer, label]) => <button key={answer} type="button" disabled={disabled}
              onClick={() => void send({ action: 'check.answer', checkId: check.id, revision: check.revision, answer })}>{t(label)}</button>)}</div>
          </>;
        })() : <button type="button" disabled={disabled} onClick={() => void send({ action: 'check.next' })}>{t('もう 1 問答える')}</button>}
      </div>
      {!!me.candidates.length && <div className={styles.section}>
        <h3>{t('あなたの言葉ですか（{n} 個）', { n: formatNumber(me.candidates.length) })}</h3>
        {me.candidates.some((row) => row.batch) && <WordBatches rows={me.candidates} disabled={disabled}
          onSend={(confirm, reject) => void send({ action: 'statement.batch', confirm: confirm.map(({ id, revision }) => ({ id, revision })),
            reject: reject.map(({ id, revision }) => ({ id, revision })) })} />}
        <ul className={styles.list}>{me.candidates.filter((row) => !row.batch).map((row) => <li key={row.id}>
          <p>{row.text}</p>
          <div className={styles.actions}>{[['confirm', '私の言葉です'], ['reject', 'ちがいます']].map(([op, label]) =>
            <button key={op} type="button" disabled={disabled} onClick={() => void send({ action: 'statement.set', statementId: row.id,
              revision: row.revision, op })}>{t(label)}</button>)}</div>
        </li>)}</ul>
      </div>}
      <div className={styles.section}>
        <h3>{t('今の考えを渡す')}</h3>
        <p>{t('自動ではつながりません。あなたがここに渡した言葉だけが入ります。')}</p>
        <div className={styles.actions}>{(Object.keys(materials) as (keyof typeof materials)[]).map((mode) =>
          <button key={mode} type="button" disabled={disabled} aria-pressed={method === mode} onClick={() => { setMethod(mode); setGiven(false); }}>{t(materials[mode].label)}</button>)}</div>
        {materials[method].help && <p>{t(materials[method].help)}</p>}
        <div className={styles.fields}>
          <label>{t('話した事・決めた事を、ここに貼るか書いてください')}<textarea value={text} maxLength={limits.sourceChars} onChange={(event) => setText(event.target.value)} /></label>
          <label>{t(method === 'own' ? '話した日時（空なら今）' : '話した日時（必ず入れてください）')}<input type="datetime-local" required={method !== 'own'} value={recorded} onChange={(event) => setRecorded(event.target.value)} /></label>
          {method === 'own' && <label className={styles.check}><input type="checkbox" checked={given && canSpecify} disabled={!canSpecify}
            onChange={(event) => setGiven(event.target.checked)} />{t('この文を、そのまま 1 つの言葉として入れる')}</label>}
          {given && canSpecify && <label>{t('決めた事／止める事／好みや考え')}<select value={kind}
            onChange={(event) => setKind(event.target.value as BunshinStatementKind)}>
            {Object.entries(bunshinKindLabel).map(([value, label]) => <option key={value} value={value}>{t(label)}</option>)}
          </select></label>}
          <fieldset><legend>{t('この材料を、根拠に使ってよい相手')}</legend>
            {audienceFields(active, chosen, (id, checked) => setAudience(toggleAudience(chosen, id, checked)), disabled)}
            {!chosen.length && <p>{t('だれも選んでいません。この材料は、だれの質問にも使われません。')}</p>}
          </fieldset>
          <label className={styles.check}><input type="checkbox" checked={materialConsent} onChange={(event) => setMaterialConsent(event.target.checked)} />
            {t('この録音・会話は、入っている人の同意がある物です。')}</label>
          <button type="button" disabled={disabled || !text.trim() || needsDate || !materialConsent} onClick={() => void give()}>{t('分身に渡す')}</button>
          {!!dictionary?.waiting && <p data-bunshin-dictionary-waiting="">{t('辞書の取り込みが途中です。あと {n} 個です。終わるまで、分身は OK を返さずに、あなたに聞きます。同じファイルをもう一度渡すと、終わります。', { n: formatNumber(dictionary.waiting) })}</p>}
          <details><summary>{t('発言の辞書のファイルを渡す')}</summary><div className={styles.fields}>
            <p>{t('辞書を直したら、作り直したファイルを渡してください。直した言葉は直り、辞書に無くなった言葉は使わなくなります。')}</p>
            <label>{t('辞書から作ったファイル')}<input type="file" accept="application/json,.json" disabled={disabled}
              onChange={(event) => void readWords(event.target.files?.[0])} /></label>
            <button type="button" disabled={disabled || !words || !materialConsent} onClick={() => void giveWords()}>{t('辞書のファイルを分身に渡す')}</button>
            {!!(dictionary?.count || dictionary?.waiting) && <button type="button" disabled={disabled} onClick={() => setConfirmDetach(true)}>{t('辞書から来た言葉を全部外す')}</button>}
            {confirmDetach && <fieldset className={styles.fields} aria-label={t('辞書から来た言葉を全部外す')}>
              <p>{t('辞書から来た言葉を、全部使わなくします。辞書そのものは変わりません。もう一度使うには、辞書のファイルを渡し直します。')}</p>
              <div className={styles.actions}>
                <button type="button" disabled={disabled} onClick={() => void detachWords()}>{t('全部外す')}</button>
                <button type="button" disabled={pending} onClick={() => setConfirmDetach(false)}>{t('やめる')}</button>
              </div>
            </fieldset>}
            <div aria-live="polite">{wordsStatus && <p>{t(wordsStatus.key, Object.fromEntries(
              Object.entries(wordsStatus.counts).map(([name, value]) => [name, formatNumber(value)])))}</p>}</div>
          </div></details>
        </div>
        <div aria-live="polite">{receipt && <><p>{t(receipt.key, { n: formatNumber(receipt.count) })}</p>
          {!!receipt.dropped && <p>{t('ほかの人の行を {n} 行、捨てました。', { n: formatNumber(receipt.dropped) })}</p>}</>}</div>
      </div>
      <div className={styles.section}>
        <h3>{t('聞ける人')}</h3>
        <div className={styles.fields}>
          <label>{t('呼び名（あなたにだけ見えます）')}<input value={inviteLabel} maxLength={limits.labelChars} onChange={(event) => setInviteLabel(event.target.value)} /></label>
          <button type="button" disabled={disabled || !inviteLabel.trim()} onClick={() => void invitePerson()}>{t('合言葉を作る')}</button>
        </div>
        <div aria-live="polite">{invite && <><code>{invite.code}</code><p>{t('この合言葉を、相手に伝えてください。1 回だけ使えます。{time} まで使えます。この画面を閉じると、もう見られません。', { time: timestamp(invite.expiresAt) })}</p></>}</div>
        <ul className={styles.list}>{owned.map((pair) => <li key={pair.id}>
          <span>{t('{label}　{time} まで', { label: pair.label, time: timestamp(pair.expiresAt) })}</span>
          {pair.state === 'invited' && <p>{t('合言葉を待っています（{time} まで）', { time: timestamp(pair.expiresAt) })}</p>}
          <button type="button" disabled={disabled} onClick={() => void send({ action: 'pair.end', pairId: pair.id, revision: pair.revision })}>{t('終える')}</button>
        </li>)}</ul>
        {connectFields}
      </div>
      <div className={styles.section}>
        <h3>{t('分身が持っている言葉')}</h3>
        <p>{t('使える {active}・保留 {held}・古くなりかけ {aging}・古い {stale}', Object.fromEntries(
          Object.entries(me.counts).map(([name, value]) => [name, formatNumber(value)])))}</p>
        <ul className={styles.list}>{me.statements.map((row) => <li key={row.id}>
          <p>{row.text}</p><p>{t(bunshinKindLabel[row.kind])} ・ {formattedDate(row.saidAt)} ・ {t(bunshinFreshnessLabel[row.freshness])}</p>
          {row.privateForced ? <>
            <p>{t('この言葉は、だれの質問にも使いません。')}</p>
            <button type="button" disabled={disabled} onClick={() => void send({ action: 'statement.set', statementId: row.id,
              revision: row.revision, op: 'share', allowPrivate: true, audience: row.audience })}>{t('使ってよいことにする')}</button>
          </> : <fieldset><legend>{t('使ってよい相手')}</legend>
            {audienceFields(active, row.audience, (id, checked) => void send({ action: 'statement.set', statementId: row.id,
              revision: row.revision, op: 'share', audience: toggleAudience(row.audience.filter((item) => active.some((pair) => pair.id === item)), id, checked) }), disabled)}
          </fieldset>}
          {row.dictionary && <p>{t('辞書から来た言葉です。直す・消すのは、辞書の側でします。')}</p>}
          <button type="button" disabled={disabled} onClick={() => void send({ action: 'statement.set', statementId: row.id,
            revision: row.revision, op: row.dictionary ? 'reject' : 'withdraw' })}>{t(row.dictionary ? '私の言葉ではない' : '取り下げる')}</button>
        </li>)}</ul>
      </div>
      <div className={styles.section}>
        <h3>{t('当たりの数')}</h3>
        {me.answerAvailable && <>
          <label className={styles.check}>
            <input type="checkbox" checked={me.answerDecided ?? false} disabled={disabled}
              onChange={(event) => void send({ action: 'settings', revision: me.revision, answerDecided: event.target.checked })} />
            {t('前に決めた事を、分身が返す')}
          </label>
          <form className={styles.fields} onSubmit={(event) => {
            event.preventDefault();
            const minRate = Number(new FormData(event.currentTarget).get('minRate'));
            void send({ action: 'settings', revision: me.revision, minRate });
          }}>
            <label>{t('開けてよい線（%）')}<input key={me.minRate} name="minRate" type="number" required
              min={NOAH_BUNSHIN_LIMITS.minRateFloor} max={100} defaultValue={me.minRate} disabled={disabled} /></label>
            <button type="submit" disabled={disabled}>{t('保存')}</button>
          </form>
          {me.provisionalAvailable && <>
            <label className={styles.check}><input type="checkbox" checked={me.answerProvisional ?? false} disabled={disabled || !me.answerDecided}
              onChange={(event) => void send({ action: 'settings', revision: me.revision, answerProvisional: event.target.checked })} />
              {t('仮の OK を、分身が返す')}
            </label>
            <form className={styles.fields} onSubmit={(event) => {
              event.preventDefault();
              const hours = Number(new FormData(event.currentTarget).get('revokeHours'));
              void send({ action: 'settings', revision: me.revision, revokeWindowMs: hours * NOAH_BUNSHIN_LIMITS.revokeWindowMinMs });
            }}>
              <label>{t('取り消しの時間（時間）')}<input key={me.revokeWindowMs} name="revokeHours" type="number" min={1}
                max={NOAH_BUNSHIN_LIMITS.revokeWindowMaxMs / NOAH_BUNSHIN_LIMITS.revokeWindowMinMs} required disabled={disabled}
                defaultValue={(me.revokeWindowMs ?? NOAH_BUNSHIN_LIMITS.revokeWindowMs) / NOAH_BUNSHIN_LIMITS.revokeWindowMinMs} /></label>
              <button type="submit" disabled={disabled}>{t('保存')}</button>
            </form>
            {earlyGates.length > 0 && <div className={styles.fields} data-bunshin-early="">
              <p>{t('次のボタンを押すと、「{work}」と「{plan}」だけは、初めから仮の OK を返せます。同時に開くのは 1 件までです。あなたが 1 回取り消すと、自動で閉じます。',
                { work: t(bunshinTopicLabel.work), plan: t(bunshinTopicLabel.plan) })}</p>
              <button type="button" disabled={disabled} onClick={async () => {
                for (const gate of earlyGates) {
                  if (!await send({ action: 'gate', which: 'provisional', topic: gate.topic, revision: gate.revision, open: true, early: true })) break;
                }
              }}>{t('取り消せるなら、多分 OK を返してよい')}</button>
            </div>}
          </>}
          {me.gates?.map((row) => {
            const options = me.provisionalAvailable && bunshinProvisionalTopics.some((topic) => topic === row.topic)
              ? ['decided', 'provisional'] as const : ['decided'] as const;
            return options.map((which) => {
              const rate = me.rates.find((item) => item.topic === row.topic)?.[which] ?? { samples: 0, hits: 0, rate: null };
              const needed = which === 'decided' ? NOAH_BUNSHIN_LIMITS.samplesDecided : NOAH_BUNSHIN_LIMITS.samplesProvisional;
              const missing = Math.max(0, needed - rate.samples);
              const canOpen = bunshinCanOpen(rate, me.minRate, needed);
              const reason = which === 'decided' ? row.decidedReason : row.provisionalReason;
              const title = which === 'decided' ? '{topic}: 前に決めた事を返す' : '{topic}: 仮の OK を返す';
              return <div key={row.topic + ':' + which}>
                <label className={styles.check}><input type="checkbox" checked={row[which] ?? false} disabled={disabled || (!row[which] && !canOpen)}
                  onChange={(event) => void send({ action: 'gate', which, topic: row.topic, revision: row.revision, open: event.target.checked })} />
                  {t(title, { topic: t(bunshinTopicLabel[row.topic]) })}
                </label>
                <p>{t('{hits}／{samples} 件', { hits: formatNumber(rate.hits), samples: formatNumber(rate.samples) })}
                  {missing > 0 ? ' ・ ' + t('あと {n} 件', { n: formatNumber(missing) })
                    : !canOpen ? ' ・ ' + t('当たりの線に届いていません。') : ''}</p>
                {which === 'provisional' && row.early && <p>{t('あなたが初めから開けています。1 回取り消すと、自動で閉じます。')}</p>}
                {reason === 'auto_miss' && <p>{t('外れが続いたので、閉じました。中身を見てから、開け直してください。')}</p>}
                {reason === 'auto_undo' && <p>{t('「戻せませんでした」があったので、閉じました。')}</p>}
                {reason === 'owner' && <p>{t('本人が閉じています。')}</p>}
              </div>;
            });
          })}
        </>}
        <button type="button" disabled={disabled} onClick={() => setConfirmPanic(true)}>{t('鍵を無くした')}</button>
        {confirmPanic && <fieldset className={styles.fields} aria-label={t('鍵を無くした')}>
          <p>{t('分身を休ませ、開いている仮の OK を全部取り消し、全部の相手とのつながりを終えます。')}</p>
          <p>{t('本当に実行しますか。相手を招き直すまで、分身は使えません。')}</p>
          <div className={styles.actions}>
            <button type="button" disabled={disabled} onClick={async () => {
              if (await send({ action: 'panic', revision: me.revision })) setConfirmPanic(false);
            }}>{t('鍵を無くした')}</button>
            <button type="button" disabled={pending} onClick={() => setConfirmPanic(false)}>{t('やめる')}</button>
          </div>
        </fieldset>}
        {me.rates.map((row) => <p key={row.topic}>{t('{topic}　前に決めた事: {rate}%（{hits}／{samples} 件）　仮の OK: {rate2}%（{hits2}／{samples2} 件）　聞きすぎ {overAsk} 件', {
          topic: t(bunshinTopicLabel[row.topic]), rate: formatNumber(row.decided.rate), hits: formatNumber(row.decided.hits),
          samples: formatNumber(row.decided.samples), rate2: formatNumber(row.provisional.rate), hits2: formatNumber(row.provisional.hits),
          samples2: formatNumber(row.provisional.samples), overAsk: formatNumber(row.overAsk),
        })}</p>)}
      </div>
      <div className={styles.section}>
        <h3>{t('取り込みの速さ')}</h3>
        <p>{t('渡してから使えるまで: 真ん中 {median}・遅い時 {p95}（直近 {n} 件）', {
          median: me.lag.medianMs === null ? '—' : new Intl.NumberFormat(locale, { style: 'unit', unit: 'second' }).format(me.lag.medianMs / 1_000),
          p95: me.lag.p95Ms === null ? '—' : new Intl.NumberFormat(locale, { style: 'unit', unit: 'second' }).format(me.lag.p95Ms / 1_000),
          n: formatNumber(me.lag.count),
        })}</p>
      </div>
    </>}
  </section>;
}
