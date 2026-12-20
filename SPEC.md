# SPEC — Spheres Wiki

> Single source of truth for **what** this project must do: goal, constraints, interface contracts, invariants, open tasks, and bug log.
> For **how to work in the repo** (structure, commands, content model, conventions) see [`AGENTS.md`](./AGENTS.md).

## §G Goal

Fast static wiki for the Spheres tabletop RPG (Power/Might/Guile/Champions) by Drop Dead Studios — a replacement for the legacy Wikidot site. Content-first: adding a new book/sphere/talent requires only markdown + yaml files, no code changes. Mobile-first UX, ranked client-side search. Deployed to GitHub Pages at `https://spheres.wiki/` (root base path `/`).

---

## §C Constraints

- C1. Static site only — Astro SSG, no server runtime
- C2. GitHub Pages deploy — custom domain `https://spheres.wiki/` at root base path `/`, all internal URLs via `url()` helper
- C3. Content auto-discovered — new book folder (`_book.yaml` + `.md`) requires zero code registration
- C4. Search client-side only — Pagefind index built at deploy time
- C5. OGL compliance — all content under Open Game License; legal page must exist and cover every live commercial book via Section 15 in `legal.md` or `_book.yaml` `oglNotice`
- C6. New sphere in existing system must appear site-wide with only content files added (no component edits) — except icon artwork: add a raster file under `src/assets/spheres-icons/` or one vector `<symbol>` in `SVGSprite.astro`
- C7. New game system requires coordinated changes across config, CSS, nav, pages — this is acceptable but must be documented in §I
- C8. Toolchain pinned — Astro 7.x SSG + TypeScript, Bun ≥ 1.1.0; compiler and content-loader settings live in `astro.config.mjs` and `content.config.ts`
- C9. Entry metadata path-encoded — `src/content/<book>/<system>/<type>/*.md`; `type`+`sphere` inferred from path by `inferFromPath` (I.content); `system` derived from directory, not frontmatter
- C10. All entry `id`s are lowercase kebab-case (`^[a-z0-9-]+$`), enforced by `entrySchema`
- C11. `system:` field ⊥ in entry frontmatter — always derived from `{book}/{system}` directory prefix; ∃ only in `_system.yaml` at `{book}/{system}/`
- C12. Large assets (images/book covers) managed via Git LFS — local development requires `git-lfs` to prevent build failures due to missing image metadata

---

## §I Interfaces / External Surfaces

### I.content — book folder contract
```
src/content/<book-slug>/
  _book.yaml              # title, publisher, publishedDate, price?, buyUrl?, coverImage?
  <system>/               # power | might | guile | champions (1 dir per authored system)
    _system.yaml          # id, name — only for books that define a system (core books)
    spheres/<sphere>.md   # sphere-type entry (id = sphere slug)
    spheres/<sphere>/talents/<talent>.md  # talent entry
    feats/*.md            # feat entries
    magic-items/<category>/<item>.md  # magic item entry (category from the subdir)
    classes/<class>.md    # class entry
    class-features/<feature>.md  # class feature entry
    class-traits/<class>/<trait>.md  # class trait entry (per-class subdir)
    archetypes/<archetype>.md       # archetype entry
    archetype-features/<class>/<feature>.md  # archetype feature entry (per-class subdir, also holds ACFs)
    articles/*.md         # article entries
    tags/*.md             # tag entries
```
Entry types: `sphere | talent | feat | class | class-feature | class-trait | article | archetype | archetype-feature | tag | magic-item`

**Magic item convention:** `category` comes from the folder; `src/lib/magicItemCategories.ts` is the category registry. Optional statblock fields (`slot`, `price`, `priceValue`, `casterLevel`, `aura`, `weight`, `scaling`) drive the catalog; the body statblock stays canonical on the detail page. `priceValue` is the numeric sort key; omit it for a price that is not a number. `sourceArticle` names the rules article that lists the item, and defaults to the category's article. The category is not a tag.

Collection discovery rule: a book folder is an Astro collection iff it contains both `_book.yaml` and at least one `.md` entry. `_book.yaml`-only folders are valid metadata/store placeholders but are not collections and must not be passed to `getCollection()`.

**PF1e base class convention:** PF1e base classes (Fighter, Rogue, etc.) stored as `ClassEntry` with `system: "pf1e"`. Their archetypes use `system: "power"|"might"|"guile"|"champions"` to indicate which sphere system they grant. Archetype named `"Spheres {ClassName}"` (e.g. `"Spheres Fighter"`) is the canonical base conversion and always sorts first in its class group. PF1e classes never appear on system index pages (filtered by system ∈ power/might/guile/champions only).

### I.resolveEntries — data API
`resolveEntries()` → `ResolvedMaps`: sphereMap, talentMap, featMap, classMap, classFeatureMap, classTraitMap, articleMap, archetypeMap, archetypeFeatureMap, tagMap, bookMetaMap, entrySourceBook, entryPatchSourceBooks.

`bookMetaMap` includes every `_book.yaml`, including metadata-only folders. Raw Astro content entries are fetched only for real collections (`_book.yaml` + `.md`) and cached behind `getCollEntriesMap()` for `getStaticPaths()` consumers.

Resolved entry maps and raw-entry caches use `system:id` keys within each entry type. `entrySourceBook` preserves the original source; `entryPatchSourceBooks` records errata provenance separately.

### I.book-metadata — `_book.yaml` verification contract
`_book.yaml` is canonical site metadata for a source book: title, publisher, publishedDate, price, buyUrl, local cover reference, and optional `oglNotice` (verbatim OGL Section 15 copyright notice rendered automatically on `/legal/` when not already listed in `legal.md`, enforced by `tests/lib/book-yaml.test.ts` and `src/lib/ogl.ts`). These fields affect store display, source attribution, legal compliance, collection discovery, and errata patch ordering, so real-looking values must be verified before commit.

Accepted verification sources:
- Primary or storefront product pages: DriveThruRPG, OpenGamingStore, Paizo, publisher product pages.
- Publisher/legal listings: Drop Dead Studios/Spheres legal pages and source/citation listings.
- Library/reference indexes used by this project, especially Library of Metzofitz, when they expose concrete title, publisher, or release-date data.

Verification rules:
- Do not invent plausible metadata. If a field is unknown, use §P placeholder conventions or omit optional fields; never write a value that looks real because it is "probably right."
- Normalize verified dates to `YYYY-MM-DD`; preserve exact publisher/title spelling and punctuation from the best available source.
- Treat prices and storefront URLs as current-source facts: verify them at the time of edit, and prefer a live product page over copied historic notes.
- When adding or correcting multiple books, record the evidence trail in the relevant context kit or docs note so future agents can audit why the metadata is trusted.
- If sources disagree, prefer the publisher/product page for storefront fields and the source/legal listing for citation identity; document the conflict rather than silently choosing.

### I.config — system registry (target state)
`src/config/site.ts` exports single `SYSTEMS` record keyed by system id:
```ts
{ label, color, darkColor, route, cssKey, subtitle, classLabel, description, introLinkText }
```
Plus `ANNOUNCEMENT: string | null`, `SITE_TITLE`, `HEADER_NAV`.

### I.svg — icon contract
`SphereIcon.astro` renders sphere `icon: {name}` via auto-discovered optimized raster assets (`180px` for 90px badges and `64px` compact `size="sm"` variants for 22–32px ref-card, dual-sphere, and quick-search icons) or vector symbols in `SVGSprite.astro`. Raster images reserve intrinsic dimensions. Below-the-fold artwork uses native `loading="lazy"` + `decoding="async"`, while page-heading and above-the-fold sphere index grids (`h1`, `.sphere-badge-grid`, `.sphere-cols`) load eagerly with `decoding="sync"`. `SVGSprite.astro` contains vectors; `si-fallback` symbol ! exist; unknown names use fallback.

### I.categorize — section builder
`src/lib/categorize.ts`: groups a sphere's talents/feats into display sections from the sphere's `categoryDefinitions`/`sectionDefinitions`. Unmatched entries fall into an "Other" catch-all. Each type-scoped entry is claimed by the first matching category (see V24).

### I.pagefind — search index + ranking
Pagefind index built at deploy (`pagefind --site dist`). Indexing scope/weight is marked in `WikiPage.astro`. Result ranking weights primary entries (spheres, classes) above talents/feats (see V18).

### I.build — strict local/build gate
`bun run build` is the canonical acceptance gate:
```
test → lint → validate.mjs → check-assets.mjs → check-cross-sphere.mjs → check-identity-collisions.mjs → check-idioms.mjs → check-base-abilities.mjs → fallow-audit → astro check → astro build → pagefind --site dist → check-content-routes.mjs → check-links.mjs → check-toc.mjs → check-performance.mjs
```
The gate must exit 0 and emit no actionable diagnostics: no test failures, lint errors, Astro check errors/warnings/hints, Fallow dead-code/complexity/duplication findings, unresolved remark entry links, missing content routes, broken internal links/anchors, Vite warnings, Pagefind failures, idiom-guard violations (V72), TOC audit failures, or performance-budget violations. `vite.build.chunkSizeWarningLimit` is 200KB by design.

Pages release gate (`deploy.yml`, push/PR/manual): `changes` classifies PR paths → parallel `checks` (`test:code` + `check:static`), `content` (`test:content` + `check:content`, PR-gated), and `build` (`build:site` → provision Chrome matching locked Puppeteer → Preview → browser smoke → Lighthouse → upload checked `dist`, PR-gated) → `deploy`. Failed/cancelled/skipped/missing required gate ⊥ publish. PRs run required gates (skipping `content`/`build` only for safe non-matching paths), ⊥ publish. `CHROME_PATH` shared by browser smoke + Lighthouse; startup diagnostics retained even before first assertion.

### I.layout — page shell
`WikiPage.astro`: header + sidebar + tab nav + content slot; sets Pagefind indexing scope/weight per page. `Base.astro`: html shell, meta/OG tags, footer, self-hosted fonts + `global.css` load.

### I.class-family — class pages, features, traits
Class pages (`[class].astro`) render:
- **Class info block**: Alignment, Hit Die, Starting Wealth, Class Skills, Skill Ranks — each wrapped in `<span id="class-val-{key}">` for archetype override hot-swapping.
- **Progression table**: Dynamically generated level 1–20 grid. Columns: Level, BAB, Fort, Ref, Will, Special, Caster Level (computed from `casterTier`), Magic Talents (computed; level 1 shows `(+2)` bonus with tooltip), Spell Pool (`{level} + CAM` with tooltip). Extra class-specific columns from `classTable` JSON. CAM has a muted dotted-underline tooltip: "Casting Ability Modifier".
- **Class features**: `<h2>` heading with name, level badge, `|` separator, source-book label (`.talent-source`). Content rendered from markdown.
- **Class traits**: Rendered per-feature inside or outside a trait catalog toggle through `EntryCard.astro`. The card owns the `.talent-header` / `.talent-header-top` / `.talent-header-bottom` pattern: name + source on top row, tags (`TagBadge`) on bottom row. `class-trait` tag auto-injected by `buildOrderedTagIds()`.
- **Trait catalog**: For `isTraitContainer` features (e.g. Bestial Trait), a collapsible grid with toggle button. Open state adds a subtle background. Traits have a 3px `var(--clr-active)` left border. Prerequisites render as `**Prerequisites:**` line below the heading.
- **Trait detail pages** (`[trait].astro`): Full-page view for individual traits with breadcrumb, tag badges, source-book sidebar callout.

**Source attribution:** `*Source: Book*` lines in markdown bodies are stripped before rendering (`stripBodySource()`). Source is shown via metadata: `.talent-source` label on headings + `SourceBookCallout` in sidebar.

### I.archetype — standalone pages, inline selector + ACFs
Every archetype has a standalone detail page at `/{system}/classes/{class}/{archetype}/` and is also selectable inline on its class page via TomSelect multi-select:
- **Selector**: Dropdown lists all archetypes for the class. Options show name + description excerpt. Selected archetypes are persisted in URL query params (`?archetypes=...`).
- **Compatibility**: `isCompatible()` checks replaces/alters/mutuallyExclusive fields. Incompatible selections are greyed out in the dropdown. Hard conflicts show a warning banner.
- **Hot-swap**: `updateArchetypes()` replaces feature cards, appends alteration blocks, inserts new features in level order, updates the progression table Special column (feature name → archetype feature name), and updates the ToC links — all client-side. Base state is stashed in `dataset.originalHtml` for clean restore.
- **Templates**: Each archetype feature generates an HTML5 `<template>` with compiled markdown body, `data-replaces`, `data-alters`, `data-level`, `data-class-overrides`. These are parsed into JS and applied on selection.
- **Class info overrides**: `classOverrides: Record<string, string>` on archetype features hot-swaps class header fields (Alignment, Hit Die, etc.) via the `class-val-*` span IDs.

**Alternate Class Features (ACFs):** Standalone class-feature swaps treated as individual virtual archetypes:
- ACFs are `type: archetype-feature` with `isAlternateClassFeature: true` and `archetypeId: {class}-alternate-class-features`.
- The class template auto-injects one virtual `ArchetypeEntry` per ACF — name prefixed "Alternate Class Feature:", description derived from `replaces` via feature name lookup. No content file needed for the parent.
- ACFs use `replaces` to specify the swapped feature. They plug into the same compatibility, hot-swap, and table/ToC update logic as regular archetypes.

### I.pages — route map (current)
```
/                                  home
/{system}/                          dynamic system index (power|might|guile|champions)
/{system}/[sphere]/                 sphere detail
/{system}/[sphere]/[talent]/        talent detail
/{system}/feats/[category]/[feat]/ feat detail
/magic-items/                       magic item catalog (filter, name and price sort)
/{system}/magic-items/[category]/[item]/ magic item detail
/{system}/classes/[class]/          class detail + inline archetype selector
/{system}/classes/[class]/traits/[trait]/ trait detail
/{system}/classes/[class]/[archetype]/ archetype detail
/{system}/articles/[article]/       every system-scoped article
/articles/[article]/                every systemless article
/search/                            full search + filters
/tags/                              tag index
/tags/[tag]/                        tag detail
/store/                             book store
/about/                             about
/legal/                             OGL legal
/privacy/                           privacy
/contact/                           contact
/community-resources/               community links
/archetypes/                        archetype index
/prestige-classes/                  prestige class index
/preferences/                       content preference controls
/power/casting-traditions/          rules, entries, and builder
/power/how-to-build-spherecaster/   authored guide alias
/power/using-spheres-of-power/      authored article alias
/recent-changes/                    curated changelog
/rss.xml                            RSS 2.0 feed for recent changes
```
`class-feature`, `archetype-feature`, `drawback`, `boon`, and `tradition` entries are rendered through their owning class/casting-traditions surfaces rather than receiving standalone detail routes. All other public entry types have a route checked by `check-content-routes.mjs`; authored aliases may coexist with the generic article route.

---

## §P Placeholder Conventions

- Placeholder dates **must** use `1970-01-01` (Unix epoch / UTC 0) — never a "plausible" date like 2020-01-01. An obviously wrong date is immediately visible as a stub; a plausible one is silently wrong.
- Placeholder strings should be conspicuously fake (e.g. `"PLACEHOLDER"`, `"TBD"`). Do not guess real values.
- `publishedDate` in `_book.yaml` drives errata ordering (V21). A placeholder must never sort before a real date; `1970-01-01` safely predates all real content.
- Optional storefront fields (`price`, `buyUrl`) should be omitted if unverified unless a conspicuous placeholder is intentionally needed for a migration queue. Never use fake product IDs, fake URLs, or plausible prices.

---

## §V Invariants

**Site / routing / config (V1–V14)**

- V1. Every internal `<a href>` must resolve to an existing route at build time — no 404s in nav, sidebar, or home resource links
- V2. Adding a book folder (`_book.yaml` + at least one `.md`) must require zero changes outside `src/content/` — content pipeline fully auto-discovers
- V3. Adding a sphere to an existing system (power/might/guile/champions) must automatically: appear on system index, generate detail page, appear in home RefCard sphere list, appear in search — with no component or page edits (icon SVG excepted per C6)
- V4. System accent color must be settable in exactly one place (`SYSTEMS` record in `site.ts`) and cascade to all UI — tab, page title, entry cards, section headers, source callout
- V5. `SYSTEMS` record in `site.ts` is single source of truth for system metadata — no parallel label/color/route lists elsewhere
- V6. All pages must pass `title` and `description` props to `Base.astro` — no page may use the generic default description
- V7. Search manifest must include all entry types for all systems defined in `SYSTEMS` — no system silently excluded
- V8. `si-fallback` symbol must exist in SVGSprite.astro — sphere icon lookup falls back to it rather than rendering broken SVG
- V9. Sidebar must contain zero dead links — any link not backed by a real route must be removed until that route exists
- V10. `global.css` must not contain repeated per-system accent rule blocks — system theming achieved via `--clr-ns` custom property set by `data-system` attribute
- V11. Zero external CDN requests on page load — no analytics, no remote fonts, no third-party scripts; all assets served from site domain
- V12. No on-site analytics or tracking of any kind — no scripts that phone home, no fingerprinting, no pixel tracking
- V13. `/privacy/` page must exist, linked from site footer — must disclose: localStorage keys + purpose, GitHub Pages IP collection, Google Search Console aggregate search reporting, third-party link disclaimer, contact email
- V14. Every `localStorage` write must have documented purpose and user-accessible deletion path — undocumented or infinite-retention keys are prohibited

**Content / schema / errata (V15–V25)**

- V15. All `.md` must match `entrySchema` in `src/content.config.ts`
- V16. `id` in frontmatter must match filename (without extension)
- V17. `sourceBook` must match the parent folder slug
- V18. Search results must prioritize spheres and classes over talents/feats
- V19. Every sphere icon referenced by an entry must have a raster asset in `src/assets/spheres-icons/` or a vector symbol in `SVGSprite.astro` (the `si-fallback` of V8 is a safety net, not a substitute)
- V20. Duplicate tag IDs are prohibited across all books
- V21. Errata patches (`modifies` field) applied in chronological order of books' `publishedDate` ascending
- V22. Errata patches do not change original `sourceBook` attribution
- V23. Errata patches do not leak `modifies` field onto resolved entry
- V24. Each type-scoped entry claimed by first matching category definition. Category/exclusion tags compare normalized lowercase ids. Entries sorted by `id` ascending
- V25. Interactive component initializations and event listeners must run on `astro:page-load` to support Astro View Transitions
- V26. `system:` frontmatter field ⊥ in entry `.md` files — must be derived from path `{book}/{system}` directory prefix
- V27. Core system book ! have `_system.yaml` at `{book}/{system}/` defining system metadata (id, name). Companion books (apocrypha, handbooks) ! NOT have `_system.yaml` — they contribute to the same system without redefining it.
- V28. `content.config.ts` auto-discovers `_system.yaml` to register systems in collection map
- V29. `inferFromPath` handles `{system}/spheres/{sphere}` 3-seg paths → `{type:sphere, id:sphere}`
- V30. Might export writes to `{content_root}/{source_book}/might/spheres/{sphere_id}/...` — system `might` in path, not frontmatter
- V31. Base abilities rendered via `[TalentName]` markers in sphere body — marker ID must match `tier:"base"` talent entry slug (lowercase kebab). `splitBodyOnMarkers()` extracts segments; page template matches against talentMap.
- V32. `sectionDefinitions` category with `tiers:["base"]` always empty — page template filters base talents before `buildSections()`. Base abilities render exclusively via V31 markers.
- V33. Prerequisites text auto-linked at build time: `**Prerequisites:**` block parsed; `<Name> Sphere|sphere` → sphere page link; parenthetical talent refs `(TalentName)` → talent page link iff talent exists in talentMap; non-talent parens (e.g. `(Any)`, `(formulae)`, `(toxin)`) left unlinked. Comma/"or"-separated multi-refs handled. Bare talent names (no sphere prefix) linked when found in talentMap. Case-insensitive matching of display names.
- V34. ∀ changes → `bun run build` must pass cleanly. No change is complete unless the full I.build gate exits 0 with zero actionable diagnostics (data/schema errors, Astro check errors/warnings/hints, Fallow findings, unresolved entry links, Vite warnings, Pagefind failures, or TOC audit failures).
- V35. `coverImage` in `_book.yaml` must point to an existing local file in `src/assets/covers/` and cannot be a hotlink (URL).
- V36. All Might sphere conversions must pass `bun run build` — V34 applies to each sphere individually before marking COMPLETE.
- V37. Duplicate talent IDs (`type:sourceBook:id`) across different spheres must be manually disambiguated (e.g. `smash` → `smash-brute`). Original file path and display name stay unchanged.
- V38. Tags that exist in `ultimate-spheres-of-power` must NOT be redefined in Might — use the existing Power definition. Only create new Might tag files when no Power equivalent exists.

**Class family (V39–V44)**

- V39. `casterTier` on `ClassEntry` must be one of `"high" | "mid" | "low" | "none"` — drives computed Caster Level, Magic Talents, and Spell Pool columns in the progression table.
- V40. `class-trait` tag must be auto-injected by `buildOrderedTagIds()` for all `ClassTraitEntry` entries — no hardcoded label spans.
- V41. Class trait rendering must follow the talent design pattern: `.talent-header` > `.talent-header-top` (name + source) + `.talent-header-bottom` (TagBadge components).
- V42. `*Source: Book*` lines must be stripped from markdown bodies before rendering (`stripBodySource()`) — source attribution is shown via metadata labels and sidebar callouts, never inline in body text.
- V43. Prerequisites must render as `**Prerequisites:** {req}` on a separate line below the trait heading — never inline `(requires ...)` next to the name.
- V44. Class progression table headers must use `white-space: normal` + `overflow-wrap: break-word` for responsive wrapping. Table wrapper must have a slim custom scrollbar.

**Archetype system (V45–V47)**

- V45. Archetype features use `replaces` (string array of base feature IDs) and `alters` (string array) to specify what they modify. `mutuallyExclusive: true` (default) blocks stacking with features of *other archetypes* that replace/alter the same base. The features of one archetype (each ACF counts as its own) never conflict, and every one of them ! show: each replacement has its own card, each alteration has its own labelled block below the base rules.
- V46. Alternate Class Features are `archetype-feature` entries with `isAlternateClassFeature: true`. They belong to a virtual archetype created at build time — no content file for the parent.
- V47. The archetype selector must persist selections in URL query params (`?archetypes=id1,id2`) and restore them on page load.

**Code architecture (V48–V53)**

- V48. Each route pattern must have exactly one source file — per-system pages use `[system]` dynamic routing, not separate `might/`, `power/`, `guile/` copies. No logical route may exist in triplicate.
- V49. Any rendering pattern shared across two or more pages must be extracted into a shared Astro component — inline duplication is prohibited once the pattern is identified.
- V50. CSS classes applied exclusively by client-side JavaScript must use `:global()` in Astro component styles — JS-injected DOM has no `data-astro-cid-*` attribute; component-scoped rules silently do not apply to it.
- V51. Class trait tag rendering must use the `TagBadge` component — no inline reimplementation of tag display logic on any page.
- V52. Archetype hot-swap must mutate existing DOM elements in-place rather than replacing container `innerHTML` on elements with Astro-scoped CSS class names — preserves `data-astro-cid-*` required for scoped styles to apply.
- V53. The `SYSTEMS` record in `src/config/site.ts` is the sole source of system metadata (id, label, color, route, cssKey, etc.) consumed by all routes and components — no parallel system label/color/route lists elsewhere in source.

**Content parity (V55–V59)**

- V55. Content parity — ∀ sphere page, old wiki talents+feats ⊆ new wiki talents+feats. Audit reports at `docs/audit-report-{power,might,guile}.md` are ground truth for gaps.
- V56. Base abilities + section headers + rules text ! render as talent-entry cards. `tier:"base"` items render via V31 markers; others as overview prose or rule blocks.
- V57. ∀ heading with valid `id` attr in page body → `data-toc-item` entry in sidebar TOC. No orphaned content.
- V58. Cross-sphere feats ! appear on ALL referenced sphere pages, not just one.
- V59. Entry slug IDs ! contain format artifacts (`993300`, hex color prefixes, etc.). Schema must reject at build time.
- V60. `src/content.config.ts` must import `z` directly from `zod`; deprecated `astro:content` `z` re-export is prohibited.
- V61. Markdown plugins must be configured through `markdown.processor: unified({ remarkPlugins })` from `@astrojs/markdown-remark`; deprecated top-level `markdown.remarkPlugins` is prohibited.
- V62. `_book.yaml`-only folders must remain metadata-only placeholders. They may appear in `bookMetaMap`, but collection fetch code must skip them to avoid Astro "collection does not exist or is empty" diagnostics.
- V63. Fallow must remain fully clean under the build audit: no dead-code, duplication, or complexity findings. Intentional framework-loaded dependency exceptions must be narrow and documented in `.fallowrc.json`.
- V64. `_book.yaml` metadata that looks real must be source-verified before commit. Unverified values must be conspicuous placeholders per §P or omitted if optional. Product URLs, prices, publishers, and published dates must not be fabricated, inferred from nearby products, or filled with temporary plausible data.

**Feature integration — "built but not wired" guard (V65–V69)**

- V65. New content-collection entry type ! reachable: ∀ new type resolved into `ResolvedMaps` → rendered on ≥1 route ∧ present in search manifest (`search/index.astro`) ∧ Pagefind-indexed. ⊥ orphaned collection (entries on disk + in maps but rendered nowhere). Intentional defer ! have tracked §T row + documented Open Decision in the governing kit; silent invisibility forbidden.
- V66. Logic/lib module ! consumed by ≥1 production page/component, not only by `tests/`. Pure-logic lib whose sole importer is a test = incomplete feature, ⊥ counted done. Run `fallow dead-code --trace <file>:<export>` when the only caller is a test.
- V67. Validation/calculation logic with a preset/loaded-entry path ! covered by ≥1 test that drives it from real resolved content (actual `ResolvedMaps` entries), not only synthetic inline fixtures. Fixture-only coverage ≠ proof the production data path works.
- V68. Entry rule-model fields (e.g. `tradition.cam`, drawback/boon/tradition `rules`) ! honored by the logic that validates/derives from selections of that entry. Schema field with no reader = inert decoration; ⊥ mark feature done while declared rule fields go unread.
- V69. Feature §T task naming a component/page/UI ⊥ marked `x` until its user-facing surface exists ∧ SPEC §T status reconciled. "Logic passes unit tests" is status `~` (partial), not `x`. On feature completion, update the governing kit's status and SPEC §T in the same change.

**Entry rendering — named-entry card primitive (V70–V71)**

- V70. `.talent-header` / `.talent-header-top` / `.talent-header-bottom` + `.entry-description` is the **canonical rendering primitive** for every named game entry: talents, feats, class traits, drawbacks, boons, traditions, and any future entry type that has a name, source attribution, tags, and body text. ⊥ per-type reimplementation of this layout. New entry types use this component; existing inlines are migration targets.
- V71. A generalized `EntryCard.astro` component ! exist in `src/components/` encapsulating the canonical primitive (V70): accepts `name`, `sourceBookTitle`, `tagIds`, `Content` (rendered markdown), optional `href` (name becomes link), optional `metadata` (key-value pairs rendered between header and body — e.g. drawback value, boon cost, CAM). Tags rendered via `TagBadge`. All visual state driven by `--clr-active`/`--clr-ns` so per-system recoloring works automatically. No per-entry-type style variation except via metadata slots.

**Idiom cohesion guard (V72)**

- V72. Shared-idiom greps enforced at build (`scripts/check-idioms.mjs` ∈ `bun run build`): (a) `talent-header-top` markup ⊥ outside `EntryCard.astro` / `search/index.astro` / `global.css` (V70); (b) inline `'champions' ? 'champ'` cssKey ternary ⊥ in `src/pages|components` — use `systemCssKey()` (V53); (c) `var(--clr-power|might|guile|champ)` ⊥ in page styles — theme via `--clr-ns`/`--clr-active` (V10). Violation → build fail.

**Validation & Build dependencies (V73)**

- V73. Validation and build scripts must run cleanly without external file dependencies (directories outside the repository). If an external port directory (e.g. `spheresofpower-wikidot-archive`) is required for optional source comparison, the script must check for its existence and skip the comparison gracefully (exit 0) rather than failing.

**Audit remediation (V74–V78)**

- V74. Public identity = `type + system + id`. For duplicate legacy `type:id` values within one system, the highest-ranked edition keeps the bare id (edition rank `polished` → `ultimate`/neutral → `original` takes precedence over `publishedDate`; within a rank the oldest deterministic record wins); later records receive clean lowercase source-book-initial suffixes (then `-2`, `-3`, ... on collision). No entry is dropped.
- V75. Every article entry has exactly one generic route: `/{system}/articles/{id}/` when system-scoped, `/articles/{id}/` otherwise. Missing raw collection entries fail the build.
- V76. Post-build route/link checks resolve every internal href and fragment against `dist`; identity, cross-sphere, TOC, and performance checks fail non-zero on drift or budget violations.
- V77. View Transition page state owns abort/teardown for listeners, observers, timers, async searches, and widgets; the mobile sidebar alone uses modal/`aria-hidden` semantics.
- V78. Budgeted route classes stay within `docs/performance-budget.md`; retained migration artifacts are documented before removal.
- V79. Cross-route View Transitions ! keep root old/new compositing `normal` (⊥ `plus-lighter`); browser smoke test ! observe ordered preparation/swap/page-load phases, styled target DOM, and no blank or unstyled viewport sample.
- V80. ∀ files under `src/assets/` consumed by build ! be materialized assets; Git LFS pointer text ⊥ reaches Astro.
- V81. Client-rendered tag-tail rows preserve server row metadata and escape fetched values before HTML insertion; View Transition swap aborts tail fetches and disconnects observers.
- V82. CI PR build ! fetch base refs and set `FALLOW_AUDIT_BASE` explicitly before `bun run build`; detached checkout ⊥ relies on auto-detection.
- V83. Lighthouse CI ! target the Astro Preview deployment URL under the configured base path; required CSS/JS responses ! have successful status + expected MIME, and asset/console or CLS assertion failures ! stop the check.
- V84. Large tabbed views ! keep inactive tab bodies and tab-specific datasets out of initial HTML; selecting a tab ! fetch and hydrate its base-path fragment/data before interaction or anchor scrolling.
- V85. Same-name talents with different sphere rules ! retain distinct identities, source attribution, tags, bodies, routes, and search results. Sphere-qualified prerequisites ! resolve within named system/sphere, including parenthetical talent qualifiers; missing local match ⊥ falls back to another sphere. Repaired false `dualSphere` aliases ! retain valid URLs.
- V86. CI browser ! explicitly provisioned at locked Puppeteer Chrome revision; smoke + Lighthouse share installed path. Browser startup failure ! preserve error report, selected path/version when available, and process stderr; explicit invalid path ⊥ silent fallback.
- V87. ∀ Pages publish entrypoint → static build, browser smoke, Lighthouse success for same SHA + unchanged `dist` before artifact upload. Failed/cancelled/skipped/missing gate ⊥ upload/deploy; last successful deployment retained.
- V88. Search input/filter intent immediately invalidates older async work; deferred initial browse, debounce, result pages, and View Transition teardown ! preserve latest query + URL.
- V89. Catalog facets derive from full entry corpus; SSR row cap ! restrict initial markup only, never selectable systems/categories/tags.
- V90. Full-text search applies native system/type/sphere/tag filters before paging; all matching handles remain reachable, totals cover full match set, detail fetch/render batches ≤40. Native facet values ! equal result metadata; ArticlePage uses canonical `article` type.
- V91. Shared sphere artwork ! use `SphereIcon.astro`: build-optimized assets (`180px` for 90px badges at 2x, `64px` `size="sm"` for compact ref-card/dual-sphere/search icons), explicit dimensions, native lazy loading except page heading and above-the-fold sphere grids (`h1`, `.sphere-badge-grid`, `.sphere-cols`) which use `loading="eager"` + `decoding="sync"`; preserve framing/transparency in all themes. SVG sprite ⊥ raster `<image>`. Full inventory ≤80 image URLs, ≤320,000 bytes total, ≤16,000 bytes per image. Build samples home, system indexes + one sphere route; rejects missing/nonlocal sources, eager list images outside allowed above-the-fold containers, eager `decoding="async"`, oversized ref-card icons (>64px), and missing dimensions.

- V92. Primary `/search/`, header quick-search, and the main Pagefind index stay strictly Spheres-only. Staged non-Spheres sibling-system partner mini-wikis (parked in #170) use isolated navigation and an isolated search index; their entries ⊥ enter the primary manifest, index, or filters.
- V93. Edition pairing has one home, `src/lib/editionCounterparts.ts`. A Power entry pairs with its other editions (`polished`, `ultimate`, `original`) by `canonicalId ?? id`, scoped by its canonical parent (sphere for talents, class for class traits and archetypes) so entries in different parents ⊥ cross-pair. Every Power detail route (article, magic item, sphere, talent, feat, class, class trait, archetype) shows `EditionSwitcher.astro` when a counterpart route exists (pills only for editions that exist) and always shows the Polished callout on a `polished` page; its `cacheKey` includes every counterpart href.
- V94. A non-commercial community book (no `buyUrl` and no `price`) ! visible in `/preferences/` publishers and source callouts; ⊥ appear on `/store/`, the home StoreBar, or New Arrivals (`isStoreBook`). Such a book has a `(Community)` publisher and may keep the `1970-01-01` placeholder date (§P).

- V95. Power edition engine: `polished` is the default reading edition (`pref:power-edition` is stored only for `ultimate`/`original`). Identity rank is Polished (bare id) < Ultimate < Original, so a Polished rework owns the unsuffixed id and Ultimate gets a `-usop` suffix with `canonicalId`. Relationship rebinding: Polished prefers Polished then Ultimate parents; Ultimate and Original stay within their edition; edition-neutral entries prefer same-book, then neutral, then Ultimate. Provenance tokens: `edition:ultimate` is visible in Polished and Ultimate modes; `edition:polished` only in Polished; `edition:original` only in Original; `superseded:polished` marks an Ultimate or edition-neutral Power entry with a Polished counterpart (same type, system, parent scope, canonical id), and cascades to every talent, feat and drawback whose `sphere`, `dualSphere` or `spheres` names a sphere that a Polished sphere replaces (`supersededSphereIdsByPolished`, for example `dark-usop`); a replaced sphere's own page keeps all its children visible. The token is hidden in Polished mode unless Diamond Recreational Studios is a hidden publisher. Hidden-token CSS in `Base.astro`/`global.css` ! match `isEntryVisibleForPreferences` (`data-power-edition`, `data-drs-hidden`).
- V96. No new agent-authored custom SVGs (`scripts/lib/idiom-checks.mjs` ∈ `bun run build`): inline `<svg>` elements with raw vector primitives (`path`, `circle`, `rect`, `line`, `polygon`, `polyline`, `ellipse`), `data:image/svg+xml` URIs, and standalone `.svg` assets ⊥ outside the frozen legacy allowlist. New UI and editorial icons ! use established licensed icon packs (such as Game-icons.net under CC BY 3.0 with artist attribution in `sites/spheres/src/content/__built-in__/articles/legal.md`), registered verbatim as `<symbol>` entries in `CoreSvgSprite.astro` and referenced via `<svg><use href="#..."/></svg>`.
- V97. No AI-generated raster or vector artwork (`image-generator`, `generate_image`, or external AI image generators) in site assets (`packages/*/src/assets/`, `sites/*/src/assets/`, `sites/*/public/`). Sphere medallions, hero art, class portraits, covers, and other visual assets ! come exclusively from verified publisher originals, human-made or commissioned artwork, or established licensed icon libraries with attribution in `sites/spheres/src/content/__built-in__/articles/legal.md`.
- V98. Mandatory pixel-shift analysis: UI, layout, CSS, image/artwork, or rendering changes ! run deterministic pixel-shift diffing (`bun run check:visual-diff` via `scripts/check-visual-diff.mjs` + `scripts/lib/visual-diff.mjs`) against the pre-change baseline across desktop and mobile routes. Any non-zero pixel shift fails the gate by default (`maxDiffPct = 0`) until validated as intentional (`--intentional "<reason>"`), with exact pixel counts/percentages and rendered screenshots (plus diff highlights for shifted routes) reported to the user.
- V99. Statistical performance & deterministic browser gating: `perf-budgets.json` defines calibrated static payload ceilings (`bun run check:perf-stats` via `scripts/check-perf-stats.mjs`) and live headless-Chrome invariants + CI/strict timing ceilings (`bun run check:perf-browser` via `scripts/check-perf-browser.mjs`; full audit via `bun run perf:audit`). CI runs both gates in `.github/workflows/verify-wiki.yml` and blocks Pages upload on any failure: zero duplicate cold-load asset fetches, zero incomplete eager images at load, zero lazy-load leaks, zero console/page errors, bounded DOM/wire/request/CLS/scroll-write budgets, and bounded HTML/JS/CSS/boilerplate/JSON payload distributions.

---


## §M Might Sphere Migration (Wikidot → Markdown)

### Pipeline

```
spheresofpower-wikidot-archive/pages/<sphere>.txt  (raw Wikidot source)
         │
         ▼
    ftml AST parser  (Rust crate: ftml/)
         │
         ▼
  export_might.rs   (per-sphere section_defs + sphere_entry functions)
         │
         ▼
  might-lexicon.toml  (citation_keys, apoc_body_sources, paren_tags, bracket_ability_tags)
         │
         ▼
spheres-wiki/src/content/<book>/might/spheres/<sphere>/*.md  (output)
```

### Key files

| File | Purpose |
|------|---------|
| `ftml/examples/export_might.rs` | Parser: `*_section_defs()` + `*_sphere_entry()` per sphere, wired in `main()` |
| `ftml/conf/might-lexicon.toml` | Ground-truth data dictionary: citation keys → book slugs, body-source titles → apoc slugs, paren tags, bracket ability tags |
| `ftml/examples/CLAUDE.md` | Workflow doc: 13-step per-sphere process, parser quirks, status table |
| `spheresofpower-wikidot-archive/pages/<sphere>.txt` | Raw Wikidot source per sphere |
| `spheresofpower-wikidot-archive/pages/pages/legal:start.txt` | Legal/OGL page — use to infer unknown citation keys (lists all published products) |

### Citation key resolution

| Sentinel | Behavior |
|----------|----------|
| `__DEFERRED__` | Two-step: check body `^^Source:^^` line against `[apoc_body_sources]`. No match → quarantine. Used for `[Apoc]`, `[DRS]`, `[SM—]`. |
| `__SKIP__` | Silently discard entry. Used for `[3PP]` (3rd-party, handled by live wiki). |
| `<book-slug>` | Direct mapping to source book folder. |

### Publisher indicators (deferred keys)

| Key | Publisher | Resolution |
|-----|-----------|------------|
| `[Apoc]` | Spheres Apocrypha (various) | Body source → specific apoc book slug |
| `[DRS]` | Diamond Recreational Studios | Body source → specific DRS book slug |
| `[SM—]` | Studio M— (em dash U+2014) | Body source → Baron's book slug |

### Known collision fixes

| Original ID | Disambiguated | Spheres |
|-------------|---------------|---------|
| `smash` | `smash-brute` | Barroom + Brute |
| `essence-manipulation` | `essence-manipulation-duelist` | Blood (Power) + Duelist |
| `turbo-sweep` | `turbo-sweep-guardian` | Athletics + Guardian |
| `turbo-knockdown` | `turbo-knockdown-lancer` | Athletics + Lancer |

### Tags shared with Power (DO NOT redefine in Might)

`utility`, `bleed`, `boast`, `exploit`, `slam` — defined in `ultimate-spheres-of-power`, reused by Might entries. Only create new Might tag files when no Power equivalent exists.

### Accent normalization

`slugify()` in `export_might.rs` maps common accented Latin chars to ASCII: `á→a`, `é→e`, `í→i`, `ñ→n`, `ç→c`, `ý→y`. Required because Astro schema enforces `^[a-z0-9-]+$` for IDs.

---

## §T Tasks

| id  | status | description                                              | cites         |
|-----|--------|----------------------------------------------------------|---------------|
| T1  | x      | Create `/might/classes/[class].astro` (port power template, no archetypes) | V1,V3,I.pages |
| T2  | x      | Create `/guile/classes/[class].astro` (port power template, no archetypes) | V1,V3,I.pages |
| T3  | x      | Create `/archetypes/` index page — two sections: (1) Sphere Class Archetypes grouped by system→class, color-coded, collapsible; (2) PF1e Archetypes grouped by base class, "Spheres {Class}" always first, arc system badge colored. Links only to routes that exist. | V1,V9,I.pages,I.content |
| T4  | x      | Enhance `/tags/` index — system breakdown badges and sphere-grouped, priority-sorted listing (per-tag entry counts removed); update home ResourceCard from bb-code-template → tags | V1,V3,I.pages |
| T5  | x      | Create `/community-resources/` page                      | V1,I.pages    |
| T6  | -      | ~~Create `/citations-guide/` page~~ — removed            | V1,I.pages    |
| T7  | x      | Create `/contact/` page                                  | V1,I.pages    |
| T8  | x      | Create `/power/how-to-build-*` guide pages (Spherecaster, Practitioner, Operative, Champion guides published — PR #72, closes #45) | V1,I.pages    |
| T9  | x      | Remove/fix all dead sidebar links (Other Systems block, subsection stubs) | V1,V9 |
| T10 | x      | Implement `/recent-changes/` with real content (curated `src/data/changelog.ts` — PR #71, closes #49) | V1,I.pages |
| T11 | x      | Wire champion class body + features into `/champions/[slug]` (13 Might, Guile, and Champions core classes imported — PR #74, closes #44) | V1,I.pages |
| T12 | x      | Wire might/guile index card descriptions (all 4 systems wired — PR #72, PR #74) | V3 |
| T13 | .      | Add ErrataNotice to sphere/talent detail pages           | V1            |
| T14 | x      | Create using-spheres intro pages for might, guile, champions (PR #72, closes #45) | V1,I.pages |
| T15 | x      | Create generic article routes for every system-scoped and systemless article — `ArticlePage.astro` renderer + thin dynamic-route wrappers; authored aliases may coexist | V3,V75,I.content  |
| T16 | x      | Consolidate `site.ts` into single `SYSTEMS` record; delete NAMESPACE_COLORS, NAMESPACE_LABELS, TAB_ORDER | V4,V5,I.config |
| T17 | x      | Refactor `global.css` accent rules to use `--clr-ns` custom property via `data-system` attribute | V4,V10 |
| T18 | x      | Drive TabNav from SYSTEMS config; derive currentTab() from route field | V5,I.config |
| T19 | x      | Derive `search/index.astro` SYSTEM_META from SYSTEMS config | V5,V7,I.config |
| T20 | x      | Refactor RefCard — delete nsConfigs, read subtitle/classLabel/route from SYSTEMS | V5,I.config |
| T21 | x      | Refactor `pages/index.astro` home RefCards to loop over SYSTEMS | V3,V5,I.config |
| T22 | x      | Move IntroCard meta record to SYSTEMS config             | V5,I.config   |
| T23 | x      | Add `si-fallback` symbol to SVGSprite.astro; guard icon lookup in `SphereIcon.astro` | V8,I.svg |
| T24 | x      | Add `@astrojs/sitemap` integration                       | I.pages       |
| T25 | x      | Create custom base-path-aware `404.astro` page (#48)     | V1,I.pages    |
| T26 | x      | Add OG/social meta tags to Base.astro (og:title, og:image, og:description, twitter:card, canonical, and `noindex` for deferred fragments — PR #71, closes #47) | V6 |
| T27 | x      | Pass per-page `description` from all detail pages to Base.astro (PR #71, closes #47) | V6 |
| T28 | ~      | Add `@media print` stylesheet block to global.css (print light-theme tokens added; print layout polish remains) |               |
| T29 | x      | Add dark mode toggle with `light`/`dark-parchment`/`dark-night` `[data-theme]` vars and `spheres-wiki-theme` localStorage persistence (PR #34) | |
| T30 | x      | Add localStorage dismiss to BetaToast component          |               |
| T31 | x      | Add JSON-LD breadcrumb structured data to detail pages (PR #123; omits non-final crumbs without `href`) | V6 |
| T32 | x      | Add RSS feed route (`/rss.xml`) (PR #123)                | I.pages       |
| T33 | x      | Self-host fonts — install `@fontsource/cinzel` + `@fontsource/crimson-text`, import in Base.astro, delete `fonts.googleapis.com` link; remove all Umami analytics scripts | V11,V12 |
| T34 | x      | Write `/privacy/` page — localStorage keys, GitHub Pages IP collection, third-party link disclaimer, contact email | V13 |
| T35 | x      | Add site footer to Base.astro — links: Privacy, Legal (OGL), Contact; appears on all pages | V13,I.pages |
| T36 | x      | Add `public/robots.txt` — allow all crawlers, link sitemap | I.pages |
| T37 | x      | Add meta http-equiv security headers — `Referrer-Policy: strict-origin-when-cross-origin`, `X-Content-Type-Options: nosniff` (GitHub Pages limitation: true response headers require Cloudflare/Netlify) | |
| T38 | x      | Document `localStorage` key inventory in code comment at BetaToast.astro — key name, purpose, retention, deletion path | V14 |
| T39 | x      | Add content version/source selector and wired content filtering across search, feats, tags, and sphere lists (PR #73, closes #46). | |
| T40 | x      | Create `/preferences/` page for site-wide content filtering (UI + `pref:*` persistence + end-to-end filtering wired — PR #73, closes #46). | |
| T41 | .      | Tag system — resolve 17 multi-sphere tags: assign to primary sphere or leave cross-sphere. Candidates: `admixture` (dest/mana/nature), `air` (dest/nature), `cold` (dest/weather), `fire` (dest/nature), `companion` (alt/conj/mana), `counterspell` (dest/enh/mind), `curse` (death/fate/mana), `light` (dest/light), `metamagic` (fate/ill/warp), `all` (warp/weather), `auxiliary` (dark/div/prot), `champion` (fey/warp), `ghost-strike` (death/fate), `manipulation` (mana/prot), `program` (death/mana/prot), `teamwork` (death/light/weather). | I.content |
| T42 | .      | Tag system — audit 16 unused tags (defined but not applied to any entry): `background`, `bleed`, `boast`, `cohort`, `equipment`, `item-creation`, `ki-blaster`, `leap`, `legendary`, `minor-artifact`, `mutation`, `potent`, `racial`, `ritual`, `slam`, `stance`. Assign sphere where clear; move cross-sphere ones to `__built-in__`; delete if genuinely obsolete. | I.content |
| T43 | .      | Tag system — show sphere link on `/tags/[tag]/` detail page when `tag.sphere` is set. | I.pages |
| T44 | x      | Audit entire website for any possible Flash of Unstyled Content (FOUC) and resolve by removing remote scripts/CSS in favor of local bundling | V11 |
| T45 | x      | Audit all `src/content` for V15/V16/V17 compliance       | V15,V16,V17 |
| T46 | x      | Verify `SVGSprite.astro` has all icons named in `src/content/**/*.md` | V19 |
| T47 | x      | Implement ranking weights in Pagefind for V18            | V18,I.pagefind |
| T48 | x      | Add validation script for V16 consistency check          | V16           |
| T49 | x      | Fix mismatch between test expectation ('feats') and implementation ('general-feats') in categorize.test.ts | I.categorize |
| T50 | x      | Wrap search bar initialization in SiteHeader.astro in an `astro:page-load` event listener | V25 |
| T51 | x      | Create `_system.yaml` at `src/content/spheres-of-might/might/_system.yaml` — id:might, name:Spheres of Might | V27,V30 |
| T52 | x      | Remove `system:` frontmatter from all Might Alchemy entries (93 files) — system derived from `might/` dir prefix | V26,V30 |
| T53 | x      | Refactor `export_might.rs` to write paths `{content_root}/{source_book}/might/spheres/{sphere_id}/...`; remove `MightEntry.system`; add `ensure_system_def` | V26,V27,V30 |
| T54 | x      | Migrate Power `ultimate-spheres-of-power` content to `power/` subdirectory; strip `system: power` from non-tag entries (verified 0 root Power entries remain) | V26 |
| T55 | x      | Migrate companion-book Power content to `{book}/power/` subdirs; strip `system: power` from non-tag entries | V26 |
| T56 | .      | Update `content.config.ts` to auto-discover `_system.yaml` — register systems in collection map; remove `system` from entry `baseFields` (now optional path-derived) | V27,V28 |
| T57 | x      | Might Alchemy validation — force-write to correct dirs + `--validate` compare pass (0 diffs); verify `inferFromPath` 3-seg sphere paths | V29,V30 |
| T58 | .      | Upgrade `export_might.rs` — auto-generate `[TalentName]` markers in sphere body for tier:base entries; derive marker names from base-ability slugs | V31,V32 |
| T59 | x      | Auto-link prerequisites text — parse `**Prerequisites:**` blocks in body markdown (remark plugin), link sphere names + parenthetical talent refs, skip non-talent qualifiers like `(Any)` | V33,I.resolveEntries |
| T60 | x      | Generalize `/power/` index page design to `/might/`, `/guile/`, and `/champions/`. Retain individual section designs where needed, but reuse the general layout without regressions. | I.pages |
| T61 | x      | Extract `ClassProgressionTable` component — 80-line level-grid table + CSS out of `[class].astro` into shared component; accepts `cls`, `featuresByLevel`, and `tableRows` props | V48,V49,I.class-family |
| T62 | x      | Extract `TraitCatalogSection` component — collapsible trait toggle + catalog grid out of `[class].astro` into shared component | V48,V49,I.class-family |
| T63 | x      | Extract `ClassFeatureBlock` component — h2 heading with name/level/sep/sourcebook + entry-description into shared component; must receive and propagate Astro scoped CSS | V48,V49,I.class-family |
| T64 | x      | Extract `ArchetypeSwapper` as standalone component — TomSelect multi-select, conflict detection, replaced/altered hot-swap, table + ToC updates, all archetype-injection CSS; exposes data via props + script slot | V48,V49,V50,I.archetype |
| T65 | x      | Unify `[system]/classes/[class].astro` — collapse might/power/guile copies into single `src/pages/[system]/classes/[class].astro`; use SYSTEMS registry for all system-specific strings | V48,V53,T61,T62,T63,T64 |
| T66 | x      | Unify `[system]/classes/[class]/[archetype].astro` — collapse 3 copies into single dynamic route | V48,V53,T63 |
| T67 | x      | Unify `[system]/classes/[class]/traits/[trait].astro` — collapse 3 copies | V48,V53 |
| T68 | x      | Unify `[system]/[sphere]/index.astro` — collapse 3 copies | V48,V53 |
| T69 | x      | Unify `[system]/[sphere]/[talent].astro` — collapse 3 copies | V48,V53 |
| T70 | x      | Unify `[system]/[sphere]/feats/[feat].astro` — collapse 3 copies | V48,V53 |
| T71 | x      | Unify `[system]/index.astro` — collapse 3 copies | V48,V53 |
| T72 | .      | Audit all pages for inline TagBadge reimplementation — replace with TagBadge component | V49,V51 |
| T73 | x      | Author 2 missing Power sphere pages from old wiki source: Bear (28 talents), Technomancy (34 talents) | V1,V55,I.pages |
| T74 | x      | Author missing Power talents: Death/Curse + Mana/Bulwark (PR #53) plus all 24 missing Power talents from Baron's Imposing Mausoleum & Diamond Spheres: Erudition & Esoterica | V55 |
| T75 | x      | Author 16 missing Power sphere feats from Arcforge Players Compendium & Diamond Spheres: Erudition & Esoterica (all other historical candidates already present) | V55,V58 |
| T76 | x      | Fix Power categorization errors — 64 non-talent entries removed/reclassified out of `talents/` (PR #69, closes #41) and duplicate Fallen Fey Seasons removed (PR #68, closes #22) | V56 |
| T77 | x      | Fix Martial Companion slug: `993300martial-companion` → `martial-companion` | V59 |
| T78 | x      | Add About Dreamscapes and Psychic Dueling appendix text to Mind sphere page; remove misclassified `psychic-dueling-with-psionics-and-magic-spheres.md` talent | V55 |
| T79 | x      | Verify Fallen Fey TOC sidebar (Grimalkin Shade renders under Feline Omens; `check-toc.mjs` passes with 0 orphans) | V57 |
| T80 | x      | Shield: all talents and Note: Shields and Shield Bonuses overview verified against Wikidot archive (PR #70 + T99 audit) | V55 |
| T81 | x      | Equipment: all talents verified against Wikidot archive (PR #70 + T99 audit) | V55 |
| T82 | x      | Leadership: overview sections and Troop Subtype appendix verified against Wikidot archive (PR #70 + T99 audit) | V55 |
| T83 | x      | Wrestling: talents + Practitioner Unarmed Damage table verified against Wikidot archive (PR #70 + T99 audit) | V55 |
| T84 | x      | Gladiator: all demoralization talents verified against Wikidot archive (PR #70 + T99 audit) | V55 |
| T85 | x      | Trap: all talents verified against Wikidot archive (PR #70 + T99 audit) | V55 |
| T86 | x      | Brute: all talents verified against Wikidot archive (PR #70 + T99 audit) | V55 |
| T87 | x      | Single-talent gaps + Warleader Dispiriting Roar + 23 Baron's Imposing Mausoleum & Diamond Spheres: Erudition & Esoterica Might talents restored (PR #70) | V55 |
| T88 | x      | Might overview sections (including Sniper Deadly Shot and Scoundrel Swift Hands/Marked Target) restored (PR #68 + PR #70) | V55 |
| T89 | x      | TOC-invisible items verified via build-blocking `scripts/check-toc.mjs` (0 orphans across all spheres) | V57 |
| T90 | x      | Unarmed Combatants overview sections verified in Boxing, Brute, Open Hand, Wrestling sphere pages | V55 |
| T91 | x      | Practitioner Unarmed Damage table verified in Wrestling, Boxing, Brute, Open Hand sphere pages | V55 |
| T92 | x      | Guile talents verified + 28 missing Baron's Imposing Mausoleum & Diamond Spheres: Erudition & Esoterica Guile talents restored (PR #70) | V55 |
| T93 | x      | Cross-sphere feats verified via `scripts/check-cross-sphere.mjs` | V58 |
| T94 | x      | Guile overview sections and Survivalism Dredge/Harvest packages restored (PR #70) | V55 |
| T95 | x      | Guile base abilities verified via `scripts/check-base-abilities.mjs` | V56 |
| T96 | x      | Guile TOC sidebar items (including Faction Resource Budgets in PR #68) verified via `scripts/check-toc.mjs` (0 orphans) | V57 |
| T97 | x      | Faction overview tables verified against Wikidot archive | V55 |
| T98 | x      | Guile rule notes verified against Wikidot archive (PR #70) | V55 |
| T99 | x      | Cross-system completeness verification — all 64 spheres (25 Power, 24 Might, 15 Guile) verified against `spheresofpower-wikidot-archive` with 0 missing spheres or talents | V55 |
| T100 | x      | Add slug validation script — reject hex-prefix slugs (`^993300`, color codes) in `scripts/validate.mjs` | V59 |
| T101 | x      | Add TOC audit script — detect page-body headings with `id` attr missing from `data-toc-item` sidebar entries | V57 |
| T102 | x      | Add cross-sphere feat audit script — detect feats present on 1 sphere page but absent from another that references them | V58 |
| T103 | .      | Normalize `tier:"base"` → `[TalentName]` marker generation in Might export pipeline; verify all base abilities render via V31 markers | V31,V32,V56 |
| T104 | .      | Unify dual-sphere: eliminate `dual-sphere` tag/`dualSphere` duplication. `dualSphere` field = single source of truth. Tag auto-derived by tags.ts. Support `dualSphere:"any"` for universal pairing (Manabond Versatility). See `docs/cavekit-dual-sphere-refactor.md` | V58 |
| T105 | x      | Create generalized `TabbedContent.astro` component — supports rendering content from `.md` entries (via `render()`) OR custom `.astro` content via named slots. Reusable across the wiki. | V48,V49 |
| T106 | x      | Define custom schemas for `drawback`, `boon`, and `tradition` entries in `src/content.config.ts`. | I.content |
| T107 | x      | Implement and wire the interactive Casting Tradition Builder — cost calculation, validation, selection hydration, and Markdown/Foundry export on the Builder tab | V66,V67,V68,V69,I.layout |
| T108 | x      | Surface structured casting-tradition entries on rules/tradition/drawback/boon tabs through `EntryCard.astro`; add them to the browse/search manifest and Pagefind scope | V65,V7,V70,V71,T110,I.pages |
| T109 | x      | Fix tradition rule engine (B19–B22): honor `tradition.cam` + drawback/tradition `rules` in `getAllowedCastingAbilities`; add `selectionFromTradition` hydrator; scope choice `addsDrawbackValue` to general drawbacks; read CAM rule `mode`. Test against real resolved maps (Blood Magic fixed-con, Demonology highest). | V67,V68,B19,B20,B21,B22 |
| T110 | x      | Extract generalized `EntryCard.astro` component — props: `name`, `sourceBookTitle`, `tagIds`, `Content` (rendered md), optional `href` (name → link), optional `metadata` (Record<string,string> rendered as compact key-value row between header and body, e.g. "Drawback Value: 1", "Boon Cost: 1 slot"). Tags via `TagBadge`. CSS uses `.talent-header` / `.talent-header-top` / `.talent-header-bottom` / `.entry-description` pattern. Retire inline reimplementations in `[sphere]/index.astro` (base-ability blocks), `ClassFeatureBlock.astro` (trait blocks) and replace with `EntryCard`. | V49,V70,V71 |
| T111 | x      | Replace inline talent/feat/base-ability card markup in `[sphere]/index.astro` and inline class-trait markup in `ClassFeatureBlock.astro` with `EntryCard.astro` — visual parity required, no regressions. Run `bun run build` + spot-check sphere and class pages. | V49,V70,T110 |
| T112 | x | Finish V70 migration: EntryCard in sphere index talent list + `TraitCatalogSection.astro`; search client JS shares tag-color source. Add build guard: `talent-header-top` markup outside `EntryCard.astro`/search allowlist fails build | V70,V49,B23 |
| T113 | x | Enforce deterministic scoped identities and source-book suffixes for same-system duplicates; preserve every entry and emit `docs/identity-collision-report.json` | V74,I.resolveEntries |
| T114 | x | Route every article through the generic system-scoped or systemless article route and fail when its raw collection entry is missing | V75,I.pages |
| T115 | x | Make identity, cross-sphere, route/link, TOC, and performance checks canonical build gates | V76,I.build |
| T116 | x | Add View Transition teardown, sidebar semantics, combobox/listbox semantics, and system-derived preference keys; repair token and responsive selector mismatches | V77 |
| T117 | x | Add DOM behavior coverage for sidebar, collapse, and TOC lifecycle plus mobile Lighthouse route/config coverage; browser smoke remains a CI/runtime verification surface | V77 |
| T118 | x | Reconcile SPEC/AGENTS/README/package/CI and document measured performance budgets and retained migration artifacts | V78 |
| T119 | x | Add browser regression probe for cross-route View Transition flash; normalize root compositing and record lifecycle/style evidence | V77,V79 |
| T120 | x | Fail early when Git LFS pointer stubs remain under `src/assets/` | V80,I.build |
| T121 | x | Harden lazy tag-detail tails: preserve system metadata, escape injected values, and tear down fetch/observer state on swap | V77,V81 |
| T122 | x | Make PR Lighthouse checkout fetch full refs and set explicit Fallow base; add workflow contract test | V82,I.build |
| T123 | x | Make Lighthouse CI base-path setup self-validating: target the real Astro Preview URL, remove the dist symlink workaround, and guard asset/MIME + CLS assertions | V83,I.build |
| T124 | x | Defer inactive casting-tradition tab bodies and Builder data behind base-path routes; retain initial anchors and hydrate tab content before scroll-spy/Builder activation | V84,V76 |
| T125 | x | SphereIcon native lazy images + inert search templates; inventory 64 URLs / 535620B. Full-resolution q75 hero: light 16440B, night 30500B, parchment 26050B; PR #55 merged and release gate green on `main` | V76,V78,V91 |
| T126 | x | Restore distinct Death Curse and Mana Bulwark; retain Fate/Protection rules, source attribution, old URLs, sphere-qualified prerequisite links, and search visibility | V85,V74,V33,I.content,I.pages |
| T127 | x | Provision compatible CI Chrome; preserve browser launch diagnostics; add subprocess startup regression tests | V86,V79,I.build |
| T128 | x | Gate Pages artifact upload + deployment on same-build browser/Lighthouse success; verify workflow contracts for push/PR/manual entrypoints | V87,V82,V83,I.build |
| T129 | x | Cancel stale deferred browse/query/paging work at newest input or filter intent (#16) | V88,V25,V77 |
| T130 | x | Build feat facets from all rows while retaining 300-row SSR cap (#17) | V89,V76 |
| T131 | x | Apply native search facets before bounded result paging; expose complete counts and all matches (#38) | V90,V88,I.pagefind |
| T132 | x | Fix raw Wikidot tables (#40), split GFM tables (#21), leftover Wikidot markup (`//`, `^^`, `__`, `[[[`), and enforce body-markup guardrails in `scripts/validate.mjs` | V34,I.build |
| T133 | x | Fix deferred tab race (#42), bounded tag-detail chunking (#18), non-2xx lazy-fetch handling/retry (#23), mobile source-title wrapping (#43), Might banner glow (#19), store eyebrow headings (#20), base-path 404 page (#48), Astro concurrency/incrementalBuild conflict (#54), and doc reconciliation (#50) | V25,V77,V81,I.pages,I.build |
| T134 | x | Magic item entry type, `/magic-items/` catalog, detail pages, rules-article item lists, search/tag wiring, and 1,116 live magic items migrated across Ultimate, Original, Might, and shared supplements (Wave 1, Wave 2A, Wave 2B) | V65,V69,V74,V89,I.content,I.pages |
| T135 | x | Phase 1 of the Wikidot coverage and multi-edition roadmap: shared `editionCounterparts.ts` pairing; `EditionSwitcher` on sphere, talent, feat, class, class-trait, and archetype routes (2-edition `counterpart` or ordered `options`); Original `using-spheres-of-power` and `how-to-build-spherecaster` guides paired with the Ultimate guides, with edition-aware links on `/power/` and the sidebar; `spheres-of-power-wiki` made a visible community publisher that stays off the store | V93,V94,V85,I.pages |
| T136 | . | Parked (#169): interactive build browser and user build uploads | I.pages |
| T137 | . | Parked (#170): partner mini-wikis for staged sibling systems, with Spheres-only primary search (V92) | V92,I.pages |
| T138 | ~ | Phase 2A Polished edition engine: `polished` edition type, identity ranking and parent rebinding, 3-way `pref:power-edition` (default Polished), `superseded:polished` tokens, zero-FOUC CSS, 3-way `EditionSwitcher` + Polished callout. Phase 2B converted the Polished Dark Sphere (`scripts/parse-polished-dark.mjs`: sphere, 2 base abilities, 26 talents, 9 sphere drawbacks, 17 Dark feats) and the DRS Defiant Magic feat into `diamond-polished-spheres-dark-sphere/power/`; `/power/dark/` is Polished, `/power/dark-usop/` is Ultimate (`superseded:polished`). Setting `edition: "polished"` on that book's `_book.yaml` also makes its 31 existing Power entries (archetypes, archetype features, articles) Polished. A replaced sphere cascades `superseded:polished` onto its talents, feats and drawbacks in global views (`supersededSphereIdsByPolished`); its own page keeps them visible. Remaining Polished content ships in later phases | V93,V95,I.pages |
| T139 | x | Phase 3 of the Wikidot coverage roadmap: deterministic two-phase converter (`scripts/parse-pilot-and-builds.mjs`), deprecated Pilot sphere (`arcforge-campaign-setting-spheres-left-behind/might/spheres/pilot/` + 4 base + 27 basic [collision-safe `cruise-control-pilot`/`moving-target-pilot`] + 5 legendary talents + Conscript & Prodigy class traits + `si-pilot` vector icon + `Supernatural Pilot Bond` `sphere: pilot`), all 22 live community Example Build articles (`spheres-of-power-wiki/{system}/articles/`) grouped under `Example Builds` on `/pages/` with `how-to-build-spherecaster.md` linking `@power:article:the-classic-mage`, and live `docs/wikidot-inventory.{json,md}` reconciliation (`scripts/reconcile-wikidot-inventory.mjs`) documenting parked `#169`/`#170` | V19,V31,V73,V92,V94,I.content,I.pages |
| T140 | x | Class and prerequisite fixes: the archetype selector applies every feature of one archetype, keeps a base feature that is replaced at named levels only, and keeps table and outline in step (#191); parenthetical prerequisite lists with a serial comma (`A, B, or C`) link every talent | V33,V45,V47,V52,V57 |

**Recommended build order:**
Audit remediation batch: T113→T114→T115→T116→T117→T118→T119→T120→T121→T122→T123→T124. The legacy content-parity backlog below remains independent and is not silently marked complete by this audit batch.
Refactor batch (T16→T17→T18→T19→T20→T21→T22) first — single cohesive session, no user-visible change.
Then broken routes (T1→T2→T9→T25→T3→T4→T5→T6→T7→T8).
Then stubs (T11→T12→T13→T14→T15→T10).
Then infra (T23→T24→T26→T27→T28→T29→T30→T31→T32).
**Privacy/compliance batch (do before any significant traffic):** T35→T36→T37→T38.
  - T33+T34 already done
  - T35 (footer) links to /privacy/ which exists; build first

**Content parity remediation (T73–T103) — see `docs/audit-report-*.md`:**
1. Systemic safeguards: T100→T101→T102→T103 (prevent recurrence)
2. Guile (smallest gap, fastest win): T92→T93→T94→T95→T96→T97→T98
3. Power categorization (needs 0 new content): T76→T77
4. Power content: T73→T74→T75→T78→T79
5. Might (largest — sphere-by-sphere worst→best): T80→T81→T82→T83→T84→T85→T86→T87→T88→T89→T90→T91
6. Verification: T99 (re-audit all 64 spheres → confirm 0 gaps)
7. Refactor: T104 (unify dual-sphere into dualSphere field)

Tasks T44–T50 carried from the legacy AGENTS.md spec: all done (T44 FOUC resolved via B17 + T33).

---

## §B Bugs

| id | date       | cause | fix |
|----|------------|-------|-----|
| B1 | 2026-05-25 | Search listeners lost on back/forward navigation due to View Transitions swapped DOM | V25 / T50 — init moved to `astro:page-load` |
| B2 | 2026-05-25 | Archetype selector visuals are unfinished | Resolved — TomSelect integrated with custom styling, archetype badges, warning banner, table/ToC updates |
| B3 | 2026-05-25 | Bestial traits dropdown logic completely broken due to CSS grid refactor | Resolved — grid-template-rows animation, toggle rebinding on archetype swap, visual distinction from features |
| B4 | 2026-05-29 | `parseSectionContext` used `includes('feat')` — matched "features" in "+++ Companion Features", premature-flushed base ability and reset section context | Changed to `/\bfeats?\b/` |
| B5 | 2026-06-03 | "SM-" tag needs to be removed from codebase | Resolved |
| B6 | 2026-06-03 | z-index issue on tags page: tags appear on top of search bar results/dropdown | Added `position: relative` and `z-index: 9999` to `.site-header-wrap` |
| B7 | 2026-06-06 | `sectionDefinitions` duplicated section label as category label → duplicate HTML `id` attrs → TOC scroll broken, sections empty | V31 — unique labels; one "Talents" section groups categories |
| B8 | 2026-06-06 | Base abilities not rendering — `[TalentName]` markers missing from sphere body; `tier:"base"` `sectionDefinitions` category always empty (filtered before `buildSections`) | V31,V32 — markers in body + remove useless base category |
| B9 | 2026-06-06 | `export_might.rs` body converter: `----` → `---` without blank line → setext heading `<h2>` rendering | fix: `wikidot_lines_to_markdown` inserts blank line before `---` |
| B10 | 2026-06-14 | Martial Companion slug corrupted: hex color `993300` leaked from parser into `id` | V59 / T77 |
| B11 | 2026-06-14 | Cross-sphere feats present on 1 page, missing from other sphere pages they belong to | V58 / T75,T93,T102 |
| B12 | 2026-06-14 | 73 Power entries miscategorized as talent cards — should be base abilities, section headers, or rules text | V56 / T76 |
| B13 | 2026-06-14 | 18 items across 3 systems present in page body but invisible in TOC sidebar (no data-toc-item) | V57 / T79,T89,T96,T101 |
| B14 | 2026-06-14 | Parser `data-toc-section` mismatch: combat feats in `combat-feats` section undetected by diff tool | parser fix / low-priority |
| B15 | 2026-06-14 | Old wiki `<h5>` sub-sections auto-flagged as missing standalone talents by diff tool | parser fix / low-priority |
| B16 | 2026-06-14 | Duplicate `type:id` entries in different books silently overwrite by `publishedDate` order in `resolveEntries.ts` — stale copies in older books could overwrite correct entries if date ordering reversed | Delete stale duplicates (done for 4 gladiator talents in `spheres-of-might/`); `check-dir-truth.mjs` prevents re-introduction |
| B17 | 2026-06-16 | Visual formatting delayed on page load — layout snaps ~1s after navigation. Traced to `accessibility` npm package polling `getVoices()` every 9ms in a failing loop, throwing errors 111/sec and saturating the task queue. Blocked first paint until mouse move triggered refresh driver | Removed `accessibility` package from `Base.astro` + `npm uninstall accessibility`. Site is semantic HTML — no JS overlay needed |
| B18 | 2026-06-18 | Casting-traditions builder logic (`src/lib/castingTraditions/`) built + tested but imported only by `tests/`; no page renders it, no Builder tab. 364 structured `drawback`/`boon`/`tradition` entries resolve into `ResolvedMaps` but render nowhere and are absent from the search manifest — whole data+logic layer reaches zero users | V65,V66,V69 / T107,T108 |
| B19 | 2026-06-18 | `getAllowedCastingAbilities` (`rules.ts`) reads only boon `rules`; ignores `tradition.cam`, tradition `rules`, drawback `rules`. Preset traditions validate wrong CAM — Blood Magic (`cam fixed [con]`) wrongly permits int/wis/cha; Demonology (`highest [cha,con]`) wrongly permits int/wis | V68 / T109 |
| B20 | 2026-06-18 | No `selectionFromTradition` hydrator: `buildTraditionState({traditionId})` loads tradition `choices`/`choiceSelections` but not its `drawbacks`/`boons` arrays; a preset tradition cannot be validated/loaded without manually re-passing every ref | V67 / T109 |
| B21 | 2026-06-18 | `selectedChoiceDrawbackValue` sums `addsDrawbackValue` across all selected choices incl. boon/sphere-drawback choices into general boon currency; only general drawbacks fund boons | T109 |
| B22 | 2026-06-18 | CAM rule `mode` (`if-higher-than-base` \| `always` \| `fixed` \| `highest`) never read in `applyCamRule`; Con allowed unconditionally vs source rule "only if higher than base CAM" | V68 / T109 |
| B23 | 2026-07-06 | T110/T111 marked `x` while inline `.talent-header` reimpl survived in `[sphere]/index.astro` talent list, `TraitCatalogSection.astro`, `search/index.astro` client JS — parity gate checked pages, not grep for primitive | V70 / T112 |
| B24 | 2026-07-07 | Feat category validation scripts crashed on CI due to missing external Wikidot archive directory | V73 |
| B25 | 2026-08-28 | New route-link audit helper exceeded the Fallow complexity gate and stopped the build before route verification | V63 |
| B26 | 2026-08-28 | Collision-aware sphere rendering and archetype metadata formatting introduced Fallow complexity findings during the audit build | V63 |
| B27 | 2026-08-28 | Authoritative fragment checking exposed migrated base markers beside headings and unresolved casting references rendered as dead anchors | V76 |
| B28 | 2026-08-28 | New audit-script refactor missed repository formatter layout and stopped build during lint | V63 |
| B29 | 2026-08-28 | Route audit found three generated TOC anchors for base markers whose migrated source used inline or apostrophe forms outside marker normalization | V76 |
| B30 | 2026-08-28 | Chrome default root View Transition uses additive `plus-lighter` compositing; different route backgrounds briefly wash together and resemble FOUC | V79 — normalize root compositing; browser transition probe |
| B31 | 2026-08-31 | Worktree checkout without Git LFS left tracked image pointers; Astro attempted image metadata on pointer text | V80 — pre-build asset integrity check; `git lfs pull` remediation |
| B32 | 2026-08-31 | Lazy tag-detail tails omitted system metadata, interpolated fetched values unescaped, and left observer/fetch work alive across View Transitions | V77,V81 — include system in the tail contract; escape HTML; abort and disconnect on swap |
| B33 | 2026-08-31 | Detached PR checkout hid base ref; Fallow auto-detection exited 2 during Lighthouse build | V82 — fetch-depth 0 and set FALLOW_AUDIT_BASE=origin/${GITHUB_BASE_REF:-main} |
| B34 | 2026-08-31 | LHCI FallbackServer mounted `dist` at `/` while Astro emitted `/spheres-wiki/` assets, so CSS returned HTML and mobile CLS was falsely attributed to the static sidebar | V83 / T123 |
| B35 | 2026-09-01 | Once Lighthouse reached the real Astro Preview, the casting-traditions page exceeded mobile FCP/LCP/TBT budgets because inactive tab bodies and Builder data were still embedded in the initial document | V84 / T124 |
| B36 | 2026-09-18 | Eager oversized SVG raster inventory + 71650B hero blocked LCP. Native lazy alone passed locally but CI still 3317/3164ms. Full-resolution q75 hero → 16440B; measured home LCP 2121/2261ms; latest CI pending. V19 audit registered zero checks from runtime-assigned frontmatter; path-derived registration now runs 62 | V19,V76,V78,V91; T125 |
| B37 | 2026-10-03 | Same-name Curse/Bulwark rules collapsed via false `dualSphere`; name-only prerequisite lookup ignored sphere and nested qualifier | V85 / T126 — distinct content IDs, scoped lookup, compatibility redirects, real-content regression checks |
| B38 | 2026-10-03 | Implicit runner browser selection + launch outside report cleanup → startup timeout leaves no diagnostics; exact runner failure cause unproven | V86 / T127 — explicit compatible Chrome, report finalization covers startup |
| B39 | 2026-10-03 | Pages build independent of browser/Lighthouse workflow → failed browser-check SHA published | V87 / T128 — checks before artifact upload in same build job |
| B40 | 2026-10-03 | Deferred initial browse ran after user query; debounce delayed request invalidation (#16) | V88 / T129 — cancel and guard idle callbacks; invalidate at intent time |
| B41 | 2026-10-03 | Feat facets derived from 300-row SSR slice, omitting tail-only values (#17) | V89 / T130 — derive facets from full corpus |
| B42 | 2026-10-03 | Search capped global handles at 500 before filters; spell+Guile showed 28 of 118 indexed matches (#38) | V90 / T131 — native metadata facets before 40-result detail fetches |
| B43 | 2026-12-12 | Archetype swapper compared features of one archetype against each other (24 class-page selections showed a conflict and applied nothing); second replacement of a base feature and `alters` beside `replaces` were lost; table labels came from id slugs (stale labels and links); replacing `.toc-list` orphaned the scroll-spy | V45,V47,V52,V57 — rules in `src/lib/archetypeSwap*.ts` with real-content tests; sidebar rebuilds `tocEngine` on `TOC_REFRESH_EVENT` |
