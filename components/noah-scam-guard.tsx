'use client';

import Link from 'next/link';
import { useCallback, useEffect, useRef, useState } from 'react';
import { assessScam, guardNotices, situations, type ScamReport, type Situation } from '@/lib/noah-scam-guard';
import type { GuardPair, GuardPush, GuardView } from '@/lib/noah-scam-guard-api';
import { OWNER_SCOPE_HEADER } from '@/lib/owner-intent';
import ui from './noah-trust-settings.module.css';
import css from './noah-scam-guard.module.css';

const endpoint = '/api/noah/scam-guard';
const direct = '急ぐときは返事を待たず、いつもの番号に電話してください。';
const help = '怪しい連絡があり、相談したいです。いつもの番号に電話をお願いします。';
const date = (at: number) => new Date(at).toLocaleString('ja-JP');
const headings = {
  stop: 'いったん止めてください',
  check: '別の方法で確認してください',
  uncertain: 'この情報だけでは判断できません',
  tooLong: '16,000文字以内に分けて確認してください',
};

function Result({ report }: { report: ScamReport }) {
  const result = useRef<HTMLDivElement>(null);
  useEffect(() => { result.current?.scrollIntoView({ block: 'nearest' }); }, [report]);
  return <div data-eye-lock="caution" ref={result} className={css.result + (report.level === 'stop' ? ' ' + css.stop : '')} role="alert">
    <h3>{headings[report.level]}</h3>
    {report.level === 'stop' && <p>送金・返信・画面共有は中止。リンクは開かず、通話中なら切ってください。</p>}
    {!!report.signs.length && <ul>{report.signs.map(k => <li key={k}>{guardNotices[k]}</li>)}</ul>}
    {report.cautions.map(note => <p key={note}>{note}</p>)}
    <p>判定には見落としがあります。相手が教えた連絡先を使わず、以前から知っている番号や公式窓口で確かめてください。</p>
    {report.signs.includes('sent') && <p><strong>すぐに銀行・カード会社や利用先の公式窓口へ連絡してください。</strong>やり取りを残し、日本の警察相談は #9110 へ。</p>}
  </div>;
}

function Recent({ pair }: { pair: GuardPair }) {
  const item = pair.latest;
  if (!item) return null;
  return <p><strong>{guardNotices[item.kind]}</strong><br />{date(item.at)}<br />
    {item.earlier.map(other => <span key={other.kind}>{guardNotices[other.kind]}（{date(other.at)}）<br /></span>)}
    {item.seen ? '確認済み ' + date(item.seen) : 'まだ確認されていません'}</p>;
}

type Action = Record<string, string | number>;
export default function NoahScamGuard({ inbox = false, offline = false }: { inbox?: boolean; offline?: boolean }) {
  const [view, setView] = useState<GuardView | null>(null);
  const [busy, setBusy] = useState(false), [status, setStatus] = useState(''), [problem, setProblem] = useState('');
  const [text, setText] = useState(''), [context, setContext] = useState<Situation[]>([]);
  const [report, setReport] = useState<ScamReport | null>(null);
  const [open, setOpen] = useState(false), [known, setKnown] = useState(false);
  const [code, setCode] = useState(''), [label, setLabel] = useState(''), [check, setCheck] = useState('');
  const request = useRef(0);
  const lastIdentity = useRef<string | null>(null);
  const clearPrivate = useCallback(() => {
    setText(''); setContext([]); setReport(null); setCode(''); setLabel(''); setCheck(''); setStatus(''); setOpen(false);
  }, []);
  const read = useCallback(async () => {
    const n = ++request.current;
    try {
      const response = await fetch(endpoint, { cache: 'no-store', signal: AbortSignal.timeout(10000) });
      const next = await response.json() as GuardView;
      if (n !== request.current) return;
      if (!response.ok || !next.ownerScope || !Array.isArray(next.watching)) {
        if (response.status === 401) {
          if (lastIdentity.current && lastIdentity.current !== 'anonymous') clearPrivate();
          lastIdentity.current = 'anonymous';
          setKnown(false);
        }
        setView(null);
        setProblem(response.status === 401 ? '連絡の設定にはサインインが必要です。' : '連絡設定を確認できません。');
        return;
      }
      const identity = next.ownerScope + '/' + (next.received?.key ?? '') + '/' + !!next.received?.active;
      if (lastIdentity.current !== null && lastIdentity.current !== identity) {
        if (lastIdentity.current.startsWith(next.ownerScope + '/')) {
          // 同じ人で、連絡先だけが変わった（相手が解除した時など）。判定の途中の文と結果を消さず、電話を勧める。照合の入力だけ消す。
          setCode(''); setLabel(''); setCheck('');
          setStatus('連絡先が変わりました。自動連絡はしていません。いつもの番号で直接連絡してください。');
        } else {
          clearPrivate();
          setStatus('アカウントか連絡先が変わりました。新しく入力してください。');
        }
      }
      lastIdentity.current = identity;
      setKnown(!!next.received?.active);
      setProblem(''); setView(next);
    } catch {
      if (n === request.current) { setView(null); setProblem('通信できません。端末での確認だけ行えます。'); }
    }
  }, [clearPrivate]);
  useEffect(() => {
    if (offline) return;
    const start = request.current;
    const refresh = () => { if (!document.hidden) void read(); };
    const id = setTimeout(refresh, 0);
    window.addEventListener('focus', refresh);
    document.addEventListener('visibilitychange', refresh);
    return () => {
      clearTimeout(id); request.current = start + 1;
      window.removeEventListener('focus', refresh);
      document.removeEventListener('visibilitychange', refresh);
    };
  }, [offline, read]);

  const pair = view?.received;
  async function change(body: Action) {
    if (!view || busy || offline) return;
    request.current++;
    setBusy(true); setStatus(body.action === 'alert' ? '連絡を試みています。' : '');
    try {
      const response = await fetch(endpoint, {
        method: 'POST', headers: { 'Content-Type': 'application/json', [OWNER_SCOPE_HEADER]: view.ownerScope },
        body: JSON.stringify(body), signal: AbortSignal.timeout(15000),
      });
      const result = await response.json() as { error?: string; recorded?: boolean; pending?: boolean; push?: GuardPush };
      if (!response.ok) {
        setStatus((result.error || '操作を確認できません。') + (body.action === 'alert' ? ' 直接連絡してください。' : ''));
      } else if (body.action === 'alert') {
        setStatus(result.recorded && result.push === 'failed' ? '相手のNoahには残りました。携帯の通知は出せませんでした。電話してください。'
          : result.recorded && result.push === 'held' ? '相手のNoahに記録しました。続けての連絡なので、携帯の通知は重ねていません。急ぐときは電話してください。'
          : result.recorded ? '相手のNoahに記録しました。端末への到着は未確認です。'
          : result.pending ? '未確認の連絡があるため、重ねて通知していません。急ぐときは電話してください。' : '記録を確認できません。');
      } else {
        if (body.action === 'accept' || body.action === 'leave') { clearPrivate(); lastIdentity.current = null; }
        setCode(''); setLabel(''); setCheck('');
        setStatus(body.action === 'accept' ? '自動連絡を開始しました。連絡テストで確認してください。'
          : body.action === 'invite' ? '招待を作りました。下の照合番号を相手に伝えてください。'
          : body.action === 'seen' ? '確認済みにしました。' : '連絡設定を解除しました。');
      }
    } catch { setStatus('結果を確認できません。いつもの番号で直接連絡してください。'); }
    finally { await read(); setBusy(false); }
  }
  const reload = <button type="button" disabled={busy} onClick={() => void read()}>連絡状況を更新</button>;
  const message = <>{status && <output>{status}</output>}{problem && <p className={ui.note}>{problem}</p>}</>;
  const contacts = view?.watching.filter(p => !inbox || (p.latest && !p.latest.seen)) ?? [];
  const rows = contacts.map(p => <section key={p.key}>
    <h3>{p.label}さん {p.active ? '' : !p.expired ? 'の同意待ち' : 'の招待は期限切れ'}</h3>
    {!inbox && <p>照合番号 <code>{p.check}</code> {p.active ? '・連絡中' : '・期限 ' + date(p.expires)}</p>}
    <Recent pair={p} />
    {p.latest && !p.latest.seen && <p>いつもの連絡先で本人に確認してください。</p>}
    <div className={ui.actions}>
      {p.latest && !p.latest.seen && <button className={css.primary} disabled={busy} onClick={() => void change({ action: 'seen', id: p.id, key: p.key, at: p.latest!.at })}>確認したことを伝える</button>}
      {!inbox && <button disabled={busy} onClick={() => void change({ action: 'remove', id: p.id, key: p.key })}>{p.active ? '受け取りをやめる' : '招待を取り消す'}</button>}
    </div>
  </section>);
  function resetReport() { setReport(null); setStatus(''); }
  function inspect() {
    const next = assessScam(text, context);
    setReport(next); setStatus('');
    if (next.level === 'stop') {
      if (pair?.active) void change({ action: 'alert', key: pair.key, kind: next.signs[0] });
      else setStatus('この確認では連絡を送っていません。' + direct);
    }
  }
  async function share() {
    try {
      if (navigator.share) await navigator.share({ text: help });
      else { await navigator.clipboard.writeText(help); setStatus('相談文をコピーしました。信頼できる人に送ってください。'); }
    } catch { setStatus('送信を確認できません。次の文を直接伝えてください。' + help); }
  }

  const checker = <>
    <p>お金を払う前、返信する前に。受け取った文や電話で言われたことを、この端末だけで調べます。</p>
    <label>気になる内容
      <textarea autoComplete="off" spellCheck={false} placeholder="例　還付金があるのでATMに行ってと言われた" value={text}
        onChange={e => { setText(e.target.value); resetReport(); }} />
    </label>
    <small>氏名・口座番号・認証コードは伏せてください。下の項目だけでも確認できます。</small>
    <div className={ui.actions}>
      {(Object.keys(situations) as Situation[]).map(item => <button key={item} aria-pressed={context.includes(item)}
        onClick={() => { resetReport(); setContext(current => current.includes(item) ? current.filter(k => k !== item) : [...current, item]); }}>{situations[item]}</button>)}
    </div>
    {pair?.active ? <p>「いったん止めてください」のときは、照合番号 <code>{pair.check}</code> の相手に種類と時刻だけ自動で知らせます。</p>
      : !view && problem && !offline ? <p className={ui.note}>連絡の設定を確認できません。判定だけ行います。知らせたい時は、いつもの番号で直接連絡してください。</p>
      : <p className={ui.note}>自動連絡はオフです。判定だけでは誰にも連絡しません。</p>}
    <div className={ui.actions}>
      <button className={css.primary + ' ' + css.main} disabled={busy || (!text.trim() && !context.length)} onClick={inspect}>確認する</button>
      <button onClick={() => { resetReport(); setText(''); setContext([]); }}>消す</button>
    </div>
    {report && <Result report={report} />}
    {message}
    <div className={ui.actions}>
      {pair?.active && <button disabled={busy} onClick={() => void change({ action: 'alert', key: pair.key, kind: 'help' })}>今すぐ相談を知らせる</button>}
      <button onClick={() => void share()}>相談文を共有・コピー</button>
    </div>
    <small>{direct}共有する文は「{help}」のみです。</small>
    <details><summary>すでに払った・情報を渡したとき</summary>
      <p>追加の支払いを止め、銀行やカード会社に公式窓口からすぐに連絡してください。相手とのやり取りや振込記録を残してください。</p>
      <p>パスワードを渡した場合は、信頼できる別の端末から公式サービスで変更してください。日本の警察相談は #9110 です。</p>
    </details>
  </>;
  if (inbox) {
    // 設定が済んだ人（連絡する相手がいる人）にだけ出す。一度分かった後と開いた後は、通信が切れても、入口・判定・電話の案内を消さない。
    const ready = !!pair?.active || known || open;
    if (!rows.length && !status && !ready) return null;
    return <section data-eye-lock="caution" className={ui.panel + ' ' + css.guard + (ready ? ' ' + css.large : '')} lang="ja">
      {(rows.length > 0 || !ready) && <><h2>大切な人からの連絡</h2>{rows}</>}
      {ready && <>
        <h2>詐欺チェック</h2>
        <button type="button" className={css.primary + ' ' + css.start} aria-expanded={open} onClick={() => setOpen(!open)}>怪しい連絡が来た</button>
        {open && checker}
      </>}
      {!open && message}{reload}<Link href="/noah/preferences?guard=1">詐欺チェックの設定</Link>
    </section>;
  }

  return <section data-eye-lock="caution" className={ui.panel + ' ' + css.guard} aria-labelledby="scam-title" lang="ja">
    <h2 id="scam-title">詐欺チェック</h2>
    {checker}
    {!offline && <section>
      <h3>大切な人への連絡</h3>
      <p>自分専用のブラウザで設定してください。アカウント登録なしで使う場合、ブラウザを変えたりサイトのデータを消したりすると再設定が必要です。</p>
      {pair && (pair.active ? <>
        <Recent pair={pair} />
        <div className={ui.actions}>
          <button disabled={busy} onClick={() => void change({ action: 'alert', key: pair.key, kind: 'test' })}>連絡テスト</button>
          <button disabled={busy} onClick={() => void change({ action: 'leave', key: pair.key })}>自動連絡を解除</button>
        </div>
      </> : <>
        {!pair.expired ? <>
          <p>招待が来ています。いつもの電話や対面で、信頼できる相手の画面にある照合番号を聞いてください。知らない人の招待は断ってください。</p>
          <label>照合番号（英数字10文字）<input value={check} autoComplete="off" onChange={e => setCheck(e.target.value.trim().toUpperCase())} /></label>
          <p>同意すると、強い危険を検知したときと相談・テストを押したとき、相手に種類と時刻を知らせます。入力内容は送らず、いつでも解除できます。</p>
          <button disabled={busy || !/^[0-9A-F]{10}$/.test(check)} onClick={() => void change({ action: 'accept', key: pair.key, check })}>同意して自動連絡を始める</button>
        </> : <p>招待の期限が切れました。</p>}
        <button disabled={busy} onClick={() => void change({ action: 'leave', key: pair.key })}>招待を断る</button>
      </>)}
      {view && !pair && <>
        <p>連絡したい相手に自分の受取番号を伝え、招待を作ってもらってから「連絡状況を更新」を押してください。</p>
        <code>{view.code}</code>
        <div className={ui.actions}><button onClick={async () => {
          try { await navigator.clipboard.writeText(view.code); setStatus('受取番号をコピーしました。'); }
          catch { setStatus('受取番号を選択してコピーしてください。'); }
        }}>受取番号をコピー</button></div>
      </>}
      {reload}
      {view && <details><summary>私が連絡を受け取る</summary>
        <p>大切な人の受取番号を入力して招待します。1人ずつ設定してください。照合番号はいつもの電話や対面で本人だけに伝えてください。</p>
        <label>相手の受取番号<input value={code} onChange={e => setCode(e.target.value.trim().toLowerCase())} autoComplete="off" /></label>
        <label>自分だけに見える呼び名<input maxLength={20} value={label} onChange={e => setLabel(e.target.value)} placeholder="例　お母さん" /></label>
        <button disabled={busy || !label.trim() || !/^[0-9a-f]{32}$/.test(code)} onClick={() => void change({ action: 'invite', code, label })}>招待する（24時間有効）</button>
        <p>連絡は「実行中」に表示されます。下の「画面外通知」で端末の通知を有効にし、テストで確かめてください。</p>
      </details>}
      {rows}
    </section>}
  </section>;
}
