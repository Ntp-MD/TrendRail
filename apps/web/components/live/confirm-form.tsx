"use client";

import { type ReactNode, useEffect, useRef, useState } from "react";
import { useFormStatus } from "react-dom";

import { useT } from "@/components/i18n/language-provider";
import {
  type ActionOutcome,
  executeProcessAction,
  ProcessDialog,
  type ProcessPhase,
} from "./process-dialog";

/**
 * Reports the enclosing server-action form's pending flag up to a parent via
 * `onChange`, so a dialog rendered outside the `<form>` can show progress while
 * the action runs. Must be rendered inside the `<form>`.
 */
function FormStatusSync({ onChange }: { onChange: (pending: boolean) => void }) {
  const { pending } = useFormStatus();
  useEffect(() => {
    onChange(pending);
  }, [pending, onChange]);
  return null;
}

/**
 * Confirmation gate for destructive server-action forms (CMS best practice: permanent
 * delete / purge / prune / revoke / remove never fire on a single click).
 *
 * Wrap an existing `<form action={serverAction}>`: the first submit is intercepted and the
 * styled confirm dialog is shown; only on confirm does the real form submit (via
 * requestSubmit, so hidden fields and `formAction` bindings are preserved). Cancel, the ✕
 * button, Escape and a backdrop click all dismiss without submitting.
 *
 * While the confirmed action is in flight the dialog stays open in working state, then
 * shows completion only on confirmed success (never over errors or redirects).
 */
export function ConfirmForm({
  action,
  children,
  title,
  message,
  confirmLabel,
  workingTitle,
  danger = true,
  className,
  hidden = false,
}: {
  action: (formData: FormData) => void | Promise<ActionOutcome>;
  children: ReactNode;
  title: string;
  message?: string;
  confirmLabel?: string;
  workingTitle?: string;
  danger?: boolean;
  className?: string;
  /** Hide the whole form (permission-based UI discovery); server actions still enforce. */
  hidden?: boolean;
}) {
  const t = useT();
  const formRef = useRef<HTMLFormElement>(null);
  const confirmedRef = useRef(false);
  const cancelRef = useRef<HTMLButtonElement>(null);
  const [open, setOpen] = useState(false);
  const [phase, setPhase] = useState<ProcessPhase>("confirm");
  const [statusPending, setStatusPending] = useState(false);
  const [errorText, setErrorText] = useState<string | null>(null);
  const pending = statusPending || phase === "working";

  useEffect(() => {
    if (!open || phase !== "done") return;
    const timer = window.setTimeout(() => {
      setOpen(false);
      setPhase("confirm");
    }, 900);
    return () => window.clearTimeout(timer);
  }, [open, phase]);

  function handleSubmit(event: React.FormEvent<HTMLFormElement>) {
    if (confirmedRef.current) {
      confirmedRef.current = false;
      return; // second, programmatic submit — let the server action run
    }
    event.preventDefault();
    setPhase("confirm");
    setErrorText(null);
    setOpen(true);
  }

  async function runAction(formData: FormData) {
    setPhase("working");
    setErrorText(null);
    try {
      const outcome = await executeProcessAction(action, formData);
      if (outcome === "redirected") {
        setOpen(false);
        setPhase("confirm");
        return;
      }
      if (outcome === "done") {
        setPhase("done");
        return;
      }
      setErrorText(outcome.error ?? null);
      setPhase("error");
    } catch (error) {
      setOpen(false);
      setPhase("confirm");
      throw error;
    }
  }

  function close() {
    if (pending) return; // don't dismiss mid-action
    setOpen(false);
    setPhase("confirm");
    setErrorText(null);
    confirmedRef.current = false;
  }

  function confirm() {
    if (pending || phase === "done") return;
    confirmedRef.current = true;
    setPhase("working");
    setErrorText(null);
    formRef.current?.requestSubmit();
  }

  return (
    <>
      <form
        ref={formRef}
        action={runAction}
        className={className}
        hidden={hidden}
        onSubmit={handleSubmit}
      >
        <FormStatusSync onChange={setStatusPending} />
        {children}
      </form>
      <ProcessDialog
        open={open}
        phase={phase}
        title={title}
        subtitle={message}
        workingTitle={workingTitle ?? t("กำลังดำเนินการ…")}
        errorText={errorText}
        onClose={close}
        onRetry={confirm}
        cancelRef={cancelRef}
        actions={
          <>
            <button className="btn btn-ghost" type="button" onClick={close} disabled={pending}>
              {t("ยกเลิก")}
            </button>
            <button
              className={danger ? "btn btn-danger" : "btn btn-primary"}
              type="button"
              onClick={confirm}
              disabled={pending}
            >
              {confirmLabel ?? t("ยืนยัน")}
            </button>
          </>
        }
      />
    </>
  );
}
