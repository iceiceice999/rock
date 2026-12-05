'use client';
import { NoahText } from '@/components/noah-locale';

/**
 * その場で答える Agent の結果を出す（lib/noah-wish-instant.ts の部品を、画面の形にする）。
 * 一覧の印は、とっておいた願い（lib/noah-wish-store.ts）に残る。写す・声で聞く・時間をはかる・息を合わせる は、この端末の中だけで動く。
 */
import { useCallback, useEffect, useMemo, useRef, useState, type CSSProperties } from 'react';
import { Check, Copy, Pause, Play, RotateCcw, Volume2 } from 'lucide-react';
import type { NoahInstantBlock, NoahInstantResult } from '@/lib/noah-wish-instant';
import { noahHaptic } from '@/lib/noah-haptics';
import styles from './noah-wish.module.css';

const clock = (seconds: number) => {
  const h = Math.floor(seconds / 3600), m = Math.floor((seconds % 3600) / 60), s = seconds % 60;
  return `${h ? `${h}:${String(m).padStart(2, '0')}` : m}:${String(s).padStart(2, '0')}`;
};

function Timer({ seconds }: { seconds: number }) {
  const [left, setLeft] = useState(seconds), [running, setRunning] = useState(false);
  const end = useRef(0), audio = useRef<AudioContext | null>(null);
  useEffect(() => {
    if (!running) return;
    const tick = () => {
      const rest = Math.max(0, Math.round((end.current - Date.now()) / 1000));
      setLeft(rest);
      if (rest > 0) return;
      setRunning(false);
      noahHaptic('success');
      // 終わりの音（短い 2 回）。始める時に押した操作で作った音の出口を使う。音が出せないブラウザでは、画面の字だけ。
      const context = audio.current;
      if (context) for (const at of [0, 0.35]) {
        const tone = context.createOscillator(), gain = context.createGain();
        tone.frequency.value = 880; gain.gain.value = 0.18;
        tone.connect(gain).connect(context.destination);
        tone.start(context.currentTime + at); tone.stop(context.currentTime + at + 0.22);
      }
    };
    const timer = setInterval(tick, 250);
    return () => clearInterval(timer);
  }, [running]);
  useEffect(() => () => { void audio.current?.close().catch(() => {}); }, []);
  function toggle() {
    if (running) { setRunning(false); return; }
    try { audio.current ??= new AudioContext(); void audio.current.resume(); } catch { audio.current = null; }
    end.current = Date.now() + (left > 0 ? left : seconds) * 1000;
    if (left <= 0) setLeft(seconds);
    setRunning(true);
  }
  return <div className={styles.timer} data-done={left === 0 ? '' : undefined}>
    <output aria-live={left === 0 ? 'assertive' : 'off'}>{left === 0 ? '時間です' : clock(left)}</output>
    <span className={styles.timerBar} style={{ '--timer-left': seconds ? left / seconds : 0 } as CSSProperties} />
    <div className={styles.rowActions}>
      <button type="button" data-primary="" onClick={toggle}>{running ? <Pause size={18} aria-hidden="true" /> : <Play size={18} aria-hidden="true" />}{running ? '止める' : left === 0 ? 'もう一度' : left < seconds ? '続ける' : 'はじめる'}</button>
      <button type="button" onClick={() => { setRunning(false); setLeft(seconds); }}><RotateCcw size={18} aria-hidden="true" />最初から</button>
    </div>
  </div>;
}

const breathPhases = (inhale: number, hold: number, exhale: number) => [
  { name: '吸う', seconds: inhale, size: 1 }, { name: '止める', seconds: hold, size: 1 }, { name: '吐く', seconds: exhale, size: 0.56 },
];

function Breath({ cycles, inhale, hold, exhale }: { cycles: number; inhale: number; hold: number; exhale: number }) {
  const phases = useMemo(() => breathPhases(inhale, hold, exhale), [inhale, hold, exhale]);
  const total = cycles * phases.length;
  const [step, setStep] = useState(-1), [count, setCount] = useState(0);
  const phase = step >= 0 && step < total ? phases[step % phases.length] : null;
  // 段を変える時に、残りの秒も同じ所で決める（効果の中で、すぐに状態を書き換えない）。
  const go = useCallback((next: number) => {
    setStep(next);
    setCount(next >= 0 && next < total ? phases[next % phases.length].seconds : 0);
  }, [phases, total]);
  useEffect(() => {
    if (step < 0 || step >= total) return;
    const tick = setInterval(() => setCount((value) => Math.max(0, value - 1)), 1000);
    const next = setTimeout(() => go(step + 1), phases[step % phases.length].seconds * 1000);
    return () => { clearInterval(tick); clearTimeout(next); };
  }, [step, total, phases, go]);
  const done = step >= total;
  return <div className={styles.breath}>
    <span className={styles.breathRing} style={{ '--breath-size': phase?.size ?? 0.56, '--breath-seconds': `${phase?.seconds ?? 0.6}s` } as CSSProperties} aria-hidden="true" />
    <output aria-live="polite">{phase ? `${phase.name} ${count}` : done ? 'おつかれさまでした' : `${inhale} 秒吸う・${hold} 秒止める・${exhale} 秒吐く`}</output>
    {phase && <small>{Math.floor(step / phases.length) + 1} / {cycles} 回目</small>}
    <div className={styles.rowActions}>
      <button type="button" data-primary="" onClick={() => go(phase ? -1 : 0)}>{phase ? <Pause size={18} aria-hidden="true" /> : <Play size={18} aria-hidden="true" />}{phase ? '止める' : done ? 'もう一度' : 'はじめる'}</button>
    </div>
  </div>;
}

function Cards({ cards }: { cards: { front: string; back: string }[] }) {
  const [index, setIndex] = useState(0), [flipped, setFlipped] = useState(false);
  const card = cards[Math.min(index, cards.length - 1)];
  const move = (step: number) => { setIndex((value) => (value + step + cards.length) % cards.length); setFlipped(false); };
  return <div className={styles.cards}>
    <button type="button" className={styles.card} data-flipped={flipped ? '' : undefined} onClick={() => setFlipped((value) => !value)} aria-label={flipped ? `うら：${card.back}。押すと、おもてに戻ります。` : `おもて：${card.front}。押すと、うらを見ます。`}>
      <small>{flipped ? 'うら' : 'おもて'}</small><strong>{flipped ? card.back : card.front}</strong>
    </button>
    <div className={styles.rowActions}>
      <button type="button" onClick={() => move(-1)}>前へ</button>
      <output>{index + 1} / {cards.length}</output>
      <button type="button" data-primary="" onClick={() => move(1)}><NoahText text={"次へ"} /></button>
    </div>
  </div>;
}

function CopyButton({ text, label = '写す' }: { text: string; label?: string }) {
  const [copied, setCopied] = useState(false);
  useEffect(() => { if (!copied) return; const timer = setTimeout(() => setCopied(false), 2000); return () => clearTimeout(timer); }, [copied]);
  return <button type="button" onClick={() => { void navigator.clipboard?.writeText(text).then(() => setCopied(true)).catch(() => {}); }}>
    {copied ? <Check size={18} aria-hidden="true" /> : <Copy size={18} aria-hidden="true" />}{copied ? '写しました' : label}
  </button>;
}

/** 端末の中の声（外へ送らない声）がある時だけ、読み上げの押す所を出す。 */
function SpeakButton({ text }: { text: string }) {
  const [voice, setVoice] = useState<SpeechSynthesisVoice | null>(null);
  useEffect(() => {
    if (typeof speechSynthesis === 'undefined') return;
    const read = () => setVoice(speechSynthesis.getVoices().find((item) => item.localService && item.lang.toLowerCase().startsWith('ja')) ?? null);
    read();
    speechSynthesis.addEventListener?.('voiceschanged', read);
    return () => { speechSynthesis.removeEventListener?.('voiceschanged', read); speechSynthesis.cancel(); };
  }, []);
  if (!voice) return null;
  return <button type="button" onClick={() => {
    speechSynthesis.cancel();
    const say = new SpeechSynthesisUtterance(text);
    say.voice = voice; say.lang = voice.lang;
    speechSynthesis.speak(say);
  }}><Volume2 size={18} aria-hidden="true" />声で聞く</button>;
}

function Block({ block, checks, onCheck }: { block: NoahInstantBlock; checks: ReadonlySet<string>; onCheck?: (line: string, on: boolean) => void }) {
  if (block.kind === 'big') return <p className={styles.big}><strong>{block.text}</strong>{block.note && <small>{block.note}</small>}</p>;
  if (block.kind === 'text') return <p className={styles.text}>{block.text}</p>;
  if (block.kind === 'letter') return <section className={styles.letter}><h3>{block.title}</h3><pre>{block.text}</pre><div className={styles.rowActions}><CopyButton text={block.text} label="この文を写す" /></div></section>;
  if (block.kind === 'cards') return <Cards cards={block.cards} />;
  if (block.kind === 'breath') return <Breath cycles={block.cycles} inhale={block.inhale} hold={block.hold} exhale={block.exhale} />;
  if (block.kind === 'timer') return <Timer key={block.seconds} seconds={block.seconds} />;
  return <section className={styles.list}>
    {block.title && <h3>{block.title}</h3>}
    <ul>{block.items.map((item) => <li key={item}>{block.check && onCheck
      ? <label><input type="checkbox" checked={checks.has(item)} onChange={(event) => onCheck(item, event.target.checked)} /><span>{item}</span></label>
      : <span>{item}</span>}</li>)}</ul>
  </section>;
}

export default function NoahWishResult({ result, checks, onCheck }: {
  result: NoahInstantResult; checks?: readonly string[]; onCheck?: (line: string, on: boolean) => void;
}) {
  const marked = new Set(checks ?? []);
  return <div className={styles.result}>
    {result.blocks.map((block, index) => <Block key={`${block.kind}-${index}`} block={block} checks={marked} onCheck={onCheck} />)}
    <div className={styles.rowActions}>
      {result.copy && <CopyButton text={result.copy} />}
      <SpeakButton text={result.speak} />
    </div>
  </div>;
}
