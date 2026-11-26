import { parseEnv } from "node:util";

export function makeDevEnv(mode, initial, envFiles) {
  const env = { ...initial };
  if (mode === "prod") {
    Object.assign(env, parseEnv(envFiles[0]));
  } else {
    // Predefine file keys so Next does not load their values into the mockup process.
    for (const content of envFiles) {
      for (const line of content.split(/\r?\n/)) {
        const key = line.match(/^\s*(?:export\s+)?([A-Za-z_][A-Za-z0-9_]*)\s*=/)?.[1];
        if (key) env[key] = "";
      }
    }
    for (const key of Object.keys(env)) {
      if (/^(?:SUPABASE_|NEXT_PUBLIC_SUPABASE_|VERCEL_|E2E_PROD_|REACH_)/.test(key)) env[key] = "";
    }
  }
  env.APP_VARIANT = mode;
  env.TRENDRAIL_DEV_MODE = mode;
  return env;
}
