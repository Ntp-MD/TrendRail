function rolloutPercent(): number {
  const value = Number(process.env.RAIL_KNOWLEDGE_ROLLOUT_PERCENT ?? 100);
  if (!Number.isFinite(value)) return 0;
  return Math.max(0, Math.min(100, Math.trunc(value)));
}

function accountBucket(accountId: string): number {
  let hash = 2166136261;
  for (const char of accountId) {
    hash ^= char.charCodeAt(0);
    hash = Math.imul(hash, 16777619);
  }
  return (hash >>> 0) % 100;
}

export function railKnowledgeEnabled(input?: {
  accountId: string | null;
  role: string | null;
}): boolean {
  if (process.env.RAIL_KNOWLEDGE_ENABLED !== "true") return false;
  const percent = rolloutPercent();
  if (percent >= 100) return true;
  if (percent <= 0 || !input?.accountId) return false;
  if (input.role !== "owner" && input.role !== "admin") return false;
  return accountBucket(input.accountId) < percent;
}
