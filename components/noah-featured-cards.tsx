"use client";
import { useEffect, useRef, useState } from "react";
import NoahAgentShare from "./noah-agent-share";
import Link from "next/link";
import { Pause, Play, ScanLine } from "lucide-react";
import { featuredCards, type FeaturedCard } from "@/lib/noah-featured-cards";
import styles from "./noah-featured-cards.module.css";

function useMotion() {
  const [motion, setMotion] = useState(false);
  useEffect(() => {
    const preference = matchMedia("(prefers-reduced-motion: reduce)");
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

export function NoahCardGallery() {
  const [group, setGroup] = useState("すべて");
  const [motion, setMotion] = useMotion();
  return (
    <main className={styles.gallery}>
      <header>
        <h1>Agentの見本帳</h1>
        <div className={styles.tools}>
          <MotionButton motion={motion} toggle={() => setMotion(!motion)} />
          {/* The standalone studio has its own HTML document and file reader. */}
          <a href={featuredCards[0].play.split("#")[0] + "#read"}>
            <ScanLine size={19} />
            画像を読み込む
          </a>
        </div>
      </header>
      <nav aria-label="カードの分野">
        {["すべて", "創作", "暮らし", "仕事"].map((value) => (
          <button
            key={value}
            type="button"
            aria-pressed={group === value}
            onClick={() => setGroup(value)}
          >
            {value}
          </button>
        ))}
      </nav>
      <div className={styles.shelf}>
        {featuredCards
          .filter((card) => group === "すべて" || card.group === group)
          .map((card) => (
            <Link className={styles.tile} href={card.path} prefetch={false} key={card.id}>
              <Cover card={card} motion={motion} />
              <span className={styles.caption}>
                <strong>{card.category}</strong>
                <span>{card.name}</span>
              </span>
            </Link>
          ))}
      </div>
      <p>
        カードはNöahが用意した操作例です。掲載先のサービスの実行には、それぞれの利用条件が適用されます。
      </p>
    </main>
  );
}

export function NoahFeaturedMedia({ card }: { card: FeaturedCard }) {
  const [motion, setMotion] = useMotion();
  return (
    <div className={styles.media} data-noah-card={card.key}>
      <a className={styles.try} href={card.play} aria-label={card.category + "の操作例を試す"}>
        <Cover card={card} motion={motion} />
      </a>
      <div className={styles.tools}>
        <MotionButton motion={motion} toggle={() => setMotion(!motion)} />
        <a className={styles.primary} href={card.play}>
          カードを試す
        </a>
        <NoahAgentShare id={card.id} name={card.name} summary={card.example} kind="catalog" />
      </div>
    </div>
  );
}
