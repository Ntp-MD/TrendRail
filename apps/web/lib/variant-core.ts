/** Runtime-neutral variant parsing. Safe to import from server code and the proxy gate. */

/** "mockup" stays in the union only for in-flight code; no runtime path returns it. */
export type AppVariant = "prod" | "live" | "mockup";

export function appVariant(): AppVariant {
  const value = process.env.APP_VARIANT;
  return value === "live" ? value : "prod";
}

/**
 * Open access: prod serves every visitor as the shared owner with no login and
 * no workspaces. Only takes effect with APP_VARIANT=prod; other variants keep
 * their own rules so previews stay read-only.
 */
export function isOpenAccess(): boolean {
  return process.env.OPEN_ACCESS === "1";
}
