const assert = require("node:assert/strict");
const path = require("node:path");
const test = require("node:test");
const { loadTsModule } = require("./load-ts.cjs");

const consensus = loadTsModule(path.resolve("apps/web/lib/rail/market-consensus.ts"));
const { classifyClaimEvidence } = consensus;

// Synthetic fixtures only: authority flags below are invented test labels.
const support = (id, publisherKey, extra = {}) => ({
  id,
  publisherKey,
  stance: "support",
  ...extra,
});
const contradict = (id, publisherKey, extra = {}) => ({
  id,
  publisherKey,
  stance: "contradict",
  ...extra,
});

test("no usable supporting evidence is no_evidence, even when contradicted", () => {
  const empty = {
    tier: "no_evidence",
    evidenceIds: [],
    contradictoryEvidenceIds: [],
    conflictingDuplicateIds: [],
    independentSupportingGroups: 0,
    hasIndependentAuthority: false,
    hasContradiction: false,
    hasConflictingDuplicate: false,
  };
  assert.deepEqual(classifyClaimEvidence([]), empty);
  assert.deepEqual(classifyClaimEvidence(undefined), empty);
  assert.deepEqual(classifyClaimEvidence([contradict("c1", "publisher-a")]), {
    ...empty,
    contradictoryEvidenceIds: ["c1"],
    hasContradiction: true,
  });
});

test("entries without known publisher/ID or explicit stance are ignored", () => {
  const result = classifyClaimEvidence([
    support("ok-1", "publisher-a"),
    { id: "no-publisher", stance: "support" },
    support("blank-publisher", "   "),
    { publisherKey: "publisher-b", stance: "support" },
    support("   ", "publisher-b"),
    { id: "neutral", publisherKey: "publisher-b", stance: "neutral" },
    { id: "no-stance", publisherKey: "publisher-b" },
    null,
    "not-an-entry",
    // A contradiction without a known publisher is not credible and cannot block.
    { id: "anon-contradiction", stance: "contradict" },
  ]);
  assert.deepEqual(result, {
    tier: "emerging",
    evidenceIds: ["ok-1"],
    contradictoryEvidenceIds: [],
    conflictingDuplicateIds: [],
    independentSupportingGroups: 1,
    hasIndependentAuthority: false,
    hasContradiction: false,
    hasConflictingDuplicate: false,
  });
});

test("one copied release across four publishers is a single emerging group", () => {
  const release = { syndicationKey: "release-001", contentFingerprint: "fp-release-001" };
  const result = classifyClaimEvidence([
    support("wire-story-a", "publisher-a", { ...release, authoritative: true }),
    support("wire-story-b", "publisher-b", release),
    support("wire-story-c", "publisher-c", release),
    support("wire-story-d", "publisher-d", release),
  ]);
  assert.deepEqual(result, {
    tier: "emerging",
    evidenceIds: ["wire-story-a", "wire-story-b", "wire-story-c", "wire-story-d"],
    contradictoryEvidenceIds: [],
    conflictingDuplicateIds: [],
    independentSupportingGroups: 1,
    hasIndependentAuthority: false,
    hasContradiction: false,
    hasConflictingDuplicate: false,
  });
});

test("chained duplicates join transitively into one group", () => {
  // a-b share a fingerprint, b-c share a publisher, c-d share a fingerprint,
  // d-e share a publisher, e-f share a syndication key: still one group.
  const result = classifyClaimEvidence([
    support("a", "publisher-1", { contentFingerprint: "fp-1" }),
    support("b", "publisher-2", { contentFingerprint: "fp-1" }),
    support("c", "publisher-2", { contentFingerprint: "fp-2" }),
    support("d", "publisher-3", { contentFingerprint: "fp-2" }),
    support("e", "publisher-3", { syndicationKey: "release-2" }),
    support("f", "publisher-4", { syndicationKey: "release-2" }),
  ]);
  assert.equal(result.independentSupportingGroups, 1);
  assert.equal(result.tier, "emerging");
  assert.deepEqual(result.evidenceIds, ["a", "b", "c", "d", "e", "f"]);
});

test("authority inside a multi-publisher copied cluster is not independent authority", () => {
  const result = classifyClaimEvidence([
    // The only authoritative publisher appears solely inside a copied cluster.
    support("copy-a", "publisher-a", {
      authoritative: true,
      syndicationKey: "release-001",
      contentFingerprint: "fp-release-001",
    }),
    support("copy-b", "publisher-b", {
      syndicationKey: "release-001",
      contentFingerprint: "fp-release-001",
    }),
    support("copy-c", "publisher-c", { contentFingerprint: "fp-release-001" }),
    // One genuinely independent, non-authoritative supporter.
    support("solo", "publisher-d"),
  ]);
  assert.deepEqual(result, {
    tier: "unconfirmed",
    evidenceIds: ["copy-a", "copy-b", "copy-c", "solo"],
    contradictoryEvidenceIds: [],
    conflictingDuplicateIds: [],
    independentSupportingGroups: 2,
    hasIndependentAuthority: false,
    hasContradiction: false,
    hasConflictingDuplicate: false,
  });
});

test("authority counts when the authoritative publisher is the group's only publisher", () => {
  const result = classifyClaimEvidence([
    support("auth-1", "publisher-a", { authoritative: true, contentFingerprint: "fp-1" }),
    support("auth-2", "publisher-a", { contentFingerprint: "fp-2" }),
    support("other", "publisher-b"),
  ]);
  assert.equal(result.independentSupportingGroups, 2);
  assert.equal(result.hasIndependentAuthority, true);
  assert.equal(result.tier, "corroborated");
});

test("two independent groups with independent authority are corroborated", () => {
  const result = classifyClaimEvidence([
    support("auth-story", "publisher-a", { authoritative: true }),
    support("second-story", "publisher-b"),
  ]);
  assert.deepEqual(result, {
    tier: "corroborated",
    evidenceIds: ["auth-story", "second-story"],
    contradictoryEvidenceIds: [],
    conflictingDuplicateIds: [],
    independentSupportingGroups: 2,
    hasIndependentAuthority: true,
    hasContradiction: false,
    hasConflictingDuplicate: false,
  });
});

test("three independent groups with independent authority reach high consensus", () => {
  const result = classifyClaimEvidence([
    support("story-c", "publisher-c"),
    support("story-a", "publisher-a", { authoritative: true }),
    support("story-b", "publisher-b"),
  ]);
  assert.equal(result.tier, "high_consensus");
  assert.equal(result.independentSupportingGroups, 3);
  assert.deepEqual(result.evidenceIds, ["story-a", "story-b", "story-c"]);
});

test("multiple groups without independent authority stay unconfirmed", () => {
  const result = classifyClaimEvidence([
    support("a", "publisher-a"),
    support("b", "publisher-b"),
    support("c", "publisher-c"),
  ]);
  assert.equal(result.tier, "unconfirmed");
  assert.equal(result.independentSupportingGroups, 3);
  assert.equal(result.hasIndependentAuthority, false);
});

test("a credible contradiction prevents promotion to corroborated or emerging", () => {
  const blocked = classifyClaimEvidence([
    support("auth-story", "publisher-a", { authoritative: true }),
    support("second-story", "publisher-b"),
    contradict("denial", "publisher-c"),
  ]);
  assert.deepEqual(blocked, {
    tier: "unconfirmed",
    evidenceIds: ["auth-story", "second-story"],
    contradictoryEvidenceIds: ["denial"],
    conflictingDuplicateIds: [],
    independentSupportingGroups: 2,
    hasIndependentAuthority: true,
    hasContradiction: true,
    hasConflictingDuplicate: false,
  });

  const singleBlocked = classifyClaimEvidence([
    support("only-story", "publisher-a", { authoritative: true }),
    contradict("denial", "publisher-b"),
  ]);
  assert.equal(singleBlocked.tier, "unconfirmed");
  assert.equal(singleBlocked.independentSupportingGroups, 1);
});

test("duplicate IDs collapse when identical and block when conflicting", () => {
  const exact = classifyClaimEvidence([
    support("dup", "publisher-a", { authoritative: true }),
    support("dup", "publisher-a", { authoritative: true }),
    support("second-story", "publisher-b"),
  ]);
  assert.deepEqual(exact.evidenceIds, ["dup", "second-story"]);
  assert.equal(exact.independentSupportingGroups, 2);
  assert.equal(exact.hasConflictingDuplicate, false);
  assert.equal(exact.tier, "corroborated");

  // Same ID, disagreeing publishers: excluded from support and blocks promotion.
  const ambiguous = classifyClaimEvidence([
    support("ambig", "publisher-a", { authoritative: true }),
    support("ambig", "publisher-b"),
    support("solo", "publisher-c"),
  ]);
  assert.deepEqual(ambiguous.evidenceIds, ["solo"]);
  assert.deepEqual(ambiguous.conflictingDuplicateIds, ["ambig"]);
  assert.equal(ambiguous.hasConflictingDuplicate, true);
  assert.equal(ambiguous.hasContradiction, false);
  assert.equal(ambiguous.independentSupportingGroups, 1);
  assert.equal(ambiguous.hasIndependentAuthority, false);
  assert.equal(ambiguous.tier, "unconfirmed");
});

test("conflicting support duplicates prevent corroborated and high consensus", () => {
  const base = [
    support("auth-story", "publisher-a", { authoritative: true }),
    support("second-story", "publisher-b"),
    // Same ID, conflicting publisher and syndication keys; every version supports.
    support("ambig", "publisher-c", { syndicationKey: "release-x" }),
    support("ambig", "publisher-d", { syndicationKey: "release-y" }),
  ];
  // Dropping "ambig" would leave two independent groups with authority.
  const blocked = classifyClaimEvidence(base);
  assert.deepEqual(blocked, {
    tier: "unconfirmed",
    evidenceIds: ["auth-story", "second-story"],
    contradictoryEvidenceIds: [],
    conflictingDuplicateIds: ["ambig"],
    independentSupportingGroups: 2,
    hasIndependentAuthority: true,
    hasContradiction: false,
    hasConflictingDuplicate: true,
  });

  // A third independent group would otherwise reach high consensus.
  const blockedHigh = classifyClaimEvidence([...base, support("third-story", "publisher-e")]);
  assert.equal(blockedHigh.tier, "unconfirmed");
  assert.equal(blockedHigh.independentSupportingGroups, 3);
  assert.equal(blockedHigh.hasConflictingDuplicate, true);
});

test("duplicate IDs with conflicting stances block instead of supporting", () => {
  const result = classifyClaimEvidence([
    support("conflict", "publisher-a", { authoritative: true }),
    contradict("conflict", "publisher-b"),
    support("solo", "publisher-c", { authoritative: true }),
  ]);
  assert.deepEqual(result, {
    tier: "unconfirmed",
    evidenceIds: ["solo"],
    contradictoryEvidenceIds: ["conflict"],
    conflictingDuplicateIds: ["conflict"],
    independentSupportingGroups: 1,
    hasIndependentAuthority: true,
    hasContradiction: true,
    hasConflictingDuplicate: true,
  });
});

test("blank syndication and fingerprint values never link records", () => {
  const result = classifyClaimEvidence([
    support("auth-story", "publisher-a", {
      authoritative: true,
      syndicationKey: "",
      contentFingerprint: "   ",
    }),
    support("second-story", "publisher-b", { syndicationKey: "", contentFingerprint: "" }),
  ]);
  assert.equal(result.independentSupportingGroups, 2);
  assert.equal(result.tier, "corroborated");
});

test("link values from different kinds cannot collide with each other", () => {
  const result = classifyClaimEvidence([
    support("a", "publisher-a", { authoritative: true, syndicationKey: "shared" }),
    support("b", "shared"),
  ]);
  assert.equal(result.independentSupportingGroups, 2);
  assert.equal(result.tier, "corroborated");
});

test("decisions are deterministic regardless of input order", () => {
  const entries = [
    support("story-b", "publisher-b", { syndicationKey: "release-b" }),
    support("story-a", "publisher-a", { authoritative: true }),
    support("copy-b", "publisher-d", { contentFingerprint: "fp-copy" }),
    support("copy-a", "publisher-c", { contentFingerprint: "fp-copy" }),
    contradict("denial", "publisher-e"),
  ];
  const forward = classifyClaimEvidence(entries);
  assert.deepEqual(classifyClaimEvidence([...entries].reverse()), forward);
  const shuffled = [entries[2], entries[4], entries[0], entries[3], entries[1]];
  assert.deepEqual(classifyClaimEvidence(shuffled), forward);
  assert.equal(forward.tier, "unconfirmed");
  assert.equal(forward.independentSupportingGroups, 3);
});

test("only canonical fields and enums count; malformed authority is not guessed", () => {
  assert.equal(typeof consensus.classifyClaimEvidence, "function");
  assert.equal(consensus.evaluateMarketConsensus, undefined);
  assert.equal(consensus.classifyMarketConsensus, undefined);

  // Alternate field names are not recognized.
  const aliased = classifyClaimEvidence([
    { evidenceId: "alias-1", publisherId: "publisher-a", isAuthoritative: true, supports: true },
  ]);
  assert.equal(aliased.tier, "no_evidence");
  assert.deepEqual(aliased.evidenceIds, []);

  // Non-enum stance spellings are ignored, not coerced.
  const spelled = classifyClaimEvidence([
    { id: "x", publisherKey: "publisher-a", stance: "supporting" },
  ]);
  assert.equal(spelled.tier, "no_evidence");

  // Non-boolean authority never confers authority.
  const malformedAuthority = classifyClaimEvidence([
    { id: "a", publisherKey: "publisher-a", stance: "support", authoritative: "yes" },
    support("b", "publisher-b"),
  ]);
  assert.equal(malformedAuthority.independentSupportingGroups, 2);
  assert.equal(malformedAuthority.hasIndependentAuthority, false);
  assert.equal(malformedAuthority.tier, "unconfirmed");

  // Non-string optional keys never link records.
  const malformedKey = classifyClaimEvidence([
    { id: "a", publisherKey: "publisher-a", stance: "support", syndicationKey: 42 },
    { id: "b", publisherKey: "publisher-b", stance: "support", syndicationKey: 42 },
  ]);
  assert.equal(malformedKey.independentSupportingGroups, 2);
});
