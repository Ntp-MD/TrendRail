import {
  MARKET_QUESTION_MAX_CALLS,
  MARKET_RUN_MAX_CALLS,
  type MarketPlan,
  type MarketQuestion,
  type MarketQuestionKind,
  type MarketSource,
} from "./market-plan";

export type MarketEvidence = {
  url: string;
  title: string;
  body: string;
  published: string;
  source: string;
  author?: string;
  observedAt: string;
  query?: string;
  corroboration?: MarketSourcePage;
};

export type MarketAttempt = {
  questionId: string;
  source: string;
  query: string;
  outcome: "found" | "empty" | "failed";
  at: string;
};

export type MarketQuestionRun = {
  questionId: string;
  status: "found" | "empty" | "failed" | "skipped";
  calls: number;
  evidenceIds: string[];
};

export type MarketFinding = {
  id: string;
  questionId: string;
  kind: MarketQuestionKind;
  title: string;
  body: string;
  why: string;
  url: string;
  source: string;
  author?: string;
  published: string;
  observedAt: string;
  matches: string[];
  goalMatch: boolean;
  limitation: string;
  corroboration?: MarketSourcePage;
};

export type MarketSourcePage = Pick<MarketFinding, "url" | "title" | "body" | "observedAt">;

export type MarketRun = {
  questions: MarketQuestionRun[];
  attempts: MarketAttempt[];
  findings: MarketFinding[];
  gaps: string[];
};

const RECENT_DAYS = 7;
const MAX_FINDINGS = 6;
const BODY_LIMIT = 320;
const segmenter = new Intl.Segmenter("th", { granularity: "word" });

function hash(value: string): string {
  let result = 0x811c9dc5;
  for (let index = 0; index < value.length; index += 1) {
    result ^= value.charCodeAt(index);
    result = Math.imul(result, 0x01000193);
  }
  return (result >>> 0).toString(16).padStart(8, "0");
}

/** Remove tracking parameters while preserving meaningful query terms such as size. */
export function normalizeEvidenceUrl(raw: string): string | null {
  try {
    const url = new URL(raw);
    if (!["http:", "https:"].includes(url.protocol) || url.username || url.password) return null;
    for (const key of [...url.searchParams.keys()]) {
      if (/^(utm_|fbclid$|gclid$)/i.test(key)) url.searchParams.delete(key);
    }
    return url.toString();
  } catch {
    return null;
  }
}

function terms(text: string): string[] {
  return [
    ...new Set(
      Array.from(segmenter.segment(text.toLowerCase()))
        .filter((part) => part.isWordLike && part.segment.length >= 2)
        .map((part) => part.segment),
    ),
  ];
}

function matchedTerms(questionTerms: string[], item: MarketEvidence): string[] {
  const text = `${item.title} ${item.body}`.toLowerCase();
  return questionTerms.filter((term) => text.includes(term));
}

function wordPhrase(text: string): string {
  return Array.from(segmenter.segment(text.normalize("NFKC").toLowerCase()))
    .filter((part) => part.isWordLike)
    .map((part) => part.segment)
    .join(" ");
}

function isRecent(item: MarketEvidence, now: Date): boolean {
  const observed = Date.parse(item.observedAt);
  if (!Number.isFinite(observed)) return false;
  return now.getTime() - observed <= RECENT_DAYS * 86_400_000;
}

function finding(
  question: MarketQuestion,
  item: MarketEvidence,
  questionTerms: string[],
  goalTerms: string[],
  fallbackObservedAt: string,
): { finding: MarketFinding; identity: string } | null {
  const url = normalizeEvidenceUrl(item.url);
  if (!url) return null;
  const matches = matchedTerms(questionTerms, item);
  if (!matches.length) return null;
  const text = `${item.title} ${item.body}`.toLowerCase();
  return {
    finding: {
      id: `${question.id}-${hash(url)}`,
      questionId: question.id,
      kind: question.kind,
      title: item.title,
      body: item.body.slice(
        0,
        question.kind === "discovery" && item.source === "web" ? 1500 : BODY_LIMIT,
      ),
      why: question.decision,
      url,
      source: item.source,
      ...(item.author ? { author: item.author } : {}),
      ...(item.corroboration ? { corroboration: item.corroboration } : {}),
      published: item.published,
      observedAt: item.observedAt || fallbackObservedAt,
      matches,
      goalMatch: goalTerms.some((term) => text.includes(term)),
      limitation: item.published ? "" : "Publication date unknown",
    },
    identity: JSON.stringify([url, item.title, item.body]),
  };
}

export async function runMarketPlan(input: {
  plan: MarketPlan;
  discoveryOffer?: string;
  goals?: string[];
  recentEvidence: MarketEvidence[];
  authorize: () => Promise<void>;
  search: (source: MarketSource, query: string) => Promise<MarketEvidence[]>;
  now?: () => Date;
}): Promise<MarketRun> {
  const now = input.now?.() ?? new Date();
  const nowIso = now.toISOString();
  const goalTerms = terms((input.goals ?? []).join(" "));
  const offer = wordPhrase(input.discoveryOffer ?? "");
  const gaps = [...input.plan.gaps];
  const questions: MarketQuestionRun[] = [];
  const attempts: MarketAttempt[] = [];
  const findings: MarketFinding[] = [];
  const seenFindings = new Set<string>();
  const cache = new Map<string, MarketEvidence[]>();
  let calls = 0;
  let stopped = false;

  const addFindings = (
    question: MarketQuestion,
    rows: MarketEvidence[],
  ): { findings: MarketFinding[]; evidenceIds: string[] } => {
    const questionTerms = terms(question.query);
    const added: MarketFinding[] = [];
    const evidenceIds: string[] = [];
    for (const row of rows) {
      if (
        question.kind === "discovery" &&
        offer &&
        ![row.title, row.body].some((text) => ` ${wordPhrase(text)} `.includes(` ${offer} `))
      )
        continue;
      const result = finding(question, row, questionTerms, goalTerms, nowIso);
      if (!result) continue;
      const { finding: current, identity } = result;
      evidenceIds.push(current.url);
      if (seenFindings.has(identity)) continue;
      seenFindings.add(identity);
      findings.push(current);
      added.push(current);
    }
    return { findings: added, evidenceIds: [...new Set(evidenceIds)] };
  };

  for (const question of input.plan.questions) {
    if (stopped) {
      questions.push({ questionId: question.id, status: "skipped", calls: 0, evidenceIds: [] });
      continue;
    }
    const fresh = input.recentEvidence.filter(
      (item) => isRecent(item, now) && item.query?.toLowerCase() === question.query.toLowerCase(),
    );
    const freshIds = fresh.length ? addFindings(question, fresh).evidenceIds : [];
    if (freshIds.length) {
      questions.push({
        questionId: question.id,
        status: "found",
        calls: 0,
        evidenceIds: freshIds,
      });
      continue;
    }

    let questionCalls = 0;
    let found = false;
    let failed = false;
    let succeeded = false;
    let budgetStopped = false;
    const evidenceIds: string[] = [];

    for (const source of question.sources) {
      if (calls >= MARKET_RUN_MAX_CALLS || questionCalls >= MARKET_QUESTION_MAX_CALLS) {
        budgetStopped = true;
        break;
      }
      const key = `${source}|${question.query.toLowerCase()}`;
      const cached = cache.get(key);
      if (cached) {
        succeeded = true;
        const added = addFindings(question, cached);
        evidenceIds.push(...added.evidenceIds);
        if (added.evidenceIds.length) {
          found = true;
          break;
        }
        continue;
      }
      try {
        await input.authorize();
      } catch {
        gaps.push("authorization-changed");
        stopped = true;
        break;
      }
      calls += 1;
      questionCalls += 1;
      let rows: MarketEvidence[];
      try {
        rows = await input.search(source, question.query);
      } catch {
        attempts.push({
          questionId: question.id,
          source,
          query: question.query,
          outcome: "failed",
          at: nowIso,
        });
        gaps.push(`source-failed:${source}`);
        failed = true;
        continue;
      }
      succeeded = true;
      cache.set(key, rows);
      const added = addFindings(question, rows);
      attempts.push({
        questionId: question.id,
        source,
        query: question.query,
        outcome: added.evidenceIds.length ? "found" : "empty",
        at: nowIso,
      });
      evidenceIds.push(...added.evidenceIds);
      if (added.evidenceIds.length) {
        found = true;
        break;
      }
    }

    const status = found
      ? "found"
      : (stopped || budgetStopped) && !questionCalls
        ? "skipped"
        : succeeded
          ? "empty"
          : failed
            ? "failed"
            : "empty";
    questions.push({
      questionId: question.id,
      status,
      calls: questionCalls,
      evidenceIds: [...new Set(evidenceIds)],
    });
    if (budgetStopped) gaps.push("budget-exhausted");
  }

  findings.sort((left, right) => {
    if (left.goalMatch !== right.goalMatch) return left.goalMatch ? -1 : 1;
    if (left.matches.length !== right.matches.length)
      return right.matches.length - left.matches.length;
    const leftDate = Date.parse(left.published || left.observedAt) || 0;
    const rightDate = Date.parse(right.published || right.observedAt) || 0;
    return rightDate - leftDate;
  });

  return {
    questions,
    attempts,
    findings: findings.slice(0, MAX_FINDINGS),
    gaps: [...new Set(gaps)],
  };
}
