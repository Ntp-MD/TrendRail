# `/mkt-ins` public documentation wiki — design

## Intent

The owner wants a public page at `/mkt-ins` that presents the `docs/marketing-intelligence/` package as a wiki: one category sidebar on the left, a readable article on the right. The package has 106 files across 15 categories, so a flat list is hard to browse. No login should be required.

## Goals

- Public and read-only in every app variant. No Supabase, no backend, no write actions.
- Sidebar groups documents by category, with local search and an active-document highlight.
- Articles render Markdown, CSV and Mermaid source files; relative links between documents work.
- Content comes from the docs on disk, generated ahead of time into a committed data module. No filesystem access at request time and no new dependency.
- The mockup shows the same real content, and the mockup audit covers the new route.

## Non-goals

- No editing, commenting or uploading from the page.
- No Mermaid rendering library; `.mmd` files display as labelled source text.
- No translation of document bodies; they stay in English. Only the browser chrome is translated.
- No auth changes to other routes and no changes to `/project-discovery`.
- No sitemap, `robots.txt` or indexed marketing campaign. The page is publicly reachable but carries `noindex` while the package is DRAFT; flipping that is a one-line change.

## Constraints

- Shared stylesheets mount only in `apps/web/app/layout.tsx`. The new route imports its own scoped stylesheet and adds no `<link>` tags.
- Route CSS lives in `@layer scoped` with `mkt-ins-*` classes. Use existing tokens for colour, spacing and z-index; no `!important`, no numeric z-index, no static layout or spacing inline styles, explicit `type` on every button, and an unbroken heading hierarchy.
- Chrome strings use the existing two-language layer: Thai source strings in `lib/i18n.ts` plus English entries in the `EN` map, rendered with `useT()` or `<T>`.
- Mockup controls change local UI state only. The page stays GET/HEAD safe.

## Approaches

1. **Build-time generated data module — chosen.** A Node script walks the docs directory, converts each file into blocks, and writes a TypeScript module under `apps/web/lib/mkt-ins/`. The route imports that module. This avoids a runtime filesystem dependency on Vercel and adds no package. The cost is a generated file that can drift; a Node test checks that every source file is represented and every internal link resolves. A root `generate:mkt-ins` script regenerates it on demand.
2. **Runtime filesystem read — rejected.** Simpler code, but Vercel may not bundle `docs/` into the serverless function and every request would re-read and re-parse 106 files.
3. **Add a Markdown library — rejected.** A dependency and toolchain change needs owner approval, and a purpose-built renderer covers the actual syntax (headings, lists, emphasis, links, no tables or code fences) with less weight.

## Decisions made here

- **Route shape.** `apps/web/app/mkt-ins/layout.tsx` imports `mkt-ins.css`. `page.tsx` is the index; `[slug]/page.tsx` is the article with `generateStaticParams` so every document has a shareable URL. A client shell component owns search, category collapse and the small-screen sidebar toggle.
- **Data shape.** One generated module exports `documents` and `categories`. Each document has a slug, title, kind, category and ordered blocks. Blocks are headings, paragraphs, lists, quotes, tables (from CSV) and code (from Mermaid source). Inline text is a list of spans carrying link, strong, emphasis or code flags, so rendering never needs `dangerouslySetInnerHTML`.
- **Categories and labels are derived, not hand-maintained.** Root Markdown files become an `Overview` category; each subdirectory becomes a category named from its directory name; `.agents/product-marketing.md` joins a `Shared context` category because the package README links to it as canonical context. This keeps the docs as the only source of truth.
- **Links.** Relative links to files in the package become `/mkt-ins/<slug>`; external links keep their target and open normally. The generator fails loudly on a relative link it cannot resolve rather than silently dropping it.
- **Presentation.** Sticky left sidebar with search and collapsible category groups; main article column with breadcrumb, title, prepared/status line, rendered blocks, previous/next links and a short right-hand table of contents built from heading blocks. Tokens drive light and dark themes; the sidebar becomes a toggleable drawer on narrow screens.
- **Mockup.** The generated data is identical in all variants, so no separate fixture set is needed — the docs themselves are the fixture. Add `/mkt-ins` to `scripts/smoke_mockup.py` with a stable `#page-mkt-ins` selector.
- **Verification.** New Node test for generated-data coverage and link resolution, then `npx tsc --noEmit -p apps/web/tsconfig.json`, `node --test tests/node/*.test.cjs`, `npm run build`, and `npm run audit:mockup` against a fresh mockup server. Python tests are untouched by this change.

## Builder-check resolutions

- **Index page.** `/mkt-ins` renders the package README as the default article, preceded by a short category overview strip that links into each group. This gives a first-time reader the authored starting point and a visible map of the 15 categories. The `#page-mkt-ins` smoke selector attaches to that article wrapper.
- **Search.** Search matches document titles, categories and heading text. Category groups with no match are hidden, and the active document stays highlighted. Generated data therefore carries heading text but not full body text.
- **Metadata line.** The generator parses leading `**Key:** value` lines into a metadata map and renders them as a small labelled line under the title. Articles with no leading metadata show no line. There is no synthetic package-level date or status on every article.

## Left to the builder

Routine details inside these boundaries: exact markup, class names, parser helpers, CSV quoting rules, responsive breakpoints and the English translation strings. Stop and escalate if a document uses syntax the chosen renderer cannot represent, if the docs directory changes shape, or if the generated-data test fails after regeneration.
