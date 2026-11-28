# Wikidot Archive Master Inventory

This document compares all 1,864 top-level `.txt` pages in the Spheres of Power Wikidot archive against `src/content/` on `origin/main` (`59b8469c`, 6,591 Markdown entries).
Nineteen parallel Gemini 4 Hydrogen research delegates inspected every Spheres, meta, and unclassified page (760 pages, 20,067 extracted items), and the results were reconciled against PR #72 (`a37d1565`), PR #74 (`1fec6816`), and PR #75 (`59b8469c`).
The machine-readable full inventory with all 1,864 pages and 20,067 individual items lives in `docs/wikidot-inventory.json`.

## Executive Summary

| Scope Bucket | Archive Pages | Share |
|---|---:|---:|
| In-scope Spheres pages (deeply audited) | 709 | 38.0% |
| Wiki meta, navigation, hubs, and templates | 33 | 1.8% |
| Out-of-scope non-Spheres sibling and community pages | 1,122 | 60.2% |
| **Total Wikidot archive pages** | **1,864** | **100.0%** |

### In-Scope Spheres Status (`origin/main` `59b8469c`)

| Metric | Ported | Partial | Missing | Out-of-Scope / Meta | Total |
|---|---:|---:|---:|---:|---:|
| **All archive pages** | 43 | 105 | 561 | 1,155 | **1,864** |
| **Audited shard pages (760)** | 43 | 105 | 561 | 51 | **760** |
| **Extracted abilities & entries** | 7,883 | 43 | 11,687 | 454 | **20,067** |

**Recently merged PRs reflected in these counts:**
- **PR #72 (`a37d1565`):** Merged Might, Guile, and Champions getting-started guides and tradition pages (`martial-traditions.md`, `trade-traditions.md`, `unified-traditions.md`, `using-spheres-of-might.md`, `using-spheres-of-guile.md`, `using-champions-of-the-spheres.md`, and `how-to-build-*`).
- **PR #74 (`1fec6816`):** Merged `class` and `class-feature` files (206 files) for all 13 Might, Guile, and Champions core classes (`armiger`, `blacksmith`, `commander`, `conscript`, `envoy`, `prodigy`, `professional`, `sage`, `scholar`, `sentinel`, `striker`, `technician`, and `troubadour`). All 13 now show as `partial` because standalone `class-trait` files, Favored Class Bonuses, class equipment, and alternate class features remain unported.
- **PR #75 (`59b8469c`):** Merged Power Wikidot parity including `bear` (sphere + 27 talents/bearacteristics), `technomancy` (sphere + 34 Arcforge talents + 5 feats), 14 Arcforge Dual Sphere feats, 15 *Baron's Imposing Mausoleum* Power talents, and 11 *Diamond Spheres: Erudition & Esoterica* Power talents/feats.
- **Freshly authored repo page not in Wikidot archive:** `src/content/spheres-of-guile/guile/articles/how-to-build-an-operative.md` has no archived Wikidot `.txt` file because its link in `nav:side` was an uncreated page.

## Rollup by System and Status

### Pages by System (`origin/main` `59b8469c`)

| System | Ported | Partial | Missing | Meta | Out-of-Scope | Total Pages |
|---|---:|---:|---:|---:|---:|---:|
| Spheres of Power (`power`) | 20 | 55 | 229 | 1 | 0 | **305** |
| Spheres of Might (`might`) | 12 | 25 | 98 | 1 | 1 | **137** |
| Spheres of Guile (`guile`) | 8 | 16 | 51 | 0 | 1 | **76** |
| Champions of the Spheres (`champions`) | 3 | 6 | 127 | 0 | 0 | **136** |
| PF1e Carrier / Non-Sphere (`pf1e`) | 0 | 0 | 18 | 0 | 0 | **18** |
| Multi-System Spheres (`multi`) | 0 | 3 | 38 | 0 | 0 | **41** |
| Wiki Meta & Templates (`meta`) | 0 | 0 | 0 | 31 | 0 | **31** |
| Non-Spheres Sibling Systems (`out-of-scope`) | 0 | 0 | 0 | 0 | 1,120 | **1,120** |

### Extracted Spheres Items by System (`origin/main` `59b8469c`)

| System | Ported | Partial | Missing | Out-of-Scope | Total Items |
|---|---:|---:|---:|---:|---:|
| Spheres of Power (`power`) | 4,546 | 3 | 3,403 | 0 | **7,952** |
| Spheres of Might (`might`) | 1,834 | 19 | 2,025 | 87 | **3,965** |
| Spheres of Guile (`guile`) | 1,245 | 20 | 1,494 | 39 | **2,798** |
| Champions of the Spheres (`champions`) | 210 | 0 | 2,191 | 0 | **2,401** |
| PF1e Carrier / Non-Sphere (`pf1e`) | 0 | 0 | 246 | 0 | **246** |
| Multi-System Spheres (`multi`) | 48 | 1 | 2,317 | 0 | **2,366** |
| Non-Spheres Sibling Systems (`out-of-scope`) | 0 | 0 | 11 | 328 | **339** |

### Audited Pages by Content Category

| Category | Ported | Partial | Missing | Meta | Out-of-Scope | Total |
|---|---:|---:|---:|---:|---:|---:|
| `sphere` | 14 | 53 | 8 | 0 | 0 | **75** |
| `class` | 1 | 28 | 13 | 0 | 1 | **43** |
| `class-subpage` | 0 | 0 | 2 | 0 | 1 | **3** |
| `archetype` | 0 | 2 | 392 | 0 | 0 | **394** |
| `prestige-class` | 0 | 0 | 15 | 0 | 1 | **16** |
| `feats` | 15 | 13 | 6 | 0 | 0 | **34** |
| `traditions` | 4 | 1 | 2 | 0 | 0 | **7** |
| `oaths` | 0 | 0 | 1 | 0 | 0 | **1** |
| `rules` | 1 | 7 | 35 | 0 | 1 | **44** |
| `guide` | 8 | 0 | 5 | 0 | 1 | **14** |
| `templates` | 0 | 0 | 1 | 0 | 0 | **1** |
| `items` | 0 | 1 | 22 | 0 | 0 | **23** |
| `class-options` | 0 | 0 | 27 | 0 | 0 | **27** |
| `races` | 0 | 0 | 4 | 0 | 0 | **4** |
| `fcb` | 0 | 0 | 2 | 0 | 0 | **2** |
| `bestiary` | 0 | 0 | 3 | 0 | 0 | **3** |
| `example-build` | 0 | 0 | 22 | 0 | 0 | **22** |
| `other` | 0 | 0 | 1 | 0 | 0 | **1** |
| `meta` | 0 | 0 | 0 | 33 | 0 | **33** |
| `out-of-scope` (audited shards + 1,104 prescan) | 0 | 0 | 0 | 0 | 1,117 (13 + 1,104) | **1,117** |

## Priority Structural and Parity Defects Found

These concrete defects affect content that is already marked ported or partial on `origin/main` (`59b8469c`).

1. **Power core class-feature filename collisions (12 classes affected):** `src/content/ultimate-spheres-of-power/power/class-features/` uses a flat directory instead of per-class folders. Shared filenames (`casting.md`, `spell-pool.md`, `weapon-and-armor-proficiency.md`, `evasion-ex.md`, `improved-evasion-ex.md`, and `combat-feat.md`) overwrote earlier classes during import, and `Magic Talents` is absent for all 12 Power classes.
2. **Remaining Power casting-tradition and feat gaps:** PR #75 landed the missing `[DRS]`, `[SM—]`, and `[LG]` sphere talents and feats, while `casting-traditions` still omits 4 drawbacks/boons (`Costly Failure`, `Singular Pool`, `Unreliable Replenishment`, `Unbound Magic`) plus 3 `[SM—]` addenda (`Growing Burden`, `Sequenced Magic`, `Skilled Casting` second selection), and `drawback-feats` omits `Rerouted Costs` and `Spellbound Rebuke`.
3. **Missing core Might sphere base abilities and rules (6 spheres):** `open-hand` is missing `Sweep`, `scout` is missing `Scout`, `shield` is missing `Active Defense`, `trap` is missing core trap/dart/snare rules, `leadership` omits `Cohort Package` and `Follower Package` intro rules, and `equipment-sphere` is missing 3 `[DRS]` talents (`Fast Stow`, `Unexpected Rebound`, `Angler Training`).
4. **Mistiered Might Legendary Talents (6 files):** Six legendary talents carry `tier: "basic"` instead of `tier: "advanced"`: `Momentous Force` (`brute`), `Underhanded Blades` (`dual-wielding`), `Shadow Strike` (`fencing`), `Booming Roar` (`gladiator`), `Devastating Tricks` (`scoundrel`), and `Snatching Dash` (`scoundrel`).
5. **Core Guile sphere gaps (5 drawbacks, 3 mistiered drawbacks, and overview omissions):** Missing drawbacks are `Fixer [LG]` (`artifice`), `Torturous Care [DRS]` and `Toxicologist [DRS]` (`herbalism`), `Iconoclast [SM—]` (`survivalism`), and `Cartographer` (`navigation`). Three `survivalism` drawbacks (`Ethical Gathering`, `Survivalist`, `Particular Trencher`) use `tier: "advanced"` instead of `tier: "base"`. Several sphere overviews truncate base rules (`artifice` Flourish, `faction` statistics/retainers, and `bluster`/`body-control`/`study` Bonus Talent clauses).
6. **Missing Power Wild Magic tables and statblocks:** Twenty-two of 23 USoP Power spheres omit their `Wild Magic` table in `src/content/` (only `enhancement` embeds its table inside `special-abilities.md`; PR #75 cleaned up the stray table in `mind`). `death` omits `Skeletons and Zombies` tables, `enhancement` omits the 10 `Animated Object` statblocks, and `bear` omits its 8 Bear Bestiary statblocks.
7. **Duplicate repo entries:** `enhanced-contingency.md` and `contingency-enhanced.md` duplicate the same Power feat. `Deific Icon` and `Thaumic Retention` appear in both `spheres-of-guile` and `diamond-spheres-invention-and-ingenuity`.

## 1. Spheres of Power

Spheres of Power has **304** in-scope archive pages (`20` ported, `55` partial, `229` missing).

### 1.1 Core Power Spheres (USoP) (24 pages)

| Page Slug | Status | Ported | Partial | Missing | Key Notes |
| --- | --- | ---: | ---: | ---: | --- |
| `alteration` | `partial` | 100 | 0 | 1 | Updated for PR #75 (59b8469c): 2 item(s) ported on origin/main. Remaining missing (1): Alteration Wild Magic Table. |
| `blood` | `partial` | 72 | 0 | 1 | Repo also has 5 sphere drawbacks under casting-traditions/drawbacks/spheres/blood/ (hosted on Wikidot's sphere-drawbacks page, ... |
| `conjuration` | `partial` | 136 | 0 | 1 | Updated for PR #75 (59b8469c): 2 item(s) ported on origin/main. Remaining missing (1): Conjuration Wild Magic Table. |
| `creation` | `partial` | 80 | 0 | 1 | Updated for PR #75 (59b8469c): 1 item(s) ported on origin/main. Remaining missing (1): Creation Wild Magic Table. |
| `dark` | `partial` | 93 | 0 | 1 | Updated for PR #75 (59b8469c): 1 item(s) ported on origin/main. Remaining missing (1): Dark Wild Magic Table. |
| `death` | `partial` | 122 | 0 | 2 | Updated for PR #75 (59b8469c): 7 item(s) ported on origin/main. Remaining missing (2): Skeletons and Zombies, Death Wild Magic ... |
| `destruction` | `partial` | 172 | 0 | 1 | Updated for PR #75 (59b8469c): 8 item(s) ported on origin/main. Remaining missing (1): Destruction Wild Magic Table. |
| `divination` | `partial` | 94 | 0 | 1 | Updated for PR #75 (59b8469c): 1 item(s) ported on origin/main. Remaining missing (1): Divination Wild Magic Table. |
| `enhancement` | `partial` | 101 | 0 | 10 | Repo also has 6 sphere drawbacks under casting-traditions/drawbacks/spheres/enhancement/ (hosted on Wikidot's sphere-drawbacks ... |
| `fallen-fey` | `partial` | 70 | 0 | 1 | Repo also has 1 sphere drawbacks under casting-traditions/drawbacks/spheres/fallen-fey/ (hosted on Wikidot's sphere-drawbacks p... |
| `fate` | `partial` | 116 | 0 | 1 | Updated for PR #75 (59b8469c): 3 item(s) ported on origin/main. Remaining missing (1): Fate Wild Magic Table. |
| `illusion` | `partial` | 89 | 0 | 1 | All talents and feats on this page are ported on origin/main. Wild Magic table (and Archetypes cross-link list) not ported on s... |
| `life` | `partial` | 82 | 0 | 1 | Updated for PR #75 (59b8469c): 2 item(s) ported on origin/main. Remaining missing (1): Wild Magic Table. |
| `light` | `partial` | 88 | 0 | 1 | All talents and feats on this page are ported on origin/main. Wild Magic table (and Archetypes cross-link list) not ported on s... |
| `mana` | `partial` | 115 | 0 | 1 | Updated for PR #75 (59b8469c): 4 item(s) ported on origin/main. Remaining missing (1): Wild Magic Table. |
| `mind` | `partial` | 93 | 0 | 1 | Updated for PR #75 (59b8469c): 3 item(s) ported on origin/main. Remaining missing (1): Wild Magic Table. |
| `nature` | `ported` | 53 | 0 | 0 | Updated for PR #75 (59b8469c): 2 item(s) ported on origin/main. All extracted items ported. |
| `nature-2` | `partial` | 43 | 0 | 2 | Subpage included by nature.txt via [[include nature-2]]; holds Advanced Nature Talents, Nature Sphere Feats, Archetypes list, W... |
| `protection` | `partial` | 120 | 0 | 1 | Updated for PR #75 (59b8469c): 4 item(s) ported on origin/main. Remaining missing (1): Wild Magic Table. |
| `telekinesis` | `partial` | 82 | 0 | 1 | Updated for PR #75 (59b8469c): 1 item(s) ported on origin/main. Remaining missing (1): Wild Magic Table. |
| `time` | `partial` | 61 | 0 | 1 | All talents and feats on this page are ported on origin/main. Wild Magic table (and Archetypes cross-link list) not ported on s... |
| `war` | `partial` | 152 | 0 | 1 | All talents and feats on this page are ported on origin/main. Wild Magic table (and Archetypes cross-link list) not ported on s... |
| `warp` | `partial` | 95 | 0 | 1 | All talents and feats on this page are ported on origin/main. Wild Magic table (and Archetypes cross-link list) not ported on s... |
| `weather` | `partial` | 101 | 0 | 2 | Missing 1 mechanical/rule item(s) on origin/main: GM Advice. Wild Magic table (and Archetypes cross-link list) not ported on sp... |

### 1.2 Variant, 3PP, and Legacy Power Spheres (5 pages)

| Page Slug | Status | Ported | Partial | Missing | Key Notes |
| --- | --- | ---: | ---: | ---: | --- |
| `bear` | `partial` | 30 | 0 | 8 | Updated for PR #75 (59b8469c): 30 item(s) ported on origin/main. Remaining missing (8): Black Bear Troop, Grizzly Bear Troop, D... |
| `old-divination` | `partial` | 63 | 0 | 1 | Archived pre-USoP Divination sphere. Superseded by Ultimate Spheres of Power Divination (and Logos moved to Spheres of Origin).... |
| `polished-dark` | `missing` | 0 | 0 | 60 | DRS 3PP reworked variant of the Dark sphere (Diamond Polished Spheres: Dark Sphere); not ported in src/content/ (dark.md only n... |
| `technomancy` | `partial` | 56 | 0 | 28 | Updated for PR #75 (59b8469c): 44 item(s) ported on origin/main. Remaining missing (28): Variant Rule: Plentiful Charges, Dista... |
| `veilweaving` | `partial` | 2 | 0 | 51 | 3PP Power sphere from Spheres of Akasha (plus 2 Baron's Glorious Arena sphere drawbacks). Only the 2 casting boons (Essence Emp... |

### 1.3 Power Core Classes (12 pages)

| Page Slug | Status | Ported | Partial | Missing | Key Notes |
| --- | --- | ---: | ---: | ---: | --- |
| `armorist` | `partial` | 84 | 0 | 16 | Missing class-feature files (4, mostly due to flat filename collision in USoP class-features/): Weapon and Armor Proficiency, C... |
| `elementalist` | `partial` | 12 | 0 | 23 | Missing class-feature files (7, mostly due to flat filename collision in USoP class-features/): Weapon and Armor Proficiency, C... |
| `eliciter` | `partial` | 36 | 0 | 26 | Missing class-feature files (4, mostly due to flat filename collision in USoP class-features/): Weapon and Armor Proficiency, C... |
| `fey-adept` | `partial` | 48 | 0 | 20 | Missing class-feature files (4, mostly due to flat filename collision in USoP class-features/): Weapon and Armor Proficiency, C... |
| `hedgewitch` | `partial` | 43 | 0 | 21 | Missing class-feature files (4, mostly due to flat filename collision in USoP class-features/): Weapon and Armor Proficiency, C... |
| `incanter` | `partial` | 53 | 0 | 24 | Missing class-feature files (4, mostly due to flat filename collision in USoP class-features/): Weapon and Armor Proficiency, C... |
| `mageknight` | `partial` | 79 | 0 | 16 | Missing class-feature files (4, mostly due to flat filename collision in USoP class-features/): Weapon and Armor Proficiency, C... |
| `shifter` | `partial` | 99 | 0 | 21 | Missing class-feature files (4, mostly due to flat filename collision in USoP class-features/): Weapon and Armor Proficiency, C... |
| `soul-weaver` | `partial` | 31 | 0 | 19 | Missing class-feature files (4, mostly due to flat filename collision in USoP class-features/): Weapon and Armor Proficiency, C... |
| `symbiat` | `partial` | 29 | 0 | 23 | Missing class-feature files (3, mostly due to flat filename collision in USoP class-features/): Casting, Spell Pool, Magic Tale... |
| `thaumaturge` | `partial` | 25 | 0 | 33 | Missing class-feature files (3, mostly due to flat filename collision in USoP class-features/): Casting, Spell Pool, Magic Tale... |
| `wraith` | `partial` | 56 | 0 | 23 | Missing class-feature files (1, mostly due to flat filename collision in USoP class-features/): Magic Talents. Missing class-tr... |

### 1.4 Power Feats Pages (28 pages)

| Page Slug | Status | Ported | Partial | Missing | Key Notes |
| --- | --- | ---: | ---: | ---: | --- |
| `admixture-feats` | `ported` | 28 | 0 | 0 | 28 items: 28 ported, 0 missing. |
| `anathema-feats` | `ported` | 5 | 0 | 0 | 5 items: 5 ported, 0 missing. |
| `aristeia-feats` | `missing` | 0 | 0 | 14 | Has 2 tabs: Diamond-Polished (14 feats, including 3 [SM-] Baron feats) and Ultimate (11 feats); 11 feats appear in both tabs (2... |
| `card-and-deck-feats` | `ported` | 84 | 0 | 0 | All 60 feats (6 Ante, 49 Deck/Drawback, 5 Saga) are ported as individual feat files across Cardcaster's Gamble, Card Casting 2/... |
| `chance-feats` | `partial` | 6 | 0 | 2 | 8 feats; 6 ported in ultimate-spheres-of-power, 2 [SM-] feats missing (Roll Redemption, So Close, Yet So Far from Baron’s Impos... |
| `channeling-feats` | `ported` | 13 | 0 | 0 | 13 items: 13 ported, 0 missing. |
| `combat-feats` | `partial` | 93 | 0 | 3 | 96 feats; 93 ported, 3 missing (Chambered Set [SM-], Energy Soldier [LG], Mind-Rending Fear [LG]). |
| `companion-feats` | `ported` | 11 | 0 | 0 | 11 items: 11 ported, 0 missing. |
| `counterspell-feats` | `partial` | 23 | 0 | 1 | 24 feats; 23 ported (both Harmonic Counter [S&P] and Harmonic Counter (Updated) [LG] exist in separate books), 1 missing (Disab... |
| `damnation-feats` | `missing` | 0 | 0 | 5 | 5 items: 0 ported, 5 missing. |
| `drawback-feats` | `partial` | 105 | 0 | 2 | Includes [[include old-drawback-feats]] on Original tab. 105 of 107 feats (Drawback Feats, Defiler Feats, Union Feats) are port... |
| `drs-feats` | `missing` | 0 | 0 | 1 | 1 items: 0 ported, 1 missing. |
| `dual-sphere-feats` | `ported` | 57 | 0 | 0 | All 57 feats have ported USoP counterparts, including 3 renamed/updated in USoP: Illusionary Admixture -> Illusionary Blast (il... |
| `extra-feats` | `ported` | 18 | 0 | 0 | 18 items: 18 ported, 0 missing. |
| `general-feats` | `partial` | 82 | 0 | 6 | Updated for PR #75 (59b8469c): 2 item(s) ported on origin/main. Remaining missing (6): Angels' Darling, Focused Beam, Harmonic ... |
| `item-creation-feats` | `partial` | 18 | 0 | 1 | 18 feats + 1 rule note (Implements and Automatic Bonus Progression, folded into craft-implement-of-power.md); 17/18 feats porte... |
| `metamagic-feats` | `partial` | 68 | 0 | 4 | 71 feats + 1 rule callout (Metamagic Apparatuses, unported); 68/71 feats ported, 3 missing (Energized Spell [LG], Irradiating S... |
| `necrosis-feats` | `ported` | 6 | 0 | 0 | 6 items: 6 ported, 0 missing. |
| `protokinesis-feats` | `ported` | 7 | 0 | 0 | 7 items: 7 ported, 0 missing. |
| `proxy-feats` | `ported` | 13 | 0 | 0 | 13 items: 13 ported, 0 missing. |
| `racial-feats` | `ported` | 39 | 0 | 0 | 39 items: 39 ported, 0 missing. |
| `ritual-feats` | `ported` | 5 | 0 | 0 | 5 items: 5 ported, 0 missing. |
| `sphere-focused-feats` | `partial` | 147 | 0 | 29 | Pre-USoP page with 176 feat entries across 21 sphere sections (Dark Comedy and Event Horizon appear twice). 147 entries map to ... |
| `squadron-feats` | `ported` | 30 | 0 | 0 | 30 items: 30 ported, 0 missing. |
| `surreal-feats` | `ported` | 13 | 0 | 0 | 13 items: 13 ported, 0 missing. |
| `teamwork-feats` | `ported` | 4 | 0 | 0 | 4 items: 4 ported, 0 missing. |
| `theurge-feats` | `missing` | 0 | 0 | 10 | 10 items: 0 ported, 10 missing. |
| `wild-magic-feats` | `partial` | 11 | 0 | 3 | 14 feats; 11 ported, 3 missing (Risk Management [Archmagi’s HB], Spectacular Surge [SM-], War on Reality [SM-]). |

### 1.5 Power Casting Traditions, Drawbacks, Boons, Rules, and Guides (16 pages)

| Page Slug | Status | Ported | Partial | Missing | Key Notes |
| --- | --- | ---: | ---: | ---: | --- |
| `about-advanced-magic` | `ported` | 0 | 0 | 0 | Overview article introducing Advanced Talents, Incantations, Rituals, Spellcrafting, and Wild Magic; ported verbatim as an arti... |
| `advanced-talents` | `partial` | 186 | 0 | 18 | Original Spheres of Power Advanced Talents compilation (204 talents across 21 spheres). In the repo, USoP advanced talents live... |
| `airship-rules` | `missing` | 0 | 0 | 17 | From Drop Dead Studios' Skybourne campaign setting (book players-guide-to-skybourne exists in repo with 6 casting traditions) p... |
| `casting-traditions` | `partial` | 267 | 3 | 4 | Includes [[include casting-traditions-2]] (95 traditions audited separately under casting-traditions-2). Rules articles and all... |
| `casting-traditions-2` | `ported` | 95 | 0 | 0 | Included by casting-traditions.txt via [[include casting-traditions-2]]; also includes [[include old-casting-traditions]] on it... |
| `drs-traits` | `missing` | 0 | 0 | 4 | Four DRS character traits from Diamond Polished Spheres: Dark Sphere (Augmentor Specialist, Shadow of Doubt, Night Watch, Anony... |
| `how-to-build-a-spherecaster` | `ported` | 6 | 0 | 0 | Ported (updated for USoP including Blood and Fallen Fey) at src/content/ultimate-spheres-of-power/power/articles/how-to-build-s... |
| `incantations` | `missing` | 0 | 0 | 41 | Full Incantations subsystem, creation rules, escalating incantations, and 32 sample incantation entries (31 incantations + Twis... |
| `magical-deific-talents` | `missing` | 0 | 0 | 175 | Unofficial wiki house rules (Godbound-inspired). Contains 175 Deific Talents; none ported in src/content/. |
| `passion-talents` | `missing` | 0 | 0 | 24 | 9 advanced talents and 2 optional GM-compression talents for adult/fertility themes. Repo's barons-hallowed-archive contains on... |
| `recharge-sphere-magic` | `missing` | 0 | 0 | 4 | Unofficial wiki playtest rules adapting Unearthed Arcana Recharge Magic to Spheres of Power (explicitly marked 'not official ru... |
| `rituals` | `partial` | 4 | 0 | 71 | 4 Ritual Feats (Ritual Caster, Ritual Master, Spell Adept, Spell Dabbler) plus Craft Rituals and the 'ritual' tag are ported. R... |
| `spellcrafting` | `missing` | 0 | 0 | 26 | Spellcrafting subsystem rules, spellbooks, and 22 Sample Spells (including 5 Nature Apoc spells). Not ported (about-advanced-ma... |
| `spellzones` | `partial` | 1 | 0 | 9 | Only the prerequisite feat Develop Spellzone is ported. All Spellzone rules, 1-round/moving-pre-activation Baron's Secluded Lib... |
| `using-spheres-of-power` | `ported` | 10 | 0 | 0 | Original Spheres of Power 'Using Spheres of Power' page; superseded and expanded by Ultimate Spheres of Power version at src/co... |
| `wild-magic` | `partial` | 2 | 0 | 7 | Wild Magic rules article, 3 variant rules, and three 100-result tables (Universal, Cantrip, Major Events) are missing (about-ad... |

### 1.6 Power Items, Class Options, Prestige Classes, and Bestiary (29 pages)

| Page Slug | Status | Ported | Partial | Missing | Key Notes |
| --- | --- | ---: | ---: | ---: | --- |
| `alchemical-items` | `missing` | 0 | 0 | 6 | Not ported. 6 alchemical remedies and herbs (Spheres of Power). |
| `apparatuses` | `missing` | 0 | 0 | 62 | Catalog of 62 Apparatuses (constant/at-will Craft Apparatus magic items), Mythic Apparatuses, and Spellbook/Technique Script En... |
| `aquatic` | `missing` | 0 | 0 | 1 | Conjuration sphere companion archetype; no cover banner in archive .txt; linked on conjuration.txt. |
| `armor` | `missing` | 0 | 0 | 45 | Not ported. 45 armor, shield, enchantment set, and armor/shield special ability entries (excludes Original tab include old-armor). |
| `beast-of-omen` | `missing` | 0 | 0 | 2 | Familiar archetype; no cover banner in archive .txt; linked on start.txt and spheres-of-power.txt. |
| `bestial` | `missing` | 0 | 0 | 1 | Conjuration sphere companion archetype; no cover banner in archive .txt; listed as 'Beast' on conjuration.txt. |
| `bokor` | `missing` | 0 | 0 | 9 | 10-level Spheres of Power prestige class advancing both Vancian spellcasting and High-Caster spherecasting. |
| `card-sleeves` | `missing` | 0 | 0 | 5 | Card Sleeves magic item rules, pricing table, and 3 special abilities (Cycling, Pointcycling, Refilling) are not ported in src/... |
| `charms` | `missing` | 0 | 0 | 57 | Catalog of 57 Charms (Forge Charm items), Radiant Tattoos, and Mythic Charms. Several DRS charms also interact with Guile spher... |
| `compounds` | `missing` | 0 | 0 | 138 | Catalog of 138 Compounds (3 item Packs, Distill Compound potions/oils/powders/incense/grenades, and Transformation Potions). |
| `drs-alternate-racial-traits` | `missing` | 0 | 0 | 8 | Not ported. 8 Dark-sphere-themed alternate racial traits from Diamond Polished Spheres: Dark Sphere. |
| `drs-bardic-masterpieces` | `missing` | 0 | 0 | 2 | DRS Polished Dark bardic masterpiece rules and Shadow Whisper Cantata (functions as Dark sphere gloom). Not ported. |
| `drs-incanter-class-features` | `missing` | 0 | 0 | 1 | DRS Polished Dark rework/expansion for Incanter Dark Sphere Specialization (Home in the Dark, Umbral Passage, Essence of Darkne... |
| `drs-shifter-class-features` | `missing` | 0 | 0 | 1 | DRS Polished Dark Shifter bestial trait (Murkform). Missing from src/content/. |
| `drs-thaumaturge-class-features` | `missing` | 0 | 0 | 1 | DRS Polished Dark Thaumaturge alternate class feature (Occulted Visions / Shared Vision). Missing from src/content/. |
| `equipment` | `missing` | 0 | 0 | 4 | Misplaced in Might shard: equipment.txt uses sop-template (parent: spheres-of-power) and documents mundane gear (Kit, Lycanthro... |
| `forest-lord` | `missing` | 0 | 0 | 29 | 5-level Spheres of Power prestige class (High-Caster, Nature plant package), plus Cryptwoods terrain augmentation rules, 13 Man... |
| `implements` | `missing` | 0 | 0 | 67 | Not ported. 67 implements, artifact/mythic implements, and implement special abilities (excludes Original tab include old-imple... |
| `magical-items` | `partial` | 12 | 0 | 98 | Partial: All 12 item-creation feats under '+ New Crafting Feats' (11 USoP + Eldritch Craft [Cata. HB]) are ported; crafting rul... |
| `marvelous-items` | `missing` | 0 | 0 | 75 | Not ported. Includes [[include marvelous-items-2]] at EOF (audited separately in marvelous-items-2). Contains cost modifiers, d... |
| `marvelous-items-2` | `missing` | 0 | 0 | 72 | Not ported. Continuation page included by marvelous-items. Contains 72 S-W marvelous items, Elemental Augmentations, Shards, Mi... |
| `scrolls` | `missing` | 0 | 0 | 2 | Two magic scroll items: Scroll of Freeze and Wizard's Great Escape. |
| `shadow-familiar` | `missing` | 0 | 0 | 4 | Familiar archetype; no cover banner in archive .txt; linked on spheres-of-power.txt. References Dowsing and Shared Perception D... |
| `special-materials` | `missing` | 0 | 0 | 6 | Not ported. 6 special materials (Arcsilver, Featherglass, Flowstone, Shadow Cord, Stable/Unstable Shadowstuff). |
| `sphere-exalted` | `missing` | 0 | 0 | 9 | Sphere conversion of PF1e Exalted prestige class with Spherecasting progression. |
| `summoning-orbs` | `missing` | 0 | 0 | 5 | Not ported. 5 [Wiki] scaling summoning orb magic items (15 total tiered summon statblocks across the 5 orbs). |
| `tempestarii` | `missing` | 0 | 0 | 16 | 5-level Weather-focused prestige class. |
| `wands` | `missing` | 0 | 0 | 12 | Not ported. 12 wands (Horn of the Fallen Bastion [USoP] + 11 [Wiki] homebrew wands). |
| `weapons` | `missing` | 0 | 0 | 146 | Not ported. 146 magic weapons, ammunition, artifact weapons, mythic weapons, and weapon special abilities (excludes Original ta... |

### 1.7 Power Archetypes (180 pages — 0 ported, 180 missing)

| Base Class | Missing Archetypes | Slugs |
|---|---:|---|
| mageknight | 13 | `divine-lariat`, `doomblade`, `dragoon`, `dread-crusader`, `dustbringer`, `grim-disciple`, `kinetic-scourge`, `knight-summoner`, `resizer`, `sun-warrior`, `utterdark-champion`, `wardmage`, `warrior-of-holy-light` |
| armorist | 11 | `blaster`, `bonewright`, `darkshaper`, `lingchi-warrior`, `living-weapon`, `soaring-blade`, `symbiotic-knight`, `void-wielder`, `warden`, `warleader`, `whitesmith` |
| elementalist | 11 | `admixture-savant`, `arcanophage`, `earth-warrior`, `electrokinetic`, `flame-warrior`, `geomancer`, `sablesavant`, `soul-adept`, `twinsoul-elementalist`, `water-warrior`, `wind-warrior` |
| thaumaturge | 11 | `devourer`, `ebonmage`, `eldritch-cultist`, `experimentalist`, `knight-of-willpower`, `pact-master`, `pactmage`, `soulfire-master`, `unseen-horror`, `void-gazer`, `wild-mage` |
| symbiat | 10 | `bloodscarred`, `chronomancer`, `egregore`, `gravecrawler`, `hekatonkheires`, `invidian`, `operative`, `synapse`, `telekinetic-warrior`, `warmonger` |
| shifter | 9 | `beastlord`, `beastmind`, `elemental-scion`, `night-terror`, `nocturnal-predator`, `pack-master`, `protean`, `radiant-protean`, `warshifter` |
| Fey Adept | 7 | `dreamtwister`, `immersed`, `regisseur`, `sidhe-invoker`, `skulk`, `solipsist`, `word-witch` |
| soul-weaver | 6 | `dual-channeler`, `ghost-sovereign`, `lichling`, `pharmakon`, `shaman`, `totemist` |
| Alchemist | 5 | `archaic-alchemist`, `combat-engineer`, `essentialist`, `hemetic-philosopher`, `weather-harvester` |
| hedgewitch | 5 | `dendrite`, `dragonblooded-mortal`, `entropic-sage`, `iron-mage`, `triple-goddess` |
| Fighter | 4 | `impossible-warrior`, `impressor`, `spirit-wielder`, `war-hero` |
| Ranger | 4 | `folk-healer`, `geosurveyor`, `jikininki`, `sphere-ranger` |
| Vigilante | 4 | `alter-ego`, `living-banner`, `masked-adept`, `possessed` |
| eliciter | 4 | `dark-presence`, `fright-wright`, `hypnotist`, `id` |
| Bard | 3 | `corteggiare`, `knave`, `sphere-bard` |
| Gunslinger | 3 | `cursed-stranger`, `glass-eye-gunmage`, `wandslinger` |
| Inquisitor | 3 | `ordained-hunter`, `shield-of-the-gods`, `sphere-inquisitor` |
| Warpriest | 3 | `devoted-disciple`, `divine-heretic`, `sphere-warpriest` |
| Wizard | 3 | `cosmic-sage`, `eclectic-researcher`, `sphere-wizard` |
| fey-adept | 3 | `seelie-disciple`, `unseelie-disciple`, `wunderkind` |
| incanter | 3 | `mage`, `reincarnated-master`, `warlock` |
| wraith | 3 | `mistshade`, `swarmheart`, `unbodied` |
| Bloodrager | 2 | `mystic-scion`, `sphere-bloodrager` |
| Cleric | 2 | `faithful-shepherd`, `sphere-cleric` |
| Druid | 2 | `sphere-druid`, `spirit-mender` |
| Investigator | 2 | `nightblazer`, `psyforensic` |
| Magus | 2 | `arcane-weaponeer`, `sphere-magus` |
| Psion | 2 | `sphere-psion`, `worldweaver` |
| Shaman | 2 | `soul-with-many-faces`, `sphere-shaman` |
| Shifter | 2 | `famine-spirit`, `spellvampire` |
| Skald | 2 | `sphere-skald`, `storm-herald` |
| Sorcerer | 2 | `dual-blooded-sorcerer`, `sphere-sorcerer` |
| Summoner / Unchained Summoner | 2 | `sphere-summoner`, `void-conduit` |
| Unchained Monk | 2 | `shadow-boxer`, `yamabushi` |
| Unchained Rogue | 2 | `talent-thief`, `treasure-seeker` |
| Witch | 2 | `sphere-witch`, `withering-witch` |
| unspecified | 2 | `card-caster`, `forceful-shifter` |
| Arcanist | 1 | `sphere-arcanist` |
| Barbarian / Unchained Barbarian | 1 | `worldsoul-incarnate` |
| Hunter | 1 | `sphere-hunter` |
| Incanter | 1 | `frostweaver` |
| Mageknight | 1 | `herculean-scion` |
| Medium | 1 | `psychic-medium` |
| Medium (Sphere/Champion Medium) | 1 | `visionary` |
| Mesmerist | 1 | `conniving-bastard` |
| Monk / Unchained Monk | 1 | `beastsoul-monk` |
| Paladin | 1 | `sphere-paladin` |
| Psychic | 1 | `ascendant-mind` |
| Raveler | 1 | `casting-raveler` |
| Rogue | 1 | `snake-oil-salesman` |
| Rogue / Unchained Rogue | 1 | `spectral-infiltrator` |
| Samurai | 1 | `blind-swordsman` |
| Spiritualist | 1 | `psychomancer` |
| Symbiat | 1 | `technopath` |
| Vitalist | 1 | `antestes` |
| Wilder | 1 | `sphere-wilder` |
| bard | 1 | `shadowsinger` |
| ninja/rogue/unchained-rogue/slayer | 1 | `ghost-stepper` |
| paladin | 1 | `parzivalian-knight` |

## 2. Spheres of Might

Spheres of Might has **135** in-scope archive pages (`12` ported, `25` partial, `98` missing).

### 2.1 Core Might Spheres (24 pages)

| Page Slug | Status | Ported | Partial | Missing | Key Notes |
| --- | --- | ---: | ---: | ---: | --- |
| `alchemy` | `partial` | 98 | 3 | 1 | All 94 H4 talents and both base packages (Formulae, Poison) are ported. Three DRS-reworked mutagens (Anesthetic Dosage, Perform... |
| `athletics` | `ported` | 99 | 0 | 0 | All 88 unique H4 talents, Coordinated Movement, and all 5 packages (Climb, Fly, Leap, Run, Swim) are ported. Seven talents (Div... |
| `barrage` | `ported` | 29 | 0 | 0 | Full parity: sphere overview, Melee Archer, Barrage, and all 26 H4 talents are ported. |
| `barroom` | `ported` | 65 | 0 | 0 | Full parity for sphere content: sphere overview, Brutal Breaker, Hard Drinker, Smash (base), Improvised Weapon Damage table, an... |
| `beastmastery` | `partial` | 60 | 0 | 1 | All 52 H4 talents, Handle Animal/Ride packages, Tame, Defensive Rider, and all 5 Optional/Variant Rules (ported as articles) ex... |
| `berserker` | `ported` | 50 | 0 | 0 | Full parity for sphere content: sphere overview, Berserking, Brutal Strike, and all 47 H4 talents (including Flaming Ríastrad -... |
| `boxing` | `ported` | 44 | 0 | 0 | Full parity: sphere overview, Counter Punch, Unarmed Combatants prose, Table: Practitioner Unarmed Damage, and all 40 H4 talent... |
| `brute` | `partial` | 47 | 1 | 0 | All 44 H4 talents (including Smash -> smash-brute), Shove, Unarmed Combatants, and Table: Practitioner Unarmed Damage are porte... |
| `dual-wielding` | `partial` | 38 | 1 | 0 | All 37 H4 talents and Dual Attack are ported. Partial: Underhanded Blades is listed under Legendary Talents in dual-wielding.tx... |
| `duelist` | `ported` | 51 | 0 | 0 | Full parity: sphere overview, Blooded Strike, and all 49 H4 talents (including Essence Manipulation -> essence-manipulation-due... |
| `equipment-sphere` | `partial` | 136 | 0 | 3 | Partial: Equipment base sphere + 135/138 talents are ported in src/content/*/might/spheres/equipment/. Missing 3 DRS talents: F... |
| `fencing` | `partial` | 45 | 1 | 0 | All 44 H4 talents and Fatal Thrust are ported. Partial: Shadow Strike is listed under Legendary Talents in fencing.txt (superna... |
| `gladiator` | `partial` | 72 | 1 | 0 | All 70 H4 abilities/talents/legendary talents and base abilities (Boast, Demoralization) are ported. Defect: legendary talent b... |
| `guardian` | `partial` | 44 | 2 | 0 | All 43 H4 talents/legendary talents and Challenge/Patrol packages are ported. Partial: guardian.md omits the sentence on losing... |
| `lancer` | `partial` | 28 | 1 | 0 | All 27 H4 talents/legendary talents are ported. Partial: impale.md omits 3 paragraphs (uncontrolled weapon speed penalty, impal... |
| `leadership` | `partial` | 60 | 1 | 2 | All 51 talents/legendary talents, Recruit, Caravan, Building A Cohort, Appendix (Troop Subtype), and Toolbox (Party Followers) ... |
| `open-hand` | `partial` | 47 | 1 | 1 | All 45 H4 talents/legendary talents plus Unarmed Combatants and Practitioner Unarmed Damage table are ported. Missing: the Swee... |
| `scoundrel` | `partial` | 51 | 2 | 0 | All 50 H4 talents/legendary talents and Swift Hands/Marked Target base abilities are ported. Defect: legendary talents devastat... |
| `scout` | `partial` | 42 | 1 | 1 | All 42 H4 talents/legendary talents are ported (including Identify Structural Hazards SUE addendum). Missing: scout.md is a 1-s... |
| `shield` | `partial` | 24 | 1 | 1 | All 23 H4 talents/legendary talents and Note: Shields and Shield Bonuses are ported. Missing: shield.md is a 1-sentence stub om... |
| `sniper` | `ported` | 34 | 0 | 0 | All 32 H4 talents/legendary talents, Deadly Shot, and sphere intro are fully ported. |
| `trap` | `partial` | 56 | 1 | 3 | All 54 unique H4 talents/legendary talents (Flash Trap and Net listed under both Dart and Snare in archive) and Tripwire are po... |
| `warleader-sphere` | `partial` | 57 | 2 | 0 | All 54 H4 talents/legendary talents plus Aggressive Flanking and Fierce Shout are ported. Partial: tactics.md omits switching/r... |
| `wrestling` | `ported` | 50 | 0 | 0 | All 46 H4 talents/legendary talents, Snag, Unarmed Combatants, and Practitioner Unarmed Damage table are fully ported. |

### 2.2 3PP and Variant Might Spheres (Tech, Tinker, Pilot) (6 pages)

| Page Slug | Status | Ported | Partial | Missing | Key Notes |
| --- | --- | ---: | ---: | ---: | --- |
| `pilot` | `missing` | 0 | 0 | 50 | Deprecated 3PP Might sphere (3 packages, 32 talents, Conscript specialization, Prodigy techniques, 3 drawbacks, 1 feat). Author... |
| `tech` | `missing` | 0 | 0 | 146 | Spheres of Might sphere from The Inventor's Handbook (uses som-template, practitioner modifier, Craft (mechanical)). Completely... |
| `tinker` | `missing` | 0 | 0 | 2 | Ultimate Engineering 3PP Might sphere completely absent from src/content/. Page includes tinker-packages, tinker-talents, and t... |
| `tinker-legendary-talents` | `missing` | 0 | 0 | 25 | Included into tinker.txt. Contains 25 Tinker legendary talents (24 Ultimate Engineering + 1 Arcforge Players Compendium: Dynami... |
| `tinker-packages` | `missing` | 0 | 0 | 12 | Included into tinker.txt. Defines the 5 Tinker packages (Augmentation, Computation, Modification, Transmission, Transportation)... |
| `tinker-talents` | `missing` | 0 | 0 | 34 | Included into tinker.txt. Contains 9 Tinker Talents and 25 Gizmo Talents (34 total). None ported. |

### 2.3 Might Core Classes (8 merged in PR #74; standalone traits & FCBs remain) (8 pages)

| Page Slug | Status | Ported | Partial | Missing | Key Notes |
| --- | --- | ---: | ---: | ---: | --- |
| `armiger` | `partial` | 11 | 0 | 54 | Missing on origin/main. In-flight on origin/feat/core-classes-44 (11 files: class + 10 class-features). In origin/feat/core-cla... |
| `blacksmith` | `partial` | 11 | 0 | 54 | Missing on origin/main. In-flight on origin/feat/core-classes-44 (11 files: class + 10 class-features). In origin/feat/core-cla... |
| `commander` | `partial` | 10 | 0 | 46 | Missing on origin/main. In-flight on origin/feat/core-classes-44 (10 files: class + 9 class-features). In origin/feat/core-clas... |
| `conscript` | `partial` | 6 | 0 | 83 | Missing on origin/main. In-flight on origin/feat/core-classes-44 (6 files: class + 5 class-features). In origin/feat/core-class... |
| `scholar` | `partial` | 11 | 0 | 70 | Missing on origin/main. In-flight on origin/feat/core-classes-44 (11 files: class + 10 class-features). In origin/feat/core-cla... |
| `sentinel` | `partial` | 24 | 0 | 15 | Missing on origin/main. In-flight on origin/feat/core-classes-44 (24 files: class + 23 class-features). In origin/feat/core-cla... |
| `striker` | `partial` | 16 | 0 | 56 | Missing on origin/main. In-flight on origin/feat/core-classes-44 (16 files: class + 15 class-features). In origin/feat/core-cla... |
| `technician` | `partial` | 29 | 0 | 159 | Missing on origin/main. In-flight on origin/feat/core-classes-44 (29 files: class + 28 class-features). In origin/feat/core-cla... |

### 2.4 Might Traditions, Feats, Rules, Guides, Items, FCBs, and Bestiary (31 pages)

| Page Slug | Status | Ported | Partial | Missing | Key Notes |
| --- | --- | ---: | ---: | ---: | --- |
| `about-legendary-talents` | `ported` | 1 | 0 | 0 | Page text is folded verbatim into using-spheres-of-might.md under '### Legendary Talents' and summarized in how-to-build-a-prac... |
| `adventuring-gear` | `missing` | 0 | 0 | 35 | Not ported. 35 gear/food items across Spheres of Might, Ultimate Engineering, Highlander's HB, Wreckage to Deliverance, Catgirl... |
| `aeronaut-captain` | `missing` | 0 | 0 | 10 | 5-level Spheres of Might prestige class (Expert combatant) focused on airship/vessel crew leadership. Reprints Equipment sphere... |
| `ai-and-mechanoids` | `missing` | 0 | 0 | 45 | Tinker sphere companion/construct ruleset (Section 4.1: Mastering Gizmos) defining Artificial Intelligence, 8 AI Classification... |
| `alchemist-alternate-class-features` | `missing` | 0 | 0 | 1 | Alchemist alternate class feature for Tinker sphere from Ultimate Engineering; missing from src/content/. |
| `associated-feats-skills` | `missing` | 0 | 0 | 2 | Cross-reference mapping tables (~125 associated feat rows and 20 associated skill rows) for Spheres of Might. Not ported as a s... |
| `cyborg` | `missing` | 0 | 0 | 10 | 5-level Tinker-focused prestige class granting Cyberware and 3 Cybernetic Paths (Agent, Gadgeteer, Juggernaut). |
| `how-to-build-a-practitioner` | `ported` | 6 | 0 | 0 | Ported in PR #72 as src/content/spheres-of-might/might/articles/how-to-build-a-practitioner.md. |
| `inventioneering` | `missing` | 0 | 0 | 22 | Tinker sphere custom gizmo ruleset (Section 4.4) + DRS Expanded optional rules (Inventioneering as Talents / Prerequisite-Unloc... |
| `martial-deific-talents` | `missing` | 0 | 0 | 140 | Unofficial wiki house rules (Godbound-inspired). Contains 140 Deific Talents; none ported in src/content/. |
| `martial-traditions` | `ported` | 225 | 0 | 0 | Consolidated article ported in PR #72 at src/content/spheres-of-might/might/articles/martial-traditions.md. All 66 martial trad... |
| `mastering-gizmos` | `missing` | 0 | 0 | 15 | Not ported. Ultimate Engineering gizmo rules consolidation (+ Modified Object [DRS]); Tinker sphere and gizmo rules are not yet... |
| `playpiece-feats` | `missing` | 0 | 0 | 5 | 5 items: 0 ported, 5 missing. |
| `practitioner-bestiary` | `missing` | 0 | 0 | 87 | Not ported. 87 entries: 3 tactics, 17 monster talents, 1 drawback, 3 monster feats, 19 martial monster traditions, 29 creature ... |
| `practitioner-fcb-s` | `missing` | 0 | 0 | 79 | Not ported. 79 favored class bonuses across 8 Spheres of Might classes and 10 races (Orc omits Scholar). |
| `practitioner-feats` | `partial` | 118 | 0 | 3 | 121 feats (111 New Feats + 10 Tech Sphere Feats); 118 ported, 3 missing (Combatant’s Alignment [LG], Compound Mutagen [DRS], In... |
| `practitioner-magic-items` | `missing` | 0 | 0 | 3 | Not ported. 3 practitioner magic items / abilities (Stretching, Enhancement Infuser [SUE], Spirit Snare Net). |
| `practitioner-traits` | `missing` | 0 | 0 | 20 | 20 Practitioner character traits across Combat, Equipment, Region, Religion, and Social categories, plus 5 Well-Provisioned Adv... |
| `practitioner-weapons` | `missing` | 0 | 0 | 21 | Not ported. 21 entries: 16 mundane practitioner weapons, Unwieldy weapon quality [LG], and 4 weapon modifications. |
| `racial-options` | `missing` | 0 | 0 | 9 | Not ported. 9 Spheres of Might racial options across 9 races (largely parallels entries on alternate-racial-traits). |
| `silvermind` | `missing` | 0 | 0 | 33 | Construct/robotic player race with 7 alternate racial traits, FCBs, Living Machines drawback, 4 racial feats, and 3 unique Silv... |
| `sphere-sentinel` | `missing` | 0 | 0 | 3 | Sphere conversion of PF1e Sentinel prestige class with Combat Training progression. |
| `starfinder-conversion` | `missing` | 0 | 0 | 20 | Official Spheres of Might conversion guide for the Starfinder Roleplaying Game (11 terminology changes, Rapid Reflexes feat, an... |
| `superintelligence` | `missing` | 0 | 0 | 19 | 10-level Silvermind racial prestige class focused on Tinker gizmos, drones, and digital control. |
| `tinker-bestiary` | `missing` | 0 | 0 | 6 | Not ported. 6 construct templates from Ultimate Engineering. |
| `tinker-optional-and-variant-rules` | `missing` | 0 | 0 | 8 | Optional & variant rules for the Tinker sphere (Ultimate Engineering), including Spheres of Guile compatibility. Not ported (sr... |
| `tinker-traditions` | `missing` | 0 | 0 | 47 | Tinker traditions framework (4 intro rules, 22 Tinker drawbacks, 10 Tinker boons, and 11 sample Tinker traditions: 6 Common + 5... |
| `using-spheres-of-might` | `ported` | 39 | 0 | 0 | Fully ported in PR #72 as src/content/spheres-of-might/might/articles/using-spheres-of-might.md (including all Rules Clarificat... |
| `using-tinker-sphere` | `missing` | 0 | 0 | 38 | Core Tinker sphere rules, glossary of terms, gizmo crafting/limit/statistics, DRS rules (Advanced Gizmos, Personal Gizmo/Batter... |
| `waking-sleeper` | `missing` | 0 | 0 | 13 | Martial-focused prestige class requiring Rite of Waking Slumber incantation and advancing combat feats via Recall. |
| `wiki-weapons` | `missing` | 0 | 0 | 4 | Not ported. 4 [Wiki] community custom weapons. |

### 2.5 Might Archetypes (59 pages — 0 ported, 59 missing)

| Base Class | Missing Archetypes | Slugs |
|---|---:|---|
| Striker | 6 | `black-powder-brawler`, `chaos-shifter`, `evolutionist`, `shadowed-fist`, `skirmishing-scout`, `strong-style-grappler` |
| Sentinel | 5 | `adamant-guardian`, `adroit-warden`, `darkness-defender`, `iron-revenant`, `paragon` |
| Technician | 5 | `adamantine-scientist`, `innovator`, `mad-scientist`, `mythbreaker`, `suit-pilots` |
| Armiger | 3 | `battlefield-tinker`, `bounty-hunter`, `taskmaster` |
| Scholar | 3 | `doctor`, `engineer`, `slime-savant` |
| Blacksmith | 2 | `iron-chef`, `techsmith` |
| Brawler | 2 | `brutal-pummeler`, `mechanized-brawler` |
| Commander | 2 | `courtly-tactician`, `vanguard` |
| Fighter | 2 | `coiled-blade`, `runesinger` |
| Gunslinger | 2 | `gunfighter`, `junkshot` |
| Investigator | 2 | `acupuncturist`, `battered-detective` |
| Paladin / Antipaladin | 2 | `antimage`, `warrior-of-blind-faith` |
| Samurai | 2 | `ronin`, `wandering-swordsman` |
| Alchemist | 1 | `mortal-chemist` |
| Animal Companion | 1 | `martial-beast` |
| Antipaladin | 1 | `blood-soaked-demon` |
| Barbarian | 1 | `barbarian-berserker` |
| Bloodrager | 1 | `stormlord` |
| Cavalier | 1 | `blooded-knight` |
| Hunter | 1 | `beastmaster` |
| Inquisitor | 1 | `soldier-of-the-gods` |
| Magus | 1 | `runic-knight` |
| Monk / Unchained Monk | 1 | `street-fighter` |
| Ninja | 1 | `shinobi` |
| Paladin | 1 | `dirt-spattered-angel` |
| Ranger | 1 | `nature-s-blade` |
| Rogue | 1 | `canny-scoundrel` |
| Slayer | 1 | `guild-assassin` |
| Swashbuckler | 1 | `dancing-blade` |
| Thaumaturge | 1 | `savant` |
| Unchained Barbarian | 1 | `super-soldier` |
| Unchained Monk | 1 | `disciple-of-chaos` |
| Vigilante | 1 | `shadow-warrior` |
| henshin-hero | 1 | `mighty-morpher` |

## 3. Spheres of Guile

Spheres of Guile has **75** in-scope archive pages (`8` ported, `16` partial, `51` missing).

### 3.1 Core and 3PP Guile Spheres (16 pages)

| Page Slug | Status | Ported | Partial | Missing | Key Notes |
| --- | --- | ---: | ---: | ---: | --- |
| `artifice` | `partial` | 81 | 2 | 3 | Overview & talent types in artifice.md omit Flourish crafting/maintenance rules, Function rules, and Gear rules. Drawback Fixer... |
| `bluster` | `partial` | 57 | 1 | 0 | bluster.md lists only Intimidate as Associated Skill (missing Bluff) and omits the Bonus Talent rule (free (quip) talent). 1 ar... |
| `body-control` | `partial` | 63 | 1 | 0 | body-control.md lists Acrobatics or Escape Artist (archive lists Escape Artist) and omits the Bonus Talent rule (free (control)... |
| `communication` | `ported` | 67 | 0 | 0 | All sphere rules, base abilities, basic talents, exceptional talents, and drawbacks are ported. 3 archetype blurbs cross-refere... |
| `faction` | `partial` | 57 | 6 | 1 | faction.md omits Faction Affiliation, Faction Type lists, Skill Leverage background skill list, Special subordinate restriction... |
| `herbalism` | `partial` | 58 | 3 | 4 | herbalism.md gives abbreviated summaries for Herbal/Remedy Packages (omitting per-package Associated Skill lines) and omits the... |
| `infiltration` | `ported` | 49 | 0 | 0 | All sphere rules, base abilities, basic talents, exceptional talents, drawbacks, and sphere feat are ported. |
| `investigation` | `ported` | 61 | 0 | 0 | All sphere rules, base abilities, basic talents, exceptional talents, drawbacks, and sphere feats are ported. 4 archetype blurb... |
| `navigation` | `partial` | 70 | 0 | 1 | Navigation Guile sphere, Acclimate, 62 talents/packages, 4 of 5 drawbacks (as talents), and 5 feats are ported (70 repo entries... |
| `occultism` | `missing` | 0 | 0 | 44 | Occultism is a Spheres of Guile skill sphere (uses sog-template), not a Power class. 26 other entries from diamond-spheres-erud... |
| `performance` | `ported` | 86 | 0 | 0 | All sphere rules, 4 packages, basic talents, exceptional talents, drawbacks, and 13 sphere feats are ported. Repo also contains... |
| `spellhacking` | `ported` | 69 | 0 | 0 | 100% ported: Spellhacking Guile sphere, Hack Magic, Control Mishap, 59 talents/drawbacks, Dual Hack (both talent and feat entri... |
| `study` | `partial` | 51 | 1 | 0 | study.md omits the Bonus Talent rule (free (theory) talent). All base abilities, talent types, basic talents, exceptional talen... |
| `subterfuge` | `partial` | 49 | 1 | 0 | subterfuge.md lists Bluff or Disguise as Associated Skill (archive lists Disguise) and adds Bluff to Skill Leverage. All base a... |
| `survivalism` | `partial` | 71 | 4 | 1 | survivalism.md omits the Package selection summary line. Drawback Iconoclast [SM—] (barons-imposing-mausoleum) is missing. Draw... |
| `vocation` | `partial` | 136 | 1 | 1 | vocation.md omits the Trade Talents rules paragraph. All 150 basic, specialty, trade, and exceptional talents are ported. Repo ... |

### 3.2 Guile Classes and Prestige Classes (Courser ported; Envoy & Professional merged in PR #74) (13 pages)

| Page Slug | Status | Ported | Partial | Missing | Key Notes |
| --- | --- | ---: | ---: | ---: | --- |
| `advisor` | `missing` | 0 | 0 | 63 | Missing on origin/main and not in origin/feat/core-classes-44. |
| `agent` | `missing` | 0 | 0 | 50 | Missing on origin/main and not in origin/feat/core-classes-44. |
| `bravo` | `partial` | 2 | 0 | 37 | 20-level Guile base class with 12 Whims, Prowess ACF, 2 Bravo Feats, and FCBs. Both Bravo Feats (Awesome Stunt, Cunning Accurac... |
| `conduit` | `missing` | 0 | 0 | 148 | Spheres of Guile class (uses sog-template, Skill Expertise (Ex), Journeyman operative, Spellhacking bonus sphere). Related feat... |
| `courser` | `ported` | 53 | 0 | 6 | Ported on origin/main: class, all 21 class-features, all 30 Courser Ventures (class-traits across SoG & H&B), and Cook ACF. 5 o... |
| `envoy` | `partial` | 23 | 0 | 102 | Missing on origin/main. In-flight on origin/feat/core-classes-44 (23 files: class + 22 class-features). In origin/feat/core-cla... |
| `genius` | `missing` | 0 | 0 | 21 | Thaumaturge archetype presented as its own 20-level Guile class (Flexible Training combat/skill talents, Eureka, extraordinary ... |
| `gourmand` | `missing` | 0 | 0 | 16 | Archetype subpage for courser (not a standalone class). Missing on origin/main and not in origin/feat/core-classes-44. |
| `kingking` | `missing` | 0 | 0 | 60 | 3PP Prestige Class from Diamond Classes: Kingking (Diamond Recreational Studios). Primary progression is Spheres of Guile (Cosm... |
| `luminary` | `missing` | 0 | 0 | 22 | Archetype subpage for envoy (not a standalone class). Missing on origin/main and not in origin/feat/core-classes-44. |
| `mastermind` | `missing` | 0 | 0 | 122 | Guile base class (Conspiracies, Stratagems, Mastermind Tricks, FCBs). Not ported; Reconnaissance in repo is a Navigation talent... |
| `professional` | `partial` | 13 | 0 | 182 | Missing on origin/main. In-flight on origin/feat/core-classes-44 (13 files: class + 12 class-features). In origin/feat/core-cla... |
| `theorist` | `partial` | 1 | 0 | 65 | Guile base class (Features, 17 Research Methods, 9 Postulates, 24 Models, FCBs) is missing, but its class feat Extra Model is p... |

### 3.3 Guile Traditions, Feats, Rules, Guides, Items, and Class Options (9 pages)

| Page Slug | Status | Ported | Partial | Missing | Key Notes |
| --- | --- | ---: | ---: | ---: | --- |
| `guile-associated-feats-skills` | `missing` | 0 | 0 | 2 | Cross-reference mapping tables (70 associated feat rows and 35 associated skill rows) for Spheres of Guile. Not ported as a sta... |
| `operative-feats` | `partial` | 46 | 0 | 5 | 51 feats; 46 ported (Deific Icon and Thaumic Retention exist in both spheres-of-guile and diamond-spheres-invention-and-ingenui... |
| `operative-gear` | `missing` | 0 | 0 | 42 | Not ported. 42 Spheres of Guile equipment/service/rule entries (Adventuring Gear, Bribes, Gifts, Musical Instruments, Services,... |
| `reliance` | `missing` | 0 | 0 | 22 | Reliance rules, 2 Reliance Severances (Strained Motivation, Minor/Major), and 13 (Reliance) operative feats. |
| `skill-rules` | `missing` | 0 | 0 | 61 | Expanded Pathfinder skill rules & variants from Spheres of Guile + Ultimate Engineering (Surgery, Object Disguise, Virtual Forg... |
| `the-eminent` | `missing` | 0 | 0 | 136 | Guile/Skill Spheres mythic path from Mythic Spheres of Guile — The Eminent (Studio M—): Sphere Mastery, Guile Mastery, and 135 ... |
| `tracer` | `missing` | 0 | 0 | 3 | Not ported. Bravo archetype from Diamond Spheres: Hustle & Bustle (Legends of the Spheres tab; 3 entries: archetype + 2 features). |
| `trade-traditions` | `ported` | 41 | 0 | 0 | Consolidated article ported in PR #72 at src/content/spheres-of-guile/guile/articles/trade-traditions.md. All 34 Trade Traditio... |
| `using-spheres-of-guile` | `ported` | 35 | 0 | 0 | Fully ported in PR #72 as src/content/spheres-of-guile/guile/articles/using-spheres-of-guile.md (all rules, conditions, playing... |

### 3.4 Guile Archetypes (37 pages)

| Page Slug | Status | Base Class | Ported | Partial | Missing | Key Notes |
| --- | --- | --- | ---: | ---: | ---: | --- |
| `agent-of-change` | `missing` | oracle | 0 | 0 | 9 | Uses sog-template and #4B0092 Guile headers; listed in start.txt as Guile (##B900FE\|) [SM-]. Requires the augur oracle archety... |
| `allusionist` | `missing` | Bravo | 0 | 0 | 6 | Bravo archetype focused on Technique Crafting and mimicking identified combat/skill talents and techniques using dodge pool. |
| `arbiter` | `missing` | paladin/antipaladin | 0 | 0 | 8 | Core Spheres of Guile archetype for Paladin and Antipaladin (Trained operative). Watchful Glare includes an [SM-] addendum from... |
| `artificer` | `missing` | Blacksmith | 0 | 0 | 7 | Blacksmith archetype blending Might and Guile (Trade Tradition, Artifice sphere). Distinct from the ported Vocation sphere (tra... |
| `beacon-of-intolerance` | `missing` | warpriest | 0 | 0 | 7 | Uses sog-template and #4B0092 Guile headers; listed in start.txt as Guile (##B900FE\|) [SM-]. Requires the champion warpriest a... |
| `captain` | `missing` | Advisor | 0 | 0 | 6 | Guile Advisor archetype focused on combat tactics and a Strategy pool; Combat Strategy has 3 gain methods and 6 spend options, ... |
| `caretaker` | `missing` | Advisor | 0 | 0 | 5 | Guile Advisor archetype focused on base of operations and Courser forage/meal support. |
| `cutthroat` | `missing` | Agent | 0 | 0 | 4 | Agent archetype combining Guile skill expertise with Might combat talents via Blended Training and Trick Attack. |
| `daredevil` | `missing` | Bravo | 0 | 0 | 14 | Bravo archetype replacing Confounding Strike and Exploit Uncertainty with Adrenaline Rush and 7 Ambitions. |
| `dervish` | `missing` | Swashbuckler | 0 | 0 | 5 | Swashbuckler archetype granting Performance sphere (dance package) and dance-based panache deeds. |
| `dramaturge` | `missing` | Advisor | 0 | 0 | 7 | Advisor archetype granting Performance sphere (act package) and Orchestrator. Distinct from the ported Performance sphere talen... |
| `dreadnought` | `missing` | Bravo | 0 | 0 | 7 | Bravo archetype converting dodge pool to endurance pool and Reflex saves to Fortitude saves. Distinct from the ported Berserker... |
| `eclectic` | `missing` | Bravo | 0 | 0 | 2 | Bravo archetype replacing Spontaneous Technique with a Secondary Whim. |
| `emissary` | `missing` | Commander | 0 | 0 | 2 | Commander archetype requiring the Administrator archetype, replacing Clear Communicator with Investigator Inspiration on social... |
| `esper` | `missing` | psychic | 0 | 0 | 10 | Wikidot parent is the Occultism Guile sphere page; actually an archetype for PF1e base class 'psychic'. |
| `fanebound-mystic` | `missing` | occultist | 0 | 0 | 6 | Wikidot parent is the Occultism Guile sphere page; actually an archetype for PF1e base class 'occultist'. |
| `game-hunter` | `missing` | gunslinger | 0 | 0 | 13 | Uses sog-template, #4B0092 Guile headers, and ##B900FE\| Guile color in start.txt (though survivalism.txt lists it with [DRS, C... |
| `initiate` | `missing` | medium | 0 | 0 | 8 | Wikidot parent is the Occultism Guile sphere page; actually an archetype for PF1e base class 'medium'. |
| `interdictor` | `missing` | conduit | 0 | 0 | 13 | Archetype for the Diamond Spheres: Thaumic Potential 'conduit' Guile class (classified under Power classes in shard manifest). |
| `machinist` | `missing` | alchemist | 0 | 0 | 11 | Core Spheres of Guile archetype for Alchemist (Journeyman operative; Artifice sphere fabrication/gear package). Includes Self-C... |
| `magitect` | `missing` | wizard | 0 | 0 | 4 | Spheres of Guile archetype for Wizard (Spellhacking + Study skill spheres; compatible with sphere wizard per Author's Note). |
| `martial-emperor-kingking` | `missing` | kingking | 0 | 0 | 5 | Archetype for the Diamond Classes: Kingking prestige class (Guile/multi-system). Path of War initiator crossover archetype. |
| `nomad` | `missing` | Courser | 0 | 0 | 6 | Courser archetype with Venture/Pathfinder/Explorer features; includes Cooperative Harry venture from Harmony & Discord. |
| `officer` | `missing` | Envoy | 0 | 0 | 10 | Guile Envoy archetype with Blended Training (skill/combat talents, marked [CS] [DRS] on envoy.txt, #4B0092 Guile headings and s... |
| `paragon-kingking` | `missing` | kingking | 0 | 0 | 3 | Archetype for the Diamond Classes: Kingking prestige class (Guile/multi-system). |
| `philosopher` | `missing` | Advisor | 0 | 0 | 6 | Guile Advisor archetype centered on Knowledge skills, Study sphere theories, and Communication sphere research. |
| `ravener` | `missing` | Courser | 0 | 0 | 18 | Courser archetype focused on hunting/ambush and predatory tracking. |
| `regent` | `missing` | Advisor | 0 | 0 | 6 | Guile Advisor archetype interfacing with the DRS Kingking prestige class (policy realm abilities) and monarchist alignment. |
| `revolutionary-kingking` | `missing` | kingking | 0 | 0 | 4 | Archetype for the Diamond Classes: Kingking prestige class (Guile/multi-system). |
| `runescriber` | `missing` | conduit | 0 | 0 | 23 | Archetype for the Diamond Spheres: Thaumic Potential 'conduit' Guile class (classified under Power classes in shard manifest). |
| `saturator` | `missing` | bloodrager | 0 | 0 | 10 | Spheres of Guile archetype for Bloodrager (Body Control sphere, Trade Tradition, variant bloodrage options, 4 Induced Mutations... |
| `source-seeker` | `missing` | Wilder | 0 | 0 | 4 | PF1e Wilder archetype trading psionics/powers for Guile operative spherecasting/skill spheres. |
| `spellwarper` | `missing` | inquisitor | 0 | 0 | 6 | Spheres of Guile archetype for Inquisitor focusing on Spellhacking sphere and Conduit's unravel arcana. |
| `symbiont` | `missing` | Dissident | 0 | 0 | 7 | Dissident archetype forming symbiotic bonds. |
| `tactician` | `missing` | investigator | 0 | 0 | 6 | Spheres of Guile archetype for Investigator focusing on Study sphere theories/notions and shared inspiration/studied combat. |
| `thespian` | `missing` | bard | 0 | 0 | 5 | Core Spheres of Guile archetype for Bard (Trained operative, Performance sphere). |
| `venator` | `partial` | Courser | 6 | 0 | 1 | Ported partially on origin/main: archetype and 5 of 6 features exist under diamond-spheres-invention-and-ingenuity/guile/. 'Vio... |

## 4. Champions of the Spheres

Champions of the Spheres has **136** in-scope archive pages (`3` ported, `6` partial, `127` missing).

### 4.1 Champions Classes and Prestige Classes (Prodigy, Sage & Troubadour merged in PR #74) (11 pages)

| Page Slug | Status | Ported | Partial | Missing | Key Notes |
| --- | --- | ---: | ---: | ---: | --- |
| `ascendant-vanguard` | `missing` | 0 | 0 | 17 | 10-level Champions prestige class with Blended Talents/Spells Per Day, Dedicate Of Ascension feat, and 7 Paths of Ascension. |
| `crimson-dancer` | `missing` | 0 | 0 | 68 | 20-level Champions base class with 19 features, 28 Hemolytic Arts, 2 base Paths (The Crimson Reaper, The Scarlet Dancer), FCBs,... |
| `dissident` | `partial` | 1 | 0 | 62 | 20-level Champions class (Mid-Caster + Blended Training combat/magic/skill) with 6 Strifes, 34 Nuances, Dichotomous Strife ACF,... |
| `dragoon-class` | `missing` | 0 | 0 | 80 | Lost Spheres Publishing 3PP Champions class (uses cots + sop-template + som-template, Blended Training). Class, 15 features, 4 ... |
| `mountebank` | `missing` | 1 | 0 | 73 | Lost Spheres Publishing 3PP Champions class (uses cots + sop-template + som-template, Blended Training). Class, 19 features, 19... |
| `necros` | `missing` | 0 | 0 | 68 | Lost Spheres Publishing 3PP Champions class (uses cots + sop-template + som-template, Blended Training). Class, 24 features (Un... |
| `prodigy` | `partial` | 24 | 0 | 89 | Missing on origin/main. In-flight on origin/feat/core-classes-44 (24 files: class + 23 class-features). In origin/feat/core-cla... |
| `raveler-class` | `missing` | 0 | 0 | 56 | Missing on origin/main and not in origin/feat/core-classes-44. |
| `reaper` | `missing` | 0 | 0 | 147 | Missing on origin/main and not in core-classes-44. 3PP Champions class from Lost Spheres Publishing (includes 19 class features... |
| `sage` | `partial` | 12 | 0 | 48 | Missing on origin/main. In-flight on origin/feat/core-classes-44 (12 files: class + 11 class-features). In origin/feat/core-cla... |
| `troubadour` | `partial` | 16 | 0 | 42 | Missing on origin/main. In-flight on origin/feat/core-classes-44 (16 files: class + 15 class-features). In origin/feat/core-cla... |

### 4.2 Champions Traditions, Oaths, Feats, Rules, Guides, FCBs, and Class Options (10 pages)

| Page Slug | Status | Ported | Partial | Missing | Key Notes |
| --- | --- | ---: | ---: | ---: | --- |
| `aristeia` | `missing` | 0 | 0 | 5 | Spheres subsystem with two tabs: Diamond-Polished (revised Aristeia using Hero Points/Accrual Points) and Ultimate (Study & Pra... |
| `champion-fcbs` | `missing` | 0 | 0 | 30 | Not ported. 30 favored class bonuses (Prodigy, Sage, Troubadour across 10 races). |
| `champion-feats` | `partial` | 123 | 0 | 5 | 128 feats across General Feats (7), Champion Feats (113), and Dual Sphere Feats (8); 123 ported, 5 missing (Biochemical Brews [... |
| `drs-prodigy-class-features` | `missing` | 0 | 0 | 1 | DRS Polished Dark Prodigy imbue sequence for Dark sphere (Shadows, Army of Shadows, Void). Missing from src/content/. |
| `how-to-build-a-champion` | `ported` | 5 | 0 | 0 | Ported in PR #72 as src/content/champions-of-the-spheres/champions/articles/how-to-build-a-champion.md. |
| `martial-companion` | `missing` | 0 | 0 | 1 | Not ported. Conjuration companion archetype from Champions of the Spheres (blends companion with Spheres of Might martial tradi... |
| `oaths` | `missing` | 0 | 0 | 63 | Entire Oaths subsystem (23 Oaths, 29 Oath Boons, Oathbind advanced Fate talent, 4 Oath Feats, and Oath rules/CR) is not ported ... |
| `techniques` | `partial` | 7 | 0 | 40 | 7 of 23 Technique Feats are ported (3 in champions-of-the-spheres-study-and-practice: Improved Assistance, Ready Initiation, Te... |
| `unified-traditions` | `ported` | 17 | 0 | 0 | Consolidated article ported in PR #72 at src/content/champions-of-the-spheres/champions/articles/unified-traditions.md. All 14 ... |
| `using-champions-of-the-spheres` | `ported` | 4 | 0 | 0 | Ported in PR #72 as src/content/champions-of-the-spheres/champions/articles/using-champions-of-the-spheres.md. |

### 4.3 Champions Archetypes (110 pages — 0 ported, 110 missing)

| Base Class | Missing Archetypes | Slugs |
|---|---:|---|
| Raveler | 8 | `dynamist`, `guile-raveler`, `martial-raveler`, `ravelbound`, `reality-striker`, `resolute-raveler`, `scholastic-raveler`, `specialist` |
| Reaper | 4 | `disciple-of-the-monstrous-arts`, `flagellant`, `machine-cultist`, `mythos-hunter` |
| unspecified | 4 | `champion-symbiat`, `chem-dog`, `magekiller`, `partisan` |
| Armiger | 3 | `antiquarian`, `awakener`, `bladewalker` |
| Bravo | 3 | `dynamo`, `quicksilver`, `serendipitist` |
| Prodigy | 3 | `chromamancer`, `sync`, `void-dancer` |
| Sentinel | 3 | `darkthrone`, `dimensional-defender`, `vanguard-sentinel` |
| armorist | 3 | `martial-armorist`, `spirit-blade`, `vajrahasta` |
| dragoon | 3 | `mech-dragoon`, `spellscale`, `violent-brute` |
| mountebank | 3 | `back-alley-grifter`, `mental-manipulator`, `phantom-thief-archetype` |
| Alchemist | 2 | `bioengineer`, `biohacker` |
| Bloodrager | 2 | `hemophage`, `wendigo` |
| Cleric | 2 | `kindred-keeper`, `tech-priest` |
| Paladin / Antipaladin | 2 | `avowed`, `grand-purifier` |
| Ranger | 2 | `apex-predator`, `temporal-trapper` |
| Scholar | 2 | `caller`, `surveyor` |
| Skald | 2 | `growling-marauder`, `masterwork-chronicler` |
| Soulknife | 2 | `bladeshaper`, `epoch-walker` |
| Troubadour | 2 | `polymath`, `ringmaster` |
| mageknight | 2 | `marshal-controller`, `martial-mageknight` |
| necros | 2 | `brutal-necromancer`, `necrotech-savant` |
| shifter | 2 | `champion-shifter`, `martial-shifter` |
| witch | 2 | `hexblade`, `toilbrook` |
| Aegis | 1 | `mekanikos` |
| Armiger (Antiquarian) | 1 | `witchwarper` |
| Bard | 1 | `kung-fu-exemplar` |
| Blacksmith | 1 | `essence-smith` |
| Commander | 1 | `dreadlord` |
| Courser | 1 | `survivor` |
| Cryptic | 1 | `extricator` |
| Dissident | 1 | `apastron` |
| Dread | 1 | `schicksalhand` |
| Dweomerlak | 1 | `arcane-void` |
| Eliciter | 1 | `proclaimer` |
| Fey Adept | 1 | `inspired-inventor` |
| Fighter/Wizard/Rogue | 1 | `spheredelver` |
| Gunslinger | 1 | `clockstopper` |
| Highlord | 1 | `didact` |
| Hunter | 1 | `greenrunner` |
| Inquisitor | 1 | `sincrafter` |
| Magus | 1 | `mystic` |
| Magus (Sphere Magus) | 1 | `precog` |
| Marksman | 1 | `stellar-shadow` |
| Medium | 1 | `champion-medium` |
| Occultist | 1 | `lauriger` |
| Paladin | 1 | `time-knight` |
| Psychic Warrior | 1 | `miracle-soldier` |
| Shaman | 1 | `communal-ritualist` |
| Striker | 1 | `voidrusher` |
| Summoner | 1 | `mirrored-soul` |
| Summoner / Unchained Summoner | 1 | `champion-summoner` |
| Swashbuckler | 1 | `hasted-blade` |
| Tactician | 1 | `imperator` |
| Thaumaturge | 1 | `gambler` |
| Voltaic | 1 | `spheres-voltaic` |
| Voyager | 1 | `arcforge-projectionist` |
| Warpriest | 1 | `divinitech-pilot` |
| Wilder | 1 | `stellar-echo` |
| Wraith | 1 | `collective` |
| bard | 1 | `musician` |
| cantor | 1 | `champion-cantor` |
| eliciter | 1 | `empathic-duelist` |
| hedgewitch | 1 | `martial-hedgewitch` |
| magical-girl | 1 | `power-princess` |
| ranger | 1 | `explorer` |
| symbiat | 1 | `vector` |
| theorist | 1 | `tactical-innovator` |
| unchained-rogue | 1 | `shade` |
| warpriest | 1 | `bastion-of-conviction` |
| wraith | 1 | `draugr` |

## 5. Multi-System Spheres and PF1e Carrier Pages

Multi-system and PF1e carrier entries cover **59** in-scope archive pages (`0` ported, `3` partial, `56` missing).

### 5.1 Multi-System Rules, Templates, Feats, Items, Races, and Guides (41 pages)

| Page Slug | Status | Ported | Partial | Missing | Key Notes |
| --- | --- | ---: | ---: | ---: | --- |
| `accrual` | `missing` | 0 | 0 | 23 | 3PP Spheres subsystem (Diamond Recreational Studios) plus Sendoffs & 6 Accrual feats from Baron's Imposing Mausoleum. Integrate... |
| `aethership-talents` | `partial` | 0 | 1 | 13 | Cross-sphere talents for Aethership combat across 7 spheres (Artifice, Communication, Infiltration, Navigation, Study, Vocation... |
| `alchemist-discoveries` | `missing` | 0 | 0 | 19 | 19 Sphere-related Alchemist Discoveries spanning Power (Alteration/Dark/Destruction/Divination/Blood), Might (Alchemy formulae/... |
| `alternate-racial-traits` | `missing` | 0 | 0 | 314 | Not ported. 314 alternate racial traits and alternate heritages across 45 races + general/LG sections (excludes Original tab le... |
| `archetype-rules` | `missing` | 0 | 0 | 3 | Cross-system rules article covering Power, Might, Champions, and Guile: (1) Core Classes archetype stacking/compatibility rules... |
| `bb-code-profile-template` | `missing` | 0 | 0 | 0 | Forum BBCode character sheet template with Magic (Spherecasting) and Martial (Spheres of Might) statblock sections. |
| `card-casting-variants` | `missing` | 0 | 0 | 2 | Non-SoP Card Casting variants (Combat Stamina Stamina Deck and Vancian/Psionic Spell Card Deck) are not ported anywhere in src/... |
| `character-roles` | `missing` | 0 | 0 | 0 | Comprehensive guide to Pathfinder/Spheres character roles and sub-roles across Power, Might, Champions, and Strange Magic. |
| `damage-types` | `missing` | 0 | 0 | 0 | Guide to PF1e and Spheres physical, magic, and energy damage types (including Destruction blast types and Admixture). |
| `developing-fantastic-nations` | `missing` | 0 | 0 | 0 | Worldbuilding random generator tables for fantasy nations and threats with Spheres/3PP integration. |
| `divine-talents` | `missing` | 0 | 0 | 6 | Unofficial wiki house rules explicitly marked 'not official Spheres material, neither published nor endorsed by Drop Dead Studi... |
| `divine-traditions` | `missing` | 0 | 0 | 23 | Cataclysm Handbook Divine Traditions (9 Divine Boons, 7 Divine Drawbacks, Divine Specie rules, sample god Sohnae, Death of a Go... |
| `dominion` | `missing` | 0 | 0 | 49 | Kingdom/faction magic subsystem (Spheres of Power: Dominion by Studio M—) with feats, Divination alternate divinations, 23 Domi... |
| `gestalt-rules` | `missing` | 0 | 0 | 6 | Official optional gestalt rules from The High Magic Handbook (covering Power, Might, and Champions). Not ported (high-magic-han... |
| `gizmo-feats` | `partial` | 1 | 0 | 26 | 27 Tinker/Gizmo feats from Ultimate Engineering, Diamond Spheres: Expanded Tinker and Silverminds, and Arcforge Players Compend... |
| `investigator-talents` | `missing` | 0 | 0 | 19 | 19 Sphere-related Investigator Talents spanning Power (Divination, Mind, Enhancement, Telekinesis, Counterspell), Might (Beastm... |
| `mythic-spheres` | `missing` | 0 | 0 | 257 | Core Mythic Spheres hub (Mythic Traditions, Universal/Spheremaster/Gifted Path Abilities, Mythic Sphere Masteries & Talents, Ut... |
| `mythic-spheres-2` | `missing` | 0 | 0 | 594 | Included by mythic-spheres. Contains 594 Mythic Class Features across Universal and 42 classes (Power, Might, Guile, Champions)... |
| `mythic-spheres-3` | `partial` | 47 | 0 | 56 | Included by mythic-spheres. Of 48 Mythic Feats, 47 are ported (45 in mythic-spheres-3, 1 in high-magic-handbook, 1 in alienists... |
| `nanocyte` | `missing` | 0 | 0 | 56 | Armorist archetype blending Tech/Tinker/Arsenal Tricks with Cloud and Sheath Nanite Arrays (13 Cloud + 13 Sheath Array Improvem... |
| `organizations` | `missing` | 0 | 0 | 50 | Cross-system Organization Membership, Fame/Prestige Awards, 24 Magical Organization Rewards, 15 Common Prestige Awards, and 20 ... |
| `origins` | `missing` | 0 | 0 | 255 | Spheres of Origin system defining 15 sample Origin Traditions, Aptitude/Essence/Form origin spheres, FCBs, Reincarnated traditi... |
| `soulknife-blade-skills` | `missing` | 0 | 0 | 6 | 6 Spheres-compatible Soulknife blade skills (Armorist grenadier trait in repo is a distinct Armorist arsenal trick). |
| `sphere-bestiary` | `missing` | 0 | 0 | 83 | Not ported. 83 entries: monster creation/conversion rules, 32 Monster Feats, and bestiary monsters/variants/templates (excludes... |
| `sphere-demoniac` | `missing` | 0 | 0 | 3 | Sphere conversion of PF1e Demoniac prestige class with Blended Talents progression. |
| `sphere-diabolist` | `missing` | 0 | 0 | 8 | Sphere conversion of PF1e Diabolist prestige class with Blended Talents progression. |
| `sphere-feysworn` | `missing` | 0 | 0 | 4 | Sphere conversion of PF1e Feysworn prestige class with Blended Talents progression. |
| `sphere-proctor` | `missing` | 0 | 0 | 8 | Sphere conversion of PF1e Proctor prestige class with Blended Talents progression. |
| `sphere-souldrinker` | `missing` | 0 | 0 | 8 | Sphere conversion of PF1e Souldrinker prestige class with Blended Talents progression. |
| `sphere-templates` | `missing` | 0 | 0 | 55 | Contains 55 Spheres monster/creature templates, variants, and template conversions. None ported (an unrelated Vocation skill ta... |
| `stamina-uses-for-feats` | `missing` | 0 | 0 | 20 | 3PP stamina combat tricks from Baron's Glorious Arena covering 19 Spheres feats across Power, Might, and Guile. Not ported to s... |
| `stimulants` | `missing` | 0 | 0 | 13 | Technological/alchemical Stimulants rules and 13 named stimulant items (including Gleam of Eternity minor artifact). |
| `strain` | `missing` | 0 | 0 | 45 | Alternate Sanity/Madness ruleset (Spheres Bestiary: Aberrations, updating The Cataclysm Handbook's Madness rules; includes cots... |
| `traditionalist-kingking` | `missing` | 0 | 0 | 2 | Neither the Kingking class nor the Traditionalist archetype exists in src/content/. |
| `traits` | `missing` | 0 | 0 | 119 | Includes [[include old-traits]] on Original tab. None of the character traits (106 traits across 8 Character Legacies, Campaign... |
| `trial-talents` | `missing` | 0 | 0 | 9 | Real-life task [trial] drawback option (Recitation Magic) and 8 [trial] combat/skill talents from Baron's Imposing Mausoleum. N... |
| `tricks-and-strategies` | `missing` | 0 | 0 | 0 | Community-submitted rules-legal Spheres ability combinations for Spherecasters, Practitioners, and Champions. |
| `universal-deific-talents` | `missing` | 0 | 0 | 70 | Unofficial wiki house rules (Godbound-inspired). Contains 70 Deific Talents; none ported in src/content/. |
| `using-polished-spheres` | `missing` | 0 | 0 | 20 | Foundational rules glossary and terminology for Diamond Recreational Studios' Polished Spheres line. Not ported in src/content/. |
| `variant-rules` | `missing` | 0 | 0 | 48 | Compendium of 26 optional/variant rule subsystems (Comfort, Distinct Magic Types, Diversified Casting, Downtime Teams, Enhanced... |
| `virtues` | `missing` | 0 | 0 | 25 | 4 Virtues (Compassion, Control, Daring, Determination) and 18 Flaws, plus optional Hero Points and Flaws rules. Not ported in s... |

### 5.2 PF1e Carrier Archetypes, Prestige Classes, and Options (18 pages)

| Page Slug | Status | Base Class | Ported | Partial | Missing | Key Notes |
| --- | --- | --- | ---: | ---: | ---: | --- |
| `barbarian-rage-powers` | `missing` | — | 0 | 0 | 13 | Not ported. 13 unique Barbarian rage powers (Original tab repeats 5 legacy USoP/SoP powers). |
| `cleric-domains` | `missing` | — | 0 | 0 | 5 | Not ported. 5 domain/subdomain entries (Congregation Domain [SoG/LotS], Fey Domain + Seelie/Unseelie Subdomains, Nobility Domai... |
| `fracture` | `missing` | Fighter | 0 | 0 | 8 | No cover banner in archive .txt; linked on start.txt and time.txt. Grants no Spheres casting/talents/MSB (AoO and action-econom... |
| `ki-powers` | `missing` | — | 0 | 0 | 3 | Not ported. 3 monk/ninja ki powers (Extra Magic Talent ki power references the ported extra-magic-talent feat but is a class op... |
| `lucky-bastard` | `missing` | Unchained Rogue | 0 | 0 | 8 | No cover banner in archive .txt; linked on spheres-of-power.txt and fate.txt. Grants Kismet pool and deeds (no Spheres casting/... |
| `magus-arcana` | `missing` | — | 0 | 0 | 18 | Not ported. 18 magus arcana (15 USoP, 3 The Abjurer's Handbook). |
| `nocturnus` | `missing` | Mesmerist | 0 | 0 | 23 | Does not itself grant Combat Training or Casting; classified pf1e with Special stacking rule for spherecasting mesmerist archet... |
| `renowned-warrior` | `missing` | — | 0 | 0 | 23 | 10-level DRS prestige class with Aligned Class / Continued Training (supports Spheres/3PP classes via compatibility appendix), ... |
| `rogue-talents` | `missing` | — | 0 | 0 | 37 | Not ported. 37 rogue talents (34 regular, 3 advanced; excludes Original tab include old-rogue-talents). |
| `samurai-with-a-gun` | `missing` | Samurai | 0 | 0 | 3 | Page includes som-template on Wikidot, but the archetype grants only PF1e gunslinger Gunsmith, Gunsmithing, firearm proficiency... |
| `slayer-talents` | `missing` | — | 0 | 0 | 20 | Not ported. 20 slayer talents (19 regular, 1 advanced; shares many options with rogue-talents plus unique Combat Training, Slay... |
| `sphere-mystery-cultist` | `missing` | — | 0 | 0 | 5 | Not ported. Mystery Cultist prestige class sphere archetype (5 entries including archetype and 4 class features). |
| `sphere-oracle` | `missing` | — | 0 | 0 | 7 | Not ported. Oracle sphere archetype (7 entries including archetype and 6 class features/recommendations). |
| `time-stalker` | `missing` | Slayer | 0 | 0 | 4 | No cover banner in archive .txt; linked on start.txt and time.txt. Grants no Spheres casting/talents (passive immunity to Time ... |
| `time-thief` | `missing` | Rogue / Unchained Rogue | 0 | 0 | 4 | No cover banner in archive .txt; linked on start.txt and time.txt. Grants no Spheres casting/talents (Stolen Eternity doubles b... |
| `tinker-cleric-domains` | `missing` | — | 0 | 0 | 5 | Not ported. 5 Tinker Cleric domains from Diamond Spheres: Expanded Tinker and Silverminds. |
| `vigilante-talents` | `missing` | — | 0 | 0 | 39 | Not ported. 39 vigilante options (1 Enigma specialization, 32 vigilante talents, 5 social talents). |
| `witch-hexes` | `missing` | — | 0 | 0 | 21 | Not ported. 21 entries: 13 regular hexes, 2 major hexes, and 6 Witch Unique Patrons [SM— / Baron's Otherworldly Citadel] (exclu... |

## 6. Sample Character Builds (22 pages — low priority)

These 22 pages hold official and community sample character builds across Power, Might, and Champions (`missing` on `origin/main`):
`assassin-sample-character`, `the-bear-caller`, `the-blaster`, `the-classic-mage`, `the-culinary-specialist`, `the-edgewitch`, `the-green-witch`, `the-ice-knight`, `the-macgyver`, `the-master-of-illusions`, `the-master-of-many-forms`, `the-master-thief`, `the-merry-rider`, `the-mind-mage`, `the-mountain`, `the-shy-librarian`, `the-sniper`, `the-unbreakable`, `the-veterinarian`, `the-walking-hill`, `the-wandering-sage`, `the-waterlord`.

## 7. Actionable Porting Queues

| Priority Queue | Pages | Missing / Partial Items | Recommended Scope |
|---|---:|---:|---|
| **P0: Core Sphere Parity Fixes** | 49 | 98 | Fix missing Might base abilities, mistiered legendary talents/drawbacks, Guile drawbacks/overview rules, Wild Magic tables, and Death/Enhancement statblocks. |
| **P0: Power Class-Feature Collisions & Gaps** | 12 | 265 | Split flat `class-features/` into per-class folders, add `Magic Talents`, restore 4 missing DRS Wraith Haunt Paths, and port missing class feats. |
| **P1: Might, Guile & Champions Classes & Traits** | 28 | 2,120 | Extract standalone `class-trait` files, FCBs, and ACFs for the 13 PR #74 classes, and port the 15 remaining missing classes (`advisor`, `agent`, `bravo`, `conduit`, `crimson-dancer`, `dissident`, `dragoon-class`, `genius`, `mastermind`, `mountebank`, `necros`, `raveler-class`, `reaper`, `theorist`, etc.). |
| **P1: Partial & Missing Feat Categories** | 19 | 147 | Close small gaps in Champion/Combat/General/Operative/Practitioner/Sphere-Focused feats, then port `theurge-feats`, `damnation-feats`, `aristeia-feats`, `gizmo-feats`, and `playpiece-feats`. |
| **P1: Traditions, Oaths, Traits & Virtues** | 8 | 291 | Add 4 missing Power drawbacks/boons + 3 addenda, then port `oaths` (63), `traits` (119), `virtues` (25), `divine-traditions` (23), `tinker-traditions` (47), `card-casting-variants`, and `card-sleeves`. |
| **P2: Core Rules & Subsystems** | 48 | 2,521 | Port `spellcrafting`, `rituals`, `wild-magic`, `incantations`, `techniques`, `skill-rules`, `variant-rules`, `gestalt-rules`, `sphere-templates`, `mythic-spheres` (1–3), `strain`, `accrual`, and `aristeia`. |
| **P2: Spheres Class Archetypes** | 164 | 1,305 | Port 118 Power class archetypes and 45 missing Might/Guile/Champions class archetypes (plus `venator` cleanup). |
| **P2: PF1e Carrier Archetypes** | 230 | 2,448 | Port PF1e base-class sphere archetypes across Power, Might, Guile, and Champions (230 pages total). |
| **P2: Prestige Classes** | 15 | 166 | Port 15 missing Spheres prestige classes (`bokor`, `forest-lord`, `gourmand`, `luminary`, `kingking`, `sphere-*` PrCs, etc.). |
| **P3: Items, Races, FCBs, Class Options & Bestiary** | 59 | 1,954 | Port `magical-items`, `implements`, `weapons`, `armor`, `marvelous-items`, `operative-gear`, `alternate-racial-traits`, FCB pages, PF1e class options, and Spheres bestiaries. |
| **P3: 3PP & Variant Spheres** | 12 | 461 | Port `tech` (146), `tinker` (158 across 6 pages), `veilweaving` (51 remaining), `polished-dark` (60), `occultism` (44), `technomancy` non-Arcforge extras, `bear` bestiary statblocks, and deprecated `pilot` (50). |
| **P4: Sample Character Builds** | 22 | 18 | Optional community and showcase character builds (22 pages). |

## 8. Out-of-Scope Non-Spheres Sibling Systems Summary

The Wikidot archive hosts **1,122** out-of-scope pages (**1,104** pages across 9 non-Spheres sibling subtrees plus **18** non-Spheres or community-utility pages identified during deep shard audits).
All 1,104 sibling pages are preserved by slug, title, parent, and byte size in `docs/wikidot-inventory.json` so no archive page is lost.

| Sibling System / Category | Pages | Scope Notes |
|---|---:|---|
| Mythic Rules & Mythic Bestiary (Legendary Games) (`mythic-rules`) | 421 | Excluded from Spheres-first deep audit. |
| Strange Magic (Interjection Games) (`strange-magic`) | 133 | Excluded from Spheres-first deep audit. |
| Cthulhu Mythos (Petersen Games) (`cthulhu-mythos`) | 125 | Excluded from Spheres-first deep audit. |
| Creature Templates / Advanced Bestiary (Green Ronin) (`creature-templates`) | 104 | Excluded from Spheres-first deep audit. |
| Pact Magic (Radiance House) (`pact-magic`) | 100 | Excluded from Spheres-first deep audit. |
| Gonzo (Little Red Goblin Games) (`gonzo`) | 72 | Excluded from Spheres-first deep audit. |
| Other 3PP PF1e Options (Kineticist, Justicar, etc.) (`other-options`) | 65 | Excluded from Spheres-first deep audit. |
| Akashic Mysteries (Dreamscarred Press) (`akashic-mysteries`) | 43 | Excluded from Spheres-first deep audit. |
| Heroes of the Jade Oath (Rite Publishing) (`heroes-of-the-jade-oath`) | 41 | Excluded from Spheres-first deep audit. |
| Non-Spheres / utility pages caught in audited shards | 18 | `additional-non-mythic-feats`, `aegis-customizations`, `akashic-feats`, `alternate-justicar`, `betrayer-creature`, `cantor-hymns`, `critical-fumble-deck-table`, `critical-hit-deck-table`, `dahren`, `dark-schools`, `elemental-scion-kineticist`, `freemind`, `martial-packages`, `random-motivation-generator`, `sporekeeper`, `sutra-magic`, `unchained-empyrean-friar`, `xodai` |
| **Total out-of-scope pages** | **1,122** | **Zero archive pages omitted.** |

**Spheres crossover items inside out-of-scope pages:** `akashic-feats` contains 9 unported Spheres crossover feats, `aegis-customizations` contains 1 unported Spheres customization (`Bonus Talent [LG]`), and `sutra-magic` contains an unofficial wiki Spheres conversion note.

## 9. Wiki Meta, Navigation, Hub, and Template Pages (33 pages)

These Wikidot infrastructure pages require no direct game-content port (site equivalents already exist for `about`, `contact`, and `legal:start`):
`about`, `akashic-template`, `at-explanation`, `character-creation-event`, `citations-guide`, `cm-template`, `contact`, `cots`, `diamond-recreational-studios`, `errata-log`, `feats`, `gonzo-template`, `help`, `how-to-edit-pages`, `legal:start`, `modules-reference`, `nav:side`, `new-store-announcement`, `newsletter-1`, `newsletters`, `sog-template`, `som-template`, `sop-template`, `spheres-of-might`, `spheres-of-power`, `start`, `strange-magic-template`, `support-the-publishers`, `templates`, `test-page`, `tinker-template`, `ultimate-engineering`, `what-is-a-wiki-site`.
