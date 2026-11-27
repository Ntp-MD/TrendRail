export type DiscoveryFeature = { id: string; module: string; name: string; status: string; value: string; evidence: string; note: string };
export type ReadinessItem = { label: string; score: number; note: string };
export type Competitor = { name: string; type: string; pricing: string; threat: string; note: string };

export const discoveryMeta = {
  product: "TrendRail",
  title: "Product & Marketing Intelligence",
  status: "DRAFT ? PENDING OWNER REVIEW",
  date: "2026-11-27",
  revision: "530ebebd4d30d278a1e1cafdc12a4cd8ab38411c + working tree",
  packagePath: "docs/marketing-intelligence/",
  readiness: 20,
  readinessMax: 85,
  files: 639,
  dirs: 123,
};

export const readiness: ReadinessItem[] = [
  { label: "Product clarity", score: 4, note: "Repository, routes, data model, limits are unusually well documented." },
  { label: "Positioning", score: 2, note: "Tagline exists, but category is ambiguous and the hero says leads." },
  { label: "ICP & segmentation", score: 1, note: "Thai SMB/agency is implied, not validated or documented before this audit." },
  { label: "Customer research", score: 0, note: "No interviews, surveys, support notes, or verbatims in the repo." },
  { label: "Competitive intelligence", score: 2, note: "Known alternatives, but no dated profiles or win/loss before this package." },
  { label: "Proof & trust", score: 3, note: "Tests, RLS, docs; no customer proof or security certification." },
  { label: "Public web presence", score: 1, note: "Production / is the login screen; no landing or pricing page." },
  { label: "SEO & AI search", score: 0, note: "No indexable marketing content, sitemap, robots, or llms.txt." },
  { label: "Content & brand system", score: 1, note: "A voice exists in the UI; no content engine or case study." },
  { label: "Acquisition channels", score: 0, note: "No active channel evidenced; invite-only." },
  { label: "Conversion & signup", score: 1, note: "No public signup, trial, checkout, or pricing." },
  { label: "Onboarding & activation", score: 2, note: "Get-started and mockup exist; no activation event or measurement." },
  { label: "Retention & lifecycle", score: 0, note: "No email, SMS, lifecycle, churn survey, or referral program." },
  { label: "Pricing & packaging", score: 0, note: "No price, plan, trial, invoice, or entitlement system." },
  { label: "Sales readiness", score: 2, note: "Share links, roles, mockup; no one-pager, battlecards, or CRM before this package." },
  { label: "Analytics & measurement", score: 0, note: "No GA4/PostHog/pixel; only operational request/job logs." },
  { label: "Launch & distribution", score: 1, note: "Three deployments and CI; no launch plan or PR." },
];

export const features: DiscoveryFeature[] = [
  { id: "F-01", module: "M1 Access", name: "Email/password sign-in", status: "WORKING", value: "5", evidence: "app/login/page.tsx; proxy.ts", note: "Core access" },
  { id: "F-02", module: "M1 Access", name: "Google sign-in", status: "PARTIAL", value: "2", evidence: "app/login/page.tsx", note: "Observed disabled" },
  { id: "F-03", module: "M1 Access", name: "Invite-only access", status: "WORKING", value: "5", evidence: "lib/auth/app-access.ts; proxy.ts", note: "Core" },
  { id: "F-04", module: "M1 Access", name: "Password reset", status: "WORKING", value: "3", evidence: "app/login/page.tsx", note: "Self-service" },
  { id: "F-05", module: "M1 Access", name: "Thai/English UI", status: "WORKING", value: "4", evidence: "lib/i18n.ts", note: "Table stakes" },
  { id: "F-06", module: "M1 Access", name: "Light/dark theme", status: "WORKING", value: "2", evidence: "lib/theme.ts", note: "Table stakes" },
  { id: "F-07", module: "M2 Workspace", name: "Workspaces 3+2", status: "WORKING", value: "5", evidence: "lib/workspaces/limits.ts; docs/db.md", note: "Tenant model" },
  { id: "F-08", module: "M2 Workspace", name: "Workspace switcher", status: "WORKING", value: "4", evidence: "components/live/workspace-switcher.tsx", note: "Agency fit" },
  { id: "F-09", module: "M2 Workspace", name: "Roles and permissions", status: "WORKING", value: "5", evidence: "lib/workspaces/permissions.ts", note: "Agency fit" },
  { id: "F-10", module: "M2 Workspace", name: "Workspace invites", status: "WORKING", value: "4", evidence: "lib/workspaces/invites.ts", note: "Team fit" },
  { id: "F-11", module: "M2 Workspace", name: "Client share links", status: "WORKING", value: "5", evidence: "lib/workspaces/shares.ts; app/share/[token]/page.tsx", note: "Agency differentiator" },
  { id: "F-12", module: "M2 Workspace", name: "Workspace lifecycle", status: "WORKING", value: "3", evidence: "lib/workspaces/actions.ts", note: "Admin" },
  { id: "F-13", module: "M3 Sources", name: "Source registry/picker", status: "WORKING", value: "4", evidence: "lib/data/sources.ts", note: "Transparency" },
  { id: "F-14", module: "M3 Sources", name: "Source health/connections", status: "WORKING", value: "4", evidence: "components/live/sources-health-test.tsx", note: "Trust" },
  { id: "F-15", module: "M3 Sources", name: "BYOK/session setup", status: "WORKING", value: "4", evidence: "lib/integrations/settings.ts", note: "Conditional" },
  { id: "F-16", module: "M3 Sources", name: "Availability limits", status: "WORKING", value: "3", evidence: "lib/data/sources.ts", note: "Trust" },
  { id: "F-17", module: "M4 Collection", name: "Search Now", status: "WORKING", value: "5", evidence: "lib/collect/run-fetch.ts; app/live/(shell)/page.tsx", note: "Core" },
  { id: "F-18", module: "M4 Collection", name: "Job queue/progress", status: "WORKING", value: "5", evidence: "lib/data/jobs.ts; components/live/job-indicator.tsx", note: "Core" },
  { id: "F-19", module: "M4 Collection", name: "YouTube search", status: "WORKING", value: "4", evidence: "lib/collect/sources.ts", note: "Core source" },
  { id: "F-20", module: "M4 Collection", name: "Google News RSS", status: "WORKING", value: "4", evidence: "lib/collect/sources.ts", note: "Core source" },
  { id: "F-21", module: "M4 Collection", name: "Web search (Agent Reach)", status: "WORKING", value: "3", evidence: "lib/collect/agent-reach.ts", note: "Conditional" },
  { id: "F-22", module: "M4 Collection", name: "Google Trends TH", status: "WORKING", value: "4", evidence: "lib/collect/sources.ts", note: "Qualified" },
  { id: "F-23", module: "M4 Collection", name: "Wikipedia TH", status: "WORKING", value: "3", evidence: "lib/collect/sources.ts", note: "Qualified" },
  { id: "F-24", module: "M4 Collection", name: "TikTok search", status: "PARTIAL", value: "4", evidence: "lib/data/sources.ts; backend/services/sources.py", note: "Worker/session" },
  { id: "F-25", module: "M4 Collection", name: "Facebook Ads Library", status: "PARTIAL", value: "4", evidence: "lib/data/sources.ts; lib/integrations/source-help.ts", note: "Fragile; ToS risk" },
  { id: "F-26", module: "M4 Collection", name: "TikTok Ads/Creative Center", status: "PARTIAL", value: "4", evidence: "lib/data/sources.ts", note: "Fragile; no official API" },
  { id: "F-27", module: "M4 Collection", name: "GDELT collector", status: "BLOCKED", value: "2", evidence: "lib/data/sources.ts; backend/collectors/registry.py", note: "429" },
  { id: "F-28", module: "M5 Items", name: "Overview dashboard", status: "WORKING", value: "4", evidence: "app/live/(shell)/page.tsx", note: "Orientation" },
  { id: "F-29", module: "M5 Items", name: "Items table", status: "WORKING", value: "5", evidence: "app/live/(shell)/items/page.tsx", note: "Core" },
  { id: "F-30", module: "M5 Items", name: "Item detail/edit", status: "WORKING", value: "4", evidence: "app/live/(shell)/items/[id]/edit/page.tsx", note: "Data quality" },
  { id: "F-31", module: "M5 Items", name: "Archive/trash/restore", status: "WORKING", value: "4", evidence: "lib/data/items-query.ts; app/live/(shell)/trash/page.tsx", note: "Safety" },
  { id: "F-32", module: "M5 Items", name: "New-since/mark read", status: "WORKING", value: "3", evidence: "components/live/items-freshness.tsx", note: "Habit" },
  { id: "F-33", module: "M5 Items", name: "Terms/tracked keywords", status: "WORKING", value: "4", evidence: "app/live/(shell)/terms/page.tsx", note: "Insight" },
  { id: "F-34", module: "M5 Items", name: "Ads view", status: "WORKING", value: "4", evidence: "app/live/(shell)/ads/page.tsx", note: "Display only" },
  { id: "F-35", module: "M5 Items", name: "CSV import/export", status: "WORKING", value: "3", evidence: "app/api/export/*; lib/analysis/document.ts", note: "Escape hatch" },
  { id: "F-36", module: "M6 Analysis", name: "Analysis workbench", status: "WORKING", value: "5", evidence: "components/live/workbench.tsx; docs/db.md", note: "Differentiator" },
  { id: "F-37", module: "M6 Analysis", name: "AI conclusion/SWOT", status: "WORKING", value: "4", evidence: "lib/ai/provider.ts", note: "Conditional; quota" },
  { id: "F-38", module: "M6 Analysis", name: "AI content drafts", status: "WORKING", value: "4", evidence: "app/live/(shell)/ideas/page.tsx", note: "Conditional" },
  { id: "F-39", module: "M6 Analysis", name: "Content plan", status: "WORKING", value: "4", evidence: "app/live/(shell)/plan/page.tsx", note: "Workflow" },
  { id: "F-40", module: "M6 Analysis", name: "Client share summary", status: "WORKING", value: "5", evidence: "app/share/[token]/page.tsx", note: "Differentiator" },
  { id: "F-41", module: "M7 Admin", name: "Settings hub", status: "WORKING", value: "3", evidence: "app/live/(shell)/settings/page.tsx", note: "Admin" },
  { id: "F-42", module: "M7 Admin", name: "Usage/quota/limits", status: "WORKING", value: "3", evidence: "lib/data/usage.ts; lib/ai/quota.ts", note: "Trust" },
  { id: "F-43", module: "M7 Admin", name: "Device agent", status: "DISABLED", value: "2", evidence: "docs/db.md; backend/device_agent/*", note: "Not sellable" },
  { id: "F-44", module: "M7 Admin", name: "Variants/health", status: "WORKING", value: "1", evidence: "docs/deploy.md; proxy.ts", note: "Internal" },
];

export const competitors: Competitor[] = [
  { name: "Brand24", type: "Direct global", pricing: "$199-$599/mo annual; $249-$699 monthly", threat: "High", note: "Public prices Nov 2026" },
  { name: "Awario", type: "Direct global", pricing: "$29-$249/mo annual", threat: "High on price", note: "Budget entry" },
  { name: "Mention", type: "Direct global", pricing: "~$599/mo annual (Company)", threat: "Low-medium", note: "Quote/enterprise" },
  { name: "Brandwatch/Meltwater/Talkwalker", type: "Enterprise", pricing: "Quote only", threat: "Low for ICP", note: "Annual contracts" },
  { name: "YouScan", type: "Direct global", pricing: "~$499/mo annual", threat: "Low", note: "Visual niche" },
  { name: "Sprout Social / Hootsuite", type: "Suite", pricing: "~$199/seat + add-on; ~$99/user", threat: "Medium if already paying", note: "Publishing-first" },
  { name: "Wisesight / Zocial Eye", type: "Thai specialist", pricing: "Quote (not verified)", threat: "High for Thai enterprise/agency", note: "Local trust" },
  { name: "Mandala AI", type: "Thai specialist", pricing: "Quote (not verified)", threat: "Medium-high", note: "Enterprise/consulting shape" },
  { name: "PRPlus+ / Iconic Research", type: "Thai service", pricing: "Quote (not verified)", threat: "Medium", note: "Service-led" },
  { name: "Meta Ad Library", type: "Native", pricing: "Free", threat: "High for ads research", note: "403 anonymous; API limited" },
  { name: "Google Ads Transparency", type: "Native", pricing: "Free", threat: "Medium", note: "No official commercial API" },
  { name: "TikTok Creative Center", type: "Native", pricing: "Free", threat: "Medium", note: "Internal API denied" },
  { name: "Google Trends", type: "Native", pricing: "Free", threat: "Medium", note: "TH RSS works; keyword explore 429" },
  { name: "ChatGPT/Gemini", type: "Horizontal", pricing: "Free/paid", threat: "Medium", note: "No evidence trail/workspace" },
  { name: "Spreadsheet + intern/agency", type: "Workaround", pricing: "Labor cost", threat: "High (default)", note: "The real competitor" },
];

export const bets = [
  { title: "Sell a paid pilot to agencies first", detail: "The workspace, roles, and share links fit multi-client work; a 30-day pilot produces the language, retention, and WTP evidence no feature can replace.", metric: "3 pilots sold, 2 complete a second cycle" },
  { title: "Publish a truthful public surface and demo", detail: "Today / is the login; robots/sitemap/llms are 404. A landing page with the mockup and an access request creates the first measurable funnel.", metric: "20 demo clicks, 5 access requests" },
  { title: "Instrument activation and one retention event", detail: "Without analytics every decision is a guess. Instrument landing ? demo ? request ? invite ? first collection ? first analysis ? first share ? second collection.", metric: "Baseline for 10 pilot users" },
];

export const risks = [
  { title: "Source fragility and legal exposure", detail: "Meta Ad Library 403 anonymous; TikTok Creative Center API 40101 no permission; Google Trends explore 429. Building a promise on these without a provider or worker is unreliable and may breach terms." },
  { title: "No proof of demand", detail: "Invite-only, no pricing, no analytics, no customer evidence. A polished plan cannot replace five interviews and one paid pilot." },
  { title: "Positioning confusion", detail: "Plan means content plan, not subscription; leads is a hero word without a feature; social intelligence invites enterprise comparison." },
];

export const opportunities = [
  { title: "Agency multi-client workflow", detail: "3+2 workspaces, roles, share links. Sell a client-ready evidence pack and content plan." },
  { title: "Public demo as acquisition", detail: "The mockup is ready; a landing page + access form is a small build with a measurable funnel." },
  { title: "Thai content moat", detail: "Thai trend/ad teardowns with sources are scarce; original evidence content earns search and AI citations." },
];

export const aarrr = [
  { stage: "Acquisition", moves: ["Founder-led 50-agency list ? 15 conversations", "Landing + mockup demo + 5-field access form", "4-6 cornerstone pieces in 90 days; communities"] },
  { stage: "Activation", moves: ["Guided first collection: question ? 2 sources ? first item", "Activation = first completed collection within 7 days", "Share-first nudge after the first analysis"] },
  { stage: "Retention", moves: ["Own the monthly cycle: collect ? review ? analyze ? plan ? share", "Manual founder lifecycle for the first 10 pilots", "Second collection within 30-45 days"] },
  { stage: "Referral", moves: ["Share-footer attribution and a demo link", "Ask 3 pilot users for one introduction", "One agency partner pilot"] },
  { stage: "Revenue", moves: ["30-day pilot at ?4,900, credited to month one", "WTP research: ?990 / ?1,990 / ?2,990", "First tier + billing only after 2-3 paid pilots"] },
];

export const timeline = [
  { label: "30 days", moves: ["Approve ICP, offer, claims, public surface", "Publish landing + demo + access form + robots/sitemap/llms", "15 agency conversations, 5 demos, 1-2 pilots", "Instrument the five activation steps"] },
  { label: "90 days", moves: ["3 paid pilots; 2 complete a second cycle", "4-6 cornerstone pieces + 1 template", "1 partner conversation; case note draft", "Decide the first tier and billing scope"] },
  { label: "12 months", moves: ["20-40 paying workspaces at ?990-2,990 blended ARPU", "10-12 cornerstone pieces; 5+ AI citations", "Documented CAC, payback, and retention curve", "Decide ad-source investment based on evidence"] },
];

export const verification = [
  { check: "44 feature IDs", detail: "F-01 to F-44, catalog and CSV match", status: "PASS" },
  { check: "Data files", detail: "10 data CSVs + 50-row evidence registry parse", status: "PASS" },
  { check: "Diagrams", detail: "14 Mermaid files with valid diagram types", status: "PASS" },
  { check: "README links", detail: "107 links (106 unique), 0 broken", status: "PASS" },
  { check: "Markdown tables", detail: "0; project rule honored", status: "PASS" },
  { check: "Source integrity", detail: "No app file newer than the 14:20 audit start", status: "PASS" },
  { check: "Independent review", detail: "10 findings; all fixed and re-checked", status: "PASS" },
  { check: "Commercial readiness", detail: "No customer, billing, analytics, or WTP data", status: "PARTIAL" },
];

export const market = {
  internet: "67.8M (94.7%)",
  social: "56.6M (79.1%)",
  smes: "3.31M (99.5% of enterprises)",
  line: "56M users",
  facebook: "51.5M ad reach",
  tiktok: "56.6M 18+ ad reach",
  youtube: "47.2M ad reach",
  source: "DataReportal Digital 2026: Thailand (Oct 2025); OSMEP via Bank of Thailand (Q4 2025)",
};

export type TreeNode = { name: string; type: "dir" | "file"; size?: number; children?: TreeNode[] };

