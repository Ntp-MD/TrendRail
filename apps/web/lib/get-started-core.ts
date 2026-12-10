/** Get Started checklist rules (pure, no imports: unit-tested and shared by card + dialog). */

export type StartStepKey = "items" | "profile" | "conclusion";

export const FIRST_MARKET_CHECK_ID = "first-market-check";

export const START_STEPS: readonly StartStepKey[] = ["items", "profile", "conclusion"] as const;

export type StartProgress = {
  done: Record<StartStepKey, boolean>;
  completed: number;
  total: number;
};

/** AI output kinds that mark a step done; the first step counts collected items instead. */
export const AI_OUTPUT_KINDS = ["profile", "conclusion"] as const;

/** Where each step sends the user. The items step deep-links into the Overview Collect sheet. */
export const START_HREFS: Record<StartStepKey, string> = {
  items: "/live?collect=1",
  profile: "/live/settings?section=business",
  conclusion: "/live",
};

/** Row action label — names the action, not a generic "go". */
export const START_ACTIONS: Record<StartStepKey, string> = {
  items: "ไปเก็บข้อมูล",
  profile: "ไปกรอกโปรไฟล์",
  conclusion: "ไปสร้างสรุป",
};

/** Build progress from collected-item presence + the set of stored AI output kinds. */
export function progressFrom(hasItems: boolean, kinds: Iterable<string>): StartProgress {
  const present = new Set(kinds);
  const done: Record<StartStepKey, boolean> = {
    items: hasItems,
    profile: present.has("profile"),
    conclusion: present.has("conclusion"),
  };
  const completed = START_STEPS.filter((key) => done[key]).length;
  return { done, completed, total: START_STEPS.length };
}

/** The card is useful while something is left to do. */
export function showsChecklist(progress: StartProgress): boolean {
  return progress.completed < progress.total;
}
