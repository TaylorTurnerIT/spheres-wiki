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

## Track 2 — Remaining P2/P3 Code, UI, and SEO Issues

**Goal:** Close every remaining site-behavior, browser-rendering, and metadata defect in GitHub Issues.

| Priority | Issue | Scope | Notes / Blocker |
| --- | --- | --- | --- |
| Bug | `#62` | Windows Firefox flashes sphere title and icon white during link navigation | Needs Windows Firefox reproduction comparing navigation with `PageHeading.astro` named transition disabled |
| P2 | `#24` | Replace Fontsource CSS patching (`scripts/patch-fontsource.mjs`) with a supported no-shift font loading strategy | Eliminates brittle `node_modules` mutation at install time |
| P2 | `#47` | Define canonical URLs, per-page metadata, and crawl policy (`noindex`/canonical) for deferred tab fragments | Also closes `SPEC.md` `T26`/`T27` |
| P3 | `#56` | Synchronize theme-change transitions across page elements | Related visual polish after PR `#34` |
| P3 | `#49` | Replace `/recent-changes/` placeholder with a real changelog (`SPEC.md` `T10`) | Generate from git history or curated release notes |

---

## Track 3 — Feature Completion & Core System Expansion

**Goal:** Deliver advertised features and bring Might, Guile, and Champions up to usable player-facing parity with Power.

1. **Wire saved content preferences (`#46`, `SPEC.md` `T39`/`T40`)**
   - Define verified content provenance/version metadata (Official, 3PP, April Fools, Original/Ultimate/Polished).
   - Apply one shared filter policy across `/search/`, `/feats/`, `/tags/[tag]/`, and sphere/class lists, including deferred rows and View Transitions.
   - Remove the WIP notice from `/preferences/` once end-to-end filtering works.
2. **Finish Might, Guile, and Champions getting-started pages (`#45`, `SPEC.md` `T8`/`T14`)**
   - Publish source-grounded "Using" and "How to Build" guides for Practitioners (Might), Operatives (Guile), and Champions.
   - Wire Martial, Trade, and Unified tradition guidance and replace the disabled "Coming soon" cards on `/might/`, `/guile/`, and `/champions/`.
3. **Complete core class coverage (`#44`, `SPEC.md` `T11`)**
   - Current state: Power 12 classes, Guile 1 class (Courser), Might 0 classes, Champions 0 classes.
   - Import core-book class rosters, progression tables, class features, and class traits in system-sized batches using the existing unified `[system]/classes/[class].astro` pipeline.

---

## Track 4 — 1:1 Wikidot Content Parity & Long-Term Catalog

**Prerequisite:** Requires access to the `spheresofpower-wikidot-archive` export (not currently present under `/Users/taylor/Projects/`) or direct verification against the live Wikidot site.

1. **Sphere content parity (`SPEC.md` `T73`–`T99`)**
   - **Guile (fastest win):** `T92`–`T98` — re-verify 2026-06-13 gaps against current files, add missing overview/package sections, Faction tables, and 5 missing talents.
   - **Power:** `T73`–`T79` — add 2 missing sphere pages (Bear, Technomancy), remaining 5 missing talents (`T74`), 20 missing feats (`T75`), Mind Dreamscapes appendix (`T78`), Fallen Fey TOC fix (`T79`).
   - **Might:** `T80`–`T91` — work sphere-by-sphere (Shield, Equipment, Leadership, Wrestling, Gladiator, Trap, Brute, plus single-talent and overview gaps).
   - **Verification:** `T99` — re-run cross-system completeness audit across all 64 spheres.
2. **Structural content refactors**
   - `T104`: Unify `dualSphere` as single source of truth (`docs/cavekit-dual-sphere-refactor.md`).
   - `T41`–`T43`: Resolve 17 multi-sphere tags, audit 16 unused tags, and show sphere links on `/tags/[tag]/`.
   - `T13`: Wire `ErrataNotice` onto sphere/talent detail pages.
3. **Long-term catalog expansion ([TODO.md](../TODO.md))**
   - Martial and Trade traditions (with interactive builders matching Casting Traditions).
   - Spheres system archetypes and PF1e conversion archetypes.
   - Magic/Martial/Skill/Champion options, prestige classes, gear & magic items, and dedicated browse index pages.
