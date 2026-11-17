# UX/UI direction — ai-design-skills applied to TrendRail

Status: **guidance, not assigned work.** This document sets the design direction for
future frontend changes. It does not open work in
[REMAINING-WORK.md](REMAINING-WORK.md); adopting any item here is a separate decision.
Last updated: 2026-11-17.

Source skills, installed at project level:

- `.agents/skills/landing-page-design/SKILL.md` (symlinked into `.claude/skills/`)
  — page strategy, conversion structure, and a strict visual system (type, spacing,
  radius, motion, states). Adapted from Leon Lin's `taste-skill` (MIT).
- `.agents/skills/figma-designer/SKILL.md` — the same visual system expressed as Figma
  variables, text styles and component states, for when a Figma mock is used.

Both skills are discoverable by coding agents (Claude Code, Cursor, and the generic
`.agents/skills/` path). They are most useful for the **public/marketing surfaces**
(`/`, `/privacy`, `/login`, `/share`, `/join`) and for any new component's polish. The
authenticated `/live` dashboard already has a shipped, verified design language; where
the skill's hard rules would force a rebrand, the product's existing decisions win
(the skills themselves say "when the user's explicit prompt conflicts with a rule, the
user wins" — here the shipped design system is that standing decision).

## 1. How to read this

Two lenses, applied by surface:

| Surface | Primary lens | Skill rules to apply |
|---|---|---|
| Public marketing / auth (`/`, `/privacy`, `/login`, `/share`, `/join`) | `landing-page-design` Part A + B fairly literally | One offer → one action, section order, hero, proof, FAQ, final CTA, the full visual system |
| Authenticated dashboard (`/live/*`) | `landing-page-design` Part B as a *polish* system, adapted | Type scale, spacing tokens, radius discipline, motion curve, full state coverage, content realism, ship requirements |
| Figma mocks of either | `figma-designer` | Variables, text styles, auto layout, component state variants |

Do not import Part A's landing-page section order into `/live`. `/live` is a research
tool, not a conversion page; its "primary action" per page is defined by
[MENU-REDESIGN-PLAN.md](MENU-REDESIGN-PLAN.md), not by a hero CTA.

## 2. Where TrendRail already matches the skill

Keep these; they are the reason the current UI feels coherent:

- **Full state coverage** — hover, active (`transform:scale(.96)`), visible
  `:focus-visible`, loading skeletons (`.skel-*`), empty views with inline SVG icons,
  and specific inline errors/toasts. The skill's B9 is already satisfied.
- **Reduced motion** — a global `prefers-reduced-motion` kill switch plus per-component
  opt-outs. Matches B7.
- **Touch targets and a11y** — 44px mobile sweep, skip-link, `aria-current`, `aria-sort`,
  tabular-nums on metrics, semantic nav. Matches B10.
- **No background gradients** — surfaces are flat in both themes. Matches B4.
- **Content realism** — no lorem, real source names, calm specific system messages.
  Matches B8.

## 3. Adopt from the skill (high value, low risk)

These tighten the existing system without a rebrand.

### 3.1 Motion curve

Replace ad-hoc `ease` / `.18s` / `.45s cubic-bezier(...)` with the skill's base curve
where new motion is added:

- Base: `cubic-bezier(0.22, 1, 0.36, 1)` at `500ms` for layout/position.
- Color/opacity hover shifts: `300ms`, never below `200ms`.
- Animate only `transform` and `opacity`.

Existing transitions may stay; do not churn shipped animations. Apply the curve to any
*new* disclosure, drawer, or reveal (e.g. the mobile `More`/`Research` panels).

### 3.2 Type discipline on new work

The current UI uses many one-off sizes (9, 9.5, 10.5, 11.5, 12.5, 13.5, 14.5, 17, 21,
26, 28, 30px). Do not re-snap the whole dashboard in one pass. Instead:

- For **new** components, resolve sizes to the skill's Tailwind scale
  (12/14/16/18/20/24/30/36/48…), snapping to the step below.
- Prefer the named text-style idea (`heading-*`, `title-*`, `body-*`, `button-*`,
  `caption-*`) as reusable classes over loose size+weight, so a future consolidation is
  a token edit, not a sweep.
- Cap weights at bold/600–700; avoid 800/900 for UI text (LINE Seed Sans TH Heavy is
  loaded but should be reserved for the brand mark, not body UI).

### 3.3 Spacing and radius tokens

`--radius:16px` is the only shape token today and spacing is ad-hoc. Introduce (names
can follow the skill's) a small, closed set and bind new components to it:

- Spacing: `4 / 8 / 12 / 16 / 24 / 32 / 40 / 48 / 64` px.
- Radius: keep card `16px`; add tokens for `btn/input` (currently 9px), `chip`
  (9px), `toast` (12px), `pill` (999px) so they stop being magic numbers.
- Nested radius: `inner = outer − gap` when the gap is under 32px (skill B3).

### 3.4 Color naming cleanup

The audit found a real trap: `--blue` and `--blue-dark` are **green**
(`#22c55e`/`#15803d`), and `--blue-soft`/`--red-soft`/`--green-soft` are referenced with
fallbacks but never defined. Direction:

- Rename the brand greens to honest names (`--brand`, `--brand-dark`, `--action`) and
  alias the old names during a transition, or fix the handful of `var(--blue)` vs
  `var(--green)` chart rules to use one token.
- Define or remove the `*-soft` references so no rule silently depends on a fallback.
- Keep chart source colors (`--src-*`) brand-true; they are an intentional exception to
  the single-accent rule because they encode real platforms.

### 3.5 Landing/marketing pages get the full treatment

Any public page rebuild should follow `landing-page-design` Part A properly: one
primary action, benefit-first copy, proof beside the claim, a risk reversal, a final CTA
mirroring the top, and the mandatory large tagline section with the word-by-word reveal
(B11) using the base curve and `IntersectionObserver`. Respect the no-invented-facts
rule — real metrics only, `{{placeholder}}` when a fact is not confirmed.

## 4. Deliberate divergences (do not "fix" these)

Recorded so a future agent following the skill does not break the product:

- **Font.** The skill bans Inter and mandates Geist/Manrope/Poppins. TrendRail is
  self-hosting **Inter + LINE Seed Sans TH** for Thai coverage, offline reliability and
  no-CDN constraints ([DESIGN.md](../DESIGN.md)). Keep them. The skill's *spirit* here
  is "one disciplined typeface per surface" — honor that, not the specific family.
- **Dark palette.** The skill allows only six near-black backgrounds. TrendRail's dark
  theme uses a blue-tinted `#171a26` / `#212533` family that is shipped and verified for
  contrast. Keep it; it is the product's identity, not a default to override.
- **Hero text gradient.** B5's heading gradient is a landing-page device. It has no
  place in the dashboard's data surfaces. Use it, if anywhere, on a public hero only.
- **Single accent.** The dashboard legitimately uses semantic colors (green/yellow/red
  status, six source colors) beyond one accent. That is data encoding, not decoration.

## 5. Figma path

If a mock is needed before code, `figma-designer` defines the full variable/text-style
structure (Core Colors → Color System with Light/Dark modes, spacing/radius variables,
named text styles, button state variants). Map TrendRail's real tokens onto it:
brand green as `Primary`, the semantic set as `Green`/`Yellow`/`Red`, the source colors
as `Accent` palette entries, and Inter/LINE Seed Sans TH as the file's typefaces. Build
the Foundations frame once and bind samples so token edits propagate.

## 6. Guardrails (unchanged from AGENTS.md)

Any change guided by this doc still follows [AGENTS.md](../../AGENTS.md):

- Keep `/` mock-only; never let mockup call Supabase/worker/network.
- CSS lives in `apps/web/public/assets/css/` (Next) and `legacy/assets/css/` (legacy) as
  separate copies; change only what the task needs; no inline `<style>` in legacy pages.
- No new dependency, font, or toolchain without asking first.
- Verify per §5 of AGENTS.md (`tsc`, biome, unittest, manual smoke, the 390px
  no-overflow check) before claiming done.
- Do not open a second work register; this doc is guidance, not open work.

## 7. Source references

- Skills: `.agents/skills/landing-page-design/SKILL.md`,
  `.agents/skills/figma-designer/SKILL.md`.
- Current tokens: `apps/web/public/assets/css/variables.css`, `base.css`,
  `component.css`, `layout.css`.
- Shell and nav: `apps/web/app/live/(shell)/layout.tsx`,
  `apps/web/components/live/sidebar.tsx`, `mobile-nav.tsx`.
- Product design language: [DESIGN.md](../DESIGN.md) (Starbucks material is mood
  reference only; the live tokens in the CSS are authoritative).
- Navigation/Settings direction: [MENU-REDESIGN-PLAN.md](MENU-REDESIGN-PLAN.md).
