import { parseEnv } from "node:util";

export function makeDevEnv(mode, initial, envFiles) {
  if (mode !== "prod") throw new Error(`Unsupported dev mode: ${mode}`);
  const env = { ...initial };
  Object.assign(env, parseEnv(envFiles[0]));
  env.APP_VARIANT = "prod";
  env.TRENDRAIL_DEV_MODE = "prod";
  return env;
}
