import type { NextConfig } from "next";

const devMode = process.env.NODE_ENV === "development" ? process.env.TRENDRAIL_DEV_MODE : "";

const nextConfig: NextConfig = {
  poweredByHeader: false,
  devIndicators: false,
  distDir: devMode === "prod" ? ".next-local-prod" : ".next",
  reactStrictMode: true,
  agentRules: false,
  // Sandboxed runners cannot spawn the TypeScript CLI; type-check through worker threads.
  experimental: { useTypeScriptCli: false, workerThreads: true },
  allowedDevOrigins: ["127.0.0.1"],
  async headers() {
    return [
      {
        source: "/:path*",
        headers: [
          {
            key: "Strict-Transport-Security",
            value: "max-age=63072000; includeSubDomains; preload",
          },
          { key: "X-Content-Type-Options", value: "nosniff" },
          { key: "X-Frame-Options", value: "DENY" },
          { key: "Referrer-Policy", value: "no-referrer" },
          {
            key: "Permissions-Policy",
            value: "camera=(), microphone=(), geolocation=()",
          },
          {
            key: "Content-Security-Policy",
            value: "frame-ancestors 'none'; base-uri 'self'; form-action 'self'",
          },
        ],
      },
      {
        source: "/assets/fonts/:path*",
        headers: [
          {
            key: "Cache-Control",
            value: "public, max-age=31536000, immutable",
          },
        ],
      },
    ];
  },
  async redirects() {
    return [
      ...["analysis", "ideas", "plan"].map((page) => ({
        source: `/live/${page}`,
        destination: "/live#raily",
        permanent: false,
      })),
      { source: "/dashboard-live.html", destination: "/live", permanent: false },
      { source: "/dashboard.html", destination: "/live", permanent: false },
      { source: "/app/dashboard.html", destination: "/live", permanent: false },
    ];
  },
  async rewrites() {
    return { beforeFiles: [{ source: "/", destination: "/live" }] };
  },
};

export default nextConfig;
