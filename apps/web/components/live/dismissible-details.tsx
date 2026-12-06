"use client";

import { type ReactNode, useEffect, useRef } from "react";

const PANEL_SELECTOR =
  ":scope > .row-menu-panel, :scope > .items-tools-panel, :scope > .item-form, :scope > .src-picker";

/** Native `<details>` disclosure that dismisses on outside click, Escape, or link navigation. */
export function DismissibleDetails({
  className,
  name,
  children,
}: {
  className?: string;
  name?: string;
  children: ReactNode;
}) {
  const detailsRef = useRef<HTMLDetailsElement>(null);

  useEffect(() => {
    const details = detailsRef.current;
    if (!details) return;

    let stopFloating: (() => void) | null = null;

    const clearFloating = (panel: HTMLElement | null) => {
      if (!panel) return;
      delete panel.dataset.floating;
      panel.style.removeProperty("--pop-x");
      panel.style.removeProperty("--pop-y");
      panel.style.removeProperty("--pop-max-h");
    };

    const placePanel = (panel: HTMLElement) => {
      clearFloating(panel);

      const summary = details.querySelector<HTMLElement>(":scope > summary");
      if (!summary) return;

      const margin = 12;
      const gap = 8;
      const vw = window.innerWidth;
      const vh = window.innerHeight;
      const sr = summary.getBoundingClientRect();
      const pr = panel.getBoundingClientRect();

      let x = panel.matches(".src-picker") ? sr.left : sr.right - pr.width;
      if (x < margin) x = sr.left;
      x = Math.max(margin, Math.min(x, vw - pr.width - margin));

      const below = sr.bottom + gap;
      const spaceBelow = vh - below - margin;
      const spaceAbove = sr.top - gap - margin;
      const flip = spaceBelow < pr.height && spaceAbove > spaceBelow;
      const space = flip ? spaceAbove : spaceBelow;
      const maxH = Math.max(160, space);
      const y = flip ? Math.max(margin, sr.top - gap - Math.min(pr.height, maxH)) : below;

      panel.style.setProperty("--pop-x", `${Math.round(x)}px`);
      panel.style.setProperty("--pop-y", `${Math.round(y)}px`);
      panel.style.setProperty("--pop-max-h", `${Math.round(maxH)}px`);
      panel.dataset.floating = "true";
    };

    const onToggle = () => {
      stopFloating?.();
      stopFloating = null;

      const panel = details.querySelector<HTMLElement>(PANEL_SELECTOR);
      if (!details.open || !panel) {
        clearFloating(panel);
        return;
      }

      placePanel(panel);

      const onResize = () => {
        details.open = false;
      };
      const onScroll = (event: Event) => {
        const target = event.target;
        if (target instanceof Node && panel.contains(target)) return;
        details.open = false;
      };

      window.addEventListener("resize", onResize);
      document.addEventListener("scroll", onScroll, true);
      stopFloating = () => {
        window.removeEventListener("resize", onResize);
        document.removeEventListener("scroll", onScroll, true);
      };
    };

    const onPointerDown = (event: PointerEvent) => {
      const el = detailsRef.current;
      if (el?.open && !el.contains(event.target as Node)) {
        el.open = false;
      }
    };

    const onKeyDown = (event: KeyboardEvent) => {
      const el = detailsRef.current;
      if (event.key !== "Escape" || !el?.open) return;
      el.open = false;
      el.querySelector<HTMLElement>(":scope > summary")?.focus();
    };

    // Close after an inner link navigates. A delegated listener keeps the disclosure itself
    // free of mouse-only JSX handlers (same behaviour, keyboard access unchanged).
    const onClick = (event: MouseEvent) => {
      const el = detailsRef.current;
      const target = event.target as Element | null;
      if (el?.open && target && el.contains(target) && target.closest("a[href]")) {
        el.open = false;
      }
    };

    details.addEventListener("toggle", onToggle);
    document.addEventListener("pointerdown", onPointerDown, true);
    document.addEventListener("keydown", onKeyDown);
    document.addEventListener("click", onClick, true);
    return () => {
      details.removeEventListener("toggle", onToggle);
      stopFloating?.();
      document.removeEventListener("pointerdown", onPointerDown, true);
      document.removeEventListener("keydown", onKeyDown);
      document.removeEventListener("click", onClick, true);
    };
  }, []);

  return (
    <details ref={detailsRef} className={className} name={name}>
      {children}
    </details>
  );
}
