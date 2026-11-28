# Spheres Wiki — Multi-Track Roadmap (2026-11)

This roadmap organizes all remaining work on `main` after the October 2026 production-readiness audit fixes (PRs `#51`–`#55`) and the November 2026 maintenance sweep (PRs `#63`/`#64` plus `#18`, `#19`, `#20`, `#21`, `#23`, `#40`, `#42`, `#43`, `#48`, `#50`, `#54`).

---

## Track 1 — Content Quality & LLM Formatting Sweeps

**Goal:** Eliminate Wikidot conversion residue, broken Markdown, and misclassified entries across all 6,253 content files.

1. **Resolve LLM Markdown audit findings across all three systems (396 verified findings across 6,098 files)**
   - **Guile** ([guile-llm-markdown-audit-2026-11.md](./guile-llm-markdown-audit-2026-11.md)): 9 of 9 high-severity findings (including `Table: Resource Budgets` in `requisition.md`) and 38 of 43 medium-severity findings are fixed across PR `#66` and `content/wikidot-archive-parity-fixes`.
   - **Might** ([might-llm-markdown-audit-2026-11.md](./might-llm-markdown-audit-2026-11.md)): 21 of 21 high-severity, 43 of 43 medium-severity (including `Deadly Shot` in `sniper.md` and `Swift Hands`/`Marked Target` in `scoundrel.md`), and 31 of 46 low-severity findings are fixed across PR `#67` and `content/wikidot-archive-parity-fixes`.
   - **Power** ([power-llm-markdown-audit-2026-11.md](./power-llm-markdown-audit-2026-11.md)): All 73 high-severity and mechanical medium-severity findings are fixed across PR `#67`, PR `#68`, and `content/issue-41-non-talent-reclassification` (including all 25 Incanter sphere specializations + 3 missing sub-specializations, `forge-charm.md` footnote 1, `store-structure.md` `Table: Structure`, `whole-set-blast.md` deduplication, `#22` Fallen Fey `seasons.md`, and `#41` 64 non-talent entries moved/reclassified out of `talents/`).
   - **Permanent validator guardrails (`scripts/validate.mjs`):** Added 14 body-markup rules across PR `#65` and PR `#67` (setext headings, `||~`, split GFM tables, `//italics//`, `^^...^^`, `[[[...]]]`, `__...__`, `<INCLUDED-PAGE`, concatenated `## ` headings, `~~~~`, `----`/`-----`, `+ `/`+++ ` Wikidot headings, raw `<sup>` note/source wrappers, and stray inline book citation brackets).
3. **Non-talent classification defects (`#22`, `#41`) — Complete**
   - `#22` is fixed in PR `#68` (duplicated Fallen Fey `seasons.md` removed with regression test).
   - `#41` is fixed on `content/issue-41-non-talent-reclassification` (64 verified non-talent entries removed/reclassified out of `talents/`, preserving all rules prose, source attribution, and overview anchors with regression tests; confirmed `protection/talents/adaptation.md` is a real advanced talent).

---

## Track 2 — Remaining P2/P3 Code, UI, and SEO Issues — Complete (PR `#71`)

| Priority | Issue | Scope | Status |
| --- | --- | --- | --- |
| Bug | `#62` | Windows Firefox flashes sphere title and icon white during link navigation | Addressed in PR `#71` (named transition paint/compositing fix; manual Windows Firefox check remains open for user confirmation) |
| P2 | `#24` | Replace Fontsource CSS patching (`scripts/patch-fontsource.mjs`) with a supported no-shift font loading strategy | Complete (PR `#71`: `src/styles/fonts.css` with `font-display: optional` + 3 upright Latin preloads; `patch-fontsource.mjs` removed) |
| P2 | `#47` | Define canonical URLs, per-page metadata, and crawl policy (`noindex`/canonical) for deferred tab fragments | Complete (PR `#71`, closes `SPEC.md` `T26`/`T27`) |
| P3 | `#56` | Synchronize theme-change transitions across page elements | Complete (PR `#71`) |
| P3 | `#49` | Replace `/recent-changes/` placeholder with a real changelog (`SPEC.md` `T10`) | Complete (PR `#71`: curated `src/data/changelog.ts`) |

---

## Track 3 — Feature Completion & Core System Expansion — Complete (PRs `#72`–`#74`)

1. **Wire saved content preferences (`#46`, `SPEC.md` `T39`/`T40`) — Complete (PR `#73`)**
   - Wired `pref:*` filtering across `/search/`, `/feats/`, `/tags/[tag]/`, sphere pages, and Pagefind metadata, removed the `/preferences/` WIP banner, and updated `/privacy/`.
2. **Finish Might, Guile, and Champions getting-started pages (`#45`, `SPEC.md` `T8`/`T14`) — Complete (PR `#72`)**
   - Published 9 source-grounded guides and tradition overviews across Might, Guile, and Champions and wired all system index cards and sidebar links.
3. **Complete core class coverage (`#44`, `SPEC.md` `T11`) — Complete (PR `#74`)**
   - Imported all 13 Might, Guile, and Champions core classes and 193 class features alongside the 12 Power classes and Operative (Guile). Selectable class traits follow in parallel content PRs.

---

## Track 4 — 1:1 Wikidot Content Parity & Long-Term Catalog

1. **Sphere content parity (`SPEC.md` `T73`–`T99`) — Complete (PR `#70` + Power Parity PR)**
   - **Guile (`T92`–`T98`) & Might (`T80`–`T91`):** Complete in PR `#70` (51 missing talents from Baron's Imposing Mausoleum and Diamond Spheres: Erudition & Esoterica, Survivalism packages, Leadership Troop Subtype, Warleader Dispiriting Roar).
   - **Power (`T73`–`T79`):** Complete (Bear sphere with 28 talents, Technomancy sphere with 34 talents, 24 missing Power talents, 16 missing Power sphere feats, Mind Psychic Dueling cleanup, and `[[collapsible]]` validator guard).
   - **Verification (`T99`):** All 64 spheres (25 Power, 24 Might, 15 Guile) verified against `TaylorTurnerIT/spheresofpower-wikidot-archive` with 0 missing spheres or talents.
2. **Active content expansion (in progress via parallel porting)**
   - Master Wikidot archive inventory (Spheres pages and abilities; non-Spheres sibling systems deferred as out of scope for now).
   - Selectable class traits for Might, Guile, and Champions core classes.
   - Might, Guile, and Champions feats parity.
   - Traditions, drawbacks, boons, and oaths parity across all four systems.
   - Core rules articles and class archetypes (Power, Might, Guile, Champions, then PF1e conversion archetypes).
3. **Structural content refactors (future)**
   - `T104`: Unify `dualSphere` as single source of truth (`docs/cavekit-dual-sphere-refactor.md`).
   - `T41`–`T43`: Resolve 17 multi-sphere tags, audit 16 unused tags, and show sphere links on `/tags/[tag]/`.
   - `T13`: Wire `ErrataNotice` onto sphere/talent detail pages.
