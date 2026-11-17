import { spawn } from "node:child_process";
import { existsSync, readFileSync } from "node:fs";
import { createRequire } from "node:module";
import { join } from "node:path";
import { fileURLToPath } from "node:url";
import { makeDevEnv } from "./dev-env.mjs";

const mode = process.argv[2];
const port = Number(process.argv[3] ?? (mode === "mockup" ? 3001 : 3000));
if (mode !== "mockup" && mode !== "prod") {
  console.error("Usage: node scripts/dev.mjs <mockup|prod> [port]");
  process.exit(1);
}
if (!Number.isInteger(port) || port < 1 || port > (mode === "prod" ? 65534 : 65535)) {
  console.error("Invalid dev port.");
  process.exit(1);
}

const root = fileURLToPath(new URL("../", import.meta.url));
const web = fileURLToPath(new URL("../apps/web/", import.meta.url));
const prodEnvFile = join(root, ".env.local");
if (mode === "prod" && !existsSync(prodEnvFile)) {
  console.error("Missing root .env.local for local prod.");
  process.exit(1);
}

function loadMockupEnv() {
  const envFiles = [];
  for (const directory of [root, web]) {
    for (const name of [".env", ".env.local", ".env.development", ".env.development.local"]) {
      const path = join(directory, name);
      if (!existsSync(path)) continue;
      envFiles.push(readFileSync(path, "utf8"));
    }
  }
  return makeDevEnv("mockup", process.env, envFiles);
}

const require = createRequire(import.meta.url);
const next = require.resolve("next/dist/bin/next");
const children = [];
let stopping = false;

function stop(code, signal = "SIGTERM") {
  if (stopping) return;
  stopping = true;
  process.exitCode = code;
  for (const child of children) child.kill(signal);
}

function start(port, env) {
  const child = spawn(process.execPath, [next, "dev", "-H", "127.0.0.1", "-p", String(port)], {
    cwd: web,
    env,
    stdio: "inherit",
  });
  children.push(child);
  child.on("error", (error) => {
    console.error(`Could not start Next.js: ${error.message}`);
    stop(1);
  });
  child.on("exit", (code) => stop(code ?? 1));
}

process.on("SIGINT", () => stop(130, "SIGINT"));
process.on("SIGTERM", () => stop(143));

if (mode === "prod") {
  start(port, {
    ...makeDevEnv("prod", process.env, [readFileSync(prodEnvFile, "utf8")]),
    TRENDRAIL_LOCAL_MOCKUP_PORT: String(port + 1),
    NEXT_PUBLIC_MOCKUP_URL: "/mock",
  });
  start(port + 1, { ...loadMockupEnv(), TRENDRAIL_MOCK_BASE_PATH: "/mock" });
} else {
  start(port, { ...loadMockupEnv(), TRENDRAIL_MOCK_BASE_PATH: "" });
}
