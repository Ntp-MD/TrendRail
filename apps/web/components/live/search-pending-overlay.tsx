"use client";

import { useEffect, useRef } from "react";
import { createPortal } from "react-dom";
import { useT } from "@/components/i18n/language-provider";
import { sourceLabel } from "@/lib/data/sources";
import { SourceIcon } from "./source-icon";

export function SearchPendingOverlay({
  title,
  sources,
  jobId,
  onFinish,
}: {
  title: string;
  sources: string[];
  jobId: number | null;
  onFinish: (id: number) => void;
}) {
  const t = useT();
  const dialogRef = useRef<HTMLDialogElement>(null);
  const confirmed = jobId !== null;

  useEffect(() => {
    const dialog = dialogRef.current;
    dialog?.showModal();
    return () => dialog?.close();
  }, []);

  useEffect(() => {
    if (jobId === null) return;
    const dialog = dialogRef.current;
    if (!dialog) return;
    let animation: Animation | undefined;
    const reduced = window.matchMedia("(prefers-reduced-motion: reduce)").matches;
    const timer = window.setTimeout(() => {
      const target = Array.from(document.querySelectorAll("[data-queue-target]"))
        .map((node) => node.getBoundingClientRect())
        .find(
          (r) =>
            r.width &&
            r.height &&
            r.top >= 0 &&
            r.bottom <= window.innerHeight &&
            r.left >= 0 &&
            r.right <= window.innerWidth,
        );
      if (reduced || !target || !dialog.animate) {
        onFinish(jobId);
        return;
      }
      const start = dialog.getBoundingClientRect();
      const dx = target.left + target.width / 2 - (start.left + start.width / 2);
      const dy = target.top + target.height / 2 - (start.top + start.height / 2);
      dialog.dataset.leaving = "true";
      animation = dialog.animate(
        [
          { transform: "none", opacity: 1 },
          { transform: `translate(${dx}px,${dy}px) scale(.08)`, opacity: 0 },
        ],
        { duration: 320, easing: "cubic-bezier(.55,.05,.8,.55)", fill: "forwards" },
      );
      animation.onfinish = () => onFinish(jobId);
    }, 650);
    return () => {
      window.clearTimeout(timer);
      animation?.cancel();
    };
  }, [jobId, onFinish]);

  return createPortal(
    <dialog
      className="queue-submit-card"
      ref={dialogRef}
      aria-labelledby="queue-submit-title"
      onCancel={(event) => event.preventDefault()}
      data-confirmed={confirmed}
    >
      <div className="queue-submit-head" role="status">
        <span className="queue-submit-symbol" aria-hidden="true">
          <svg
            aria-hidden="true"
            width="20"
            height="20"
            viewBox="0 0 24 24"
            fill="none"
            stroke="currentColor"
            strokeWidth="2"
            strokeLinecap="round"
            strokeLinejoin="round"
          >
            <path d={confirmed ? "m5 12 4.5 4.5L19 7" : "M4 6h16M4 12h12M4 18h7"} />
          </svg>
        </span>
        <div>
          <h3 id="queue-submit-title">{t(confirmed ? "เพิ่มเข้าคิวแล้ว" : "กำลังเข้าคิวค้นหา…")}</h3>
          {title && <p className="queue-submit-keyword">{title}</p>}
        </div>
      </div>
      {sources.length > 0 && (
        <ul className="queue-submit-sources" aria-label={t("แหล่งข่าว")}>
          {sources.map((source) => (
            <li key={source}>
              <SourceIcon source={source} />
              <span>{sourceLabel(source)}</span>
              <span className="queue-source-mark" aria-hidden="true">
                {confirmed ? "✓" : ""}
              </span>
            </li>
          ))}
        </ul>
      )}
      <progress
        className="visually-hidden"
        max={1}
        value={confirmed ? 1 : undefined}
        aria-labelledby="queue-submit-title"
      />
      <div className="queue-submit-track" aria-hidden="true">
        <span />
      </div>
    </dialog>,
    document.body,
  );
}
