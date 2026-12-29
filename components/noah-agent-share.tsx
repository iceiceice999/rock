"use client";

import { useEffect, useRef, useState } from "react";
import { createPortal } from "react-dom";
import Image from "next/image";
import { Check, Copy, Download, Share2, X } from "lucide-react";
import { detailShare, xCommentMax, xShareUrl, type ShareTarget } from "@/lib/noah-detail-share";
import { musicEditions } from "@/lib/noah-featured-cards";
import styles from "./noah-agent-share.module.css";

function Composer({ target, close }: { target: ShareTarget; close: () => void }) {
  const dialog = useRef<HTMLDialogElement>(null);
  const [cover, changeCover] = useState(() => {
    const requested = new URLSearchParams(location.search).get("cover");
    return musicEditions.some((item) => item.key === requested) ? requested : "red";
  });
  const [video, setVideo] = useState(false);
  const [status, setStatus] = useState("");
  const [manual, setManual] = useState(false);
  const [failedImage, setFailedImage] = useState(false);
  const [comment, setComment] = useState("");
  const [file, setFile] = useState<File>();
  const item = detailShare(target, cover)!;
  const { title, url, poster } = item;
  const card = "card" in item ? item.card : undefined;
  const movie = "movie" in item ? item.movie : undefined;
  const vertical = card?.key === "music" && cover !== "record";
  const filename = "noah-" + (card?.key ?? "agent") + (vertical ? "-" + cover : "");

  useEffect(() => {
    const node = dialog.current;
    if (node && !node.open) {
      node.setAttribute("closedby", "any");
      node.showModal();
    }
  }, []);
  // File sharing needs a fresh user gesture. Prepare the file only on the video tab.
  useEffect(() => {
    if (!video || !movie || !navigator.canShare || !navigator.share) return;
    const controller = new AbortController();
    void fetch(movie, { signal: controller.signal })
      .then(async (response) => {
        if (!response.ok) return;
        const blob = await response.blob();
        if (controller.signal.aborted || !blob.size || !blob.type.startsWith("video/mp4")) return;
        const media = new File([blob], filename + ".mp4", { type: "video/mp4" });
        if (navigator.canShare({ files: [media] })) setFile(media);
      })
      .catch(() => {
        /* Download remains available. */
      });
    return () => controller.abort();
  }, [video, movie, filename]);

  function reset() {
    setManual(false);
    setStatus("");
    setFile(undefined);
    setFailedImage(false);
  }
  async function copy() {
    try {
      await navigator.clipboard.writeText(url);
      setManual(false);
      setStatus("リンクをコピーしました");
    } catch {
      setManual(true);
      setStatus("下のリンクを選択してコピーしてください");
    }
  }
  async function send() {
    try {
      await navigator.share(
        video && file
          ? { files: [file] }
          : { title, text: (target.summary || target.name).slice(0, 180), url },
      );
    } catch (error) {
      if (error instanceof Error && error.name === "AbortError") return;
      if (video) setStatus("動画を保存して、投稿に添付してください");
      else await copy();
    }
  }
  return (
    <dialog className={styles.sheet} ref={dialog} aria-label="Agentを共有" onClose={close}>
      <div className={styles.inside}>
        <header>
          <h2>{target.name}</h2>
          <button
            type="button"
            aria-label="閉じる"
            className={styles.close}
            onClick={() => dialog.current?.close()}
          >
            <X size={21} />
          </button>
        </header>
        {movie && (
          <fieldset className={styles.formats} aria-label="共有形式">
            <button
              type="button"
              aria-pressed={!video}
              onClick={() => {
                if (video) {
                  reset();
                  setVideo(false);
                }
              }}
            >
              リンクカード
            </button>
            <button
              type="button"
              aria-pressed={video}
              onClick={() => {
                if (!video) {
                  reset();
                  setVideo(true);
                }
              }}
            >
              動画
            </button>
          </fieldset>
        )}
        {video && movie ? (
          <video
            key={movie}
            className={vertical ? styles.vertical : styles.wide}
            src={movie}
            autoPlay={!matchMedia("(prefers-reduced-motion: reduce)").matches}
            controls
            playsInline
            muted
            loop
            aria-label={title}
          />
        ) : (
          <a className={styles.preview} href={url} aria-label={target.name + "の詳細を開く"}>
            {!failedImage && (
              <Image
                unoptimized
                width={1200}
                height={630}
                src={poster}
                alt={("alt" in item && item.alt) || title}
                onError={() => setFailedImage(true)}
              />
            )}
            <span>{title}</span>
          </a>
        )}
        {card?.key === "music" && (
          <fieldset className={styles.editions} aria-label="表紙">
            {[...musicEditions, { key: "record", label: "レコード" }].map((art) => (
              <button
                key={art.key}
                type="button"
                aria-pressed={cover === art.key}
                onClick={() => {
                  if (cover !== art.key) {
                    reset();
                    changeCover(art.key);
                  }
                }}
              >
                {cover === art.key && <Check size={15} />}
                {art.label}
              </button>
            ))}
          </fieldset>
        )}
        <p>
          {video
            ? "Instagramのストーリーズはリンクスタンプに、Xの動画は本文に詳細リンクを貼れます。"
            : "リンクカードの画像をタップすると、このAgentの詳細が開きます。"}
        </p>
        {!video && target.card && (
          <label className={styles.comment}>
            <span>ひとこと（Xの文に付く。無くてもよい）</span>
            <textarea
              rows={2}
              maxLength={xCommentMax(target.card.title)}
              value={comment}
              onChange={(event) => setComment(event.target.value)}
            />
          </label>
        )}
        <div className={styles.actions}>
          {video ? (
            <a className={styles.primary} href={movie} download={filename + ".mp4"}>
              <Download size={18} />
              動画を保存
            </a>
          ) : (
            <a
              className={styles.primary}
              href={xShareUrl(target, url, comment)}
              target="_blank"
              rel="noopener noreferrer"
            >
              Xで共有
            </a>
          )}
          <button type="button" onClick={() => void copy()}>
            <Copy size={17} />
            リンクをコピー
          </button>
          {!video && (
            <a
              href={"https://social-plugins.line.me/lineit/share?url=" + encodeURIComponent(url)}
              target="_blank"
              rel="noopener noreferrer"
            >
              LINEで送る
            </a>
          )}
          {(!video || file) && typeof navigator.share === "function" && (
            <button type="button" onClick={() => void send()}>
              <Share2 size={17} />
              {video ? "動画を共有" : "ほかのアプリ"}
            </button>
          )}
          {!video && !failedImage && (
            <a href={poster} download={filename + (card ? ".jpg" : ".png")}>
              <Download size={17} />
              画像を保存
            </a>
          )}
        </div>
        <output aria-live="polite">{status}</output>
        {manual && (
          <input
            readOnly
            aria-label="詳細リンク"
            value={url}
            onFocus={(e) => e.currentTarget.select()}
          />
        )}
      </div>
    </dialog>
  );
}

export default function NoahAgentShare({
  compact,
  shortcuts,
  ...target
}: ShareTarget & { compact?: boolean; shortcuts?: boolean }) {
  const [open, setOpen] = useState(false);
  const [copied, setCopied] = useState("");
  const item = detailShare(target);
  if (!item) return null;
  const { url } = item;
  async function quickCopy() {
    try {
      await navigator.clipboard.writeText(url);
      setCopied(url);
    } catch {
      setOpen(true);
    }
  }
  return (
    <>
      <button
        type="button"
        className={styles.trigger}
        aria-label="共有"
        aria-haspopup="dialog"
        data-compact={compact}
        onClick={() => setOpen(true)}
      >
        <Share2 size={18} aria-hidden="true" />
        {!compact && "共有"}
      </button>
      {shortcuts && (
        <>
          <button type="button" className={styles.trigger} onClick={() => void quickCopy()}>
            <Copy size={17} aria-hidden="true" />
            URLをコピー
          </button>
          <output aria-live="polite">{copied === url && "リンクをコピーしました"}</output>
        </>
      )}
      {open &&
        createPortal(
          <Composer key={target.id} target={target} close={() => setOpen(false)} />,
          document.body,
        )}
    </>
  );
}
