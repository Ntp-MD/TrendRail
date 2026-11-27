"use client";

import { type CSSProperties, type ReactNode, useState } from "react";

import { useT } from "@/components/i18n/language-provider";
import { executeProcessAction, ProcessDialog, type ProcessPhase } from "./process-dialog";

/**
 * Tier 3 process wrapper for slow blocking server actions (AI generation, batch
 * collect, item import). Shows a non-dismissible process dialog while in flight,
 * closes immediately on completion/redirect so the updated view and flash toast
 * take over, or surfaces an honest error state if the action throws or fails.
 */
export function ProcessForm({
  action,
  title,
  subtitle,
  className,
  style,
  hidden,
  children,
}: {
  action?: Parameters<typeof executeProcessAction>[0];
  title: string;
  subtitle?: string;
  className?: string;
  style?: CSSProperties;
  hidden?: boolean;
  children: ReactNode;
}) {
  const t = useT();
  const [open, setOpen] = useState(false);
  const [phase, setPhase] = useState<ProcessPhase>("working");
  const [errorText, setErrorText] = useState<string | null>(null);

  async function runAction(formData: FormData) {
    if (!action) return;
    setPhase("working");
    setErrorText(null);
    setOpen(true);
    try {
      const outcome = await executeProcessAction(action, formData);
      if (outcome === "done" || outcome === "redirected") {
        setOpen(false);
        return;
      }
      setErrorText(outcome.error ?? null);
      setPhase("error");
    } catch (error) {
      setOpen(false);
      throw error;
    }
  }

  function close() {
    if (phase === "working") return;
    setOpen(false);
    setErrorText(null);
    setPhase("working");
  }

  return (
    <>
      <form
        action={action ? runAction : undefined}
        className={className}
        style={style}
        hidden={hidden}
      >
        {action ? (
          children
        ) : (
          <fieldset disabled className="fieldset-contents">
            {children}
          </fieldset>
        )}
      </form>
      <ProcessDialog
        open={open}
        phase={phase}
        title={t(title)}
        subtitle={subtitle ? t(subtitle) : undefined}
        errorText={errorText}
        onClose={close}
      />
    </>
  );
}
