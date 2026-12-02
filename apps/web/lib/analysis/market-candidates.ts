import type { BusinessProfile } from "@/lib/ai/contracts";
import {
  MARKET_QUESTION_MAX_CALLS,
  MARKET_RUN_MAX_CALLS,
  type MarketPlan,
  marketTopicParts,
} from "./market-plan";
import type { MarketEvidence, MarketRun, MarketSourcePage } from "./market-run";
import { normalizeEvidenceUrl } from "./market-run";
import { publicSuffixRules } from "./public-suffix-rules";

/** News, social and directory hosts that never represent a candidate business on their own. */
export const CANDIDATE_SKIP_HOSTS = new Set([
  "google.com",
  "blog.google",
  "exa.ai",
  "news.google.com",
  "facebook.com",
  "instagram.com",
  "linkedin.com",
  "x.com",
  "twitter.com",
  "youtube.com",
  "tiktok.com",
  "wikipedia.org",
  "reddit.com",
  "medium.com",
  "yelp.com",
  "tripadvisor.com",
  "pinterest.com",
  "threads.net",
  "line.me",
]);

const EDITORIAL_PATH = /(?:^|\/)(?:blogs?|news|articles?|insights|directory|library)(?:\/|$)/i;
const DIRECTORY_SIGNAL =
  /รวมรายชื่อ|รวมร้าน|รวมบริษัท|ไดเรกทอรี|เปรียบเทียบผู้ให้บริการ|\b(?:directory|list of|find a supplier|compare (?:suppliers|agencies|providers))\b/i;
const DIRECT_OFFER =
  /^(?:#{1,6}\s+)?(?:(?:เรา\s*)?(?:บริการรับทำ|รับทำ|รับดูแล|ให้บริการ|จำหน่าย)|หน้านี้คือหน้าบริการ|we\s+(?:offer|provide|sell|supply|deliver|serve|run|manage)\b)/iu;
const SERVICE_EXCLUSION =
  /(?:\u0e44\u0e21\u0e48\u0e23\u0e31\u0e1a|\u0e44\u0e21\u0e48\u0e43\u0e2b\u0e49\u0e1a\u0e23\u0e34\u0e01\u0e32\u0e23|\u0e44\u0e21\u0e48\u0e08\u0e31\u0e14\u0e2a\u0e48\u0e07|\u0e44\u0e21\u0e48\u0e04\u0e23\u0e2d\u0e1a\u0e04\u0e25\u0e38\u0e21|\u0e44\u0e21\u0e48\u0e02\u0e32\u0e22|\u0e44\u0e21\u0e48\u0e23\u0e2d\u0e07\u0e23\u0e31\u0e1a)|\u0e22\u0e01\u0e40\u0e27\u0e49\u0e19|\b(?:not|never)\s+(?:serve|deliver|supply|provide|offer|support|cover|ship|sell|work\s+(?:in|with))\b|n(?:'’|)t\s+(?:serve|deliver|supply|provide|offer|support|cover|ship|sell|work\s+(?:in|with))\b/iu;
const OFFICE_ADDRESS =
  /สำนักงานของเรา|สำนักงานใหญ่|สำนักงานตั้งอยู่|ที่ตั้งสำนักงาน|\b(?:our office|head office|offices? (?:in|at|is|are)|headquarters)\b/iu;
const sentenceSegmenter = new Intl.Segmenter(["th", "en"], { granularity: "sentence" });

export type MarketCandidate = {
  key: string;
  name: string;
  url: string;
  reason: string;
  findingId: string;
  title: string;
  excerpt: string;
  checkedAt: string;
  target: { offer: string; buyers: string; market: string };
  corroboration?: MarketSourcePage;
  localArea?: { th: string; en: string };
};

const segmenter = new Intl.Segmenter(["th", "en"], { granularity: "word" });
const TERM_EQUIVALENTS = [
  [
    "SME",
    "SMEs",
    "small and medium businesses",
    "small and medium enterprises",
    "ธุรกิจขนาดกลางและขนาดย่อม",
  ],
  ["Thailand", "ประเทศไทย", "ในไทย", "ทั่วไทย"],
].map((group) => group.map(words));

// Geographic containment, distinct from aliases. Source: Tourism Authority of Thailand.
// https://www.tourismthailand.org/Destinations/Provinces/phuket/350
const THAILAND = words("Thailand");
const PHUKET = ["ภูเก็ต", "Phuket"].map((name) => ` ${words(name)} `);
const AREA_LINKS = [
  "in",
  "based in",
  "across",
  "throughout",
  "ใน",
  "ในจังหวัด",
  "ในพื้นที่",
  "จังหวัด",
  "ทั่ว",
].map(words);

function words(text: string): string {
  return Array.from(segmenter.segment(text.normalize("NFKC").toLowerCase()))
    .filter((part) => part.isWordLike)
    .map((part) => part.segment)
    .join(" ");
}

function evidencePhrases(value: string): string[] {
  const normalized = words(value);
  return (TERM_EQUIVALENTS.find((group) => group.includes(normalized)) ?? [normalized]).map(
    (term) => ` ${term} `,
  );
}


/**
 * An 'and' starts a second sale only when the tail names a target buyer and a target area
 * that the head does not. head/tail are raw text, so normalize them with words() the same
 * way the dimension phrases are built before comparing. A noun list such as "SMEs and
 * e-commerce businesses in Thailand" keeps its buyer on the head side, so it stays whole
 * and the area stays attached to the offer.
 */
/** Service names that, when they head the clause after 'and', signal a second, different service. */
const SERVICE_TERMS = new RegExp(" (?:" + "seo|ppc|sem|payroll|accounting|bookkeeping|hosting|consulting|branding|copywriting|translation|web design|web development|content marketing|email marketing|social media marketing|video production|photography|adwords|\u0e42\u0e06\u0e29\u0e13\u0e32|\u0e17\u0e33\u0e40\u0e27\u0e47\u0e1a|\u0e2d\u0e2d\u0e01\u0e41\u0e1a\u0e1a\u0e40\u0e27\u0e47\u0e1a|\u0e1a\u0e31\u0e0d\u0e0a\u0e35|\u0e23\u0e31\u0e1a\u0e17\u0e33\u0e1a\u0e31\u0e0d\u0e0a\u0e35|\u0e42\u0e2e\u0e2a\u0e15\u0e34\u0e49\u0e07|\u0e17\u0e35\u0e48\u0e1b\u0e23\u0e36\u0e01\u0e29\u0e32|\u0e01\u0e32\u0e23\u0e15\u0e25\u0e32\u0e14\u0e2d\u0e2d\u0e19\u0e44\u0e25\u0e19\u0e4c|\u0e04\u0e2d\u0e19\u0e40\u0e17\u0e19\u0e15\u0e4c" + ") ", "iu");

/**
 * An 'and' starts a second sale only when the tail leads with a different service from the
 * requested offer ("Google Ads ... and payroll for SMEs"). When the tail is a component or
 * buyer list of the same service ("campaign management and reporting", "SMEs and
 * e-commerce businesses") it stays whole so its buyer and area remain attached to the offer.
 */
function splitsTwoOffers(head: string, tail: string, dimensions: string[][]): boolean {
  const tailTerms = ` ${words(tail)} `;
  const headTerms = ` ${words(head)} `;
  const tailOtherService = SERVICE_TERMS.test(tailTerms) && !dimensions[0].some((phrase) => tailTerms.includes(phrase));
  return tailOtherService;
}

function offerMatch(finding: MarketSourcePage, dimensions: string[][]) {
  const localMarket = dimensions[2].includes(` ${THAILAND} `) ? PHUKET : [];
  const passages = [
    finding.title,
    ...Array.from(sentenceSegmenter.segment(finding.body), (part) => part.segment),
  ]
    .flatMap((text) => text.split(/\r?\n/))
    .map((text) => text.trim());
  const evidence = passages.map((text) => ({ text, terms: ` ${words(text)} ` }));
  if (
    evidence.some(
      ({ text, terms }) =>
        DIRECTORY_SIGNAL.test(text) ||
        (SERVICE_EXCLUSION.test(text) &&
          ([...dimensions[2], ...localMarket].some((phrase) => terms.includes(phrase)) ||
            (DIRECT_OFFER.test(text) && dimensions[0].some((phrase) => terms.includes(phrase))))),
    )
  )
    return null;
  // Read the buyer and area from the selling clause that names the requested offer.
  // A later clause may be selling something different to those same buyers.
  function clauseSplit(text: string) {
    const separator = /[,;]|\b(?:but|while|and)\b(?! medium (?:businesses|enterprises))|\u0e41\u0e15\u0e48|\u0e43\u0e19\u0e02\u0e13\u0e30\u0e17\u0e35\u0e48/iu;
    const parts: string[] = [];
    let rest = text;
    let scanFrom = 0;
    for (;;) {
      const found = separator.exec(rest.slice(scanFrom));
      if (!found) {
        parts.push(rest);
        return parts;
      }
      const at = scanFrom + found.index;
      const head = rest.slice(0, at);
      const tail = rest.slice(at + found[0].length);
      const isAnd = found[0].trim().toLowerCase() === "and";
      if (isAnd && !splitsTwoOffers(head, tail, dimensions)) {
        scanFrom = at + found[0].length;
        continue;
      }
      parts.push(head);
      rest = tail;
      scanFrom = 0;
    }
  }
  const offers = evidence.flatMap(({ text }) =>
    clauseSplit(text)
      .filter((clause) => DIRECT_OFFER.test(clause.trim()))
      .flatMap((clause) => {
        const terms = ` ${words(clause)} `;
        const offer = dimensions[0].find((phrase) => terms.includes(phrase));
        if (!offer || OFFICE_ADDRESS.test(clause)) return [];
        const [before, after] = [
          terms.slice(0, terms.indexOf(offer)),
          terms.slice(terms.indexOf(offer) + offer.length - 1),
        ];
        if (
          /(?:\b(?:training|courses?|classes?|workshops?|lessons?|seminars?|webinars?)\b|\u0e2d\u0e1a\u0e23\u0e21|\u0e1d\u0e36\u0e01\u0e2d\u0e1a\u0e23\u0e21|\u0e2b\u0e25\u0e31\u0e01\u0e2a\u0e39\u0e15\u0e23|\u0e04\u0e2d\u0e23\u0e4c\u0e2a|\u0e2a\u0e2d\u0e19)/iu.test(
            before + after,
          )
        )
          return [];
        return [{ text: clause, terms: after }];
      }),
  );
  const buyers = (terms: string) => dimensions[1].some((phrase) => terms.includes(phrase));
  const market = (text: string, terms: string) =>
    !OFFICE_ADDRESS.test(text) && dimensions[2].some((phrase) => terms.includes(phrase));
  const buyersIn = (terms: string, areas: string[]) =>
    areas.some((area) =>
      dimensions[1].some(
        (buyer) =>
          AREA_LINKS.some((link) => terms.includes(`${buyer}${link}${area}`)) ||
          ((area.startsWith(" ใน ") || area.startsWith(" ทั่ว ")) &&
            terms.includes(`${buyer.trimEnd()}${area}`)),
      ),
    );
  return {
    followup: offers.some(({ text, terms }) => {
      if (!buyers(terms) || OFFICE_ADDRESS.test(text)) return false;
      const statedArea = AREA_LINKS.some((link) => terms.includes(` ${link} `));
      return !statedArea || buyersIn(terms, dimensions[2]) || buyersIn(terms, localMarket);
    }),
    buyers: offers.some(({ terms }) => buyers(terms)),
    market: offers.some(({ text, terms }) => market(text, terms)),
    direct: offers.some(
      ({ text, terms }) => !OFFICE_ADDRESS.test(text) && buyersIn(terms, dimensions[2]),
    ),
    localBuyer: offers.some(
      ({ text, terms }) => !OFFICE_ADDRESS.test(text) && buyersIn(terms, localMarket),
    ),
  };
}

export function competitorTarget(profile: BusinessProfile | null, topic = "") {
  const [offer = "", buyers = "", market = "", website = "", ...extra] = marketTopicParts(topic);
  const fields = topic
    ? { offer, buyers, market }
    : {
        offer: profile?.products.trim() ?? "",
        buyers: profile?.audience.trim() ?? "",
        market: profile?.market?.trim() ?? "",
      };
  const terms = Object.values(fields).map(words);
  if (extra.length || terms.some((term) => term.length < 2) || new Set(terms).size !== 3)
    return null;
  const ownHost = website
    ? hostnameOf(website.includes("://") ? website : `https://${website}`)
    : null;
  return { ...fields, ownHost };
}

function hostnameOf(raw: string): string | null {
  try {
    const url = new URL(raw);
    if (!["http:", "https:"].includes(url.protocol)) return null;
    return url.hostname.replace(/^www\./i, "").toLowerCase();
  } catch {
    return null;
  }
}

/** Compare registrable sites, respecting public suffixes and private hosting tenants. */
function siteDomain(host: string): string {
  const labels = host.replace(/\.$/, "").split(".");
  for (let i = 0; i < labels.length - 1; i++) {
    const suffix = labels.slice(i).join(".");
    if (publicSuffixRules.has(`!${suffix}`)) return suffix;
    if (
      publicSuffixRules.has(suffix) ||
      publicSuffixRules.has(`*.${labels.slice(i + 1).join(".")}`)
    )
      return labels.slice(Math.max(0, i - 1)).join(".");
  }
  return labels.slice(-2).join(".");
}

function skippedHost(hostname: string): boolean {
  for (const skipped of CANDIDATE_SKIP_HOSTS) {
    if (hostname === skipped || hostname.endsWith(`.${skipped}`)) return true;
  }
  return false;
}

/**
 * Suggest businesses from public web discovery results. Google News-only runs and
 * directory/news hosts never produce a candidate; the owner confirms the rest.
 */
type DiscoveryInput = {
  plan: MarketPlan;
  run: MarketRun;
  knownUrls?: string[];
  profile: BusinessProfile | null;
  topic?: string;
};

function discoveryFindings(input: DiscoveryInput) {
  const match = competitorTarget(input.profile, input.topic);
  if (!match) return [];
  const { ownHost, ...target } = match;
  const ownSite = ownHost && siteDomain(ownHost);
  const businessName = words(input.profile?.business_name ?? "");
  const dimensions = Object.values(target).map(evidencePhrases);
  const discoveryQuestions = new Set(
    input.plan.questions
      .filter((question) => question.kind === "discovery")
      .map((question) => question.id),
  );
  if (!discoveryQuestions.size) return [];

  const knownHosts = new Set(
    (input.knownUrls ?? [])
      .map((url) => hostnameOf(url))
      .filter((host): host is string => Boolean(host)),
  );
  const results = [];
  for (const finding of input.run.findings) {
    if (!discoveryQuestions.has(finding.questionId) || finding.source !== "web") continue;
    if (businessName && words(finding.author ?? "") === businessName) continue;
    const url = normalizeEvidenceUrl(finding.url);
    if (!url) continue;
    const host = hostnameOf(url);
    if (!host || host.length > 200 || skippedHost(host) || knownHosts.has(host)) continue;
    if (ownSite && siteDomain(host) === ownSite) continue;
    if (EDITORIAL_PATH.test(new URL(url).pathname)) continue;
    const fit = offerMatch(finding, dimensions);
    if (fit && (fit.buyers || fit.market))
      results.push({ host, url, finding, fit, target, dimensions });
  }
  return results;
}

function supportingPage(
  entry: ReturnType<typeof discoveryFindings>[number],
  page: MarketSourcePage,
): boolean {
  if (
    !page ||
    typeof page.url !== "string" ||
    typeof page.title !== "string" ||
    typeof page.body !== "string" ||
    typeof page.observedAt !== "string"
  )
    return false;
  const url = normalizeEvidenceUrl(page.url);
  if (
    !url ||
    pageIdentity(url) === pageIdentity(entry.url) ||
    hostnameOf(url) !== entry.host ||
    EDITORIAL_PATH.test(new URL(url).pathname)
  )
    return false;
  const fit = offerMatch(page, entry.dimensions);
  return Boolean(
    fit &&
      (fit.direct || (fit.localBuyer && entry.fit.market) || (fit.market && entry.fit.localBuyer)),
  );
}

function pageIdentity(raw: string): string {
  const url = new URL(raw);
  return `${hostnameOf(raw)}${url.pathname}${url.search}`;
}

export function discoverMarketCandidates(input: DiscoveryInput): MarketCandidate[] {
  const byHost = new Map<string, { candidate: MarketCandidate; score: number }>();

  for (const entry of discoveryFindings(input)) {
    const { host, url, finding, fit, target } = entry;
    const corroboration =
      finding.corroboration && supportingPage(entry, finding.corroboration)
        ? finding.corroboration
        : undefined;
    if (!fit.direct && !corroboration) continue;
    const score = finding.matches.length + (fit.direct ? 1000 : 0);
    if ((byHost.get(host)?.score ?? -1) >= score) continue;
    const author = finding.author?.trim() ?? "";
    const name =
      author && author.length <= 120 && hostnameOf(`https://${author}`) !== host ? author : host;
    const localArea =
      !fit.direct && corroboration && !offerMatch(corroboration, entry.dimensions)?.direct
        ? { th: "ภูเก็ต", en: "Phuket" }
        : undefined;
    const candidate = {
      key: host,
      name,
      url,
      reason: [
        target.offer,
        target.buyers,
        localArea ? `${localArea.th} (${localArea.en})` : target.market,
      ].join(" · "),
      findingId: finding.id,
      title: finding.title,
      excerpt: finding.body,
      checkedAt: finding.observedAt,
      target,
      ...(!fit.direct && corroboration ? { corroboration } : {}),
      ...(localArea ? { localArea } : {}),
    };
    byHost.set(host, { candidate, score });
  }
  return [...byHost.values()].slice(0, 3).map(({ candidate }) => candidate);
}

/** Use the remaining market-run budget for one tightly scoped lookup per promising host. */
export async function corroborateMarketDiscovery(
  input: DiscoveryInput & {
    authorize: () => Promise<void>;
    search: (query: string) => Promise<MarketEvidence[]>;
  },
): Promise<MarketRun> {
  const { run } = input;
  if (run.gaps.includes("authorization-changed")) return run;
  const candidates = discoverMarketCandidates(input);
  if (candidates.length >= 3) return run;
  const checked = new Set(candidates.map(({ key }) => key));
  const found = new Map<string, MarketSourcePage>();
  const attempts = [...run.attempts];
  const gaps = [...run.gaps];
  let remaining = 2;
  for (const entry of discoveryFindings(input)) {
    if (!remaining || attempts.length >= MARKET_RUN_MAX_CALLS) break;
    const questionId = entry.finding.questionId;
    if (
      !entry.fit.followup ||
      checked.has(entry.host) ||
      attempts.filter((attempt) => attempt.questionId === questionId).length >=
        MARKET_QUESTION_MAX_CALLS
    )
      continue;
    const query =
      `site:${entry.host} ${entry.target.offer} ${entry.target.buyers} ${entry.target.market}`.slice(
        0,
        256,
      );
    try {
      await input.authorize();
    } catch {
      gaps.push("authorization-changed");
      break;
    }
    remaining--;
    checked.add(entry.host);
    const at = new Date().toISOString();
    try {
      const rows = await input.search(query);
      const row = rows.find((page) => page.source === "web" && supportingPage(entry, page));
      if (row) {
        found.set(entry.finding.id, {
          url: normalizeEvidenceUrl(row.url) ?? row.url,
          title: row.title,
          body: row.body,
          observedAt: row.observedAt,
        });
      }
      attempts.push({ questionId, source: "web", query, outcome: row ? "found" : "empty", at });
    } catch {
      gaps.push("competitor-evidence-unavailable");
      attempts.push({ questionId, source: "web", query, outcome: "failed", at });
      // Supplemental evidence is optional. Keep the original brief available on provider errors.
    }
  }
  return {
    ...run,
    attempts,
    questions: run.questions.map((question) => ({
      ...question,
      calls:
        question.calls +
        attempts
          .slice(run.attempts.length)
          .filter((attempt) => attempt.questionId === question.questionId).length,
    })),
    gaps: [...new Set(gaps)],
    findings: run.findings.map((finding) => {
      const page = found.get(finding.id);
      return page ? { ...finding, corroboration: page } : finding;
    }),
  };
}
