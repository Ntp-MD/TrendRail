"use client";

import Form from "next/form";
import { useRouter } from "next/navigation";
import type { FormEvent } from "react";
import { useEffect, useRef, useState } from "react";
import type { Lang } from "@/lib/i18n";

/** Chronicle-style topbar search bar with real Cmd/Ctrl+K focus shortcut. */
export function WorkspaceSearch({ lang }: { lang: Lang }) {
  const router = useRouter();
  const inputRef = useRef<HTMLInputElement>(null);
  const [isMac, setIsMac] = useState(false);

  useEffect(() => {
    setIsMac(/Mac|iPhone|iPad|iPod/.test(navigator.userAgent));

    function onKeyDown(event: KeyboardEvent) {
      if ((event.metaKey || event.ctrlKey) && event.key.toLowerCase() === "k") {
        event.preventDefault();
        inputRef.current?.focus();
        inputRef.current?.select();
      }
    }
    window.addEventListener("keydown", onKeyDown);
    return () => window.removeEventListener("keydown", onKeyDown);
  }, []);

  function handleSubmit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const q = inputRef.current?.value.trim() ?? "";
    router.push(q ? `/live/items?q=${encodeURIComponent(q)}` : "/live/items");
  }

  return (
    <Form className="workspace-search" action="/live/items" role="search" onSubmit={handleSubmit}>
      <label htmlFor="workspace-search" className="visually-hidden">
        {lang === "th" ? "ค้นหา" : "Search"}
      </label>
      <button type="submit" aria-label={lang === "th" ? "ค้นหา" : "Search"}>
        <svg
          width="16"
          height="16"
          viewBox="0 0 24 24"
          fill="none"
          stroke="currentColor"
          strokeWidth="1.8"
          aria-hidden="true"
        >
          <circle cx="10.5" cy="10.5" r="6.5" />
          <path d="m16 16 5 5" />
        </svg>
      </button>
      <input
        aria-keyshortcuts="Control+K Meta+K"
        ref={inputRef}
        id="workspace-search"
        type="search"
        name="q"
        enterKeyHint="search"
        placeholder={lang === "th" ? "ค้นหารายการ…" : "Search items…"}
      />
      {/* biome-ignore lint/a11y/noAriaHiddenOnFocusable: kbd is not focusable */}
      <kbd className="search-kbd" aria-hidden="true">
        {isMac ? "⌘K" : "Ctrl K"}
      </kbd>
    </Form>
  );
}
