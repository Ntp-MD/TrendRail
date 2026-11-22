import { createHash } from "node:crypto";

/** Imported finding IDs may be long; ai_outputs.scope_key is limited to 512 characters. */
export function findingDraftKey(analysis: string, revision: number, finding: string) {
  return `finding:${createHash("sha256")
    .update(JSON.stringify([analysis, revision, finding]))
    .digest("hex")}`;
}
