# Pre-Release Audit Playbook

Repeatable 6-agent audit protocol for verifying Spheres Wiki readiness before public release and after remediation batches.

---

## 1. Swarm Architecture

Run **six read-only review subagents in parallel** using `gemini-4-hydrogen` (`thought_level: "high"`), each assigned a non-overlapping domain:

1. **Discover capabilities once per thread:**
   - Call `orchestrator_capabilities` with `search: "hydrogen"` to confirm `providerInstanceId: "antigravity"` and `model: "gemini-4-hydrogen"`.
2. **Launch 6 parallel `delegate_task` calls** with:
   - `mode: "async"`
   - `isolation: "shared"`
   - `role: "review"`
   - `interactionMode: "default"`
   - `target: { providerInstanceId: "antigravity", model: "gemini-4-hydrogen", options: { thought_level: "high" } }`
3. **Mandatory subagent rules in every prompt:**
   - Read-only audit: do not create, edit, delete, or commit any file.
   - Do not spawn nested subagents.
   - Cite exact file paths, line numbers, command outputs, counts, and sampled examples.
   - Do not guess or assume; mark external checks (such as live HTTP reachability or off-repo legal permissions) as unverified when running offline.
   - Group output strictly into **P0 — Release Blockers**, **P1 — High Priority**, **P2 — Post-Launch / Nice-to-Have**, and **Verified Clean**.

---

## 2. The Six Audit Domains

### Auditor 1 — Legal/OGL, Privacy, Launch Copy & Store Metadata
- **OGL (`SPEC C5`):** Cross-check every live commercial book (non-`staged`, non-`__built-in__`, non-`(Community)`, at least 1 `.md` entry) against `src/content/__built-in__/articles/legal.md` Section 15 and `_book.yaml` `oglNotice` via `src/lib/ogl.ts`. Verify Product Identity statements, contributor credits, and trademark notices.
- **Privacy (`SPEC V11-V14`):** Grep `src/` for all `localStorage` and `sessionStorage` keys and confirm 1:1 documentation and user deletion paths in `privacy.md` and UI controls. Confirm zero automatic third-party network requests or analytics on page load.
- **Launch Copy:** Check `WikiPage.astro`, `site.ts`, `about`, `contact`, `community-resources`, `recent-changes`, `package.json`, `README.md`, and `TODO.md` for beta banners, `PLACEHOLDER`/`(placeholder)` strings, broken contact info, or internal jargon.
- **Store & `_book.yaml` (`SPEC §P, V35, V64, V94`, `#88`, `#89`, `#90`):** Scan all `src/content/*/_book.yaml` files for `1970-01-01` on commercial books, missing covers, empty books shown in `/store/`, publisher ordering (`bookCuration.ts`), and consistency between Home and `/store/`.

### Auditor 2 — Content Parity, Wikidot Drift, Editions & Taxonomy
- **Wikidot Drift:** Inspect `docs/entry-validation-report.md`, `docs/entry-validation-proof.jsonl`, and `docs/wikidot-inventory.md`. Sample flagged items in high-mismatch pages (`standalone <90%` and `shared-section <95%` recall, plus `missing` items) against the archive to separate real rules truncations/wrong DCs from validator artifacts.
- **Multi-Edition Engine (`SPEC T138, V93, V95`):** Check `editionCounterparts.ts`, `EditionSwitcher.astro`, `spherePage.ts`, `entryDatabase.ts`, and default `polished` mode behavior (dual-sphere links, guide links, edition-neutral books).
- **Staged Isolation (`SPEC V92`, `#170`):** Confirm staged sibling systems stay excluded from `resolveEntries.ts`, `entryDatabase.ts`, routes, search, sitemap, store, tags, and RSS.
- **Taxonomy, Errata & Art:** Check `docs/identity-collision-report.json`, `modifies:` errata patches + `ErrataNotice.astro` wiring (`T13`), multi-sphere/unused tags (`T41-T43`), `dualSphere` consistency (`T104`), and sphere artwork (`V19`).

### Auditor 3 — Core User Flows, Client JS & Interactivity
- **Search & Quick Search:** Audit `searchClient.ts`, `quickSearch.ts`, `headerSearchClient.ts`, and `pagefindClient.ts` for race conditions, offline/error UX, debounce, keyboard/focus handling, and preference sync.
- **Browse Catalogs & Sphere Pages:** Audit `browseFilterClient.ts`, `spherePageClient.ts`, and `tagDetail.ts` for tail fetch errors/retry accessibility, chunk filtering, sorting, and `eligible === 0` empty states.
- **Class Pages & Archetype Swapper:** Audit `ArchetypeSwapper.astro`, `archetypeSwap.ts`, `archetypeSwapDom.ts`, `archetypeSwapTable.ts`, and `classPageClient.ts` for multi-archetype stacking, Back/Forward history integrity, DOM cleanup, and preference interaction.
- **Casting Tradition Builder & Tabs:** Audit `casting-traditions/index.astro` and `tabbedContentClient.ts` for deferred tab error/retry UI, `hashchange`/anchor switching across tabs, validation diagnostics, focus preservation, and preference filtering on hydrated TOCs.
- **Global Widgets:** Audit `globalTooltipClient.ts` (including touch dismissal), `tocEngine.ts`, `collapseClient.ts`, `WikiPage.astro` focus trap, `themeBuilderClient.ts`, and View Transition `AbortController` teardown.

### Auditor 4 — Security/XSS, Spec Drift & Dependencies
- **XSS & Secrets:** Audit all `innerHTML`, `insertAdjacentHTML`, `set:html`, `rehype-raw`, URL param parsing, `localStorage` JSON parsing, `ThemeBuilder` CSS injection guards, `target="_blank"` `rel="noopener noreferrer"`, and scripts/history for hardcoded credentials or tokens.
- **Spec & Architecture Drift:** Verify open/partial `SPEC.md` tasks (`T13`, `T28`, `T41-T43`, `T56`, `T58`, `T72`, `T103`, `T104`, `T136-T138`) and invariants (`V1-V95`, especially `V26-V28`, `V51`, `V63`, `V72`) against actual code.
- **Dependencies & Repo Hygiene:** Review `package.json`, `.fallowrc.json`, `biome.json`, `.pages.yml`, `public/`, broken scripts, open PRs (`gh pr list`), and open issues (`gh issue list`).

### Auditor 5 — SEO, Navigation/IA, Accessibility & Print/CSS
- **SEO & Portability:** Audit `astro.config.mjs`, `robots.txt` / `robots.txt.ts`, `Base.astro`, `Breadcrumb.astro`, `rss.xml.ts`, `404.astro`, and every route in `src/pages/` for `title`, unique `description` (`V6`), canonical URLs, `og:image`/`twitter:image`, `noindex` flags, sitemap exclusions, and hardcoded domain/base-path assumptions.
- **Navigation & IA:** Check `SiteHeader`, `TabNav`, `Sidebar`, `SiteFooter`, `pages/index.astro`, and `404.astro` for orphaned pages or broken desktop/mobile navigation paths.
- **Accessibility & CSS (`WCAG 2.1 AA`):** Check contrast ratios across built-in themes (`designTokens.test.ts`), HTML nesting (`<summary>`, `<label>`), form labels, ARIA roles (`combobox`, `tablist`, `aria-current="page"`), heading hierarchy, View Transition flash (`#62`), and `@media print` completeness (`T28`).

### Auditor 6 — Build/Test Health, CI/CD, Performance & Ops
- **Live Verification Commands (Read-Only):** Run and record exact exit codes, counts, and timings:
  - `bun scripts/check-assets.mjs`
  - `bun run test`
  - `bun run check:static`
  - `bun run check:content`
  - When verifying a release candidate cleanly in an isolated worktree: `bun run build`, `bun run test:browser`, and `bun run test:ux-fuzz`.
- **CI/CD & Performance:** Inspect `.github/workflows/deploy.yml`, `scripts/classify-ci-changes.mjs`, `lighthouserc.json`, `docs/performance-budget.md`, `scripts/check-performance.mjs`, JSON endpoint sizes, and recent `gh run list` runs.
- **E2E Coverage Gaps:** Review `tests/e2e/view-transition-smoke.mjs` and `scripts/fuzz-ux.mjs` against critical user journeys.

---

## 3. Orchestrator Verification & Synthesis Protocol

1. **Wait for all 6 audits** before issuing the final verdict.
2. **Verify P0 claims directly in source:** Before flagging any P0 blocker in the final report, read the cited file/lines yourself (or run the failing check) to confirm the line numbers, root cause, and absence of mitigations elsewhere.
3. **Deduplicate overlaps:** Merge findings reported by multiple auditors (for example, `privacy.md` drift between Audits 1 and 4, or Builder XSS/UX between Audits 3 and 4) into single canonical checklist items with all evidence combined.
4. **Track deltas between passes:** When repeating this audit after a remediation batch, explicitly list:
   - Previously open P0/P1 items now **Verified Fixed**
   - Any **New Regressions** introduced during fixes
   - Remaining open blockers and unverified external surfaces
