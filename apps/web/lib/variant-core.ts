/** Runtime-neutral variant parsing. Safe to import from server code and the proxy gate. */

export type AppVariant = "prod" | "live";

export function appVariant(): AppVariant {
  const value = process.env.APP_VARIANT;
  return value === "live" ? value : "prod";
}

const OPEN_ACCESS_LOCAL_HOSTS = new Set(["localhost", "127.0.0.1", "::1"]);

function normalizeOpenAccessHost(value: string): string {
  const trimmed = value.trim().toLowerCase();
  if (!trimmed) return "";
  if (trimmed.startsWith("[")) {
    const close = trimmed.indexOf("]");
    if (close !== -1) return trimmed.slice(1, close).trim();
    return trimmed.slice(1).trim();
  }
  // Bare IPv6 literals (e.g. "::1") contain multiple colons; only a single
  // colon separates a port from a hostname or IPv4 address.
  const firstColon = trimmed.indexOf(":");
  if (firstColon !== -1 && trimmed.indexOf(":", firstColon + 1) === -1) {
    return trimmed.slice(0, firstColon).trim();
  }
  return trimmed;
}

/**
 * Fail-closed allowlist for request-scoped open-access checks. Only local
 * hosts (plus any `OPEN_ACCESS_ALLOWED_HOSTS` entries) are allowed.
 */
export function openAccessHostAllowed(
  hostHeader: string | null | undefined,
  allowedHostsEnv: string | undefined = process.env.OPEN_ACCESS_ALLOWED_HOSTS,
): boolean {
  if (!hostHeader) return false;
  const host = normalizeOpenAccessHost(hostHeader);
  if (!host) return false;
  const allowed = new Set(OPEN_ACCESS_LOCAL_HOSTS);
  if (allowedHostsEnv) {
    for (const entry of allowedHostsEnv.split(",")) {
      const normalized = normalizeOpenAccessHost(entry);
      if (normalized) allowed.add(normalized);
    }
  }
  return allowed.has(host);
}

/**
 * Open access: prod serves every visitor as the shared owner with no login and
 * no workspaces. Only takes effect with APP_VARIANT=prod; other variants keep
 * their own rules so previews stay read-only.
 *
 * Hard env guards keep `OPEN_ACCESS=1` from ever taking effect on a public
 * production deployment: Vercel production and any non-local
 * `NEXT_PUBLIC_APP_URL` disable it. An unset `NEXT_PUBLIC_APP_URL` passes this
 * synchronous guard; the request-host check (`openAccessHostAllowed`) is the
 * second layer for request-scoped callers.
 */
export function isOpenAccess(): boolean {
  if (process.env.OPEN_ACCESS !== "1") return false;
  if (process.env.VERCEL_ENV === "production") return false;
  const appUrl = process.env.NEXT_PUBLIC_APP_URL?.trim();
  if (appUrl) {
    let hostname: string;
    try {
      hostname = new URL(appUrl).hostname;
    } catch {
      return false;
    }
    const normalized = hostname
      .toLowerCase()
      .replace(/^\[/, "")
      .replace(/\]$/, "");
    if (!OPEN_ACCESS_LOCAL_HOSTS.has(normalized)) return false;
  }
  return true;
}
