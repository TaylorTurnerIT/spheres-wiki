# Wikidot Archive Master Inventory

This document compares all **2,160** top-level `.txt` pages in the Spheres of Power Wikidot archive against `src/content/` at the last reconciliation (**19,057** Markdown files total: **17,968** live Spheres & PF1e entries + **1,089** staged non-Spheres sibling entries).

The full machine-readable inventory with all 2,160 pages and 28,265 extracted items lives in [`docs/wikidot-inventory.json`](./wikidot-inventory.json).

## Executive Summary

| Metric | Ported | Partial | Missing | Unverified | Meta / Out-of-Scope | Total |
|---|---:|---:|---:|---:|---:|---:|
| **All archive pages** | 988 | 16 | 0 | - | 1,156 | **2,160** |
| **Audited shard pages (1,056)** | 988 | 16 | 0 | - | 52 | **1,056** |
| **Extracted Spheres items** | 27,714 | 26 | 0 | 1 | 524 | **28,265** |

### How an Item Gets Its Status

- An item is `ported` when it has its own entry, or when the words of its source block are in the files of the same page, owner, or sphere. A name match alone does not mark an item `ported` when the match is a whole page or a casting tradition with another name.
- `partial` or `missing` means that a text check or a book edition check did not find all of the item. Confirm the gap against the archive before you port it.
- `unverified` means that no source block or page text proves the match. It is not a confirmed gap. See **Unverified Items**.
- Items that have an `evidence` field are checked again on each run that has the archive.
- These checks are automatic text matches, not a verbatim comparison. A small loss, such as a short sentence, a table row, a prerequisite line, or a changed phrase, can pass. A reworded passage can show as `partial`. The exact rules are in `scripts/lib/inventory-evidence.mjs`.

## Rollup by System and Status

| System | Ported | Partial | Missing | Meta | Out-of-Scope | Total Pages |
|---|---:|---:|---:|---:|---:|---:|
| Spheres of Power (`power`) | 557 | 7 | 0 | 2 | 0 | **566** |
| Spheres of Might (`might`) | 137 | 1 | 0 | 1 | 1 | **140** |
| Spheres of Guile (`guile`) | 72 | 3 | 0 | 0 | 1 | **76** |
| Champions of the Spheres (`champions`) | 144 | 4 | 0 | 0 | 0 | **148** |
| PF1e Carrier / Non-Sphere (`pf1e`) | 31 | 0 | 0 | 0 | 0 | **31** |
| Multi-System Spheres (`multi`) | 47 | 1 | 0 | 0 | 0 | **48** |
| Wiki Meta & Templates (`meta`) | 0 | 0 | 0 | 31 | 0 | **31** |
| Non-Spheres Sibling Systems (`out-of-scope`) | 0 | 0 | 0 | 0 | 1,120 | **1,120** |

## Rollup by Content Category

| Category | Ported | Partial | Missing | Meta | Out-of-Scope | Total |
|---|---:|---:|---:|---:|---:|---:|
| `sphere` | 95 | 4 | 0 | 0 | 0 | **99** |
| `class` | 48 | 6 | 0 | 0 | 1 | **55** |
| `class-subpage` | 2 | 0 | 0 | 0 | 1 | **3** |
| `archetype` | 577 | 2 | 0 | 0 | 0 | **579** |
| `prestige-class` | 23 | 0 | 0 | 0 | 1 | **24** |
| `feats` | 55 | 3 | 0 | 0 | 0 | **58** |
| `traditions` | 8 | 0 | 0 | 0 | 0 | **8** |
| `oaths` | 1 | 0 | 0 | 0 | 0 | **1** |
| `rules` | 51 | 0 | 0 | 0 | 1 | **52** |
| `guide` | 13 | 0 | 0 | 0 | 1 | **14** |
| `templates` | 2 | 0 | 0 | 0 | 0 | **2** |
| `items` | 38 | 0 | 0 | 0 | 0 | **38** |
| `class-options` | 42 | 0 | 0 | 0 | 0 | **42** |
| `races` | 5 | 0 | 0 | 0 | 0 | **5** |
| `fcb` | 2 | 0 | 0 | 0 | 0 | **2** |
| `bestiary` | 3 | 1 | 0 | 0 | 0 | **4** |
| `example-build` | 22 | 0 | 0 | 0 | 0 | **22** |
| `other` | 1 | 0 | 0 | 0 | 0 | **1** |
| `meta` | 0 | 0 | 0 | 34 | 0 | **34** |
| `out-of-scope` | 0 | 0 | 0 | 0 | 1,117 | **1,117** |

## Live vs. Staged Content Inventory (`src/content/`)

| System Bucket | Markdown Files | Live Search / Routes |
|---|---:|---|
| `built-in` | 48 | Live Spheres / carrier content |
| `champions` | 1,916 | Live Spheres / carrier content |
| `guile` | 2,082 | Live Spheres / carrier content |
| `might` | 3,204 | Live Spheres / carrier content |
| `neutral` | 2 | Live Spheres / carrier content |
| `pf1e` | 69 | Live Spheres / carrier content |
| `power` | 10,647 | Live Spheres / carrier content |
| **Live subtotal** | **17,968** | Indexed & routed |
| **Staged sibling systems (9 archives)** | **1,089** | Staged only — parked under `#170` (SPEC V92/V94) |
| **Total `src/content/` Markdown files** | **19,057** | Verified by `scripts/validate.mjs` |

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

## Open Items by Category

Open means `missing` or `partial`. The favored class bonus column counts items whose name or section names a favored class bonus.

| Category | Open Items | Favored Class Bonuses | Other | Pages | Pages (open items) |
|---|---:|---:|---:|---:|---|
| sphere | 13 | 0 | 13 | 4 | beastmastery (1), faction (1), technomancy (10), old-nature (1) |
| class | 7 | 0 | 7 | 6 | advisor (1), fey-adept (1), kingking (1), reaper (1), symbiat (2), old-fey-adept (1) |
| feats | 3 | 0 | 3 | 3 | champion-feats (1), channeling-feats (1), squadron-feats (1) |
| archetype | 2 | 0 | 2 | 2 | stellar-echo (1), old-spirit-blade (1) |
| bestiary | 1 | 0 | 1 | 1 | old-sphere-bestiary (1) |

## Missing Source Paragraphs

These source paragraphs are candidate gaps: fewer than 30% of their four-word runs are in any content file. A reworded rule can be listed here, and a paragraph that is only partly lost can be left out. A listed paragraph can belong to a page or item that is `ported`. Check it against the content before you port it. Tables, paragraphs under 12 words, and alternate version tabs are not checked. The full list with line numbers is in `text_gaps` in the JSON file.

| Kind | Paragraphs |
|---|---:|
| rules | 47 |
| favored-class | 2 |
| archetype-summary | 257 |
| role-flavor | 0 |
| tradition | 31 |
| level-header | 18 |

| Page with missing rules paragraphs | Category | Paragraphs |
|---|---|---:|
| `gizmo-feats` | feats | 6 |
| `damnation-feats` | feats | 4 |
| `old-wraith` | class | 4 |
| `champion-feats` | feats | 3 |
| `metamagic-feats` | feats | 2 |
| `mountebank` | class | 2 |
| `old-metamagic-feats` | feats | 2 |
| `advisor` | class | 1 |
| `aristeia-feats` | feats | 1 |
| `artifice` | sphere | 1 |
| `ascendant-vanguard` | prestige-class | 1 |
| `card-and-deck-feats` | feats | 1 |
| `crimson-dancer` | class | 1 |
| `dragoon-class` | class | 1 |
| `drawback-feats` | feats | 1 |
| `dual-sphere-feats` | feats | 1 |
| `inventioneering` | rules | 1 |
| `necros` | class | 1 |
| `old-dual-sphere-feats` | feats | 1 |
| `old-elementalist` | class | 1 |
| `old-hedgewitch` | class | 1 |
| `old-incanter` | class | 1 |
| `old-item-creation-feats` | feats | 1 |
| `old-sphere-focused-feats` | feats | 1 |
| `old-technomancy` | sphere | 1 |
| `old-theurge-feats` | feats | 1 |
| `sphere-focused-feats` | feats | 1 |
| `squadron-feats` | feats | 1 |
| `technomancy` | sphere | 1 |
| `thaumaturge` | class | 1 |
| `theurge-feats` | feats | 1 |

## Editions Without an Entry

A page tab for one book defines these names, but only the other book has an entry. The text can differ between the two books.

| Page | Book without an entry | Name | Entry exists in |
|---|---|---|---|
| `technomancy` | `arcforge-campaign-setting-spheres-left-behind` | Compound Hacking [ACS:SLB] | `arcforge-players-compendium` |
| `technomancy` | `arcforge-campaign-setting-spheres-left-behind` | Lingering Sprite [ACS:SLB] | `arcforge-players-compendium` |
| `technomancy` | `arcforge-campaign-setting-spheres-left-behind` | Slicer’s Strike [strike] [ACS:SLB] | `arcforge-players-compendium` |
| `technomancy` | `arcforge-campaign-setting-spheres-left-behind` | Sprite Sustenance [ACS:SLB] | `arcforge-players-compendium` |
| `technomancy` | `arcforge-campaign-setting-spheres-left-behind` | Broadcast (program) [ACS:SLB] | `arcforge-players-compendium` |
| `technomancy` | `arcforge-campaign-setting-spheres-left-behind` | Glitch Manipulation (program) [ACS:SLB] | `arcforge-players-compendium` |
| `technomancy` | `arcforge-campaign-setting-spheres-left-behind` | Relic Manipulation [ACS:SLB] | `arcforge-players-compendium` |
| `technomancy` | `arcforge-campaign-setting-spheres-left-behind` | Machine Gremlin [ACS:SLB] | `arcforge-players-compendium` |
| `technomancy` | `arcforge-campaign-setting-spheres-left-behind` | Outmoded Encroachment [ACS:SLB] | `arcforge-players-compendium` |
| `technomancy` | `arcforge-campaign-setting-spheres-left-behind` | Relic Wielder [ACS:SLB] | `arcforge-players-compendium` |
| `technomancy` | `arcforge-campaign-setting-spheres-left-behind` | Volatile Sprites [ACS:SLB] | `arcforge-players-compendium` |
| `technomancy` | `arcforge-campaign-setting-spheres-of-influence` | Heavy Weapon Training (Discipline) | `arcforge-players-compendium` |
| `technomancy` | `arcforge-campaign-setting-spheres-left-behind` | Hard-Wired Sprite (Champion) [ACS:SLB] | `arcforge-players-compendium` |
| `technomancy` | `arcforge-campaign-setting-spheres-left-behind` | Sacrosanct Firewall (Dual Sphere) [ACS:SLB] | `arcforge-players-compendium` |
| `technomancy` | `arcforge-campaign-setting-spheres-left-behind` | Sprite Targeting | `arcforge-players-compendium` |

## Alternate Book Versions Not Ported

| Page | Book tab | Share of its text in the wiki |
|---|---|---:|
| `mekanikos` | Gleam of Eternity | 0.85 |
| `stellar-shadow` | Gleam of Eternity | 0.83 |

## Unverified Items

The archive has no block under the name of each item, and the text check does not find some rules paragraphs of the page in its files. These items are not confirmed as `ported` or as gaps. A person must check them. Page status does not count them.

| Page | Item | Page paragraphs not in its own files |
|---|---|---:|
| `casting-traditions` | Casting Traditions Rules | 1 |

## Items on Excluded Pages

These items are on hub (`meta`) pages, which repeat other pages, on pages outside Spheres scope, or only send the reader to another page. They are not counted as open work. The last column is the status before exclusion.

| Page | Item | Page status | Was |
|---|---|---|---|
| `aegis-customizations` | Bonus Talent | out-of-scope | missing |
| `akashic-feats` | Akasha-Infused Spheres | out-of-scope | missing |
| `akashic-feats` | Akashic Intensity | out-of-scope | missing |
| `akashic-feats` | Destructive Essence | out-of-scope | missing |
| `akashic-feats` | Essence-Bound Charge | out-of-scope | missing |
| `akashic-feats` | Essencebound Metamagic | out-of-scope | missing |
| `akashic-feats` | Reorienting Expenditure | out-of-scope | missing |
| `akashic-feats` | Sphereshaper's Talent | out-of-scope | missing |
| `akashic-feats` | Veilcaster's Restoration | out-of-scope | missing |
| `akashic-feats` | Wildform Chakra | out-of-scope | missing |
| `alchemy` | Note: Crafting Alchemical Items | ported | out-of-scope |
| `metamagic-feats` | Metamagic Apparatuses | ported | out-of-scope |
| `spellzones` | Develop Spellzone (Prerequisite Feat) | ported | out-of-scope |
| `sutra-magic` | House Rules: Converting Sutra Magic to Spheres of Power | out-of-scope | missing |
| `ultimate-engineering` | Using Spheres of Might | meta | missing |
| `ultimate-engineering` | Tinker | meta | missing |
| `ultimate-engineering` | Casting Traditions | meta | missing |
| `ultimate-engineering` | Martial Traditions | meta | missing |
| `ultimate-engineering` | Superintelligence | meta | missing |
| `wild-magic` | Wild Magic / Variant Wild Magic (Drawback) | ported | out-of-scope |
| `wild-magic` | Wild Surge (Boon) | ported | out-of-scope |
| `old-fate` | Ordained Hunter | ported | out-of-scope |
| `old-wild-magic` | Wild Magic / Variant Wild Magic (Drawback) | ported | out-of-scope |

## Remaining Actionable Queues

| Priority Queue | Open Pages | Open Items | Representative Open Slugs |
|---|---:|---:|---|
| **P0: Core Sphere Parity Fixes** | 3 | 3 | `faction`, `old-nature`, `beastmastery` |
| **P0: Power Class-Feature Collisions & Gaps** | 3 | 4 | `fey-adept`, `symbiat`, `old-fey-adept` |
| **P1: Might, Guile & Champions Classes & Traits** | 3 | 3 | `reaper`, `advisor`, `kingking` |
| **P1: Partial & Missing Feat Categories** | 3 | 3 | `champion-feats`, `channeling-feats`, `squadron-feats` |
| **P1: Traditions, Oaths, Traits & Virtues** | 0 | 0 | Cleared |
| **P2: Core Rules & Subsystems** | 0 | 0 | Cleared |
| **P2: Spheres Class Archetypes** | 1 | 1 | `old-spirit-blade` |
| **P2: PF1e Carrier Archetypes** | 1 | 1 | `stellar-echo` |
| **P2: Prestige Classes** | 0 | 0 | Cleared |
| **P3: Items, Races, FCBs, Class Options & Bestiary** | 1 | 1 | `old-sphere-bestiary` |
| **P3: 3PP & Variant Spheres** | 1 | 10 | `technomancy` |
| **P4: Sample Character Builds** | 0 | 0 | Cleared |

## Parked Roadmap Items

These two roadmap tracks are intentionally parked and tracked in `SPEC.md`:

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
