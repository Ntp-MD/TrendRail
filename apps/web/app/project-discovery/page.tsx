import type { Metadata } from "next";
import { FeatureExplorer, TreeExplorer } from "./discovery-client";
import { filterTechnicalTree, loadDiscoveryDocs } from "./docs";
import { DiscoveryDocsBrowser } from "./docs-browser";
import {
  aarrr,
  bets,
  competitors,
  discoveryMeta,
  features,
  market,
  opportunities,
  readiness,
  risks,
  timeline,
  verification,
} from "./report-data";
import { projectTree } from "./tree-data";

export const dynamic = "force-static";

export const metadata: Metadata = {
  title: "Project Discovery — TrendRail",
  description:
    "Internal, evidence-based product and marketing intelligence for TrendRail: features, market, plan, and verification.",
  robots: { index: false, follow: false },
};

const totalScore = readiness.reduce((sum, item) => sum + item.score, 0);
const maxScore = readiness.length * 5;
const scorePercent = Math.round((totalScore / maxScore) * 100);
const ringLength = 2 * Math.PI * 52;
const ringDash = (scorePercent / 100) * ringLength;

function toneClass(score: number): string {
  if (score === 0) return "tone-zero";
  if (score <= 2) return "tone-low";
  if (score === 3) return "tone-mid";
  return "tone-good";
}

export default function ProjectDiscoveryPage() {
  const docs = loadDiscoveryDocs();
  const visibleTree = filterTechnicalTree(projectTree);
  const categories = [...new Set(docs.map((doc) => doc.category))];
  const omittedBlocks = docs.reduce((sum, doc) => sum + doc.omittedBlocks, 0);

  return (
    <main className="discovery">
      <div className="discovery-topline">
        <span>PROJECT DISCOVERY</span>
        <span>INTERNAL WORKING DOCUMENT · NOT FOR PUBLIC DISTRIBUTION</span>
      </div>

      <header className="discovery-hero">
        <div className="discovery-hero-copy">
          <p className="discovery-kicker">Read-only audit · {discoveryMeta.date}</p>
          <h1>
            TrendRail <span>Product &amp; Marketing Intelligence</span>
          </h1>
          <p className="discovery-lede">
            ภาพรวมผลิตภัณฑ์ หลักฐานการทำงาน และแผนการตลาดจาก audit แบบ read-only — สร้างจาก repository
            และข้อมูลสาธารณะ ไม่ใช่ข้อมูลลูกค้าจริง ทุกข้อสรุปมีสถานะหลักฐานกำกับ
          </p>
          <div className="discovery-meta">
            <span>Revision {discoveryMeta.revision}</span>
            <span>Package {discoveryMeta.packagePath}</span>
            <span>
              {discoveryMeta.files} files · {discoveryMeta.dirs} dirs in the tree
            </span>
          </div>
          <div className="discovery-actions">
            <a className="discovery-btn discovery-btn-primary" href="#plan">
              อ่านแผนหลัก
            </a>
            <a
              className="discovery-btn"
              href="https://trendrail-mockup.vercel.app"
              target="_blank"
              rel="noreferrer"
            >
              เปิดเดโม
            </a>
            <a
              className="discovery-btn"
              href="https://github.com/Ntp-MD/TrendRail"
              target="_blank"
              rel="noreferrer"
            >
              GitHub
            </a>
          </div>
        </div>

        <aside className="discovery-score-card" aria-label="Marketing readiness score">
          <div className="discovery-score-ring">
            <svg viewBox="0 0 120 120" role="img" aria-label={`${totalScore} from ${maxScore}`}>
              <circle className="discovery-ring-track" cx="60" cy="60" r="52" />
              <circle
                className="discovery-ring-fill"
                cx="60"
                cy="60"
                r="52"
                strokeDasharray={`${ringDash} ${ringLength}`}
              />
            </svg>
            <div className="discovery-score-text">
              <strong>
                {totalScore}
                <span>/{maxScore}</span>
              </strong>
              <span>{scorePercent}% readiness</span>
            </div>
          </div>
          <p>
            Scored from repository and public evidence. Not a customer-validated score. See{" "}
            <code>01-marketing-readiness.md</code> for the rubric.
          </p>
          <span className="discovery-badge discovery-badge-warn">{discoveryMeta.status}</span>
        </aside>
      </header>

      <nav className="discovery-nav" aria-label="Report sections">
        <a href="#overview">Overview</a>
        <a href="#readiness">Readiness</a>
        <a href="#features">Features</a>
        <a href="#market">Market</a>
        <a href="#plan">Plan</a>
        <a href="#verification">Verification</a>
        <a href="#library">Full docs</a>
        <a href="#tree">Tree</a>
      </nav>

      <section id="overview" className="discovery-section" aria-labelledby="overview-title">
        <div className="discovery-section-head">
          <p className="discovery-eyebrow">01 · Executive overview</p>
          <h2 id="overview-title">Three bets, three risks, three openings</h2>
          <p>
            The product workflow is ahead of the go-to-market system. The decision is not whether to
            add more features; it is whether a small Thai team or agency will pay for the monthly
            evidence-to-content cycle.
          </p>
        </div>

        <div className="discovery-bet-grid">
          {bets.map((bet, index) => (
            <article className="discovery-card discovery-bet" key={bet.title}>
              <span className="discovery-number">{String(index + 1).padStart(2, "0")}</span>
              <h3>{bet.title}</h3>
              <p>{bet.detail}</p>
              <p className="discovery-metric">Check: {bet.metric}</p>
            </article>
          ))}
        </div>

        <div className="discovery-two-col">
          <article className="discovery-card">
            <h3>Highest-priority risks</h3>
            <div className="discovery-list">
              {risks.map((risk) => (
                <div className="discovery-list-item" key={risk.title}>
                  <span className="discovery-dot discovery-dot-risk" aria-hidden="true" />
                  <div>
                    <h4>{risk.title}</h4>
                    <p>{risk.detail}</p>
                  </div>
                </div>
              ))}
            </div>
          </article>

          <article className="discovery-card">
            <h3>Highest-priority opportunities</h3>
            <div className="discovery-list">
              {opportunities.map((opportunity) => (
                <div className="discovery-list-item" key={opportunity.title}>
                  <span className="discovery-dot discovery-dot-good" aria-hidden="true" />
                  <div>
                    <h4>{opportunity.title}</h4>
                    <p>{opportunity.detail}</p>
                  </div>
                </div>
              ))}
            </div>
          </article>
        </div>
      </section>

      <section id="readiness" className="discovery-section" aria-labelledby="readiness-title">
        <div className="discovery-section-head">
          <p className="discovery-eyebrow">02 · Marketing readiness</p>
          <h2 id="readiness-title">The shape is the plan</h2>
          <p>
            Seventeen dimensions, 0-5 each, total {maxScore}. The score measures marketing
            readiness, not product quality. Zero means the capability is absent from the repository
            or public surface, not that the team failed privately.
          </p>
        </div>

        <div className="discovery-scoreline">
          <strong>
            {totalScore}/{maxScore}
          </strong>
          <span>{scorePercent}%</span>
          <p>
            Strong product and engineering; weak public surface, proof, pricing, and measurement.
          </p>
        </div>

        <div className="discovery-readiness">
          {readiness.map((item) => (
            <div className="discovery-readiness-row" key={item.label}>
              <div className="discovery-readiness-label">
                <span>{item.label}</span>
                <small>{item.note}</small>
              </div>
              <div
                className="discovery-bar"
                role="img"
                aria-label={`${item.label}: ${item.score} out of 5`}
              >
                <span
                  className={`discovery-bar-fill ${toneClass(item.score)}`}
                  style={{ width: `${item.score * 20}%` }}
                />
              </div>
              <strong>{item.score}/5</strong>
            </div>
          ))}
        </div>
      </section>

      <section id="features" className="discovery-section" aria-labelledby="features-title">
        <div className="discovery-section-head">
          <p className="discovery-eyebrow">03 · Product surface</p>
          <h2 id="features-title">44 features across seven modules</h2>
          <p>
            Customer-visible and commercially relevant capabilities. Internal plumbing stays in the
            architecture, not the feature catalog. Status: WORKING, PARTIAL, DISABLED, BLOCKED.
          </p>
        </div>
        <FeatureExplorer features={features} />
      </section>

      <section id="market" className="discovery-section" aria-labelledby="market-title">
        <div className="discovery-section-head">
          <p className="discovery-eyebrow">04 · Market</p>
          <h2 id="market-title">A social-first market, a crowded listening shelf</h2>
          <p>
            TrendRail should not fight enterprise listening suites on coverage. Its credible
            position is a Thai SMB/agency workflow: a bounded, source-visible sample that becomes a
            content decision and a client-ready report.
          </p>
        </div>

        <div className="discovery-stat-grid">
          <article className="discovery-stat">
            <span>Internet users</span>
            <strong>{market.internet}</strong>
            <small>Thailand, Oct 2025</small>
          </article>
          <article className="discovery-stat">
            <span>Social identities</span>
            <strong>{market.social}</strong>
            <small>Not unique people</small>
          </article>
          <article className="discovery-stat">
            <span>SMEs</span>
            <strong>{market.smes}</strong>
            <small>2025</small>
          </article>
          <article className="discovery-stat">
            <span>LINE</span>
            <strong>{market.line}</strong>
            <small>Chat-led market</small>
          </article>
          <article className="discovery-stat">
            <span>Facebook</span>
            <strong>{market.facebook}</strong>
            <small>Ad reach</small>
          </article>
          <article className="discovery-stat">
            <span>TikTok</span>
            <strong>{market.tiktok}</strong>
            <small>18+ ad reach</small>
          </article>
          <article className="discovery-stat">
            <span>YouTube</span>
            <strong>{market.youtube}</strong>
            <small>Ad reach</small>
          </article>
          <article className="discovery-stat discovery-stat-source">
            <span>Source</span>
            <small>{market.source}</small>
          </article>
        </div>

        <div className="discovery-positioning">
          <p className="discovery-eyebrow">Positioning hypothesis</p>
          <p>
            <strong>Thai trend-to-content workspace for small teams and agencies.</strong> The
            differentiated sequence is evidence → analysis → content plan → client share. Social
            listening tools stop at monitoring; content tools start after research.
          </p>
        </div>

        <div className="discovery-competitor-grid">
          {competitors.slice(0, 9).map((competitor) => (
            <article className="discovery-card discovery-competitor" key={competitor.name}>
              <div className="discovery-competitor-head">
                <h3>{competitor.name}</h3>
                <span className="discovery-tag">{competitor.type}</span>
              </div>
              <p className="discovery-price">{competitor.pricing}</p>
              <p>{competitor.note}</p>
              <span className="discovery-threat">Threat: {competitor.threat}</span>
            </article>
          ))}
        </div>
        <p className="discovery-note">
          Full 15-row matrix with observed dates: <code>data/competitor-matrix.csv</code>. Public
          list prices, not validated discounts or taxes.
        </p>
      </section>

      <section id="plan" className="discovery-section" aria-labelledby="plan-title">
        <div className="discovery-section-head">
          <p className="discovery-eyebrow">05 · Master plan</p>
          <h2 id="plan-title">A pilot-led plan, not a public splash</h2>
          <p>
            The plan optimizes for proving the monthly job with 3 paid pilots before spending on
            scale. Every move names an owner, a metric, and a validation method. DRAFT until the
            owner decides.
          </p>
        </div>

        <div className="discovery-aarrr">
          {aarrr.map((stage) => (
            <article className="discovery-card discovery-stage" key={stage.stage}>
              <h3>{stage.stage}</h3>
              <ul>
                {stage.moves.map((move) => (
                  <li key={move}>{move}</li>
                ))}
              </ul>
            </article>
          ))}
        </div>

        <div className="discovery-timeline">
          {timeline.map((phase) => (
            <article className="discovery-card discovery-phase" key={phase.label}>
              <span className="discovery-phase-label">{phase.label}</span>
              <ul>
                {phase.moves.map((move) => (
                  <li key={move}>{move}</li>
                ))}
              </ul>
            </article>
          ))}
        </div>

        <div className="discovery-two-col">
          <article className="discovery-card">
            <h3>Do not do yet</h3>
            <ul className="discovery-plain-list">
              <li>Build a scheduler or always-on monitoring before retention is measured.</li>
              <li>Add five new platforms before the current sources are reliable.</li>
              <li>Build billing before a paid pilot is sold.</li>
              <li>Run paid ads before a landing page converts.</li>
              <li>Use “real-time”, “all platforms”, “leads”, or “guaranteed”.</li>
            </ul>
          </article>
          <article className="discovery-card">
            <h3>Owner decisions blocking the plan</h3>
            <ul className="discovery-plain-list">
              <li>First ICP: agency, in-house marketing lead, or owner-operator.</li>
              <li>First offer: paid pilot, subscription, or agency white-label.</li>
              <li>Ad-source investment: best-effort, paid provider, or worker.</li>
              <li>Public surface: same domain or marketing subdomain.</li>
              <li>Claims cleanup, price anchor, analytics consent, channel focus.</li>
            </ul>
          </article>
        </div>
      </section>

      <section id="verification" className="discovery-section" aria-labelledby="verification-title">
        <div className="discovery-section-head">
          <p className="discovery-eyebrow">06 · Verification</p>
          <h2 id="verification-title">Evidence, not a slide deck</h2>
          <p>
            The package was checked structurally and independently. Findings were fixed and
            re-checked. No application source was modified by the audit.
          </p>
        </div>

        <div className="discovery-verification">
          {verification.map((item) => (
            <div className="discovery-verification-row" key={item.check}>
              <span
                className={`discovery-status ${item.status === "PASS" ? "status-working" : "status-partial"}`}
              >
                {item.status}
              </span>
              <div>
                <h3>{item.check}</h3>
                <p>{item.detail}</p>
              </div>
            </div>
          ))}
        </div>

        <div className="discovery-callout">
          <h3>Independent review</h3>
          <p>
            A separate verification pass read the package and found ten issues: a missing final
            report, feature-score drift, a unit-economics mismatch, readiness arithmetic, a wrong
            path, skill counts, a content-count contradiction, an unanchored ARPU, claims numbering,
            and missing inline sources. All were fixed; a re-check passed.
          </p>
          <p>
            Source integrity: the latest app file is older than the audit start; audit writes are
            confined to <code>.agents/product-marketing.md</code>, the global skill directory, and{" "}
            <code>docs/marketing-intelligence/</code>.
          </p>
        </div>
      </section>

      <section id="library" className="discovery-section" aria-labelledby="library-title">
        <div className="discovery-section-head">
          <p className="discovery-eyebrow">07 · Full document library</p>
          <h2 id="library-title">Every document, without database or deployment detail</h2>
          <p>
            All {docs.length} Markdown documents in the package are available in a searchable
            reader. Database, deployment, infrastructure, secret, and migration blocks are omitted;
            each document shows how many technical blocks were removed. The library loads on demand
            so this report stays fast.
          </p>
        </div>

        <DiscoveryDocsBrowser
          documentCount={docs.length}
          categoryCount={categories.length}
          omittedBlocks={omittedBlocks}
        />
      </section>

      <section id="tree" className="discovery-section" aria-labelledby="tree-title">
        <div className="discovery-section-head">
          <p className="discovery-eyebrow">08 · Current tree</p>
          <h2 id="tree-title">The repository, as it is</h2>
          <p>
            {discoveryMeta.files} files and {discoveryMeta.dirs} directories. Generated and ignored
            folders are excluded: <code>node_modules</code>, <code>.next*</code>,{" "}
            <code>.vercel</code>, <code>data</code>, <code>sessions</code>, <code>screenshots</code>
            , build output, caches, and secrets. Database and deployment nodes are also omitted.
            Search or expand a folder.
          </p>
        </div>
        {visibleTree ? <TreeExplorer tree={visibleTree} /> : null}
      </section>

      <footer className="discovery-footer">
        <div>
          <strong>TrendRail — Project Discovery</strong>
          <p>
            Generated {discoveryMeta.date} from revision {discoveryMeta.revision}. This is an
            internal working document with pricing and strategy hypotheses; it is not
            customer-validated and is marked noindex.
          </p>
        </div>
        <div className="discovery-footer-links">
          <a href="#overview">Back to top</a>
          <span>Package: {discoveryMeta.packagePath}</span>
        </div>
      </footer>
    </main>
  );
}
