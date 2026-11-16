"use client";

import Link from "next/link";
import { useSearchParams } from "next/navigation";
import { useEffect, useRef, useState } from "react";

import { useT } from "@/components/i18n/language-provider";

type SavedView = { id: string; name: string; query: string };

function storageKey(workspaceId: string): string {
  return `trendrail-views:${workspaceId}`;
}

function readViews(workspaceId: string): SavedView[] {
  try {
    const raw = window.localStorage.getItem(storageKey(workspaceId));
    const parsed = raw ? (JSON.parse(raw) as unknown) : [];
    return Array.isArray(parsed) ? (parsed as SavedView[]) : [];
  } catch {
    return [];
  }
}

function writeViews(workspaceId: string, views: SavedView[]): void {
  try {
    window.localStorage.setItem(storageKey(workspaceId), JSON.stringify(views));
  } catch {
    // Storage blocked: saving is best-effort; never break the page.
  }
}

/**
 * Named, per-workspace filter views persisted in localStorage. A view is just the current
 * query string (profile/keyword/days/...), so saving/restoring needs no backend. Deliberately
 * client-only and per-browser — cross-device sync is an explicit non-goal.
 */
export function SavedViews({ action, workspaceId }: { action: string; workspaceId: string }) {
  const t = useT();
  const searchParams = useSearchParams();
  const [views, setViews] = useState<SavedView[]>([]);
  const [mounted, setMounted] = useState(false);
  const [naming, setNaming] = useState(false);
  const [name, setName] = useState("");
  const nameRef = useRef<HTMLInputElement>(null);

  const currentQuery = searchParams.toString();

  // Read localStorage in an effect behind a mounted guard so server HTML and the first client
  // render match (no hydration mismatch), same as new-since.tsx.
  useEffect(() => {
    setViews(readViews(workspaceId));
    setMounted(true);
  }, [workspaceId]);

  useEffect(() => {
    if (naming) nameRef.current?.focus();
  }, [naming]);

  function save() {
    const trimmed = name.trim();
    if (!trimmed) return;
    // Stored as the raw query string. A saved profile/keyword that later disappears yields an
    // empty result on restore, not an error; resolving values would need server options passed in.
    const view: SavedView = {
      id: `${Date.now()}-${Math.random().toString(36).slice(2, 7)}`,
      name: trimmed,
      query: currentQuery,
    };
    const next = [...views.filter((v) => v.name !== trimmed), view];
    writeViews(workspaceId, next);
    setViews(next);
    setName("");
    setNaming(false);
  }

  function remove(id: string) {
    const next = views.filter((v) => v.id !== id);
    writeViews(workspaceId, next);
    setViews(next);
  }

  if (!mounted) return null;

  return (
    <div className="saved-views">
      {views.map((view) => (
        <span className="saved-view" key={view.id}>
          <Link
            className="chip saved-view-link"
            href={view.query ? `${action}?${view.query}` : action}
          >
            {view.name}
          </Link>
          <button
            className="saved-view-remove"
            type="button"
            aria-label={`${t("ลบ")} ${view.name}`}
            onClick={() => remove(view.id)}
          >
            ×
          </button>
        </span>
      ))}
      {naming ? (
        <span className="saved-view-save">
          <input
            ref={nameRef}
            value={name}
            onChange={(event) => setName(event.target.value)}
            onKeyDown={(event) => {
              if (event.key === "Enter") {
                event.preventDefault();
                save();
              }
              if (event.key === "Escape") {
                setNaming(false);
                setName("");
              }
            }}
            placeholder={t("ชื่อ view")}
            aria-label={t("ชื่อ view")}
            size={12}
          />
          <button className="btn btn-primary" type="button" onClick={save}>
            {t("บันทึก")}
          </button>
          <button className="btn btn-ghost" type="button" onClick={() => setNaming(false)}>
            {t("ยกเลิก")}
          </button>
        </span>
      ) : (
        <button
          className="btn btn-ghost saved-view-add"
          type="button"
          onClick={() => setNaming(true)}
        >
          + {t("บันทึก view")}
        </button>
      )}
    </div>
  );
}
