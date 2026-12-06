"use client";

import { useEffect } from "react";

const TARGET_SELECTOR = ".tbl-scroll, .scroll-fade-x";
const EDGE_THRESHOLD = 2;

type FadeState = "none" | "start" | "end" | "both";

/** Fade the edge that still has content beyond it; no mask when the table fits. */
function fadeStateFor(element: HTMLElement): FadeState {
  const overflow = element.scrollWidth - element.clientWidth;
  if (overflow <= EDGE_THRESHOLD) return "none";
  const atStart = element.scrollLeft <= EDGE_THRESHOLD;
  const atEnd = element.scrollLeft >= overflow - EDGE_THRESHOLD;
  if (atStart) return "end";
  if (atEnd) return "start";
  return "both";
}

/** Tracks every horizontal scroll container so its overflow fade stays truthful. */
export function TableScrollFade() {
  useEffect(() => {
    const tracked = new Set<HTMLElement>();
    const owned = new WeakSet<HTMLElement>();
    const scrollOptions = { passive: true, capture: true } as const;
    let frame: number | null = null;

    const sync = (element: HTMLElement) => {
      if (!owned.has(element) && element.hasAttribute("data-fade")) return;
      const state = fadeStateFor(element);
      if (state === "none") {
        if (owned.has(element)) {
          element.removeAttribute("data-fade");
          owned.delete(element);
        }
        return;
      }
      owned.add(element);
      element.setAttribute("data-fade", state);
    };

    const resizeObserver = new ResizeObserver((entries) => {
      for (const entry of entries) {
        const element = entry.target;
        if (element instanceof HTMLElement && tracked.has(element)) sync(element);
      }
    });

    const scan = () => {
      const current = new Set(document.querySelectorAll<HTMLElement>(TARGET_SELECTOR));
      for (const element of tracked) {
        if (current.has(element)) continue;
        resizeObserver.unobserve(element);
        tracked.delete(element);
        if (owned.has(element)) {
          element.removeAttribute("data-fade");
          owned.delete(element);
        }
      }
      for (const element of current) {
        if (!tracked.has(element)) {
          tracked.add(element);
          resizeObserver.observe(element);
        }
        sync(element);
      }
    };

    const scheduleScan = () => {
      if (frame !== null) window.cancelAnimationFrame(frame);
      frame = window.requestAnimationFrame(() => {
        frame = null;
        scan();
      });
    };

    const onScroll = (event: Event) => {
      const target = event.target;
      if (target instanceof HTMLElement && target.matches(TARGET_SELECTOR)) {
        sync(target);
      } else {
        for (const element of tracked) sync(element);
      }
    };

    const mutationObserver = new MutationObserver(scheduleScan);
    mutationObserver.observe(document.body, {
      childList: true,
      subtree: true,
      characterData: true,
      attributes: true,
      attributeFilter: ["class"],
    });
    scheduleScan();

    document.addEventListener("scroll", onScroll, scrollOptions);

    return () => {
      if (frame !== null) window.cancelAnimationFrame(frame);
      mutationObserver.disconnect();
      resizeObserver.disconnect();
      document.removeEventListener("scroll", onScroll, scrollOptions);
      for (const element of tracked) {
        if (owned.has(element)) {
          element.removeAttribute("data-fade");
          owned.delete(element);
        }
      }
      tracked.clear();
    };
  }, []);

  return null;
}
