"use client";

import { usePathname } from "next/navigation";
import { useEffect, useRef } from "react";
import { useFormStatus } from "react-dom";
import { selectWorkspace } from "@/app/live/(shell)/workspace-actions";
import { createOwnedWorkspace } from "@/app/live/(shell)/workspace-admin-actions";
import { useT } from "@/components/i18n/language-provider";
import { Spinner, SubmitButton } from "@/components/submit-button";
import type { WorkspaceMembership } from "@/lib/workspaces/selection";

/**
 * Option row that mirrors SubmitButton's pending state while also exposing
 * aria-current; SubmitButton does not forward ARIA attributes.
 */
function WorkspaceOption({
  active,
  label,
  meta,
  pendingLabel,
}: {
  active: boolean;
  label: string;
  meta: string;
  pendingLabel: string;
}) {
  const { pending } = useFormStatus();

  return (
    <button
      type="submit"
      className={`workspace-option${active ? " active" : ""}`}
      aria-current={active ? "true" : undefined}
      aria-busy={pending || undefined}
      disabled={pending}
    >
      {pending ? (
        <>
          <Spinner />
          {pendingLabel}
        </>
      ) : (
        <>
          <span>{label}</span>
          <small>{meta}</small>
          {active ? (
            <svg
              className="workspace-option-check"
              viewBox="0 0 24 24"
              width="14"
              height="14"
              fill="none"
              stroke="var(--brand)"
              strokeWidth="2"
              aria-hidden="true"
            >
              <path d="M20 6 9 17l-5-5" />
            </svg>
          ) : null}
        </>
      )}
    </button>
  );
}

export function WorkspaceSwitcher({
  memberships,
  activeId,
  canCreate,
  summary,
}: {
  memberships: WorkspaceMembership[];
  activeId: string;
  canCreate: boolean;
  summary: string;
}) {
  const t = useT();
  const pathname = usePathname();
  const active = memberships.find((membership) => membership.workspaceId === activeId);
  const detailsRef = useRef<HTMLDetailsElement>(null);
  const createInput = useRef<HTMLInputElement>(null);
  const previousActive = useRef(activeId);

  // Rail keeps one scoped conversation; after the server action redirect lands on the new
  // workspace, notify it so cached private messages are wiped before the next question.
  useEffect(() => {
    if (previousActive.current === activeId) return;
    previousActive.current = activeId;
    window.dispatchEvent(new Event("trendrail-scope-change"));
  }, [activeId]);

  // Thread-style create: opening the menu focuses the name field, so it's type-a-name +
  // Enter — no extra click into the input.
  function handleToggle(event: React.SyntheticEvent<HTMLDetailsElement>) {
    if (event.currentTarget.open && canCreate) createInput.current?.focus();
  }

  useEffect(() => {
    const details = detailsRef.current;
    if (!details) return;

    const onPointerDown = (event: PointerEvent) => {
      if (details.open && !details.contains(event.target as Node)) details.open = false;
    };

    const onKeyDown = (event: KeyboardEvent) => {
      if (event.key !== "Escape" || !details.open) return;
      details.open = false;
      details.querySelector<HTMLElement>(":scope > summary")?.focus();
    };

    // Close after an inner link navigates; keyboard activation fires click as well.
    const onClick = (event: MouseEvent) => {
      const target = event.target as Element | null;
      if (details.open && target && details.contains(target) && target.closest("a[href]")) {
        details.open = false;
      }
    };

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
    <details ref={detailsRef} className="workspace-menu" onToggle={handleToggle}>
      <summary className="workspace-pill" title={t("สลับ workspace")}>
        <span className="workspace-pill-name">{active?.name ?? "Workspace"}</span>
        <svg
          viewBox="0 0 24 24"
          fill="none"
          stroke="currentColor"
          strokeWidth="2"
          aria-hidden="true"
        >
          <path d="m6 9 6 6 6-6" />
        </svg>
      </summary>
      <div className="workspace-panel">
        <div className="workspace-panel-head">
          <span>{t("สลับ workspace")}</span>
          <small>{summary}</small>
        </div>
        {memberships.map((membership) => (
          <form
            key={membership.workspaceId}
            action={selectWorkspace}
            onSubmit={(event) => {
              // Keep the current pathname + query only; the server drops flags, tokens and
              // fragments and preserves just a valid Settings section.
              const input = event.currentTarget.elements.namedItem("next");
              if (input instanceof HTMLInputElement) {
                input.value = `${pathname}${window.location.search}`;
              }
            }}
          >
            <input type="hidden" name="workspace" value={membership.workspaceId} />
            <input type="hidden" name="next" value={pathname} />
            <WorkspaceOption
              active={membership.workspaceId === activeId}
              label={membership.name}
              meta={membership.isOwner ? "owner" : (membership.roleName ?? "member")}
              pendingLabel={t("กำลังสลับ…")}
            />
          </form>
        ))}
        <div className="workspace-panel-divider" />
        {canCreate ? (
          <form action={createOwnedWorkspace} className="workspace-create">
            <input
              ref={createInput}
              name="name"
              required
              maxLength={80}
              placeholder={t("ชื่อ workspace ใหม่")}
              aria-label={t("ชื่อ workspace ใหม่")}
            />
            <SubmitButton className="btn btn-primary" pendingTh="กำลังสร้าง…">
              {t("สร้าง workspace ใหม่")}
            </SubmitButton>
          </form>
        ) : (
          <p className="workspace-limit">{t("ใช้ workspace ครบแล้ว")}</p>
        )}
        <a className="workspace-manage" href="/live/settings?section=workspace#workspace-manager">
          {t("จัดการ workspace")}
        </a>
      </div>
    </details>
  );
}
