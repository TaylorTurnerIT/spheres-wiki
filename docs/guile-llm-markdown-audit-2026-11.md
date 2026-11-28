# Spheres of Guile — Parallel LLM Markdown Quality Audit

**Date:** 2026-11-27
**Scope:** All 1,084 Markdown files under `src/content/**/guile/**/*.md` (15 spheres plus feats, classes, archetypes, articles, and tags), audited in 5 parallel batches.
**Result:** 102 verified findings (9 high, 43 medium, 50 low).

> Note: All 9 high-severity findings (including `Table: Resource Budgets` restored in `requisition.md` from `spheresofpower-wikidot-archive/pages/faction.txt`) and 38 of 43 medium-severity findings were fixed across PR #66 and `content/wikidot-archive-parity-fixes`. The remaining medium items (`natural-artifice.md`, `trophy.md`, `investigation.md`, `survivalism.md`) and the 50 low-severity style items are left for follow-up.

## Summary by Severity

| Severity | Count | Key Patterns |
| --- | ---: | --- |
| High | 9 | Raw `<INCLUDED-PAGE>` converter tags (2 fixed), broken `+` bullet lists (2 fixed), missing Resource Budgets table, 4-space indented code blocks in prose, lazy bullet continuations merging items, unclosed parens in headings |
| Medium | 43 | Squashed Faction retainer statblocks, merged `**Target:**` / `**Disable Device DC:**` lines across Infiltration, unbalanced parens, stray `[DRS]` / `[approach]` tags, missing terminal punctuation, doubled words (`to to`, `the the`), 1-space nested bullets |
| Low | 50 | Missing blank lines before headings/lists, colons outside bold (`**Label**:`), unspaced en-dashes, double spaces, minor missing periods |

---

## High-Severity Findings (9)

1. **`diamond-spheres-hustle-and-bustle/guile/spheres/vocation/talents/skill-constancy.md`** `[Fixed]` — Unparsed Wikidot include tag `<INCLUDED-PAGE sog-template {}>` at end of file; `**Prerequisites**:` had colon outside bold.
2. **`legends-of-the-spheres/guile/spheres/subterfuge/talents/morphic-disguise.md`** `[Fixed]` — Unparsed `<INCLUDED-PAGE sog-template {}>` at line 17. *(Corpus-wide grep also found and fixed the same tag in `legends-of-the-spheres/champions/feats/champion/dastardly-entrapment.md`.)*
3. **`barons-uncanny-gateway/guile/feats/operative/occult-aptitude.md`** `[Fixed]` — Lines 18–19 started with `+You or an ally...` and `+The subject...` without a space, rendering literal `+` characters merged into one paragraph.
4. **`barons-uncanny-gateway/guile/spheres/study/talents/occult-aptitude.md`** `[Fixed]` — Line 13 had stray Wikidot `+` list markers merged inline into prose, and line 9 (`**Prerequisites:**`) lacked a blank line after line 8.
5. **`spheres-of-guile/guile/spheres/faction/talents/requisition.md`** — Line 17 references "as listed in the table below", but the Resource Budgets table is missing from the file; line 13 also lacks a blank line before the bullet list.
6. **`diamond-spheres-hustle-and-bustle/guile/spheres/infiltration/talents/wreck-apparatus.md`** — Lines 16, 17, and 20 start with 4 leading spaces, rendering normal rules prose as indented code blocks; line 19 writes `GMs discretion` without an apostrophe.
7. **`diamond-spheres-invention-and-ingenuity/guile/spheres/artifice/talents/precious-material-refinement.md`** — Lines 17–25 have unindented `*Special—Singing Steel:*` / `*Special—Sunsilver:*` and 6-space-indented continuation lines without blank lines or bullet markers, merging into preceding bullets; lines 16 and 47 lack terminal periods; line 58 uses `**Special**—`.
8. **`diamond-spheres-invention-and-ingenuity/guile/spheres/artifice/talents/marvelous-material-refinement.md`** — Lines 15–23 have indented `*Special—Singing Steel:*` / `*Special—Sunsilver:*` and 6-space-indented continuation lines merging into preceding bullets.
9. **`diamond-spheres-invention-and-ingenuity/guile/spheres/survivalism/talents/animist.md`** — Lines 17–18 miss closing `)` in `*Spiritual Dredging (...:` and `*Of Soil and Bone (...:`; lines 15–16 `**Special:**` sit unindented inside the first bullet without a blank line before line 17; line 18 has unspaced `duration–if`.

---

## Medium-Severity Findings (43)

### Broken Markdown, Lists, and Paragraph Breaks
- `diamond-spheres-invention-and-ingenuity/guile/spheres/artifice/talents/integrity-shifter.md` — Unindented continuation lines (L16, L18) merge into bullet items.
- `diamond-spheres-invention-and-ingenuity/guile/spheres/herbalism/talents/horticulturist.md` — 1-space indented sub-bullets (L26–27) break nesting.
- `diamond-spheres-invention-and-ingenuity/guile/spheres/herbalism/talents/natural-sciences.md` — 1-space indented sub-bullet (L25); capitalized `; If` on L28.
- `barons-uncanny-gateway/guile/spheres/spellhacking/talents/gatecrasher.md` — Missing blank lines merge `**Target:**` (L11–12) and `**Maintain Passageway:**` (L22–23) into prose.
- `spheres-of-guile/guile/spheres/bluster/talents/weaponized-words.md` — `**Associated Feat:** Greater Feint` merged inline at end of L10 without paragraph break or period.
- `diamond-spheres-hustle-and-bustle/guile/spheres/infiltration/talents/lightstalker.md` — `Associated Feat:` unbolded and merged into L12.
- `spheres-of-guile/guile/spheres/infiltration/talents/{explosive-fragility,hungry-aperture,instant-disaster,jagged-surface,pinching-joints,restraining-vestments,saboteur-s-friend,smothering-vestments,snapping-implement}.md` (9 files) — Missing blank line between `**Target:**` and `**Disable Device DC:**`, merging them into one line.
- `spheres-of-guile/guile/spheres/investigation/talents/discern-esoterics.md` — Missing blank lines merge `**Addendum:**`, `**Simple:**`, and `**Detailed (+5 DC):**` (L27–29).
- `diamond-spheres-thaumic-potential/guile/spheres/subterfuge/talents/sequester-identity.md` — Single newlines merge paragraphs (L13–15, L17–18); malformed en-dashes on L14.
- `barons-uncanny-gateway/guile/spheres/subterfuge/talents/thief-of-names.md` — Single newline merges paragraphs (L12–13); missing period on L8.
- `diamond-spheres-invention-and-ingenuity/guile/spheres/navigation/talents/{aeronautical-adaptation,community-awareness,maritime-acclimatization,wild-wit}.md` (4 files) — Unindented continuation lines after bullets merge paragraphs into preceding bullet items.

### Unbalanced Parentheses, Errant Symbols, and Wikidot Artifacts
- `spheres-of-guile/guile/spheres/faction/talents/inspector-retainer.md` — Stray `)` in L10 prerequisites; squashed Inspector statblock (L15–16).
- `spheres-of-guile/guile/spheres/herbalism/talents/herbal-lore.md` — Stray `[DRS]` citation tags in L21 and L25.
- `ultimate-engineering/guile/spheres/infiltration/talents/circumvent-technology.md` — Raw `[approach]` bracket tag instead of `(approach)` and colon outside bold (L13).
- `diamond-spheres-invention-and-ingenuity/guile/spheres/artifice/talents/functional-artifice.md` — Missing `)` in `**Sturdy (Feet) (Craft (shoes):**` (L25).
- `diamond-spheres-thaumic-potential/guile/spheres/spellhacking/talents/minor-thaumaturgy.md` — Missing closing `)` on L15.
- `spheres-of-guile/guile/spheres/infiltration/talents/fast-sabotage.md` — Unclosed `(` on L16.
- `spheres-of-guile/guile/spheres/body-control/talents/emotional-restraint.md` — Unclosed `(` on L11.
- `spheres-of-guile/guile/spheres/body-control/talents/subjective-gravity.md` — Stray unmatched `)` on L14.
- `spheres-of-guile/guile/spheres/survivalism/talents/complex-preparation.md` — Unclosed `(` on L8.
- `diamond-spheres-hustle-and-bustle/guile/spheres/vocation/talents/master-builder.md` — Trailing comma instead of period on L28.
- `diamond-spheres-harmony-and-discord/guile/spheres/performance/talents/disruptive-acoustics.md` — Doubled comma `, ,` and double space on L16.
- `diamond-spheres-invention-and-ingenuity/guile/spheres/artifice/talents/aesthetic-artifice.md` — Errant period before en-dash `.–this` on L24.
- `spheres-of-guile/guile/spheres/navigation/talents/discreet-travel.md` — Double period `..` at end of L13.
- `spheres-of-guile/guile/spheres/survivalism/talents/disrupt-terrain.md` — Split word `t he` on L18.
- `diamond-spheres-invention-and-ingenuity/guile/spheres/survivalism/talents/trophy.md` — Stray copyright notice `© 2017, Paizo Inc` in body prose (L12); possessive `creature’s` used for plural (L16).

### Statblocks, Structure, Typos, and Missing Terminal Punctuation
- `spheres-of-guile/guile/spheres/faction/talents/{armed-retainer,roguish-retainer,travel-papers,magical-mercenary-retainer}.md` and `legends-of-the-spheres/guile/spheres/faction/talents/dabbler-retainer.md` (5 files) — Squashed retainer statblocks (`**Role 1 Authorization**`, trailing semicolons, unbolded field labels); `dabbler-retainer.md` misspells `Spelhacking`; `magical-mercenary-retainer.md` has doubled `to to`.
- `diamond-spheres-hustle-and-bustle/guile/spheres/vocation/talents/intermediate-daredevil.md` — Doubled word `the the` (L17).
- `diamond-spheres-invention-and-ingenuity/guile/spheres/artifice/talents/natural-artifice.md` — Inconsistent outer parens around `Craft (...)` headings and missing blank line at L15–16.
- `spheres-of-guile/guile/spheres/investigation.md` — Base ability markers (`[Scrutinize]`, `[Reveal Evidence]`, `[Analyze]`) interleaved under Talent Types instead of following L34; missing blank lines at L35/L40.
- `spheres-of-guile/guile/spheres/survivalism.md` — Duplicated package-selection sentence (L32, L40); H3 before H2; missing blank line at L44.
- Missing terminal punctuation (4 files): `clear-interpretations.md`, `symbologist.md`, `serum-of-ireful-ardor.md`, `alter-stability.md`.

---

## Low-Severity Findings (50)

Key recurring patterns across the 50 low-severity hits (best cleaned in one scripted + spot-checked pass):
- **Missing blank lines before headings/lists/paragraphs (10 files):** `faction.md`, `performance.md`, `vocation.md`, `artifice.md`, `herbalism.md`, `spellhacking.md`, `mechanical-aptitude.md` (both feat and talent), `build-a-case.md`, `lexical-obfuscation.md`, `dual-hack.md`, `dimension-tuning.md`, `meditate.md`.
- **Colons outside bold or dash-styled Special labels (8 files):** `chemical-armaments.md`, `disrupt-aura.md`, `meat.md`, `coat.md`, `combat-courtesy.md`, `tandem-positioning.md`, `subduer.md`.
- **Missing terminal periods on prerequisites or short sentences (10 files):** `adept-gatherer.md`, `reliquarian.md`, `improved-planning.md`, `observing-position.md`, `afterlife-insurance.md`, `production-budget.md`, `master-administrator.md`, `stretchy-limbs.md`, `wilderness.md`, `voidfarer.md`, `reagent.md`.
- **Minor whitespace/punctuation polish (10 files):** double spaces (`take-the-shot.md`, `convenient-designs.md`, `exploit-flaw.md`, `inspect-object.md`, `limitless-preparation.md`), double period (`ascertain-activities.md`), unspaced en-dashes (`stable-footing.md`, `collaborative-research.md`, `tactical-preparation.md`), squashed statblock (`skilled-mercenary-retainer.md`), unlinked `(see bribes)` (`briber.md`), inline `Author's Note` (`hunter.md`).
