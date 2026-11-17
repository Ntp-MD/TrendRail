import { spawn } from "node:child_process";
import { existsSync, readFileSync } from "node:fs";
import { createRequire } from "node:module";
import { join } from "node:path";
import { fileURLToPath } from "node:url";
import { makeDevEnv } from "./dev-env.mjs";

const mode = process.argv[2];
if (mode !== "mockup" && mode !== "prod") {
  console.error("Usage: node scripts/dev.mjs <mockup|prod>");
  process.exit(1);
}

const root = fileURLToPath(new URL("../", import.meta.url));
const web = fileURLToPath(new URL("../apps/web/", import.meta.url));
const envFiles = [];

if (mode === "prod") {
  const envFile = new URL("../.env.local", import.meta.url);
  if (!existsSync(envFile)) {
    console.error("Missing root .env.local for local prod.");
    process.exit(1);
  }
  envFiles.push(readFileSync(envFile, "utf8"));
} else {
  for (const directory of [root, web]) {
    for (const name of [".env", ".env.local", ".env.development", ".env.development.local"]) {
      const path = join(directory, name);
      if (!existsSync(path)) continue;
      envFiles.push(readFileSync(path, "utf8"));
    }
  }
}

const env = makeDevEnv(mode, process.env, envFiles);
const require = createRequire(import.meta.url);
const next = require.resolve("next/dist/bin/next");
const child = spawn(
  process.execPath,
  [next, "dev", "-H", "127.0.0.1", "-p", mode === "mockup" ? "3001" : "3000"],
  { cwd: web, env, stdio: "inherit" },
);
for (const signal of ["SIGINT", "SIGTERM"]) {
  process.on(signal, () => child.kill(signal));
}
child.on("error", (error) => {
  console.error(`Could not start Next.js: ${error.message}`);
  process.exitCode = 1;
});
child.on("exit", (code, signal) => {
  if (signal) process.exitCode = signal === "SIGINT" ? 130 : 1;
  else process.exitCode = code ?? 1;
});
