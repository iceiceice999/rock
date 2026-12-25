'use client';

import { useState } from 'react';
import { bunshinFreshnessLabel, bunshinKindLabel, bunshinTopicLabel, useBunshin, type BunshinPairView } from '@/lib/noah-bunshin-client';
import { bunshinCanOpen, bunshinProvisionalTopics, NOAH_BUNSHIN_LIMITS, type BunshinStatementKind } from '@/lib/noah-bunshin';
import { useNoahLocale } from './noah-locale';
import styles from './noah-bunshin-settings.module.css';

const instructions = [
  '分身は、言葉を取り出す時と根拠を選ぶ時に、あなたの言葉を Noah のクラウドの AI に渡します。言葉は暗号で保存します。',
  'お金・契約・取り返しのつかない事は、分身は答えません。いつもあなたに聞きます。',
  '相手は、質問を何回もして、あなたの考えを探れるかもしれません。あなたは、来た質問を全部見られます。',
];
const description = '分身は、あなたが前に話した言葉だけを根拠にして、あなたが招いた人の「進めていい？」に答えます。分身の返事は、あなたの承認ではありません。';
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

export default function NoahBunshinSettings() {
  const { t, locale } = useNoahLocale();
  const { view, pending, error, send } = useBunshin();
  const [consent, setConsent] = useState(false);
  const [inviteLabel, setInviteLabel] = useState('');
  const [invite, setInvite] = useState<{ code: string; expiresAt: number } | null>(null);
  const [code, setCode] = useState('');
  const [pairLabel, setPairLabel] = useState('');
  const [method, setMethod] = useState<'own' | 'mixed'>('own');
  const [text, setText] = useState('');
  const [recorded, setRecorded] = useState('');
  const [given, setGiven] = useState(false);
  const [kind, setKind] = useState<BunshinStatementKind>('decision');
  const [audience, setAudience] = useState<string[]>([]);
  const [materialConsent, setMaterialConsent] = useState(false);
  const [status, setStatus] = useState<{ key: string; count: number; dropped: number } | null>(null);
  const [confirmPanic, setConfirmPanic] = useState(false);
  if (!view) return null;
  const { me, limits, pairs } = view;
  const owned = pairs.filter((row) => row.side === 'owner');
  const active = owned.filter((row) => row.state === 'active');
  const formattedDate = (value: number) => new Date(value).toLocaleDateString(locale);
  const timestamp = (value: number) => new Date(value).toLocaleString(locale);
  const formatNumber = (value: number | null) => value === null ? '—' : value.toLocaleString(locale);
  const canSpecify = method === 'own' && Array.from(text.trim()).length >= 8 && Array.from(text.trim()).length <= 300;
  const chosen = audience.filter((id) => active.some((pair) => pair.id === id));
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
    const result = await send({ action: 'ingest', kind: method === 'own' ? 'typed' : 'transcript', onlyOwner: method === 'own',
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
        <ul className={styles.list}>{me.candidates.map((row) => <li key={row.id}>
          <p>{row.text}</p>
          <div className={styles.actions}>{[['confirm', '私の言葉です'], ['reject', 'ちがいます']].map(([op, label]) =>
            <button key={op} type="button" disabled={disabled} onClick={() => void send({ action: 'statement.set', statementId: row.id,
              revision: row.revision, op })}>{t(label)}</button>)}</div>
        </li>)}</ul>
      </div>}
      <div className={styles.section}>
        <h3>{t('今の考えを渡す')}</h3>
        <div className={styles.actions}>{([['own', '私が書いた・私だけが話した'], ['mixed', 'ほかの人の声も入っている']] as const).map(([mode, label]) =>
          <button key={mode} type="button" disabled={disabled} aria-pressed={method === mode} onClick={() => { setMethod(mode); setGiven(false); }}>{t(label)}</button>)}</div>
        {method === 'mixed' && <p>{t('あなたの行の頭に「私:」を付けてください。「名前:」で始まる行は、ほかの人の行として捨てます。印の無い行は、候補にして、あなたに 1 つずつ確かめます。')}</p>}
        <div className={styles.fields}>
          <label>{t('話した事・決めた事を、ここに貼るか書いてください')}<textarea value={text} maxLength={limits.sourceChars} onChange={(event) => setText(event.target.value)} /></label>
          <label>{t('話した日時（空なら今）')}<input type="datetime-local" value={recorded} onChange={(event) => setRecorded(event.target.value)} /></label>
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
          <button type="button" disabled={disabled || !text.trim() || !materialConsent} onClick={() => void give()}>{t('分身に渡す')}</button>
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
          <button type="button" disabled={disabled} onClick={() => void send({ action: 'statement.set', statementId: row.id,
            revision: row.revision, op: 'withdraw' })}>{t('取り下げる')}</button>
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
              <p>{t('当たりの件数がたまる前でも、「{work}」と「{plan}」だけ、仮の OK を返します。同時に開くのは 1 件までです。あなたが 1 回取り消すと、自動で閉じます。',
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
                {which === 'provisional' && row.early && <p>{t('あなたが先に開けています。1 回取り消すと、自動で閉じます。')}</p>}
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
