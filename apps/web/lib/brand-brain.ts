/**
 * Brand Brain activation checklist (pure calculations).
 *
 * A workspace is activated when it reaches all four real milestones:
 * 1 completed Business Persona, at least 2 brand files/links, at least
 * 2 competitors, and at least 5 saved Raily Brain memories. Counts always
 * come from live workspace reads — never fabricated.
 */

export type PersonaProfileLike = {
  business_name?: string | null;
  products?: string | null;
  audience?: string | null;
  market?: string | null;
  goals?: string | null;
  competitors?: string | null;
} | null;

const PERSONA_OTHER_FIELDS = ["products", "audience", "market", "goals", "competitors"] as const;

/**
 * Persona is complete when `business_name` is set and at least one other
 * profile field is filled in.
 */
export function hasCompletePersona(profile: PersonaProfileLike): boolean {
  if (!profile) return false;
  const name = typeof profile.business_name === "string" ? profile.business_name.trim() : "";
  if (!name) return false;
  return PERSONA_OTHER_FIELDS.some((field) => {
    const value = profile[field];
    return typeof value === "string" && value.trim().length > 0;
  });
}

export type WorkspaceKnowledgeChunkRow = {
  source_type?: string | null;
  source_name?: string | null;
  source_url?: string | null;
  metadata?: Record<string, unknown> | null;
};

/** Distinct uploaded documents: one key per ingestion batch (`documentId`) or source identity. */
export function countDistinctWorkspaceDocuments(
  rows: readonly WorkspaceKnowledgeChunkRow[],
): number {
  const keys = new Set<string>();
  for (const row of rows) {
    const documentId =
      row.metadata && typeof row.metadata.documentId === "string"
        ? row.metadata.documentId.trim()
        : "";
    const key = documentId
      ? `doc:${documentId}`
      : `${row.source_type ?? ""}|${row.source_name ?? ""}|${row.source_url ?? ""}`;
    keys.add(key);
  }
  return keys.size;
}

export type ActivationItemId = "persona" | "files" | "competitors" | "memory";

export type ActivationItem = {
  id: ActivationItemId;
  /** Real measured count; `null` when the read was unavailable (never shown as zero). */
  count: number | null;
  target: number;
  complete: boolean;
  /** Brand Brain tab the incomplete item jumps to. */
  tab: "files" | "persona" | "memory";
};

export type ActivationChecklist = {
  completed: number;
  total: 4;
  items: ActivationItem[];
};

export function computeActivationChecklist(input: {
  personaComplete: boolean;
  documentCount: number | null;
  competitorCount: number;
  memoryCount: number;
}): ActivationChecklist {
  const items: ActivationItem[] = [
    {
      id: "persona",
      count: input.personaComplete ? 1 : 0,
      target: 1,
      complete: input.personaComplete,
      tab: "persona",
    },
    {
      id: "files",
      count: input.documentCount,
      target: 2,
      complete: input.documentCount !== null && input.documentCount >= 2,
      tab: "files",
    },
    {
      id: "competitors",
      count: input.competitorCount,
      target: 2,
      complete: input.competitorCount >= 2,
      tab: "memory",
    },
    {
      id: "memory",
      count: input.memoryCount,
      target: 5,
      complete: input.memoryCount >= 5,
      tab: "memory",
    },
  ];
  return {
    completed: items.filter((item) => item.complete).length,
    total: 4,
    items,
  };
}
