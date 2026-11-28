"use client";

import { createContext, type ReactNode, useContext, useState } from "react";
import { useLang } from "@/components/i18n/language-provider";
import { trTemplate } from "@/lib/i18n";

export type QueueActivity = { count: number; running: boolean };
const Activity = createContext<QueueActivity | null>(null);
const Update = createContext<(value: QueueActivity | null) => void>(() => {});
const ShowMonitor = createContext(false);

export function QueueActivityProvider({
  initial,
  showMonitor = false,
  children,
}: {
  initial: QueueActivity | null;
  showMonitor?: boolean;
  children: ReactNode;
}) {
  const [activity, setActivity] = useState(initial);
  return (
    <ShowMonitor.Provider value={showMonitor}>
      <Update.Provider value={setActivity}>
        <Activity.Provider value={activity}>{children}</Activity.Provider>
      </Update.Provider>
    </ShowMonitor.Provider>
  );
}

export function useShowMonitor() {
  return useContext(ShowMonitor);
}

export function useUpdateQueueActivity() {
  return useContext(Update);
}

export function QueueBadge() {
  const activity = useContext(Activity);
  const lang = useLang();
  if (!activity?.count) return null;
  const label = trTemplate(lang, "งานในคิว {count} งาน", { count: String(activity.count) });
  return (
    <span className="queue-activity-badge" data-running={activity.running} title={label}>
      <span aria-hidden="true">{activity.count}</span>
      <span className="visually-hidden">{label}</span>
    </span>
  );
}
