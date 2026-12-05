'use client';
import { useEffect, useRef, useState } from 'react';
import { useNoahLocale } from './noah-locale';
import styles from './noah-tiger-game.module.css';
import {
  CLOUD,
  COIN,
  DOT,
  GROUND,
  MAGIC_STAR,
  NOAH_TIGER_ACTIVE,
  STAGE_H,
  STAGE_W,
  TIGER_X,
  WIZARD_HAT,
  createNoahTigerGame,
  currentTigerSprite,
  pigeonFrame,
  pressNoahTigerJump,
  releaseNoahTigerJump,
  startNoahTigerGame,
  stepNoahTigerGame,
  type NoahTigerPreset,
  type Sprite,
} from '@/lib/noah-tiger-game';
import { noahCloudOffline } from './noah-cloud-offline';
import { saveTigerRewardRun, startTigerRewardRun } from './noah-tiger-reward';
import { tigerRandom } from '@/lib/noah-tiger-reward';

const pad = (n: number) => String(Math.floor(n)).padStart(5, '0');
const isJumpKey = (e: KeyboardEvent) => e.code === 'Space' || e.code === 'ArrowUp' || e.code === 'KeyW';
const isTyping = (target: EventTarget | null) =>
  target instanceof HTMLElement && (target.isContentEditable || !!target.closest('input, textarea, select, button, a'));

function readHi(key: string): number {
  try {
    return parseInt(localStorage.getItem(key) ?? '0', 10) || 0;
  } catch {
    return 0;
  }
}

/**
 * オフライン時に出す画面。上に「Nöah」、その下で点のトラのスケボーゲーム。
 * 見本: design/references/components/noah-tiger-loading.html / noah-tiger-loading-hard.html
 */
export default function NoahTigerLoading({ offline = false, preset = NOAH_TIGER_ACTIVE }: { offline?: boolean; preset?: NoahTigerPreset }) {
  const { t } = useNoahLocale();
  const hint = t('{space} か {up}、またはタップでオーリー（板ごとジャンプ）。長く押すと高く跳びます。');
  return (
    <div className={styles.screen}>
      <span className={styles.brand} aria-hidden={offline ? undefined : true}>
        Nöah{offline && <> · {t('オフラインです')}</>}
      </span>
      <NoahTigerGame preset={preset} />
      <p className={styles.hint}>
        {hint.split(/(\{space\}|\{up\})/).map((part, i) =>
          part === '{space}' ? <kbd key={i}>{t('スペース')}</kbd> : part === '{up}' ? <kbd key={i}>↑</kbd> : part,
        )}
      </p>
    </div>
  );
}

/** この端末の送信待ちと、クラウドが受け付けた依頼の数（components/noah-cloud-offline.ts。サーバーへは何も送らない）。 */
function useNoahOfflineWork() {
  const [work, setWork] = useState({ waiting: 0, continuing: 0 });
  useEffect(() => {
    const book = noahCloudOffline();
    const read = () => setWork(book.summary());
    const timer = setTimeout(read, 0);
    const stop = book.subscribe(read);
    return () => { clearTimeout(timer); stop(); };
  }, []);
  return work;
}

/**
 * オフラインの画面（点のトラ）。本人の言葉（チャット 197）のとおり、クラウドが受け付けた依頼は端末がオフラインでも続き、
 * 進み具合と成果はつながった後に見られる事を、数と一緒に出す。onReturn がある時（Noah の画面を読み込み済み）は、
 * 圏外のまま Noah の画面に戻って、依頼を送信待ちとして書ける。
 */
export function NoahTigerOffline({ onReturn }: { onReturn?: () => void } = {}) {
  const { t } = useNoahLocale();
  const work = useNoahOfflineWork();
  return (
    <main className={styles.offlinePage}>
      <NoahTigerLoading offline />
      {(work.waiting > 0 || work.continuing > 0) && (
        <section className={styles.offlineWork} aria-label={t('オフラインの間の依頼')}>
          {work.waiting > 0 && <p>{t('送信待ちの依頼が{count}件あります。つながっている時にNoahを開くと、同じ依頼IDで送ります。', { count: work.waiting })}</p>}
          {work.continuing > 0 && <p>{t('クラウドが受け付けた依頼が{count}件あります。端末がオフラインでも、クラウドで続きます。進み具合と成果は、つながった後に見られます。', { count: work.continuing })}</p>}
        </section>
      )}
      <div className={styles.offlineActions}>
        {onReturn && (
          <button className={styles.reload} type="button" onClick={onReturn}>
            {t('Noahの画面に戻る')}
          </button>
        )}
        <button className={styles.reload} type="button" onClick={() => window.location.reload()}>
          {t('再読み込み')}
        </button>
      </div>
    </main>
  );
}

/** オフラインのまま Noah の画面に戻った時の、上の細い帯。つながると消える（components/noah-browser-access.tsx）。 */
export function NoahOfflineBar({ onPlay }: { onPlay: () => void }) {
  const { t } = useNoahLocale();
  return (
    <div className={styles.offlineBar}>
      <output>{t('オフラインです。書いた依頼は送信待ちとして残り、つながったら送ります。')}</output>
      <button className={styles.reload} type="button" onClick={onPlay}>
        {t('トラで遊ぶ')}
      </button>
    </div>
  );
}

export function NoahTigerGame({ preset = NOAH_TIGER_ACTIVE }: { preset?: NoahTigerPreset }) {
  const { t } = useNoahLocale();
  const stageRef = useRef<HTMLDivElement>(null);
  const canvasRef = useRef<HTMLCanvasElement>(null);
  const nowRef = useRef<HTMLSpanElement>(null);
  const scoreRef = useRef<HTMLDivElement>(null);
  const [phase, setPhase] = useState<'idle' | 'run' | 'over' | 'pigeon'>(preset.autoStart ? 'run' : 'idle');
  const [hi, setHi] = useState(0);
  const [wizardSeconds, setWizardSeconds] = useState(0);
  const [coins, setCoins] = useState(0);
  const [canEarn, setCanEarn] = useState<boolean | null>(null);

  useEffect(() => {
    const stage = stageRef.current;
    const canvas = canvasRef.current;
    const ctx = canvas?.getContext('2d');
    if (!stage || !canvas || !ctx) return;
    const game = createNoahTigerGame(preset);
    let best = readHi(preset.hiScoreKey);
    let lastWizardSeconds = 0;
    setHi(best);
    let reward: ReturnType<typeof startTigerRewardRun> = null;
    let random = Math.random;
    let frames = 0;
    const start = () => {
      reward = preset.id === 'advanced' ? startTigerRewardRun() : null;
      random = reward ? tigerRandom(reward.claim.ticket, reward.claim.run) : Math.random;
      frames = 0;
      startNoahTigerGame(game, random);
      setCanEarn(reward !== null);
    };
    if (preset.autoStart) start();

    const colors: Record<string, string> = {};
    const readColors = () => {
      const cs = getComputedStyle(stage);
      for (const name of ['fg', 'tiger', 'hole', 'thing', 'cloud', 'magic', 'coin', 'coin-shine']) colors[name] = cs.getPropertyValue('--tiger-' + name).trim();
    };
    readColors();

    let k = 1; // 端末の px ÷ 論理 px
    const resize = () => {
      const r = stage.getBoundingClientRect();
      const dpr = window.devicePixelRatio || 1;
      canvas.width = Math.max(1, Math.round(r.width * dpr));
      canvas.height = Math.max(1, Math.round(r.height * dpr));
      k = canvas.width / STAGE_W;
      draw();
    };
    // 端末の px にそろえて塗るので、どの大きさでも点がにじまない
    const rect = (x: number, y: number, w: number, h: number, c: string) => {
      const x0 = Math.round(x * k), y0 = Math.round(y * k);
      ctx.fillStyle = c;
      ctx.fillRect(x0, y0, Math.round((x + w) * k) - x0, Math.round((y + h) * k) - y0);
    };
    const sprite = (rows: Sprite, x: number, y: number, palette: Record<string, string>) => {
      for (let j = 0; j < rows.length; j++) {
        for (let i = 0; i < rows[j].length; i++) {
          const c = palette[rows[j][i]];
          if (c) rect(x + i * DOT, y + j * DOT, DOT, DOT, c);
        }
      }
    };
    function draw() {
      if (!ctx || !colors.fg) return;
      // 地は塗らない。コーンの帯やハトの目の穴からも、画面の地がそのまま見える
      ctx.clearRect(0, 0, canvas!.width, canvas!.height);
      for (const c of game.clouds) sprite(CLOUD, c.x, c.y, { '#': colors.cloud });
      rect(0, GROUND, STAGE_W, 2, colors.thing);
      for (const j of game.joints) rect(j.x, GROUND + 4, 2, 6, colors.thing);
      for (const p of game.dust) rect(p.x, p.y, 2, 2, colors.thing);
      const pigeon = pigeonFrame(game);
      for (const o of game.obstacles) {
        sprite(o.kind === 'thing' ? o.rows : pigeon, o.x, o.y, { '#': colors.thing });
      }
      for (const coin of game.coins) sprite(COIN, coin.x, coin.y, { '#': colors.coin, '+': colors['coin-shine'] });
      for (const star of game.magicStars) sprite(MAGIC_STAR, star.x, star.y, { '#': colors.magic });
      sprite(currentTigerSprite(game), TIGER_X, game.y, { '#': colors.tiger, o: colors.hole, b: colors.fg });
      if (game.wizardFrames > 0) {
        sprite(WIZARD_HAT, TIGER_X + 14 * DOT, game.y - 5 * DOT, { '#': colors.magic });
      }
    }

    const reduce = window.matchMedia('(prefers-reduced-motion: reduce)');
    let lastT = performance.now();
    let raf = 0;
    let accumulated = 0;
    const tick = (now: number) => {
      accumulated += Math.max(0, Math.min(2.5, (now - lastT) / (1000 / 60)));
      lastT = now;
      const before = game.phase;
      const priorCoins = game.collectedCoins;
      let milestone = false;
      let collision: 'thing' | 'pigeon' | undefined;
      while (accumulated >= 1) {
        accumulated--;
        if (game.phase === 'run') frames++;
        const coinsBeforeStep = game.collectedCoins;
        const step = stepNoahTigerGame(game, 1, { random, reduceMotion: reduce.matches });
        if (reward && game.collectedCoins !== coinsBeforeStep) saveTigerRewardRun(reward, frames);
        milestone ||= step.milestone;
        collision ??= step.collision;
      }
      if (game.collectedCoins !== priorCoins) setCoins(game.collectedCoins);
      const seconds = Math.ceil(game.wizardFrames / 60);
      if (seconds !== lastWizardSeconds) {
        lastWizardSeconds = seconds;
        setWizardSeconds(seconds);
      }
      if (before === 'run' && nowRef.current) nowRef.current.textContent = pad(game.score);
      if (milestone && scoreRef.current) {
        const el = scoreRef.current;
        el.classList.remove(styles.flash);
        void el.offsetWidth;
        el.classList.add(styles.flash);
      }
      if (collision) {
        if (game.score > best) {
          best = Math.floor(game.score);
          try {
            localStorage.setItem(preset.hiScoreKey, String(best));
          } catch {
            /* ハイスコアは覚えられなくても遊べる */
          }
          setHi(best);
        }
        setPhase(collision === 'pigeon' ? 'pigeon' : 'over');
      }
      draw();
      raf = requestAnimationFrame(tick);
    };

    const press = () => {
      if (game.phase !== 'run') {
        start();
        if (nowRef.current) nowRef.current.textContent = pad(0);
        setCoins(0);
        setPhase('run');
      } else if (pressNoahTigerJump(game, random) === 'jumped') {
        reward?.claim.inputs.push([frames, 1]);
      }
    };
    const release = () => {
      if (game.holding) reward?.claim.inputs.push([frames, 0]);
      releaseNoahTigerJump(game);
    };
    const onKeyDown = (e: KeyboardEvent) => {
      if (!isJumpKey(e) || isTyping(e.target)) return;
      e.preventDefault();
      if (!e.repeat) press();
    };
    const onKeyUp = (e: KeyboardEvent) => {
      if (isJumpKey(e) && !isTyping(e.target)) release();
    };
    const onPointerDown = (e: PointerEvent) => {
      e.preventDefault();
      press();
    };
    const onPointerUp = release;

    window.addEventListener('keydown', onKeyDown);
    window.addEventListener('keyup', onKeyUp);
    stage.addEventListener('pointerdown', onPointerDown);
    window.addEventListener('pointerup', onPointerUp);
    window.addEventListener('pointercancel', onPointerUp);
    const observer = new ResizeObserver(resize);
    observer.observe(stage);
    resize();
    raf = requestAnimationFrame(tick);
    return () => {
      cancelAnimationFrame(raf);
      observer.disconnect();
      window.removeEventListener('keydown', onKeyDown);
      window.removeEventListener('keyup', onKeyUp);
      stage.removeEventListener('pointerdown', onPointerDown);
      window.removeEventListener('pointerup', onPointerUp);
      window.removeEventListener('pointercancel', onPointerUp);
    };
  }, [preset]);

  return (
    <div
      ref={stageRef}
      className={styles.stage}
      role="application"
      aria-label={t('トラがスケボーでコーンやハトをよけるゲーム。スペースキーかタップでオーリー（ジャンプ）します。')}
    >
      <canvas ref={canvasRef} className={styles.canvas} width={STAGE_W} height={STAGE_H} />
      <div ref={scoreRef} className={styles.score} aria-hidden="true">
        <span>{hi > 0 ? 'HI ' + pad(hi) : ''}</span>
        <span ref={nowRef} className={styles.now}>
          00000
        </span>
      </div>
      {preset.id === 'advanced' && <output className={styles.coins}>
        {t('コイン')} <span>{coins}</span>
        {canEarn === false && <span className={styles.practice}> · {t('練習')}</span>}
      </output>}
      {wizardSeconds > 0 && <output className={styles.wizard}>
        {t('魔法使い・無敵')} <span aria-hidden="true">{wizardSeconds}s</span>
      </output>}
      {phase === 'pigeon' && <output className={styles.pigeonCrash} lang="en">FUCK YOU PAY ME</output>}
      {(phase === 'idle' || phase === 'over') && (
        <div className={styles.callout}>
          {phase === 'over' ? t('ぶつかった！') : t('スペースキーかタップでスタート')}
          <small>{phase === 'over' ? t('スペースキーかタップで、もう一度') : t('待っている間、トラのスケボーをどうぞ')}</small>
        </div>
      )}
    </div>
  );
}
