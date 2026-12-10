import { createServerClient } from "@supabase/ssr";
import { type NextRequest, NextResponse } from "next/server";
import { canAppAccess } from "@/lib/auth/app-access";
import { isWorkspaceInvitePath, loginPath } from "@/lib/auth/next";
import { isStaleSessionError } from "@/lib/auth/session-error";
import { appVariant, isOpenAccess } from "@/lib/variant-core";

/** Exact machine routes only: no broad prefix exemption for future /api paths. */
const AGENT_MACHINE_PATHS = new Set([
  "/api/agent/v1/pairing/start",
  "/api/agent/v1/pairing/token",
  "/api/agent/v1/token",
  "/api/agent/v1/heartbeat",
  "/api/agent/v1/source-ready",
  "/api/agent/v1/claim",
  "/api/agent/v1/renew",
  "/api/agent/v1/cancel-ack",
  "/api/agent/v1/complete",
]);

/**
 * Approved guest/public boundary for Rail. These handlers resolve identity themselves,
 * perform no private reads without a verified workspace, and enforce their own body caps,
 * single-flight, and burst limits; the proxy must not require a session for public help.
 * The panel's session hint returns only mode and workspace name.
 */
const RAIL_PUBLIC_PATHS = new Set(["/api/support-chat", "/api/rail/session"]);

/**
 * Central RAG public boundary (Phase 1.2-1.4): cron routes authenticate with
 * their own secret, central search reads public chunks only, and the free
 * chat enforces its own per-IP daily quota. None may bounce to login.
 */
const CENTRAL_PUBLIC_PATHS = new Map<string, string>([
  ["/api/cron/central-ingest", "GET"],
  ["/api/cron/central-consensus", "GET"],
  ["/api/cron/authority-ingest", "GET"],
  ["/api/cron/pain-points", "GET"],
  ["/api/cron/weekly-digest", "GET"],
  ["/api/cron/morning-brief", "GET"],
  ["/api/cron/crowd-index", "GET"],
  ["/api/central/search", "GET"],
  ["/api/central/chat", "POST"],
  ["/chat", "GET"],
]);

/**
 * Phase 4.1 one-click unsubscribe: Email/LINE clients carry only the
 * HMAC-signed `?token=` link (GET) or POST it back (RFC 8058), never a
 * session. The handler verifies the token before touching any row.
 */
const BRIEF_UNSUBSCRIBE_PATH = "/api/brief/unsubscribe";

function agentMachineResponse(status: number, code: string): Response {
  return new Response(JSON.stringify({ error: code }), {
    status,
    headers: { "Content-Type": "application/json", "Cache-Control": "no-store" },
  });
}

function needsAuth(pathname: string): boolean {
  if (pathname === "/api/health") return false;
  if (pathname === "/api/share" || pathname.startsWith("/api/share/")) return false;
  return (
    pathname === "/" ||
    pathname === "/live" ||
    pathname.startsWith("/live/") ||
    pathname.startsWith("/api/")
  );
}

/** Clear the Supabase SSR auth cookie and any chunked variants after a stale session. */
function clearAuthCookies(request: NextRequest, response: NextResponse): void {
  for (const { name } of request.cookies.getAll()) {
    if (name.includes("-auth-token")) {
      response.cookies.set(name, "", { maxAge: 0, path: "/" });
    }
  }
}
const REQUEST_ID_PATTERN = /^[A-Za-z0-9._-]{8,64}$/;

/** Echo a trusted caller id only when it is header-safe; otherwise mint a fresh UUID. */
function requestIdFor(request: NextRequest): string {
  const incoming = request.headers.get("x-request-id");
  return incoming && REQUEST_ID_PATTERN.test(incoming) ? incoming : crypto.randomUUID();
}

export async function proxy(request: NextRequest) {
  const requestId = requestIdFor(request);
  const started = Date.now();
  try {
    const response = await handleRequest(request, requestId);
    response.headers.set("x-request-id", requestId);
    console.log(
      JSON.stringify({
        level: response.status >= 500 ? "error" : "info",
        event: "request",
        request_id: requestId,
        method: request.method,
        path: request.nextUrl.pathname,
        status: response.status,
        duration_ms: Date.now() - started,
      }),
    );
    return response;
  } catch (err) {
    const message = err instanceof Error ? err.message : "unknown error";
    console.error(
      JSON.stringify({
        level: "error",
        event: "proxy_failed",
        request_id: requestId,
        path: request.nextUrl.pathname,
        error: message,
      }),
    );
    throw err;
  }
}

async function handleRequest(request: NextRequest, requestId: string) {
  const { pathname } = request.nextUrl;
  const app = appVariant();

  // Machine endpoints authenticate with their own device credential. Reject them before
  // any Supabase client is created in live, and only exempt the exact allowlist.
  if (pathname.startsWith("/api/agent/v1/")) {
    if (app !== "prod" || process.env.DEVICE_AGENT_ENABLED !== "1") {
      return agentMachineResponse(403, "agent_disabled");
    }
    if (!AGENT_MACHINE_PATHS.has(pathname)) {
      return agentMachineResponse(404, "unknown_agent_route");
    }
    return NextResponse.next();
  }

  if (app === "live") {
    // Phase 5 retiral: the live project no longer serves workspace data; enable this on the
    // live deployment after the prod share links go live.
    if (process.env.LIVE_RETIRED === "1") {
      if (pathname === "/retired" || pathname === "/api/health") return NextResponse.next();
      return NextResponse.redirect(new URL("/retired", request.url));
    }
    if (pathname === "/") return NextResponse.redirect(new URL("/live", request.url));
    if (pathname === "/join" || pathname.startsWith("/join/")) {
      return NextResponse.redirect(new URL("/live", request.url));
    }
    if (
      pathname === "/share" ||
      pathname.startsWith("/share/") ||
      pathname === "/api/share" ||
      pathname.startsWith("/api/share/")
    ) {
      return NextResponse.redirect(new URL("/live", request.url));
    }
    if (
      pathname === "/live/settings" ||
      pathname.startsWith("/live/settings/") ||
      pathname === "/live/trash" ||
      pathname.startsWith("/live/trash/") ||
      pathname === "/live/join" ||
      pathname.startsWith("/live/join/") ||
      /^\/live\/items\/[^/]+\/edit\/?$/.test(pathname)
    ) {
      return NextResponse.redirect(new URL("/live", request.url));
    }
    if (request.method !== "GET" && request.method !== "HEAD") {
      return new NextResponse("Read-only live deployment", { status: 403 });
    }
    return NextResponse.next();
  }

  if (app === "prod" && isOpenAccess()) {
    // No sessions in open mode: every visitor shares the configured owner scope.
    // Fail fast without it, since all data reads and writes scope to that owner.
    if (!process.env.SUPABASE_USER_ID) {
      console.error(
        JSON.stringify({ level: "error", event: "auth_owner_missing", request_id: requestId }),
      );
      return new NextResponse("Authentication is not configured", { status: 503 });
    }
    return NextResponse.next();
  }

  if (app === "prod" && RAIL_PUBLIC_PATHS.has(pathname)) {
    const expected = pathname === "/api/support-chat" ? "POST" : "GET";
    if (request.method !== expected) {
      return new NextResponse("Method not allowed", { status: 405 });
    }
    return NextResponse.next();
  }

  const centralPublicMethod = CENTRAL_PUBLIC_PATHS.get(pathname);
  if (centralPublicMethod) {
    if (request.method !== centralPublicMethod) {
      return new NextResponse("Method not allowed", { status: 405 });
    }
    return NextResponse.next();
  }

  if (pathname === BRIEF_UNSUBSCRIBE_PATH) {
    if (request.method !== "GET" && request.method !== "POST") {
      return new NextResponse("Method not allowed", { status: 405 });
    }
    return NextResponse.next();
  }

  if (!needsAuth(pathname)) return NextResponse.next();
  // The daily runner authenticates with the production-only Vercel Cron secret.
  if (
    request.method === "GET" &&
    (pathname === "/api/overview/competitor-url/daily" ||
      pathname === "/api/overview/competitor-url/daily/retry" ||
      pathname === "/api/cron/pulse-collect" ||
      pathname === "/api/cron/daily-monitor/collect" ||
      pathname === "/api/cron/daily-monitor/brief" ||
      pathname === "/api/cron/weekly-forecast" ||
      pathname === "/api/rail/index")
  )
    return NextResponse.next();

  if (!process.env.SUPABASE_USER_ID) {
    console.error(
      JSON.stringify({ level: "error", event: "auth_owner_missing", request_id: requestId }),
    );
    return new NextResponse("Authentication is not configured", { status: 503 });
  }

  const url = process.env.NEXT_PUBLIC_SUPABASE_URL;
  const key = process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY;
  if (!url || !key) {
    console.error(
      JSON.stringify({
        level: "error",
        event: "auth_config_missing",
        request_id: requestId,
        error: "NEXT_PUBLIC_SUPABASE_URL / NEXT_PUBLIC_SUPABASE_ANON_KEY missing",
      }),
    );
    return new NextResponse("Authentication is not configured", { status: 503 });
  }

  let response = NextResponse.next({ request });
  const supabase = createServerClient(url, key, {
    cookies: {
      getAll: () => request.cookies.getAll(),
      setAll: (cookiesToSet) => {
        for (const { name, value } of cookiesToSet) request.cookies.set(name, value);
        response = NextResponse.next({ request });
        for (const { name, value, options } of cookiesToSet)
          response.cookies.set(name, value, options);
      },
    },
  });

  const {
    data: { user },
    error,
  } = await supabase.auth.getUser();

  const sessionMissing =
    error?.name === "AuthSessionMissingError" || error?.message === "Auth session missing!";
  if (error && !sessionMissing && !isStaleSessionError(error)) {
    console.error(
      JSON.stringify({
        level: "error",
        event: "auth_check_failed",
        request_id: requestId,
        error: error.message,
      }),
    );
    return new NextResponse("Authentication is unavailable", { status: 503 });
  }

  if (!user) {
    if (request.method !== "GET" && request.method !== "HEAD") {
      return new NextResponse("Unauthorized", { status: 401 });
    }
    const login = new URL(loginPath({ next: `${pathname}${request.nextUrl.search}` }), request.url);
    const redirectToLogin = NextResponse.redirect(login);
    // An expired or corrupted session must not keep returning 503 on every refresh: clear
    // the unusable SSR cookie (and its chunks) so the login page starts clean.
    if (error) clearAuthCookies(request, redirectToLogin);
    return redirectToLogin;
  }

  // Invited accounts are not members yet, so the invite acceptance page itself must be
  // reachable; the page/action verifies the token and email lock.
  if (!isWorkspaceInvitePath(pathname) && !(await canAppAccess(user.id))) {
    return new NextResponse("Access is limited to workspace members", { status: 403 });
  }

  return response;
}

export const config = {
  matcher: ["/", "/live", "/live/:path*", "/api/:path*", "/join/:path*", "/share/:path*", "/chat"],
};
