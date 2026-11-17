import type { NextConfig } from "next";

const devMode = process.env.NODE_ENV === "development" ? process.env.TRENDRAIL_DEV_MODE : "";
const mockupPort = devMode === "prod" ? process.env.TRENDRAIL_LOCAL_MOCKUP_PORT : undefined;
const mockPrefix = devMode === "mockup" ? process.env.TRENDRAIL_MOCK_BASE_PATH : undefined;

const nextConfig: NextConfig = {
  basePath: mockPrefix === "/mock" ? mockPrefix : "",
  distDir:
    devMode === "mockup" ? ".next-mockup" : devMode === "prod" ? ".next-local-prod" : ".next",
  reactStrictMode: true,
  agentRules: false,
  allowedDevOrigins: ["127.0.0.1", "172.16.11.228"],
  async redirects() {
    return [
      ...(mockupPort ? [{ source: "/", destination: "/live", permanent: false }] : []),
      { source: "/dashboard-live.html", destination: "/live", permanent: false },
      { source: "/dashboard.html", destination: "/live", permanent: false },
      { source: "/app/dashboard.html", destination: "/live", permanent: false },
    ];
  },
  async rewrites() {
    return mockupPort
      ? {
          beforeFiles: [
            {
              source: "/mock/:path*",
              destination: `http://127.0.0.1:${mockupPort}/mock/:path*`,
            },
          ],
        }
      : [];
  },
};

export default nextConfig;
