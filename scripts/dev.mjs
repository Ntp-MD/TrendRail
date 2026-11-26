import { spawn } from "node:child_process";
import { existsSync, readdirSync, readFileSync } from "node:fs";
import { createRequire } from "node:module";
import { delimiter, join } from "node:path";
import { fileURLToPath } from "node:url";
import { makeDevEnv } from "./dev-env.mjs";

const mode = process.argv[2];
const port = Number(process.argv[3] ?? 3000);
if (mode !== "mockup" && mode !== "prod" && mode !== "both") {
  console.error("Usage: node scripts/dev.mjs <mockup|prod|both> [port]");
  process.exit(1);
}
if (!Number.isInteger(port) || port < 1 || port > 65535) {
  console.error("Invalid dev port.");
  process.exit(1);
}

const root = fileURLToPath(new URL("../", import.meta.url));
const web = fileURLToPath(new URL("../apps/web/", import.meta.url));
const prodEnvFile = join(root, ".env.local");
if ((mode === "prod" || mode === "both") && !existsSync(prodEnvFile)) {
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

/** Locate the Vercel-built Python 3.13 runtime and site-packages for local reach_youtube. */
function resolveReachPython() {
  const script = join(web, "api", "reach_youtube.py");
  const venvDir = join(web, ".vercel", "python", ".venv");
  const cfgPath = join(venvDir, "pyvenv.cfg");
  if (!existsSync(script) || !existsSync(cfgPath)) return null;
  const home = readFileSync(cfgPath, "utf8").match(/^\s*home\s*=\s*(.+)$/m)?.[1]?.trim();
  if (!home) return null;
  if (process.platform === "win32") {
    const pythonBin = join(home, "python.exe");
    const sitePackages = join(venvDir, "Lib", "site-packages");
    return existsSync(pythonBin) && existsSync(sitePackages)
      ? { pythonBin, sitePackages, script }
      : null;
  }
  const venvBin = join(venvDir, "bin", "python");
  const pythonBin = existsSync(venvBin) ? venvBin : join(home, "python3");
  const libDir = join(venvDir, "lib");
  const pyDir = existsSync(libDir)
    ? readdirSync(libDir).find((entry) => entry.startsWith("python"))
    : undefined;
  const sitePackages = pyDir ? join(libDir, pyDir, "site-packages") : "";
  return existsSync(pythonBin) && sitePackages && existsSync(sitePackages)
    ? { pythonBin, sitePackages, script }
    : null;
}

function startProd(port) {
  const env = makeDevEnv("prod", process.env, [readFileSync(prodEnvFile, "utf8")]);
  env.NEXT_PUBLIC_SITE_URL = `http://localhost:${port}`;
  if (!env.REACH_YOUTUBE_LOCAL_URL) {
    const reach = resolveReachPython();
    if (reach) {
      const reachPort = Number(env.REACH_YOUTUBE_PORT || (port === 3000 ? 3002 : port + 1));
      const child = spawn(reach.pythonBin, [reach.script, String(reachPort)], {
        cwd: root,
        env: {
          ...env,
          PYTHONPATH: [reach.sitePackages, env.PYTHONPATH].filter(Boolean).join(delimiter),
        },
        stdio: "inherit",
      });
      children.push(child);
      child.on("error", (error) => {
        console.error(`Could not start reach_youtube: ${error.message}`);
        stop(1);
      });
      child.on("exit", (code) => stop(code ?? 1));
      env.REACH_YOUTUBE_LOCAL_URL = `http://127.0.0.1:${reachPort}/api/reach_youtube`;
    }
  }
  start(port, env);
}

if (mode === "prod") {
  startProd(port);
} else if (mode === "mockup") {
  start(port, loadMockupEnv());
} else {
  start(3000, loadMockupEnv());
  startProd(3001);
}
