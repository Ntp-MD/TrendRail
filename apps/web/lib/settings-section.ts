/**
 * Focused Settings section resolution.
 *
 * The `?section=` query is presentation-only: it never grants access and an unknown value must
 * not select an arbitrary component. A valid explicit section wins; otherwise recognized legacy
 * response flags pick the matching focused card; with no recognized flags the Account section is
 * the default. Only an explicit `section=all` returns the legacy full page.
 */

export const SETTINGS_SECTIONS = [
  "account",
  "workspace",
  "share",
  "data",
  "profiles",
  "jobs",
  "business",
  "brain",
  "brief",
  "devices",
] as const;

export type SettingsSection = (typeof SETTINGS_SECTIONS)[number];

export type SettingsResponseFlags = {
  passwordSet?: boolean | string | null;
  passwordError?: string | null;
  workspaceInvite?: string | null;
  accountInvite?: string | null;
  workspaceError?: string | null;
  workspaceArchived?: boolean | string | null;
  workspaceRestored?: boolean | string | null;
  workspaceRenamed?: boolean | string | null;
  workspaceDeleted?: boolean | string | null;
  shareLink?: string | null;
  collect?: boolean | string | null;
  cancel?: boolean | string | null;
  error?: string | null;
};

export const LEGACY_SETTINGS_HREF = "/live/settings";

export function isSettingsSection(value: unknown): value is SettingsSection {
  return typeof value === "string" && (SETTINGS_SECTIONS as readonly string[]).includes(value);
}

function hasValue(value: boolean | string | null | undefined): boolean {
  return value === true || (typeof value === "string" && value.length > 0);
}

/**
 * Resolve the focused section for a Settings request.
 *
 * @param rawSection `searchParams.section` as received (may be unknown or absent).
 * @param flags legacy response flags from the existing action redirects.
 * @returns a focused section, defaulting to `"account"`; `null` only for the explicit
 *   `section=all` legacy full-page fallback.
 */
export function resolveSettingsSection(
  rawSection: string | null | undefined,
  flags: SettingsResponseFlags = {},
): SettingsSection | null {
  if (rawSection === "all") return null;
  if (isSettingsSection(rawSection)) return rawSection;

  if (hasValue(flags.passwordSet) || hasValue(flags.passwordError)) return "account";
  if (
    hasValue(flags.workspaceInvite) ||
    hasValue(flags.accountInvite) ||
    hasValue(flags.workspaceError) ||
    hasValue(flags.workspaceArchived) ||
    hasValue(flags.workspaceRestored) ||
    hasValue(flags.workspaceRenamed) ||
    hasValue(flags.workspaceDeleted)
  ) {
    return "workspace";
  }
  if (hasValue(flags.shareLink)) return "share";
  if (hasValue(flags.collect) || hasValue(flags.cancel) || flags.error === "job") return "jobs";

  return "account";
}

/** Clean focused URL; generated tokens and response flags never belong in navigation links. */
export function settingsSectionHref(section: SettingsSection, fragment?: `#${string}`): string {
  return `/live/settings?section=${section}${fragment ?? ""}`;
}

/**
 * Workspace switching keeps only the pathname and a valid Settings section.
 * Profile/keyword filters, generated tokens, response flags and fragments are dropped.
 */
export function workspaceSwitchNext(rawNext: string | null | undefined): string {
  const raw = (rawNext ?? "").trim();
  if (!raw.startsWith("/live")) return "/live";

  const [path] = raw.split("#");
  const [pathname, query = ""] = path.split("?");
  if (pathname === LEGACY_SETTINGS_HREF) {
    const section = new URLSearchParams(query).get("section");
    if (isSettingsSection(section)) return `${pathname}?section=${section}`;
  }
  return pathname || "/live";
}
