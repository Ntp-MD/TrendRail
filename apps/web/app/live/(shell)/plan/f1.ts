/**
 * F1 prefill helpers (task-8): pure and UI-free so tests can load this module
 * without Next/React. Precedence per field: explicit query override (the
 * "use saved profile" reset link) → stored plan interview → saved business
 * profile (Settings save is the only writer) → blank.
 */

export type F1Values = {
  product: string;
  audience: string;
  goal: string;
};

type F1Source = Partial<F1Values> | null | undefined;

type F1Profile =
  | {
      products?: string | null;
      audience?: string | null;
      goals?: string | null;
    }
  | null
  | undefined;

function pick(value: unknown): string | undefined {
  return typeof value === "string" ? value : undefined;
}

export function f1Defaults(args: {
  override?: F1Source;
  interview?: F1Source;
  profile?: F1Profile;
}): F1Values {
  const { override, interview, profile } = args;
  return {
    product: pick(override?.product) ?? pick(interview?.product) ?? pick(profile?.products) ?? "",
    audience:
      pick(override?.audience) ?? pick(interview?.audience) ?? pick(profile?.audience) ?? "",
    goal: pick(override?.goal) ?? pick(interview?.goal) ?? pick(profile?.goals) ?? "",
  };
}

/**
 * GET link restoring the saved profile values into F1. Navigation only —
 * the server reads these as display defaults, never saves them.
 */
export function profileResetHref(planId: string, profile: F1Profile): string {
  const params = new URLSearchParams();
  if (planId.trim()) params.set("plan", planId.trim());
  params.set("product", String(profile?.products ?? ""));
  params.set("audience", String(profile?.audience ?? ""));
  params.set("goal", String(profile?.goals ?? ""));
  return `/live/plan?${params.toString()}`;
}
