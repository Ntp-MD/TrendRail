"use client";

import { cn } from "cn";
import Link from "next/link";
import { useCallback, useEffect, useState } from "react";

import { Alert, AlertDescription, AlertTitle } from "@/components/ui/alert";
import { Badge } from "@/components/ui/badge";
import { Button, buttonVariants } from "@/components/ui/button";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { Skeleton } from "@/components/ui/skeleton";
import { Switch } from "@/components/ui/switch";
import { Tabs, TabsContent, TabsList, TabsTrigger } from "@/components/ui/tabs";

type PlanTier = "free" | "pro" | "agency";

type TierSettingsLike = {
  plan_tier?: PlanTier;
  planTier?: PlanTier;
  morning_brief_enabled?: boolean;
  morningBriefEnabled?: boolean;
  morning_brief_channel?: string;
  morningBriefChannel?: string;
  [key: string]: unknown;
};

type EntitlementLike = {
  max_knowledge_files?: number;
  maxKnowledgeFiles?: number;
  competitorMonitorMode?: string;
  daily_competitor_monitor?: boolean;
  dailyCompetitorMonitor?: boolean;
  morning_brief?: boolean;
  morningBrief?: boolean;
  multi_workspace?: boolean;
  multiWorkspace?: boolean;
  white_label?: boolean;
  whiteLabel?: boolean;
  mcp_api_access?: boolean;
  mcpApiAccess?: boolean;
  [key: string]: unknown;
};

type SignalPreview = {
  title?: string;
  summary?: string;
  deepLink?: string;
  link?: string;
};

type CompetitorPreview = {
  competitorName?: string;
  name?: string;
  summary?: string;
  deepLink?: string;
  link?: string;
};

type BriefPreview = {
  title?: string;
  subject?: string;
  signals?: SignalPreview[];
  topSignals?: SignalPreview[];
  competitorUpdates?: CompetitorPreview[];
  email?: { subject?: string; text?: string; html?: string };
  emailText?: string;
  text?: string;
  line?: { altText?: string; [key: string]: unknown };
  lineFlex?: { altText?: string; [key: string]: unknown };
  unsubscribeUrl?: string;
  unsubscribeLink?: string;
};

type TransportLike = {
  emailConfigured?: boolean;
  lineConfigured?: boolean;
  unsubscribeConfigured?: boolean;
};

type PreviewResponse = {
  ok: boolean;
  brief?: BriefPreview;
  settings?: TierSettingsLike;
  entitlements?: EntitlementLike;
  tierEntitlements?: Partial<Record<PlanTier, EntitlementLike>>;
  transport?: TransportLike;
};

type TierPatch = {
  morning_brief_enabled?: boolean;
  morning_brief_channel?: string;
};

const PLAN_ORDER: { tier: PlanTier; label: string }[] = [
  { tier: "free", label: "Free" },
  { tier: "pro", label: "Pro" },
  { tier: "agency", label: "Agency" },
];

const CHANNEL_CHOICES: { value: string; label: string }[] = [
  { value: "email", label: "อีเมล" },
  { value: "line", label: "LINE" },
  { value: "both", label: "ทั้งสองช่องทาง" },
  { value: "off", label: "ปิด" },
];

/**
 * Fallback mirror of `TIER_ENTITLEMENTS` values used only when the preview
 * API does not send the full table; the API response is preferred.
 */
const FALLBACK_ENTITLEMENTS: Record<PlanTier, EntitlementLike> = {
  free: {
    max_knowledge_files: 5,
    competitorMonitorMode: "manual",
    daily_competitor_monitor: false,
    morning_brief: false,
    multi_workspace: false,
    white_label: false,
    mcp_api_access: false,
  },
  pro: {
    max_knowledge_files: -1,
    competitorMonitorMode: "daily",
    daily_competitor_monitor: true,
    morning_brief: true,
    multi_workspace: false,
    white_label: false,
    mcp_api_access: false,
  },
  agency: {
    max_knowledge_files: -1,
    competitorMonitorMode: "daily",
    daily_competitor_monitor: true,
    morning_brief: true,
    multi_workspace: true,
    white_label: true,
    mcp_api_access: true,
  },
};

function tierOf(settings: TierSettingsLike | null | undefined): PlanTier {
  const raw = settings?.plan_tier ?? settings?.planTier ?? "free";
  return raw === "pro" || raw === "agency" ? raw : "free";
}

function tierLabel(tier: PlanTier): string {
  return tier === "pro" ? "Pro" : tier === "agency" ? "Agency" : "Free";
}

function knowledgeFiles(entitlements: EntitlementLike | null | undefined): number | undefined {
  return entitlements?.max_knowledge_files ?? entitlements?.maxKnowledgeFiles;
}

function isDailyMonitor(entitlements: EntitlementLike | null | undefined): boolean | undefined {
  if (entitlements?.competitorMonitorMode) {
    return entitlements.competitorMonitorMode === "daily";
  }
  return entitlements?.daily_competitor_monitor ?? entitlements?.dailyCompetitorMonitor;
}

function flag(
  entitlements: EntitlementLike | null | undefined,
  ...values: (boolean | undefined)[]
): boolean | undefined {
  for (const value of values) {
    if (typeof value === "boolean") return value;
  }
  void entitlements;
  return undefined;
}

function knowledgeLabel(entitlements: EntitlementLike | null | undefined): string {
  const value = knowledgeFiles(entitlements);
  if (value === undefined) return "—";
  return value === -1 ? "ไม่จำกัด" : `${value} ไฟล์`;
}

function monitorLabel(entitlements: EntitlementLike | null | undefined): string {
  const value = isDailyMonitor(entitlements);
  if (value === undefined) return "—";
  return value ? "รายวัน" : "ตรวจสอบเอง";
}

function yesNo(value: boolean | undefined): string {
  if (value === undefined) return "—";
  return value ? "มี" : "ไม่มี";
}

function entitlementRows(
  entitlements: EntitlementLike | null | undefined,
): { label: string; value: string }[] {
  return [
    { label: "ไฟล์ความรู้", value: knowledgeLabel(entitlements) },
    { label: "มอนิเตอร์คู่แข่ง", value: monitorLabel(entitlements) },
    {
      label: "Morning Brief",
      value: yesNo(flag(entitlements, entitlements?.morning_brief, entitlements?.morningBrief)),
    },
    {
      label: "หลายพื้นที่ทำงาน",
      value: yesNo(flag(entitlements, entitlements?.multi_workspace, entitlements?.multiWorkspace)),
    },
    {
      label: "White-label",
      value: yesNo(flag(entitlements, entitlements?.white_label, entitlements?.whiteLabel)),
    },
    {
      label: "MCP/API",
      value: yesNo(flag(entitlements, entitlements?.mcp_api_access, entitlements?.mcpApiAccess)),
    },
  ];
}

function BriefPlanSkeleton() {
  return (
    <div className="flex flex-col gap-6" aria-busy="true">
      <p role="status" className="sr-only">
        กำลังโหลดข้อมูล Morning Brief และแพ็กเกจ
      </p>
      {[0, 1, 2].map((index) => (
        <Card key={index} aria-hidden="true">
          <CardHeader>
            <Skeleton className="h-6 w-48" />
            <Skeleton className="h-4 w-72 max-w-full" />
          </CardHeader>
          <CardContent>
            <div className="flex flex-col gap-3">
              <Skeleton className="h-4 w-full" />
              <Skeleton className="h-4 w-5/6" />
              <Skeleton className="h-11 w-2/3" />
            </div>
          </CardContent>
        </Card>
      ))}
    </div>
  );
}

export function BriefPlanSettings({
  canManageItems,
  isSystemOwner,
}: {
  canManageItems: boolean;
  isSystemOwner: boolean;
}) {
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [brief, setBrief] = useState<BriefPreview | null>(null);
  const [settings, setSettings] = useState<TierSettingsLike | null>(null);
  const [entitlements, setEntitlements] = useState<EntitlementLike | null>(null);
  const [tierEntitlements, setTierEntitlements] = useState<Partial<
    Record<PlanTier, EntitlementLike>
  > | null>(null);
  const [transport, setTransport] = useState<TransportLike | null>(null);
  const [saving, setSaving] = useState(false);
  const [saveMessage, setSaveMessage] = useState<{
    kind: "success" | "error";
    text: string;
  } | null>(null);

  const load = useCallback(async () => {
    setLoading(true);
    setError(null);
    try {
      const response = await fetch("/api/workspace/brief/preview", {
        cache: "no-store",
        headers: { Accept: "application/json" },
      });
      const body = (await response.json().catch(() => null)) as PreviewResponse | null;
      if (!response.ok || !body?.ok) {
        throw new Error("brief_preview_failed");
      }
      setBrief(body.brief ?? null);
      setSettings(body.settings ?? null);
      setEntitlements(body.entitlements ?? null);
      setTierEntitlements(body.tierEntitlements ?? null);
      setTransport(body.transport ?? null);
    } catch {
      setError("โหลดตัวอย่าง Morning Brief และข้อมูลแพ็กเกจไม่สำเร็จ กรุณาลองใหม่");
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    void load();
  }, [load]);

  const tier = tierOf(settings);
  const enabled = Boolean(settings?.morning_brief_enabled ?? settings?.morningBriefEnabled);
  const channel = settings?.morning_brief_channel ?? settings?.morningBriefChannel ?? "email";
  const controlsDisabled = saving || !canManageItems || tier === "free";
  const hasData = Boolean(settings || brief);

  const savePatch = async (patch: TierPatch) => {
    if (saving || !settings) return;
    const snapshot = settings;
    const merged: TierSettingsLike = {
      ...settings,
      ...patch,
      ...(patch.morning_brief_channel === "off" ? { morning_brief_enabled: false } : {}),
    };
    setSettings(merged);
    setSaving(true);
    setSaveMessage(null);
    try {
      const response = await fetch("/api/workspace/tier", {
        method: "PATCH",
        cache: "no-store",
        headers: { "Content-Type": "application/json", Accept: "application/json" },
        body: JSON.stringify(patch),
      });
      const body = (await response.json().catch(() => null)) as PreviewResponse | null;
      if (!response.ok || !body?.ok) {
        throw new Error("tier_patch_failed");
      }
      setSettings(body.settings ?? merged);
      if (body.entitlements) setEntitlements(body.entitlements);
      setSaveMessage({ kind: "success", text: "บันทึกการตั้งค่า Morning Brief แล้ว" });
    } catch {
      setSettings(snapshot);
      setSaveMessage({
        kind: "error",
        text: "บันทึกการตั้งค่าไม่สำเร็จ กรุณาตรวจสอบสิทธิ์แล้วลองใหม่",
      });
    } finally {
      setSaving(false);
    }
  };

  if (loading) return <BriefPlanSkeleton />;

  const signals = brief?.signals ?? brief?.topSignals ?? [];
  const competitorUpdates = brief?.competitorUpdates ?? [];
  const unsubscribeUrl = brief?.unsubscribeUrl || brief?.unsubscribeLink || "";
  const emailText = brief?.email?.text || brief?.emailText || brief?.text || "";
  const lineMessage = brief?.line ?? brief?.lineFlex;
  const comparison = tierEntitlements ?? FALLBACK_ENTITLEMENTS;

  const transportBadges: { label: string; configured: boolean | undefined }[] = [
    { label: "Email (Resend)", configured: transport?.emailConfigured },
    { label: "LINE OA", configured: transport?.lineConfigured },
    { label: "ลิงก์ยกเลิกรับ", configured: transport?.unsubscribeConfigured },
  ];

  return (
    <div className="flex flex-col gap-6" aria-busy={saving}>
      {error ? (
        <Alert variant="destructive">
          <AlertTitle>โหลดข้อมูลไม่สำเร็จ</AlertTitle>
          <AlertDescription>
            <span>{error}</span>
            <span className="mt-2 block">
              <Button
                type="button"
                variant="outline"
                className="min-h-11"
                onClick={() => void load()}
              >
                ลองใหม่
              </Button>
            </span>
          </AlertDescription>
        </Alert>
      ) : null}

      {hasData ? (
        <>
          <Card>
            <CardHeader>
              <CardTitle>
                <h2 className="text-base font-semibold">แพ็กเกจปัจจุบัน</h2>
              </CardTitle>
              <CardDescription>
                แพ็กเกจของพื้นที่ทำงานนี้คือ {tierLabel(tier)} พร้อมสิทธิการใช้งานต่อไปนี้
              </CardDescription>
            </CardHeader>
            <CardContent>
              <div className="flex flex-col gap-4">
                <div className="flex flex-wrap items-center gap-2">
                  <Badge>{tierLabel(tier)}</Badge>
                  <span className="text-sm text-muted-foreground">สิทธิใช้งานตามแพ็กเกจปัจจุบัน</span>
                </div>
                <dl className="grid gap-2 sm:grid-cols-2">
                  {entitlementRows(entitlements).map((row) => (
                    <div
                      key={row.label}
                      className="flex items-center justify-between gap-3 rounded-lg border p-3"
                    >
                      <dt className="text-sm text-muted-foreground">{row.label}</dt>
                      <dd className="text-sm font-medium">{row.value}</dd>
                    </div>
                  ))}
                </dl>

                <div className="flex flex-col gap-3">
                  <h3 className="text-sm font-semibold">เปรียบเทียบแพ็กเกจ</h3>
                  <div className="grid gap-4 md:grid-cols-3">
                    {PLAN_ORDER.map((plan) => {
                      const planEntitlements =
                        comparison[plan.tier] ?? FALLBACK_ENTITLEMENTS[plan.tier];
                      const isCurrent = plan.tier === tier;
                      return (
                        <div
                          key={plan.tier}
                          className="flex flex-col gap-3 rounded-lg border p-4"
                          aria-current={isCurrent ? "true" : undefined}
                        >
                          <div className="flex flex-wrap items-center gap-2">
                            <h4 className="text-sm font-semibold">{plan.label}</h4>
                            {isCurrent ? <Badge>แพ็กเกจปัจจุบัน</Badge> : null}
                          </div>
                          <dl className="flex flex-col gap-2">
                            {entitlementRows(planEntitlements).map((row) => (
                              <div
                                key={row.label}
                                className="flex items-center justify-between gap-3 text-sm"
                              >
                                <dt className="text-muted-foreground">{row.label}</dt>
                                <dd className="font-medium">{row.value}</dd>
                              </div>
                            ))}
                          </dl>
                        </div>
                      );
                    })}
                  </div>
                </div>

                {isSystemOwner ? (
                  <div className="flex flex-wrap items-center gap-3">
                    <p className="text-sm text-muted-foreground">
                      เปลี่ยนแพ็กเกจของพื้นที่ทำงานได้ในหน้า Admin
                    </p>
                    <Link
                      href="/admin"
                      className={cn(buttonVariants({ variant: "outline" }), "min-h-11")}
                    >
                      ไปหน้า Admin
                    </Link>
                  </div>
                ) : null}
              </div>
            </CardContent>
          </Card>

          <Card>
            <CardHeader>
              <CardTitle>
                <h2 className="text-base font-semibold">ตั้งค่า Morning Brief</h2>
              </CardTitle>
              <CardDescription>
                เปิดหรือปิด Morning Brief รายวัน และเลือกช่องทางส่งอีเมลหรือ LINE OA
              </CardDescription>
            </CardHeader>
            <CardContent>
              <div className="flex flex-col gap-4" aria-busy={saving}>
                {tier === "free" ? (
                  <Alert>
                    <AlertTitle>Morning Brief ใช้ได้ในแพ็กเกจ Pro หรือ Agency</AlertTitle>
                    <AlertDescription>
                      พื้นที่ทำงานนี้ใช้แพ็กเกจ Free จึงยังเปิด Morning Brief และรับสรุปข่าวรายวันไม่ได้
                      กรุณาอัปเกรดแพ็กเกจก่อนใช้งาน
                    </AlertDescription>
                  </Alert>
                ) : null}

                {!canManageItems ? (
                  <p className="text-sm text-muted-foreground">คุณไม่มีสิทธิ์จัดการการตั้งค่านี้ในพื้นที่ทำงานนี้</p>
                ) : null}

                <div className="flex min-h-11 flex-wrap items-center gap-3">
                  <Switch
                    id="morning-brief-enabled"
                    checked={enabled}
                    disabled={controlsDisabled}
                    aria-label="เปิด Morning Brief"
                    onCheckedChange={(checked) =>
                      void savePatch({ morning_brief_enabled: checked })
                    }
                  />
                  <label htmlFor="morning-brief-enabled" className="text-sm font-medium">
                    เปิด Morning Brief
                  </label>
                  {saving ? <span className="text-sm text-muted-foreground">กำลังบันทึก…</span> : null}
                </div>

                <fieldset className="flex flex-col gap-2">
                  <legend className="text-sm font-medium">ช่องทางส่ง</legend>
                  <div className="flex flex-wrap gap-2">
                    {CHANNEL_CHOICES.map((choice) => {
                      const active = channel === choice.value;
                      return (
                        <Button
                          key={choice.value}
                          type="button"
                          className="min-h-11 flex-1"
                          variant={active ? "default" : "outline"}
                          aria-pressed={active}
                          disabled={controlsDisabled}
                          onClick={() => void savePatch({ morning_brief_channel: choice.value })}
                        >
                          {choice.label}
                        </Button>
                      );
                    })}
                  </div>
                </fieldset>

                {saveMessage ? (
                  <p
                    role="status"
                    className={cn(
                      "text-sm",
                      saveMessage.kind === "error" ? "text-destructive" : "text-muted-foreground",
                    )}
                  >
                    {saveMessage.text}
                  </p>
                ) : null}

                <div className="flex flex-col gap-2">
                  <h3 className="text-sm font-semibold">สถานะช่องทางส่ง</h3>
                  <div className="flex flex-wrap gap-2">
                    {transportBadges.map((item) => (
                      <Badge key={item.label} variant={item.configured ? "default" : "outline"}>
                        {item.label}:{" "}
                        {item.configured === undefined
                          ? "ยังไม่ทราบสถานะ"
                          : item.configured
                            ? "พร้อมใช้งาน"
                            : "ยังไม่ตั้งค่า"}
                      </Badge>
                    ))}
                  </div>
                  <p className="text-sm text-muted-foreground">
                    สถานะนี้อ่านจากค่าตั้งค่าระบบจริง หากยังไม่พร้อมใช้งาน ระบบจะไม่ส่ง Morning Brief ในช่องทางนั้น
                  </p>
                </div>
              </div>
            </CardContent>
          </Card>

          <Card>
            <CardHeader>
              <CardTitle>
                <h2 className="text-base font-semibold">ตัวอย่าง Morning Brief วันนี้</h2>
              </CardTitle>
              <CardDescription>ตัวอย่างที่สร้างสดจากสัญญาณและอัปเดตคู่แข่งล่าสุดของพื้นที่ทำงานนี้</CardDescription>
            </CardHeader>
            <CardContent>
              <div className="flex flex-col gap-4">
                <div className="flex flex-col gap-1">
                  <span className="text-sm text-muted-foreground">หัวข้ออีเมล</span>
                  <p className="font-medium">
                    {brief?.subject || brief?.email?.subject || brief?.title || "—"}
                  </p>
                </div>

                <div className="flex flex-col gap-2">
                  <h3 className="text-sm font-semibold">สัญญาณสำคัญวันนี้</h3>
                  {signals.length > 0 ? (
                    <ol className="flex flex-col gap-3">
                      {signals.map((signal) => {
                        const href = signal.deepLink || signal.link || "";
                        const title = signal.title || "ไม่มีหัวข้อ";
                        return (
                          <li key={href || title} className="flex flex-col gap-1">
                            {href ? (
                              <a
                                href={href}
                                className="font-medium underline-offset-4 hover:underline"
                              >
                                {title}
                              </a>
                            ) : (
                              <span className="font-medium">{title}</span>
                            )}
                            {signal.summary ? (
                              <span className="text-sm text-muted-foreground">
                                {signal.summary}
                              </span>
                            ) : null}
                          </li>
                        );
                      })}
                    </ol>
                  ) : (
                    <p className="text-sm text-muted-foreground">
                      วันนี้ยังไม่มีสัญญาณที่ตรงกับโปรไฟล์ธุรกิจของคุณ
                    </p>
                  )}
                </div>

                <div className="flex flex-col gap-2">
                  <h3 className="text-sm font-semibold">อัปเดตคู่แข่ง</h3>
                  {competitorUpdates.length > 0 ? (
                    <ul className="flex flex-col gap-3">
                      {competitorUpdates.map((update) => {
                        const href = update.deepLink || update.link || "";
                        const title =
                          update.summary || update.competitorName || update.name || "อัปเดตคู่แข่ง";
                        return (
                          <li key={href || title} className="flex flex-col gap-1">
                            {href ? (
                              <a
                                href={href}
                                className="font-medium underline-offset-4 hover:underline"
                              >
                                {title}
                              </a>
                            ) : (
                              <span className="font-medium">{title}</span>
                            )}
                          </li>
                        );
                      })}
                    </ul>
                  ) : (
                    <p className="text-sm text-muted-foreground">ไม่มีอัปเดตคู่แข่งในวันนี้</p>
                  )}
                </div>

                <Tabs defaultValue="email">
                  <TabsList className="min-h-11" aria-label="รูปแบบตัวอย่าง Morning Brief">
                    <TabsTrigger value="email" className="min-h-11 px-4">
                      ตัวอย่างอีเมล
                    </TabsTrigger>
                    <TabsTrigger value="line" className="min-h-11 px-4">
                      ตัวอย่าง LINE
                    </TabsTrigger>
                  </TabsList>
                  <TabsContent value="email">
                    <div className="flex flex-col gap-2">
                      <p className="text-sm text-muted-foreground">
                        หัวข้อ: {brief?.subject || brief?.email?.subject || brief?.title || "—"}
                      </p>
                      <pre className="max-h-96 overflow-auto whitespace-pre-wrap break-words rounded-lg border p-4 text-sm">
                        {emailText || "ไม่มีเนื้อหาอีเมลในตัวอย่างนี้"}
                      </pre>
                    </div>
                  </TabsContent>
                  <TabsContent value="line">
                    <div className="flex flex-col gap-2">
                      <p className="text-sm text-muted-foreground">
                        ข้อความทางเลือก: {lineMessage?.altText || brief?.title || "—"}
                      </p>
                      <pre className="max-h-96 overflow-auto whitespace-pre-wrap break-words rounded-lg border p-4 text-sm">
                        {lineMessage
                          ? JSON.stringify(lineMessage, null, 2)
                          : "ไม่มีตัวอย่าง LINE Flex Message"}
                      </pre>
                    </div>
                  </TabsContent>
                </Tabs>

                {unsubscribeUrl ? (
                  <p className="text-sm text-muted-foreground">
                    <a
                      href={unsubscribeUrl}
                      className="font-medium text-foreground underline-offset-4 hover:underline"
                    >
                      ทดสอบลิงก์ยกเลิกรับแบบคลิกเดียว
                    </a>{" "}
                    — ลิงก์ทดสอบนี้จะปิด Morning Brief ของพื้นที่ทำงานจริงเมื่อคลิก
                  </p>
                ) : (
                  <p className="text-sm text-muted-foreground">
                    ยังไม่มีลิงก์ยกเลิกรับในตัวอย่างนี้ ต้องตั้งค่า secret สำหรับลงนามลิงก์ยกเลิกรับก่อน
                  </p>
                )}
              </div>
            </CardContent>
          </Card>
        </>
      ) : null}
    </div>
  );
}
