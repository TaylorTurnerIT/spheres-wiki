# Partner System Wikis — Architecture & Rollout Plan

> **Status:** 4-package monorepo foundation (`#324`: `@spheres-wiki/core`, `@spheres-wiki/pf1e`, `@spheres-wiki/spheres`, `sites/spheres`) is **landed on `main`**. Rolling out partner wikis **fastest-first**, starting with **`akashic.spheres.wiki`** (`#364`) as the live canary.

## Goal

Run focused sister and partner wikis for sibling rulesets (starting with **Spheres 5e** at `5e.spheres.wiki`) and Pathfinder 1e subsystems/publishers on `*.spheres.wiki` subdomains (for example, `kineticist.spheres.wiki`, `arcforge.spheres.wiki`, `mythic.spheres.wiki`, and `strange-magic.spheres.wiki`). Each wiki gets its own themed home page, scoped Pagefind search, and contributor permissions, while importing shared packages so layouts, components, styles, and validators stay consistent across every site.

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
   Partner wikis for non-Drop Dead Studios systems display parameterized per-site footer and header attribution via `WikiSiteConfig` (removing the hardcoded Drop Dead Studios string in `packages/core/src/components/SiteFooter.astro`), for example: *"Hosted on the Spheres Wiki Network — independent fan-maintained PF1e reference, not affiliated with Drop Dead Studios, Diamond Recreational Studios, or Paizo."*

5. **3-Click Accessibility Rule (all partner and sister wikis).**
   - **100% of site content must be reachable in 3 clicks or fewer from Home** through a pleasant navigation UX that matches the game system's natural table workflow (without relying solely on search).
   - **Aggregate-page clarification:** Clicking through to an individual item's standalone detail page does **not** count as an extra click when that item's complete rules content is already rendered on the aggregate page (for example, how a Sphere page on `spheres.wiki` renders every talent in full while also linking to standalone talent detail routes).
   - **Design guidance:** Favor flat, filterable `BrowseTable` views or full-content aggregate pages, real clickable links inside Home directory cards, and persistent left-sidebar direct links rather than nested intermediate menu hubs.

---

## Modular Package Architecture (4-Package 2×2 Layout)

Supporting both PF1e Spheres (`spheres.wiki`), D&D 5e Spheres (`5e.spheres.wiki`), and non-Spheres PF1e partner wikis (`kineticist.spheres.wiki`, `arcforge.spheres.wiki`, etc.) separates cleanly across two orthogonal axes — **base ruleset** (`pf1e` vs `dnd5e`) and **subsystem** (`spheres` vs site-local):

| Site | Ruleset Package | Subsystem Package |
| --- | --- | --- |
| **`spheres.wiki`** | `@spheres-wiki/pf1e` | `@spheres-wiki/spheres` |
| **`akashic.spheres.wiki`** *(Fastest-First Canary, `#364`)* | `@spheres-wiki/pf1e` | Akashic (site-local + `@spheres:` cross-links + Metzofitz/d20pfsrd ETL) |
| **`mythic.spheres.wiki`** *(Priority PF1e Partner, `#342`)* | `@spheres-wiki/pf1e` | Mythic (site-local + `@spheres:` cross-links + Character Tracker) |
| **`5e.spheres.wiki`** (`#340`) | `@spheres-wiki/dnd5e` | `@spheres-wiki/spheres` |
| **`kineticist.spheres.wiki`** | `@spheres-wiki/pf1e` | Kineticist (site-local) |

No shared UI or build logic should be copy-pasted across repositories.

| Package | Owns | Does NOT Own |
| --- | --- | --- |
| **`@spheres-wiki/core`** | Layouts (`Base`, `WikiPage`, `ArticlePage`, `SiteFooter`, `SiteHeader`, `Sidebar`, `Breadcrumb`), generic UI primitives (`EntryCard`, `EntryDetailPage`, `BrowseTable`, `BrowseControls`, `TabbedContent`, `SectionHeading`, `TagBadge`, `SourceBookCallout`, `ErrataNotice`, `StoreBar`, `RecentJumpStrip`, `ClassProgressionTable`), 21-theme OKLCH engine + `ThemeBuilder` + `sw_ui` cookie, content engine (`entryNormalization`, `entryIdentity`, `renderBody`, `remarkEntryLinks`, `searchManifest` compact v2, `ogl.ts` supporting `license: "ogl-1.0a" \| "cc-by-4.0"`), and shared CI validators (`spheres-verify.mjs`, `fuzz-ux.mjs`, `check-idioms.mjs`, `verify-wiki.yml`) | PF1e math, 5e math, Spheres terminology, or Drop Dead Studios branding |
| **`@spheres-wiki/spheres`** | Shared Spheres UI & assets reused by both PF1e `spheres.wiki` and `5e.spheres.wiki`: `SphereIcon.astro` + `src/assets/spheres-icons/` medallions, sphere talent/variant/drawback grouping (`categorize.ts`), `SphereRightRail.astro`, `SphereRelatedSections.astro`, system accent presets (`power`, `might`, `guile`, `champions`), and the parameterized Tradition Builder shell (PF1e Casting Traditions + 5e Casting & Martial Traditions with URL state + Markdown/JSON export) | PF1e-only BAB/archetype math or 5e-only proficiency/subclass math |
| **`@spheres-wiki/pf1e`** | PF1e BAB/Fort/Ref/Will progression (`classProgression.ts`), `ArchetypeSwapper` + Bron-Kerbosch conflict algebra (`archetypeSwap.ts`, `archetypeSwapInvariants.ts`), Favored Class Bonuses, PF1e feat categories, PF1e magic item slots/CL/gp | Spheres talents, 5e rules, or site-specific routes |
| **`@spheres-wiki/dnd5e`** | 5e Proficiency Bonus (`+2`–`+6`), 5e class table formatting, additive **Subclass Picker** (pick 1 at level 1/2/3), Backgrounds, 5e Feats, 5e Magic Items (rarity + attunement), and 5e action/concentration/rest tag helpers | PF1e BAB/saves/archetype swaps |
| **Each site repo (`sites/spheres`, `5e-spheres-wiki`, `kineticist-wiki`, …)** | `site.config.ts`, `theme.config.ts`, `src/content/` book folders (`_book.yaml` + `.md`), site-specific cover art & hero art, custom site tools (e.g., Kineticist builder), and a thin CI caller for `verify-wiki.yml` | Duplicated core/ruleset/spheres components |

### Keeping sites in sync

- Publish `@spheres-wiki/core`, `@spheres-wiki/spheres`, `@spheres-wiki/pf1e`, and `@spheres-wiki/dnd5e` as versioned packages (npm or GitHub Packages) consumed by `spheres.wiki`, `5e.spheres.wiki`, and every partner repository.
- Use Renovate or Dependabot across repositories so bug fixes, accessibility improvements, and styling updates roll out via automated dependency PRs gated by `verify-wiki.yml`.
- Parameterize `SITE_ORIGIN`, `SITE_TITLE`, `SYSTEMS` (generalized to a site's subsystem registry), and navigation so shared packages never hardcode `spheres.wiki` or Drop Dead Studios strings.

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

## Fastest-First Rollout Strategy (Active Plan)

Because `@spheres-wiki/core` and `@spheres-wiki/pf1e` are already extracted as workspace packages, small PF1e partner wikis with already-archived Markdown content can stand up and deploy quickly on Cloudflare Workers Static Assets Free (`$0/mo`, `< 20,000` files). We roll them out **fastest-first** to prove the full multi-site pipeline early and accumulate reusable converters along the way:

1. **Wave 1 — Live Canary (`akashic.spheres.wiki`, `#364`):**
   - Only `45` archived Markdown files in `sites/spheres/src/content/akashic-mysteries-archive/akashic/articles/`, zero new ruleset package (`core` + `pf1e`), and real `@spheres:` cross-links back to *Akashic Spheres: Unwoven Magic* and *Spheres of Akasha* on `spheres.wiki`.
   - Proves subdomain DNS, Cloudflare `$0/mo` deploy, `<NetworkSwitcher />`, `sw_ui` cross-subdomain dark mode, and custom Akashic-native color taxonomy + hero design (not Spheres' 4-sphere layout).
   - Doubles as the launchpad for a **reusable long-term Library of Metzofitz + d20pfsrd converter** to audit and pull missing OGL Akashic content (and later feed Kineticist, Strange Magic, Pact Magic, and Mythic).
2. **Wave 2 — Quick Already-Archived PF1e Wins:**
   - Reuse the proven `sites/<partner>/` template and Metzofitz/d20pfsrd ETL to ship other small archived PF1e partner wikis quickly: **`jade-oath.spheres.wiki`** (`40` files), **`templates.spheres.wiki`** (`103` uniform template files), **`kineticist.spheres.wiki`** (`58+` files, Milestone 1 browse/search MVP before builder), **`gonzo.spheres.wiki`** (`71`), **`pact-magic.spheres.wiki`** (`99`), **`cthulhu.spheres.wiki`** (`124`), and **`strange-magic.spheres.wiki`** (`132`).
3. **Wave 3 — Flagship Multi-PR Partner & Sister Wikis:**
   - **`mythic.spheres.wiki` (`#342` — Game-Priority PF1e Partner):** Full Paizo *Mythic Adventures* OGL + 463 archived Wikidot files (`7,560` entries) + standalone Mythic Character Tracker.
   - **`5e.spheres.wiki` (`#340` — Sister Edition):** Build `@spheres-wiki/dnd5e`, reuse `@spheres-wiki/spheres` (`~80%` shared UI/icons/Tradition Builder), and import `spheres5e.wikidot.com`.
   - **Author Claim Page (`/authors/`, `#361`):** Parked for later — lets official creators and 3PP authors prove authorship, join as contributors, customize themes, and connect custom domains.

---

## Proposed Partner & Sister Wikis (Complete Catalog from Original Wiki Content)

Beyond the core PF1e Spheres wiki (`spheres.wiki`), the existing original Wikidot content and Drop Dead Studios' sibling 5e Wikidot map directly onto **12 proposed partner and sister wikis**:

### Tier A — Canary, Priority Sister Edition & First Partner Wikis

| Proposed Subdomain | Wiki Name | Base Ruleset & Packages | Source / Existing Archive | Scope & Notes |
| --- | --- | --- | --- | --- |
| **`akashic.spheres.wiki`** | **Akashic Mysteries Wiki** *(Fastest-First Canary, `#364`)* | PF1e (`core` + `pf1e`) | `akashic-mysteries-archive/akashic/` (`45` files archived) + new Library of Metzofitz & d20pfsrd | Veilweaving rules, Vizier/Guru/Daevic/Rajah/Zodiac/Nexus/Eclipse/Radiant + expanded LoM/d20pfsrd classes, veils, chakra binds, investitures, feats, races, and items; Akashic-native color taxonomy + hero; `@spheres:` cross-links to *Akashic Spheres: Unwoven Magic* and *Spheres of Akasha* on `spheres.wiki`. |
| **`mythic.spheres.wiki`** | **Mythic Rules Wiki** *(Priority PF1e Partner, `#342`)* | PF1e (`core` + `pf1e`) | `mythic-rules-archive/mythic/articles/` (**394 files** archived; 463 total in Wikidot archive) + Paizo *Mythic Adventures* OGL | 11 Mythic Paths (6 core + Universal + Psionic + Genius, Living Saint, Overmind, Stranger), 28+ Mythic Class Options pages, 19 Mythic Feat collections, 14 Mythic Spell & Psionic Power collections, Mythic Magic Items/Curses/Traps/Rules, **296 Mythic Monsters (`CR`/`MR`)**, and client-side Mythic Character Tracker; cross-links to the 4 *Mythic Spheres* books on `spheres.wiki`. |
| **`5e.spheres.wiki`** | **Spheres 5e Wiki** (`#340`) | D&D 5e (`core` + `spheres` + `dnd5e`) | `spheres5e.wikidot.com` (same Wikidot markup as PF1e) | Drop Dead Studios *Spheres of Power 5e*, *Spheres of Might 5e*, *Spheres of Guile 5e* / expansions. Reuses Sphere icons, talent grouping, and Tradition Builder (for both Casting & Martial Traditions); adds 5e Subclass Picker, Proficiency Bonus tables, Backgrounds, Variants, and `ogl-1.0a` / `cc-by-4.0` license checks. At ~3,000–5,000 pages, fits easily inside Cloudflare Workers Static Assets Free (`< 20,000` files, `$0/mo`). |
| **`kineticist.spheres.wiki`** | **Kineticist Wiki** | PF1e (`core` + `pf1e`) | `other-options-archive/other-options/` (58+ Kineticist articles archived) + Library of Metzofitz | *Kineticists of Porphyra I–IV* and *Legendary Kineticists I–II*: 12 elements, simple/composite blasts, elemental defenses, infusions, utility wild talents, 30+ archetypes, feats, spells, magic items, plus a streamlined Kineticist Builder. |

### Tier B — Quick Already-Archived PF1e Partner Wikis & Lower-Priority Lines

| Proposed Subdomain | Wiki Name | Current Archive Directory | Entries | Publisher / Source | Notes & Cross-Links |
| --- | --- | --- | ---: | --- | --- |
| **`jade-oath.spheres.wiki`** | **Heroes of the Jade Oath Wiki** | `heroes-of-the-jade-oath/jade-oath/` | 40 | Rite Publishing | Fast Wave 2 deploy; Jade Oath setting classes, archetypes, races, feats, spells, and martial/ki traditions. |
| **`templates.spheres.wiki`** | **Creature Templates Compendium** | `creature-templates-compendium/creature-templates/` | 103 | Wikidot Archive | Fast Wave 2 deploy; uniform PF1e creature templates reference with CR adjustments, type changes, and traits. |
| **`gonzo.spheres.wiki`** | **Gonzo Wiki** | `gonzo-archive/gonzo/` | 71 | Little Red Goblin Games | Gonzo classes, archetypes, races, feats, and genre-mashup PF1e options. |
| **`pact-magic.spheres.wiki`** | **Pact Magic Wiki** | `grimoire-of-lost-souls/pact-magic/` | 99 | Radiance House | *Grimoire of Lost Souls*: Pactmaker classes, constellations, spirits, seals, rituals, feats, and occult pact rules. |
| **`cthulhu.spheres.wiki`** | **Cthulhu Mythos PF1e Wiki** | `sandy-petersens-cthulhu-mythos/cthulhu-mythos/` | 124 | Petersen Games | *Sandy Petersen's Cthulhu Mythos for Pathfinder*: races, cults, Great Old Ones/Outer Gods, dread/insanity, Mythos spells, rituals, and alchemical/magic items. |
| **`strange-magic.spheres.wiki`** | **Strange Magic Wiki** | `strange-magic-archive/strange-magic/` | 132 | Interjection Games | Ethermagic (Ethermancer/Ethermagus), Truenaming, Composition/Cantor, Cartomancy, Herbalism, Breakdancer, Runesmithing, and manifestations. |
| **`arcforge.spheres.wiki`** | **Arcforge Wiki** *(lower priority)* | Legendary Games *Arcforge* line (695 Spheres entries stay canonical on `spheres.wiki`) | 695 (Spheres) | Legendary Games | Non-Spheres PF1e Arcforge tech, psionics, classes, and setting rules; cross-links to `spheres.wiki` via `@spheres:...`. |

### Tier C — Remaining Small Original-Wiki Archives

| Proposed Home | Current Archive / Books | Entries | Publisher / Source | Notes |
| --- | --- | ---: | --- | --- |
| **`extras.spheres.wiki`** *(or bundled misc PF1e hub)* | Remaining non-Kineticist files in `other-options-archive/other-options/` | ~23 | Various 3PP | Skill Challenges (Chase Challenges, Contests, Influence Challenges, Verbal Duels), *Justicar* Prestige Class, *Dark Schools*, *Sutra Magic*, *Cantor Hymns*, *Critical Hit/Fumble Deck Tables*, and *Random Motivation Generator*. |
| **`seraphs.spheres.wiki`** *(optional publisher partner)* | `city-of-seven-seraphs/` (35 Spheres entries remain on `spheres.wiki`) | 35 (Spheres) | Lost Spheres Publishing | Optional companion setting wiki if Lost Spheres Publishing wants non-Spheres *City of Seven Seraphs* material hosted alongside cross-links to `spheres.wiki`. |

---

## Priority Partner Plan: `mythic.spheres.wiki` (PF1e Mythic + 3PP + Tracker, `#342`)

- **Content scope:** Combine **all Paizo Pathfinder 1e *Mythic Adventures* OGL content** (6 core paths, base mythic rules, feats, spells, legendary items/artifacts, monsters, traps) with **all 394 archived 3PP Wikidot files** (`src/content/mythic-rules-archive/mythic/articles/`: 4 extra paths, Psionic Path Abilities, 28+ Mythic Class Options sets, 19 feat collections, 14 spell/psionic collections, and 296 mythic monsters), plus `@spheres:...` cross-links to the 4 *Mythic Spheres* books canonical on `spheres.wiki`.
- **Talent-grade structured schema:** Decompose monolithic Wikidot list pages into individually typed, tagged, filterable Markdown entries matching Spheres' content ergonomics:
  - `mythic-path` (`hpPerTier`, `pathFeatures[]`, accent color, icon)
  - `path-ability` (`path`, `minTier`: `1 | 3 | 6`, `abilityType`: `Ex | Su | Sp`, `mythicPowerCost?`, `repeatable?`, `requires?`, `tags[]`)
  - `mythic-feat` (`category`, `baseFeat?`, `requires?`, `tags[]`)
  - `mythic-spell` (`baseSpell`, `school`, `classes[]`, `mythicPowerCost`, `augmentedTier?`, `tags[]`)
  - `mythic-class-option` (`className`, `optionKind`, `minTier?`, `requires?`, `tags[]`)
  - `mythic-item` (`itemKind`: artifact/wondrous/weapon/armor/legendary-ability, `slot?`, `cl?`, `price?`)
  - `mythic-monster` (`cr`, `mr`, `creatureType`, `alignment`, `size`)
  - `article` (core Mythic rules: Trials, Flaws, Legendary Items, Inherent Advancement, MCA Rules, Universal Monster Rules)
- **Standalone Mythic Character Tracker:** Because the Mythic half of a PF1e character is largely orthogonal to the base PF1e sheet, build a client-side tracker (URL-fragment shareable + `localStorage` saved characters + Markdown/JSON/print export, reusing the Casting Traditions Builder architecture):
  - **Tier `1`–`10` auto-progression:** Mythic Power pool (`3 + 2 × Tier` + feat/ability bonuses), Surge die (`1d6` → `1d8` → `1d10` → `1d12`), Bonus HP (`Tier × path hpPerTier`), Base Mythic Abilities (Hard to Kill, Amazing Initiative, Recuperation, Mythic Saves, Force of Will, Unstoppable, Immortal, Legendary Hero), Ability Score increases (Tiers 2/4/6/8/10), and Mythic Feat slots (Tiers 1/3/5/7/9).
  - **Build & Live Table Mode:** Primary Path + optional Dual Path, Path Feature, tier-gated Path Abilities (T1/T3/T6 + Universal), Mythic Feats, Mythic Spells, Mythic Class Options, Mythic Flaw, Legendary Item abilities, plus clickable Mythic Power pips with 8-hour rest reset.

---

## Sister Site Plan: `5e.spheres.wiki` (Spheres 5e Port, `#340`)

- **Why it is high-leverage:** `spheres5e.wikidot.com` runs on the exact same Wikidot markup as `spheresofpower.wikidot.com` and shares the same Spheres mental model (Power, Might, Guile, Champions, Talents, Drawbacks, Boons, Traditions, Sphere icons). Splitting `@spheres-wiki/spheres` out of `sites/spheres` in Option B (`#324`) lets both wikis share ~80% of their UI, theming, icons, and Tradition Builder code.
- **5e-specific differences isolated in `@spheres-wiki/dnd5e`:**
  1. **Classes & Subclasses:** 5e classes use Proficiency Bonus (`+2`–`+6`) and additive Subclasses (pick 1 at level 1/2/3) rather than PF1e BAB/Fort/Ref/Will and multi-archetype replacement conflict graphs.
  2. **Traditions & Variants:** Both *Spheres of Power 5e* and *Spheres of Might 5e* have Traditions (Casting Traditions + Martial Traditions, each with Boons & Drawbacks), plus Variants, Spell Points, Martial Focus, and 5e action/concentration/rest tags.
  3. **Licensing (`ogl.ts`):** Support `license: "ogl-1.0a" | "cc-by-4.0"` in `_book.yaml` so both OGL 1.0a Spheres 5e books and any CC-BY-4.0 SRD 5.1/5.2 material pass automated CI attribution checks.
  4. **Search & Domain Separation:** Keep `5e.spheres.wiki` on its own subdomain and Pagefind index so PF1e and 5e rules never bleed into each other by default, while sharing dark/light theme and reading scale via `.spheres.wiki`'s `sw_ui` cookie and `<NetworkSwitcher />`.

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
5. **3-Click Navigation Compliance**
   - Verify that every public rules entry on the partner wiki is reachable in `<= 3` clicks from Home via Home directory cards, top-level nav, persistent left sidebar, and flat filterable `BrowseTable` or full-content aggregate views (standalone detail pages whose complete rules text already renders on an aggregate page do not count as an extra click). Avoid multi-level intermediate menu hubs.

---

## Open Decisions (Defer Until Milestone 1)

- **Package distribution:** Choose between public npm (`@spheres-wiki/core`), GitHub Packages, or version-tagged git dependencies for consuming `@spheres-wiki/core` in partner repos.
- **Root hosting migration trigger:** Keep `spheres.wiki` on GitHub Pages Free while partner wikis launch on Cloudflare Workers Static Assets Free (or Pages Free); when `spheres.wiki` outgrows GitHub Pages' `1 GB` limit or needs custom headers, choose between **Cloudflare Workers Paid (`$5/mo`, `100k` files, native `404.html`, Spend Management cap)** and **Cloudflare R2 Free + Cache/WAF/Transform Rules + atomic `scripts/deploy-r2.mjs`** (`$0/month`, no file-count cap, no spend auto-shutoff; see [wiki-federation-plan.md](./wiki-federation-plan.md#4-zero-cost-cloudflare-hosting--migration-plan)).
- **Archive handoff:** Decide how retired archive folders in `src/content/other-options-archive/` are removed or linked out once their content goes live on a partner subdomain.
