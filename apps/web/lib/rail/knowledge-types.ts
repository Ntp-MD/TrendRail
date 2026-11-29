export type RailEvidenceKind = "product" | "workspace" | "web" | "memory";
export type RailKnowledgeRole = "owner" | "admin" | "editor" | "viewer" | "custom";

export type RailRetrievalScope = {
  mode: "guest" | "member";
  workspaceId: string | null;
  accountId: string | null;
  role: RailKnowledgeRole;
};

export type RailEvidence = {
  id: string;
  kind: RailEvidenceKind;
  sourceId: string;
  title: string;
  url?: string;
  content: string;
  publishedAt?: string;
  checkedAt: string;
  workspaceId?: string;
  metadata?: Record<string, unknown>;
};

export type RailToolName =
  | "search_workspace_records"
  | "get_workspace_record"
  | "aggregate_workspace_records"
  | "compare_workspace_records"
  | "get_workspace_context"
  | "search_public_web"
  | "get_product_knowledge";

const PREFIX: Record<RailEvidenceKind, string> = {
  product: "K",
  workspace: "W",
  web: "B",
  memory: "M",
};

export function railEvidenceId(kind: RailEvidenceKind, sourceId: string): string {
  return `${PREFIX[kind]}:${sourceId}`;
}
