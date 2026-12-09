"use client";

import { useRouter } from "next/navigation";
import { useTransition } from "react";
import { useLang, useT } from "@/components/i18n/language-provider";
import { Spinner } from "@/components/submit-button";

export function QueueRefresh({ checkedAt }: { checkedAt: string | null }) {
  const router = useRouter();
  const [pending, startTransition] = useTransition();
  const lang = useLang();
  const t = useT();
  return (
    <div className="queue-refresh">
      {checkedAt && (
        <span className="chart-note">
          {t("อัปเดตล่าสุด")}{" "}
          <time dateTime={checkedAt}>
            {new Intl.DateTimeFormat(lang === "th" ? "th-TH" : "en-GB", {
              timeZone: "Asia/Bangkok",
              timeStyle: "medium",
              hour12: false,
            }).format(new Date(checkedAt))}
          </time>{" "}
          (UTC+7)
        </span>
      )}
      <button
        type="button"
        className="mini-btn"
        disabled={pending}
        aria-label={t("รีเฟรชคิว")}
        onClick={() => startTransition(() => router.refresh())}
      >
        {pending ? (
          <>
            <Spinner />
            {t("กำลังโหลด…")}
          </>
        ) : (
          t("รีเฟรชคิว")
        )}
      </button>
      <span className="sr-only" role="status" aria-live="polite">
        {pending ? t("กำลังโหลด…") : ""}
      </span>
    </div>
  );
}
