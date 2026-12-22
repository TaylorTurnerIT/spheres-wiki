# Spheres Wiki — January 2027 Public Release Plan

**Baseline:** Includes PRs `#246`–`#258` on `origin/main` plus stacked PRs `#259` and `#260` (`fix/wikidot-mismatch-burndown` -> `fix/wikidot-minor-fixes`)  
**Audit date:** 2026-12-13  
**Target release:** January 2027 public launch on `https://spheres.wiki`

---

## Confirmed Launch Decisions

1. **Launch domain (`https://spheres.wiki` — completed):** The site is migrated to custom root domain `https://spheres.wiki` at root base path `/` via PRs `#247` and `#250` (`SITE_ORIGIN = "https://spheres.wiki"`, `astro.config.mjs` `base: "/"`).
2. **Wikidot continuity and permissions:** Spheres Wiki is the direct continuation of the legacy Drop Dead Studios Spheres of Power Wikidot site. Existing Product Identity (`Skybourne`, `Faerie`, Lost Spheres proper names) and publisher logo permissions carry over without needing new legal clearances.
3. **Contact email (`admin@spheres.wiki` — forwarding active):** `admin@spheres.wiki` forwarding rule is live, rendered behind `ScrapeProof.astro` on `/contact/`, and referenced on `/privacy/` for `SPEC V13`.
4. **Automatic OGL Section 15 notices:** Each commercial book stores its verbatim OGL Section 15 copyright notice in `_book.yaml` (`oglNotice`), `/legal/` renders missing notices automatically, and `tests/lib/book-yaml.test.ts` fails if any live commercial book lacks coverage in either `legal.md` or `oglNotice`.
5. **Credential remediation (completed on `origin`):** `scripts/download_missing_covers.py` previously exposed DriveThruRPG account cookies and a customer JWT in historical git history. The script has been rewritten without cookies, credentials were rotated, and `git filter-repo --path scripts/download_missing_covers.py --invert-paths --force` surgically removed ONLY that file's history from `origin` (preserving all other commit history). Remaining local clones (for example `/Users/taylor/Projects/spheres-wiki`) should sync with `git fetch --all --prune && git reset --hard origin/main`.

---

## Security Purge Status

The credential rotation and surgical git history purge are **complete on `origin`**:

1. **DriveThruRPG credentials rotated:** Account password changed and old cookie sessions invalidated.
2. **Surgical history purge applied (`origin/main` at `af74d301e`):** `git filter-repo --path scripts/download_missing_covers.py --invert-paths --force` removed only the leaked script history across remote branches while keeping all remaining commit history (`1006` commits on `main`). `git log --oneline -S "phnx_auth_cookie"` and `git log --oneline -- scripts/download_missing_covers.py` return zero matches.
3. **Sync local checkouts:** Any local clone checked out prior to the purge should update via `git fetch && git reset --hard origin/main` instead of merging old history.

---

## Prioritized Release Checklist

Items marked `[x]` are targeted for the initial P0 remediation pass on `t3/pre-release-audit`. Unchecked items remain queued before the January launch cutover.

### P0 — Release Blockers

#### Security & Exposed Credentials
- [x] **[COMPLETED]** Rotate DriveThruRPG password, revoke sessions, and surgically purge `scripts/download_missing_covers.py` history from `origin` (rebased cleanly onto `af74d301e`; any stale local clones must `git fetch && git reset --hard origin/main`).
- [x] **Remove hardcoded DriveThruRPG `COOKIE` from `scripts/download_missing_covers.py`:** Replace cookie-authenticated HTML scraping with DriveThruRPG's public REST API (`https://api.drivethrurpg.com/api/vBeta/products/{id}`) and CloudFront WebP assets (no login cookie required). Downloaded `71` DriveThruRPG-hosted covers across two runs (`30` + `41`), added `4` commercial covers (`high-magic-handbook`, `pathfinder-core-rulebook`, `pathfinder-ultimate-magic`, `treasures-of-the-spheres-weapons-and-tools`) manually, and downloaded all `9` PR `#254` backfill covers (`check-assets.mjs` passed across `241` files; `0` commercial books missing covers, while community entry `spheres-of-power-wiki` intentionally keeps placeholder artwork).
- [x] **Fix reflected DOM XSS via `?cam=` in Casting Tradition Builder (`src/pages/power/casting-traditions/index.astro`, `src/lib/castingTraditions/builderHelpers.ts`):** Validate `cam` against `str | dex | con | int | wis | cha` via `parseValidCam()` in `loadFromUrl()`, `loadSavedTradition()`, and `importCatalog()`, and escape `selCam` and diagnostic messages before `innerHTML`.
- [x] **Fix persistent DOM XSS via imported tradition JSON / `localStorage` (`src/pages/power/casting-traditions/index.astro`):** Validate imported tradition schemas and replace `sel.innerHTML` option template interpolation in `populateSavedDropdown()`, `populateSphereFilter()`, and `populateTraditionDropdown()` with `document.createElement("option")` + `.value`/`.textContent`.

#### Legal, Privacy & Pre-Launch Surfaces
- [x] **Automate OGL Section 15 coverage for all 16 missing commercial books:** Add `oglNotice` support in `BookMeta`, `src/lib/ogl.ts`, `src/pages/legal/index.astro`, and `tests/lib/book-yaml.test.ts`; populate verbatim notices from `legal:start.txt` for `spheres-of-origin` and `barons-imposing-mausoleum`, and query DriveThruRPG product metadata (`api/vBeta/products/{id}`) for the remaining 14 books (`conjurers-handbook`, `highlanders-handbook`, `spheres-apocrypha-light-talents`, `spheres-apocrypha-tandem-talents`, and the 10 Diamond Recreational Studios books).
  - *Follow-up check:* Cross-check the 14 DriveThruRPG-derived `oglNotice` strings against each PDF's printed Section 15 page when convenient to confirm co-author credits match exact print text.
- [x] **Remove global `BETA VERSION` toast (`src/layouts/WikiPage.astro`):** Stop rendering `<BetaToast />` on every page and clean up unused toast components/storage documentation.
- [x] **Remove literal `(placeholder)` text in `src/content/diamond-polished-spheres-dark-sphere/power/articles/drs-traits.md`:** Remove empty `### Combat` and `### Faith` placeholder sections while keeping populated traits under `### Magic`, `### Region`, and `### Social`.
- [x] **Fix `privacy.md` and `/contact/` (`SPEC V13`/`V14`):** Remove the deleted `spheres-wiki:casting-tradition-builder` and toast storage rows from `privacy.md`, and add `admin@spheres.wiki` via `ScrapeProof.astro` on `/contact/` and reference it on `/privacy/`.

#### Core UX & Accessibility
- [x] **Fix broken `"See all results"` URL (`src/lib/headerSearchClient.ts:412`):** Change `url(\`search/?q=...\`)` to `url(\`/search/?q=...\`)` so quick-search footer links never produce `/spheres-wikisearch/?q=...` 404s.
- [x] **Fix deferred tab fetch failures and intra-page `#anchor` tab switching (`src/lib/tabbedContentClient.ts`, `src/pages/power/casting-traditions/index.astro`):** Render accessible error + Retry banners on deferred-tab and Builder `builder-data.json` load failures, add `hashchange` and `a[href^="#"]` delegation so cross-tab anchors switch and hydrate the target tab before scrolling, remove the `100ms` timer race, and re-run `applyDomPreferenceFilters()` after tab TOC injection.
- [x] **Fix default `light` theme `--clr-cta` WCAG AA contrast (`src/config/themes.ts`, `tests/lib/designTokens.test.ts`):** Darken `light` `--clr-cta` so `.shop-btn` and `.bcl-boon` achieve `>= 4.5:1` contrast, and enforce `--clr-cta` + 12% tint contrast in `designTokens.test.ts`.
- [x] **Fix interactive links inside `<summary>` (`src/components/EntryCard.astro`, `src/styles/global.css`) and unlabeled Builder controls (`src/pages/power/casting-traditions/index.astro`):** Keep `<TagBadge asSpan={collapsible}>` non-interactive inside `<summary>`, move `.entry-header-detail-link` outside `<details>` inside an `.entry-card-shell`, add `<label>`/`aria-label` on all Builder inputs/buttons, and move `.bcl-anchor` outside `<label>`.

#### Content Accuracy & Local Test Gate
- [x] **Fix local `bun run test` failure (`tests/lib/parsePolishedDark.test.ts:386`):** Reconcile `scripts/parse-polished-dark.mjs` with the intentional removal of the duplicate italic tagline in `dark.md` (`35d1bc8ab`) so `bun run test` passes with or without the local Wikidot archive.
- [x] **Verify `divine-talents.md` (`src/content/__built-in__/champions/articles/divine-talents.md`):** Confirmed commit `#243` (`667e2c531`) restored `Special Thanks`, `About`, general rules, `Giving Deific Talents To Characters`, and character/plot examples from `divine-talents.txt`.
- [x] **Verify sampled Wikidot truncations and edition splits:** Confirmed `#243` repaired `detect-thoughts.md`, `technomancy.md`, `wild-magic-technomancy.md`, `corp-criadhach.md`, and Equipment talent `Associated Feat:` paragraphs (`two-handed-combat`, `cavalry-ready`, `goblin-heritage`, `two-handed-master`); verified `aggravating-vegetation.md`, `air-ball.md`, `bardic-magic.md`, and `addled.md` accurately match their Original vs Ultimate SoP editions in the Wikidot archive.
- [x] **Complete remaining Wikidot mismatch burndown (`docs/entry-validation-report.md`):** PRs `#259` and `#260` auto-discovered all `2,642` Wikidot archive `.txt` files (`1,234` ported, `0` partial, `0` missing, `41` meta, `1,367` out-of-scope; `0` open actionable queues), fixed all remaining repo/converter defects (including 5 Bucket #4 structural/link/heading defects and 2 stray EOF dividers), and hash-pinned all `156` reviewed intentional `minor-drift` items (`61` Wikidot typo/stutter fixes, `39` editorial/source citations, `32` Markdown table/layout normalizations, `15` validator slicing artifacts, `9` edition/tab alignments) in `src/config/approved-entry-drifts.json` (`0` stale approvals). Across `29,552` evaluated items on all `1,234` in-scope pages: `27,993` exact, `770` equivalent, `394` minor-drift (`238` original-Wikidot self-conflicts + `156` approved), `395` original-Wikidot self-conflict mismatches, **`0` unreviewed mismatches**, **`0` unreviewed minor-drifts**, **`0` missing**, **`0` unlocated**, and **`0` raw markup leaks**. Also restored `cecaelia.md`, `wraith-appendix.md`, Purring Feats rules, Ascendant Vanguard `Paths of Ascension`, 8 Braggart feats + 3 Braggart archetypes, 2 Barista feats, 5 `[TS:WAT]` class magic items, Author's Notes, Associated Feats, and feat-category tag rules.
  - [x] *Completed:* Auto-discovered and validated all remaining archive pages (including the `234` PR `#254` backfill pages) in `scripts/reconcile-wikidot-inventory.mjs`.

---

### P1 — High Priority (Strongly Recommended Before Launch)

1. [x] **`spheres.wiki` custom domain cutover:** Site migrated to `https://spheres.wiki` at root base path `/` via PRs `#247` and `#250`, and `admin@spheres.wiki` email forwarding is active. See [Domain Cutover Status](#sphereswiki-domain-cutover-status).
2. [x] **Search & Quick Search polish:**
   - [src/lib/searchClient.ts](/Users/taylor/.t3/worktrees/spheres-wiki/t3-86c4caa7-4731dfc5d1839e8d/src/lib/searchClient.ts): Route `drawback`, `boon`, and `tradition` type filters with 2+ char queries through `browseManifest`, clear stale `#sp-results` on error, add a Retry button, and move live announcements cleanly to `#sp-status`.
   - [src/lib/quickSearch.ts](/Users/taylor/.t3/worktrees/spheres-wiki/t3-86c4caa7-4731dfc5d1839e8d/src/lib/quickSearch.ts): Reuse `loadPagefind()`, handle offline fetch errors distinctly from `"No results found"`, debounce `input` (`180ms`), clear `.is-selected` on close, sync `aria-activedescendant`, and dismiss on `focusout`.
3. [x] **Default Polished edition & staged isolation:**
   - [src/lib/spherePage.ts](/Users/taylor/.t3/worktrees/spheres-wiki/t3-86c4caa7-4731dfc5d1839e8d/src/lib/spherePage.ts) & [src/components/SphereRelatedSections.astro](/Users/taylor/.t3/worktrees/spheres-wiki/t3-86c4caa7-4731dfc5d1839e8d/src/components/SphereRelatedSections.astro): Attach `provenance` to Dual-Sphere sibling links/cards so default Polished mode hides `superseded:polished` links cleanly.
   - [src/lib/entryDatabase.ts](/Users/taylor/.t3/worktrees/spheres-wiki/t3-86c4caa7-4731dfc5d1839e8d/src/lib/entryDatabase.ts): Prefer `polished` over `ultimate` in `EDITIONLESS_FALLBACK_ORDER` and skip `staged` books and `STAGED_SYSTEMS`.
4. **Archetype Swapper, Builder, Browse & Mobile Touch bugs:**
   - [x] *Completed via `#257` (`2eebcdaf1`):* Fixed `ArchetypeSwapper.astro` `pushState`/`popstate`, `archetypeSwapDom.ts` stale slots/TOC, `classPageClient.ts` filter reset, `[archetype].astro` meta `description`, and `archetypes/index.astro` `<button data-browse-tail-status>`.
     - [x] *Completed via `#260`:* Added the `4` minimal PF1e carrier stubs (`kineticist`, `daevic`, `guru`, `vizier` in `src/content/ultimate-spheres-of-power/pf1e/classes/`) and ported all `6` remaining Spheres archetypes (`scion`, `aeshmic`, `sipahi`, `sphere-daevic`, `sphere-guru`, `sphere-vizier`).
   - [x] [src/pages/power/casting-traditions/index.astro](/Users/taylor/.t3/worktrees/spheres-wiki/t3-86c4caa7-4731dfc5d1839e8d/src/pages/power/casting-traditions/index.astro): Route sphere-drawback Fix button clicks to `selSphereDrawbacks`, update checklists in place without wiping focus on toggles/renders, and preserve `traditionId`/`choices` across preset load/save/reset.
   - [x] [src/lib/globalTooltipClient.ts](/Users/taylor/.t3/worktrees/spheres-wiki/t3-86c4caa7-4731dfc5d1839e8d/src/lib/globalTooltipClient.ts) & [src/pages/preferences/index.astro](/Users/taylor/.t3/worktrees/spheres-wiki/t3-86c4caa7-4731dfc5d1839e8d/src/pages/preferences/index.astro): Dismiss tooltips on outside `pointerdown` on touch devices, and block capture-phase `.info-tooltip` clicks inside `.pref-segmented` labels from toggling radio buttons.
   - [x] [src/lib/browseFilterClient.ts](/Users/taylor/.t3/worktrees/spheres-wiki/t3-86c4caa7-4731dfc5d1839e8d/src/lib/browseFilterClient.ts) & [src/lib/spherePageClient.ts](/Users/taylor/.t3/worktrees/spheres-wiki/t3-86c4caa7-4731dfc5d1839e8d/src/lib/spherePageClient.ts): Convert tail retry `<p>` into `<button type="button">` (on `/feats/`, `/magic-items/`, `/tags/[tag]/`), report `search-text.json` load failures, pre-filter tail chunks before insertion, and display preference-specific empty states when `eligible === 0`.
5. [x] **SEO, Navigation, Print & View Transition polish:**
   - Added `public/og-image.png` (`1200x630`), `public/apple-touch-icon.png` (`180x180`), and `og:image`/`twitter:card=summary_large_image` tags in [src/layouts/Base.astro](/Users/taylor/.t3/worktrees/spheres-wiki/t3-86c4caa7-4731dfc5d1839e8d/src/layouts/Base.astro).
   - Passed unique `description` props on `[class].astro` (with `/contact/` already covered and `[archetype].astro` tracked on sibling branch).
   - Restored `Prestige Classes` discoverability and `<nav>` semantics on [src/pages/pages/index.astro](/Users/taylor/.t3/worktrees/spheres-wiki/t3-86c4caa7-4731dfc5d1839e8d/src/pages/pages/index.astro).
   - Fixed ARIA on `quickSearch.ts`, `searchClient.ts`, `TabbedContent.astro` (`aria-label`, `type="button"`), and `Breadcrumb.astro` (`aria-current="page"`, `aria-hidden="true"` separators).
   - Completed end-of-file `@media print` in [src/styles/global.css](/Users/taylor/.t3/worktrees/spheres-wiki/t3-86c4caa7-4731dfc5d1839e8d/src/styles/global.css) (`SPEC T28`) and added `background-color: var(--clr-bg)` on `html, ::view-transition`; Windows Firefox `#62` remains a manual host check.
6. [x] **Store, Branding & Content Cleanup:**
   - Grouped publishers by Official / Third-Party / Community in [src/lib/bookCuration.ts](/Users/taylor/.t3/worktrees/spheres-wiki/t3-86c4caa7-4731dfc5d1839e8d/src/lib/bookCuration.ts) and explained DRS/Ultimate restoration on `/preferences/`.
   - Passed `{ preferCover: true }` in [src/pages/store/index.astro](/Users/taylor/.t3/worktrees/spheres-wiki/t3-86c4caa7-4731dfc5d1839e8d/src/pages/store/index.astro) and hid the 2 empty 0-entry store placeholders.
   - Stripped raw DriveThruRPG affiliate URLs from headings in [src/content/spheres-of-might/might/articles/practitioner-traits.md](/Users/taylor/.t3/worktrees/spheres-wiki/t3-86c4caa7-4731dfc5d1839e8d/src/content/spheres-of-might/might/articles/practitioner-traits.md).
   - Ported all 12 missing Original Power class FCB articles (`11` in `spheres-of-power` + `wraith-fcbs.md` in `the-wraith`).
   - Updated `README.md` (`pre-release`), `package.json` (`0.9.0-rc.1`), `Base.astro` fallback title (`"Spheres Wiki"`), confirmed `@Rednal` attribution, and replaced stale `TODO.md`.
7. [x] **CI, Testing & Repo Hygiene:**
   - Expanded [tests/e2e/view-transition-smoke.mjs](/Users/taylor/.t3/worktrees/spheres-wiki/t3-86c4caa7-4731dfc5d1839e8d/tests/e2e/view-transition-smoke.mjs), added `/magic-items/` and `/store/` to `lighthouserc.json`, and wired `ux-fuzz` before `lighthouse` in `.github/workflows/deploy.yml`.
   - Reconciled [docs/performance-budget.md](/Users/taylor/.t3/worktrees/spheres-wiki/t3-86c4caa7-4731dfc5d1839e8d/docs/performance-budget.md) with [scripts/check-performance.mjs](/Users/taylor/.t3/worktrees/spheres-wiki/t3-86c4caa7-4731dfc5d1839e8d/scripts/check-performance.mjs) across HTML routes and runtime `*.json` endpoints.
   - Pinned all `.github/workflows/deploy.yml` actions to commit SHAs and added `nodejs_22` to `flake.nix`.
   - Removed the 7 obsolete repo hygiene files and rendered `tag.sphere` on `/tags/[tag]/` (`SPEC T43`).

### January Modularization Gate (Active Pre-Launch Target)

With all original P0 and P1 items above complete, internal 3-layer modularization (`src/core/` → `src/pf1e/` → `src/spheres/`) is promoted to the new January `v1.0.0` release gate. Full contracts and file inventories live in [docs/architecture-modularization.md](./architecture-modularization.md).

- [x] **Gate 1 — Layer boundaries & public API seams (no file moves):** Enabled Fallow `boundaries` (`core` ⊥ `pf1e`/`spheres`/`site-config`; `pf1e` ⊥ `spheres`/`site-config`) plus `scripts/lib/layer-boundaries.mjs` wired into `scripts/check-idioms.mjs`, parameterized `scripts/check-links.mjs` (`scripts/lib/link-checker.mjs`) and `scripts/check-performance.mjs` (`scripts/lib/performance-checker.mjs`), and added + wired the five public contracts (`WikiConfig` + `virtual:wiki-config/theme` & `virtual:wiki-config/site`, `EntryTypeDef`/`WikiPlugin`, `EntryPolicy`, `ClassProgressionProvider`, and `EntryKindRegistry`/`SearchClientConfig`).
- [x] **Gate 2 — Extract `src/core/` & fix 3 search/icon bottlenecks:** Extracted 20 pure libraries, 16 domain-agnostic UI primitives (`EntryCard`, `TagBadge`, `BrowseControls`, TOC/MobileToc, `SectionHeading`, `Breadcrumb`, `PagefindMetadata`, `ErrataNotice`, `InfoTooltip`, `StoreCarousel`, `ScrollToTop`), split universal UI preferences (`src/core/lib/preferencesUi.ts`), and generalized the Catalog Hub client (`src/core/lib/catalogHubClient.ts`) into `src/core/` behind narrow subpath imports. Shipped all three AoN-scale efficiency fixes: compact `/search/quick-manifest.json` with lazy sphere/class thumbnails (removing eager class-image bundling from `quickSearch.ts`), removed global `<SphereIconTemplates />` `<template>` injection from `Base.astro`, and emitted coarse Pagefind visibility facets (`publisher`, `aprilFools`, `edition`, `superseded`) queried natively via compound `{ none: [...] }` filters in `searchClient.ts` and `quickSearch.ts`.
- [x] **Gate 2.5 — Finish `src/core/` theme engine, markdown plugins, browse primitives, and shell components:** Extracted all `8` theme modules into `src/core/theme/` and `3` theme components (`ThemeSwitcher`, `ThemePresetPicker`, `ThemeBuilder`) into `src/core/components/` driven by `virtual:wiki-config/theme` (keeping `themeSynth`/`colorPareto` isolated to `/preferences/`). Extracted `7` pure remark/rehype/summary modules, core browse primitives (`browseColumns`, `browseRow`, `browseFilter`, `jumpScrubber`, `BrowseCell`, `DetailTooltipButton`), and shell components (`TabNav`, `SiteFooter`, `ContactCard`, `EntryCardList`) into `src/core/`.
- [x] **Gate 3 — Extract `src/pf1e/` & formalize archetype swap invariants (`#279`):** Extracted pure PF1e types (`src/pf1e/types.ts`), `classProgression`, `archetypeSwap*`, `specialFeatureLink`, `ogl`, `magicItemBonusPricing`, `ClassProgressionTable`, `ClassInfoBlock`, and decoupled `ClassRoster` into `src/pf1e/`. Moved Spheres caster formulas into `src/spheres/classProgressionProvider.ts`, added `routableClasses` system config (`isRoutableClassSystem`), moved `APEX_SHIFTER_TRAIT_IDS` and `PROTEAN_FEAT_IDS` into generic `associatedTraits`/`associatedFeats` archetype frontmatter, tightened `PF1E_FORBIDDEN_LAYERS` in `scripts/lib/layer-boundaries.mjs` to block `pf1e -> legacy`, and added `src/pf1e/lib/archetypeSwapInvariants.ts` proving symmetry, conflict-free subsets, slot uniqueness, base-feature conservation, alteration host validity, and permutation invariance across every live class in `src/content/`.
- [x] **Gate 4 — Isolate `src/spheres/`, invert content loaders, slot core layouts, and complete formal verifiers (`#277`, `#278`, `#280`, `#281`):** Shipped across 5 stacked PRs (Waves 4A–4E). Replaced `resolveEntries()` / `ResolvedMaps` with plugin-driven `CoreEntryStore` (`corePlugin`, `pf1ePlugin`, `spheresPlugin`), inverted `getCollection`/`import.meta.glob`/`contentDir` loaders out of `src/core/`, slotted `Base`/`WikiPage`/`ArticlePage`/`EntryDetailPage` with single-hash CSP `extraEarlyBootScripts`, replaced `searchData.ts` with `EntryKindDescriptor` + `SearchClientConfig`, partitioned all remaining 95 legacy files into `src/core/`, `src/pf1e/`, and `src/spheres/`, deleted `src/lib/`, `src/components/`, and `src/layouts/` (enforced by `no-legacy-directories` in `scripts/lib/layer-boundaries.mjs`), and added blocking formal verifiers `#277` (route/URL parity), `#278` (4-layer provenance lattice), `#280` (Casting Traditions post-collision closure & preference soundness), and `#281` (Errata/Patch DAG). Verified with 0 mismatches against the frozen Gate 3 equivalence baseline.
- **Explicitly deferred (separate tracks):** CSS migration (modular `@layer` vanilla CSS or Tailwind v4), Phase 5 external workspace/npm package extraction, and `#170` Partner Mini-Wikis ([docs/partner-system-wikis.md](./partner-system-wikis.md)).
- **Exit criteria:** Zero `boundaries`, `circular-dependencies`, or `mixed-client-server-barrel` findings; zero `SYSTEMS` or `PowerEdition` references in `src/core/` or `src/pf1e/`; zero `astro:content` references in `src/core/`; full `bun run build` green.

---

### P2 — Post-Launch / Nice-to-Have
- Add stronger `--clr-control-border` token for WCAG 1.4.11 `3.0:1` border contrast across themes and normalize sequential heading hierarchy (`h1 -> h2 -> h3`).
- Optimize client JSON payloads (`search/data.json` lazy load, deduplicating `bodyPlain` / precomputed `q` fields) and profile `rerenderEntries()` build time.
- Regenerate `docs/identity-collision-report.json`, wire `ErrataNotice` onto sphere/class/archetype/article routes (`T13`), commission raster art for the 6 vector-icon spheres (`V19`), tidy legacy `legal.md` duplicate entries / `http://` links, and upgrade remaining `legacy.drivethrurpg.com` URLs in `_book.yaml`.
- Parked enhancements: `#169` Build Browser, `#170` Partner Mini-Wikis, additional Polished spheres, `#209` class medallions, `#183` 3 admin FCB clarifications.

---

## `spheres.wiki` Domain Cutover Status

Domain cutover to `https://spheres.wiki` at root base path `/` was completed across `origin/main` (`#247`, `#250`) and merged into `t3/pre-release-audit`:

| Item | File / Surface | Cutover State |
| --- | --- | --- |
| 1 | `astro.config.mjs` | Updated to `site: "https://spheres.wiki"`, `siteBase = "/"` |
| 2 | `src/config/site.ts` & fallbacks (`Base.astro`, `Breadcrumb.astro`, `rss.xml.ts`, `tabs/[slug].astro`) | Shared `SITE_ORIGIN = "https://spheres.wiki"` constant in use |
| 3 | `public/robots.txt` | Updated to `Disallow: /power/casting-traditions/tabs/` and `Sitemap: https://spheres.wiki/sitemap-index.xml` |
| 4 | `.github/workflows/deploy.yml` & `lighthouserc.json` | Updated Preview health check and Lighthouse URLs to `http://127.0.0.1:4321/...` |
| 5 | `scripts/` & `tests/e2e/view-transition-smoke.mjs` | Updated `check-links.mjs`, `check-content-routes.mjs`, `image-payload.mjs`, `fuzz-ux.mjs`, and `view-transition-smoke.mjs` to `/` and `https://spheres.wiki` |
| 6 | Unit test suites (`#250` + P0/P1 tests) | Updated all root fixture assertions to `/` while preserving the explicit subpath regression test in `tests/lib/headerSearch.test.ts` |
| 7 | Email & DNS cutover | Custom domain migrated to `spheres.wiki` and `admin@spheres.wiki` forwarding rule created |
