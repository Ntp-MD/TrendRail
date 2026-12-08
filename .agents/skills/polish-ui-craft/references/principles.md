# Universal UI & Information Design Principles

Reference for [SKILL.md](../SKILL.md). Apply these 14 intent-based principles whenever shaping information architecture, dashboards, marketing views, tools, or workflows across any product. They protect clarity and hierarchy while leaving visual mood, typography, color voice, and composition wide open to creative expression.

## 1. Purpose: The Glanceable Principle
- **Answer Active Questions:** Include elements that directly serve an immediate user goal or narrative question; trim redundant chrome.
- **Surface Critical State:** Make system status, blockers, or key calls to action unmistakable above the fold without requiring deep scrolling.
- **Guide Exploration:** Pair high-level clarity cleanly with optional paths for root-cause inspection or deep creation.

## 2. Information Flow
- **Progressive Layering:** Move logically from high-level orientation, to patterns or navigation, to granular records, and finally to detailed actions on demand.
- **Protect the Overview:** Never overwhelm entry surfaces with raw secondary metadata that belongs inside a drawer, popover, or detail view.
- **Enable Drill-Down:** Connect summary indicators and metrics directly to the underlying filtered items or source workflows.

## 3. Visual Hierarchy
- **Direct Visual Attention:** Lead the eye intentionally through size, typographic weight, contrast, color accent, and spatial placement.
- **Enforce Single Focus:** Establish one clear hero focal point or primary action per region so elements never shout over each other.
- **Align with Scanning Patterns:** Anchor critical identity, navigation, and controls along consistent natural reading vectors.
- **Preserve Emphasis:** Restrain bold weights, saturated brand fills, and strong elevation so when they appear, emphasis still carries authority.

## 4. Gestalt Principles
- **Group by Proximity:** Communicate belonging primarily through controlled whitespace and gaps before adding borders, rules, or nested cards.
- **Unify by Similarity:** Ensure controls with identical behavior share visual grammar across the entire product, while distinct meanings stay visually distinct.
- **Contain Without Nesting:** Group related controls inside clean parent surfaces without boxing boxes inside boxes unnecessarily.
- **Maintain Grid Continuity:** Align headings, tracks, and edges to a deliberate layout grid (even intentional asymmetric grids rely on disciplined shared anchors).
- **Separate Figure from Ground:** Keep foreground cards, overlays, and text crisp against canvas grounds in both light and dark modes.

## 5. Consistency & Rhythm
- **Constrain Core Tokens:** Limit arbitrary proliferation of spacing steps, radii, and type sizes while keeping expressive brand accents purposeful.
- **Standardize Component Behavior:** Render identical patterns from [Component Craft](./component-craft.md) predictably everywhere users encounter them.
- **Establish Vertical Rhythm:** Keep rhythmic cadence down feeds, forms, and settings so scanning feels calm and effortless.
- **Honor Conventions First:** Adopt familiar ergonomic behaviors unless an unconventional mechanic demonstrably speeds up understanding or adds genuine delight.

## 6. Data-Ink Ratio
- **Maximize Signal:** Give visual weight to real content, controls, and data marks while shedding gratuitous dividers, heavy frames, and fake depth.
- **Eliminate Empty Ornament:** Remove decorative clutter that adds visual noise without clarifying meaning, hierarchy, or mood.
- **Integrate Labels Directly:** Place labels directly beside or on data points whenever clarity allows instead of forcing constant travel to separate legends.
- **Subordinate Scaffolding:** Keep gridlines, axes, subtle surface rules, and muted captions quieter than primary information.

## 7. Preattentive Attributes
- **Surface Anomalies Instantly:** Use contrast in hue, luminance, weight, or badge markers so urgent errors, active filters, or changes register immediately.
- **Reserve Semantic Color:** Keep default chrome restrained so success, warning, and destructive colors retain instant stopping power.
- **Encode Quantities Accurately:** Compare numbers by shared position or aligned length rather than hard-to-judge angles, areas, or faint gradient steps.

## 8. Cognitive Load
- **Chunk Information:** Break complex settings and dense controls into digestible sections, **Accordion** groups, or multi-step workflows.
- **Minimize Immediate Choices:** Show primary controls upfront and house secondary parameters inside a **Popover**, **Drawer**, or **Bottom sheet**.
- **Eliminate Memory Reliance:** Keep active filters (**Chips**), current steps (**Stepper**), active modes (**Segmented control**), and hierarchy (**Breadcrumbs**) visibly reflected.
- **Declare Context Explicitly:** Pair figures and logs with clear timeframes, measurement units, active filters, and data sources.

## 9. Interaction Physics
- **Optimize Target Reach:** Place frequent actions near the active object and size touch controls comfortably (`48px` primary / `>= 8px` gap).
- **Maintain Perceived Speed:** Respond within `400ms` via optimistic updates or immediate **Skeleton screen** and pending states.
- **Confirm Every State Change:** Design deliberate hover, active press, focus, busy, success (**Toast notification** / confirmation pulse), and failure states.
- **Clarify Affordance:** Ensure interactive controls read as interactive while static status **Badges** never impersonate clickable buttons.
- **Design for Forgiveness:** Favor reversible actions, inline Undo, and drafts over irritating interruption dialogs.

## 10. Perceived Performance
- **Match Loading Geometry:** Render layout-matched **Skeleton screen** placeholders rather than generic centered spinners for multi-part waits.
- **Zero Layout Shift:** Reserve explicit height, aspect ratio, or button footprint width before async images, data, or busy labels settle.
- **Accelerate Reversible Actions:** Update low-risk state immediately while syncing cleanly in the background.
- **Use Purposeful Motion:** Animate transitions only to explain spatial origin, continuity, or feedback—never for arbitrary delay.

## 11. Trust & Clarity of Data
- **Communicate Freshness:** Show clear timestamps and data origin wherever staleness could mislead decisions.
- **Replace System Failures with Intent:** Substitute clean **Empty state** guidance and plain recovery actions for raw `null`, `undefined`, or cold stack errors.
- **Standardize Numerical Formats:** Use consistent units, decimal precision, and tabular numerals across comparable columns and KPIs.
- **Preserve Honest Scale:** Start bar baselines at zero and label outlier scales or truncation explicitly.

## 12. Craft in the Details
- **Align Optically:** Center glyphs, arrows, and caps visually with adjacent copy instead of trusting unadjusted bounding rectangles.
- **Enforce Crisp Rendering:** Keep strokes harmonious, hairlines sharp on high-DPI and standard screens, and corner radii concentric across nested shells (`innerRadius = max(0, outerRadius - padding)`).
- **Smooth Corner Continuity (G² Superellipses / Squircles):** Standard CSS `border-radius` joins a straight line directly to a circular arc, creating an abrupt curvature jump (`0` to `1/R`) that the eye and light reflections catch on prominent rounded cards, sheets, dialogs, and icons. Where soft rounding fits the brand direction, progressively enhance larger rounded surfaces (`>= 12px` radius) with CSS `corner-shape: squircle` while keeping `border-radius` as the universal fallback; skip superellipses on deliberate sharp, chamfered, or brutalist designs.
- **Balance Typography:** Wrap headlines cleanly without lonely orphan words, handle multi-script diacritics without clipping, and clamp narrative blurbs smoothly.
- **Complete All States & Extremes:** Verify every component across empty, single, dense, ultra-long-string, extreme-number, offline, and error paths.

## 13. Aesthetic-Usability & Brand Expression
- **Polish Builds Trust:** Visual sloppiness signals software fragility; disciplined craft elevates confidence even before users read copy.
- **Expressive Freedom Within Structure:** Whether the product calls for stark editorial minimalism, tactile glass, crisp utility monochrome, warm consumer friendliness, or vibrant kinetic identity, let disciplined spacing and clear hierarchy amplify that voice.

## 14. Accessibility as Quality
- **Never Rely on Color Alone:** Always pair semantic colors with text labels, icons, position cues, or shape differences.
- **Guarantee Universal Navigation:** Maintain accessible contrast, visible focus rings, screen-reader landmarks/ARIA roles, full keyboard operability, and reduced-motion fallbacks everywhere.
