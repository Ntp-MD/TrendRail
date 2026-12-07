import { lookup } from "node:dns/promises";
import { request as httpRequest } from "node:http";
import { request as httpsRequest } from "node:https";
import { BlockList, isIP } from "node:net";

const bodyLimit = 1024 * 1024;
const blocked = new BlockList();
for (const [address, bits] of [
  ["0.0.0.0", 8],
  ["10.0.0.0", 8],
  ["100.64.0.0", 10],
  ["127.0.0.0", 8],
  ["169.254.0.0", 16],
  ["172.16.0.0", 12],
  ["192.0.0.0", 24],
  ["192.0.2.0", 24],
  ["192.88.99.0", 24],
  ["192.168.0.0", 16],
  ["198.18.0.0", 15],
  ["198.51.100.0", 24],
  ["203.0.113.0", 24],
  ["224.0.0.0", 3],
] as const)
  blocked.addSubnet(address, bits, "ipv4");
for (const [address, bits] of [
  ["2001::", 23],
  ["2001:db8::", 32],
  ["2002::", 16],
  ["3fff::", 20],
] as const) {
  blocked.addSubnet(address, bits, "ipv6");
}

export function normalizePilotUrl(input: string): URL {
  // biome-ignore lint/suspicious/noControlCharactersInRegex: Reject URL characters the parser would silently remove.
  if (input.length > 2048 || /[\u0000-\u0020\u007f]/u.test(input)) throw new Error("Invalid URL");
  const url = new URL(input);
  const host = url.hostname.replace(/^\[|\]$/g, "");
  if (
    !["http:", "https:"].includes(url.protocol) ||
    url.port ||
    url.username ||
    url.password ||
    isIP(host) ||
    !host.includes(".") ||
    /(?:^|\.)(?:localhost|local|internal|test|invalid|example|onion)\.?$/i.test(host)
  ) {
    throw new Error("Unsupported URL");
  }
  url.hash = "";
  return url;
}

type Page =
  | { status: "ok"; body: string; httpStatus: number }
  | { status: "unsupported" | "read_failed"; httpStatus?: number };
type Hop = Page | { status: "redirect"; location: string };

function publicAddress(address: string, family: number): boolean {
  if (family === 4) return !blocked.check(address, "ipv4");
  return family === 6 && /^[23][\da-f]{3}:/i.test(address) && !blocked.check(address, "ipv6");
}

function readHop(url: URL, address: string, signal: AbortSignal): Promise<Hop> {
  return new Promise((resolve, reject) => {
    const request = url.protocol === "https:" ? httpsRequest : httpRequest;
    // Connect to the validated numeric address. Host and TLS still identify the original site.
    const req = request(
      {
        hostname: address,
        protocol: url.protocol,
        servername: url.hostname,
        path: url.pathname + url.search,
        headers: {
          host: url.host,
          accept: "text/html, application/xhtml+xml, text/plain",
          "accept-encoding": "identity",
        },
        agent: false,
        signal,
      },
      (res) => {
        const httpStatus = res.statusCode ?? 0;
        if ([301, 302, 303, 307, 308].includes(httpStatus) && res.headers.location) {
          resolve({ status: "redirect", location: res.headers.location });
          res.destroy();
          return;
        }
        if (
          httpStatus !== 200 ||
          !/^(?:text\/(?:html|plain)|application\/xhtml\+xml)\s*(?:;|$)/i.test(
            res.headers["content-type"] ?? "",
          ) ||
          (res.headers["content-encoding"] && res.headers["content-encoding"] !== "identity") ||
          Number(res.headers["content-length"]) > bodyLimit
        ) {
          resolve({
            status:
              httpStatus === 200 || httpStatus === 401 || httpStatus === 403
                ? "unsupported"
                : "read_failed",
            httpStatus,
          });
          res.destroy();
          return;
        }
        const chunks: Buffer[] = [];
        let size = 0;
        res.on("error", reject);
        res.on("data", (chunk: Buffer) => {
          size += chunk.length;
          if (size > bodyLimit) {
            resolve({ status: "unsupported", httpStatus });
            res.destroy();
            return;
          }
          chunks.push(chunk);
        });
        res.on("end", () =>
          resolve({ status: "ok", body: Buffer.concat(chunks).toString("utf8"), httpStatus }),
        );
      },
    );
    req.on("error", reject);
    req.end();
  });
}

export async function fetchPilotPage(input: string): Promise<Page> {
  let url: URL;
  try {
    url = normalizePilotUrl(input);
  } catch {
    return { status: "read_failed" };
  }
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), 8_000);
  const { signal } = controller;
  const deadline = new Promise<null>((resolve) => {
    signal.addEventListener("abort", () => resolve(null), { once: true });
  });
  try {
    for (let hop = 0; hop <= 3; hop += 1) {
      const addresses = await Promise.race([lookup(url.hostname, { all: true }), deadline]);
      if (!addresses) return { status: "read_failed" };
      if (
        !addresses.length ||
        addresses.some(({ address, family }) => !publicAddress(address, family))
      ) {
        return { status: "unsupported" };
      }
      const address = addresses.find((entry) => entry.family === 4) ?? addresses[0];
      const page = await readHop(url, address.address, signal);
      if (page.status !== "redirect") return page;
      if (hop === 3) return { status: "unsupported" };
      url = normalizePilotUrl(new URL(page.location, url).href);
    }
  } catch {
    return { status: "read_failed" };
  } finally {
    clearTimeout(timer);
  }
  return { status: "unsupported" };
}

const fold = (value: string) => value.normalize("NFKC").toLowerCase().trim().replace(/\s+/g, " ");
const clean = (value: string) =>
  value
    .replace(/<[^>]*>/g, " ")
    // biome-ignore lint/suspicious/noControlCharactersInRegex: Drop control characters from excerpts.
    .replace(/[\u0000-\u001f\u007f]/gu, " ")
    .replace(/\s+/g, " ")
    .trim();
const amount = /^(?:\d+|\d{1,3}(?:,\d{3})+)(?:\.\d{1,2})?$/;
const priceToken = /(?:THB|฿)\s*([\d,.]+)|([\d,.]+)\s*(?:THB\b|บาท)/giu;
type Price =
  | { status: "ok"; value: number; excerpt: string }
  | { status: "ambiguous" | "field_not_found" | "unsupported" };

function hasSchemaType(node: Record<string, unknown>, type: "Offer" | "MenuItem"): boolean {
  return [node["@type"]]
    .flat()
    .some(
      (value) =>
        typeof value === "string" && value.replace(/^https?:\/\/schema\.org\//i, "") === type,
    );
}

export function extractPilotPrice(html: string, label: string): Price {
  const name = fold(label);
  if (!name) return { status: "field_not_found" };
  const page = html.replace(/<!--[\s\S]*?-->/g, "");
  const prices = new Map<number, string>();
  const add = (value: unknown, evidence: (raw: string) => string) => {
    if (typeof value !== "number" && typeof value !== "string") return;
    const raw = String(value).trim();
    const parsed = Number(raw.replace(/,/g, ""));
    if (amount.test(raw) && parsed >= 0 && parsed < 10_000_000_000 && !prices.has(parsed)) {
      prices.set(parsed, clean(evidence(raw)).slice(0, 500));
    }
  };
  const visit = (node: unknown, depth = 0): void => {
    if (depth > 30 || !node || typeof node !== "object") return;
    if (Array.isArray(node)) {
      for (const item of node) visit(item, depth + 1);
      return;
    }
    const fields = node as Record<string, unknown>;
    const matchedName = [
      fields.name,
      fields.itemOffered && (fields.itemOffered as { name?: unknown }).name,
    ].find((value): value is string => typeof value === "string" && fold(value) === name);
    if (matchedName) {
      for (const offer of [fields, ...[fields.offers].flat()]) {
        if (!offer || typeof offer !== "object") continue;
        const value = offer as Record<string, unknown>;
        if (
          (hasSchemaType(value, "Offer") ||
            (value === fields && hasSchemaType(fields, "MenuItem"))) &&
          value.priceCurrency === "THB"
        ) {
          add(value.price, (raw) => `${matchedName} — ${raw} THB`);
        }
      }
    }
    for (const child of Object.values(fields)) visit(child, depth + 1);
  };
  for (const block of page.matchAll(
    /<script\b[^>]*\btype\s*=\s*["']application\/ld\+json["'][^>]*>([\s\S]*?)<\/script\s*>/gi,
  )) {
    try {
      visit(JSON.parse(block[1]));
    } catch {
      // Malformed metadata is ignored.
    }
  }
  if (!prices.size) {
    const visible = page
      .replace(/<(script|style|template|noscript|del|s|strike|head)\b[^>]*>[\s\S]*?<\/\1\s*>/gi, "")
      .replace(/<\/?(?:p|div|li|tr|section|br|h[1-6])\b[^>]*>/gi, "\n")
      .replace(/&nbsp;|&#160;/gi, " ")
      .replace(/&#3647;|&#x0e3f;/gi, "฿");
    let hasText = false;
    for (const line of visible.split(/\r?\n/)) {
      const text = fold(clean(line));
      if (text) hasText = true;
      if (
        !name ||
        text.length > 240 ||
        !text.startsWith(name) ||
        !/^[\s:–—-]*(?:thb|฿|\d)/i.test(text.slice(name.length))
      )
        continue;
      for (const match of text.slice(name.length).matchAll(priceToken)) {
        add(match[1] ?? match[2], () => `${text.slice(0, name.length)} — ${match[0]}`);
      }
    }
    if (!hasText) return { status: "unsupported" };
  }
  if (prices.size !== 1) return { status: prices.size ? "ambiguous" : "field_not_found" };
  const [value, excerpt] = [...prices][0];
  return { status: "ok", value, excerpt };
}
