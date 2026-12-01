"use client";

import {
  type CheckResult,
  CompetitorUrlPanel,
  type PilotTarget,
  type SaveInput,
} from "./competitor-url-panel";

async function post<T>(workspaceId: string, payload: object): Promise<T> {
  const response = await fetch("/api/overview/competitor-url", {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ ...payload, workspaceId }),
  });
  if (!response.ok) throw new Error("Competitor URL request failed");
  return response.json();
}

export function CompetitorUrlPilot({
  workspaceId,
  competitors,
  targets,
  canRun,
  scheduleAvailable,
  th,
}: {
  workspaceId: string;
  competitors: { id: string; name: string }[];
  targets: PilotTarget[];
  canRun: boolean;
  scheduleAvailable: boolean;
  th: boolean;
}) {
  return (
    <CompetitorUrlPanel
      competitors={competitors}
      initialTargets={targets}
      th={th}
      scheduleAvailable={scheduleAvailable}
      save={
        canRun
          ? (input: SaveInput) =>
              post<{ targetId: string }>(workspaceId, { kind: "save", ...input })
          : undefined
      }
      check={
        canRun
          ? (targetId, idempotencyKey) =>
              post<CheckResult>(workspaceId, { kind: "check", targetId, idempotencyKey })
          : undefined
      }
      readResult={
        canRun
          ? (targetId, runId) => post<CheckResult>(workspaceId, { kind: "result", targetId, runId })
          : undefined
      }
      setDailyCheck={
        canRun
          ? (targetId, enabled) =>
              post<{ enabled: boolean }>(workspaceId, { kind: "schedule", targetId, enabled })
          : undefined
      }
    />
  );
}
