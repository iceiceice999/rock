'use client';

import { useEffect, useState } from 'react';
import { noahAgentSlot, NOAH_COMPANION_SLOT } from '@/lib/noah-worn-character';
import { useNoahLocale } from './noah-locale';
import { loadNoahWorn } from './use-noah-worn';
import {
  NOAH_CHARACTERS_API, noahClosetNotice, noahOddsPercent, noahPuzzleDaysLeft, noahPuzzleHeld, noahPuzzleTiles, noahPuzzleWhole, noahStars, readNoahCloset,
  type NoahCloset, type NoahClosetCharacter, type NoahClosetNotice,
} from './noah-character-view';
import styles from './noah-profile.module.css';

async function loadCloset(signal?: AbortSignal) {
  const response = await fetch(NOAH_CHARACTERS_API, { cache: 'no-store', signal });
  return response.ok ? readNoahCloset(await response.json()) : null;
}

async function post(action: string, input: Record<string, unknown> = {}) {
  const response = await fetch(NOAH_CHARACTERS_API, {
    method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ action, ...input }),
  });
  return { status: response.status, result: await response.json().catch(() => null) as unknown };
}

/** 届いた券を受け取る。受け取れない時は、何も言わずに、次に開いた時にまた試す。 */
async function claimTickets() {
  try {
    const { status, result } = await post('tickets.claim');
    return { notice: noahClosetNotice('tickets.claim', status, result, new Map()), closet: await loadCloset() };
  } catch { return null; }
}

/**
 * 絵の箱。絵は <img>（名前を alt に）。絵のファイルが無い・読めない時は、絵を外して、今までの塗った箱と星だけにする。
 */
function Face({ character }: { character: NoahClosetCharacter }) {
  const { t } = useNoahLocale();
  const [failed, setFailed] = useState(false);
  return <span className={styles.closetFace}>
    {/* oxlint-disable-next-line next/no-img-element -- 絵は public/ の大きさを直した WebP。読めない時に外して塗った箱へ戻すため、素の img を使う。 */}
    {character.image && !failed && <img src={character.image} alt={t(character.name)} width={48} height={48} onError={() => setFailed(true)}/>}
    {character.track === 'egg' ? <span aria-hidden="true">{noahStars(character.rarity)}</span> : null}
  </span>;
}

/**
 * 毎日のパズルの 3 × 3。持っているピースは、1 枚の絵を background-size: 300% で 9 つに切った 1 つ（ピースごとのファイルは作らない）。
 * 持っていないピースは、今までの空の箱。9 枚そろったら、切れ目の無い 1 枚の絵（alt はキャラクターの名前）。
 * 絵は隠した <img> で 1 回だけ読み、読めた時だけ切り出しを使う。読めない時は、番号つきの塗った箱のまま。
 */
function PuzzleBoard({ character, pieces, completed }: { character: NoahClosetCharacter; pieces: number; completed: boolean }) {
  const { t } = useNoahLocale();
  const [picture, setPicture] = useState<'wait' | 'ok' | 'bad'>('wait');
  const tiles = noahPuzzleTiles(pieces);
  const ready = Boolean(character.image) && picture === 'ok';
  const whole = ready && noahPuzzleWhole(pieces, completed);
  return <>
    {/* oxlint-disable-next-line next/no-img-element -- 同じ絵を 1 回だけ読み、読めたかで切り出しを使うかを決めるため、素の img を使う。 */}
    {character.image && picture !== 'bad' && <img className={styles.puzzleWhole} src={character.image} alt={t(character.name)} width={512} height={512}
      hidden={!whole} onLoad={() => setPicture('ok')} onError={() => setPicture('bad')}/>}
    {!whole && <ol className={styles.puzzleGrid}>
      {tiles.map(tile => <li key={tile.number} data-held={tile.held || undefined} data-picture={(tile.held && ready) || undefined}
        aria-label={t(tile.held ? 'ピース{number}' : 'ピース{number}（まだ）', { number: tile.number })}
        style={tile.held && ready ? { backgroundImage: `url(${character.image})`, backgroundPosition: tile.position } : undefined}>
        <span aria-hidden="true">{tile.number}</span>
      </li>)}
    </ol>}
  </>;
}

/**
 * キャラクターのたまごと毎日のパズル（作業票 281 の 2.5）。相棒のページ（NoahCompanionProfile）の中に置く。
 * 入口を 1 回だけ呼び、open が true でない時（設定 NOAH_CHARACTERS が閉じている・サインインしていない・壊れた答え）は何も描かない。
 */
export default function NoahCharacterCloset() {
  const { t, locale } = useNoahLocale();
  const [closet, setCloset] = useState<NoahCloset | null>(null);
  const [now, setNow] = useState(0);
  const [busy, setBusy] = useState<string | null>(null);
  const [notice, setNotice] = useState<NoahClosetNotice | null>(null);
  const [agentKey, setAgentKey] = useState('');

  useEffect(() => {
    const controller = new AbortController();
    void loadCloset(controller.signal)
      .then(async data => {
        if (controller.signal.aborted) return;
        setCloset(data);
        setNow(Date.now());
        if (!data?.gifts) return;
        // 券を足している間は、ほかの操作を待たせる（枚数の表示が古い答えに戻らない）。
        setBusy('tickets.claim');
        const claimed = await claimTickets();
        if (controller.signal.aborted) return;
        if (claimed?.closet) setCloset(claimed.closet);
        if (claimed?.notice) setNotice(claimed.notice);
        setBusy(null);
      })
      .catch(() => { if (!controller.signal.aborted) setCloset(null); });
    return () => controller.abort();
  }, []);

  if (!closet) return null;

  const names = new Map(closet.characters.map(character => [character.id, character.name]));
  const byId = new Map(closet.characters.map(character => [character.id, character]));
  const puzzleCharacter = byId.get(closet.puzzle.characterId)!;
  const odds = closet.odds[0];
  const rarities = odds?.rarities.filter(row => row.count > 0) ?? [];
  // ★3 が 1 体も入っていないたまごには、「必ず★3」を書かない（引く仕組みも、その時は出せない）。
  const pity = rarities.some(row => row.rarity === 3);
  const owned = closet.characters.filter(character => character.owned && !character.stored);
  const stored = closet.characters.filter(character => character.owned && character.stored);
  const { worn, agents, lastDraw } = closet;
  const agent = agents.find(item => item.key === agentKey) ?? agents[0];
  const agentSlot = agent && noahAgentSlot(agent.key);

  async function act(action: string, input: Record<string, unknown> = {}) {
    if (busy) return;
    setBusy(action);
    setNotice(null);
    try {
      const { status, result } = await post(action, input);
      setNotice(noahClosetNotice(action, status, result, names, Object.values(worn).some(id => id === input.characterId)));
      // ほかの絵（相棒・ホーム・Agent の詳細）も、着せた姿に合わせる。
      if (status === 200) void loadNoahWorn(true);
      const next = await loadCloset();
      if (next) { setCloset(next); setNow(Date.now()); }
    } catch {
      setNotice({ source: 'うまくいきませんでした。もう一度試してください。' });
      // 答えが届く前に通信が切れても、引けていた時は「最後に出た」に結果が出る。
      const next = await loadCloset().catch(() => null);
      if (next) { setCloset(next); setNow(Date.now()); }
    } finally {
      setBusy(null);
    }
  }

  const message = notice && t(notice.source, {
    ...notice.values,
    ...(typeof notice.values?.name === 'string' ? { name: t(notice.values.name) } : {}),
  });

  return <section className={styles.closet} aria-labelledby="noah-closet-title">
    <h2 id="noah-closet-title">{t('着せ替えキャラクター')}</h2>

    <section className={styles.closetBlock} aria-labelledby="noah-puzzle-title">
      <div className={styles.closetHeading}>
        <h3 id="noah-puzzle-title">{t('パズル：{name}', { name: t(puzzleCharacter.name) })}</h3>
        <span>{t('{count}/9枚', { count: noahPuzzleHeld(closet.puzzle.pieces) })} · {t('あと{days}日', { days: noahPuzzleDaysLeft(closet.puzzle.endsAt, now) })}</span>
      </div>
      <PuzzleBoard key={puzzleCharacter.id} character={puzzleCharacter} pieces={closet.puzzle.pieces} completed={closet.puzzle.completed}/>
      <div className={styles.closetActions}>
        <button type="button" className={styles.primary} disabled={!closet.puzzle.canDrawToday || busy !== null} onClick={() => void act('puzzle.draw')}>
          {t(busy === 'puzzle.draw' ? '引いています…' : '今日のピース')}
        </button>
        {!closet.puzzle.canDrawToday && !closet.puzzle.completed && <span className={styles.muted}>{t('今日のピースは引きました。また明日。')}</span>}
      </div>
      <p className={styles.closetNote}>{t('15日目からは、持っていないピースだけが出ます。お金や券では集められません。')}</p>
      <p className={styles.closetNote}>{t('日が変わるのは、UTC の 0 時（日本の朝 9 時）です。')}</p>
    </section>

    {odds && <section className={styles.closetBlock} aria-labelledby="noah-egg-title">
      <div className={styles.closetHeading}>
        <h3 id="noah-egg-title">{t('たまご')}</h3>
        <span>{t('たまご券 {count}枚', { count: closet.tickets })}</span>
      </div>
      <p className={styles.closetNote} data-noah-egg-odds="">
        {t('出る割合：{rates}', { rates: rarities.map(row => `${noahStars(row.rarity)} ${noahOddsPercent(row.rate, locale)}`).join(' / ') })}
        {pity && <>{' '}{t('{count}回目までに、必ず★3が出ます。', { count: odds.pityAt })}</>}
      </p>
      <div className={styles.closetActions}>
        <button type="button" className={styles.primary} disabled={closet.tickets < 1 || busy !== null} onClick={() => void act('egg.draw', { bannerId: odds.bannerId })}>
          {t(busy === 'egg.draw' ? 'かえしています…' : 'かえす')}
        </button>
      </div>
      <details className={styles.receipts}>
        <summary>{t('出る割合')}</summary>
        <table className={styles.oddsTable}>
          <thead><tr><th scope="col">{t('星')}</th><th scope="col">{t('割合')}</th><th scope="col">{t('1体ごと')}</th></tr></thead>
          <tbody>{odds.rarities.map(row => <tr key={row.rarity}>
            <th scope="row">{noahStars(row.rarity)} <small>{t('{count}体', { count: row.count })}</small></th>
            <td>{noahOddsPercent(row.rate, locale)}</td>
            <td>{row.count ? noahOddsPercent(row.rate / row.count, locale) : '—'}</td>
          </tr>)}</tbody>
        </table>
        <ul className={styles.oddsList}>{odds.characters.map(row => <li key={row.characterId}>
          <span>{t(names.get(row.characterId) ?? row.characterId)} <small>{noahStars(row.rarity)}</small></span>
          <span>{noahOddsPercent(row.rate, locale)}</span>
        </li>)}</ul>
        {pity && <p>{t('★3が{count}回続けて出なかったら、次は必ず★3です。', { count: odds.pityAt - 1 })}</p>}
      </details>
    </section>}

    <section className={styles.closetBlock} aria-labelledby="noah-owned-title">
      <h3 id="noah-owned-title">{t('持っているキャラクター')}</h3>
      {lastDraw && <p className={styles.closetNote}>
        {t(lastDraw.duplicate ? '最後にたまごから出た：{name}（持っていたキャラクター）' : '最後にたまごから出た：{name}', { name: t(names.get(lastDraw.characterId)!) })}
        {' '}<time dateTime={new Date(lastDraw.at).toISOString()}>{new Intl.DateTimeFormat(locale, { month: 'numeric', day: 'numeric', hour: 'numeric', minute: '2-digit' }).format(lastDraw.at)}</time>
      </p>}
      {owned.length > 0 && agent && <label className={styles.closetAgent}>
        <span>{t('着せる Agent')}</span>
        <select value={agent.key} disabled={busy !== null} onChange={event => setAgentKey(event.target.value)}>
          {agents.map(item => <option key={item.key} value={item.key}>{item.name ?? item.key}</option>)}
        </select>
      </label>}
      {owned.length === 0 ? <p className={styles.muted}>{t(stored.length ? '全部しまってあります。' : 'まだいません。たまごか、毎日のパズルで手に入ります。')}</p> :
        <ul className={styles.closetList}>{owned.map(character => {
          const onCompanion = worn[NOAH_COMPANION_SLOT] === character.id;
          const onAgent = agentSlot !== undefined && worn[agentSlot] === character.id;
          const wearers = agents.filter(item => worn[noahAgentSlot(item.key)] === character.id).map(item => item.name ?? item.key);
          return <li key={character.id}>
            <Face character={character}/>
            <div className={styles.closetName}>
              <strong>{t(character.name)}</strong>
              {onCompanion && <small>{t('相棒が着ています')}</small>}
              {wearers.length > 0 && <small>{t('着ている Agent：{names}', { names: wearers.join(', ') })}</small>}
            </div>
            <div className={styles.closetRow}>
              <button type="button" className={styles.closetWear} disabled={busy !== null}
                onClick={() => void (onCompanion ? act('wear.clear', { slot: 'companion' }) : act('wear', { slot: 'companion', characterId: character.id }))}>
                {t(onCompanion ? '相棒から外す' : '相棒に着せる')}
              </button>
              {agentSlot && <button type="button" className={styles.closetWear} disabled={busy !== null}
                onClick={() => void (onAgent ? act('wear.clear', { slot: agentSlot }) : act('wear', { slot: agentSlot, characterId: character.id }))}>
                {t(onAgent ? '選んだ Agent から外す' : '選んだ Agent に着せる')}
              </button>}
              <button type="button" className={styles.closetWear} disabled={busy !== null} onClick={() => void act('store', { characterId: character.id })}>{t('しまう')}</button>
            </div>
          </li>;
        })}</ul>}
      {owned.length > 0 && <p className={styles.closetNote}>{t('着ている物をしまうと、外れます。')}</p>}
      {owned.length > 0 && <p className={styles.closetNote}>{t('歩く絵が無い絵柄を相棒に着せた時は、ホームではシルバのまま歩きます。')}</p>}
      {stored.length > 0 && <details className={styles.receipts}>
        <summary>{t('しまった物（{count}）', { count: stored.length })}</summary>
        <ul className={styles.closetList}>{stored.map(character => <li key={character.id}>
          <Face character={character}/>
          <strong>{t(character.name)}</strong>
          <button type="button" className={styles.closetWear} disabled={busy !== null} onClick={() => void act('restore', { characterId: character.id })}>{t('戻す')}</button>
        </li>)}</ul>
      </details>}
    </section>

    {message && <output className={styles.closetNotice}>{message}</output>}
  </section>;
}
