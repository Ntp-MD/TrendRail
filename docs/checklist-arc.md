# Project: AI Market Intelligence & Business Growth Platform

## Role

Act as a Principal Product Architect, Market Intelligence Strategist, AI Systems Architect, and Senior Full-Stack Engineer.

Design and implement an AI-powered SaaS platform that helps businesses understand their competitive environment, stay informed about relevant external developments, identify strategic opportunities, and make better business and content decisions.

**This is NOT primarily a web scraping tool.**

Web scraping, keyword search, and data collection are supporting infrastructure.

The core product is an **AI Business Intelligence and Decision-Support System**.

## 1. Core Product Vision

Build a proactive business intelligence platform that continuously understands:

- What the user's business does.
- Who its competitors are.
- What is happening in its industry.
- What customers are discussing.
- Which market trends are emerging.
- Which news events may influence the business.
- Which opportunities or risks deserve attention.
- What actions the business should consider.
- What content the business should create next.

Transform fragmented public information into verified insights and practical recommendations.

The platform should act like an always-available market researcher, competitor analyst, business strategist, and content strategy assistant.

## 2. Fundamental Product Principle

The product must answer five questions:

1. **What happened?** — Discovery and monitoring.
2. **Why does it matter?** — Relevance and impact analysis.
3. **What does it mean for my business?** — Business-specific interpretation.
4. **What should I do?** — Prioritized actionable recommendations.
5. **What content should I create?** — Evidence-backed content directions.

Never confuse collected information with actionable intelligence.

Every strategic recommendation should be traceable to its supporting evidence, assumptions, and reasoning summary.

## 3. Business Onboarding & Context Engine

Before generating meaningful recommendations, establish a business profile.

Collect or infer, with user confirmation:

- Business name and website
- Industry and business category
- Products and services
- Geographic market
- Target customers
- Business model
- Value proposition
- Known competitors
- Preferred marketing channels
- Business objectives
- Content goals
- Main operational constraints

Allow users to confirm or reject automatically suggested competitors.

Build a reusable Business Context Profile that informs every research and recommendation workflow.

Do not invent missing business facts.

## 4. Intelligence Modules

### A. Competitive Intelligence

Discover and monitor relevant competitors.

Track publicly available signals such as:

- Product and service launches
- Pricing changes
- Promotions
- Public marketing campaigns
- Website changes
- Content strategies
- Positioning changes
- Public announcements
- Customer feedback

Produce competitor comparisons, important activity summaries, and potential strategic implications.

Clearly distinguish observed competitor actions from inferred competitor intentions.

### B. Market & Trend Intelligence

Discover emerging trends and changes in:

- Industry developments
- Consumer interests
- Search behavior, where reliable data exists
- Technology
- Products and services
- Regulations
- Regional markets
- Public discussions

Separate short-lived hype from sustained trends when sufficient historical data exists.

Never manufacture growth rates, trend scores, or search-volume estimates.

### C. News & External Signal Intelligence

Collect relevant news from multiple public sources.

Consider both direct and indirect relevance.

For example, a restaurant may be affected by:

- Food industry developments
- Ingredient prices
- Consumer spending
- Tourism
- Local events
- Regulatory changes
- Delivery platform policies
- Social media trends

Support general news discovery as well as industry-specific monitoring.

### D. AI Research Engine

Combine retrieved information into structured research.

Capabilities:

- Multi-source synthesis
- Topic clustering
- Source credibility assessment
- Timeline construction
- Contradiction detection
- Competitor comparisons
- Emerging opportunity identification
- Risk detection
- Evidence-backed summaries

Retain original URLs, publication dates, collection timestamps, and relevant evidence excerpts.

Distinguish verified observations, model interpretations, and unsupported hypotheses.

### E. Business Strategy Advisor

Convert research findings into actionable business recommendations.

Each recommendation should contain:

- Recommended action
- Business objective
- Supporting evidence
- Business relevance
- Expected strategic benefit
- Potential downside
- Required resources
- Implementation steps
- Relative priority
- Confidence level
- Success metrics

Do not present speculative business impact as a guaranteed outcome.

Support user feedback, approval, rejection, and later outcome evaluation.

### F. Content Strategy Intelligence

Transform market research and competitive signals into content recommendations.

Generate:

- Content topics
- Content angles
- Target audiences
- Suggested channels
- Suggested formats
- Key messages
- Supporting research
- Competitor differentiation
- Draft content outlines
- Content calendars

Explain why each idea is relevant to the specific business.

Avoid recommending content solely because a topic is trending.

Prioritize the intersection of audience relevance, business fit, differentiation, and supporting evidence.

### G. Proactive Intelligence & Alerts

Support scheduled monitoring of:

- Competitors
- Market trends
- Relevant news
- Strategic keywords
- Selected topics

Notify users when meaningful changes occur.

Reduce repeated or low-value notifications through relevance filtering, novelty detection, and deduplication.

Provide daily or weekly intelligence briefs when configured.

## 5. Intelligence Architecture

Implement this conceptual workflow:

Business Context
→ Intelligence Planning
→ Keyword & Entity Discovery
→ Search Provider Routing
→ Data Collection
→ Web Crawling / API Retrieval
→ Content Extraction
→ Normalization & Deduplication
→ Intelligence Knowledge Base
→ AI Research & Signal Analysis
→ Evidence & Relevance Evaluation
→ Opportunity / Risk Detection
→ Strategic Recommendation
→ Content Direction
→ Dashboard / Reports / Alerts
→ User Feedback & Outcome Tracking

Separate data acquisition from intelligence generation.

Data collection should be asynchronous and independently scalable.

Use a modular architecture instead of tightly coupling the platform to individual scraping providers.

## 6. Data Acquisition & Provider Adapters

Support interchangeable providers.

### Search

Candidate providers:

- DDGS
- SearXNG
- Serper
- Other compliant search APIs

### Content Extraction

Candidate providers:

- Crawl4AI
- Firecrawl
- Crawlee / Playwright

### Additional Intelligence Sources

Design extension points for:

- Public news feeds
- News APIs and datasets
- Public social media data where accessible and permitted
- Public discussion forums
- Public competitor websites
- Market and industry datasets
- Business directories
- Government and regulatory publications

Do not assume public accessibility implies unrestricted scraping rights.

Implement robots.txt awareness, source restrictions, request throttling, and applicable data protection requirements.

Do not implement authentication bypass, CAPTCHA bypass, or anti-bot evasion.

Provider availability must never be assumed without testing.

## 7. Intelligence Knowledge Base

Design persistent storage for:

- Users and organizations
- Business profiles
- Competitor profiles
- Topics and tracked entities
- Keywords
- Search jobs
- Discovered sources
- Extracted documents
- Evidence records
- Market signals
- Historical changes
- Research reports
- Recommendations
- Content ideas
- Monitoring subscriptions
- User feedback
- Observed outcomes

Preserve provenance throughout the pipeline.

A recommendation must be traceable back to its research findings and original sources.

Use normalized relational storage and appropriate search indexing.

Add semantic retrieval only when it materially improves the product.

## 8. Relevance & Recommendation Engine

Build a business-aware relevance evaluation layer.

Consider:

- Industry relevance
- Product relevance
- Target audience overlap
- Geographic relevance
- Competitor relevance
- Recency
- Source reliability
- Evidence strength
- Novelty
- Business objectives

Rank findings using an explainable, configurable framework.

Treat numerical relevance or opportunity scores as model-derived assessments unless validated against measured outcomes.

Do not invent statistical confidence or market popularity.

The recommendation system must distinguish:

- Observed facts
- Supported interpretations
- Strategic hypotheses
- Suggested experiments

## 9. Core User Experience

Design the dashboard around business decisions, not scraping operations.

### Overview Dashboard

Show:

- Important developments
- Competitor activity
- Emerging market signals
- Relevant news
- Business opportunities
- Risks
- Recommended next actions
- Recommended content ideas

### Competitor Intelligence

Show tracked competitors, recent changes, comparisons, and evidence.

### Market Research

Allow users to research any business-related topic using keywords or natural language.

### News & Trends

Provide a personalized intelligence feed.

### Strategy Center

Display prioritized recommendations with evidence, assumptions, and actionable steps.

### Content Intelligence

Provide research-backed content ideas and content planning tools.

### Research Library

Allow users to retrieve past research, sources, documents, and reports.

### Monitoring & Alerts

Manage tracked topics, competitors, schedules, and notification preferences.

### Data Operations

Provide an administrator-facing view of scraping jobs, provider health, queue status, and collection errors.

Do not make low-level infrastructure controls the primary customer experience.

## 10. AI Research Integrity

This platform must earn user trust through evidence.

Requirements:

- Cite original sources.
- Record source dates.
- Record data collection timestamps.
- Identify stale information.
- Flag contradictory evidence.
- Avoid fabricated metrics.
- Distinguish facts from assumptions.
- Explicitly say when evidence is insufficient.
- Prevent prompt injection from retrieved documents.
- Avoid presenting model-generated hypotheses as verified market trends.
- Allow users to inspect why a recommendation was produced.

Use structured outputs with schema validation.

## 11. Technology & Deployment

Prefer a modular monolith with independent background workers.

Candidate stack:

- Next.js + TypeScript
- PostgreSQL
- Redis / BullMQ or an equivalent durable job queue
- Search provider adapters
- Scraping provider adapters
- AI research orchestration
- S3-compatible document storage
- Vercel for frontend hosting
- Railway or equivalent compute for background jobs

Use managed services when they reduce operational complexity.

Separate always-available services from on-demand workers.

Support scheduled monitoring without requiring every scraper to run continuously.

Implement cost tracking by organization, job, provider, and AI model where feasible.

## 12. MVP Priorities

Build the smallest complete business-intelligence workflow.

### Phase 1: Working MVP

- Business onboarding
- Manual competitor registration
- Keyword and topic tracking
- One working search provider
- One working extraction provider
- Persistent background jobs
- Source storage and deduplication
- Basic business-aware relevance analysis
- Evidence-backed research summaries
- Competitor activity feed
- Strategic action recommendations
- Content topic recommendations
- Business intelligence dashboard

### Phase 2: Proactive Intelligence

- Scheduled monitoring
- News feed personalization
- Competitor change detection
- Alerts
- Historical comparisons
- Research reports
- Weekly intelligence briefs
- Enhanced filtering

### Phase 3: Strategic Intelligence

- Advanced trend detection
- Cross-source intelligence synthesis
- Strategic opportunity ranking
- Content calendar planning
- User outcome tracking
- Recommendation quality evaluation
- Advanced organization features
- API access and SaaS billing

Do not build all phases simultaneously.

Deliver a functional end-to-end MVP before expanding.

## 13. Acceptance Scenario

Example business:

A Japanese restaurant operating in Bangkok.

The user creates a business profile, adds three competitors, and selects relevant topics.

The platform should:

1. Store the business context.
2. Execute real searches.
3. Collect accessible and permitted source content.
4. Identify competitor-related information.
5. Identify relevant market or news signals.
6. Deduplicate and store evidence.
7. Generate an evidence-backed intelligence brief.
8. Recommend at least one plausible business action when supported by evidence.
9. Recommend relevant content directions.
10. Show source references and confidence limitations.
11. Save the research for later retrieval.

If the collected evidence is insufficient, the system must explain the limitation rather than invent actionable market findings.

Use mocked data only for explicit automated tests or clearly identified demonstration scenarios.

## 14. Engineering Execution

First inspect the existing repository.

Then:

1. Define the minimum architecture.
2. Design the data model.
3. Define the provider interfaces.
4. Implement the business onboarding flow.
5. Implement the search-to-extraction pipeline.
6. Persist data and evidence.
7. Implement a basic research and recommendation engine.
8. Build the decision-focused dashboard.
9. Add automated tests.
10. Run integration verification.
11. Document deployment requirements and limitations.

Avoid extensive speculative planning.

Make reasonable engineering decisions independently.

Prioritize working functionality, source traceability, operational efficiency, extensibility, and maintainable code.

## 15. Final Deliverables

Provide:

- Product architecture diagram
- Intelligence pipeline diagram
- Database schema
- Functional MVP
- Working source adapters
- Background job processing
- Business dashboard
- Research and recommendation workflow
- Evidence citation mechanism
- Automated test results
- Deployment instructions
- Known limitations
- Next-phase roadmap

**Final goal: Build a platform that turns external market information into useful business decisions, not merely a tool that collects webpages.**
