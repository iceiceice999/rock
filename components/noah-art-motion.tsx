'use client';
import { useEffect, useRef, useState, type ReactNode } from 'react';
import { resolveNoahAgentArt } from '@/lib/noah-agent-art';
import type { NoahPinScene } from '@/lib/noah-pin-scene';
import type { NoahPinVideo } from '@/lib/noah-pin-video';
import { NoahAgentScene } from './noah-agent-scene';
import NoahPinSceneArt from './noah-pin-scene';
import styles from './noah-art-motion.module.css';

// The poster is present on first paint. Each illustration plays once when it comes into view.
let entranceObserver: IntersectionObserver | undefined;
export function useArtEntrance() {
  const ref = useRef<HTMLSpanElement>(null);
  useEffect(() => {
    const art = ref.current;
    if (!art || typeof IntersectionObserver === 'undefined') return;
    entranceObserver ??= new IntersectionObserver(entries => {
      for (const entry of entries) {
        if (entry.isIntersecting && entry.target instanceof HTMLElement) {
          entry.target.dataset.entered = 'true';
          entranceObserver?.unobserve(entry.target);
        }
      }
    }, { threshold: 0.15 });
    entranceObserver.observe(art);
    return () => entranceObserver?.unobserve(art);
  }, []);
  return ref;
}

export type NoahCoverView = { type: string; url: string };

function AuthorVideo({ cover, onError }: { cover: NoahCoverView; onError: () => void }) {
  const ref = useRef<HTMLVideoElement>(null);
  useEffect(() => {
    const video = ref.current;
    if (!video) return;
    const reduced = window.matchMedia('(prefers-reduced-motion: reduce)');
    let finished = false;
    let visible = false;
    let pending = false;
    // 昭和の画面（作業票 280）では、自動で再生しない（最初の絵だけ。PinLoopVideo と同じ）。
    const still = () => reduced.matches || !!video.closest('[data-era="showa"]');
    const sync = () => {
      if (visible && !video.getAttribute('src')) video.src = cover.url;
      if (!visible || document.hidden || still() || finished) {
        video.pause();
        if (still() && video.readyState >= 1) video.currentTime = 0;
      } else if (!pending) {
        pending = true;
        void video.play().catch(() => {}).finally(() => { pending = false; });
      }
    };
    const limit = () => { if (video.currentTime >= 5 || video.ended) { finished = true; video.pause(); } };
    const observer = typeof IntersectionObserver !== 'undefined' ? new IntersectionObserver(([entry]) => {
      visible = entry.isIntersecting; sync();
    }, { threshold: .15 }) : null;
    if (observer) observer.observe(video);
    else { visible = true; sync(); }
    reduced.addEventListener('change', sync);
    document.addEventListener('visibilitychange', sync);
    video.addEventListener('timeupdate', limit);
    video.addEventListener('ended', limit);
    return () => {
      observer?.disconnect(); reduced.removeEventListener('change', sync); document.removeEventListener('visibilitychange', sync);
      video.removeEventListener('timeupdate', limit); video.removeEventListener('ended', limit);
      video.pause(); video.removeAttribute('src'); video.load();
    };
  }, [cover.url]);
  return <video ref={ref} className={styles.coverMedia} muted playsInline preload="metadata" onError={onError} aria-hidden="true" />;
}

/**
 * ピンの動画（spec-115 の 10 章）。GIF と同じ見た目の、音なしの短いループ。本人の決定（2026-11-25）「見えている間は繰り返す」。
 * 画面に見えている間だけ読み込んで繰り返し、外に出たら止める。動きを減らす設定の人には、最初の絵（poster）だけを出す（動画は読まない）。
 */
function PinLoopVideo({ video, onError }: { video: NoahPinVideo; onError: () => void }) {
  const ref = useRef<HTMLVideoElement>(null);
  useEffect(() => {
    const element = ref.current;
    if (!element) return;
    const reduced = window.matchMedia('(prefers-reduced-motion: reduce)');
    let visible = false;
    let pending = false;
    // 昭和の画面（作業票 280）では、動画を自動で再生しない（動きを減らす設定の時と同じに、最初の絵だけ）。
    const still = () => reduced.matches || !!element.closest('[data-era="showa"]');
    const sync = () => {
      if (visible && !still() && !element.getAttribute('src')) element.src = video.url;
      if (!visible || document.hidden || still()) {
        element.pause();
        // Release decoded video buffers as cards leave the feed viewport.
        if ((!visible || still()) && element.getAttribute('src')) {
          element.removeAttribute('src'); element.load();
        }
      } else if (!pending) {
        pending = true;
        void element.play().catch(() => {}).finally(() => { pending = false; });
      }
    };
    const observer = typeof IntersectionObserver !== 'undefined' ? new IntersectionObserver(([entry]) => {
      visible = entry.isIntersecting; sync();
    }, { threshold: .15 }) : null;
    if (observer) observer.observe(element);
    else { visible = true; sync(); }
    reduced.addEventListener('change', sync);
    document.addEventListener('visibilitychange', sync);
    return () => {
      observer?.disconnect(); reduced.removeEventListener('change', sync); document.removeEventListener('visibilitychange', sync);
      element.pause(); element.removeAttribute('src'); element.load();
    };
  }, [video.url]);
  return <video ref={ref} className={styles.coverMedia} muted loop playsInline preload="none" poster={video.poster} onError={onError} aria-hidden="true" />;
}

function PinLoopGif({ gif, webp, poster, onError }: { gif: string; webp?: string; poster: string; onError: () => void }) {
  const ref = useRef<HTMLPictureElement>(null);
  const [visible, setVisible] = useState(false);
  const [animationFailed, setAnimationFailed] = useState(false);
  const [lightFailed, setLightFailed] = useState(false);
  useEffect(() => {
    if (!ref.current || typeof IntersectionObserver === 'undefined') {
      setVisible(true);
      return;
    }
    const observer = new IntersectionObserver(([entry]) => setVisible(entry.isIntersecting));
    observer.observe(ref.current);
    return () => observer.disconnect();
  }, []);
  const animation = visible && !animationFailed;
  const light = animation && !lightFailed ? webp : undefined;
  return <picture ref={ref} className={styles.coverMedia}>
    {/* 同じ動きの軽い WebP を先に出す。出せないブラウザと、読めなかった時は GIF。 */}
    {light && <source type="image/webp" media="(prefers-reduced-motion: no-preference)" srcSet={light} />}
    {animation && <source media="(prefers-reduced-motion: no-preference)" srcSet={gif} />}
    {/* oxlint-disable-next-line next/no-img-element -- The same-origin GIF loads only on screen, with a still-image fallback. */}
    <img className={styles.coverMedia} src={poster} alt="" loading="lazy" onError={event => {
      const failed = event.currentTarget.currentSrc;
      if (light && failed.endsWith(light)) setLightFailed(true);
      else if (animation && failed.endsWith(gif)) setAnimationFailed(true);
      else onError();
    }} />
  </picture>;
}

/** 資料の図解（spec-115 の 9 章）。scene は Luna Max が書いて確かめた 1 枚、tone は並びの何枚目か（色を回す）。 */
export type NoahPinDiagramView = { scene: NoahPinScene; tone: number };

// 絵の順: 作者が選んだ表紙 → ピンの動画（本人の指示 2026-11-25「こういう動画をgifにしてピン画像にする」）→ 図解 → 場面の絵。
// 前の物が無いか読めない時に、次の物を出す（本人の決定 2026-11-25「作者の表紙→図解→場面」に、動画を図解の前に足した）。
// 場面の絵は、元の説明（summary）で選び、絵の中に書く字は caption（日本語の 1 行など）があればそれにする。
// 一覧のカードと詳細の頭で、同じ Agent が同じ絵になる（どちらも元の説明で選ぶ）。
// id は絵を選ぶ番号。agentId は、Eye で決めた姿を当てる印の番号（詳細の外枠の番号が id と違う時だけ渡す）。
export function NoahPinMotion({ id, agentId = id, name, summary, caption, cover, diagram, video, fallback }: { id: string; agentId?: string; name: string; summary?: string; caption?: string; cover?: NoahCoverView; diagram?: NoahPinDiagramView; video?: NoahPinVideo; fallback?: ReactNode }) {
  const ref = useArtEntrance();
  const [failed, setFailed] = useState<string[]>([]);
  const fail = (url: string) => setFailed((old) => (old.includes(url) ? old : [...old, url]));
  const source = cover && !failed.includes(cover.url) ? cover : undefined;
  const loop = !source && video && !failed.includes(video.url) ? video : undefined;
  const drawn = !source && !loop && diagram ? diagram : undefined;
  return <span ref={ref} className={styles.pinArt} data-noah-motion="pin" data-noah-agent-face={agentId || undefined} data-noah-pin-video={loop ? '' : undefined} data-noah-pin-diagram={drawn ? '' : undefined} aria-hidden="true">
    {source ? source.type.startsWith('video/') ?
      <AuthorVideo key={source.url} cover={source} onError={() => fail(source.url)} /> :
      /* oxlint-disable-next-line next/no-img-element -- Private author covers use their authenticated, same-origin URL. */
      <img className={styles.coverMedia} src={source.url} alt="" loading="lazy" onError={() => fail(source.url)} /> :
      loop?.gif ? <PinLoopGif key={loop.gif} gif={loop.gif} webp={loop.webp} poster={loop.poster} onError={() => fail(loop.url)} /> :
      loop ? <PinLoopVideo key={loop.url} video={loop} onError={() => fail(loop.url)} /> :
      drawn ? <NoahPinSceneArt scene={drawn.scene} tone={drawn.tone} /> :
      (fallback ?? <NoahAgentScene art={resolveNoahAgentArt(id,name,summary)} name={name} summary={caption || summary} />)}
  </span>;
}
