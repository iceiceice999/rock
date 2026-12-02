'use client';

import { useEffect, useLayoutEffect, useRef, type RefObject } from 'react';
import { noahRouteMotion, noahSharedTransform, type NoahMotionRect } from '@/lib/noah-motion';

const EASE = 'cubic-bezier(.2,.75,.25,1)';
const motionAllowed = () => typeof window !== 'undefined' && !window.matchMedia('(prefers-reduced-motion: reduce)').matches;

function play(node: HTMLElement, frames: Keyframe[], duration: number): Animation | null {
  if (!motionAllowed() || typeof node.animate !== 'function') return null;
  try { return node.animate(frames, { duration, easing: EASE, fill: 'none' }); }
  catch { return null; } // Older browsers retain the normal route.
}

/** Stable content node; never key/remount a work form for an animation. */
export function useNoahRouteMotion(content: RefObject<HTMLDivElement | null>, path: string, key: string, pendingKey: string | null, origin?: NoahMotionRect) {
  const previous = useRef<{ path: string; key: string; pendingKey: string | null } | null>(null);
  const running = useRef<Animation | null>(null);
  const historyAt = useRef(-Infinity);
  useEffect(() => {
    const back = () => { historyAt.current = performance.now(); };
    const media = window.matchMedia('(prefers-reduced-motion: reduce)');
    const reduce = () => { if (media.matches) running.current?.cancel(); };
    window.addEventListener('popstate', back, true);
    media.addEventListener?.('change', reduce);
    return () => { window.removeEventListener('popstate', back, true); media.removeEventListener?.('change', reduce); running.current?.cancel(); };
  }, []);
  useLayoutEffect(() => {
    const before = previous.current;
    previous.current = { path, key, pendingKey };
    const node = content.current;
    if (!before || !node || (before.key === key && before.pendingKey === pendingKey)) return;
    running.current?.cancel();
    running.current = null;
    if (!motionAllowed()) return;
    if (pendingKey && pendingKey !== before.pendingKey) {
      const cover = node.querySelector<HTMLElement>('[data-noah-motion-cover]');
      const invert = origin && cover ? noahSharedTransform(origin, cover.getBoundingClientRect(), { width: window.innerWidth, height: window.innerHeight }) : null;
      running.current = cover && invert
        ? play(cover, [{ transform: invert, transformOrigin: 'center', opacity: .8 }, { transform: 'none', transformOrigin: 'center', opacity: 1 }], 280)
        : play(node, [{ opacity: .72 }, { opacity: 1 }], 180);
      return;
    }
    // The preview and committed page are one navigation. Do not replay on commit or timeout.
    if (before.pendingKey || pendingKey || before.key === key) return;
    const historyTraversal = performance.now() - historyAt.current < 1200;
    historyAt.current = -Infinity;
    const kind = noahRouteMotion(before.path, path, before.key, key, historyTraversal);
    const mobile = window.matchMedia('(max-width: 600px)').matches;
    const target = kind === 'tab' ? node.querySelector<HTMLElement>('[data-noah-motion-panel]') ?? node : node;
    const frames = kind === 'zoom'
      ? [{ opacity: .76, transform: 'scale(.985)' }, { opacity: 1, transform: 'none' }]
      : (kind === 'push' || kind === 'tab') && mobile
        ? [{ opacity: .74, transform: 'translateX(16px)' }, { opacity: 1, transform: 'none' }]
        : [{ opacity: .72 }, { opacity: 1 }];
    running.current = play(target, frames, kind === 'push' ? 220 : 180);
  }, [content, path, key, pendingKey, origin]);
}

/** The real selected link remains the semantic tab; the marker is decorative. */
export function useNoahTabIndicator(active: string) {
  const nav = useRef<HTMLElement>(null);
  const marker = useRef<HTMLSpanElement>(null);
  const previous = useRef<{ active: string; left: number; top: number; width: number } | null>(null);
  const running = useRef<Animation | null>(null);
  useLayoutEffect(() => {
    const root = nav.current, line = marker.current;
    if (!root || !line) return;
    const update = (animate: boolean) => {
      const link = root.querySelector<HTMLElement>('a[aria-current="page"]');
      if (!link) { delete root.dataset.noahTabMotion; previous.current = null; return; }
      const box = link.getBoundingClientRect(), parent = root.getBoundingClientRect();
      const next = { active, left: box.left - parent.left + root.scrollLeft, top: box.bottom - parent.top + root.scrollTop - 2, width: box.width };
      if (next.width <= 0) return;
      const old = previous.current;
      previous.current = next;
      running.current?.cancel();
      line.style.left = next.left + 'px';
      line.style.top = next.top + 'px';
      line.style.width = next.width + 'px';
      root.dataset.noahTabMotion = 'true';
      if (animate && old && old.active !== active) {
        running.current = play(line, [{ transform: `translate(${old.left-next.left}px,${old.top-next.top}px) scaleX(${old.width/next.width})` }, { transform: 'none' }], 190);
      }
    };
    update(true);
    const onResize = () => update(false);
    window.addEventListener('resize', onResize);
    const observer = typeof ResizeObserver === 'undefined' ? null : new ResizeObserver(onResize);
    observer?.observe(root);
    const selected = root.querySelector('a[aria-current="page"]');
    if (selected) observer?.observe(selected);
    const media = window.matchMedia('(prefers-reduced-motion: reduce)');
    media.addEventListener?.('change', onResize);
    return () => { observer?.disconnect(); window.removeEventListener('resize', onResize); media.removeEventListener?.('change', onResize); running.current?.cancel(); };
  }, [active]);
  return { nav, marker };
}

/** Compact only the existing sticky header; leave the 44px controls intact. */
export function useNoahCompactHeader(header: RefObject<HTMLElement | null>, path: string) {
  useEffect(() => {
    const node = header.current;
    if (!node) return;
    const update = () => {
      const compact = node.hasAttribute('data-noah-scrolled');
      if (!compact && window.scrollY > 112) node.setAttribute('data-noah-scrolled', '');
      else if (compact && window.scrollY < 48) node.removeAttribute('data-noah-scrolled');
    };
    update();
    window.addEventListener('scroll', update, { passive: true });
    return () => { window.removeEventListener('scroll', update); node.removeAttribute('data-noah-scrolled'); };
  }, [header, path]);
}
