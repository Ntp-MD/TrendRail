"use client";

import Link from "next/link";
import { useEffect, useId, useRef, useState } from "react";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { formatBangkokTimestamp } from "@/lib/monitor/preview-model";

type SourceStatus = "verified" | "field_not_found" | "read_failed";
type Fact = { id: string; excerpt: string };
type Source = { id: string; name: string; url: string; status: SourceStatus; facts: Fact[] };
type PilotResult = { checkedAt: string; sources: Source[] };
type PanelVariant = "compact" | "full";
type VerifiedFacts = Map<string, Map<string, string>>;
type FactState = "baseline" | "changed" | "unchanged" | "unverified";
type Row = { id: string; state: FactState; before?: string; current?: string };

const ITOPPLUS_SCOPE = "itopplus-google-ads";
const ITOPPLUS_SOURCE_ID = "itopplus";
const storageKey = (workspaceId: string) => `thai-market-pilot:v1:${workspaceId}`;
const isRecord = (value: unknown): value is Record<string, unknown> =>
  typeof value === "object" && value !== null && !Array.isArray(value);
const isSourceStatus = (value: unknown): value is SourceStatus =>
  value === "verified" || value === "field_not_found" || value === "read_failed";

export function loadVerifiedFacts(
  storage: Pick<Storage, "getItem"> | null,
  workspaceId: string,
): VerifiedFacts {
  const facts: VerifiedFacts = new Map();
  if (!storage || !workspaceId) return facts;
  try {
    const parsed: unknown = JSON.parse(storage.getItem(storageKey(workspaceId)) ?? "null");
    if (!isRecord(parsed)) return facts;
    for (const [sourceId, sourceFacts] of Object.entries(parsed)) {
      if (!isRecord(sourceFacts)) continue;
      const byFact = new Map<string, string>();
      for (const [factId, excerpt] of Object.entries(sourceFacts)) {
        if (typeof excerpt === "string" && excerpt) byFact.set(factId, excerpt);
      }
      if (byFact.size) facts.set(sourceId, byFact);
    }
  } catch {
    return new Map(); // Blocked or malformed storage reads as no verified facts.
  }
  return facts;
}

export function saveVerifiedFacts(
  storage: Pick<Storage, "setItem"> | null,
  workspaceId: string,
  facts: VerifiedFacts,
): void {
  if (!storage || !workspaceId) return;
  try {
    const record = Object.fromEntries(
      [...facts].map(([sourceId, byFact]) => [sourceId, Object.fromEntries(byFact)]),
    );
    storage.setItem(storageKey(workspaceId), JSON.stringify(record));
  } catch {
    // Storage blocked: the active mount keeps the values in memory instead.
  }
}

function sessionStorageOrNull(): Storage | null {
  try {
    return typeof window === "undefined" ? null : window.sessionStorage;
  } catch {
    return null;
  }
}

export function parseThaiMarketPilotResult(raw: unknown): PilotResult | null {
  if (!isRecord(raw) || raw.scope !== ITOPPLUS_SCOPE || typeof raw.checkedAt !== "string")
    return null;
  if (!Number.isFinite(Date.parse(raw.checkedAt)) || !Array.isArray(raw.sources)) return null;
  // Downstream trusts this parsed shape as-is; nothing is re-validated.
  const sources: Source[] = [];
  const seenSources = new Set<string>();
  for (const entry of raw.sources) {
    if (
      !isRecord(entry) ||
      typeof entry.id !== "string" ||
      !entry.id ||
      typeof entry.name !== "string"
    )
      return null;
    if (typeof entry.url !== "string") return null;
    const status = entry.status;
    if (!isSourceStatus(status)) return null;
    if (!Array.isArray(entry.facts) || seenSources.has(entry.id)) continue;
    seenSources.add(entry.id);
    const facts: Fact[] = [];
    const seenFacts = new Set<string>();
    for (const fact of entry.facts) {
      if (
        !isRecord(fact) ||
        typeof fact.id !== "string" ||
        !fact.id ||
        typeof fact.excerpt !== "string"
      )
        return null;
      if (fact.excerpt && !seenFacts.has(fact.id)) {
        seenFacts.add(fact.id);
        facts.push({ id: fact.id, excerpt: fact.excerpt });
      }
    }
    sources.push({ id: entry.id, name: entry.name, url: entry.url, status, facts });
  }
  return { checkedAt: raw.checkedAt, sources };
}

/**
 * Envelope for the saved-snapshot read: `{ result: null | regular payload }`.
 * `{ result: null }` means no saved check exists yet; a null return means the
 * response was malformed and must not be treated as either case.
 */
export function parseThaiMarketPilotLatestResponse(
  raw: unknown,
): { result: PilotResult | null } | null {
  if (!isRecord(raw) || !("result" in raw)) return null;
  if (raw.result === null) return { result: null };
  const result = parseThaiMarketPilotResult(raw.result);
  return result ? { result } : null;
}

function httpsUrl(url: string): string | null {
  try {
    const parsed = new URL(url);
    return parsed.protocol === "https:" && parsed.hostname && !parsed.username && !parsed.password
      ? parsed.href
      : null;
  } catch {
    return null;
  }
}

/** Compare by stable source/fact IDs. Unverified fields keep their last verified text. */
function compareFacts(
  previous: VerifiedFacts,
  result: PilotResult,
): { source: Source; rows: Row[] }[] {
  return result.sources.map((source) => {
    const prior = previous.get(source.id);
    const rows: Row[] = [];
    if (source.status === "verified") {
      for (const fact of source.facts) {
        const before = prior?.get(fact.id);
        const state: FactState =
          before === undefined ? "baseline" : before === fact.excerpt ? "unchanged" : "changed";
        rows.push({ id: fact.id, state, before, current: fact.excerpt });
      }
    }
    const shown = new Set(rows.map((row) => row.id));
    for (const [id, before] of prior ?? []) {
      if (!shown.has(id)) rows.push({ id, state: "unverified", before });
    }
    return { source, rows };
  });
}

function mergeVerifiedFacts(previous: VerifiedFacts, result: PilotResult): VerifiedFacts {
  const next: VerifiedFacts = new Map([...previous].map(([id, byFact]) => [id, new Map(byFact)]));
  for (const source of result.sources) {
    if (source.status !== "verified") continue;
    const byFact = next.get(source.id) ?? new Map<string, string>();
    for (const fact of source.facts) byFact.set(fact.id, fact.excerpt);
    next.set(source.id, byFact);
  }
  return next;
}

const PILOT_ENDPOINT = "/api/overview/competitor-url";

/** The only fresh external scan. Sent only from the manual check button. */
export async function fetchPilotResult(workspaceId: string): Promise<PilotResult> {
  const response = await fetch(PILOT_ENDPOINT, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ kind: "thai_market_pilot", workspaceId }),
  });
  if (!response.ok) throw new Error("Thai market pilot check failed");
  const result = parseThaiMarketPilotResult(await response.json());
  if (!result) throw new Error("Thai market pilot check failed");
  return result;
}

/** Saved snapshot only: reading it never contacts the supplier pages. */
export async function fetchLatestPilotResult(workspaceId: string): Promise<PilotResult | null> {
  const response = await fetch(PILOT_ENDPOINT, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ kind: "thai_market_pilot_latest", workspaceId }),
  });
  if (!response.ok) throw new Error("Thai market pilot saved check unavailable");
  const parsed = parseThaiMarketPilotLatestResponse(await response.json());
  if (!parsed) throw new Error("Thai market pilot saved check unavailable");
  return parsed.result;
}

function Excerpt({ caption, text }: { caption?: string; text?: string }) {
  return (
    <div className="flex min-w-0 flex-col gap-1">
      {caption && <p className="text-xs font-medium text-muted-foreground">{caption}</p>}
      <blockquote className="min-w-0 border-l-2 border-border pl-3 leading-relaxed break-words">
        {text}
      </blockquote>
    </div>
  );
}

function FactRow({ row, th }: { row: Row; th: boolean }) {
  const label = (thai: string, english: string) => (th ? thai : english);
  const stateText: Record<FactState, string> = {
    baseline: label("บันทึกครั้งแรก", "First recorded"),
    changed: label("เปลี่ยนแปลง", "Changed"),
    unchanged: label("ข้อความเดิมจากการตรวจที่ยืนยันล่าสุด", "Unchanged since the last verified check"),
    unverified: label("ยังยืนยันไม่ได้ในการตรวจครั้งนี้", "Not verified in this check"),
  };
  return (
    <li className="flex min-w-0 flex-col gap-2">
      <p>
        <Badge variant={row.state === "changed" ? "default" : "outline"}>
          {stateText[row.state]}
        </Badge>
      </p>
      {row.state === "changed" ? (
        <>
          <Excerpt caption={label("ก่อนหน้า", "Before")} text={row.before} />
          <Excerpt caption={label("ปัจจุบัน", "Current")} text={row.current} />
        </>
      ) : row.state === "unverified" && !row.before ? (
        <p className="leading-relaxed break-words text-muted-foreground">
          {label(
            "ไม่ได้รับข้อความที่ยืนยันแล้วสำหรับข้อมูลนี้ในการตรวจครั้งนี้",
            "No verified text was received for this field in this check.",
          )}
        </p>
      ) : (
        <Excerpt
          caption={
            row.state === "unverified" ? label("ข้อความที่ยืนยันล่าสุด", "Last verified text") : undefined
          }
          text={row.before ?? row.current}
        />
      )}
    </li>
  );
}

export function ThaiMarketPilotPanel({
  th,
  variant = "full",
  result = null,
  previous = new Map(),
  restored = false,
  loadingLatest = false,
  pending = false,
  error = "",
  onRun,
}: {
  th: boolean;
  variant?: PanelVariant;
  result?: PilotResult | null;
  previous?: VerifiedFacts;
  /** True when result is the saved snapshot, not a scan run by this mount. */
  restored?: boolean;
  loadingLatest?: boolean;
  pending?: boolean;
  error?: string;
  onRun?: () => void;
}) {
  const titleId = useId();
  const label = (thai: string, english: string) => (th ? thai : english);
  const compact = variant === "compact";
  const compared = result && !compact && !restored ? compareFacts(previous, result) : [];
  const comparedById = new Map(compared.map((entry) => [entry.source.id, entry.rows]));
  const statusText = (status: SourceStatus) =>
    status === "verified"
      ? restored
        ? label("ยืนยันในการตรวจที่บันทึกไว้", "Verified in the saved check")
        : label("ยืนยันข้อความในการตรวจครั้งนี้", "Verified in this check")
      : status === "field_not_found"
        ? label("ไม่พบข้อมูลนี้บนหน้า", "Field not found on the page")
        : label("อ่านแหล่งข้อมูลนี้ไม่สำเร็จ", "Could not read this source");
  const verifiedCount = result
    ? result.sources.filter((source) => source.status === "verified").length
    : 0;
  const itopplusSource = result?.sources.find((source) => source.id === ITOPPLUS_SOURCE_ID);
  const itopplusFacts = itopplusSource?.status === "verified" ? itopplusSource.facts : [];
  const missingFactsText = label(
    restored
      ? "ไม่ได้รับข้อความที่ยืนยันแล้วจากแหล่งข้อมูลนี้ในการตรวจที่บันทึกไว้"
      : "ไม่ได้รับข้อความที่ยืนยันแล้วจากแหล่งข้อมูลนี้ในการตรวจครั้งนี้",
    restored
      ? "No verified text was received from this source in the saved check."
      : "No verified text was received from this source in this check.",
  );
  function sourceHeading(source: Source) {
    const href = httpsUrl(source.url);
    const itopplus = source.id === ITOPPLUS_SOURCE_ID;
    return (
      <>
        <div className="flex flex-wrap items-center gap-2">
          <h4 className="min-w-0 font-medium break-words">{source.name}</h4>
          <Badge variant={itopplus ? "default" : "outline"}>
            {itopplus ? "iTopPlus" : label("ผู้ให้บริการเปรียบเทียบ", "Comparison provider")}
          </Badge>
          <Badge variant={source.status === "verified" ? "secondary" : "outline"}>
            {statusText(source.status)}
          </Badge>
        </div>
        <p className="leading-relaxed break-words">
          {href ? (
            <a
              href={href}
              target="_blank"
              rel="noopener noreferrer"
              className="underline underline-offset-4"
            >
              {label("เปิดหน้าแหล่งข้อมูล", "Open source page")}
            </a>
          ) : (
            <span className="text-muted-foreground">
              {label("ไม่มีลิงก์แหล่งข้อมูล", "Source link unavailable")}
            </span>
          )}
        </p>
      </>
    );
  }
  return (
    <section aria-labelledby={titleId} aria-busy={pending || loadingLatest || undefined}>
      <Card>
        <CardHeader>
          <CardTitle>
            <h3 id={titleId}>
              {compact
                ? label("iTopPlus · ติดตามคู่แข่ง", "iTopPlus · Competitor tracking")
                : label(
                    "ตลาดไทยนำร่อง: iTopPlus บน Google Ads สาธารณะ",
                    "Thai market pilot: iTopPlus public Google Ads",
                  )}
            </h3>
          </CardTitle>
          <CardDescription>
            {compact
              ? label(
                  "ตรวจหน้า Google Ads สาธารณะด้วยตนเอง รายละเอียดผู้ให้บริการทั้งหมดอยู่ใน Price Watch",
                  "Manual check of public Google Ads pages. All provider evidence is in Price Watch.",
                )
              : label(
                  "ตรวจหน้า Google Ads สาธารณะด้วยตนเอง ไม่มีอะไรทำงานอัตโนมัติจนกว่าคุณจะกดตรวจตอนนี้",
                  "Manual check of public Google Ads pages. Nothing runs until you choose Run check.",
                )}
          </CardDescription>
        </CardHeader>
        <CardContent>
          <div className="flex min-w-0 flex-col gap-4">
            {!compact && (
              <p className="leading-relaxed break-words text-muted-foreground">
                {label(
                  "เงื่อนไขข้อเสนออาจแตกต่างกันระหว่างผู้ให้บริการ โปรดเปรียบเทียบข้อความและเงื่อนไขบนหน้าแหล่งข้อมูลก่อนตัดสินใจ",
                  "Offer terms can differ between providers, so compare each source page before deciding.",
                )}
              </p>
            )}
            <div className="flex flex-wrap items-center gap-2">
              <Button
                type="button"
                size="lg"
                className="min-h-12 px-4"
                disabled={pending || !onRun}
                onClick={onRun}
              >
                {pending
                  ? label("กำลังตรวจ…", "Checking…")
                  : result
                    ? label("ตรวจอีกครั้ง", "Check again")
                    : label("ตรวจตอนนี้", "Run check")}
              </Button>
              {pending && (
                <p role="status" className="leading-relaxed">
                  {label("กำลังตรวจหน้าแหล่งข้อมูลสาธารณะ…", "Checking public source pages…")}
                </p>
              )}
              {loadingLatest && !pending && (
                <p role="status" className="leading-relaxed">
                  {label("กำลังโหลดผลตรวจล่าสุด…", "Loading the last saved check…")}
                </p>
              )}
              {compact && (
                <Link href="/live/monitor" className="underline underline-offset-4">
                  {label("เปิด Price Watch เต็มรูปแบบ", "Open full Price Watch")}
                </Link>
              )}
            </div>
            {error && (
              <p role="alert" className="leading-relaxed break-words">
                {error}
              </p>
            )}
            {!result && !pending && !loadingLatest && (
              <p role="status" className="leading-relaxed break-words text-muted-foreground">
                {compact
                  ? label(
                      "ยังไม่มีผลตรวจที่บันทึกไว้ กดตรวจตอนนี้เพื่อบันทึกผลครั้งแรก",
                      "No saved check yet. Run a check to record the first result.",
                    )
                  : label(
                      "ยังไม่ได้ตรวจครั้งใด ครั้งแรกจะบันทึกค่าตั้งต้นและบอกการเปลี่ยนแปลงก่อนหน้านั้นไม่ได้",
                      "No check run yet. The first check records a baseline and cannot show earlier changes.",
                    )}
              </p>
            )}
            {result && compact && (
              <div className="flex min-w-0 flex-col gap-4">
                <p className="leading-relaxed break-words">
                  {restored
                    ? label("ตรวจล่าสุดที่บันทึกไว้เมื่อ", "Last saved check")
                    : label("ตรวจเมื่อ", "Checked")}{" "}
                  <time dateTime={result.checkedAt} className="tabular-nums">
                    {formatBangkokTimestamp(result.checkedAt, th ? "th" : "en")}
                  </time>{" "}
                  (Asia/Bangkok)
                </p>
                <p className="leading-relaxed break-words text-muted-foreground">
                  {label(
                    `ยืนยันสำเร็จ ${verifiedCount} จาก ${result.sources.length} แหล่งข้อมูล`,
                    `${verifiedCount} of ${result.sources.length} sources verified`,
                  )}
                </p>
                {itopplusFacts.length > 0 ? (
                  <ul
                    aria-label={label("ข้อมูล iTopPlus", "iTopPlus facts")}
                    className="flex min-w-0 flex-col gap-3"
                  >
                    {itopplusFacts.map((fact) => (
                      <li key={fact.id} className="min-w-0">
                        <Excerpt text={fact.excerpt} />
                      </li>
                    ))}
                  </ul>
                ) : (
                  <p className="leading-relaxed break-words text-muted-foreground">
                    {label(
                      restored
                        ? "ไม่ได้รับข้อความที่ยืนยันแล้วจาก iTopPlus ในการตรวจที่บันทึกไว้"
                        : "ไม่ได้รับข้อความที่ยืนยันแล้วจาก iTopPlus ในการตรวจครั้งนี้",
                      restored
                        ? "No verified text was received from iTopPlus in the saved check."
                        : "No verified text was received from iTopPlus in this check.",
                    )}
                  </p>
                )}
              </div>
            )}
            {result && !compact && (
              <div className="flex min-w-0 flex-col gap-4">
                {restored && (
                  <p role="status" className="leading-relaxed break-words text-muted-foreground">
                    {label(
                      "นี่คือผลตรวจล่าสุดที่บันทึกไว้ การเปิดหน้านี้ไม่ได้ตรวจใหม่",
                      "This is the last saved check. Opening this page did not re-run the check.",
                    )}
                  </p>
                )}
                <p className="leading-relaxed break-words">
                  {restored
                    ? label("ตรวจล่าสุดที่บันทึกไว้เมื่อ", "Last saved check")
                    : label("ตรวจเมื่อ", "Checked")}{" "}
                  <time dateTime={result.checkedAt} className="tabular-nums">
                    {formatBangkokTimestamp(result.checkedAt, th ? "th" : "en")}
                  </time>{" "}
                  (Asia/Bangkok)
                </p>
                <ul
                  aria-label={label("แหล่งข้อมูลที่ตรวจ", "Sources checked")}
                  className="flex min-w-0 flex-col"
                >
                  {result.sources.map((source) => {
                    const rows = comparedById.get(source.id) ?? [];
                    return (
                      <li
                        key={source.id}
                        className="flex min-w-0 flex-col gap-3 border-t border-border py-4"
                      >
                        {sourceHeading(source)}
                        {restored ? (
                          source.status === "verified" && source.facts.length > 0 ? (
                            <ul className="flex min-w-0 flex-col gap-3">
                              {source.facts.map((fact) => (
                                <li key={fact.id} className="min-w-0">
                                  <Excerpt text={fact.excerpt} />
                                </li>
                              ))}
                            </ul>
                          ) : (
                            <p className="leading-relaxed break-words text-muted-foreground">
                              {missingFactsText}
                            </p>
                          )
                        ) : rows.length > 0 ? (
                          <ul className="flex min-w-0 flex-col gap-3">
                            {rows.map((row) => (
                              <FactRow key={row.id} row={row} th={th} />
                            ))}
                          </ul>
                        ) : (
                          <p className="leading-relaxed break-words text-muted-foreground">
                            {missingFactsText}
                          </p>
                        )}
                      </li>
                    );
                  })}
                </ul>
              </div>
            )}
          </div>
        </CardContent>
      </Card>
    </section>
  );
}

export function ThaiMarketPilot({
  workspaceId,
  th,
  canRun,
  variant = "full",
}: {
  workspaceId: string;
  th: boolean;
  canRun: boolean;
  variant?: PanelVariant;
}) {
  const [pending, setPending] = useState(false);
  const [error, setError] = useState("");
  const [loadingLatest, setLoadingLatest] = useState(true);
  const [shown, setShown] = useState<{
    result: PilotResult;
    previous: VerifiedFacts;
    restored: boolean;
  } | null>(null);
  const inFlight = useRef(false);
  const memoryFacts = useRef<VerifiedFacts>(new Map());
  const requestSeqRef = useRef(0);

  // Restore the last saved snapshot on mount. This read never contacts
  // suppliers; only the manual check below runs a fresh scan. A manual
  // click bumps the sequence, so a late restore cannot overwrite it.
  useEffect(() => {
    if (process.env.NODE_ENV !== "development" || !canRun || !workspaceId) return;
    let cancelled = false;
    const seq = ++requestSeqRef.current;
    setLoadingLatest(true);
    void (async () => {
      try {
        const latest = await fetchLatestPilotResult(workspaceId);
        if (cancelled || requestSeqRef.current !== seq || !latest) return;
        const storage = sessionStorageOrNull();
        const stored = loadVerifiedFacts(storage, workspaceId);
        const previous = stored.size ? stored : memoryFacts.current;
        const next = mergeVerifiedFacts(previous, latest);
        memoryFacts.current = next;
        saveVerifiedFacts(storage, workspaceId, next);
        setShown({ result: latest, previous, restored: true });
      } catch {
        // Keep whatever is already shown; a failed restore never replaces it.
      } finally {
        if (!cancelled && requestSeqRef.current === seq) setLoadingLatest(false);
      }
    })();
    return () => {
      cancelled = true;
    };
  }, [workspaceId, canRun]);

  if (process.env.NODE_ENV !== "development" || !canRun || !workspaceId) return null;
  const label = (thai: string, english: string) => (th ? thai : english);

  async function runCheck() {
    if (inFlight.current || !workspaceId) return;
    inFlight.current = true;
    requestSeqRef.current += 1;
    setLoadingLatest(false);
    setPending(true);
    setError("");
    try {
      const storage = sessionStorageOrNull();
      const stored = loadVerifiedFacts(storage, workspaceId);
      const previous = stored.size ? stored : memoryFacts.current;
      const result = await fetchPilotResult(workspaceId);
      const next = mergeVerifiedFacts(previous, result);
      memoryFacts.current = next;
      saveVerifiedFacts(storage, workspaceId, next);
      setShown({ result, previous, restored: false });
    } catch {
      setError(
        label(
          "ตรวจไม่สำเร็จ ข้อความที่ยืนยันล่าสุดยังถูกเก็บไว้ โปรดลองใหม่อีกครั้ง",
          "The check could not finish. Your last verified text is kept. Please try again.",
        ),
      );
    } finally {
      inFlight.current = false;
      setPending(false);
    }
  }

  return (
    <ThaiMarketPilotPanel
      th={th}
      variant={variant}
      result={shown?.result ?? null}
      previous={shown?.previous ?? new Map()}
      restored={shown?.restored ?? false}
      loadingLatest={loadingLatest}
      pending={pending}
      error={error}
      onRun={runCheck}
    />
  );
}
