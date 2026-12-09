import { lookup } from "node:dns/promises";

export type UrlSafetyReason =
  | "invalid_url"
  | "blocked_host"
  | "dns_failed"
  | "resolves_private";

export type AssertPublicHttpUrlResult =
  | { ok: true; url: string }
  | { ok: false; reason: UrlSafetyReason };

export type DnsLookupAddressLike = { address: string; family?: number } | string;

export type DnsLookupAllResult =
  | DnsLookupAddressLike[]
  | DnsLookupAddressLike;

export type PublicHttpLookupFn = (
  hostname: string,
  options?: { all: true },
) => Promise<DnsLookupAllResult>;

const DNS_TIMEOUT_MS = 3_000;

function parseIpv4(ip: string): [number, number, number, number] | null {
  const parts = ip.split(".");
  if (parts.length !== 4) return null;
  const octets: number[] = [];
  for (const part of parts) {
    if (!/^\d{1,3}$/.test(part)) return null;
    const value = Number(part);
    if (!Number.isInteger(value) || value < 0 || value > 255) return null;
    octets.push(value);
  }
  return [octets[0]!, octets[1]!, octets[2]!, octets[3]!];
}

function isPrivateOrReservedIpv4([a, b, c]: [number, number, number, number]): boolean {
  if (a === 0) return true; // 0/8
  if (a === 10) return true; // 10/8
  if (a === 100 && b >= 64 && b <= 127) return true; // 100.64/10
  if (a === 127) return true; // 127/8
  if (a === 169 && b === 254) return true; // 169.254/16
  if (a === 172 && b >= 16 && b <= 31) return true; // 172.16/12
  if (a === 192 && b === 0 && c >= 0 && c <= 7) return true; // 192.0.0/29
  if (a === 192 && b === 0 && c === 2) return true; // 192.0.2/24
  if (a === 192 && b === 88 && c === 99) return true; // 192.88.99/24
  if (a === 192 && b === 168) return true; // 192.168/16
  if (a === 198 && (b === 18 || b === 19)) return true; // 198.18/15
  if (a === 198 && b === 51 && c === 100) return true; // 198.51.100/24
  if (a === 203 && b === 0 && c === 113) return true; // 203.0.113/24
  if (a >= 224) return true; // multicast / reserved / future use
  return false;
}

function parseHextet(group: string): number | null {
  if (!/^[0-9a-f]{1,4}$/i.test(group)) return null;
  return Number.parseInt(group, 16);
}

function parseIpv6(ip: string): number[] | null {
  let working = ip;
  // Expand an embedded dotted-quad tail (e.g. ::ffff:127.0.0.1) into hextets.
  if (working.includes(".")) {
    const lastColon = working.lastIndexOf(":");
    if (lastColon < 0) return null;
    const v4 = parseIpv4(working.slice(lastColon + 1));
    if (!v4) return null;
    const hi = ((v4[0] << 8) | v4[1]).toString(16);
    const lo = ((v4[2] << 8) | v4[3]).toString(16);
    working = `${working.slice(0, lastColon + 1)}${hi}:${lo}`;
  }

  const doubleColonParts = working.split("::");
  if (doubleColonParts.length > 2) return null;

  if (doubleColonParts.length === 2) {
    const [leftRaw = "", rightRaw = ""] = doubleColonParts;
    const leftGroups = leftRaw ? leftRaw.split(":") : [];
    const rightGroups = rightRaw ? rightRaw.split(":") : [];
    const values: number[] = [];
    for (const group of [...leftGroups, ...rightGroups]) {
      const parsed = parseHextet(group);
      if (parsed === null) return null;
      values.push(parsed);
    }
    const missing = 8 - values.length;
    if (missing < 1) return null;
    return [
      ...values.slice(0, leftGroups.length),
      ...Array.from({ length: missing }, () => 0),
      ...values.slice(leftGroups.length),
    ];
  }

  const groups = working.split(":");
  if (groups.length !== 8) return null;
  const values: number[] = [];
  for (const group of groups) {
    const parsed = parseHextet(group);
    if (parsed === null) return null;
    values.push(parsed);
  }
  return values;
}

function isPrivateOrReservedIpv6(groups: number[]): boolean {
  const [h0 = 0, h1 = 0, h2 = 0, h3 = 0, h4 = 0, h5 = 0, h6 = 0, h7 = 0] = groups;
  if (groups.every((g) => g === 0)) return true; // ::
  if (h0 === 0 && h1 === 0 && h2 === 0 && h3 === 0 && h4 === 0 && h5 === 0 && h6 === 0 && h7 === 1) {
    return true; // ::1
  }
  if ((h0 & 0xffc0) === 0xfe80) return true; // fe80::/10
  if ((h0 & 0xfe00) === 0xfc00) return true; // fc00::/7
  if ((h0 & 0xff00) === 0xff00) return true; // ff00::/8
  if (h0 === 0x2001 && h1 === 0x0db8) return true; // 2001:db8::/32
  if (h0 === 0 && h1 === 0 && h2 === 0 && h3 === 0 && h4 === 0 && h5 === 0xffff) {
    // IPv4-mapped ::ffff:a.b.c.d (and its hex-expanded form).
    return isPrivateOrReservedIpv4([h6 >> 8, h6 & 0xff, h7 >> 8, h7 & 0xff]);
  }
  return false;
}

/**
 * Pure check: true when `ip` is in a private/reserved range (or cannot be
 * parsed as an IP at all, failing closed). Handles IPv4, IPv6, zone ids,
 * bracketed IPv6 literals, and IPv4-mapped IPv6 addresses.
 */
export function isPrivateOrReservedIp(ip: string): boolean {
  if (typeof ip !== "string") return true;
  let candidate = ip.trim().toLowerCase();
  if (candidate.startsWith("[") && candidate.endsWith("]")) {
    candidate = candidate.slice(1, -1);
  }
  const withoutZone = candidate.split("%")[0] ?? "";
  if (!withoutZone) return true;
  if (withoutZone.includes(":")) {
    const parsed = parseIpv6(withoutZone);
    if (!parsed) return true;
    return isPrivateOrReservedIpv6(parsed);
  }
  const v4 = parseIpv4(withoutZone);
  if (!v4) return true;
  return isPrivateOrReservedIpv4(v4);
}

function defaultLookup(hostname: string): Promise<DnsLookupAllResult> {
  return lookup(hostname, { all: true });
}

async function lookupWithTimeout(
  lookupFn: PublicHttpLookupFn,
  hostname: string,
): Promise<unknown> {
  let timer: ReturnType<typeof setTimeout> | undefined;
  try {
    return await Promise.race([
      Promise.resolve().then(() => lookupFn(hostname, { all: true })),
      new Promise<never>((_, reject) => {
        timer = setTimeout(() => reject(new Error("dns lookup timeout")), DNS_TIMEOUT_MS);
      }),
    ]);
  } finally {
    if (timer) clearTimeout(timer);
  }
}

function extractAddresses(resolved: unknown): string[] {
  const addresses: string[] = [];
  const pushEntry = (entry: unknown): void => {
    if (typeof entry === "string") {
      const trimmed = entry.trim();
      if (trimmed) addresses.push(trimmed);
      return;
    }
    if (entry && typeof entry === "object") {
      const address = (entry as { address?: unknown }).address;
      if (typeof address === "string" && address.trim()) addresses.push(address.trim());
    }
  };
  if (Array.isArray(resolved)) {
    for (const entry of resolved) pushEntry(entry);
  } else {
    pushEntry(resolved);
  }
  return addresses;
}

/**
 * Fail-closed SSRF gate for server-side fetches of user-supplied URLs.
 * Blocks non-http(s), credentialed, host-blocked, and private/reserved
 * IP-literal URLs before DNS; after DNS, any private/reserved resolved
 * address (or any DNS error/timeout/empty result) blocks the fetch.
 */
export async function assertPublicHttpUrl(
  raw: string,
  lookupFn?: PublicHttpLookupFn,
): Promise<AssertPublicHttpUrlResult> {
  if (typeof raw !== "string" || !raw.trim()) {
    return { ok: false, reason: "invalid_url" };
  }
  let parsed: URL;
  try {
    parsed = new URL(raw.trim());
  } catch {
    return { ok: false, reason: "invalid_url" };
  }
  if (parsed.protocol !== "http:" && parsed.protocol !== "https:") {
    return { ok: false, reason: "invalid_url" };
  }
  if (parsed.username || parsed.password) {
    return { ok: false, reason: "invalid_url" };
  }
  const hostname = parsed.hostname;
  if (!hostname) {
    return { ok: false, reason: "invalid_url" };
  }

  const unbracketed = hostname.startsWith("[") && hostname.endsWith("]")
    ? hostname.slice(1, -1)
    : hostname;
  const hostWithoutZone = unbracketed.split("%")[0] ?? "";

  // IP literals never reach DNS: private/reserved literals are blocked and
  // public literals are their own resolved address.
  const v4Literal = parseIpv4(hostWithoutZone);
  const v6Literal = hostWithoutZone.includes(":") ? parseIpv6(hostWithoutZone) : null;
  if (v4Literal || v6Literal) {
    if (isPrivateOrReservedIp(hostWithoutZone)) {
      return { ok: false, reason: "blocked_host" };
    }
    return { ok: true, url: parsed.toString() };
  }
  if (hostWithoutZone.includes(":")) {
    return { ok: false, reason: "invalid_url" };
  }

  const normalizedHost = hostWithoutZone.toLowerCase().replace(/\.$/, "");
  if (
    normalizedHost === "localhost" ||
    normalizedHost.endsWith(".localhost") ||
    normalizedHost.endsWith(".local") ||
    normalizedHost.endsWith(".internal")
  ) {
    return { ok: false, reason: "blocked_host" };
  }
  if (!normalizedHost.includes(".")) {
    return { ok: false, reason: "blocked_host" };
  }

  let resolved: unknown;
  try {
    resolved = await lookupWithTimeout(lookupFn ?? defaultLookup, normalizedHost);
  } catch {
    return { ok: false, reason: "dns_failed" };
  }
  const addresses = extractAddresses(resolved);
  if (!addresses.length) {
    return { ok: false, reason: "dns_failed" };
  }
  if (addresses.some((address) => isPrivateOrReservedIp(address))) {
    return { ok: false, reason: "resolves_private" };
  }
  return { ok: true, url: parsed.toString() };
}
