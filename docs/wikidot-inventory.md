# Wikidot Archive Master Inventory

This document compares all **1,864** top-level `.txt` pages in the Spheres of Power Wikidot archive against `src/content/` at Phase 3 reconciliation (**17,197** Markdown files total: **16,108** live Spheres & PF1e entries + **1,089** staged non-Spheres sibling entries).

The full machine-readable inventory with all 1,864 pages and 20,067 extracted items lives in [`docs/wikidot-inventory.json`](./wikidot-inventory.json).

## Executive Summary

| Metric | Ported | Partial | Missing | Meta / Out-of-Scope | Total |
|---|---:|---:|---:|---:|---:|
| **All archive pages** | 396 | 254 | 59 | 1,155 | **1,864** |
| **Audited shard pages (760)** | 396 | 254 | 59 | 51 | **760** |
| **Extracted Spheres items** | 15,433 | 5 | 4,175 | 454 | **20,067** |

### Milestones Reflected in This Refresh

- **Core Spheres, Archetypes, Feats, Traditions, Rules & Magic Items Waves:** Core Power/Might/Guile/Champions classes, selectable class traits, core and PF1e carrier archetypes, feats, casting/martial/trade traditions, oaths, core rules, Wild Magic tables, Original Spheres of Power classes/spheres/archetypes/feats/articles/magic-items, and 1,116+ live magic items reconciled directly against `src/content/`.
- **Phase 1 (PR #171):** Multi-edition `editionCounterparts.ts` engine, `EditionSwitcher` on Power routes, Original `using-spheres-of-power` and `how-to-build-spherecaster` guides paired with Ultimate guides, and `spheres-of-power-wiki` promoted to a visible community publisher excluded from `/store/`.
- **Phase 2A & 2B (PR #172, PR #173):** Polished edition default engine, Polished Dark Sphere (`/power/dark/` + `/power/dark-usop/`), and DRS `Defiant Magic` feat (`drs-feats`, at `feats/general/defiant-magic.md`).
- **Phase 3 (This Refresh):**
  - **Pilot Sphere (Deprecated):** Converted `pilot.txt` into `src/content/arcforge-campaign-setting-spheres-left-behind/` with top deprecation callout, 4 base abilities/packages, 27 basic talents (`cruise-control-pilot` and `moving-target-pilot` collision-safe IDs), 5 legendary talents, Conscript & Prodigy class traits, 3 drawbacks, vector `si-pilot` icon, and updated `Supernatural Pilot Bond` feat.
  - **All 22 Live Example Build Articles:** Converted all 22 community sample characters into `src/content/spheres-of-power-wiki/{system}/articles/`, grouped under `Example Builds` on `/pages/`, and restored the `@power:article:the-classic-mage` link in `how-to-build-spherecaster.md`.

## Rollup by System and Status

| System | Ported | Partial | Missing | Meta | Out-of-Scope | Total Pages |
|---|---:|---:|---:|---:|---:|---:|
| Spheres of Power (`power`) | 182 | 119 | 3 | 1 | 0 | **305** |
| Spheres of Might (`might`) | 91 | 42 | 2 | 1 | 1 | **137** |
| Spheres of Guile (`guile`) | 36 | 36 | 3 | 0 | 1 | **76** |
| Champions of the Spheres (`champions`) | 57 | 46 | 33 | 0 | 0 | **136** |
| PF1e Carrier / Non-Sphere (`pf1e`) | 0 | 0 | 18 | 0 | 0 | **18** |
| Multi-System Spheres (`multi`) | 30 | 11 | 0 | 0 | 0 | **41** |
| Wiki Meta & Templates (`meta`) | 0 | 0 | 0 | 31 | 0 | **31** |
| Non-Spheres Sibling Systems (`out-of-scope`) | 0 | 0 | 0 | 0 | 1,120 | **1,120** |

## Rollup by Content Category

| Category | Ported | Partial | Missing | Meta | Out-of-Scope | Total |
|---|---:|---:|---:|---:|---:|---:|
| `sphere` | 61 | 14 | 0 | 0 | 0 | **75** |
| `class` | 2 | 39 | 1 | 0 | 1 | **43** |
| `class-subpage` | 0 | 2 | 0 | 0 | 1 | **3** |
| `archetype` | 197 | 152 | 45 | 0 | 0 | **394** |
| `prestige-class` | 4 | 10 | 1 | 0 | 1 | **16** |
| `feats` | 23 | 10 | 1 | 0 | 0 | **34** |
| `traditions` | 6 | 1 | 0 | 0 | 0 | **7** |
| `oaths` | 0 | 1 | 0 | 0 | 0 | **1** |
| `rules` | 43 | 0 | 0 | 0 | 1 | **44** |
| `guide` | 13 | 0 | 0 | 0 | 1 | **14** |
| `templates` | 0 | 1 | 0 | 0 | 0 | **1** |
| `items` | 14 | 9 | 0 | 0 | 0 | **23** |
| `class-options` | 6 | 10 | 11 | 0 | 0 | **27** |
| `races` | 1 | 3 | 0 | 0 | 0 | **4** |
| `fcb` | 2 | 0 | 0 | 0 | 0 | **2** |
| `bestiary` | 1 | 2 | 0 | 0 | 0 | **3** |
| `example-build` | 22 | 0 | 0 | 0 | 0 | **22** |
| `other` | 1 | 0 | 0 | 0 | 0 | **1** |
| `meta` | 0 | 0 | 0 | 33 | 0 | **33** |
| `out-of-scope` | 0 | 0 | 0 | 0 | 1,117 | **1,117** |

## Live vs. Staged Content Inventory (`src/content/`)

| System Bucket | Markdown Files | Live Search / Routes |
|---|---:|---|
| `built-in` | 32 | Live Spheres / carrier content |
| `champions` | 1,509 | Live Spheres / carrier content |
| `guile` | 1,908 | Live Spheres / carrier content |
| `might` | 2,682 | Live Spheres / carrier content |
| `neutral` | 2 | Live Spheres / carrier content |
| `pf1e` | 69 | Live Spheres / carrier content |
| `power` | 9,906 | Live Spheres / carrier content |
| **Live subtotal** | **16,108** | Indexed & routed |
| **Staged sibling systems (9 archives)** | **1,089** | Staged only — parked under `#170` (SPEC V92/V94) |
| **Total `src/content/` Markdown files** | **17,197** | Verified by `scripts/validate.mjs` |

## Sample Character Builds (22 of 22 Ported)

All 22 Wikidot example builds are live in `src/content/spheres-of-power-wiki/{system}/articles/` and grouped under **Example Builds** on `/pages/`:

- `assassin-sample-character` (`champions`) — `src/content/spheres-of-power-wiki/champions/articles/assassin-sample-character.md`
- `the-bear-caller` (`power`) — `src/content/spheres-of-power-wiki/power/articles/the-bear-caller.md`
- `the-blaster` (`power`) — `src/content/spheres-of-power-wiki/power/articles/the-blaster.md`
- `the-classic-mage` (`power`) — `src/content/spheres-of-power-wiki/power/articles/the-classic-mage.md`
- `the-culinary-specialist` (`might`) — `src/content/spheres-of-power-wiki/might/articles/the-culinary-specialist.md`
- `the-edgewitch` (`champions`) — `src/content/spheres-of-power-wiki/champions/articles/the-edgewitch.md`
- `the-green-witch` (`power`) — `src/content/spheres-of-power-wiki/power/articles/the-green-witch.md`
- `the-ice-knight` (`power`) — `src/content/spheres-of-power-wiki/power/articles/the-ice-knight.md`
- `the-macgyver` (`champions`) — `src/content/spheres-of-power-wiki/champions/articles/the-macgyver.md`
- `the-master-of-illusions` (`power`) — `src/content/spheres-of-power-wiki/power/articles/the-master-of-illusions.md`
- `the-master-of-many-forms` (`power`) — `src/content/spheres-of-power-wiki/power/articles/the-master-of-many-forms.md`
- `the-master-thief` (`might`) — `src/content/spheres-of-power-wiki/might/articles/the-master-thief.md`
- `the-merry-rider` (`champions`) — `src/content/spheres-of-power-wiki/champions/articles/the-merry-rider.md`
- `the-mind-mage` (`power`) — `src/content/spheres-of-power-wiki/power/articles/the-mind-mage.md`
- `the-mountain` (`power`) — `src/content/spheres-of-power-wiki/power/articles/the-mountain.md`
- `the-shy-librarian` (`power`) — `src/content/spheres-of-power-wiki/power/articles/the-shy-librarian.md`
- `the-sniper` (`might`) — `src/content/spheres-of-power-wiki/might/articles/the-sniper.md`
- `the-unbreakable` (`might`) — `src/content/spheres-of-power-wiki/might/articles/the-unbreakable.md`
- `the-veterinarian` (`might`) — `src/content/spheres-of-power-wiki/might/articles/the-veterinarian.md`
- `the-walking-hill` (`might`) — `src/content/spheres-of-power-wiki/might/articles/the-walking-hill.md`
- `the-wandering-sage` (`champions`) — `src/content/spheres-of-power-wiki/champions/articles/the-wandering-sage.md`
- `the-waterlord` (`might`) — `src/content/spheres-of-power-wiki/might/articles/the-waterlord.md`

## Remaining Actionable Queues

| Priority Queue | Open Pages | Open Items | Representative Open Slugs |
|---|---:|---:|---|
| **P0: Core Sphere Parity Fixes** | 8 | 15 | `artifice`, `herbalism`, `survivalism`, `open-hand`, `scout`, `shield`, +2 more |
| **P0: Power Class-Feature Collisions & Gaps** | 12 | 205 | `armorist`, `elementalist`, `eliciter`, `fey-adept`, `hedgewitch`, `incanter`, +6 more |
| **P1: Might, Guile & Champions Classes & Traits** | 30 | 1,111 | `crimson-dancer`, `dissident`, `dragoon-class`, `mountebank`, `necros`, `prodigy`, +24 more |
| **P1: Partial & Missing Feat Categories** | 11 | 37 | `reliance`, `playpiece-feats`, `chance-feats`, `combat-feats`, `counterspell-feats`, `damnation-feats`, +5 more |
| **P1: Traditions, Oaths, Traits & Virtues** | 2 | 58 | `oaths`, `tinker-traditions` |
| **P2: Core Rules & Subsystems** | 1 | 28 | `sphere-templates` |
| **P2: Spheres Class Archetypes** | 81 | 505 | `antiquarian`, `awakener`, `back-alley-grifter`, `bladewalker`, `caller`, `champion-shifter`, +75 more |
| **P2: PF1e Carrier Archetypes** | 116 | 1,074 | `arcane-void`, `arcforge-projectionist`, `avowed`, `bioengineer`, `bladeshaper`, `champion-medium`, +110 more |
| **P2: Prestige Classes** | 11 | 81 | `sphere-sentinel`, `superintelligence`, `waking-sleeper`, `sphere-demoniac`, `sphere-diabolist`, `sphere-feysworn`, +5 more |
| **P3: Items, Races, FCBs, Class Options & Bestiary** | 35 | 881 | `operative-gear`, `the-eminent`, `tracer`, `adventuring-gear`, `alchemist-alternate-class-features`, `practitioner-bestiary`, +29 more |
| **P3: 3PP & Variant Spheres** | 6 | 169 | `occultism`, `tech`, `tinker-packages`, `old-divination`, `technomancy`, `veilweaving` |
| **P4: Sample Character Builds** | 0 | 0 | Cleared |

## Parked Roadmap Items

These two roadmap tracks are intentionally parked outside Phase 3 and tracked in `SPEC.md`:

1. **`#169` — Interactive Build Browser & User Build Uploads (`SPEC.md` T136):** Parked. All 22 Wikidot example builds now ship as static community articles in `spheres-of-power-wiki` under the `Example Builds` topic filter on `/pages/` while respecting `pub:spheres-of-power-wiki-community` publisher visibility in `/preferences/`.
2. **`#170` — Partner Mini-Wikis for Staged Sibling Archives (`SPEC.md` T137, V92/V94):** Parked. All 9 non-Spheres sibling archives are staged under `STAGED_SYSTEMS` in `src/content/` so no archive material is lost, while primary Spheres routes and Pagefind search remain strictly Spheres-only per SPEC V92/V94.

### Staged Non-Spheres Sibling Archives (`#170`)

| Sibling Archive (`STAGED_SYSTEMS`) | Archive Pages | Staged `.md` Files | Status |
|---|---:|---:|---|
| Mythic Rules & Mythic Bestiary (Legendary Games) (`mythic`) | 421 | 394 | Staged in `src/content/`; excluded from live Spheres routes & search (SPEC V92/V94) |
| Strange Magic (Interjection Games) (`strange-magic`) | 133 | 132 | Staged in `src/content/`; excluded from live Spheres routes & search (SPEC V92/V94) |
| Cthulhu Mythos (Petersen Games) (`cthulhu-mythos`) | 125 | 124 | Staged in `src/content/`; excluded from live Spheres routes & search (SPEC V92/V94) |
| Creature Templates / Advanced Bestiary (Green Ronin) (`creature-templates`) | 104 | 103 | Staged in `src/content/`; excluded from live Spheres routes & search (SPEC V92/V94) |
| Pact Magic (Radiance House) (`pact-magic`) | 100 | 99 | Staged in `src/content/`; excluded from live Spheres routes & search (SPEC V92/V94) |
| Gonzo (Little Red Goblin Games) (`gonzo`) | 72 | 71 | Staged in `src/content/`; excluded from live Spheres routes & search (SPEC V92/V94) |
| Other 3PP PF1e Options (Kineticist, Justicar, etc.) (`other-options`) | 65 | 81 | Staged in `src/content/`; excluded from live Spheres routes & search (SPEC V92/V94) |
| Akashic Mysteries (Dreamscarred Press) (`akashic`) | 43 | 45 | Staged in `src/content/`; excluded from live Spheres routes & search (SPEC V92/V94) |
| Heroes of the Jade Oath (Rite Publishing) (`jade-oath`) | 41 | 40 | Staged in `src/content/`; excluded from live Spheres routes & search (SPEC V92/V94) |
