# Architecture Modularization Plan — Three-Layer Core, PF1e, and Site Split

> **Status:** January 2027 modularization gate (Gates 1–4) **Complete**. Option A is finished inside `src/` (`src/core/`, `src/pf1e/`, `src/spheres/`, zero legacy directories); keep CSS migration on a separate track and promote to external packages when launching Partner Wiki #1 (see [partner-system-wikis.md](./partner-system-wikis.md)).

## Goal

Separate Spheres Wiki's flat `src/` codebase into three explicit layers connected only through narrow, typed public APIs:

1. **`@spheres-wiki/core` (`src/core/`)** — RPG-agnostic static wiki engine (layouts, cards, browse tables, TOC, Pagefind search, theme system, shared `.spheres.wiki` UI preferences, OGL generator, cross-wiki markdown links, and core validators).
2. **`@spheres-wiki/pf1e` (`src/pf1e/`)** — Shared Pathfinder 1e toolkit (classes, BAB/save math, `ClassProgressionTable`, `ArchetypeSwapper`, favored class bonuses, feats, magic items, tags, and `_book.yaml` provenance). Designed to power Spheres Wiki, Kineticist Wiki, Arcforge Wiki, and a potential future full PF1e wiki rivaling Archives of Nethys's UX.
3. **Site layer (`src/spheres/`, `src/pages/`, `src/config/`)** — Site-specific configuration, subsystem schemas (`sphere`, `talent`, `drawback`, `boon`, `tradition`), Power edition rules, custom builders, content, and hero art.

---

## Staging Strategy: Option A First, Option B Later

- **Option A (first):** Reorganize inside `src/` (`src/core/`, `src/pf1e/`, `src/spheres/`) with automated import-boundary enforcement (`core` imports nothing from `pf1e` or `spheres`; `pf1e` imports nothing from `spheres`). Preserves a single `tsconfig.json`, `astro check`, Vitest, `classify-ci-changes.mjs`, and `deploy.yml` while proving every public API contract against the live site.
- **Option B (when Partner Wiki #1 starts):** Promote `src/core/` and `src/pf1e/` to Bun workspace packages (`packages/core`, `packages/pf1e`) or published npm/GitHub packages with explicit subpath `exports` and `"sideEffects": false`.
- **Timing relative to January `v1.0.0`:** All original P0 and P1 items in [january-release-plan.md](./january-release-plan.md) are complete, so **Option A (Gates 1–4)** is promoted to the new January `v1.0.0` release gate. Keep the CSS migration separate from Gates 1–4, and keep Option B (external workspaces/packages) deferred until Partner Wiki #1 starts.

---

## Six Standard Public API Contracts

All cross-layer interaction must pass through these six contracts. Direct imports across layer internals are forbidden.

### 1. `WikiConfig` (`virtual:wiki-config/theme` + `virtual:wiki-config/site`) & Layout Slots

Replaces static imports of `src/config/site.ts` across 30+ files and hardcoded `power | might | guile | champ` accents in `src/config/themes.ts`, `src/lib/themeSynth.ts`, `src/lib/themeRuntime.ts`, `src/lib/colorPareto.ts`, `src/components/ThemeBuilder.astro`, and `src/layouts/Base.astro`.

- **`virtual:wiki-config/theme`** (tiny client-safe bundle): `storagePrefix`, `defaultLightTheme`, `defaultDarkTheme`, `systemAccents` (`{ id, cssKey, label, cssVar, hueWindow?, linkedToken? }[]`), and built-in theme recipes. Keeps `Base.astro`'s synchronous `<head>` / `astro:after-swap` View Transition bootstrap small and free of full site descriptions.
- **`virtual:wiki-config/site`** (SSR/SSG metadata): `title`, `origin`, `defaultDescription`, `headerNav`, `footer`, `systems`, `networkSites`, and `searchPlaceholder`. Keep the backing `wiki.config.ts` as plain TypeScript so Vitest and Node scripts can import it directly.
- **Astro layout slots:** Replace hardcoded site chrome with slots on core components (`brand-mark` and `nav-extra` on `SiteHeader`, `sidebar-top` on `Sidebar`, `header-after-title` on `ArticlePage`, `header-extra` on `EntryDetailPage`, `actions` on `EntryCard`, and `head-bootstrap` on `Base`).

### 2. `EntryTypeDef` / `WikiPlugin` (Composable Schema, Resolver & Markdown Linker)

Replaces the closed 14-type union in `src/content.config.ts`, chained path resolvers in `src/lib/inferFromPath.ts`, fixed 13-map `ResolvedMaps` in `src/lib/resolveEntries.ts`, hardcoded `RELATIONSHIP_REWRITERS` in `src/lib/entryIdentity.ts`, and `ENTRY_URL_BUILDERS` in `src/lib/entryDatabase.ts`.

- **`createEntrySchema(variants)`** in `core` composes built-in `article` and `tag` schemas with registered `pf1e` (`class`, `class-feature`, `class-trait`, `archetype`, `archetype-feature`, `feat`, `magic-item`, plus future AoN types like `spell`, `race`, `monster`, `equipment`) and site variants (`sphere`, `talent`, `drawback`, `boon`, `tradition`).
- Each `EntryTypeDef` provides: `type`, `schema`, `inferFromPath`, `urlOf`, and optional `rewriteRelationships`, `recordComparator`, `enrichEntry`, `autoTags`, and `postResolve` hooks.
- **`remarkEntryLinks` & `entryDatabase`:** Drive `@type:id` parsing from registered types and aliases, move prerequisite auto-linking into optional `linkTextPasses`, and accept external `link-index.json` manifests so partner wikis emit verified `https://spheres.wiki/...` cross-links.
- **Astro 7 invariants to preserve:**
  - Sites pass Vite `import.meta.glob` maps and `getCollection` into `core` loaders (Vite globs cannot run inside `node_modules`).
  - Keep `entryDatabase` independent of `resolveEntries()` because `resolveEntries()` awaits `getCollection()`, which awaits `spheresLoader.load()`, which invokes `remarkEntryLinks` → `entryDatabase`.

### 3. `EntryPolicy` & Split Preferences (`preferences-ui`, `preferences-dom`, Site Plugins)

Splits `src/lib/contentPreferences.ts` and removes direct `PowerEdition` / `editionCounterparts` imports from PF1e components (`ClassFeatureBlock`, `TraitCatalogSection`, `ClassRoster`, `FavoredClassBonuses`, `MagicItemArticleCatalog`, `EntryDetailPage`).

- **`core/preferences-ui`:** Universal display state (`theme`, `contentScale`, `cardView`), shareable across `*.spheres.wiki` via one minimal first-party cookie (`Domain=.spheres.wiki; Path=/; SameSite=Lax; Secure`).
- **`core/preferences-dom`:** Generic `[data-pref-system][data-pref-provenance]` DOM/TOC filter engine with registered container-hiding rules and token evaluators.
- **`pf1e` provenance:** Per-subdomain `localStorage` filters for `hiddenPublishers`, `showAprilFools`, and `Paizo` core-book exemption.
- **`spheres` plugin:** `powerEdition` (`polished | ultimate | original`), `DRS_PUBLISHER_SLUG`, `superseded:polished`, and `showUnverifiedImports` injected via `EntryPolicy` (`editionOf`, `canAttach`, `classifyProvenance`, `isSuperseded`).

### 4. `ClassProgressionProvider` & Additive PF1e Registries

Makes `src/pf1e/` reusable across Spheres, Kineticist, Arcforge, and a full PF1e wiki without Spheres-only fields on `ClassEntry`.

- **Pure PF1e math in `pf1e`:** `computeBAB`, `computeSave`, `formatBAB`, `formatSave`, `isPrestigeClass`, `parseClassTable`, `buildFeaturesByLevel`, `ClassProgressionTable`, and `ArchetypeSwapper`.
- **`ClassProgressionProvider`:** Site-supplied plugin returning extra progression headers, cell HTML, and tooltips per class and level:
  - *Spheres:* `Caster Level`, `Magic Talents (+2)`, `Spell Pool (CAM)`.
  - *Kineticist:* `Burn`, `Elemental Overflow`, `Wild Talents`.
  - *Full PF1e:* Vancian `Spells per Day (0th–9th)` and `Spells Known`.
- **Config-driven class routing & browse columns:** Replace `pf1e` carrier special-casing with a `routableClasses` system flag; move hardcoded `APEX_SHIFTER_TRAIT_IDS` and `PROTEAN_FEAT_IDS` (`[archetype].astro`) into generic `associatedTraits` / `associatedFeats` frontmatter; split `MAGIC_ITEM_CATEGORIES`, `BONUS_PRICING_TRACKS`, and `formatMagicItemBody` stat regexes into PF1e defaults plus additive site extensions.

### 5. `EntryKindRegistry`, `SearchClientConfig` & Generalized Catalog Hub

Eliminates 6-way entry-kind duplication across `searchManifest.ts` (19 `SYSTEMS` references), `searchData.ts`, `headerSearchClient.ts`, `tagBrowse.ts`, `tagDetail.ts`, and `pagesIndex.ts`.

- **Build-time `EntryKindRegistry`:** One array of `EntryKindDescriptor` objects drives `/search/data.json`, `/tags/`, `/pages/`, and `BrowseTable` with zero `SYSTEMS` imports.
- **Client `SearchClientConfig`:** Serializable metadata for systems, entry kinds, facets, and ranking boosts consumed by `searchClient` and `quickSearch`.
- **Core Catalog Hub:** Generalize `src/lib/spherePageClient.ts` (already free of `SYSTEMS` imports) and `SphereWorkbench.astro` by renaming `data-sphere-*` attributes to `data-catalog-*` so Spheres, Kineticist elements, PF1e spell schools, and bloodlines share one hub engine. Keep child `EntryCard` `data-pagefind-weight="0.5"` so hub pages do not outrank detail pages.

### 6. Subpath Entrypoints & Automated Boundary Enforcement

- **No fat barrel `index.ts` files:** `themeSynth.ts` (1,324 lines), `colorPareto.ts` (1,060 lines), and `colorMath.ts` (364 lines) are isolated to `/preferences/` to stay under Vite's strict `200 KB` chunk limit. Expose narrow ESM subpath entrypoints (such as `core/layout`, `core/preferences-ui`, `core/browse`, `core/search`) with `"sideEffects": false`.
- **Automated layer enforcement:** Enforce `core` ⊥ `pf1e`/`spheres` and `pf1e` ⊥ `spheres` across both `.ts` and `.astro` files using Fallow `boundaries` (plus `mixed-client-server-barrel` and `circular-dependencies`) and/or `scripts/check-idioms.mjs`. Do not rely on Biome alone while `.astro` files remain excluded in `biome.json`.

---

## Three High-Priority Efficiency Fixes (Required for AoN-Scale PF1e)

The scouts surfaced three performance bottlenecks that currently pass under Spheres' size (~18k entries) but are inefficient today and will break a full PF1e wiki:

1. **Split `quick-manifest.json` from `/search/data.json` and lazy-load thumbnails:** `src/lib/quickSearch.ts` currently fetches the entire `/search/data.json` manifest (up to 3.2 MB) and linearly scans every entry on every keystroke, while eagerly globbing `../assets/class-images/*.png` into the global header JS chunk. Keep `quick-manifest.json` small (hubs + manifest-only items), rely on Pagefind's chunked index for full search, and resolve thumbnails lazily from manifest URLs.
2. **Eliminate global `<template>` icon injection in `Base.astro`:** `Base.astro` embeds `SphereIconTemplates.astro` (every sphere icon) into every rendered HTML route. Load icons lazily or per route so hundreds of PF1e schools, bloodlines, or deities never bloat HTML payloads.
3. **Move coarse preference filters into native Pagefind filters:** `src/lib/searchClient.ts` currently fetches Pagefind result chunks in 40-item loops and discards hidden publishers/editions client-side. Emitting coarse visibility buckets as native Pagefind filters avoids pulling discarded chunks and produces accurate counts.

---

## CSS Architecture Decision (Separate Track After Gates 1–4)

`src/styles/global.css` (~5,300 lines) currently couples base layout, 21 `:root[data-theme=...]` blocks, hardcoded `--clr-power/might/guile/champ` accents, and order-sensitive `@media` overrides. **Keep CSS migration separate from Gates 1–4** so visual diffs stay isolated from JS/Astro structural refactors. Two viable paths exist for the follow-up CSS track:

- **Option 1 — Modular Vanilla CSS with native `@layer` + Astro scoped styles (lowest risk):**
  Split `global.css` into explicit cascade layers (`@layer reset, tokens, base, components, utilities, overrides`), generate system-accent CSS rules from `wiki.config.ts`, and keep LightningCSS + zero new framework dependencies. Preserves the 21-theme runtime customizer (`ThemeBuilder`), `--clr-ns` cascading, `designTokens.test.ts`, and small CSS payloads without rewriting ~100 templates.
- **Option 2 — Tailwind CSS v4 (CSS-first `@theme`):**
  Tailwind v4 uses CSS custom properties natively (`@theme`), compiles via LightningCSS/Vite, eliminates `@media` cascade ordering bugs via utilities, and speeds up building new partner sites and tools (such as the Kineticist builder). Trade-off: migrating 5,300 lines of custom semantic classes (`.talent-header`, `.accent-card`, `.browse-table`, custom theme tokens, prose typography) is a large separate refactor and should not be mixed into the same PRs as the JS/Astro layer moves. If chosen, adopt Tailwind v4 for **new** core/partner components and migrate legacy stylesheets incrementally via `@layer` isolation.

---

## Validator & Tooling Split

| Layer | Validators & Scripts |
| --- | --- |
| **`core`** | `check-assets.mjs`, `check-links.mjs` (parameterize `ORIGIN` + `BASE_PATH`), `check-identity-collisions.mjs` (engine), generic runner shells for `validate.mjs`, `check-idioms.mjs`, `check-toc.mjs`, `check-content-routes.mjs`, and `check-performance.mjs` |
| **`pf1e`** | `scripts/lib/class-table-validation.mjs`, `check-archetype-metadata.mjs`, PF1e tag/route/TOC rules |
| **`spheres`** | `check-cross-sphere.mjs`, `check-base-abilities.mjs`, `check-feat-category-tags.mjs`, `check-feat-category-membership.mjs`, Spheres budgets and edition checks |

---

## Incremental Gate Sequence

Gates 1–4 are the January `v1.0.0` modularization gate; Phase 5 runs post-launch when Partner Wiki #1 begins. Each PR keeps `bun run build` green without breaking `spheres.wiki`:

1. **Gate 1 — Boundary guards & interface seams (no file moves) — Complete:** Configured Fallow `boundaries` (`core` ⊥ `pf1e`/`spheres`/`site-config`; `pf1e` ⊥ `spheres`/`site-config`) plus `scripts/lib/layer-boundaries.mjs` in `check-idioms.mjs`, parameterized `check-links.mjs` and `check-performance.mjs`, and wired `WikiConfig` (`virtual:wiki-config/*`), `EntryTypeDef`/`WikiPlugin`, `EntryPolicy`, `ClassProgressionProvider`, and `EntryKindRegistry`/`SearchClientConfig`.
2. **Gate 2 — Extract `src/core/` & fix the 3 search/icon bottlenecks — Complete:** Extracted 20 pure utilities, 16 domain-agnostic UI primitives (`EntryCard`, `TagBadge`, `BrowseControls`, TOC/MobileToc, `SectionHeading`, `Breadcrumb`, `PagefindMetadata`, `ErrataNotice`, `InfoTooltip`, `StoreCarousel`, `ScrollToTop`), split universal UI preferences (`src/core/lib/preferencesUi.ts`), and generalized the Catalog Hub client (`src/core/lib/catalogHubClient.ts`) into `src/core/` behind narrow subpath imports, and landed all three AoN-scale efficiency fixes (`/search/quick-manifest.json` + lazy thumbnails without eager class-image globbing in `quickSearch.ts`, removed global `SphereIconTemplates.astro` `<template>` injection from `Base.astro`, and native Pagefind compound visibility filtering across `publisher`, `aprilFools`, `edition`, and `superseded`).
2.5. **Gate 2.5 — Core theme engine, markdown plugins, browse primitives, and shell components — Complete:** Moved all `8` theme modules into `src/core/theme/` and `ThemeSwitcher`/`ThemePresetPicker`/`ThemeBuilder` into `src/core/components/` driven by `virtual:wiki-config/theme` (preserving `/preferences/` isolation for `themeSynth` and `colorPareto`). Moved `7` pure remark/rehype/summary modules, core browse primitives (`browseColumns`, `browseRow`, `browseFilter`, `jumpScrubber`, `BrowseCell`, `DetailTooltipButton`), and shell components (`TabNav`, `SiteFooter`, `ContactCard`, `EntryCardList`) into `src/core/`.
3. **Gate 3 — Extract `src/pf1e/` & formalize archetype swap invariants (`#279`) — Complete:** Extracted `src/pf1e/types.ts`, `classProgression`, `archetypeSwap*`, `specialFeatureLink`, `ogl`, `magicItemBonusPricing`, `ClassProgressionTable`, `ClassInfoBlock`, and decoupled `ClassRoster` into `src/pf1e/`, moved Spheres caster formulas into `src/spheres/classProgressionProvider.ts`, added `routableClasses` (`isRoutableClassSystem`), replaced hardcoded `APEX_SHIFTER_TRAIT_IDS`/`PROTEAN_FEAT_IDS` with generic `associatedTraits`/`associatedFeats` frontmatter, tightened `PF1E_FORBIDDEN_LAYERS` to reject `pf1e -> legacy`, and added the formal archetype swap invariant verifier (`src/pf1e/lib/archetypeSwapInvariants.ts`) proving algebraic invariants across the full live class corpus.
4. **Gate 4 — Isolate `src/spheres/`, invert content loaders, slot core layouts, and add blocking formal verifiers (`#277`, `#278`, `#280`, `#281`) — Complete:** Replaced `resolveEntries()` / `ResolvedMaps` with plugin-driven `CoreEntryStore` (`corePlugin`, `pf1ePlugin`, `spheresPlugin`), injected `getCollection`/`import.meta.glob` and `contentDir` from `src/spheres/`, slotted `Base`/`WikiPage`/`ArticlePage`/`EntryDetailPage` (`extraEarlyBootScripts`, `CoreSvgSprite` + `SpheresSvgSprite`), replaced `searchData.ts` with `EntryKindDescriptor` + `SearchClientConfig`, partitioned all remaining legacy files into `src/core/`, `src/pf1e/`, and `src/spheres/`, deleted and forbade `src/lib/`, `src/components/`, and `src/layouts/` (`no-legacy-directories`), updated CI change classification and idiom scans, and added blocking formal verifiers `#277`, `#278`, `#280`, and `#281`. Verified with 0 equivalence mismatches against the Gate 3 baseline.
5. **Phase 5 (post-v1.0.0) — Workspace/package extraction (when starting `kineticist.spheres.wiki`):** Promote `src/core/` and `src/pf1e/` to `@spheres-wiki/core` and `@spheres-wiki/pf1e` with subpath `exports`, per-package `tsconfig.json`, and updated `.fallowrc.json` (`publicPackages`), `vitest.config.ts`, `classify-ci-changes.mjs`, and `deploy.yml`.

### January Gate Exit Criteria

- Zero Fallow `boundaries`, `circular-dependencies`, or `mixed-client-server-barrel` violations across `.ts` and `.astro`.
- Zero `SYSTEMS`, `"power"|"might"|"guile"|"champions"`, or `PowerEdition` references inside `src/core/` or `src/pf1e/`.
- Zero `astro:content` or `/src/content/` references inside `src/core/`.
- Full `bun run build` green (Vitest, Biome, `check-idioms`, `fallow-audit`, `astro check`, Pagefind, route/link/TOC/performance budgets, and 200 KB Vite chunk limit).
