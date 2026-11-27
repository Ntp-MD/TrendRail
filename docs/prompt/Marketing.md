# MASTER TASK — Full Product & Marketing Intelligence Audit

## 1. OBJECTIVE

Act as a cross-functional team consisting of:

- Senior Product Analyst
- Software Architect
- Business Analyst
- Chief Marketing Officer
- Product Marketing Manager
- Market Research Analyst
- Growth Strategist
- SEO and CRO Specialist
- Customer Experience Specialist
- Sales and Revenue Strategist
- Independent Verification Agent

Transform the existing platform into a comprehensive, evidence-based Product and Marketing Intelligence Package.

The objective is to enable Marketing, Product Management, Sales, Business Development, and company decision-makers to fully understand the product and evaluate its market potential, positioning, growth opportunities, customer experience, commercial viability, and go-to-market strategy.

Subscription pricing is only one dimension of this assessment.

Execute the workflow autonomously from skill installation through product discovery, marketing analysis, documentation, and verification.

Do not stop after planning.

## 2. INSTALL ALL REQUIRED SKILLS

Inspect the current operating system, agent runtime, supported skill directories, and previously installed skills.

Install the complete Marketing Skills collection from:

https://github.com/coreyhaines31/marketingskills

Reference installation command:

```bash
npx skills add coreyhaines31/marketingskills
```

Discover available skills:

```bash
npx skills add coreyhaines31/marketingskills --list
```

Also install Codebase Discovery from:

https://github.com/DiUS/agent-toolkit

Reference command:

```bash
npx skills add DiUS/agent-toolkit --skill codebase-discovery
```

Installation requirements:

- Inspect the current upstream repositories and available skill names.
- Install the entire Marketing Skills collection, not only pricing-related skills.
- Detect all relevant installed agent runtimes.
- Prefer global installation where supported for cross-project reuse.
- Use the correct agent-specific directories.
- Verify actual installation and skill discoverability.
- Avoid duplicate installations and conflicting legacy skill names.
- Do not overwrite unrelated custom skills.
- Review executable scripts before running them.
- Record repository URLs, versions, commit hashes, installation paths, and verification status.
- If installed skills are not discoverable in the current session, load their SKILL.md instructions directly.
- If a skill cannot be installed, document the blocker and continue with an equivalent evidence-based methodology.

Use the latest verified upstream skill inventory as the source of truth rather than relying exclusively on the skill names listed in this prompt.

## 3. CREATE A REUSABLE ORCHESTRATOR SKILL

Create and install a custom universal skill named:

`product-marketing-intelligence`

This skill must coordinate product reverse engineering, marketing research, strategic analysis, documentation, and verification.

Requirements:

- Provider-agnostic.
- IDE-agnostic.
- Technology-stack-agnostic.
- Globally reusable.
- Compatible with the Agent Skills specification.
- Supports parallel subagents when available.
- Supports sequential execution otherwise.
- Supports resumable execution.
- Uses a shared evidence registry.
- Supports incremental updates when the product changes.
- Prevents redundant repository exploration.
- Dynamically discovers and routes appropriate marketing skills.

Keep reusable methodology in the global skill directory.

Keep all product-specific information within the current project.

Never mix context, customer data, business information, or financial information between projects.

Immediately execute the custom skill against the current project after installation.

## 4. PHASE A — AS-IS PRODUCT REVERSE ENGINEERING

Inspect the existing platform comprehensively.

Analyze:

- Frontend pages and interfaces.
- Backend services.
- API endpoints.
- Database schemas and migrations.
- Authentication and authorization.
- Business logic.
- Background jobs and scheduled tasks.
- External integrations.
- AI capabilities.
- Data collection and processing.
- Subscription and entitlement systems.
- Feature flags.
- Analytics instrumentation.
- Infrastructure and deployment configuration.
- Existing documentation.
- Automated tests and available runtime evidence.

Produce:

- Executive Product Overview.
- AS-IS TOR and Functional Scope.
- Product Requirements Specification.
- Modular Feature Inventory.
- Module Dependency Map.
- Business Rules.
- User Roles and Permissions.
- Customer Use Cases.
- Functional Workflows.
- Product Limitations.
- Implementation Gaps.
- Integration Inventory.

For every feature, record:

- Stable feature ID.
- Module.
- Feature name.
- Description.
- Customer problem addressed.
- Functional behavior.
- Inputs and outputs.
- Dependencies.
- Constraints.
- User roles.
- Implementation status.
- Evidence references.
- Available runtime or test evidence.

Distinguish working features from partial, disabled, planned, and unverified capabilities.

Do not represent internal technical components as standalone customer features unless they create distinct user value.

## 5. PHASE B — PRODUCT AND BUSINESS DIAGRAMS

Create validated Mermaid diagrams for:

- System Context.
- System Architecture.
- Modular Feature Architecture.
- Data Flow Diagram Level 0.
- Data Flow Diagram Level 1.
- Detailed Data Flow for critical modules.
- Entity Relationship Diagram.
- Sequence Diagrams.
- Customer Journey.
- Feature Dependency Map.
- Business Workflow.
- Integration and External Service Map.
- Customer Lifecycle.
- Marketing and Conversion Funnel.
- Resource Consumption Flow.

Create separate marketing-friendly and technical views where appropriate.

Distinguish existing workflows from proposed future workflows.

Ensure each diagram accurately represents available evidence.

## 6. PHASE C — SHARED PRODUCT MARKETING CONTEXT

Invoke the official `product-marketing` skill before downstream marketing analysis.

Create or update the canonical context file:

`.agents/product-marketing.md`

Follow the current upstream template and versioning conventions.

Use the verified product discovery outputs to populate:

- Product overview.
- Product category.
- Business model.
- Target audience.
- Ideal Customer Profile.
- Customer personas.
- Jobs to Be Done.
- Customer pain points.
- Customer outcomes.
- Competitive landscape.
- Unique Selling Proposition.
- Value proposition.
- Product differentiation.
- Objections.
- Anti-personas.
- Switching dynamics.
- Customer language.
- Brand voice.
- Proof points.
- Business goals.
- Conversion goals.
- Existing marketing learnings.
- Changelog.

Do not invent customer quotes, testimonials, performance results, or market demand.

Mark unvalidated positioning, customer segments, and value propositions as hypotheses.

If a context file already exists, preserve approved decisions and previous changelog entries.

Do not silently replace established business positioning.

Use this file as the canonical shared context for all downstream marketing skills.

## 7. PHASE D — SKILL COVERAGE AND ROUTING

Discover every installed Marketing Skill.

Create a skill coverage registry with:

- Skill name.
- Purpose.
- Applicability to the product.
- Required information.
- Available evidence.
- Execution status.
- Output file.
- Blockers.
- Recommended next action.

Classify each skill as:

- EXECUTED
- PARTIALLY EXECUTED
- RESEARCH REQUIRED
- DATA REQUIRED
- APPROVAL REQUIRED
- NOT APPLICABLE

Execute every applicable skill or coordinated group of skills.

Do not force irrelevant skills onto the product.

For skills that overlap, consolidate findings into shared deliverables.

For skills requiring unavailable customer data, private marketing accounts, approved budgets, or external services, generate a readiness assessment and research plan instead of fabricated results.

Follow upstream approval and review requirements. When interactive approval is needed, complete an explicitly unapproved draft and record the outstanding decision.

## 8. PHASE E — FULL MARKETING INTELLIGENCE ANALYSIS

### Workstream 1 — Product Positioning and Market Intelligence

Use applicable skills including:

- product-marketing
- customer-research
- competitor-profiling
- competitors
- reverse-engineer-marketing
- marketing-psychology
- marketing-council

Generate:

- Market Category Analysis.
- Customer Segmentation.
- Ideal Customer Profiles.
- Jobs to Be Done.
- Competitor Profiles.
- Competitor Feature Matrix.
- Competitive Positioning Map.
- SWOT Analysis.
- Market Differentiation.
- Unique Selling Proposition.
- Value Proposition Matrix.
- Customer Objection Analysis.
- Market Opportunity Assessment.
- TAM, SAM, and SOM where credible data supports estimation.
- Customer Research Questions.
- Positioning Recommendations.

Distinguish actual customer evidence from proposed customer hypotheses.

### Workstream 2 — Brand, Messaging and Content

Use applicable skills including:

- copywriting
- copy-editing
- content-strategy
- social
- image
- video

Generate:

- Brand Voice Analysis.
- Messaging Hierarchy.
- Product Narrative.
- Feature-to-Benefit Matrix.
- Homepage Messaging Recommendations.
- Landing Page Copy Drafts.
- Feature Page Copy Drafts.
- Customer Segment Messaging.
- Content Pillars.
- Content Topic Opportunities.
- Social Media Strategy.
- Draft 30-day Content Calendar.
- Visual Marketing Direction.
- Product Demo Storyboard.
- Marketing Claims Evidence Registry.

Ensure all suggested claims correspond to actual capabilities or are explicitly qualified.

### Workstream 3 — SEO, AI Search and Organic Discovery

Use applicable skills including:

- seo-audit
- ai-seo
- site-architecture
- programmatic-seo
- schema
- link-building
- competitors
- aso, only if applicable

Generate:

- Technical SEO Audit.
- On-page SEO Assessment.
- Search Intent Analysis.
- Keyword Opportunity Map.
- Site Architecture Recommendations.
- Structured Data Assessment.
- Organic Content Opportunities.
- Programmatic SEO Opportunities.
- AI Search Visibility Readiness.
- AEO and GEO Recommendations.
- Backlink and Citation Opportunities.
- Prioritized SEO Roadmap.

Do not invent keyword search volumes, rankings, backlinks, or AI citation metrics.

Separate repository-based findings from live website observations and external search data.

### Workstream 4 — Acquisition and Growth

Use applicable skills including:

- marketing-ideas
- ads
- ad-creative
- lead-magnets
- free-tools
- directory-submissions
- cold-email
- prospecting
- influencer-marketing

Generate:

- Customer Acquisition Strategy.
- Channel Opportunity Matrix.
- Organic and Paid Channel Recommendations.
- Growth Experiment Backlog.
- Lead Magnet Concepts.
- Free Tool Marketing Opportunities.
- Outbound Strategy.
- Advertising Angle Recommendations.
- Sample Ad Creative Briefs.
- Customer Acquisition Funnel.
- Channel Prioritization.
- Growth Constraints.
- Required Resources and Dependencies.

Recommend channels based on product fit, evidence, available resources, and expected measurable outcomes.

Do not fabricate CAC, ROAS, or advertising performance.

### Workstream 5 — Conversion and Customer Experience

Use applicable skills including:

- cro
- signup
- onboarding
- popups
- paywalls
- ab-testing

Generate:

- Landing Page Conversion Audit.
- Signup Flow Assessment.
- Onboarding Journey Analysis.
- Activation Readiness.
- Time-to-Value Analysis.
- User Friction Inventory.
- UX and Conversion Improvement Opportunities.
- Trial-to-Paid Conversion Readiness.
- Upgrade Journey Assessment.
- A/B Testing Hypotheses.
- Prioritized CRO Backlog.

Distinguish potential friction identified through inspection from problems demonstrated by actual user behavior.

Do not claim conversion uplift without measured experimental evidence.

### Workstream 6 — Retention, Lifecycle and Community

Use applicable skills including:

- emails
- sms
- churn-prevention
- community-marketing
- referrals
- co-marketing

Generate:

- Customer Lifecycle Map.
- Retention Mechanism Inventory.
- Customer Engagement Opportunities.
- Churn Risk Hypotheses.
- Lifecycle Communication Strategy.
- Welcome and Activation Email Drafts.
- Re-engagement Strategy.
- Win-back Strategy.
- Referral Program Concepts.
- Community Strategy.
- Partnership Opportunities.
- Customer Feedback Collection Framework.

Do not assume actual churn reasons without customer or usage evidence.

### Workstream 7 — Pricing and Commercial Intelligence

Use applicable skills including:

- pricing
- offers
- paywalls

Generate:

- Feature Commercial Value Matrix.
- Feature Packaging Readiness.
- Usage and Limit Inventory.
- Subscription Model Evaluation.
- Potential Billing Metrics.
- Cost-to-Serve Analysis.
- Operating Cost Drivers.
- Unit Economics Model.
- Low, Medium, and Heavy Usage Scenarios.
- Competitor Pricing Comparison.
- Monetization Opportunities.
- Offer and Packaging Recommendations.
- Willingness-to-Pay Research Framework.

Identify actual and potential costs for infrastructure, compute, database, storage, AI, APIs, scraping, bandwidth, payment processing, support, and third-party services.

Use actual billing records or verified provider prices when available.

Otherwise, provide formulas and explicitly identified missing inputs.

Do not fabricate costs, margins, or customer willingness to pay.

Treat recommended prices and packages as proposals requiring business approval.

### Workstream 8 — Sales and Business Development

Use applicable skills including:

- sales-enablement
- revops
- prospecting
- cold-email

Generate:

- Sales Readiness Assessment.
- Customer Qualification Framework.
- Sales Messaging.
- Product One-Pager.
- Sales Battlecards.
- Objection Handling Guide.
- Product Demo Script.
- Sales Funnel.
- Lead Scoring Recommendations.
- CRM and Revenue Operations Readiness.
- Sales Collateral Requirements.

Do not invent successful customer case studies.

### Workstream 9 — Launch and Distribution

Use applicable skills including:

- launch
- public-relations
- directory-submissions
- events
- co-marketing
- influencer-marketing

Generate:

- Launch Readiness Assessment.
- Go-to-Market Strategy.
- Pre-launch Checklist.
- Launch Channel Strategy.
- Product Announcement Draft.
- PR and Media Angles.
- Distribution Opportunities.
- Partner Launch Opportunities.
- Post-launch Measurement Plan.

Classify recommended distribution channels according to product fit, effort, dependencies, and available evidence.

Do not publish or submit anything externally.

### Workstream 10 — Analytics, Measurement and Marketing Operations

Use applicable skills including:

- analytics
- attribution
- conversion-tracking
- ab-testing
- marketing-loops

Generate:

- Existing Analytics Inventory.
- Tracking Coverage Audit.
- Event Taxonomy.
- Customer Funnel Measurement Plan.
- Marketing KPI Dictionary.
- North Star Metric Candidates.
- Acquisition Metrics.
- Activation Metrics.
- Retention Metrics.
- Referral Metrics.
- Revenue Metrics.
- Attribution Readiness.
- Dashboard Specification.
- Experimentation Framework.
- Recommended Recurring Marketing Workflows.
- Measurement Implementation Gaps.

For every metric, define:

- Business purpose.
- Calculation formula.
- Numerator and denominator.
- Measurement window.
- Data source.
- Required events.
- Existing instrumentation status.
- Known limitations.
- Recommended reporting cadence.

Distinguish actual measured metrics from proposed KPIs.

Do not activate scheduled jobs or marketing automations.

## 9. PHASE F — INTEGRATED MARKETING STRATEGY

Invoke the `marketing-plan` skill after all applicable workstreams have produced their findings.

Consolidate results into a unified marketing strategy based on AARRR:

- Acquisition.
- Activation.
- Retention.
- Referral.
- Revenue.

Include:

- Executive Summary.
- Current State Assessment.
- Product and Market Positioning.
- Market Attractiveness.
- Marketing Readiness.
- Customer Journey Strategy.
- Channel Strategy.
- Growth Priorities.
- Marketing Experiments.
- 30-day Immediate Action Plan.
- 90-day Marketing Roadmap.
- 12-month Marketing Strategy.
- Required Team and Resources.
- Marketing Budget Framework.
- Marketing Operations Stack.
- KPIs and Success Criteria.
- Risks and Dependencies.
- Outstanding Business Decisions.

Use the current upstream marketing-plan rubric where applicable.

For every recommendation, specify:

- Supporting evidence.
- Expected outcome.
- AARRR stage.
- Priority.
- Estimated effort.
- Dependencies.
- Required resources.
- Suggested owner role.
- Success metric.
- Confidence.
- Validation method.

Separate measured findings from projections.

Prioritize recommendations based on evidence, impact, readiness, and effort.

Where the upstream skill requires interactive review, generate a complete preliminary strategy and clearly mark it as DRAFT — PENDING STAKEHOLDER APPROVAL.

## 10. REQUIRED OUTPUT STRUCTURE

Generate all project-specific deliverables in the following structure:

```text
.agents/
└── product-marketing.md

docs/marketing-intelligence/
├── README.md
├── 00-executive-summary.md
├── 01-marketing-readiness.md
├── 02-marketing-master-plan.md
├── 03-decision-brief.md
│
├── product/
│   ├── product-profile.md
│   ├── as-is-tor.md
│   ├── functional-scope.md
│   ├── modular-feature-catalog.md
│   ├── feature-benefit-matrix.md
│   ├── business-rules.md
│   ├── user-roles.md
│   ├── use-cases.md
│   ├── product-limitations.md
│   └── implementation-gaps.md
│
├── diagrams/
│   ├── system-context.mmd
│   ├── system-architecture.mmd
│   ├── modular-features.mmd
│   ├── data-flow-level-0.mmd
│   ├── data-flow-level-1.mmd
│   ├── entity-relationship.mmd
│   ├── feature-dependencies.mmd
│   ├── customer-journey.mmd
│   ├── business-workflow.mmd
│   ├── customer-lifecycle.mmd
│   └── marketing-funnel.mmd
│
├── market/
│   ├── customer-segmentation.md
│   ├── ideal-customer-profiles.md
│   ├── competitor-analysis.md
│   ├── competitive-positioning.md
│   ├── value-proposition.md
│   ├── swot-analysis.md
│   ├── market-sizing.md
│   └── customer-research-plan.md
│
├── brand-content/
│   ├── brand-voice.md
│   ├── messaging-framework.md
│   ├── marketing-claims.md
│   ├── website-copy-drafts.md
│   ├── content-strategy.md
│   ├── content-calendar.md
│   ├── social-media-strategy.md
│   └── creative-direction.md
│
├── seo/
│   ├── seo-audit.md
│   ├── ai-search-readiness.md
│   ├── keyword-opportunities.md
│   ├── site-architecture.md
│   └── seo-roadmap.md
│
├── growth/
│   ├── acquisition-strategy.md
│   ├── channel-opportunities.md
│   ├── growth-experiments.md
│   ├── lead-magnet-strategy.md
│   └── advertising-strategy.md
│
├── conversion/
│   ├── conversion-audit.md
│   ├── signup-analysis.md
│   ├── onboarding-analysis.md
│   ├── customer-friction.md
│   └── experiment-backlog.md
│
├── retention/
│   ├── retention-strategy.md
│   ├── lifecycle-communications.md
│   ├── churn-prevention.md
│   ├── referral-strategy.md
│   └── community-strategy.md
│
├── commercial/
│   ├── feature-value-matrix.md
│   ├── cost-to-serve.md
│   ├── unit-economics.md
│   ├── subscription-readiness.md
│   └── pricing-and-packaging.md
│
├── sales/
│   ├── sales-readiness.md
│   ├── product-one-pager.md
│   ├── sales-battlecards.md
│   ├── objection-handling.md
│   └── demo-script.md
│
├── launch/
│   ├── go-to-market.md
│   ├── launch-strategy.md
│   ├── public-relations.md
│   └── distribution-strategy.md
│
├── analytics/
│   ├── analytics-audit.md
│   ├── event-taxonomy.md
│   ├── kpi-dictionary.md
│   ├── attribution-readiness.md
│   └── measurement-plan.md
│
├── roadmap/
│   ├── 30-day-action-plan.md
│   ├── 90-day-roadmap.md
│   ├── 12-month-strategy.md
│   └── prioritized-backlog.md
│
├── data/
│   ├── feature-inventory.csv
│   ├── feature-value-matrix.csv
│   ├── competitor-matrix.csv
│   ├── marketing-claims.csv
│   ├── customer-segments.csv
│   ├── channel-opportunities.csv
│   ├── cost-drivers.csv
│   ├── unit-economics.csv
│   ├── kpi-registry.csv
│   └── marketing-backlog.csv
│
└── verification/
    ├── skill-installation-report.md
    ├── skill-coverage-matrix.md
    ├── evidence-registry.csv
    ├── traceability-matrix.md
    ├── assumptions-and-unknowns.md
    ├── stakeholder-review.md
    ├── progress.md
    └── final-verification-report.md
```

This structure represents the target output categories.

Consolidate overlapping outputs where appropriate. For irrelevant or blocked categories, create a brief applicability record instead of empty or misleading reports.

Use Thai for stakeholder-facing documents and English for technical identifiers, file names, code references, and standardized terminology.

Create a navigable README linking every relevant deliverable.

Make CSV files UTF-8 encoded and suitable for spreadsheet import.

## 11. EVIDENCE AND RESEARCH STANDARDS

Classify every material finding as:

- VERIFIED: directly supported by evidence.
- INFERRED: logically derived from available evidence.
- HYPOTHESIS: requires market, customer, or experimental validation.
- RECOMMENDATION: proposed future action.
- UNKNOWN: insufficient evidence.

For technical findings, provide:

- Repository revision.
- Source file path.
- Line numbers or relevant symbols.
- Test evidence.
- Runtime evidence where available.

For external research, provide:

- Source URL.
- Publication or observation date.
- Geographic relevance.
- Methodology where available.
- Confidence level.

Use current public market research where browsing is available.

Never fabricate:

- Product features.
- Customer testimonials.
- Customer demand.
- Market size.
- Search volume.
- Traffic.
- Conversion rates.
- Customer acquisition costs.
- Retention rates.
- Revenue.
- Competitor capabilities.
- Financial forecasts presented as facts.

When evidence is insufficient, state:

"No verified data available."

For any readiness score, provide the scoring rubric, denominator, supporting evidence, and unknown dimensions.

Do not score missing data as zero unless the rubric explicitly justifies it.

## 12. EXECUTION AND TOKEN EFFICIENCY

Use parallel subagents where supported.

Recommended workstreams:

- Agent A: Product reverse engineering.
- Agent B: Market and competitor research.
- Agent C: Positioning, brand and content.
- Agent D: SEO, acquisition and growth.
- Agent E: Conversion and customer lifecycle.
- Agent F: Commercial and sales intelligence.
- Agent G: Analytics, launch and strategy.
- Agent H: Independent verification.

First complete product discovery and the shared product marketing context.

Only then distribute downstream marketing tasks.

Maintain one shared evidence registry and stable feature IDs.

Reuse findings across workstreams.

Avoid repeatedly scanning the same source files.

Write verified findings to disk before context compaction.

Load individual SKILL.md files only when their workstream requires them.

Use incremental updates for unchanged repositories.

If subagents are unavailable, complete the same workflow sequentially.

Do not terminate the complete audit because one non-critical workstream lacks data.

## 13. SAFETY AND CHANGE CONTROL

This is a read-only product assessment and documentation task.

Permitted changes:

- Agent skill installation.
- Custom skill creation.
- Project marketing context documentation.
- Analysis reports and supporting artifacts.

Do not:

- Modify application source code.
- Change production configurations.
- Modify databases.
- Deploy software.
- Implement marketing recommendations.
- Publish marketing content.
- Send emails or messages.
- Contact prospects.
- Launch advertisements.
- Change advertising budgets.
- Purchase tools or subscriptions.
- Activate automations.
- Upload confidential project information to external services.
- Push documents to GitHub without authorization.

Protect all credentials and confidential information.

Preserve existing user changes.

Record any changes outside the permitted documentation directories.

## 14. ACCEPTANCE CRITERIA

The task is complete when:

- The Marketing Skills collection has been installed and verified, or installation blockers are documented.
- The reusable product-marketing-intelligence skill exists.
- Product discovery is complete within the documented audit scope.
- Every discovered module and commercially relevant feature has a stable identifier.
- Existing product behavior is documented with traceable evidence.
- Required diagrams exist and are validated where possible.
- The canonical `.agents/product-marketing.md` exists.
- Every installed Marketing Skill has an applicability and execution status.
- Every applicable marketing dimension has a report or documented blocker.
- Marketing recommendations are traceable to product and market evidence.
- Existing facts are clearly separated from hypotheses and recommendations.
- Strategic recommendations include measurable success criteria.
- The integrated marketing plan exists.
- The 30-day, 90-day, and 12-month roadmaps exist.
- Stakeholder decisions and missing data are documented.
- Independent verification has been performed.
- Application source code remains unchanged.

Do not claim full coverage without reconciling the discovered inventory.

## 15. FINAL COMPLETION REPORT

Return:

1. Overall execution status: PASS / PARTIAL / BLOCKED.
2. Installed skills and locations.
3. Custom skill location.
4. Total discovered marketing skills.
5. Skills executed, partially executed, blocked, and not applicable.
6. Modules and features discovered.
7. Product verification coverage.
8. Marketing analysis coverage.
9. Generated documents and diagrams.
10. Major product strengths.
11. Major product and marketing gaps.
12. Highest-priority growth opportunities.
13. Highest-priority business risks.
14. Immediate recommended actions.
15. Missing customer, financial, and market data.
16. Decisions requiring stakeholder approval.
17. Marketing Master Plan location.
18. Confirmation of application source code integrity.

Execute all phases now.

Do not return only a plan.

Do not generate generic template documents without analyzing the actual platform.

The final result must be a project-specific, evidence-based intelligence package that allows marketing and business teams to understand, evaluate, position, promote, monetize, sell, and grow the platform independently of the engineering team.

##

Use the product-marketing-intelligence skill.

Perform a complete AS-IS product reverse engineering and full marketing intelligence audit of the current platform.

Use every applicable skill from the installed Marketing Skills collection. Generate verified product documentation, modular features, business diagrams, market research, positioning, SEO, content, growth, conversion, retention, pricing, sales, analytics, and go-to-market intelligence.

Update the canonical product marketing context and produce a consolidated marketing master plan with prioritized 30-day, 90-day, and 12-month roadmaps.

Execute all applicable workstreams, verify the outputs, document missing evidence, and preserve application source code.
