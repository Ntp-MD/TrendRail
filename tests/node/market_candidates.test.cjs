// Candidate derivation: only public discovery hosts, no directories or known competitors.
const assert = require("node:assert/strict");
const path = require("node:path");
const test = require("node:test");
const { loadTsModule } = require("./load-ts.cjs");

const candidates = loadTsModule(path.resolve("apps/web/lib/analysis/market-candidates.ts"));
const topic = "Refill packaging | hotels | Thailand";

function derive(input) {
  return candidates.discoverMarketCandidates({ profile: null, topic, ...input });
}

const plan = {
  scopeKey: "abc12345",
  gaps: [],
  questions: [
    {
      id: "discovery-1",
      kind: "discovery",
      query: "refill packaging hotels",
      sources: ["web"],
      decision: "same-customers",
      missingFact: "recent-offer",
    },
    {
      id: "sector-1",
      kind: "sector",
      query: "refill packaging",
      sources: ["web"],
      decision: "market-direction",
      missingFact: "dated-change",
    },
  ],
};

function finding(overrides = {}) {
  return {
    id: "f1",
    questionId: "discovery-1",
    kind: "discovery",
    title: "Supplier page",
    body: "We offer refill packaging for hotels in Thailand.",
    why: "same-customers",
    url: "https://supplier-a.example/products",
    source: "web",
    author: "Supplier A",
    published: "2026-11-20",
    observedAt: "2026-11-29T12:00:00Z",
    matches: ["refill", "packaging"],
    goalMatch: false,
    limitation: "",
    ...overrides,
  };
}

function run(findings, attempts = [{ questionId: "discovery-1", source: "web" }]) {
  return { questions: [], attempts, findings, gaps: [] };
}

test("discovery hosts become one candidate each while sector findings are ignored", () => {
  const result = derive({
    plan,
    run: run([
      finding(),
      finding({
        id: "f2",
        url: "https://www.supplier-a.example/other?utm_source=email",
        matches: ["refill", "packaging", "hotels"],
      }),
      finding({
        id: "f3",
        questionId: "sector-1",
        kind: "sector",
        url: "https://supplier-b.example",
        author: "Supplier B",
      }),
    ]),
  });
  assert.equal(result.length, 1);
  assert.equal(result[0].key, "supplier-a.example");
  assert.equal(result[0].name, "Supplier A");
  assert.match(result[0].reason, /refill/i);
  assert.equal(result[0].findingId, "f2");
});

test("news, directory, known and oversized hosts are refused", () => {
  const longHost = `${"a.".repeat(101)}example`;
  const result = derive({
    plan,
    run: run([
      finding({ id: "news", url: "https://news.google.com/rss/articles/abc" }),
      finding({ id: "search-directory", url: "https://exa.ai/library/places" }),
      finding({ id: "social", url: "https://www.facebook.com/supplier" }),
      finding({ id: "known", url: "https://supplier-c.example/page" }),
      finding({ id: "long", url: `https://${longHost}/page` }),
    ]),
    knownUrls: ["https://supplier-c.example/"],
  });
  assert.deepEqual(result, []);
});

test("a gnews-only discovery run yields no candidates", () => {
  const result = derive({
    plan,
    run: run(
      [finding({ source: "gnews", url: "https://news.example/story" })],
      [{ questionId: "discovery-1", source: "gnews" }],
    ),
  });
  assert.deepEqual(result, []);
});

test("the display name falls back to the hostname and the list caps at three", () => {
  const findings = Array.from({ length: 7 }, (_, index) =>
    finding({
      id: `f-${index}`,
      url: `https://supplier-${index}.example/page`,
      author: `supplier-${index}.example`,
    }),
  );
  const result = derive({ plan, run: run(findings) });
  assert.equal(result.length, 3);
  assert.equal(result[0].name, "supplier-0.example");
});

test("three dimensions and a seller signal are required from the same public source", () => {
  const result = derive({
    plan,
    run: run([
      finding({ id: "product", url: "https://product.example", body: "We offer hotel software in Thailand." }),
      finding({ id: "buyers", url: "https://buyers.example", body: "We offer refill packaging for households in Thailand." }),
      finding({ id: "market", url: "https://market.example", body: "We offer refill packaging for hotels in Japan." }),
      finding({ id: "editorial", url: "https://editorial.example/blog/guide" }),
      finding({ id: "no-offer", url: "https://bare.example", title: "Market guide", body: "Refill packaging for hotels in Thailand." }),
      finding({ id: "self", url: "https://team.own.example/services" }),
      finding({ id: "pass" }),
    ]),
    topic: `${topic} | https://www.own.example`,
  });
  assert.deepEqual(result.map(({findingId}) => findingId), ["pass"]);
  assert.deepEqual(result[0].target, { offer: "Refill packaging", buyers: "hotels", market: "Thailand" });
  assert.equal(result[0].checkedAt, "2026-11-29T12:00:00Z");
  assert.match(result[0].excerpt, /hotels in Thailand/);
  assert.deepEqual(derive({ plan, run: run([finding()]), topic: "refill packaging hotels" }), []);
});

test("Thai offer, buyer and area evidence can qualify a service provider", () => {
  const result = derive({
    plan,
    run: run([finding({title: "รับทำ Google Ads", body: "ให้บริการ Google Ads สำหรับ SME ในประเทศไทย"})]),
    topic: "Google Ads | SME | ประเทศไทย",
  });
  assert.equal(result.length, 1);
  const english = derive({
    plan,
    run: run([finding({title: "Google Ads agency", body: "We offer Google Ads to SMEs in Thailand."})]),
    topic: "Google Ads | SME | ประเทศไทย",
  });
  assert.equal(english.length, 1);
});

test("directory listings, split evidence, exclusions and the owner's parent hostname stay unqualified", () => {
  const result = derive({
    plan,
    topic: `${topic} | https://team.own.example`,
    run: run([
      finding({id: "directory", title: "Find a supplier", url: "https://many.example/find", body: "Compare suppliers that offer refill packaging for hotels in Thailand."}),
      finding({id: "split", title: "Refill packaging supplier", url: "https://split.example/offer", body: "We offer refill packaging to hotels in Japan. Our founders are from Thailand."}),
      finding({id: "exclude", url: "https://exclude.example/offer", body: "We offer refill packaging for hotels in Thailand. We do not deliver to Thailand."}),
      finding({id: "only", url: "https://only.example/offer", body: "We offer refill packaging for hotels in Japan only, including hotels founded in Thailand."}),
      finding({id: "self-apex", url: "https://own.example/offer"}),
      finding({id: "pass"}),
    ]),
  });
  assert.deepEqual(result.map(({findingId}) => findingId), ["pass"]);
});

test("one follow-up can fill a missing dimension from a different page on the same host", async () => {
  const primary = finding({ body: "We offer refill packaging for hotels." });
  const coverage = finding({ url: "https://supplier-a.example/delivery", body: "We deliver refill packaging for hotels in Thailand." });
  const input = {
    plan, profile: null, topic,
    run: run([primary], [{ questionId: "discovery-1", source: "web" }]),
  };
  const calls = [];
  const enriched = await candidates.corroborateMarketDiscovery({
    ...input,
    authorize: async () => { calls.push("authorized"); },
    search: async (query) => {
      calls.push(query);
      return [
        { ...coverage, url: "https://other.example/delivery" },
        { ...coverage, url: "https://supplier-a.example/delivery-other", body: "We deliver refill packaging in Thailand. We do not deliver to Thailand." },
        { ...coverage, url: primary.url },
        coverage,
      ];
    },
  });
  assert.deepEqual(derive(input), []);
  assert.deepEqual(calls, ["authorized", "site:supplier-a.example Refill packaging hotels Thailand"]);
  assert.equal(enriched.attempts.length, 2);
  assert.equal(derive({ ...input, run: enriched })[0].corroboration.url, coverage.url);

  const wrong = { ...enriched.findings[0], corroboration: { ...coverage, url: "https://other.example/delivery" } };
  assert.deepEqual(derive({ ...input, run: run([wrong]) }), []);
});

test("confirmation cannot join foreign buyers to domestic enterprise service or count URL fragments as pages", () => {
  const primary = finding({ body: "We offer refill packaging for hotels in California." });
  const page = (url, body) => ({ url, title: "Delivery", body, observedAt: primary.observedAt });
  const foreignBuyers = page("https://supplier-a.example/delivery", "We offer refill packaging for enterprise clients in Thailand.");
  const samePage = page(`${primary.url}#delivery`, "We offer refill packaging for hotels in Thailand.");
  for (const corroboration of [foreignBuyers, samePage]) {
    assert.deepEqual(derive({ plan, run: run([{ ...primary, corroboration }]) }), []);
  }
  const national = { ...primary, body: "We offer refill packaging across Thailand." };
  const local = page("https://supplier-a.example/phuket", "We offer refill packaging for hotels in Phuket.");
  const matched = derive({ plan, run: run([{ ...national, corroboration: local }]) });
  assert.equal(matched.length, 1);
  assert.equal(matched[0].localArea.en, "Phuket");
  const incidentalBuyer = {
    ...local,
    body: "ให้บริการเติมบรรจุภัณฑ์ ภูเก็ต สำหรับธุรกิจไทยท้องถิ่นและโรงแรมอื่น",
  };
  const thaiNational = { ...primary, body: "ให้บริการเติมบรรจุภัณฑ์ทั่วประเทศไทย" };
  assert.deepEqual(derive({
    plan,
    topic: "เติมบรรจุภัณฑ์ | โรงแรม | ประเทศไทย",
    run: run([{ ...thaiNational, corroboration: incidentalBuyer }]),
  }), []);
  const officeOnly = { ...local, body: "We offer refill packaging for hotels in California from our office in Phuket." };
  assert.deepEqual(derive({ plan, run: run([{ ...national, corroboration: officeOnly }]) }), []);
  assert.deepEqual(derive({
    plan, run: run([{ ...primary, body: "We offer refill packaging for hotels in California from our office in Thailand." }]),
  }), []);
  assert.equal(derive({
    plan, topic: "Lunch sets | office workers | Thailand",
    run: run([{ ...primary, body: "We offer lunch sets for office workers in Thailand." }]),
  }).length, 1);
  assert.deepEqual(derive({
    plan, topic: "Refill packaging | hotels | Bangkok",
    run: run([{ ...national, corroboration: local }]),
  }), []);
});

test("follow-ups respect revoked authorization and retain the brief when the source fails", async () => {
  const seed = finding({ body: "We offer refill packaging to hotels." });
  const other = finding({ ...seed, id: "other", url: "https://other.example/services" });
  const input = { plan, profile: null, topic, run: run([seed, other]) };
  let calls = 0;
  const denied = await candidates.corroborateMarketDiscovery({
    ...input,
    authorize: async () => { throw new Error("denied"); },
    search: async () => { calls++; return []; },
  });
  assert.equal(calls, 0);
  assert.ok(denied.gaps.includes("authorization-changed"));
  const failed = await candidates.corroborateMarketDiscovery({
    ...input,
    run: { ...input.run, attempts: Array.from({ length: 5 }, (_, n) => ({ questionId: `q-${n}`, source: "web" })) },
    authorize: async () => {},
    search: async () => { calls++; throw new Error("offline"); },
  });
  assert.equal(calls, 1);
  assert.equal(failed.attempts.length, 6);
  assert.deepEqual(failed.findings, input.run.findings);
  assert.ok(failed.gaps.includes("competitor-evidence-unavailable"));
});

test("irrelevant suppliers generate zero outbound follow-ups", async () => {
  const findings = [
    finding({ body: "We offer refill packaging to hospitals in Thailand." }),
    finding({ body: "We offer refill packaging for hotels in California." }),
    finding({ body: "We offer software for hotels in Thailand." }),
  ];
  let calls = 0;
  await candidates.corroborateMarketDiscovery({
    plan, profile: null, topic, run: run(findings),
    authorize: async () => {},
    search: async () => { calls++; return []; },
  });
  assert.equal(calls, 0);
});

test("offer, customer and area must describe the same sale", async () => {
  const cases = [
    ["We offer Google Ads for enterprise brands in Japan and payroll for SMEs in Thailand.", 0, 0],
    ["We offer Google Ads training for SMEs in Thailand.", 0, 0],
    ["We offer Google Ads only for SMEs in Thailand.", 1, 0],
    ["We offer Google Ads for SMEs in Thailand. We do not charge setup fees in Thailand.", 1, 0],
    ["We offer Google Ads in Canada for SMEs.", 0, 0],
    ["We offer Google Ads for SMEs.", 0, 1],
    ["We offer Google Ads for SMEs in Thailand. We do not serve Thailand.", 0, 0],
    ["ให้บริการ Google Ads เฉพาะ SME ในประเทศไทยเท่านั้น", 1, 0],
    ["ให้บริการคอร์สสอน Google Ads สำหรับ SME ในประเทศไทย", 0, 0],
    ["ให้บริการ Google Ads ในแคนาดาสำหรับ SME", 0, 0],
  ];
  for (const [body, expected, calls] of cases) {
    const input = { plan, profile: null, topic: "Google Ads | SME | Thailand", run: run([finding({body})]) };
    assert.equal(derive(input).length, expected, body);
    let searches = 0;
    await candidates.corroborateMarketDiscovery({
      ...input, authorize: async () => {}, search: async () => { searches++; return []; },
    });
    assert.equal(searches, calls, body);
  }
  assert.equal(derive({plan, topic: "Google Ads training | SME | Thailand", run: run([
    finding({body: "We offer Google Ads training for SMEs in Thailand."}),
  ])}).length, 1);
});

test("own sibling sites are excluded without grouping unrelated tenants", () => {
  for (const [own, other, expected] of [
    ["shop.example.com", "ads.example.com", 0],
    ["shop.example.co.th", "ads.example.co.th", 0],
    ["example.co.th", "another.co.th", 1],
    ["store.github.io", "another.github.io", 1],
    ["shop.store.github.io", "ads.store.github.io", 0],
  ]) {
    assert.equal(derive({plan, topic: topic + " | " + own, run: run([
      finding({url: "https://" + other + "/services"}),
    ])}).length, expected, own + " / " + other);
  }
});
