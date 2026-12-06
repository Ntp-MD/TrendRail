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
    const scrollOptions = { passive: true, capture: true } as const;

    const sync = (element: HTMLElement) => {
      const state = fadeStateFor(element);
      if (state === "none") element.removeAttribute("data-fade");
      else element.setAttribute("data-fade", state);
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
        element.removeAttribute("data-fade");
      }
      for (const element of current) {
        if (!tracked.has(element)) {
          tracked.add(element);
          resizeObserver.observe(element);
        }
        sync(element);
      }
    };

    const onScroll = (event: Event) => {
      const target = event.target;
      if (target instanceof HTMLElement && target.matches(TARGET_SELECTOR)) {
        sync(target);
      } else {
        for (const element of tracked) sync(element);
      }
    };

    const mutationObserver = new MutationObserver(scan);
    const frame = window.requestAnimationFrame(() => {
      mutationObserver.observe(document.body, {
        childList: true,
        subtree: true,
        characterData: true,
        attributes: true,
        attributeFilter: ["class"],
      });
      scan();
    });

    document.addEventListener("scroll", onScroll, scrollOptions);

    return () => {
      window.cancelAnimationFrame(frame);
      mutationObserver.disconnect();
      resizeObserver.disconnect();
      document.removeEventListener("scroll", onScroll, scrollOptions);
      for (const element of tracked) element.removeAttribute("data-fade");
      tracked.clear();
    };
  }, []);

  return null;
}
