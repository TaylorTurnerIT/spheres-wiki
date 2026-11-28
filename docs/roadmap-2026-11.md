# Spheres Wiki — Multi-Track Roadmap (2026-11)

This roadmap organizes all remaining work on `main` after the October 2026 production-readiness audit fixes (PRs `#51`–`#55`) and the November 2026 maintenance sweep (PRs `#63`/`#64` plus `#18`, `#19`, `#20`, `#21`, `#23`, `#40`, `#42`, `#43`, `#48`, `#50`, `#54`).

---

## Track 1 — Content Quality & LLM Formatting Sweeps

**Goal:** Eliminate Wikidot conversion residue, broken Markdown, and misclassified entries across all 6,253 content files.

1. **Resolve LLM Markdown audit findings across all three systems (396 verified findings across 6,098 files)**
   - **Guile** ([guile-llm-markdown-audit-2026-11.md](./guile-llm-markdown-audit-2026-11.md)): 102 findings across 1,084 files — 8 of 9 high-severity and 38 of 43 medium-severity findings are fixed in PR `#66`. Remaining: verify and restore the missing Resource Budgets table in `requisition.md`, plus 4 medium and 50 low-severity polish items.
   - **Might** ([might-llm-markdown-audit-2026-11.md](./might-llm-markdown-audit-2026-11.md)): 110 findings across 1,435 files — 19 of 21 high-severity, 42 of 43 medium-severity, and 31 of 46 low-severity findings are fixed on `content/might-power-formatting-fixes`. Remaining: source-verified missing rules (`sniper.md` `Deadly Shot`, `scoundrel.md` `Marked Target`, `craft-ooze.md` oozing vat) and 15 minor low-severity items.
   - **Power** ([power-llm-markdown-audit-2026-11.md](./power-llm-markdown-audit-2026-11.md)): 184 findings (73 high, 78 medium, 33 low) across 3,579 files — 78 Power files (all non-`#41`/`#22` Wikidot artifacts, raw HTML `<sup>`/`<a data-tooltip>`, caret footnotes, 7 duplicated base-talent files, `permanent-illusion.md`/`mimeses.md` split, and 45+ medium-severity fixes) are fixed on `content/might-power-formatting-fixes`. Remaining: `#41`/`#22` non-talent files in `talents/`, splitting the 6 concatenated Incanter sphere-specialization files into 21 standalone `class-trait` files, and source-verified missing tables/footnotes.
   - **Permanent validator guardrails (`scripts/validate.mjs`):** Added 14 body-markup rules across PR `#65` and `content/might-power-formatting-fixes` (setext headings, `||~`, split GFM tables, `//italics//`, `^^...^^`, `[[[...]]]`, `__...__`, `<INCLUDED-PAGE`, concatenated `## ` headings, `~~~~`, `----`/`-----`, `+ `/`+++ ` Wikidot headings, raw `<sup>` note/source wrappers, and stray inline book citation brackets).
3. **Fix non-talent classification defects (`#41`, `#22`)**
   - `#22`: Remove or reclassify the duplicated Fallen Fey `Seasons` entry (exact duplicate of `fallen-fey-setting-application.md`).
   - `#41`: Re-inventory remaining rules prose and companion archetypes sitting in `talents/` (`familiar.md`, `distinct-kin.md`, `companion-details.md`, `keep-it-moving.md`, Death alignment subsections) and move them to overview/article/rules surfaces while preserving anchors.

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
