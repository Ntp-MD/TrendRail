import type { NextConfig } from "next";

const devMode = process.env.NODE_ENV === "development" ? process.env.TRENDRAIL_DEV_MODE : "";

const nextConfig: NextConfig = {
  devIndicators: false,
  distDir: devMode === "prod" ? ".next-local-prod" : ".next",
  reactStrictMode: true,
  agentRules: false,
  // Sandboxed runners cannot spawn the TypeScript CLI; type-check through worker threads.
  experimental: { useTypeScriptCli: false, workerThreads: true },
  allowedDevOrigins: ["127.0.0.1"],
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
