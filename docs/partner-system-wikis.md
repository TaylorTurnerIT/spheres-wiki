# Partner System Wikis — Post-v1.0.0 Architecture Plan

> **Status:** Planned (post-v1.0.0, after January release). Do not implement before v1.0.0 ships.

## Goal

Run focused mini-wikis for partner publishers and sibling Pathfinder 1e subsystems on `*.spheres.wiki` subdomains (for example, `kineticist.spheres.wiki` and `arcforge.spheres.wiki`). Each partner wiki gets its own themed home page, scoped Pagefind search, and contributor permissions, while importing one shared package so shared layouts, components, styles, and validators stay consistent across every site.

---

## Core Design Principles

1. **One importable core package, separate content repositories.**
   Shared UI, styling, markdown processing, and build checks live in a single versioned package (working name: `@spheres-wiki/core`). Each partner wiki lives in its own repository containing only its site configuration, content, art assets, and site-specific tools. Outside authors and maintainers receive write or PR access only to their own repository.

2. **Clear content ownership with no duplicate canonical entries.**
   - **Spheres mechanics stay on `spheres.wiki`.** Third-party Spheres talents, spheres, feats, and sphere archetypes (including Arcforge's Spheres support) remain canonical on `spheres.wiki`.
   - **Non-Spheres PF1e rules and standalone systems live on partner subdomains.** Partner wikis host their own base systems, classes, subsystems, and setting rules, and link back to `spheres.wiki` for Spheres crossovers.

3. **Strict separation of OGL mechanics and protected artwork.**
   - Rules text published as Open Game Content is covered by the OGL, provided `_book.yaml` `oglNotice` / Section 15 attribution is complete (including non-commercial/community OGL books).
   - Official artwork, logos, and trade dress are Product Identity (and Paizo Community Use Policy artwork prohibits commercial/affiliate monetization—**never mix Paizo CUP artwork with `StoreBar` `affiliate_id` links**; rely on OGL + Pathfinder Compatibility License + clean default hero art). Every partner wiki ships with a clean non-Product-Identity default hero (similar to the sculpted mask on `spheres.wiki`) and swaps in official art only after written author or publisher approval.

4. **Clear network attribution.**
   Partner wikis for non-Drop Dead Studios systems display parameterized per-site footer and header attribution via `WikiSiteConfig` (removing the hardcoded Drop Dead Studios string in `src/core/components/SiteFooter.astro:22`), for example: *"Hosted on the Spheres Wiki Network — independent fan-maintained PF1e reference, not affiliated with Drop Dead Studios, Diamond Recreational Studios, or Paizo."*

---

## Modular Package Architecture (`@spheres-wiki/core`)

No shared UI or build logic should be copy-pasted across partner repositories.

| Layer | Lives in `@spheres-wiki/core` | Lives in each partner wiki repo |
| --- | --- | --- |
| **Layouts & chrome** | `Base.astro`, `WikiPage.astro`, `ArticlePage.astro`, `SiteFooter.astro` (parameterized disclaimers), `Breadcrumb.astro`, `PagefindMetadata.astro`; extract `SiteHeader.astro` and `Sidebar.astro` from `src/spheres/components/` in Option B | `site.config.ts` (title, origin, network badge, nav links, per-site legal/footer metadata) |
| **UI primitives** | `EntryCard.astro`, `EntryDetailPage.astro`, `BrowseTable.astro`, `BrowseControls.astro`, `TabbedContent.astro`, `SectionHeading.astro`, `CollapsibleSectionHeading.astro`, `TagBadge.astro`, `SourceBookCallout.astro`, `ErrataNotice.astro`, `StoreBar.astro`, `ClassProgressionTable.astro`, `ArchetypeSwapper.astro`, `ThemeSwitcher.astro`, `ThemePresetPicker.astro`, `ThemeBuilder.astro`; extract `HomeHeroArt.astro`, `HomeIndexBox.astro`, and `RefCard.astro` from `src/spheres/components/` in Option B | Partner-specific pages and interactive tools (for example, Casting Traditions builder on `spheres.wiki`, Kineticist builder on `kineticist.spheres.wiki`) |
| **Styling & fonts** | `global.css` (`--clr-ns` theming tokens), `fonts.css`, `home-directory.css` | Per-site palette overrides, custom accents, and hero art |
| **Content engine** | `entryNormalization.ts`, `entryIdentity.ts`, `renderBody.ts`, `remarkEntryLinks.ts`, `tocEngine.ts`, `collapseClient.ts`, `sidebarSemantics.ts`, `browseRow.ts`, `levelLabel.ts`, `ogl.ts`, `contentPreferences.ts` | `src/content/` book folders (`_book.yaml` + markdown entries), `src/assets/` covers and icons, optional subsystem-specific Zod schema extensions |
| **Quality gates** | Shared validators and checks (`validate.mjs`, `check-idioms.mjs`, `check-links.mjs`, `check-toc.mjs`, `check-performance.mjs`) plus a reusable GitHub Actions workflow | Repo-local workflow calling the shared CI workflow |

### Keeping sites in sync

- Publish `@spheres-wiki/core` as a versioned package (npm or GitHub Packages) consumed by `spheres.wiki` and every partner repository.
- Use Renovate or Dependabot across partner repositories so core bug fixes, accessibility improvements, and styling updates roll out via automated dependency PRs without manual edits in each repo.
- Parameterize `SITE_ORIGIN`, `SITE_TITLE`, `SYSTEMS` (generalized to a site's subsystem registry), and navigation so core components never hardcode `spheres.wiki` or Drop Dead Studios strings.

---

## Cross-Wiki Integration

### Cross-wiki markdown links

Partner wikis need reliable links back to core Spheres pages without duplicating Spheres content (see Issue `#302` Phase 4 and [wiki-federation-plan.md](./wiki-federation-plan.md#primitive-d--build-time-cross-wiki-links--backlinks)):

1. Each wiki emits a build-time `/link-index.json` manifest matching `ExternalWikiManifest` (`{ slug, origin, entries: [{ type, id, name, href, system?, aliases? }] }`, built via `buildExternalLinkIndexManifest()` in `src/core/contracts/entryPlugin.ts`). Once the network outgrows JSON manifests, sites can upgrade seamlessly to versioned `link-index.sqlite.zst` artifacts (see Issue `#302` Phase 4 and [wiki-federation-plan.md](./wiki-federation-plan.md#primitive-d--build-time-cross-wiki-links--backlinks)).
2. `createRemarkEntryLinks()` accepts `externalManifests` and resolves hyphen-safe `@<wiki>:<type>:<id>` and `@<wiki>:<system>:<type>:<id>` references (including `entry.aliases`) through `lookupExternalWikiLink()`.
3. Local entries resolve to relative URLs. External references resolve to pinned `https://...` origins and fail CI if a referenced target does not exist.

### Shared user preferences across `*.spheres.wiki`

`localStorage` is isolated per origin, so preferences do not carry from `spheres.wiki` to `kineticist.spheres.wiki`. Because all subdomains share the `.spheres.wiki` root domain, universal display preferences can share state via a minimal first-party cookie:

- **Shared first-party cookie (`Domain=.spheres.wiki; Path=/; SameSite=Lax; Secure`):** Store only universal UI settings such as light/dark theme mode, `contentScale`, and card view density. Each partner wiki still defines its own brand accent palette while dark mode follows the reader automatically across subdomains. Keep the payload small and client-side only.
- **Per-subdomain `localStorage`:** Store wiki-specific settings that do not generalize across sites (such as `hiddenPublishers` and `powerEdition`).
- **Privacy documentation:** Document this single functional cookie on `/privacy/` and keep a clear reset control in `/preferences/`. No tracking, analytics, or external requests.

### Network navigation, search, and scaffolding

- **Network Switcher & Footer WebRing Bar:** Place a compact dropdown next to the site title and a static WebRing bar (`← Prev · Spheres Wiki Network · Random · Next →`) in `SiteFooter`. Drive the pinned Tier 1 allowlist and ring order from `WikiConfig.networkSites`, overlaid with live metadata/health status from pull-only CI `network-snapshot.json` aggregation (see [wiki-federation-plan.md](./wiki-federation-plan.md)).
- **Opt-in decentralized search & zero-result handoff:** Keep each subdomain's Pagefind index small and focused by default (`SPEC` V11–V12), offer an opt-in **"Search Spheres Wiki Network"** toggle backed by an isolated `pagefind.createInstance()` + `mergeIndex()` flow, and render a zero-result fallback link (*"Not found here? Search Spheres Wiki Network for `<query>` →"*).
- **Publisher storefront showcase:** Reuse `StoreBar.astro` and `_book.yaml` storefront metadata (`coverImage`, `price`, `buyUrl`) prominently on each partner home page so partner books link directly to DriveThruRPG or the publisher's store. Showing an author a working preview of their themed site with direct purchase links supports official art and errata agreements.
- **Partner starter template (`partner-wiki-template`):** Maintain a GitHub template repository pre-wired with `@spheres-wiki/core`, a sample `site.config.ts`, example `_book.yaml`, and the reusable GitHub Actions workflow so launching partner #3 or #4 takes minutes.
- **Automated OGL compliance in core:** Move `src/lib/ogl.ts` and its Section 15 checks into `@spheres-wiki/core` so every partner repository enforces `oglNotice` attribution in CI when outside contributors open PRs for new books.
- **Shared builder helpers:** Standardize URL-persisted build state, plain-text/Markdown copy output, and print-friendly summaries in `@spheres-wiki/core` so the Casting Traditions builder, the planned Kineticist builder, and future subsystem builders share one export UX.

### Hosting and deployment

See [wiki-federation-plan.md](./wiki-federation-plan.md#4-zero-cost-cloudflare-hosting--migration-plan) for the full `$0/month` Cloudflare hosting and federation setup:

- **Partner wikis (`<20,000` files) — Cloudflare Workers Static Assets Free (`$0`, recommended) or Cloudflare Pages Free (`$0` fallback):** Connect each partner repository to its own project with a custom subdomain (`<partner>.spheres.wiki`), Pagefind `max_fragments` enabled, and `public/_headers` CORS rules for `/.well-known/wiki-federation.json`, `/pagefind/*`, and `/rss.xml` (omitting `default-src`/`script-src` so per-page `<meta>` CSP remains authoritative). Cloudflare recommends Workers Static Assets over Pages (maintenance mode) for new projects (`20,000` files/version, `25 MiB`/file, unlimited static asset requests, PR preview URLs, `3,000` build min/mo).
- **Root `spheres.wiki` (`>30,780` files today) — GitHub Pages Free now, R2 Free or Workers Paid later:** Monolithic `spheres.wiki` already exceeds Cloudflare's `20,000`-file free cap (`18,075` HTML + `12,705` Pagefind pages). Keep it on GitHub Pages Free near term (adding `include-hidden-files: true` on `upload-pages-artifact@v3` for `/.well-known/`, and tracking uncompressed `dist/` size alongside the `378 MiB` uploaded artifact against GitHub Pages' `1 GB` published-site limit). When it outgrows GitHub Pages or needs custom headers, migrate either to **Cloudflare Workers Paid (`$5/mo`, `100,000` files, native `404.html`, Spend Management auto-shutoff)** or **Cloudflare R2 Free + Cache/WAF/Transform Rules + atomic incremental `scripts/deploy-r2.mjs`** (`$0/month`, card on file, no file-count cap, no hard spend cap, generic cached R2 404s).

---

## Candidate Content Currently in `src/content/`

The repository already holds standalone archive directories outside `SYSTEMS` (currently filtered out of `src/pages/[system]/articles/[article].astro`), plus Spheres-linked third-party settings:

| Content group | Current directory | Current entries | Notes |
| --- | --- | ---: | --- |
| **Other Options (Kineticist + misc)** | `other-options-archive/other-options/` | 81 | Contains core Kineticist elements, blasts, defenses, infusions, utility wild talents across 12 elements, Legendary Kineticist, and 18+ kineticist archetypes/articles |
| **Mythic Rules** | `mythic-rules-archive/mythic/` | 394 | Standalone mythic rules archive |
| **Strange Magic** | `strange-magic-archive/strange-magic/` | 132 | Interjection Games subsystems |
| **Cthulhu Mythos** | `sandy-petersens-cthulhu-mythos/cthulhu-mythos/` | 124 | Petersen Games supplement |
| **Creature Templates** | `creature-templates-compendium/creature-templates/` | 103 | Standalone template reference |
| **Pact Magic** | `grimoire-of-lost-souls/pact-magic/` | 99 | Radiance House pact magic |
| **Gonzo** | `gonzo-archive/gonzo/` | 71 | Little Red Goblin Games archive |
| **Akashic Mysteries** | `akashic-mysteries-archive/akashic/` | 45 | Akashic subsystem archive |
| **Heroes of the Jade Oath** | `heroes-of-the-jade-oath/jade-oath/` | 40 | Rite Publishing archive |
| **Arcforge (hybrid)** | `arcforge-*` (5 books) | 695 (Spheres) | Spheres talents stay on `spheres.wiki`; PF1e / non-Spheres Arcforge rules can live on `arcforge.spheres.wiki` |

---

## Pilot Plan: `kineticist.spheres.wiki`

### Why Kineticist first

- **Strong user need:** Third-party Pathfinder 1e Kineticist supplements are widely scattered and currently served through rough interfaces such as Library of Metzofitz or buried under "Other" pages.
- **Existing content head start:** Much of the baseline Kineticist material already sits in `src/content/other-options-archive/other-options/articles/` (`elements.md`, `simple-blasts.md`, `composite-blasts.md`, `elemental-defenses.md`, `infusion-wild-talents.md`, 12 per-element utility talent files, `legendary-kineticist.md`, and 18+ kineticist archetypes). Milestone 1 is primarily structured repurposing rather than greenfield transcription.
- **High structural reuse:**
  - Elements map to the Sphere model (accent color, icon, base blast, defense talent, grouped wild talents).
  - Form infusions, substance infusions, and utility wild talents map to tagged talent entries with burn cost, level, and prerequisites.
  - Composite blasts map to cross-element relationships.
  - Kineticist archetypes map to the existing `ClassProgressionTable` and `ArchetypeSwapper` UI.
  - A streamlined Kineticist builder follows the same static JSON + URL-persisted client architecture as the Casting Traditions builder.

### Phased milestones

1. **Milestone 0 — Pre-v1.0.0 guardrail (now through January)**
   - Do not extract packages or add subdomain infrastructure before v1.0.0 ships.
   - Avoid adding new hardcoded `https://spheres.wiki` URLs or Drop Dead Studios strings inside reusable components under `src/components/` and `src/layouts/`.

2. **Milestone 1 — Core package extraction + Kineticist MVP**
   - Extract `@spheres-wiki/core` from `spheres-wiki` and migrate `spheres.wiki` to consume it with zero visual or functional regressions.
   - Stand up the `kineticist-wiki` repository on `kineticist.spheres.wiki`.
   - Repurpose the existing Kineticist articles from `other-options-archive` into structured element, wild talent, infusion, blast, and archetype entries with fast browse filtering (element, talent type, level, burn, publisher) and Pagefind search.

3. **Milestone 2 — Streamlined Kineticist Builder**
   - Add a static client-side Kineticist builder on `kineticist.spheres.wiki`: pick primary and expanded elements, compute legal composite blasts, filter valid form/substance infusions and utility wild talents by level and prerequisites, track burn and internal buffer, and persist builds in URL query params.

4. **Milestone 3 — 3PP Expansion & Next Partner Wikis**
   - Reach out to third-party Kineticist authors and publishers for official art agreements and optional repo contributor access.
   - Expand coverage across major 3PP Kineticist supplements (*Kineticists of Porphyra*, *Legendary Kineticists*, *Expanded Kineticist*, etc.).
   - Reuse the proven `@spheres-wiki/core` template to roll out subsequent partner wikis (`arcforge.spheres.wiki`, `strange-magic.spheres.wiki`, `pact-magic.spheres.wiki`, `akashic.spheres.wiki`, and others) one by one.

---

## Partner Wiki Template Checklist (`partner-wiki-template`)

Every new partner repository (`kineticist.spheres.wiki`, `arcforge.spheres.wiki`, etc.) ships with this standardized contract:

1. **Site & Theme Config (`src/config/wiki.site.config.ts`, `src/config/wiki.theme.config.ts`)**
   - Required `WikiSiteConfig` fields: `title`, `origin`, `defaultDescription`, `searchPlaceholder`, `headerNav`, `systems`, `defaultSystem`, `footerDisclaimer`, optional `networkSites` (`>= 2` entries activates `<NetworkSwitcher />`), optional `publisherOrder` / `legalTitleAliases`.
   - Required `WikiThemeConfig` fields: `storageKey`, `customStorageKey`, `defaultLightTheme`, `defaultDarkTheme`, `builderHref`, `tokenKeys`, `systemAccents` (`N >= 0` accents with optional `hueWindow`), `themes`, `lightThemes`, `darkThemes`, `themeById`, `legacyAliases`, and `sharedCookieDomain: "spheres.wiki"` for cross-subdomain display preferences.
2. **Cross-Wiki Linking & Search Handoff**
   - Emit `/link-index.json` via `buildExternalLinkIndexManifest()` (`src/core/contracts/entryPlugin.ts`).
   - Pass upstream manifests into `createRemarkEntryLinks({ externalManifests })` to resolve `@<wiki>:[<system>:]<type>:<id>` links with CI failure on broken targets.
   - Optionally configure `crossWikiSearchFallback: { label, urlTemplate }` on `SearchClientConfig` for zero-result search handoff.
3. **Verification & Reusable CI**
   - Add `wiki.verify.config.mjs` declaring the site's `themeConfig`, `contentDir`, `distDir`, `toc`, `routes`, `performance`, and `smoke` configs for `scripts/spheres-verify.mjs` (`--static`, `--content`, `--dist`, `--browser`, `--equivalence`).
   - Call `.github/workflows/verify-wiki.yml` (`on: workflow_call`) from the partner repo's workflow so static checks, content validation, site build, browser smoke, UX fuzzing, and Lighthouse run identically across all wikis.
4. **Core Package Rollout**
   - Configure Renovate or Dependabot to open automated PRs whenever `@spheres-wiki/core` publishes a new release, gated by `verify-wiki.yml`.

---

## Open Decisions (Defer Until Milestone 1)

- **Package distribution:** Choose between public npm (`@spheres-wiki/core`), GitHub Packages, or version-tagged git dependencies for consuming `@spheres-wiki/core` in partner repos.
- **Root hosting migration trigger:** Keep `spheres.wiki` on GitHub Pages Free while partner wikis launch on Cloudflare Workers Static Assets Free (or Pages Free); when `spheres.wiki` outgrows GitHub Pages' `1 GB` limit or needs custom headers, choose between **Cloudflare Workers Paid (`$5/mo`, `100k` files, native `404.html`, Spend Management cap)** and **Cloudflare R2 Free + Cache/WAF/Transform Rules + atomic `scripts/deploy-r2.mjs`** (`$0/month`, no file-count cap, no spend auto-shutoff; see [wiki-federation-plan.md](./wiki-federation-plan.md#4-zero-cost-cloudflare-hosting--migration-plan)).
- **Archive handoff:** Decide how retired archive folders in `src/content/other-options-archive/` are removed or linked out once their content goes live on a partner subdomain.
