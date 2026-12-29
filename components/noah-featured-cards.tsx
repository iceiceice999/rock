"use client";
import { useEffect, useRef, useState } from "react";
import NoahAgentShare from "./noah-agent-share";
import Link from "next/link";
import { Pause, Play } from "lucide-react";
import { featuredCards, type FeaturedCard } from "@/lib/noah-featured-cards";
import styles from "./noah-featured-cards.module.css";

function useMotion() {
  const [motion, setMotion] = useState(false);
  useEffect(() => {
    const preference = window.matchMedia("(prefers-reduced-motion: reduce)");
    const update = () => setMotion(!preference.matches);
    update();
    preference.addEventListener("change", update);
    return () => preference.removeEventListener("change", update);
  }, []);
  return [motion, setMotion] as const;
}

function Cover({ card, motion }: { card: FeaturedCard; motion: boolean }) {
  const ref = useRef<HTMLVideoElement>(null);
  useEffect(() => {
    const video = ref.current;
    if (!video || !motion) return;
    let visible = false;
    const update = () => {
      if (!visible || document.hidden) {
        video.pause();
        return;
      }
      if (!video.src) video.src = card.movie;
      video.muted = true;
      void video.play().catch(() => {
        /* The poster remains available under autoplay restrictions. */
      });
    };
    const observer = new IntersectionObserver(([entry]) => {
      visible = entry.isIntersecting;
      update();
    });
    observer.observe(video);
    document.addEventListener("visibilitychange", update);
    return () => {
      observer.disconnect();
      document.removeEventListener("visibilitychange", update);
      video.pause();
    };
  }, [motion, card.movie]);
  return (
    <video
      key={card.id}
      ref={ref}
      className={styles.art}
      poster={card.poster}
      muted
      loop
      playsInline
      preload="none"
      disablePictureInPicture
      aria-label={card.category + "の" + card.form}
    />
  );
}

function MotionButton({ motion, toggle }: { motion: boolean; toggle: () => void }) {
  const Icon = motion ? Pause : Play;
  return (
    <button type="button" onClick={toggle} aria-label={motion ? "動きを止める" : "動かす"}>
      <Icon size={18} aria-hidden="true" />
      {motion ? "一時停止" : "再生"}
    </button>
  );
}

// The existing canvas controls bind global keys and styles. Mount only on demand, in
// their own document. This template never receives a URL, a memo or any other input.
const studio = `<!doctype html><html lang="ja"><head>
<meta charset="utf-8"><title>Agentの操作例</title>
<link rel="stylesheet" href="/noah/cards/studio.css"></head>
<body>
<header><a class="brand" href="#home"><img id="logo" alt="">Noah</a>
<div class="links"><button class="link" id="read">カードを読み込む</button>
<input id="pickfile" type="file" accept="image/png,image/jpeg,image/webp" hidden>
<button class="circle" id="help" aria-label="カードの使い方"></button></div></header>
<main id="main">操作例を読み込んでいます…</main>
<footer><small>操作例です。外部サービスには接続しません。人物・商品は架空です。</small>
<button class="link" id="reset">最初に戻す</button></footer>
<dialog id="popup"></dialog><div id="toast" role="status" aria-live="polite"></div>
<script src="/noah/cards/catalog.js"></script><script src="/noah/cards/draw.js"></script>
<script src="/noah/cards/designs.js"></script><script src="/noah/cards/controls.js"></script>
<script src="/noah/cards/app.js"></script><script src="/noah/cards/code.js"></script>
</body></html>`;

function Example({ card, read = false }: { card: FeaturedCard; read?: boolean }) {
  const title = card.category + "の操作例";
  return (
    <iframe
      key={card.key}
      className={styles.example}
      title={title}
      data-example={read ? "read" : card.key}
      srcDoc={studio}
    />
  );
}

export function NoahCardExamples() {
  const [open, setOpen] = useState(false);
  const [card, setCard] = useState(featuredCards[0]);
  const [read, setRead] = useState(false);
  const panel = useRef<HTMLDetailsElement>(null);
  useEffect(() => {
    // Browsers keep the old example fragment through a redirect.
    function restore() {
      const key = window.location.hash.slice(1);
      const found = featuredCards.find((item) => item.key === key);
      if (!found && !["agent-examples", "read", "home"].includes(key)) return;
      setCard(found ?? featuredCards[0]);
      setRead(key === "read");
      setOpen(true);
      panel.current?.scrollIntoView?.({ block: "start" });
    }
    restore();
    window.addEventListener("hashchange", restore);
    return () => window.removeEventListener("hashchange", restore);
  }, []);
  return (
    <details
      ref={panel}
      id="agent-examples"
      className={styles.examples}
      open={open}
      onToggle={(event) => setOpen(event.currentTarget.open)}
    >
      <summary>Agentの操作例を試す</summary>
      {open && <>
        <div className={styles.tools}>
          <select
            aria-label="操作例を選ぶ"
            value={card.key}
            onChange={(event) => {
              setCard(featuredCards.find((item) => item.key === event.target.value) ?? featuredCards[0]);
              setRead(false);
            }}
          >
            {featuredCards.map((item) => <option key={item.id} value={item.key}>{item.category}</option>)}
          </select>
          <Link href={card.path} prefetch={false}>{card.name}の詳細</Link>
        </div>
        <Example card={card} read={read} />
      </>}
    </details>
  );
}

export function NoahFeaturedMedia({ card }: { card: FeaturedCard }) {
  const [motion, setMotion] = useMotion();
  const [open, setOpen] = useState(false);
  return (
    <div className={styles.media} data-noah-card={card.key}>
      {open ? <Example card={card} /> : <Cover card={card} motion={motion} />}
      <div className={styles.tools}>
        {!open && <MotionButton motion={motion} toggle={() => setMotion(!motion)} />}
        <button type="button" className={styles.primary} aria-expanded={open} onClick={() => setOpen(!open)}>
          {open ? "操作例を閉じる" : "操作例を試す"}
        </button>
        <NoahAgentShare id={card.id} name={card.name} summary={card.example} kind="catalog" />
      </div>
    </div>
  );
}
