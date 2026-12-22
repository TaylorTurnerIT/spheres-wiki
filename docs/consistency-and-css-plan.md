# Consistency & CSS Architecture Plan — Spheres Wiki & Partner Wikis

> **Status:** Validated by a 4-reviewer `gemini-4-hydrogen` (`high`) review swarm (2026-12-16). **Gate C1 Complete** (`50/50` CSS equivalence self-test, `N = 0, 2, 4, 8` accent engine, `core`/`pf1e` brand isolation, `data-contrast="high"`, `sw_ui` cookie wiring); ready for Gate C2.
> **Scope:** Cross-site design, token, component, legal (OGL), accessibility, and build-gate consistency across `spheres.wiki` and every future partner wiki (`kineticist.spheres.wiki`, `arcforge.spheres.wiki`, full PF1e wiki).
> **Prerequisite complete:** Option A modularization Gates 1–4 (`src/core/`, `src/pf1e/`, `src/spheres/`, zero legacy directories) merged on `main` (`1b4f19696`).

---

## 1. Goal & Non-Goals

### Goal
Enforce visual, structural, accessibility, legal (OGL), and performance consistency automatically through **types, AST linters, contrast proofs, and computed-style/pixel equivalence gates** — packaged so Spheres Wiki and every partner wiki inherit the exact same guarantees without copy-pasting scripts or CSS.

### Non-Goals & Strict Visual Freeze Rule
- **Zero unapproved visual changes (hard rule):** Never add, remove, relabel, or visually alter any button, label, badge, chrome element, or layout during Gates C1–C5 without asking the user first. Every structural refactor must render pixel-for-pixel identically to `origin/main` (enforced by `verify-css-equivalence.mjs`). Any intentional visual tweak (for example: `.errata-notice` color fix, `9px`/`10px` font bumps, or adding a `NetworkSwitcher` UI control in Gate C5) must be proposed explicitly and approved before implementation.
- Do **not** migrate to Tailwind CSS v4 during this track.
- Do **not** adopt Shadow DOM / Web Components for static Astro content (Astro `<slot>` + Vanilla Extract achieves the same encapsulation without SSR/FOUC friction).
- Do **not** extract external Bun workspace packages (`packages/core`, `packages/pf1e`, Option B) until Partner Wiki #1 begins; keep all modules cleanly inside `src/` and `scripts/lib/` with zero cross-layer leaks so promotion to packages is mechanical.
- Do **not** change user-visible styling unintentionally during CSS refactoring — every structural CSS gate must prove `new CSS == old CSS`.

---

## 2. Verified Codebase Baseline & Spike Evidence

### Codebase Audit (2026-12-16, `origin/main` `1b4f19696`)
- **CSS linting blind spot:** `biome.json` excludes `!**/*.astro`, leaving **`5,929` lines across `59` `.astro` `<style>` blocks** completely unlinted.
- **`!important` sprawl:** `151` total (`34` in `src/styles/global.css`, `117` in `.astro`). **`109` live in just three files fighting TomSelect** (`BrowseControls.astro`: `37`, `pages/search/index.astro`: `43`, `ArchetypeSwapper.astro`: `29`), largely because `tomSelectInit.ts:48` imports `tom-select/dist/css/tom-select.css` (which itself contains `20` `!important` rules) and four files override it independently.
- **Uncoordinated scales:** `16` distinct `z-index` literals (`-1, 0, 1, 2, 10, 20, 25, 26, 30, 40, 49, 50, 100, 1000, 9999, 10000`), `21` distinct `border-radius` values (`2px`–`12px`, `50%`, `999px`), and `164` non-token `font-size` declarations (`140` in `global.css` after theme blocks + `24` in `.astro`, including `9px` and `10px` literals violating the `12px` legibility floor in `DESIGN.md`).
- **Color & boundary leaks:** `35` hex and `7` `rgba()` literals in `global.css` outside theme blocks, `4` color literals in `.astro` `<style>`, `23` `.astro` files using `:global(...)`, `9` static inline `style="..."` attributes, and `1` file (`HomeHeroArt.astro:426-427`) branching on specific `data-theme="light-high-contrast"`/`"dark-high-contrast"` IDs instead of a generic attribute.
- **Spheres brand, 4-accent, and system leaks in `src/core/` & `src/pf1e/`:**
  - **4-accent crash in theme engine:** `colorPareto.ts:23-32,440,526-664` and `themeSynth.ts:74-83,174-196,1002-1032,1135-1143,1258` hardcode `power | might | guile | champ` accents, `ROLE_HUE_WINDOWS`, and `advChamp`/`--clr-cta: chosen.champ.hex`. Partner wikis with `N != 4` accents (`N = 0, 2, 8`) crash (`parseHex(undefined)`) or produce `NaN`/`Infinity`. `WikiSystemAccent` in `wikiConfig.ts:45-51` also omits `hueWindow`.
  - **Brand/copy/default leaks in `src/core/`:** `SiteFooter.astro:22` (`"Drop Dead Studios"`), `StoreBar.astro:21` (`"Shop the Spheres"`), `ThemeBuilder.astro:186` (`class="tb-sample-shop champ"`), `rssFeed.ts:11-13` (`"Spheres Wiki — Recent Changes"`), `TabbedContent.astro:65,247-256` (`system = 'power'`, `"All spheres"`), `tagBrowse.ts:89-91` (`"power"` fallback), `headerSearchClient.ts:31-41,311` (`sphere`/`talent`, `-sop` regex), `searchClient.ts` & `pagefindMetadata.ts` (`"sphere"` facet/provenance), `bookCuration.ts:58` (`"Paizo"`), `tags.ts:34` (`-sphere`), `preferencesUi.ts:90` (`rootDomain = "spheres.wiki"`), and `Base.astro` / `catalogHubClient.ts` (`pref:sphere-card-view`, `data-sphere-catalog-card`, `spheres:preferences-applied`).
  - **Brand/schema leaks in `src/pf1e/`:** `ogl.ts:15-36,61-66` hardcodes Spheres `PUBLISHER_ORDER`, `LEGAL_TITLE_ALIASES`, `COMMUNITY_PUBLISHER_RE`, and `legal.md` headings; `archetypeSwapDom.ts` & `classPageClient.ts` query `.sphere-mobile-toc*`.
- **Docs-to-code token drift:** `DESIGN.md` lists `--clr-muted: #6b5f58` and `--clr-cta: #2c8738`, while `src/config/themes.ts` uses `#5c524d` and `#196424`.
- **Non-portable validators:** `scripts/validate.mjs`, `scripts/lib/tag-validation.mjs`, `scripts/check-content-routes.mjs`, `scripts/check-toc.mjs`, `scripts/check-performance.mjs`, `scripts/lib/image-payload.mjs`, `tests/lib/designTokens.test.ts`, `tests/lib/uiContracts.test.ts`, and `tests/e2e/view-transition-smoke.mjs` hardcode Spheres paths, routes, or accent names.

### Vanilla Extract Vite 8 Spike Evidence (Branch `spike/vanilla-extract-vite8`, `cbce942ac`)
Tested on `astro@7.5.2`, `vite@8.4.4` (Rolldown), `lightningcss@1.33.0`, `vitest@4.1.12`, `fallow@3.58.0`, Node `v24.21.0`:
- **`@sanity/vanilla-extract-vite-plugin@0.3.5` — REJECTED:** Deadlocked at `0%` CPU during `astro build` (`buildEnd()` closes internal server without resetting `compilerReady` across Astro 7 multi-environment builds) and failed Vitest with a CJS/ESM `fileScope` dual-package hazard on `@vanilla-extract/recipes`.
- **`@vanilla-extract/vite-plugin@5.2.6` — APPROVED:**
  - `vitest` (`3/3` in `500ms`), `astro check` (`0/0/0`), `check-idioms` (`0` violations), `fallow-audit` (`0` dead code / complexity / duplication), `astro build` (`18,074` pages in `1m 43s`, `0` Vite/Rolldown/LightningCSS warnings), `astro dev` (HTTP `200` in `44ms`, HMR virtual `.vanilla.css` wired), Headless Chrome + `ClientRouter` View Transitions + strict CSP (`0` errors).
- **Mandatory rules established by the spike + Hydrogen review:**
  1. Keep SSR-only `recipe()` exports in dedicated `*.recipes.css.ts` files separate from client-imported `.css.ts` files, and enforce client isolation in `scripts/lib/layer-boundaries.mjs` (prevents `createRuntimeFn` ~`1.8 KB` leaking into client chunks).
  2. Emit a shared `src/styles/layers.css` (`@layer reset, tokens, base, prose, layout, components, utilities, overrides;`) imported **first** in every CSS entrypoint (`index.css`, `layers.css.ts`, `themes.css.ts`) so Vite chunk splitting and View Transitions never lock the wrong layer order.
  3. Place site theme generation in `src/spheres/styles/themes.css.ts` (inside the `spheres` zone) and import it in `src/spheres/components/SpheresHeadStyle.astro` — covering all three Spheres shells (`SpheresWikiPage`, `SpheresArticlePage`, `SpheresEntryDetailPage` = all ~18k routes) while keeping `Base.astro` isolated.
  4. List `@vanilla-extract/css`, `@vanilla-extract/recipes`, and `@vanilla-extract/dynamic` in `dependencies` and `@vanilla-extract/vite-plugin` in `devDependencies`, and set `vite.resolve.tsconfigPaths: true` in `astro.config.mjs`.

---

## 3. Five-Layer Consistency Architecture

| Layer | Mechanism | Enforces | Shared Across Partner Wikis? |
| :--- | :--- | :--- | :--- |
| **1. Type & Slot Contracts** | `WikiSiteConfig`, `WikiThemeConfig` (including `sharedCookieDomain` & N-accent `hueWindow`), Vanilla Extract `createGlobalThemeContract`, closed Astro `<slot>` primitives | Required site metadata (`footerDisclaimer`, `networkLabel`, `publisherOrder`, `systemAccents`), typed tokens (`--clr-*`, `--fs-*`, `--sp-*`, `--radius-*`, `--z-*`, `--shadow-*`), closed component boundaries | Yes (`src/core/` -> `@spheres-wiki/core`) |
| **2. CSS & Markup AST Conformance** | `scripts/lib/css-conformance.mjs` (LightningCSS `StyleSheet.rules` recursive walker over `.css` + `.astro` `<style>`) + `scripts/lib/idiom-checks.mjs` + `layer-boundaries.mjs` | No raw hex/rgba, no magic `z-index`, no `<12px` or raw `font-size`, no `!important`, no `:global(...)` piercing, no `data-theme="<id>"` branching, no static inline `style="..."`, no site-brand leaks in `core`/`pf1e`, no client `*.recipes.css.ts` imports | Yes (exportable CLI/API with site allowlists) |
| **3. Theme & Contrast Proof** | Pre-build `verifyThemeData(wikiThemeConfig)` (Vitest, zero `dist/` dependency) + post-build `verifyCompiledThemeCss(wikiThemeConfig, distCss)` (`build:site`) + `verifyDesignDocsParity` | WCAG AA (`>=4.5:1`) / AAA (`>=7.0:1`), tag-tier `color-mix` contrast, CTA contrast, N-accent synthesis (`N = 0, 2, 4, 8`), dark-polarity parity, zero undefined `--clr-*`, zero `DESIGN.md` drift | Yes |
| **4. Portable Build, OGL & Security Pack** | Parameterized `validate`, `tag-validation`, `check-content-routes`, `check-toc`, `link-checker`, `performance-checker`, `image-payload`, `ogl`, `html-integrity`, `csp` + reusable `.github/workflows/verify-wiki.yml` (`workflow_call`) | Zero broken links/anchors/malformed URLs, zero orphan TOC headings, mandatory OGL Section 15 coverage, valid HTML/ARIA, single-hash CSP, `<=200 KB` JS chunks, cross-wiki `link-index.json` verification | Yes |
| **5. Visual & Behavioral Equivalence** | `scripts/verify-css-equivalence.mjs` (computed styles + pseudo-elements + deterministic `pngjs`/`pixelmatch` pixel diff) + parameterized `view-transition-smoke.mjs` & `ux-fuzzer` | Proves `new CSS == old CSS` during every CSS refactor (Gates C2 & C4); guarantees `0` console/CSP errors, `0` mobile overflow (`390x844`), intact View Transitions | Yes |

---

## 4. Gate-by-Gate Execution Roadmap

Gates are ordered so the **equivalence harness lands BEFORE any CSS refactoring**, **`@layer` splitting lands BEFORE the conformance ratchet baseline**, and **core portability lands BEFORE partner-wiki packaging**. Every gate ships as small, independently mergeable PRs keeping `bun run build` green.

### Gate C1 — Equivalence Harness, Core Brand Cleanup & N-Accent Theme Engine
**Objective:** Establish the automated CSS equivalence proof first, remove all Spheres brand/4-accent assumptions from `core`/`pf1e`, and wire `data-contrast="high"` + shared `.spheres.wiki` UI cookie config cleanly across client boundaries.

1. **Build `scripts/verify-css-equivalence.mjs` (local pre-PR gate + optional `workflow_dispatch`):**
   - Add `pngjs` and `pixelmatch` (pure JS, zero native bindings) to `devDependencies` in `package.json`.
   - Reuse computed-style diff helpers (`DEFAULT_DIFF_PROPS` / `diffComputedStyles`) from `scripts/lib/ux-fuzzer-checks.mjs`.
   - **Verified Route × Viewport × Theme × State Matrix:**
     - `13` canonical verified routes: `/`, `/power/`, `/power/alteration/`, `/power/alteration/size-change/`, `/power/classes/shifter/`, `/power/classes/shifter/?archetypes=fey-adept` (active `ArchetypeSwapper` state), `/power/casting-traditions/`, `/power/casting-traditions/#builder`, `/feats/`, `/magic-items/`, `/search/`, `/preferences/`, `/store/`.
     - `2` viewports: desktop `1280×900` and mobile `390×844`.
     - `4` theme states: `light`, `dark-night`, `light-high-contrast`, `dark-high-contrast` (plus `custom` inline-token check on `/preferences/`).
     - `7` interactive/media states:
       1. Open `ThemeModal` (`dialog.theme-modal[open]`).
       2. Collapsed + expanded `EntryCard` on `/power/alteration/`.
       3. Open `TomSelect` dropdown on `/feats/` and `/power/classes/shifter/`.
       4. Open mobile `Sidebar` drawer (`.sidebar.open`) at `390×844`.
       5. Hovered/focused `.entry-card-toggle` + open `#global-tag-tooltip` popover (capturing `::before`/`::after` pseudo-elements).
       6. `data-power-edition="ultimate"` and `data-drs-hidden="true"` on `/power/` (verifying `SpheresHeadStyle` & `:has()` collapse).
       7. `@media print` emulation on `/power/alteration/size-change/`.
   - **Two-tier proof & determinism:**
     - **Computed-style diff** across canonical landmarks (`header`, `nav`, `aside`, `main`, `h1`, `[data-landmark]` / semantic hooks on cards, tags, tables, `@container` `.ref-card`/`.class-roster`/`.store-card`, `.site-footer`, `.ts-control`, `.theme-modal`) **including `getComputedStyle(el, "::before")` and `"::after"`** — fails on any property mismatch.
     - **Deterministic pixel diff:** `page.evaluateOnNewDocument` seeds `Math.random` before `astro:page-load` (freezes `SystemBookCollageBanner` shuffle), switches `img[loading="lazy"]` to `eager` + awaits `img.decode()` + `document.fonts.ready`, fast-forwards `await Promise.all(document.getAnimations().map(a => a.finish()))`, hides carets, blurs transient focus (except explicit focus-state probes), and diffs RGBA buffers via `pixelmatch`.
   - **CI integration note:** Run locally before opening any Gate C2/C4 PR (and optionally via `workflow_dispatch` against an explicit uploaded baseline artifact — never `actions/upload-pages-artifact`, which PR jobs cannot download, and never double-building `main` on every PR).

2. **Clean `src/core/` & `src/pf1e/` brand leaks and boundary configs:**
   - Extend `WikiSiteConfig` (`src/core/contracts/wikiConfig.ts`): add `footerDisclaimer: string`, `publisherOrder?: readonly string[]`, `legalTitleAliases?: Readonly<Record<string, readonly string[]>>`, `excludedCorePublishers?: readonly string[]`.
   - Extend `WikiThemeConfig` (`virtual:wiki-config/theme`, client-safe!):
     - Add `sharedCookieDomain?: string` (lives on `WikiThemeConfig`, **not** `WikiSiteConfig`, so client bundles respect `client-no-site-config` in `layer-boundaries.mjs`), `storagePrefix?: string`, and `ctaToken?: string`.
     - Add `contrast?: "aa" | "aaa"` to `WikiThemeDefinition`.
     - Add `hueWindow: { light: readonly [number, number]; dark: readonly [number, number]; target: number }` to `WikiSystemAccent`.
   - Wire `SiteFooter.astro` to `wikiSiteConfig.footerDisclaimer` + optional `networkLabel`; parameterize `ogl.ts` (`publisherOrder`, `legalTitleAliases`, `communityPublisherPattern`, `section15Heading`); remove Spheres defaults from `StoreBar.astro`, `rssFeed.ts`, `TabbedContent.astro`, `tagBrowse.ts`, `bookCuration.ts`, `preferencesUi.ts`, and `EntryCard`/`EntryCardList` `builderActions` typing.
   - Wire `readSharedUiCookie` / `formatSharedUiCookie` in `Base.astro`, `themeSwitch.ts`, and `preferencesPageClient.ts` behind `wikiThemeConfig.sharedCookieDomain`.
   - Stamp `data-contrast="high"` on `:root` in `Base.astro` (including `readValidCustomTheme()` reading `parsed.spec?.minContrast >= 7`) and `themeRuntime.ts`, deleting `root.dataset.contrast` when switching back to AA; migrate `HomeHeroArt.astro` off hardcoded `data-theme="light-high-contrast"`/`"dark-high-contrast"`.
   - Add `no-site-brand-in-core` check to `scripts/check-idioms.mjs`.

3. **Parameterize `colorPareto.ts`, `themeSynth.ts`, and `ThemeBuilder.astro` for arbitrary `N` accents:**
   - Refactor `colorPareto.ts` and `themeSynth.ts` to iterate over `systemAccents: readonly WikiSystemAccent[]` (using `hueWindow` and `ctaToken`), guard `systemAccents.length === 0` in `computeSystemSpread()` / `initialSelection()`, and replace fixed 4-accent `ThemeTokens` keys with `Record<string, string>`.
   - Replace `<span class="tb-sample-shop champ">` in `ThemeBuilder.astro:186` with `--clr-cta` / linked accent token.
   - Sync `DESIGN.md` token table with `src/config/themes.ts` (`--clr-muted: #5c524d`, `--clr-cta: #196424`).

**Exit Criteria (Gate C1):**
- `verify-css-equivalence.mjs` self-test (`dist/` vs `dist/`) passes with `0` diffs across all `13` routes × `2` viewports × `4` themes × `7` states.
- Unit tests prove `themeSynth.ts` / `colorPareto.ts` succeed for `N = 0, 2, 4, 8` accents.
- Zero Spheres brand/publisher leaks in `src/core/` and `src/pf1e/` (guarded by `check-idioms.mjs`).

---

### Gate C2 — Native `@layer` Split, Z-Index/Radius Scales & TomSelect Replacement (Proven by Equivalence — Complete on `feat/gate-c2-layers-and-tomselect`)
**Objective:** Split `src/styles/global.css` into explicit cascade layers, add `--z-*` and `--radius-*` scales, and replace `tom-select.css` with one clean shared stylesheet — **all proven visually equivalent via Gate C1's harness (`50/50` cells, `0` computed-style diffs, `0` pixel diffs)**.

> **Implementation note:** Because Astro can emit or inline component `@layer components` styles before `Base.astro`'s main stylesheet chunk (and LightningCSS folds away standalone `@layer` order statements when all layers appear sequentially inside one bundle), `Base.astro`'s first `<style is:inline>` declares `@layer reset, tokens, base, prose, layout, components, utilities, overrides;` synchronously before any `<link rel="stylesheet">` or inlined component `<style>`. Visual fixes discovered during Gate C2 (`.errata-notice` `--clr-might`, `ArchetypeSwapper` dark-mode `.ts-control` text color, `.bcl-anchor` muted tint, `.builder-summary-row` spacing) were intentionally deferred for explicit user approval to keep Gate C2 `0`-diff.

1. **Deterministic `@layer` order & modular split:**
   - Create `src/styles/layers.css` containing **only**:
     `@layer reset, tokens, base, prose, layout, components, utilities, overrides;`
   - Import `layers.css` **first** in `src/styles/index.css` (and in Gate C4, in `layers.css.ts` and `themes.css.ts`) so split Vite chunks and View Transitions lock the exact same layer order.
   - Split `src/styles/global.css` (`5,347` lines) into:
     - `src/styles/reset.css` (`@layer reset`)
     - `src/styles/tokens.css` (`@layer tokens` — color/typography/spacing/radius/z-index scales + theme blocks until Gate C4)
     - `src/styles/base.css` (`@layer base` — body, links, focus rings, headings)
     - `src/styles/prose.css` (`@layer prose` — `.entry-description`, `.content-body`, tables, blockquotes, `.wiki-note`)
     - `src/styles/layout.css` (`@layer layout` — header, sidebar, shell grids, responsive breakpoints)
     - `src/styles/components.css` (`@layer components` — cards, tags, buttons, tooltips, modals, TOC)
     - `src/styles/print.css` (**unlayered**, imported last in `index.css`, so print overrides always outrank both `@layer` rules and any remaining unlayered `.astro` component `<style>` blocks!)
   - Wrap `<style is:global>` blocks (`BrowseTable.astro`, `BrowseControls.astro`, `pages/search/index.astro`, `MagicItemArticleCatalog.astro`) and conflicting `EntryCard.astro` / `EntryDetailPage.astro` rules in `@layer components { ... }` so unlayered rules never silently beat `@layer components` overrides.
   - Delete the `38` verified dead selectors in `global.css`, fix the `.errata-notice` `--clr-might` leak (`global.css:3461`), and resolve all `26` Biome `noDescendingSpecificity` warnings.

2. **Safe `--z-*` and `--radius-*` token scales:**
   - Z-index hierarchy (preserving exact existing header/dropdown/modal/tooltip stacking):
     - `--z-base: 0`, `--z-raised: 10` (hover-elevated cards, closed `ArchetypeSwapper`), `--z-sticky: 20` (`.mobile-toc--sticky`, `.browse-jump` = `25` -> `calc(var(--z-sticky) + 5)`), `--z-dropdown: 40` (open `ArchetypeSwapper`, `.hero-search-wrap`), `--z-header: 50` (`.site-header-wrap`, `.info-tooltip-content`), `--z-modal: 100` (`.sidebar.open`, modal backdrops), `--z-floating: 200` (`#scroll-to-top`), `--z-skip: 9999`, `--z-tooltip: 10000` (fallback `#global-tag-tooltip`).
   - Radius scale: `--radius-sm: 3px`, `--radius-md: 4px` (`--radius: var(--radius-md)` alias), `--radius-lg: 6px`, `--radius-xl: 10px`, `--radius-pill: 999px`.

3. **Replace `tom-select/dist/css/tom-select.css` completely:**
   - Remove `import "tom-select/dist/css/tom-select.css"` from `src/core/lib/tomSelectInit.ts:48` (its `20` internal `!important` rules break layered overrides and JS-only CSS loading causes FOUC on SSR `.ts-placeholder-wrapper`).
   - Create `src/core/styles/tomSelect.css` (`@layer components`), imported from `src/styles/index.css` so SSR placeholders render styled before JS loads.
   - Parameterize via `--ts-accent` (default `var(--clr-brand)`, overridden to `var(--clr-active)` inside `.archetypes-selector-group`) and `--ts-dropdown-bg` (`var(--clr-surface)` default, `var(--clr-bg)` in `ArchetypeSwapper`), preserving `ArchetypeSwapper`'s `[aria-disabled="true"]` dimming, `font-display` pills, and moving `.ts-custom-option .description` inline styles out of `ArchetypeSwapper.astro:441`.
   - Delete the duplicated TomSelect blocks and `~109` `!important` declarations from `BrowseControls.astro`, `pages/search/index.astro`, `ArchetypeSwapper.astro`, and `global.css`.

4. **Update CSS-reading tests & scripts atomically:**
   - Update `src/core/theme/colorPareto.ts` (`parseThemePalettes`) to parse `:root` blocks indented inside `@layer tokens { ... }`.
   - Update all `8` test files + `2` scripts reading `src/styles/global.css`: `tests/lib/designTokens.test.ts` (including `:197-207` TomSelect rule check), `tests/lib/uiContracts.test.ts` (including `rules()` regex at `:557` and print ordering at `:841-843`), `tests/lib/refCard.test.ts` (unanchored regexes), `tests/lib/colorMath.test.ts`, `tests/lib/contentPreferences.test.ts`, `tests/lib/storeLayout.test.ts`, `tests/lib/articleToc-wiring.test.ts`, `tests/lib/spherePage.test.ts`, `scripts/palette-tool.mjs`, and `scripts/check-idioms.mjs:34`.

**Exit Criteria (Gate C2):**
- `verify-css-equivalence.mjs` reports **`0` computed-style diffs and `0` unexpected pixel diffs** against Gate C1 baseline (only explicit `.errata-notice` fix if tested).
- `!important` count in `.astro` files drops from `117` to `< 10`; Biome reports `0` `noDescendingSpecificity` warnings in `src/styles/`.
- Full `bun run build`, `bun run test:browser`, and `bun run test:ux-fuzz` pass.

---

### Gate C3 — LightningCSS AST Conformance Guard & Portable Idiom Engine (Complete on `feat/gate-c3-css-conformance`)
**Objective:** Close the `5,929`-line `.astro` CSS linting blind spot right after `global.css` is split (zero baseline churn!) and make conformance checks portable to partner wikis.

> **Implementation note:** Legacy `.astro` font/color/inline-style items (`BrowseTable.astro` `9px`/`10px`, static inline `style="..."`, etc.) were ratcheted into `scripts/css-conformance-budget.json` rather than visually modified without explicit user approval.

1. **Build `scripts/lib/css-conformance.mjs` (using LightningCSS `StyleSheet.rules` recursive walker):**
   - Extract `<style>` blocks from `.astro` files (recording the `<style>` tag line offset for accurate diagnostics) plus all `.css` files under `src/styles/` and `src/core/styles/`.
   - Run `lightningcss.transform({ errorRecovery: false })` with a `StyleSheet(ss)` visitor that walks `ss.rules` recursively (tracking ancestor `@media print`, `@media (prefers-reduced-motion: reduce)`, `@layer`, selector context, and rule `loc` + `.astro` offset). Filter out LightningCSS `SelectorError` warnings for `UnsupportedPseudoClass: "global"` (`191` benign warnings across Astro `<style>` blocks).
   - Keep each of the 7 rules in a small pure helper function (stays well under Fallow's `maxCyclomatic: 20` and `maxCognitive: 20`):
     1. `no-raw-color-literal`: inspect authored declaration nodes (deduplicated per declaration, ignoring `transparent`, `currentColor`, and synthesized `Background.color` with `alpha === 0` when `image` is present), plus `Function` nodes (`rgb`/`rgba`/`hsl`/`hsla`) inside `unparsed` properties. Exempt token-definition files (`tokens.css`, `themes.css.ts`) and print/a11y allowlists.
     2. `no-magic-z-index`: inspect both typed `property === "z-index"` and `unparsed` (`value.propertyId.property === "z-index"`), allowing only `-1, 0, 1, 2` or `var(--z-*)` (including `calc(var(--z-*) + ...)`).
     3. `no-sub-12px-font-size` & `no-raw-font-size`: inspect both typed `font-size` (including nested `calc`/`clamp`/`sum` AST nodes) and `unparsed` `font-size`, banning `< 12px` (`0.75rem`) everywhere and flagging raw sizes outside `var(--fs-*)` + explicit hero `clamp()` allowlist.
     4. `no-important`: read directly from `styleRule.value.declarations.importantDeclarations` and `nestedDeclarations.value.declarations.importantDeclarations` (exempting `@media print`, `@media (prefers-reduced-motion: reduce)`, and `.sr-only`).
     5. `no-global-piercing`: forbid `:global(...)` outside an explicit allowlist (third-party wrappers and Markdown prose hooks).
     6. `no-theme-id-selector`: forbid `[data-theme="<preset-id>"]` outside theme definition files (enforce `[data-polarity="dark"]` or `[data-contrast="high"]`).
     7. `no-static-inline-style`: scan `.astro` HTML templates (outside `<style>`/`<script>`) for static `style="..."` attributes (allowing dynamic `style={...}` CSS custom properties).
2. **Conflict-free ratchet design (`scripts/css-conformance-budget.json`):**
   - Track **per-rule aggregate ceilings** for `src/styles/` (so future file moves/splits never cause false failures or merge-conflict hotspots) plus explicit per-file budgets only for remaining `.astro` legacy debt, failing CI if `current > budget` and prompting reduction when `current < budget`.
   - Burn down quick wins immediately (`9px`/`10px` fonts in `BrowseTable.astro` & `pages/search/index.astro`, `9` static inline `style="..."` attributes, `4` color literals in `.astro`).
3. **Refactor `scripts/check-idioms.mjs` -> `scripts/lib/idiom-checks.mjs` + fix CI classifier:**
   - Export `runCoreIdiomChecks(...)` and `runCssConformanceChecks(...)` with `@public` JSDoc tags (Fallow-clean).
   - Update `scripts/classify-ci-changes.mjs` so CSS/idiom lint helper edits (`scripts/lib/css-conformance.mjs`, `scripts/lib/idiom-checks.mjs`, `scripts/verify-css-equivalence.mjs`, `scripts/spheres-verify.mjs`) do not over-trigger the `content` CI job.

**Exit Criteria (Gate C3):**
- `tests/lib/cssConformance.test.ts` tests all 7 rules (typed + `unparsed` `var()`/`calc()`, `importantDeclarations`, `transparent`/gradient false-positive regression tests, `.astro` `<style>` line offsets, `:global(...)` warning filtering, ratchet checks).
- `bun run check:static` runs CSS conformance in `< 1s` with `0` new violations and `0` Fallow issues.

---

### Gate C4 — Selective Vanilla Extract Contract & Typed SSR↔Client Primitives *(Implemented)*
**Objective:** Eliminate hand-synced 21-theme CSS blocks and string-coupled SSR↔client class names using compile-time verified Vanilla Extract modules, while preserving stable hooks, HTML byte budgets, and pre-build Vitest speed.

> **Implementation note:** Added `src/core/astro/vanillaExtractIntegration.ts` to defer `@vanilla-extract/vite-plugin`'s `buildEnd()` compiler shutdown until `astro:build:done` so Astro 7 + Vite 8 multi-environment builds (`ssr` followed by `client`) reuse one warm compiler instance cleanly. Verified `50/50` cells with `0` computed-style diffs and `0` pixel diffs against the Gate C1 baseline, `21/21` compiled themes + `4` system accents in `dist/_astro/*.css`, `0` `@vanilla-extract/recipes` references in client JS chunks, `3/3` View Transition smoke runs, and `0` new UX fuzzer regressions.

1. **Toolchain & boundary wiring:**
   - Add `@vanilla-extract/vite-plugin@5.2.6` to `devDependencies`; add `@vanilla-extract/css`, `@vanilla-extract/recipes`, `@vanilla-extract/dynamic` to `dependencies`.
   - Register `vanillaExtractPlugin()` in `astro.config.mjs` (with `vite.resolve.tsconfigPaths: true`, keeping `vite.css.transformer: "lightningcss"`) and scope `vanillaExtractPlugin()` in `vitest.config.ts` cleanly (e.g. dedicated Vitest project or style-test scope so non-CSS unit tests avoid plugin startup cost).
   - Harden `scripts/lib/layer-boundaries.mjs`:
     - Handle `.css.ts` resolution explicitly and warn/fail if a plain `.css` shadows a `.css.ts` stem.
     - Block client `<script>` reachability to `*.recipes.css.ts` and `@vanilla-extract/recipes` in `evaluateClientTransition`.
2. **Token contract & generated theme blocks:**
   - `src/core/styles/layers.css.ts`: imports `src/styles/layers.css` first (locking layer order across split chunks) and exports `globalLayer` handles for `tokens`, `components`, `utilities`.
   - `src/core/styles/themeContract.css.ts`: `createGlobalThemeContract` mapped 1:1 to exact unhashed `--clr-*`, `--fs-*`, `--sp-*`, `--radius-*`, `--z-*`, `--shadow-*` names.
   - `src/spheres/styles/themes.css.ts` (inside the `spheres` zone — protected by both `.fallowrc.json` and `layer-boundaries.mjs`!): imports `layers.css` first, then generates all `21` `:root[data-theme="..."]` blocks + `:root[data-system="..."]` / `.power/.might/.guile/.champ` `--clr-ns` scopes from `src/config/themes.ts` inside `@layer tokens`.
   - Import `src/spheres/styles/themes.css.ts` in **`src/spheres/components/SpheresHeadStyle.astro`** (already imported by `SpheresWikiPage.astro`, `SpheresArticlePage.astro`, AND `SpheresEntryDetailPage.astro` — covering all ~18,074 routes while keeping `Base.astro` clean).
3. **Migrate the 5 highest-coupling SSR↔client primitives with stable behavioral hooks:**
   - **Stable hook rule:** Keep semantic `data-*` attributes (`data-entry-card`, `data-entry-body`, `data-tag`, `data-landmark`) or unhashed hooks for DOM queries, FOUC guards, and tests — updating `Base.astro:226`, `ux-fuzzer-checks.mjs:250` (`data-tag` touch-target exemption), `globalTooltipClient.ts:6`, `ThemeBuilder.astro:193-196`, `browseFilterClient.ts`, `BrowseCell.astro`, `searchClient.ts`, `pages/search/index.astro`, `tocEngine.ts`, `catalogHubClient.ts`, `classPageClient.ts`, `preferencesDomClient.ts`, `verify-css-equivalence.mjs`, and `check-idioms.mjs` atomically.
   - Migrate `EntryCard` (SSR-only `recipe()` in `entryCard.recipes.css.ts`), `BrowseTable` / `BrowseControls`, `TagBadge` (preserving `:root .theme-preview[data-polarity="light"]` specificity parity), `ThemeSwitcher` / `ThemePresetPicker` (`setElementVars` used only for live DOM preview in `themeBuilderClient.ts`; `themeSwatchHtml` stays CSS-var `style` strings for SSR parity), and `SiteHeader`.
   - Keep early-boot `<style is:inline>`, `prose.css`, `fonts.css`, `print.css`, `::view-transition-*`, `tomSelect.css`, and `#global-tag-tooltip:popover-open` in plain `@layer` CSS.
4. **Split theme verification cleanly between pre-build Vitest and post-build `build:site`:**
   - **Pre-build (`bun run test` / CI `checks` job — zero `dist/` required):** `tests/lib/designTokens.test.ts` and `tests/lib/colorMath.test.ts` audit `wikiThemeConfig.themes`, `DEFAULT_TIER_MIXES`, and WCAG/APCA contrast directly from TS data.
   - **Post-build (`bun run build:site`):** Run `verifyCompiledThemeCss(wikiThemeConfig, distCss)` over emitted `dist/_astro/*.css` to prove every theme token, `--clr-tag-tier-*` mix, and zero undefined `--clr-*` references exist in production output. Update `scripts/palette-tool.mjs` to read `THEMES` directly.

**Exit Criteria (Gate C4):**
- `verify-css-equivalence.mjs` reports `0` computed-style diffs and `0` pixel diffs against Gate C2/C3 baseline.
- `scripts/check-performance.mjs` passes all HTML byte budgets (`800 KB` tag catalog, `1.25 MB` sphere pages) and all JS chunks stay `< 200 KB` with zero `@vanilla-extract/recipes` runtime in client bundles.
- `fallow-audit`, `astro check`, `check-idioms`, `bun run test`, `bun run build`, `test:browser`, and `test:ux-fuzz` all pass with `0` warnings/errors.

---

### Gate C5 — Portable Verification Pack (`spheres-verify`), Cross-Wiki Contracts & Partner CI *(Implemented)*
**Objective:** Package every consistency check and cross-wiki contract so Partner Wiki #1 (`kineticist.spheres.wiki`) inherits all five layers on day one.

1. **Parameterize remaining repo-local validators into `scripts/lib/` (tagged `@public` for Fallow):**
   - `verifyThemeData(wikiThemeConfig)` + `verifyCompiledThemeCss(wikiThemeConfig, distCss)` + `verifyDesignDocsParity(themes, designMdPath)`.
   - `verifyTagRules(entries, options)` (extracting Spheres `BANNED_TAG_IDS`, `FEAT_ONLY_TAGS`, `isPowerTalent` out of `scripts/lib/tag-validation.mjs`).
   - `verifyContentEntries(contentDir, options)` (parameterizing `scripts/validate.mjs` with injected `inferFromPath`, `editionSystems`/`validEditions`, and `builtinTags`).
   - `verifyContentRoutes(distDir, store, options)` (deriving route checks from `CoreEntryStore.urlOf()` + site `seoAssertions`/`hiddenPredicates` instead of importing `src/spheres/`).
   - `verifyTocCoverage(distDir, options)` (replacing `scripts/check-toc.mjs`'s hardcoded `/{system}/{hub}/index.html` with configurable `hubRouteMatcher` + `allowEmpty`).
   - `verifyPerformanceBudgets(distDir, budgets)` & `verifyImagePayloads(distDir, iconSelectors)` (parameterizing `scripts/check-performance.mjs` and `scripts/lib/image-payload.mjs`).
   - `verifyOglCompliance(bookMetaMap, legalMd, liveSlugs, options)` (wrapping parameterized `src/pf1e/lib/ogl.ts`).
   - Parameterized `tests/e2e/view-transition-smoke.mjs` (`fromRoute`, `toRoute`, `expectedSystem`, `routeChecks` injected via `wiki.verify.config.mjs`).
2. **Reconcile cross-wiki contracts with `docs/partner-system-wikis.md`:**
   - Standardize `/link-index.json` format across `docs/partner-system-wikis.md`, `src/core/contracts/entryPlugin.ts` (including alias lookup in `lookupExternalWikiLink()`), emit `/link-index.json` at build time, and wire `@<wiki>:<system>:<type>:<id>` external resolution in `createRemarkEntryLinks()`.
   - Add a core `NetworkSwitcher` slot/component in `SiteHeader` driven by `wikiSiteConfig.networkSites`, and add configurable `crossWikiSearchFallback` URL template to `SearchClientConfig` for zero-result search handoff.
3. **Unified CLI & single-source-of-truth reusable CI workflow:**
   - Add `scripts/spheres-verify.mjs` runner supporting `--static`, `--content`, `--dist`, `--browser`, and `--equivalence` profiles driven by `wiki.verify.config.mjs`.
   - Create `.github/workflows/verify-wiki.yml` (`on: workflow_call`) and refactor `.github/workflows/deploy.yml` to call it (updating `tests/lib/ciWorkflow.test.ts` and `tests/lib/lighthouse-config.test.ts` in the same PR so `deploy.yml` and `verify-wiki.yml` cannot diverge).
   - Document the `partner-wiki-template` checklist (cross-wiki `link-index.json`, required `WikiSiteConfig`/`WikiThemeConfig` fields, shared `.spheres.wiki` UI cookie, Renovate/Dependabot rollout for `@spheres-wiki/core` bumps).

**Exit Criteria (Gate C5):**
- Spheres Wiki runs its own checks through the parameterized `scripts/lib/` engines with zero duplicated validator code.
- Synthetic partner-wiki contract suite (`tests/lib/partnerWikiContract.test.ts`) proves `N = 0`, `N = 2` (e.g., Kineticist `fire` + `water`), and `N = 8` accent partner configs pass `verifyThemeData`, `themeSynth`, `runCoreIdiomChecks`, `runCssConformanceChecks`, `verifyTocCoverage`, `verifyOglCompliance`, and `lookupExternalWikiLink` with zero Spheres imports.

---

## 5. Key Risks & Mitigations

| Risk | Impact | Mitigation |
| :--- | :--- | :--- |
| **`themes.css.ts` missing from detail/article routes** | ~17k pages lose all 21 theme palettes | Import `src/spheres/styles/themes.css.ts` inside `SpheresHeadStyle.astro` (shared by `SpheresWikiPage`, `SpheresArticlePage`, and `SpheresEntryDetailPage`). |
| **Unlayered Astro `<style>` / `tom-select.css` beating `@layer`** | Silent styling regressions or broken print rules | Replace `tom-select.css` completely in Gate C2, wrap `<style is:global>` blocks in `@layer components`, import `layers.css` first in every CSS entry, and keep `print.css` unlayered last. |
| **VE class hashing breaking JS, `ux-fuzzer`, `Base.astro`, or HTML byte budgets** | Broken tooltips/FOUC/CI failures | Keep semantic `data-*` hooks (`data-tag`, `data-entry-card`, `data-entry-body`, `data-landmark`) for JS/tests, rely on VE's 8-char `short` prod hashes, and verify `check-performance.mjs` budgets in Gate C4. |
| **Pre-build Vitest failing after theme CSS moves to VE** | CI `checks` job fails (no `dist/`) | Audit `wikiThemeConfig.themes` directly in Vitest (`bun run test`); validate compiled `dist/_astro/*.css` post-build in `build:site`. |
| **LightningCSS flat `Declaration`/`Color` visitor bugs** | False positives on `transparent`/gradients, missed `!important` | Walk `StyleSheet(ss).rules` recursively, read `importantDeclarations` directly, inspect authored color nodes, handle `unparsed` `var()`/`calc()`, and filter `UnsupportedPseudoClass: "global"` warnings. |
| **Flaky pixel diffs in headless Chrome** | Noisy equivalence runs | Use `pngjs` + `pixelmatch`, seed `Math.random` via `evaluateOnNewDocument`, force `img[loading="eager"]` + `img.decode()`, fast-forward `document.getAnimations()`, and assert `getComputedStyle` (including `::before`/`::after`) first. |
| **Partner wikis crashing on `N != 4` accents** | Blocks Kineticist / Arcforge launch | Parameterize `colorPareto.ts`, `themeSynth.ts`, `ThemeBuilder.astro`, and `WikiSystemAccent.hueWindow` in Gate C1, gated by `N = 0, 2, 8` tests. |
