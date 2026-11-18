/** Runtime-neutral variant parsing. Safe to import from server code and the proxy gate. */

export type AppVariant = "prod" | "mockup" | "live";

export function appVariant(): AppVariant {
  const value = process.env.APP_VARIANT;
  return value === "mockup" || value === "live" ? value : "prod";
}
