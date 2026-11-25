"use client";

import { type ReactNode, useEffect, useRef } from "react";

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
    function onPointerDown(event: PointerEvent) {
      const el = detailsRef.current;
      if (el?.open && !el.contains(event.target as Node)) {
        el.open = false;
      }
    }

    function onKeyDown(event: KeyboardEvent) {
      const el = detailsRef.current;
      if (event.key !== "Escape" || !el?.open) return;
      el.open = false;
      el.querySelector<HTMLElement>(":scope > summary")?.focus();
    }

    // Close after an inner link navigates. A delegated listener keeps the disclosure itself
    // free of mouse-only JSX handlers (same behaviour, keyboard access unchanged).
    function onClick(event: MouseEvent) {
      const el = detailsRef.current;
      const target = event.target as Element | null;
      if (el?.open && target && el.contains(target) && target.closest("a[href]")) {
        el.open = false;
      }
    }

    document.addEventListener("pointerdown", onPointerDown, true);
    document.addEventListener("keydown", onKeyDown);
    document.addEventListener("click", onClick, true);
    return () => {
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
