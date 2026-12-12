# Wikidot Archive Master Inventory

This document compares all **1,864** top-level `.txt` pages in the Spheres of Power Wikidot archive against `src/content/` at the last reconciliation (**17,573** Markdown files total: **16,484** live Spheres & PF1e entries + **1,089** staged non-Spheres sibling entries).

The full machine-readable inventory with all 1,864 pages and 20,067 extracted items lives in [`docs/wikidot-inventory.json`](./wikidot-inventory.json).

## Executive Summary

| Metric | Ported | Partial | Missing | Unverified | Meta / Out-of-Scope | Total |
|---|---:|---:|---:|---:|---:|---:|
| **All archive pages** | 667 | 42 | 0 | - | 1,155 | **1,864** |
| **Audited shard pages (760)** | 667 | 42 | 0 | - | 51 | **760** |
| **Extracted Spheres items** | 19,501 | 53 | 34 | 7 | 472 | **20,067** |

### How an Item Gets Its Status

- An item is `ported` when it has its own entry, or when the words of its source block are in the files of the same page, owner, or sphere. A name match alone does not mark an item `ported` when the match is a whole page or a casting tradition with another name.
- `partial` or `missing` means that a text check or a book edition check did not find all of the item. Confirm the gap against the archive before you port it.
- `unverified` means that no source block or page text proves the match. It is not a confirmed gap. See **Unverified Items**.
- Items that have an `evidence` field are checked again on each run that has the archive.
- These checks are automatic text matches, not a verbatim comparison. A small loss, such as a short sentence, a table row, a prerequisite line, or a changed phrase, can pass. A reworded passage can show as `partial`. The exact rules are in `scripts/lib/inventory-evidence.mjs`.

## Rollup by System and Status

| System | Ported | Partial | Missing | Meta | Out-of-Scope | Total Pages |
|---|---:|---:|---:|---:|---:|---:|
| Spheres of Power (`power`) | 285 | 19 | 0 | 1 | 0 | **305** |
| Spheres of Might (`might`) | 123 | 12 | 0 | 1 | 1 | **137** |
| Spheres of Guile (`guile`) | 69 | 6 | 0 | 0 | 1 | **76** |
| Champions of the Spheres (`champions`) | 132 | 4 | 0 | 0 | 0 | **136** |
| PF1e Carrier / Non-Sphere (`pf1e`) | 18 | 0 | 0 | 0 | 0 | **18** |
| Multi-System Spheres (`multi`) | 40 | 1 | 0 | 0 | 0 | **41** |
| Wiki Meta & Templates (`meta`) | 0 | 0 | 0 | 31 | 0 | **31** |
| Non-Spheres Sibling Systems (`out-of-scope`) | 0 | 0 | 0 | 0 | 1,120 | **1,120** |

## Rollup by Content Category

| Category | Ported | Partial | Missing | Meta | Out-of-Scope | Total |
|---|---:|---:|---:|---:|---:|---:|
| `sphere` | 52 | 23 | 0 | 0 | 0 | **75** |
| `class` | 33 | 9 | 0 | 0 | 1 | **43** |
| `class-subpage` | 2 | 0 | 0 | 0 | 1 | **3** |
| `archetype` | 391 | 3 | 0 | 0 | 0 | **394** |
| `prestige-class` | 15 | 0 | 0 | 0 | 1 | **16** |
| `feats` | 28 | 6 | 0 | 0 | 0 | **34** |
| `traditions` | 7 | 0 | 0 | 0 | 0 | **7** |
| `oaths` | 1 | 0 | 0 | 0 | 0 | **1** |
| `rules` | 42 | 1 | 0 | 0 | 1 | **44** |
| `guide` | 13 | 0 | 0 | 0 | 1 | **14** |
| `templates` | 1 | 0 | 0 | 0 | 0 | **1** |
| `items` | 23 | 0 | 0 | 0 | 0 | **23** |
| `class-options` | 27 | 0 | 0 | 0 | 0 | **27** |
| `races` | 4 | 0 | 0 | 0 | 0 | **4** |
| `fcb` | 2 | 0 | 0 | 0 | 0 | **2** |
| `bestiary` | 3 | 0 | 0 | 0 | 0 | **3** |
| `example-build` | 22 | 0 | 0 | 0 | 0 | **22** |
| `other` | 1 | 0 | 0 | 0 | 0 | **1** |
| `meta` | 0 | 0 | 0 | 33 | 0 | **33** |
| `out-of-scope` | 0 | 0 | 0 | 0 | 1,117 | **1,117** |

## Live vs. Staged Content Inventory (`src/content/`)

| System Bucket | Markdown Files | Live Search / Routes |
|---|---:|---|
| `built-in` | 32 | Live Spheres / carrier content |
| `champions` | 1,642 | Live Spheres / carrier content |
| `guile` | 1,917 | Live Spheres / carrier content |
| `might` | 2,828 | Live Spheres / carrier content |
| `neutral` | 2 | Live Spheres / carrier content |
| `pf1e` | 69 | Live Spheres / carrier content |
| `power` | 9,994 | Live Spheres / carrier content |
| **Live subtotal** | **16,484** | Indexed & routed |
| **Staged sibling systems (9 archives)** | **1,089** | Staged only — parked under `#170` (SPEC V92/V94) |
| **Total `src/content/` Markdown files** | **17,573** | Verified by `scripts/validate.mjs` |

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
| sphere | 62 | 0 | 62 | 23 | alchemy (2), artifice (3), boxing (1), brute (1), creation (2), dark (3), death (2), divination (2), duelist (1), enhancement (10), faction (6), fate (1), herbalism (3), investigation (1), lancer (1), leadership (2), light (1), mana (1), protection (1), technomancy (14), trap (2), vocation (1), warleader-sphere (1) |
| class | 10 | 3 | 7 | 9 | advisor (1), eliciter (1), fey-adept (1), reaper (1), sentinel (1), soul-weaver (1), striker (1), symbiat (2), technician (1) |
| feats | 7 | 0 | 7 | 6 | champion-feats (1), chance-feats (1), channeling-feats (1), drawback-feats (1), general-feats (2), squadron-feats (1) |
| rules | 5 | 0 | 5 | 1 | divine-talents (5) |
| archetype | 3 | 0 | 3 | 3 | martial-beast (1), masterwork-chronicler (1), stellar-echo (1) |

## Missing Source Paragraphs

These source paragraphs are candidate gaps: fewer than 30% of their four-word runs are in any content file. A reworded rule can be listed here, and a paragraph that is only partly lost can be left out. A listed paragraph can belong to a page or item that is `ported`. Check it against the content before you port it. Tables, paragraphs under 12 words, and alternate version tabs are not checked. The full list with line numbers is in `text_gaps` in the JSON file.

| Kind | Paragraphs |
|---|---:|
| rules | 142 |
| favored-class | 3 |
| archetype-summary | 190 |
| role-flavor | 22 |
| tradition | 20 |
| level-header | 18 |

| Page with missing rules paragraphs | Category | Paragraphs |
|---|---|---:|
| `mountebank` | class | 21 |
| `faction` | sphere | 20 |
| `divine-talents` | rules | 18 |
| `divination` | sphere | 14 |
| `envoy` | class | 6 |
| `gizmo-feats` | feats | 6 |
| `artifice` | sphere | 4 |
| `leadership` | sphere | 4 |
| `champion-feats` | feats | 3 |
| `damnation-feats` | feats | 3 |
| `death` | sphere | 3 |
| `fate` | sphere | 3 |
| `drawback-feats` | feats | 2 |
| `enhancement` | sphere | 2 |
| `general-feats` | feats | 2 |
| `herbalism` | sphere | 2 |
| `metamagic-feats` | feats | 2 |
| `survivalism` | sphere | 2 |
| `advisor` | class | 1 |
| `alchemy` | sphere | 1 |
| `aristeia-feats` | feats | 1 |
| `ascendant-vanguard` | prestige-class | 1 |
| `body-control` | sphere | 1 |
| `brute` | sphere | 1 |
| `card-and-deck-feats` | feats | 1 |
| `commander` | class | 1 |
| `creation` | sphere | 1 |
| `crimson-dancer` | class | 1 |
| `dragoon-class` | class | 1 |
| `dual-sphere-feats` | feats | 1 |
| `illusion` | sphere | 1 |
| `inventioneering` | rules | 1 |
| `nature` | sphere | 1 |
| `necros` | class | 1 |
| `protection` | sphere | 1 |
| `soul-weaver` | class | 1 |
| `spellhacking` | sphere | 1 |
| `sphere-focused-feats` | feats | 1 |
| `squadron-feats` | feats | 1 |
| `subterfuge` | sphere | 1 |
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
| `bladeshaper` | Gleam of Eternity | 0.8 |
| `mekanikos` | Gleam of Eternity | 0.85 |
| `stellar-shadow` | Gleam of Eternity | 0.81 |

## Unverified Items

The archive has no block under the name of each item, and the text check does not find some rules paragraphs of the page in its files. These items are not confirmed as `ported` or as gaps. A person must check them. Page status does not count them.

| Page | Item | Page paragraphs not in its own files |
|---|---|---:|
| `beastmastery` | Animal Allies & Special Companion Restriction | 4 |
| `casting-traditions` | Casting Traditions Rules | 2 |
| `divine-talents` | Deific Talents General Rules | 21 |
| `inventioneering` | Inventioneering Expanded Rules | 1 |
| `technomancy` | Wild Magic Table | 15 |
| `trap` | Trap Sphere Core Rules | 13 |
| `warleader-sphere` | Warleader | 1 |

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
| `alchemy` | Note: Crafting Alchemical Items | partial | missing |
| `metamagic-feats` | Metamagic Apparatuses | ported | missing |
| `sutra-magic` | House Rules: Converting Sutra Magic to Spheres of Power | out-of-scope | missing |
| `ultimate-engineering` | Using Spheres of Might | meta | missing |
| `ultimate-engineering` | Tinker | meta | missing |
| `ultimate-engineering` | Casting Traditions | meta | missing |
| `ultimate-engineering` | Martial Traditions | meta | missing |
| `ultimate-engineering` | Superintelligence | meta | missing |

## Remaining Actionable Queues

| Priority Queue | Open Pages | Open Items | Representative Open Slugs |
|---|---:|---:|---|
| **P0: Core Sphere Parity Fixes** | 22 | 48 | `artifice`, `herbalism`, `alchemy`, `boxing`, `brute`, `creation`, +16 more |
| **P0: Power Class-Feature Collisions & Gaps** | 4 | 5 | `eliciter`, `fey-adept`, `soul-weaver`, `symbiat` |
| **P1: Might, Guile & Champions Classes & Traits** | 5 | 5 | `reaper`, `advisor`, `sentinel`, `striker`, `technician` |
| **P1: Partial & Missing Feat Categories** | 6 | 7 | `chance-feats`, `general-feats`, `champion-feats`, `channeling-feats`, `drawback-feats`, `squadron-feats` |
| **P1: Traditions, Oaths, Traits & Virtues** | 0 | 0 | Cleared |
| **P2: Core Rules & Subsystems** | 1 | 5 | `divine-talents` |
| **P2: Spheres Class Archetypes** | 0 | 0 | Cleared |
| **P2: PF1e Carrier Archetypes** | 3 | 3 | `masterwork-chronicler`, `stellar-echo`, `martial-beast` |
| **P2: Prestige Classes** | 0 | 0 | Cleared |
| **P3: Items, Races, FCBs, Class Options & Bestiary** | 0 | 0 | Cleared |
| **P3: 3PP & Variant Spheres** | 1 | 14 | `technomancy` |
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
