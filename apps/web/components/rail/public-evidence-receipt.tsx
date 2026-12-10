import {
  type RailClaimCitation,
  type RailPublicEvidence,
  type RailWebSource,
  sanitizeSafeUrl,
} from "@/lib/rail/contracts";

type Lang = "th" | "en";

const PUBLIC_EVIDENCE_BADGE_TEXT: Record<Lang, string> = {
  th: "อ้างแหล่งสาธารณะ — ยังไม่ยืนยันความเป็นอิสระ",
  en: "Public sources cited — independence not confirmed",
};

const PUBLIC_EVIDENCE_STATUS_TEXT: Record<RailPublicEvidence, Record<Lang, string>> = {
  one_group: {
    th: "อ้างแหล่งสาธารณะกลุ่มเดียว — ยังไม่ยืนยันความเป็นอิสระ",
    en: "Cites one public source group — independence not confirmed",
  },
  independence_unverified: {
    th: "อ้างแหล่งสาธารณะ — ยังไม่ยืนยันความเป็นอิสระของแหล่งข้อมูล",
    en: "Cites public sources — independence not confirmed",
  },
};

function isPublicEvidenceState(value: unknown): value is RailPublicEvidence {
  return value === "one_group" || value === "independence_unverified";
}

/** True only for the known receipt states; absent/unknown states keep legacy display. */
export function citationHasPublicEvidenceReceipt(citation: RailClaimCitation): boolean {
  return isPublicEvidenceState(citation.publicEvidence);
}

export function hasPublicEvidenceReceipt(
  citations: readonly RailClaimCitation[] | undefined,
): boolean {
  return citations?.some(citationHasPublicEvidenceReceipt) ?? false;
}

/** Answer-level badge shown only when a claim carries a public-evidence receipt. */
export function PublicEvidenceBadge({
  citations,
  lang,
}: {
  citations?: readonly RailClaimCitation[];
  lang: Lang;
}) {
  if (!hasPublicEvidenceReceipt(citations)) return null;
  return (
    <span className="rail-badge rail-badge-abstained">{PUBLIC_EVIDENCE_BADGE_TEXT[lang]}</span>
  );
}

type ReceiptLink = { evidenceId: string; href: string; title: string };

function receiptLinks(
  citation: RailClaimCitation,
  sources: readonly RailWebSource[] | undefined,
): ReceiptLink[] {
  const links: ReceiptLink[] = [];
  const seenIds = new Set<string>();
  const seenHrefs = new Set<string>();
  for (const evidenceId of citation.evidenceIds) {
    if (seenIds.has(evidenceId)) continue;
    seenIds.add(evidenceId);
    if (!/^W[1-9]\d*$/.test(evidenceId)) continue;
    const source = sources?.[Number(evidenceId.slice(1)) - 1];
    const title = source?.title.trim();
    const href = sanitizeSafeUrl(source?.url);
    if (!title || !href?.startsWith("https://") || seenHrefs.has(href)) continue;
    seenHrefs.add(href);
    links.push({ evidenceId, href, title });
  }
  return links;
}

/**
 * Claim-level receipt inside the citation disclosure: states that public
 * sources were cited without confirming their independence, and links each
 * verified Wn ID to its matching screened HTTPS source in the same message.
 */
export function PublicEvidenceReceipt({
  citation,
  sources,
  lang,
}: {
  citation: RailClaimCitation;
  sources?: readonly RailWebSource[];
  lang: Lang;
}) {
  if (!isPublicEvidenceState(citation.publicEvidence)) return null;
  const links = receiptLinks(citation, sources);
  return (
    <>
      <span className="rail-source-meta" data-public-evidence={citation.publicEvidence}>
        {PUBLIC_EVIDENCE_STATUS_TEXT[citation.publicEvidence][lang]}
      </span>
      {links.length ? (
        <ul>
          {links.map((link) => (
            <li key={link.evidenceId}>
              <a href={link.href} target="_blank" rel="noreferrer noopener">
                {link.title}
              </a>
            </li>
          ))}
        </ul>
      ) : null}
    </>
  );
}
