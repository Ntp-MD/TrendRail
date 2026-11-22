"use client";

import { useEffect, useState } from "react";

import { useT } from "@/components/i18n/language-provider";

type WorkerRow = {
  id: number;
  name: string;
  lastSeen: string | null;
  online: boolean;
};

type WorkerLogProps = {
  workers: WorkerRow[];
  online: boolean;
  progress: {
    lastJobId: number | null;
    lastJobStatus: string | null;
    lastJobAt: string | null;
  };
};

/** Keep the heartbeat visible alongside the jobs it describes. */
export function WorkerStatus({ workers, online, progress }: WorkerLogProps) {
  const t = useT();
  // Time labels use the viewer's timezone for the first time after mount; rendering
  // them during SSR used the server timezone and caused a hydration text mismatch.
  const [mounted, setMounted] = useState(false);

  useEffect(() => {
    setMounted(true);
  }, []);

  const seenLabel = (value: string | null): string | null => {
    if (!mounted || !value) return null;
    const parsed = new Date(value);
    if (Number.isNaN(parsed.getTime())) return null;
    return parsed.toLocaleString("en-GB", { dateStyle: "medium", timeStyle: "short" });
  };

  return (
    <details className="worker-status">
      <summary>
        {t("สถานะ worker")} · {t(online ? "ออนไลน์" : "ออฟไลน์")}
      </summary>
      {workers.length > 0 &&
        workers.map((worker) => (
          <p key={worker.id}>
            {worker.name}: {t(worker.online ? "ออนไลน์" : "ออฟไลน์")}
            {seenLabel(worker.lastSeen)
              ? ` · ${t("เช็กครั้งล่าสุด")} ${seenLabel(worker.lastSeen)}`
              : ""}
          </p>
        ))}
      <p>
        {t("งานล่าสุดที่ worker รับไป")}:{" "}
        {progress.lastJobId === null
          ? t("ยังไม่มีงานที่ worker รับไป")
          : `#${progress.lastJobId} · ${progress.lastJobStatus}${
              seenLabel(progress.lastJobAt) ? ` · ${seenLabel(progress.lastJobAt)}` : ""
            }`}
      </p>
    </details>
  );
}
